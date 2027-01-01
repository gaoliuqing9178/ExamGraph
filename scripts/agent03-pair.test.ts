import { describe, expect, it } from 'vitest';

import {
  buildEvaluationGraph,
  pairNodes,
  spanOverlapRatio,
  titleJaccard,
  titleTokens,
  type PairNode,
} from './agent03-pair.js';

function node(id: string, title: string, from: number, to: number, docId = 'd1'): PairNode {
  return { id, title, pageSpan: { docId, from, to } };
}

describe('AGENT-03 AC2 页幅+标题贪心配对', () => {
  it('标题归一化词元忽略大小写/标点/单字符，Jaccard 对称且空集合为 0', () => {
    expect([...titleTokens('  The Routing-Table, a IP! ')]).toEqual(['the', 'routing', 'table', 'ip']);
    expect([...titleTokens('路由 表')]).toEqual(['路由']);
    expect([...titleTokens('表 A')]).toEqual([]);
    expect(titleJaccard('Routing Table', 'routing table')).toBe(1);
    expect(titleJaccard('Routing Table', 'Routing Protocols')).toBeCloseTo(1 / 3, 10);
    expect(titleJaccard('A', 'B')).toBe(0);
  });

  it('页幅重叠要求同 docId 且按闭区间页数除以较短页幅', () => {
    expect(spanOverlapRatio(node('p', 'x', 1, 4).pageSpan, node('g', 'x', 3, 6).pageSpan)).toBeCloseTo(
      2 / 4,
      10,
    );
    expect(spanOverlapRatio(node('p', 'x', 1, 4).pageSpan, node('g', 'x', 4, 6).pageSpan)).toBeCloseTo(
      1 / 3,
      10,
    );
    expect(spanOverlapRatio(node('p', 'x', 1, 2).pageSpan, node('g', 'x', 3, 4).pageSpan)).toBe(0);
    expect(
      spanOverlapRatio(node('p', 'x', 1, 4, 'd1').pageSpan, node('g', 'x', 1, 4, 'd2').pageSpan),
    ).toBe(0);
  });

  it('贪心按综合分一对一配对，平局按 Jaccard/重叠度/id 稳定排序', () => {
    const gold = [node('g1', 'Routing Basics', 1, 4), node('g2', 'Subnet Mask', 5, 8)];
    const predicted = [
      node('p1', 'Routing Basics', 1, 4),
      node('p2', 'Routing Basics', 1, 4),
      node('p3', 'Subnet Mask', 5, 8),
    ];
    const result = pairNodes(predicted, gold);
    expect(result.pairs.map((pair) => [pair.predictedId, pair.goldId])).toEqual([
      ['p1', 'g1'],
      ['p3', 'g2'],
    ]);
    expect(result.unmatchedPredicted.map((entry) => entry.id)).toEqual(['p2']);
    expect(result.unmatchedGold).toEqual([]);
    expect(result.metrics).toMatchObject({ tp: 2, fp: 1, fn: 0 });
    expect(result.metrics.precision).toBeCloseTo(2 / 3, 10);
    expect(result.metrics.recall).toBe(1);
  });

  it('不跨 docId 配对，且高重叠低标题相似度仍可按规则配对', () => {
    const gold = [node('g1', 'Internetwork heterogeneity', 6, 7, 'd1')];
    const predicted = [
      node('p-other', 'Internetwork heterogeneity', 6, 7, 'd2'),
      node('p-same', 'Course Overview', 1, 2, 'd1'),
      node('p-same2', 'Course Overview', 2, 2, 'd1'),
      node('p-low', 'Modernization', 6, 7, 'd1'),
    ];
    const result = pairNodes(predicted, gold);
    expect(result.pairs).toHaveLength(1);
    const pair = result.pairs[0]!;
    expect(pair.predictedId).toBe('p-low');
    expect(pair.goldId).toBe('g1');
    expect(pair.titleJaccard).toBe(0);
    expect(pair.overlapRatio).toBe(1);
    expect(pair.score).toBe(0.5);
    expect(result.unmatchedPredicted.map((entry) => entry.id)).toEqual(['p-other', 'p-same', 'p-same2']);
    expect(result.unmatchedGold).toEqual([]);
  });

  it('评估图把配对节点改为金标 id，未配对节点加隔离前缀避免 eval 标题误配', () => {
    const gold = [node('g1', 'Routing Basics', 1, 4), node('g2', 'Unmatched Gold', 9, 10)];
    const predicted = [node('p1', 'Routing Basics', 1, 4), node('p2', 'Unmatched Gold', 20, 21)];
    const pairing = pairNodes(predicted, gold);
    const graph = {
      nodes: [
        { id: 'p1', title: 'Routing Basics', pageSpan: predicted[0]!.pageSpan },
        { id: 'p2', title: 'Unmatched Gold', pageSpan: predicted[1]!.pageSpan },
      ],
    };
    const evaluation = buildEvaluationGraph(graph, pairing);
    expect(evaluation.graph.nodes[0]).toMatchObject({ id: 'g1', title: 'Routing Basics' });
    expect(evaluation.graph.nodes[1]!.id).not.toBe('g2');
    expect(String(evaluation.graph.nodes[1]!.title)).not.toBe('Unmatched Gold');
    expect(evaluation.pairedIdsByOriginal.get('p1')).toBe('g1');
  });
});
