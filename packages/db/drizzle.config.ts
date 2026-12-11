/**
 * drizzle-kit 配置（DB-01）。
 *
 * 只负责「从 src/schema.ts 生成 SQL 迁移文件」；迁移的执行由
 * `pnpm db:migrate`（scripts/db-migrate.ts）负责，两者分开：
 * 生成不需要数据库连接，执行才需要。
 *
 * `dbCredentials.url` 仅在 `drizzle-kit push` / `studio` 这类需要连库的命令里用到，
 * 这里给本地开发默认值（与 .env.example 一致），不写任何真实凭据。
 */
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url:
      process.env['DATABASE_URL'] ??
      'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph',
  },
});
