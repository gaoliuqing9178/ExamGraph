/**
 * API-02 讲义接口与优先生成队列（§7.1、§1.3、§5.4，D7/D10 裁决）。
 *
 * - GET /api/v1/courses/:id/lectures/:nodeId：已就绪（含 degraded）返回 200 Lecture；
 *   未就绪立即返回 202 `{ status: 'pending' | 'queued' | 'running', jobId? }`，不阻塞；
 *   跨账号或课程/节点不存在返回 404。
 * - POST /api/v1/courses/:id/lectures/:nodeId/rewrite：可选 `{ reason? }`（严格校验），
 *   返回 202 `{ jobId }`。同节点通过 Postgres `pg_advisory_xact_lock` 做原子在途去重，
 *   并发提交仅建 1 条任务与 1 次生成；完成后或失败后可再次合法重写；失败保留旧讲义并
 *   写 `asset_failed` 事件。
 * - enqueueLectureBatch：图谱就绪后按 `Plan.tasks` 主线顺序去重（无 Plan 时按权重降序
 *   + hard∪soft 拓扑序平手决胜）选取前 5 个节点，前 3 个优先以并发 3 启动，逐节点落库并
 *   记录 `graphReadyAt` / `firstReadyAt` / `top3ReadyAt` / `top5ReadyAt` 与 `asset_ready`。
 * - 默认生成器复用 AGENT-08 `generateLecture`；未注入 LLM 客户端时自然降级为合规原文大纲。
 * - D10 口径：不新增讲义手动编辑 PATCH 接口（留待对应 WEB 批次）。
 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { generateLecture } from '@examgraph/agent';
import type { S8NodeInput, S8Prerequisite, StageClient, TermEntry } from '@examgraph/agent';
import { CourseGraphSchema, DocPageSchema, LectureSchema, PlanSchema } from '@examgraph/schema';
import type {
  CourseGraph,
  DocPage,
  KnowledgeNode,
  Lecture,
  Plan,
} from '@examgraph/schema';

import { requestUser } from '../auth.js';
import { monthKey, quotaResetAt } from '../config.js';
import type { QuotaConfig } from '../config.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import { appendEvent } from '../workers/ledger.js';

export const FIRST_SCREEN_LECTURE_COUNT = 3;
export const DEFAULT_INITIAL_LECTURE_COUNT = 5;
export const DEFAULT_LECTURE_CONCURRENCY = 3;

export interface LectureGeneratorContext {
  pool: Pool;
  userId: string;
  courseId: string;
  jobId: string;
  node: S8NodeInput;
  graph: CourseGraph;
  pages: readonly DocPage[];
  prerequisites: readonly S8Prerequisite[];
  glossary: readonly TermEntry[];
  reason?: string;
}

export type LectureGenerator = (ctx: LectureGeneratorContext) => Promise<Lecture>;

export interface LectureRouteDeps {
  pool: Pool;
  quota: QuotaConfig;
  now: () => Date;
  lectureClient?: StageClient;
  lectureGenerator?: LectureGenerator;
  trackTask?: (task: Promise<void>) => void;
}

export interface LectureBatchNodeTiming {
  nodeId: string;
  startedAt: string;
  readyAt?: string;
  elapsedMs: number;
  status: 'ready' | 'degraded' | 'failed';
  error?: string;
}

export interface LectureBatchOutcome {
  jobId: string;
  courseId: string;
  nodeIds: string[];
  graphReadyAt: string;
  firstReadyAt?: string;
  top3ReadyAt?: string;
  top5ReadyAt?: string;
  firstElapsedMs?: number;
  top3ElapsedMs?: number;
  top5ElapsedMs?: number;
  nodes: LectureBatchNodeTiming[];
  failedCount: number;
}

export interface LectureBatchHandle {
  jobId: string;
  nodeIds: string[];
  done: Promise<LectureBatchOutcome>;
}

export interface EnqueueLectureBatchOptions {
  pool: Pool;
  userId: string;
  courseId: string;
  plan?: Plan | null;
  count?: number;
  concurrency?: number;
  graphReadyAt?: Date;
  now?: () => Date;
  lectureClient?: StageClient;
  generator?: LectureGenerator;
}

const ParamsLecture = z.object({
  id: z.string().min(1),
  nodeId: z.string().min(1),
});

const RewriteBody = z
  .object({
    reason: z.string().max(1000).optional(),
  })
  .strict();

const NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

function safeErrorLabel(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof Error && error.name !== '') return error.name;
  return 'LECTURE_GENERATION_FAILED';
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

function topologicalRank(graph: CourseGraph): Map<string, number> {
  const chapterOrder = new Map(graph.chapters.map((chapter) => [chapter.id, chapter.order]));
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const ids = [...nodeById.keys()];
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  const outgoing = new Map<string, string[]>();

  for (const edge of graph.edges) {
    if (edge.type !== 'hard' && edge.type !== 'soft') continue;
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    if (edge.source === edge.target) continue;
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge.target);
    outgoing.set(edge.source, list);
  }

  const cmp = (a: string, b: string): number => {
    const chA = chapterOrder.get(nodeById.get(a)?.chapterId ?? '') ?? Number.MAX_SAFE_INTEGER;
    const chB = chapterOrder.get(nodeById.get(b)?.chapterId ?? '') ?? Number.MAX_SAFE_INTEGER;
    if (chA !== chB) return chA - chB;
    return a.localeCompare(b);
  };

  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0);
  const rank = new Map<string, number>();
  let index = 0;

  while (queue.length > 0) {
    queue.sort(cmp);
    const current = queue.shift();
    if (current === undefined) break;
    rank.set(current, index);
    index += 1;
    for (const next of outgoing.get(current) ?? []) {
      const remaining = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  // 若图含环，剩余节点按章序与 ID 稳定追加
  const remaining = ids.filter((id) => !rank.has(id)).sort(cmp);
  for (const id of remaining) {
    rank.set(id, index);
    index += 1;
  }
  return rank;
}

/**
 * 选取首批优先生成讲义的节点 ID：
 * - 有 Plan 时按 `plan.tasks` 主线顺序去重取前 count 个；
 * - 无 Plan 或主线不足 count 个时，按 `weight.value` 降序 + hard∪soft 拓扑序 + 章序 + ID 补齐。
 */
