import type { DocPage, QuizItem } from '@examgraph/schema';
import { QuizItemValidatedSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope, StageClient } from '../index.js';
import {
  ModelFailure,
  S9_PROMPT_VERSION,
  answersAgree,
  defaultNumericTolerance,
  generateQuizForNode,
  runS9Batch,
  type S9NodeInput,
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
      text: 'IPv4 prefix /26 provides 64 addresses; usable hosts = 2^6 - 2 = 62.',
    },
  ]),
  page('d1', 2, [
    {
      id: 'b2',
      kind: 'text',
      order: 0,
      text: 'OSPF floods link-state advertisements (LSAs) so routers share topology.',
    },
  ]),
  page('d1', 3, [
    { id: 'b3', kind: 'text', order: 0, text: 'Binary 1011 equals decimal 11.' },
  ]),
];

function calcNode(overrides: Partial<S9NodeInput> = {}): S9NodeInput {
  return {
    id: 'n-cidr',
    chapterId: 'ch1',
    title: 'IPv4 subnetting /26',
    summary: 'A /26 IPv4 prefix has 62 usable host addresses.',
    nodeType: 'calculation',
    difficulty: 3,
    terms: [{ term: 'IPv4' }, { term: 'usable hosts' }],
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    ...overrides,
  };
}

function conceptNode(overrides: Partial<S9NodeInput> = {}): S9NodeInput {
  return {
    id: 'n-ospf',
    chapterId: 'ch1',
    title: 'OSPF link-state flooding',
    summary: 'OSPF floods LSAs so routers share topology.',
    nodeType: 'concept',
    difficulty: 2,
    terms: [{ term: 'OSPF' }, { term: 'LSA' }],
    pageSpan: { docId: 'd1', from: 2, to: 2 },
    evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    ...overrides,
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
        usage: { promptTokens: 80, completionTokens: 40 },
        latencyMs: 0,
      };
    },
  };
  return { client, requests };
}

const secretExplanation = 'SECRET_EXPLANATION_XYZ：OSPF 通过泛洪 LSA 共享拓扑，所以选 A。';

function generatedSingleChoice() {
  return {
    questions: [
      {
        qtype: 'single_choice',
        stem: 'Which protocol floods LSAs to share topology?',
        options: [
          { key: 'A', text: 'OSPF' },
          { key: 'B', text: 'ARP' },
          { key: 'C', text: 'DNS' },
          { key: 'D', text: 'ICMP' },
        ],
        answerKey: 'A',
        explanation: secretExplanation,
        evidence: [{ page: 2, blocks: ['b2'] }],
      },
    ],
  };
}

function manualItem(overrides: Partial<QuizItem> = {}): QuizItem {
  return {
    id: 'q-manual-1',
    courseId: 'c1',
    chapterId: 'ch1',
    nodeId: 'n-ospf',
    qtype: 'single_choice',
    stem: 'Which protocol floods LSAs?',
    options: [
      { key: 'A', text: 'OSPF' },
      { key: 'B', text: 'DNS' },
    ],
    answerKey: 'A',
    explanation: 'OSPF floods LSAs.',
    evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    trustTier: 'human_verified',
    usage: 'diagnostic',
    ...overrides,
  };
}

