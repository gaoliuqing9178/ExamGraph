/**
 * PARSE-11 守卫测试：
 * 1. 门禁阈值校验与缺失样本阻断（始终运行，不依赖磁盘样本）；
 * 2. 真实 8 门矩阵与 /eval 消费契约（缺真实样本时按 docs/handoff.md §九 skip，
 *    但 `pnpm test:parsers` 与 CI 门禁在缺样本时硬失败）。
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parsePptx, summarizePageHealth } from '../packages/docparse/src/index.js';
import { buildPptx, shapes } from '../packages/docparse/src/testing/pptx-builder.js';
import {
  MATRIX_SCHEMA_VERSION,
  evaluateMatrixThresholds,
  runParserRegression,
  validateMatrixReport,
} from './test-parsers.js';
import type { ParseMatrixReport } from './test-parsers.js';

const docparseReq = createRequire(resolve(fileURLToPath(new URL('..', import.meta.url)), 'packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as {
  strToU8: (input: string) => Uint8Array;
  unzipSync: (data: Uint8Array) => Record<string, Uint8Array>;
  zipSync: (data: Record<string, Uint8Array>, opts?: { mtime?: Date }) => Uint8Array;
};

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST_PATH = join(FIXTURES, 'manifest.json');
const REPORT_PATH = join(REPO_ROOT, 'data', 'reports', 'parse-matrix.json');

interface ManifestFile {
  samples: { slug: string; course: string; file: string; format: 'pptx' | 'pdf' }[];
}

const manifest: ManifestFile = existsSync(MANIFEST_PATH)
  ? (JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as ManifestFile)
  : { samples: [] };

const allEightPresent =
  manifest.samples.length === 8 &&
  manifest.samples.every((sample) => existsSync(join(FIXTURES, sample.file)));

function makeSampleCourseRow(overrides: Partial<ParseMatrixReport['courses'][number]> = {}) {
  return {
    slug: 'demo-course',
    course: '示例课程',
    format: 'pptx' as const,
    file: 'demo/slides.pptx',
    hasTextLayer: true,
    specDeviation: null,
    pages: 20,
    textBlocks: 40,
    imageBlocks: 5,
    formulaBlocks: 0,
    tableCount: 1,
    tableCellBlocks: 6,
    noteBlocks: 2,
    chartBlocks: 0,
    vlmCandidates: 2,
    vlmCalls: 2,
    ocrPages: 0,
    completePages: 20,
    normalBlankPages: 0,
    partialPages: 0,
    usablePartialPages: 0,
    unusablePartialPages: 0,
    failedPages: 0,
    failedPageNumbers: [],
    failureRate: 0,
    locatedBlocks: 46,
    validBBoxBlocks: 46,
    bboxValidRate: 1,
    renderStatus: 'converted' as const,
    pdfPageCount: 20,
    layoutMismatch: false,
    aspectDeviation: 0,
    pageMapKind: 'identity' as const,
    deterministicDigest: 'abc123',
    parseDurationMs: 12,
    renderDurationMs: 200,
    ...overrides,
  };
}

describe('PARSE-11 —— CI 门禁阈值与缺样本阻断（无磁盘依赖）', () => {
  it('任一课程失败页率 > 10% 时门禁阻断，恰等于 10% 时通过', () => {
    const atLimit = evaluateMatrixThresholds([
      makeSampleCourseRow({ slug: 'c1', pages: 20, failedPages: 2, failureRate: 0.1 }),
    ]);
    expect(atLimit.passed).toBe(true);

    const overLimit = evaluateMatrixThresholds([
      makeSampleCourseRow({ slug: 'c2', pages: 20, failedPages: 3, failureRate: 0.15 }),
    ]);
    expect(overLimit.passed).toBe(false);
    expect(overLimit.failures.some((msg) => msg.includes('c2') && msg.includes('10%'))).toBe(true);
  });

  it('PPTX 坐标合法率低于 100% 或失配率 > 2% 时门禁阻断', () => {
    const badBbox = evaluateMatrixThresholds([
      makeSampleCourseRow({
        slug: 'bad-bbox',
        locatedBlocks: 10,
        validBBoxBlocks: 9,
        bboxValidRate: 0.9,
      }),
    ]);
    expect(badBbox.passed).toBe(false);
    expect(badBbox.failures.some((msg) => msg.includes('bad-bbox'))).toBe(true);

    const badMismatch = evaluateMatrixThresholds([
      makeSampleCourseRow({ slug: 'p1', layoutMismatch: true, aspectDeviation: 0.05 }),
      makeSampleCourseRow({ slug: 'p2', layoutMismatch: false, aspectDeviation: 0 }),
    ]);
    expect(badMismatch.passed).toBe(false);
    expect(badMismatch.failures.some((msg) => msg.includes('2%'))).toBe(true);
  });

  it('缺失真实样本目录时 runParserRegression 硬失败而非假绿灯', async () => {
    await expect(
      runParserRegression({
        fixturesDir: join(REPO_ROOT, 'data', 'fixtures', '__nonexistent__'),
        skipRender: true,
      }),
    ).rejects.toThrow(/manifest|缺失/);
  });

  it('带演讲者备注的 12 页 PPTX 损坏 2/12（16.7% > 10%）时，经实际解析与门禁判定必须阻断', () => {
    const order = Array.from({ length: 12 }, (_, i) => i + 1);
    const slides = order.map((i) => ({
      fileIndex: i,
      shapes: [shapes.title(2, `Slide ${i}`), shapes.body(3, [`Body ${i}`])],
      notes: `Speaker note on slide ${i}`,
    }));
    const entries = unzipSync(buildPptx({ title: 'with-notes-12', order, slides }));
    entries['ppt/slides/slide2.xml'] = strToU8('<p:sld><broken');
    entries['ppt/slides/slide3.xml'] = strToU8('<p:sld><broken');
    const mutated = zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) });

    const parsed = parsePptx(mutated, { docId: 'with-notes-mutated' });
    const health = summarizePageHealth(parsed.pages);

    expect(health.partialPages).toEqual([2, 3]);
    expect(health.usablePartialPages).toEqual([]);
    expect(health.unusablePartialPages).toEqual([2, 3]);
    expect(health.failedCount).toBe(2);
    expect(health.failureRate).toBeCloseTo(2 / 12, 6);

    const gate = evaluateMatrixThresholds([
      makeSampleCourseRow({
        slug: 'with-notes-mutated',
        pages: health.totalVisiblePages,
        failedPages: health.failedCount,
        failureRate: health.failureRate,
      }),
    ]);
    expect(gate.passed).toBe(false);
    expect(gate.failures.some((msg) => msg.includes('with-notes-mutated') && msg.includes('10%'))).toBe(true);
  });
});

describe.skipIf(!allEightPresent)('PARSE-11 AC1–AC3 —— 8 门真实课程矩阵与 /eval 契约', () => {
  it(
    'data/reports/parse-matrix.json 存在、包含 8 门唯一课程及完整 /eval 统计字段且与现行解析确定性一致',
    async () => {
      expect(existsSync(REPORT_PATH), '缺少 data/reports/parse-matrix.json，请先运行 pnpm test:parsers').toBe(true);
      const report = JSON.parse(readFileSync(REPORT_PATH, 'utf8')) as ParseMatrixReport;

      const validationErrors = validateMatrixReport(report);
      expect(validationErrors).toEqual([]);
      expect(report.schemaVersion).toBe(MATRIX_SCHEMA_VERSION);
      expect(report.courses).toHaveLength(8);
      expect(new Set(report.courses.map((c) => c.slug)).size).toBe(8);
      expect(report.courses.map((c) => c.slug)).toEqual(manifest.samples.map((s) => s.slug));

      // AC1 指标
      expect(report.summary.passed).toBe(true);
      expect(report.summary.maxCourseFailureRate).toBeLessThanOrEqual(0.1);
      expect(report.summary.pptxBBoxValidRate).toBe(1);
      expect(report.summary.pptxConvertedCount).toBe(4);
      expect(report.summary.pptxRenderFailedCount).toBe(0);
      expect(report.summary.pptxLayoutMismatchRate).not.toBeNull();
      expect(report.summary.pptxLayoutMismatchRate ?? 1).toBeLessThanOrEqual(0.02);

      // AC2 畸形与大输入 4 例均在报表中且通过
      expect(report.malformed).toHaveLength(4);
      expect(report.malformed.every((m) => m.passed)).toBe(true);

      // 确定性复算对照（跳过耗时渲染，逐课核对块统计与确定性哈希零漂移）
      const fresh = await runParserRegression({ skipRender: true });
      for (const expected of fresh.courses) {
        const saved = report.courses.find((c) => c.slug === expected.slug);
        expect(saved, `报表缺少 ${expected.slug}`).toBeDefined();
        expect(saved?.pages).toBe(expected.pages);
        expect(saved?.textBlocks).toBe(expected.textBlocks);
        expect(saved?.imageBlocks).toBe(expected.imageBlocks);
        expect(saved?.formulaBlocks).toBe(expected.formulaBlocks);
        expect(saved?.tableCount).toBe(expected.tableCount);
        expect(saved?.tableCellBlocks).toBe(expected.tableCellBlocks);
        expect(saved?.vlmCalls).toBe(expected.vlmCalls);
        expect(saved?.failedPages).toBe(expected.failedPages);
        expect(saved?.deterministicDigest).toBe(expected.deterministicDigest);
      }
    },
    60_000,
  );
});
