/**
 * ENGINE-02 —— 未掌握硬先修闭包、数值量与软先修折扣模型（§4.2、§4.4）。
 *
 * 闭包 `closure(v)` 按节点记忆化（增量过滤当前已选集合 S，避免每轮全图重算）；
 * 纯函数、只读模型、所有遍历按节点 id 升序，保证同输入同输出。
 */
import type { KnowledgeNode, PlanParams } from '@examgraph/schema';

import { topologicalOrder } from './cycle.js';
import { LOW_CONFIDENCE_THRESHOLD, type EffectiveGraph } from './effective-graph.js';

export interface SelectInput {
  graph: EffectiveGraph;
  /** 掌握度；缺失的节点按 pFloor */
  nodeStates: Readonly<Record<string, { p: number }>>;
  done: readonly string[];
  params: Pick<
    PlanParams,
    | 'target'
    | 'pPost'
    | 'pFloor'
    | 'margin'
    | 'softMode'
    | 'softDiscount'
    | 'stabilityBoost'
    | 'swapRounds'
  >;
  /** §4.2 净预算（分钟），由调用方按每日预算、缓冲与锁定时长算出 */
  budgetRemaining: number;
  /** 一键纳入（UserEdits.forcedInclude），按给定顺序处理 */
  forcedInclude?: readonly string[];
  /** 满足 floor 判据的节点（判据由 ENGINE-04 提供） */
  floorNodes?: readonly string[];
  /** 今日已在计划中的节点，享受稳定性加成 */
  todayPrev?: readonly string[];
}

export function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function pushTo(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

/** 由输入派生的只读模型：数值量、邻接、闭包记忆化与硬先修深度 */
export class SelectionModel {
  readonly nodes = new Map<string, KnowledgeNode>();
  readonly ids: string[];
  readonly done: ReadonlySet<string>;
  private readonly preds = new Map<string, string[]>();
  private readonly succs = new Map<string, string[]>();
  private readonly softPreds = new Map<string, string[]>();
  private readonly softSuccs = new Map<string, string[]>();
  private readonly topoIndex = new Map<string, number>();
  private readonly closureMemo = new Map<string, string[]>();
  private readonly depthMemo = new Map<string, number>();

  constructor(private readonly input: SelectInput) {
    for (const node of input.graph.nodes) if (!this.nodes.has(node.id)) this.nodes.set(node.id, node);
    this.ids = [...this.nodes.keys()].sort(compareId);
    this.done = new Set(input.done);

    for (const edge of input.graph.constraintEdges) {
      pushTo(this.preds, edge.target, edge.source);
      pushTo(this.succs, edge.source, edge.target);
    }
    if (input.params.softMode === 'discount') {
      for (const edge of input.graph.edges) {
        if (edge.type !== 'soft' || edge.constraint) continue;
        if (edge.confidence < LOW_CONFIDENCE_THRESHOLD && !edge.confirmed) continue;
        pushTo(this.softPreds, edge.target, edge.source);
        pushTo(this.softSuccs, edge.source, edge.target);
      }
    }
    for (const map of [this.preds, this.succs, this.softPreds, this.softSuccs]) {
      for (const list of map.values()) list.sort(compareId);
    }
    const topo = topologicalOrder(this.ids, input.graph.constraintEdges);
    [...topo.order, ...topo.remaining].forEach((id, index) => this.topoIndex.set(id, index));
  }

  p(id: string): number {
    return this.input.nodeStates[id]?.p ?? this.input.params.pFloor;
  }

  /** 未掌握 ⇔ 节点存在、不在 Done 且 p_v < p′ */
  unmastered(id: string): boolean {
    return this.nodes.has(id) && !this.done.has(id) && this.p(id) < this.input.params.pPost;
  }

  /** ΔE_v = w_v · max(0, p′ − p_v) */
  deltaE(id: string): number {
    const node = this.nodes.get(id);
    if (node === undefined) return 0;
    return node.weight.value * Math.max(0, this.input.params.pPost - this.p(id));
  }

  /** c_eff(v) = c_v · clamp((p′ − p_v) / (p′ − p_floor), 0, 1) */
  costOf(id: string): number {
    const node = this.nodes.get(id);
    if (node === undefined) return 0;
    const { pPost, pFloor } = this.input.params;
    return node.minutes * clamp((pPost - this.p(id)) / (pPost - pFloor), 0, 1);
  }

  /** H(v)：v 及其未掌握的约束先修传递闭包，遇已掌握节点截断；按拓扑序（前置在前） */
  closure(v: string): readonly string[] {
    const hit = this.closureMemo.get(v);
    if (hit !== undefined) return hit;
    const out: string[] = [];
    if (this.unmastered(v)) {
      const seen = new Set<string>([v]);
      const stack = [v];
      while (stack.length > 0) {
        const u = stack.pop() as string;
        out.push(u);
        for (const pre of this.preds.get(u) ?? []) {
          if (seen.has(pre) || !this.unmastered(pre)) continue;
          seen.add(pre);
          stack.push(pre);
        }
      }
      out.sort(this.byTopo);
    }
    this.closureMemo.set(v, out);
    return out;
  }

  /** 相对于当前已选集合 S 的增量闭包 H(v) \ S */
  pendingClosure(v: string, selected: ReadonlySet<string>): string[] {
    return this.closure(v).filter((u) => !selected.has(u));
  }

  readonly byTopo = (a: string, b: string): number =>
    (this.topoIndex.get(a) ?? 0) - (this.topoIndex.get(b) ?? 0) || compareId(a, b);

  /** hardDepth(v)：未掌握约束先修链的最长边数 */
  hardDepth(v: string, visiting: Set<string> = new Set()): number {
    const hit = this.depthMemo.get(v);
    if (hit !== undefined) return hit;
    if (visiting.has(v)) return 0;
    visiting.add(v);
    let depth = 0;
    for (const pre of this.preds.get(v) ?? []) {
      if (this.unmastered(pre)) depth = Math.max(depth, 1 + this.hardDepth(pre, visiting));
    }
    visiting.delete(v);
    this.depthMemo.set(v, depth);
    return depth;
  }

  /** discount 模式下存在「集合外且未掌握」的软先修时打折 */
  softFactor(u: string, inSet: (id: string) => boolean): number {
    for (const pre of this.softPreds.get(u) ?? []) {
      if (this.unmastered(pre) && !inSet(pre)) return 1 - this.input.params.softDiscount;
    }
    return 1;
  }

  /** 单个节点在给定集合下的增量收益贡献 */
  contribution(u: string, inSet: (id: string) => boolean): number {
    if (!inSet(u) || !this.unmastered(u)) return 0;
    return this.deltaE(u) * this.softFactor(u, inSet);
  }

  hasSuccessorIn(id: string, set: ReadonlySet<string>): boolean {
    return (this.succs.get(id) ?? []).some((s) => set.has(s));
  }

  softSuccessors(id: string): readonly string[] {
    return this.softSuccs.get(id) ?? [];
  }
}
