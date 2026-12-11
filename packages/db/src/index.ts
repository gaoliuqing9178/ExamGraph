/**
 * @examgraph/db —— §3.8 的 Drizzle 表定义。
 *
 * 只导出表与枚举，不在这里创建连接：连接由 `apps/api/src/db.ts`
 * （以及 scripts/ 下的迁移与检查脚本）按需创建，避免 import 副作用。
 */
export * from './schema.js';
