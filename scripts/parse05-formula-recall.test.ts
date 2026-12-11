/**
 * PARSE-05 AC1 —— 真实 OMML 课件召回率守卫。
 *
 * 缺样本时 skip 而非 fail；真值与解析结果分别来自独立枚举器与 parsePptx。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { measureFormulaRecall } from './parse05-formula-recall.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST = join(FIXTURES, 'manifest.json');

interface FormulaSample {
  slug: string;
  file: string;
}

interface Manifest {
  formulaSamples?: FormulaSample[];
}

const manifest: Manifest = existsSync(MANIFEST)
  ? (JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest)
  : {};
const presentSamples = (manifest.formulaSamples ?? []).filter((sample) =>
  existsSync(join(FIXTURES, sample.file)),
);

describe.skipIf(presentSamples.length === 0)('PARSE-05 AC1 —— 真实 OMML 课件', () => {
  it.each(presentSamples.map((sample) => [sample.slug, sample] as const))(
    '%s：真值 > 0、解析块全部命中真值、召回率 ≥ 80%',
    (slug, sample) => {
      const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
      const result = measureFormulaRecall(bytes, slug);

      console.log(
        `[PARSE-05] ${slug}: 页 ${result.pages} / m:oMath 出现 ${result.occurrences}` +
          `（Fallback ${result.fallbackOccurrences}）/ 真值 ${result.truth} / 解析 ${result.parsed}` +
          ` / 匹配 ${result.matched} / 召回 ${(result.recall * 100).toFixed(1)}%`,
      );

      expect(result.truth).toBeGreaterThan(0);
      expect(result.extra).toEqual([]);
      expect(result.recall).toBeGreaterThanOrEqual(0.8);
    },
    120_000,
  );
});
