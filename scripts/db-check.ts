/**
 * DB-01 AC1 —— 校验库结构与 §3.8 一致。
 *
 * 只读，不改库。逐项打印 PASS/FAIL，便于把原文贴进验收报告：
 * 1. 表清单与数量（AC1）
 * 2. learning_events 是分区父表且有按月分区（AC3）
 * 3. 所有外键都是 ON DELETE CASCADE（AC2）
 * 4. audio_assets.hash 有唯一约束（AC4）
 * 5. 迁移记账（drizzle.__drizzle_migrations）
 *
 * 用法：pnpm db:check
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';

import { databaseUrl, describeTarget } from './lib/db.js';
import { missingEventPartitions } from './lib/event-partitions.js';

/** §3.8 的 16 张表 */
const EXPECTED_TABLES = [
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
] as const;

let allPass = true;
const check = (name: string, pass: boolean, detail = ''): void => {
  if (!pass) allPass = false;
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

const db = drizzle(databaseUrl());

try {
  console.log(`== 数据库结构检查（目标 ${describeTarget()}）==\n`);

  console.log('--- 1. 表清单（AC1）---');
  const tables = await db.execute(sql`
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relispartition = false
    ORDER BY c.relname
  `);
  const actual = tables.rows.map((r) => String(r['relname']));
  console.log(`  实际表：${actual.join(', ')}`);
  check(
    '表数量与 §3.8 一致',
    actual.length === EXPECTED_TABLES.length,
    `${actual.length} / ${EXPECTED_TABLES.length}`,
  );
  const missing = EXPECTED_TABLES.filter((t) => !actual.includes(t));
  const extra = actual.filter((t) => !(EXPECTED_TABLES as readonly string[]).includes(t));
  check('无缺失表', missing.length === 0, missing.length ? `缺失：${missing.join(', ')}` : '');
  check('无多余表', extra.length === 0, extra.length ? `多余：${extra.join(', ')}` : '');

  console.log('\n--- 2. learning_events 分区（AC3）---');
  const parent = await db.execute(
    sql`SELECT relkind FROM pg_class WHERE relname = 'learning_events'`,
  );
  const relkind = String(parent.rows[0]?.['relkind'] ?? '');
  check('learning_events 是分区父表', relkind === 'p', `relkind=${relkind || '不存在'}`);

  const parts = await db.execute(sql`
    SELECT c.relname
    FROM pg_class c
    JOIN pg_inherits i ON i.inhrelid = c.oid
    WHERE i.inhparent = 'learning_events'::regclass
    ORDER BY c.relname
  `);
  const partNames = parts.rows.map((r) => String(r['relname']));
  check('至少有一个分区', partNames.length > 0, `分区数 ${partNames.length}`);
  const monthly = partNames.filter((n) => /^learning_events_\d{4}_\d{2}$/.test(n));
  check('存在按月命名的分区', monthly.length > 0, `按月分区 ${monthly.length} 个`);
  const gaps = await missingEventPartitions(db);
  check('滚动窗口内月份齐备', gaps.length === 0, gaps.map((p) => p.name).join(', '));

  console.log('\n--- 3. 外键级联（AC2）---');
  const fks = await db.execute(sql`
    SELECT conrelid::regclass::text AS child, conname, confdeltype
    FROM pg_constraint
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace
    ORDER BY child, conname
  `);
  const nonCascade = fks.rows.filter((r) => String(r['confdeltype']) !== 'c');
  check(
    '所有外键都是 ON DELETE CASCADE',
    fks.rows.length > 0 && nonCascade.length === 0,
    `外键 ${fks.rows.length} 个，非级联 ${nonCascade.length} 个`,
  );
  for (const r of nonCascade) {
    console.log(
      `      ${String(r['child'])} / ${String(r['conname'])} confdeltype=${String(r['confdeltype'])}`,
    );
  }

  console.log('\n--- 4. audio_assets.hash 唯一约束（AC4）---');
  const uniq = await db.execute(sql`
    SELECT conname, contype, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'audio_assets'::regclass AND contype IN ('p', 'u')
  `);
  const hashUnique = uniq.rows.some((r) => String(r['def']).includes('hash'));
  check(
    'hash 上存在主键或唯一约束',
    hashUnique,
    uniq.rows.map((r) => `${String(r['conname'])}: ${String(r['def'])}`).join(' | '),
  );

  console.log('\n--- 5. 迁移记账 ---');
  try {
    const applied = await db.execute(
      sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`,
    );
    const n = Number(applied.rows[0]?.['n']);
    check('已应用迁移', n > 0, `${n} 个`);
  } catch {
    check('已应用迁移', false, 'drizzle.__drizzle_migrations 不存在（还没跑 pnpm db:migrate）');
  }

  console.log(`\n${allPass ? '全部通过' : '存在失败项'}`);
  process.exitCode = allPass ? 0 : 1;
} catch (err) {
  console.error('检查失败：', err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
