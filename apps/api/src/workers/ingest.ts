/**
 * GATE-01 —— S1–S12 可重放课程导入管线（§5.4、§1.3、§7.2、D7、GATE-01 负责人裁决）。
 *
 * - 复用 `AGENT-01` `orchestrate()` + `API-01` `runJob()` / `PgLedger` 实现 Postgres 检查点
 *   与会话级 advisory lock 保护：任一已提交步骤（S1..S12）在 worker 重启后不会重复执行、
 *   不重复调用 LLM、不重复计费；
 * - S7 发布图谱至 `api.course_graphs` / `public.nodes` / `public.edges` 并更新
 *   `public.courses.status='ready'`，在 S7 checkpoint 写入 `graphReadyAt`，**保持父 job 为
 *   `running` 且不发 `done`**；
 * - S8 为初始重点节点生成讲义（失败自动降级为合规原文大纲）；
 * - S9 按固定章节顺序抽样 3 章 × 每章 3 道 `usage='diagnostic'` 客观题（共 9 题），全程经
 *   绑定同一持久 `PgLedger` 的 `ctx.request` 调用模型，重跑按章补齐缺额并按 `RETURNING id`
 *   统计实际插入行数（`openSelfChecks` 不计入客观题）；
 * - S10 / S11 为后续音频/图表资产阶段（未注入客户端或跳过时明确记录降级态，不伪造资产）；
 * - S12 使用 `settleJobS12` 清理 `tmp/jobs/<jobId>/` 临时对象并与 `api.monthly_usage` 对账
 *   （**绝不重复累加已入账的 Token 或 TTS 字符**），由 `queue.ts` 在终结事务中唯一一次置
 *   `jobs.status='done'` 并发 `done` 事件。
 */
import { createHash, randomUUID } from 'node:crypto';

import {
  type LLMClient,
  type LLMRequest,
  type LLMResponse,
  alignSignals,
  assembleCourseGraph,
  buildDegradedLecture,
  defineStep,
  extractEdges,
  extractNodes,
  generateLecture,
  generateQuizForNode,
  settleJobS12,
  splitChapters,
  validateGraph,
  type S2Chapter,
  type S2Skeleton,
  type S3NodeDraft,
  type S5Chapter,
  type S5ConfidenceAdjustment,
  type S5MergeGroup,
  type S5Node,
  type S6Result,
  type S8NodeInput,
  type S8Prerequisite,
  type Stage,
  type StageClient,
} from '@examgraph/agent';
import { parsePdf, parsePptx, type PdfOcrAdapter } from '@examgraph/docparse';
import {
  CourseGraphSchema,
  DocPageSchema,
  KnowledgeEdgeSchema,
  NodeTypeSchema,
  type CourseGraph,
  type DocPage,
  type KnowledgeEdge,
  type Lecture,
  type QuizQType,
} from '@examgraph/schema';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';

import { monthKey } from '../config.js';
import { createPdfJsAdapter } from '../adapters/pdfjs.js';
import { createTesseractOcrAdapter, resolveTesseractBinary } from '../adapters/tesseract-ocr.js';
import { withUserContext } from '../db.js';
import { runJob } from '../queue.js';
import type { IngestJob } from '../routes/jobs.js';
import type { ObjectStore } from '../storage.js';
import { PgLedger, appendEvent } from './ledger.js';

export const DIAGNOSTIC_SAMPLE_CHAPTERS = 3;
export const DIAGNOSTIC_TARGET_PER_CHAPTER = 3;
export const INITIAL_S8_LECTURE_COUNT = 5;

const OBJECTIVE_QTYPES: ReadonlySet<QuizQType> = new Set([
  'single_choice',
  'true_false',
  'numeric_fill',
]);

const DocMetaSchema = z.object({
  docId: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['pdf', 'pptx', 'image']),
  pages: z.number().int().min(1),
  sha256: z.string().min(1),
  layoutMismatch: z.boolean(),
});

const StageHashEntrySchema = z.object({
  inputSha256: z.string().min(1),
  outputSha256: z.string().min(1),
  completedAt: z.string().min(1),
});

const StageHashesSchema = z.record(z.string(), StageHashEntrySchema);

const S4TelemetrySchema = z.object({
  crossMode: z.enum(['top5', 'recall_verify']),
  intraPromptTokens: z.number().int().nonnegative(),
  crossPromptTokens: z.number().int().nonnegative(),
  verifyPromptTokens: z.number().int().nonnegative(),
  totalPromptTokens: z.number().int().nonnegative(),
  crossToIntraRatio: z.number().nonnegative(),
  crossPlusVerifyToIntraRatio: z.number().nonnegative(),
  intraCalls: z.number().int().nonnegative(),
  crossCalls: z.number().int().nonnegative(),
  verifyCalls: z.number().int().nonnegative(),
  attemptedCalls: z.number().int().nonnegative(),
  failedCalls: z.number().int().nonnegative(),
  duplicateEdgesMerged: z.number().int().nonnegative(),
  invalidEdgesDropped: z.number().int().nonnegative(),
  flippedEdges: z.number().int().nonnegative(),
  downgradedEdges: z.number().int().nonnegative(),
  droppedByVerify: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
});

function sha256Json(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function appendStageHash(
  prev: z.infer<typeof StageHashesSchema> | undefined,
  stage: string,
  input: unknown,
  output: unknown,
  completedAt: string,
): z.infer<typeof StageHashesSchema> {
  return {
    ...(prev ?? {}),
    [stage]: {
      inputSha256: sha256Json(input),
      outputSha256: sha256Json(output),
      completedAt,
    },
  };
}

const S1StateSchema = z.object({
  docMetas: z.array(DocMetaSchema),
  pageCount: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
  stageHashes: StageHashesSchema.optional(),
});

const S2ChapterSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  order: z.number().int().nonnegative(),
  docId: z.string().min(1),
  pageFrom: z.number().int().min(1),
  pageTo: z.number().int().min(1),
});

const S2StateSchema = S1StateSchema.extend({
  skeleton: z.object({
    chapters: z.array(S2ChapterSchema),
    warnings: z.array(z.string()),
    degraded: z.boolean(),
    promptVersion: z.string(),
  }),
});

const EvidenceSchema = z.object({
  docId: z.string().min(1),
  page: z.number().int().min(1),
  blocks: z.array(z.string().min(1)).min(1),
});

const S3NodeDraftSchema = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string(),
  nodeType: NodeTypeSchema,
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  pageSpan: z.object({ docId: z.string().min(1), from: z.number().int().min(1), to: z.number().int().min(1) }),
  terms: z.array(z.object({ term: z.string().min(1), def: z.string() })),
  evidence: z.array(EvidenceSchema).min(1),
});

const S3StateSchema = S2StateSchema.extend({
  nodes: z.array(S3NodeDraftSchema),
  terms: z.array(z.object({ term: z.string().min(1), def: z.string() })),
  pendingChapters: z.array(z.string()),
});

