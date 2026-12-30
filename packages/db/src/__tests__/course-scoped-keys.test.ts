/**
 * DB-P1 集成守卫（Codex 裁决 #3 §4）：
 * 验证 `0004_course_scoped_keys.sql` 升级回填、同 slug ID 跨课程零撞键、
 * 跨课程外键拒绝、RLS 隔离、以及单课级联删除不误伤同 ID 另一课程。
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadEnv } from '../../../../scripts/lib/env.js';

const TEST_DB = 'examgraph_dbp1_test';
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

const env = loadEnv();
const BASE_URL =
  env['DATABASE_URL'] ?? 'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';

function urlFor(database: string): string {
  const u = new URL(BASE_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

let reachable: boolean;
try {
  const probe = drizzle(urlFor('postgres'));
  await probe.execute(sql`SELECT 1`);
  await probe.$client.end();
  reachable = true;
} catch {
  reachable = false;
}

describe.skipIf(!reachable)('DB-P1 课程作用域复合键（集成，需 Postgres）', () => {
  let admin: ReturnType<typeof drizzle>;
  let pool: Pool;
  let preDir: string;

  beforeAll(async () => {
    admin = drizzle(urlFor('postgres'));
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`));
    await admin.execute(sql.raw(`CREATE DATABASE "${TEST_DB}"`));

    // 构造只含 0000..0003 的临时迁移目录，真实模拟既有生产库升级到 0004 的回填路径
    preDir = mkdtempSync(join(tmpdir(), 'eg-dbp1-'));
    cpSync(MIGRATIONS_FOLDER, preDir, { recursive: true });
    rmSync(join(preDir, '0004_course_scoped_keys.sql'), { force: true });
    const journalPath = join(preDir, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
      entries: Array<{ idx: number }>;
    };
    journal.entries = journal.entries.filter((e) => e.idx < 4);
    writeFileSync(journalPath, `${JSON.stringify(journal, null, 2)}\n`, 'utf8');

    const preDb = drizzle(urlFor(TEST_DB));
    await migrate(preDb, { migrationsFolder: preDir });
    await preDb.$client.end();

    pool = new Pool({ connectionString: urlFor(TEST_DB) });

    // 在 0003 舊表结构下写入存量数据，验证 0004 能正确回填 course_id
    await pool.query(`insert into public.users(id, email) values ('u-mig', 'mig@test.local')`);
    await pool.query(
      `insert into public.courses(id, user_id, name, license, status) values ('c-mig', 'u-mig', '存量课程', '', 'ready')`,
    );
    await pool.query(
      `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
       values ('n-mig', 'c-mig', 'ch1', '存量节点', 'concept', 2, 10, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)`,
    );
    await pool.query(
      `insert into public.lectures(node_id, content_hash, payload, source_coverage, status)
       values ('n-mig', 'lh-mig', '{"v":1}'::jsonb, 1, 'verified')`,
    );
    await pool.query(
      `insert into public.diagrams(node_id, seq, content_hash, spec, svg_key, status)
       values ('n-mig', 0, 'dh-mig', '{}'::jsonb, 'c-mig/d/n-mig.svg', 'verified')`,
    );
    await pool.query(
      `insert into public.audio_assets(hash, node_id, voice_profile_id, storage_key, duration_ms, segments)
       values ('ah-mig', 'n-mig', 'vp1', 'audio/ah-mig.mp3', 1000, '[]'::jsonb)`,
    );
    await pool.query(
      `insert into public.user_node_state(user_id, node_id, p, source)
       values ('u-mig', 'n-mig', 0.4, 'quiz')`,
    );
    await pool.query(
      `insert into public.learning_events(user_id, node_id, mode, action, seconds, at)
       values ('u-mig', 'n-mig', 'read', 'view', 12, '2026-12-15T10:00:00+08:00')`,
    );
    await pool.query(
      `insert into api.node_audio_assets(node_id, course_id, voice_profile_id, hash, status)
       values ('n-mig', 'c-mig', 'vp1', null, 'none')`,
    );

    // 执行真实 0004 迁移
    const postDb = drizzle(urlFor(TEST_DB));
    try {
      await migrate(postDb, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await postDb.$client.end();
    }
  });

  afterAll(async () => {
    await pool?.end();
    if (preDir) rmSync(preDir, { recursive: true, force: true });
    if (admin) {
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`));
      await admin.$client.end();
    }
  });

  it('0004 升级迁移准确回填存量行 course_id，包括分区表 learning_events', async () => {
    for (const tbl of [
      'public.lectures',
      'public.diagrams',
      'public.audio_assets',
      'public.user_node_state',
      'public.learning_events',
    ]) {
      const r = await pool.query<{ course_id: string }>(`select course_id from ${tbl} where node_id = 'n-mig'`);
      expect(r.rows, `${tbl} 应回填 c-mig`).toEqual([{ course_id: 'c-mig' }]);
    }
  });

  it('不同用户/课程允许写入完全相同的 node_id、edge_id、lecture、diagram、state、event 与 node_audio_assets，且 RLS 与级联删除互不干扰', async () => {
    await pool.query(`insert into public.users(id, email) values ('u-a', 'a@test.local'), ('u-b', 'b@test.local')`);
    await pool.query(
      `insert into public.courses(id, user_id, name, license, status) values
       ('c-a', 'u-a', '课程A', '', 'ready'),
       ('c-b', 'u-b', '课程B', '', 'ready')`,
    );

    for (const [cid, uid, label] of [
      ['c-a', 'u-a', 'FROM_A'],
      ['c-b', 'u-b', 'FROM_B'],
    ] as const) {
      await pool.query(
        `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
         values
         ('n-same-1', $1, 'ch1', $2, 'concept', 2, 10, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb),
         ('n-same-2', $1, 'ch1', $2, 'concept', 2, 10, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)`,
        [cid, label],
      );
      await pool.query(
        `insert into public.edges(id, course_id, source, target, type, confidence, why, evidence, origin)
         values ('e-same-1', $1, 'n-same-1', 'n-same-2', 'hard', 0.9, $2, '[]'::jsonb, 'llm')`,
        [cid, label],
      );
      await pool.query(
        `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
         values ($1, 'n-same-1', $2, $3::jsonb, 1, 'verified')`,
        [cid, `lh-${cid}`, JSON.stringify({ owner: label })],
      );
      await pool.query(
        `insert into public.diagrams(course_id, node_id, seq, content_hash, spec, svg_key, status)
         values ($1, 'n-same-1', 0, $2, $3::jsonb, $4, 'verified')`,
        [cid, `dh-${cid}`, JSON.stringify({ owner: label }), `${cid}/diagram/n-same-1.svg`],
      );
      await pool.query(
        `insert into public.audio_assets(hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
         values ($1, $2, 'n-same-1', 'vp1', $3, 1000, '[]'::jsonb)`,
        [`ah-${cid}`, cid, `audio/ah-${cid}.mp3`],
      );
      await pool.query(
        `insert into public.user_node_state(user_id, course_id, node_id, p, source)
         values ($1, $2, 'n-same-1', $3, 'quiz')`,
        [uid, cid, cid === 'c-a' ? 0.2 : 0.8],
      );
      await pool.query(
        `insert into public.learning_events(user_id, course_id, node_id, mode, action, seconds, at)
         values ($1, $2, 'n-same-1', 'read', 'view', 15, '2026-12-20T10:00:00+08:00')`,
        [uid, cid],
      );
      await pool.query(
        `insert into public.diagram_judgments(course_id, node_id, confusion, factors, required)
         values ($1, 'n-same-1', 0.5, '{}'::jsonb, true)`,
        [cid],
      );
      await pool.query(
        `insert into api.node_audio_assets(course_id, node_id, voice_profile_id, hash, status, script_text)
         values ($1, 'n-same-1', 'vp1', null, 'none', $2)`,
        [cid, label],
      );
    }

    // RLS 校验：u-a 读取同 node_id 只能看到 c-a 的数据
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE examgraph_app');
      await client.query("select set_config('app.user_id', 'u-a', true)");
      expect((await client.query('select course_id from public.lectures')).rows).toEqual([
        { course_id: 'c-a' },
      ]);
      expect((await client.query('select course_id from public.diagrams')).rows).toEqual([
        { course_id: 'c-a' },
      ]);
      expect((await client.query('select course_id from public.audio_assets')).rows).toEqual([
        { course_id: 'c-a' },
      ]);
      expect((await client.query('select course_id from public.user_node_state')).rows).toEqual([
        { course_id: 'c-a' },
      ]);
      expect((await client.query('select course_id from public.learning_events')).rows).toEqual([
        { course_id: 'c-a' },
      ]);
      expect((await client.query('select course_id from api.node_audio_assets')).rows).toEqual([
        { course_id: 'c-a' },
      ]);
      // 跨课程伪造写入被 RLS 拒绝
      await expect(
        client.query(
          `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
           values ('c-b', 'n-same-2', 'evil', '{}'::jsonb, 1, 'draft')`,
        ),
      ).rejects.toMatchObject({ code: '42501' });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    // 删除 c-a：级联清理 c-a 全部子表，c-b 相同 ID 行 100% 保留
    await pool.query(`delete from public.courses where id = 'c-a'`);
    for (const tbl of [
      'public.nodes',
      'public.edges',
      'public.lectures',
      'public.diagrams',
      'public.audio_assets',
      'public.user_node_state',
      'public.learning_events',
      'public.diagram_judgments',
      'api.node_audio_assets',
    ]) {
      const aCount = await pool.query<{ n: number }>(
        `select count(*)::int as n from ${tbl} where course_id = 'c-a'`,
      );
      const bCount = await pool.query<{ n: number }>(
        `select count(*)::int as n from ${tbl} where course_id = 'c-b'`,
      );
      expect(aCount.rows[0]!.n, `${tbl} c-a 应已清理`).toBe(0);
      expect(bCount.rows[0]!.n, `${tbl} c-b 同 ID 行应完整保留`).toBeGreaterThan(0);
    }
  });

  it('跨课程外键被拒绝（23503）：c-only-x 节点不能被 c-b 引用', async () => {
    await pool.query(
      `insert into public.courses(id, user_id, name, license, status) values ('c-x', 'u-a', 'X', '', 'ready')`,
    );
    await pool.query(
      `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
       values ('n-only-x', 'c-x', 'ch1', '仅X', 'concept', 2, 10, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)`,
    );

    await expect(
      pool.query(
        `insert into public.edges(id, course_id, source, target, type, confidence, why, evidence, origin)
         values ('e-cross', 'c-b', 'n-only-x', 'n-same-1', 'hard', 0.9, 'cross', '[]'::jsonb, 'llm')`,
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await expect(
      pool.query(
        `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
         values ('c-b', 'n-only-x', 'lh-x', '{}'::jsonb, 1, 'verified')`,
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await expect(
      pool.query(
        `insert into public.learning_events(user_id, course_id, node_id, mode, action, seconds, at)
         values ('u-b', 'c-b', 'n-only-x', 'read', 'view', 5, '2026-12-20T10:00:00+08:00')`,
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