export function selectPriorityLectureNodes(
  graph: CourseGraph,
  plan?: Plan | null,
  count = DEFAULT_INITIAL_LECTURE_COUNT,
): string[] {
  const limit = Math.max(0, Math.floor(count));
  if (limit === 0 || graph.nodes.length === 0) return [];

  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const selected: string[] = [];
  const seen = new Set<string>();

  if (plan !== undefined && plan !== null) {
    for (const task of plan.tasks) {
      if (selected.length >= limit) break;
      if (!nodeById.has(task.nodeId) || seen.has(task.nodeId)) continue;
      seen.add(task.nodeId);
      selected.push(task.nodeId);
    }
  }

  if (selected.length < limit) {
    const chapterOrder = new Map(graph.chapters.map((chapter) => [chapter.id, chapter.order]));
    const topo = topologicalRank(graph);
    const candidates = graph.nodes
      .filter((node) => !seen.has(node.id))
      .sort((a, b) => {
        if (b.weight.value !== a.weight.value) return b.weight.value - a.weight.value;
        const topoDiff = (topo.get(a.id) ?? 0) - (topo.get(b.id) ?? 0);
        if (topoDiff !== 0) return topoDiff;
        const chDiff =
          (chapterOrder.get(a.chapterId) ?? Number.MAX_SAFE_INTEGER) -
          (chapterOrder.get(b.chapterId) ?? Number.MAX_SAFE_INTEGER);
        if (chDiff !== 0) return chDiff;
        return a.id.localeCompare(b.id);
      });
    for (const node of candidates) {
      if (selected.length >= limit) break;
      selected.push(node.id);
    }
  }

  return selected;
}

