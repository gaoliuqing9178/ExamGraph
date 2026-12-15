/**
 * API-01 课程、文档、图谱、页面、状态、题库、判分与签名文件路由（均在 /api/v1 下）。
 *
 * D4/D5 局部裁决：
 * - 登录来源为 `Authorization: Bearer <subject>`（本地/受控部署下 subject 即用户 id）；
 * - 课程列表 `GET /api/v1/courses` 返回 `{ courses: [{ id, name, status, createdAt }] }`；
 * - 状态读回 `GET /api/v1/courses/:id/state` 与增量写入 `POST .../state` 返回合并后的完整
 *   `UserStudyState`；写入同时把已知节点的 `nodeStates` 同步到 `user_node_state`；
 * - `GET .../quiz` 直接返回答前投影数组（省略 answerKey/explanation/numericTolerance）；
 * - 私有 PDF 经 `uploadUrl` 返回 5 分钟内有效的 HMAC 签名 URL（`/api/v1/files/:token`）。
 */
import { createHash, randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  CourseGraphSchema,
  DailyBudgetSchema,
  DocPageSchema,
  EdgeEditSchema,
  KnowledgeEdgeSchema,
  LearningEventSchema,
  NodeProgressSchema,
  NodeStudyStateSchema,
  PlanParamsSchema,
  QuizItemSchema,
  QuizItemValidatedSchema,
  QuizUsageSchema,
  UserStudyStateSchema,
} from '@examgraph/schema';
import type { CourseGraph, DocKind, LearningEvent, QuizItem, UserStudyState } from '@examgraph/schema';
import { grade, withDefaultNumericTolerance } from '@examgraph/engine';
import { pageBitmapKey } from '@examgraph/docparse';

import { requestUser } from '../auth.js';
import {
  MAX_FILE_BYTES,
  MULTIPART_OVERHEAD_BYTES,
  SIGNED_URL_TTL_SECONDS,
} from '../config.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import { boundaryFromContentType, parseMultipartBody } from '../multipart.js';
import { signFileToken, verifyFileToken } from '../signed-url.js';
import type { ObjectStore } from '../storage.js';
import { validateUploadedDocument } from '../validation.js';

export interface CourseRouteDeps {
  pool: Pool;
  objectStore: ObjectStore;
  now: () => Date;
  signedUrlSecret: string;
}

const ERROR_NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

const CreateCourseBody = z
  .object({
    name: z.string().trim().min(1).max(200),
    licenseAck: z.literal(true),
  })
  .strict();

const MAX_MULTIPART_ROUTE_BYTES = MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES;

const NodeEditPatchSchema = z
  .object({
    minutes: z.number().positive().optional(),
    weight: z.number().min(0).max(100).optional(),
  })
  .strict();

const EditsPatchSchema = z
  .object({
    edges: z.record(z.string(), EdgeEditSchema).optional(),
    addedEdges: z.array(KnowledgeEdgeSchema).optional(),
    nodes: z.record(z.string(), NodeEditPatchSchema).optional(),
    forcedInclude: z.array(z.string().min(1)).optional(),
    diagramOverride: z.record(z.string(), z.enum(['force_on', 'force_off'])).optional(),
  })
  .strict();

const StatePatchSchema = z
  .object({
    schemaVersion: z.literal(2).optional(),
    courseId: z.string().min(1).optional(),
    target: z.union([z.literal(60), z.literal(80), z.literal(90)]).optional(),
    dailyBudget: z.array(DailyBudgetSchema).optional(),
    nodeStates: z.record(z.string(), NodeStudyStateSchema).optional(),
    done: z.array(z.string().min(1)).optional(),
    edits: EditsPatchSchema.optional(),
    params: PlanParamsSchema.partial().optional(),
    progress: z.record(z.string(), NodeProgressSchema).optional(),
  })
  .strict();
type StatePatch = z.infer<typeof StatePatchSchema>;

