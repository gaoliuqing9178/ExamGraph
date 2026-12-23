import { describe, expect, it } from 'vitest';
import type { CourseGraph, DependencyType, KnowledgeEdge } from '@examgraph/schema';

import { emptyCourseGraph } from '../../testing/fake-api.js';
import {
  buildChapterAggregates,
  computeHighlight,
  fallbackLayout,
  masteryBand,
  masteryOf,
  nodeVisualSize,
  topologicalOrder,
} from './Aggregate.js';

function node(id: string, chapterId: string, weight: number, title = id) {
  return {
    id,
    chapterId,
    title,
    summary: '',
    nodeType: 'concept' as const,
    difficulty: 1 as const,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: weight,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(id: string, source: string, target: string, type: DependencyType): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type,
    confidence: 0.8,
    why: '',
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    origin: 'llm',
  };
}

function graph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  return {
    ...base,
    chapters: [
      { id: 'ch1', title: '第一章', order: 0 },
      { id: 'ch2', title: '第二章', order: 1 },
    ],
    nodes: [
      node('a', 'ch1', 40, 'A'),
      node('b', 'ch1', 60, 'B'),
      node('c', 'ch2', 50, 'C'),
      node('d', 'ch2', 50, 'D'),
      node('e', 'ch2', 50, 'E'),
      node('f', 'ch2', 50, 'F'),
    ],
    edges: [
      edge('e1', 'b', 'a', 'hard'),
      edge('e2', 'a', 'c', 'hard'),
      edge('e3', 'b', 'c', 'soft'),
      edge('e4', 'a', 'd', 'related'),
      edge('e5', 'c', 'e', 'hard'),
      edge('e6', 'e', 'f', 'hard'),
    ],
  };
}

describe('WEB-10 依赖画布聚合与高亮', () => {
  it('章级聚合 W_C、P_C 与跨章硬依赖计数', () => {
    const model = buildChapterAggregates(graph(), {
      a: { p: 0.9 },
      b: { p: 0.3 },
      c: { p: 0.8 },
      d: { p: 0.4 },
      e: { p: 0.5 },
      f: { p: 0.6 },
    });
    expect(model.chapters).toHaveLength(2);
    const ch1 = model.chapters[0];
    const ch2 = model.chapters[1];
    expect(ch1?.chapterId).toBe('ch1');
    expect(ch1?.weight).toBe(100);
    expect(ch1?.mastery).toBeCloseTo(0.4 * 0.9 + 0.6 * 0.3, 10);
    expect(ch2?.weight).toBe(200);
    expect(ch2?.mastery).toBeCloseTo(0.575, 10);
    expect(model.edges).toEqual([
      { id: 'chapter-edge:ch1->ch2', sourceChapterId: 'ch1', targetChapterId: 'ch2', count: 1 },
    ]);
  });

  it('点击节点高亮：上游传递先修链 + 下游直接解锁，related 不参与', () => {
    const result = computeHighlight(graph(), 'c');
    expect(result.selected).toBe('c');
    expect(result.upstream).toEqual(['a', 'b']);
    expect(result.downstream).toEqual(['e']);
    expect(result.highlighted).toEqual(['a', 'b', 'c', 'e']);
    expect(new Set(result.highlighted)).toEqual(new Set(['a', 'b', 'c', 'e']));
    expect(result.highlighted).not.toContain('f');
    expect(result.highlighted).not.toContain('d');
    expect(result.edges).toEqual(['e1', 'e2', 'e3', 'e5']);

    const direct = computeHighlight(graph(), 'b');
    expect(direct.upstream).toEqual([]);
    expect(direct.downstream).toEqual(['a', 'c']);
    expect(new Set(direct.highlighted)).toEqual(new Set(['a', 'b', 'c']));
    expect(direct.highlighted).not.toContain('e');
    expect(direct.highlighted).not.toContain('f');

    expect(computeHighlight(graph(), null).highlighted).toEqual([]);
    expect(computeHighlight(graph(), 'missing').selected).toBeNull();
  });

  it('拓扑序稳定且覆盖全部节点', () => {
    const order = topologicalOrder(graph());
    expect(new Set(order)).toEqual(new Set(['a', 'b', 'c', 'd', 'e', 'f']));
    expect(order.indexOf('a')).toBeLessThan(order.indexOf('c'));
    expect(order.indexOf('c')).toBeLessThan(order.indexOf('e'));
    expect(order.indexOf('e')).toBeLessThan(order.indexOf('f'));
  });

  it('兜底布局按最长路径分列且坐标有限，掌握度默认值与分档正确', () => {
    const positions = fallbackLayout(
      [
        { id: 'a', width: 200, height: 80 },
        { id: 'b', width: 200, height: 80 },
        { id: 'c', width: 200, height: 80 },
      ],
      [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
      ],
    );
    expect(positions.get('a')?.x).toBe(0);
    expect(positions.get('b')?.x).toBeGreaterThan(positions.get('a')?.x ?? 0);
    expect(positions.get('c')?.x).toBeGreaterThan(positions.get('b')?.x ?? 0);
    expect(Number.isFinite(positions.get('c')?.y ?? Number.NaN)).toBe(true);
    expect(masteryOf({}, 'none')).toBe(0.15);
    expect(masteryOf({ a: { p: 0.42 } }, 'a')).toBe(0.42);
    expect(masteryBand(0.2)).toBe('red');
    expect(masteryBand(0.5)).toBe('yellow');
    expect(masteryBand(0.8)).toBe('green');
  });

  it('节点卡片尺寸预留顶部徽章、标题与元信息高度，避免标题被 flex 裁切（GATE-02 AC4 P1）', () => {
    const low = nodeVisualSize(node('n1', 'ch1', 0, 'Short title'));
    const high = nodeVisualSize(node('n2', 'ch1', 100, 'Long title'));
    expect(low.height).toBeGreaterThanOrEqual(88);
    expect(high.height).toBeGreaterThanOrEqual(112);
  });
});
