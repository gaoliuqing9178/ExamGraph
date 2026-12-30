import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pLimit from 'p-limit';
import type { z } from 'zod';
import type { Routes, TaskTier } from './router.js';
import {
  estimatePromptTokens,
  type BudgetReservation,
  type Ledger,
  type PreCallBudget,
  type Scope,
  type Usage,
} from './budget.js';
import {
  resolveStageEffort,
  type StageThinkingPolicy,
  type ThinkingEffort,
} from './policy.js';

export type CallRetryReason = 'initial' | 'network_retry' | 'json_repair' | 'outer_retry';

export interface SharedAttemptBudget {
  used: number;
  readonly max: number;
}

export interface CallTelemetryRecord {
  attemptId: string;
  courseId: string;
  jobId: string;
  stepKey: string;
  /** 可选完整子阶段诊断键（如 `S3:ch1`、`S9:n-foo:verify:1`）；不进入 provider 请求体，不影响账本/预算/effort 解析。 */
  diagnosticStepKey?: string;
  inputSha256: string;
  model: string;
  effort: ThinkingEffort;
  maxTokens: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  reasoningTokens: number | null;
  usageKnown: boolean;
  finishReason: string | null;
  retryReason: CallRetryReason;
  status: 'ok' | 'http_error' | 'timeout' | 'aborted' | 'invalid_output' | 'truncated' | 'error';
  httpStatus: number | null;
  latencyMs: number;
  reservedPromptTokens: number;
  reservedCompletionTokens: number;
  at: string;
}

export interface LLMClientOptions {
  budgets?: readonly PreCallBudget[];
  onCallRecord?: (record: CallTelemetryRecord) => void;
  stageEffortOverrides?: Partial<StageThinkingPolicy>;
  defaultMaxTokens?: number;
}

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
  reasoningEffort?: ThinkingEffort;
  attemptBudget?: SharedAttemptBudget;
  initialRetryReason?: CallRetryReason;
  /** 可选完整子阶段诊断键（仅供 `onCallRecord` 记录，不影响 `stepKey` 账本聚合或发往供应商）。 */
  diagnosticStepKey?: string;
}
export interface LLMResponse<T> {
  data: T;
  model: string;
  usage: Usage;
  latencyMs: number;
  finishReason?: string;
}
export type ProviderRequest = Omit<
  LLMRequest<unknown>,
  'signal' | 'schema' | 'attemptBudget' | 'initialRetryReason' | 'diagnosticStepKey'