/** 按输入优先级顺序派发并发工作槽：保证前三节点最先占槽，单节点失败不中断其余节点。 */
export async function runWithPriorityConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  if (items.length === 0) return results;

  const limit = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  let cursor = 0;

  const runner = async (): Promise<void> => {
    while (true) {
      const idx = cursor;
      if (idx >= items.length) return;
      cursor += 1;
      const item = items[idx]!;
      try {
        const value = await worker(item, idx);
        results[idx] = { status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, () => runner()));
  return results;
}

function buildPrerequisitesForNode(graph: CourseGraph, nodeId: string): S8Prerequisite[] {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const result: S8Prerequisite[] = [];
  const seen = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.type === 'related' || edge.target !== nodeId) continue;
    if (seen.has(edge.source)) continue;
    const source = nodeById.get(edge.source);
    if (source === undefined) continue;
    seen.add(edge.source);
    result.push({
      nodeId: source.id,
      title: source.title,
      ...(source.summary === '' ? {} : { summary: source.summary }),
    });
  }
  return result;
}

function buildGlossaryFromGraph(graph: CourseGraph): TermEntry[] {
  const entries: TermEntry[] = [];
  const seen = new Set<string>();
  for (const node of graph.nodes) {
    for (const term of node.terms) {
      const key = term.term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(term);
    }
  }
  return entries;
}

function nodeToS8Input(node: KnowledgeNode): S8NodeInput {
  return {
    id: node.id,
    chapterId: node.chapterId,
    title: node.title,
    summary: node.summary,
    nodeType: node.nodeType,
    difficulty: node.difficulty,
    terms: node.terms,
    pageSpan: node.pageSpan,
    evidence: node.evidence,
  };
}

/** 复用 AGENT-08 `generateLecture` 的默认生成器；无 LLM 客户端时降级为合规原文大纲。 */
export function createDefaultLectureGenerator(client?: StageClient): LectureGenerator {
  return async (ctx) => {
    const result = await generateLecture(
      {
        node: ctx.node,
        pages: ctx.pages,
        prerequisites: ctx.prerequisites,
        glossary: ctx.glossary,
        courseName: ctx.graph.name,
      },
      client,
      { courseId: ctx.courseId, jobId: ctx.jobId },
    );
    return result.lecture;
  };
}

async function assertCourseAndNode(
  client: PoolClient,
  userId: string,
  courseId: string,
  nodeId: string,
): Promise<void> {
  const owned = await client.query<{ id: string }>(
    `select n.id
     from public.nodes n
     join public.courses c on c.id = n.course_id
     where c.id = $1 and c.user_id = $2 and n.id = $3`,
    [courseId, userId, nodeId],
  );
  if (owned.rowCount === 0) throw NOT_FOUND();
}

async function loadGraphAndPages(
  client: PoolClient,
  courseId: string,
): Promise<{ graph: CourseGraph; pages: DocPage[] }> {
  const graphRes = await client.query<{ graph: unknown }>(
    'select graph from api.course_graphs where course_id = $1',
    [courseId],
  );
  const rawGraph = graphRes.rows[0]?.graph;
  if (rawGraph === undefined) throw NOT_FOUND();
  const graph = CourseGraphSchema.parse(rawGraph);

  const pageRes = await client.query<{ layout: unknown }>(
    `select p.layout
     from public.doc_pages p
     join public.documents d on d.id = p.doc_id
     where d.course_id = $1
     order by p.doc_id asc, p.page asc`,
    [courseId],
  );
  const pages: DocPage[] = [];
  for (const row of pageRes.rows) {
    const parsed = DocPageSchema.safeParse(row.layout);
    if (parsed.success) pages.push(parsed.data);
  }
  return { graph, pages };
}

