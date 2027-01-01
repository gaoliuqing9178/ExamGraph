import type { DocBlock, DocPage, Evidence, KnowledgeEdge } from '@examgraph/schema';
import { topologicalOrder } from '@examgraph/engine';
import { describe, expect, it } from 'vitest';

import {
  S5_CYCLE_DOWNGRADE_SUFFIX,
  S5_FALLBACK_CONFIDENCE_FACTOR,
  S5_PAGE_IOU_THRESHOLD,
  S5_TITLE_MAX_EDIT_DISTANCE,
  S5_TITLE_MIN_SIMILARITY,
  levenshteinDistance,
  pageSpanIoU,
  validateGraph,
  type S5Input,
  type S5Node,
} from '../index.js';

function textBlock(id: string, text: string, order = 0, role: 'title' | 'body' = 'body'): DocBlock {
  return { id, kind: 'text', role, order, text };
}

function makePage(docId: string, pageNo: number, blocks: DocBlock[]): DocPage {
  return {
    docId,
    page: pageNo,
    kind: 'pptx',
    width: 1280,
    height: 720,
    hasTextLayer: true,
    blocks,
  };
}

function pageWithBlock(docId: string, pageNo: number, blockId = `b${pageNo}`): DocPage {
  return makePage(docId, pageNo, [textBlock(blockId, `第 ${pageNo} 页正文内容`)]);
}

function weight(confidence: number) {
  return {
    value: 50,
    confidence,
    shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
  };
}

function makeNode(overrides: Partial<S5Node> & { id: string }): S5Node {
  const pageSpan = overrides.pageSpan ?? { docId: 'd1', from: 1, to: 1 };
  return {
    chapterId: 'ch1',
    title: `知识点 ${overrides.id}`,
    summary: '节点摘要',
    nodeType: 'concept',
    difficulty: 2,
    terms: [],
    evidence: [{ docId: pageSpan.docId, page: pageSpan.from, blocks: [`b${pageSpan.from}`] }],
    ...overrides,
    pageSpan,
  };
}

function makeEdge(
  overrides: Partial<KnowledgeEdge> & Pick<KnowledgeEdge, 'id' | 'source' | 'target'>,
): KnowledgeEdge {
  return {
    type: 'hard',
    confidence: 0.8,
    why: '先修关系说明',
    evidence: [],
    origin: 'llm',
    ...overrides,
  };
}

function graphPages(count: number, docId = 'd1'): DocPage[] {
  return Array.from({ length: count }, (_, index) => pageWithBlock(docId, index + 1));
}

const DISTINCT_TITLES = [
  '子网划分与地址聚合',
  '路由协议与转发机制',
  '传输层拥塞控制算法',
  '域名系统与资源记录',
  '网络安全与访问控制',
  '操作系统进程调度',
  '数据库事务隔离级别',
  '编译原理语法分析',
  '离散数学图论基础',
  '概率论随机变量',
];

function chainNodes(count: number, prefix = 'n'): S5Node[] {
  return Array.from({ length: count }, (_, index) =>
    makeNode({
      id: `${prefix}${index + 1}`,
      title: DISTINCT_TITLES[index] ?? `独立主题 ${index + 1}`,
      pageSpan: { docId: 'd1', from: index + 1, to: index + 1 },
      evidence: [{ docId: 'd1', page: index + 1, blocks: [`b${index + 1}`] }],
    }),
  );
}

function hardSoftRelated(edges: readonly KnowledgeEdge[]) {
  return edges.filter((edge) => edge.type === 'hard' || edge.type === 'soft');
}

describe('AGENT-05 S5 近重复/页码工具', () => {
  it('编辑距离按字符计算，页码 IoU 仅在同文档有效', () => {
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
    expect(levenshteinDistance('路由', '路由')).toBe(0);
    expect(levenshteinDistance('路由基础', '路由基础知识')).toBe(2);
    expect(
      pageSpanIoU(
        { docId: 'd1', from: 1, to: 5 },
        { docId: 'd1', from: 2, to: 5 },
      ),
    ).toBeCloseTo(0.8, 12);
    expect(
      pageSpanIoU(
        { docId: 'd1', from: 1, to: 10 },
        { docId: 'd1', from: 1, to: 7 },
      ),
    ).toBeCloseTo(0.7, 12);
    expect(
      pageSpanIoU(
        { docId: 'd1', from: 1, to: 5 },
        { docId: 'd2', from: 1, to: 5 },
      ),
    ).toBe(0);
    expect(S5_TITLE_MAX_EDIT_DISTANCE).toBe(2);
    expect(S5_PAGE_IOU_THRESHOLD).toBe(0.7);
    expect(S5_TITLE_MIN_SIMILARITY).toBeGreaterThan(0);
    expect(S5_FALLBACK_CONFIDENCE_FACTOR).toBeLessThan(1);
  });
});

