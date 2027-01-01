/**
 * AGENT-05 S5 的纯图工具：Kahn 拓扑排序、Tarjan 强连通分量与按优先级迭代剪环。
 *
 * 本文件只使用 Web 标准和纯函数逻辑：
 * - 节点与边遍历顺序全部显式排序，同输入同输出；
 * - 不修改传入数组或对象；
 * - 剪环只在调用方声明的约束边集合内进行，非约束边（如 related）原样保留。
 */

export interface DirectedEdge {
  source: string;
  target: string;
}

export interface TopologicalOrderResult {
  order: string[];
  remaining: string[];
}

export interface CycleCutOptions<E extends DirectedEdge> {
  /** 该边是否参与环检测（S5 为 hard ∪ soft）。 */
  isConstraint: (edge: E) => boolean;
  /** 返回负数表示 left 比 right 更应先被剪。 */
  compareCutPriority: (left: E, right: E) => number;
  /** 返回降级后的边副本；必须让 isConstraint(结果) 为 false。 */
  downgrade: (edge: E) => E;
}

export interface CycleCutRecord<E extends DirectedEdge> {
  original: E;
  downgraded: E;
}

export interface CycleCutResult<E extends DirectedEdge> {
  /** 保持传入顺序；被剪边替换为 downgrade 返回值。 */
  edges: E[];
  /** 按实际剪边先后记录。 */
  cut: CycleCutRecord<E>[];
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function collectNodeIds(
  nodeIds: readonly string[],
  edges: readonly DirectedEdge[],
): string[] {
  const set = new Set<string>(nodeIds);
  for (const edge of edges) {
    set.add(edge.source);
    set.add(edge.target);
  }
  return [...set].sort(compareIds);
}

function sortedAdjacency(edges: readonly DirectedEdge[]): Map<string, string[]> {
  const bySource = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = bySource.get(edge.source);
    if (targets === undefined) bySource.set(edge.source, [edge.target]);
    else targets.push(edge.target);
  }
  const adjacency = new Map<string, string[]>();
  for (const source of [...bySource.keys()].sort(compareIds)) {
    adjacency.set(source, [...(bySource.get(source) ?? [])].sort(compareIds));
  }
  return adjacency;
}

/** Kahn 拓扑排序；remaining 为无法出队（处于环中或被环阻塞）的节点，按 id 升序。 */
export function kahnTopologicalOrder(
  nodeIds: readonly string[],
  edges: readonly DirectedEdge[],
): TopologicalOrderResult {
  const nodes = collectNodeIds(nodeIds, edges);
  const adjacency = sortedAdjacency(edges);
  const indegree = new Map<string, number>();
  for (const node of nodes) indegree.set(node, 0);
  for (const edge of edges) {
    if (!indegree.has(edge.target)) indegree.set(edge.target, 0);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }

  const queue = nodes.filter((node) => (indegree.get(node) ?? 0) === 0);
  const order: string[] = [];
  while (queue.length > 0) {
    const node = queue.shift() as string;
    order.push(node);
    for (const next of adjacency.get(node) ?? []) {
      const left = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, left);
      if (left === 0) {
        queue.push(next);
        queue.sort(compareIds);
      }
    }
  }

  const ordered = new Set(order);
  return {
    order,
    remaining: nodes.filter((node) => !ordered.has(node)),
  };
}

/** 只对传入边集判断是否有向成环（自环也视为成环）。 */
export function hasDirectedCycle(
  nodeIds: readonly string[],
  edges: readonly DirectedEdge[],
): boolean {
  return kahnTopologicalOrder(nodeIds, edges).remaining.length > 0;
}

/**
 * Tarjan 强连通分量。
 * 每个分量内节点按 id 升序，分量之间按首个节点 id 升序，保证确定性。
 * 返回包含单节点分量；只在边里出现的节点也会纳入。
 */
