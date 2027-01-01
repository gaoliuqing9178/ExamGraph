import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope, Usage } from '../index.js';
import {
  S6_MAX_ALLOCATIONS_PER_QUESTION,
  S6_PROMPT_VERSION,
  alignSignals,
  isNegatedClause,
  normalizeExamAllocations,
  splitExamQuestions,
  type S6Input,
  type S6Node,
  type StageClient,
} from '../index.js';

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
        usage: { promptTokens: 100, completionTokens: 20 } satisfies Usage,
        latencyMs: 0,
      };
    },
  };
  return { client, requests };
}

const job = { courseId: 'c1', jobId: 'j1' };

function node(overrides: Partial<S6Node> & { id: string }): S6Node {
  return {
    chapterId: 'ch1',
    title: `Node ${overrides.id}`,
    summary: `Summary for ${overrides.id}`,
    terms: [],
    ...overrides,
  };
}

const sampleNodes: S6Node[] = [
  node({
    id: 'n-router',
    title: 'Routing and forwarding',
    summary: 'Layer 3 routers forward packets between networks.',
    terms: [
      { term: 'router', def: 'Layer 3 device' },
      { term: 'forwarding', def: 'Move packets' },
    ],
  }),
  node({
    id: 'n-l2-switch',
    title: 'Layer 2 switches',
    summary: 'Switches learn MAC addresses and forward frames.',
    terms: [
      { term: 'switch', def: 'Layer 2 device' },
      { term: 'MAC table', def: 'Learned addresses' },
    ],
  }),
  node({
    id: 'n-arp',
    title: 'Address Resolution Protocol',
    summary: 'ARP resolves IPv4 addresses to MAC addresses.',
    terms: [
      { term: 'ARP', def: 'Address resolution' },
      { term: 'ARP request', def: 'Broadcast query' },
    ],
  }),
  node({
    id: 'n-ospf',
    title: 'OSPF overview',
    summary: 'OSPF is a link-state IGP.',
    terms: [{ term: 'OSPF', def: 'Open Shortest Path First' }],
  }),
];

