import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { orchestrate } from '@examgraph/agent';
import type { Stage, StepStore, LLMClient } from '@examgraph/agent';
import { appendEvent, transaction, emptyUsage, PgLedger } from './workers/ledger.js';
const identity = z.object({
  jobId: z.string().min(1),
  courseId: z.string().min(1),
  userId: z.string().min(1),
});
type Identity = z.infer<typeof identity>;
const checkpoint = z.object({
  completed: z.array(z.string()).default([]),
  output: z.unknown().optional(),
});
const kinds = ['parse', 'graph', 'content', 'eval'] as const;
type Kind = (typeof kinds)[number];
async function owned(db: PoolClient, job: Identity, lock: boolean, kind?: Kind) {
  const { rows } = await db.query<{ checkpoint: unknown; kind: string }>(
    `select j.checkpoint,j.kind from jobs j join courses c on j.course_id=c.id where j.id=$1 and c.id=$2 and c.user_id=$3 ${lock ? 'for update of j' : ''}`,
    [job.jobId, job.courseId, job.userId],
  );
  if (!rows[0] || (kind && kind !== rows[0].kind)) throw Error('NOT_FOUND');
  return rows[0].checkpoint ?? {};
}
function pgStore(db: PoolClient, job: Identity, kind?: Kind): StepStore {
  return {
    async load() {
      return checkpoint.parse(await owned(db, job, false, kind));
    },
    async commit(state, degraded, progress) {
      await transaction(db, async () => {
        const snapshot = await owned(db, job, true, kind);
        const stepKey = state.completed.at(-1)!;
        const stage = stepKey.split(':')[0];
        const { usage } = z
          .object({
            usage: z.object({ prompt: z.number(), completion: z.number() }).default(emptyUsage),
          })
          .parse(snapshot);
        const done = stage === 'S12';
        await db.query(
          `update jobs set checkpoint=coalesce(checkpoint,'{}'::jsonb)||$2::jsonb,progress=$3,status=$4 where id=$1`,
          [job.jobId, JSON.stringify(state), progress, done ? 'done' : 'running'],
        );
        await appendEvent(db, job.jobId, 'checkpoint', {
          stage,
          stepKey,
          payload: state.output,
          degraded,
          usage,
        });
        if (done) {
          const doneExists = await db.query(
            "select 1 from job_events where job_id = $1 and type = 'done' limit 1",
            [job.jobId],
          );
          if (doneExists.rowCount === 0) {
            const outputObj =
              state.output !== null && typeof state.output === 'object'
                ? (state.output as Record<string, unknown>)
                : undefined;
            const outCost =
              outputObj?.['cost'] !== null && typeof outputObj?.['cost'] === 'object'
                ? (outputObj['cost'] as Record<string, unknown>)
                : undefined;
            const chars =
              typeof outCost?.['chars'] === 'number' && Number.isFinite(outCost['chars'])
                ? outCost['chars']
                : undefined;
            const statsObj =
              outputObj?.['stats'] !== null && typeof outputObj?.['stats'] === 'object'
                ? (outputObj['stats'] as Record<string, unknown>)
                : { steps: state.completed.length };
            await appendEvent(db, job.jobId, 'done', {
              courseId: job.courseId,
              stats: statsObj,
              cost: {
                tokens: usage.prompt + usage.completion,
                ...(chars === undefined ? {} : { chars }),
              },
            });
          }
        }
      });
    },
  };
}
/** 会话锁跨越多个短事务，进程退出即释放；账本复用会话，避免小连接池饥饿。 */
export async function runJob(
  pool: Pool,
  job: Identity,
  steps: readonly Stage[],
  input: unknown,
  client?: LLMClient,
  kind?: Kind,
) {
  const db = await pool.connect();
  const args = [job.jobId];
  let destroy = true;
  try {
    await owned(db, job, false, kind);
    await db.query('select pg_advisory_lock(hashtextextended($1, 231))', args);
    const ledger = client?.ledger instanceof PgLedger ? client.ledger.withSession(db) : undefined;
    const bound = ledger ? client!.withLedger(ledger) : client;
    try {
      return await orchestrate(job, steps, input, pgStore(db, job, kind), bound);
    } finally {
      await ledger?.detach();
      await db.query('select pg_advisory_unlock(hashtextextended($1, 231))', args);
      destroy = false;
    }
  } finally {
    db.release(destroy);
  }
}
export async function registerQueues(
  boss: PgBoss,
  pool: Pool,
  build: (
    kind: Kind,
    job: Identity,
    ledger: PgLedger,
  ) => { steps: readonly Stage[]; input: unknown; client?: LLMClient },
) {
  for (const kind of kinds) {
    await boss.createQueue(kind, { retryLimit: 3, retryDelay: 1, retryBackoff: true });
    await boss.work<unknown>(kind, { pollingIntervalSeconds: 1 }, async (jobs) => {
      for (const item of jobs) {
        const job = identity.parse(item.data);
        const { steps, input, client } = build(kind, job, new PgLedger(pool, job.userId));
        await runJob(pool, job, steps, input, client, kind);
      }
    });
  }
}
