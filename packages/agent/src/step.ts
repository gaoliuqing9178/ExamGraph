import type { LLMRequest, LLMResponse } from './llm/client.js';
import type { TaskTier } from './llm/router.js';
import type { Scope } from './llm/budget.js';
export interface StepCtx extends Scope {
  request<T>(request: Omit<LLMRequest<T>, 'tier'>): Promise<LLMResponse<T>>;
}
export interface Step<I, O> {
  key: string;
  tier: TaskTier;
  run(input: I, ctx: StepCtx): Promise<O>;
  retry: { max: number; backoffMs: number[] };
  degrade(input: I, ctx: StepCtx, err: Error): Promise<O>;
  budget?: { tokens: number };
}