> & {
  model: string;
  signal: AbortSignal;
};
export type Provider = (
  request: ProviderRequest,
) => Promise<{ text: string; usage: Usage; finishReason?: string }>;
export class ProviderError extends Error {
  constructor(
    readonly status: number,
    readonly usage?: Usage,
  ) {
    super('LLM_UPSTREAM_ERROR');
  }
}
/** 该层已花完重试次数；外层步骤直接降级（401/402/403 上游计费或鉴权错误应由调用方 fail-fast）。 */
export class ModelFailure extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
/** 识别不可降级的上游鉴权/计费错误（HTTP 401/402/403），禁止吞掉并伪装为空结果。 */
export function isFatalUpstreamError(error: unknown): boolean {
  return (
    error instanceof ModelFailure &&
    (error.status === 401 || error.status === 402 || error.status === 403)
  );
}
/** 识别应立即停止同参数重试的输出/预算/调用上限错误。 */
export function isNonRetryableOutputError(error: unknown): boolean {
  return (
    error instanceof ModelFailure &&
    (error.message === 'OUTPUT_TRUNCATED' ||
      error.message === 'CALL_LIMIT_EXCEEDED' ||
      error.message === 'TOKEN_BUDGET_EXCEEDED')
  );
}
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
function hashInput(system: string, user: string): string {
  return createHash('sha256').update(system).update('\0').update(user).digest('hex');
}
export class LLMClient {
  private accounting = new Set<Promise<void>>();
  private accountingErrors: unknown[] = [];
  private temperatures = new Map<string, Set<number>>();
  private readonly defaultMaxTokens: number;
  /** 关闭 worker 前可等候尚未完成的供应商用量，持久化失败会显式抛出。 */
  async settleUsage() {
    await Promise.all([...this.accounting]);
    if (this.accountingErrors.length) throw this.accountingErrors[0];
  }
  withLedger(ledger: Ledger) {
    const bound = new LLMClient(this.routes, this.providers, ledger, this.wait, this.options);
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
    private readonly options: LLMClientOptions = {},
  ) {
    this.defaultMaxTokens = options.defaultMaxTokens ?? 4096;
  }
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
  private reserveAll(promptTokens: number, completionTokens: number): BudgetReservation[] {
    const budgets = this.options.budgets ?? [];
    const acquired: BudgetReservation[] = [];
    for (const budget of budgets) {
      const r = budget.reserve(promptTokens, completionTokens);
      if (r === null) {
        for (let i = 0; i < acquired.length; i += 1) {
          budgets[i]!.releaseUnused(acquired[i]!);
        }
        throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
      }
      acquired.push(r);
    }
    return acquired;
  }
  private settleAll(reservations: readonly BudgetReservation[], actual?: Usage): void {
    const budgets = this.options.budgets ?? [];
    for (let i = 0; i < reservations.length; i += 1) {
      budgets[i]!.settle(reservations[i]!, actual);
    }
  }
  private releaseAll(reservations: readonly BudgetReservation[]): void {
    const budgets = this.options.budgets ?? [];
    for (let i = 0; i < reservations.length; i += 1) {
      budgets[i]!.releaseUnused(reservations[i]!);
    }
  }
  private async run<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>> {
    const start = Date.now();
    const {
      schema,
      signal: external,
      timeoutMs = 60000,
      attemptBudget,
      initialRetryReason = 'initial',
      reasoningEffort: explicitEffort,
      diagnosticStepKey,
      ...input
    } = req;
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = external ? AbortSignal.any([timeout, external]) : timeout;
    const effort =
      explicitEffort ?? resolveStageEffort(scope.stepKey, this.options.stageEffortOverrides);
    const effectiveMaxTokens = req.maxTokens ?? this.defaultMaxTokens;
    const usage: Usage = { promptTokens: 0, completionTokens: 0 };
    const charge = async (u: Usage, attemptId: string) => {
      if (![u.promptTokens, u.completionTokens].every((n) => Number.isSafeInteger(n) && n >= 0))
        throw new ModelFailure('INVALID_USAGE');
      const recordedAttemptId = u.attemptId ?? attemptId;
      await this.ledger.add(scope, {
        promptTokens: u.promptTokens,
        completionTokens: u.completionTokens,
        ...(u.reasoningTokens === undefined ? {} : { reasoningTokens: u.reasoningTokens }),
        attemptId: recordedAttemptId,
      });
      usage.promptTokens += u.promptTokens;
      usage.completionTokens += u.completionTokens;
      if (u.reasoningTokens !== undefined) {
        usage.reasoningTokens = (usage.reasoningTokens ?? 0) + u.reasoningTokens;
      }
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
    let retryReason: CallRetryReason = initialRetryReason;
    for (;;) {
      const state = await this.ledger.read(scope);
      if (this.accountingErrors.length) throw new ModelFailure('USAGE_PERSIST_FAILED');
      signal.throwIfAborted();
      if (state.blocked || state.step >= (scope.maxStepTokens ?? Infinity))
        throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
      if (attemptBudget !== undefined && attemptBudget.used >= attemptBudget.max)
        throw new ModelFailure('CALL_LIMIT_EXCEEDED');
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
      const attemptStart = Date.now();
      const reservedPromptTokens = estimatePromptTokens(
        req.system,
        user,
        req.images?.length ?? 0,
      );
      const reservedCompletionTokens = effectiveMaxTokens;
      const inputSha256 = hashInput(req.system, user);
      const currentRetryReason = retryReason;
      // 调用前原子预占（同步无 await，确保并发与跨课程批次不超预算）
      const reservations = this.reserveAll(reservedPromptTokens, reservedCompletionTokens);
      if (attemptBudget !== undefined) attemptBudget.used += 1;
      let dispatched = false;
      let settledInBudget = false;
      let recorded = false;
      const emitRecord = (
        status: CallTelemetryRecord['status'],
        details: {
          actual?: Usage;
          finishReason?: string;
          httpStatus?: number | null;
        } = {},
      ) => {
        if (recorded) return;
        recorded = true;
        this.options.onCallRecord?.({
          attemptId,
          courseId: scope.courseId,
          jobId: scope.jobId,
          stepKey: scope.stepKey,
          ...(diagnosticStepKey === undefined ? {} : { diagnosticStepKey }),
          inputSha256,
          model,
          effort,
          maxTokens: req.maxTokens ?? null,
          promptTokens: details.actual?.promptTokens ?? null,
          completionTokens: details.actual?.completionTokens ?? null,
          reasoningTokens: details.actual?.reasoningTokens ?? null,
          usageKnown: details.actual !== undefined,
          finishReason: details.finishReason ?? null,
          retryReason: currentRetryReason,
          status,
          httpStatus: details.httpStatus ?? null,
          latencyMs: Date.now() - attemptStart,
          reservedPromptTokens,
          reservedCompletionTokens,
          at: new Date().toISOString(),
        });
      };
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
          dispatched = true;
          return invoke({
            ...input,
            ...(req.maxTokens === undefined ? {} : { maxTokens: req.maxTokens }),
            reasoningEffort: effort,
            temperature,
            user,
            model,
            signal,
          });
        });
        const settled = call.then(
          async (value) => {
            if (!settledInBudget) {
              settledInBudget = true;
              this.settleAll(reservations, value.usage);
            }
            await persist(value.usage);
            return value;
          },
          async (error) => {
            const errorUsage = error instanceof ProviderError ? error.usage : undefined;
            if (!settledInBudget) {
              settledInBudget = true;
              if (!dispatched) this.releaseAll(reservations);
              else this.settleAll(reservations, errorUsage);
            }
            if (errorUsage) await persist(errorUsage);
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
        if (error instanceof ModelFailure) {
          if (!settledInBudget) {
            settledInBudget = true;
            if (!dispatched) this.releaseAll(reservations);
            else this.settleAll(reservations, undefined);
          }
          emitRecord(
            error.message === 'TIMEOUT'
              ? 'timeout'
              : error.message === 'ABORTED'
                ? 'aborted'
                : 'error',
            { httpStatus: error.status ?? null },
          );
          throw error;
        }
        signal.throwIfAborted();
        const e = error instanceof ProviderError ? error : new ProviderError(503);
        emitRecord('http_error', {
          ...(e.usage === undefined ? {} : { actual: e.usage }),
          httpStatus: e.status,
        });
        if (e.status === 401 || e.status === 402 || e.status === 403)
          throw new ModelFailure(`LLM_UPSTREAM_HTTP_${e.status}`, e.status);
        if ((e.status !== 429 && (e.status < 500 || e.status > 599)) || retries >= 3)
          throw new ModelFailure('LLM_UPSTREAM_ERROR', e.status);
        failures++;
        retryReason = 'network_retry';
        await this.wait(1000 * 2 ** retries++, signal);
        continue;
      }
      if (result.finishReason === 'length') {
        emitRecord('truncated', { actual: result.usage, finishReason: 'length' });
        throw new ModelFailure('OUTPUT_TRUNCATED');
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
        if (checked.success) {
          emitRecord('ok', {
            actual: result.usage,
            ...(result.finishReason === undefined ? {} : { finishReason: result.finishReason }),
          });
          return {
            data: checked.data,
            usage,
            model,
            latencyMs: Date.now() - start,
            ...(result.finishReason === undefined ? {} : { finishReason: result.finishReason }),
          };
        }
        issue = JSON.stringify(
          checked.error.issues.map(({ path, code, message }) => ({ path, code, message })),
        );
      }
      emitRecord('invalid_output', {
        actual: result.usage,
        ...(result.finishReason === undefined ? {} : { finishReason: result.finishReason }),
      });
      if (++repairs > 2) throw new ModelFailure('INVALID_OUTPUT');
      retryReason = 'json_repair';
      user = `${req.user}\n请重新生成完整 JSON，修复以下错误：${issue}`;
    }
  }
}
