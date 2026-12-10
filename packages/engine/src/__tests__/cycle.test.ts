/**
 * ENGINE-01 —— 无环校验（Kahn）与环路径回溯。
 */
import { describe, expect, it } from 'vitest';

import { detectCycle, topologicalOrder } from '../cycle.js';

interface TestEdge {
  source: string;
  target: string;
}

function e(source: string, target: string): TestEdge {
  return { source, target };
}

describe('detectCycle', () => {
  it('无环图返回 null', () => {
    expect(detectCycle([e('A', 'B'), e('B', 'C'), e('A', 'C')])).toBeNull();
  });

  it('返回首尾相同的闭合路径，且相邻两点间确有边', () => {
    const edges = [e('A', 'B'), e('B', 'C'), e('C', 'A')];
    const cycle = detectCycle(edges);
    expect(cycle).not.toBeNull();
    const path = cycle ?? [];
    expect(path[0]).toBe(path[path.length - 1]);
    expect(path).toHaveLength(4);
    for (let i = 0; i < path.length - 1; i += 1) {
      const from = path[i];
      const to = path[i + 1];
      expect(edges.some((edge) => edge.source === from && edge.target === to)).toBe(true);
    }
  });

  it('自环返回 [A, A]', () => {
    expect(detectCycle([e('A', 'A')])).toStrictEqual(['A', 'A']);
  });

  it('存在多个环时结果稳定可复现', () => {
    const edges = [e('B', 'C'), e('C', 'B'), e('A', 'B'), e('A', 'A')];
    const first = detectCycle(edges);
    const second = detectCycle([...edges].reverse());
    expect(first).not.toBeNull();
    expect(second).toStrictEqual(first);
  });

  it('空边集返回 null', () => {
    expect(detectCycle([])).toBeNull();
  });
});

describe('topologicalOrder', () => {
  it('无环时输出全部节点且满足先修顺序', () => {
    const result = topologicalOrder(['C', 'A', 'B'], [e('A', 'B'), e('B', 'C')]);
    expect(result.remaining).toStrictEqual([]);
    expect(result.order.indexOf('A')).toBeLessThan(result.order.indexOf('B'));
    expect(result.order.indexOf('B')).toBeLessThan(result.order.indexOf('C'));
    expect(result.order).toHaveLength(3);
  });

  it('有环时环上及被环阻塞的节点留在 remaining，环前节点仍可排序', () => {
    const result = topologicalOrder(['A', 'B', 'C', 'D'], [e('A', 'B'), e('B', 'C'), e('C', 'B'), e('C', 'D')]);
    expect(result.order).toStrictEqual(['A']);
    expect(result.remaining).toStrictEqual(['B', 'C', 'D']);
  });

  it('把只出现在边上的节点也纳入排序', () => {
    const result = topologicalOrder([], [e('X', 'Y')]);
    expect(result.order).toStrictEqual(['X', 'Y']);
    expect(result.remaining).toStrictEqual([]);
  });

  it('同层节点按 id 升序，保证确定性', () => {
    const result = topologicalOrder(['C', 'A', 'B'], []);
    expect(result.order).toStrictEqual(['A', 'B', 'C']);
  });
});
