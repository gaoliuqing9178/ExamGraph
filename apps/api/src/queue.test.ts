import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import { expect, it, afterAll } from 'vitest';
import { z } from 'zod';
import { runJob, registerQueues } from './queue.js';
import { PgLedger } from './workers/ledger.js';
import { defineStep } from '@examgraph/agent';
// 显式集成测试，使用本地开发数据库，测试记录由独立用户隔离。
const fileUrl = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
  .match(/^DATABASE_URL=(.+)$/m)?.[1]
  ?.trim();
const url = process.env['EXAMGRAPH_TEST_DATABASE_URL'] ?? fileUrl;
if (!url || new URL(url).hostname !== 'localhost') throw Error('expected local postgres');
const pool = new Pool({ connectionString: url });
afterAll(() => pool.end());
async function fixture(
  run: (job: { userId: string; jobId: string; courseId: string }) => Promise<void>,
) {
  const userId = randomUUID(),
    courseId = randomUUID(),
    jobId = randomUUID();
  await pool.query('insert into users(id,email) values($1,$2)', [
    userId,
    userId + '@example.invalid',
  ]);
  try {
    await pool.query(
      `insert into courses(id,user_id,name,license,status) values($1,$2,'test','fixture','parsing')`,
      [courseId, userId],
    );
    await pool.query(`insert into jobs(id,course_id,status,kind) values($1,$2,'queued','graph')`, [
      jobId,
      courseId,
    ]);
    await run({ userId, courseId, jobId });
  } finally {
    await pool.query('delete from users where id=$1', [userId]);
  }
}
const dbTest = it.runIf(process.env['EXAMGRAPH_PG_TEST'] === '1');
function plan(calls: string[]) {
  return ['S1', 'S2', 'S3', 'S4', 'S7', 'S12'].map((key) =>
    defineStep(z.number(), z.number(), {
      key,
      tier: 'fast',
      retry: { max: 0, backoffMs: [] },
      async run(x) {
        calls.push(key);
        await sleep(5);
        return x + 1;
      },
      async degrade() {
        return -1;
      },
    }),
  );
}
async function state(id: string) {
  return (
    await pool.query(
      `select j.status,j.checkpoint->'completed' as completed, array_agg(e.type order by seq) as events from jobs j join job_events e on j.id=e.job_id where j.id=$1 group by j.id`,
      [id],
    )
  ).rows[0];
}
dbTest('AC1 concurrent delivery and replay commit once', () =>
  fixture(async (job) => {
    const calls: string[] = [];
    const go = () => runJob(pool, job, plan(calls), 0);
    expect(await Promise.all([go(), go(), go()])).toEqual([6, 6, 6]);
    expect(await go()).toBe(6);
    const saved = await state(job.jobId);
    console.log({ calls, saved });
    expect(calls).toEqual(['S1', 'S2', 'S3', 'S4', 'S7', 'S12']);
    expect(saved.completed).toEqual(calls);
    expect(saved.events).toEqual([...Array(6).fill('checkpoint'), 'done']);
    expect(saved.status).toBe('done');
    await expect(runJob(pool, { ...job, userId: randomUUID() }, plan(calls), 0)).rejects.toThrow(
      'NOT_FOUND',
    );
  }),
);
dbTest.each(['before', 'during'])(
  'AC2 worker killed %s step 4',
  (mode) =>
    fixture(async (job) => {
      const child = spawn(
        process.execPath,
        ['--import', 'tsx', 'src/workers/restart.fixture.ts', mode, JSON.stringify(job)],
        { env: { ...process.env, EXAMGRAPH_TEST_URL: url }, stdio: ['ignore', 'pipe', 'inherit'] },
      );
      const exit = once(child, 'exit');
      let log = '';
      child.stdout.on('data', (chunk) => {
        log += String(chunk);
        if (log.includes('PAUSE')) child.kill('SIGKILL');
      });
      const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
      await exit;
      clearTimeout(timer);
      expect(log).toContain('PAUSE');
      const saved = await state(job.jobId);
      expect(saved.completed).toEqual(['S1', 'S2', 'S3']);
      const resumed: string[] = [];
      expect(await runJob(pool, job, plan(resumed), 0)).toBe(6);
      console.log({ mode, log, saved, resumed, after: await state(job.jobId) });
      expect(resumed).toEqual(['S4', 'S7', 'S12']);
    }),
  25000,
);
dbTest('AC4 ledger across workers, ownership, warning once', () =>
  fixture(async (job) => {
    const ledger = new PgLedger(pool, job.userId);
    const scope = { ...job, stepKey: 'S1' };
    const second = { ...scope, jobId: randomUUID() };
    await pool.query(
      `insert into jobs(id,course_id,status,kind) values($1,$2,'queued','content')`,
      [second.jobId, job.courseId],
    );
    await Promise.all(
      Array.from({ length: 4 }, () =>
        ledger.add(scope, { promptTokens: 239999, completionTokens: 1 }),
      ),
    );
    const next = new PgLedger(pool, job.userId);
    expect((await next.read(second)).warning).toBe(true);
    await next.add(second, { promptTokens: 200000, completionTokens: 40000 });
    const result = await ledger.read(second);
    console.log(result);
    expect(result).toMatchObject({ course: 1200000, job: 240000, step: 240000, blocked: true });
    expect((await state(job.jobId)).events).toEqual(['warning']);
    await expect(new PgLedger(pool, randomUUID()).read(scope)).rejects.toThrow('NOT_FOUND');
  }),
);
dbTest(
  'pg-boss consumes graph and registers all four queues',
  () =>
    fixture(async (job) => {
      const schema = 'testagent' + randomUUID().replaceAll('-', '');
      const boss = new PgBoss({ connectionString: url, schema });
      const calls: string[] = [];
      try {
        await boss.start();
        await registerQueues(boss, pool, () => ({ steps: plan(calls), input: 0 }));
        for (const name of ['parse', 'graph', 'content', 'eval'])
          expect(await boss.getQueue(name)).toBeTruthy();
        const id = await boss.send('graph', job);
        expect(id).toBeTruthy();
        await expect
          .poll(async () => (await boss.getJobById('graph', id!))?.state, { timeout: 12000 })
          .toBe('completed');
        expect(calls).toHaveLength(6);
        console.log({ queues: 4, calls });
      } finally {
        await boss.stop();
        if (/^testagent[a-f0-9]{32}$/.test(schema))
          await pool.query(`drop schema if exists ${schema} cascade`);
      }
    }),
  30000,
);
dbTest(
  'one connection can run and bill a duplicate delivery',
  () =>
    fixture(async (job) => {
      const small = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 1200 });
      const { LLMClient, routesFromEnv } = await import('@examgraph/agent');
      const routes = routesFromEnv(
        Object.fromEntries(
          ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
            ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, `p:${t}-${k}`]),
          ),
        ),
      );
      let count = 0;
      const ledger = new PgLedger(small, job.userId);
      const client = new LLMClient(
        routes,
        {
          p: async () => {
            count++;
            return { text: '10', usage: { promptTokens: 5, completionTokens: 1 } };
          },
        },
        ledger,
      );
      const step = defineStep(z.number(), z.number(), {
        key: 'S3',
        tier: 'reasoning',
        retry: { max: 0, backoffMs: [] },
        async run(_, ctx) {
          return (await ctx.request({ user: 'test', system: 'JSON', schema: z.number() })).data;
        },
        async degrade() {
          return -1;
        },
      });
      try {
        const go = () => runJob(small, job, [step], 0, client);
        expect(await Promise.all([go(), go()])).toEqual([10, 10]);
        expect(count).toBe(1);
        expect((await ledger.read({ ...job, stepKey: 'S3' })).course).toBe(6);
      } finally {
        await small.end();
      }
    }),
  10000,
);
dbTest('late usage persists after worker releases its pooled session', () =>
  fixture(async (job) => {
    const { LLMClient, routesFromEnv } = await import('@examgraph/agent');
    const routes = routesFromEnv(
      Object.fromEntries(
        ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
          ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, `p:${t}-${k}`]),
        ),
      ),
    );
    const client = new LLMClient(
      routes,
      {
        p: async () => {
          await sleep(60);
          return { text: '1', usage: { promptTokens: 100, completionTokens: 2 } };
        },
      },
      new PgLedger(pool, job.userId),
    );
    const step = defineStep(z.number(), z.number(), {
      key: 'S3',
      tier: 'reasoning',
      retry: { max: 0, backoffMs: [] },
      async run(_, ctx) {
        return (
          await ctx.request({ user: 'test', system: 'JSON', schema: z.number(), timeoutMs: 10 })
        ).data;
      },
      async degrade() {
        return -1;
      },
    });
    expect(await runJob(pool, job, [step], 0, client)).toBe(-1);
    await client.settleUsage();
    expect((await client.ledger.read({ ...job, stepKey: 'S3' })).course).toBe(102);
    console.log({ lateTokens: 102 });
  }),
);
