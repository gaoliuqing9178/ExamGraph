import type { DocPage, Lecture } from '@examgraph/schema';
import { LectureSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope, StageClient } from '../index.js';
import {
  ModelFailure,
  S8_PROMPT_VERSION,
  collectSourceMaterial,
  generateLecture,
  hasMarkdownStructure,
  runS8Batch,
  type S8Input,
  type S8NodeInput,
} from '../index.js';

const page = (docId: string, pageNo: number, blocks: DocPage['blocks']): DocPage => ({
  docId,
  page: pageNo,
  kind: 'pptx',
  width: 1280,
  height: 720,
  hasTextLayer: true,
  blocks,
});

const pages: DocPage[] = [
  page('d1', 1, [
    {
      id: 'b1',
      kind: 'text',
      order: 0,
      text: 'OSPF is a link-state routing protocol. Link-state routers flood LSAs and run Dijkstra to build the shortest-path tree.',
    },
    {
      id: 'b2',
      kind: 'text',
      order: 1,
      text: 'The OSPF cost metric is 10^8 / bandwidth, so faster links have lower cost.',
    },
    {
      id: 'b3',
      kind: 'note',
      order: -1,
      role: 'note',
      text: 'Exam tip: remember LSAs and Dijkstra for OSPF.',
    },
  ]),
  page('d1', 2, [
    {
      id: 'b4',
      kind: 'text',
      order: 0,
      text: 'Each area connects to the backbone area 0 through an area border router (ABR).',
    },
  ]),
  page('d2', 1, [{ id: 'x1', kind: 'text', order: 0, text: 'Other document OSPF text.' }]),
];

function ospfNode(overrides: Partial<S8NodeInput> = {}): S8NodeInput {
  return {
    id: 'n-ospf',
    chapterId: 'ch1',
    title: 'OSPF link-state routing',
    summary: 'OSPF floods link-state advertisements and runs Dijkstra.',
    nodeType: 'concept',
    difficulty: 3,
    terms: [
      { term: 'OSPF', def: 'Open Shortest Path First' },
      { term: 'LSA', def: 'Link-state advertisement' },
      { term: 'Dijkstra' },
      { term: 'link-state' },
      { term: 'area border router' },
    ],
    pageSpan: { docId: 'd1', from: 1, to: 2 },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    ...overrides,
  };
}

function makeInput(overrides: Partial<S8Input> = {}): S8Input {
  return {
    node: ospfNode(),
    pages,
    prerequisites: [{ nodeId: 'n-intro', title: 'Routing basics', summary: 'Routers forward packets.' }],
    glossary: [{ term: 'backbone area', def: 'Area 0' }],
    courseName: 'TCP/IP',
    ...overrides,
  };
}

function validRawLecture() {
  return {
    tldr: 'OSPF is a link-state protocol that floods LSAs and runs Dijkstra.',
    outline: [
      {
        id: 's1',
        title: 'Link-state basics',
        body: 'OSPF floods LSAs to every router. Each router runs Dijkstra to build the shortest-path tree.',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
      {
        id: 's2',
        title: 'Cost metric',
        body: 'OSPF cost is 10^8 / bandwidth, so faster links have lower cost.',
        evidence: [{ page: 1, blocks: ['b2'] }],
      },
      {
        id: 's3',
        title: 'Areas',
        body: 'Every area connects to backbone area 0 through an area border router.',
        evidence: [{ page: 2, blocks: ['b4'] }],
      },
    ],
    pitfalls: [
      'OSPF is not a distance-vector protocol.',
      'Cost is inversely related to bandwidth.',
    ],
    memoryHook: 'Flood LSAs, run Dijkstra.',
    selfCheck: [
      'What does OSPF flood?',
      'Which algorithm builds the shortest-path tree?',
      'Why does higher bandwidth lower cost?',
    ],
  };
}

const job = { courseId: 'c1', jobId: 'j1' };

interface Captured {
  scope: Scope;
  req: LLMRequest<unknown>;
}

function stubClient(
  handler: (req: LLMRequest<unknown>, scope: Scope) => unknown | Promise<unknown>,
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
        usage: { promptTokens: 100, completionTokens: 50 },
        latencyMs: 0,
      };
    },
  };
  return { client, requests };
}

