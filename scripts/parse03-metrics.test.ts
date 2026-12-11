/**
 * PARSE-03 AC1 —— 真实样本文本块精确率/召回率守卫。
 *
 * 对照件是 `data/fixtures/pptx/parse03-truth.json`（独立枚举草稿，待负责人复核）。
 * 缺样本或真值文件时 skip，不 fail（AGENTS §12）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parsePptx } from '../packages/docparse/src/index.js';
import type { TruthSample, TruthUnit } from '../packages/docparse/src/testing/truth.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST = join(FIXTURES, 'manifest.json');
const TRUTH = join(FIXTURES, 'parse03-truth.json');

interface TruthFile {
  feature: string;
  samples: TruthSample[];
}

interface Score {
  truth: number;
  actual: number;
  tp: number;
  fp: number;
  fn: number;
}

function scorePage(truthUnits: TruthUnit[], actual: { id: string; kind: string; text: string }[]): Score {
  const actualById = new Map(actual.map((u) => [u.id, u]));
  let tp = 0;
  let fp = 0;
  let fn = 0;

  for (const unit of truthUnits) {
    const hit = actualById.get(unit.id);
    if (hit !== undefined && hit.text === unit.text) {
      tp += 1;
      actualById.delete(unit.id);
      continue;
    }
    fn += 1;
    if (hit !== undefined) {
      fp += 1;
      actualById.delete(unit.id);
    }
  }
  fp += actualById.size;

  return { truth: truthUnits.length, actual: actual.length, tp, fp, fn };
}

interface Manifest {
  samples: { slug: string; file: string; format: string }[];
}

const manifest: Manifest = existsSync(MANIFEST)
  ? (JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest)
  : { samples: [] };
const presentSamples = manifest.samples.filter(
  (s) => s.format === 'pptx' && existsSync(join(FIXTURES, s.file)),
);

describe.skipIf(presentSamples.length === 0)('PARSE-03 AC1 —— 200 张真实可见幻灯片', () => {
  it(
    '逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%',
    () => {
      expect(existsSync(TRUTH), '缺少对照真值 parse03-truth.json').toBe(true);
      const truth = JSON.parse(readFileSync(TRUTH, 'utf8')) as TruthFile;
      const truthBySlug = new Map(truth.samples.map((s) => [s.slug, s]));

      let totalTruth = 0;
      let totalTp = 0;
      let totalFp = 0;
      let totalFn = 0;
      let totalPages = 0;

      for (const entry of presentSamples) {
        const sample = truthBySlug.get(entry.slug);
        expect(sample, `真值缺少 ${entry.slug}`).toBeDefined();
        if (sample === undefined) continue;

        const bytes = new Uint8Array(readFileSync(join(FIXTURES, entry.file)));
        const parsed = parsePptx(bytes, { docId: sample.slug });

        expect(parsed.pages).toHaveLength(sample.pages.length);

        let s: Score = { truth: 0, actual: 0, tp: 0, fp: 0, fn: 0 };
        sample.pages.forEach((page, i) => {
          const actual = (parsed.pages[i]?.blocks ?? [])
            .filter(
              (b) =>
                b.order >= 0 &&
                (b.kind === 'text' || b.kind === 'table') &&
                b.text.trim() !== '',
            )
            .map((b) => ({ id: b.id, kind: b.kind, text: b.text }));
          const pageScore = scorePage(page.units, actual);
          s = {
            truth: s.truth + pageScore.truth,
            actual: s.actual + pageScore.actual,
            tp: s.tp + pageScore.tp,
            fp: s.fp + pageScore.fp,
            fn: s.fn + pageScore.fn,
          };
        });

        const deviation =
          s.truth === 0
            ? s.actual === 0
              ? 0
              : Number.POSITIVE_INFINITY
            : Math.abs(s.actual - s.truth) / s.truth;
        const precision = s.tp + s.fp === 0 ? 1 : s.tp / (s.tp + s.fp);
        const recall = s.tp + s.fn === 0 ? 1 : s.tp / (s.tp + s.fn);

        console.log(
          `[${sample.slug}] pages=${sample.pages.length} truth=${s.truth} actual=${s.actual} ` +
            `TP=${s.tp} FP=${s.fp} FN=${s.fn} P=${precision.toFixed(4)} R=${recall.toFixed(4)} ` +
            `dev=${(deviation * 100).toFixed(2)}%`,
        );

        expect(deviation, `${sample.slug} 计数偏差`).toBeLessThan(0.1);
        expect(precision, `${sample.slug} 精确率`).toBeGreaterThanOrEqual(0.98);
        expect(recall, `${sample.slug} 召回率`).toBeGreaterThanOrEqual(0.98);

        totalTruth += s.truth;
        totalTp += s.tp;
        totalFp += s.fp;
        totalFn += s.fn;
        totalPages += sample.pages.length;
      }

      const precision = totalTp + totalFp === 0 ? 1 : totalTp / (totalTp + totalFp);
      const recall = totalTp + totalFn === 0 ? 1 : totalTp / (totalTp + totalFn);
      console.log(
        `[total] pages=${totalPages} truth=${totalTruth} TP=${totalTp} FP=${totalFp} FN=${totalFn} ` +
          `P=${precision.toFixed(4)} R=${recall.toFixed(4)}`,
      );

      expect(totalPages, '真实可见页数').toBeGreaterThanOrEqual(200);
      expect(precision, '总精确率').toBeGreaterThanOrEqual(0.98);
      expect(recall, '总召回率').toBeGreaterThanOrEqual(0.98);
    },
    60_000,
  );
});
