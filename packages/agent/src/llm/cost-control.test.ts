import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  DEFAULT_STAGE_THINKING_POLICY,
  EIGHT_COURSE_SMOKE_BUDGET,
  LLMClient,
  MemoryLedger,
  ModelFailure,
  PreCallBudget,
  ProviderError,
  SINGLE_COURSE_TEST_BUDGET,
  chatProvider,
  estimatePromptTokens,
  extractNodes,
  resolveStageEffort,
  routesFromEnv,
  type CallTelemetryRecord,
  type Provider,
  type SharedAttemptBudget,
  type StageClient,
} from '../index.js';
import type { DocPage } from '@examgraph/schema';

const routes = routesFromEnv(
  Object.fromEntries(
    ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
      ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, 'deepseek:deepseek-flash']),
    ),
  ),
);

const okSchema = z.object({ ok: z.boolean() });
const baseReq = {
  tier: 'reasoning' as const,
  system: 'json only',
  user: 'hello world',
  schema: okSchema,
  maxTokens: 2048,
};

describe('Cost control · stage thinking policy & payload preservation', () => {
  it('按阶段分配默认 thinking effort，且 max 不在默认配置中', () => {
    expect(DEFAULT_STAGE_THINKING_POLICY.S4).toBe('off');
    expect(Object.values(DEFAULT_STAGE_THINKING_POLICY)).not.toContain('max');
    expect(resolveStageEffort('S2:skeleton')).toBe('off');
    expect(resolveStageEffort('S3:ch1')).toBe('off');
    expect(resolveStageEffort('S4:intra:ch1')).toBe('off');
    expect(resolveStageEffort('S4:cross')).toBe('off');
    expect(resolveStageEffort('S8:n-abc')).toBe('off');
    expect(resolveStageEffort('S8:n-abc:rewrite')).toBe('off');
    expect(resolveStageEffort('S8:n-abc:worked-example')).toBe('off');
    expect(resolveStageEffort('S9:n-abc:generate')).toBe('off');
    expect(resolveStageEffort('S9:n-abc:verify:1')).toBe('high');
    expect(resolveStageEffort('S4:cross', { S4: 'max' })).toBe('max');
    expect(resolveStageEffort('S2:skeleton', { S4: 'max' })).toBe('off');
  });

  it('DeepSeek provider 保留阶段自身 max_tokens（不抬升到 32k/64k）并解析 finish_reason 与 reasoning_tokens', async () => {
    const sentBodies: Array<Record<string, unknown>> = [];
    const provider = chatProvider(
      'https://api.deepseek.com',
      'test-key',
      async (_url, init) => {
        sentBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return Response.json({
          choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
          usage: {
            prompt_tokens: 120,
            completion_tokens: 300,
            completion_tokens_details: { reasoning_tokens: 240 },
          },
        });
      },
      { providerKind: 'deepseek' },
    );

    const records: CallTelemetryRecord[] = [];
    const client = new LLMClient(
      routes,
      { deepseek: provider },
      new MemoryLedger(),
      async () => {},
      { onCallRecord: (rec) => records.push(rec) },
    );

    const s2 = await client.request(
      { courseId: 'c1', jobId: 'j1', stepKey: 'S2:skeleton' },
      { ...baseReq, tier: 'fast', maxTokens: 2048 },
    );
    const s3 = await client.request(
      { courseId: 'c1', jobId: 'j1', stepKey: 'S3:ch1' },
      { ...baseReq, tier: 'reasoning', maxTokens: 4096 },
    );

    expect(sentBodies[0]?.['max_tokens']).toBe(2048);
    expect(sentBodies[0]?.['thinking']).toEqual({ type: 'disabled' });
    expect(sentBodies[0]?.['reasoning_effort']).toBeUndefined();
    expect(sentBodies[0]?.['stream']).toBe(false);

    expect(sentBodies[1]?.['max_tokens']).toBe(4096);
    expect(sentBodies[1]?.['thinking']).toEqual({ type: 'disabled' });
    expect(sentBodies[1]?.['reasoning_effort']).toBeUndefined();

    // reasoning_tokens 是 completion_tokens 子项，不得重复累加
    expect(s2.usage).toMatchObject({ promptTokens: 120, completionTokens: 300, reasoningTokens: 240 });
    expect(s3.usage).toMatchObject({ promptTokens: 120, completionTokens: 300, reasoningTokens: 240 });
    expect(records[1]?.finishReason).toBe('stop');
    expect(records[1]?.reasoningTokens).toBe(240);
    expect(records[1]?.completionTokens).toBe(300);
    expect(records[1]?.usageKnown).toBe(true);
    // 禁止保存思考正文或原始 prompt
    const serialized = JSON.stringify(records);
    expect(serialized).not.toContain('hello world');
    expect(serialized).not.toContain('json only');
  });
});

