/**
 * PARSE-08 —— PPTX → PDF 渲染链路的纯函数侧（§5.3 / §10.3）。
 *
 * 本模块不做任何 IO：容器调用、单并发信号量、超时 kill、临时目录清理与
 * 对象存储上传全部由调用方注入（`apps/api/src/workers/render.ts`）。
 * 这里只定义契约、存储键、D2-6 的「可见页 → 渲染页」映射，
 * 以及对实际转换尺寸复用 PARSE-07 判定的失配写回。
 *
 * 渲染失败**不抛异常**：返回 `status='failed'` 与可定位的 `error.code`，
 * 调用方据此产出告警并把已有解析文本继续交给后续阶段（AC4）。
 */
import type { DocDiagnostic, DocKind } from '@examgraph/schema';

import { measureLayoutMismatch } from './mismatch.js';
import type { LayoutMismatchResult, PageSize } from './mismatch.js';
import { readSlideOrder } from './pptx/order.js';
import type { SlideOrder } from './pptx/order.js';
import { unzipPptx } from './pptx/unzip.js';

/** §5.3 / §10.3：LibreOffice 转换超过 90 s 视为失败 */
export const RENDER_TIMEOUT_MS = 90_000;

const EMU_PER_PT = 12700;

/** 渲染失败的稳定原因码，供 worker 告警与后续降级（PARSE-09）定位 */
export type RenderFailureCode =
  | 'invalid_input'
  | 'container_unavailable'
  | 'timeout'
  | 'conversion_failed'
  | 'empty_output'
  | 'invalid_page_size';

/** 通道（容器侧）主动抛出的可分类错误 */
export class RenderChannelError extends Error {
  readonly code: RenderFailureCode;

  constructor(code: RenderFailureCode, message: string) {
    super(message);
    this.name = 'RenderChannelError';
    this.code = code;
  }
}

export interface PptxRenderRequest {
  /** 原始 PPTX 字节 */
  bytes: Uint8Array;
  /** 容器内临时文件名（仅用于日志与产物命名） */
  fileName?: string;
  /** 超时（毫秒），缺省 RENDER_TIMEOUT_MS */
  timeoutMs?: number;
  /** 外部取消信号 */
  signal?: AbortSignal;
}

export interface PptxRenderOutput {
  /** 转换出的 PDF 字节，必须非空且带 %PDF- 头 */
  pdf: Uint8Array;
  /** 渲染 PDF 的页数 */
  pageCount: number;
  /** 渲染 PDF 首页尺寸（pt） */
  pageSize: PageSize;
}

/** 注入的渲染通道：隔离的 LibreOffice 容器（内部网络，仅 worker 可访问） */
export interface PptxRenderChannel {
  convert(request: PptxRenderRequest): Promise<PptxRenderOutput>;
}

/**
 * D2-6：可见页 → 渲染 PDF 页号映射。映射不入 DocPage，由渲染结果单独携带。
 * 页数对不上时判 `unknown`——宁可禁用定位，也不猜映射。
 */
export type RenderPageMap =
  | { kind: 'identity'; visiblePages: number; pdfPages: number }
  | { kind: 'unknown'; visiblePages: number; pdfPages: number; reason: string };

export interface PptxRenderResult {
  status: 'ok' | 'failed';
  /** 转换出的 PDF；失败时缺省 */
  pdf?: Uint8Array;
  pageCount: number;
  pageSize?: PageSize;
  /** 含排队等待在内的墙钟耗时（毫秒） */
  durationMs: number;
  /** PARSE-07 判定明细；失败时缺省 */
  mismatch?: LayoutMismatchResult;
  layoutMismatch: boolean;
  pageMap: RenderPageMap;
  diagnostics: DocDiagnostic[];
  error?: { code: RenderFailureCode; message: string };
  warnings: string[];
}

