import { describe, expect, it } from 'vitest';

import {
  cutCyclesToDag,
  hasDirectedCycle,
  kahnTopologicalOrder,
  tarjanScc,
} from '../index.js';

interface TestEdge {
  id: string;
  source: string;
  target: string;
}

function edge(id: string, source: string, target: string): TestEdge {
  return { id, source, target };
}

describe('AGENT-05 Tarjan SCC 与有向环工具', () => {
  it('tarjanScc 返回全部强连通分量，节点与分量顺序确定', () => {
    const edges = [
      edge('e1', 'a', 'b'),
      edge('e2', 'b', 'a'),
      edge('e3', 'b', 'c'),
      edge('e4', 'c', 'd'),
      edge('e5', 'd', 'c'),
      edge('e6', 'd', 'e'),
    ];
    const sccs = tarjanScc(['e', 'd', 'c', 'b', 'a'], edges);
    expect(sccs).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e'],
    ]);
    expect(tarjanScc([], [])).toEqual([]);
  });

  it('tarjanScc 对平行边与自环稳定，且纳入只在边里出现的节点', () => {
    const edges = [
      edge('e1', 'x', 'y'),
      edge('e2', 'x', 'y'),
      edge('e3', 'y', 'x'),
      edge('e4', 'z', 'z'),
    ];
    expect(tarjanScc([], edges)).toEqual([
      ['x', 'y'],
      ['z'],
    ]);
  });

  it('kahnTopologicalOrder 与 hasDirectedCycle 仅判定传入边集', () => {
    const acyclic = [edge('e1', 'a', 'b'), edge('e2', 'a', 'c')];
    expect(kahnTopologicalOrder(['a', 'b', 'c'], acyclic)).toEqual({
      order: ['a', 'b', 'c'],
      remaining: [],
    });
    expect(hasDirectedCycle(['a', 'b', 'c'], acyclic)).toBe(false);
    expect(
      kahnTopologicalOrder(['a', 'b'], [edge('p1', 'a', 'b'), edge('p2', 'a', 'b')]).remaining,
    ).toEqual([]);

    const cyclic = [edge('e1', 'a', 'b'), edge('e2', 'b', 'a'), edge('e3', 'c', 'c')];
    expect(hasDirectedCycle(['a', 'b', 'c'], cyclic)).toBe(true);
    expect(kahnTopologicalOrder(['a', 'b', 'c'], cyclic).remaining).toEqual(['a', 'b', 'c']);
  });

  it('cutCyclesToDag 只在约束边中按优先级迭代剪边，非约束边原样保留', () => {
    const input = [
      { ...edge('e-ab', 'a', 'b'), type: 'hard' as const, cost: 1 },
      { ...edge('e-ba', 'b', 'a'), type: 'soft' as const, cost: 2 },
      { ...edge('e-bc', 'b', 'c'), type: 'related' as const, cost: 0 },
      { ...edge('e-cb', 'c', 'b'), type: 'related' as const, cost: 0 },
    ];
    const snapshot = structuredClone(input);
    const result = cutCyclesToDag(['a', 'b', 'c'], input, {
      isConstraint: (item) => item.type !== 'related',
      compareCutPriority: (left, right) => left.cost - right.cost,
      downgrade: (item) => ({ ...item, type: 'related' as const }),
    });
    expect(result.cut).toHaveLength(1);
    expect(result.cut[0]?.original.id).toBe('e-ab');
    expect(result.cut[0]?.downgraded.type).toBe('related');
    expect(result.edges.map((item) => `${item.id}:${item.type}`)).toEqual([
      'e-ab:related',
      'e-ba:soft',
      'e-bc:related',
      'e-cb:related',
    ]);
    expect(hasDirectedCycle(['a', 'b', 'c'], result.edges.filter((item) => item.type !== 'related'))).toBe(false);
    expect(input).toEqual(snapshot);
  });

  it('cutCyclesToDag 迭代处理多个环并保持确定性', () => {
    const input = [
      { ...edge('e-ab', 'a', 'b'), type: 'hard' as const, cost: 10 },
      { ...edge('e-bc', 'b', 'c'), type: 'hard' as const, cost: 20 },
      { ...edge('e-ca', 'c', 'a'), type: 'hard' as const, cost: 30 },
      { ...edge('e-ba', 'b', 'a'), type: 'soft' as const, cost: 1 },
    ];
    const options = {
      isConstraint: (item: TestEdge & { type: string; cost: number }) => item.type !== 'related',
      compareCutPriority: (
        left: TestEdge & { type: string; cost: number },
        right: TestEdge & { type: string; cost: number },
      ) => left.cost - right.cost,
      downgrade: (item: TestEdge & { type: string; cost: number }) => ({ ...item, type: 'related' as const }),
    };
    const first = cutCyclesToDag(['a', 'b', 'c'], input, options);
    const second = cutCyclesToDag(['a', 'b', 'c'], input, options);
    expect(first).toEqual(second);
    expect(first.cut.map((item) => item.original.id)).toEqual(['e-ba', 'e-ab']);
    expect(first.cut).toHaveLength(2);
    expect(
      hasDirectedCycle(
        ['a', 'b', 'c'],
        first.edges.filter((item) => item.type !== 'related'),
      ),
    ).toBe(false);
  });
});
