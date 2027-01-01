/** API-01 任务启动（ingest）、SSE 事件订阅与取消（均在 /api/v1 下）。 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';

import { requestUser } from '../auth.js';
import { monthKey, quotaResetAt } from '../config.js';
import type { QuotaConfig } from '../config.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import { parseLastEventId, streamJobEvents } from '../sse.js';

export interface IngestInputs {
  examsText?: string;
  scopeText?: string;
  homeworkText?: string;
}

export interface IngestJob {
  jobId: string;
  courseId: string;
  userId: string;
  inputs: IngestInputs;
}

export interface JobRouteDeps {
  pool: Pool;
  quota: QuotaConfig;
  now: () => Date;
  sseHeartbeatMs: number;
  ssePollMs: number;
  jobRunner?: (job: IngestJob) => void | Promise<void>;
  trackStream?: (close: () => void) => void;
}

const ParamsId = z.object({ id: z.string().min(1) });
const ParamsJob = z.object({ jobId: z.string().min(1) });
const IngestBody = z
  .object({
    examsText: z.string().optional(),
    scopeText: z.string().optional(),
    homeworkText: z.string().optional(),
  })
  .strict();

const NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

export function registerJobRoutes(app: FastifyInstance, deps: JobRouteDeps): void {
  const { pool, quota, now, sseHeartbeatMs, ssePollMs } = deps;

  app.post(
    '/api/v1/courses/:id/ingest',
    { config: { rateBucket: 'courseIngest' } },
    async (request, reply) => {
      const userId = requestUser(request);
      const params = parseInput(ParamsId, request.params);
      const bodyInput: unknown = request.body === undefined ? {} : request.body;
      const body = parseInput(IngestBody, bodyInput);
      const inputs: IngestInputs = {
        ...(body.examsText === undefined ? {} : { examsText: body.examsText }),
        ...(body.scopeText === undefined ? {} : { scopeText: body.scopeText }),
        ...(body.homeworkText === undefined ? {} : { homeworkText: body.homeworkText }),
      };
      const jobId = `j_${randomUUID()}`;
      const at = now();
      await withUserContext(pool, userId, async (client) => {
        const owned = await client.query('select id from public.courses where id=$1 and user_id=$2', [
          params.id,
          userId,
        ]);
        if (owned.rowCount === 0) throw NOT_FOUND();

        const month = monthKey(at);
        const usageRes = await client.query<{ tokens: string; chars: string }>(
          'select tokens, chars from api.monthly_usage where user_id=$1 and month=$2',
          [userId, month],
        );
        const usedTokens = Number(usageRes.rows[0]?.tokens ?? 0);
        const usedChars = Number(usageRes.rows[0]?.chars ?? 0);
        const resetsAt = quotaResetAt(at);
        if (usedTokens >= quota.monthlyTokens) {
          throw new ApiError(
            422,
            'TOKEN_BUDGET_EXCEEDED',
            `本月 Token 额度已耗尽，将于 ${resetsAt} 恢复`,
            true,
            { kind: 'tokens', used: usedTokens, limit: quota.monthlyTokens, resetsAt },
          );
        }
        if (usedChars >= quota.monthlyChars) {
          throw new ApiError(
            422,
            'TTS_BUDGET_EXCEEDED',
            `本月语音字符额度已耗尽，将于 ${resetsAt} 恢复`,
            true,
            { kind: 'chars', used: usedChars, limit: quota.monthlyChars, resetsAt },
          );
        }

        await client.query(
          `insert into public.jobs(id,kind,course_id,status,progress,checkpoint)
           values($1,'graph',$2,'queued',0,$3::jsonb)`,
          [jobId, params.id, JSON.stringify({ inputs })],
        );
        await client.query("update public.courses set status='parsing' where id=$1", [params.id]);
      });

      if (deps.jobRunner !== undefined) {
        const runner = deps.jobRunner;
        const queued: IngestJob = { jobId, courseId: params.id, userId, inputs };
        void Promise.resolve()
          .then(() => runner(queued))
          .catch((error: unknown) => {
            app.log.warn(
              { code: 'JOB_RUNNER_ERROR', errorName: error instanceof Error ? error.name : 'unknown' },
              'job_runner_failed',
            );
          });
      }
      return reply.code(202).send({ jobId });
    },
  );

  app.get('/api/v1/jobs/:jobId/events', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsJob, request.params);
    const rawLastId = request.headers['last-event-id'];
    const lastId = typeof rawLastId === 'string' ? rawLastId : Array.isArray(rawLastId) ? rawLastId[0] : undefined;
    const cursor = parseLastEventId(lastId);
    await withUserContext(pool, userId, async (client) => {
      const res = await client.query(
        `select j.id from public.jobs j
         join public.courses c on c.id = j.course_id
         where j.id = $1 and c.user_id = $2`,
        [params.jobId, userId],
      );
      if (res.rowCount === 0) throw NOT_FOUND();
    });
    const cleanup = streamJobEvents({
      request,
      reply,
      pool,
      jobId: params.jobId,
      userId,
      cursor,
      pollMs: ssePollMs,
      heartbeatMs: sseHeartbeatMs,
      now: () => Date.now(),
    });
    deps.trackStream?.(cleanup);
    return reply;
  });

  app.delete('/api/v1/jobs/:jobId', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsJob, request.params);
    await withUserContext(pool, userId, async (client) => {
      const res = await client.query<{ status: string }>(
        `select j.status from public.jobs j
         join public.courses c on c.id = j.course_id
         where j.id = $1 and c.user_id = $2
         for update of j`,
        [params.jobId, userId],
      );
      const row = res.rows[0];
      if (row === undefined) throw NOT_FOUND();
      if (row.status !== 'done' && row.status !== 'failed' && row.status !== 'cancelled') {
        await client.query("update public.jobs set status='cancelled' where id=$1", [params.jobId]);
      }
    });
    return reply.code(204).send();
  });
}
