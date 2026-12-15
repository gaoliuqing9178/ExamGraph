/**
 * DB-01 —— API 侧的数据库连接。
 *
 * 硬约束：**import 本模块不得建立连接**。`server.ts` 已经踩过"import 就监听端口"的坑，
 * 这里同理——连接只在显式调用 `createDb()` 时创建，测试与 CLI 自行决定要不要连。
 *
 * 表定义来自 `@examgraph/db`（§3.8），本文件不重复声明任何表结构。
 * API-01 起增加 `withUserContext`：事务内切换到应用角色 examgraph_app 并写入
 * `app.user_id`，让 §8.2 的 RLS 策略在每个业务查询上生效。
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';

import * as schema from '@examgraph/db';

export type AppDb = ReturnType<typeof createDb>;

/**
 * 创建带 schema 的 drizzle 实例（底层是 pg Pool，连接是惰性的：
 * 只有第一次查询才真正连库）。
 *
 * @param connectionString 默认读 `DATABASE_URL`；缺失即抛错，不静默连到别处。
 */
export function createDb(connectionString: string | undefined = process.env['DATABASE_URL']) {
  if (connectionString === undefined || connectionString === '') {
    throw new Error('DATABASE_URL 未设置：无法创建数据库连接');
  }
  return drizzle(connectionString, { schema });
}

/**
 * 在事务内以应用数据库角色执行回调：
 * `SET LOCAL ROLE examgraph_app` + `set_config('app.user_id', userId, true)`。
 * RLS 策略通过 `api.current_user_id()` 读取该设置；事务结束自动还原角色与设置。
 */
export async function withUserContext<T>(
  pool: Pool,
  userId: string,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE examgraph_app');
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // 连接已损坏时忽略回滚错误
    }
    throw error;
  } finally {
    client.release();
  }
}
