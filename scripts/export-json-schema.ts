/**
 * SCHEMA-01 AC3 —— 导出 JSON Schema 并校验与 Zod 一致。
 *
 * 两种模式：
 * - `pnpm schema:export`         生成 packages/schema/schemas/*.json
 * - `pnpm schema:check`          校验已生成文件与 Zod 即时输出一致（CI 阻断项）
 *
 * 一致性判定用「深度规范化后逐字节比较」，而不是 JSON.stringify 顺序敏感的裸比较：
 * 键顺序不同不代表契约不同，但任何键值差异都必须被抓住。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { toJSONSchema } from 'zod/v4/core';

import { schemaRegistry } from '../packages/schema/src/registry.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = join(REPO_ROOT, 'packages', 'schema', 'schemas');

/** 递归按键排序，使比较不受键顺序影响 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort()) out[key] = canonical(src[key]);
    return out;
  }
  return value;
}

function renderOne(entry: (typeof schemaRegistry)[number]): string {
  const json = toJSONSchema(entry.schema, {
    target: 'draft-2020-12',
    io: 'output',
    unrepresentable: 'any',
    cycles: 'ref',
    reused: 'inline',
  }) as Record<string, unknown>;

  // 注入用途说明，便于 LLM Structured Output 场景自解释
  const withMeta = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: entry.name,
    description: entry.description,
    ...json,
  };
  return `${JSON.stringify(canonical(withMeta), null, 2)}\n`;
}

function main(): void {
  const checkOnly = process.argv.slice(2).includes('--check');
  mkdirSync(OUT_DIR, { recursive: true });

  if (checkOnly) {
    console.log('== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==\n');
    const diffs: string[] = [];
    for (const entry of schemaRegistry) {
      const expected = renderOne(entry);
      const path = join(OUT_DIR, `${entry.name}.json`);
      let actual: string;
      try {
        actual = readFileSync(path, 'utf8');
      } catch {
        diffs.push(`${entry.name}.json 缺失`);
        console.log(`  FAIL  ${entry.name.padEnd(22)} 文件缺失`);
        continue;
      }
      const same = expected === actual;
      console.log(
        `  ${same ? 'PASS' : 'FAIL'}  ${entry.name.padEnd(22)} ${same ? '一致' : '不一致'}`,
      );
      if (!same) diffs.push(entry.name);
    }

    if (diffs.length > 0) {
      console.log(`\n共 ${diffs.length} 处不一致：${diffs.join(', ')}`);
      console.log('修复：运行 pnpm schema:export 重新生成后复查差异是否符合预期');
      process.exit(1);
    }
    console.log(`\n全部 ${schemaRegistry.length} 个 schema 一致`);
    process.exit(0);
  }

  console.log('== 导出 JSON Schema ==\n');
  for (const entry of schemaRegistry) {
    const content = renderOne(entry);
    writeFileSync(join(OUT_DIR, `${entry.name}.json`), content, 'utf8');
    console.log(`  ${entry.name.padEnd(22)} ${content.length} B`);
  }
  console.log(`\n已导出 ${schemaRegistry.length} 个 schema 到 packages/schema/schemas/`);
}

main();
