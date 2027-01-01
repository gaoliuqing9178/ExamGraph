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
  DocDiagnosticSchema,
  DocPageSchema,
  LearningEventSchema,
  QuizItemSchema,
  QuizItemValidatedSchema,
  QuizUsageSchema,
  UserStudyStateSchema,
} from '@examgraph/schema';
import type { CourseGraph, DocDiagnostic, DocKind, LearningEvent, QuizItem } from '@examgraph/schema';
import { grade, withDefaultNumericTolerance } from '@examgraph/engine';
import { pageBitmapKey, renderPdfKey, resolveRenderPageMap } from '@examgraph/docparse';
import type { RenderPageMap } from '@examgraph/docparse';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { requestUser } from '../auth.js';
import {
  MAX_FILE_BYTES,
  MULTIPART_OVERHEAD_BYTES,
  SIGNED_URL_TTL_SECONDS,
} from '../config.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import { StatePatchSchema, defaultState, mergeState } from '../state.js';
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

const CreateCourseBody = z
  .object({
    name: z.string().trim().min(1).max(200),
    licenseAck: z.literal(true),
  })
  .strict();

const MAX_MULTIPART_ROUTE_BYTES = MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES;


const GraphQuery = z.object({ chapter: z.string().min(1).optional() });
const DocPageQuery = z.object({
  docId: z.string().min(1),
  page: z.string().regex(/^\d+$/).optional(),
  pages: z.string().min(1).optional(),
});
const MAX_BATCH_DOC_PAGES = 200;
const QuizQuery = z.object({
  usage: QuizUsageSchema.optional(),
  chapter: z.string().min(1).optional(),
  nodeId: z.string().min(1).optional(),
});
const GradeBody = z.object({ itemId: z.string().min(1), answer: z.string() }).strict();
const LearningEventsBody = z.array(LearningEventSchema);
const FileParams = z.object({ token: z.string().min(1) });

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

const PDF_PAGE_COUNT_CACHE_LIMIT = 128;
const pdfPageCountCache = new Map<string, number>();

async function countPdfPages(bytes: Uint8Array): Promise<number | null> {
  const hash = createHash('sha256').update(bytes).digest('hex');
  const cached = pdfPageCountCache.get(hash);
  if (cached !== undefined) return cached;

  let loadingTask: ReturnType<typeof getDocument> | null = null;
  let pdf: { numPages: number; destroy: () => Promise<void> } | null = null;
  try {
    // pdfjs-dist rejects Node Buffer instances even after .slice(), so copy into a plain Uint8Array.
    const data = new Uint8Array(bytes.byteLength);
    data.set(bytes);
    loadingTask = getDocument({ data, verbosity: 0 });
    pdf = (await loadingTask.promise) as unknown as {
      numPages: number;
      destroy: () => Promise<void>;
    };
    const count = pdf.numPages;
    if (!Number.isInteger(count) || count < 1) return null;
    if (pdfPageCountCache.size >= PDF_PAGE_COUNT_CACHE_LIMIT) {
      const oldest = pdfPageCountCache.keys().next();
      if (oldest.done !== true) pdfPageCountCache.delete(oldest.value);
    }
    pdfPageCountCache.set(hash, count);
    return count;
  } catch {
    return null;
  } finally {
    try {
      await pdf?.destroy();
    } catch {
      // 忽略关闭异常
    }
    try {
      await loadingTask?.destroy();
    } catch {
      // 忽略销毁异常
    }
  }
}

