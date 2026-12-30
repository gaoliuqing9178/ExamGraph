export interface Scope {
  courseId: string;
  jobId: string;
  stepKey: string;
  maxStepTokens?: number;
}
export interface Usage {
  promptTokens: number;
  completionTokens: number;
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
