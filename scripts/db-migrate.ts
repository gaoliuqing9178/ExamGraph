/**
 * DB-01 AC1 —— 把 `packages/db/drizzle/*.sql` 应用到 DATABASE_URL 指向的库。
 *
 * 用 drizzle 自带的 migrator：按 `drizzle/meta/_journal.json` 顺序执行未应用的迁移，
 * 并在 `drizzle.__drizzle_migrations` 里记账。随后补齐 learning_events 的滚动月份。
 *
 * 用法：pnpm db:migrate
 */
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';

import { databaseUrl, describeTarget } from './lib/db.js';
import { maintainEventPartitions } from './lib/event-partitions.js';

const MIGRATIONS_FOLDER = fileURLToPath(new URL('../packages/db/drizzle', import.meta.url));

const db = drizzle(databaseUrl());

try {
  console.log(`== 迁移（目标 ${describeTarget()}）==`);
  console.log(`迁移目录：${MIGRATIONS_FOLDER}`);

  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await maintainEventPartitions(db);

  const applied = await db.execute(
    sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`,
  );
  console.log(`已应用迁移数：${String(applied.rows[0]?.['n'])}`);
  console.log('迁移完成');
} catch (err) {
  console.error('迁移失败：', err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
