/**
 * AGENT-09 —— §7.1 图表接口、内容哈希复用、L2 变体配额与 L1 批量预生成（§5.10、§11.2、D9 裁决）。
 *
 * - GET /api/v1/courses/:id/diagrams/:nodeId（?seq=）：返回 200 DiagramSpec（附 D9 锚定计数头
 *   `x-diagram-seq`、`x-diagram-status`、`x-diagram-svg-url`、`x-diagram-anchor-hits`、
 *   `x-diagram-anchor-total`）；未就绪且未指定 seq 返回 202 `{ status, jobId? }`；
 *   跨账号/不存在/指定不存在 seq 返回 404。
 * - GET /api/v1/courses/:id/diagrams/:nodeId/svg（?seq=）：Bearer 鉴权直出独立 SVG
 *   （`image/svg+xml; charset=utf-8` + `nosniff`）。
 * - POST /api/v1/courses/:id/diagrams/:nodeId（`{ variant?: boolean }`）：
 *   - 经 `pg_advisory_xact_lock` 做同节点原子去重；
 *   - 普通请求（`variant !== true`）：同节点同内容哈希（nodeId+lectureHash+promptVersion+0）
 *     直接复用已有记录（零新任务、零 LLM 调用），在途同哈希请求返回同一 jobId；
 *   - 显式变体（`variant === true`）：按 §11.2 L2 开关门禁（默认开，可经 `ENABLE_DIAGRAM_VARIANTS=0`
 *     或 `ServerOptions.diagramVariantsEnabled` 关闭）；单节点最多 3 张（seq 0..2），超限 422。
 * - enqueueDiagramBatch：按 `plan.design.diagramQueue` 优先预生成 top-12，保证 I9（每个 required
 *   节点最终落库为 `verified` 或 `degraded`）并推送 `asset_ready` / `asset_failed(degraded=true)`。
 */
import { createHash, randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {
  S11_PROMPT_VERSION,
  generateDiagramForNode,
  type S11DiagramResult,
  type S11NodeInput,
  type StageClient,
} from '@examgraph/agent';
import { validateDiagramSpec } from '@examgraph/media';
import {
  CourseGraphSchema,
  DiagramSpecSchema,
  DocPageSchema,
  LectureSchema,
  PlanSchema,
  type CourseGraph,
  type DiagramSpec,
  type DocPage,
  type KnowledgeNode,
  type Lecture,
  type Plan,
} from '@examgraph/schema';

type PlanJudgment = Plan['design']['judgments'][number];

import { requestUser } from '../auth.js';
import { monthKey, quotaResetAt, type QuotaConfig } from '../config.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import type { ObjectStore } from '../storage.js';
import { appendEvent } from '../workers/ledger.js';

export const MAX_DIAGRAM_VARIANTS = 3;
export const DEFAULT_INITIAL_DIAGRAM_COUNT = 12;
export const DEFAULT_DIAGRAM_CONCURRENCY = 2;

export interface DiagramGeneratorContext {
  pool: Pool;
  userId: string;
  courseId: string;
  jobId: string;
  node: S11NodeInput;
  lecture: Lecture;
  pages: readonly DocPage[];
  confusion?: number;
  dominantFactor?: string;
  variantIndex: number;
}

export type DiagramGenerator = (ctx: DiagramGeneratorContext) => Promise<S11DiagramResult>;

export interface DiagramRouteDeps {
  pool: Pool;
  objectStore: ObjectStore;
  quota: QuotaConfig;
  now: () => Date;
  diagramClient?: StageClient;
  diagramGenerator?: DiagramGenerator;
  diagramVariantsEnabled?: boolean;
  trackTask?: (task: Promise<void>) => void;
}

export interface EnqueueDiagramBatchOptions {
  pool: Pool;
  objectStore: ObjectStore;
  userId: string;
  courseId: string;
  plan?: Plan | null;
  count?: number;
  concurrency?: number;
  diagramClient?: StageClient;
  generator?: DiagramGenerator;
  now?: () => Date;
}

export interface DiagramBatchOutcome {
  jobId: string;
  courseId: string;
  nodeIds: string[];
  verifiedCount: number;
  degradedCount: number;
  failedCount: number;
}

export interface DiagramBatchHandle {
  jobId: string;
  nodeIds: string[];
  done: Promise<DiagramBatchOutcome>;
}

const ParamsDiagram = z.object({
  id: z.string().min(1),
  nodeId: z.string().min(1),
});

const QuerySeq = z.object({
  seq: z.string().regex(/^\d+$/).optional(),
});

const GenerateDiagramBody = z
  .object({
    variant: z.boolean().optional(),
  })
  .strict();

const NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

function safeErrorLabel(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof Error && error.name !== '') return error.name;
  return 'DIAGRAM_GENERATION_FAILED';
}