describe('AGENT-06 S6 题干切分与 share 归一化', () => {
  it('切分带编号、分值与多行题干的真题文本，识别题型和分值', () => {
    const text = [
      '2026 年期末考试',
      '1. Explain why an internetwork needs routers.（10分）',
      '2、Describe how a switch learns frames.',
      '继续描述二层转发。',
      '3) 计算子网掩码 (5 points)',
      'Q4: True or false: ARP resolves IP to MAC?',
    ].join('\n');
    const questions = splitExamQuestions(text);
    expect(questions).toHaveLength(4);
    expect(questions[0]).toMatchObject({ questionNo: '1', totalScore: 10 });
    expect(questions[0]!.text).toContain('Explain why an internetwork needs routers.');
    expect(questions[0]!.text).not.toContain('10分');
    expect(questions[1]).toMatchObject({ questionNo: '2', totalScore: 1 });
    expect(questions[1]!.text).toContain('继续描述二层转发。');
    expect(questions[2]).toMatchObject({ questionNo: '3', totalScore: 5 });
    expect(questions[2]!.qtype).toBe('calculation');
    expect(questions[3]).toMatchObject({ questionNo: '4', qtype: 'true_false' });
  });

  it('无编号文本按空行或问句行切分，空输入返回空数组', () => {
    expect(splitExamQuestions('   \n  ')).toEqual([]);
    const blank = splitExamQuestions('What is ARP?\n\nHow does DNS work?');
    expect(blank.map((q) => q.questionNo)).toEqual(['1', '2']);
    expect(blank[1]!.text).toBe('How does DNS work?');
    const lines = splitExamQuestions('What is ARP?\nHow does DNS work?');
    expect(lines).toHaveLength(2);
    const single = splitExamQuestions('一题多行的题干\n第二行仍然属于同一题');
    expect(single).toHaveLength(1);
    expect(single[0]!.text).toContain('第二行仍然属于同一题');
  });

  it('normalizeExamAllocations 过滤未知节点、合并重复、限制至多 3 个并保证 share 和为 1', () => {
    const allowed = new Set(sampleNodes.map((n) => n.id));
    const raw = [
      { nodeId: 'n-router', share: 0.8, confidence: 0.9 },
      { nodeId: 'n-l2-switch', share: 0.6, confidence: 0.8 },
      { nodeId: 'n-router', share: 0.4, confidence: 0.95 },
      { nodeId: 'n-arp', share: 0.2, confidence: 0.7 },
      { nodeId: 'n-ospf', share: 0.1, confidence: 0.6 },
      { nodeId: 'n-unknown', share: 5, confidence: 0.99 },
      { nodeId: 'n-router', share: 0, confidence: 0.1 },
    ];
    const allocations = normalizeExamAllocations(raw, allowed);
    expect(allocations).toHaveLength(S6_MAX_ALLOCATIONS_PER_QUESTION);
    expect(allocations.every((item) => allowed.has(item.nodeId))).toBe(true);
    expect(allocations.find((item) => item.nodeId === 'n-unknown')).toBeUndefined();
    const router = allocations.find((item) => item.nodeId === 'n-router')!;
    expect(router.confidence).toBe(0.95);
    expect(allocations.reduce((sum, item) => sum + item.share, 0)).toBeCloseTo(1, 12);
    expect(allocations[0]!.share).toBeGreaterThanOrEqual(allocations[1]!.share);
    expect(normalizeExamAllocations([], allowed)).toEqual([]);
    expect(
      normalizeExamAllocations([{ nodeId: 'nope', share: 1, confidence: 1 }], allowed),
    ).toEqual([]);
    expect(
      normalizeExamAllocations([{ nodeId: 'n-ospf', share: 0.01, confidence: 0.5 }], allowed),
    ).toEqual([{ nodeId: 'n-ospf', share: 1, confidence: 0.5 }]);
  });

  it('AC1：随机 50 题的 share 之和恒为 1（最大偏差记录）', async () => {
    let seed = 0x20261215;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const ids = sampleNodes.map((n) => n.id);
    const rawByIndex: { nodeId: string; share: number; confidence: number }[][] = [];
    const lines: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const count = 2 + Math.floor(random() * 3);
      const chosen = new Set<string>();
      while (chosen.size < count) chosen.add(ids[Math.floor(random() * ids.length)]!);
      const raw = [...chosen].map((nodeId) => ({
        nodeId,
        share: Math.round((0.1 + random() * 2.9) * 1_000_000) / 1_000_000,
        confidence: Math.round((0.4 + random() * 0.6) * 100) / 100,
      }));
      rawByIndex.push(raw);
      lines.push(`${index + 1}. Question ${index + 1} about ${[...chosen].join(' and ')}?`);
    }
    const { client } = stubClient((_req, scope) => {
      const index = Number(scope.stepKey.split(':')[2]) - 1;
      return { allocations: rawByIndex[index] };
    });
    const result = await alignSignals(
      { nodes: sampleNodes, examsText: lines.join('\n') },
      client,
      job,
    );
    expect(result.exams).toHaveLength(50);
    let maxDeviation = 0;
    let multiNodeCount = 0;
    for (const exam of result.exams) {
      if (exam.allocations.length > 1) multiNodeCount += 1;
      const sum = exam.allocations.reduce((total, item) => total + item.share, 0);
      maxDeviation = Math.max(maxDeviation, Math.abs(sum - 1));
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
      expect(exam.allocations.length).toBeGreaterThanOrEqual(1);
      expect(exam.allocations.length).toBeLessThanOrEqual(3);
    }
    expect(multiNodeCount).toBeGreaterThan(0);
    expect(result.stats.maxShareDeviation).toBeLessThan(1e-9);
    console.log(`S6_AC1_MAX_SHARE_DEVIATION=${result.stats.maxShareDeviation}`);
  });
});

