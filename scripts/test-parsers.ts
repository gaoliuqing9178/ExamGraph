/**
 * PARSE-11 —— 解析回归测试集与 CI 阻断脚本（`pnpm test:parsers`）。
 *
 * 覆盖 §9.4 / §10.1 / §10.2：
 * 1. 按 manifest 原格式跑满 8 门真实课程（4 PPTX + 4 PDF），模型（VLM/公式/OCR）采用固定确定性响应；
 * 2. 对 4 门真实 PPTX 走 LibreOffice 容器验证转换与长宽比失配率（≤2%）；
 * 3. 运行 4 类畸形与大输入回归（空/坏 ZIP、无 rels、超长文本、190 张图片）；
 * 4. 输出可供 `/eval` 与 `TRACK-03` 直接消费的 `data/reports/parse-matrix.json`；
 * 5. 任一课程失败页率 >10%、真实样本坐标合法率 <100%、PPTX 失配率 >2%、缺样本或畸形用例失败时
 *    以非 0 退出码阻断 CI。
 *
 * 用法：
 *   pnpm test:parsers                  # 跑满 8 门 + LibreOffice 渲染 + 4 类畸形，写入 data/reports/parse-matrix.json
 *   pnpm test:parsers --skip-render    # 跳过 LibreOffice 渲染（离线单测用，诚实标记 renderStatus='skipped'）
 *   pnpm test:parsers --require-render # 强制要求全部 PPTX 真实转换成功（CI 门禁用）
 *   pnpm test:parsers --no-write       # 只校验不落盘
 *   pnpm test:parsers --out <path>     # 指定报告输出路径
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createPdfJsAdapter } from '../apps/api/src/adapters/pdfjs.js';
import { createLibreOfficeChannel } from '../apps/api/src/workers/render.js';
import type { RenderLock, RenderLockHandle } from '../apps/api/src/workers/render-lock.js';
import {
  buildCorruptZipFixture,
  buildEmptyZipFixture,
  buildLegacyPptFixture,
  buildLongTextPptxFixture,
  buildManyImagesPptxFixture,
  buildXmlWithoutRelsFixture,
  LONG_TEXT_MIN_CHARS,
  MANY_IMAGES_COUNT,
} from '../packages/docparse/src/__tests__/fixtures/malformed.js';
import {
  VLM_CALL_LIMIT,
  captionImages,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  parsePdf,
  parsePptx,
  renderPptx,
  summarizePageHealth,
  transcribeFormulas,
} from '../packages/docparse/src/index.js';
import type {
  FormulaVisionAdapter,
  ImageCaptionAdapter,
  PdfOcrAdapter,
  PptxRenderChannel,
} from '../packages/docparse/src/index.js';
import { DocPageSchema } from '../packages/schema/src/index.js';
import type { DocBlock, DocPage } from '../packages/schema/src/index.js';

export const MATRIX_SCHEMA_VERSION = '1.0.0' as const;
export const MAX_COURSE_FAILURE_RATE = 0.1;
export const MAX_LAYOUT_MISMATCH_RATE = 0.02;

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEFAULT_FIXTURES_DIR = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const DEFAULT_REPORT_PATH = join(REPO_ROOT, 'data', 'reports', 'parse-matrix.json');

interface ManifestSample {
  course: string;
  slug: string;
  file: string;
  format: 'pptx' | 'pdf';
  hasTextLayer: boolean;
  specDeviation: string | null;
}

interface ManifestFile {
  feature: string;
  samples: ManifestSample[];
}

export type CourseRenderStatus = 'converted' | 'failed' | 'skipped' | 'native_pdf';

export interface CourseMatrixRow {
  slug: string;
  course: string;
  format: 'pptx' | 'pdf';
  file: string;
  hasTextLayer: boolean;
  specDeviation: string | null;
  pages: number;
  textBlocks: number;
  imageBlocks: number;
  formulaBlocks: number;
  tableCount: number;
  tableCellBlocks: number;
  noteBlocks: number;
  chartBlocks: number;
  vlmCandidates: number;
  vlmCalls: number;
  ocrPages: number;
  completePages: number;
  normalBlankPages: number;
  partialPages: number;
  usablePartialPages: number;
  unusablePartialPages: number;
  failedPages: number;
  failedPageNumbers: number[];
  failureRate: number;
  locatedBlocks: number;
  validBBoxBlocks: number;
  bboxValidRate: number;
  renderStatus: CourseRenderStatus;
  pdfPageCount: number | null;
  layoutMismatch: boolean | null;
  aspectDeviation: number | null;
  pageMapKind: 'identity' | 'unknown' | null;
  deterministicDigest: string;
  parseDurationMs: number;
  renderDurationMs: number | null;
}

export interface MalformedCaseResult {
  id: 'bad_zip' | 'missing_rels' | 'long_text' | 'many_images';
  label: string;
  passed: boolean;
  outcome: 'rejected_structured' | 'parsed_complete' | 'budget_degraded';
  detail: string;
  metrics: Record<string, number | string | boolean>;
}

export interface MatrixThresholdResult {
  passed: boolean;
  failures: string[];
  maxCourseFailureRate: number;
  pptxBBoxValidRate: number;
  pdfBBoxValidRate: number;
  pptxTotalCount: number;
  pptxConvertedCount: number;
  pptxRenderFailedCount: number;
  pptxLayoutMismatchCount: number;
  pptxLayoutMismatchRate: number | null;
}

export interface ParseMatrixReport {
  schemaVersion: typeof MATRIX_SCHEMA_VERSION;
  feature: 'PARSE-11';
  manifestFeature: string;
  generatedAt: string;
  modelStubPolicy: string;
  thresholds: {
    maxCourseFailureRate: number;
    minPptxBBoxValidRate: number;
    maxPptxLayoutMismatchRate: number;
  };
  summary: MatrixThresholdResult & {
    courseCount: number;
    totalPages: number;
    totalTextBlocks: number;
    totalImageBlocks: number;
    totalFormulaBlocks: number;
    totalTables: number;
    totalFailedPages: number;
    malformedPassedCount: number;
    malformedTotalCount: number;
  };
  courses: CourseMatrixRow[];
  malformed: MalformedCaseResult[];
}

export interface RunParserRegressionOptions {
  fixturesDir?: string;
  skipRender?: boolean;
  requireRender?: boolean;
  container?: string;
  renderChannel?: PptxRenderChannel;
}

/** 单进程 FIFO 串行锁，确保 `test:parsers` 无需 Postgres 也可串行驱动 LibreOffice */
function createLocalSerialLock(): RenderLock {
  let tail: Promise<void> = Promise.resolve();
  return {
    async acquire(): Promise<RenderLockHandle> {
      let releaseFn!: () => void;
      const next = new Promise<void>((resolveRelease) => {
        releaseFn = resolveRelease;
      });
      const prev = tail;
      tail = prev.then(() => next);
      await prev;
      let released = false;
      return {
        async release(): Promise<void> {
          if (released) return;
          released = true;
          releaseFn();
        },
      };
    },
  };
}