function parseSeqParam(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const seq = Number(raw);
  if (!Number.isSafeInteger(seq) || seq < 0) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'seq 必须是非负整数', false);
  }
  return seq;
}

export function diagramSvgKey(courseId: string, nodeId: string, seq: number): string {
  return `${courseId}/diagrams/${nodeId}-${seq}.svg`;
}

export function diagramUrl(courseId: string, nodeId: string, seq?: number): string {
  const base = `/api/v1/courses/${encodeURIComponent(courseId)}/diagrams/${encodeURIComponent(nodeId)}`;
  return seq === undefined ? base : `${base}?seq=${seq}`;
}

export function diagramSvgUrl(courseId: string, nodeId: string, seq: number): string {
  return `/api/v1/courses/${encodeURIComponent(courseId)}/diagrams/${encodeURIComponent(nodeId)}/svg?seq=${seq}`;
}

export function computeExpectedDiagramHash(
  nodeId: string,
  lectureHash: string,
  variantIndex: number,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        nodeId,
        lectureHash,
        promptVersion: S11_PROMPT_VERSION,
        variantIndex,
      }),
    )
    .digest('hex');
}

function nodeToS11Input(node: KnowledgeNode): S11NodeInput {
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

function dominantFactorFromJudgment(judgment: PlanJudgment | undefined): string | undefined {
  if (judgment === undefined) return undefined;
  const entries: [string, number][] = [
    ['difficulty', judgment.factors.difficulty],
    ['chainDepth', judgment.factors.chainDepth],
    ['timeCost', judgment.factors.timeCost],
    ['unmastered', judgment.factors.unmastered],
    ['relationLoad', judgment.factors.relationLoad],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0]?.[0];
}

function buildLectureText(lecture: Lecture): string {
  const parts: string[] = [lecture.tldr];
  for (const section of lecture.outline) {
    parts.push(section.title, section.body);
  }
  if (lecture.workedExample !== undefined) {
    parts.push(lecture.workedExample.stem);
    for (const step of lecture.workedExample.steps) parts.push(step.text);
    parts.push(lecture.workedExample.answer);
  }
  parts.push(...lecture.pitfalls);
  if (lecture.memoryHook) parts.push(lecture.memoryHook);
  return parts.filter((item) => item.trim() !== '').join('\n');
}

function buildPageText(node: KnowledgeNode | undefined, pages: readonly DocPage[]): string {
  if (node === undefined) return '';
  const docId = node.pageSpan.docId;
  const wanted = new Set<number>();
  for (let p = node.pageSpan.from; p <= node.pageSpan.to; p += 1) wanted.add(p);
  for (const ev of node.evidence) {
    if (ev.docId === docId) wanted.add(ev.page);
  }
  const chunks: string[] = [];
  for (const page of pages) {
    if (page.docId !== docId || !wanted.has(page.page)) continue;
    for (const block of page.blocks) {
      if (block.kind === 'image') {
        const caption = block.caption?.trim() ?? '';
        const keyTerms = (block.keyTerms ?? []).map((t) => t.trim()).filter(Boolean).join(' ');
        if (caption !== '' || keyTerms !== '') chunks.push(`${caption} ${keyTerms}`.trim());
      } else if (block.kind === 'formula') {
        const text = block.text.trim() || block.speech?.trim() || block.latex?.trim() || '';
        if (text !== '') chunks.push(text);
      } else if (block.text.trim() !== '') {
        chunks.push(block.text.trim());
      }
    }
  }
  return chunks.join('\n');
}

/** 复用 AGENT-09 `generateDiagramForNode` 的默认生成器；无 LLM 客户端时降级为 D9-6 对比表。 */
export function createDefaultDiagramGenerator(client?: StageClient): DiagramGenerator {
  return async (ctx) =>
    generateDiagramForNode(
      {
        node: ctx.node,
        lecture: ctx.lecture,
        pages: ctx.pages,
        ...(ctx.confusion === undefined ? {} : { confusion: ctx.confusion }),
        ...(ctx.dominantFactor === undefined ? {} : { dominantFactor: ctx.dominantFactor }),
        variantIndex: ctx.variantIndex,
      },
      client,
      { courseId: ctx.courseId, jobId: ctx.jobId },
    );
}

/** 按 `plan.design.diagramQueue` 去重取前 count 个（默认 L1 top-12）；无 Plan 时按权重降序补齐。 */
export function selectPriorityDiagramNodes(
  graph: CourseGraph,
  plan?: Plan | null,
  count = DEFAULT_INITIAL_DIAGRAM_COUNT,
): string[] {
  const limit = Math.max(0, Math.floor(count));
  if (limit === 0 || graph.nodes.length === 0) return [];

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const selected: string[] = [];
  const seen = new Set<string>();

  if (plan !== undefined && plan !== null) {
    for (const nodeId of plan.design.diagramQueue) {
      if (selected.length >= limit) break;
      if (!nodeById.has(nodeId) || seen.has(nodeId)) continue;
      seen.add(nodeId);
      selected.push(nodeId);
    }
  }

  if (selected.length < limit && (plan === undefined || plan === null)) {
    const fallback = [...graph.nodes].sort((a, b) => {
      if (b.weight.value !== a.weight.value) return b.weight.value - a.weight.value;
      return a.id.localeCompare(b.id);
    });
    for (const node of fallback) {
      if (selected.length >= limit) break;
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      selected.push(node.id);
    }
  }

  return selected;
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

async function loadLectureForNode(
  client: PoolClient,
  courseId: string,
  nodeId: string,
): Promise<Lecture | null> {
  const res = await client.query<{ payload: unknown }>(
    'select payload from public.lectures where course_id = $1 and node_id = $2',
    [courseId, nodeId],
  );
  const raw = res.rows[0]?.payload;
  if (raw === undefined) return null;
  const parsed = LectureSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function loadLatestPlan(
  client: PoolClient,
  userId: string,
  courseId: string,
): Promise<Plan | null> {
  const res = await client.query<{ payload: unknown }>(
    `select payload
     from public.plans
     where user_id = $1 and course_id = $2
     order by created_at desc, id desc
     limit 1`,
    [userId, courseId],
  );
  const raw = res.rows[0]?.payload;
  if (raw === undefined) return null;
  const parsed = PlanSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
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

async function markJobRunning(pool: Pool, userId: string, jobId: string): Promise<boolean> {
  return withUserContext(pool, userId, async (client) => {
    const updated = await client.query(
      "update public.jobs set status = 'running' where id = $1 and status = 'queued' returning id",
      [jobId],
    );
    return (updated.rowCount ?? 0) > 0;
  });
}

async function persistDiagramRow(
  client: PoolClient,
  params: {
    courseId: string;
    nodeId: string;
    seq: number;
    contentHash: string;
    spec: DiagramSpec;
    svgKey: string;
  },
): Promise<void> {
  await client.query(
    `insert into public.diagrams(course_id, node_id, seq, content_hash, spec, svg_key, status)
     values($1, $2, $3, $4, $5::jsonb, $6, $7)
     on conflict (course_id, node_id, seq) do update
     set content_hash = excluded.content_hash,
         spec = excluded.spec,
         svg_key = excluded.svg_key,
         status = excluded.status`,
    [
      params.courseId,
      params.nodeId,
      params.seq,
      params.contentHash,
      JSON.stringify(params.spec),
      params.svgKey,
      params.spec.status,
    ],
  );
}

async function executeDiagramJob(options: {
  pool: Pool;
  objectStore: ObjectStore;
  userId: string;
  courseId: string;
  jobId: string;
  node: KnowledgeNode;
  lecture: Lecture;
  pages: readonly DocPage[];
  confusion?: number;
  dominantFactor?: string;
  seq: number;
  contentHash: string;
  generator: DiagramGenerator;
}): Promise<void> {
  const {
    pool,
    objectStore,
    userId,
    courseId,
    jobId,
    node,
    lecture,
    pages,
    confusion,
    dominantFactor,
    seq,
    contentHash,
    generator,
  } = options;
  const svgKey = diagramSvgKey(courseId, node.id, seq);

  try {
    const started = await markJobRunning(pool, userId, jobId);
    if (!started) return;

    const result = await generator({
      pool,
      userId,
      courseId,
      jobId,
      node: nodeToS11Input(node),
      lecture,
      pages,
      ...(confusion === undefined ? {} : { confusion }),
      ...(dominantFactor === undefined ? {} : { dominantFactor }),
      variantIndex: seq,
    });
    const spec = DiagramSpecSchema.parse(result.spec);
    if (spec.nodeId !== node.id) throw new Error('DIAGRAM_NODE_ID_MISMATCH');

    const prevBytes = await objectStore.get(svgKey);
    await objectStore.put(svgKey, Buffer.from(result.svg, 'utf8'), 'image/svg+xml; charset=utf-8');

    const committed = await withUserContext(pool, userId, async (client) => {
      const stateRes = await client.query<{ status: string }>(
        'select status from public.jobs where id = $1 for update',
        [jobId],
      );
      if (stateRes.rows[0]?.status === 'cancelled') return false;

      await persistDiagramRow(client, {
        courseId,
        nodeId: node.id,
        seq,
        contentHash,
        spec,
        svgKey,
      });
      await client.query("update public.jobs set status = 'done', progress = 1 where id = $1", [
        jobId,
      ]);

      if (spec.status === 'degraded') {
        await appendEvent(client, jobId, 'asset_failed', {
          kind: 'diagram',
          nodeId: node.id,
          seq,
          reason: result.degradedReason ?? 'DIAGRAM_DEGRADED',
          degraded: true,
          url: diagramUrl(courseId, node.id, seq),
          svgUrl: diagramSvgUrl(courseId, node.id, seq),
        });
      } else {
        await appendEvent(client, jobId, 'asset_ready', {
          kind: 'diagram',
          nodeId: node.id,
          seq,
          url: diagramUrl(courseId, node.id, seq),
          svgUrl: diagramSvgUrl(courseId, node.id, seq),
          status: spec.status,
        });
      }
      return true;
    });

    if (!committed && prevBytes === null) {
      await objectStore.delete(svgKey);
    }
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
          [jobId, JSON.stringify({ code, message: '图表生成失败，已保留原内容' })],
        );
        await appendEvent(client, jobId, 'asset_failed', {
          kind: 'diagram',
          nodeId: node.id,
          seq,
          reason: code,
          degraded: false,
        });
      });
    } catch {
      // 清理期间忽略收尾异常
    }
  }
}

