import type { Pool, PoolClient } from 'pg';
import { budgetState } from '@examgraph/agent';
import type { Scope, Usage, Ledger } from '@examgraph/agent';
import { z } from 'zod';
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
});
export const emptyUsage = { prompt: 0, completion: 0, steps: {} };
/** 按课程串行合并已确认的费用，不等待整步完成；保留 checkpoint 的其余字段。 */
export class PgLedger implements Ledger {
  private pending: Promise<unknown> = Promise.resolve();
  private serial<T>(run: () => Promise<T>) {
    const result = this.pending.then(run, run);
    this.pending = result.catch(() => {});
    return result;
  }
  private session: PoolClient | undefined;
  withSession(session: PoolClient) {
    const ledger = new PgLedger(this.pool, this.userId);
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
  ) {}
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
    return {
      usage,
      state: budgetState(
        course,
        usage.prompt + usage.completion,
        Object.hasOwn(usage.steps, s.stepKey) ? usage.steps[s.stepKey]! : 0,
      ),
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
          const { usage, state } = await this.snapshot(db, s);
          const total = u.promptTokens + u.completionTokens;
          usage.prompt += u.promptTokens;
          usage.completion += u.completionTokens;
          usage.steps = { ...usage.steps, [s.stepKey]: state.step + total };
          await db.query(
            `update jobs set checkpoint=coalesce(checkpoint,'{}'::jsonb)||jsonb_build_object('usage',$2::jsonb) where id=$1`,
            [s.jobId, JSON.stringify(usageSchema.parse(usage))],
          );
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
