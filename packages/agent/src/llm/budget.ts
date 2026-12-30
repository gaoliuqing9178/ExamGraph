export interface Scope {
  courseId: string;
  jobId: string;
  stepKey: string;
  maxStepTokens?: number;
}
export interface Usage {
  promptTokens: number;
  completionTokens: number;
  /**
   * 思考 token 计数（仅诊断元数据）。
   * DeepSeek / OpenAI 兼容口径下 `reasoningTokens` 是 `completionTokens` 的子项，严禁重复累加到总计。
   */
  reasoningTokens?: number;
  /** 可选：单次物理 provider 调用幂等键（重试产生新键仍计费，重复入账为 no-op）。 */
  attemptId?: string;
}
export function budgetState(course: number, job: number, step: number) {
  return { course, job, step, warning: course >= 960000, blocked: course >= 1200000 };
}
export interface Ledger {
  read(scope: Scope): Promise<ReturnType<typeof budgetState>>;
  add(scope: Scope, usage: Usage): Promise<void>;
}
/** 工程试验预算默认值（不替代产品质量门槛）。 */
export interface TokenBudgetLimits {
  maxTotalTokens?: number;
  maxCompletionTokens?: number;
}
export const SINGLE_COURSE_TEST_BUDGET: Readonly<Required<TokenBudgetLimits>> = Object.freeze({
  maxTotalTokens: 300_000,
  maxCompletionTokens: 80_000,
});
export const EIGHT_COURSE_SMOKE_BUDGET: Readonly<Required<TokenBudgetLimits>> = Object.freeze({
  maxTotalTokens: 800_000,
  maxCompletionTokens: 200_000,
});

/**
 * 调用前输入 token 保守估算（含 25% 误差余量，兼容 CJK 高密度文本与图片占位）。
 * 绝不保存输入正文。
 */
export function estimatePromptTokens(system: string, user: string, imageCount = 0): number {
  const chars = system.length + user.length;
  return Math.ceil((chars / 1.5) * 1.25) + Math.max(0, imageCount) * 1000;
}

export interface BudgetReservation {
  readonly promptTokens: number;
  readonly completionTokens: number;
  settled: boolean;
}

export interface PreCallBudgetSnapshot {
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  reservedTotalTokens: number;
  reservedCompletionTokens: number;
  unresolvedReservedTotalTokens: number;
  unresolvedReservedCompletionTokens: number;
  unknownUsageCalls: number;
  callsAttempted: number;
  callsBlocked: number;
}

/**
 * 同步原子调用前预算预占器（单课程 / 整批跨课程共享）：
 * - `reserve()` 无 `await`，在 JS 事件循环内天然原子，并发调用不会超发；
 * - 返回真实 usage 时按 `promptTokens + completionTokens` 核销（不重复加 `reasoningTokens`）；
 * - 失败或超时未拿到 usage 时保留保守预占并计入 `unknownUsageCalls`，绝不填成 `0`。
 */
export class PreCallBudget {
  private actualPrompt = 0;
  private actualCompletion = 0;
  private actualReasoning = 0;
  private inFlightTotal = 0;
  private inFlightCompletion = 0;
  private unresolvedTotal = 0;
  private unresolvedCompletion = 0;
  private unknownCalls = 0;
  private attempted = 0;
  private blocked = 0;

  constructor(private readonly limits: TokenBudgetLimits) {}

  reserve(promptTokens: number, completionTokens: number): BudgetReservation | null {
    const p = Math.max(0, Math.ceil(promptTokens));
    const c = Math.max(0, Math.ceil(completionTokens));
    const projectedTotal =
      this.actualPrompt + this.actualCompletion + this.inFlightTotal + this.unresolvedTotal + p + c;
    const projectedCompletion =
      this.actualCompletion + this.inFlightCompletion + this.unresolvedCompletion + c;
    if (
      (this.limits.maxTotalTokens !== undefined && projectedTotal > this.limits.maxTotalTokens) ||
      (this.limits.maxCompletionTokens !== undefined &&
        projectedCompletion > this.limits.maxCompletionTokens)
    ) {
      this.blocked += 1;
      return null;
    }
    this.attempted += 1;
    this.inFlightTotal += p + c;
    this.inFlightCompletion += c;
    return { promptTokens: p, completionTokens: c, settled: false };
  }

  /** 核销已发出的预占。若 `actual` 为空表示供应商未返回 usage，保留保守预占并计入未知用量。 */
  settle(reservation: BudgetReservation, actual?: Usage): void {
    if (reservation.settled) return;
    reservation.settled = true;
    const reservedTotal = reservation.promptTokens + reservation.completionTokens;
    this.inFlightTotal = Math.max(0, this.inFlightTotal - reservedTotal);
    this.inFlightCompletion = Math.max(0, this.inFlightCompletion - reservation.completionTokens);
    if (actual === undefined) {
      this.unresolvedTotal += reservedTotal;
      this.unresolvedCompletion += reservation.completionTokens;
      this.unknownCalls += 1;
      return;
    }
    this.actualPrompt += actual.promptTokens;
    this.actualCompletion += actual.completionTokens;
    if (actual.reasoningTokens !== undefined) {
      this.actualReasoning += actual.reasoningTokens;
    }
  }

  /** 仅当请求在真正发往供应商前被中止或组合预算回滚时退还预占，不计未知用量。 */
  releaseUnused(reservation: BudgetReservation): void {
    if (reservation.settled) return;
    reservation.settled = true;
    this.attempted = Math.max(0, this.attempted - 1);
    this.inFlightTotal = Math.max(
      0,
      this.inFlightTotal - (reservation.promptTokens + reservation.completionTokens),
    );
    this.inFlightCompletion = Math.max(0, this.inFlightCompletion - reservation.completionTokens);
  }

  snapshot(): PreCallBudgetSnapshot {
    return {
      promptTokens: this.actualPrompt,
      completionTokens: this.actualCompletion,
      reasoningTokens: this.actualReasoning,
      totalTokens: this.actualPrompt + this.actualCompletion,
      reservedTotalTokens: this.inFlightTotal,
      reservedCompletionTokens: this.inFlightCompletion,
      unresolvedReservedTotalTokens: this.unresolvedTotal,
      unresolvedReservedCompletionTokens: this.unresolvedCompletion,
      unknownUsageCalls: this.unknownCalls,
      callsAttempted: this.attempted,
      callsBlocked: this.blocked,
    };
  }
}

/** 单进程夹具；持久 worker 使用 Postgres 账本。 */
export class MemoryLedger implements Ledger {
  private totals = new Map<string, number>();
  private attempts = new Set<string>();
  private keys(s: Scope) {
    return [
      JSON.stringify([s.courseId]),
      JSON.stringify([s.courseId, s.jobId]),
      JSON.stringify([s.courseId, s.jobId, s.stepKey]),
    ] as const;
  }
  async read(s: Scope) {
    const [course, job, step] = this.keys(s);
    return budgetState(
      this.totals.get(course) ?? 0,
      this.totals.get(job) ?? 0,
      this.totals.get(step) ?? 0,
    );
  }
  async add(s: Scope, u: Usage) {
    if (u.attemptId !== undefined) {
      const attemptKey = JSON.stringify([s.jobId, u.attemptId]);
      if (this.attempts.has(attemptKey)) return;
      this.attempts.add(attemptKey);
    }
    for (const key of this.keys(s))
      this.totals.set(key, (this.totals.get(key) ?? 0) + u.promptTokens + u.completionTokens);
  }
}