/** 固定确定性公式转写替身（task 1：模型结果用固定响应） */
const FIXED_FORMULA_ADAPTER: FormulaVisionAdapter = {
  async transcribe(request) {
    return {
      latex: request.text,
      speech: `公式 ${request.text.replace(/\\/g, '')}`,
    };
  },
};

/** 固定确定性 VLM 图注替身（task 1：模型结果用固定响应） */
const FIXED_VLM_ADAPTER: ImageCaptionAdapter = {
  async caption(request) {
    return {
      caption: `[fixed-vlm] ${request.docId} p${request.page} ${request.blockId}`,
      keyTerms: [request.docId, `page-${request.page}`],
      type: 'figure',
    };
  },
};

/** 固定确定性 OCR 替身，覆盖扫描 PDF（data-structures） */
const FIXED_OCR_ADAPTER: PdfOcrAdapter = {
  async recognize(request) {
    return {
      coordinateSpace: {
        unit: 'pt',
        origin: 'top-left',
        width: request.width,
        height: request.height,
      },
      coordinatesTrusted: true,
      fragments: [
        {
          text: `[fixed-ocr] page ${request.page}`,
          bbox: {
            x0: request.width * 0.05,
            y0: request.height * 0.05,
            x1: request.width * 0.95,
            y1: request.height * 0.12,
          },
          fontSizePt: 12,
        },
      ],
    };
  },
};