export interface RenderPptxOptions {
  bytes: Uint8Array;
  channel: PptxRenderChannel;
  /** 调用方已解析的页序（parsePptx 的 order）；缺省时由字节现算 */
  order?: SlideOrder;
  fileName?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

function assertKeySegment(value: string, label: string): void {
  if (value === '' || value.includes('/') || value.includes('\\') || value.includes('..')) {
    throw new RangeError(`${label} 不能为空且不得含路径分隔符或 ..：${value}`);
  }
}

/** 渲染 PDF 的对象存储键：`{courseId}/render/{docId}.pdf` */
export function renderPdfKey(courseId: string, docId: string): string {
  assertKeySegment(courseId, 'courseId');
  assertKeySegment(docId, 'docId');
  return `${courseId}/render/${docId}.pdf`;
}

/** 页位图缓存键：`{courseId}/page/{docId}/{n}.webp`（n 为渲染 PDF 页号） */
export function pageBitmapKey(courseId: string, docId: string, page: number): string {
  assertKeySegment(courseId, 'courseId');
  assertKeySegment(docId, 'docId');
  if (!Number.isInteger(page) || page < 1) {
    throw new RangeError(`页号必须为正整数：${page}`);
  }
  return `${courseId}/page/${docId}/${page}.webp`;
}

/** 只有 PPTX 需要走渲染链路；原生 PDF 与独立图片直接使用原文件 */
export function needsPptxRender(kind: DocKind): boolean {
  return kind === 'pptx';
}

/**
 * 渲染页数与可见页数一致时为恒等映射（隐藏页不导出）。
 * 不一致时判 unknown：证据定位不可用，交由消费方降级。
 */
export function resolveRenderPageMap(
  order: { readonly slides: readonly { readonly position: number }[] },
  pdfPageCount: number,
): RenderPageMap {
  const visiblePages = order.slides.length;
  if (pdfPageCount === visiblePages) {
    return { kind: 'identity', visiblePages, pdfPages: pdfPageCount };
  }
  return {
    kind: 'unknown',
    visiblePages,
    pdfPages: pdfPageCount,
    reason: `渲染 PDF 页数 ${pdfPageCount} 与可见页数 ${visiblePages} 不一致`,
  };
}

/** 可见页号 → 渲染 PDF 页号；映射不可用或越界时返回 null */
export function toRenderedPage(map: RenderPageMap, visiblePage: number): number | null {
  if (map.kind !== 'identity') return null;
  if (!Number.isInteger(visiblePage) || visiblePage < 1 || visiblePage > map.visiblePages) return null;
  return visiblePage;
}

/** 把失配判定写回 `CourseGraph.docs[]`，只改目标文档且不改动入参 */
export function markDocLayoutMismatch<T extends { docId: string; layoutMismatch: boolean }>(
  docs: readonly T[],
  docId: string,
  layoutMismatch: boolean,
): T[] {
  const index = docs.findIndex((doc) => doc.docId === docId);
  if (index < 0) {
    throw new RangeError(`CourseGraph.docs 里没有 docId=${docId}`);
  }
  return docs.map((doc, i) => (i === index ? { ...doc, layoutMismatch } : doc));
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function hasPdfHeader(pdf: Uint8Array): boolean {
  const limit = Math.min(pdf.byteLength, 1024);
  for (let i = 0; i + 4 < limit; i += 1) {
    if (
      pdf[i] === 0x25 &&
      pdf[i + 1] === 0x50 &&
      pdf[i + 2] === 0x44 &&
      pdf[i + 3] === 0x46 &&
      pdf[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function validateOutput(
  output: PptxRenderOutput,
): { code: RenderFailureCode; message: string } | undefined {
  if (output.pdf.byteLength === 0) {
    return { code: 'empty_output', message: '转换产物为空' };
  }
  if (!hasPdfHeader(output.pdf)) {
    return { code: 'empty_output', message: '转换产物不是 PDF（缺少 %PDF- 头）' };
  }
  if (!Number.isInteger(output.pageCount) || output.pageCount < 1) {
    return { code: 'empty_output', message: `渲染 PDF 页数非法：${output.pageCount}` };
  }
  if (!isPositiveFinite(output.pageSize.width) || !isPositiveFinite(output.pageSize.height)) {
    return {
      code: 'invalid_page_size',
      message: `渲染 PDF 页尺寸非法：${output.pageSize.width}×${output.pageSize.height}`,
    };
  }
  return undefined;
}

function failure(
  code: RenderFailureCode,
  message: string,
  visiblePages: number,
  pdfPages: number,
  startedAt: number,
): PptxRenderResult {
  return {
    status: 'failed',
    pageCount: pdfPages,
    durationMs: Date.now() - startedAt,
    layoutMismatch: false,
    pageMap: {
      kind: 'unknown',
      visiblePages,
      pdfPages,
      reason: `渲染失败（${code}）：${message}`,
    },
    diagnostics: [{ code: 'render_failed', message }],
    error: { code, message },
    warnings: [],
  };
}

/**
 * 走一次 PPTX → PDF 渲染：调用注入的通道、校验产物、
 * 复用 PARSE-07 判定长宽比失配并给出可见页 → 渲染页映射。
 */
export async function renderPptx(options: RenderPptxOptions): Promise<PptxRenderResult> {
  const startedAt = Date.now();

  let order: SlideOrder;
  try {
    order = options.order ?? readSlideOrder(unzipPptx(options.bytes));
  } catch (err) {
    return failure('invalid_input', messageOf(err), 0, 0, startedAt);
  }

  const visiblePages = order.slides.length;
  const slideSize: PageSize = {
    width: order.slideWidthEmu / EMU_PER_PT,
    height: order.slideHeightEmu / EMU_PER_PT,
  };

  let output: PptxRenderOutput;
  try {
    output = await options.channel.convert({
      bytes: options.bytes,
      ...(options.fileName !== undefined ? { fileName: options.fileName } : {}),
      timeoutMs: options.timeoutMs ?? RENDER_TIMEOUT_MS,
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
    });
  } catch (err) {
    const code = err instanceof RenderChannelError ? err.code : 'conversion_failed';
    return failure(code, messageOf(err), visiblePages, 0, startedAt);
  }

  const invalid = validateOutput(output);
  if (invalid !== undefined) {
    return failure(invalid.code, invalid.message, visiblePages, output.pageCount, startedAt);
  }

  let mismatch: LayoutMismatchResult;
  try {
    mismatch = measureLayoutMismatch(slideSize, output.pageSize);
  } catch (err) {
    return failure('invalid_page_size', messageOf(err), visiblePages, output.pageCount, startedAt);
  }

  const pageMap = resolveRenderPageMap(order, output.pageCount);
  const warnings: string[] = [];
  if (pageMap.kind === 'unknown') {
    warnings.push(`${pageMap.reason}，可见页 → 渲染页映射不可用，证据定位须降级`);
  }

  const diagnostics: DocDiagnostic[] = [];
  if (mismatch.layoutMismatch) {
    diagnostics.push({
      code: 'ratio_mismatch',
      message: `渲染 PDF 长宽比与幻灯片偏差 ${(mismatch.relativeDeviation * 100).toFixed(2)}% 超过 1%，禁用 bbox 高亮`,
    });
  }

  return {
    status: 'ok',
    pdf: output.pdf,
    pageCount: output.pageCount,
    pageSize: output.pageSize,
    durationMs: Date.now() - startedAt,
    mismatch,
    layoutMismatch: mismatch.layoutMismatch,
    pageMap,
    diagnostics,
    warnings,
  };
}
