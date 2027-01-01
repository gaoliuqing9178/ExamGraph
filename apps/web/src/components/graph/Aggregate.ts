/**
 * WEB-10 依赖画布纯函数：章级聚合、上下游高亮、确定性兜底布局与 ELK 布局。
 * 图数据契约来自既有 CourseGraph；不修改共享 schema。
 */
import type { CourseGraph, DependencyType, KnowledgeNode } from '@examgraph/schema';

export const DEFAULT_MASTERY = 0.15;
export const MASTERY_RED_BELOW = 0.4;
export const MASTERY_GREEN_AT = 0.7;

export type MasteryBand = 'red' | 'yellow' | 'green';

export interface MasteryLike {
  p: number;
}

export interface ChapterAggregate {
  id: string;
  chapterId: string;
  title: string;
  order: number;
  nodeIds: string[];
  nodeCount: number;
  /** W_C = Σ w_v */
  weight: number;
  /** P_C = (Σ w_v·p_v) / W_C；W_C 为 0 时记 0 */
  mastery: number;
}

export interface CrossChapterEdge {
  id: string;
  sourceChapterId: string;
  targetChapterId: string;
  count: number;
}

export interface ChapterModel {
  chapters: ChapterAggregate[];
  edges: CrossChapterEdge[];
}

export interface GraphHighlight {
  selected: string | null;
  upstream: string[];
  downstream: string[];
  highlighted: string[];
  edges: string[];
}

export interface LayoutNode {
  id: string;
  width: number;
  height: number;
}

export interface LayoutEdge {
  id?: string;
  source: string;
  target: string;
}

export interface LayoutPosition {
  x: number;
  y: number;
}

export function masteryOf(
  nodeStates: Readonly<Record<string, MasteryLike>>,
  nodeId: string,
): number {
  const value = nodeStates[nodeId]?.p;
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_MASTERY;
  return Math.min(1, Math.max(0, value));
}

export function masteryBand(p: number): MasteryBand {
  if (p < MASTERY_RED_BELOW) return 'red';
  if (p < MASTERY_GREEN_AT) return 'yellow';
  return 'green';
}

export function buildChapterAggregates(
  graph: CourseGraph,
  nodeStates: Readonly<Record<string, MasteryLike>>,
): ChapterModel {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const chapters = [...graph.chapters]
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    .map((chapter): ChapterAggregate => {
      const nodes = graph.nodes.filter((node) => node.chapterId === chapter.id);
      let weight = 0;
      let weightedMastery = 0;
      for (const node of nodes) {
        const w = node.weight.value;
        const p = masteryOf(nodeStates, node.id);
        weight += w;
        weightedMastery += w * p;
      }
      return {
        id: `chapter:${chapter.id}`,
        chapterId: chapter.id,
        title: chapter.title,
        order: chapter.order,
        nodeIds: nodes.map((node) => node.id),
        nodeCount: nodes.length,
        weight,
        mastery: weight > 0 ? weightedMastery / weight : 0,
      };
    });

  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const counts = new Map<string, { sourceChapterId: string; targetChapterId: string; count: number }>();
  for (const edge of graph.edges) {
    if (edge.type !== 'hard') continue;
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (source === undefined || target === undefined) continue;
    if (source.chapterId === target.chapterId) continue;
    if (!chapterById.has(`chapter:${source.chapterId}`) || !chapterById.has(`chapter:${target.chapterId}`)) {
      continue;
    }
    const key = `${source.chapterId}->${target.chapterId}`;
    const existing = counts.get(key);
    if (existing === undefined) {
      counts.set(key, {
        sourceChapterId: source.chapterId,
        targetChapterId: target.chapterId,
        count: 1,
      });
    } else {
      existing.count += 1;
    }
  }
  const edges: CrossChapterEdge[] = [...counts.entries()].map(([key, value]) => ({
    id: `chapter-edge:${key}`,
    sourceChapterId: value.sourceChapterId,
    targetChapterId: value.targetChapterId,
    count: value.count,
  }));
  return { chapters, edges };
}

function isPrerequisiteType(type: DependencyType): boolean {
  return type === 'hard' || type === 'soft';
}

