/**
 * ENGINE-01 —— 有效图合成与编辑期无环试算（§4.3）。
 *
 * 输入 CourseGraph + UserEdits，输出只读有效图；原始图谱与编辑层永不被修改。
 * 纯函数：无 IO、无时间、无随机，哈希只依赖输入内容。
 *
 * 约束边口径（§4.3 第 2 条）：
 * - `related` 永不参与约束；
 * - `hard` 默认参与；`soft` 仅在 `promote` 模式参与；
 * - `confidence < 0.5` 且未被用户确认的边不参与，只出现在 `edges` 中供画布虚线提示。
 */
import type {
  CourseGraph,
  KnowledgeEdge,
  KnowledgeNode,
  UserEdits,
} from '@examgraph/schema';

import { detectCycle, topologicalOrder } from './cycle.js';

/** §4.3：低于该置信度且未经用户确认的边不参与约束 */
export const LOW_CONFIDENCE_THRESHOLD = 0.5;

export interface EffectiveGraphOptions {
  softMode: 'discount' | 'promote';
}

export interface EffectiveEdge extends KnowledgeEdge {
  /** 用户显式确认或用户新增的边 */
  confirmed: boolean;
  /** 是否参与无环校验与先修闭包 */
  constraint: boolean;
}

export interface EffectiveGraph {
  courseId: string;
  /** 与输入图谱一致，节点本身不因边编辑改变 */
  nodes: readonly KnowledgeNode[];
  /** 全部有效边（含不参与约束的虚线边） */
  edges: readonly EffectiveEdge[];
  constraintEdges: readonly EffectiveEdge[];
  /** §4.3 第 5 条：按节点集合 + 边集合 + 参数计算的稳定哈希 */
  hash: string;
}

/**
 * 编辑试算结果。`ok: false` 时原始图谱与编辑层保持不变（纯函数天然回滚），
 * `cycle` 为首尾相同的闭合路径。
 */
export type EditPreview =
  | { ok: true; graph: EffectiveGraph }
  | { ok: false; cycle: string[] };

/** 对边应用 confirm / delete / reverse / setType / addedEdges，顺序与去重规则固定 */
export function applyUserEdits(graph: CourseGraph, edits: UserEdits): KnowledgeEdge[] {
  const out: KnowledgeEdge[] = [];
  const seen = new Set<string>();
  for (const edge of graph.edges) {
    if (seen.has(edge.id)) continue;
    seen.add(edge.id);
    const edit = edits.edges[edge.id];
    if (edit?.action === 'delete') continue;
    if (edit?.action === 'reverse') {
      out.push({ ...edge, source: edge.target, target: edge.source });
      continue;
    }
    if (edit?.action === 'setType') {
      out.push({ ...edge, type: edit.type });
      continue;
    }
    // confirm 只标记用户确认，不改写 confidence / why 等原始证据
    out.push({ ...edge });
  }

  for (const added of edits.addedEdges) {
    const index = out.findIndex((edge) => edge.id === added.id);
    if (index === -1) out.push({ ...added });
    else out[index] = { ...added };
  }
  return out;
}

/** 用户确认的来源：图谱里 origin=user 的边、confirm 编辑、以及用户新增边 */
function confirmedEdgeIds(graph: CourseGraph, edits: UserEdits): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.origin === 'user') ids.add(edge.id);
    if (edits.edges[edge.id]?.action === 'confirm') ids.add(edge.id);
  }
  for (const added of edits.addedEdges) ids.add(added.id);
  return ids;
}

function isConstraintEdge(
  edge: KnowledgeEdge,
  confirmed: boolean,
  softMode: EffectiveGraphOptions['softMode'],
): boolean {
  if (edge.type === 'related') return false;
  if (edge.confidence < LOW_CONFIDENCE_THRESHOLD && !confirmed) return false;
  if (edge.type === 'hard') return true;
  return softMode === 'promote';
}

const HASH_VERSION = 'engine-01';

