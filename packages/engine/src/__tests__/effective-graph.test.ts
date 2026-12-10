/**
 * ENGINE-01 —— 有效图合成、约束边筛选、编辑期无环试算与哈希缓存。
 */
import type {
  CourseGraph,
  KnowledgeEdge,
  KnowledgeNode,
  UserEdits,
} from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  buildEffectiveGraph,
  createEffectiveGraphCache,
  previewUserEdits,
} from '../effective-graph.js';

function makeNode(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `节点 ${id}`,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

interface EdgeOptions {
  type?: KnowledgeEdge['type'];
  confidence?: number;
  origin?: KnowledgeEdge['origin'];
  why?: string;
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  options: EdgeOptions = {},
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type: options.type ?? 'hard',
    confidence: options.confidence ?? 0.9,
    why: options.why ?? `why-${id}`,
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    origin: options.origin ?? 'llm',
  };
}

function makeGraph(nodeIds: readonly string[], edges: readonly KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'c1',
    name: '测试课程',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: nodeIds.map(makeNode),
    edges: [...edges],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    },
  };
}

function makeEdits(partial: Partial<UserEdits> = {}): UserEdits {
  return {
    edges: {},
    addedEdges: [],
    nodes: {},
    forcedInclude: [],
    diagramOverride: {},
    ...partial,
  };
}

/** 三节点链 A→B→C，全部 hard/高置信 */
function chainGraph(): CourseGraph {
  return makeGraph(
    ['A', 'B', 'C'],
    [makeEdge('e1', 'A', 'B'), makeEdge('e2', 'B', 'C')],
  );
}

describe('约束边筛选（§4.3）', () => {
  it('related 永不参与约束', () => {
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B', { type: 'related' })]);
    const built = buildEffectiveGraph(g, makeEdits(), { softMode: 'promote' });
    expect(built.constraintEdges).toHaveLength(0);
    expect(built.edges[0]?.constraint).toBe(false);
  });

  it('hard 边默认参与约束', () => {
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B')]);
    const built = buildEffectiveGraph(g, makeEdits(), { softMode: 'discount' });
    expect(built.constraintEdges.map((edge) => edge.id)).toStrictEqual(['e1']);
  });

  it('置信度 < 0.5 且未确认的边不参与约束', () => {
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B', { confidence: 0.49 })]);
    const built = buildEffectiveGraph(g, makeEdits(), { softMode: 'promote' });
    expect(built.edges).toHaveLength(1);
    expect(built.constraintEdges).toHaveLength(0);
  });

  it('低置信边经 confirm 后参与约束', () => {
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B', { confidence: 0.3 })]);
    const built = buildEffectiveGraph(
      g,
      makeEdits({ edges: { e1: { action: 'confirm' } } }),
      { softMode: 'discount' },
    );
    expect(built.constraintEdges.map((edge) => edge.id)).toStrictEqual(['e1']);
    expect(built.edges[0]?.confirmed).toBe(true);
    // 不伪造置信度，只记录用户确认
    expect(built.edges[0]?.confidence).toBe(0.3);
  });

  it('soft 边仅在 promote 模式参与约束', () => {
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B', { type: 'soft' })]);
    expect(
      buildEffectiveGraph(g, makeEdits(), { softMode: 'discount' }).constraintEdges,
    ).toHaveLength(0);
    expect(
      buildEffectiveGraph(g, makeEdits(), { softMode: 'promote' }).constraintEdges,
    ).toHaveLength(1);
  });

  it('promote 模式下低置信 soft 边仍需确认才参与', () => {
    const g = makeGraph(['A', 'B'], [
      makeEdge('e1', 'A', 'B', { type: 'soft', confidence: 0.2 }),
    ]);
    expect(
      buildEffectiveGraph(g, makeEdits(), { softMode: 'promote' }).constraintEdges,
    ).toHaveLength(0);
    expect(
      buildEffectiveGraph(g, makeEdits({ edges: { e1: { action: 'confirm' } } }), {
        softMode: 'promote',
      }).constraintEdges,
    ).toHaveLength(1);
  });

  it('用户新增边视为已确认', () => {
    const g = makeGraph(['A', 'B'], []);
    const built = buildEffectiveGraph(
      g,
      makeEdits({
        addedEdges: [makeEdge('u1', 'A', 'B', { confidence: 0.1, origin: 'user' })],
      }),
      { softMode: 'discount' },
    );
    expect(built.constraintEdges.map((edge) => edge.id)).toStrictEqual(['u1']);
  });
});