async function persistLecture(
  client: PoolClient,
  courseId: string,
  nodeId: string,
  lecture: Lecture,
): Promise<void> {
  await client.query(
    `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status, updated_at)
     values($1, $2, $3, $4::jsonb, $5, $6, now())
     on conflict (course_id, node_id) do update
     set content_hash = excluded.content_hash,
         payload = excluded.payload,
         source_coverage = excluded.source_coverage,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    [
      courseId,
      nodeId,
      lecture.contentHash,
      JSON.stringify(lecture),
      lecture.sourceCoverage,
      lecture.status,
    ],
  );
}

async function assertMonthlyTokenQuota(
  client: PoolClient,
  userId: string,
  quota: QuotaConfig,
  at: Date,
): Promise<void> {
  const month = monthKey(at);
  const usageRes = await client.query<{ tokens: string }>(
    'select tokens from api.monthly_usage where user_id = $1 and month = $2',
    [userId, month],
  );
  const usedTokens = Number(usageRes.rows[0]?.tokens ?? 0);
  if (usedTokens >= quota.monthlyTokens) {
    const resetsAt = quotaResetAt(at);
    throw new ApiError(
      422,
      'TOKEN_BUDGET_EXCEEDED',
      `本月 Token 额度已耗尽，将于 ${resetsAt} 恢复`,
      true,
      { kind: 'tokens', used: usedTokens, limit: quota.monthlyTokens, resetsAt },
    );
  }
}

function lectureUrl(courseId: string, nodeId: string): string {
  return `/api/v1/courses/${encodeURIComponent(courseId)}/lectures/${encodeURIComponent(nodeId)}`;
}

async function markJobRunning(
  pool: Pool,
  userId: string,
  jobId: string,
): Promise<boolean> {
  return withUserContext(pool, userId, async (client) => {
    const updated = await client.query(
      "update public.jobs set status = 'running' where id = $1 and status = 'queued' returning id",
      [jobId],
    );
    return (updated.rowCount ?? 0) > 0;
  });
}

async function executeRewriteJob(options: {
  pool: Pool;
  userId: string;
  courseId: string;
  jobId: string;
  nodeId: string;
  graph: CourseGraph;
  pages: readonly DocPage[];
  reason?: string;
  generator: LectureGenerator;
}): Promise<void> {
  const { pool, userId, courseId, jobId, nodeId, graph, pages, reason, generator } = options;
  try {
    const started = await markJobRunning(pool, userId, jobId);
    if (!started) return;

    const node = graph.nodes.find((entry) => entry.id === nodeId);
    if (node === undefined) throw new Error('NODE_NOT_FOUND');

    const rawLecture = await generator({
      pool,
      userId,
      courseId,
      jobId,
      node: nodeToS8Input(node),
      graph,
      pages,
      prerequisites: buildPrerequisitesForNode(graph, nodeId),
      glossary: buildGlossaryFromGraph(graph),
      ...(reason === undefined ? {} : { reason }),
    });
    const lecture = LectureSchema.parse(rawLecture);
    if (lecture.nodeId !== nodeId) {
      throw new Error('LECTURE_NODE_ID_MISMATCH');
    }

    await withUserContext(pool, userId, async (client) => {
      const stateRes = await client.query<{ status: string }>(
        'select status from public.jobs where id = $1 for update',
        [jobId],
      );
      if (stateRes.rows[0]?.status === 'cancelled') return;

      await persistLecture(client, courseId, nodeId, lecture);
      await client.query(
        "update public.jobs set status = 'done', progress = 1 where id = $1",
        [jobId],
      );
      await appendEvent(client, jobId, 'asset_ready', {
        kind: 'lecture',
        nodeId,
        url: lectureUrl(courseId, nodeId),
        status: lecture.status,
      });
    });
  } catch (error) {
    const code = safeErrorLabel(error);
    try {
      await withUserContext(pool, userId, async (client) => {
        const stateRes = await client.query<{ status: string }>(
          'select status from public.jobs where id = $1 for update',
          [jobId],
        );
        if (stateRes.rows[0]?.status === 'cancelled') return;

        await client.query(
          "update public.jobs set status = 'failed', error = $2::jsonb where id = $1",
          [jobId, JSON.stringify({ code, message: '讲义生成失败，已保留原内容' })],
        );
        await appendEvent(client, jobId, 'asset_failed', {
          kind: 'lecture',
          nodeId,
          reason: code,
        });
      });
    } catch {
      // 连接池关闭或清理期间忽略收尾异常，避免未处理 Promise 拒绝
    }
  }
}

/**
 * 图谱就绪后按优先级入队首批讲义生成（默认前 5 个，前 3 个先行），立即返回 handle 不阻塞。
 */
export async function enqueueLectureBatch(
  options: EnqueueLectureBatchOptions,
): Promise<LectureBatchHandle> {
  const {
    pool,
    userId,
    courseId,
    count = DEFAULT_INITIAL_LECTURE_COUNT,
    concurrency = DEFAULT_LECTURE_CONCURRENCY,
  } = options;
  const now = options.now ?? (() => new Date());
  const graphReadyDate = options.graphReadyAt ?? now();
  const graphReadyMs = graphReadyDate.getTime();
  const graphReadyAt = graphReadyDate.toISOString();
  const generator = options.generator ?? createDefaultLectureGenerator(options.lectureClient);

  const setup = await withUserContext(pool, userId, async (client) => {
    const owned = await client.query<{ id: string }>(
      'select id from public.courses where id = $1 and user_id = $2',
      [courseId, userId],
    );
    if (owned.rowCount === 0) throw NOT_FOUND();

    const { graph, pages } = await loadGraphAndPages(client, courseId);
    let plan: Plan | null = options.plan ?? null;
    if (options.plan === undefined) {
      const planRes = await client.query<{ payload: unknown }>(
        `select payload
         from public.plans
         where user_id = $1 and course_id = $2
         order by created_at desc, id desc
         limit 1`,
        [userId, courseId],
      );
      const rawPlan = planRes.rows[0]?.payload;
      if (rawPlan !== undefined) {
        const parsedPlan = PlanSchema.safeParse(rawPlan);
        if (parsedPlan.success) plan = parsedPlan.data;
      }
    }

    const nodeIds = uniqueStrings(selectPriorityLectureNodes(graph, plan, count));
    const jobId = `j_${randomUUID()}`;
    await client.query(
      `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
       values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
      [
        jobId,
        courseId,
        JSON.stringify({
          task: 'lecture_batch',
          nodeIds,
          graphReadyAt,
        }),
      ],
    );
    return { jobId, nodeIds, graph, pages };
  });

  const { jobId, nodeIds, graph, pages } = setup;
  const done = (async (): Promise<LectureBatchOutcome> => {
    const glossary = buildGlossaryFromGraph(graph);
    const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
    const timings = new Map<string, LectureBatchNodeTiming>();
    const readySet = new Set<string>();
    const top3Ids = nodeIds.slice(0, Math.min(FIRST_SCREEN_LECTURE_COUNT, nodeIds.length));
    let completed = 0;
    let failedCount = 0;
    let firstReadyAt: string | undefined;
    let firstElapsedMs: number | undefined;
    let top3ReadyAt: string | undefined;
    let top3ElapsedMs: number | undefined;
    let top5ReadyAt: string | undefined;
    let top5ElapsedMs: number | undefined;

    const buildOutcome = (): LectureBatchOutcome => ({
      jobId,
      courseId,
      nodeIds,
      graphReadyAt,
      ...(firstReadyAt === undefined ? {} : { firstReadyAt }),
      ...(firstElapsedMs === undefined ? {} : { firstElapsedMs }),
      ...(top3ReadyAt === undefined ? {} : { top3ReadyAt }),
      ...(top3ElapsedMs === undefined ? {} : { top3ElapsedMs }),
      ...(top5ReadyAt === undefined ? {} : { top5ReadyAt }),
      ...(top5ElapsedMs === undefined ? {} : { top5ElapsedMs }),
      nodes: nodeIds
        .map((id) => timings.get(id))
        .filter((entry): entry is LectureBatchNodeTiming => entry !== undefined),
      failedCount,
    });

    if (nodeIds.length === 0) {
      await withUserContext(pool, userId, async (client) => {
        await client.query(
          "update public.jobs set status = 'done', progress = 1, checkpoint = coalesce(checkpoint,'{}'::jsonb) || $2::jsonb where id = $1 and status <> 'cancelled'",
          [jobId, JSON.stringify({ timings: buildOutcome() })],
        );
      });
      return buildOutcome();
    }

    const started = await markJobRunning(pool, userId, jobId);
    if (!started) return buildOutcome();

    await runWithPriorityConcurrency(nodeIds, concurrency, async (nodeId) => {
      const startDate = now();
      const startMs = startDate.getTime();
      const startedAt = startDate.toISOString();
      try {
        const node = nodeById.get(nodeId);
        if (node === undefined) throw new Error('NODE_NOT_FOUND');

        const rawLecture = await generator({
          pool,
          userId,
          courseId,
          jobId,
          node: nodeToS8Input(node),
          graph,
          pages,
          prerequisites: buildPrerequisitesForNode(graph, nodeId),
          glossary,
        });
        const lecture = LectureSchema.parse(rawLecture);
        if (lecture.nodeId !== nodeId) {
          throw new Error('LECTURE_NODE_ID_MISMATCH');
        }

        const finishDate = now();
        const finishMs = finishDate.getTime();
        const readyAt = finishDate.toISOString();
        completed += 1;
        readySet.add(nodeId);
        timings.set(nodeId, {
          nodeId,
          startedAt,
          readyAt,
          elapsedMs: Math.max(0, finishMs - startMs),
          status: lecture.status === 'degraded' ? 'degraded' : 'ready',
        });

        if (firstReadyAt === undefined) {
          firstReadyAt = readyAt;
          firstElapsedMs = Math.max(0, finishMs - graphReadyMs);
        }
        if (top3ReadyAt === undefined && top3Ids.every((id) => readySet.has(id))) {
          top3ReadyAt = readyAt;
          top3ElapsedMs = Math.max(0, finishMs - graphReadyMs);
        }
        if (top5ReadyAt === undefined && nodeIds.every((id) => readySet.has(id))) {
          top5ReadyAt = readyAt;
          top5ElapsedMs = Math.max(0, finishMs - graphReadyMs);
        }

        const progress = completed / nodeIds.length;
        await withUserContext(pool, userId, async (client) => {
          const stateRes = await client.query<{ status: string }>(
            'select status from public.jobs where id = $1 for update',
            [jobId],
          );
          if (stateRes.rows[0]?.status === 'cancelled') return;

          await persistLecture(client, courseId, nodeId, lecture);
          await client.query(
            `update public.jobs
             set progress = $2,
                 checkpoint = coalesce(checkpoint,'{}'::jsonb) || $3::jsonb
             where id = $1`,
            [jobId, progress, JSON.stringify({ timings: buildOutcome() })],
          );
          await appendEvent(client, jobId, 'asset_ready', {
            kind: 'lecture',
            nodeId,
            url: lectureUrl(courseId, nodeId),
            status: lecture.status,
            readyAt,
          });
        });
      } catch (error) {
        const code = safeErrorLabel(error);
        const failMs = now().getTime();
        completed += 1;
        failedCount += 1;
        timings.set(nodeId, {
          nodeId,
          startedAt,
          elapsedMs: Math.max(0, failMs - startMs),
          status: 'failed',
          error: code,
        });
        const progress = completed / nodeIds.length;
        try {
          await withUserContext(pool, userId, async (client) => {
            const stateRes = await client.query<{ status: string }>(
              'select status from public.jobs where id = $1 for update',
              [jobId],
            );
            if (stateRes.rows[0]?.status === 'cancelled') return;

            await client.query(
              `update public.jobs
               set progress = $2,
                   checkpoint = coalesce(checkpoint,'{}'::jsonb) || $3::jsonb
               where id = $1`,
              [jobId, progress, JSON.stringify({ timings: buildOutcome() })],
            );
            await appendEvent(client, jobId, 'asset_failed', {
              kind: 'lecture',
              nodeId,
              reason: code,
            });
          });
        } catch {
          // 清理期间忽略收尾异常
        }
      }
    });

    const outcome = buildOutcome();
    const finalStatus = failedCount === nodeIds.length ? 'failed' : 'done';
    try {
      await withUserContext(pool, userId, async (client) => {
        await client.query(
          `update public.jobs
           set status = $2,
               progress = 1,
               checkpoint = coalesce(checkpoint,'{}'::jsonb) || $3::jsonb
           where id = $1 and status <> 'cancelled'`,
          [jobId, finalStatus, JSON.stringify({ timings: outcome })],
        );
      });
    } catch {
      // 清理期间忽略收尾异常
    }
    return outcome;
  })();

  return { jobId, nodeIds, done };
}