describe('Cost control · finish_reason=length & shared attempt cap', () => {
  it('finish_reason=length 立即抛 OUTPUT_TRUNCATED 且不做同参数 JSON 修复重发', async () => {
    let calls = 0;
    const records: CallTelemetryRecord[] = [];
    const provider: Provider = async () => {
      calls += 1;
      return {
        text: '{"ok":',
        finishReason: 'length',
        usage: { promptTokens: 500, completionTokens: 4096, reasoningTokens: 3900 },
      };
    };
    const client = new LLMClient(
      routes,
      { deepseek: provider },
      new MemoryLedger(),
      async () => {},
      { onCallRecord: (rec) => records.push(rec) },
    );

    await expect(
      client.request({ courseId: 'c1', jobId: 'j1', stepKey: 'S3:ch1' }, { ...baseReq, maxTokens: 4096 }),
    ).rejects.toThrow('OUTPUT_TRUNCATED');

    expect(calls).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      finishReason: 'length',
      status: 'truncated',
      promptTokens: 500,
      completionTokens: 4096,
      reasoningTokens: 3900,
      usageKnown: true,
    });
  });

  it('S3 单章遇 OUTPUT_TRUNCATED 停止重复重试并显式标记 pending', async () => {
    const pages: DocPage[] = [
      {
        docId: 'd1',
        page: 1,
        kind: 'pdf',
        hasTextLayer: true,
        width: 100,
        height: 100,
        blocks: [{ id: 'b1', kind: 'text', text: 'OSPF 链路状态路由协议', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 }, order: 0 }],
      },
    ];
    let ch1Calls = 0;
    const stub: StageClient = {
      async request(_scope, req) {
        if (_scope.stepKey === 'S3:ch1') {
          ch1Calls += 1;
          throw new ModelFailure('OUTPUT_TRUNCATED');
        }
        return {
          data: req.schema.parse({
            nodes: [
              {
                title: 'Node 2',
                summary: 'Summary',
                nodeType: 'concept',
                difficulty: 2,
                pageSpan: { from: 1, to: 1 },
                terms: [],
                evidence: [{ page: 1, blocks: ['b1'] }],
              },
            ],
          }),
          model: 'mock',
          usage: { promptTokens: 10, completionTokens: 10 },
          latencyMs: 0,
        };
      },
    };
    const res = await extractNodes(
      {
        pages,
        chapters: [
          { id: 'ch1', title: '长章', order: 0, docId: 'd1', pageFrom: 1, pageTo: 1 },
          { id: 'ch2', title: '短章', order: 1, docId: 'd1', pageFrom: 1, pageTo: 1 },
        ],
      },
      stub,
      { courseId: 'c1', jobId: 'j1' },
      { concurrency: 1 },
    );
    expect(ch1Calls).toBe(1);
    expect(res.pendingChapters).toEqual(['ch1']);
    expect(res.chapters[0]?.status).toBe('pending');
    expect(res.chapters[1]?.status).toBe('ok');
  });

  it('网络重试、JSON 修复与外层重试共享物理调用上限', async () => {
    let calls = 0;
    const shared: SharedAttemptBudget = { used: 0, max: 3 };
    const provider: Provider = async () => {
      calls += 1;
      if (calls === 1) throw new ProviderError(500, { promptTokens: 10, completionTokens: 0 });
      return { text: '{broken', usage: { promptTokens: 10, completionTokens: 5 } };
    };
    const records: CallTelemetryRecord[] = [];
    const client = new LLMClient(
      routes,
      { deepseek: provider },
      new MemoryLedger(),
      async () => {},
      { onCallRecord: (rec) => records.push(rec) },
    );

    await expect(
      client.request(
        { courseId: 'c1', jobId: 'j1', stepKey: 'S3:ch1' },
        { ...baseReq, attemptBudget: shared },
      ),
    ).rejects.toThrow('CALL_LIMIT_EXCEEDED');

    expect(calls).toBe(3);
    expect(shared.used).toBe(3);
    expect(records.map((r) => r.retryReason)).toEqual(['initial', 'network_retry', 'json_repair']);
  });
});