/**
 * L1 预生成批次：按 `plan.design.diagramQueue` 选取前 12 个节点（默认并发 2），
 * 逐节点落库并写入 SVG + SSE 事件；每个有讲义的节点保证最终处于 `verified` 或 `degraded`（I9）。
 */
export async function enqueueDiagramBatch(
  options: EnqueueDiagramBatchOptions,
): Promise<DiagramBatchHandle> {
  const {
    pool,
    objectStore,
    userId,
    courseId,
    count = DEFAULT_INITIAL_DIAGRAM_COUNT,
    concurrency = DEFAULT_DIAGRAM_CONCURRENCY,
  } = options;
  const generator = options.generator ?? createDefaultDiagramGenerator(options.diagramClient);

  const setup = await withUserContext(pool, userId, async (client) => {
    const owned = await client.query<{ id: string }>(
      'select id from public.courses where id = $1 and user_id = $2',
      [courseId, userId],
    );
    if (owned.rowCount === 0) throw NOT_FOUND();

    const { graph, pages } = await loadGraphAndPages(client, courseId);
    const plan = options.plan === undefined ? await loadLatestPlan(client, userId, courseId) : options.plan;
    const nodeIds = selectPriorityDiagramNodes(graph, plan, count);

    const jobId = `j_${randomUUID()}`;
    await client.query(
      `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
       values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
      [
        jobId,
        courseId,
        JSON.stringify({
          task: 'diagram_batch',
          nodeIds,
        }),
      ],
    );
    return { jobId, nodeIds, graph, pages, plan };
  });

  const { jobId, nodeIds, graph, pages, plan } = setup;
  const judgmentByNode = new Map<string, PlanJudgment>();
  for (const j of plan?.design.judgments ?? []) {
    judgmentByNode.set(j.nodeId, j);
  }
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  const done = (async (): Promise<DiagramBatchOutcome> => {
    let verifiedCount = 0;
    let degradedCount = 0;
    let failedCount = 0;
    let completed = 0;

    if (nodeIds.length === 0) {
      await withUserContext(pool, userId, async (client) => {
        await client.query(
          "update public.jobs set status = 'done', progress = 1 where id = $1 and status <> 'cancelled'",
          [jobId],
        );
      });
      return { jobId, courseId, nodeIds, verifiedCount, degradedCount, failedCount };
    }

    const started = await markJobRunning(pool, userId, jobId);
    if (!started) return { jobId, courseId, nodeIds, verifiedCount, degradedCount, failedCount };

    const limit = Math.max(1, Math.min(Math.floor(concurrency), nodeIds.length));
    let cursor = 0;

    const runOne = async (nodeId: string): Promise<void> => {
      try {
        const node = nodeById.get(nodeId);
        if (node === undefined) throw new Error('NODE_NOT_FOUND');

        const lecture = await withUserContext(pool, userId, (client) =>
          loadLectureForNode(client, courseId, nodeId),
        );
        if (lecture === null) throw new Error('LECTURE_NOT_READY');

        const seq = 0;
        const contentHash = computeExpectedDiagramHash(nodeId, lecture.contentHash, seq);
        const existing = await withUserContext(pool, userId, async (client) => {
          const res = await client.query<{ status: string; svg_key: string | null }>(
            'select status, svg_key from public.diagrams where course_id = $1 and node_id = $2 and seq = $3 and content_hash = $4',
            [courseId, nodeId, seq, contentHash],
          );
          return res.rows[0] ?? null;
        });

        if (existing !== null && existing.svg_key !== null) {
          if (existing.status === 'degraded') degradedCount += 1;
          else verifiedCount += 1;
          return;
        }

        const judgment = judgmentByNode.get(nodeId);
        const dominantFactor = dominantFactorFromJudgment(judgment);
        const result = await generator({
          pool,
          userId,
          courseId,
          jobId,
          node: nodeToS11Input(node),
          lecture,
          pages,
          ...(judgment === undefined ? {} : { confusion: judgment.confusion }),
          ...(dominantFactor === undefined ? {} : { dominantFactor }),
          variantIndex: seq,
        });
        const spec = DiagramSpecSchema.parse(result.spec);
        if (spec.nodeId !== nodeId) throw new Error('DIAGRAM_NODE_ID_MISMATCH');

        const svgKey = diagramSvgKey(courseId, nodeId, seq);
        await objectStore.put(
          svgKey,
          Buffer.from(result.svg, 'utf8'),
          'image/svg+xml; charset=utf-8',
        );

        await withUserContext(pool, userId, async (client) => {
          const stateRes = await client.query<{ status: string }>(
            'select status from public.jobs where id = $1 for update',
            [jobId],
          );
          if (stateRes.rows[0]?.status === 'cancelled') return;

          await persistDiagramRow(client, { courseId, nodeId, seq, contentHash, spec, svgKey });
          if (spec.status === 'degraded') {
            degradedCount += 1;
            await appendEvent(client, jobId, 'asset_failed', {
              kind: 'diagram',
              nodeId,
              seq,
              reason: result.degradedReason ?? 'DIAGRAM_DEGRADED',
              degraded: true,
              url: diagramUrl(courseId, nodeId, seq),
              svgUrl: diagramSvgUrl(courseId, nodeId, seq),
            });
          } else {
            verifiedCount += 1;
            await appendEvent(client, jobId, 'asset_ready', {
              kind: 'diagram',
              nodeId,
              seq,
              url: diagramUrl(courseId, nodeId, seq),
              svgUrl: diagramSvgUrl(courseId, nodeId, seq),
              status: spec.status,
            });
          }
        });
      } catch (error) {
        failedCount += 1;
        const code = safeErrorLabel(error);
        try {
          await withUserContext(pool, userId, async (client) => {
            await appendEvent(client, jobId, 'asset_failed', {
              kind: 'diagram',
              nodeId,
              reason: code,
              degraded: false,
            });
          });
        } catch {
          // 清理期间忽略收尾异常
        }
      } finally {
        completed += 1;
        try {
          await withUserContext(pool, userId, async (client) => {
            await client.query(
              "update public.jobs set progress = $2 where id = $1 and status <> 'cancelled'",
              [jobId, completed / nodeIds.length],
            );
          });
        } catch {
          // 忽略收尾异常
        }
      }
    };

    const worker = async (): Promise<void> => {
      while (true) {
        const idx = cursor;
        if (idx >= nodeIds.length) return;
        cursor += 1;
        await runOne(nodeIds[idx]!);
      }
    };

    await Promise.all(Array.from({ length: limit }, () => worker()));

    const finalStatus = failedCount === nodeIds.length ? 'failed' : 'done';
    try {
      await withUserContext(pool, userId, async (client) => {
        await client.query(
          "update public.jobs set status = $2, progress = 1 where id = $1 and status <> 'cancelled'",
          [jobId, finalStatus],
        );
      });
    } catch {
      // 忽略收尾异常
    }
    return { jobId, courseId, nodeIds, verifiedCount, degradedCount, failedCount };
  })();

  return { jobId, nodeIds, done };
}

export function registerDiagramRoutes(app: FastifyInstance, deps: DiagramRouteDeps): void {
  const { pool, objectStore, quota, now } = deps;
  const generator = deps.diagramGenerator ?? createDefaultDiagramGenerator(deps.diagramClient);
  const variantsEnabled =
    deps.diagramVariantsEnabled ?? process.env['ENABLE_DIAGRAM_VARIANTS'] !== '0';

  app.get('/api/v1/courses/:id/diagrams/:nodeId', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsDiagram, request.params);
    const query = parseInput(QuerySeq, request.query);
    const requestedSeq = parseSeqParam(query.seq);

    const outcome = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);

      const diagRes =
        requestedSeq === undefined
          ? await client.query<{ seq: number; spec: unknown; svg_key: string | null; status: string }>(
              `select seq, spec, svg_key, status
               from public.diagrams
               where course_id = $1 and node_id = $2
               order by seq desc
               limit 1`,
              [params.id, params.nodeId],
            )
          : await client.query<{ seq: number; spec: unknown; svg_key: string | null; status: string }>(
              `select seq, spec, svg_key, status
               from public.diagrams
               where course_id = $1 and node_id = $2 and seq = $3`,
              [params.id, params.nodeId, requestedSeq],
            );

      const row = diagRes.rows[0];
      if (row !== undefined) {
        const spec = DiagramSpecSchema.parse(row.spec);
        let anchor = { hits: 0, total: 0, rate: 1 };
        try {
          const { graph, pages } = await loadGraphAndPages(client, params.id);
          const node = graph.nodes.find((n) => n.id === params.nodeId);
          const lecture = await loadLectureForNode(client, params.id, params.nodeId);
          const validation = validateDiagramSpec(spec, {
            lectureText: lecture === null ? '' : buildLectureText(lecture),
            pageText: buildPageText(node, pages),
            terms: node?.terms.map((t) => t.term) ?? [],
          });
          anchor = validation.anchor;
        } catch {
          // 读取锚定元数据失败不阻塞合法 DiagramSpec 返回
        }
        return {
          kind: 'ready' as const,
          seq: row.seq,
          status: row.status,
          spec,
          anchor,
        };
      }

      const activeRes = await client.query<{ id: string; status: string }>(
        `select id, status
         from public.jobs
         where kind = 'content'
           and course_id = $1
           and status in ('queued', 'running')
           and (
             (checkpoint->>'task' = 'diagram_gen' and checkpoint->>'nodeId' = $2
              and ($3::text is null or checkpoint->>'seq' = $3::text))
             or (checkpoint->>'task' = 'diagram_batch' and (checkpoint->'nodeIds') @> to_jsonb($2::text))
           )
         order by id desc
         limit 1`,
        [params.id, params.nodeId, requestedSeq === undefined ? null : String(requestedSeq)],
      );
      const active = activeRes.rows[0];
      if (active !== undefined) {
        return {
          kind: 'pending' as const,
          status: active.status === 'running' ? ('running' as const) : ('queued' as const),
          jobId: active.id,
        };
      }
      if (requestedSeq !== undefined) {
        throw NOT_FOUND();
      }
      return { kind: 'pending' as const, status: 'pending' as const };
    });

    if (outcome.kind === 'ready') {
      void reply.header('x-diagram-seq', String(outcome.seq));
      void reply.header('x-diagram-status', outcome.status);
      void reply.header('x-diagram-svg-url', diagramSvgUrl(params.id, params.nodeId, outcome.seq));
      void reply.header('x-diagram-anchor-hits', String(outcome.anchor.hits));
      void reply.header('x-diagram-anchor-total', String(outcome.anchor.total));
      return reply.code(200).send(outcome.spec);
    }
    return reply.code(202).send({
      status: outcome.status,
      ...(outcome.jobId === undefined ? {} : { jobId: outcome.jobId }),
    });
  });

  app.get('/api/v1/courses/:id/diagrams/:nodeId/svg', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsDiagram, request.params);
    const query = parseInput(QuerySeq, request.query);
    const requestedSeq = parseSeqParam(query.seq);

    const row = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);
      const diagRes =
        requestedSeq === undefined
          ? await client.query<{ seq: number; svg_key: string | null }>(
              `select seq, svg_key
               from public.diagrams
               where course_id = $1 and node_id = $2
               order by seq desc
               limit 1`,
              [params.id, params.nodeId],
            )
          : await client.query<{ seq: number; svg_key: string | null }>(
              `select seq, svg_key
               from public.diagrams
               where course_id = $1 and node_id = $2 and seq = $3`,
              [params.id, params.nodeId, requestedSeq],
            );
      return diagRes.rows[0] ?? null;
    });

    if (row === null || row.svg_key === null) throw NOT_FOUND();
    const obj = await objectStore.get(row.svg_key);
    if (obj === null) throw NOT_FOUND();

    return reply
      .code(200)
      .header('content-type', 'image/svg+xml; charset=utf-8')
      .header('x-content-type-options', 'nosniff')
      .header('x-diagram-seq', String(row.seq))
      .send(Buffer.from(obj.body));
  });

  app.post('/api/v1/courses/:id/diagrams/:nodeId', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsDiagram, request.params);
    const bodyInput: unknown = request.body === undefined ? {} : request.body;
    const body = parseInput(GenerateDiagramBody, bodyInput);
    const isVariant = body.variant === true;
    const at = now();

    const lockKey = `diagram_gen:${params.id}:${params.nodeId}`;
    const result = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);
      await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey]);

      if (isVariant && !variantsEnabled) {
        throw new ApiError(422, 'INVALID_PAYLOAD', '当前档位未启用图表变体生成（L2）', false);
      }

      const lecture = await loadLectureForNode(client, params.id, params.nodeId);
      if (lecture === null) {
        throw new ApiError(422, 'INVALID_PAYLOAD', '讲义尚未就绪，暂无法生成图表', true);
      }

      const existingRows = await client.query<{
        seq: number;
        content_hash: string;
        svg_key: string | null;
      }>(
        'select seq, content_hash, svg_key from public.diagrams where course_id = $1 and node_id = $2 order by seq asc',
        [params.id, params.nodeId],
      );

      if (!isVariant) {
        const contentHash = computeExpectedDiagramHash(params.nodeId, lecture.contentHash, 0);
        const matched = existingRows.rows.find(
          (row) => row.content_hash === contentHash && row.svg_key !== null,
        );
        if (matched !== undefined) {
          const prevJob = await client.query<{ id: string }>(
            `select id from public.jobs
             where kind = 'content' and course_id = $1
               and (
                 (checkpoint->>'task' = 'diagram_gen' and checkpoint->>'nodeId' = $2)
                 or (checkpoint->>'task' = 'diagram_batch' and (checkpoint->'nodeIds') @> to_jsonb($2::text))
               )
             order by id desc
             limit 1`,
            [params.id, params.nodeId],
          );
          return {
            created: false as const,
            reused: true as const,
            seq: matched.seq,
            jobId: prevJob.rows[0]?.id ?? `j_reused_${params.nodeId}_${matched.seq}`,
          };
        }

        const active = await client.query<{ id: string; seq: string | null }>(
          `select id, checkpoint->>'seq' as seq
           from public.jobs
           where kind = 'content'
             and course_id = $1
             and status in ('queued', 'running')
             and checkpoint->>'task' = 'diagram_gen'
             and checkpoint->>'nodeId' = $2
             and checkpoint->>'contentHash' = $3
           limit 1`,
          [params.id, params.nodeId, contentHash],
        );
        const activeRow = active.rows[0];
        if (activeRow !== undefined) {
          return {
            created: false as const,
            reused: true as const,
            seq: Number(activeRow.seq ?? 0),
            jobId: activeRow.id,
          };
        }

        await assertMonthlyTokenQuota(client, userId, quota, at);
        const { graph, pages } = await loadGraphAndPages(client, params.id);
        const node = graph.nodes.find((n) => n.id === params.nodeId);
        if (node === undefined) throw NOT_FOUND();
        const plan = await loadLatestPlan(client, userId, params.id);
        const judgment = plan?.design.judgments.find((j) => j.nodeId === params.nodeId);

        const jobId = `j_${randomUUID()}`;
        await client.query(
          `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
           values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
          [
            jobId,
            params.id,
            JSON.stringify({
              task: 'diagram_gen',
              nodeId: params.nodeId,
              seq: 0,
              variant: false,
              contentHash,
            }),
          ],
        );
        return {
          created: true as const,
          reused: false as const,
          jobId,
          seq: 0,
          contentHash,
          node,
          lecture,
          pages,
          ...(judgment === undefined ? {} : { confusion: judgment.confusion }),
          ...(dominantFactorFromJudgment(judgment) === undefined
            ? {}
            : { dominantFactor: dominantFactorFromJudgment(judgment) }),
        };
      }

      // L2 显式变体分支
      const activeVariant = await client.query<{ id: string; seq: string | null }>(
        `select id, checkpoint->>'seq' as seq
         from public.jobs
         where kind = 'content'
           and course_id = $1
           and status in ('queued', 'running')
           and checkpoint->>'task' = 'diagram_gen'
           and checkpoint->>'nodeId' = $2
           and checkpoint->>'variant' = 'true'
         limit 1`,
        [params.id, params.nodeId],
      );
      if (activeVariant.rows[0] !== undefined) {
        return {
          created: false as const,
          reused: true as const,
          seq: Number(activeVariant.rows[0].seq ?? 0),
          jobId: activeVariant.rows[0].id,
        };
      }

      if (existingRows.rows.length >= MAX_DIAGRAM_VARIANTS) {
        throw new ApiError(
          422,
          'INVALID_PAYLOAD',
          `每个节点最多生成 ${MAX_DIAGRAM_VARIANTS} 张图表变体`,
          false,
        );
      }
      const nextSeq =
        existingRows.rows.length === 0
          ? 0
          : Math.max(...existingRows.rows.map((r) => r.seq)) + 1;
      if (nextSeq >= MAX_DIAGRAM_VARIANTS) {
        throw new ApiError(
          422,
          'INVALID_PAYLOAD',
          `每个节点最多生成 ${MAX_DIAGRAM_VARIANTS} 张图表变体`,
          false,
        );
      }

      await assertMonthlyTokenQuota(client, userId, quota, at);
      const { graph, pages } = await loadGraphAndPages(client, params.id);
      const node = graph.nodes.find((n) => n.id === params.nodeId);
      if (node === undefined) throw NOT_FOUND();
      const plan = await loadLatestPlan(client, userId, params.id);
      const judgment = plan?.design.judgments.find((j) => j.nodeId === params.nodeId);
      const contentHash = computeExpectedDiagramHash(params.nodeId, lecture.contentHash, nextSeq);

      const jobId = `j_${randomUUID()}`;
      await client.query(
        `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
         values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
        [
          jobId,
          params.id,
          JSON.stringify({
            task: 'diagram_gen',
            nodeId: params.nodeId,
            seq: nextSeq,
            variant: true,
            contentHash,
          }),
        ],
      );
      return {
        created: true as const,
        reused: false as const,
        jobId,
        seq: nextSeq,
        contentHash,
        node,
        lecture,
        pages,
        ...(judgment === undefined ? {} : { confusion: judgment.confusion }),
        ...(dominantFactorFromJudgment(judgment) === undefined
          ? {}
          : { dominantFactor: dominantFactorFromJudgment(judgment) }),
      };
    });

    if (result.created) {
      const task = executeDiagramJob({
        pool,
        objectStore,
        userId,
        courseId: params.id,
        jobId: result.jobId,
        node: result.node,
        lecture: result.lecture,
        pages: result.pages,
        ...(result.confusion === undefined ? {} : { confusion: result.confusion }),
        ...(result.dominantFactor === undefined
          ? {}
          : { dominantFactor: result.dominantFactor }),
        seq: result.seq,
        contentHash: result.contentHash,
        generator,
      });
      deps.trackTask?.(task);
    }

    return reply.code(202).send({
      jobId: result.jobId,
      seq: result.seq,
      reused: result.reused,
    });
  });
}
