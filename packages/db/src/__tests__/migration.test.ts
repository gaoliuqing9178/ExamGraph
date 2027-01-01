/**
 * DB-01 集成守卫：把仓库里的迁移跑进一个全新库，再逐条验 §3.8 的行为。
 *
 * 覆盖 feature_list.json 的 AC1–AC4：
 * - AC1 全新库一次迁移到最终结构（16 张表）
 * - AC2 删除 course 级联清理所有子表
 * - AC3 learning_events 已按月分区（父表 + 分区，行落到正确分区）
 * - AC4 audio_assets.hash 重复插入抛唯一约束错误
 *
 * Postgres 不可达时整组 skip（不是 fail）——与夹具目录为空时的处理一致。
 * 用独立的 `examgraph_db01_test` 库，不碰开发库。
 */
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadEnv } from '../../../../scripts/lib/env.js';
import { maintainEventPartitions } from '../../../../scripts/lib/event-partitions.js';

const TEST_DB = 'examgraph_db01_test';
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

const env = loadEnv();
const BASE_URL =
  env['DATABASE_URL'] ?? 'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';

function urlFor(database: string): string {
  const u = new URL(BASE_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

type Db = ReturnType<typeof drizzle>;

let admin: Db | undefined;
let db: Db | undefined;
let reachable: boolean;

try {
  const probe = drizzle(urlFor('postgres'));
  await probe.execute(sql`SELECT 1`);
  await probe.$client.end();
  reachable = true;
} catch {
  reachable = false;
}

/** 按 course c1 的归属范围计数：只统计本用例插入的行，不受其他用例夹具影响 */
const C1_SCOPED: Readonly<Record<string, string>> = {
  courses: `id = 'c1'`,
  documents: `course_id = 'c1'`,
  doc_pages: `doc_id = 'd1'`,
  nodes: `course_id = 'c1'`,
  edges: `course_id = 'c1'`,
  lectures: `course_id = 'c1'`,
  diagrams: `course_id = 'c1'`,
  audio_assets: `course_id = 'c1'`,
  quiz_items: `course_id = 'c1'`,
  plans: `course_id = 'c1'`,
  user_node_state: `course_id = 'c1'`,
  learning_events: `course_id = 'c1'`,
  jobs: `course_id = 'c1'`,
  job_events: `job_id = 'j1'`,
  diagram_judgments: `course_id = 'c1'`,
};

async function countScoped(table: string): Promise<number> {
  const where = C1_SCOPED[table];
  if (where === undefined) throw new Error(`未声明 ${table} 的统计范围`);
  const res = await db!.execute(
    sql.raw(`SELECT count(*)::int AS n FROM "${table}" WHERE ${where}`),
  );
  return Number(res.rows[0]?.['n']);
}

describe.skipIf(!reachable)('迁移到最终结构（集成，需 Postgres）', () => {
  beforeAll(async () => {
    admin = drizzle(urlFor('postgres'));
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`));
    await admin.execute(sql.raw(`CREATE DATABASE "${TEST_DB}"`));

    db = drizzle(urlFor(TEST_DB));
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  });

  afterAll(async () => {
    await db?.$client.end();
    if (admin) {
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`));
      await admin.$client.end();
    }
  });

  it('AC1 · 全新库一次迁移出 16 张表', async () => {
    const res = await db!.execute(sql`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND c.relispartition = false
      ORDER BY c.relname
    `);
    const names = res.rows.map((r) => String(r['relname']));

    expect(names).toEqual([
      'audio_assets',
      'courses',
      'diagram_judgments',
      'diagrams',
      'doc_pages',
      'documents',
      'edges',
      'job_events',
      'jobs',
      'learning_events',
      'lectures',
      'nodes',
      'plans',
      'quiz_items',
      'user_node_state',
      'users',
    ]);
  });

  it('AC3 · learning_events 是分区父表且至少有一个按月分区', async () => {
    const parent = await db!.execute(sql`
      SELECT relkind FROM pg_class WHERE relname = 'learning_events'
    `);
    expect(parent.rows[0]?.['relkind']).toBe('p');

    const parts = await db!.execute(sql`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_inherits i ON i.inhrelid = c.oid
      WHERE i.inhparent = 'learning_events'::regclass
      ORDER BY c.relname
    `);
    expect(parts.rows.length).toBeGreaterThan(0);
    expect(parts.rows.map((r) => String(r['relname']))).toContain('learning_events_2026_12');
  });

  it('AC4 · 重复插入同一 hash 抛唯一约束错误（23505）', async () => {
    await db!.execute(sql`
      INSERT INTO users (id, email) VALUES ('u-hash', 'hash@example.com')
    `);
    await db!.execute(sql`
      INSERT INTO courses (id, user_id, name, license, status)
      VALUES ('c-hash', 'u-hash', '课程', '', 'ready')
    `);
    await db!.execute(sql`
      INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
      VALUES ('n-hash', 'c-hash', 'ch1', '节点', 'concept', 3, 20, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)
    `);
    const insert = sql`
      INSERT INTO audio_assets (hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
      VALUES ('hash-1', 'c-hash', 'n-hash', 'vp1', 'audio/hash-1.mp3', 1000, '[]'::jsonb)
    `;
    await db!.execute(insert);

    // drizzle 把 pg 的错误包成 DrizzleQueryError，原始错误码在 cause 上
    await expect(db!.execute(insert)).rejects.toMatchObject({
      cause: { code: '23505', constraint: 'audio_assets_hash_pk' },
    });
  });

  it('AC2 · 删除 course 级联清理所有子表', async () => {
    await db!.execute(sql`INSERT INTO users (id, email) VALUES ('u1', 'u1@example.com')`);
    await db!.execute(sql`
      INSERT INTO courses (id, user_id, name, license, status)
      VALUES ('c1', 'u1', '课程', '', 'ready')
    `);
    await db!.execute(sql`
      INSERT INTO documents (id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
      VALUES ('d1', 'c1', 'pptx', 'a.pptx', 'sha-doc', 10, 'c1/source/d1.pptx', 'pending')
    `);
    await db!.execute(sql`
      INSERT INTO doc_pages (doc_id, page, layout) VALUES ('d1', 1, '{}'::jsonb)
    `);
    await db!.execute(sql`
      INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
      VALUES
        ('n1', 'c1', 'ch1', '节点1', 'concept', 3, 20, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb),
        ('n2', 'c1', 'ch1', '节点2', 'concept', 2, 15, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)
    `);
    await db!.execute(sql`
      INSERT INTO edges (id, course_id, source, target, type, confidence, why, evidence, origin)
      VALUES ('e1', 'c1', 'n1', 'n2', 'hard', 0.9, '前置', '[]'::jsonb, 'llm')
    `);
    await db!.execute(sql`
      INSERT INTO lectures (course_id, node_id, content_hash, payload, source_coverage, status)
      VALUES ('c1', 'n1', 'lh1', '{}'::jsonb, 0.5, 'draft')
    `);
    await db!.execute(sql`
      INSERT INTO diagrams (course_id, node_id, seq, content_hash, spec, svg_key, status)
      VALUES ('c1', 'n1', 0, 'dh1', '{}'::jsonb, 'c1/diagram/n1/dh1.svg', 'verified')
    `);
    await db!.execute(sql`
      INSERT INTO audio_assets (hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
      VALUES ('ah1', 'c1', 'n1', 'vp1', 'audio/ah1.mp3', 1000, '[]'::jsonb)
    `);
    await db!.execute(sql`
      INSERT INTO quiz_items (id, course_id, node_id, qtype, stem, options, answer_key, trust_tier)
      VALUES ('q1', 'c1', 'n1', 'true_false', '判断题', NULL, 'true', 'human_verified')
    `);
    await db!.execute(sql`
      INSERT INTO plans (id, course_id, user_id, params, payload, engine_version)
      VALUES ('p1', 'c1', 'u1', '{}'::jsonb, '{}'::jsonb, '0.1.0')
    `);
    await db!.execute(sql`
      INSERT INTO user_node_state (user_id, course_id, node_id, p, source)
      VALUES ('u1', 'c1', 'n1', 0.5, 'default')
    `);
    await db!.execute(sql`
      INSERT INTO learning_events (user_id, course_id, node_id, mode, action, seconds, at)
      VALUES ('u1', 'c1', 'n1', 'read', 'view', 10, '2026-12-15T10:00:00+08:00')
    `);
    await db!.execute(sql`
      INSERT INTO jobs (id, kind, course_id, status, progress)
      VALUES ('j1', 'parse', 'c1', 'active', 0)
    `);
    await db!.execute(sql`
      INSERT INTO job_events (job_id, seq, type, payload) VALUES ('j1', 1, 'started', '{}'::jsonb)
    `);
    await db!.execute(sql`
      INSERT INTO diagram_judgments (course_id, node_id, confusion, factors, required)
      VALUES ('c1', 'n1', 0.7, '{}'::jsonb, true)
    `);

    // 删除前：子表都有数据（否则"删完是 0"是假绿灯）
    for (const t of Object.keys(C1_SCOPED)) {
      if (t === 'courses') continue;
      expect(await countScoped(t), `删除前 ${t} 应有数据`).toBeGreaterThan(0);
    }

    await db!.execute(sql`DELETE FROM courses WHERE id = 'c1'`);

    for (const t of Object.keys(C1_SCOPED)) {
      expect(await countScoped(t), `删除 course 后 ${t} 应为 0`).toBe(0);
    }

    // 用户本身不该被级联删掉（course → user 是多对一）
    const user = await db!.execute(sql`SELECT count(*)::int AS n FROM users WHERE id = 'u1'`);
    expect(Number(user.rows[0]?.['n'])).toBe(1);
  });

  it('AC3 · 事件按 at 落到对应月份分区', async () => {
    await db!.execute(sql`INSERT INTO users (id, email) VALUES ('u2', 'u2@example.com')`);
    await db!.execute(sql`
      INSERT INTO courses (id, user_id, name, license, status)
      VALUES ('c2', 'u2', '课程2', '', 'ready')
    `);
    await db!.execute(sql`
      INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
      VALUES ('n-part', 'c2', 'ch1', '节点', 'concept', 3, 20, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)
    `);
    await db!.execute(sql`
      INSERT INTO learning_events (user_id, course_id, node_id, mode, action, seconds, at)
      VALUES ('u2', 'c2', 'n-part', 'read', 'view', 5, '2026-12-15T10:00:00+08:00')
    `);

    const res = await db!.execute(sql`
      SELECT tableoid::regclass::text AS part FROM learning_events WHERE node_id = 'n-part'
    `);
    expect(res.rows[0]?.['part']).toBe('learning_events_2026_12');
  });

  it('AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT', async () => {
    const conn = db!;
    await conn.execute(sql`INSERT INTO users (id, email) VALUES ('u-roll', 'roll@example.test')`);
    await conn.execute(sql`INSERT INTO courses (id, user_id, name, license, status)
      VALUES ('c-roll', 'u-roll', '课程', '', 'ready')`);
    await conn.execute(sql`INSERT INTO nodes
      (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
      VALUES ('n-roll', 'c-roll', 'ch', '节点', 'concept', 1, 5, '{}', '[]', '[]')`);
    const inserted = await conn.execute(sql`INSERT INTO learning_events
      (user_id, course_id, node_id, mode, action, seconds, at) VALUES
      ('u-roll', 'c-roll', 'n-roll', 'read', 'open', 0, '2028-02-01 00:00:00+08'),
      ('u-roll', 'c-roll', 'n-roll', 'read', 'view', 5, '2028-02-29 23:59:59.999999+08'),
      ('u-roll', 'c-roll', 'n-roll', 'read', 'view', 1, '2028-03-01 00:00:00+08')
      RETURNING tableoid::regclass::text AS part`);
    expect(inserted.rows.map((r) => r.part)).toEqual(Array(3).fill('learning_events_default'));

    const events = sql`SELECT row_to_json(e)::text AS payload, tableoid::regclass::text AS part
      FROM learning_events AS e WHERE node_id = 'n-roll' ORDER BY at`;
    const before = await conn.execute(events);
    await Promise.all([
      maintainEventPartitions(conn, '2028-02'),
      maintainEventPartitions(conn, '2028-02'),
    ]);
    await maintainEventPartitions(conn, '2028-02');
    const after = await conn.execute(events);
    expect(after.rows.map((r) => r.payload)).toEqual(before.rows.map((r) => r.payload));
    expect(after.rows.map((r) => r.part)).toEqual([
      'learning_events_2028_02',
      'learning_events_2028_02',
      'learning_events_default',
    ]);
  });
});