function isValidNormalizedBBox(block: DocBlock, strictArea: boolean): boolean {
  const bbox = block.bbox;
  if (bbox === undefined) return false;
  if (!Number.isFinite(bbox.x0 + bbox.y0 + bbox.x1 + bbox.y1)) return false;
  if (bbox.x0 < 0 || bbox.y0 < 0 || bbox.x1 > 1 || bbox.y1 > 1) return false;
  return strictArea ? bbox.x0 < bbox.x1 && bbox.y0 < bbox.y1 : bbox.x0 <= bbox.x1 && bbox.y0 <= bbox.y1;
}

function countDistinctTables(pages: readonly DocPage[]): number {
  let tables = 0;
  for (const page of pages) {
    const ids = new Set<string>();
    for (const block of page.blocks) {
      if (block.kind !== 'table') continue;
      const prefix = block.id.split('!')[0] ?? block.id;
      ids.add(prefix);
    }
    tables += ids.size;
  }
  return tables;
}

function sha256Json(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function evaluateMatrixThresholds(
  courses: readonly CourseMatrixRow[],
  options: { requireRender?: boolean; malformed?: readonly MalformedCaseResult[] } = {},
): MatrixThresholdResult {
  const failures: string[] = [];

  let maxCourseFailureRate = 0;
  let pptxLocated = 0;
  let pptxValid = 0;
  let pdfLocated = 0;
  let pdfValid = 0;

  let pptxTotalCount = 0;
  let pptxConvertedCount = 0;
  let pptxRenderFailedCount = 0;
  let pptxLayoutMismatchCount = 0;

  for (const row of courses) {
    if (row.failureRate > maxCourseFailureRate) {
      maxCourseFailureRate = row.failureRate;
    }
    if (row.failureRate > MAX_COURSE_FAILURE_RATE) {
      failures.push(
        `课程 ${row.slug} 失败页率 ${(row.failureRate * 100).toFixed(2)}% 超过 10% 上限（${row.failedPages}/${row.pages}）`,
      );
    }

    if (row.format === 'pptx') {
      pptxTotalCount += 1;
      pptxLocated += row.locatedBlocks;
      pptxValid += row.validBBoxBlocks;
      if (row.bboxValidRate < 1) {
        failures.push(
          `课程 ${row.slug} PPTX 坐标合法率 ${(row.bboxValidRate * 100).toFixed(2)}% 低于 100%（${row.validBBoxBlocks}/${row.locatedBlocks}）`,
        );
      }
      if (row.renderStatus === 'converted') {
        pptxConvertedCount += 1;
        if (row.layoutMismatch === true) {
          pptxLayoutMismatchCount += 1;
        }
      } else if (row.renderStatus === 'failed') {
        pptxRenderFailedCount += 1;
        failures.push(`课程 ${row.slug} PPTX → PDF 转换失败`);
      }
    } else {
      pdfLocated += row.locatedBlocks;
      pdfValid += row.validBBoxBlocks;
      if (row.bboxValidRate < 1) {
        failures.push(
          `课程 ${row.slug} PDF 坐标合法率 ${(row.bboxValidRate * 100).toFixed(2)}% 低于 100%（${row.validBBoxBlocks}/${row.locatedBlocks}）`,
        );
      }
    }
  }

  const pptxBBoxValidRate = pptxLocated === 0 ? 1 : pptxValid / pptxLocated;
  const pdfBBoxValidRate = pdfLocated === 0 ? 1 : pdfValid / pdfLocated;
  const pptxLayoutMismatchRate =
    pptxConvertedCount === 0 ? null : pptxLayoutMismatchCount / pptxConvertedCount;

  if (pptxLayoutMismatchRate !== null && pptxLayoutMismatchRate > MAX_LAYOUT_MISMATCH_RATE) {
    failures.push(
      `PPTX 长宽比失配率 ${(pptxLayoutMismatchRate * 100).toFixed(2)}% 超过 2% 上限（${pptxLayoutMismatchCount}/${pptxConvertedCount}）`,
    );
  }

  if (options.requireRender === true && pptxConvertedCount < pptxTotalCount) {
    failures.push(
      `要求全部 PPTX 完成转换，实际转换 ${pptxConvertedCount}/${pptxTotalCount}（失败 ${pptxRenderFailedCount}）`,
    );
  }

  for (const item of options.malformed ?? []) {
    if (!item.passed) {
      failures.push(`畸形/大输入用例 ${item.id} 未通过：${item.detail}`);
    }
  }

  return {
    passed: failures.length === 0,
    failures,
    maxCourseFailureRate,
    pptxBBoxValidRate,
    pdfBBoxValidRate,
    pptxTotalCount,
    pptxConvertedCount,
    pptxRenderFailedCount,
    pptxLayoutMismatchCount,
    pptxLayoutMismatchRate,
  };
}

/** 校验 parse-matrix.json 具备 /eval 与 TRACK-03 消费所需的全部字段 */
export function validateMatrixReport(report: ParseMatrixReport): string[] {
  const errors: string[] = [];
  if (report.schemaVersion !== MATRIX_SCHEMA_VERSION) {
    errors.push(`schemaVersion 不匹配：${String(report.schemaVersion)}`);
  }
  if (report.feature !== 'PARSE-11') {
    errors.push(`feature 应为 PARSE-11，实际 ${String(report.feature)}`);
  }
  if (!Array.isArray(report.courses) || report.courses.length !== 8) {
    errors.push(`courses 应恰好 8 门，实际 ${Array.isArray(report.courses) ? report.courses.length : '非数组'}`);
    return errors;
  }

  const slugs = new Set<string>();
  for (const row of report.courses) {
    if (typeof row.slug !== 'string' || row.slug === '') {
      errors.push('存在空 slug');
    } else if (slugs.has(row.slug)) {
      errors.push(`重复 slug：${row.slug}`);
    } else {
      slugs.add(row.slug);
    }

    if (typeof row.course !== 'string' || row.course === '') {
      errors.push(`${row.slug} 缺少 course`);
    }
    if (row.format !== 'pptx' && row.format !== 'pdf') {
      errors.push(`${row.slug} format 非法：${String(row.format)}`);
    }

    const requiredNums: (keyof CourseMatrixRow)[] = [
      'pages',
      'textBlocks',
      'imageBlocks',
      'formulaBlocks',
      'tableCount',
      'tableCellBlocks',
      'vlmCalls',
      'partialPages',
      'usablePartialPages',
      'unusablePartialPages',
      'normalBlankPages',
      'failedPages',
      'failureRate',
      'locatedBlocks',
      'validBBoxBlocks',
      'bboxValidRate',
      'parseDurationMs',
    ];
    for (const key of requiredNums) {
      const value = row[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        errors.push(`${row.slug} 字段 ${key} 非法：${String(value)}`);
      }
    }
    if (typeof row.deterministicDigest !== 'string' || row.deterministicDigest.length < 16) {
      errors.push(`${row.slug} 缺少有效 deterministicDigest`);
    }
  }

  if (!Array.isArray(report.malformed) || report.malformed.length !== 4) {
    errors.push(`malformed 应含 4 个用例，实际 ${Array.isArray(report.malformed) ? report.malformed.length : '非数组'}`);
  }

  return errors;
}

async function runMalformedSuite(): Promise<MalformedCaseResult[]> {
  const results: MalformedCaseResult[] = [];

  // 1. 坏 ZIP / 空 ZIP / 旧格式 .ppt
  {
    const subcases = [
      { label: 'empty_zip', bytes: buildEmptyZipFixture(), expectedReason: 'not_a_pptx' },
      { label: 'corrupt_zip', bytes: buildCorruptZipFixture(), expectedReason: 'corrupt_zip' },
      { label: 'legacy_ppt', bytes: buildLegacyPptFixture(), expectedReason: 'legacy_ppt' },
    ] as const;

    let okCount = 0;
    const reasons: string[] = [];
    for (const sub of subcases) {
      try {
        parsePptx(sub.bytes, { docId: sub.label });
      } catch (err) {
        const api = mapParseErrorToApi(err);
        if (
          isUnrecoverableParseError(err) &&
          api !== null &&
          api.httpStatus === 415 &&
          api.reason === sub.expectedReason
        ) {
          okCount += 1;
          reasons.push(`${sub.label}:${api.reason}`);
        }
      }
    }
    results.push({
      id: 'bad_zip',
      label: '空 ZIP / 损坏 ZIP / .ppt 旧格式',
      passed: okCount === subcases.length,
      outcome: 'rejected_structured',
      detail: `命中结构化 415 拒绝 ${okCount}/${subcases.length}（${reasons.join(', ')}）`,
      metrics: { matched: okCount, total: subcases.length, httpStatus: 415 },
    });
  }

  // 2. 只有 XML 无 rels
  {
    let passed = false;
    let reason = 'none';
    try {
      parsePptx(buildXmlWithoutRelsFixture(), { docId: 'missing-rels' });
    } catch (err) {
      const api = mapParseErrorToApi(err);
      if (
        isUnrecoverableParseError(err) &&
        api !== null &&
        api.httpStatus === 415 &&
        api.reason === 'missing_relationships'
      ) {
        passed = true;
        reason = api.reason;
      }
    }
    results.push({
      id: 'missing_rels',
      label: '只有 presentation.xml 无 presentation.xml.rels',
      passed,
      outcome: 'rejected_structured',
      detail: passed ? `结构化 415 诊断（reason=${reason}）` : `未命中预期诊断（reason=${reason}）`,
      metrics: { reason, httpStatus: 415 },
    });
  }

  // 3. 超长文本
  {
    const fixture = buildLongTextPptxFixture();
    const parsed = parsePptx(fixture.bytes, { docId: 'long-text' });
    const schemaOk = parsed.pages.every((p) => DocPageSchema.safeParse(p).success);
    const totalChars = parsed.pages.reduce(
      (sum, p) => sum + p.blocks.reduce((acc, b) => acc + b.text.length, 0),
      0,
    );
    const health = summarizePageHealth(parsed.pages);
    const passed =
      schemaOk &&
      parsed.pages.length === fixture.expectedPages &&
      totalChars >= LONG_TEXT_MIN_CHARS &&
      health.failedCount === 0;
    results.push({
      id: 'long_text',
      label: '超长文本 PPTX',
      passed,
      outcome: 'parsed_complete',
      detail: `页数=${parsed.pages.length} 总字符=${totalChars} schema合法=${schemaOk} 失败页=${health.failedCount}`,
      metrics: { pages: parsed.pages.length, totalChars, schemaOk, failedPages: health.failedCount },
    });
  }

  // 4. 190 张图片
  {
    const fixture = buildManyImagesPptxFixture(MANY_IMAGES_COUNT);
    const parsed = parsePptx(fixture.bytes, { docId: 'many-images' });
    const captioned = await captionImages(parsed.pages, FIXED_VLM_ADAPTER);
    const schemaOk = captioned.pages.every((p) => DocPageSchema.safeParse(p).success);
    const imageBlocks = captioned.pages.flatMap((p) => p.blocks.filter((b) => b.kind === 'image'));
    const captionedCount = imageBlocks.filter((b) => b.caption !== undefined).length;
    const passed =
      schemaOk &&
      imageBlocks.length === MANY_IMAGES_COUNT &&
      captioned.candidateCount === MANY_IMAGES_COUNT &&
      captioned.results.length === VLM_CALL_LIMIT &&
      captionedCount === VLM_CALL_LIMIT;
    results.push({
      id: 'many_images',
      label: `${MANY_IMAGES_COUNT} 张图片 PPTX（单课 ${VLM_CALL_LIMIT} VLM 预算降级）`,
      passed,
      outcome: 'budget_degraded',
      detail: `抽取图片=${imageBlocks.length} 候选=${captioned.candidateCount} 实际VLM调用=${captioned.results.length}/${VLM_CALL_LIMIT}`,
      metrics: {
        imageBlocks: imageBlocks.length,
        candidates: captioned.candidateCount,
        vlmCalls: captioned.results.length,
        vlmLimit: VLM_CALL_LIMIT,
        schemaOk,
      },
    });
  }

  return results;
}

export async function runParserRegression(
  options: RunParserRegressionOptions = {},
): Promise<ParseMatrixReport> {
  const fixturesDir = options.fixturesDir ?? DEFAULT_FIXTURES_DIR;
  const manifestPath = join(fixturesDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`缺少真实样本清单 manifest.json：${manifestPath}（CI/验收缺样本不可视为覆盖）`);
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ManifestFile;
  if (!Array.isArray(manifest.samples) || manifest.samples.length !== 8) {
    throw new Error(`manifest.json 必须包含 8 门样本课程，当前为 ${manifest.samples?.length ?? 0}`);
  }

  const missing = manifest.samples.filter((s) => !existsSync(join(fixturesDir, s.file)));
  if (missing.length > 0) {
    throw new Error(
      `缺失 ${missing.length} 门真实样本文件：${missing.map((m) => m.file).join(', ')}（缺样本不可视为覆盖）`,
    );
  }

  const pdfAdapter = createPdfJsAdapter();
  const renderChannel: PptxRenderChannel | undefined = options.skipRender
    ? undefined
    : (options.renderChannel ??
      createLibreOfficeChannel({
        ...(options.container === undefined ? {} : { container: options.container }),
        lock: createLocalSerialLock(),
      }));

  const courses: CourseMatrixRow[] = [];

  for (const sample of manifest.samples) {
    const filePath = join(fixturesDir, sample.file);
    const bytes = new Uint8Array(readFileSync(filePath));
    const parseStart = Date.now();

    let pages: DocPage[];
    let vlmCandidates = 0;
    let vlmCalls = 0;
    let renderStatus: CourseRenderStatus;
    let pdfPageCount: number | null = null;
    let layoutMismatch: boolean | null = null;
    let aspectDeviation: number | null = null;
    let pageMapKind: 'identity' | 'unknown' | null = null;
    let parseDurationMs: number;
    let renderDurationMs: number | null = null;

    if (sample.format === 'pptx') {
      const parsed = parsePptx(bytes, { docId: sample.slug });
      const withFormulas = await transcribeFormulas(parsed.pages, FIXED_FORMULA_ADAPTER);
      const withVlm = await captionImages(withFormulas.pages, FIXED_VLM_ADAPTER);
      pages = withVlm.pages;
      vlmCandidates = withVlm.candidateCount;
      vlmCalls = withVlm.results.length;
      parseDurationMs = Date.now() - parseStart;

      if (renderChannel === undefined) {
        renderStatus = 'skipped';
      } else {
        const renderStart = Date.now();
        const renderResult = await renderPptx({
          bytes,
          channel: renderChannel,
          order: parsed.order,
          fileName: `${sample.slug}.pptx`,
        });
        renderDurationMs = Date.now() - renderStart;
        if (renderResult.status === 'ok') {
          renderStatus = 'converted';
          pdfPageCount = renderResult.pageCount;
          layoutMismatch = renderResult.layoutMismatch;
          aspectDeviation = renderResult.mismatch?.relativeDeviation ?? null;
          pageMapKind = renderResult.pageMap.kind;
        } else {
          renderStatus = 'failed';
        }
      }
    } else {
      pages = await parsePdf({
        bytes,
        docId: sample.slug,
        adapter: pdfAdapter,
        ocr: FIXED_OCR_ADAPTER,
      });
      parseDurationMs = Date.now() - parseStart;
      renderStatus = 'native_pdf';
      pdfPageCount = pages.length;
      pageMapKind = 'identity';
    }

    // 每页严格通过 DocPageSchema 校验
    for (const page of pages) {
      const check = DocPageSchema.safeParse(page);
      if (!check.success) {
        throw new Error(
          `课程 ${sample.slug} 第 ${page.page} 页未通过 DocPageSchema：${check.error.message}`,
        );
      }
    }

    const health = summarizePageHealth(pages);
    let textBlocks = 0;
    let imageBlocks = 0;
    let formulaBlocks = 0;
    let tableCellBlocks = 0;
    let noteBlocks = 0;
    let chartBlocks = 0;
    let ocrPages = 0;
    let locatedBlocks = 0;
    let validBBoxBlocks = 0;

    for (const page of pages) {
      if (page.diagnostics?.some((d) => d.code === 'ocr_degraded') === true) {
        ocrPages += 1;
      }
      for (const block of page.blocks) {
        if (block.kind === 'text') textBlocks += 1;
        else if (block.kind === 'image') imageBlocks += 1;
        else if (block.kind === 'formula') formulaBlocks += 1;
        else if (block.kind === 'table') tableCellBlocks += 1;
        else if (block.kind === 'note') noteBlocks += 1;
        else if (block.kind === 'chart') chartBlocks += 1;

        if (block.kind === 'note') continue;
        if (sample.format === 'pptx' || sample.hasTextLayer || block.bbox !== undefined) {
          locatedBlocks += 1;
          if (isValidNormalizedBBox(block, sample.format === 'pdf')) {
            validBBoxBlocks += 1;
          }
        }
      }
    }

    const tableCount = countDistinctTables(pages);
    const bboxValidRate = locatedBlocks === 0 ? 1 : validBBoxBlocks / locatedBlocks;
    const deterministicSnapshot = {
      slug: sample.slug,
      format: sample.format,
      pages,
      counts: {
        pages: health.totalVisiblePages,
        textBlocks,
        imageBlocks,
        formulaBlocks,
        tableCount,
        tableCellBlocks,
        noteBlocks,
        chartBlocks,
        vlmCandidates,
        vlmCalls,
        ocrPages,
        failedPages: health.failedCount,
      },
    };

    courses.push({
      slug: sample.slug,
      course: sample.course,
      format: sample.format,
      file: sample.file,
      hasTextLayer: sample.hasTextLayer,
      specDeviation: sample.specDeviation,
      pages: health.totalVisiblePages,
      textBlocks,
      imageBlocks,
      formulaBlocks,
      tableCount,
      tableCellBlocks,
      noteBlocks,
      chartBlocks,
      vlmCandidates,
      vlmCalls,
      ocrPages,
      completePages: health.completePages,
      normalBlankPages: health.normalBlankPages,
      partialPages: health.partialPages.length,
      usablePartialPages: health.usablePartialPages.length,
      unusablePartialPages: health.unusablePartialPages.length,
      failedPages: health.failedCount,
      failedPageNumbers: health.failedPages,
      failureRate: health.failureRate,
      locatedBlocks,
      validBBoxBlocks,
      bboxValidRate,
      renderStatus,
      pdfPageCount,
      layoutMismatch,
      aspectDeviation,
      pageMapKind,
      deterministicDigest: sha256Json(deterministicSnapshot),
      parseDurationMs,
      renderDurationMs,
    });
  }

  const malformed = await runMalformedSuite();
  const thresholds = evaluateMatrixThresholds(courses, {
    ...(options.requireRender === undefined ? {} : { requireRender: options.requireRender }),
    malformed,
  });

  return {
    schemaVersion: MATRIX_SCHEMA_VERSION,
    feature: 'PARSE-11',
    manifestFeature: manifest.feature,
    generatedAt: new Date().toISOString(),
    modelStubPolicy: 'deterministic-fixed-stubs (formula/vlm/ocr)',
    thresholds: {
      maxCourseFailureRate: MAX_COURSE_FAILURE_RATE,
      minPptxBBoxValidRate: 1,
      maxPptxLayoutMismatchRate: MAX_LAYOUT_MISMATCH_RATE,
    },
    summary: {
      ...thresholds,
      courseCount: courses.length,
      totalPages: courses.reduce((sum, c) => sum + c.pages, 0),
      totalTextBlocks: courses.reduce((sum, c) => sum + c.textBlocks, 0),
      totalImageBlocks: courses.reduce((sum, c) => sum + c.imageBlocks, 0),
      totalFormulaBlocks: courses.reduce((sum, c) => sum + c.formulaBlocks, 0),
      totalTables: courses.reduce((sum, c) => sum + c.tableCount, 0),
      totalFailedPages: courses.reduce((sum, c) => sum + c.failedPages, 0),
      malformedPassedCount: malformed.filter((m) => m.passed).length,
      malformedTotalCount: malformed.length,
    },
    courses,
    malformed,
  };
}

function parseCliArgs(argv: readonly string[]): {
  outPath: string;
  skipRender: boolean;
  requireRender: boolean;
  noWrite: boolean;
} {
  let outPath = DEFAULT_REPORT_PATH;
  let skipRender = false;
  let requireRender = false;
  let noWrite = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--skip-render') skipRender = true;
    else if (arg === '--require-render') requireRender = true;
    else if (arg === '--no-write') noWrite = true;
    else if (arg === '--out') {
      const next = argv[i + 1];
      if (next === undefined || next === '') {
        throw new Error('--out 需要指定输出文件路径');
      }
      outPath = resolve(next);
      i += 1;
    }
  }

  return { outPath, skipRender, requireRender, noWrite };
}