describe('AGENT-08 S9 题库生成与准入', () => {
  it('数值题默认绝对容差 max(0.01, |标准答案| × 0.01)', () => {
    expect(defaultNumericTolerance('62')).toBeCloseTo(0.62, 10);
    expect(defaultNumericTolerance('0')).toBe(0.01);
    expect(defaultNumericTolerance('-200')).toBe(2);
    expect(defaultNumericTolerance('1.5')).toBeCloseTo(0.015, 10);
    expect(defaultNumericTolerance('-0.4')).toBe(0.01);
  });

  it('答案一致性：单选/判断规范化后比较，数值按数值相等比较', () => {
    expect(answersAgree('single_choice', 'a', 'A')).toBe(true);
    expect(answersAgree('single_choice', 'A', 'B')).toBe(false);
    expect(answersAgree('true_false', 'True', 'true')).toBe(true);
    expect(answersAgree('true_false', 'true', 'false')).toBe(false);
    expect(answersAgree('numeric_fill', '62.0', '62')).toBe(true);
    expect(answersAgree('numeric_fill', '62.1', '62')).toBe(false);
    expect(answersAgree('numeric_fill', 'abc', '62')).toBe(false);
  });

  it('AC6 模板题：计算型优先参数化模板，不调用模型，CIDR 与进制模板均可判分', async () => {
    let calls = 0;
    const { client } = stubClient(() => {
      calls += 1;
      return generatedSingleChoice();
    });
    const result = await generateQuizForNode(
      { courseId: 'c1', node: calcNode(), pages, usage: 'inline' },
      client,
      job,
    );
    expect(calls).toBe(0);
    expect(result.promptVersion).toBe(S9_PROMPT_VERSION);
    expect(result.llmCalls).toBe(0);
    expect(result.degraded).toBe(false);
    expect(result.items).toHaveLength(1);
    const item = result.items[0]!;
    expect(item.trustTier).toBe('template_generated');
    expect(item.usage).toBe('inline');
    expect(item.qtype).toBe('numeric_fill');
    expect(item.answerKey).toBe('62');
    expect(item.numericTolerance).toBeCloseTo(0.62, 10);
    expect(item.evidence).toEqual([{ docId: 'd1', page: 1, blocks: ['b1'] }]);
    expect(item.explanation).toContain('62');
    expect(QuizItemValidatedSchema.safeParse(item).success).toBe(true);
    expect(result.stats.templateCount).toBe(1);
    expect(result.stats.llmCalls).toBe(0);
    expect(result.openSelfChecks).toEqual([]);

    const binary = await generateQuizForNode(
      {
        courseId: 'c1',
        node: calcNode({
          id: 'n-binary',
          title: 'Binary conversion',
          pageSpan: { docId: 'd1', from: 3, to: 3 },
          evidence: [{ docId: 'd1', page: 3, blocks: ['b3'] }],
        }),
        pages,
        usage: 'selfcheck',
      },
      undefined,
      job,
    );
    expect(binary.items).toHaveLength(1);
    expect(binary.items[0]).toMatchObject({
      qtype: 'numeric_fill',
      answerKey: '11',
      trustTier: 'template_generated',
      usage: 'selfcheck',
      evidence: [{ docId: 'd1', page: 3, blocks: ['b3'] }],
    });
    expect(binary.items[0]?.numericTolerance).toBeCloseTo(0.11, 10);
  });

  it('AC6 回归：普通概念节点日期/分数文本不误触 IPv4 模板，应走 AI 或 L0 开放自检', async () => {
    const uploadPages: DocPage[] = [
      page('u1', 8, [
        {
          id: 'p8',
          kind: 'text',
          order: 0,
          text: 'The exam is on 2026/12/21 and the score weight is 1/2.',
        },
      ]),
    ];
    const dateNode: S9NodeInput = {
      id: 'u-date',
      chapterId: 'ch1',
      title: 'Exam date and score weight',
      summary: 'The exam is on 2026/12/21 and the score weight is 1/2.',
      nodeType: 'concept',
      difficulty: 1,
      terms: [{ term: 'exam' }],
      pageSpan: { docId: 'u1', from: 8, to: 8 },
      evidence: [{ docId: 'u1', page: 8, blocks: ['p8'] }],
    };

    // 无模型客户端：不得产出模板题，降级开放自检
    const l0 = await generateQuizForNode(
      { courseId: 'upload-course', node: dateNode, pages: uploadPages, usage: 'diagnostic' },
      undefined,
      job,
    );
    expect(l0.items).toEqual([]);
    expect(l0.stats.templateCount).toBe(0);
    expect(l0.degraded).toBe(true);
    expect(l0.openSelfChecks.length).toBeGreaterThanOrEqual(1);
    expect(l0.openSelfChecks.every((item) => item.scoring === 'unscored')).toBe(true);

    // 即使是计算型节点，日期/分数也不得被裸正则误判为 IPv4 前缀
    const calcDate = await generateQuizForNode(
      {
        courseId: 'upload-course',
        node: { ...dateNode, id: 'u-date-calc', nodeType: 'calculation' },
        pages: uploadPages,
        usage: 'diagnostic',
      },
      undefined,
      job,
    );
    expect(calcDate.items).toEqual([]);
    expect(calcDate.stats.templateCount).toBe(0);
    expect(calcDate.degraded).toBe(true);

    // 关键词邻近日期/分数同样不误判
    const keywordDatePages: DocPage[] = [
      page('u1', 8, [
        {
          id: 'p8',
          kind: 'text',
          order: 0,
          text: 'IPv4 prefix schedule 2026/12/21 and score 1/2.',
        },
      ]),
    ];
    const keywordDate = await generateQuizForNode(
      {
        courseId: 'upload-course',
        node: { ...dateNode, id: 'u-date-keyword', nodeType: 'calculation' },
        pages: keywordDatePages,
        usage: 'diagnostic',
      },
      undefined,
      job,
    );
    expect(keywordDate.items).toEqual([]);
    expect(keywordDate.stats.templateCount).toBe(0);

    // 有模型客户端：继续走 AI 双通道，不生成 /12 假题
    const { client, requests } = stubClient((req) => {
      if (req.tier === 'verify') return { answer: 'true' };
      return {
        questions: [
          {
            qtype: 'true_false',
            stem: 'The exam is on 2026/12/21.',
            answerKey: 'true',
            explanation: '原页写明考试日期为 2026/12/21。',
            evidence: [{ page: 8, blocks: ['p8'] }],
          },
        ],
      };
    });
    const ai = await generateQuizForNode(
      { courseId: 'upload-course', node: dateNode, pages: uploadPages, usage: 'diagnostic' },
      client,
      job,
    );
    expect(ai.stats.templateCount).toBe(0);
    expect(ai.items).toHaveLength(1);
    expect(ai.items[0]).toMatchObject({
      trustTier: 'ai_dual_verified',
      qtype: 'true_false',
      usage: 'diagnostic',
      evidence: [{ docId: 'u1', page: 8, blocks: ['p8'] }],
    });
    expect(ai.items[0]?.id).not.toContain('template-cidr');
    expect(ai.llmCalls).toBe(2);
    expect(requests).toHaveLength(2);
  });

  it('AC6 模板正例：点分四段 IPv4 /12 在推导节点仍命中，概念节点不短路模板', async () => {
    const cidrPages: DocPage[] = [
      page('d1', 4, [
        {
          id: 'b5',
          kind: 'text',
          order: 0,
          text: 'Private range 172.16.0.0/12 is reserved for local networks.',
        },
      ]),
    ];
    const derivation = await generateQuizForNode(
      {
        courseId: 'c1',
        node: calcNode({
          id: 'n-private-range',
          nodeType: 'derivation',
          title: 'Private address ranges',
          pageSpan: { docId: 'd1', from: 4, to: 4 },
          evidence: [{ docId: 'd1', page: 4, blocks: ['b5'] }],
        }),
        pages: cidrPages,
        usage: 'inline',
      },
      undefined,
      job,
    );
    expect(derivation.items).toHaveLength(1);
    expect(derivation.items[0]).toMatchObject({
      trustTier: 'template_generated',
      qtype: 'numeric_fill',
      answerKey: '1048574',
      usage: 'inline',
      evidence: [{ docId: 'd1', page: 4, blocks: ['b5'] }],
    });
    expect(derivation.items[0]?.numericTolerance).toBeCloseTo(10485.74, 2);

    // 概念节点即使含 IPv4 前缀文本也不由模板短路：无客户端时走 L0 开放自检
    const concept = await generateQuizForNode(
      {
        courseId: 'c1',
        node: calcNode({
          id: 'n-concept-ip',
          nodeType: 'concept',
          title: 'IPv4 prefix /26',
          pageSpan: { docId: 'd1', from: 1, to: 1 },
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        }),
        pages,
        usage: 'inline',
      },
      undefined,
      job,
    );
    expect(concept.stats.templateCount).toBe(0);
    expect(concept.items).toEqual([]);
    expect(concept.degraded).toBe(true);
    expect(concept.openSelfChecks.every((item) => item.scoring === 'unscored')).toBe(true);
  });

  it('AC6 人工题：准入并标 human_verified，usage 按请求写入，不调用模型', async () => {
    let calls = 0;
    const { client } = stubClient(() => {
      calls += 1;
      return generatedSingleChoice();
    });
    const result = await generateQuizForNode(
      {
        courseId: 'c1',
        node: conceptNode(),
        pages,
        usage: 'diagnostic',
        manualItems: [manualItem({ trustTier: 'ai_dual_verified', usage: 'inline' })],
      },
      client,
      job,
    );
    expect(calls).toBe(0);
    expect(result.llmCalls).toBe(0);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: 'q-manual-1',
      trustTier: 'human_verified',
      usage: 'diagnostic',
      answerKey: 'A',
    });
    expect(result.stats.manualCount).toBe(1);
    expect(result.degraded).toBe(false);
  });

  it('AC6 AI 题：通道 A 出题、verify 通道盲答一致才入库，verify 输入不含答案与解析', async () => {
    const { client, requests } = stubClient((req) => {
      if (req.tier === 'verify') return { answer: 'A' };
      return generatedSingleChoice();
    });
    const result = await generateQuizForNode(
      { courseId: 'c1', node: conceptNode(), pages, usage: 'inline' },
      client,
      job,
    );
    expect(requests).toHaveLength(2);
    expect(requests[0]?.req.tier).toBe('reasoning');
    expect(requests[1]?.req.tier).toBe('verify');
    const verifyReq = requests[1]!.req;
    expect(verifyReq.user).toContain('Which protocol floods LSAs to share topology?');
    expect(verifyReq.user).toContain('OSPF floods link-state advertisements');
    expect(verifyReq.user).not.toContain('SECRET_EXPLANATION_XYZ');
    expect(verifyReq.user.toLowerCase()).not.toContain('answerkey');
    expect(verifyReq.system).not.toContain('SECRET_EXPLANATION_XYZ');

    expect(result.items).toHaveLength(1);
    const item = result.items[0]!;
    expect(item.trustTier).toBe('ai_dual_verified');
    expect(item.usage).toBe('inline');
    expect(item.answerKey).toBe('A');
    expect(item.explanation).toContain('SECRET_EXPLANATION_XYZ');
    expect(item.evidence).toEqual([{ docId: 'd1', page: 2, blocks: ['b2'] }]);
    expect(QuizItemValidatedSchema.safeParse(item).success).toBe(true);
    expect(result.stats.aiCandidateCount).toBe(1);
    expect(result.stats.aiVerifiedCount).toBe(1);
    expect(result.stats.aiRejectedCount).toBe(0);
    expect(result.llmCalls).toBe(2);
    expect(result.degraded).toBe(false);
    expect(result.openSelfChecks).toEqual([]);
  });

  it('AC6 AI 题盲验不一致：不入库，降级为不计分的开放自检', async () => {
    const { client, requests } = stubClient((req) => {
      if (req.tier === 'verify') return { answer: 'B' };
      return generatedSingleChoice();
    });
    const result = await generateQuizForNode(
      { courseId: 'c1', node: conceptNode(), pages, usage: 'diagnostic' },
      client,
      job,
    );
    expect(requests).toHaveLength(2);
    expect(result.items).toEqual([]);
    expect(result.degraded).toBe(true);
    expect(result.stats.aiRejectedCount).toBe(1);
    expect(result.stats.aiVerifiedCount).toBe(0);
    expect(result.warnings.some((warning) => warning.includes('盲验'))).toBe(true);
    expect(result.openSelfChecks.length).toBeGreaterThanOrEqual(1);
    for (const check of result.openSelfChecks) {
      expect(check).toMatchObject({
        courseId: 'c1',
        nodeId: 'n-ospf',
        scoring: 'unscored',
      });
      expect(check.prompt.trim()).not.toBe('');
    }
    expect(result.stats.openSelfCheckCount).toBe(result.openSelfChecks.length);
  });

  it('AC6 数值 AI 题：入库前补齐绝对 numericTolerance，非法证据题被拒绝且不送盲验', async () => {
    const noTemplateNode = conceptNode({
      id: 'n-num-ai',
      title: 'Address count',
      nodeType: 'concept',
      pageSpan: { docId: 'd1', from: 2, to: 2 },
      evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    });
    let generationCall = 0;
    const { client, requests } = stubClient((req) => {
      if (req.tier === 'verify') return { answer: '62' };
      generationCall += 1;
      return {
        questions: [
          {
            qtype: 'numeric_fill',
            stem: 'How many usable hosts does an IPv4 /26 prefix provide?',
            answerKey: '62',
            explanation: '2^6 - 2 = 62.',
            evidence:
              generationCall === 1
                ? [{ page: 1, blocks: ['b1'] }]
                : [{ page: 2, blocks: ['b2'] }],
          },
        ],
      };
    });
    // 该节点源页是第 2 页，page 1 引用不在允许页范围内 → 非法证据，不送盲验
    const illegal = await generateQuizForNode(
      { courseId: 'c1', node: noTemplateNode, pages, usage: 'inline' },
      client,
      job,
    );
    expect(illegal.items).toEqual([]);
    expect(illegal.degraded).toBe(true);
    expect(illegal.stats.aiCandidateCount).toBe(1);
    expect(illegal.stats.aiRejectedCount).toBe(1);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.req.tier).toBe('reasoning');

    // 合法数值题：page 2 的 b2 为允许证据
    const validNumeric = await generateQuizForNode(
      { courseId: 'c1', node: noTemplateNode, pages, usage: 'inline' },
      client,
      job,
    );
    expect(validNumeric.items).toHaveLength(1);
    expect(validNumeric.items[0]).toMatchObject({
      qtype: 'numeric_fill',
      answerKey: '62',
      trustTier: 'ai_dual_verified',
      usage: 'inline',
      evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    });
    expect(validNumeric.items[0]?.numericTolerance).toBeCloseTo(0.62, 10);
    expect(QuizItemValidatedSchema.safeParse(validNumeric.items[0]).success).toBe(true);
    expect(requests).toHaveLength(3);
    expect(requests[2]?.req.tier).toBe('verify');
  });

  it('AC6 usage 三态区分：diagnostic / inline / selfcheck 按请求写入', async () => {
    for (const usage of ['diagnostic', 'inline', 'selfcheck'] as const) {
      const result = await generateQuizForNode(
        { courseId: 'c1', node: calcNode(), pages, usage },
        undefined,
        job,
      );
      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.usage).toBe(usage);
      expect(result.items[0]?.trustTier).toBe('template_generated');
    }
  });

  it('AC6 L0 缺题降级：模型不可用/超预算时开放自检单列且明确不判分', async () => {
    const unavailable = await generateQuizForNode(
      { courseId: 'c1', node: conceptNode({ id: 'n-ospf-2' }), pages, usage: 'inline' },
      undefined,
      job,
    );
    expect(unavailable.items).toEqual([]);
    expect(unavailable.degraded).toBe(true);
    expect(unavailable.openSelfChecks.length).toBeGreaterThanOrEqual(1);
    expect(unavailable.openSelfChecks.every((item) => item.scoring === 'unscored')).toBe(true);
    expect(unavailable.warnings.some((warning) => warning.includes('开放自检'))).toBe(true);

    let calls = 0;
    const { client } = stubClient(() => {
      calls += 1;
      return new ModelFailure('TOKEN_BUDGET_EXCEEDED');
    });
    const budget = await generateQuizForNode(
      { courseId: 'c1', node: conceptNode({ id: 'n-ospf-3' }), pages, usage: 'selfcheck' },
      client,
      job,
    );
    expect(calls).toBe(1);
    expect(budget.items).toEqual([]);
    expect(budget.degraded).toBe(true);
    expect(budget.openSelfChecks.length).toBeGreaterThanOrEqual(1);
    expect(budget.openSelfChecks.every((item) => item.scoring === 'unscored')).toBe(true);

    let skippedCalls = 0;
    const counting = stubClient(() => {
      skippedCalls += 1;
      return generatedSingleChoice();
    });
    const skipped = await generateQuizForNode(
      {
        courseId: 'c1',
        node: conceptNode({ id: 'n-ospf-4' }),
        pages,
        usage: 'inline',
        budgetExhausted: true,
      },
      counting.client,
      job,
    );
    expect(skippedCalls).toBe(0);
    expect(skipped.degraded).toBe(true);
    expect(skipped.items).toEqual([]);
    expect(skipped.openSelfChecks.every((item) => item.scoring === 'unscored')).toBe(true);
  });

  it('AC6 批量：正常模式每个主线节点至少 1 道客观题，开放自检单列', async () => {
    const { client } = stubClient((req) => {
      if (req.tier === 'verify') return { answer: 'A' };
      return generatedSingleChoice();
    });
    const result = await runS9Batch(
      {
        courseId: 'c1',
        nodes: [
          calcNode({ id: 'n-calc' }),
          conceptNode({ id: 'n-concept' }),
          calcNode({
            id: 'n-binary',
            title: 'Binary conversion',
            pageSpan: { docId: 'd1', from: 3, to: 3 },
            evidence: [{ docId: 'd1', page: 3, blocks: ['b3'] }],
          }),
        ],
        pages,
        usage: 'diagnostic',
      },
      client,
      job,
    );
    const nodeIds = new Set(result.items.map((item) => item.nodeId));
    expect(nodeIds).toEqual(new Set(['n-calc', 'n-concept', 'n-binary']));
    for (const nodeId of ['n-calc', 'n-concept', 'n-binary']) {
      const items = result.items.filter((item) => item.nodeId === nodeId);
      expect(items.length).toBeGreaterThanOrEqual(1);
      for (const item of items) {
        expect(item.usage).toBe('diagnostic');
        expect(['template_generated', 'ai_dual_verified', 'human_verified']).toContain(item.trustTier);
        expect(item.evidence.length).toBeGreaterThanOrEqual(1);
        for (const evidence of item.evidence) {
          expect(evidence.docId).toBe('d1');
          expect(evidence.blocks.length).toBeGreaterThanOrEqual(1);
        }
      }
    }
    expect(result.degradedNodeIds).toEqual([]);
    expect(result.openSelfChecks).toEqual([]);
    expect(result.items.map((item) => item.nodeId).sort()).toEqual(
      ['n-binary', 'n-calc', 'n-concept'].sort(),
    );
  });
});
