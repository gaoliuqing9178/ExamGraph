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

import { isFatalUpstreamError } from '../llm/client.js';
import { stageScope, type StageClient, type StageJob, type StageRunOptions } from './common.js';
import { loadPrompt } from './prompt.js';

export const S4_PROMPT_VERSION = 's4_v1';
const S4_PROMPT_FILE = 's4_v1.md';
export const S4_VERIFY_PROMPT_VERSION = 's4_verify_v1';
const S4_VERIFY_PROMPT_FILE = 's4_verify_v1.md';
export const S4_DEFAULT_CONCURRENCY = 3;
/** 跨章推理每章仅取 top-5 核心节点（标题 + 摘要）。 */
export const S4_CROSS_CHAPTER_TOP_K = 5;
/** 跨章推理输入 token 相对章内推理输入 token 的上限（AC3）。 */
export const S4_CROSS_TOKEN_RATIO_LIMIT = 0.6;
const S4_MAX_TOKENS = 8192;
/** 跨章单次汇总多章核心节点边，避免 JSON 长输出在 8192 处截断而丢弃全部跨章边。 */
const S4_CROSS_MAX_TOKENS = 16384;
const S4_RECALL_SUMMARY_MAX_CHARS = 180;

export type S4CrossMode = 'top5' | 'recall_verify';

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
  /** 默认 top5（保持既有 AGENT-04 契约）；recall_verify 启用全图跨章召回 + 独立 verify 校验。 */
  crossMode?: S4CrossMode;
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
  crossMode: S4CrossMode;
  intraPromptTokens: number;
  crossPromptTokens: number;
  verifyPromptTokens: number;
  totalPromptTokens: number;
  crossToIntraRatio: number;
  crossPlusVerifyToIntraRatio: number;
  intraCalls: number;
  crossCalls: number;
  verifyCalls: number;
  attemptedCalls: number;
  failedCalls: number;
  crossCoreNodeIds: string[];
  duplicateEdgesMerged: number;
  invalidEdgesDropped: number;
  flippedEdges: number;
  downgradedEdges: number;
  droppedByVerify: number;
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

export const S4VerifyDecisionSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  verdict: z.enum(['keep', 'flip', 'downgrade_soft', 'drop']),
  type: DependencyTypeSchema.optional(),
  confidence: z.number().min(0).max(1).optional(),
  why: z.string().trim().min(1).optional(),
});

export const S4VerifyOutputSchema = z.object({
  decisions: z.array(S4VerifyDecisionSchema),
});