describe('AGENT-06 S6 真题对齐', () => {
  it('按题干切分结果调用 reasoning 模型分摊考点，过滤非法输出并归一 share', async () => {
    const nodes = sampleNodes;
    const { client, requests } = stubClient((_req, scope) => {
      if (scope.stepKey === 'S6:exam:1') {
        return {
          allocations: [
            { nodeId: 'n-router', share: 0.8, confidence: 0.9 },
            { nodeId: 'n-l2-switch', share: 0.4, confidence: 0.8 },
            { nodeId: 'n-unknown', share: 3, confidence: 0.99 },
          ],
        };
      }
      return {
        allocations: [{ nodeId: 'n-arp', share: 1, confidence: 0.95 }],
      };
    });
    const input: S6Input = {
      nodes,
      courseName: '计算机网络',
      examId: 'mock-2026',
      examYear: 2026,
      examsText: [
        '1. Explain why an internetwork needs routers in addition to switches.（10分）',
        '2. How does ARP resolve an IPv4 address?（5分）',
      ].join('\n'),
    };
    const result = await alignSignals(input, client, job);
    expect(result.promptVersion).toBe(S6_PROMPT_VERSION);
    expect(result.skipped).toBe(false);
    expect(result.exams).toHaveLength(2);
    expect(result.exams[0]).toMatchObject({
      id: 'exam-01',
      examId: 'mock-2026',
      year: 2026,
      questionNo: '1',
      totalScore: 10,
    });
    expect(result.exams[0]!.allocations.map((a) => a.nodeId)).toEqual([
      'n-router',
      'n-l2-switch',
    ]);
    expect(
      result.exams[0]!.allocations.reduce((sum, item) => sum + item.share, 0),
    ).toBeCloseTo(1, 12);
    expect(result.exams[1]).toMatchObject({
      id: 'exam-02',
      examId: 'mock-2026',
      year: 2026,
      questionNo: '2',
      totalScore: 5,
    });
    expect(result.exams[1]!.allocations).toEqual([
      { nodeId: 'n-arp', share: 1, confidence: 0.95 },
    ]);
    expect(result.signalSummary).toEqual({
      examCount: 2,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'high',
    });
    expect(result.stats).toMatchObject({
      examInputCount: 2,
      examMappedCount: 2,
      examDroppedCount: 0,
      examFallbackCount: 0,
      llmCalls: 2,
    });
    expect(requests).toHaveLength(2);
    expect(requests.every((entry) => entry.req.tier === 'reasoning')).toBe(true);
    expect(requests.every((entry) => entry.req.system.includes('考点'))).toBe(true);
    expect(requests[0]!.req.user).toContain('Routing and forwarding');
    expect(requests[0]!.req.user).toContain('Explain why an internetwork needs routers');
  });

  it('模型连续失败时用确定性词面匹配兜底，无匹配的题丢弃并告警', async () => {
    const { client, requests } = stubClient(() => new Error('UPSTREAM_DOWN'));
    const result = await alignSignals(
      {
        nodes: sampleNodes,
        examsText: ['1. Explain how OSPF builds its link-state database.', '2. 请论述某未知主题。'].join(
          '\n',
        ),
      },
      client,
      job,
    );
    expect(requests).toHaveLength(6);
    expect(result.exams).toHaveLength(1);
    expect(result.exams[0]!.allocations[0]!.nodeId).toBe('n-ospf');
    expect(result.exams[0]!.allocations[0]!.confidence).toBeLessThanOrEqual(0.7);
    expect(result.stats.examFallbackCount).toBe(1);
    expect(result.stats.examDroppedCount).toBe(1);
    expect(result.degraded).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('兜底'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('第 2 题'))).toBe(true);
  });

  it('模型返回空分摊时按失败处理并触发词面兜底', async () => {
    const { client, requests } = stubClient(() => ({ allocations: [] }));
    const result = await alignSignals(
      { nodes: sampleNodes, examsText: '1. Explain how OSPF works.' },
      client,
      job,
    );
    expect(requests).toHaveLength(3);
    expect(result.exams).toHaveLength(1);
    expect(result.exams[0]!.allocations[0]!.nodeId).toBe('n-ospf');
    expect(result.stats.examFallbackCount).toBe(1);
    expect(result.degraded).toBe(true);
  });

  it('中止信号直接抛出，不回落词面兜底', async () => {
    const controller = new AbortController();
    controller.abort();
    const { client } = stubClient(() => {
      throw new DOMException('aborted', 'AbortError');
    });
    await expect(
      alignSignals(
        { nodes: sampleNodes, examsText: '1. Explain ARP.' },
        client,
        job,
        { signal: controller.signal },
      ),
    ).rejects.toThrow();
  });
});

