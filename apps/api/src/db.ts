/**
 * DB-01 —— API 侧的数据库连接。
 *
 * 硬约束：**import 本模块不得建立连接**。`server.ts` 已经踩过"import 就监听端口"的坑，
 * 这里同理——连接只在显式调用 `createDb()` 时创建，测试与 CLI 自行决定要不要连。
 *
 * 表定义来自 `@examgraph/db`（§3.8），本文件不重复声明任何表结构。
 */
import { drizzle } from 'drizzle-orm/node-postgres';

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
