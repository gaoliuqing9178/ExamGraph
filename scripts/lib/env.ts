/**
 * 极简 .env.local 读取器。
 *
 * 只做一件事：把仓库根的 .env.local 解析成 Record<string, string>，
 * 已存在的 process.env 优先（CI/容器注入的变量不应被本地文件覆盖）。
 * 不引第三方依赖——规格未列出 dotenv，且这里的需求只有"读键值对"。
 *
 * 注意：本文件属于 scripts/（Node 侧），不受 packages/* 的边界约束。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** 解析 dotenv 文本：支持 # 注释、空行、KEY=VALUE、可选引号与行内注释 */
export function parseEnvText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

/** 读取 .env.local（不存在则返回空对象），process.env 优先 */
export function loadEnv(): Record<string, string> {
  const path = join(REPO_ROOT, '.env.local');
  const fromFile = existsSync(path) ? parseEnvText(readFileSync(path, 'utf8')) : {};
  const merged: Record<string, string> = { ...fromFile };
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined) merged[k] = v;
  }
  return merged;
}
