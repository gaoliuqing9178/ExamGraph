/**
 * POST /api/v1/courses/:id/state 并发读改写防丢更新回归守卫：
 * 真实场景（≥60 节点课程）：学习页点击「标记完成」提交 `{ done, nodeStates }` 时，
 * 滚动防抖或随堂练习几乎同时发送 `{ progress }` / `{ nodeStates }`。
 * 若事务内缺少 `(userId, courseId)` 串行锁或逐行循环写入 `user_node_state`，
 * `READ COMMITTED` 下并发事务会读到旧快照并覆盖 `done` 与 `nodeStates.p`。
 */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildServer } from './server.js';
import { MemoryObjectStore } from './storage.js';

const PG_ENABLED = process.env['EXAMGRAPH_PG_TEST'] === '1';
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../packages/db/drizzle', import.meta.url));

describe.skipIf(!PG_ENABLED)('POST /api/v1/courses/:id/state 并发防丢更新（需 Postgres）', () => {
  let pool: Pool;
  let app: ReturnType<typeof buildServer>;
  const userIds: string[] = [];

  beforeAll(async () => {
    const db = drizzle(DB_URL);
    try {
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await db.$client.end();
    }
    pool = new Pool({ connectionString: DB_URL, max: 16 });
    app = buildServer({
      pool,
      objectStore: new MemoryObjectStore(),
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      rateLimits: {
        courseCreate: { max: 50, windowMs: 86_400_000 },
        courseIngest: { max: 50, windowMs: 3_600_000 },
        general: { max: 600, windowMs: 60_000 },
      },
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    if (userIds.length > 0) {
      await pool.query('delete from public.users where id = any($1::text[])', [userIds]);
    }
    await pool?.end();
  });

  it('80 节点课程并发写入 done/nodeStates 与 progress 时零丢更新且同步 user_node_state', async () => {
    const userId = `u_sc_${randomUUID().slice(0, 8)}`;
    const courseId = `c_sc_${randomUUID().slice(0, 8)}`;
    userIds.push(userId);
    const headers = { authorization: `Bearer ${userId}` };

    await pool.query('insert into public.users(id, email) values($1, $2)', [
      userId,
      `${userId}@test.local`,
    ]);
    await pool.query(
      "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'Concurrency Course', 'personal', 'ready')",
      [courseId, userId],
    );
    const nodeIds = Array.from({ length: 80 }, (_, i) => `n-${i}`);
    for (const nid of nodeIds) {
      await pool.query(
        `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
         values($1, $2, 'ch1', $1, 'concept', 2, 15, '{"value":1.25}'::jsonb, '[]'::jsonb, '[]'::jsonb)`,
        [nid, courseId],
      );
    }

    const baseNodeStates = Object.fromEntries(
      nodeIds.map((nid) => [
        nid,
        { p: 0.25, source: 'default' as const, updatedAt: '2026-12-30T00:00:00.000Z' },
      ]),
    );
    const seedRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/state`,
      headers,
      payload: { nodeStates: baseNodeStates },
    });
    expect(seedRes.statusCode).toBe(200);

    // 连续 5 轮并发交错：标记完成 + 滚动进度 + 另一节点掌握度更新
    for (let round = 0; round < 5; round += 1) {
      const doneNode = `n-${round}`;
      const peerNode = `n-${round + 10}`;
      const scrollY = 300 + round * 100;
      const doneList = nodeIds.slice(0, round + 1);
      const bulkWithoutTargets = Object.fromEntries(
        Object.entries(baseNodeStates).filter(
          ([k]) => !/^n-(?:[0-4]|1[0-4])$/u.test(k),
        ),
      );
      const responses = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/state`,
          headers,
          payload: {
            done: doneList,
            nodeStates: {
              ...bulkWithoutTargets,
              [doneNode]: {
                p: 0.85,
                source: 'completed',
                updatedAt: `2026-12-30T01:0${round}:00.000Z`,
              },
            },
          },
        }),
        app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/state`,
          headers,
          payload: {
            progress: {
              [doneNode]: {
                mode: 'practice',
                view: 'practice',
                sectionId: 'sec-tldr',
                scrollY,
                audioMs: 0,
              },
            },
          },
        }),
        app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/state`,
          headers,
          payload: {
            nodeStates: {
              [peerNode]: {
                p: 0.65,
                source: 'quiz',
                updatedAt: `2026-12-30T01:0${round}:01.000Z`,
              },
            },
          },
        }),
      ]);
      for (const r of responses) {
        expect(r.statusCode).toBe(200);
      }

      const checkRes = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/state`,
        headers,
      });
      expect(checkRes.statusCode).toBe(200);
      const state = checkRes.json<{
        done: string[];
        nodeStates: Record<string, { p: number; source: string }>;
        progress: Record<string, { scrollY?: number }>;
      }>();
      expect(state.done).toContain(doneNode);
      expect(state.nodeStates[doneNode]?.p).toBe(0.85);
      expect(state.nodeStates[doneNode]?.source).toBe('completed');
      expect(state.nodeStates[peerNode]?.p).toBe(0.65);
      expect(state.progress[doneNode]?.scrollY).toBe(scrollY);
    }

    // 同时核对 public.user_node_state 镜像表与最终状态一致
    const mirror = await pool.query<{ node_id: string; p: number; source: string }>(
      `select node_id, p, source from public.user_node_state
       where user_id = $1 and course_id = $2 and node_id in ('n-0', 'n-10')
       order by node_id asc`,
      [userId, courseId],
    );
    expect(mirror.rows).toEqual([
      { node_id: 'n-0', p: 0.85, source: 'completed' },
      { node_id: 'n-10', p: 0.65, source: 'quiz' },
    ]);
  });
});
