/**
 * AGENT-05 S5 —— 确定性校验与剪环（§5.6）。
 *
 * 纯代码阶段，无模型调用、无 IO、无时间与随机依赖：
 * 1. 证据合法性过滤：按 docId/page/blocks 核对真实块，剔除无效引用；节点无有效证据时
 *    先查 pageSpan.from 的首块，否则只在该节点同一文档的 pageSpan 内寻找真实块并回退绑定，
 *    回退成功时降低 weight.confidence 并告警；整个页幅无依据则标记待补并从发布结果排除。
 * 2. 近重复节点合并：同章且标题编辑距离过近，或同文档页幅 IoU > 0.7；并重映射边端点。
 * 3. 自环与同向重边清理：删除 source===target；同向重边按 D8 裁决「置信度优先，平手按
 *    hard > soft > related 保留」。
 * 4. Kahn 环检测与 Tarjan SCC 剪环：只在 hard ∪ soft 子图上找环；在同一 SCC 内按
 *    soft 先于 hard、同类型置信度低者先行、跨章且逆页码顺序优先的确定性顺序降级，
 *    被剪边变为 related，why 追加固定说明并告警，直至约束子图无环。
 */
import type {
  DocBlock,
  DocPage,
  Evidence,
  KnowledgeEdge,
  KnowledgeNode,
  PageSpan,
  Weight,
} from '@examgraph/schema';

import {
  cutCyclesToDag,
  type CycleCutRecord,
  type DirectedEdge,
} from '../validate/scc.js';

export interface S5Chapter {
  id: string;
  order: number;
  title?: string;
  docId?: string;
  pageFrom?: number;
  pageTo?: number;
}

/** S3 节点没有 weight/minutes；若调用方已带权重（如主金标），回退时同步降低 weight.confidence。 */
export interface S5Node extends Omit<KnowledgeNode, 'weight' | 'minutes'> {
  weight?: Weight;
  minutes?: number;
}

export interface S5Input {
  nodes: readonly S5Node[];
  edges: readonly KnowledgeEdge[];
  pages: readonly DocPage[];
  chapters?: readonly S5Chapter[];
}

/**
 * 同章标题编辑距离门槛：NFKC/小写/去空白归一后，Levenshtein 距离 ≤ 2
 * 且归一化相似度 1 - 距离/最长长度 ≥ 0.88。
 */
export const S5_TITLE_MAX_EDIT_DISTANCE = 2;
export const S5_TITLE_MIN_SIMILARITY = 0.88;
/** 同文档页码闭区间 IoU 严格大于该阈值才按近重复合并。 */
export const S5_PAGE_IOU_THRESHOLD = 0.7;
/** 证据回退成功时 weight.confidence 乘以此系数（clamp 到 [0,1]）。 */
export const S5_FALLBACK_CONFIDENCE_FACTOR = 0.8;
export const S5_CYCLE_DOWNGRADE_SUFFIX = '（因形成循环依赖已自动降级，请人工核对）';

export type S5MergeReason = 'SAME_CHAPTER_SIMILAR_TITLE' | 'PAGE_SPAN_IOU';

export interface S5PendingNode {
  id: string;
  nodeId: string;
  title: string;
  chapterId: string;
  pageSpan: PageSpan;
  status: 'pending';
  reason: 'NO_EVIDENCE';
  message: string;
}

export interface S5MergeGroup {
  primaryId: string;
  mergedIds: string[];
  reasons: S5MergeReason[];
}

export interface S5ConfidenceAdjustment {
  nodeId: string;
  factor: number;
  evidence: Evidence[];
  weightConfidenceBefore?: number;
  weightConfidenceAfter?: number;
}

export interface S5CycleCut {
  edgeId: string;
  source: string;
  target: string;
  fromType: 'hard' | 'soft';
  confidence: number;
  crossChapterBackward: boolean;
}