describe('UserEdits 五种编辑', () => {
  it('delete 移除边', () => {
    const g = chainGraph();
    const built = buildEffectiveGraph(g, makeEdits({ edges: { e1: { action: 'delete' } } }), {
      softMode: 'discount',
    });
    expect(built.edges.map((edge) => edge.id)).toStrictEqual(['e2']);
  });

  it('reverse 交换首尾且保留 confidence / why / evidence', () => {
    const original = makeEdge('e1', 'A', 'B', { confidence: 0.42, why: '教材页 3' });
    const g = makeGraph(['A', 'B'], [original]);
    const built = buildEffectiveGraph(g, makeEdits({ edges: { e1: { action: 'reverse' } } }), {
      softMode: 'discount',
    });
    const reversed = built.edges[0];
    expect(reversed?.id).toBe('e1');
    expect(reversed?.source).toBe('B');
    expect(reversed?.target).toBe('A');
    expect(reversed?.confidence).toBe(0.42);
    expect(reversed?.why).toBe('教材页 3');
    expect(reversed?.evidence).toStrictEqual(original.evidence);
  });

  it('setType 只改类型，其余字段保持不变', () => {
    const original = makeEdge('e1', 'A', 'B', { confidence: 0.9, why: 'w' });
    const g = makeGraph(['A', 'B'], [original]);
    const built = buildEffectiveGraph(
      g,
      makeEdits({ edges: { e1: { action: 'setType', type: 'related' } } }),
      { softMode: 'promote' },
    );
    expect(built.edges[0]?.type).toBe('related');
    expect(built.edges[0]?.source).toBe('A');
    expect(built.edges[0]?.target).toBe('B');
    expect(built.edges[0]?.confidence).toBe(0.9);
    expect(built.edges[0]?.why).toBe('w');
    expect(built.constraintEdges).toHaveLength(0);
  });

  it('addedEdges 追加新边，同 id 时以用户版本覆盖', () => {
    const g = chainGraph();
    const built = buildEffectiveGraph(
      g,
      makeEdits({
        addedEdges: [
          makeEdge('e2', 'C', 'B', { origin: 'user', why: '用户改向' }),
          makeEdge('e9', 'C', 'A', { origin: 'user', type: 'soft' }),
        ],
      }),
      { softMode: 'promote' },
    );
    expect(built.edges.map((edge) => edge.id)).toStrictEqual(['e1', 'e2', 'e9']);
    const overridden = built.edges.find((edge) => edge.id === 'e2');
    expect(overridden?.source).toBe('C');
    expect(overridden?.target).toBe('B');
    expect(overridden?.why).toBe('用户改向');
  });

  it('引用不存在边的编辑被忽略且不抛错', () => {
    const g = chainGraph();
    const built = buildEffectiveGraph(
      g,
      makeEdits({ edges: { missing: { action: 'delete' } } }),
      { softMode: 'discount' },
    );
    expect(built.edges.map((edge) => edge.id)).toStrictEqual(['e1', 'e2']);
  });
});

describe('AC1 序列化往返后仍可回放', () => {
  it('五种编辑经 JSON + Zod 往返后结果一致，且原图未被修改', () => {
    const g = makeGraph(
      ['A', 'B', 'C', 'D'],
      [
        makeEdge('e1', 'A', 'B', { confidence: 0.3 }),
        makeEdge('e2', 'B', 'C'),
        makeEdge('e3', 'C', 'D', { confidence: 0.5 }),
        makeEdge('e4', 'A', 'D', { type: 'related' }),
      ],
    );
    const edits = makeEdits({
      edges: {
        e1: { action: 'confirm' },
        e2: { action: 'reverse' },
        e3: { action: 'setType', type: 'soft' },
        e4: { action: 'delete' },
      },
      addedEdges: [makeEdge('u1', 'D', 'A', { origin: 'user', type: 'soft' })],
    });

    const graphSnapshot = JSON.stringify(g);
    const editsSnapshot = JSON.stringify(edits);

    const payload = JSON.parse(
      JSON.stringify({ graph: g, edits }),
    ) as { graph: CourseGraph; edits: UserEdits };
    const parsedGraph = CourseGraphSchema.parse(payload.graph);
    const parsedEdits = UserEditsSchema.parse(payload.edits);

    const built = buildEffectiveGraph(parsedGraph, parsedEdits, { softMode: 'promote' });

    expect(built.edges.map((edge) => edge.id)).toStrictEqual(['e1', 'e2', 'e3', 'u1']);
    expect(built.edges.find((edge) => edge.id === 'e2')).toMatchObject({
      source: 'C',
      target: 'B',
    });
    expect(built.edges.find((edge) => edge.id === 'e3')?.type).toBe('soft');
    expect(built.edges.find((edge) => edge.id === 'u1')?.confirmed).toBe(true);
    expect(built.constraintEdges.map((edge) => edge.id).sort()).toStrictEqual([
      'e1',
      'e2',
      'e3',
      'u1',
    ]);

    expect(JSON.stringify(g)).toBe(graphSnapshot);
    expect(JSON.stringify(edits)).toBe(editsSnapshot);
  });
});

