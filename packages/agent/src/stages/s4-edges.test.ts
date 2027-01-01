import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope, Usage } from '../index.js';
import {
  ModelFailure,
  S4_CROSS_TOKEN_RATIO_LIMIT,
  S4_PROMPT_VERSION,
  S4OutputSchema,
  diagnoseIsolatedNodes,
  extractEdges,
  isolatedNodeStats,
  type S4Input,
  type S4ModelEdge,
  type S4Node,
  type StageClient,
} from '../index.js';

function node(overrides: Partial<S4Node> & { id: string }): S4Node {
  return {
    chapterId: 'ch1',
    title: `Title ${overrides.id}`,
    summary: `Summary for ${overrides.id}`,
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    evidence: [{ docId: 'd1', page: 1, blocks: [`block-${overrides.id}`] }],
    terms: [],
    ...overrides,
  };
}

function edge(overrides: Partial<S4ModelEdge> & Pick<S4ModelEdge, 'source' | 'target'>): S4ModelEdge {
  return {
    type: 'hard',
    confidence: 0.9,
    why: `${overrides.source} is prerequisite of ${overrides.target}`,
    ...overrides,
  };
}

interface Captured {
  scope: Scope;
  req: LLMRequest<unknown>;
}

function stubClient(
  handler: (req: LLMRequest<unknown>, scope: Scope) => unknown | Promise<unknown>,
  usage?: (req: LLMRequest<unknown>, scope: Scope) => Usage,
): { client: StageClient; requests: Captured[] } {
  const requests: Captured[] = [];
  const client: StageClient = {
    async request<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>> {
      requests.push({ scope, req: req as unknown as LLMRequest<unknown> });
      const value = await handler(req as unknown as LLMRequest<unknown>, scope);
      if (value instanceof Error) throw value;
      return {
        data: value as T,
        model: 'stub',
        usage: usage?.(req as unknown as LLMRequest<unknown>, scope) ?? {
          promptTokens: 100,
          completionTokens: 20,
        },
        latencyMs: 0,
      };
    },
  };
  return { client, requests };
}

const job = { courseId: 'c1', jobId: 'j1' };

