/**
 * PARSE-08 —— 跨进程渲染锁守卫（不依赖真 Postgres，用假 Pool 模拟会话级 advisory lock）。
 *
 * 覆盖：同键互斥（AC2 的跨进程部分）、取消与等待上限、释放与连接归还、非法键。
 */
import { describe, expect, it } from 'vitest';

import {
  RenderLockAbortedError,
  RenderLockTimeoutError,
  createPgAdvisoryLock,
} from './render-lock.js';
import type { PgLockClient, PgLockPool } from './render-lock.js';

interface FakeRegistry {
  /** key → 持有该锁的客户端 id 集合 */
  held: Map<string, Set<number>>;
  peakHolders: number;
  clients: number;
  releasedClients: number;
}

function createRegistry(): FakeRegistry {
  return { held: new Map<string, Set<number>>(), peakHolders: 0, clients: 0, releasedClients: 0 };
}

interface FakePoolOptions {
  /** pg_advisory_unlock 抛错，模拟解锁失败 */
  unlockFails?: boolean;
  /** 连接归还时是否视为会话结束（真断连会丢锁；连接池复用不会） */
  dropLocksOnRelease?: boolean;
}

function createFakePool(registry: FakeRegistry, options: FakePoolOptions = {}): PgLockPool {
  return {
    async connect(): Promise<PgLockClient> {
      registry.clients += 1;
      const id = registry.clients;
      const mine = new Set<string>();
      let released = false;

      const track = (key: string, hold: boolean): void => {
        const holders = registry.held.get(key) ?? new Set<number>();
        if (hold) holders.add(id);
        else holders.delete(id);
        registry.held.set(key, holders);
        registry.peakHolders = Math.max(registry.peakHolders, holders.size);
      };

      return {
        async query(text, values) {
          if (released) throw new Error('连接已归还后仍被查询');
          const key = String(values?.[0]);
          if (text.includes('pg_try_advisory_lock')) {
            const holders = registry.held.get(key);
            if (holders !== undefined && holders.size > 0) return { rows: [{ locked: false }] };
            track(key, true);
            mine.add(key);
            return { rows: [{ locked: true }] };
          }
          if (text.includes('pg_advisory_unlock')) {
            if (options.unlockFails === true) throw new Error('unlock failed');
            track(key, false);
            mine.delete(key);
            return { rows: [{ unlocked: true }] };
          }
          throw new Error(`假 Pool 未覆盖的 SQL：${text}`);
        },
        release() {
          if (released) throw new Error('连接重复归还');
          released = true;
          registry.releasedClients += 1;
          // 连接池复用时会话仍在，锁必须靠 pg_advisory_unlock 释放；
          // 只有真断连（dropLocksOnRelease）才随会话丢锁。
          if (options.dropLocksOnRelease === true) {
            for (const key of mine) track(key, false);
            mine.clear();
          }
        },
      };
    },
  };
}

describe('PARSE-08 跨进程渲染锁', () => {
  it('取得锁后同键互斥，释放后他人可取得', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const lockA = createPgAdvisoryLock({ pool, key: '808001', pollIntervalMs: 1 });
    const lockB = createPgAdvisoryLock({ pool, key: '808001', pollIntervalMs: 1 });

    const handleA = await lockA.acquire();
    expect(registry.held.get('808001')?.size).toBe(1);

    let acquiredB = false;
    const pendingB = lockB.acquire().then((handle) => {
      acquiredB = true;
      return handle;
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(acquiredB).toBe(false);

    await handleA.release();
    const handleB = await pendingB;
    expect(acquiredB).toBe(true);
    expect(registry.peakHolders).toBe(1);
    await handleB.release();
    expect(registry.held.get('808001')?.size ?? 0).toBe(0);
  });

  it('两个独立锁实例并发抢同一键时最大同时持有数为 1', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const locks = Array.from({ length: 4 }, () =>
      createPgAdvisoryLock({ pool, key: 808001, pollIntervalMs: 1 }),
    );

    await Promise.all(
      locks.map(async (lock) => {
        const handle = await lock.acquire();
        await new Promise((resolve) => setTimeout(resolve, 5));
        await handle.release();
      }),
    );

    expect(registry.peakHolders).toBe(1);
    expect(registry.releasedClients).toBe(4);
  });

  it('不同键互不阻塞', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const first = await createPgAdvisoryLock({ pool, key: '1' }).acquire();
    const second = await createPgAdvisoryLock({ pool, key: '2' }).acquire();

    expect(registry.peakHolders).toBe(1);
    await first.release();
    await second.release();
  });

  it('等待中被取消：抛 RenderLockAbortedError 并归还连接', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const holder = await createPgAdvisoryLock({ pool, key: '7' }).acquire();
    const controller = new AbortController();
    const waiting = createPgAdvisoryLock({ pool, key: '7', pollIntervalMs: 5 }).acquire({
      signal: controller.signal,
    });

    controller.abort();
    await expect(waiting).rejects.toBeInstanceOf(RenderLockAbortedError);
    expect(registry.releasedClients).toBe(1);
    await holder.release();
  });

  it('等待超过上限：抛 RenderLockTimeoutError 并归还连接', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const holder = await createPgAdvisoryLock({ pool, key: '7' }).acquire();

    await expect(
      createPgAdvisoryLock({ pool, key: '7', pollIntervalMs: 5 }).acquire({ timeoutMs: 20 }),
    ).rejects.toBeInstanceOf(RenderLockTimeoutError);
    expect(registry.releasedClients).toBe(1);
    await holder.release();
  });

  it('已取消的信号立即拒绝，不占用连接', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const controller = new AbortController();
    controller.abort();

    await expect(
      createPgAdvisoryLock({ pool, key: '7' }).acquire({ signal: controller.signal }),
    ).rejects.toBeInstanceOf(RenderLockAbortedError);
    expect(registry.clients).toBe(0);
  });

  it('重复 release 只解锁一次', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry);
    const handle = await createPgAdvisoryLock({ pool, key: '9' }).acquire();

    await handle.release();
    await handle.release();
    expect(registry.releasedClients).toBe(1);
    expect(registry.held.get('9')?.size ?? 0).toBe(0);
  });

  it('解锁失败：仍归还连接并抛错，连接池复用时锁会残留到会话结束', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry, { unlockFails: true });
    const handle = await createPgAdvisoryLock({ pool, key: '9' }).acquire();

    await expect(handle.release()).rejects.toThrow('unlock failed');
    expect(registry.releasedClients).toBe(1);
    expect(registry.held.get('9')?.size).toBe(1);
  });

  it('会话真断连时锁随连接释放（advisory lock 的崩溃安全语义）', async () => {
    const registry = createRegistry();
    const pool = createFakePool(registry, { unlockFails: true, dropLocksOnRelease: true });
    const handle = await createPgAdvisoryLock({ pool, key: '9' }).acquire();

    await expect(handle.release()).rejects.toThrow('unlock failed');
    expect(registry.held.get('9')?.size ?? 0).toBe(0);
  });

  it('非法键直接拒绝', () => {
    const pool = createFakePool(createRegistry());
    expect(() => createPgAdvisoryLock({ pool, key: 'abc' })).toThrow(RangeError);
    expect(() => createPgAdvisoryLock({ pool, key: 1.5 })).toThrow(RangeError);
  });
});
