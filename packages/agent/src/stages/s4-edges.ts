/**
 * AGENT-04 S4 —— 先修依赖推理（§5.4）。
 *
 * - 章内推理：按章并行（p-limit(3)），输入该章所有节点与摘要，输出章内 hard/soft/related 边。
 * - 跨章推理：先完成章内推理，再取各章 top-5 核心节点的标题与摘要做一次跨章推理，
 *   控制跨章输入 token 不超过章内推理输入 token 的 60%，只接受跨章边。
 * - 模型只负责给出边与 why；真实 evidence 由 target 节点（缺失时回退 source 节点）的
 *   真实证据绑定，不伪造页/块；why 或证据缺失的边直接丢弃并计数。
 * - 输出节点按入边/出边均为空判定孤立节点并生成明确诊断，同时统计孤立比例。
 */
import type { DependencyType, Evidence, KnowledgeEdge, NodeType } from '@examgraph/schema';
import { DependencyTypeSchema } from '@examgraph/schema';
import pLimit from 'p-limit';
import { z } from 'zod';

import { stageScope, type StageClient, type StageJob, type StageRunOptions } from './common.js';
import { loadPrompt } from './prompt.js';

export const S4_PROMPT_VERSION = 's4_v1';
const S4_PROMPT_FILE = 's4_v1.md';
export const S4_DEFAULT_CONCURRENCY = 3;
/** 跨章推理每章仅取 top-5 核心节点（标题 + 摘要）。 */
export const S4_CROSS_CHAPTER_TOP_K = 5;
/** 跨章推理输入 token 相对章内推理输入 token 的上限（AC3）。 */
export const S4_CROSS_TOKEN_RATIO_LIMIT = 0.6;
const S4_MAX_TOKENS = 8192;

export interface S4Node {
  id: string;
  chapterId: string;
  title: string;
  summary: string;
  nodeType?: NodeType;
  difficulty?: number;
  pageSpan?: { docId: string; from: number; to: number };
  evidence?: readonly Evidence[];
  terms?: readonly { term: string; def: string }[];
  weight?: { value: number };
}

export interface S4Chapter {
  id: string;
  title: string;
  order: number;
}

export interface S4Input {
  nodes: readonly S4Node[];
  chapters?: readonly S4Chapter[];
  courseName?: string;
}

export interface S4RunOptions extends StageRunOptions {
  concurrency?: number;
}

export interface S4IsolatedDiagnostic {
  code: 'ISOLATED_NODE';
  nodeId: string;
  title: string;
  chapterId: string;
  inDegree: 0;
  outDegree: 0;
  reason: string;
}

export interface S4IsolatedStats {
  total: number;
  isolatedCount: number;
  isolatedIds: string[];
  rate: number;
}

export interface S4ChapterStats {
  chapterId: string;
  ok: boolean;
  promptTokens: number;
  edgeCount: number;
  error?: string;
}

export interface S4Stats {
  intraPromptTokens: number;
  crossPromptTokens: number;
  totalPromptTokens: number;
  crossToIntraRatio: number;
  intraCalls: number;
  crossCalls: number;
  crossCoreNodeIds: string[];
  duplicateEdgesMerged: number;
  invalidEdgesDropped: number;
  chapters: S4ChapterStats[];
}

export interface S4Result {
  edges: KnowledgeEdge[];
  isolatedDiagnostics: S4IsolatedDiagnostic[];
  isolatedRate: number;
  stats: S4Stats;
  warnings: string[];
  promptVersion: string;
}

export const S4ModelEdgeSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  type: DependencyTypeSchema,
  confidence: z.number().min(0).max(1),
  why: z.string().trim().min(1),
});

export const S4OutputSchema = z.object({
  edges: z.array(S4ModelEdgeSchema),
});

export type S4ModelEdge = z.infer<typeof S4ModelEdgeSchema>;

