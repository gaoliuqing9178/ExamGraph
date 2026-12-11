/**
 * PARSE-08 AC1 样本守卫：可转换 PPTX 必须恰为 8 份互不相同的真实课件。
 *
 * 组成：`manifest.samples` 里的 PPTX（TRACK-01 的 8 门课矩阵，4 份 PPTX）
 * + `manifest.supplementalPptx`（PARSE-08 补的独立授权 PPTX，4 份）。
 * 每份都要在盘、≤5 MB、字节数与 manifest 一致、授权文件齐备、来源可追溯。
 *
 * 漂移场景（少一份、字节数对不上、license.md 被删、超 5 MB、与其他样本 sha256 重复、
 * 补充样本缺来源链接）都会红。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const FIXTURES = fileURLToPath(new URL('../data/fixtures/pptx/', import.meta.url));
const MAX_BYTES = 5 * 1024 * 1024;

interface PptxEntry {
  slug: string;
  file: string;
  licenseFile: string;
  format: string;
  bytes: number;
  license: string;
  source: string;
  sourceUrl?: string;
  author?: string;
}

interface Manifest {
  samples: PptxEntry[];
  supplementalPptx?: PptxEntry[];
}

const manifest = JSON.parse(
  readFileSync(new URL('../data/fixtures/pptx/manifest.json', import.meta.url), 'utf8'),
) as Manifest;

const samplePptx = manifest.samples.filter((sample) => sample.format === 'pptx');
const supplemental = manifest.supplementalPptx ?? [];
const allPptx = [...samplePptx, ...supplemental];

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('PARSE-08 AC1 样本', () => {
  it('可转换 PPTX 恰为 8 份：samples 4 份 + supplementalPptx 4 份', () => {
    expect(samplePptx).toHaveLength(4);
    expect(supplemental).toHaveLength(4);
    expect(allPptx).toHaveLength(8);
  });

  it('slug 互不相同', () => {
    expect(new Set(allPptx.map((entry) => entry.slug)).size).toBe(8);
  });

  it.each(allPptx.map((entry) => [entry.slug, entry] as const))(
    '%s：样本文件与 license.md 都在磁盘上',
    (_slug, entry) => {
      expect(existsSync(`${FIXTURES}${entry.file}`), `缺样本 ${entry.file}`).toBe(true);
      expect(existsSync(`${FIXTURES}${entry.licenseFile}`), `缺授权文件 ${entry.licenseFile}`).toBe(
        true,
      );
    },
  );

  it.each(allPptx.map((entry) => [entry.slug, entry] as const))(
    '%s：≤5 MB 且 manifest.bytes 与实际一致',
    (_slug, entry) => {
      const actual = statSync(`${FIXTURES}${entry.file}`).size;
      expect(entry.bytes).toBe(actual);
      expect(actual).toBeLessThanOrEqual(MAX_BYTES);
    },
  );

  it.each(supplemental.map((entry) => [entry.slug, entry] as const))(
    '%s：补充样本的授权与来源可追溯',
    (_slug, entry) => {
      expect(entry.format).toBe('pptx');
      expect(entry.license.length).toBeGreaterThan(0);
      expect(entry.source.length).toBeGreaterThan(0);
      expect(entry.sourceUrl, '缺来源链接').toBeDefined();
      expect(entry.author, '缺作者/机构').toBeDefined();
    },
  );

  it('8 份 PPTX 互不相同（sha256 去重后仍为 8）', () => {
    const digests = allPptx.map((entry) => sha256(`${FIXTURES}${entry.file}`));
    expect(new Set(digests).size).toBe(8);
  });
});
