/**
 * 把合成夹具落盘（这里才允许 node:fs；构建器本身是纯函数）。
 *
 * 产物：
 *   data/samples/sample.pptx        INFRA-02 AC2 用的中文 PPTX（LibreOffice 转换验证）
 *   data/fixtures/pptx/*.pptx       6 个合成夹具，供 PARSE-* 单测与回归使用
 *
 * 用法：pnpm fixtures:build
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALL_SPECS, cjkFontsSpec } from '@examgraph/docparse/testing/fixtures';
import { buildPptx } from '@examgraph/docparse/testing/pptx-builder';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURE_DIR = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const SAMPLE_DIR = join(REPO_ROOT, 'data', 'samples');

mkdirSync(FIXTURE_DIR, { recursive: true });
mkdirSync(SAMPLE_DIR, { recursive: true });

const rows: { path: string; bytes: number; sha256: string }[] = [];

for (const { name, spec } of ALL_SPECS) {
  const bytes = buildPptx(spec);
  const path = join(FIXTURE_DIR, `${name}.pptx`);
  writeFileSync(path, bytes);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  rows.push({
    path: path.replace(`${REPO_ROOT}\\`, '').replace(/\\/g, '/'),
    bytes: bytes.byteLength,
    sha256: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join(''),
  });
}

// INFRA-02 AC2 的验收样本：中文字形压力最大的一份
const sample = buildPptx(cjkFontsSpec);
const samplePath = join(SAMPLE_DIR, 'sample.pptx');
writeFileSync(samplePath, sample);

console.log('== 合成夹具已生成 ==');
for (const r of rows) {
  console.log(`  ${r.path.padEnd(44)} ${String(r.bytes).padStart(7)} B  ${r.sha256.slice(0, 16)}…`);
}
console.log(
  `  ${'data/samples/sample.pptx'.padEnd(44)} ${String(sample.byteLength).padStart(7)} B`,
);
console.log(`\n共 ${rows.length} 个夹具 + 1 个验收样本`);