export interface S5Stats {
  inputNodeCount: number;
  publishedNodeCount: number;
  pendingNodeCount: number;
  pendingNodeIds: string[];
  mergedGroupCount: number;
  mergedNodeCount: number;
  invalidEvidenceRefsRemoved: number;
  fallbackNodeCount: number;
  fallbackNodeIds: string[];
  selfLoopsRemoved: number;
  duplicateEdgesRemoved: number;
  edgesDroppedForMissingEndpoint: number;
  cycleEdgesDowngraded: number;
  downgradedEdgeIds: string[];
  relatedEdgeCountBefore: number;
  relatedEdgeCountAfter: number;
}

export interface S5Result {
  nodes: S5Node[];
  edges: KnowledgeEdge[];
  pendingNodes: S5PendingNode[];
  pendingNodeIds: string[];
  mergeGroups: S5MergeGroup[];
  confidenceAdjustments: S5ConfidenceAdjustment[];
  cycleCuts: S5CycleCut[];
  warnings: string[];
  stats: S5Stats;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clonePageSpan(span: PageSpan): PageSpan {
  return { docId: span.docId, from: span.from, to: span.to };
}

/** Unicode 码点级 Levenshtein 距离（纯函数）。 */
export function levenshteinDistance(left: string, right: string): number {
  const a = [...left];
  const b = [...right];
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const deletion = (previous[j] ?? 0) + 1;
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      const insertion = (current[j - 1] ?? 0) + 1;
      current.push(Math.min(substitution, deletion, insertion));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/** 同文档页码闭区间 IoU；不同文档返回 0。 */
export function pageSpanIoU(left: PageSpan, right: PageSpan): number {
  if (left.docId !== right.docId) return 0;
  const intersection = Math.max(
    0,
    Math.min(left.to, right.to) - Math.max(left.from, right.from) + 1,
  );
  if (intersection === 0) return 0;
  const union = Math.max(left.to, right.to) - Math.min(left.from, right.from) + 1;
  return union > 0 ? intersection / union : 0;
}

function normalizeTitle(title: string): string {
  return title.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');
}

function titlesNear(left: string, right: string): boolean {
  const a = normalizeTitle(left);
  const b = normalizeTitle(right);
  if (a === '' || b === '') return false;
  if (a === b) return true;
  const distance = levenshteinDistance(a, b);
  const maxLength = Math.max([...a].length, [...b].length);
  if (maxLength === 0) return false;
  const similarity = 1 - distance / maxLength;
  return distance <= S5_TITLE_MAX_EDIT_DISTANCE && similarity >= S5_TITLE_MIN_SIMILARITY;
}

function roundConfidence(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

interface IndexedPage {
  page: DocPage;
  blocksById: Map<string, DocBlock>;
}

type DocumentIndex = Map<string, Map<number, IndexedPage>>;

function buildDocumentIndex(pages: readonly DocPage[]): DocumentIndex {
  const index: DocumentIndex = new Map();
  for (const page of pages) {
    let byPage = index.get(page.docId);
    if (byPage === undefined) {
      byPage = new Map();
      index.set(page.docId, byPage);
    }
    const blocksById = new Map<string, DocBlock>();
    for (const block of page.blocks) blocksById.set(block.id, block);
    byPage.set(page.page, { page, blocksById });
  }
  return index;
}

function isSupportingBlock(block: DocBlock): boolean {
  if (block.text.trim() !== '') return true;
  if ((block.caption?.trim() ?? '') !== '') return true;
  if (block.keyTerms?.some((term) => term.trim() !== '') ?? false) return true;
  if ((block.latex?.trim() ?? '') !== '') return true;
  if ((block.speech?.trim() ?? '') !== '') return true;
  return false;
}

interface SanitizedEvidence {
  evidence: Evidence[];
  removedRefs: number;
}

function sanitizeEvidence(
  evidence: readonly Evidence[] | undefined,
  documentIndex: DocumentIndex,
): SanitizedEvidence {
  const merged = new Map<string, Evidence>();
  const order: string[] = [];
  let removedRefs = 0;
  for (const item of evidence ?? []) {
    const page = documentIndex.get(item.docId)?.get(item.page);
    if (page === undefined) {
      removedRefs += item.blocks.length > 0 ? item.blocks.length : 1;
      continue;
    }
    const keptBlocks: string[] = [];
    if (item.blocks.length === 0) {
      removedRefs += 1;
      continue;
    }
    for (const blockId of item.blocks) {
      const block = page.blocksById.get(blockId);
      if (block === undefined || !isSupportingBlock(block)) {
        removedRefs += 1;
        continue;
      }
      if (!keptBlocks.includes(blockId)) keptBlocks.push(blockId);
    }
    if (keptBlocks.length === 0) continue;
    const key = `${item.docId}\u0000${item.page}`;
    let existing = merged.get(key);
    if (existing === undefined) {
      existing = { docId: item.docId, page: item.page, blocks: [] };
      merged.set(key, existing);
      order.push(key);
    }
    for (const blockId of keptBlocks) {
      if (!existing.blocks.includes(blockId)) existing.blocks.push(blockId);
    }
  }
  return {
    evidence: order.map((key) => merged.get(key) as Evidence),
    removedRefs,
  };
}

function findFallbackEvidence(node: S5Node, documentIndex: DocumentIndex): Evidence | null {
  const pages = documentIndex.get(node.pageSpan.docId);
  if (pages === undefined) return null;
  const startPage = pages.get(node.pageSpan.from);
  const firstBlock = startPage?.page.blocks[0];
  if (firstBlock !== undefined && isSupportingBlock(firstBlock)) {
    return {
      docId: node.pageSpan.docId,
      page: node.pageSpan.from,
      blocks: [firstBlock.id],
    };
  }
  for (let pageNo = node.pageSpan.from; pageNo <= node.pageSpan.to; pageNo += 1) {
    const indexed = pages.get(pageNo);
    if (indexed === undefined) continue;
    for (const block of indexed.page.blocks) {
      if (!isSupportingBlock(block)) continue;
      return {
        docId: node.pageSpan.docId,
        page: pageNo,
        blocks: [block.id],
      };
    }
  }
  return null;
}

interface PreparedNodes {
  nodes: S5Node[];
  pendingNodes: S5PendingNode[];
  confidenceAdjustments: S5ConfidenceAdjustment[];
  invalidEvidenceRefsRemoved: number;
  fallbackNodeIds: string[];
  warnings: string[];
}

function prepareNodes(input: S5Input, documentIndex: DocumentIndex): PreparedNodes {
  const nodes: S5Node[] = [];
  const pendingNodes: S5PendingNode[] = [];
  const confidenceAdjustments: S5ConfidenceAdjustment[] = [];
  const fallbackNodeIds: string[] = [];
  const warnings: string[] = [];
  let invalidEvidenceRefsRemoved = 0;

  for (const node of input.nodes) {
    const sanitized = sanitizeEvidence(node.evidence, documentIndex);
    invalidEvidenceRefsRemoved += sanitized.removedRefs;
    if (sanitized.evidence.length > 0) {
      if (sanitized.removedRefs > 0) {
        warnings.push(
          `S5: 节点 ${node.id}（${node.title}）剔除 ${sanitized.removedRefs} 个无效证据引用`,
        );
      }
      nodes.push({ ...node, evidence: sanitized.evidence, terms: node.terms ?? [] });
      continue;
    }

    const fallback = findFallbackEvidence(node, documentIndex);
    if (fallback !== null) {
      fallbackNodeIds.push(node.id);
      const adjustment: S5ConfidenceAdjustment = {
        nodeId: node.id,
        factor: S5_FALLBACK_CONFIDENCE_FACTOR,
        evidence: [fallback],
      };
      let nextWeight = node.weight;
      if (node.weight !== undefined) {
        const before = node.weight.confidence;
        const after = roundConfidence(
          Math.max(0, Math.min(1, before * S5_FALLBACK_CONFIDENCE_FACTOR)),
        );
        nextWeight = { ...node.weight, confidence: after };
        adjustment.weightConfidenceBefore = before;
        adjustment.weightConfidenceAfter = after;
      }
      confidenceAdjustments.push(adjustment);
      const nextNode: S5Node = {
        ...node,
        evidence: [fallback],
        terms: node.terms ?? [],
        ...(nextWeight === undefined ? {} : { weight: nextWeight }),
      };
      nodes.push(nextNode);
      const weightMessage =
        adjustment.weightConfidenceAfter === undefined
          ? `后续权重计算需降低 weight.confidence（回退系数 ${S5_FALLBACK_CONFIDENCE_FACTOR}）`
          : `weight.confidence 已由 ${adjustment.weightConfidenceBefore} 降低至 ${adjustment.weightConfidenceAfter}`;
      warnings.push(
        `S5: 节点 ${node.id}（${node.title}）证据无效，已回退绑定到 ${fallback.docId} 第 ${fallback.page} 页块 ${fallback.blocks.join(',')}，${weightMessage}`,
      );
      continue;
    }

    const message = `在文档 ${node.pageSpan.docId} 第 ${node.pageSpan.from}-${node.pageSpan.to} 页内无真实依据，标记待补并不发布`;
    const pending: S5PendingNode = {
      id: node.id,
      nodeId: node.id,
      title: node.title,
      chapterId: node.chapterId,
      pageSpan: clonePageSpan(node.pageSpan),
      status: 'pending',
      reason: 'NO_EVIDENCE',
      message,
    };
    pendingNodes.push(pending);
    warnings.push(`S5: 节点 ${node.id}（${node.title}）${message}`);
  }

  return {
    nodes,
    pendingNodes,
    confidenceAdjustments,
    invalidEvidenceRefsRemoved,
    fallbackNodeIds,
    warnings,
  };
}

interface MergeResult {
  nodes: S5Node[];
  nodeIdMap: Map<string, string>;
  mergeGroups: S5MergeGroup[];
  warnings: string[];
}

function mergeEvidenceLists(lists: readonly (readonly Evidence[])[]): Evidence[] {
  const merged = new Map<string, Evidence>();
  const order: string[] = [];
  for (const list of lists) {
    for (const item of list) {
      const key = `${item.docId}\u0000${item.page}`;
      let existing = merged.get(key);
      if (existing === undefined) {
        existing = { docId: item.docId, page: item.page, blocks: [] };
        merged.set(key, existing);
        order.push(key);
      }
      for (const blockId of item.blocks) {
        if (!existing.blocks.includes(blockId)) existing.blocks.push(blockId);
      }
    }
  }
  return order.map((key) => merged.get(key) as Evidence);
}

function mergeNodes(inputNodes: readonly S5Node[]): MergeResult {
  const count = inputNodes.length;
  const parent = Array.from({ length: count }, (_, index) => index);
  const find = (index: number): number => {
    let current = index;
    while (parent[current] !== current) {
      const next = parent[current] as number;
      parent[current] = parent[next] as number;
      current = next;
    }
    return current;
  };
  const union = (left: number, right: number): void => {
    const rootLeft = find(left);
    const rootRight = find(right);
    if (rootLeft === rootRight) return;
    if (rootLeft < rootRight) parent[rootRight] = rootLeft;
    else parent[rootLeft] = rootRight;
  };

  const pairHits: { left: number; right: number; reasons: S5MergeReason[] }[] = [];
  for (let i = 0; i < count; i += 1) {
    const left = inputNodes[i] as S5Node;
    for (let j = i + 1; j < count; j += 1) {
      const right = inputNodes[j] as S5Node;
      const reasons: S5MergeReason[] = [];
      if (left.chapterId === right.chapterId && titlesNear(left.title, right.title)) {
        reasons.push('SAME_CHAPTER_SIMILAR_TITLE');
      }
      if (pageSpanIoU(left.pageSpan, right.pageSpan) > S5_PAGE_IOU_THRESHOLD) {
        reasons.push('PAGE_SPAN_IOU');
      }
      if (reasons.length > 0) {
        pairHits.push({ left: i, right: j, reasons });
        union(i, j);
      }
    }
  }

  const groups = new Map<number, number[]>();
  for (let index = 0; index < count; index += 1) {
    const root = find(index);
    const members = groups.get(root);
    if (members === undefined) groups.set(root, [index]);
    else members.push(index);
  }

  const primaryByMember = new Map<number, number>();
  const mergeGroups: S5MergeGroup[] = [];
  const warnings: string[] = [];
  const mergedNodeByIndex = new Map<number, S5Node>();

  for (const members of groups.values()) {
    if (members.length === 1) {
      const only = members[0] as number;
      primaryByMember.set(only, only);
      mergedNodeByIndex.set(only, inputNodes[only] as S5Node);
      continue;
    }
    const primaryIndex = members[0] as number;
    const primary = inputNodes[primaryIndex] as S5Node;
    const groupReasonSet = new Set<S5MergeReason>();
    for (const hit of pairHits) {
      if (find(hit.left) === find(primaryIndex) && find(hit.right) === find(primaryIndex)) {
        for (const reason of hit.reasons) groupReasonSet.add(reason);
      }
    }
    const reasons: S5MergeReason[] = [];
    if (groupReasonSet.has('SAME_CHAPTER_SIMILAR_TITLE')) {
      reasons.push('SAME_CHAPTER_SIMILAR_TITLE');
    }
    if (groupReasonSet.has('PAGE_SPAN_IOU')) reasons.push('PAGE_SPAN_IOU');

    const groupNodes = members.map((index) => inputNodes[index] as S5Node);
    const sameDoc = groupNodes.every((node) => node.pageSpan.docId === primary.pageSpan.docId);
    const pageSpan = sameDoc
      ? {
          docId: primary.pageSpan.docId,
          from: Math.min(...groupNodes.map((node) => node.pageSpan.from)),
          to: Math.max(...groupNodes.map((node) => node.pageSpan.to)),
        }
      : clonePageSpan(primary.pageSpan);
    const termMap = new Map<string, { term: string; def: string }>();
    for (const node of groupNodes) {
      for (const term of node.terms ?? []) {
        if (!termMap.has(term.term)) termMap.set(term.term, { term: term.term, def: term.def });
      }
    }
    const groupWeights = groupNodes
      .map((node) => node.weight)
      .filter((item): item is Weight => item !== undefined);
    let mergedWeight = primary.weight ?? groupWeights[0];
    if (mergedWeight !== undefined) {
      const minConfidence = Math.min(
        mergedWeight.confidence,
        ...groupWeights.map((item) => item.confidence),
      );
      if (minConfidence < mergedWeight.confidence) {
        mergedWeight = { ...mergedWeight, confidence: minConfidence };
      }
    }
    const merged: S5Node = {
      ...primary,
      pageSpan,
      evidence: mergeEvidenceLists(groupNodes.map((node) => node.evidence)),
      terms: [...termMap.values()],
      ...(mergedWeight === undefined ? {} : { weight: mergedWeight }),
    };
    const mergedIds = members.slice(1).map((index) => (inputNodes[index] as S5Node).id);
    for (const member of members) {
      primaryByMember.set(member, primaryIndex);
      mergedNodeByIndex.set(member, merged);
    }
    const group: S5MergeGroup = { primaryId: primary.id, mergedIds, reasons };
    mergeGroups.push(group);
    warnings.push(
      `S5: 近重复节点已合并：${primary.id} ← ${mergedIds.join(', ')}（${reasons.join('、')}）`,
    );
  }

  const nodes: S5Node[] = [];
  const nodeIdMap = new Map<string, string>();
  for (let index = 0; index < count; index += 1) {
    const node = inputNodes[index] as S5Node;
    const primaryIndex = primaryByMember.get(index) ?? index;
    const primaryNode = inputNodes[primaryIndex] as S5Node;
    nodeIdMap.set(node.id, primaryNode.id);
    if (primaryIndex === index) {
      nodes.push(mergedNodeByIndex.get(index) as S5Node);
    }
  }
  return { nodes, nodeIdMap, mergeGroups, warnings };
}

const EDGE_TYPE_RANK: Record<KnowledgeEdge['type'], number> = {
  hard: 3,
  soft: 2,
  related: 1,
};

/** 返回负数表示 left 比 right 更适合作为同向重边的保留者（D8：置信度优先）。 */
function compareEdgeKeep(left: KnowledgeEdge, right: KnowledgeEdge): number {
  if (left.confidence !== right.confidence) return right.confidence - left.confidence;
  if (EDGE_TYPE_RANK[left.type] !== EDGE_TYPE_RANK[right.type]) {
    return EDGE_TYPE_RANK[right.type] - EDGE_TYPE_RANK[left.type];
  }
  if (left.why.length !== right.why.length) return right.why.length - left.why.length;
  if (left.why !== right.why) return compareStrings(left.why, right.why);
  return compareStrings(left.id, right.id);
}

interface CleanedEdges {
  edges: KnowledgeEdge[];
  invalidEvidenceRefsRemoved: number;
  selfLoopsRemoved: number;
  duplicateEdgesRemoved: number;
  edgesDroppedForMissingEndpoint: number;
  warnings: string[];
}

function cleanEdges(
  inputEdges: readonly KnowledgeEdge[],
  nodeIdMap: ReadonlyMap<string, string>,
  documentIndex: DocumentIndex,
): CleanedEdges {
  let invalidEvidenceRefsRemoved = 0;
  let selfLoopsRemoved = 0;
  let edgesDroppedForMissingEndpoint = 0;
  const remapped: KnowledgeEdge[] = [];
  for (const edge of inputEdges) {
    const source = nodeIdMap.get(edge.source);
    const target = nodeIdMap.get(edge.target);
    if (source === undefined || target === undefined) {
      edgesDroppedForMissingEndpoint += 1;
      continue;
    }
    if (source === target) {
      selfLoopsRemoved += 1;
      continue;
    }
    const sanitized = sanitizeEvidence(edge.evidence, documentIndex);
    invalidEvidenceRefsRemoved += sanitized.removedRefs;
    remapped.push({
      id: edge.id,
      source,
      target,
      type: edge.type,
      confidence: edge.confidence,
      why: edge.why ?? '',
      evidence: sanitized.evidence,
      origin: edge.origin,
    });
  }

  const byPair = new Map<string, KnowledgeEdge>();
  let duplicateEdgesRemoved = 0;
  for (const edge of remapped) {
    const key = `${edge.source}\u0000${edge.target}`;
    const existing = byPair.get(key);
    if (existing === undefined) {
      byPair.set(key, edge);
      continue;
    }
    duplicateEdgesRemoved += 1;
    if (compareEdgeKeep(edge, existing) < 0) byPair.set(key, edge);
  }

  const warnings: string[] = [];
  if (edgesDroppedForMissingEndpoint > 0) {
    warnings.push(
      `S5: 丢弃 ${edgesDroppedForMissingEndpoint} 条端点不属于已发布节点的边`,
    );
  }
  if (selfLoopsRemoved > 0) {
    warnings.push(`S5: 移除 ${selfLoopsRemoved} 条自环边`);
  }
  if (duplicateEdgesRemoved > 0) {
    warnings.push(
      `S5: 同向重边清理移除 ${duplicateEdgesRemoved} 条，按置信度优先、平手 hard > soft > related 保留`,
    );
  }
  if (invalidEvidenceRefsRemoved > 0) {
    warnings.push(`S5: 剔除边上的 ${invalidEvidenceRefsRemoved} 个无效证据引用`);
  }
  return {
    edges: [...byPair.values()],
    invalidEvidenceRefsRemoved,
    selfLoopsRemoved,
    duplicateEdgesRemoved,
    edgesDroppedForMissingEndpoint,
    warnings,
  };
}

function buildChapterRanks(input: S5Input): Map<string, number> {
  const ranked: string[] = [];
  const seen = new Set<string>();
  const chapters = [...(input.chapters ?? [])].sort(
    (left, right) => left.order - right.order || compareStrings(left.id, right.id),
  );
  for (const chapter of chapters) {
    if (seen.has(chapter.id)) continue;
    seen.add(chapter.id);
    ranked.push(chapter.id);
  }
  for (const node of input.nodes) {
    if (seen.has(node.chapterId)) continue;
    seen.add(node.chapterId);
    ranked.push(node.chapterId);
  }
  return new Map(ranked.map((id, index) => [id, index]));
}

function buildDocOrder(pages: readonly DocPage[]): Map<string, number> {
  const order = new Map<string, number>();
  for (const page of pages) {
    if (!order.has(page.docId)) order.set(page.docId, order.size);
  }
  return order;
}

function isCrossChapterBackward(
  edge: Pick<KnowledgeEdge, 'source' | 'target'>,
  nodesById: ReadonlyMap<string, S5Node>,
  chapterRanks: ReadonlyMap<string, number>,
  docOrder: ReadonlyMap<string, number>,
): boolean {
  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);
  if (source === undefined || target === undefined) return false;
  if (source.chapterId === target.chapterId) return false;
  if (source.pageSpan.docId === target.pageSpan.docId) {
    if (source.pageSpan.from !== target.pageSpan.from) {
      return source.pageSpan.from > target.pageSpan.from;
    }
    if (source.pageSpan.to !== target.pageSpan.to) {
      return source.pageSpan.to > target.pageSpan.to;
    }
  } else {
    const sourceRank = chapterRanks.get(source.chapterId);
    const targetRank = chapterRanks.get(target.chapterId);
    if (sourceRank !== undefined && targetRank !== undefined && sourceRank !== targetRank) {
      return sourceRank > targetRank;
    }
    const sourceDoc = docOrder.get(source.pageSpan.docId);
    const targetDoc = docOrder.get(target.pageSpan.docId);
    if (sourceDoc !== undefined && targetDoc !== undefined && sourceDoc !== targetDoc) {
      return sourceDoc > targetDoc;
    }
  }
  const sourceRank = chapterRanks.get(source.chapterId);
  const targetRank = chapterRanks.get(target.chapterId);
  if (sourceRank !== undefined && targetRank !== undefined && sourceRank !== targetRank) {
    return sourceRank > targetRank;
  }
  return false;
}

interface CutContext {
  nodesById: ReadonlyMap<string, S5Node>;
  chapterRanks: ReadonlyMap<string, number>;
  docOrder: ReadonlyMap<string, number>;
}

function compareEdgeCutPriority(
  left: KnowledgeEdge,
  right: KnowledgeEdge,
  context: CutContext,
): number {
  const softRank = (edge: KnowledgeEdge): number => (edge.type === 'soft' ? 0 : 1);
  if (softRank(left) !== softRank(right)) return softRank(left) - softRank(right);
  if (left.confidence !== right.confidence) return left.confidence - right.confidence;
  const leftBackward = isCrossChapterBackward(
    left,
    context.nodesById,
    context.chapterRanks,
    context.docOrder,
  );
  const rightBackward = isCrossChapterBackward(
    right,
    context.nodesById,
    context.chapterRanks,
    context.docOrder,
  );
  if (leftBackward !== rightBackward) return leftBackward ? -1 : 1;
  return compareStrings(left.id, right.id);
}

const EDGE_SORT_RANK: Record<KnowledgeEdge['type'], number> = {
  hard: 0,
  soft: 1,
  related: 2,
};

function sortEdges(edges: readonly KnowledgeEdge[]): KnowledgeEdge[] {
  return [...edges].sort(
    (left, right) =>
      compareStrings(left.source, right.source) ||
      compareStrings(left.target, right.target) ||
      EDGE_SORT_RANK[left.type] - EDGE_SORT_RANK[right.type] ||
      compareStrings(left.id, right.id),
  );
}

function buildWarnings(
  preparedWarnings: readonly string[],
  mergeWarnings: readonly string[],
  edgeWarnings: readonly string[],
  cycleCuts: readonly S5CycleCut[],
  inputNodeCount: number,
): string[] {
  const warnings = [...preparedWarnings, ...mergeWarnings, ...edgeWarnings];
  if (inputNodeCount === 0) warnings.push('S5: 没有可校验的节点');
  for (const cut of cycleCuts) {
    warnings.push(
      `S5: 边 ${cut.edgeId}（${cut.source} -> ${cut.target}，${cut.fromType}）因形成循环依赖已自动降级为 related，请人工核对`,
    );
  }
  return warnings;
}

/** S5 确定性校验与剪环入口：同输入必同输出，不修改入参。 */
export function validateGraph(input: S5Input): S5Result {
  const documentIndex = buildDocumentIndex(input.pages);
  const prepared = prepareNodes(input, documentIndex);
  const merged = mergeNodes(prepared.nodes);
  const cleaned = cleanEdges(input.edges, merged.nodeIdMap, documentIndex);

  const nodesById = new Map(merged.nodes.map((node) => [node.id, node]));
  const chapterRanks = buildChapterRanks(input);
  const docOrder = buildDocOrder(input.pages);
  const cutContext: CutContext = { nodesById, chapterRanks, docOrder };

  const edgeCandidates = [...cleaned.edges].sort(
    (left, right) =>
      compareStrings(left.source, right.source) ||
      compareStrings(left.target, right.target) ||
      EDGE_SORT_RANK[left.type] - EDGE_SORT_RANK[right.type] ||
      compareStrings(left.id, right.id),
  ) as KnowledgeEdge[];
  const relatedEdgeCountBefore = edgeCandidates.filter((edge) => edge.type === 'related').length;

  const cutResult = cutCyclesToDag<KnowledgeEdge & DirectedEdge>(
    merged.nodes.map((node) => node.id),
    edgeCandidates as (KnowledgeEdge & DirectedEdge)[],
    {
      isConstraint: (edge) => edge.type === 'hard' || edge.type === 'soft',
      compareCutPriority: (left, right) => compareEdgeCutPriority(left, right, cutContext),
      downgrade: (edge): KnowledgeEdge & DirectedEdge => ({
        ...edge,
        type: 'related',
        why: `${edge.why}${S5_CYCLE_DOWNGRADE_SUFFIX}`,
      }),
    },
  );

  const cycleCuts: S5CycleCut[] = cutResult.cut.map(
    (record: CycleCutRecord<KnowledgeEdge & DirectedEdge>): S5CycleCut => {
      const original = record.original;
      const fromType = original.type === 'soft' ? 'soft' : 'hard';
      return {
        edgeId: original.id,
        source: original.source,
        target: original.target,
        fromType,
        confidence: original.confidence,
        crossChapterBackward: isCrossChapterBackward(
          original,
          nodesById,
          chapterRanks,
          docOrder,
        ),
      };
    },
  );
  const finalEdges = sortEdges(cutResult.edges);
  const relatedEdgeCountAfter = finalEdges.filter((edge) => edge.type === 'related').length;
  const warnings = buildWarnings(
    prepared.warnings,
    merged.warnings,
    cleaned.warnings,
    cycleCuts,
    input.nodes.length,
  );
  const stats: S5Stats = {
    inputNodeCount: input.nodes.length,
    publishedNodeCount: merged.nodes.length,
    pendingNodeCount: prepared.pendingNodes.length,
    pendingNodeIds: prepared.pendingNodes.map((pending) => pending.id),
    mergedGroupCount: merged.mergeGroups.length,
    mergedNodeCount: merged.mergeGroups.reduce(
      (sum, group) => sum + group.mergedIds.length,
      0,
    ),
    invalidEvidenceRefsRemoved:
      prepared.invalidEvidenceRefsRemoved + cleaned.invalidEvidenceRefsRemoved,
    fallbackNodeCount: prepared.fallbackNodeIds.length,
    fallbackNodeIds: prepared.fallbackNodeIds,
    selfLoopsRemoved: cleaned.selfLoopsRemoved,
    duplicateEdgesRemoved: cleaned.duplicateEdgesRemoved,
    edgesDroppedForMissingEndpoint: cleaned.edgesDroppedForMissingEndpoint,
    cycleEdgesDowngraded: cycleCuts.length,
    downgradedEdgeIds: cycleCuts.map((cut) => cut.edgeId),
    relatedEdgeCountBefore,
    relatedEdgeCountAfter,
  };
  return {
    nodes: merged.nodes,
    edges: finalEdges,
    pendingNodes: prepared.pendingNodes,
    pendingNodeIds: prepared.pendingNodes.map((pending) => pending.id),
    mergeGroups: merged.mergeGroups,
    confidenceAdjustments: prepared.confidenceAdjustments,
    cycleCuts,
    warnings,
    stats,
  };
}