function missingEvidenceCount(lecture: Lecture, refs: ReadonlyMap<number, ReadonlySet<string>>): number {
  let missing = 0;
  for (const section of lecture.outline) {
    let legal = 0;
    for (const item of section.evidence) {
      if (item.docId !== 'd1') continue;
      const allowed = refs.get(item.page);
      if (allowed === undefined) continue;
      if (item.blocks.length > 0 && item.blocks.every((blockId) => allowed.has(blockId))) legal += 1;
    }
    if (legal === 0) missing += 1;
  }
  return missing;
}

describe('AGENT-08 S8 讲义生成与校验', () => {
  it('正常生成：通过 LectureSchema，逐段合法证据缺失数 0，Markdown 清洗后可朗读，prompt 含先修与术语', async () => {
    const { client, requests } = stubClient(() => validRawLecture());
    const material = collectSourceMaterial(ospfNode(), pages);
    const result = await generateLecture(makeInput(), client, job);

    expect(result.promptVersion).toBe(S8_PROMPT_VERSION);
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);
    expect(result.lecture.status).toBe('verified');
    expect(result.coverage.sourceCoverage).toBeGreaterThanOrEqual(0.6);
    expect(missingEvidenceCount(result.lecture, material.allowedRefs)).toBe(0);
    expect(result.llmCalls).toBe(1);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.req.tier).toBe('reasoning');
    expect(requests[0]?.req.user).toContain('Routing basics');
    expect(requests[0]?.req.user).toContain('Routers forward packets.');
    expect(requests[0]?.req.user).toContain('backbone area');
    expect(requests[0]?.req.user).toContain('[doc=d1 page=1 block=b1');
    // 证据带 docId 且只引用真实块
    expect(result.lecture.outline[0]?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['b1'] },
    ]);

    // 同输入两次生成 contentHash 稳定
    const { client: client2 } = stubClient(() => validRawLecture());
    const again = await generateLecture(makeInput(), client2, job);
    expect(again.lecture.contentHash).toBe(result.lecture.contentHash);
    expect(again.lecture.contentHash).toHaveLength(64);
  });

  it('AC2：模型给出非法证据时过滤并回填真实源块；每段至少 1 条合法证据', async () => {
    const raw = validRawLecture();
    raw.outline[1] = {
      ...raw.outline[1]!,
      evidence: [{ page: 9, blocks: ['ghost-block'] }],
    };
    const { client } = stubClient(() => raw);
    const material = collectSourceMaterial(ospfNode(), pages);
    const result = await generateLecture(makeInput(), client, job);
    expect(missingEvidenceCount(result.lecture, material.allowedRefs)).toBe(0);
    expect(result.lecture.outline[1]?.evidence.length).toBeGreaterThanOrEqual(1);
    expect(
      (result.lecture.outline[1]?.evidence ?? []).every(
        (item) =>
          item.docId === 'd1' &&
          (material.allowedRefs.get(item.page) ?? new Set()).has(item.blocks[0] ?? ''),
      ),
    ).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('证据'))).toBe(true);
  });

  it('AC3：标题、列表、强调、代码标记被清理，术语、数学与标点保留', async () => {
    const raw = validRawLecture();
    raw.outline[1] = {
      ...raw.outline[1]!,
      body: [
        '## 成本公式',
        '- **OSPF** 使用 `cost = 10^8 / bandwidth`',
        '1. 链路越快，cost 越低，且 α ≤ β、O(n)。',
      ].join('\n'),
    };
    const { client } = stubClient(() => raw);
    const result = await generateLecture(makeInput(), client, job);
    const body = result.lecture.outline[1]?.body ?? '';
    expect(hasMarkdownStructure(body)).toBe(false);
    expect(body).not.toContain('**');
    expect(body).not.toContain('`');
    expect(body).not.toMatch(/^\s*#{1,6}\s+/m);
    expect(body).toContain('OSPF');
    expect(body).toContain('cost = 10^8 / bandwidth');
    expect(body).toContain('α ≤ β');
    expect(body).toContain('O(n)');
    for (const section of result.lecture.outline) {
      expect(hasMarkdownStructure(section.body)).toBe(false);
    }
  });

  it('AC4：模型不可用时降级为含原页证据的原文大纲，LectureSchema 合法且逐段可回查', async () => {
    const material = collectSourceMaterial(ospfNode(), pages);
    const { client } = stubClient(() => new ModelFailure('LLM_UPSTREAM_ERROR'));
    const result = await generateLecture(makeInput(), client, job);
    const lecture = result.lecture;
    expect(LectureSchema.safeParse(lecture).success).toBe(true);
    expect(lecture.status).toBe('degraded');
    expect(lecture.outline.length).toBeGreaterThanOrEqual(3);
    expect(lecture.outline.length).toBeLessThanOrEqual(6);
    expect(lecture.pitfalls.length).toBeGreaterThanOrEqual(2);
    expect(lecture.pitfalls.length).toBeLessThanOrEqual(4);
    expect(lecture.selfCheck).toHaveLength(3);
    expect(missingEvidenceCount(lecture, material.allowedRefs)).toBe(0);
    for (const section of lecture.outline) {
      expect(section.body.trim()).not.toBe('');
      expect(section.evidence.length).toBeGreaterThanOrEqual(1);
      for (const item of section.evidence) {
        expect(item.docId).toBe('d1');
        const allowed = material.allowedRefs.get(item.page);
        expect(allowed).toBeDefined();
        for (const blockId of item.blocks) expect(allowed?.has(blockId)).toBe(true);
      }
    }
    expect(result.degraded).toBe(true);
    expect(result.degradedReason).toContain('LLM_UPSTREAM_ERROR');
    expect(result.warnings.some((warning) => warning.includes('原文大纲'))).toBe(true);
    expect(result.llmCalls).toBe(1);
  });

  it('AC4：超预算时降级为原文大纲；budgetExhausted 标志不调用模型', async () => {
    const material = collectSourceMaterial(ospfNode(), pages);
    const { client, requests } = stubClient(() => new ModelFailure('TOKEN_BUDGET_EXCEEDED'));
    const failed = await generateLecture(makeInput(), client, job);
    expect(failed.lecture.status).toBe('degraded');
    expect(missingEvidenceCount(failed.lecture, material.allowedRefs)).toBe(0);
    expect(failed.degradedReason).toContain('TOKEN_BUDGET_EXCEEDED');
    expect(requests).toHaveLength(1);

    let calls = 0;
    const counting = stubClient(() => {
      calls += 1;
      return validRawLecture();
    });
    const skipped = await generateLecture(
      makeInput({ budgetExhausted: true }),
      counting.client,
      job,
    );
    expect(calls).toBe(0);
    expect(skipped.llmCalls).toBe(0);
    expect(skipped.lecture.status).toBe('degraded');
    expect(missingEvidenceCount(skipped.lecture, material.allowedRefs)).toBe(0);
    expect(skipped.lecture.outline.length).toBeGreaterThanOrEqual(3);
  });

  it('AC4：短源页（单块一句话）仍按 3–6 段原文大纲交付，逐段证据合法', async () => {
    const shortPages: DocPage[] = [
      page('d1', 1, [{ id: 'only', kind: 'text', order: 0, text: 'OSPF uses LSAs.' }]),
    ];
    const node = ospfNode({
      pageSpan: { docId: 'd1', from: 1, to: 1 },
      evidence: [{ docId: 'd1', page: 1, blocks: ['only'] }],
    });
    const material = collectSourceMaterial(node, shortPages);
    const { client } = stubClient(() => new ModelFailure('TOKEN_BUDGET_EXCEEDED'));
    const result = await generateLecture(
      { node, pages: shortPages, prerequisites: [], glossary: [] },
      client,
      job,
    );
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);
    expect(result.lecture.status).toBe('degraded');
    expect(result.lecture.outline.length).toBeGreaterThanOrEqual(3);
    expect(result.lecture.outline.length).toBeLessThanOrEqual(6);
    expect(missingEvidenceCount(result.lecture, material.allowedRefs)).toBe(0);
    for (const section of result.lecture.outline) {
      expect(section.body.trim()).not.toBe('');
      expect(section.evidence).toEqual([{ docId: 'd1', page: 1, blocks: ['only'] }]);
    }
  });

  it('AC5：定向重写只替换未达标段，达标段逐字段保持不变', async () => {
    const initial = validRawLecture();
    initial.outline = [
      {
        id: 's1',
        title: 'Anchor',
        body: 'OSPF floods LSAs and runs Dijkstra on the link-state database.',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
      {
        id: 's2',
        title: 'Ungrounded A',
        body: '这是一段没有任何术语的无关内容。',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
      {
        id: 's3',
        title: 'Ungrounded B',
        body: '另一段缺少术语依据的内容。',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
    ];
    const rewrite = {
      sections: [
        {
          id: 's2',
          title: 'Rewritten A',
          body: 'Each area connects to the backbone area through an area border router.',
          evidence: [{ page: 2, blocks: ['b4'] }],
        },
        {
          id: 's3',
          title: 'Rewritten B',
          body: 'OSPF floods LSAs so every router can run Dijkstra.',
          evidence: [{ page: 1, blocks: ['b1'] }],
        },
      ],
    };
    const { client, requests } = stubClient((_req, scope) => {
      if (scope.stepKey.endsWith(':rewrite')) return rewrite;
      return initial;
    });
    const result = await generateLecture(makeInput(), client, job);
    expect(requests).toHaveLength(2);
    const rewriteReq = requests[1]?.req;
    expect(rewriteReq?.tier).toBe('reasoning');
    expect(rewriteReq?.user).toContain('id=s2');
    expect(rewriteReq?.user).toContain('id=s3');
    expect(rewriteReq?.user).not.toContain('id=s1');
    expect(result.usedRewrite).toBe(true);
    expect(result.stats.rewrittenSectionIds).toEqual(['s2', 's3']);
    expect(result.llmCalls).toBe(2);

    const outline = result.lecture.outline;
    expect(outline).toHaveLength(3);
    // 达标段与首轮（清洗后）完全一致
    expect(outline[0]).toEqual({
      id: 's1',
      title: 'Anchor',
      body: 'OSPF floods LSAs and runs Dijkstra on the link-state database.',
      evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    });
    expect(outline[1]).toMatchObject({
      id: 's2',
      title: 'Rewritten A',
      body: 'Each area connects to the backbone area through an area border router.',
      evidence: [{ docId: 'd1', page: 2, blocks: ['b4'] }],
    });
    expect(outline[2]).toMatchObject({ id: 's3', title: 'Rewritten B' });
    expect(result.coverage.sourceCoverage).toBe(1);
    expect(result.lecture.status).toBe('verified');
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);
  });

  it('AC5：定向重写一次后仍不达标进入 degraded，且不再发起第三次调用', async () => {
    const initial = validRawLecture();
    initial.outline = [
      {
        id: 's1',
        title: 'Anchor',
        body: 'OSPF floods LSAs and runs Dijkstra.',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
      {
        id: 's2',
        title: 'Ungrounded A',
        body: '没有术语的段落甲。',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
      {
        id: 's3',
        title: 'Ungrounded B',
        body: '没有术语的段落乙。',
        evidence: [{ page: 1, blocks: ['b1'] }],
      },
    ];
    const { client, requests } = stubClient((_req, scope) => {
      if (scope.stepKey.endsWith(':rewrite')) {
        return {
          sections: [
            { id: 's2', title: 'Still bad', body: '仍然没有依据', evidence: [{ page: 1, blocks: ['b1'] }] },
            { id: 's3', title: 'Still bad 2', body: '仍然没有依据二', evidence: [{ page: 1, blocks: ['b1'] }] },
          ],
        };
      }
      return initial;
    });
    const result = await generateLecture(makeInput(), client, job);
    expect(requests).toHaveLength(2);
    expect(result.usedRewrite).toBe(true);
    expect(result.lecture.status).toBe('degraded');
    expect(result.coverage.sourceCoverage).toBeLessThan(0.6);
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);
  });

  it('计算/推导型节点要求 workedExample：缺失时触发一次补全并校验证据', async () => {
    const calcNode = ospfNode({ id: 'n-cost', nodeType: 'calculation', title: 'OSPF cost calculation' });
    const initial = validRawLecture();
    const noExample = { ...initial };
    const repairExample = {
      workedExample: {
        stem: 'A link has bandwidth 100 Mbps. What is its OSPF cost?',
        steps: [
          { text: 'Use the formula cost = 10^8 / bandwidth.' },
          { text: 'Convert 100 Mbps to 10^8 bits per second.' },
          { text: 'Divide 10^8 by 10^8.' },
        ],
        answer: '1',
        evidence: [{ page: 1, blocks: ['b2'] }],
      },
    };
    const { client, requests } = stubClient((_req, scope) => {
      if (scope.stepKey.endsWith(':worked-example')) return repairExample;
      return noExample;
    });
    const result = await generateLecture({ node: calcNode, pages, prerequisites: [], glossary: [] }, client, job);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.req.user).toContain('workedExample');
    expect(result.workedExampleRepaired).toBe(true);
    expect(result.lecture.workedExample).toBeDefined();
    expect(result.lecture.workedExample?.steps).toHaveLength(3);
    expect(result.lecture.workedExample?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['b2'] },
    ]);
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);

    // 正常返回 workedExample 时不额外调用
    const withExample = { ...validRawLecture(), workedExample: repairExample.workedExample };
    const normal = stubClient(() => withExample);
    const ok = await generateLecture({ node: calcNode, pages, prerequisites: [], glossary: [] }, normal.client, job);
    expect(normal.requests).toHaveLength(1);
    expect(ok.workedExampleRepaired).toBe(false);
    expect(ok.lecture.workedExample).toBeDefined();
  });

  it('批量生成按节点产出 Lecture，并汇总均值与状态', async () => {
    const { client } = stubClient(() => validRawLecture());
    const input = {
      nodes: [ospfNode({ id: 'n-a' }), ospfNode({ id: 'n-b', title: 'OSPF areas' })],
      pages,
      glossary: [],
      prerequisites: {},
    };
    const result = await runS8Batch(input, client, job);
    expect(result.lectures).toHaveLength(2);
    expect(result.lectures.every((item) => LectureSchema.safeParse(item.lecture).success)).toBe(true);
    expect(result.lectures.map((item) => item.lecture.nodeId)).toEqual(['n-a', 'n-b']);
    expect(result.stats.nodeCount).toBe(2);
    expect(result.stats.verified).toBe(2);
    expect(result.stats.degraded).toBe(0);
    expect(result.stats.meanSourceCoverage).toBeGreaterThanOrEqual(0.75);
    expect(result.stats.llmCalls).toBe(2);
  });

  it('GATE-02 回归：模型对可选字段返回 null 或空字符串时规范化接受而非触发 INVALID_OUTPUT 降级', async () => {
    const rawWithNulls = {
      ...validRawLecture(),
      workedExample: null,
      memoryHook: '',
      outline: validRawLecture().outline.map((sec, idx) => ({
        ...sec,
        formula: idx === 0 ? '' : null,
        speech: idx === 0 ? null : '   ',
      })),
    };
    const { client } = stubClient((req) => {
      // 模拟 LLMClient 内部对 req.schema 的 safeParse 行为
      const parsed = req.schema.safeParse(rawWithNulls);
      if (!parsed.success) throw new ModelFailure('INVALID_OUTPUT');
      return parsed.data;
    });
    const result = await generateLecture(makeInput(), client, job);
    expect(result.degraded).toBe(false);
    expect(result.lecture.status).toBe('verified');
    expect(result.lecture.workedExample).toBeUndefined();
    expect(result.lecture.memoryHook).toBeUndefined();
    expect(result.lecture.outline[0]?.formula).toBeUndefined();
    expect(result.lecture.outline[0]?.speech).toBeUndefined();
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);
  });

  it('GATE-02 回归：降级大纲去重图示重复标签、不拆出单字表头段、单段长度有上限且均衡', async () => {
    const noisyBlocks: DocPage['blocks'] = [
      { id: 'sp1', kind: 'text', order: 0, text: 'Bridges and Layer 2 switches' },
      { id: 'sp2', kind: 'text', order: 1, text: 'Element' },
      { id: 'sp3', kind: 'text', order: 2, text: 'Addresses' },
      { id: 'sp4', kind: 'text', order: 3, text: 'A' },
      { id: 'sp5', kind: 'text', order: 4, text: '7 Application 7 Application 7 Application 7 Application 6 Presentation 6 Presentation' },
      ...Array.from({ length: 18 }, (_, i) => ({
        id: `sp${10 + i}`,
        kind: 'text' as const,
        order: 10 + i,
        text: `Segment ${i + 1}: OSPF routers exchange LSAs and switches forward Ethernet frames using MAC tables. `.repeat(6).trim(),
      })),
    ];
    const noisyPages: DocPage[] = [page('d1', 1, noisyBlocks)];
    const node = ospfNode({
      id: 'n-noisy',
      pageSpan: { docId: 'd1', from: 1, to: 1 },
      evidence: [{ docId: 'd1', page: 1, blocks: ['sp1'] }],
    });
    const { client } = stubClient(() => new ModelFailure('LLM_UPSTREAM_ERROR'));
    const result = await generateLecture({ node, pages: noisyPages }, client, job);
    expect(result.lecture.status).toBe('degraded');
    expect(result.lecture.outline.length).toBeGreaterThanOrEqual(3);
    expect(result.lecture.outline.length).toBeLessThanOrEqual(6);
    for (const sec of result.lecture.outline) {
      expect(sec.body.trim().length).toBeGreaterThan(20);
      expect(sec.body.length).toBeLessThanOrEqual(1250);
      expect(sec.body).not.toContain('7 Application 7 Application');
      expect(sec.body).not.toContain('6 Presentation 6 Presentation');
      expect(sec.evidence.length).toBeGreaterThanOrEqual(1);
    }
    expect(LectureSchema.safeParse(result.lecture).success).toBe(true);
  });

  it('GATE-02 回归：formula 清洗 \\text{\\mu} 与误塞的 CLI \\n 片段', async () => {
    const raw = {
      ...validRawLecture(),
      outline: validRawLecture().outline.map((sec, idx) =>
        idx === 0
          ? { ...sec, formula: '30 \\text{ \\mu s}' }
          : idx === 1
            ? { ...sec, formula: 'interface Serial0/0\\n ip unnumbered Loopback0' }
            : sec,
      ),
    };
    const { client } = stubClient(() => raw);
    const result = await generateLecture(makeInput(), client, job);
    expect(result.lecture.outline[0]?.formula).toBe('30 \\text{ μs}');
    expect(result.lecture.outline[1]?.formula).toBeUndefined();
  });

  it('GATE-02 回归：formula 剥离外层 $...$ 与 $$...$$ 定界符', async () => {
    const raw = {
      ...validRawLecture(),
      outline: validRawLecture().outline.map((sec, idx) =>
        idx === 0
          ? { ...sec, formula: '$2^6 - 2 = 62$' }
          : idx === 1
            ? { ...sec, formula: '$$\\text{Size} = 2^{32-p}$$' }
            : sec,
      ),
    };
    const { client } = stubClient(() => raw);
    const result = await generateLecture(makeInput(), client, job);
    expect(result.lecture.outline[0]?.formula).toBe('2^6 - 2 = 62');
    expect(result.lecture.outline[1]?.formula).toBe('\\text{Size} = 2^{32-p}');
  });

  it('AGENT-08 r3 AC4 回归：短标签后紧邻尾部大块（n-ecmp R2 与 A/B/C/D 嘈杂页）不产出 1–2 字符孤立碎段', async () => {
    const ecmpBlocks: DocPage['blocks'] = [
      { id: 'sp1', kind: 'text', order: 0, text: 'ECMP distributes traffic across equal-cost routes using flow hashing. '.repeat(7).trim() },
      { id: 'sp2', kind: 'text', order: 1, text: 'Load sharing prevents polarization when tuple hashing includes ports. '.repeat(4).trim() },
      { id: 'sp6', kind: 'text', order: 2, text: 'R2' },
      { id: 'note!sp3', kind: 'note', order: -1, role: 'note', text: 'Speaker note explaining why equal-cost multipath improves utilization without loops. '.repeat(8).trim() },
    ];
    const ecmpNode = ospfNode({ id: 'n-ecmp-r', pageSpan: { docId: 'd1', from: 114, to: 114 }, evidence: [{ docId: 'd1', page: 114, blocks: ['sp1'] }] });
    const { client } = stubClient(() => new ModelFailure('LLM_UPSTREAM_ERROR'));
    const ecmpRes = await generateLecture({ node: ecmpNode, pages: [page('d1', 114, ecmpBlocks)] }, client, job);
    expect(ecmpRes.lecture.status).toBe('degraded');
    expect(ecmpRes.lecture.outline.length).toBeGreaterThanOrEqual(3);
    expect(ecmpRes.lecture.outline.length).toBeLessThanOrEqual(6);
    for (const sec of ecmpRes.lecture.outline) {
      expect(sec.body.trim().length).toBeGreaterThanOrEqual(20);
    }

    const abcdBlocks: DocPage['blocks'] = [
      { id: 'sp1', kind: 'text', order: 0, text: 'Router Router Router Switch Switch' },
      { id: 'sp2', kind: 'text', order: 1, text: 'A' },
      { id: 'sp3', kind: 'text', order: 2, text: 'B' },
      { id: 'sp4', kind: 'text', order: 3, text: 'C' },
      { id: 'sp5', kind: 'text', order: 4, text: 'D' },
      { id: 'sp6', kind: 'text', order: 5, text: 'Router Switch' },
      { id: 'sp7', kind: 'text', order: 6, text: 'Long explanation of routing tables, forwarding behavior, and packet headers. '.repeat(30).trim() },
    ];
    const noisyNode = ospfNode({ id: 'n-abcd', pageSpan: { docId: 'd1', from: 1, to: 1 }, evidence: [{ docId: 'd1', page: 1, blocks: ['sp1'] }] });
    const noisyRes = await generateLecture({ node: noisyNode, pages: [page('d1', 1, abcdBlocks)] }, client, job);
    expect(noisyRes.lecture.status).toBe('degraded');
    expect(noisyRes.lecture.outline.length).toBeGreaterThanOrEqual(3);
    expect(noisyRes.lecture.outline.length).toBeLessThanOrEqual(6);
    for (const sec of noisyRes.lecture.outline) {
      expect(sec.body.trim().length).toBeGreaterThanOrEqual(20);
      expect(sec.body.length).toBeLessThanOrEqual(1200);
    }
  });
});
