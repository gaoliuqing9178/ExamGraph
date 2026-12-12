import { setTimeout as sleep } from 'node:timers/promises';
import type { z } from 'zod';
import type { Step, StepCtx } from './step.js';
import { ModelFailure } from './llm/client.js';
import type { LLMClient } from './llm/client.js';
export interface Job {
  jobId: string;
  courseId: string;
}
export async function executeStep<I, O>(step: Step<I, O>, input: I, job: Job, client?: LLMClient) {
  const scope = {
    courseId: job.courseId,
    jobId: job.jobId,
    stepKey: step.key,
    ...(step.budget ? { maxStepTokens: step.budget.tokens } : {}),
  };
  const ctx: StepCtx = {
    ...scope,
    async request(req) {
      if (!client) throw new ModelFailure('MISSING_PROVIDER');
      return client.request(scope, { ...req, tier: step.tier });
    },
  };
  for (let n = 0; ; n++) {
    try {
      if (
        step.budget &&
        (step.budget.tokens <= 0 ||
          (client && (await client.ledger.read(scope)).step >= step.budget.tokens))
      )
        throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
      return { output: await step.run(input, ctx), degraded: false };
    } catch (e) {
      const delay = step.retry.backoffMs[n];
      if (e instanceof ModelFailure || n >= step.retry.max || delay === undefined) {
        return {
          output: await step.degrade(input, ctx, e instanceof Error ? e : new Error('STEP_FAILED')),
          degraded: true,
        };
      }
      await sleep(delay);
    }
  }
}
/** 各步可使用不同的输入/输出类型，跨步传递前重新校验。 */
export function defineStep<I, O>(input: z.ZodType<I>, output: z.ZodType<O>, step: Step<I, O>) {
  return {
    key: step.key,
    async execute(raw: unknown, job: Job, client?: LLMClient) {
      const checked: Step<I, O> = {
        ...step,
        async run(value, ctx) {
          return output.parse(await step.run(value, ctx));
        },
        async degrade(value, ctx, error) {
          return output.parse(await step.degrade(value, ctx, error));
        },
      };
      return executeStep(checked, input.parse(raw), job, client);
    },
    restore: (raw: unknown) => output.parse(raw),
  };
}
export type Stage = ReturnType<typeof defineStep>;
export interface Checkpoint {
  completed: string[];
  output?: unknown;
}
export interface StepStore {
  load(): Promise<Checkpoint>;
  commit(state: Checkpoint, degraded: boolean, progress: number): Promise<void>;
}
/** store 的会话互斥覆盖读取、调用和提交；S8 允许在 S9 后追加后台节点。 */
export async function orchestrate(
  job: Job,
  steps: readonly Stage[],
  input: unknown,
  store: StepStore,
  client?: LLMClient,
) {
  const keys = steps.map((s) => s.key);
  if (!keys.length || new Set(keys).size !== keys.length) throw Error('INVALID_STEPS');
  let prev = 0;
  for (const key of keys) {
    const stage = Number(/^S([1-9]|1[0-2])(?::.+)?$/.exec(key)?.[1]);
    if (!stage || prev === 12 || (stage < prev && !(stage === 8 && prev === 9)))
      throw Error('INVALID_ORDER');
    prev = stage;
  }
  const { completed, output } = await store.load();
  if (completed.some((key, i) => key !== keys[i])) throw Error('CHECKPOINT_MISMATCH');
  let value = completed.length ? steps[completed.length - 1]!.restore(output) : input;
  for (const step of steps.slice(completed.length)) {
    const result = await step.execute(value, job, client);
    value = result.output;
    completed.push(step.key);
    await store.commit(
      { completed: [...completed], output: value },
      result.degraded,
      completed.length / steps.length,
    );
  }
  return value;
}
