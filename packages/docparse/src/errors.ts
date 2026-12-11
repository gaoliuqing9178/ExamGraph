/**
 * PARSE-09 —— §5.3 五类失败与降级：结构化错误、可恢复诊断、页健康统计与 API 映射。
 *
 * 不可恢复输入错误（损坏 ZIP / .ppt 旧格式 / 非 PPTX / 缺少必要关系 / 结构 XML 损坏）：
 * - 抛出 `DocParseError`（含 `PptxParseError`），`recoverable = false`；
 * - 由 `mapParseErrorToApi` 稳定映射为 §7.3 的 HTTP 415 `UNSUPPORTED_FORMAT`（或 422 `PARSE_FAILED`）。
 *
 * 可恢复降级（局部坏页 partial / 全篇纯图强制 VLM / 渲染超时无 PDF / 有 PDF 但比例失配 / 扫描 PDF）：
 * - 不中断整份解析，写入逐页 `DocPage.diagnostics` 并输出统一的 `DocumentDegradationReport`；
 * - 按 §9.4 口径统计可见页分母、可用/不可用 `partial`、正常空白页与失败页率。
 */
import type { DocDiagnostic, DocDiagnosticCode, DocPage } from '@examgraph/schema';

import type { ParseWarning } from './pptx/shapes.js';
import type { PptxRenderResult } from './render.js';

/** OLE2 复合文档魔数（Microsoft Office 97–2003 `.ppt` 旧格式） */
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

/** §5.3 / §6.7 面向用户的规范提示文案 */
export const PARSE_USER_HINTS = {
  unsupportedFormat: '文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）',
  partialPages: (count: number): string => `${count} 页解析不完整`,
  imageOnlyDeck: '该课件为图片型，建议补充 PDF 版',
  renderTimeoutTextOnly: '渲染超时或不可用，已降级为仅文本证据列表（学习页原页视图显示纯文本）',
  ratioMismatchNoBBox: '渲染页长宽比失配超过 1%，已禁用 bbox 高亮，改为整页与块文本列表',
  renderPageMapUnknown: '可见页与渲染 PDF 页数不一致，已禁用 bbox 高亮，改为整页与块文本列表',
  scanPdfPageOnly: '该页无文本层，已为你定位到整页',
} as const;

/** 不可恢复输入错误的稳定原因码，供 API-01 映射与排障 */
export type UnrecoverableParseReason =
  | 'corrupt_zip'
  | 'legacy_ppt'
  | 'not_a_pptx'
  | 'missing_relationships'
  | 'corrupt_structure'
  | 'invalid_pdf';

/** §7.3 API 错误码中与解析边界直接相关的子集 */
export type ParseApiErrorCode = 'UNSUPPORTED_FORMAT' | 'PARSE_FAILED';

export interface ParseApiErrorBody {
  error: {
    code: ParseApiErrorCode;
    message: string;
    retryable: boolean;
    details?: Record<string, unknown>;
  };
}

export interface ApiErrorMapping {
  httpStatus: 415 | 422;
  recoverable: false;
  reason: UnrecoverableParseReason;
  body: ParseApiErrorBody;
}

/** 不可恢复的文档解析错误基类（如损坏 ZIP、旧格式 .ppt、非 PPTX、缺少核心关系） */
export class DocParseError extends Error {
  readonly recoverable = false as const;
  readonly reason: UnrecoverableParseReason;

  constructor(reason: UnrecoverableParseReason, message: string) {
    super(message);
    this.name = 'DocParseError';
    this.reason = reason;
  }

  toApiError(): ApiErrorMapping {
    return mapReasonToApiError(this.reason, this.message);
  }
}

/** 检测字节流前 8 字节是否为 OLE2 复合文档头（常见于 `.ppt` 旧格式） */
export function isOle2Header(bytes: Uint8Array): boolean {
  if (bytes.byteLength < OLE2_MAGIC.length) return false;
  for (let i = 0; i < OLE2_MAGIC.length; i += 1) {
    if (bytes[i] !== OLE2_MAGIC[i]) return false;
  }
  return true;
}

export function isUnrecoverableParseError(err: unknown): err is DocParseError {
  return err instanceof DocParseError && err.recoverable === false;
}

function mapReasonToApiError(
  reason: UnrecoverableParseReason,
  detail: string,
): ApiErrorMapping {
  if (reason === 'invalid_pdf') {
    return {
      httpStatus: 422,
      recoverable: false,
      reason,
      body: {
        error: {
          code: 'PARSE_FAILED',
          message: 'PDF 文件无法解析，可能已损坏或受密码保护',
          retryable: false,
          details: { reason, detail },
        },
      },
    };
  }

  return {
    httpStatus: 415,
    recoverable: false,
    reason,
    body: {
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message: PARSE_USER_HINTS.unsupportedFormat,
        retryable: false,
        details: { reason, detail },
      },
    },
  };
}