describe('AGENT-06 S6 范围与作业对齐', () => {
  it('AC3：仅课件时跳过并标降级，overallConfidence=low', async () => {
    const { client, requests } = stubClient(() => {
      throw new Error('不应调用模型');
    });
    const result = await alignSignals({ nodes: sampleNodes, courseName: '空信号课程' }, client, job);
    expect(requests).toHaveLength(0);
    expect(result.skipped).toBe(true);
    expect(result.degraded).toBe(true);
    expect(result.exams).toEqual([]);
    expect(result.scope).toEqual([]);
    expect(result.homework).toEqual([]);
    expect(result.signalSummary).toEqual({
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    });
    expect(result.warnings.some((warning) => warning.includes('跳过'))).toBe(true);
  });

  it('AC3：仅范围时仍对齐并产出 ScopeSignal，不调用作业或真题路径', async () => {
    const { client, requests } = stubClient(() => ({
      matches: [{ nodeId: 'n-router', emphasis: 'key', confidence: 0.9 }],
    }));
    const result = await alignSignals(
      { nodes: sampleNodes, scopeText: '重点掌握：Routing and forwarding' },
      client,
      job,
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]!.scope.stepKey).toBe('S6:scope:1');
    expect(requests[0]!.req.tier).toBe('reasoning');
    expect(result.skipped).toBe(false);
    expect(result.scope).toHaveLength(1);
    expect(result.scope[0]!.rawText).toBe('重点掌握：Routing and forwarding');
    expect(result.scope[0]!.matches).toEqual([
      { nodeId: 'n-router', emphasis: 'key', confidence: 0.9 },
    ]);
    expect(result.exams).toEqual([]);
    expect(result.homework).toEqual([]);
    expect(result.signalSummary.hasScope).toBe(true);
    expect(result.signalSummary.hasHomework).toBe(false);
    expect(result.signalSummary.overallConfidence).not.toBe('low');
  });

  it('AC3：仅作业时仍对齐并产出 HomeworkItem，不调用模型', async () => {
    const { client, requests } = stubClient(() => {
      throw new Error('作业对齐不应调用模型');
    });
    const result = await alignSignals(
      {
        nodes: sampleNodes,
        homeworkText: [
          '1. 完成 ARP 请求与 ARP 响应的课后练习',
          '2. 复习路由转发与 OSPF 配置',
          '3. 抄写课程目录',
        ].join('\n'),
      },
      client,
      job,
    );
    expect(requests).toHaveLength(0);
    expect(result.skipped).toBe(false);
    expect(result.homework.length).toBeGreaterThanOrEqual(2);
    const first = result.homework.find((item) => item.text.includes('ARP'))!;
    expect(first.nodeIds).toContain('n-arp');
    const second = result.homework.find((item) => item.text.includes('OSPF'))!;
    expect(second.nodeIds).toContain('n-ospf');
    expect(result.homework.find((item) => item.text.includes('课程目录'))).toBeUndefined();
    expect(result.exams).toEqual([]);
    expect(result.scope).toEqual([]);
    expect(result.signalSummary.hasHomework).toBe(true);
    expect(result.signalSummary.hasScope).toBe(false);
    expect(result.signalSummary.overallConfidence).toBe('medium');
  });

  it('AC4：范围对齐保留肯定重点项并排除明确否定项（模型误报也会被拦截）', async () => {
    const nodes: S6Node[] = [
      node({
        id: 'n-a',
        title: 'Routing and forwarding',
        terms: [{ term: 'routing', def: 'forwarding' }],
      }),
      node({
        id: 'n-b',
        title: 'ARP cache security',
        terms: [{ term: 'ARP spoofing', def: 'attack' }],
      }),
    ];
    const rawText = '指定考点：Routing and forwarding（重点掌握）；明确不考：ARP spoofing。';
    const { client } = stubClient(() => ({
      matches: [
        { nodeId: 'n-a', emphasis: 'key', confidence: 0.92 },
        { nodeId: 'n-b', emphasis: 'in', confidence: 0.95 },
        { nodeId: 'n-ghost', emphasis: 'key', confidence: 0.99 },
      ],
    }));
    const result = await alignSignals({ nodes, scopeText: rawText }, client, job);
    expect(result.scope).toHaveLength(1);
    expect(result.scope[0]!.matches.map((item) => item.nodeId)).toEqual(['n-a']);
    expect(result.scope[0]!.matches[0]).toMatchObject({ nodeId: 'n-a', emphasis: 'key' });
    expect(result.scope[0]!.matches.some((item) => item.nodeId === 'n-b')).toBe(false);
    expect(result.stats.scopeNegatedExcludedCount).toBe(1);
    expect(isNegatedClause('指定考点：Routing and forwarding（重点掌握）')).toBe(false);
    expect(isNegatedClause('明确不考：ARP spoofing。')).toBe(true);
    expect(isNegatedClause('不要求掌握 ARP cache security')).toBe(true);
    expect(isNegatedClause('not tested: ARP cache security')).toBe(true);
    expect(isNegatedClause('exclude ARP cache security')).toBe(true);
    expect(isNegatedClause('范围内包括 ARP cache security')).toBe(false);
  });

  it('范围模型失败时用确定性文本匹配兜底，否定项同样排除，区分 in / key', async () => {
    const nodes: S6Node[] = [
      node({
        id: 'n-a',
        title: 'Routing and forwarding',
        terms: [{ term: 'routing', def: 'forwarding' }],
      }),
      node({
        id: 'n-b',
        title: 'ARP cache security',
        terms: [{ term: 'ARP spoofing', def: 'attack' }],
      }),
      node({
        id: 'n-c',
        title: 'OSPF overview',
        terms: [{ term: 'OSPF', def: 'IGP' }],
      }),
    ];
    const { client, requests } = stubClient(() => new Error('DOWN'));
    const result = await alignSignals(
      {
        nodes,
        scopeText: ['重点掌握：Routing and forwarding；不考：ARP spoofing', '考试范围包括 OSPF'].join(
          '\n',
        ),
      },
      client,
      job,
    );
    expect(requests).toHaveLength(6);
    expect(result.stats.scopeFallbackCount).toBe(2);
    expect(result.degraded).toBe(true);
    const first = result.scope.find((signal) => signal.rawText.includes('Routing'))!;
    expect(first.matches).toEqual([
      expect.objectContaining({ nodeId: 'n-a', emphasis: 'key' }),
    ]);
    expect(first.matches.some((item) => item.nodeId === 'n-b')).toBe(false);
    const second = result.scope.find((signal) => signal.rawText.includes('OSPF'))!;
    expect(second.matches).toEqual([
      expect.objectContaining({ nodeId: 'n-c', emphasis: 'in' }),
    ]);
    expect(result.signalSummary.hasScope).toBe(true);
  });
});