export type S4VerifyDecision = z.infer<typeof S4VerifyDecisionSchema>;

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
    '5. 系统检查所有章节对（不要只检查相邻章节）：重点核对较早章节（尤其第 1–2 章）的核心基础节点（地址、掩码、首部、协议号/端口、设备角色、路由范式等）是否被后续任意章节的协议、规则、查找、解析或转发机制直接读取、匹配、过滤、实现或运行于其上；有直接依据时判 `hard`。',
    '6. 严禁把以下跨章关系判为 `hard`（改标 `soft`/`related` 或不输出）：① 新旧替代/类比/演进/对比；② 综合演练章节的单个步骤引用前置机制；③ 多个平行协议指向汇总/重分发主题。',
    '7. 有直接依据的跨章 `hard` 前置不要遗漏，没有直接依据的不要制造。',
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
  const outDegree = new Map<string, number>();
  const inDegree = new Map<string, number>();
  for (const edge of intraEdges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
    outDegree.set(edge.source, (outDegree.get(edge.source) ?? 0) + 1);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }
  const selected = new Map<string, S4Node[]>();
  for (const chapter of chapters) {
    const chapterNodes = nodes
      .filter((node) => node.chapterId === chapter.id)
      .sort(
        (a, b) =>
          (b.weight?.value ?? 0) - (a.weight?.value ?? 0) ||
          ((degree.get(b.id) ?? 0) === 0 ? 1 : 0) - ((degree.get(a.id) ?? 0) === 0 ? 1 : 0) ||
          ((outDegree.get(b.id) ?? 0) > 0 && (inDegree.get(b.id) ?? 0) === 0 ? 1 : 0) -
            ((outDegree.get(a.id) ?? 0) > 0 && (inDegree.get(a.id) ?? 0) === 0 ? 1 : 0) ||
          (outDegree.get(b.id) ?? 0) - (outDegree.get(a.id) ?? 0) ||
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
  maxTokens = S4_MAX_TOKENS,
): Promise<PhaseRun> {
  try {
    const response = await client.request(stageScope(job, stepKey), {
      tier: 'reasoning',
      system,
      user,
      schema: S4OutputSchema,
      temperature: 0.1,
      maxTokens,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    const parsed = S4OutputSchema.parse(response.data);
    return { ok: true, edges: parsed.edges, promptTokens: response.usage.promptTokens };
  } catch (error) {
    if (options.signal?.aborted || isFatalUpstreamError(error)) throw error;
    return {
      ok: false,
      edges: [],
      promptTokens: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function compactSummary(summary: string, maxChars = S4_RECALL_SUMMARY_MAX_CHARS): string {
  const flat = summary.trim().replace(/\s+/g, ' ');
  return flat.length <= maxChars ? flat : `${flat.slice(0, maxChars - 1)}…`;
}

function buildFullCrossUserPrompt(
  input: S4Input,
  nodesByChapter: ReadonlyMap<string, readonly S4Node[]>,
  chapters: readonly S4Chapter[],
): string {
  const lines = [
    `课程：${input.courseName ?? '未命名课程'}`,
    '任务：全图跨章候选先修召回（覆盖全部章节的全部节点，不只限核心子集；只输出 source 与 target 属于不同章节的边，不要输出同章边）。',
    '召回要求（严格按顺序检查所有较早章 -> 较晚章组合）：',
    '1. 只输出 source 与 target 属于不同章节的边；同章边已由章内阶段处理。',
    '2. 逐一检查较早章节的基础节点（如设备角色、地址、掩码/前缀、首部字段、协议号/端口、核心范式/算法、自治域/分层概念等）是否被任意后续章节节点的定义、匹配规则、计算、解析、过滤或协议实现**直接**依赖；若直接依据存在，必须召回为候选边（`hard`）。',
    '3. 方向必须为 `先修/更早 -> 使用者/更晚`，严禁后章反向指向前章。',
    '4. 若某依赖主要提供背景、动机、历史或可选上下文，标 `soft`；新旧替代、类比对比、平行协议并列汇总不判 `hard`。',
    '5. 每条边必须给出简洁具体的 `why`（引用 target 标题或摘要依据）和 0–1 的 `confidence`。',
    '全部节点清单（按章节顺序）：',
  ];
  for (const chapter of chapters) {
    const list = nodesByChapter.get(chapter.id) ?? [];
    if (list.length === 0) continue;
    lines.push(`第 ${chapter.order + 1} 章 [${chapter.id}] ${chapter.title}:`);
    for (const node of list) {
      lines.push(`- [${node.id}] ${node.title}: ${compactSummary(node.summary)}`);
    }
  }
  return lines.join('\n');
}

function buildVerifyUserPrompt(
  input: S4Input,
  candidates: readonly EdgeDraft[],
  nodesById: ReadonlyMap<string, S4Node>,
  chapters: readonly S4Chapter[],
): string {
  const chapterOrder = new Map(chapters.map((c) => [c.id, c.order + 1]));
  const usedIds = new Set<string>();
  for (const edge of candidates) {
    usedIds.add(edge.source);
    usedIds.add(edge.target);
  }
  const orderedNodes = [...usedIds]
    .map((id) => nodesById.get(id))
    .filter((node): node is S4Node => node !== undefined)
    .sort(
      (a, b) =>
        (chapterOrder.get(a.chapterId) ?? 0) - (chapterOrder.get(b.chapterId) ?? 0) ||
        compareStrings(a.id, b.id),
    );
  const lines = [
    `课程：${input.courseName ?? '未命名课程'}`,
    '任务：对下列全部候选先修边逐条执行方向校验、去无据捷径校验与类型校验（verdict=keep|flip|downgrade_soft|drop）。',
    '提醒：source/target 必须原样填写原候选边 ID；需翻转方向时只将 verdict 设为 flip。',
    '',
    '涉及节点（按章节顺序）：',
    ...orderedNodes.map(
      (node) =>
        `- [${node.id}] ch=${chapterOrder.get(node.chapterId) ?? 0} ${node.title}: ${compactSummary(node.summary, 220)}`,
    ),
    '',
    `候选边清单（共 ${candidates.length} 条）：`,
    ...candidates.map(
      (edge, index) =>
        `${index + 1}. ${edge.source} -> ${edge.target} | type=${edge.type} | conf=${edge.confidence} | why=${edge.why}`,
    ),
  ];
  return lines.join('\n');
}

function applyVerifyDecisions(
  candidates: readonly EdgeDraft[],
  decisions: readonly S4VerifyDecision[],
  nodesById: ReadonlyMap<string, S4Node>,
): {
  edges: EdgeDraft[];
  flippedEdges: number;
  downgradedEdges: number;
  droppedByVerify: number;
} {
  const byKey = new Map<string, S4VerifyDecision>();
  for (const decision of decisions) {
    const key = `${decision.source.trim()}->${decision.target.trim()}`;
    if (!byKey.has(key)) byKey.set(key, decision);
  }
  const out: EdgeDraft[] = [];
  let flippedEdges = 0;
  let downgradedEdges = 0;
  let droppedByVerify = 0;
  for (const candidate of candidates) {
    const key = `${candidate.source}->${candidate.target}`;
    const decision = byKey.get(key);
    if (decision === undefined) {
      out.push(candidate);
      continue;
    }
    if (decision.verdict === 'drop') {
      droppedByVerify += 1;
      continue;
    }
    if (decision.verdict === 'flip') {
      const nextSource = candidate.target;
      const nextTarget = candidate.source;
      const srcNode = nodesById.get(nextSource);
      const tgtNode = nodesById.get(nextTarget);
      if (nextSource === nextTarget || srcNode === undefined || tgtNode === undefined) {
        droppedByVerify += 1;
        continue;
      }
      let evidence = usableEvidence(tgtNode);
      if (evidence.length === 0) evidence = usableEvidence(srcNode);
      if (evidence.length === 0) {
        droppedByVerify += 1;
        continue;
      }
      flippedEdges += 1;
      out.push({
        source: nextSource,
        target: nextTarget,
        type: decision.type ?? candidate.type,
        confidence: decision.confidence ?? candidate.confidence,
        why: decision.why?.trim() || candidate.why,
        evidence,
        origin: 'llm',
      });
      continue;
    }
    if (decision.verdict === 'downgrade_soft') {
      downgradedEdges += 1;
      out.push({
        ...candidate,
        type: decision.type === 'related' ? 'related' : 'soft',
        confidence: decision.confidence ?? candidate.confidence,
        why: decision.why?.trim() || candidate.why,
      });
      continue;
    }
    out.push({
      ...candidate,
      type: decision.type ?? candidate.type,
      confidence: decision.confidence ?? candidate.confidence,
      why: decision.why?.trim() || candidate.why,
    });
  }
  return { edges: out, flippedEdges, downgradedEdges, droppedByVerify };
}

interface VerifyRun {
  ok: boolean;
  decisions: S4VerifyDecision[];
  promptTokens: number;
  error?: string;
}

async function runVerifyPhase(
  client: StageClient,
  job: StageJob,
  system: string,
  user: string,
  options: S4RunOptions,
): Promise<VerifyRun> {
  try {
    const response = await client.request(stageScope(job, 'S4:verify'), {
      tier: 'verify',
      system,
      user,
      schema: S4VerifyOutputSchema,
      temperature: 0.2,
      maxTokens: S4_MAX_TOKENS,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    const parsed = S4VerifyOutputSchema.parse(response.data);
    return { ok: true, decisions: parsed.decisions, promptTokens: response.usage.promptTokens };
  } catch (error) {
    if (options.signal?.aborted || isFatalUpstreamError(error)) throw error;
    return {
      ok: false,
      decisions: [],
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
  const crossMode: S4CrossMode = options.crossMode ?? 'top5';
  if (input.nodes.length === 0) {
    return {
      edges: [],
      isolatedDiagnostics: [],
      isolatedRate: 0,
      stats: {
        crossMode,
        intraPromptTokens: 0,
        crossPromptTokens: 0,
        verifyPromptTokens: 0,
        totalPromptTokens: 0,
        crossToIntraRatio: 0,
        crossPlusVerifyToIntraRatio: 0,
        intraCalls: 0,
        crossCalls: 0,
        verifyCalls: 0,
        attemptedCalls: 0,
        failedCalls: 0,
        crossCoreNodeIds: [],
        duplicateEdgesMerged: 0,
        invalidEdgesDropped: 0,
        flippedEdges: 0,
        downgradedEdges: 0,
        droppedByVerify: 0,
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

  const crossSelected =
    crossMode === 'recall_verify'
      ? new Map(chapters.map((chapter) => [chapter.id, nodesByChapter.get(chapter.id) ?? []]))
      : buildCoreSelection(chapters, input.nodes, intraEdges);
  const crossCoreNodeIds = chapters.flatMap((chapter) =>
    (crossSelected.get(chapter.id) ?? []).map((node) => node.id),
  );
  let crossPromptTokens = 0;
  let crossCalls = 0;
  let failedCalls = intraRuns.filter((run) => !run.ok).length;
  const crossEdges: EdgeDraft[] = [];
  if (chapters.length >= 2 && crossCoreNodeIds.length >= 2) {
    const crossUser =
      crossMode === 'recall_verify'
        ? buildFullCrossUserPrompt(input, nodesByChapter, chapters)
        : buildCrossUserPrompt(input, crossSelected, chapters);
    const crossRun = await runPhase(
      client,
      job,
      'S4:cross',
      system,
      crossUser,
      options,
      S4_CROSS_MAX_TOKENS,
    );
    crossCalls = 1;
    if (!crossRun.ok) {
      failedCalls += 1;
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

  let deduped = dedupeEdges([...intraEdges, ...crossEdges]);
  duplicateEdgesMerged += deduped.merged;
  let verifyPromptTokens = 0;
  let verifyCalls = 0;
  let verifyAttempted = 0;
  let flippedEdges = 0;
  let downgradedEdges = 0;
  let droppedByVerify = 0;
  if (crossMode === 'recall_verify' && deduped.edges.length > 0) {
    verifyAttempted = 1;
    const verifySystem = loadPrompt(S4_VERIFY_PROMPT_FILE);
    const verifyUser = buildVerifyUserPrompt(input, deduped.edges, nodesById, chapters);
    const verifyRun = await runVerifyPhase(client, job, verifySystem, verifyUser, options);
    if (!verifyRun.ok) {
      failedCalls += 1;
      warnings.push(`S4 独立校验失败，保留未校验候选边：${verifyRun.error ?? 'UNKNOWN'}`);
    } else {
      verifyCalls = 1;
      verifyPromptTokens = verifyRun.promptTokens;
      const verified = applyVerifyDecisions(deduped.edges, verifyRun.decisions, nodesById);
      flippedEdges = verified.flippedEdges;
      downgradedEdges = verified.downgradedEdges;
      droppedByVerify = verified.droppedByVerify;
      deduped = dedupeEdges(verified.edges);
      duplicateEdgesMerged += deduped.merged;
    }
  }
  const edges = finalizeEdges(deduped.edges);
  const diagnostics = diagnoseIsolatedNodes(input.nodes, edges);
  const isolatedStats = isolatedNodeStats(input.nodes, edges);
  const stats: S4Stats = {
    crossMode,
    intraPromptTokens,
    crossPromptTokens,
    verifyPromptTokens,
    totalPromptTokens: intraPromptTokens + crossPromptTokens + verifyPromptTokens,
    crossToIntraRatio: intraPromptTokens === 0 ? 0 : crossPromptTokens / intraPromptTokens,
    crossPlusVerifyToIntraRatio:
      intraPromptTokens === 0 ? 0 : (crossPromptTokens + verifyPromptTokens) / intraPromptTokens,
    intraCalls: intraRuns.filter((run) => run.ok).length,
    crossCalls,
    verifyCalls,
    attemptedCalls: intraRuns.length + crossCalls + verifyAttempted,
    failedCalls,
    crossCoreNodeIds,
    duplicateEdgesMerged,
    invalidEdgesDropped,
    flippedEdges,
    downgradedEdges,
    droppedByVerify,
    chapters: chapterStats,
  };
  if (stats.crossToIntraRatio > S4_CROSS_TOKEN_RATIO_LIMIT) {
    warnings.push(
      `S4 跨章输入 token 为章内输入的 ${(stats.crossToIntraRatio * 100).toFixed(1)}%，超过 60% 上限`,
    );
  }
  if (
    stats.verifyPromptTokens > 0 &&
    stats.crossPlusVerifyToIntraRatio > S4_CROSS_TOKEN_RATIO_LIMIT
  ) {
    warnings.push(
      `S4 跨章+校验合并输入 token 为章内输入的 ${(stats.crossPlusVerifyToIntraRatio * 100).toFixed(1)}%，超过 60% 上限`,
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