export function computeHighlight(graph: CourseGraph, selectedNodeId: string | null): GraphHighlight {
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  if (selectedNodeId === null || !nodeIds.has(selectedNodeId)) {
    return { selected: null, upstream: [], downstream: [], highlighted: [], edges: [] };
  }
  const forward = new Map<string, Set<string>>();
  const reverse = new Map<string, Set<string>>();
  const eligibleEdges: { id: string; source: string; target: string }[] = [];
  for (const edge of graph.edges) {
    if (!isPrerequisiteType(edge.type)) continue;
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    eligibleEdges.push({ id: edge.id, source: edge.source, target: edge.target });
    const outs = forward.get(edge.source) ?? new Set<string>();
    outs.add(edge.target);
    forward.set(edge.source, outs);
    const ins = reverse.get(edge.target) ?? new Set<string>();
    ins.add(edge.source);
    reverse.set(edge.target, ins);
  }
  const visitedUpstream = new Set<string>();
  const queue: string[] = [...(reverse.get(selectedNodeId) ?? [])];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined || current === selectedNodeId || visitedUpstream.has(current)) continue;
    visitedUpstream.add(current);
    for (const previous of reverse.get(current) ?? []) {
      if (!visitedUpstream.has(previous) && previous !== selectedNodeId) queue.push(previous);
    }
  }
  const downstreamSet = new Set<string>();
  for (const next of forward.get(selectedNodeId) ?? []) {
    if (next !== selectedNodeId) downstreamSet.add(next);
  }
  const all = new Set<string>([selectedNodeId, ...visitedUpstream, ...downstreamSet]);
  const order = new Map(graph.nodes.map((node, index) => [node.id, index]));
  const byOrder = (a: string, b: string): number => (order.get(a) ?? 0) - (order.get(b) ?? 0);
  const upstream = [...visitedUpstream].sort(byOrder);
  const downstream = [...downstreamSet].sort(byOrder);
  const highlighted = [...all].sort(byOrder);
  const edges = eligibleEdges
    .filter((edge) => all.has(edge.source) && all.has(edge.target))
    .map((edge) => edge.id);
  return { selected: selectedNodeId, upstream, downstream, highlighted, edges };
}

/** 学习顺序（hard∪soft 的稳定 Kahn 拓扑序）；环中剩余节点按输入顺序追加。 */
export function topologicalOrder(graph: CourseGraph): string[] {
  const nodes = graph.nodes.map((node) => node.id);
  const nodeIds = new Set(nodes);
  const indegree = new Map<string, number>(nodes.map((id) => [id, 0]));
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (!isPrerequisiteType(edge.type)) continue;
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    if (edge.source === edge.target) continue;
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge.target);
    outgoing.set(edge.source, list);
  }
  const inputIndex = new Map(nodes.map((id, index) => [id, index]));
  const queue = nodes.filter((id) => (indegree.get(id) ?? 0) === 0);
  const result: string[] = [];
  while (queue.length > 0) {
    queue.sort((a, b) => (inputIndex.get(a) ?? 0) - (inputIndex.get(b) ?? 0));
    const current = queue.shift();
    if (current === undefined) break;
    result.push(current);
    for (const next of outgoing.get(current) ?? []) {
      const remaining = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }
  const seen = new Set(result);
  for (const id of nodes) if (!seen.has(id)) result.push(id);
  return result;
}

/** 同步兜底布局：按最长路径分层，保证首屏立即有可读位置。 */
export function fallbackLayout(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
): Map<string, LayoutPosition> {
  const ids = new Set(nodes.map((node) => node.id));
  const depth = new Map<string, number>(nodes.map((node) => [node.id, 0]));
  const validEdges = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  for (let round = 0; round < nodes.length; round += 1) {
    let changed = false;
    for (const edge of validEdges) {
      if (edge.source === edge.target) continue;
      const candidate = (depth.get(edge.source) ?? 0) + 1;
      if (candidate > (depth.get(edge.target) ?? 0) && candidate < nodes.length) {
        depth.set(edge.target, candidate);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const columns = new Map<number, LayoutNode[]>();
  for (const node of nodes) {
    const column = depth.get(node.id) ?? 0;
    const list = columns.get(column) ?? [];
    list.push(node);
    columns.set(column, list);
  }
  const maxWidth = nodes.reduce((max, node) => Math.max(max, node.width), 0);
  const gapX = 80;
  const gapY = 36;
  const positions = new Map<string, LayoutPosition>();
  const sortedColumns = [...columns.keys()].sort((a, b) => a - b);
  for (const column of sortedColumns) {
    const list = columns.get(column) ?? [];
    let y = 0;
    for (const node of list) {
      positions.set(node.id, { x: column * (maxWidth + gapX), y });
      y += node.height + gapY;
    }
  }
  return positions;
}

/** 动态加载 elkjs 计算 layered/RIGHT 坐标；调用方在首屏后异步应用。 */
export async function layoutWithElk(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
): Promise<Map<string, LayoutPosition>> {
  const module = await import('elkjs/lib/elk.bundled.js');
  const ElkConstructor = module.default;
  const elk = new ElkConstructor();
  const ids = new Set(nodes.map((node) => node.id));
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '36',
      'elk.layered.spacing.nodeNodeBetweenLayers': '72',
    },
    children: nodes.map((node) => ({
      id: node.id,
      width: node.width,
      height: node.height,
    })),
    edges: edges
      .filter((edge) => ids.has(edge.source) && ids.has(edge.target) && edge.source !== edge.target)
      .map((edge, index) => ({
        id: edge.id ?? `e${index}`,
        sources: [edge.source],
        targets: [edge.target],
      })),
  };
  const laidOut = await elk.layout(graph);
  const positions = new Map<string, LayoutPosition>();
  for (const child of laidOut.children ?? []) {
    positions.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
  }
  return positions;
}

export function nodeVisualSize(node: KnowledgeNode): { width: number; height: number } {
  const weight = Math.min(100, Math.max(0, node.weight.value));
  return {
    width: Math.round(168 + weight * 0.72),
    height: Math.round(88 + weight * 0.24),
  };
}