describe('AGENT-04 S4 先修依赖推理', () => {
  it('按章并行推理并按章内/跨章汇总边，跨章只取各章 top-5 核心节点标题与摘要', async () => {
    const nodes: S4Node[] = [
      node({ id: 'n-a1', chapterId: 'ch1', title: 'Alpha One', weight: { value: 7 } }),
      node({ id: 'n-a2', chapterId: 'ch1', title: 'Alpha Two', weight: { value: 6 } }),
      node({ id: 'n-a3', chapterId: 'ch1', title: 'Alpha Three', weight: { value: 5 } }),
      node({ id: 'n-a4', chapterId: 'ch1', title: 'Alpha Four', weight: { value: 4 } }),
      node({ id: 'n-a5', chapterId: 'ch1', title: 'Alpha Five', weight: { value: 3 } }),
      node({ id: 'n-a6', chapterId: 'ch1', title: 'Alpha Six', weight: { value: 2 } }),
      node({ id: 'n-a7', chapterId: 'ch1', title: 'Alpha Seven', weight: { value: 1 } }),
      node({
        id: 'n-b1',
        chapterId: 'ch2',
        title: 'Beta One',
        terms: [{ term: 'B1', def: 'term' }],
        weight: { value: 5 },
      }),
      node({ id: 'n-b2', chapterId: 'ch2', title: 'Beta Two', weight: { value: 4 } }),
    ];
    const input: S4Input = {
      courseName: '测试课程',
      nodes,
      chapters: [
        { id: 'ch1', title: '第一章', order: 0 },
        { id: 'ch2', title: '第二章', order: 1 },
      ],
    };
    const { client, requests } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S4:intra:ch1') {
        return { edges: [edge({ source: 'n-a1', target: 'n-a2', why: '章内依赖' })] };
      }
      if (scope.stepKey === 'S4:intra:ch2') {
        return {
          edges: [edge({ source: 'n-b1', target: 'n-b2', type: 'soft', why: '章内软依赖' })],
        };
      }
      return {
        edges: [
          edge({ source: 'n-a1', target: 'n-b2', confidence: 0.85, why: '跨章依赖' }),
          edge({ source: 'n-a1', target: 'n-a2', type: 'soft', why: '跨章调用重复同章边应被丢弃' }),
          edge({ source: 'n-a6', target: 'n-b1', why: '非 top-5 节点应被丢弃' }),
        ],
      };
    });
    const result = await extractEdges(input, client, job);

    expect(result.promptVersion).toBe(S4_PROMPT_VERSION);
    expect(result.warnings).toEqual([]);
    expect(result.edges.map((item) => `${item.source}->${item.target}:${item.type}`)).toEqual([
      'n-a1->n-a2:hard',
      'n-a1->n-b2:hard',
      'n-b1->n-b2:soft',
    ]);
    for (const item of result.edges) {
      expect(item.id).toMatch(/^e-/);
      expect(item.origin).toBe('llm');
      expect(item.why.trim().length).toBeGreaterThan(0);
      expect(item.evidence.length).toBeGreaterThan(0);
    }
    expect(result.edges.find((item) => item.target === 'n-b2')?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['block-n-b2'] },
    ]);
    expect(result.stats).toMatchObject({
      intraCalls: 2,
      crossCalls: 1,
      crossCoreNodeIds: ['n-a1', 'n-a2', 'n-a3', 'n-a4', 'n-a5', 'n-b1', 'n-b2'],
      invalidEdgesDropped: 2,
    });
    expect(result.stats.chapters.map((entry) => entry.chapterId)).toEqual(['ch1', 'ch2']);

    expect(requests).toHaveLength(3);
    expect(requests.map((entry) => entry.scope.stepKey).sort()).toEqual([
      'S4:cross',
      'S4:intra:ch1',
      'S4:intra:ch2',
    ]);
    const intraCh1 = requests.find((entry) => entry.scope.stepKey === 'S4:intra:ch1')!;
    expect(intraCh1.req.tier).toBe('reasoning');
    expect(intraCh1.req.maxTokens).toBe(8192);
    expect(intraCh1.req.system).toContain('S4');
    expect(intraCh1.req.user).toContain('Alpha Seven');
    expect(intraCh1.req.user).toContain('Summary for n-a7');
    expect(intraCh1.req.user).toContain('第一章');
    expect(intraCh1.req.user).not.toContain('Beta One');
    const cross = requests.find((entry) => entry.scope.stepKey === 'S4:cross')!;
    expect(cross.req.maxTokens).toBe(16384);
    expect(cross.req.user).toContain('Alpha Five');
    expect(cross.req.user).toContain('Beta One');
    expect(cross.req.user).not.toContain('Alpha Six');
    expect(cross.req.user).not.toContain('Alpha Seven');
    expect(cross.req.user).toContain('Summary for n-b2');
    expect(cross.req.user).not.toContain('sp3');
    expect(cross.req.user).not.toContain('nodeType=');
    expect(cross.req.user).not.toContain('terms=');
  });

  it('支持 hard/soft/related 三类边，过滤自环/未知节点/无证据边，证据优先绑定 target 并回退 source', async () => {
    const nodes: S4Node[] = [
      node({ id: 'n1', chapterId: 'ch1', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] }),
      node({ id: 'n2', chapterId: 'ch1', evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }] }),
      node({ id: 'n3', chapterId: 'ch1', evidence: [] }),
      node({ id: 'n4', chapterId: 'ch1', evidence: [] }),
      node({ id: 'n5', chapterId: 'ch1', evidence: [{ docId: 'd1', page: 3, blocks: ['b5'] }] }),
    ];
    const { client } = stubClient(() => ({
      edges: [
        edge({ source: 'n1', target: 'n2', type: 'hard' }),
        edge({ source: 'n2', target: 'n1', type: 'soft' }),
        edge({ source: 'n2', target: 'n5', type: 'related' }),
        edge({ source: 'n1', target: 'n1', type: 'hard' }),
        edge({ source: 'n1', target: 'ghost', type: 'hard' }),
        edge({ source: 'n1', target: 'n3', type: 'soft', why: 'target 无证据回退 source' }),
        edge({ source: 'n4', target: 'n3', type: 'soft', why: '两端都无证据' }),
      ],
    }));
    const result = await extractEdges(
      { nodes, chapters: [{ id: 'ch1', title: '章', order: 0 }] },
      client,
      job,
    );
    expect(result.edges.map((item) => `${item.source}->${item.target}:${item.type}`)).toEqual([
      'n1->n2:hard',
      'n1->n3:soft',
      'n2->n1:soft',
      'n2->n5:related',
    ]);
    expect(result.edges.find((item) => item.source === 'n1' && item.target === 'n2')?.evidence).toEqual([
      { docId: 'd1', page: 2, blocks: ['b2'] },
    ]);
    expect(result.edges.find((item) => item.source === 'n1' && item.target === 'n3')?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['b1'] },
    ]);
    expect(result.stats.invalidEdgesDropped).toBe(3);
    for (const item of result.edges) {
      expect(item.why.trim()).not.toBe('');
      expect(item.evidence.length).toBeGreaterThan(0);
      expect(item.evidence.every((entry) => entry.blocks.length > 0)).toBe(true);
    }
  });

  it('重复同向边按置信度、类型优先级与确定性 why 合并', async () => {
    const nodes = ['n1', 'n2', 'n3'].map((id) => node({ id, chapterId: 'ch1' }));
    const { client } = stubClient(() => ({
      edges: [
        edge({ source: 'n1', target: 'n2', type: 'soft', confidence: 0.9, why: 'soft higher conf' }),
        edge({ source: 'n1', target: 'n2', type: 'hard', confidence: 0.7, why: 'hard lower conf' }),
        edge({ source: 'n2', target: 'n3', type: 'hard', confidence: 0.8, why: '短理由' }),
        edge({ source: 'n2', target: 'n3', type: 'hard', confidence: 0.8, why: '更长的理由说明依赖' }),
      ],
    }));
    const result = await extractEdges(
      { nodes, chapters: [{ id: 'ch1', title: '章', order: 0 }] },
      client,
      job,
    );
    expect(result.edges).toHaveLength(2);
    expect(result.edges.find((item) => item.source === 'n1')?.type).toBe('soft');
    expect(result.stats.duplicateEdgesMerged).toBe(2);
    expect(new Set(result.edges.map((item) => item.id)).size).toBe(result.edges.length);
  });

  it('模型输出 why 为空或 schema 非法时该章失败告警，不影响其他章且不产出缺 why 边', async () => {
    const nodes = [
      node({ id: 'n1', chapterId: 'ch1' }),
      node({ id: 'n2', chapterId: 'ch2' }),
      node({ id: 'n3', chapterId: 'ch2' }),
    ];
    const { client } = stubClient((req) => {
      if (req.user.includes('ch1')) {
        return {
          edges: [{ source: 'n1', target: 'n1', type: 'hard', confidence: 0.9, why: '   ' }],
        };
      }
      return { edges: [edge({ source: 'n2', target: 'n3' })] };
    });
    expect(
      S4OutputSchema.safeParse({
        edges: [{ source: 'n1', target: 'n2', type: 'hard', confidence: 1, why: ' ' }],
      }).success,
    ).toBe(false);
    const result = await extractEdges(
      {
        nodes,
        chapters: [
          { id: 'ch1', title: '章一', order: 0 },
          { id: 'ch2', title: '章二', order: 1 },
        ],
      },
      client,
      job,
    );
    expect(result.stats.chapters[0]).toMatchObject({ chapterId: 'ch1', ok: false, edgeCount: 0 });
    expect(result.stats.chapters[1]).toMatchObject({ chapterId: 'ch2', ok: true });
    expect(result.warnings.join('\n')).toContain('ch1');
    expect(result.edges.every((item) => item.why.trim() !== '' && item.evidence.length > 0)).toBe(true);
    expect(result.edges.map((item) => item.target)).toEqual(['n3']);
  });

  it('按章并行受 p-limit(3) 约束，完成顺序打乱仍按输入章节顺序汇总', async () => {
    const nodes = ['a', 'b', 'c', 'd'].map((id) => node({ id: `n-${id}`, chapterId: `ch-${id}` }));
    let active = 0;
    let peak = 0;
    const delays: Record<string, number> = { 'ch-a': 30, 'ch-b': 20, 'ch-c': 10, 'ch-d': 1 };
    const { client } = stubClient(async (_req, scope) => {
      const chapterId = scope.stepKey.replace('S4:intra:', '');
      if (scope.stepKey === 'S4:cross') return { edges: [] };
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, delays[chapterId] ?? 1));
      active -= 1;
      return { edges: [] };
    });
    const chapters = ['a', 'b', 'c', 'd'].map((id, index) => ({
      id: `ch-${id}`,
      title: `第${id}章`,
      order: index,
    }));
    const result = await extractEdges({ nodes, chapters }, client, job);
    expect(peak).toBe(3);
    expect(result.stats.chapters.map((entry) => entry.chapterId)).toEqual([
      'ch-a',
      'ch-b',
      'ch-c',
      'ch-d',
    ]);
    expect(result.stats.intraPromptTokens).toBe(400);
  });

  it('单章失败或跨章失败仅告警并保留其他阶段结果，外部中止直接抛出', async () => {
    const nodes = [
      node({ id: 'n1', chapterId: 'ch1' }),
      node({ id: 'n1b', chapterId: 'ch1' }),
      node({ id: 'n2', chapterId: 'ch2' }),
      node({ id: 'n2b', chapterId: 'ch2' }),
      node({ id: 'n3', chapterId: 'ch3' }),
      node({ id: 'n3b', chapterId: 'ch3' }),
    ];
    const chapters = [
      { id: 'ch1', title: '一章', order: 0 },
      { id: 'ch2', title: '二章', order: 1 },
      { id: 'ch3', title: '三章', order: 2 },
    ];
    const { client } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S4:intra:ch2' || scope.stepKey === 'S4:cross') {
        return new Error('LLM_UPSTREAM_ERROR');
      }
      if (scope.stepKey === 'S4:intra:ch1') {
        return { edges: [edge({ source: 'n1', target: 'n1b' })] };
      }
      return { edges: [edge({ source: 'n3', target: 'n3b' })] };
    });
    const result = await extractEdges({ nodes, chapters }, client, job);
    expect(result.warnings.join('\n')).toContain('ch2');
    expect(result.warnings.join('\n')).toContain('跨章');
    expect(result.edges.map((item) => `${item.source}->${item.target}`)).toEqual([
      'n1->n1b',
      'n3->n3b',
    ]);
    expect(result.stats.chapters.map((entry) => entry.ok)).toEqual([true, false, true]);
    const abortNodes = [node({ id: 'n-n1', chapterId: 'ch1' }), node({ id: 'n-n2', chapterId: 'ch2' })];
    const abortChapters = [
      { id: 'ch1', title: '一章', order: 0 },
      { id: 'ch2', title: '二章', order: 1 },
    ];
    const controller = new AbortController();
    controller.abort();
    const { client: abortClient } = stubClient(() => new Error('ABORTED'));
    await expect(
      extractEdges({ nodes: abortNodes, chapters: abortChapters }, abortClient, job, {
        signal: controller.signal,
      }),
    ).rejects.toThrow('ABORTED');

    const { client: fatalCrossClient } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S4:cross') return new ModelFailure('LLM_UPSTREAM_HTTP_402', 402);
      return { edges: [] };
    });
    await expect(
      extractEdges({ nodes, chapters }, fatalCrossClient, job),
    ).rejects.toThrow('LLM_UPSTREAM_HTTP_402');
  });

  it('AC3 统计章内与跨章 promptTokens 及比例，超过 60% 时告警', async () => {
    const nodes = [node({ id: 'n1', chapterId: 'ch1' }), node({ id: 'n2', chapterId: 'ch2' })];
    const chapters = [
      { id: 'ch1', title: '一', order: 0 },
      { id: 'ch2', title: '二', order: 1 },
    ];
    const { client } = stubClient(
      () => ({ edges: [] }),
      (_req, scope) => ({
        promptTokens: scope.stepKey === 'S4:cross' ? 180 : 200,
        completionTokens: 10,
      }),
    );
    const result = await extractEdges({ nodes, chapters }, client, job);
    expect(result.stats).toMatchObject({
      intraPromptTokens: 400,
      crossPromptTokens: 180,
      totalPromptTokens: 580,
      crossToIntraRatio: 0.45,
      intraCalls: 2,
      crossCalls: 1,
    });
    expect(result.stats.crossToIntraRatio).toBeLessThanOrEqual(S4_CROSS_TOKEN_RATIO_LIMIT);
    expect(result.warnings).toEqual([]);

    const { client: highCross } = stubClient(
      () => ({ edges: [] }),
      (_req, scope) => ({
        promptTokens: scope.stepKey === 'S4:cross' ? 300 : 100,
        completionTokens: 10,
      }),
    );
    const over = await extractEdges({ nodes, chapters }, highCross, job);
    expect(over.stats.crossToIntraRatio).toBeGreaterThan(S4_CROSS_TOKEN_RATIO_LIMIT);
    expect(over.warnings.join('\n')).toContain('60%');
  });

  it('AC4 孤立节点诊断与无入边无出边集合一致，覆盖人为孤立节点与主金标孤立率', () => {
    const nodes = [
      node({ id: 'n-a', chapterId: 'ch1' }),
      node({ id: 'n-b', chapterId: 'ch1' }),
      node({ id: 'n-artificial-isolated', chapterId: 'ch1' }),
    ];
    const edges = [edge({ source: 'n-a', target: 'n-b' })];
    const base = edges.map((item) => ({
      id: `e-${item.source}`,
      source: item.source,
      target: item.target,
      type: item.type,
      confidence: item.confidence,
      why: item.why,
      evidence: [{ docId: 'd1', page: 1, blocks: ['b'] }],
      origin: 'llm' as const,
    }));
    const diagnostics = diagnoseIsolatedNodes(nodes, base);
    expect(diagnostics.map((item) => item.nodeId)).toEqual(['n-artificial-isolated']);
    expect(diagnostics[0]).toMatchObject({
      code: 'ISOLATED_NODE',
      inDegree: 0,
      outDegree: 0,
      chapterId: 'ch1',
    });
    expect(diagnostics[0]?.reason.trim().length).toBeGreaterThan(0);
    expect(isolatedNodeStats(nodes, base)).toMatchObject({
      total: 3,
      isolatedCount: 1,
      isolatedIds: ['n-artificial-isolated'],
    });

    const goldPath = fileURLToPath(
      new URL('../../../../data/presets/tcpip-routing-2026/graph.json', import.meta.url),
    );
    const gold = JSON.parse(readFileSync(goldPath, 'utf8')) as {
      nodes: S4Node[];
      edges: { source: string; target: string }[];
    };
    const goldStats = isolatedNodeStats(gold.nodes, gold.edges);
    const incident = new Set<string>();
    for (const item of gold.edges) {
      incident.add(item.source);
      incident.add(item.target);
    }
    const expectedIsolated = gold.nodes
      .filter((item) => !incident.has(item.id))
      .map((item) => item.id)
      .sort();
    expect(goldStats.isolatedIds).toEqual(expectedIsolated);
    expect(goldStats.isolatedIds).toEqual(['n-ecmp']);
    expect(goldStats.total).toBe(50);
    expect(goldStats.isolatedCount).toBe(1);
    expect(goldStats.rate).toBeCloseTo(0.02, 10);
    expect(goldStats.rate).toBeLessThan(0.15);
    expect(
      diagnoseIsolatedNodes(gold.nodes, gold.edges)
        .map((item) => item.nodeId)
        .sort(),
    ).toEqual(expectedIsolated);
  });

  it('extractEdges 结果中的孤立诊断与输出边集合一致，空输入不调用模型，单章跳过跨章', async () => {
    const nodes = [node({ id: 'n1', chapterId: 'ch1' }), node({ id: 'n-iso', chapterId: 'ch1' })];
    const { client, requests } = stubClient(() => ({
      edges: [edge({ source: 'n1', target: 'n1' })],
    }));
    const result = await extractEdges(
      { nodes, chapters: [{ id: 'ch1', title: '章', order: 0 }] },
      client,
      job,
    );
    expect(result.edges).toEqual([]);
    expect(result.isolatedDiagnostics.map((item) => item.nodeId)).toEqual(['n-iso', 'n1'].sort());
    expect(result.isolatedRate).toBe(1);
    expect(result.warnings.join('\n')).toContain('跨章');
    expect(result.stats.crossCalls).toBe(0);
    expect(requests).toHaveLength(1);

    const { client: emptyClient, requests: emptyRequests } = stubClient(() => ({ edges: [] }));
    const empty = await extractEdges({ nodes: [] }, emptyClient, job);
    expect(empty.edges).toEqual([]);
    expect(empty.warnings.length).toBeGreaterThan(0);
    expect(emptyRequests).toHaveLength(0);
  });

  it('recall_verify 模式：跨章召回覆盖全图非 top-5 节点，且校验阶段独立执行 flip/downgrade/drop', async () => {
    const nodes: S4Node[] = [
      node({
        id: 'n-a1',
        chapterId: 'ch1',
        title: 'A1',
        weight: { value: 9 },
        evidence: [{ docId: 'd1', page: 1, blocks: ['b-a1'] }],
      }),
      node({ id: 'n-a2', chapterId: 'ch1', title: 'A2', weight: { value: 8 } }),
      node({ id: 'n-a3', chapterId: 'ch1', title: 'A3', weight: { value: 7 } }),
      node({ id: 'n-a4', chapterId: 'ch1', title: 'A4', weight: { value: 6 } }),
      node({ id: 'n-a5', chapterId: 'ch1', title: 'A5', weight: { value: 5 } }),
      node({
        id: 'n-a6',
        chapterId: 'ch1',
        title: 'Autonomous Systems',
        summary: 'Defines AS boundaries.',
        weight: { value: 1 },
        evidence: [{ docId: 'd1', page: 6, blocks: ['b-a6'] }],
      }),
      node({
        id: 'n-b1',
        chapterId: 'ch2',
        title: 'BGP',
        summary: 'Routes between autonomous systems.',
        evidence: [{ docId: 'd1', page: 20, blocks: ['b-b1'] }],
      }),
      node({
        id: 'n-b2',
        chapterId: 'ch2',
        title: 'ACL',
        summary: 'Filters traffic.',
        evidence: [{ docId: 'd1', page: 21, blocks: ['b-b2'] }],
      }),
      node({
        id: 'n-b3',
        chapterId: 'ch2',
        title: 'Summary',
        summary: 'Recap only.',
        evidence: [{ docId: 'd1', page: 22, blocks: ['b-b3'] }],
      }),
    ];
    const chapters = [
      { id: 'ch1', title: '一章', order: 0 },
      { id: 'ch2', title: '二章', order: 1 },
    ];
    const { client, requests } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S4:intra:ch1') return { edges: [] };
      if (scope.stepKey === 'S4:intra:ch2') {
        return {
          edges: [
            edge({ source: 'n-b1', target: 'n-b2', type: 'hard', why: 'intra edge' }),
            edge({ source: 'n-b2', target: 'n-b3', type: 'hard', why: 'chain edge' }),
            edge({ source: 'n-b1', target: 'n-b3', type: 'hard', why: 'unsupported shortcut' }),
          ],
        };
      }
      if (scope.stepKey === 'S4:cross') {
        return {
          edges: [
            edge({ source: 'n-a6', target: 'n-b1', type: 'hard', why: 'non-top5 recall hit' }),
            edge({ source: 'n-b2', target: 'n-a1', type: 'hard', why: 'reversed direction' }),
            edge({ source: 'n-a2', target: 'n-b2', type: 'hard', why: 'weak background' }),
          ],
        };
      }
      if (scope.stepKey === 'S4:verify') {
        return {
          decisions: [
            {
              source: 'n-a6',
              target: 'n-b1',
              verdict: 'keep',
              type: 'hard',
              confidence: 0.92,
              why: 'BGP directly operates between AS boundaries',
            },
            {
              source: 'n-b2',
              target: 'n-a1',
              verdict: 'flip',
              type: 'hard',
              confidence: 0.88,
              why: 'A1 precedes ACL filtering',
            },
            {
              source: 'n-b1',
              target: 'n-b3',
              verdict: 'drop',
              type: 'related',
              confidence: 0.8,
              why: 'transitive shortcut without direct dependency',
            },
            {
              source: 'n-a2',
              target: 'n-b2',
              verdict: 'downgrade_soft',
              type: 'soft',
              confidence: 0.7,
              why: 'helpful context only',
            },
          ],
        };
      }
      return { edges: [] };
    });

    const result = await extractEdges(
      { nodes, chapters, courseName: '测试' },
      client,
      job,
      { crossMode: 'recall_verify' },
    );

    const crossReq = requests.find((entry) => entry.scope.stepKey === 'S4:cross')!;
    expect(crossReq.req.user).toContain('Autonomous Systems');
    expect(crossReq.req.user).toContain('n-a6');
    const verifyReq = requests.find((entry) => entry.scope.stepKey === 'S4:verify')!;
    expect(verifyReq.req.tier).toBe('verify');
    expect(verifyReq.req.temperature).toBe(0.2);

    expect(result.edges.map((e) => `${e.source}->${e.target}:${e.type}`)).toEqual([
      'n-a1->n-b2:hard',
      'n-a2->n-b2:soft',
      'n-a6->n-b1:hard',
      'n-b1->n-b2:hard',
      'n-b2->n-b3:hard',
    ]);
    // 翻转后证据必须重绑到新的 target（n-b2）
    expect(result.edges.find((e) => e.source === 'n-a1' && e.target === 'n-b2')?.evidence).toEqual([
      { docId: 'd1', page: 21, blocks: ['b-b2'] },
    ]);
    expect(result.stats).toMatchObject({
      crossCoreNodeIds: nodes.map((n) => n.id),
      verifyCalls: 1,
      flippedEdges: 1,
      downgradedEdges: 1,
      droppedByVerify: 1,
    });
  });

  it('recall_verify 模式：verify 失败时安全降级保留候选边并告警，外部中止直接抛出', async () => {
    const nodes = [
      node({ id: 'n1', chapterId: 'ch1' }),
      node({ id: 'n2', chapterId: 'ch2' }),
    ];
    const chapters = [
      { id: 'ch1', title: '一', order: 0 },
      { id: 'ch2', title: '二', order: 1 },
    ];
    const { client } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S4:cross') {
        return { edges: [edge({ source: 'n1', target: 'n2', why: 'direct cross' })] };
      }
      if (scope.stepKey === 'S4:verify') return new Error('VERIFY_TIMEOUT');
      return { edges: [] };
    });
    const degraded = await extractEdges({ nodes, chapters }, client, job, {
      crossMode: 'recall_verify',
    });
    expect(degraded.edges.map((e) => `${e.source}->${e.target}:${e.type}`)).toEqual(['n1->n2:hard']);
    expect(degraded.warnings.join('\n')).toContain('校验');
    expect(degraded.stats.verifyCalls).toBe(0);

    const controller = new AbortController();
    const { client: abortClient } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S4:cross') {
        return { edges: [edge({ source: 'n1', target: 'n2', why: 'direct cross' })] };
      }
      if (scope.stepKey === 'S4:verify') {
        controller.abort();
        return new Error('ABORTED');
      }
      return { edges: [] };
    });
    await expect(
      extractEdges({ nodes, chapters }, abortClient, job, {
        crossMode: 'recall_verify',
        signal: controller.signal,
      }),
    ).rejects.toThrow('ABORTED');
  });

  it('可观测性守卫：crossPlusVerifyToIntraRatio 超过 60% 时显式告警，且 attemptedCalls 统一含失败调用', async () => {
    const nodes = [
      node({ id: 'n1', chapterId: 'ch1' }),
      node({ id: 'n2', chapterId: 'ch2' }),
      node({ id: 'n3', chapterId: 'ch3' }),
    ];
    const chapters = [
      { id: 'ch1', title: '一', order: 0 },
      { id: 'ch2', title: '二', order: 1 },
      { id: 'ch3', title: '三', order: 2 },
    ];
    const { client } = stubClient(
      (_req, scope) => {
        if (scope.stepKey === 'S4:intra:ch2') return new Error('INTRA_FAIL');
        if (scope.stepKey === 'S4:cross') {
          return { edges: [edge({ source: 'n1', target: 'n3', why: 'direct cross' })] };
        }
        if (scope.stepKey === 'S4:verify') {
          return {
            decisions: [{ source: 'n1', target: 'n3', verdict: 'keep', type: 'hard', confidence: 0.9, why: 'ok' }],
          };
        }
        return { edges: [] };
      },
      (_req, scope) => ({
        promptTokens: scope.stepKey === 'S4:verify' ? 220 : scope.stepKey === 'S4:cross' ? 80 : 100,
        completionTokens: 10,
      }),
    );
    const res = await extractEdges({ nodes, chapters }, client, job, {
      crossMode: 'recall_verify',
    });
    expect(res.stats).toMatchObject({
      crossMode: 'recall_verify',
      intraCalls: 2,
      crossCalls: 1,
      verifyCalls: 1,
      attemptedCalls: 5,
      failedCalls: 1,
      intraPromptTokens: 200,
      crossPromptTokens: 80,
      verifyPromptTokens: 220,
      crossToIntraRatio: 0.4,
      crossPlusVerifyToIntraRatio: 1.5,
    });
    expect(res.warnings.join('\n')).toContain('合并输入 token');
    expect(res.warnings.join('\n')).toContain('60%');
  });
});
