/**
 * 数据库脚本共用的小工具：连接串解析。
 *
 * 不引入 psql / dropdb（宿主机未安装，见 AGENTS.md §8）：
 * 全部走 Node 客户端（drizzle + pg），换机器也能跑。
 */
import { loadEnv } from './env.js';

/** 读取 DATABASE_URL；未配置时用 .env.example 的本地开发默认值 */
export function databaseUrl(): string {
  const env = loadEnv();
  return env['DATABASE_URL'] ?? 'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';
}

/** 把连接串指向另一个库（用于连 `postgres` 维护库做 DROP/CREATE DATABASE） */
export function urlFor(database: string): string {
  const u = new URL(databaseUrl());
  u.pathname = `/${database}`;
  return u.toString();
}

/** 当前连接串指向的库名 */
export function databaseName(): string {
  return decodeURIComponent(new URL(databaseUrl()).pathname.replace(/^\//, ''));
}

/** 标识符加引号（库名来自连接串，仍做转义，避免拼接出畸形 SQL） */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** 只打印 host/db，不打印密码 */
export function describeTarget(): string {
  const u = new URL(databaseUrl());
  return `${u.host}${u.pathname}`;
}
