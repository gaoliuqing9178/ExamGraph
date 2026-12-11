/**
 * DB-01 AC1 的前置 —— 造一个「全新库」。
 *
 * 宿主机没有 `dropdb`/`psql`（AGENTS.md §8），所以用 Node 客户端完成等价动作：
 * 连 `postgres` 维护库 → DROP DATABASE ... WITH (FORCE) → CREATE DATABASE →
 * 重放 `docker/init.sql`（扩展与时区），与容器首次启动后的状态一致。
 *
 * ⚠️ 会删掉 DATABASE_URL 指向的整个库，只用于本地开发。
 *
 * 用法：pnpm db:reset && pnpm db:migrate && pnpm db:check
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';

import { databaseName, quoteIdent, urlFor } from './lib/db.js';

const INIT_SQL = fileURLToPath(new URL('../docker/init.sql', import.meta.url));

/** 极简切分：去掉整行注释后按 `;` 结尾切语句（init.sql 只有两条简单语句） */
function splitStatements(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const target = databaseName();
const ident = quoteIdent(target);

const admin = drizzle(urlFor('postgres'));
try {
  console.log(`== 重置数据库 ${target} ==`);
  await admin.execute(sql.raw(`DROP DATABASE IF EXISTS ${ident} WITH (FORCE)`));
  await admin.execute(sql.raw(`CREATE DATABASE ${ident}`));
  console.log(`  已 DROP + CREATE ${target}`);
} catch (err) {
  console.error('重置失败：', err);
  process.exitCode = 1;
} finally {
  await admin.$client.end();
}

if (process.exitCode === undefined) {
  const db = drizzle(urlFor(target));
  try {
    for (const stmt of splitStatements(readFileSync(INIT_SQL, 'utf8'))) {
      // init.sql 里写死了库名，换成当前目标库
      const rewritten = stmt.replace(/ALTER DATABASE\s+\S+/i, `ALTER DATABASE ${ident}`);
      await db.execute(sql.raw(rewritten));
      console.log(`  init.sql: ${rewritten.replace(/\s+/g, ' ')}`);
    }
    console.log('重置完成');
  } catch (err) {
    console.error('重放 docker/init.sql 失败：', err);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
