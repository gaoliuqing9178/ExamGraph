/**
 * API-01 SSE 事件校验与推送（§7.2）。
 *
 * - 事件写入前先过 Zod（parseJobEvent），再按 (job_id, seq) 持久化；
 * - 重放只发送 Last-Event-ID 之后已持久化的事件；格式错误/未知事件跳过而不发送；
 * - 空闲每 15 秒发送 `: ping\n\n` 注释心跳，不占业务事件序号；
 * - 15 秒心跳与 poll 间隔可在测试中注入，默认常量见 config.ts。
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';

import { ApiError } from './errors.js';

export const SSE_HEARTBEAT = ': ping\n\n';

const loose = () => z.looseObject({});

const JOB_EVENT_SCHEMAS = {
  stage: loose().extend({ stage: z.string().min(1) }),
  node_added: loose().extend({
    node: loose().extend({ id: z.string().min(1) }),
  }),
  checkpoint: loose().extend({ stage: z.string().min(1) }),
  asset_ready: loose().extend({
    kind: z.string().min(1),
    nodeId: z.string().min(1),
    url: z.string().min(1),
  }),
  asset_failed: loose().extend({
    kind: z.string().min(1),
    nodeId: z.string().min(1),
    reason: z.string().min(1),
  }),
  warning: loose().extend({
    code: z.string().min(1),
    message: z.string(),
  }),
  done: loose().extend({
    courseId: z.string().min(1),
  }),
} as const;

export type JobEventType = keyof typeof JOB_EVENT_SCHEMAS;
export const JOB_EVENT_TYPES = Object.keys(JOB_EVENT_SCHEMAS) as JobEventType[];

export interface ValidatedJobEvent {
  type: JobEventType;
  payload: Record<string, unknown>;
}

export function parseJobEvent(type: string, payload: unknown): ValidatedJobEvent | null {
  if (!Object.hasOwn(JOB_EVENT_SCHEMAS, type)) return null;
  const schema = JOB_EVENT_SCHEMAS[type as JobEventType];
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return null;
  return { type: type as JobEventType, payload: parsed.data as Record<string, unknown> };
}

export function formatSseEvent(
  type: JobEventType,
  seq: number,
  payload: Record<string, unknown>,
): string {
  return `event: ${type}\nid: ${seq}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export function parseLastEventId(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 0;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'Last-Event-ID 必须是非负整数序号', false);
  }
  const seq = Number(trimmed);
  if (!Number.isSafeInteger(seq) || seq < 0) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'Last-Event-ID 必须是非负整数序号', false);
  }
  return seq;
}

export interface StreamJobEventsOptions {
  request: FastifyRequest;
  reply: FastifyReply;
  pool: Pool;
  jobId: string;
  userId: string;
  cursor: number;
  pollMs: number;
  heartbeatMs: number;
  now: () => number;
}

/**
 * 以已鉴权/已核归属后的上下文打开 SSE 流：先重放 seq > cursor 的事件，再轮询增量并
 * 在空闲心跳间隔写注释心跳。返回的清理函数用于服务关闭时结束连接。
 */
export function streamJobEvents(options: StreamJobEventsOptions): () => void {
  const { request, reply, pool, jobId, userId, pollMs, heartbeatMs, now } = options;
  let cursor = options.cursor;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  raw.flushHeaders();
  raw.socket?.setNoDelay(true);
  let lastActivity = now();

  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    if (timer !== undefined) clearTimeout(timer);
    try {
      raw.end();
    } catch {
      // 连接已断开
    }
  };
  raw.on('close', cleanup);
  request.raw.on('aborted', cleanup);

  const write = (chunk: string): void => {
    if (closed || raw.destroyed) {
      cleanup();
      return;
    }
    raw.write(chunk);
  };

  const pump = async (): Promise<void> => {
    if (closed) return;
    try {
      const activeCheck = await pool.query(
        `select 1 from public.jobs j
         join public.courses c on c.id = j.course_id
         where j.id = $1 and c.user_id = $2
           and not exists (select 1 from api.course_deletions cd where cd.course_id = c.id)
           and not exists (select 1 from api.user_deletions ud where ud.user_id = c.user_id)`,
        [jobId, userId],
      );
      if ((activeCheck.rowCount ?? 0) === 0) {
        cleanup();
        return;
      }
      const result = await pool.query<{ seq: number; type: string; payload: unknown }>(
        `select e.seq, e.type, e.payload
         from public.job_events e
         join public.jobs j on j.id = e.job_id
         join public.courses c on c.id = j.course_id
         where e.job_id = $1 and c.user_id = $2 and e.seq > $3
           and not exists (select 1 from api.course_deletions cd where cd.course_id = c.id)
           and not exists (select 1 from api.user_deletions ud where ud.user_id = c.user_id)
         order by e.seq asc`,
        [jobId, userId, cursor],
      );
      let wrote = false;
      for (const row of result.rows) {
        const seq = Number(row.seq);
        cursor = Math.max(cursor, seq);
        const parsed = parseJobEvent(row.type, row.payload);
        if (parsed === null) continue;
        write(formatSseEvent(parsed.type, seq, parsed.payload));
        wrote = true;
      }
      const current = now();
      if (wrote) {
        lastActivity = current;
      } else if (current - lastActivity >= heartbeatMs) {
        write(SSE_HEARTBEAT);
        lastActivity = current;
      }
    } catch {
      cleanup();
      return;
    }
    if (!closed) {
      timer = setTimeout(() => {
        void pump();
      }, pollMs);
    }
  };
  void pump();
  return cleanup;
}

/** 校验后追加一条任务事件（锁 jobs 行分配递增 seq），供管线写入使用。 */
export async function appendJobEvent(
  pool: Pool,
  jobId: string,
  type: string,
  payload: unknown,
): Promise<number> {
  const checked = parseJobEvent(type, payload);
  if (checked === null) {
    throw new Error(`INVALID_JOB_EVENT: ${type}`);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lock = await client.query('select id from public.jobs where id = $1 for update', [jobId]);
    if (lock.rowCount === 0) throw new Error('JOB_NOT_FOUND');
    const next = await client.query<{ seq: number }>(
      'select coalesce(max(seq), 0) + 1 as seq from public.job_events where job_id = $1',
      [jobId],
    );
    const seq = Number(next.rows[0]?.seq ?? 1);
    await client.query(
      'insert into public.job_events(job_id, seq, type, payload) values ($1, $2, $3, $4::jsonb)',
      [jobId, seq, checked.type, JSON.stringify(checked.payload)],
    );
    await client.query('COMMIT');
    return seq;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
