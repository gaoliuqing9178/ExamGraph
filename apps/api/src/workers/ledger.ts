import type { Pool, PoolClient } from 'pg';
import { budgetState } from '@examgraph/agent';
import type { Scope, Usage, Ledger } from '@examgraph/agent';
import { z } from 'zod';
import { monthKey, quotaFromEnv } from '../config.js';
import { parseJobEvent } from '../sse.js';
export async function transaction<T>(db: PoolClient, run: () => Promise<T>) {
  await db.query('BEGIN');
  try {
    const result = await run();
    await db.query('COMMIT');
    return result;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
/** 调用方已锁定所属 jobs 行；同一次事务内分配 seq。写入前先过 §7.2 事件 Zod 契约。 */
export async function appendEvent(db: PoolClient, id: string, type: string, payload: unknown) {
  const checked = parseJobEvent(type, payload);
  if (checked === null) throw new Error(`INVALID_JOB_EVENT: ${type}`);
  await db.query(
    `insert into job_events(job_id,seq,type,payload) select $1,coalesce(max(seq),0)+1,$2,$3::jsonb from job_events where job_id=$1`,
    [id, checked.type, JSON.stringify(checked.payload)],
  );
}
const count = z.number().int().nonnegative();
const usageSchema = z.object({
  prompt: count,
  completion: count,
  steps: z.record(z.string(), count),
  attemptsByStep: z.record(z.string(), count).optional(),
  recordedAttempts: z.array(z.string()).optional(),
});
export const emptyUsage = { prompt: 0, completion: 0, steps: {} };
export interface PgLedgerOptions {
  monthlyTokenLimit?: number;
  now?: () => Date;
}
/**
 * 按课程串行合并已确认的费用，并在同一事务中同步写入 `jobs.checkpoint.usage` 与 UTC 月份
 * `api.monthly_usage.tokens`；支持 `attemptId` 幂等去重与跨并发任务的月度 Token 额度阻断。
 */
export class PgLedger implements Ledger {
  private pending: Promise<unknown> = Promise.resolve();
  private serial<T>(run: () => Promise<T>) {
    const result = this.pending.then(run, run);
    this.pending = result.catch(() => {});
    return result;
  }
  private session: PoolClient | undefined;
  private readonly monthlyTokenLimit: number;
  private readonly now: () => Date;
  withSession(session: PoolClient) {
    const ledger = new PgLedger(this.pool, this.userId, this.options);
    ledger.session = session;
    return ledger;
  }
  async detach() {
    await this.pending;
    this.session = undefined;
  }
  constructor(
    private pool: Pool,
    private userId: string,
    private options: PgLedgerOptions = {},
  ) {
    this.monthlyTokenLimit = options.monthlyTokenLimit ?? quotaFromEnv().monthlyTokens;
    this.now = options.now ?? (() => new Date());
  }
  private async snapshot(db: Pool | PoolClient, s: Scope) {
    const { rows } = await db.query<{ id: string; usage: unknown }>(
      `select j.id,j.checkpoint->'usage' as usage from jobs j join courses c on c.id=j.course_id where c.user_id=$1 and c.id=$2`,
      [this.userId, s.courseId],
    );
    let course = 0;
    let usage: z.infer<typeof usageSchema> | undefined;
    for (const row of rows) {
      const u = usageSchema.parse(row.usage ?? emptyUsage);
      course += u.prompt + u.completion;
      if (row.id === s.jobId) usage = u;
    }
    if (!usage) throw Error('NOT_FOUND');
    const month = monthKey(this.now());
    const monthlyRes = await db.query<{ tokens: string }>(
      'select tokens from api.monthly_usage where user_id=$1 and month=$2',
      [this.userId, month],
    );
    const monthlyTokens = Number(monthlyRes.rows[0]?.tokens ?? 0);
    const base = budgetState(
      course,
      usage.prompt + usage.completion,
      Object.hasOwn(usage.steps, s.stepKey) ? usage.steps[s.stepKey]! : 0,
    );
    return {
      usage,
      month,
      monthlyTokens,
      state: {
        ...base,
        blocked: base.blocked || monthlyTokens >= this.monthlyTokenLimit,
      },
    };
  }
  async read(s: Scope) {
    return this.serial(async () => (await this.snapshot(this.session ?? this.pool, s)).state);
  }
  async add(s: Scope, u: Usage) {
    return this.serial(async () => {
      const db = this.session ?? (await this.pool.connect());
      try {
        await transaction(db, async () => {
          const params = [this.userId, s.courseId, s.jobId];
          const lock = await db.query(
            'select j.id from jobs j join courses c on c.id=j.course_id where c.user_id=$1 and c.id=$2 and j.id=$3 for update of c,j',
            params,
          );
          if (!lock.rowCount) throw Error('NOT_FOUND');
          const { usage, state, month } = await this.snapshot(db, s);
          if (
            u.attemptId !== undefined &&
            usage.recordedAttempts !== undefined &&
            usage.recordedAttempts.includes(u.attemptId)
          ) {
            return;
          }
          const total = u.promptTokens + u.completionTokens;
          usage.prompt += u.promptTokens;
          usage.completion += u.completionTokens;
          usage.steps = { ...usage.steps, [s.stepKey]: state.step + total };
          usage.attemptsByStep = {
            ...(usage.attemptsByStep ?? {}),
            [s.stepKey]: (usage.attemptsByStep?.[s.stepKey] ?? 0) + 1,
          };
          if (u.attemptId !== undefined) {
            usage.recordedAttempts = [...(usage.recordedAttempts ?? []), u.attemptId];
          }
          await db.query(
            `update jobs set checkpoint=coalesce(checkpoint,'{}'::jsonb)||jsonb_build_object('usage',$2::jsonb) where id=$1`,
            [s.jobId, JSON.stringify(usageSchema.parse(usage))],
          );
          if (total > 0) {
            await db.query(
              `insert into api.monthly_usage(user_id, month, tokens, chars)
               values($1, $2, $3, 0)
               on conflict (user_id, month)
               do update set tokens = api.monthly_usage.tokens + excluded.tokens`,
              [this.userId, month, total],
            );
          }
          if (!state.warning && budgetState(state.course + total, 0, 0).warning)
            await appendEvent(db, s.jobId, 'warning', {
              code: 'TOKEN_BUDGET_80',
              stage: s.stepKey,
              message: '课程用量已达 80%',
            });
        });
      } finally {
        if (!this.session) db.release();
      }
    });
  }
}
