import type { DocPage, Lecture } from '@examgraph/schema';
import { describe, expect, it, vi } from 'vitest';

import type { StageClient, StageJob } from './common.js';
import {
  S11_PROMPT_VERSION,
  buildDegradedDiagram,
  chooseDiagramKind,
  computeDiagramContentHash,
  extractAnchorCandidates,
  generateDiagramForNode,
  runS11Batch,
  type S11Input,
} from './s11-diagram.js';

const JOB: StageJob = {
  jobId: 'j_s11_test',
  courseId: 'c_1',
};

const PAGES: DocPage[] = [
  {
    docId: 'd_1',
    page: 1,
    kind: 'pptx',
    width: 1280,
    height: 720,
    hasTextLayer: true,
    blocks: [
      { id: 'b1', kind: 'text', role: 'title', text: '路由器查表与最长前缀匹配', bbox: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.2 }, order: 1 },
      { id: 'b2', kind: 'text', role: 'body', text: '收到分组后读取目的地址，查找最长前缀匹配的路由表项并转发分组。', bbox: { x0: 0.1, y0: 0.25, x1: 0.9, y1: 0.5 }, order: 2 },
      { id: 'b3', kind: 'text', role: 'body', text: '若无匹配项则使用默认路由或丢弃分组。', bbox: { x0: 0.1, y0: 0.55, x1: 0.9, y1: 0.7 }, order: 3 },
    ],
  },
];

const LECTURE: Lecture = {
  nodeId: 'n1',
  contentHash: 'lec_hash_1',
  tldr: '路由器根据目的地址执行最长前缀匹配并转发分组。',
  outline: [
    { id: 's1', title: '读取目的地址', body: '路由器收到分组后读取目的地址。', evidence: [{ docId: 'd_1', page: 1, blocks: ['b2'] }] },
    { id: 's2', title: '最长前缀匹配', body: '查找最长前缀匹配的路由表项。', evidence: [{ docId: 'd_1', page: 1, blocks: ['b2'] }] },
    { id: 's3', title: '转发或丢弃', body: '匹配成功转发分组，否则走默认路由或丢弃分组。', evidence: [{ docId: 'd_1', page: 1, blocks: ['b3'] }] },
  ],
  pitfalls: ['按书写顺序匹配', '忽略默认路由'],
  selfCheck: ['什么是最长前缀匹配？', '找不到表项怎么办？', '何时丢弃分组？'],
  sourceCoverage: 0.9,
  status: 'verified',
};

function makeInput(overrides: Partial<S11Input> = {}): S11Input {
  return {
    node: {
      id: 'n1',
      title: '路由表查找',
      summary: '读取目的地址并执行最长前缀匹配',
      nodeType: 'concept',
      difficulty: 2,
      terms: [
        { term: '最长前缀匹配', def: '选择掩码最长的匹配表项' },
        { term: '默认路由', def: '0.0.0.0/0 兜底表项' },
      ],
      pageSpan: { docId: 'd_1', from: 1, to: 1 },
      evidence: [{ docId: 'd_1', page: 1, blocks: ['b1', 'b2', 'b3'] }],
    },
    lecture: LECTURE,
    pages: PAGES,
    confusion: 0.75,
    dominantFactor: 'relationLoad',
    ...overrides,
  };
}

function makeClient(responses: (string | Record<string, unknown> | Error)[]): {
  client: StageClient;
  prompts: string[];
} {
  let idx = 0;
  const prompts: string[] = [];
  const client: StageClient = {
    async request(_scope, req) {
      prompts.push(req.user);
      const next = responses[idx++];
      if (next instanceof Error) throw next;
      if (next === undefined) throw new Error('NO_MORE_MOCK_RESPONSES');
      const rawValue = typeof next === 'string' ? JSON.parse(next) : next;
      const data = req.schema.parse(rawValue);
      return {
        data,
        model: 'mock-reasoning',
        usage: { promptTokens: 500, completionTokens: 200 },
        latencyMs: 12,
      };
    },
  };
  return { client, prompts };
}