export function registerLectureRoutes(app: FastifyInstance, deps: LectureRouteDeps): void {
  const { pool, quota, now } = deps;
  const generator = deps.lectureGenerator ?? createDefaultLectureGenerator(deps.lectureClient);

  app.get('/api/v1/courses/:id/lectures', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(z.object({ id: z.string().min(1) }), request.params);

    const payload = await withUserContext(pool, userId, async (client) => {
      const courseRes = await client.query<{ id: string }>(
        'select id from public.courses where id = $1 and user_id = $2',
        [params.id, userId],
      );
      if (courseRes.rowCount === 0) throw NOT_FOUND();

      const rows = await client.query<{ node_id: string; payload: unknown; updated_at: Date | string }>(
        `select l.node_id, l.payload, l.updated_at
         from public.lectures l
         join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
         join public.courses c on c.id = n.course_id
         where c.id = $1 and c.user_id = $2 and n.course_id = $1
         order by l.node_id asc`,
        [params.id, userId],
      );
      const lectures: Lecture[] = [];
      const generatedAtByNode: Record<string, string> = {};
      for (const row of rows.rows) {
        lectures.push(LectureSchema.parse(row.payload));
        const updatedDate = new Date(row.updated_at);
        if (!Number.isNaN(updatedDate.getTime())) {
          generatedAtByNode[row.node_id] = updatedDate.toUTCString();
        }
      }
      return { lectures, generatedAtByNode };
    });

    return reply.code(200).send(payload);
  });

  app.get('/api/v1/courses/:id/lectures/:nodeId', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsLecture, request.params);

    const outcome = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);

      const lectureRes = await client.query<{ payload: unknown; updated_at: Date | string }>(
        'select payload, updated_at from public.lectures where course_id = $1 and node_id = $2',
        [params.id, params.nodeId],
      );
      const row = lectureRes.rows[0];
      if (row !== undefined) {
        return {
          kind: 'ready' as const,
          lecture: LectureSchema.parse(row.payload),
          updatedAt: row.updated_at,
        };
      }

      const activeRes = await client.query<{ id: string; status: string }>(
        `select id, status
         from public.jobs
         where kind = 'content'
           and course_id = $1
           and status in ('queued', 'running')
           and (
             checkpoint->>'nodeId' = $2
             or (checkpoint->'nodeIds') @> to_jsonb($2::text)
           )
         order by id desc
         limit 1`,
        [params.id, params.nodeId],
      );
      const active = activeRes.rows[0];
      if (active !== undefined) {
        return {
          kind: 'pending' as const,
          status: active.status === 'running' ? ('running' as const) : ('queued' as const),
          jobId: active.id,
        };
      }
      return { kind: 'pending' as const, status: 'pending' as const };
    });

    if (outcome.kind === 'ready') {
      const updatedDate = new Date(outcome.updatedAt);
      if (!Number.isNaN(updatedDate.getTime())) {
        void reply.header('last-modified', updatedDate.toUTCString());
      }
      return reply.code(200).send(outcome.lecture);
    }
    return reply.code(202).send({
      status: outcome.status,
      ...(outcome.jobId === undefined ? {} : { jobId: outcome.jobId }),
    });
  });

  app.post('/api/v1/courses/:id/lectures/:nodeId/rewrite', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsLecture, request.params);
    const bodyInput: unknown = request.body === undefined ? {} : request.body;
    const body = parseInput(RewriteBody, bodyInput);
    const at = now();

    const lockKey = `lecture_rewrite:${params.id}:${params.nodeId}`;
    const result = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);
      await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey]);

      const existing = await client.query<{ id: string }>(
        `select id
         from public.jobs
         where kind = 'content'
           and course_id = $1
           and status in ('queued', 'running')
           and checkpoint->>'task' = 'lecture_rewrite'
           and checkpoint->>'nodeId' = $2
         limit 1`,
        [params.id, params.nodeId],
      );
      const existingId = existing.rows[0]?.id;
      if (existingId !== undefined) {
        return { created: false as const, jobId: existingId };
      }

      await assertMonthlyTokenQuota(client, userId, quota, at);
      const { graph, pages } = await loadGraphAndPages(client, params.id);
      const jobId = `j_${randomUUID()}`;
      await client.query(
        `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
         values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
        [
          jobId,
          params.id,
          JSON.stringify({
            task: 'lecture_rewrite',
            nodeId: params.nodeId,
            ...(body.reason === undefined ? {} : { reason: body.reason }),
          }),
        ],
      );
      return { created: true as const, jobId, graph, pages };
    });

    if (result.created) {
      const task = executeRewriteJob({
        pool,
        userId,
        courseId: params.id,
        jobId: result.jobId,
        nodeId: params.nodeId,
        graph: result.graph,
        pages: result.pages,
        ...(body.reason === undefined ? {} : { reason: body.reason }),
        generator,
      });
      deps.trackTask?.(task);
    }

    return reply.code(202).send({ jobId: result.jobId });
  });
}