const S4StateSchema = S3StateSchema.extend({
  edges: z.array(KnowledgeEdgeSchema),
  isolatedNodeIds: z.array(z.string()),
  s4Stats: S4TelemetrySchema.optional(),
});

const S5StateSchema = z.object({
  docMetas: z.array(DocMetaSchema),
  pageCount: z.number().int().nonnegative(),
  skeleton: S2StateSchema.shape.skeleton,
  nodes: z.array(S3NodeDraftSchema),
  edges: z.array(KnowledgeEdgeSchema),
  confidenceAdjustments: z.array(
    z.object({
      nodeId: z.string().min(1),
      factor: z.number(),
    }),
  ),
  mergeGroups: z.array(
    z.object({
      primaryId: z.string().min(1),
      mergedIds: z.array(z.string()),
    }),
  ),
  pendingNodeIds: z.array(z.string()),
  warnings: z.array(z.string()),
  s4Stats: S4TelemetrySchema.optional(),
  stageHashes: StageHashesSchema.optional(),
});

const S6StateSchema = S5StateSchema.extend({
  s6: z.any(),
});

const S7StateSchema = z.object({
  courseId: z.string().min(1),
  nodeCount: z.number().int().nonnegative(),
  edgeCount: z.number().int().nonnegative(),
  weightSum: z.number(),
  graphReadyAt: z.string().min(1),
  warnings: z.array(z.string()),
  s4Stats: S4TelemetrySchema.optional(),
  stageHashes: StageHashesSchema.optional(),
});

const S8StateSchema = S7StateSchema.extend({
  lectureCount: z.number().int().nonnegative(),
  degradedLectureCount: z.number().int().nonnegative(),
});

const S9StateSchema = S8StateSchema.extend({
  sampledChapterIds: z.array(z.string()),
  chapterCounts: z.record(z.string(), z.number().int().nonnegative()),
  insertedQuizCount: z.number().int().nonnegative(),
  totalDiagnosticCount: z.number().int().nonnegative(),
  quizShortfalls: z.array(
    z.object({
      chapterId: z.string(),
      target: z.number().int().nonnegative(),
      actual: z.number().int().nonnegative(),
      missing: z.number().int().nonnegative(),
    }),
  ),
});

const S10StateSchema = S9StateSchema.extend({
  s10Status: z.enum(['completed', 'skipped_unconfigured', 'degraded']),
  ttsChars: z.number().int().nonnegative(),
});

const S11StateSchema = S10StateSchema.extend({
  s11Status: z.enum(['completed', 'skipped_unconfigured', 'degraded']),
  diagramCount: z.number().int().nonnegative(),
  degradedDiagramCount: z.number().int().nonnegative(),
});

const S12StateSchema = z.object({
  courseId: z.string().min(1),
  nodeCount: z.number().int().nonnegative(),
  edgeCount: z.number().int().nonnegative(),
  weightSum: z.number(),
  graphReadyAt: z.string().min(1),
  lectureCount: z.number().int().nonnegative(),
  sampledChapterIds: z.array(z.string()),
  diagnosticQuizCount: z.number().int().nonnegative(),
  quizShortfalls: S9StateSchema.shape.quizShortfalls,
  diagramCount: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
  stats: z.record(z.string(), z.unknown()),
  cost: z.object({
    tokens: z.number().int().nonnegative(),
    chars: z.number().int().nonnegative(),
  }),
  reconciledMonthlyTokens: z.number().int().nonnegative(),
  reconciledMonthlyChars: z.number().int().nonnegative(),
  cleanupDeletedCount: z.number().int().nonnegative(),
  settledAt: z.string().min(1),
  s4Stats: S4TelemetrySchema.optional(),
  stageHashes: StageHashesSchema.optional(),
});

export interface SeedDiagnosticQuizSummary {
  sampledChapterIds: string[];
  chapterCounts: Record<string, number>;
  insertedCount: number;
  totalDiagnosticCount: number;
  shortfalls: { chapterId: string; target: number; actual: number; missing: number }[];
  warnings: string[];
}

export interface IngestPipelineOptions {
  pool: Pool;
  objectStore: ObjectStore;
  llmClient?: LLMClient;
  stageClient?: StageClient;
  /** 可选 S4 专用模型客户端（用于只切换 S4 模型，不影响 S9 等阶段）。 */
  s4StageClient?: StageClient;
  /** 可选 S4 跨章模式（默认 top5；recall_verify 仅作显式实验开关）。 */
  s4CrossMode?: 'top5' | 'recall_verify';
  /** 可选 PDF OCR 适配器（传 null 强制禁用 OCR；未传时若本机存在 Tesseract 且未设 OCR_DISABLE=1 则自动启用）。 */
  pdfOcrAdapter?: PdfOcrAdapter | null;
  /** 可选：写入 CourseGraph.pipeline.models 的阶段模型标识。 */
  modelLabels?: Record<string, string>;
  referenceYear?: number;
  monthlyTokenLimit?: number;
  now?: () => Date;
  /** 是否在 S8 为初始重点节点生成讲义（默认 true；false 时跳过但保留显式降级计数）。 */
  runS8?: boolean;
  s8TopK?: number;
  /** 是否在 S9 生成 T7 抽样诊断微测（默认 true）。 */
  seedQuiz?: boolean;
  /** 可选自定义 S10 TTS 钩子（返回本任务新计费字符数，若未配置则明确跳过）。 */
  onS10?: (ctx: {
    job: IngestJob;
    graph: CourseGraph;
    pages: DocPage[];
    stageClient: StageClient | undefined;
  }) => Promise<{ status: 'completed' | 'skipped_unconfigured' | 'degraded'; chars: number; warnings?: string[] }>;
  /** 可选自定义 S11 图表钩子（若未配置则明确跳过）。 */
  onS11?: (ctx: {
    job: IngestJob;
    graph: CourseGraph;
    pages: DocPage[];
    stageClient: StageClient | undefined;
  }) => Promise<{
    status: 'completed' | 'skipped_unconfigured' | 'degraded';
    diagramCount: number;
    degradedDiagramCount: number;
    warnings?: string[];
  }>;
  /** 仅供测试/演练：在指定步骤开始前抛出异常模拟 worker 崩溃重启。 */
  failBeforeStep?: (stepKey: string) => void;
  /** 仅供测试/观测：记录真实执行了 run 的步骤 key。 */
  onStepExecuted?: (stepKey: string) => void;
}

export interface IngestPipelineOutcome {
  jobId: string;
  courseId: string;
  graph: CourseGraph;
  nodeCount: number;
  edgeCount: number;
  graphReadyAt: string;
  lectureCount: number;
  quizCount: number;
  sampledChapterIds: string[];
  quizShortfalls: { chapterId: string; target: number; actual: number; missing: number }[];
  warnings: string[];
  usageTokens: number;
  ttsChars: number;
  reconciledMonthlyTokens: number;
  reconciledMonthlyChars: number;
  cleanupDeletedCount: number;
  settledAt: string;
}

