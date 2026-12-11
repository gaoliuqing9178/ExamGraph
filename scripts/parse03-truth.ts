/**
 * PARSE-03 AC1 —— 真实样本逐页真值草稿生成器。
 *
 * 枚举逻辑在 packages/docparse/src/testing/truth.ts，刻意不复用解析器。
 * 产物供负责人复核后作为 200 张真实可见幻灯片的对照真值。
 *
 * 用法：pnpm parse03:truth
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { enumerateTruthPages } from '../packages/docparse/src/testing/truth.js';
import type { TruthSample } from '../packages/docparse/src/testing/truth.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST = join(FIXTURES, 'manifest.json');
const OUT = join(FIXTURES, 'parse03-truth.json');

interface Manifest {
  samples: { slug: string; file: string; format: string }[];
}

function main(): void {
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest;
  const samples: TruthSample[] = [];

  for (const sample of manifest.samples.filter((s) => s.format === 'pptx')) {
    const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
    const pages = enumerateTruthPages(bytes);
    samples.push({ slug: sample.slug, file: sample.file, pages });
    const total = pages.reduce((n, p) => n + p.units.length, 0);
    console.log(`${sample.slug}: ${pages.length} 页 / ${total} 个非空文本单元`);
  }

  const truth = {
    feature: 'PARSE-03',
    method:
      '独立 OOXML 枚举草稿：逐页读取 p:sp 段落与 a:tbl 非空单元格；不含备注、图片与空文本。需负责人复核后作为人工真值。',
    generatedAt: new Date().toISOString(),
    samples,
  };

  writeFileSync(OUT, `${JSON.stringify(truth, null, 2)}\n`, 'utf8');
  console.log(`\n已写入 ${OUT}`);
}

main();
