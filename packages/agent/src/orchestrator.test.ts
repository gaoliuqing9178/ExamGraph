import { it, expect } from 'vitest';
import { z } from 'zod';
import { LLMClient, MemoryLedger, routesFromEnv, executeStep } from './index.js';
import type { Step } from './index.js';
const job = { courseId: 'c', jobId: 'j' };
const routes = routesFromEnv(
  Object.fromEntries(
    ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
      ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, `a:${t}-${k}`]),
    ),
  ),
);
const base: Step<number, number> = {
  key: 'S3',
  tier: 'reasoning',
  retry: { max: 2, backoffMs: [1000, 2000] },
  async run(i) {
    return i + 1;
  },
  async degrade() {
    return -1;
  },
};
const { degrade: omitted, ...rest } = base;
// @ts-expect-error AC3: a missing degradation strategy must fail compilation
const invalid: Step<number, number> = rest;
it('AC3 type guard fixture really omits degrade', () => {
  expect(omitted).toBeTypeOf('function');
  expect(invalid).not.toHaveProperty('degrade');
});
it('AC4 configured delay before each retry', async () => {
  const times: number[] = [];
  const start = Date.now();
  const out = await executeStep(
    {
      ...base,
      async run() {
        times.push(Date.now() - start);
        if (times.length < 3) throw Error();
        return 5;
      },
    },
    1,
    job,
  );
  const intervals = times.slice(1).map((v, i) => v - times[i]!);
  console.log({ times, intervals, out });
  expect(intervals[0]).toBeGreaterThanOrEqual(980);
  expect(intervals[1]).toBeGreaterThanOrEqual(1980);
  expect(out).toEqual({ output: 5, degraded: false });
}, 10000);
it.each([undefined, 5])(
  'AGENT-02 AC5 exhausts repairs once then degrades; budget=%s',
  async (tokens) => {
    let calls = 0;
    const client = new LLMClient(
      routes,
      {
        a: async () => {
          calls++;
          return { text: '{}', usage: { promptTokens: 5, completionTokens: 1 } };
        },
      },
      new MemoryLedger(),
    );
    const result = await executeStep(
      {
        ...base,
        ...(tokens === undefined ? {} : { budget: { tokens } }),
        async run(_, ctx) {
          return (await ctx.request({ user: 'u', system: 's', schema: z.number() })).data;
        },
      },
      1,
      job,
      client,
    );
    console.log({ calls, result });
    expect(calls).toBe(tokens === undefined ? 3 : 1);
    expect(result).toEqual({ output: -1, degraded: true });
  },
);