async function loadCourseMeta(
  pool: Pool,
  userId: string,
  courseId: string,
): Promise<{ name: string; license: string }> {
  return withUserContext(pool, userId, async (client) => {
    const res = await client.query<{ name: string; license: string }>(
      'select name, license from public.courses where id = $1 and user_id = $2',
      [courseId, userId],
    );
    const row = res.rows[0];
    if (row === undefined) throw new Error('NOT_FOUND');
    return row;
  });
}

async function loadCourseGraph(pool: Pool, userId: string, courseId: string): Promise<CourseGraph> {
  return withUserContext(pool, userId, async (client) => {
    const res = await client.query<{ graph: unknown }>(
      'select graph from api.course_graphs where course_id = $1',
      [courseId],
    );
    if (res.rows[0] === undefined) throw new Error('COURSE_GRAPH_NOT_FOUND');
    return CourseGraphSchema.parse(res.rows[0].graph);
  });
}

async function loadCourseDocPages(pool: Pool, userId: string, courseId: string): Promise<DocPage[]> {
  return withUserContext(pool, userId, async (client) => {
    const res = await client.query<{ layout: unknown }>(
      `select p.layout
       from public.doc_pages p
       join public.documents d on d.id = p.doc_id
       where d.course_id = $1
       order by p.doc_id asc, p.page asc`,
      [courseId],
    );
    const out: DocPage[] = [];
    for (const row of res.rows) {
      const parsed = DocPageSchema.safeParse(row.layout);
      if (parsed.success) out.push(parsed.data);
    }
    return out;
  });
}

async function emitStageEvent(pool: Pool, userId: string, jobId: string, stage: string): Promise<void> {
  await withUserContext(pool, userId, async (client) => {
    await appendEvent(client, jobId, 'stage', { stage });
  });
}

