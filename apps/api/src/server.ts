/**
 * @examgraph/api —— Fastify 服务入口。
 *
 * INFRA-01 阶段只有规格已定义的 `GET /health`（§7.1 返回 `{ status, version }`）；
 * 其余路由由 API-* 交付，此处不预先发明路径。
 *
 * 注意：`buildServer()` 必须是纯工厂——import 本模块不得监听端口，
 * 否则测试与 CLI 工具会被副作用污染（已踩过这个坑）。
 */
import { pathToFileURL } from 'node:url';

import Fastify from 'fastify';

import { SCHEMA_VERSION } from '@examgraph/schema';

export const API_VERSION = '0.1.0';

export function buildServer() {
  const app = Fastify({
    logger: { level: process.env['LOG_LEVEL'] ?? 'info' },
  });

  app.get('/health', async () => ({ status: 'ok' as const, version: API_VERSION }));

  return app;
}

/** 仅在作为进程入口执行时启动监听；被 import 时不动。 */
async function main(): Promise<void> {
  const app = buildServer();
  const port = Number(process.env['PORT'] ?? 3000);
  const host = process.env['HOST'] ?? '0.0.0.0';
  await app.listen({ port, host });
  app.log.info({ schemaVersion: SCHEMA_VERSION }, 'examgraph api 已启动');
}

const isEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntry) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