describe('AGENT-05 AC1 hard∪soft 必须为 DAG，related 边可保留', () => {
  it('20 组含人造环与 related 边的样本剪环后均为 DAG，全部节点保留，related 可按原 ID 回查', () => {
    for (let sample = 0; sample < 20; sample += 1) {
      const nodeCount = 4 + (sample % 3);
      const pages = graphPages(nodeCount);
      const nodes = chainNodes(nodeCount, `s${sample}n`);
      const edges: KnowledgeEdge[] = [];
      for (let index = 0; index < nodeCount; index += 1) {
        const source = `s${sample}n${index + 1}`;
        const target = `s${sample}n${((index + 1) % nodeCount) + 1}`;
        edges.push(
          makeEdge({
            id: `e-s${sample}-ring-${index}`,
            source,
            target,
            type: index === nodeCount - 1 ? 'soft' : 'hard',
            confidence: 0.9 - index * 0.01,
            why: `第 ${sample} 组环形依赖 ${index}`,
          }),
        );
      }
      const relatedId = `e-s${sample}-related`;
      edges.push(
        makeEdge({
          id: relatedId,
          source: `s${sample}n1`,
          target: `s${sample}n3`,
          type: 'related',
          confidence: 0.55,
          why: '仅展示的相关关系',
        }),
      );

      const result = validateGraph({ nodes, edges, pages });
      const resultIds = result.nodes.map((node) => node.id).sort();
      const inputIds = nodes.map((node) => node.id).sort();
      expect(resultIds, `sample ${sample}`).toEqual(inputIds);
      expect(result.mergeGroups, `sample ${sample}`).toEqual([]);
      expect(result.pendingNodes, `sample ${sample}`).toEqual([]);

      const constraints = hardSoftRelated(result.edges);
      expect(constraints.every((edge) => edge.type === 'hard' || edge.type === 'soft')).toBe(true);
      const topo = topologicalOrder(resultIds, constraints);
      expect(topo.remaining, `sample ${sample} remaining`).toEqual([]);

      const related = result.edges.find((edge) => edge.id === relatedId);
      expect(related, `sample ${sample} related`).toBeDefined();
      expect(related?.type).toBe('related');
      expect(related?.why).toBe('仅展示的相关关系');

      expect(result.stats.cycleEdgesDowngraded, `sample ${sample} cuts`).toBeGreaterThan(0);
      expect(
        result.warnings.some((warning) => warning.includes('循环')),
        `sample ${sample} warning`,
      ).toBe(true);
      for (const cut of result.cycleCuts) {
        const downgraded = result.edges.find((edge) => edge.id === cut.edgeId);
        expect(downgraded?.type).toBe('related');
        expect(downgraded?.why.endsWith(S5_CYCLE_DOWNGRADE_SUFFIX)).toBe(true);
      }
      expect(result.edges.filter((edge) => edge.type === 'related')).toHaveLength(
        1 + result.stats.cycleEdgesDowngraded,
      );
    }
  });
});