async function persistLectureRow(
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

/**
 * T7 抽样诊断微测（负责人 2026-12-25 裁决）：
 * - 固定按 `order asc, id asc` 选取前 3 个有节点的章节；
 * - 每章目标 3 道 `usage='diagnostic'` 客观题（共 9 题；`openSelfChecks` 不计入）；
 * - 优先分散到章节内不同节点，重跑按章节补齐缺额（不因已有任意题就跳过）；
 * - 对 `ON CONFLICT DO NOTHING` 以 `RETURNING id` 实际插入行数计数。
 */
export async function seedDiagnosticQuiz(
  pool: Pool,
  userId: string,
  courseId: string,
  jobId: string,
  client: StageClient | undefined,
  options: { sampleChapters?: number; targetPerChapter?: number } = {},
): Promise<SeedDiagnosticQuizSummary> {
  const sampleLimit = options.sampleChapters ?? DIAGNOSTIC_SAMPLE_CHAPTERS;
  const targetPerChapter = options.targetPerChapter ?? DIAGNOSTIC_TARGET_PER_CHAPTER;
  const warnings: string[] = [];

  const { graph, pages, existingByChapter } = await withUserContext(pool, userId, async (db) => {
    const gRes = await db.query<{ graph: unknown }>(
      'select graph from api.course_graphs where course_id = $1',
      [courseId],
    );
    if (gRes.rows[0] === undefined) throw new Error('COURSE_GRAPH_NOT_FOUND');
    const parsedGraph = CourseGraphSchema.parse(gRes.rows[0].graph);

    const pRes = await db.query<{ layout: unknown }>(
      `select p.layout from public.doc_pages p
       join public.documents d on d.id = p.doc_id
       where d.course_id = $1
       order by p.doc_id asc, p.page asc`,
      [courseId],
    );
    const docs: DocPage[] = [];
    for (const r of pRes.rows) {
      const p = DocPageSchema.safeParse(r.layout);
      if (p.success) docs.push(p.data);
    }

    const nodeChapter = new Map(parsedGraph.nodes.map((n) => [n.id, n.chapterId]));
    const qRes = await db.query<{ node_id: string; qtype: string; payload: unknown }>(
      `select qi.node_id, qi.qtype, qp.payload
       from public.quiz_items qi
       join api.quiz_payloads qp on qp.id = qi.id
       where qi.course_id = $1`,
      [courseId],
    );
    const counts: Record<string, number> = {};
    for (const row of qRes.rows) {
      const ch = nodeChapter.get(row.node_id);
      if (ch === undefined) continue;
      const qtype = row.qtype as QuizQType;
      if (!OBJECTIVE_QTYPES.has(qtype)) continue;
      const payload =
        row.payload !== null && typeof row.payload === 'object'
          ? (row.payload as Record<string, unknown>)
          : undefined;
      if (payload?.['usage'] !== 'diagnostic') continue;
      counts[ch] = (counts[ch] ?? 0) + 1;
    }
    return { graph: parsedGraph, pages: docs, existingByChapter: counts };
  });

  const chaptersWithNodes = [...graph.chapters]
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    .filter((ch) => graph.nodes.some((n) => n.chapterId === ch.id));
  const sampledChapters = chaptersWithNodes.slice(0, sampleLimit);
  const sampledChapterIds = sampledChapters.map((c) => c.id);

  const chapterCounts: Record<string, number> = {};
  let insertedCount = 0;

  for (const ch of sampledChapters) {
    let currentCount = existingByChapter[ch.id] ?? 0;
    chapterCounts[ch.id] = currentCount;
    if (currentCount >= targetPerChapter) continue;

    // 优先分散到不同节点；证据越丰富越靠前供额外补题
    const chapterNodes = graph.nodes
      .filter((n) => n.chapterId === ch.id)
      .sort(
        (a, b) =>
          b.evidence.reduce((s, ev) => s + ev.blocks.length, 0) -
            a.evidence.reduce((s, ev) => s + ev.blocks.length, 0) || a.id.localeCompare(b.id),
      );
    if (chapterNodes.length === 0) continue;

    const maxPasses = chapterNodes.length >= targetPerChapter ? 2 : 3;
    const seenStems = new Set<string>();
    const existingIds = await withUserContext(pool, userId, async (db) => {
      const idRes = await db.query<{ id: string; stem: string }>(
        'select id, stem from public.quiz_items where course_id = $1',
        [courseId],
      );
      for (const r of idRes.rows) seenStems.add(r.stem);
      return new Set(idRes.rows.map((r) => r.id));
    });

    for (let pass = 0; pass < maxPasses && currentCount < targetPerChapter; pass += 1) {
      for (let i = 0; i < chapterNodes.length && currentCount < targetPerChapter; i += 1) {
        const node = chapterNodes[i]!;
        const remaining = targetPerChapter - currentCount;
        // 第 1 轮优先每节点 1 题分散覆盖；后续轮次对证据最丰富的节点一次补齐缺额
        const askCount = pass === 0 && chapterNodes.length > 1 ? 1 : Math.min(remaining, 5);
        const res = await generateQuizForNode(
          {
            courseId,
            node: {
              id: node.id,
              chapterId: node.chapterId,
              title: node.title,
              summary: node.summary,
              nodeType: node.nodeType,
              difficulty: node.difficulty,
              terms: node.terms,
              pageSpan: node.pageSpan,
              evidence: node.evidence,
            },
            pages,
            usage: 'diagnostic',
            questionCount: askCount,
          },
          client,
          { courseId, jobId },
        );

        const objectiveItems = res.items.filter((it) => OBJECTIVE_QTYPES.has(it.qtype));
        if (objectiveItems.length === 0) {
          if (res.openSelfChecks.length > 0) {
            warnings.push(`S9: 节点 ${node.id} 仅产出开放自检题，未计入客观题额度。`);
          }
          continue;
        }

        const added = await withUserContext(pool, userId, async (db) => {
          let localAdded = 0;
          for (const item of objectiveItems) {
            if (currentCount + localAdded >= targetPerChapter) break;
            if (seenStems.has(item.stem)) continue;
            let itemId = item.id || `q_${randomUUID().slice(0, 8)}`;
            if (existingIds.has(itemId)) {
              itemId = `q-${courseId}-${node.id}-diag-${randomUUID().slice(0, 8)}`;
            }
            const stored = { ...item, id: itemId, usage: 'diagnostic' as const };
            const insertRes = await db.query<{ id: string }>(
              `insert into public.quiz_items(id, course_id, node_id, qtype, stem, options, answer_key, trust_tier)
               values($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
               on conflict (id) do nothing
               returning id`,
              [
                itemId,
                courseId,
                node.id,
                stored.qtype,
                stored.stem,
                stored.options === undefined ? null : JSON.stringify(stored.options),
                stored.answerKey,
                stored.trustTier,
              ],
            );
            if ((insertRes.rowCount ?? 0) === 1) {
              await db.query(
                `insert into api.quiz_payloads(id, payload) values($1, $2::jsonb)
                 on conflict (id) do nothing`,
                [itemId, JSON.stringify(stored)],
              );
              existingIds.add(itemId);
              seenStems.add(stored.stem);
              localAdded += 1;
            }
          }
          return localAdded;
        });
        currentCount += added;
        insertedCount += added;
        chapterCounts[ch.id] = currentCount;
      }
    }
  }

  const shortfalls: SeedDiagnosticQuizSummary['shortfalls'] = [];
  let totalDiagnosticCount = 0;
  for (const chId of sampledChapterIds) {
    const actual = chapterCounts[chId] ?? 0;
    totalDiagnosticCount += actual;
    if (actual < targetPerChapter) {
      shortfalls.push({
        chapterId: chId,
        target: targetPerChapter,
        actual,
        missing: targetPerChapter - actual,
      });
      warnings.push(`S9: 抽样章 ${chId} 诊断客观题不足（${actual}/${targetPerChapter}）。`);
    }
  }

  return {
    sampledChapterIds,
    chapterCounts,
    insertedCount,
    totalDiagnosticCount,
    shortfalls,
    warnings,
  };
}

/**
 * 执行完整可重放的 S1–S12 课程导入管线（S7 发布图谱保持 running，S12 对账清理后唯一发 done）。
 */
export async function runCourseIngestJob(
  job: IngestJob,
  options: IngestPipelineOptions,
): Promise<IngestPipelineOutcome> {
  const { pool, objectStore, llmClient } = options;
  const now = options.now ?? (() => new Date());
  const referenceYear = options.referenceYear ?? now().getUTCFullYear();
  const stageJob = { courseId: job.courseId, jobId: job.jobId };

  const courseMeta = await loadCourseMeta(pool, job.userId, job.courseId);
  const ledger = new PgLedger(pool, job.userId, {
    ...(options.monthlyTokenLimit === undefined ? {} : { monthlyTokenLimit: options.monthlyTokenLimit }),
    now,
  });
  const boundClient = llmClient !== undefined ? llmClient.withLedger(ledger) : undefined;
  const makeStageClient = (ctx: {
    request: <T>(req: LLMRequest<T>) => Promise<LLMResponse<T>>;
  }): StageClient => ({
    request: (scope, req) =>
      ctx.request({
        ...req,
        ...(req.diagnosticStepKey === undefined ? { diagnosticStepKey: scope.stepKey } : {}),
      }),
  });

  const s1 = defineStep(z.object({}), S1StateSchema, {
    key: 'S1',
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run() {
      options.failBeforeStep?.('S1');
      options.onStepExecuted?.('S1');
      await emitStageEvent(pool, job.userId, job.jobId, 'S1');

      const docs = await withUserContext(pool, job.userId, async (client) => {
        const res = await client.query<{
          id: string;
          kind: 'pdf' | 'pptx' | 'image';
          filename: string;
          sha256: string;
          pages: number;
          storage_key: string;
        }>(
          'select id, kind, filename, sha256, pages, storage_key from public.documents where course_id = $1 order by id asc',
          [job.courseId],
        );
        return res.rows;
      });
      if (docs.length === 0) throw new Error('NO_DOCUMENTS_UPLOADED');

      const docMetas: z.infer<typeof DocMetaSchema>[] = [];
      const warnings: string[] = [];
      let totalPages = 0;

      for (const doc of docs) {
        const stored = await objectStore.get(doc.storage_key);
        if (stored === null) throw new Error(`DOCUMENT_MISSING:${doc.id}`);
        if (doc.kind === 'pptx') {
          const parsed = parsePptx(stored.body, { docId: doc.id });
          await withUserContext(pool, job.userId, async (client) => {
            await client.query('delete from public.doc_pages where doc_id = $1', [doc.id]);
            for (const page of parsed.pages) {
              await client.query(
                `insert into public.doc_pages(doc_id, page, layout) values($1, $2, $3::jsonb)`,
                [doc.id, page.page, JSON.stringify(page)],
              );
            }
            await client.query(
              "update public.documents set pages = $2, parse_status = 'done' where id = $1",
              [doc.id, parsed.pages.length],
            );
          });
          totalPages += parsed.pages.length;
          docMetas.push({
            docId: doc.id,
            name: doc.filename,
            kind: doc.kind,
            pages: Math.max(1, parsed.pages.length),
            sha256: doc.sha256,
            layoutMismatch: false,
          });
        } else if (doc.kind === 'pdf') {
          const existing = await withUserContext(pool, job.userId, async (client) => {
            const res = await client.query<{ c: string }>(
              'select count(*)::text as c from public.doc_pages where doc_id = $1',
              [doc.id],
            );
            return Number(res.rows[0]?.c ?? 0);
          });
          if (existing > 0) {
            totalPages += existing;
            docMetas.push({
              docId: doc.id,
              name: doc.filename,
              kind: doc.kind,
              pages: Math.max(1, existing),
              sha256: doc.sha256,
              layoutMismatch: false,
            });
          } else {
            const plainBytes = new Uint8Array(stored.body.byteLength);
            plainBytes.set(stored.body);
            const ocrAdapter =
              options.pdfOcrAdapter === undefined
                ? process.env['OCR_DISABLE'] !== '1' && resolveTesseractBinary() !== null
                  ? createTesseractOcrAdapter()
                  : undefined
                : (options.pdfOcrAdapter ?? undefined);
            const parsedPages = await parsePdf({
              bytes: plainBytes,
              docId: doc.id,
              adapter: createPdfJsAdapter(),
              ...(ocrAdapter === undefined ? {} : { ocr: ocrAdapter }),
            });
            const ocrDegradedCount = parsedPages.filter((p) =>
              (p.diagnostics ?? []).some((d) => d.code === 'ocr_degraded'),
            ).length;
            if (ocrDegradedCount > 0) {
              warnings.push(
                `文档 ${doc.filename}（pdf）有 ${ocrDegradedCount}/${parsedPages.length} 页缺少可用文本层，已按 OCR 降级保留页框。`,
              );
            }
            await withUserContext(pool, job.userId, async (client) => {
              await client.query('delete from public.doc_pages where doc_id = $1', [doc.id]);
              for (const page of parsedPages) {
                await client.query(
                  `insert into public.doc_pages(doc_id, page, layout) values($1, $2, $3::jsonb)`,
                  [doc.id, page.page, JSON.stringify(page)],
                );
              }
              await client.query(
                "update public.documents set pages = $2, parse_status = 'done' where id = $1",
                [doc.id, parsedPages.length],
              );
            });
            totalPages += parsedPages.length;
            docMetas.push({
              docId: doc.id,
              name: doc.filename,
              kind: doc.kind,
              pages: Math.max(1, parsedPages.length),
              sha256: doc.sha256,
              layoutMismatch: false,
            });
          }
        } else {
          const existing = await withUserContext(pool, job.userId, async (client) => {
            const res = await client.query<{ c: string }>(
              'select count(*)::text as c from public.doc_pages where doc_id = $1',
              [doc.id],
            );
            return Number(res.rows[0]?.c ?? 0);
          });
          totalPages += existing;
          docMetas.push({
            docId: doc.id,
            name: doc.filename,
            kind: doc.kind,
            pages: Math.max(1, existing || doc.pages),
            sha256: doc.sha256,
            layoutMismatch: false,
          });
          if (existing === 0) {
            warnings.push(`文档 ${doc.filename}（${doc.kind}）缺少已解析页布局，已跳过正文抽取。`);
          }
        }
      }

      const output = { docMetas, pageCount: totalPages, warnings };
      return {
        ...output,
        stageHashes: appendStageHash(undefined, 'S1', { courseId: job.courseId, docs: docs.map((d) => ({ id: d.id, sha256: d.sha256 })) }, output, now().toISOString()),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s2 = defineStep(S1StateSchema, S2StateSchema, {
    key: 'S2',
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S2');
      options.onStepExecuted?.('S2');
      await emitStageEvent(pool, job.userId, job.jobId, 'S2');
      const pages = await loadCourseDocPages(pool, job.userId, job.courseId);
      const client = options.stageClient ?? makeStageClient(ctx);
      const skeleton: S2Skeleton = await splitChapters(
        { pages, courseName: courseMeta.name },
        client,
        stageJob,
      );
      const skeletonOut = {
        chapters: skeleton.chapters,
        warnings: skeleton.warnings,
        degraded: skeleton.degraded,
        promptVersion: skeleton.promptVersion,
      };
      return {
        ...prev,
        skeleton: skeletonOut,
        warnings: [...prev.warnings, ...skeleton.warnings],
        stageHashes: appendStageHash(prev.stageHashes, 'S2', { pageCount: prev.pageCount, docMetas: prev.docMetas }, skeletonOut, now().toISOString()),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s3 = defineStep(S2StateSchema, S3StateSchema, {
    key: 'S3',
    tier: 'reasoning',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S3');
      options.onStepExecuted?.('S3');
      await emitStageEvent(pool, job.userId, job.jobId, 'S3');
      const pages = await loadCourseDocPages(pool, job.userId, job.courseId);
      const client = options.stageClient ?? makeStageClient(ctx);
      const result = await extractNodes(
        {
          pages,
          chapters: prev.skeleton.chapters as S2Chapter[],
          courseName: courseMeta.name,
        },
        client,
        stageJob,
        { concurrency: 4, timeoutMs: 180_000 },
      );
      await withUserContext(pool, job.userId, async (db) => {
        for (const node of result.nodes) {
          await appendEvent(db, job.jobId, 'node_added', { node: { id: node.id, title: node.title } });
        }
      });
      return {
        docMetas: prev.docMetas,
        pageCount: prev.pageCount,
        skeleton: prev.skeleton,
        nodes: result.nodes as S3NodeDraft[],
        terms: result.terms,
        pendingChapters: result.pendingChapters,
        warnings: [...prev.warnings, ...result.warnings],
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S3',
          { chapters: prev.skeleton.chapters },
          { nodeCount: result.nodes.length, nodeIds: result.nodes.map((n) => n.id), pendingChapters: result.pendingChapters },
          now().toISOString(),
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s4 = defineStep(S3StateSchema, S4StateSchema, {
    key: 'S4',
    tier: 'reasoning',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S4');
      options.onStepExecuted?.('S4');
      await emitStageEvent(pool, job.userId, job.jobId, 'S4');
      const client = options.s4StageClient ?? options.stageClient ?? makeStageClient(ctx);
      const result = await extractEdges(
        {
          nodes: prev.nodes,
          chapters: prev.skeleton.chapters.map((c) => ({ id: c.id, title: c.title, order: c.order })),
          courseName: courseMeta.name,
        },
        client,
        stageJob,
        {
          concurrency: 4,
          timeoutMs: 600_000,
          ...(options.s4CrossMode === undefined ? {} : { crossMode: options.s4CrossMode }),
        },
      );
      const s4Stats = {
        crossMode: result.stats.crossMode,
        intraPromptTokens: result.stats.intraPromptTokens,
        crossPromptTokens: result.stats.crossPromptTokens,
        verifyPromptTokens: result.stats.verifyPromptTokens,
        totalPromptTokens: result.stats.totalPromptTokens,
        crossToIntraRatio: result.stats.crossToIntraRatio,
        crossPlusVerifyToIntraRatio: result.stats.crossPlusVerifyToIntraRatio,
        intraCalls: result.stats.intraCalls,
        crossCalls: result.stats.crossCalls,
        verifyCalls: result.stats.verifyCalls,
        attemptedCalls: result.stats.attemptedCalls,
        failedCalls: result.stats.failedCalls,
        duplicateEdgesMerged: result.stats.duplicateEdgesMerged,
        invalidEdgesDropped: result.stats.invalidEdgesDropped,
        flippedEdges: result.stats.flippedEdges,
        downgradedEdges: result.stats.downgradedEdges,
        droppedByVerify: result.stats.droppedByVerify,
        warnings: [...result.warnings],
      };
      return {
        ...prev,
        edges: result.edges,
        isolatedNodeIds: result.isolatedDiagnostics.map((d) => d.nodeId),
        warnings: [...prev.warnings, ...result.warnings],
        s4Stats,
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S4',
          { crossMode: s4Stats.crossMode, nodeIds: prev.nodes.map((n) => n.id), chapterIds: prev.skeleton.chapters.map((c) => c.id) },
          { edgeIds: result.edges.map((e) => e.id), s4Stats },
          now().toISOString(),
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s5 = defineStep(S4StateSchema, S5StateSchema, {
    key: 'S5',
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run(prev) {
      options.failBeforeStep?.('S5');
      options.onStepExecuted?.('S5');
      await emitStageEvent(pool, job.userId, job.jobId, 'S5');
      const pages = await loadCourseDocPages(pool, job.userId, job.courseId);
      const s5Chapters: S5Chapter[] = prev.skeleton.chapters.map((c) => ({
        id: c.id,
        order: c.order,
        title: c.title,
        docId: c.docId,
        pageFrom: c.pageFrom,
        pageTo: c.pageTo,
      }));
      const result = validateGraph({
        nodes: prev.nodes as S5Node[],
        edges: prev.edges as KnowledgeEdge[],
        pages,
        chapters: s5Chapters,
      });
      const s5Out = {
        nodeCount: result.nodes.length,
        edgeCount: result.edges.length,
        pendingNodeIds: result.pendingNodeIds,
        mergeGroupCount: result.mergeGroups.length,
      };
      return {
        docMetas: prev.docMetas,
        pageCount: prev.pageCount,
        skeleton: prev.skeleton,
        nodes: result.nodes as z.infer<typeof S3NodeDraftSchema>[],
        edges: result.edges,
        confidenceAdjustments: (result.confidenceAdjustments as S5ConfidenceAdjustment[]).map(
          (a) => ({ nodeId: a.nodeId, factor: a.factor }),
        ),
        mergeGroups: (result.mergeGroups as S5MergeGroup[]).map((m) => ({
          primaryId: m.primaryId,
          mergedIds: [...m.mergedIds],
        })),
        pendingNodeIds: result.pendingNodeIds,
        warnings: [...prev.warnings, ...result.warnings],
        ...(prev.s4Stats === undefined ? {} : { s4Stats: prev.s4Stats }),
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S5',
          {
            chapters: prev.skeleton.chapters.map((c) => ({ id: c.id, order: c.order, pageFrom: c.pageFrom, pageTo: c.pageTo })),
            nodes: prev.nodes,
            edges: prev.edges,
          },
          s5Out,
          now().toISOString(),
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s6 = defineStep(S5StateSchema, S6StateSchema, {
    key: 'S6',
    tier: 'reasoning',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S6');
      options.onStepExecuted?.('S6');
      await emitStageEvent(pool, job.userId, job.jobId, 'S6');
      const client = options.stageClient ?? makeStageClient(ctx);
      const result: S6Result = await alignSignals(
        {
          nodes: prev.nodes,
          ...(job.inputs.examsText === undefined ? {} : { examsText: job.inputs.examsText }),
          ...(job.inputs.scopeText === undefined ? {} : { scopeText: job.inputs.scopeText }),
          ...(job.inputs.homeworkText === undefined ? {} : { homeworkText: job.inputs.homeworkText }),
          courseName: courseMeta.name,
        },
        client,
        stageJob,
      );
      return {
        ...prev,
        s6: result,
        warnings: [...prev.warnings, ...result.warnings],
        stageHashes: appendStageHash(prev.stageHashes, 'S6', { nodeCount: prev.nodes.length }, { signalSummary: result.signalSummary, warnings: result.warnings }, now().toISOString()),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s7 = defineStep(S6StateSchema, S7StateSchema, {
    key: 'S7',
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run(prev) {
      options.failBeforeStep?.('S7');
      options.onStepExecuted?.('S7');
      await emitStageEvent(pool, job.userId, job.jobId, 'S7');
      const s6Result = prev.s6 as S6Result;
      const graphReadyAt = now().toISOString();
      const assembled = assembleCourseGraph({
        courseId: job.courseId,
        name: courseMeta.name,
        license: courseMeta.license,
        docs: prev.docMetas,
        chapters: prev.skeleton.chapters.map((c) => ({
          id: c.id,
          title: c.title,
          order: c.order,
        })),
        nodes: prev.nodes,
        edges: prev.edges,
        exams: s6Result.exams,
        scope: s6Result.scope,
        homework: s6Result.homework,
        signalSummary: s6Result.signalSummary,
        referenceYear,
        scopeConfirmed: s6Result.scope.length > 0,
        confidenceAdjustments: prev.confidenceAdjustments,
        mergeGroups: prev.mergeGroups,
        pipeline: {
          promptVersion: 's1_s12_v1',
          models: options.modelLabels ?? {},
          generatedAt: graphReadyAt,
        },
        warnings: prev.warnings,
      });

      const graph = CourseGraphSchema.parse(assembled.graph);
      await withUserContext(pool, job.userId, async (client) => {
        await client.query(
          `insert into api.course_graphs(course_id, graph, updated_at)
           values($1, $2::jsonb, now())
           on conflict (course_id) do update
           set graph = excluded.graph, updated_at = excluded.updated_at`,
          [job.courseId, JSON.stringify(graph)],
        );
        await client.query('delete from public.edges where course_id = $1', [job.courseId]);
        await client.query('delete from public.nodes where course_id = $1', [job.courseId]);
        for (const n of graph.nodes) {
          await client.query(
            `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
             values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
            [
              n.id,
              job.courseId,
              n.chapterId,
              n.title,
              n.nodeType,
              n.difficulty,
              n.minutes,
              JSON.stringify(n.weight),
              JSON.stringify(n.evidence),
              JSON.stringify(n.terms),
            ],
          );
        }
        for (const e of graph.edges) {
          await client.query(
            `insert into public.edges(id, course_id, source, target, type, confidence, why, evidence, origin)
             values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
            [
              e.id,
              job.courseId,
              e.source,
              e.target,
              e.type,
              e.confidence,
              e.why,
              JSON.stringify(e.evidence),
              e.origin,
            ],
          );
        }
        await client.query("update public.courses set status = 'ready' where id = $1", [
          job.courseId,
        ]);
      });

      // S7 只发布图谱并返回 graphReadyAt；父 job 保持 running，不发 done。
      const s7Out = {
        courseId: job.courseId,
        nodeCount: graph.nodes.length,
        edgeCount: graph.edges.length,
        weightSum: assembled.weightSum,
        graphReadyAt,
      };
      return {
        ...s7Out,
        warnings: assembled.warnings,
        ...(prev.s4Stats === undefined ? {} : { s4Stats: prev.s4Stats }),
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S7',
          {
            nodes: prev.nodes,
            edges: prev.edges,
            exams: s6Result.exams,
            scope: s6Result.scope,
            homework: s6Result.homework,
            confidenceAdjustments: prev.confidenceAdjustments,
            mergeGroups: prev.mergeGroups,
          },
          { ...s7Out, graphSha256: sha256Json(graph) },
          graphReadyAt,
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s8 = defineStep(S7StateSchema, S8StateSchema, {
    key: 'S8',
    tier: 'reasoning',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S8');
      options.onStepExecuted?.('S8');
      await emitStageEvent(pool, job.userId, job.jobId, 'S8');
      if (options.runS8 === false) {
        return { ...prev, lectureCount: 0, degradedLectureCount: 0 };
      }

      const graph = await loadCourseGraph(pool, job.userId, job.courseId);
      const pages = await loadCourseDocPages(pool, job.userId, job.courseId);
      const topK = options.s8TopK ?? INITIAL_S8_LECTURE_COUNT;
      const targets = [...graph.nodes]
        .sort((a, b) => b.weight.value - a.weight.value || a.id.localeCompare(b.id))
        .slice(0, topK);
      const client = options.stageClient ?? makeStageClient(ctx);
      const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
      const glossary = graph.nodes.flatMap((n) => n.terms);

      let lectureCount = 0;
      let degradedLectureCount = 0;
      const nextWarnings = [...prev.warnings];

      for (const node of targets) {
        const prereqs: S8Prerequisite[] = graph.edges
          .filter((e) => e.target === node.id && (e.type === 'hard' || e.type === 'soft'))
          .map((e) => nodeById.get(e.source))
          .filter((n): n is NonNullable<typeof n> => n !== undefined)
          .map((n) => ({ nodeId: n.id, title: n.title, summary: n.summary }));
        const s8Input = {
          courseName: graph.name,
          node: {
            id: node.id,
            chapterId: node.chapterId,
            title: node.title,
            summary: node.summary,
            nodeType: node.nodeType,
            difficulty: node.difficulty,
            terms: node.terms,
            pageSpan: node.pageSpan,
            evidence: node.evidence,
          } satisfies S8NodeInput,
          pages,
          prerequisites: prereqs,
          glossary,
        };
        let lecture: Lecture;
        if (boundClient !== undefined || options.stageClient !== undefined) {
          const res = await generateLecture(s8Input, client, stageJob);
          lecture = res.lecture;
          if (res.degraded) degradedLectureCount += 1;
        } else {
          const degraded = buildDegradedLecture(s8Input, 'MODEL_UNAVAILABLE');
          lecture = degraded.lecture;
          degradedLectureCount += 1;
        }
        await withUserContext(pool, job.userId, async (db) => {
          await persistLectureRow(db, job.courseId, node.id, lecture);
          await appendEvent(db, job.jobId, 'asset_ready', {
            kind: 'lecture',
            nodeId: node.id,
            url: `/api/v1/courses/${job.courseId}/lectures/${node.id}`,
          });
        });
        lectureCount += 1;
      }

      if (degradedLectureCount > 0) {
        nextWarnings.push(`S8: ${degradedLectureCount} 篇初始讲义以原文大纲降级发布。`);
      }
      return {
        ...prev,
        lectureCount,
        degradedLectureCount,
        warnings: nextWarnings,
        stageHashes: appendStageHash(prev.stageHashes, 'S8', { topK, targetIds: targets.map((t) => t.id) }, { lectureCount, degradedLectureCount }, now().toISOString()),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s9 = defineStep(S8StateSchema, S9StateSchema, {
    key: 'S9',
    tier: 'reasoning',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S9');
      options.onStepExecuted?.('S9');
      await emitStageEvent(pool, job.userId, job.jobId, 'S9');
      if (options.seedQuiz === false) {
        return {
          ...prev,
          sampledChapterIds: [],
          chapterCounts: {},
          insertedQuizCount: 0,
          totalDiagnosticCount: 0,
          quizShortfalls: [],
        };
      }
      // S9 必须走绑定同一持久 PgLedger 的 ctx.request，防止题目生成用量漏记
      const boundStageClient = options.stageClient ?? makeStageClient(ctx);
      const summary = await seedDiagnosticQuiz(
        pool,
        job.userId,
        job.courseId,
        job.jobId,
        boundClient !== undefined || options.stageClient !== undefined ? boundStageClient : undefined,
      );
      return {
        ...prev,
        sampledChapterIds: summary.sampledChapterIds,
        chapterCounts: summary.chapterCounts,
        insertedQuizCount: summary.insertedCount,
        totalDiagnosticCount: summary.totalDiagnosticCount,
        quizShortfalls: summary.shortfalls,
        warnings: [...prev.warnings, ...summary.warnings],
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S9',
          {
            courseId: job.courseId,
            graphOutputSha256: prev.stageHashes?.['S7']?.outputSha256 ?? null,
            sampledChapterIds: summary.sampledChapterIds,
            lectureCount: prev.lectureCount,
          },
          {
            insertedCount: summary.insertedCount,
            totalDiagnosticCount: summary.totalDiagnosticCount,
            chapterCounts: summary.chapterCounts,
            shortfalls: summary.shortfalls,
            warnings: summary.warnings,
          },
          now().toISOString(),
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s10 = defineStep(S9StateSchema, S10StateSchema, {
    key: 'S10',
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S10');
      options.onStepExecuted?.('S10');
      await emitStageEvent(pool, job.userId, job.jobId, 'S10');
      if (options.onS10 === undefined) {
        const s10Out = { s10Status: 'skipped_unconfigured' as const, ttsChars: 0 };
        return {
          ...prev,
          ...s10Out,
          stageHashes: appendStageHash(
            prev.stageHashes,
            'S10',
            { courseId: job.courseId, graphOutputSha256: prev.stageHashes?.['S7']?.outputSha256 ?? null, configured: false },
            s10Out,
            now().toISOString(),
          ),
        };
      }
      const graph = await loadCourseGraph(pool, job.userId, job.courseId);
      const pages = await loadCourseDocPages(pool, job.userId, job.courseId);
      const client = options.stageClient ?? makeStageClient(ctx);
      const res = await options.onS10({ job, graph, pages, stageClient: client });
      const s10Out = { s10Status: res.status, ttsChars: res.chars, warnings: res.warnings ?? [] };
      return {
        ...prev,
        s10Status: res.status,
        ttsChars: res.chars,
        warnings: [...prev.warnings, ...(res.warnings ?? [])],
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S10',
          { courseId: job.courseId, graphOutputSha256: prev.stageHashes?.['S7']?.outputSha256 ?? null, configured: true },
          s10Out,
          now().toISOString(),
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s11 = defineStep(S10StateSchema, S11StateSchema, {
    key: 'S11',
    tier: 'reasoning',
    retry: { max: 0, backoffMs: [] },
    async run(prev, ctx) {
      options.failBeforeStep?.('S11');
      options.onStepExecuted?.('S11');
      await emitStageEvent(pool, job.userId, job.jobId, 'S11');
      if (options.onS11 === undefined) {
        const s11Out = { s11Status: 'skipped_unconfigured' as const, diagramCount: 0, degradedDiagramCount: 0 };
        return {
          ...prev,
          ...s11Out,
          stageHashes: appendStageHash(
            prev.stageHashes,
            'S11',
            { courseId: job.courseId, graphOutputSha256: prev.stageHashes?.['S7']?.outputSha256 ?? null, configured: false },
            s11Out,
            now().toISOString(),
          ),
        };
      }
      const graph = await loadCourseGraph(pool, job.userId, job.courseId);
      const pages = await loadCourseDocPages(pool, job.userId, job.courseId);
      const client = options.stageClient ?? makeStageClient(ctx);
      const res = await options.onS11({ job, graph, pages, stageClient: client });
      const s11Out = {
        s11Status: res.status,
        diagramCount: res.diagramCount,
        degradedDiagramCount: res.degradedDiagramCount,
        warnings: res.warnings ?? [],
      };
      return {
        ...prev,
        s11Status: res.status,
        diagramCount: res.diagramCount,
        degradedDiagramCount: res.degradedDiagramCount,
        warnings: [...prev.warnings, ...(res.warnings ?? [])],
        stageHashes: appendStageHash(
          prev.stageHashes,
          'S11',
          { courseId: job.courseId, graphOutputSha256: prev.stageHashes?.['S7']?.outputSha256 ?? null, configured: true },
          s11Out,
          now().toISOString(),
        ),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const s12 = defineStep(S11StateSchema, S12StateSchema, {
    key: 'S12',
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run(prev) {
      options.failBeforeStep?.('S12');
      options.onStepExecuted?.('S12');
      await emitStageEvent(pool, job.userId, job.jobId, 'S12');

      const { promptTokens, completionTokens, monthlyTokens, monthlyChars } = await withUserContext(
        pool,
        job.userId,
        async (client) => {
          const jobRow = await client.query<{
            checkpoint: { usage?: { prompt?: number; completion?: number } };
          }>('select checkpoint from public.jobs where id = $1', [job.jobId]);
          const u = jobRow.rows[0]?.checkpoint?.usage;
          const mRes = await client.query<{ tokens: string; chars: string }>(
            'select tokens, chars from api.monthly_usage where user_id = $1 and month = $2',
            [job.userId, monthKey(now())],
          );
          return {
            promptTokens: u?.prompt ?? 0,
            completionTokens: u?.completion ?? 0,
            monthlyTokens: Number(mRes.rows[0]?.tokens ?? 0),
            monthlyChars: Number(mRes.rows[0]?.chars ?? 0),
          };
        },
      );

      const settledAt = now().toISOString();
      const settled = await settleJobS12({
        courseId: job.courseId,
        jobId: job.jobId,
        settledAt,
        ledger: [
          {
            stage: 'S1-S11',
            promptTokens,
            completionTokens,
            characters: prev.ttsChars,
          },
        ],
        objects: {
          listKeys: (prefix) => objectStore.list(prefix),
          deleteKeys: (keys) => objectStore.deleteMany(keys),
        },
        stats: {
          steps: 12,
          nodes: prev.nodeCount,
          edges: prev.edgeCount,
          lectures: prev.lectureCount,
          diagnosticQuizCount: prev.totalDiagnosticCount,
          sampledChapterIds: prev.sampledChapterIds,
          diagramCount: prev.diagramCount,
          s10Status: prev.s10Status,
          s11Status: prev.s11Status,
        },
      });

      const s12Out = {
        stats: settled.doneEvent.payload.stats,
        cost: settled.doneEvent.payload.cost,
        reconciledMonthlyTokens: monthlyTokens,
        reconciledMonthlyChars: monthlyChars,
        cleanupDeletedCount: settled.cleanup.deletedCount,
        settledAt,
      };
      // 不在 S12 重复累加 api.monthly_usage；终态与唯一 done 由 queue.ts 在 S12 事务中写入。
      return {
        courseId: job.courseId,
        nodeCount: prev.nodeCount,
        edgeCount: prev.edgeCount,
        weightSum: prev.weightSum,
        graphReadyAt: prev.graphReadyAt,
        lectureCount: prev.lectureCount,
        sampledChapterIds: prev.sampledChapterIds,
        diagnosticQuizCount: prev.totalDiagnosticCount,
        quizShortfalls: prev.quizShortfalls,
        diagramCount: prev.diagramCount,
        warnings: [...prev.warnings, ...settled.warnings],
        ...s12Out,
        ...(prev.s4Stats === undefined ? {} : { s4Stats: prev.s4Stats }),
        stageHashes: appendStageHash(prev.stageHashes, 'S12', { promptTokens, completionTokens, ttsChars: prev.ttsChars }, s12Out, settledAt),
      };
    },
    async degrade(_i, _c, err) {
      throw err;
    },
  });

  const steps: readonly Stage[] = [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12];
  const rawResult = await runJob(
    pool,
    { jobId: job.jobId, courseId: job.courseId, userId: job.userId },
    steps,
    {},
    boundClient,
    'graph',
  );
  const finalState = S12StateSchema.parse(rawResult);
  const finalGraph = await loadCourseGraph(pool, job.userId, job.courseId);

  return {
    jobId: job.jobId,
    courseId: job.courseId,
    graph: finalGraph,
    nodeCount: finalState.nodeCount,
    edgeCount: finalState.edgeCount,
    graphReadyAt: finalState.graphReadyAt,
    lectureCount: finalState.lectureCount,
    quizCount: finalState.diagnosticQuizCount,
    sampledChapterIds: finalState.sampledChapterIds,
    quizShortfalls: finalState.quizShortfalls,
    warnings: finalState.warnings,
    usageTokens: finalState.cost.tokens,
    ttsChars: finalState.cost.chars,
    reconciledMonthlyTokens: finalState.reconciledMonthlyTokens,
    reconciledMonthlyChars: finalState.reconciledMonthlyChars,
    cleanupDeletedCount: finalState.cleanupDeletedCount,
    settledAt: finalState.settledAt,
  };
}

/** 向后兼容别名（现已执行完整 S1–S12 并由 S12 终结父 job）。 */
export const runS1S7IngestJob = runCourseIngestJob;
