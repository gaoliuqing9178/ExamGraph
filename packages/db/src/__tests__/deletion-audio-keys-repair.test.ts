/**
 * 0005_deletion_audio_keys_repair.sql 集成回归守卫（Codex 裁决 #4 §1）：
 * 保护从旧版 `0003_media03_api04.sql`（当时尚无 `candidate_audio_keys` 列）升级而来的持久化数据库：
 * 1. 旧库缺列（含存量墓碑行）→ 执行 0005 后补齐两表 `candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb`，存量行保留且默认 `[]`；
 * 2. 新库已有该列 → 0005 幂等无副作用；
 * 3. 重复执行 `migrate()` 幂等通过；
 * 4. 验证 `api.course_deletions` 与 `api.user_deletions` 可直接写入 `candidate_audio_keys`（复现此前 42703）。
 */
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadEnv } from '../../../../scripts/lib/env.js';

const LEGACY_DB = 'examgraph_mig0005_legacy_test';
const FRESH_DB = 'examgraph_mig0005_fresh_test';
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

const env = loadEnv();
const BASE_URL =
  process.env['DATABASE_URL'] ??
  env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';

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

interface ColumnMeta {
  table_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
}

async function readColumnMeta(pool: Pool): Promise<ColumnMeta[]> {
  const res = await pool.query<ColumnMeta>(
    `select table_name, data_type, is_nullable, column_default
     from information_schema.columns
     where table_schema = 'api'
       and table_name in ('course_deletions', 'user_deletions')
       and column_name = 'candidate_audio_keys'
     order by table_name`,
  );
  return res.rows;
}

describe.skipIf(!reachable)('0005 candidate_audio_keys 修复迁移（集成，需 Postgres）', () => {
  let admin: ReturnType<typeof drizzle>;

  beforeAll(async () => {
    admin = drizzle(urlFor('postgres'));
    for (const name of [LEGACY_DB, FRESH_DB]) {
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
      await admin.execute(sql.raw(`CREATE DATABASE "${name}"`));
    }
  });

  afterAll(async () => {
    if (admin) {
      for (const name of [LEGACY_DB, FRESH_DB]) {
        await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
      }
      await admin.$client.end();
    }
  });

  it('从旧 0003 缺列状态升级可补齐两表列并保留存量墓碑行', async () => {
    // 1. 构造模拟旧 0003 升级库：只记录 0000..0004（idx 0..4），并移除两表 candidate_audio_keys 列
    const preDir = await import('node:fs').then(async (fs) => {
      const os = await import('node:os');
      const path = await import('node:path');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eg-mig0005-'));
      fs.cpSync(MIGRATIONS_FOLDER, dir, { recursive: true });
      const journalPath = path.join(dir, 'meta', '_journal.json');
      const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
        entries: Array<{ idx: number }>;
      };
      journal.entries = journal.entries.filter((e) => e.idx < 5);
      fs.writeFileSync(journalPath, `${JSON.stringify(journal, null, 2)}\n`, 'utf8');
      return dir;
    });

    const pool = new Pool({ connectionString: urlFor(LEGACY_DB) });
    try {
      const preDb = drizzle(urlFor(LEGACY_DB));
      try {
        await migrate(preDb, { migrationsFolder: preDir });
      } finally {
        await preDb.$client.end();
      }

      // 模拟旧版 0003 执行后的真实表状态：无 candidate_audio_keys，但已有存量墓碑记录
      await pool.query('alter table api.course_deletions drop column candidate_audio_keys');
      await pool.query('alter table api.user_deletions drop column candidate_audio_keys');
      await pool.query(
        `insert into api.course_deletions(course_id, user_id, purge_after, status)
         values('c-legacy', 'u-legacy', now() + interval '24 hours', 'pending')`,
      );
      await pool.query(
        `insert into api.user_deletions(user_id, purge_after, status)
         values('u-legacy', now() + interval '24 hours', 'pending')`,
      );
      expect(await readColumnMeta(pool)).toEqual([]);

      // 2. 运行真实仓库迁移目录（应执行 0005 修复）
      const postDb = drizzle(urlFor(LEGACY_DB));
      try {
        await migrate(postDb, { migrationsFolder: MIGRATIONS_FOLDER });
        // 3. 再次执行保持幂等
        await migrate(postDb, { migrationsFolder: MIGRATIONS_FOLDER });
      } finally {
        await postDb.$client.end();
      }

      const cols = await readColumnMeta(pool);
      expect(cols).toHaveLength(2);
      for (const col of cols) {
        expect(col.data_type).toBe('jsonb');
        expect(col.is_nullable).toBe('NO');
        expect(col.column_default).toContain('[]');
      }

      // 存量行保留且默认 []
      const legacyCourse = await pool.query<{ candidate_audio_keys: unknown }>(
        `select candidate_audio_keys from api.course_deletions where course_id = 'c-legacy'`,
      );
      const legacyUser = await pool.query<{ candidate_audio_keys: unknown }>(
        `select candidate_audio_keys from api.user_deletions where user_id = 'u-legacy'`,
      );
      expect(legacyCourse.rows[0]?.candidate_audio_keys).toEqual([]);
      expect(legacyUser.rows[0]?.candidate_audio_keys).toEqual([]);

      // 可直接写入新列（不再触发 42703）
      await pool.query(
        `insert into api.course_deletions(course_id, user_id, purge_after, status, candidate_audio_keys)
         values('c-new', 'u-legacy', now() + interval '24 hours', 'pending', '[{"hash":"h1","storageKey":"audio/h1.mp3"}]'::jsonb)`,
      );
    } finally {
      await pool.end();
      const fs = await import('node:fs');
      fs.rmSync(preDir, { recursive: true, force: true });
    }
  });

  it('全新库顺序执行 0000..0005 且重复执行幂等无副作用', async () => {
    const db = drizzle(urlFor(FRESH_DB));
    try {
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await db.$client.end();
    }

    const pool = new Pool({ connectionString: urlFor(FRESH_DB) });
    try {
      const cols = await readColumnMeta(pool);
      expect(cols).toHaveLength(2);
      for (const col of cols) {
        expect(col.data_type).toBe('jsonb');
        expect(col.is_nullable).toBe('NO');
        expect(col.column_default).toContain('[]');
      }
      const migCount = await pool.query<{ n: string }>(
        'select count(*)::text as n from drizzle.__drizzle_migrations',
      );
      expect(Number(migCount.rows[0]?.n)).toBe(6);
    } finally {
      await pool.end();
    }
  });
});
