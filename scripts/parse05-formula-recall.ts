/**
 * PARSE-05 AC1 —— 真实 OMML 课件的公式块召回率。
 *
 * 真值来自 `src/testing/omml-truth.ts` 的独立标签扫描（不经过公式解析代码），
 * 解析结果来自 `parsePptx`；召回率 = 命中真值文本的 formula 块数 / 真值数。
 *
 * 用法：pnpm parse05:recall
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parsePptx } from '../packages/docparse/src/index.js';
import { enumerateOMathTruth } from '../packages/docparse/src/testing/omml-truth.js';

export interface FormulaRecallResult {
  /** 真值数：顶层、非空、不在 mc:Fallback 内的 oMath */
  truth: number;
  /** 解析出的 formula 块数 */
  parsed: number;
  /** 解析块中线性文本命中真值的数量 */
  matched: number;
  /** 解析出但不在真值里的线性文本（应为 0） */
  extra: string[];
  recall: number;
  /** 可见页里全部 m:oMath 出现次数 */
  occurrences: number;
  /** 其中位于 mc:Fallback 内的次数 */
  fallbackOccurrences: number;
  pages: number;
}

export function measureFormulaRecall(bytes: Uint8Array, docId = 'doc'): FormulaRecallResult {
  const truth = enumerateOMathTruth(bytes);
  const parsed = parsePptx(bytes, { docId });

  const truthTexts = truth.pages.flatMap((page) => page.texts);
  const parsedTexts = parsed.pages.flatMap((page) =>
    page.blocks.filter((block) => block.kind === 'formula').map((block) => block.text),
  );

  const truthSet = new Set(truthTexts);
  const matched = parsedTexts.filter((text) => truthSet.has(text)).length;
  const extra = parsedTexts.filter((text) => !truthSet.has(text));

  return {
    truth: truthTexts.length,
    parsed: parsedTexts.length,
    matched,
    extra,
    recall: truthTexts.length === 0 ? 0 : matched / truthTexts.length,
    occurrences: truth.occurrences,
    fallbackOccurrences: truth.fallbackOccurrences,
    pages: parsed.pages.length,
  };
}

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST = join(FIXTURES, 'manifest.json');

interface FormulaSample {
  slug: string;
  file: string;
}

function main(): void {
  if (!existsSync(MANIFEST)) {
    console.error(`缺少 ${MANIFEST}`);
    process.exitCode = 1;
    return;
  }

  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
    formulaSamples?: FormulaSample[];
  };
  const samples = manifest.formulaSamples ?? [];

  if (samples.length === 0) {
    console.log('manifest.formulaSamples 为空：没有可测的真实公式样本');
    return;
  }

  for (const sample of samples) {
    const path = join(FIXTURES, sample.file);
    if (!existsSync(path)) {
      console.log(`${sample.slug}: 缺样本 ${sample.file}`);
      continue;
    }
    const result = measureFormulaRecall(new Uint8Array(readFileSync(path)), sample.slug);
    console.log(
      `${sample.slug}: 页 ${result.pages} / m:oMath 出现 ${result.occurrences}（Fallback ${result.fallbackOccurrences}）` +
        ` / 真值 ${result.truth} / 解析 ${result.parsed} / 匹配 ${result.matched}` +
        ` / 召回 ${(result.recall * 100).toFixed(1)}%` +
        (result.extra.length === 0 ? '' : ` / 额外块 ${result.extra.length}`),
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