/**
 * 把解析层抛出的不可恢复错误映射为 §7.3 API 响应契约。
 * 未知内部错误返回 `null`，避免把程序缺陷伪装成 415 格式错误。
 */
export function mapParseErrorToApi(err: unknown): ApiErrorMapping | null {
  if (!isUnrecoverableParseError(err)) return null;
  return err.toApiError();
}

/** 证据视图展示模式（§5.3 / §6.7） */
export type EvidenceViewMode =
  | 'bbox_highlight'
  | 'page_and_block_list'
  | 'text_only'
  | 'page_only';

export type DegradationKind =
  | 'partial_pages'
  | 'image_only_deck'
  | 'render_timeout'
  | 'render_failed'
  | 'ratio_mismatch'
  | 'ocr_degraded';

export interface DegradationNotice {
  kind: DegradationKind;
  recoverable: true;
  code: DocDiagnosticCode | 'image_only_deck';
  message: string;
  /** 受影响的 1-based 可见页号（页级问题必填） */
  pages?: number[];
}

/** §9.4 逐页健康统计（与 PARSE-11 / TRACK-03 共享同一分母与分子口径） */
export interface PageHealthSummary {
  /** 应处理的可见源页总数（分母） */
  totalVisiblePages: number;
  /** 无 partial 且未失败的完整页数（正常空白页计入此处） */
  completePages: number;
  /** 正常空白页数（无内容块且无 partial / ocr_degraded 诊断，按 §9.4 计成功） */
  normalBlankPages: number;
  /** 含 partial 诊断的全部页号（1-based 升序） */
  partialPages: number[];
  /** 含 partial 但仍可交付有效内容的页号（单列，不进失败分子） */
  usablePartialPages: number[];
  /** 含 partial 且无法交付有效内容的页号（进失败分子） */
  unusablePartialPages: number[];
  /** 按 §9.4 口径计入失败分子的页号（升序） */
  failedPages: number[];
  /** 失败页数量（= failedPages.length） */
  failedCount: number;
  /** 失败页率（totalVisiblePages === 0 时为 0） */
  failureRate: number;
  hasPartialPages: boolean;
}

export interface DocumentDegradationReport {
  /** ok = 无任何降级；degraded = 存在可恢复降级但可继续后续阶段 */
  status: 'ok' | 'degraded';
  /** 补齐逐页渲染/失配诊断后的页面副本（不改写输入） */
  pages: DocPage[];
  /** 是否有可用的渲染/原始 PDF 页 */
  hasRenderedPdf: boolean;
  /** 是否允许在页面上画 bbox 高亮框 */
  canHighlightBBox: boolean;
  /** 前端证据抽屉应采用的展示模式 */
  evidenceMode: EvidenceViewMode;
  /** 是否为全篇无文本的纯图片课件 */
  imageOnlyDeck: boolean;
  /** 是否强制走 VLM 图注 */
  forceVlmCaption: boolean;
  /** 是否长宽比失配 > 1% */
  layoutMismatch: boolean;
  pageHealth: PageHealthSummary;
  degradations: DegradationNotice[];
  userHints: string[];
  warnings: ParseWarning[];
}

/** 单页是否具备可交付给下游的幻灯片/页面正文内容块（§9.4；演讲者备注 order=-1 不掩盖坏页） */
export function hasDeliverableContent(page: DocPage): boolean {
  return page.blocks.some((block) => {
    if (block.kind === 'note') return false;
    if (block.kind === 'image') return true;
    return block.text.trim() !== '';
  });
}

/** 全篇无文本层且存在图片块时，判定为纯图片课件（§5.3 场景 3） */
export function isImageOnlyDocument(pages: readonly DocPage[]): boolean {
  if (pages.length === 0) return false;
  let hasImage = false;
  for (const page of pages) {
    if (page.hasTextLayer) return false;
    for (const block of page.blocks) {
      if (block.kind === 'image') hasImage = true;
    }
  }
  return hasImage;
}

function hasDiagnostic(page: DocPage, code: DocDiagnosticCode): boolean {
  return page.diagnostics?.some((d) => d.code === code) === true;
}

/**
 * 按 §9.4 统一口径汇总逐页解析健康状况：
 * - 分母 = 应处理的可见源页总数；
 * - 正常空白页按成功计；
 * - `partial` 单独记录：有可交付有效内容计 `usablePartialPages`（不进失败分子），
 *   无法交付计 `unusablePartialPages`（进失败分子）；
 * - PDF 页文本提取或 OCR 失败且无可用内容块同样计入失败分子。
 */