function serializeEdge(edge: EffectiveEdge): string {
  return [
    edge.id,
    edge.source,
    edge.target,
    edge.type,
    String(edge.confidence),
    edge.confirmed ? '1' : '0',
    edge.constraint ? '1' : '0',
  ].join('\u0001');
}

/** FNV-1a 64 位，Web 标准实现，无 node:* 依赖 */
function fnv1a64(input: string): string {
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash ^ BigInt(input.charCodeAt(i))) * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * 哈希覆盖节点集合、全部有效边（约束边是其子集）与参数。
 * 比 §4.3 的「约束边集合」更严格：仅约束边相同、可见虚线边不同的两张图不会共用缓存。
 */
export function effectiveGraphHash(
  graph: CourseGraph,
  edges: readonly EffectiveEdge[],
  options: EffectiveGraphOptions,
): string {
  const nodeIds = [
    ...new Set([
      ...graph.nodes.map((node) => node.id),
      ...edges.flatMap((edge) => [edge.source, edge.target]),
    ]),
  ].sort((a, b) => a.localeCompare(b));

  const payload = [
    HASH_VERSION,
    `softMode=${options.softMode}`,
    `lowConfidence=${LOW_CONFIDENCE_THRESHOLD}`,
    `nodes=${nodeIds.join(',')}`,
    ...edges.map(serializeEdge).sort((a, b) => a.localeCompare(b)),
  ].join('\u0002');

  return fnv1a64(payload);
}

export function buildEffectiveGraph(
  graph: CourseGraph,
  edits: UserEdits,
  options: EffectiveGraphOptions,
): EffectiveGraph {
  const confirmed = confirmedEdgeIds(graph, edits);
  const edges: EffectiveEdge[] = applyUserEdits(graph, edits).map((edge) => {
    const isConfirmed = confirmed.has(edge.id);
    return {
      ...edge,
      confirmed: isConfirmed,
      constraint: isConstraintEdge(edge, isConfirmed, options.softMode),
    };
  });

  return {
    courseId: graph.courseId,
    nodes: graph.nodes,
    edges,
    constraintEdges: edges.filter((edge) => edge.constraint),
    hash: effectiveGraphHash(graph, edges, options),
  };
}

/**
 * 编辑试算：先合成候选有效图，再跑 Kahn；成环则拒绝并返回闭合路径。
 * 无论成功与否，传入的 graph / edits 都不会被修改。
 */
export function previewUserEdits(
  graph: CourseGraph,
  edits: UserEdits,
  options: EffectiveGraphOptions,
): EditPreview {
  const candidate = buildEffectiveGraph(graph, edits, options);
  const nodeIds = [
    ...graph.nodes.map((node) => node.id),
    ...candidate.edges.flatMap((edge) => [edge.source, edge.target]),
  ];
  const topo = topologicalOrder(nodeIds, candidate.constraintEdges);
  if (topo.remaining.length === 0) return { ok: true, graph: candidate };

  const cycle = detectCycle(candidate.constraintEdges);
  return { ok: false, cycle: cycle ?? topo.remaining };
}

export interface EffectiveGraphCache {
  get(graph: CourseGraph, edits: UserEdits, options: EffectiveGraphOptions): EffectiveGraph;
  readonly size: number;
  clear(): void;
}

/** 按有效图哈希记忆化；同一哈希返回同一对象 */
export function createEffectiveGraphCache(limit = 64): EffectiveGraphCache {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('缓存上限必须是正整数');
  }
  const store = new Map<string, EffectiveGraph>();

  return {
    get(graph, edits, options) {
      const built = buildEffectiveGraph(graph, edits, options);
      const hit = store.get(built.hash);
      if (hit !== undefined) return hit;

      store.set(built.hash, built);
      while (store.size > limit) {
        const oldest = store.keys().next();
        if (oldest.done === true) break;
        store.delete(oldest.value);
      }
      return built;
    },
    get size() {
      return store.size;
    },
    clear() {
      store.clear();
    },
  };
}