interface EdgeDraft {
  source: string;
  target: string;
  type: DependencyType;
  confidence: number;
  why: string;
  evidence: Evidence[];
  origin: 'llm';
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function usableEvidence(node: S4Node | undefined): Evidence[] {
  if (node?.evidence === undefined) return [];
  return node.evidence
    .filter((item) => item.blocks.length > 0)
    .map((item) => ({ docId: item.docId, page: item.page, blocks: [...item.blocks] }));
}

function resolveChapters(input: S4Input): S4Chapter[] {
  const byId = new Map<string, S4Chapter>();
  for (const chapter of input.chapters ?? []) byId.set(chapter.id, { ...chapter });
  let nextOrder = Math.max(-1, ...[...byId.values()].map((chapter) => chapter.order)) + 1;
  for (const node of input.nodes) {
    if (byId.has(node.chapterId)) continue;
    byId.set(node.chapterId, {
      id: node.chapterId,
      title: node.chapterId,
      order: nextOrder,
    });
    nextOrder += 1;
  }
  return [...byId.values()]
    .filter((chapter) => input.nodes.some((node) => node.chapterId === chapter.id))
    .sort((a, b) => a.order - b.order || compareStrings(a.id, b.id));
}

function describeNode(node: S4Node): string {
  const meta: string[] = [`id=${node.id}`, `title=${node.title}`];
  if (node.pageSpan !== undefined) meta.push(`pages=${node.pageSpan.from}-${node.pageSpan.to}`);
  if (node.nodeType !== undefined) meta.push(`nodeType=${node.nodeType}`);
  if (node.difficulty !== undefined) meta.push(`difficulty=${node.difficulty}`);
  if (node.terms !== undefined && node.terms.length > 0) {
    meta.push(`terms=${node.terms.map((term) => term.term).join('、')}`);
  }
  return `- ${meta.join('; ')}\n  summary: ${node.summary}`;
}

function buildIntraUserPrompt(
  input: S4Input,
  chapter: S4Chapter,
  chapterNodes: readonly S4Node[],
): string {
  // 保留调用方传入的节点顺序（通常对应章节内页序/教学顺序），不按 ID 重排。
  const ordered = [...chapterNodes];
  return [
    `课程：${input.courseName ?? '未命名课程'}`,
    `任务：章内先修推理（只输出本章节点之间的边，禁止输出其他章节节点）`,
    `当前章节：${chapter.id} | ${chapter.title}`,
    `本章节点（共 ${ordered.length} 个，按章节内顺序排列）：`,
    ...ordered.map(describeNode),
  ].join('\n');
}

function buildCrossUserPrompt(
  input: S4Input,
  selected: ReadonlyMap<string, readonly S4Node[]>,
  chapters: readonly S4Chapter[],
): string {
  const lines = [
    `课程：${input.courseName ?? '未命名课程'}`,
    '任务：跨章先修推理（仅根据以下各章 top-5 核心节点的标题与摘要，只输出 source 与 target 属于不同章节的边；不要输出同章节点之间的边）',
    '跨章判定要求（严格执行）：',
    '1. 只输出 source 与 target 属于不同章节的边；同章节点之间的边已由章内阶段处理，不要重复输出。',
    '2. 对每条候选跨章边，先检查 target 的标题/摘要是否直接出现或直接依赖 source 的核心概念：若 target 明确使用、读取、匹配、解析、定义、属于 source 机制的具体协议/应用，或 target 摘要直接引用 source 的基础表示/机制（如地址、掩码、首部、协议号/端口、路由转发、链路状态等），才输出 source -> target；仅仅同属网络课程或主题相关不要输出。',
    '3. 方向必须正确：source 是更基础/更早的前置，target 是更具体/更晚的使用者；不要反向。',
    '4. why 必须写出 target 标题或摘要中的直接依据（引用其中的关键词），不能只写空泛的“属于网络基础”；每条边仍须给出非空 why 与 0–1 的 confidence。',
    '5. 通常较早章节的基础节点才会成为后续章节的前置；请优先检查较早章节的核心节点（尤其是第 1–2 章的基础表示/机制）对后续章节节点的直接支撑；两个后续章节的具体机制之间，除非明确是通用基础机制与具体协议/应用的关系，否则不要判 hard。',
    '6. 请系统检查所有章节对（不要只检查相邻章节，也不要只输出少量示例）：对每个核心节点，确认其他章节中是否存在直接依赖它或被它直接依赖的节点；有直接依据的跨章 hard 前置不要遗漏，没有直接依据的不要制造。',
    '各章核心节点（每行括号内为所属章节）：',
  ];
  for (const chapter of chapters) {
    const nodes = selected.get(chapter.id) ?? [];
    if (nodes.length === 0) continue;
    lines.push(`第 ${chapter.order + 1} 章 [${chapter.id}] ${chapter.title}：`);
    for (const node of nodes) {
      lines.push(`- [${node.id}] (chapter=${node.chapterId}) ${node.title}`);
      lines.push(`  summary: ${node.summary}`);
    }
  }
  return lines.join('\n');
}

function buildCoreSelection(
  chapters: readonly S4Chapter[],
  nodes: readonly S4Node[],
  intraEdges: readonly EdgeDraft[],
): Map<string, S4Node[]> {
  const degree = new Map<string, number>();
  for (const edge of intraEdges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  const selected = new Map<string, S4Node[]>();
  for (const chapter of chapters) {
    const chapterNodes = nodes
      .filter((node) => node.chapterId === chapter.id)
      .sort(
        (a, b) =>
          (b.weight?.value ?? 0) - (a.weight?.value ?? 0) ||
          (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) ||
          (b.terms?.length ?? 0) - (a.terms?.length ?? 0) ||
          (b.evidence?.length ?? 0) - (a.evidence?.length ?? 0) ||
          (b.difficulty ?? 0) - (a.difficulty ?? 0) ||
          compareStrings(a.id, b.id),
      );
    selected.set(chapter.id, chapterNodes.slice(0, S4_CROSS_CHAPTER_TOP_K));
  }
  return selected;
}

interface ValidatedEdges {
  edges: EdgeDraft[];
  dropped: number;
}

function validateModelEdges(
  rawEdges: readonly S4ModelEdge[],
  nodesById: ReadonlyMap<string, S4Node>,
  allowedNodeIds: ReadonlySet<string>,
  crossOnly: boolean,
): ValidatedEdges {
  const edges: EdgeDraft[] = [];
  let dropped = 0;
  for (const raw of rawEdges) {
    const source = raw.source.trim();
    const target = raw.target.trim();
    const why = raw.why.trim();
    const sourceNode = nodesById.get(source);
    const targetNode = nodesById.get(target);
    if (
      source === '' ||
      target === '' ||
      why === '' ||
      source === target ||
      sourceNode === undefined ||
      targetNode === undefined ||
      !allowedNodeIds.has(source) ||
      !allowedNodeIds.has(target) ||
      (crossOnly && sourceNode.chapterId === targetNode.chapterId)
    ) {
      dropped += 1;
      continue;
    }
    let evidence = usableEvidence(targetNode);
    if (evidence.length === 0) evidence = usableEvidence(sourceNode);
    if (evidence.length === 0) {
      dropped += 1;
      continue;
    }
    edges.push({
      source,
      target,
      type: raw.type,
      confidence: raw.confidence,
      why,
      evidence,
      origin: 'llm',
    });
  }
  return { edges, dropped };
}

const TYPE_PRIORITY: Record<DependencyType, number> = { hard: 3, soft: 2, related: 1 };

function isBetterEdge(candidate: EdgeDraft, existing: EdgeDraft): boolean {
  if (candidate.confidence !== existing.confidence) {
    return candidate.confidence > existing.confidence;
  }
  if (TYPE_PRIORITY[candidate.type] !== TYPE_PRIORITY[existing.type]) {
    return TYPE_PRIORITY[candidate.type] > TYPE_PRIORITY[existing.type];
  }
  if (candidate.why.length !== existing.why.length) {
    return candidate.why.length > existing.why.length;
  }
  return compareStrings(candidate.why, existing.why) < 0;
}

function dedupeEdges(drafts: readonly EdgeDraft[]): {
  edges: EdgeDraft[];
  merged: number;
} {
  const byPair = new Map<string, EdgeDraft>();
  let merged = 0;
  for (const draft of drafts) {
    const key = `${draft.source}->${draft.target}`;
    const existing = byPair.get(key);
    if (existing === undefined) {
      byPair.set(key, draft);
      continue;
    }
    merged += 1;
    if (isBetterEdge(draft, existing)) byPair.set(key, draft);
  }
  const sorted = [...byPair.values()].sort(
    (a, b) =>
      compareStrings(a.source, b.source) ||
      compareStrings(a.target, b.target) ||
      TYPE_PRIORITY[b.type] - TYPE_PRIORITY[a.type] ||
      compareStrings(a.why, b.why),
  );
  return {
    edges: sorted,
    merged,
  };
}

function finalizeEdges(sorted: readonly EdgeDraft[]): KnowledgeEdge[] {
  return sorted.map((edge) => ({
    id: `e-${edge.source}-${edge.target}-${edge.type}`,
    source: edge.source,
    target: edge.target,
    type: edge.type,
    confidence: edge.confidence,
    why: edge.why,
    evidence: edge.evidence,
    origin: edge.origin,
  }));
}

export function diagnoseIsolatedNodes(
  nodes: readonly Pick<S4Node, 'id' | 'title' | 'chapterId'>[],
  edges: readonly Pick<KnowledgeEdge, 'source' | 'target'>[],
): S4IsolatedDiagnostic[] {
  const incoming = new Set<string>();
  const outgoing = new Set<string>();
  for (const edge of edges) {
    outgoing.add(edge.source);
    incoming.add(edge.target);
  }
  return nodes
    .filter((node) => !incoming.has(node.id) && !outgoing.has(node.id))
    .sort((a, b) => compareStrings(a.id, b.id))
    .map((node) => ({
      code: 'ISOLATED_NODE' as const,
      nodeId: node.id,
      title: node.title,
      chapterId: node.chapterId,
      inDegree: 0 as const,
      outDegree: 0 as const,
      reason: '无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。',
    }));
}

export function isolatedNodeStats(
  nodes: readonly Pick<S4Node, 'id' | 'title' | 'chapterId'>[],
  edges: readonly Pick<KnowledgeEdge, 'source' | 'target'>[],
): S4IsolatedStats {
  const diagnostics = diagnoseIsolatedNodes(nodes, edges);
  return {
    total: nodes.length,
    isolatedCount: diagnostics.length,
    isolatedIds: diagnostics.map((diagnostic) => diagnostic.nodeId),
    rate: nodes.length === 0 ? 0 : diagnostics.length / nodes.length,
  };
}

interface PhaseRun {
  ok: boolean;
  edges: S4ModelEdge[];
  promptTokens: number;
  error?: string;
}

async function runPhase(
  client: StageClient,
  job: StageJob,
  stepKey: string,
  system: string,
  user: string,
  options: S4RunOptions,
): Promise<PhaseRun> {
  try {
    const response = await client.request(stageScope(job, stepKey), {
      tier: 'reasoning',
      system,
      user,
      schema: S4OutputSchema,
      temperature: 0.1,
      maxTokens: S4_MAX_TOKENS,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    const parsed = S4OutputSchema.parse(response.data);
    return { ok: true, edges: parsed.edges, promptTokens: response.usage.promptTokens };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return {
      ok: false,
      edges: [],
      promptTokens: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function extractEdges(
  input: S4Input,
  client: StageClient,
  job: StageJob,
  options: S4RunOptions = {},
): Promise<S4Result> {
  const promptVersion = S4_PROMPT_VERSION;
  if (input.nodes.length === 0) {
    return {
      edges: [],
      isolatedDiagnostics: [],
      isolatedRate: 0,
      stats: {
        intraPromptTokens: 0,
        crossPromptTokens: 0,
        totalPromptTokens: 0,
        crossToIntraRatio: 0,
        intraCalls: 0,
        crossCalls: 0,
        crossCoreNodeIds: [],
        duplicateEdgesMerged: 0,
        invalidEdgesDropped: 0,
        chapters: [],
      },
      warnings: ['S4 没有可推理的节点'],
      promptVersion,
    };
  }
  const system = loadPrompt(S4_PROMPT_FILE);
  const chapters = resolveChapters(input);
  const nodesById = new Map(input.nodes.map((node) => [node.id, node]));
  const nodesByChapter = new Map<string, S4Node[]>();
  for (const node of input.nodes) {
    const list = nodesByChapter.get(node.chapterId) ?? [];
    list.push(node);
    nodesByChapter.set(node.chapterId, list);
  }
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? S4_DEFAULT_CONCURRENCY));
  const limit = pLimit(concurrency);
  const warnings: string[] = [];
  let invalidEdgesDropped = 0;
  let duplicateEdgesMerged = 0;

  const intraRuns = await Promise.all(
    chapters.map((chapter) =>
      limit(async () => {
        const chapterNodes = nodesByChapter.get(chapter.id) ?? [];
        const user = buildIntraUserPrompt(input, chapter, chapterNodes);
        const run = await runPhase(client, job, `S4:intra:${chapter.id}`, system, user, options);
        if (!run.ok) {
          warnings.push(`S4 章内推理失败（${chapter.id}），跳过该章：${run.error ?? 'UNKNOWN'}`);
          return {
            chapter,
            ok: false,
            promptTokens: 0,
            edges: [] as EdgeDraft[],
            dropped: 0,
            error: run.error,
          };
        }
        const allowed = new Set(chapterNodes.map((node) => node.id));
        const validated = validateModelEdges(run.edges, nodesById, allowed, false);
        return {
          chapter,
          ok: true,
          promptTokens: run.promptTokens,
          edges: validated.edges,
          dropped: validated.dropped,
        };
      }),
    ),
  );

  const intraEdges: EdgeDraft[] = [];
  const intraPromptTokens = intraRuns.reduce((sum, run) => sum + run.promptTokens, 0);
  const chapterStats: S4ChapterStats[] = [];
  for (const run of intraRuns) {
    intraEdges.push(...run.edges);
    invalidEdgesDropped += run.dropped;
    chapterStats.push({
      chapterId: run.chapter.id,
      ok: run.ok,
      promptTokens: run.promptTokens,
      edgeCount: run.edges.length,
      ...(run.error === undefined ? {} : { error: run.error }),
    });
  }

  const crossSelected = buildCoreSelection(chapters, input.nodes, intraEdges);
  const crossCoreNodeIds = chapters.flatMap((chapter) =>
    (crossSelected.get(chapter.id) ?? []).map((node) => node.id),
  );
  let crossPromptTokens = 0;
  let crossCalls = 0;
  const crossEdges: EdgeDraft[] = [];
  if (chapters.length >= 2 && crossCoreNodeIds.length >= 2) {
    const crossUser = buildCrossUserPrompt(input, crossSelected, chapters);
    const crossRun = await runPhase(client, job, 'S4:cross', system, crossUser, options);
    crossCalls = 1;
    if (!crossRun.ok) {
      warnings.push(`S4 跨章推理失败，跳过跨章边：${crossRun.error ?? 'UNKNOWN'}`);
    } else {
      crossPromptTokens = crossRun.promptTokens;
      const allowed = new Set(crossCoreNodeIds);
      const validated = validateModelEdges(crossRun.edges, nodesById, allowed, true);
      crossEdges.push(...validated.edges);
      invalidEdgesDropped += validated.dropped;
    }
  } else if (chapters.length === 1) {
    warnings.push('S4 仅有一个章节，跳过跨章推理');
  }

  const deduped = dedupeEdges([...intraEdges, ...crossEdges]);
  duplicateEdgesMerged += deduped.merged;
  const edges = finalizeEdges(deduped.edges);
  const diagnostics = diagnoseIsolatedNodes(input.nodes, edges);
  const isolatedStats = isolatedNodeStats(input.nodes, edges);
  const stats: S4Stats = {
    intraPromptTokens,
    crossPromptTokens,
    totalPromptTokens: intraPromptTokens + crossPromptTokens,
    crossToIntraRatio: intraPromptTokens === 0 ? 0 : crossPromptTokens / intraPromptTokens,
    intraCalls: intraRuns.filter((run) => run.ok).length,
    crossCalls,
    crossCoreNodeIds,
    duplicateEdgesMerged,
    invalidEdgesDropped,
    chapters: chapterStats,
  };
  if (stats.crossToIntraRatio > S4_CROSS_TOKEN_RATIO_LIMIT) {
    warnings.push(
      `S4 跨章输入 token 为章内输入的 ${(stats.crossToIntraRatio * 100).toFixed(1)}%，超过 60% 上限`,
    );
  }
  return {
    edges,
    isolatedDiagnostics: diagnostics,
    isolatedRate: isolatedStats.rate,
    stats,
    warnings,
    promptVersion,
  };
}