export function summarizePageHealth(pages: readonly DocPage[]): PageHealthSummary {
  const partialPages: number[] = [];
  const usablePartialPages: number[] = [];
  const unusablePartialPages: number[] = [];
  const failedPages: number[] = [];
  let completePages = 0;
  let normalBlankPages = 0;

  for (const page of pages) {
    const isPartial = hasDiagnostic(page, 'partial');
    const isOcrDegraded = hasDiagnostic(page, 'ocr_degraded');
    const hasRenderFailed = hasDiagnostic(page, 'render_failed');
    const deliverable = hasDeliverableContent(page);

    if (isPartial) {
      partialPages.push(page.page);
      if (deliverable) {
        usablePartialPages.push(page.page);
      } else {
        unusablePartialPages.push(page.page);
        failedPages.push(page.page);
      }
      continue;
    }

    // PDF 扫描页如果 OCR 显式抛错（render_failed + ocr_degraded）且无内容，按失败计
    if (page.kind === 'pdf' && isOcrDegraded && hasRenderFailed && !deliverable) {
      failedPages.push(page.page);
      continue;
    }

    completePages += 1;
    const hasNote = page.blocks.some((block) => block.kind === 'note' && block.text.trim() !== '');
    if (!deliverable && !hasNote && !isOcrDegraded) {
      normalBlankPages += 1;
    }
  }

  partialPages.sort((a, b) => a - b);
  usablePartialPages.sort((a, b) => a - b);
  unusablePartialPages.sort((a, b) => a - b);
  failedPages.sort((a, b) => a - b);

  const totalVisiblePages = pages.length;
  const failedCount = failedPages.length;
  return {
    totalVisiblePages,
    completePages,
    normalBlankPages,
    partialPages,
    usablePartialPages,
    unusablePartialPages,
    failedPages,
    failedCount,
    failureRate: totalVisiblePages === 0 ? 0 : failedCount / totalVisiblePages,
    hasPartialPages: partialPages.length > 0,
  };
}

function appendPageDiagnostic(page: DocPage, entry: DocDiagnostic): DocPage {
  if (hasDiagnostic(page, entry.code)) return page;
  const existing = page.diagnostics ?? [];
  return {
    ...page,
    diagnostics: [...existing, entry],
  };
}

function pushUniqueHint(hints: string[], hint: string): void {
  if (!hints.includes(hint)) hints.push(hint);
}

export interface EvaluatePptxDegradationInput {
  pages: readonly DocPage[];
  warnings?: readonly ParseWarning[];
  /** 可选的 PARSE-08 渲染结果；未传表示尚未执行渲染 */
  render?: PptxRenderResult;
}

/**
 * 综合评估 PPTX 解析与渲染的降级状态（纯函数，不改写入参）。
 * 显式区分：局部坏页（partial）、全篇纯图（强制 VLM）、渲染超时/失败无 PDF、有 PDF 但长宽比失配。
 */
