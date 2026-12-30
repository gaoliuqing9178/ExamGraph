import { setTimeout as sleep } from 'node:timers/promises';
import pLimit from 'p-limit';
import type { z } from 'zod';
import type { Routes, TaskTier } from './router.js';
import type { Ledger, Scope, Usage } from './budget.js';
export interface LLMRequest<T> {
  tier: TaskTier;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  images?: { data: Uint8Array; mime: string }[];
}
export interface LLMResponse<T> {
  data: T;
  model: string;
  usage: Usage;
  latencyMs: number;
}
export type ProviderRequest = Omit<LLMRequest<unknown>, 'signal' | 'schema'> & {
  model: string;
  signal: AbortSignal;
};
export type Provider = (request: ProviderRequest) => Promise<{ text: string; usage: Usage }>;
export class ProviderError extends Error {
  constructor(
    readonly status: number,
    readonly usage?: Usage,
  ) {
    super('LLM_UPSTREAM_ERROR');
  }
}
/** 该层已花完重试次数；外层步骤直接降级。 */
export class ModelFailure extends Error {}
async function interruptible<T>(call: Promise<T>, signal: AbortSignal) {
  let abort!: () => void;
  const stopped = new Promise<never>((_, reject) => {
    abort = () =>
      reject(new ModelFailure(signal.reason?.name === 'TimeoutError' ? 'TIMEOUT' : 'ABORTED'));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([call, stopped]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
export class LLMClient {
  private accounting = new Set<Promise<void>>();
  private accountingErrors: unknown[] = [];
  private temperatures = new Map<string, Set<number>>();
  /** 关闭 worker 前可等候尚未完成的供应商用量，持久化失败会显式抛出。 */
  async settleUsage() {
    await Promise.all([...this.accounting]);
    if (this.accountingErrors.length) throw this.accountingErrors[0];
  }
  withLedger(ledger: Ledger) {
    const bound = new LLMClient(this.routes, this.providers, ledger, this.wait);
    bound.accounting = this.accounting;
    bound.accountingErrors = this.accountingErrors;
    bound.temperatures = this.temperatures;
    bound.limits = this.limits;
    bound.providersLimits = this.providersLimits;
    return bound;
  }
  private limits = new Map<string, ReturnType<typeof pLimit>>();
  private providersLimits = new Map<string, ReturnType<typeof pLimit>>();
  constructor(
    private routes: Routes,
    private providers: Record<string, Provider>,
    readonly ledger: Ledger,
    private wait: (ms: number, signal: AbortSignal) => Promise<void> = (ms, signal) =>
      sleep(ms, undefined, { signal }),
  ) {}
  async request<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>> {
    if (req.images && req.tier !== 'vision') throw new ModelFailure('VISION_ONLY');
    const key = scope.jobId;
    const limit = this.limits.get(key) ?? pLimit(4);
    this.limits.set(key, limit);
    try {
      return await limit(() => this.run(scope, req));
    } finally {
      if (!limit.activeCount && !limit.pendingCount) this.limits.delete(key);
    }
  }
  private async run<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>> {
    const start = Date.now();
    const { schema, signal: external, timeoutMs = 60000, ...input } = req;
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = external ? AbortSignal.any([timeout, external]) : timeout;
    const usage = { promptTokens: 0, completionTokens: 0 };
    const charge = async (u: Usage, attemptId: string) => {
      if (![u.promptTokens, u.completionTokens].every((n) => Number.isSafeInteger(n) && n >= 0))
        throw new ModelFailure('INVALID_USAGE');
      const recordedAttemptId = u.attemptId ?? attemptId;
      await this.ledger.add(scope, {
        promptTokens: u.promptTokens,
        completionTokens: u.completionTokens,
        attemptId: recordedAttemptId,
      });
      usage.promptTokens += u.promptTokens;
      usage.completionTokens += u.completionTokens;
      if (
        scope.maxStepTokens !== undefined &&
        (await this.ledger.read(scope)).step > scope.maxStepTokens
      )
        throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
    };
    let user = req.user,
      failures = 0,
      repairs = 0,
      retries = 0;
    for (;;) {
      const state = await this.ledger.read(scope);
      if (this.accountingErrors.length) throw new ModelFailure('USAGE_PERSIST_FAILED');
      signal.throwIfAborted();
      if (state.blocked || state.step >= (scope.maxStepTokens ?? Infinity))
        throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
      const { model, provider } = this.routes[req.tier][failures >= 2 ? 'fallback' : 'primary'];
      const invoke = this.providers[provider];
      if (!invoke) throw new ModelFailure('MISSING_PROVIDER');
      const temperature = req.temperature ?? (req.tier === 'verify' ? 0.2 : 0.1);
      if (req.tier === 'reasoning' || req.tier === 'verify') {
        const own = JSON.stringify([scope.jobId, req.tier, model]);
        const other = JSON.stringify([
          scope.jobId,
          req.tier === 'verify' ? 'reasoning' : 'verify',
          model,
        ]);
        const history = this.temperatures.get(other);
        const defaults =
          req.tier === 'verify' &&
          temperature === 0.1 &&
          Object.values(this.routes.reasoning).some((target) => target.model === model);
        if (defaults || history?.has(temperature)) throw new ModelFailure('VERIFY_NOT_INDEPENDENT');
        const values = this.temperatures.get(own) ?? new Set<number>();
        values.add(temperature);
        this.temperatures.set(own, values);
      }
      const attemptId = globalThis.crypto.randomUUID();
      let result: Awaited<ReturnType<Provider>>;
      try {
        const persist = async (u: Usage) => {
          try {
            await charge(u, attemptId);
          } catch (error) {
            if (!(error instanceof ModelFailure)) {
              this.accountingErrors.push(error);
              throw new ModelFailure('USAGE_PERSIST_FAILED');
            }
            throw error;
          }
        };
        const physical = this.providersLimits.get(scope.jobId) ?? pLimit(4);
        this.providersLimits.set(scope.jobId, physical);
        const call = physical(() => {
          signal.throwIfAborted();
          return invoke({ ...input, temperature, user, model, signal });
        });
        const settled = call.then(
          async (value) => {
            await persist(value.usage);
            return value;
          },
          async (error) => {
            if (error instanceof ProviderError && error.usage) await persist(error.usage);
            throw error;
          },
        );
        const observed = settled.then(
          () => {},
          () => {},
        );
        this.accounting.add(observed);
        void observed.then(() => this.accounting.delete(observed));
        result = await interruptible(settled, signal);
      } catch (error) {
        if (error instanceof ModelFailure) throw error;
        signal.throwIfAborted();
        const e = error instanceof ProviderError ? error : new ProviderError(503);
        if ((e.status !== 429 && (e.status < 500 || e.status > 599)) || retries >= 3)
          throw new ModelFailure('LLM_UPSTREAM_ERROR');
        failures++;
        await this.wait(1000 * 2 ** retries++, signal);
        continue;
      }
      if (failures < 2) failures = 0;
      signal.throwIfAborted();
      let issue = 'JSON syntax error';
      let parsed: unknown;
      let validJSON = true;
      try {
        parsed = JSON.parse(result.text);
      } catch {
        validJSON = false;
      }
      if (validJSON) {
        const checked = schema.safeParse(parsed);
        if (checked.success)
          return { data: checked.data, usage, model, latencyMs: Date.now() - start };
        issue = JSON.stringify(
          checked.error.issues.map(({ path, code, message }) => ({ path, code, message })),
        );
      }
      if (++repairs > 2) throw new ModelFailure('INVALID_OUTPUT');
      user = `${req.user}\n请重新生成完整 JSON，修复以下错误：${issue}`;
    }
  }
}