describe('Cost control · pre-call atomic budget & unknown usage tracking', () => {
  it('默认工程预算阈值与方案一致', () => {
    expect(SINGLE_COURSE_TEST_BUDGET).toEqual({ maxTotalTokens: 300_000, maxCompletionTokens: 80_000 });
    expect(EIGHT_COURSE_SMOKE_BUDGET).toEqual({ maxTotalTokens: 800_000, maxCompletionTokens: 200_000 });
  });

  it('并发请求调用前原子预占：超预算的请求绝不发往供应商', async () => {
    let calls = 0;
    const batchBudget = new PreCallBudget({ maxTotalTokens: 10_000, maxCompletionTokens: 5_000 });
    const provider: Provider = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { text: '{"ok":true}', usage: { promptTokens: 100, completionTokens: 200 } };
    };
    const client = new LLMClient(
      routes,
      { deepseek: provider },
      new MemoryLedger(),
      async () => {},
      { budgets: [batchBudget] },
    );

    // 每次 maxTokens=4000 → 5 个并发请求合计预占 > 10000，只能放行 2 个
    const settled = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) =>
        client.request(
          { courseId: `c${i}`, jobId: `j${i}`, stepKey: 'S3:ch1' },
          { ...baseReq, user: 'x'.repeat(200), maxTokens: 4000 },
        ),
      ),
    );
    const rejected = settled.filter((s) => s.status === 'rejected');
    expect(calls).toBeLessThanOrEqual(2);
    expect(calls).toBeGreaterThanOrEqual(1);
    expect(rejected.length).toBe(5 - calls);
    for (const r of rejected) {
      expect(String((r as PromiseRejectedResult).reason)).toContain('TOKEN_BUDGET_EXCEEDED');
    }
    const snap = batchBudget.snapshot();
    expect(snap.totalTokens).toBe(calls * 300);
    expect(snap.reservedTotalTokens).toBe(0);
    expect(snap.unknownUsageCalls).toBe(0);
  });

  it('total 上限与 completion 上限各自独立生效，且 reasoningTokens 不重复计入 totalTokens', () => {
    const totalOnly = new PreCallBudget({ maxTotalTokens: 5_000 });
    const r1 = totalOnly.reserve(2_000, 1_500);
    expect(r1).not.toBeNull();
    expect(totalOnly.reserve(2_000, 1_500)).toBeNull();
    totalOnly.settle(r1!, { promptTokens: 1_000, completionTokens: 800, reasoningTokens: 600 });
    expect(totalOnly.snapshot().totalTokens).toBe(1_800);
    expect(totalOnly.snapshot().reasoningTokens).toBe(600);

    const completionOnly = new PreCallBudget({ maxCompletionTokens: 5_000 });
    const c1 = completionOnly.reserve(50_000, 3_000);
    expect(c1).not.toBeNull();
    expect(completionOnly.reserve(10, 2_500)).toBeNull();
    completionOnly.settle(c1!, { promptTokens: 100, completionTokens: 400, reasoningTokens: 300 });
    expect(completionOnly.snapshot().totalTokens).toBe(500);
    expect(completionOnly.snapshot().completionTokens).toBe(400);

    // releaseUnused 应同时退还 callsAttempted（组合预算回滚时不虚增调用数）
    const rollback = new PreCallBudget({ maxTotalTokens: 10_000 });
    const rr = rollback.reserve(1_000, 1_000);
    expect(rr).not.toBeNull();
    expect(rollback.snapshot().callsAttempted).toBe(1);
    rollback.releaseUnused(rr!);
    expect(rollback.snapshot().callsAttempted).toBe(0);
    expect(rollback.snapshot().reservedTotalTokens).toBe(0);
  });

  it('未返回 usage 的失败调用单列 unknownUsageCalls 且保留保守预占（不填 0）', async () => {
    const budget = new PreCallBudget({ maxTotalTokens: 50_000, maxCompletionTokens: 20_000 });
    const records: CallTelemetryRecord[] = [];
    const provider: Provider = async () => {
      throw new ProviderError(502); // 无 usage
    };
    const client = new LLMClient(
      routes,
      { deepseek: provider },
      new MemoryLedger(),
      async () => {},
      { budgets: [budget], onCallRecord: (rec) => records.push(rec) },
    );

    await expect(
      client.request(
        { courseId: 'c1', jobId: 'j1', stepKey: 'S3:ch1' },
        { ...baseReq, maxTokens: 1000, attemptBudget: { used: 0, max: 1 } },
      ),
    ).rejects.toThrow();

    expect(records[0]?.usageKnown).toBe(false);
    expect(records[0]?.promptTokens).toBeNull();
    expect(records[0]?.completionTokens).toBeNull();
    const snap = budget.snapshot();
    expect(snap.unknownUsageCalls).toBe(1);
    expect(snap.unresolvedReservedTotalTokens).toBeGreaterThanOrEqual(
      estimatePromptTokens(baseReq.system, baseReq.user, 0) + 1000,
    );
  });

  it('diagnosticStepKey 并发隔离、重试保留、账本仍按父阶段聚合且不进入供应商请求体', async () => {
    const sentBodies: string[] = [];
    const records: CallTelemetryRecord[] = [];
    let ch1Attempts = 0;
    const provider = chatProvider(
      'https://api.deepseek.com',
      'test-key',
      async (_url, init) => {
        const body = String(init?.body);
        sentBodies.push(body);
        if (body.includes('MARKER_CH1')) {
          ch1Attempts += 1;
          await new Promise((r) => setTimeout(r, 15));
          if (ch1Attempts === 1) {
            return Response.json({
              choices: [{ message: { content: '{bad' }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 40, completion_tokens: 10 },
            });
          }
        }
        return Response.json({
          choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 50, completion_tokens: 20 },
        });
      },
      { providerKind: 'deepseek' },
    );
    const ledger = new MemoryLedger();
    const client = new LLMClient(
      routes,
      { deepseek: provider },
      ledger,
      async () => {},
      { onCallRecord: (rec) => records.push(rec) },
    );

    await Promise.all([
      client.request(
        { courseId: 'c1', jobId: 'j1', stepKey: 'S3' },
        { ...baseReq, user: 'MARKER_CH1', diagnosticStepKey: 'S3:ch1' },
      ),
      client.request(
        { courseId: 'c1', jobId: 'j1', stepKey: 'S3' },
        { ...baseReq, user: 'MARKER_CH2', diagnosticStepKey: 'S3:ch2' },
      ),
    ]);

    expect(records.filter((r) => r.diagnosticStepKey === 'S3:ch1').map((r) => r.retryReason)).toEqual([
      'initial',
      'json_repair',
    ]);
    expect(records.filter((r) => r.diagnosticStepKey === 'S3:ch2').map((r) => r.retryReason)).toEqual([
      'initial',
    ]);
    for (const r of records) {
      expect(r.stepKey).toBe('S3');
    }
    for (const body of sentBodies) {
      expect(body).not.toContain('diagnosticStepKey');
      expect(body).not.toContain('S3:ch1');
      expect(body).not.toContain('S3:ch2');
    }
    // 账本严格按父阶段 S3 聚合：ch1(50+70) + ch2(70) = 190
    const parentState = await ledger.read({ courseId: 'c1', jobId: 'j1', stepKey: 'S3' });
    const subState = await ledger.read({ courseId: 'c1', jobId: 'j1', stepKey: 'S3:ch1' });
    expect(parentState.step).toBe(190);
    expect(subState.step).toBe(0);
  });
});
