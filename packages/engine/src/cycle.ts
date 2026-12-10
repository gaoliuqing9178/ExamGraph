/**
 * ENGINE-01 —— 约束图的无环校验（§4.3 第 3 条）。
 *
 * 纯函数：只读入边端点，遍历顺序按节点 id 排序，保证同输入同输出。
 * 环路径用于编辑试算失败时回显给用户，形如 `[A, B, C, A]`（首尾相同）。
 */

/** cycle.ts 只需要端点，不依赖边的其它字段 */
export interface EdgeEndpoints {
  source: string;
  target: string;
}

export interface TopologicalOrder {
  /** Kahn 输出顺序；同层按节点 id 升序 */
  order: string[];
  /** 因参与环而无法排序的节点，按 id 升序 */
  remaining: string[];
}

function collectNodes(
  nodeIds: readonly string[],
  edges: readonly EdgeEndpoints[],
): string[] {
  const set = new Set<string>(nodeIds);
  for (const edge of edges) {
    set.add(edge.source);
    set.add(edge.target);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

function adjacencyOf(edges: readonly EdgeEndpoints[]): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  const sorted = [...edges].sort(
    (a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target),
  );
  for (const edge of sorted) {
    const targets = adjacency.get(edge.source);
    if (targets === undefined) adjacency.set(edge.source, [edge.target]);
    else targets.push(edge.target);
  }
  return adjacency;
}

/**
 * 返回一条闭合环路径；无环返回 null。
 * 对多个环，按最小节点 id 的 DFS 先遇到者为准，保证确定性。
 */
export function detectCycle(edges: readonly EdgeEndpoints[]): string[] | null {
  const adjacency = adjacencyOf(edges);
  const nodes = collectNodes([], edges);
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    state.set(node, 1);
    stack.push(node);
    for (const next of adjacency.get(node) ?? []) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        const start = stack.indexOf(next);
        return [...stack.slice(start), next];
      }
      if (nextState === 0) {
        const found = visit(next);
        if (found !== null) return found;
      }
    }
    stack.pop();
    state.set(node, 2);
    return null;
  };

  for (const node of nodes) {
    if ((state.get(node) ?? 0) === 0) {
      const found = visit(node);
      if (found !== null) return found;
    }
  }
  return null;
}

/** Kahn 拓扑排序；无法出队的节点即参与（或被环阻塞）的节点 */
export function topologicalOrder(
  nodeIds: readonly string[],
  edges: readonly EdgeEndpoints[],
): TopologicalOrder {
  const nodes = collectNodes(nodeIds, edges);
  const adjacency = adjacencyOf(edges);
  const indegree = new Map<string, number>();
  for (const node of nodes) indegree.set(node, 0);
  for (const edge of edges) {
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
        queue.sort((a, b) => a.localeCompare(b));
      }
    }
  }

  const ordered = new Set(order);
  const remaining = nodes.filter((node) => !ordered.has(node));
  return { order, remaining };
}