export function tarjanScc(
  nodeIds: readonly string[],
  edges: readonly DirectedEdge[],
): string[][] {
  const nodes = collectNodeIds(nodeIds, edges);
  const adjacency = sortedAdjacency(edges);
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowlinks = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  const strongConnect = (node: string): void => {
    const nodeIndex = nextIndex;
    nextIndex += 1;
    indices.set(node, nodeIndex);
    lowlinks.set(node, nodeIndex);
    stack.push(node);
    onStack.add(node);

    for (const next of adjacency.get(node) ?? []) {
      if (!indices.has(next)) {
        strongConnect(next);
        lowlinks.set(
          node,
          Math.min(lowlinks.get(node) ?? nodeIndex, lowlinks.get(next) ?? nodeIndex),
        );
      } else if (onStack.has(next)) {
        lowlinks.set(
          node,
          Math.min(lowlinks.get(node) ?? nodeIndex, indices.get(next) ?? nodeIndex),
        );
      }
    }

    if (lowlinks.get(node) === indices.get(node)) {
      const component: string[] = [];
      for (;;) {
        const member = stack.pop();
        if (member === undefined) break;
        onStack.delete(member);
        component.push(member);
        if (member === node) break;
      }
      component.sort(compareIds);
      sccs.push(component);
    }
  };

  for (const node of nodes) {
    if (!indices.has(node)) strongConnect(node);
  }
  sccs.sort((left, right) => compareIds(left[0] ?? '', right[0] ?? ''));
  return sccs;
}

function cyclicComponents(nodeIds: readonly string[], edges: readonly DirectedEdge[]): string[][] {
  const selfLoopNodes = new Set(
    edges.filter((edge) => edge.source === edge.target).map((edge) => edge.source),
  );
  return tarjanScc(nodeIds, edges).filter(
    (component) =>
      component.length > 1 ||
      (component.length === 1 && selfLoopNodes.has(component[0] as string)),
  );
}

/**
 * 迭代查找当前约束子图的环，每次在首个含环 SCC 内按 compareCutPriority
 * 选出最优先的约束边降级，直至约束子图无环。
 */
export function cutCyclesToDag<E extends DirectedEdge>(
  nodeIds: readonly string[],
  edges: readonly E[],
  options: CycleCutOptions<E>,
): CycleCutResult<E> {
  const current = [...edges];
  const cut: CycleCutRecord<E>[] = [];
  const allNodeIds = collectNodeIds(nodeIds, edges);

  for (let iteration = 0; iteration <= edges.length; iteration += 1) {
    const constraintEntries = current
      .map((edge, index) => ({ edge, index }))
      .filter((entry) => options.isConstraint(entry.edge));
    if (constraintEntries.length === 0) return { edges: current, cut };
    const constraintEdges = constraintEntries.map((entry) => entry.edge);
    if (!hasDirectedCycle(allNodeIds, constraintEdges)) return { edges: current, cut };

    const cyclic = cyclicComponents(allNodeIds, constraintEdges);
    const component = cyclic[0];
    if (component === undefined) return { edges: current, cut };
    const members = new Set(component);
    const candidates = constraintEntries.filter(
      (entry) => members.has(entry.edge.source) && members.has(entry.edge.target),
    );
    if (candidates.length === 0) {
      throw new Error('CUT_CYCLES_NO_CANDIDATE');
    }
    candidates.sort(
      (left, right) =>
        options.compareCutPriority(left.edge, right.edge) || left.index - right.index,
    );
    const chosen = candidates[0] as { edge: E; index: number };
    const downgraded = options.downgrade(chosen.edge);
    if (options.isConstraint(downgraded)) {
      throw new Error('CUT_CYCLES_DOWNGRADE_STILL_CONSTRAINT');
    }
    current[chosen.index] = downgraded;
    cut.push({ original: chosen.edge, downgraded });
  }
  throw new Error('CUT_CYCLES_NOT_CONVERGED');
}