async function main(): Promise<void> {
  const { outPath, skipRender, requireRender, noWrite } = parseCliArgs(process.argv.slice(2));
  console.log('== PARSE-11 解析回归矩阵（8 门真实课程 + 4 类畸形/大输入） ==');

  const report = await runParserRegression({ skipRender, requireRender });

  for (const row of report.courses) {
    const renderDesc =
      row.renderStatus === 'converted'
        ? `converted(mismatch=${String(row.layoutMismatch)}, dev=${((row.aspectDeviation ?? 0) * 100).toFixed(2)}%, ${String(row.renderDurationMs)}ms)`
        : row.renderStatus;
    console.log(
      `  [${row.format.toUpperCase().padEnd(4)}] ${row.slug.padEnd(18)} ` +
        `pages=${String(row.pages).padStart(3)} text=${String(row.textBlocks).padStart(4)} ` +
        `img=${String(row.imageBlocks).padStart(3)} formula=${String(row.formulaBlocks).padStart(2)} ` +
        `tables=${String(row.tableCount).padStart(2)} vlm=${String(row.vlmCalls).padStart(3)} ` +
        `fail=${row.failedPages}/${row.pages} partial=${row.partialPages}(u=${row.usablePartialPages}/f=${row.unusablePartialPages}) ` +
        `blank=${row.normalBlankPages} bbox=${row.validBBoxBlocks}/${row.locatedBlocks} ` +
        `parse=${row.parseDurationMs}ms render=${renderDesc}`,
    );
  }

  console.log('\n== 畸形与大输入回归（4 例） ==');
  for (const item of report.malformed) {
    console.log(`  ${item.passed ? 'PASS' : 'FAIL'}  ${item.id.padEnd(14)} ${item.detail}`);
  }

  console.log(
    `\n汇总：8 门合计 ${report.summary.totalPages} 页，失败页 ${report.summary.totalFailedPages}（最大逐课失败率 ${(report.summary.maxCourseFailureRate * 100).toFixed(2)}% ≤ 10%），` +
      `PPTX 坐标合法率 ${(report.summary.pptxBBoxValidRate * 100).toFixed(2)}%，` +
      `PPTX 转换 ${report.summary.pptxConvertedCount}/${report.summary.pptxTotalCount}（失配 ${report.summary.pptxLayoutMismatchCount}，率=${report.summary.pptxLayoutMismatchRate === null ? 'N/A' : `${(report.summary.pptxLayoutMismatchRate * 100).toFixed(2)}%`}）`,
  );

  if (!noWrite) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(`报告已写入：${outPath}`);
  }

  if (!report.summary.passed) {
    console.error('\n门禁未通过：');
    for (const reason of report.summary.failures) {
      console.error(`  - ${reason}`);
    }
    process.exit(1);
  }

  console.log('\nPARSE-11 门禁全部通过');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