export function evaluatePptxDegradation(
  input: EvaluatePptxDegradationInput,
): DocumentDegradationReport {
  const warnings = [...(input.warnings ?? [])];
  const render = input.render;
  let outPages: DocPage[] = input.pages.map((page) => ({
    ...page,
    ...(page.diagnostics === undefined ? {} : { diagnostics: [...page.diagnostics] }),
  }));

  const degradations: DegradationNotice[] = [];
  const userHints: string[] = [];

  let hasRenderedPdf = false;
  let canHighlightBBox = false;
  let layoutMismatch = false;
  let evidenceMode: EvidenceViewMode = 'text_only';

  if (render !== undefined) {
    if (render.status === 'failed') {
      hasRenderedPdf = false;
      canHighlightBBox = false;
      layoutMismatch = false;
      evidenceMode = 'text_only';

      const detail = render.error?.message ?? PARSE_USER_HINTS.renderTimeoutTextOnly;
      outPages = outPages.map((page) =>
        appendPageDiagnostic(page, { code: 'render_failed', message: detail }),
      );
      const kind: DegradationKind =
        render.error?.code === 'timeout' ? 'render_timeout' : 'render_failed';
      degradations.push({
        kind,
        recoverable: true,
        code: 'render_failed',
        message: detail,
      });
      pushUniqueHint(userHints, PARSE_USER_HINTS.renderTimeoutTextOnly);
    } else {
      hasRenderedPdf = true;
      if (render.layoutMismatch) {
        layoutMismatch = true;
        canHighlightBBox = false;
        evidenceMode = 'page_and_block_list';

        const detail =
          render.diagnostics.find((d) => d.code === 'ratio_mismatch')?.message ??
          PARSE_USER_HINTS.ratioMismatchNoBBox;
        outPages = outPages.map((page) =>
          appendPageDiagnostic(page, { code: 'ratio_mismatch', message: detail }),
        );
        degradations.push({
          kind: 'ratio_mismatch',
          recoverable: true,
          code: 'ratio_mismatch',
          message: detail,
        });
        pushUniqueHint(userHints, PARSE_USER_HINTS.ratioMismatchNoBBox);
      } else if (render.pageMap.kind !== 'identity') {
        layoutMismatch = false;
        canHighlightBBox = false;
        evidenceMode = 'page_and_block_list';

        degradations.push({
          kind: 'render_failed',
          recoverable: true,
          code: 'render_failed',
          message: render.pageMap.reason,
        });
        pushUniqueHint(userHints, PARSE_USER_HINTS.renderPageMapUnknown);
      } else {
        layoutMismatch = false;
        canHighlightBBox = true;
        evidenceMode = 'bbox_highlight';
      }
    }
  }

  const pageHealth = summarizePageHealth(outPages);
  if (pageHealth.hasPartialPages) {
    const hint = PARSE_USER_HINTS.partialPages(pageHealth.partialPages.length);
    degradations.push({
      kind: 'partial_pages',
      recoverable: true,
      code: 'partial',
      pages: [...pageHealth.partialPages],
      message: hint,
    });
    pushUniqueHint(userHints, hint);
  }

  const imageOnlyDeck = isImageOnlyDocument(outPages);
  if (imageOnlyDeck) {
    degradations.push({
      kind: 'image_only_deck',
      recoverable: true,
      code: 'image_only_deck',
      message: PARSE_USER_HINTS.imageOnlyDeck,
    });
    pushUniqueHint(userHints, PARSE_USER_HINTS.imageOnlyDeck);
  }

  return {
    status: degradations.length === 0 ? 'ok' : 'degraded',
    pages: outPages,
    hasRenderedPdf,
    canHighlightBBox,
    evidenceMode,
    imageOnlyDeck,
    forceVlmCaption: imageOnlyDeck,
    layoutMismatch,
    pageHealth,
    degradations,
    userHints,
    warnings,
  };
}

/** 评估原生 / 扫描 PDF 的降级状态（共享同一页健康口径） */
export function evaluatePdfDegradation(pages: readonly DocPage[]): DocumentDegradationReport {
  const outPages = pages.map((page) => ({
    ...page,
    ...(page.diagnostics === undefined ? {} : { diagnostics: [...page.diagnostics] }),
  }));
  const pageHealth = summarizePageHealth(outPages);
  const degradations: DegradationNotice[] = [];
  const userHints: string[] = [];

  const ocrPages: number[] = [];
  let hasAnyLocatedBlock = false;
  let hasUnlocatedOcrPage = false;
  for (const page of outPages) {
    const pageHasLocatedBlock = page.blocks.some((block) => block.bbox !== undefined);
    if (pageHasLocatedBlock) {
      hasAnyLocatedBlock = true;
    }
    if (hasDiagnostic(page, 'ocr_degraded') || !page.hasTextLayer) {
      ocrPages.push(page.page);
      if (!pageHasLocatedBlock) {
        hasUnlocatedOcrPage = true;
      }
    }
  }

  if (pageHealth.hasPartialPages) {
    const hint = PARSE_USER_HINTS.partialPages(pageHealth.partialPages.length);
    degradations.push({
      kind: 'partial_pages',
      recoverable: true,
      code: 'partial',
      pages: [...pageHealth.partialPages],
      message: hint,
    });
    pushUniqueHint(userHints, hint);
  }

  if (ocrPages.length > 0) {
    degradations.push({
      kind: 'ocr_degraded',
      recoverable: true,
      code: 'ocr_degraded',
      pages: ocrPages,
      message: PARSE_USER_HINTS.scanPdfPageOnly,
    });
    if (hasUnlocatedOcrPage) {
      pushUniqueHint(userHints, PARSE_USER_HINTS.scanPdfPageOnly);
    }
  }

  const hasRenderedPdf = outPages.length > 0;
  const canHighlightBBox = hasRenderedPdf && hasAnyLocatedBlock;
  const evidenceMode: EvidenceViewMode = canHighlightBBox ? 'bbox_highlight' : 'page_only';

  return {
    status: degradations.length === 0 ? 'ok' : 'degraded',
    pages: outPages,
    hasRenderedPdf,
    canHighlightBBox,
    evidenceMode,
    imageOnlyDeck: false,
    forceVlmCaption: false,
    layoutMismatch: false,
    pageHealth,
    degradations,
    userHints,
    warnings: [],
  };
}