function parseDiagnostics(raw: unknown): DocDiagnostic[] {
  const parsed = z.array(DocDiagnosticSchema).safeParse(raw);
  return parsed.success ? parsed.data : [];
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

    if (query.pages !== undefined && query.page !== undefined) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'page 与 pages 不能同时传入', false);
    }
    if (query.pages !== undefined) {
      const tokens = query.pages
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '');
      if (tokens.length === 0 || tokens.length > MAX_BATCH_DOC_PAGES) {
        throw new ApiError(
          400,
          'INVALID_PAYLOAD',
          `pages 须包含 1–${MAX_BATCH_DOC_PAGES} 个正整数`,
          false,
        );
      }
      const uniquePages = new Set<number>();
      for (const token of tokens) {
        if (!/^\d+$/u.test(token)) {
          throw new ApiError(400, 'INVALID_PAYLOAD', 'pages 必须是逗号分隔的正整数', false);
        }
        const n = Number(token);
        if (!Number.isSafeInteger(n) || n < 1) {
          throw new ApiError(400, 'INVALID_PAYLOAD', 'pages 必须是正整数', false);
        }
        uniquePages.add(n);
      }
      const sortedPages = [...uniquePages].sort((a, b) => a - b);
      const batch = await withUserContext(pool, userId, async (client) => {
        const docCheck = await client.query<{ id: string }>(
          `select d.id from public.documents d
           join public.courses c on c.id = d.course_id
           where c.id = $1 and c.user_id = $2 and d.course_id = $1 and d.id = $3`,
          [params.id, userId, query.docId],
        );
        if (docCheck.rowCount === 0) throw ERROR_NOT_FOUND();
        const res = await client.query<{ layout: unknown }>(
          `select p.layout from public.doc_pages p
           join public.documents d on d.id = p.doc_id
           join public.courses c on c.id = d.course_id
           where c.id = $1 and c.user_id = $2 and d.course_id = $1 and p.doc_id = $3 and p.page = any($4::int[])
           order by p.page asc`,
          [params.id, userId, query.docId, sortedPages],
        );
        return res.rows.map((row) => DocPageSchema.parse(row.layout));
      });
      return reply.send({ pages: batch });
    }

    if (query.page === undefined) {
      throw new ApiError(400, 'INVALID_PAYLOAD', '必须提供 page 或 pages', false);
    }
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

  app.get('/api/v1/courses/:id/documents/:docId/pdf-info', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(
      z.object({ id: z.string().min(1), docId: z.string().min(1) }),
      request.params,
    );
    const info = await withUserContext(pool, userId, async (client) => {
      const res = await client.query<{
        id: string;
        kind: DocKind;
        pages: number;
        scanned: boolean | null;
        diagnostics: unknown;
        visible_count: string;
      }>(
        `select d.id, d.kind, d.pages, m.scanned, m.diagnostics,
                (select count(*) from public.doc_pages p where p.doc_id = d.id) as visible_count
         from public.documents d
         join public.courses c on c.id = d.course_id
         left join api.document_meta m on m.doc_id = d.id
         where d.id = $1 and d.course_id = $2 and c.user_id = $3`,
        [params.docId, params.id, userId],
      );
      const row = res.rows[0];
      if (row === undefined) throw ERROR_NOT_FOUND();
      const graphRes = await client.query<{ graph: unknown }>(
        'select graph from api.course_graphs where course_id = $1',
        [params.id],
      );
      let graphMismatch = false;
      const graphRow = graphRes.rows[0];
      if (graphRow !== undefined) {
        const parsedGraph = CourseGraphSchema.safeParse(graphRow.graph);
        if (parsedGraph.success) {
          graphMismatch =
            parsedGraph.data.docs.find((doc) => doc.docId === params.docId)?.layoutMismatch === true;
        }
      }
      return { row, graphMismatch };
    });

    const { row, graphMismatch } = info;
    const diagnostics = parseDiagnostics(row.diagnostics);
    const layoutMismatch =
      graphMismatch || diagnostics.some((diag) => diag.code === 'ratio_mismatch');
    const scanned = row.scanned === true;
    const visibleCount = Number(row.visible_count);
    const visiblePages = Number.isInteger(visibleCount) && visibleCount > 0 ? visibleCount : row.pages;
    const bitmaps = await objectStore.list(`${params.id}/page/${params.docId}/`);
    const hasBitmaps = bitmaps.length > 0;
    const exp = Math.floor(now().getTime() / 1000) + SIGNED_URL_TTL_SECONDS;

    let pdfUrl: string | null = null;
    let pageMap: RenderPageMap;
    if (row.kind === 'pdf') {
      pdfUrl = `/api/v1/files/${signFileToken({ courseId: params.id, docId: params.docId, exp }, signedUrlSecret)}`;
      pageMap = { kind: 'identity', visiblePages, pdfPages: row.pages };
    } else if (row.kind === 'pptx') {
      const rendered = await objectStore.get(renderPdfKey(params.id, params.docId));
      if (rendered === null) {
        pageMap = {
          kind: 'unknown',
          visiblePages,
          pdfPages: 0,
          reason: '渲染 PDF 不存在',
        };
      } else {
        const pdfPages = await countPdfPages(rendered.body);
        if (pdfPages === null) {
          pageMap = {
            kind: 'unknown',
            visiblePages,
            pdfPages: 0,
            reason: '渲染 PDF 页数读取失败',
          };
        } else {
          pageMap = resolveRenderPageMap(
            { slides: Array.from({ length: visiblePages }, (_, index) => ({ position: index + 1 })) },
            pdfPages,
          );
          if (pageMap.kind === 'identity') {
            pdfUrl = `/api/v1/files/${signFileToken(
              { courseId: params.id, docId: params.docId, exp, variant: 'render' },
              signedUrlSecret,
            )}`;
          }
        }
      }
    } else {
      pageMap = {
        kind: 'unknown',
        visiblePages,
        pdfPages: 0,
        reason: '独立图片文档无 PDF 渲染件',
      };
    }

    return reply.send({
      docId: row.id,
      kind: row.kind,
      pages: visiblePages,
      pdfUrl,
      hasBitmaps,
      layoutMismatch,
      scanned,
      diagnostics,
      pageMap,
    });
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
      // 同一 (userId, courseId) 串行化读改写，防止滚动/练习/完成并发 POST /state 发生 READ COMMITTED 丢更新
      await client.query('select pg_advisory_xact_lock(hashtextextended($1::text, 0))', [
        `user_study_state:${userId}:${params.id}`,
      ]);
      const prevRes = await client.query<{ state: unknown }>(
        'select state from api.user_study_state where user_id=$1 and course_id=$2 for update',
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
      const entries = Object.entries(next.nodeStates);
      if (entries.length > 0) {
        const nodeIds: string[] = [];
        const probs: number[] = [];
        const sources: string[] = [];
        const updatedAts: Date[] = [];
        for (const [nodeId, nodeState] of entries) {
          const parsedAt = new Date(nodeState.updatedAt);
          nodeIds.push(nodeId);
          probs.push(nodeState.p);
          sources.push(nodeState.source);
          updatedAts.push(Number.isNaN(parsedAt.getTime()) ? now() : parsedAt);
        }
        await client.query(
          `insert into public.user_node_state(user_id,course_id,node_id,p,source,updated_at)
           select $1::text,$2::text,u.node_id,u.p,u.source::public.node_state_source,u.updated_at
           from unnest($3::text[],$4::double precision[],$5::text[],$6::timestamptz[])
                as u(node_id,p,source,updated_at)
           join public.nodes n on n.course_id=$2::text and n.id=u.node_id
           on conflict (user_id,course_id,node_id)
           do update set p=excluded.p, source=excluded.source, updated_at=excluded.updated_at`,
          [userId, params.id, nodeIds, probs, sources, updatedAts],
        );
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
          `insert into public.learning_events(user_id,course_id,node_id,mode,action,seconds,at)
           values($1,$2,$3,$4,$5,$6,$7)`,
          [userId, params.id, event.nodeId, event.mode, event.action, event.seconds, new Date(event.at)],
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
       where d.id = $1 and d.course_id = $2
         and not exists (select 1 FROM api.course_deletions cd where cd.course_id = c.id)
         and not exists (select 1 FROM api.user_deletions ud where ud.user_id = c.user_id)`,
      [payload.docId, payload.courseId],
    );
    const row = res.rows[0];
    if (row === undefined) throw ERROR_NOT_FOUND();
    const isRender = payload.variant === 'render';
    const key = isRender ? renderPdfKey(payload.courseId, payload.docId) : row.storage_key;
    const stored = await objectStore.get(key);
    if (stored === null) throw ERROR_NOT_FOUND();
    return reply
      .header('content-type', isRender ? 'application/pdf' : contentTypeForKind(row.kind))
      .header('cache-control', 'private, max-age=300')
      .send(Buffer.from(stored.body));
  });
}
