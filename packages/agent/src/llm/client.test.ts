import { expect, it } from 'vitest';
import { z } from 'zod';
import {
  LLMClient,
  ModelFailure,
  ProviderError,
  MemoryLedger,
  isFatalUpstreamError,
  routesFromEnv,
} from '../index.js';
import type { Provider, ProviderRequest } from '../index.js';
import { closedFields } from './partial.js';
const routes = routesFromEnv({
  LLM_FAST_PRIMARY: 'a:quick',
  LLM_REASONING_PRIMARY: 'b:think',
  LLM_VERIFY_PRIMARY: 'c:check',
  LLM_VISION_PRIMARY: 'c:see',
  ...Object.fromEntries(
    ['FAST', 'REASONING', 'VERIFY', 'VISION'].map((t) => [`LLM_${t}_FALLBACK`, 'b:spare']),
  ),
});
const scope = { courseId: 'A', jobId: 'J1', stepKey: 'S3' };
const req = {
  tier: 'fast' as const,
  user: 'test',
  system: 'json',
  schema: z.object({ ok: z.boolean() }),
};
const reply = (text = '{"ok":true}', tokens = 10) => ({
  text,
  usage: { promptTokens: tokens - 1, completionTokens: 1 },
});
function setup(provider: Provider) {
  const delays: number[] = [];
  const ledger = new MemoryLedger();
  const client = new LLMClient(
    routes,
    { a: provider, b: provider, c: provider },
    ledger,
    async (ms) => {
      delays.push(ms);
    },
  );
  return { client, ledger, delays };
}
it('AC1 routes each tier via configured provider', async () => {
  const seen: string[] = [];
  const mock =
    (p: string): Provider =>
    async (r) => {
      seen.push(`${p}:${r.model}`);
      return reply();
    };
  const client = new LLMClient(
    routes,
    { a: mock('a'), b: mock('b'), c: mock('c') },
    new MemoryLedger(),
  );
  for (const tier of ['fast', 'reasoning', 'verify', 'vision'] as const)
    await client.request(scope, { ...req, tier });
  console.log({ seen });
  expect(seen).toEqual(['a:quick', 'b:think', 'c:check', 'c:see']);
  await expect(
    client.request(scope, { ...req, images: [{ mime: 'image/png', data: new Uint8Array() }] }),
  ).rejects.toThrow();
  expect(seen).toHaveLength(4);
});
it('AC2 two 500 responses switch to backup; 429 backs off', async () => {
  const calls: string[] = [];
  const { client, delays } = setup(async (r) => {
    calls.push(r.model);
    if (calls.length < 4) throw new ProviderError(calls.length === 3 ? 429 : 500, reply().usage);
    return reply();
  });
  const out = await client.request(scope, req);
  console.log({ calls, delays, usage: out.usage });
  expect(calls).toEqual(['quick', 'quick', 'spare', 'spare']);
  expect(delays).toEqual([1000, 2000, 4000]);
  expect(out.usage).toEqual({ promptTokens: 36, completionTokens: 4 });
});
it('AC3 20 requests peak at 4', async () => {
  let active = 0,
    peak = 0,
    calls = 0;
  const { client } = setup(async () => {
    calls++;
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return reply();
  });
  await Promise.all(Array.from({ length: 20 }, () => client.request(scope, req)));
  console.log({ calls, peak });
  expect([calls, peak]).toEqual([20, 4]);
});
it('AC4 usage across two jobs and isolated courses counts retry and repair', async () => {
  let n = 0;
  const { client, ledger } = setup(async () => {
    n++;
    if (n === 1) throw new ProviderError(500, reply('', 300000).usage);
    if (n === 2) return reply('bad', 300000);
    return reply(undefined, n === 3 ? 360000 : 240000);
  });
  await client.request(scope, req);
  const warning = await ledger.read(scope);
  expect(warning.course).toBe(960000);
  expect(warning.warning).toBe(true);
  const second = { ...scope, jobId: 'J2', stepKey: 'S8' };
  await client.request(second, req);
  const cut = await ledger.read(second);
  expect(cut).toMatchObject({ course: 1200000, job: 240000, step: 240000, blocked: true });
  const calls = n;
  await expect(client.request(scope, req)).rejects.toThrow('TOKEN_BUDGET_EXCEEDED');
  expect(n).toBe(calls);
  const other = { ...scope, courseId: 'B', jobId: 'J3' };
  await client.request(other, req);
  const control = await ledger.read(other);
  expect(control.course).toBe(240000);
  console.log({ warning, cut, stage: second.stepKey, newCalls: n - calls - 1, control });
});
it.each([
  ['bad-good', ['{', '{"ok":true}']],
  ['bad-bad-good', ['{}', '{', '{"ok":true}']],
  ['exhausted', ['{}', '{', '[]']],
] as const)('AC5 %s', async (label, answers) => {
  const calls: ProviderRequest[] = [];
  const { client, ledger } = setup(async (r) => {
    calls.push(r);
    return reply(answers[calls.length - 1]);
  });
  const result = client.request(scope, req);
  if (label === 'exhausted') await expect(result).rejects.toThrow('INVALID_OUTPUT');
  else expect((await result).data.ok).toBe(true);
  expect(calls).toHaveLength(answers.length);
  for (const [i, r] of calls.slice(1).entries())
    expect(r.user).toContain(answers[i] === '{' ? 'JSON' : 'ok');
  const usage = await ledger.read(scope);
  expect(usage.step).toBe(10 * answers.length);
  console.log({
    label,
    count: calls.length,
    errors: calls.slice(1).map((c) => c.user.slice(4)),
    usage,
  });
});
it('closed whitelist fields survive split UTF8, duplicate and nested keys', () => {
  const bytes = new TextEncoder().encode('{"x":"课程","nested":{"x":1},"x":"后续","x":"未');
  expect([
    ...closedFields(
      [...bytes].map((b) => Uint8Array.of(b)),
      ['x'],
    ),
  ]).toEqual([
    ['x', '课程'],
    ['x', '后续'],
  ]);
});
it('success breaks consecutive upstream failures before a repair', async () => {
  const models: string[] = [];
  const { client } = setup(async (r) => {
    models.push(r.model);
    if (models.length === 1 || models.length === 3) throw new ProviderError(500);
    return reply(models.length === 2 ? '{}' : undefined);
  });
  await client.request(scope, req);
  expect(models).toEqual(['quick', 'quick', 'quick', 'quick']);
});
it('ignoring signal still times out without an unhandled rejection', async () => {
  const { client } = setup(async () => new Promise(() => {}));
  const pending = client.request(scope, { ...req, timeoutMs: 20 });
  await expect(
    Promise.race([
      pending,
      new Promise((_, reject) => setTimeout(() => reject(new Error('hung')), 200)),
    ]),
  ).rejects.toThrow('TIMEOUT');
});
it('closed empty object, trailing whitespace and malformed preview', () => {
  expect([...closedFields([new TextEncoder().encode('{}\n')], ['x'])]).toEqual([]);
  expect([...closedFields([new TextEncoder().encode('{"x":"ok",bad}')], ['x'])]).toEqual([
    ['x', 'ok'],
  ]);
});
it.each([false, true])(
  'AC4 late usage is charged exactly once after timeout failure=%s',
  async (fail) => {
    const { client, ledger } = setup(async () => {
      await new Promise((r) => setTimeout(r, 60));
      if (fail) throw new ProviderError(500, reply('', 102).usage);
      return reply(undefined, 102);
    });
    await expect(client.request(scope, { ...req, timeoutMs: 10 })).rejects.toThrow('TIMEOUT');
    await new Promise((r) => setTimeout(r, 100));
    expect((await ledger.read(scope)).course).toBe(102);
  },
);
it('AC1 same model verify uses independent temperature', async () => {
  const same = routesFromEnv(
    Object.fromEntries(
      ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
        ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, 'p:same']),
      ),
    ),
  );
  const seen: ProviderRequest[] = [];
  const c = new LLMClient(
    same,
    {
      p: async (r) => {
        seen.push(r);
        return reply();
      },
    },
    new MemoryLedger(),
  );
  await c.request(scope, { ...req, tier: 'reasoning' });
  await c.request(scope, { ...req, tier: 'verify' });
  expect(seen.map((r) => r.temperature)).toEqual([0.1, 0.2]);
  await expect(c.request(scope, { ...req, tier: 'verify', temperature: 0.1 })).rejects.toThrow(
    'VERIFY_NOT_INDEPENDENT',
  );
});
it('AC3 timed out providers still occupy their physical concurrency slots', async () => {
  let active = 0,
    peak = 0;
  const { client } = setup(async () => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 60));
    active--;
    return reply();
  });
  await Promise.allSettled(
    Array.from({ length: 20 }, () => client.request(scope, { ...req, timeoutMs: 10 })),
  );
  await client.settleUsage();
  console.log({ peak });
  expect(peak).toBeLessThanOrEqual(4);
});
it('AC4 late persistence failure is observable and blocks further calls', async () => {
  let calls = 0;
  const ledger = new MemoryLedger();
  ledger.add = async () => {
    throw Error('storage failed');
  };
  const client = new LLMClient(
    routes,
    {
      a: async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 30));
        return reply();
      },
    },
    ledger,
  );
  await expect(client.request(scope, { ...req, timeoutMs: 5 })).rejects.toThrow('TIMEOUT');
  await expect(client.settleUsage()).rejects.toThrow('storage failed');
  await expect(client.request(scope, req)).rejects.toThrow('USAGE_PERSIST_FAILED');
  expect(calls).toBe(1);
});
it.each([401, 402, 403] as const)(
  'fatal upstream HTTP %i fails fast without retry and preserves status',
  async (status) => {
    let calls = 0;
    const { client, delays } = setup(async () => {
      calls += 1;
      throw new ProviderError(status);
    });
    let caught: unknown;
    try {
      await client.request(scope, req);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ModelFailure);
    expect((caught as ModelFailure).message).toBe(`LLM_UPSTREAM_HTTP_${status}`);
    expect((caught as ModelFailure).status).toBe(status);
    expect(isFatalUpstreamError(caught)).toBe(true);
    expect(calls).toBe(1);
    expect(delays).toEqual([]);
  },
);
it('HTTP 400 keeps generic LLM_UPSTREAM_ERROR and is not marked fatal billing/auth', async () => {
  let calls = 0;
  const { client } = setup(async () => {
    calls += 1;
    throw new ProviderError(400);
  });
  let caught: unknown;
  try {
    await client.request(scope, req);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ModelFailure);
  expect((caught as ModelFailure).message).toBe('LLM_UPSTREAM_ERROR');
  expect((caught as ModelFailure).status).toBe(400);
  expect(isFatalUpstreamError(caught)).toBe(false);
  expect(calls).toBe(1);
});
