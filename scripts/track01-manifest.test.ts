/**
 * TRACK-01 守卫：manifest.json 必须与磁盘上的样本一致。
 *
 * 覆盖 feature_list.json 的 AC1（8 份样本与授权文件齐备）与 AC2 的「≤5 MB」部分；
 * 「LibreOffice 可打开」需要容器，由验收方 / `pnpm verify:libreoffice` 类命令实测，不在这里跑。
 *
 * 漂移场景（少一份样本、字节数对不上、license.md 被删、超 5 MB、OCR 样本丢失）都会红。
 *
 * 变异测试（2026-12-08，AGENTS.md §11）：临时改 `manifest.json` 后跑
 * `pnpm exec vitest run scripts/track01-manifest.test.ts`，四次均 `Tests 1 failed | 26 passed (27)`：
 * - 计网 `bytes` 2266482→2266483 → 「≤5 MB 且 manifest.bytes 与实际一致」红
 * - `ocrDegradationSample` 指向有文本层的样本 → 「恰好一份无文本层样本」红
 * - 数据结构 `hasTextLayer` false→true → 同上用例红
 * - 学科名「生理学」改名 → 「恰好 8 门课，学科与 §9.4 一致」红
 * 还原后 `Tests 27 passed (27)`，manifest 字节与原文件完全一致。
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { enumerateOMathTruth } from '../packages/docparse/src/testing/omml-truth.js';

const FIXTURES = fileURLToPath(new URL('../data/fixtures/pptx/', import.meta.url));
const MAX_BYTES = 5 * 1024 * 1024;

/** §9.4 的 8 门样本课程 */
const EXPECTED_COURSES = [
  '计算机网络',
  '数据结构',
  '线性代数',
  '概率论与数理统计',
  '微观经济学',
  '生理学',
  '法理学',
  '中国近现代史',
] as const;

interface Sample {
  course: string;
  slug: string;
  file: string;
  licenseFile: string;
  format: 'pptx' | 'pdf';
  bytes: number;
  pages: number;
  imageBlocks: number;
  hasNotes: boolean;
  notesPages: number;
  hasTextLayer: boolean;
  source: string;
  license: string;
  specDeviation: string | null;
}

interface Manifest {
  feature: string;
  ocrDegradationSample: string;
  samples: Sample[];
  /** PARSE-05 的真实公式样本（不计入 §9.4 的 8 门课） */
  formulaSamples?: FormulaSample[];
}

interface FormulaSample {
  slug: string;
  file: string;
  licenseFile: string;
  bytes: number;
  source: string;
  license: string;
  /** 独立枚举器清点的 m:oMath 出现次数与真值数（防漂移） */
  omathOccurrences: number;
  omathTruth: number;
}

const manifest = JSON.parse(
  readFileSync(new URL('../data/fixtures/pptx/manifest.json', import.meta.url), 'utf8'),
) as Manifest;

describe('TRACK-01 manifest', () => {
  it('恰好 8 门课，学科与 §9.4 一致', () => {
    expect(manifest.feature).toBe('TRACK-01');
    expect(manifest.samples).toHaveLength(8);
    expect(manifest.samples.map((s) => s.course).sort()).toEqual([...EXPECTED_COURSES].sort());
  });

  it('slug 唯一', () => {
    expect(new Set(manifest.samples.map((s) => s.slug)).size).toBe(8);
  });

  it.each(manifest.samples.map((s) => [s.course, s] as const))(
    '%s：样本文件与 license.md 都在磁盘上',
    (_course, s) => {
      expect(existsSync(`${FIXTURES}${s.file}`), `缺样本 ${s.file}`).toBe(true);
      expect(existsSync(`${FIXTURES}${s.licenseFile}`), `缺授权文件 ${s.licenseFile}`).toBe(true);
    },
  );

  it.each(manifest.samples.map((s) => [s.course, s] as const))(
    '%s：≤5 MB 且 manifest.bytes 与实际一致',
    (_course, s) => {
      const actual = statSync(`${FIXTURES}${s.file}`).size;
      expect(s.bytes).toBe(actual);
      expect(actual).toBeLessThanOrEqual(MAX_BYTES);
    },
  );

  it.each(manifest.samples.map((s) => [s.course, s] as const))('%s：特征字段自洽', (_course, s) => {
    expect(s.pages).toBeGreaterThan(0);
    expect(s.imageBlocks).toBeGreaterThanOrEqual(0);
    expect(['pptx', 'pdf']).toContain(s.format);
    if (s.format === 'pdf') {
      expect(s.hasNotes).toBe(false);
      expect(s.notesPages).toBe(0);
    }
    if (s.hasNotes) expect(s.notesPages).toBeGreaterThan(0);
    if (!s.hasNotes) expect(s.notesPages).toBe(0);
    expect(s.license.length).toBeGreaterThan(0);
    expect(s.source.length).toBeGreaterThan(0);
  });

  it('恰好一份无文本层样本承担 OCR 降级验证（§9.4 第 8 门的目的）', () => {
    const scans = manifest.samples.filter((s) => !s.hasTextLayer);
    expect(scans).toHaveLength(1);
    expect(scans[0]?.file).toBe(manifest.ocrDegradationSample);
  });
});

const formulaSamples = manifest.formulaSamples ?? [];

// 没有登记公式样本时不注册空 suite（vitest 会对「suite 内无测试」报错）
if (formulaSamples.length > 0) {
  describe('PARSE-05 formulaSamples', () => {
    it.each(formulaSamples.map((s) => [s.slug, s] as const))(
      '%s：样本文件与 license.md 都在磁盘上',
      (_slug, s) => {
        expect(existsSync(`${FIXTURES}${s.file}`), `缺样本 ${s.file}`).toBe(true);
        expect(existsSync(`${FIXTURES}${s.licenseFile}`), `缺授权文件 ${s.licenseFile}`).toBe(true);
      },
    );

    it.each(formulaSamples.map((s) => [s.slug, s] as const))(
      '%s：≤5 MB 且 manifest.bytes 与实际一致',
      (_slug, s) => {
        const actual = statSync(`${FIXTURES}${s.file}`).size;
        expect(s.bytes).toBe(actual);
        expect(actual).toBeLessThanOrEqual(MAX_BYTES);
        expect(s.license.length).toBeGreaterThan(0);
        expect(s.source.length).toBeGreaterThan(0);
      },
    );

    it.each(formulaSamples.map((s) => [s.slug, s] as const))(
      '%s：登记的 m:oMath 清点与独立枚举器一致',
      (slug, s) => {
        const bytes = new Uint8Array(readFileSync(`${FIXTURES}${s.file}`));
        const truth = enumerateOMathTruth(bytes);

        console.log(`[PARSE-05] ${slug}: m:oMath 出现 ${truth.occurrences} / 真值 ${truth.total}`);
        expect(truth.occurrences).toBe(s.omathOccurrences);
        expect(truth.total).toBe(s.omathTruth);
        expect(truth.total).toBeGreaterThan(0);
      },
    );
  });
}