describe('AGENT-09 S11 diagram generation', () => {
  it('chooseDiagramKind 根据主导因素与节点类型确定合理推荐图型', () => {
    expect(chooseDiagramKind(makeInput({ node: { ...makeInput().node, nodeType: 'calculation' } }))).toBe('compare');
    expect(chooseDiagramKind(makeInput({ node: { ...makeInput().node, title: 'TCP 连接状态机' } }))).toBe('state');
    expect(chooseDiagramKind(makeInput({ node: { ...makeInput().node, title: '三次握手时序' } }))).toBe('sequence');
    expect(chooseDiagramKind(makeInput({ node: { ...makeInput().node, title: 'IP 地址分类层级' } }))).toBe('tree');
    expect(chooseDiagramKind(makeInput())).toBe('flow');
  });

  it('computeDiagramContentHash 确定性且区分 variantIndex', () => {
    const h0a = computeDiagramContentHash(makeInput(), 0);
    const h0b = computeDiagramContentHash(makeInput(), 0);
    const h1 = computeDiagramContentHash(makeInput(), 1);
    expect(h0a).toBe(h0b);
    expect(h0a).not.toBe(h1);
  });

  it('buildDegradedDiagram 严格遵循 D9-6 降级契约（compare 两列、空边、step-01 稳定 ID、真实证据）', () => {
    const spec = buildDegradedDiagram(makeInput(), 'C2 锚定率不足');
    expect(spec.kind).toBe('compare');
    expect(spec.status).toBe('degraded');
    expect(spec.edges).toEqual([]);
    expect(spec.groups).toEqual([
      { id: 'step', label: '步骤' },
      { id: 'evidence', label: '原文依据' },
    ]);
    expect(spec.nodes.length).toBeGreaterThanOrEqual(2);
    expect(spec.nodes.length).toBeLessThanOrEqual(18);
    expect(spec.nodes[0]?.id).toBe('step-01');
    expect(spec.caption).toContain('C2 锚定率不足');
    expect(spec.evidence.length).toBeGreaterThanOrEqual(1);
    expect(spec.evidence[0]?.docId).toBe('d_1');
    expect(spec.evidence[0]?.blocks.length).toBeGreaterThan(0);
  });

  it('一次通过时仅调 1 次 LLM，回写 elkjs layout 并导出含锚定计数的 SVG', async () => {
    const payload = JSON.stringify({
      kind: 'flow',
      title: '路由表查找流程',
      caption: '解释路由器按最长前缀匹配转发分组的步骤。',
      nodes: [
        { id: 'a', label: '读取目的地址', shape: 'circle' },
        { id: 'b', label: '最长前缀匹配', shape: 'diamond' },
        { id: 'c', label: '转发分组', shape: 'rect' },
        { id: 'd', label: '默认路由', shape: 'rect' },
      ],
      edges: [
        { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
        { from: 'b', to: 'c', label: '是', style: 'solid', arrow: 'normal' },
        { from: 'b', to: 'd', label: '否', style: 'dashed', arrow: 'normal' },
      ],
      evidence: [{ page: 1, blocks: ['b2', 'b3'] }],
    });
    const { client } = makeClient([payload]);
    const res = await generateDiagramForNode(makeInput(), client, JOB);

    expect(res.firstPass).toBe(true);
    expect(res.usedRewrite).toBe(false);
    expect(res.degraded).toBe(false);
    expect(res.llmCalls).toBe(1);
    expect(res.promptVersion).toBe(S11_PROMPT_VERSION);
    expect(res.spec.status).toBe('verified');
    expect(res.spec.layout?.nodes['a']).toBeDefined();
    expect(res.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(res.svg).toContain('已校验 4/4 个标签');
  });

  it('D9-1：state 图含自环与多节点环一次通过', async () => {
    const payload = JSON.stringify({
      kind: 'state',
      title: '路由状态循环',
      caption: '验证 state 允许自环与多节点环。',
      nodes: [
        { id: 'a', label: '读取目的地址', shape: 'circle' },
        { id: 'b', label: '最长前缀匹配', shape: 'rect' },
        { id: 'c', label: '默认路由', shape: 'rect' },
      ],
      edges: [
        { from: 'a', to: 'a', label: '超时', style: 'dashed', arrow: 'normal' },
        { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
        { from: 'b', to: 'c', label: '否', style: 'solid', arrow: 'normal' },
        { from: 'c', to: 'a', label: '失败', style: 'dashed', arrow: 'normal' },
      ],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });
    const { client } = makeClient([payload]);
    const res = await generateDiagramForNode(makeInput(), client, JOB);
    expect(res.firstPass).toBe(true);
    expect(res.degraded).toBe(false);
    expect(res.spec.kind).toBe('state');
  });

  it('首轮失败回填 violations 定向重写一次，二轮通过则 verified；再失败则降级 D9-6 compare', async () => {
    const bad = JSON.stringify({
      kind: 'flow',
      title: '坏图',
      caption: '含未锚定词与环。',
      nodes: [
        { id: 'a', label: '宇宙飞船引擎', shape: 'rect' },
        { id: 'b', label: '量子虫洞跃迁', shape: 'rect' },
      ],
      edges: [
        { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
        { from: 'b', to: 'a', style: 'solid', arrow: 'normal' },
      ],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });
    const fixed = JSON.stringify({
      kind: 'flow',
      title: '路由表查找流程',
      caption: '修正为原文锚定节点。',
      nodes: [
        { id: 'a', label: '读取目的地址', shape: 'rect' },
        { id: 'b', label: '最长前缀匹配', shape: 'rect' },
      ],
      edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });

    const pass2 = makeClient([bad, fixed]);
    const okRes = await generateDiagramForNode(makeInput(), pass2.client, JOB);
    expect(okRes.firstPass).toBe(false);
    expect(okRes.usedRewrite).toBe(true);
    expect(okRes.degraded).toBe(false);
    expect(okRes.llmCalls).toBe(2);
    expect(pass2.prompts[1]).toContain('宇宙飞船引擎');
    expect(pass2.prompts[1]).toContain('环');

    const fail2 = makeClient([bad, bad]);
    const degRes = await generateDiagramForNode(makeInput(), fail2.client, JOB);
    expect(degRes.firstPass).toBe(false);
    expect(degRes.usedRewrite).toBe(true);
    expect(degRes.degraded).toBe(true);
    expect(degRes.llmCalls).toBe(2);
    expect(degRes.spec.kind).toBe('compare');
    expect(degRes.spec.status).toBe('degraded');
    expect(degRes.spec.edges).toEqual([]);
    expect(degRes.spec.layout).toBeDefined();
    expect(degRes.svg).toContain('降级');
  });

  it('D9-2：sequence 提供不完整 timeOrder 必判 C3 违规并触发重写；完整 timeOrder 通过', async () => {
    const incomplete = JSON.stringify({
      kind: 'sequence',
      title: '不完整时序',
      caption: '测试 timeOrder 不完整。',
      nodes: [
        { id: 'a', label: '读取目的地址', shape: 'rect' },
        { id: 'b', label: '最长前缀匹配', shape: 'rect' },
      ],
      edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
      timeOrder: ['a'],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });
    const complete = JSON.stringify({
      kind: 'sequence',
      title: '完整时序',
      caption: '测试 timeOrder 完整覆盖。',
      nodes: [
        { id: 'a', label: '读取目的地址', shape: 'rect' },
        { id: 'b', label: '最长前缀匹配', shape: 'rect' },
      ],
      edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
      timeOrder: ['a', 'b'],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });
    const { client, prompts } = makeClient([incomplete, complete]);
    const res = await generateDiagramForNode(makeInput(), client, JOB);
    expect(res.firstPass).toBe(false);
    expect(res.usedRewrite).toBe(true);
    expect(res.degraded).toBe(false);
    expect(prompts[1]).toContain('未覆盖节点');
  });

  it('D9-4：全例外词标签 C2 为 0/0 不适用，SVG 显示「锚定不适用」而非 0/0', async () => {
    const allExc = JSON.stringify({
      kind: 'flow',
      title: '基础状态流',
      caption: '全部使用连接词。',
      nodes: [
        { id: 'a', label: '开始', shape: 'circle' },
        { id: 'b', label: '结束', shape: 'circle' },
      ],
      edges: [{ from: 'a', to: 'b', label: '成功', style: 'solid', arrow: 'normal' }],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });
    const { client } = makeClient([allExc]);
    const res = await generateDiagramForNode(makeInput(), client, JOB);
    expect(res.firstPass).toBe(true);
    expect(res.validation.anchor).toEqual({ hits: 0, total: 0, rate: 1 });
    expect(res.svg).toContain('锚定不适用');
    expect(res.svg).not.toContain('0/0');
  });

  it('预算耗尽或缺失客户端时零 LLM 调用直接产出 D9-6 degraded 图表', async () => {
    const spy = vi.fn();
    const res = await generateDiagramForNode(
      makeInput({ budgetExhausted: true }),
      { request: spy },
      JOB,
    );
    expect(spy).not.toHaveBeenCalled();
    expect(res.llmCalls).toBe(0);
    expect(res.degraded).toBe(true);
    expect(res.spec.status).toBe('degraded');
    expect(res.spec.kind).toBe('compare');
  });

  it('extractAnchorCandidates 仅输出 2–18 字符且逐字出自讲义或术语表的短候选', () => {
    const input = makeInput({
      node: {
        ...makeInput().node,
        terms: [
          { term: '最长前缀匹配', def: '选择掩码最长的匹配表项' },
          { term: 'This Is A Very Long English Term Over Eighteen Chars', def: '过长术语' },
        ],
      },
    });
    const lectureText = `${input.lecture.tldr}\n${input.lecture.outline.map((s) => `${s.title}\n${s.body}`).join('\n')}`;
    const cands = extractAnchorCandidates(input.lecture, input.node.terms, lectureText);
    expect(cands.length).toBeGreaterThanOrEqual(3);
    expect(cands).toContain('最长前缀匹配');
    expect(cands.some((c) => [...c].length > 18)).toBe(false);
    expect(cands.some((c) => c.includes('Very Long English'))).toBe(false);
  });

  it('runS11Batch 统计一次通过率与降级率并保证 I9（无遗漏）', async () => {
    const ok = JSON.stringify({
      kind: 'flow',
      title: '路由表查找',
      caption: '说明路由表查找步骤。',
      nodes: [
        { id: 'a', label: '读取目的地址', shape: 'rect' },
        { id: 'b', label: '最长前缀匹配', shape: 'rect' },
      ],
      edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
      evidence: [{ page: 1, blocks: ['b2'] }],
    });
    const { client } = makeClient([ok, new Error('LLM_DOWN'), new Error('LLM_DOWN')]);
    const batch = await runS11Batch(
      [makeInput(), makeInput({ node: { ...makeInput().node, id: 'n2' } })],
      client,
      JOB,
      { concurrency: 1 },
    );
    expect(batch.total).toBe(2);
    expect(batch.firstPassCount).toBe(1);
    expect(batch.degradedCount).toBe(1);
    expect(batch.firstPassRate).toBe(0.5);
    expect(batch.degradedRate).toBe(0.5);
    expect(batch.results.every((r) => r.spec.status === 'verified' || r.spec.status === 'degraded')).toBe(true);
  });
});
