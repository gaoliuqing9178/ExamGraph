/**
 * PARSE-08 —— 渲染跨进程互斥锁（§10.3「LibreOffice 隔离：单独容器 + 单并发锁」）。
 *
 * worker 可横向扩（§10.3），进程级信号量挡不住多个 worker 进程同时驱动同一个
 * LibreOffice 容器，因此单并发必须由跨进程锁保证。
 *
 * 实现用 Postgres 会话级 advisory lock：持有者崩溃或连接断开时锁随会话自动释放，
 * 不会留下死锁；等待方轮询 `pg_try_advisory_lock`，可被取消信号或等待上限打断。
 */
import { Pool } from 'pg';

/** LibreOffice 单并发的 advisory lock 键（§10.3）；同键即同一把锁 */
export const RENDER_LOCK_KEY = 808_001;

/** 已持有的锁；重复 release 安全 */
export interface RenderLockHandle {
  release(): Promise<void>;
}

export interface RenderLockAcquireOptions {
  /** 外部取消信号 */
  signal?: AbortSignal;
  /** 等待上限（毫秒）；缺省一直等到取得或被取消 */
  timeoutMs?: number;
}

export interface RenderLock {
  acquire(options?: RenderLockAcquireOptions): Promise<RenderLockHandle>;
}

/** pg 客户端与 Pool 的最小结构，避免本模块直接依赖 pg 的类型 */
export interface PgLockClient {
  query(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: readonly Record<string, unknown>[] }>;
  release(): void | Promise<void>;
}

export interface PgLockPool {
  connect(): Promise<PgLockClient>;
}

export interface PgAdvisoryLockOptions {
  pool: PgLockPool;
  /** advisory lock 键：bigint 文本或整数；同键即同一把锁 */
  key: string | number;
  /** 轮询间隔（毫秒），缺省 100 */
  pollIntervalMs?: number;
}

export class RenderLockTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`等待渲染锁超过 ${timeoutMs} ms`);
    this.name = 'RenderLockTimeoutError';
  }
}

export class RenderLockAbortedError extends Error {
  constructor() {
    super('等待渲染锁时被取消');
    this.name = 'RenderLockAbortedError';
  }
}

const DEFAULT_POLL_INTERVAL_MS = 100;
const KEY_PATTERN = /^-?\d{1,19}$/;

function normalizeKey(key: string | number): string {
  const text = typeof key === 'number' ? String(key) : key.trim();
  if (!KEY_PATTERN.test(text)) {
    throw new RangeError(`advisory lock 键必须是 bigint 范围内的整数：${String(key)}`);
  }
  return text;
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new RenderLockAbortedError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort(): void {
      clearTimeout(timer);
      reject(new RenderLockAbortedError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function releaseClient(client: PgLockClient): Promise<void> {
  try {
    await client.release();
  } catch {
    /* 连接已断时忽略：会话级锁随连接释放 */
  }
}

function createHandle(client: PgLockClient, key: string): RenderLockHandle {
  let released = false;
  return {
    async release(): Promise<void> {
      if (released) return;
      released = true;
      let unlockError: unknown;
      try {
        await client.query('SELECT pg_advisory_unlock($1::bigint) AS unlocked', [key]);
      } catch (err) {
        unlockError = err;
      }
      await releaseClient(client);
      if (unlockError !== undefined) throw unlockError;
    },
  };
}

/**
 * Postgres advisory lock 版的跨进程渲染锁。
 * 每次 acquire 从 Pool 取一条专用连接并持有到 release，锁随会话存续。
 */
export function createPgAdvisoryLock(options: PgAdvisoryLockOptions): RenderLock {
  const key = normalizeKey(options.key);
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const pool = options.pool;

  return {
    async acquire(acquireOptions: RenderLockAcquireOptions = {}): Promise<RenderLockHandle> {
      const { signal, timeoutMs } = acquireOptions;
      // 用函数读 aborted：await 期间信号可能变化，直接比较会被 TS 按首次判断收窄
      const isAborted = (): boolean => signal?.aborted === true;
      if (isAborted()) throw new RenderLockAbortedError();
      const startedAt = Date.now();

      const client = await pool.connect();
      try {
        for (;;) {
          const result = await client.query('SELECT pg_try_advisory_lock($1::bigint) AS locked', [
            key,
          ]);
          if (result.rows[0]?.['locked'] === true) {
            return createHandle(client, key);
          }
          if (isAborted()) throw new RenderLockAbortedError();
          if (timeoutMs !== undefined && Date.now() - startedAt >= timeoutMs) {
            throw new RenderLockTimeoutError(timeoutMs);
          }
          await sleep(pollIntervalMs, signal);
        }
      } catch (err) {
        await releaseClient(client);
        throw err;
      }
    },
  };
}

export interface PgRenderLockConfig {
  connectionString: string;
  key?: string | number;
  pollIntervalMs?: number;
  /** 连接池上限，缺省 4 */
  maxConnections?: number;
}

export interface PgRenderLock {
  lock: RenderLock;
  /** 关闭连接池；进程退出前调用 */
  close(): Promise<void>;
}

/** 用 pg Pool 建一把跨进程渲染锁（生产与取证脚本共用） */
export function createPgRenderLock(config: PgRenderLockConfig): PgRenderLock {
  if (config.connectionString === '') {
    throw new Error('渲染锁需要数据库连接串');
  }
  const pool = new Pool({
    connectionString: config.connectionString,
    max: config.maxConnections ?? 4,
  });
  const lockPool: PgLockPool = {
    async connect(): Promise<PgLockClient> {
      const client = await pool.connect();
      return {
        async query(text, values) {
          const result = await client.query(text, values === undefined ? undefined : [...values]);
          return { rows: result.rows as Record<string, unknown>[] };
        },
        release() {
          client.release();
        },
      };
    },
  };

  return {
    lock: createPgAdvisoryLock({
      pool: lockPool,
      key: config.key ?? RENDER_LOCK_KEY,
      ...(config.pollIntervalMs !== undefined ? { pollIntervalMs: config.pollIntervalMs } : {}),
    }),
    async close(): Promise<void> {
      await pool.end();
    },
  };
}
