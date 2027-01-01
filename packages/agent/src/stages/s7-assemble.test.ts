import type { CourseGraph, DocBlock, DocPage, KnowledgeEdge } from '@examgraph/schema';
import { CourseGraphSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope, StageClient } from '../index.js';
import {
  ModelFailure,
  assembleCourseGraph,
  emptySignalSummary,
  runS7Pipeline,
  type S7AssembleInput,
  type S7NodeInput,
  type S7PipelineInput,
} from '../index.js';

function textBlock(id: string, text: string, order = 0): DocBlock {
  return { id, kind: 'text', role: 'body', order, text };
}

function page(docId: string, pageNo: number, blocks: DocBlock[] = []): DocPage {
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

function node(overrides: Partial<S7NodeInput> & { id: string }): S7NodeInput {
  const pageSpan = overrides.pageSpan ?? { docId: 'd1', from: 1, to: 1 };
  return {
    chapterId: 'ch1',
    title: `知识点 ${overrides.id}`,
    summary: `摘要 ${overrides.id}`,
    nodeType: 'concept',
    difficulty: 2,
    evidence: [{ docId: pageSpan.docId, page: pageSpan.from, blocks: ['b1'] }],
    terms: [{ term: `术语${overrides.id}`, def: '定义' }],
    ...overrides,
    pageSpan,
  };
}

const pipeline = {
  promptVersion: 'test-v1',
  models: { reasoning: 'stub-model' },
  generatedAt: '2026-12-15T00:00:00.000Z',
};

const docs = [
  {
    docId: 'd1',
    name: 'deck.pptx',
    kind: 'pptx' as const,
    pages: 3,
    sha256: 'abc123',
    layoutMismatch: false,
  },
];

const chapters = [{ id: 'ch1', title: '第一章', order: 0 }];

function edge(overrides: Partial<KnowledgeEdge> & Pick<KnowledgeEdge, 'id' | 'source' | 'target'>): KnowledgeEdge {
  return {
    type: 'hard',
    confidence: 0.8,
    why: '先修关系',
    evidence: [],
    origin: 'llm',
    ...overrides,
  };
}

function assembleInput(overrides: Partial<S7AssembleInput> = {}): S7AssembleInput {
  return {
    courseId: 'c1',
    name: '测试课程',
    license: 'CC0',
    docs,
    chapters,
    nodes: [node({ id: 'n-a' }), node({ id: 'n-b', chapterId: 'ch1' })],
    edges: [edge({ id: 'e1', source: 'n-a', target: 'n-b' })],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: emptySignalSummary(),
    referenceYear: 2026,
    pipeline,
    ...overrides,
  };
}

function stubClient(
  handler: (req: LLMRequest<unknown>, scope: Scope) => unknown | Promise<unknown>,
): { client: StageClient; requests: Scope[] } {
  const requests: Scope[] = [];
  const client: StageClient = {
    async request<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>> {
      requests.push(scope);
      const value = await handler(req as unknown as LLMRequest<unknown>, scope);
      if (value instanceof Error) throw value;
      return {
        data: value as T,
        model: 'stub',
        usage: { promptTokens: 10, completionTokens: 5 },
        latencyMs: 0,
      };
    },
  };
  return { client, requests };
}

describe('AGENT-07 S7 图谱装配与发布', () => {
  it('AC1：产出 CourseGraph 通过 SCHEMA-01 校验，含权重/估时与 pipeline 元信息', () => {
    const result = assembleCourseGraph(assembleInput());
    const parsed = CourseGraphSchema.parse(result.graph);
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.courseId).toBe('c1');
    expect(parsed.nodes.map((n) => n.id)).toEqual(['n-a', 'n-b']);
    expect(parsed.edges).toHaveLength(1);
    expect(parsed.pipeline).toEqual(pipeline);
    for (const item of parsed.nodes) {
      expect(item.minutes).toBeGreaterThan(0);
      expect(item.weight.value).toBeGreaterThanOrEqual(0);
      expect(item.weight.value).toBeLessThanOrEqual(100);
      expect(item.evidence.length).toBeGreaterThanOrEqual(1);
    }
    expect(result.weightSum).toBeCloseTo(100, 9);
    expect(result.warnings).toContain('EXAM_UNAVAILABLE');
    expect(JSON.parse(JSON.stringify(result.graph))).toEqual(result.graph);
    expect(() => assembleCourseGraph({ ...assembleInput(), nodes: [] })).toThrow(/没有可发布/);
    expect(() =>
      assembleCourseGraph({
        ...assembleInput(),
        nodes: [node({ id: 'n-bad', evidence: [] })],
        edges: [],
      }),
    ).toThrow();
  });

  it('有 pages 时执行纯代码 S5：待补节点不发布、回退降权被权重消费且仍通过 schema', () => {
    const pages = [
      page('d1', 1, [textBlock('b1', '第一页正文')]),
      page('d1', 2, [textBlock('b2', '第二页正文')]),
      page('d1', 3, []),
    ];
    const input: S7PipelineInput = {
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs,
      chapters,
      pages,
      nodes: [
        node({
          id: 'n-ok',
          pageSpan: { docId: 'd1', from: 1, to: 1 },
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        }),
        node({
          id: 'n-fallback',
          pageSpan: { docId: 'd1', from: 2, to: 2 },
          evidence: [{ docId: 'd1', page: 2, blocks: ['missing-block'] }],
        }),
        node({
          id: 'n-pending',
          pageSpan: { docId: 'd1', from: 3, to: 3 },
          evidence: [{ docId: 'd1', page: 3, blocks: ['ghost'] }],
        }),
      ],
      edges: [
        edge({
          id: 'e1',
          source: 'n-ok',
          target: 'n-fallback',
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        }),
      ],
      referenceYear: 2026,
      pipeline,
    };
    return runS7Pipeline(input).then((result) => {
      expect(result.status).toBe('published');
      expect(result.published).toBe(true);
      const graph = result.graph!;
      expect(CourseGraphSchema.safeParse(graph).success).toBe(true);
      expect(graph.nodes.map((n) => n.id)).toEqual(['n-ok', 'n-fallback']);
      expect(result.pendingNodes.map((p) => p.id)).toEqual(['n-pending']);
      const ok = graph.nodes.find((n) => n.id === 'n-ok')!;
      const fallback = graph.nodes.find((n) => n.id === 'n-fallback')!;
      expect(fallback.evidence).toEqual([{ docId: 'd1', page: 2, blocks: ['b2'] }]);
      expect(fallback.weight.confidence).toBeCloseTo(ok.weight.confidence * 0.8, 6);
      expect(result.weightSum).toBeCloseTo(100, 9);
      expect(result.warnings.some((w) => w.includes('回退绑定'))).toBe(true);
      expect(result.warnings.some((w) => w.includes('待补'))).toBe(true);
    });
  });

  it('AC2：已有有效节点后配额耗尽，停止后续模型调用并用大纲兜底交付合法图谱', async () => {
    const pages = [
      page('d1', 1, [textBlock('b1', '第一页正文')]),
      page('d1', 2, [textBlock('b2', '第二页正文')]),
    ];
    let modelCalls = 0;
    const { client } = stubClient(() => {
      modelCalls += 1;
      return new ModelFailure('TOKEN_BUDGET_EXCEEDED');
    });
    const input: S7PipelineInput = {
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs,
      chapters,
      pages,
      nodes: [
        node({ id: 'n-a', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] }),
        node({
          id: 'n-fallback',
          pageSpan: { docId: 'd1', from: 2, to: 2 },
          evidence: [{ docId: 'd1', page: 2, blocks: ['missing-block'] }],
        }),
      ],
      edges: [],
      signals: {
        examsText: '1. Explain routing.\n2. Explain switching.',
        examId: 'mock',
        examYear: 2026,
      },
      referenceYear: 2026,
      pipeline,
      client,
      job: { courseId: 'c1', jobId: 'job-budget' },
    };
    const result = await runS7Pipeline(input);
    expect(modelCalls).toBe(1);
    expect(result.status).toBe('published');
    expect(result.published).toBe(true);
    const graph = result.graph!;
    expect(CourseGraphSchema.safeParse(graph).success).toBe(true);
    expect(graph.nodes).toHaveLength(2);
    expect(graph.nodes.map((n) => n.id)).toEqual(['n-a', 'n-fallback']);
    const first = graph.nodes.find((n) => n.id === 'n-a')!;
    const fallback = graph.nodes.find((n) => n.id === 'n-fallback')!;
    expect(fallback.evidence).toEqual([{ docId: 'd1', page: 2, blocks: ['b2'] }]);
    expect(fallback.weight.confidence).toBeCloseTo(first.weight.confidence * 0.8, 6);
    expect(result.warnings.some((w) => w.includes('回退绑定'))).toBe(true);
    expect(graph.exams).toEqual([]);
    expect(graph.scope).toEqual([]);
    expect(graph.homework).toEqual([]);
    expect(graph.signalSummary).toEqual({
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    });
    expect(result.weightSum).toBeCloseTo(100, 9);
    for (const item of graph.nodes) {
      expect(item.weight.shares).toEqual({
        scope: 0,
        exam: 0,
        homework: 0,
        outline: 1,
      });
    }
    expect(result.warnings.some((w) => w.includes('TOKEN_BUDGET_EXCEEDED'))).toBe(true);
    expect(result.stats.budgetExceeded).toBe(true);
    expect(result.stats.llmCalls).toBe(1);
  });

  it('预算耗尽标记为 true 时不调用模型并给出 TOKEN_BUDGET_EXCEEDED 告警', async () => {
    const pages = [page('d1', 1, [textBlock('b1', '第一页正文')])];
    let modelCalls = 0;
    const { client } = stubClient(() => {
      modelCalls += 1;
      return { allocations: [{ nodeId: 'n-a', share: 1, confidence: 0.9 }] };
    });
    const result = await runS7Pipeline({
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs,
      chapters,
      pages,
      nodes: [node({ id: 'n-a', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] })],
      signals: { examsText: '1. Explain routing.' },
      referenceYear: 2026,
      pipeline,
      client,
      job: { courseId: 'c1', jobId: 'job-flag' },
      budgetExhausted: true,
    });
    expect(modelCalls).toBe(0);
    expect(result.status).toBe('published');
    expect(result.graph?.exams).toEqual([]);
    expect(result.weightSum).toBeCloseTo(100, 9);
    expect(result.warnings.some((w) => w.includes('TOKEN_BUDGET_EXCEEDED'))).toBe(true);
    expect(result.stats.budgetExceeded).toBe(true);
    expect(result.stats.llmCalls).toBe(0);
  });

  it('AC2：尚无有效节点时记录失败/待补且不报告可用图谱', async () => {
    const empty = await runS7Pipeline({
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs,
      chapters,
      nodes: [],
      referenceYear: 2026,
      pipeline,
    });
    expect(empty.status).toBe('failed');
    expect(empty.published).toBe(false);
    expect(empty.graph).toBeUndefined();
    expect(empty.failure).toMatchObject({ code: 'NO_VALID_NODES', pendingNodeIds: [] });
    expect(empty.pendingNodes).toEqual([]);

    const allPending = await runS7Pipeline({
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs,
      chapters,
      pages: [page('d1', 2, [])],
      nodes: [
        node({
          id: 'n-pending',
          pageSpan: { docId: 'd1', from: 2, to: 2 },
          evidence: [{ docId: 'd1', page: 2, blocks: ['ghost'] }],
        }),
      ],
      referenceYear: 2026,
      pipeline,
    });
    expect(allPending.status).toBe('failed');
    expect(allPending.published).toBe(false);
    expect(allPending.graph).toBeUndefined();
    expect(allPending.failure).toMatchObject({
      code: 'NO_VALID_NODES',
      pendingNodeIds: ['n-pending'],
    });
    expect(allPending.pendingNodes.map((p) => p.id)).toEqual(['n-pending']);
    expect(allPending.warnings.some((w) => w.includes('待补'))).toBe(true);
  });

  it('S1 渲染不可用与局部坏页告警随图谱一并交付', async () => {
    const pages: DocPage[] = [
      {
        ...page('d1', 1, [textBlock('b1', '第一页正文')]),
        diagnostics: [
          { code: 'render_failed', message: 'LibreOffice 超时' },
          { code: 'partial', message: 'slide xml 畸形' },
        ],
      },
    ];
    const result = await runS7Pipeline({
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs: [{ ...docs[0]!, layoutMismatch: true }],
      chapters,
      pages,
      nodes: [node({ id: 'n-a', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] })],
      referenceYear: 2026,
      pipeline,
      upstreamWarnings: ['S1: 某文档渲染不可用'],
    });
    expect(result.status).toBe('published');
    expect(CourseGraphSchema.safeParse(result.graph).success).toBe(true);
    expect(result.warnings.some((w) => w.includes('render_failed'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('partial'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('长宽比失配'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('渲染不可用'))).toBe(true);
  });

  it('S6 成功时信号进入图谱与权重；同输入同输出且不修改入参', async () => {
    const pages = [page('d1', 1, [textBlock('b1', '第一页正文')])];
    const handler = (_req: LLMRequest<unknown>, scope: Scope) => {
      if (scope.stepKey === 'S6:exam:1') {
        return { allocations: [{ nodeId: 'n-a', share: 1, confidence: 0.9 }] };
      }
      return { matches: [{ nodeId: 'n-a', emphasis: 'key', confidence: 0.9 }] };
    };
    const firstStub = stubClient(handler);
    const input: S7PipelineInput = {
      courseId: 'c1',
      name: '测试课程',
      license: 'CC0',
      docs,
      chapters,
      pages,
      nodes: [node({ id: 'n-a', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] })],
      signals: { examsText: '1. 路由转发', scopeText: '重点掌握：路由转发', scopeConfirmed: true },
      referenceYear: 2026,
      pipeline,
      client: firstStub.client,
      job: { courseId: 'c1', jobId: 'job-s6' },
    };
    const snapshot = structuredClone({ signals: input.signals, pages: input.pages, nodes: input.nodes });
    const result = await runS7Pipeline(input);
    expect(firstStub.requests.map((s) => s.stepKey).sort()).toEqual(['S6:exam:1', 'S6:scope:1']);
    expect(result.status).toBe('published');
    const graph = result.graph as CourseGraph;
    expect(CourseGraphSchema.safeParse(graph).success).toBe(true);
    expect(graph.exams).toHaveLength(1);
    expect(graph.scope).toHaveLength(1);
    expect(graph.signalSummary.examCount).toBe(1);
    expect(graph.signalSummary.hasScope).toBe(true);
    expect(graph.nodes[0]!.weight.shares.scope).toBeGreaterThan(0);
    expect(graph.nodes[0]!.weight.shares.exam).toBeGreaterThan(0);
    expect(graph.pipeline).toEqual(pipeline);
    expect(result.stats.llmCalls).toBe(2);
    expect(result.stats.budgetExceeded).toBe(false);

    const secondStub = stubClient(handler);
    const again = await runS7Pipeline({ ...input, client: secondStub.client });
    expect(again.graph).toEqual(result.graph);
    expect(input.signals).toEqual(snapshot.signals);
    expect(input.pages).toEqual(snapshot.pages);
    expect(input.nodes).toEqual(snapshot.nodes);
  });
});