describe('AC2 成环编辑被拒绝并返回完整闭合路径', () => {
  it('新增 C→A 在 A→B→C 上成环，拒绝且不改动原图', () => {
    const g = chainGraph();
    const edits = makeEdits({
      addedEdges: [makeEdge('u1', 'C', 'A', { origin: 'user' })],
    });
    const snapshot = JSON.stringify({ g, edits });

    const result = previewUserEdits(g, edits, { softMode: 'discount' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    const path = result.cycle;
    expect(path[0]).toBe(path[path.length - 1]);
    expect(path).toHaveLength(4);
    expect(new Set(path)).toStrictEqual(new Set(['A', 'B', 'C']));
    for (let i = 0; i < path.length - 1; i += 1) {
      expect(
        g.edges.some((edge) => edge.source === path[i] && edge.target === path[i + 1]) ||
          edits.addedEdges.some(
            (edge) => edge.source === path[i] && edge.target === path[i + 1],
          ),
      ).toBe(true);
    }
    expect(JSON.stringify({ g, edits })).toBe(snapshot);
  });

  it('低置信边确认后成环被拒绝；未确认时不参与约束因而不成环', () => {
    const g = makeGraph(
      ['A', 'B'],
      [
        makeEdge('e1', 'A', 'B'),
        makeEdge('e2', 'B', 'A', { confidence: 0.3 }),
      ],
    );

    expect(previewUserEdits(g, makeEdits(), { softMode: 'discount' }).ok).toBe(true);

    const result = previewUserEdits(
      g,
      makeEdits({ edges: { e2: { action: 'confirm' } } }),
      { softMode: 'discount' },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.cycle).toStrictEqual(['A', 'B', 'A']);
    }
  });

  it('不参与约束的 soft 边在 discount 模式下不触发成环', () => {
    const g = chainGraph();
    const edits = makeEdits({
      addedEdges: [makeEdge('u1', 'C', 'A', { origin: 'user', type: 'soft' })],
    });
    expect(previewUserEdits(g, edits, { softMode: 'discount' }).ok).toBe(true);
    expect(previewUserEdits(g, edits, { softMode: 'promote' }).ok).toBe(false);
  });

  it('无环编辑通过试算并返回有效图', () => {
    const result = previewUserEdits(chainGraph(), makeEdits(), { softMode: 'discount' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.graph.constraintEdges).toHaveLength(2);
    }
  });
});

describe('AC4 有效图哈希缓存', () => {
  it('同一输入重复调用返回同一对象与同一哈希', () => {
    const cache = createEffectiveGraphCache();
    const g = chainGraph();
    const first = cache.get(g, makeEdits(), { softMode: 'discount' });
    const second = cache.get(g, makeEdits(), { softMode: 'discount' });
    expect(second).toBe(first);
    expect(second.hash).toBe(first.hash);
    expect(cache.size).toBe(1);
  });

  it('softMode 变化产生不同哈希与不同约束图', () => {
    const cache = createEffectiveGraphCache();
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B', { type: 'soft' })]);
    const discount = cache.get(g, makeEdits(), { softMode: 'discount' });
    const promote = cache.get(g, makeEdits(), { softMode: 'promote' });
    expect(promote.hash).not.toBe(discount.hash);
    expect(discount.constraintEdges).toHaveLength(0);
    expect(promote.constraintEdges).toHaveLength(1);
  });

  it('确认低置信边改变约束集合后不会复用旧结果', () => {
    const cache = createEffectiveGraphCache();
    const g = makeGraph(['A', 'B'], [makeEdge('e1', 'A', 'B', { confidence: 0.3 })]);
    const before = cache.get(g, makeEdits(), { softMode: 'discount' });
    const after = cache.get(g, makeEdits({ edges: { e1: { action: 'confirm' } } }), {
      softMode: 'discount',
    });
    expect(before.constraintEdges).toHaveLength(0);
    expect(after.constraintEdges).toHaveLength(1);
    expect(after.hash).not.toBe(before.hash);
  });

  it('节点集合变化改变哈希', () => {
    const cache = createEffectiveGraphCache();
    const g1 = chainGraph();
    const g2 = makeGraph(
      ['A', 'B', 'C', 'D'],
      [makeEdge('e1', 'A', 'B'), makeEdge('e2', 'B', 'C')],
    );
    expect(cache.get(g1, makeEdits(), { softMode: 'discount' }).hash).not.toBe(
      cache.get(g2, makeEdits(), { softMode: 'discount' }).hash,
    );
  });

  it('边排列顺序不影响哈希（同输入的确定性）', () => {
    const g1 = chainGraph();
    const g2 = makeGraph(
      ['C', 'B', 'A'],
      [makeEdge('e2', 'B', 'C'), makeEdge('e1', 'A', 'B')],
    );
    expect(buildEffectiveGraph(g1, makeEdits(), { softMode: 'discount' }).hash).toBe(
      buildEffectiveGraph(g2, makeEdits(), { softMode: 'discount' }).hash,
    );
  });

  it('缓存按上限淘汰最旧条目并可清空', () => {
    const cache = createEffectiveGraphCache(1);
    const g = chainGraph();
    cache.get(g, makeEdits(), { softMode: 'discount' });
    cache.get(g, makeEdits(), { softMode: 'promote' });
    expect(cache.size).toBe(1);
    cache.clear();
    expect(cache.size).toBe(0);
  });
});