const GraphQuery = z.object({ chapter: z.string().min(1).optional() });
const DocPageQuery = z.object({
  docId: z.string().min(1),
  page: z.string().regex(/^\d+$/),
});
const QuizQuery = z.object({
  usage: QuizUsageSchema.optional(),
  chapter: z.string().min(1).optional(),
  nodeId: z.string().min(1).optional(),
});
const GradeBody = z.object({ itemId: z.string().min(1), answer: z.string() }).strict();
const LearningEventsBody = z.array(LearningEventSchema);
const FileParams = z.object({ token: z.string().min(1) });

function defaultState(courseId: string): UserStudyState {
  return {
    schemaVersion: 2,
    courseId,
    target: 80,
    dailyBudget: [],
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {},
    progress: {},
  };
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

function mergeById<T extends { id: string }>(prev: readonly T[], next: readonly T[] | undefined): T[] {
  const map = new Map<string, T>();
  for (const item of prev) map.set(item.id, item);
  for (const item of next ?? []) map.set(item.id, item);
  return [...map.values()];
}

function mergeState(prev: UserStudyState, patch: StatePatch): UserStudyState {
  const budgets = new Map(prev.dailyBudget.map((entry) => [entry.date, entry]));
  for (const entry of patch.dailyBudget ?? []) budgets.set(entry.date, entry);
  const dailyBudget = [...budgets.values()].sort((a, b) => a.date.localeCompare(b.date));
  const edits = {
    edges: { ...prev.edits.edges, ...(patch.edits?.edges ?? {}) },
    addedEdges: mergeById(prev.edits.addedEdges, patch.edits?.addedEdges),
    nodes: { ...prev.edits.nodes, ...(patch.edits?.nodes ?? {}) },
    forcedInclude: uniqueStrings([
      ...prev.edits.forcedInclude,
      ...(patch.edits?.forcedInclude ?? []),
    ]),
    diagramOverride: { ...prev.edits.diagramOverride, ...(patch.edits?.diagramOverride ?? {}) },
  };
  const merged = {
    schemaVersion: 2 as const,
    courseId: prev.courseId,
    target: patch.target ?? prev.target,
    dailyBudget,
    nodeStates: { ...prev.nodeStates, ...(patch.nodeStates ?? {}) },
    done: uniqueStrings([...prev.done, ...(patch.done ?? [])]),
    edits,
    params: { ...prev.params, ...(patch.params ?? {}) },
    progress: { ...prev.progress, ...(patch.progress ?? {}) },
  };
  return UserStudyStateSchema.parse(merged);
}

function projectQuizItem(item: QuizItem): Record<string, unknown> {
  return {
    id: item.id,
    courseId: item.courseId,
    chapterId: item.chapterId,
    nodeId: item.nodeId,
    qtype: item.qtype,
    stem: item.stem,
    ...(item.options === undefined ? {} : { options: item.options }),
    evidence: item.evidence,
    trustTier: item.trustTier,
    usage: item.usage,
  };
}

function filterGraphByChapter(graph: CourseGraph, chapter: string): CourseGraph {
  if (!graph.chapters.some((item) => item.id === chapter)) {
    throw ERROR_NOT_FOUND();
  }
  const nodes = graph.nodes.filter((node) => node.chapterId === chapter);
  const ids = new Set(nodes.map((node) => node.id));
  const filtered = {
    ...graph,
    chapters: graph.chapters.filter((item) => item.id === chapter),
    nodes,
    edges: graph.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
    exams: graph.exams
      .map((exam) => ({
        ...exam,
        allocations: exam.allocations.filter((allocation) => ids.has(allocation.nodeId)),
      }))
      .filter((exam) => exam.allocations.length > 0),
    scope: graph.scope
      .map((scope) => ({
        ...scope,
        matches: scope.matches.filter((match) => ids.has(match.nodeId)),
      }))
      .filter((scope) => scope.matches.length > 0),
    homework: graph.homework
      .map((item) => ({ ...item, nodeIds: item.nodeIds.filter((id) => ids.has(id)) }))
      .filter((item) => item.nodeIds.length > 0),
  };
  return CourseGraphSchema.parse(filtered);
}

function contentTypeForKind(kind: DocKind): string {
  if (kind === 'pdf') return 'application/pdf';
  if (kind === 'pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  return 'application/octet-stream';
}

function parseBooleanField(raw: string | undefined, field: string): boolean {
  if (raw === undefined) return false;
  const value = raw.trim().toLowerCase();
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  throw new ApiError(400, 'INVALID_PAYLOAD', `${field} 必须是布尔值`, false);
}

export function registerCourseRoutes(app: FastifyInstance, deps: CourseRouteDeps): void {
  const { pool, objectStore, now, signedUrlSecret } = deps;

  async function assertCourseOwned(userId: string, courseId: string): Promise<void> {
    await withUserContext(pool, userId, async (client) => {
      const res = await client.query('select id from public.courses where id = $1 and user_id = $2', [
        courseId,
        userId,
      ]);
      if (res.rowCount === 0) throw ERROR_NOT_FOUND();
    });
  }

  app.get('/api/v1/courses', async (request, reply) => {
    const userId = requestUser(request);
    const courses = await withUserContext(pool, userId, async (client) => {
      const res = await client.query<{ id: string; name: string; status: string; created_at: Date }>(
        `select id, name, status, created_at from public.courses
         where user_id = $1 order by created_at desc, id asc`,
        [userId],
      );
      return res.rows.map((row) => ({
        id: row.id,
        name: row.name,
        status: row.status,
        createdAt: new Date(row.created_at).toISOString(),
      }));
    });
    return reply.send({ courses });
  });

  app.post('/api/v1/courses', { config: { rateBucket: 'courseCreate' } }, async (request, reply) => {
    const userId = requestUser(request);
    const body = parseInput(CreateCourseBody, request.body);
    const courseId = `c_${randomUUID()}`;
    await withUserContext(pool, userId, async (client) => {
      await client.query(
        `insert into public.courses(id,user_id,name,license,status)
         values($1,$2,$3,'user-upload-private','parsing')`,
        [courseId, userId, body.name],
      );
    });
    return reply.code(201).send({ courseId });
  });

  app.post(
    '/api/v1/courses/:id/documents',
    { bodyLimit: MAX_MULTIPART_ROUTE_BYTES },
    async (request, reply) => {
      const userId = requestUser(request);
      const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
      const courseId = params.id;
      await assertCourseOwned(userId, courseId);

      const contentTypeHeader = request.headers['content-type'];
      const boundary = boundaryFromContentType(
        typeof contentTypeHeader === 'string' ? contentTypeHeader : undefined,
      );
      if (!Buffer.isBuffer(request.body)) {
        throw new ApiError(400, 'INVALID_PAYLOAD', '请求体必须为 multipart/form-data', false);
      }
      const parts = parseMultipartBody(request.body, boundary);
      const kindRaw = parts.find((part) => part.name === 'kind' && part.filename === undefined)?.data.toString('utf8').trim();
      const kindParsed = z.enum(['pdf', 'pptx', 'image']).safeParse(kindRaw);
      if (!kindParsed.success) {
        throw new ApiError(400, 'INVALID_PAYLOAD', 'kind 必须是 pdf、pptx 或 image', false);
      }
      const kind = kindParsed.data;
      const scannedRaw = parts
        .find(
          (part) =>
            (part.name === 'scanned' || part.name === 'isScanned') && part.filename === undefined,
        )
        ?.data.toString('utf8');
      const scanned = parseBooleanField(scannedRaw, 'scanned');
      const fileParts = parts.filter((part) => part.name === 'file');
      if (fileParts.length !== 1) {
        throw new ApiError(400, 'INVALID_PAYLOAD', '必须且只能包含一个文件字段 file', false);
      }
      const filePart = fileParts[0];
      if (filePart === undefined) {
        throw new ApiError(400, 'INVALID_PAYLOAD', '缺少文件字段 file', false);
      }
      if (filePart.data.byteLength > MAX_FILE_BYTES) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '单文件超过 200 MB 上限', false, {
          limitBytes: MAX_FILE_BYTES,
        });
      }
      const filename =
        (filePart.filename ?? '').trim() === '' ? `upload.${kind}` : (filePart.filename ?? '').trim().slice(0, 255);
      const docId = `d_${randomUUID()}`;
      const validation = await validateUploadedDocument(kind, filename, filePart.data, docId);
      const sha256 = createHash('sha256').update(filePart.data).digest('hex');
      const storageKey = `${courseId}/source/${docId}.${kind}`;
      await objectStore.put(storageKey, filePart.data, contentTypeForKind(kind));
      try {
        await withUserContext(pool, userId, async (client) => {
          await client.query(
            `insert into public.documents(id,course_id,kind,filename,sha256,pages,storage_key,parse_status)
             values($1,$2,$3,$4,$5,$6,$7,$8)`,
            [docId, courseId, kind, filename, sha256, validation.pages, storageKey, validation.parseStatus],
          );
          await client.query(
            `insert into api.document_meta(doc_id,scanned,diagnostics,uploaded_at)
             values($1,$2,$3::jsonb,$4)`,
            [docId, scanned, JSON.stringify(validation.diagnostics), now()],
          );
        });
      } catch (error) {
        try {
          await objectStore.delete(storageKey);
        } catch {
          // 清理失败不覆盖原始异常
        }
        throw error;
      }
      const uploadUrl =
        kind === 'pdf'
          ? `/api/v1/files/${signFileToken(
              {
                courseId,
                docId,
                exp: Math.floor(now().getTime() / 1000) + SIGNED_URL_TTL_SECONDS,
              },
              signedUrlSecret,
            )}`
          : undefined;
      return reply.code(202).send({ docId, ...(uploadUrl === undefined ? {} : { uploadUrl }) });
    },
  );

  app.get('/api/v1/courses/:id/graph', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const query = parseInput(GraphQuery, request.query);
    const graph = await withUserContext(pool, userId, async (client) => {
      const owned = await client.query('select id from public.courses where id=$1 and user_id=$2', [
        params.id,
        userId,
      ]);
      if (owned.rowCount === 0) throw ERROR_NOT_FOUND();
      const res = await client.query<{ graph: unknown }>(
        'select graph from api.course_graphs where course_id=$1',
        [params.id],
      );
      if (res.rowCount === 0) throw ERROR_NOT_FOUND();
      return CourseGraphSchema.parse(res.rows[0]?.graph);
    });
    const result = query.chapter === undefined ? graph : filterGraphByChapter(graph, query.chapter);
    return reply.send(result);
  });

  app.get('/api/v1/courses/:id/doc-pages', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const query = parseInput(DocPageQuery, request.query);
    const page = Number(query.page);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'page 必须是正整数', false);
    }
    const layout = await withUserContext(pool, userId, async (client) => {
      const res = await client.query<{ layout: unknown }>(
        `select p.layout from public.doc_pages p
         join public.documents d on d.id = p.doc_id
         join public.courses c on c.id = d.course_id
         where c.id = $1 and c.user_id = $2 and d.course_id = $1 and p.doc_id = $3 and p.page = $4`,
        [params.id, userId, query.docId, page],
      );
      if (res.rowCount === 0) throw ERROR_NOT_FOUND();
      return DocPageSchema.parse(res.rows[0]?.layout);
    });
    return reply.send(layout);
  });

  app.get('/api/v1/courses/:id/pages/:docId/:pageName', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(
      z.object({
        id: z.string().min(1),
        docId: z.string().min(1),
        pageName: z.string(),
      }),
      request.params,
    );
    const match = /^(\d+)\.png$/.exec(params.pageName);
    const page = match === null ? NaN : Number(match[1]);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new ApiError(400, 'INVALID_PAYLOAD', '页面位图路径必须为 <page>.png', false);
    }
    const exists = await withUserContext(pool, userId, async (client) => {
      const res = await client.query(
        `select 1 from public.documents d
         join public.courses c on c.id = d.course_id
         where d.id = $1 and d.course_id = $2 and c.user_id = $3`,
        [params.docId, params.id, userId],
      );
      return (res.rowCount ?? 0) > 0;
    });
    if (!exists) throw ERROR_NOT_FOUND();
    const stored = await objectStore.get(pageBitmapKey(params.id, params.docId, page));
    if (stored === null) throw ERROR_NOT_FOUND();
    return reply
      .header('content-type', 'image/webp')
      .header('cache-control', 'private, max-age=300')
      .send(Buffer.from(stored.body));
  });

  app.get('/api/v1/courses/:id/state', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const state = await withUserContext(pool, userId, async (client) => {
      const owned = await client.query('select id from public.courses where id=$1 and user_id=$2', [
        params.id,
        userId,
      ]);
      if (owned.rowCount === 0) throw ERROR_NOT_FOUND();
      const res = await client.query<{ state: unknown }>(
        'select state from api.user_study_state where user_id=$1 and course_id=$2',
        [userId, params.id],
      );
      const row = res.rows[0];
      return row === undefined ? defaultState(params.id) : UserStudyStateSchema.parse(row.state);
    });
    return reply.send(state);
  });

  app.post('/api/v1/courses/:id/state', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const patch = parseInput(StatePatchSchema, request.body);
    if (patch.courseId !== undefined && patch.courseId !== params.id) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'courseId 与路径不一致', false);
    }
    const merged = await withUserContext(pool, userId, async (client) => {
      const owned = await client.query('select id from public.courses where id=$1 and user_id=$2', [
        params.id,
        userId,
      ]);
      if (owned.rowCount === 0) throw ERROR_NOT_FOUND();
      const prevRes = await client.query<{ state: unknown }>(
        'select state from api.user_study_state where user_id=$1 and course_id=$2',
        [userId, params.id],
      );
      const prevRow = prevRes.rows[0];
      const prev =
        prevRow === undefined ? defaultState(params.id) : UserStudyStateSchema.parse(prevRow.state);
      const next = mergeState(prev, patch);
      await client.query(
        `insert into api.user_study_state(user_id,course_id,state,updated_at)
         values($1,$2,$3::jsonb,$4)
         on conflict (user_id,course_id)
         do update set state=excluded.state, updated_at=excluded.updated_at`,
        [userId, params.id, JSON.stringify(next), now()],
      );
      const nodeIds = Object.keys(next.nodeStates);
      if (nodeIds.length > 0) {
        const existing = await client.query<{ id: string }>(
          'select id from public.nodes where course_id=$1 and id = any($2::text[])',
          [params.id, nodeIds],
        );
        const allowed = new Set(existing.rows.map((row) => row.id));
        for (const [nodeId, nodeState] of Object.entries(next.nodeStates)) {
          if (!allowed.has(nodeId)) continue;
          const parsedAt = new Date(nodeState.updatedAt);
          const updatedAt = Number.isNaN(parsedAt.getTime()) ? now() : parsedAt;
          await client.query(
            `insert into public.user_node_state(user_id,node_id,p,source,updated_at)
             values($1,$2,$3,$4,$5)
             on conflict (user_id,node_id)
             do update set p=excluded.p, source=excluded.source, updated_at=excluded.updated_at`,
            [userId, nodeId, nodeState.p, nodeState.source, updatedAt],
          );
        }
      }
      return next;
    });
    return reply.send(merged);
  });

  app.get('/api/v1/courses/:id/quiz', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const query = parseInput(QuizQuery, request.query);
    const items = await withUserContext(pool, userId, async (client) => {
      const owned = await client.query('select id from public.courses where id=$1 and user_id=$2', [
        params.id,
        userId,
      ]);
      if (owned.rowCount === 0) throw ERROR_NOT_FOUND();
      const res = await client.query<{ id: string; payload: unknown }>(
        `select q.id, p.payload from public.quiz_items q
         join api.quiz_payloads p on p.id = q.id
         where q.course_id = $1 order by q.id asc`,
        [params.id],
      );
      const output: Record<string, unknown>[] = [];
      for (const row of res.rows) {
        const item = QuizItemSchema.parse(row.payload);
        if (item.id !== row.id || item.courseId !== params.id) {
          throw new Error('QUIZ_PAYLOAD_MISMATCH');
        }
        if (query.usage !== undefined && item.usage !== query.usage) continue;
        if (query.chapter !== undefined && item.chapterId !== query.chapter) continue;
        if (query.nodeId !== undefined && item.nodeId !== query.nodeId) continue;
        output.push(projectQuizItem(item));
      }
      return output;
    });
    return reply.send(items);
  });

  app.post('/api/v1/grade', async (request, reply) => {
    const userId = requestUser(request);
    const body = parseInput(GradeBody, request.body);
    const result = await withUserContext(pool, userId, async (client) => {
      const res = await client.query<{ payload: unknown }>(
        `select p.payload from api.quiz_payloads p
         join public.quiz_items q on q.id = p.id
         join public.courses c on c.id = q.course_id
         where q.id = $1 and c.user_id = $2`,
        [body.itemId, userId],
      );
      const row = res.rows[0];
      if (row === undefined) throw ERROR_NOT_FOUND();
      const item = QuizItemSchema.parse(row.payload);
      if (item.id !== body.itemId) throw new Error('QUIZ_PAYLOAD_MISMATCH');
      const normalized = QuizItemValidatedSchema.parse(withDefaultNumericTolerance(item));
      return grade(normalized, body.answer);
    });
    return reply.send(result);
  });

  app.post('/api/v1/courses/:id/events', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const events: LearningEvent[] = parseInput(LearningEventsBody, request.body);
    await withUserContext(pool, userId, async (client) => {
      const owned = await client.query('select id from public.courses where id=$1 and user_id=$2', [
        params.id,
        userId,
      ]);
      if (owned.rowCount === 0) throw ERROR_NOT_FOUND();
      for (const event of events) {
        if (event.userId !== userId || event.courseId !== params.id) {
          throw new ApiError(400, 'INVALID_PAYLOAD', '事件 userId/courseId 与登录身份或课程不一致', false);
        }
        if (Number.isNaN(Date.parse(event.at))) {
          throw new ApiError(400, 'INVALID_PAYLOAD', '事件 at 不是合法时间', false);
        }
      }
      const nodeIds = uniqueStrings(events.map((event) => event.nodeId));
      if (nodeIds.length > 0) {
        const nodes = await client.query<{ id: string }>(
          'select id from public.nodes where course_id=$1 and id = any($2::text[])',
          [params.id, nodeIds],
        );
        const known = new Set(nodes.rows.map((row) => row.id));
        const missing = nodeIds.filter((nodeId) => !known.has(nodeId));
        if (missing.length > 0) {
          throw new ApiError(400, 'INVALID_PAYLOAD', '事件 nodeId 不属于该课程', false);
        }
      }
      for (const event of events) {
        await client.query(
          `insert into public.learning_events(user_id,node_id,mode,action,seconds,at)
           values($1,$2,$3,$4,$5,$6)`,
          [userId, event.nodeId, event.mode, event.action, event.seconds, new Date(event.at)],
        );
      }
    });
    return reply.code(204).send();
  });

  app.get('/api/v1/files/:token', { config: { public: true } }, async (request, reply) => {
    const params = parseInput(FileParams, request.params);
    const nowSeconds = Math.floor(now().getTime() / 1000);
    const payload = verifyFileToken(params.token, signedUrlSecret, nowSeconds);
    if (payload === null) {
      throw new ApiError(401, 'UNAUTHORIZED', '签名 URL 无效或已过期', false);
    }
    const res = await pool.query<{ kind: DocKind; storage_key: string }>(
      `select d.kind, d.storage_key from public.documents d
       join public.courses c on c.id = d.course_id
       where d.id = $1 and d.course_id = $2`,
      [payload.docId, payload.courseId],
    );
    const row = res.rows[0];
    if (row === undefined) throw ERROR_NOT_FOUND();
    const stored = await objectStore.get(row.storage_key);
    if (stored === null) throw ERROR_NOT_FOUND();
    return reply
      .header('content-type', contentTypeForKind(row.kind))
      .header('cache-control', 'private, max-age=300')
      .send(Buffer.from(stored.body));
  });
}