describe('AGENT-05 AC2 剪边顺序 soft 先于 hard，及跨章逆页码决胜', () => {
  it('soft 与 hard 同处 SCC 时剪 soft 边，即使 soft 置信度更高', () => {
    const pages = graphPages(3);
    const nodes = chainNodes(3);
    const edges = [
      makeEdge({ id: 'e-hard-1', source: 'n1', target: 'n2', type: 'hard', confidence: 0.8 }),
      makeEdge({ id: 'e-hard-2', source: 'n2', target: 'n3', type: 'hard', confidence: 0.8 }),
      makeEdge({ id: 'e-soft', source: 'n3', target: 'n1', type: 'soft', confidence: 0.99 }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.cycleCuts.map((cut) => cut.edgeId)).toEqual(['e-soft']);
    const soft = result.edges.find((edge) => edge.id === 'e-soft');
    expect(soft?.type).toBe('related');
    expect(soft?.why).toBe(`先修关系说明${S5_CYCLE_DOWNGRADE_SUFFIX}`);
    expect(result.edges.find((edge) => edge.id === 'e-hard-1')?.type).toBe('hard');
    expect(result.edges.find((edge) => edge.id === 'e-hard-2')?.type).toBe('hard');
  });

  it('同为 hard 且置信度相同时优先剪跨章且逆页码顺序的边', () => {
    const pages = graphPages(2);
    const nodes = [
      makeNode({
        id: 'n1',
        chapterId: 'ch1',
        title: 'Chapter one concept alpha',
        pageSpan: { docId: 'd1', from: 1, to: 1 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'n2',
        chapterId: 'ch2',
        title: 'Chapter two concept omega',
        pageSpan: { docId: 'd1', from: 2, to: 2 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
      }),
    ];
    const edges = [
      makeEdge({ id: 'a-forward', source: 'n1', target: 'n2', type: 'hard', confidence: 0.8 }),
      makeEdge({ id: 'z-backward', source: 'n2', target: 'n1', type: 'hard', confidence: 0.8 }),
    ];
    const result = validateGraph({
      nodes,
      edges,
      pages,
      chapters: [
        { id: 'ch1', order: 0, title: '第一章' },
        { id: 'ch2', order: 1, title: '第二章' },
      ],
    });
    expect(result.cycleCuts.map((cut) => cut.edgeId)).toEqual(['z-backward']);
    expect(result.cycleCuts[0]?.crossChapterBackward).toBe(true);
    expect(result.edges.find((edge) => edge.id === 'z-backward')?.type).toBe('related');
    expect(result.edges.find((edge) => edge.id === 'a-forward')?.type).toBe('hard');
  });

  it('同类型 hard 优先剪最低置信度边', () => {
    const pages = graphPages(3);
    const nodes = chainNodes(3);
    const edges = [
      makeEdge({ id: 'e-a', source: 'n1', target: 'n2', type: 'hard', confidence: 0.95 }),
      makeEdge({ id: 'e-b', source: 'n2', target: 'n3', type: 'hard', confidence: 0.55 }),
      makeEdge({ id: 'e-c', source: 'n3', target: 'n1', type: 'hard', confidence: 0.85 }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.cycleCuts.map((cut) => cut.edgeId)).toEqual(['e-b']);
  });
});

describe('AGENT-05 AC3 剪边降级为 related 且追加说明', () => {
  it('剪边未丢失，related 增量等于剪边数，why 追加固定文案，其他字段保留', () => {
    const pages = graphPages(3);
    const nodes = chainNodes(3);
    const originalWhy = 'n3 依赖 n1 的说明';
    const evidence: Evidence[] = [{ docId: 'd1', page: 3, blocks: ['b3'] }];
    const edges = [
      makeEdge({ id: 'e-12', source: 'n1', target: 'n2', type: 'hard', confidence: 0.9 }),
      makeEdge({ id: 'e-23', source: 'n2', target: 'n3', type: 'hard', confidence: 0.9 }),
      makeEdge({
        id: 'e-31',
        source: 'n3',
        target: 'n1',
        type: 'hard',
        confidence: 0.6,
        why: originalWhy,
        evidence,
      }),
      makeEdge({
        id: 'e-related',
        source: 'n2',
        target: 'n1',
        type: 'related',
        confidence: 0.4,
        why: '原有 related 边',
      }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.stats.cycleEdgesDowngraded).toBe(1);
    expect(result.edges.filter((edge) => edge.type === 'related')).toHaveLength(2);
    expect(result.edges.filter((edge) => edge.type === 'related').length - 1).toBe(
      result.stats.cycleEdgesDowngraded,
    );
    const downgraded = result.edges.find((edge) => edge.id === 'e-31');
    expect(downgraded).toEqual({
      id: 'e-31',
      source: 'n3',
      target: 'n1',
      type: 'related',
      confidence: 0.6,
      why: `${originalWhy}${S5_CYCLE_DOWNGRADE_SUFFIX}`,
      evidence,
      origin: 'llm',
    });
    const untouched = result.edges.find((edge) => edge.id === 'e-related');
    expect(untouched?.type).toBe('related');
    expect(untouched?.why).toBe('原有 related 边');
    expect(result.warnings.some((warning) => warning.includes('e-31'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('循环依赖'))).toBe(true);
  });
});

describe('AGENT-05 AC4 近重复节点合并的两个独立条件', () => {
  it('同章同标题但不重叠的节点合并，证据与页幅合并，保留先出现 ID', () => {
    const pages = [
      pageWithBlock('d1', 1, 'b1'),
      pageWithBlock('d1', 2, 'b2'),
      pageWithBlock('d1', 5, 'b5'),
      pageWithBlock('d1', 6, 'b6'),
    ];
    const nodes = [
      makeNode({
        id: 'dup-a',
        chapterId: 'ch1',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 1, to: 2 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'dup-b',
        chapterId: 'ch1',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 5, to: 6 },
        evidence: [{ docId: 'd1', page: 5, blocks: ['b5'] }],
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0]?.id).toBe('dup-a');
    expect(result.nodes[0]?.pageSpan).toEqual({ docId: 'd1', from: 1, to: 6 });
    expect(result.nodes[0]?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['b1'] },
      { docId: 'd1', page: 5, blocks: ['b5'] },
    ]);
    expect(result.mergeGroups).toEqual([
      {
        primaryId: 'dup-a',
        mergedIds: ['dup-b'],
        reasons: ['SAME_CHAPTER_SIMILAR_TITLE'],
      },
    ]);
    expect(result.stats.mergedGroupCount).toBe(1);
    expect(result.stats.mergedNodeCount).toBe(1);
  });

  it('不同标题但同文档页幅 IoU>0.7 的节点合并（即使跨章）', () => {
    const pages = Array.from({ length: 5 }, (_, index) => pageWithBlock('d1', index + 1));
    const nodes = [
      makeNode({
        id: 'g2-a',
        chapterId: 'ch1',
        title: '子网划分',
        pageSpan: { docId: 'd1', from: 1, to: 5 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'g2-b',
        chapterId: 'ch2',
        title: '完全不同的主题内容',
        pageSpan: { docId: 'd1', from: 2, to: 5 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(pageSpanIoU(nodes[0]!.pageSpan, nodes[1]!.pageSpan)).toBeGreaterThan(0.7);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0]?.id).toBe('g2-a');
    expect(result.mergeGroups).toEqual([
      { primaryId: 'g2-a', mergedIds: ['g2-b'], reasons: ['PAGE_SPAN_IOU'] },
    ]);
  });

  it('两项均不命中时两节点都保留；IoU 恰为 0.7 不合并', () => {
    const pages = Array.from({ length: 10 }, (_, index) => pageWithBlock('d1', index + 1));
    const nodes = [
      makeNode({
        id: 'keep-a',
        title: '路由协议',
        pageSpan: { docId: 'd1', from: 1, to: 3 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'keep-b',
        title: '交换技术',
        pageSpan: { docId: 'd1', from: 5, to: 7 },
        evidence: [{ docId: 'd1', page: 5, blocks: ['b5'] }],
      }),
    ];
    const keep = validateGraph({ nodes, edges: [], pages });
    expect(keep.nodes.map((node) => node.id)).toEqual(['keep-a', 'keep-b']);
    expect(keep.mergeGroups).toEqual([]);

    const boundaryNodes = [
      makeNode({
        id: 'iou-a',
        title: '路由协议',
        pageSpan: { docId: 'd1', from: 1, to: 10 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'iou-b',
        title: '交换技术',
        pageSpan: { docId: 'd1', from: 1, to: 7 },
        evidence: [{ docId: 'd1', page: 7, blocks: ['b7'] }],
      }),
    ];
    expect(pageSpanIoU(boundaryNodes[0]!.pageSpan, boundaryNodes[1]!.pageSpan)).toBeCloseTo(0.7, 12);
    const boundary = validateGraph({ nodes: boundaryNodes, edges: [], pages });
    expect(boundary.nodes.map((node) => node.id)).toEqual(['iou-a', 'iou-b']);
  });

  it('标题编辑距离门槛：近标题合并，短标题过度相似不误合并，跨章同标题不合并', () => {
    const pages = graphPages(5);
    const near = validateGraph({
      nodes: [
        makeNode({
          id: 'near-a',
          title: '网络层协议与转发',
          pageSpan: { docId: 'd1', from: 1, to: 1 },
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        }),
        makeNode({
          id: 'near-b',
          title: '网络层协议与转发表',
          pageSpan: { docId: 'd1', from: 4, to: 4 },
          evidence: [{ docId: 'd1', page: 4, blocks: ['b4'] }],
        }),
      ],
      edges: [],
      pages,
    });
    expect(levenshteinDistance('网络层协议与转发', '网络层协议与转发表')).toBe(1);
    expect(near.nodes).toHaveLength(1);

    const guarded = validateGraph({
      nodes: [
        makeNode({
          id: 'guard-a',
          title: '路由协议',
          pageSpan: { docId: 'd1', from: 1, to: 1 },
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        }),
        makeNode({
          id: 'guard-b',
          title: '交换协议',
          pageSpan: { docId: 'd1', from: 4, to: 4 },
          evidence: [{ docId: 'd1', page: 4, blocks: ['b4'] }],
        }),
      ],
      edges: [],
      pages,
    });
    expect(levenshteinDistance('路由协议', '交换协议')).toBe(2);
    expect(guarded.nodes).toHaveLength(2);

    const crossChapter = validateGraph({
      nodes: [
        makeNode({
          id: 'cc-a',
          chapterId: 'ch1',
          title: '同名知识点',
          pageSpan: { docId: 'd1', from: 1, to: 1 },
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        }),
        makeNode({
          id: 'cc-b',
          chapterId: 'ch2',
          title: '同名知识点',
          pageSpan: { docId: 'd1', from: 4, to: 4 },
          evidence: [{ docId: 'd1', page: 4, blocks: ['b4'] }],
        }),
      ],
      edges: [],
      pages,
    });
    expect(crossChapter.nodes).toHaveLength(2);
  });

  it('合并后重映射边端点，产生的自环与重边在清理阶段消除', () => {
    const pages = graphPages(3);
    const nodes = [
      makeNode({
        id: 'ma',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 1, to: 1 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'mb',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 2, to: 2 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
      }),
      makeNode({
        id: 'mc',
        title: '交换技术',
        pageSpan: { docId: 'd1', from: 3, to: 3 },
        evidence: [{ docId: 'd1', page: 3, blocks: ['b3'] }],
      }),
    ];
    const edges = [
      makeEdge({ id: 'e-ac', source: 'ma', target: 'mc', confidence: 0.7 }),
      makeEdge({ id: 'e-bc', source: 'mb', target: 'mc', confidence: 0.9 }),
      makeEdge({ id: 'e-ab', source: 'ma', target: 'mb', type: 'related', confidence: 0.6 }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.nodes.map((node) => node.id)).toEqual(['ma', 'mc']);
    expect(result.edges.map((edge) => edge.id)).toEqual(['e-bc']);
    expect(result.edges[0]?.source).toBe('ma');
    expect(result.stats.duplicateEdgesRemoved).toBe(1);
    expect(result.stats.selfLoopsRemoved).toBe(1);
  });
});

describe('AGENT-05 AC5 空页回退不产生虚假证据', () => {
  it('起始页无块但页幅内有支撑块：绑定正确块、降低 weight.confidence、告警', () => {
    const pages = [
      makePage('d1', 2, []),
      makePage('d1', 3, [textBlock('support', '第三页支撑原文')]),
      makePage('d1', 4, []),
    ];
    const nodes = [
      makeNode({
        id: 'n-fallback',
        title: '空页回退节点',
        pageSpan: { docId: 'd1', from: 2, to: 4 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['missing-block'] }],
        weight: weight(0.8),
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes).toHaveLength(1);
    const node = result.nodes[0]!;
    expect(node.evidence).toEqual([{ docId: 'd1', page: 3, blocks: ['support'] }]);
    expect(node.weight?.confidence).toBeCloseTo(0.8 * S5_FALLBACK_CONFIDENCE_FACTOR, 12);
    expect(node.weight?.confidence).toBeLessThan(0.8);
    expect(result.stats.fallbackNodeCount).toBe(1);
    expect(result.stats.fallbackNodeIds).toEqual(['n-fallback']);
    expect(result.confidenceAdjustments).toEqual([
      {
        nodeId: 'n-fallback',
        factor: S5_FALLBACK_CONFIDENCE_FACTOR,
        evidence: [{ docId: 'd1', page: 3, blocks: ['support'] }],
        weightConfidenceBefore: 0.8,
        weightConfidenceAfter: 0.64,
      },
    ]);
    expect(result.warnings.some((warning) => warning.includes('回退'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('降低'))).toBe(true);
    expect(result.pendingNodes).toEqual([]);
  });

  it('起始页有可佐证的首块时优先绑定 pageSpan.from 的首块并降低置信度', () => {
    const pages = [
      makePage('d1', 2, [
        textBlock('first', '起始页首块原文', 0, 'title'),
        textBlock('second', '起始页第二块原文', 1),
      ]),
      pageWithBlock('d1', 3, 'third'),
    ];
    const nodes = [
      makeNode({
        id: 'n-first',
        pageSpan: { docId: 'd1', from: 2, to: 3 },
        evidence: [{ docId: 'd1', page: 99, blocks: ['nope'] }],
        weight: weight(0.9),
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes[0]?.evidence).toEqual([
      { docId: 'd1', page: 2, blocks: ['first'] },
    ]);
    expect(result.nodes[0]?.weight?.confidence).toBeCloseTo(0.9 * 0.8, 12);
  });

  it('整个页幅无依据：节点标待补且不发布，关联边被丢弃，空文本块不算支撑', () => {
    const pages = [
      pageWithBlock('d1', 1, 'b1'),
      makePage('d1', 2, []),
      makePage('d1', 3, [textBlock('blank', '   ')]),
    ];
    const nodes = [
      makeNode({
        id: 'n-ok',
        title: '正常节点',
        pageSpan: { docId: 'd1', from: 1, to: 1 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      }),
      makeNode({
        id: 'n-noev',
        title: '无依据节点',
        pageSpan: { docId: 'd1', from: 2, to: 3 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['ghost'] }],
      }),
    ];
    const edges = [
      makeEdge({ id: 'e-pending', source: 'n-noev', target: 'n-ok', confidence: 0.8 }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.nodes.map((node) => node.id)).toEqual(['n-ok']);
    expect(result.pendingNodes).toHaveLength(1);
    expect(result.pendingNodes[0]).toMatchObject({
      id: 'n-noev',
      nodeId: 'n-noev',
      title: '无依据节点',
      chapterId: 'ch1',
      status: 'pending',
      reason: 'NO_EVIDENCE',
    });
    expect(result.pendingNodeIds).toEqual(['n-noev']);
    expect(result.edges).toEqual([]);
    expect(result.stats.pendingNodeCount).toBe(1);
    expect(result.stats.edgesDroppedForMissingEndpoint).toBe(1);
    expect(result.warnings.some((warning) => warning.includes('待补'))).toBe(true);
  });

  it('其他文档有同页同块 ID 时不借用证据，节点仍待补', () => {
    const pages = [
      makePage('d1', 2, []),
      makePage('d2', 2, [textBlock('sp1', '另一文档同页同块内容')]),
    ];
    const nodes = [
      makeNode({
        id: 'n-otherdoc',
        pageSpan: { docId: 'd1', from: 2, to: 2 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['sp1'] }],
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes).toEqual([]);
    expect(result.pendingNodeIds).toEqual(['n-otherdoc']);
    expect(result.pendingNodes[0]?.reason).toBe('NO_EVIDENCE');
    expect(JSON.stringify(result)).not.toContain('另一文档同页同块内容');
    expect(JSON.stringify(result)).not.toContain('"docId":"d2"');
  });

  it('部分无效证据仅剔除无效引用，保留有效块且不触发降置信度', () => {
    const pages = [pageWithBlock('d1', 1, 'b1')];
    const nodes = [
      makeNode({
        id: 'n-partial',
        pageSpan: { docId: 'd1', from: 1, to: 1 },
        evidence: [
          { docId: 'd1', page: 1, blocks: ['b1', 'missing'] },
          { docId: 'd1', page: 99, blocks: ['x'] },
        ],
        weight: weight(0.85),
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes[0]?.evidence).toEqual([{ docId: 'd1', page: 1, blocks: ['b1'] }]);
    expect(result.nodes[0]?.weight?.confidence).toBe(0.85);
    expect(result.stats.invalidEvidenceRefsRemoved).toBe(2);
    expect(result.stats.fallbackNodeCount).toBe(0);
  });

  it('无 weight 的 S3 节点回退成功仍绑定证据并记录调整因子', () => {
    const pages = [makePage('d1', 1, []), pageWithBlock('d1', 2, 'b2')];
    const nodes = [
      makeNode({
        id: 'n-noweight',
        pageSpan: { docId: 'd1', from: 1, to: 2 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['missing'] }],
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes[0]?.evidence).toEqual([{ docId: 'd1', page: 2, blocks: ['b2'] }]);
    expect(result.nodes[0]?.weight).toBeUndefined();
    expect(result.confidenceAdjustments).toEqual([
      {
        nodeId: 'n-noweight',
        factor: S5_FALLBACK_CONFIDENCE_FACTOR,
        evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
      },
    ]);
  });

  it('起始页首块为空文本时继续在页幅内查找后续支撑块', () => {
    const pages = [
      makePage('d1', 2, [
        textBlock('empty-first', '   ', 0, 'title'),
        textBlock('support-later', '后续支撑正文', 1),
      ]),
    ];
    const nodes = [
      makeNode({
        id: 'n-skip-empty',
        pageSpan: { docId: 'd1', from: 2, to: 2 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['gone'] }],
        weight: weight(0.8),
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes[0]?.evidence).toEqual([
      { docId: 'd1', page: 2, blocks: ['support-later'] },
    ]);
    expect(result.nodes[0]?.weight?.confidence).toBeCloseTo(0.64, 12);
  });

  it('回退节点与正常节点合并时保留降权后的较低置信度', () => {
    const pages = [makePage('d1', 2, []), pageWithBlock('d1', 3, 'support'), pageWithBlock('d1', 4, 'b4')];
    const nodes = [
      makeNode({
        id: 'merge-norm',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 4, to: 4 },
        evidence: [{ docId: 'd1', page: 4, blocks: ['b4'] }],
        weight: weight(0.9),
      }),
      makeNode({
        id: 'merge-fallback',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 2, to: 3 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['gone'] }],
        weight: weight(0.9),
      }),
    ];
    const result = validateGraph({ nodes, edges: [], pages });
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0]?.id).toBe('merge-norm');
    expect(result.nodes[0]?.weight?.confidence).toBeCloseTo(0.9 * 0.8, 12);
  });
});

describe('AGENT-05 自环、同向重边与确定性', () => {
  it('删除自环与未知端点边，同向重边按 D8 裁决：置信度优先，平手按 hard>soft>related', () => {
    const pages = graphPages(5);
    const nodes = chainNodes(5);
    const edges = [
      makeEdge({ id: 'e-self', source: 'n1', target: 'n1', confidence: 0.99 }),
      makeEdge({ id: 'e-unknown', source: 'n1', target: 'n-missing', confidence: 0.9 }),
      // 置信度优先：soft 0.9 胜过 hard 0.6
      makeEdge({ id: 'e-pair1-hard', source: 'n1', target: 'n2', type: 'hard', confidence: 0.6 }),
      makeEdge({ id: 'e-pair1-soft', source: 'n1', target: 'n2', type: 'soft', confidence: 0.9 }),
      // 置信度相同：hard 胜过 soft
      makeEdge({ id: 'e-pair2-soft', source: 'n1', target: 'n3', type: 'soft', confidence: 0.9 }),
      makeEdge({ id: 'e-pair2-hard', source: 'n1', target: 'n3', type: 'hard', confidence: 0.9 }),
      // 置信度相同：soft 胜过 related
      makeEdge({ id: 'e-pair3-rel', source: 'n1', target: 'n4', type: 'related', confidence: 0.8 }),
      makeEdge({ id: 'e-pair3-soft', source: 'n1', target: 'n4', type: 'soft', confidence: 0.8 }),
      // 同方向 related 重边：置信度较高者保留
      makeEdge({ id: 'e-pair4-rel-low', source: 'n1', target: 'n5', type: 'related', confidence: 0.4 }),
      makeEdge({ id: 'e-pair4-rel-high', source: 'n1', target: 'n5', type: 'related', confidence: 0.7 }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.edges.map((edge) => edge.id).sort()).toEqual(
      ['e-pair1-soft', 'e-pair2-hard', 'e-pair3-soft', 'e-pair4-rel-high'].sort(),
    );
    expect(result.stats.selfLoopsRemoved).toBe(1);
    expect(result.stats.edgesDroppedForMissingEndpoint).toBe(1);
    expect(result.stats.duplicateEdgesRemoved).toBe(4);
    expect(result.warnings.some((warning) => warning.includes('自环'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('重边'))).toBe(true);
  });

  it('反向 related 边不是同向重边，两条都保留', () => {
    const pages = graphPages(2);
    const nodes = chainNodes(2);
    const edges = [
      makeEdge({ id: 'e-rel-fwd', source: 'n1', target: 'n2', type: 'related', confidence: 0.8 }),
      makeEdge({ id: 'e-rel-back', source: 'n2', target: 'n1', type: 'related', confidence: 0.8 }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.edges.map((edge) => edge.id).sort()).toEqual(['e-rel-back', 'e-rel-fwd']);
    expect(result.stats.duplicateEdgesRemoved).toBe(0);
  });

  it('related 组成的环不参与剪环，原 ID 与 why 保持不变且无告警', () => {
    const pages = graphPages(3);
    const nodes = chainNodes(3);
    const edges = [
      makeEdge({ id: 'r1', source: 'n1', target: 'n2', type: 'related', confidence: 0.5, why: 'r1' }),
      makeEdge({ id: 'r2', source: 'n2', target: 'n3', type: 'related', confidence: 0.5, why: 'r2' }),
      makeEdge({ id: 'r3', source: 'n3', target: 'n1', type: 'related', confidence: 0.5, why: 'r3' }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.edges).toEqual(edges);
    expect(result.cycleCuts).toEqual([]);
    expect(result.stats.cycleEdgesDowngraded).toBe(0);
    expect(result.warnings).toEqual([]);
  });

  it('迭代剪环覆盖稠密双向完全图，最终 hard∪soft 无环', () => {
    const pages = graphPages(3);
    const nodes = chainNodes(3);
    const edges: KnowledgeEdge[] = [];
    const pairs = [
      ['n1', 'n2'],
      ['n2', 'n1'],
      ['n1', 'n3'],
      ['n3', 'n1'],
      ['n2', 'n3'],
      ['n3', 'n2'],
    ] as const;
    pairs.forEach(([source, target], index) => {
      edges.push(
        makeEdge({
          id: `e-${index}`,
          source,
          target,
          type: 'hard',
          confidence: 0.9 - index * 0.05,
        }),
      );
    });
    const result = validateGraph({ nodes, edges, pages });
    expect(result.stats.cycleEdgesDowngraded).toBeGreaterThanOrEqual(3);
    expect(
      topologicalOrder(
        result.nodes.map((node) => node.id),
        hardSoftRelated(result.edges),
      ).remaining,
    ).toEqual([]);
  });

  it('边上的无效证据引用被剔除，空证据边不因清理丢失', () => {
    const pages = graphPages(2);
    const nodes = chainNodes(2);
    const edges = [
      makeEdge({
        id: 'e-filtered',
        source: 'n1',
        target: 'n2',
        evidence: [
          { docId: 'd1', page: 1, blocks: ['b1', 'nope'] },
          { docId: 'd1', page: 99, blocks: ['x'] },
        ],
      }),
      makeEdge({ id: 'e-empty-evidence', source: 'n2', target: 'n1', type: 'related' }),
    ];
    const result = validateGraph({ nodes, edges, pages });
    expect(result.edges.find((edge) => edge.id === 'e-filtered')?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['b1'] },
    ]);
    expect(result.edges.find((edge) => edge.id === 'e-empty-evidence')?.evidence).toEqual([]);
    expect(result.stats.invalidEvidenceRefsRemoved).toBe(2);
  });

  it('同输入同输出、不修改入参，空输入返回空结果与告警', () => {
    const pages = [
      makePage('d1', 2, []),
      pageWithBlock('d1', 3, 'support'),
      pageWithBlock('d1', 4, 'b4'),
      pageWithBlock('d1', 5, 'b5'),
    ];
    const nodes = [
      makeNode({
        id: 'n-a',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 2, to: 3 },
        evidence: [{ docId: 'd1', page: 2, blocks: ['gone'] }],
        weight: weight(0.8),
      }),
      makeNode({
        id: 'n-b',
        title: '路由基础',
        pageSpan: { docId: 'd1', from: 4, to: 4 },
        evidence: [{ docId: 'd1', page: 4, blocks: ['b4'] }],
      }),
      makeNode({
        id: 'n-c',
        title: '交换技术',
        pageSpan: { docId: 'd1', from: 5, to: 5 },
        evidence: [{ docId: 'd1', page: 5, blocks: ['b5'] }],
      }),
    ];
    const edges = [
      makeEdge({ id: 'e-a-c', source: 'n-a', target: 'n-c', confidence: 0.8 }),
      makeEdge({ id: 'e-c-a', source: 'n-c', target: 'n-b', confidence: 0.7 }),
      makeEdge({ id: 'e-a-a', source: 'n-a', target: 'n-a', type: 'related' }),
    ];
    const input: S5Input = { nodes, edges, pages };
    const snapshot = JSON.parse(JSON.stringify(input)) as S5Input;
    const first = validateGraph(input);
    const second = validateGraph(input);
    expect(first).toEqual(second);
    expect(input).toEqual(snapshot);

    const rerun = validateGraph({ nodes: first.nodes, edges: first.edges, pages });
    expect(rerun.nodes).toEqual(first.nodes);
    expect(rerun.edges).toEqual(first.edges);
    expect(rerun.warnings).toEqual([]);
    expect(rerun.stats.cycleEdgesDowngraded).toBe(0);
    expect(rerun.stats.fallbackNodeCount).toBe(0);

    const empty = validateGraph({ nodes: [], edges: [], pages: [] });
    expect(empty.nodes).toEqual([]);
    expect(empty.edges).toEqual([]);
    expect(empty.pendingNodes).toEqual([]);
    expect(empty.stats.inputNodeCount).toBe(0);
    expect(empty.warnings.length).toBeGreaterThan(0);
  });
});
