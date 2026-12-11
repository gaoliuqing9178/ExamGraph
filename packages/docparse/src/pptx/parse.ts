/**
 * PARSE-03/04/06/09 的解析入口：字节 → DocPage[]（含备注块、阅读顺序与逐页 partial 诊断）。
 *
 * 页序与尺寸由 PARSE-02 的 readSlideOrder 提供；本层只负责逐页抽块。
 * 单页失败不丢弃其余页：该页保留原页号并记录 `diagnostics: [{ code: 'partial' }]`。
 */
import type { DocDiagnostic, DocPage } from '@examgraph/schema';

import { evaluatePptxDegradation, isImageOnlyDocument } from '../errors.js';
import type { DocumentDegradationReport } from '../errors.js';
import { renderPptx } from '../render.js';
import type { PptxRenderChannel, PptxRenderResult } from '../render.js';
import { captionImages } from '../vlm.js';
import type { CaptionImagesResult, ImageCaptionAdapter } from '../vlm.js';
import { readSlideNotes } from './notes.js';
import { readSlideOrder } from './order.js';
import type { SlideOrder } from './order.js';
import { applyReadingOrder } from './reading-order.js';
import { readSlideShapes } from './shapes.js';
import type { ParseWarning, ParseWarningCode } from './shapes.js';
import { unzipPptx } from './unzip.js';

export interface ParsePptxOptions {
  /** 缺省为 `doc`；调用方应传课程内的稳定文档 id */
  docId?: string;
}

export interface ParsedPresentation {
  pages: DocPage[];
  warnings: ParseWarning[];
  /** 页序、sldSz 与隐藏页信息，供后续 PARSE-07 复用 */
  order: SlideOrder;
}

export interface ParsePptxWithDegradationOptions extends ParsePptxOptions {
  bytes: Uint8Array;
  /** 可选：注入 VLM 图注适配器；全篇无文本纯图课件自动强制触发 */
  vlmAdapter?: ImageCaptionAdapter;
  vlmLimit?: number;
  vlmTimeoutMs?: number;
  /** 可选：注入 LibreOffice 渲染通道（或直接传入已算好的 renderResult） */
  renderChannel?: PptxRenderChannel;
  renderResult?: PptxRenderResult;
  renderFileName?: string;
  renderTimeoutMs?: number;
  signal?: AbortSignal;
}

export interface ParsePptxWithDegradationResult {
  order: SlideOrder;
  report: DocumentDegradationReport;
  vlmResult?: CaptionImagesResult;
  renderResult?: PptxRenderResult;
}

const EMU_PER_PT = 12700;

/** 这些告警表明该页存在结构/XML 解析异常，须产出 `partial` 公开诊断 */
const PARTIAL_WARNING_CODES: ReadonlySet<ParseWarningCode> = new Set([
  'slide_xml_malformed',
  'shape_unreadable',
  'notes_unreadable',
]);

function hasTextLayer(blocks: readonly DocPage['blocks'][number][]): boolean {
  return blocks.some(
    (b) =>
      b.kind !== 'image' && b.kind !== 'chart' && b.kind !== 'note' && b.text.trim() !== '',
  );
}

function buildPartialDiagnostics(slideWarnings: readonly ParseWarning[]): DocDiagnostic[] {
  const reasons = slideWarnings
    .filter((w) => PARTIAL_WARNING_CODES.has(w.code))
    .map((w) => w.message);
  if (reasons.length === 0) return [];
  return [{ code: 'partial', message: reasons.join('；') }];
}

export function parsePptx(bytes: Uint8Array, options: ParsePptxOptions = {}): ParsedPresentation {
  const pkg = unzipPptx(bytes);
  const order = readSlideOrder(pkg);
  const docId = options.docId ?? 'doc';
  const widthPt = order.slideWidthEmu / EMU_PER_PT;
  const heightPt = order.slideHeightEmu / EMU_PER_PT;

  const warnings: ParseWarning[] = [];
  const pages: DocPage[] = [];

  for (const slide of order.slides) {
    try {
      const shapes = readSlideShapes(
        pkg,
        slide.path,
        slide.position,
        order.slideWidthEmu,
        order.slideHeightEmu,
      );
      const notes = readSlideNotes(pkg, slide.path, slide.position);
      const slideWarnings = [...shapes.warnings, ...notes.warnings];
      warnings.push(...slideWarnings);

      // PARSE-06：标题前缀、y 分桶、桶内 x，备注保持 order=-1 并排除出正文序列
      const blocks = applyReadingOrder([
        ...shapes.blocks,
        ...(notes.block === undefined ? [] : [notes.block]),
      ]);
      const diagnostics = buildPartialDiagnostics(slideWarnings);

      pages.push({
        docId,
        page: slide.position,
        kind: 'pptx',
        width: widthPt,
        height: heightPt,
        hasTextLayer: hasTextLayer(blocks),
        blocks,
        ...(diagnostics.length === 0 ? {} : { diagnostics }),
      });
    } catch (err) {
      const message = `第 ${slide.position} 页解析异常：${(err as Error).message}`;
      warnings.push({
        code: 'slide_xml_malformed',
        page: slide.position,
        message,
      });
      pages.push({
        docId,
        page: slide.position,
        kind: 'pptx',
        width: widthPt,
        height: heightPt,
        hasTextLayer: false,
        blocks: [],
        diagnostics: [{ code: 'partial', message }],
      });
    }
  }

  warnings.sort(
    (a, b) => a.page - b.page || a.code.localeCompare(b.code) || (a.blockId ?? '').localeCompare(b.blockId ?? ''),
  );

  return { pages, warnings, order };
}

/**
 * PARSE-09 统一入口：解析 PPTX，并按 §5.3 五类失败/降级规则衔接 VLM 与渲染诊断。
 *
 * - 不可恢复输入错误（损坏 ZIP / .ppt 旧格式 / 非 PPTX / 缺核心关系）直接抛出 `PptxParseError`；
 * - 其余四类（局部坏页、全篇纯图、渲染超时无 PDF、有 PDF 但比例失配）返回可恢复的 `DocumentDegradationReport`。
 */
export async function parsePptxWithDegradation(
  options: ParsePptxWithDegradationOptions,
): Promise<ParsePptxWithDegradationResult> {
  const parsed = parsePptx(
    options.bytes,
    options.docId === undefined ? {} : { docId: options.docId },
  );

  let currentPages = parsed.pages;
  const imageOnly = isImageOnlyDocument(currentPages);

  let vlmResult: CaptionImagesResult | undefined;
  if (options.vlmAdapter !== undefined) {
    vlmResult = await captionImages(currentPages, options.vlmAdapter, {
      ...(options.vlmLimit === undefined ? {} : { limit: options.vlmLimit }),
      ...(options.vlmTimeoutMs === undefined ? {} : { timeoutMs: options.vlmTimeoutMs }),
      forceAllImages: imageOnly,
    });
    currentPages = vlmResult.pages;
  }

  let renderResult = options.renderResult;
  if (renderResult === undefined && options.renderChannel !== undefined) {
    renderResult = await renderPptx({
      bytes: options.bytes,
      channel: options.renderChannel,
      order: parsed.order,
      ...(options.renderFileName === undefined ? {} : { fileName: options.renderFileName }),
      ...(options.renderTimeoutMs === undefined ? {} : { timeoutMs: options.renderTimeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
  }

  const report = evaluatePptxDegradation({
    pages: currentPages,
    warnings: parsed.warnings,
    ...(renderResult === undefined ? {} : { render: renderResult }),
  });

  return {
    order: parsed.order,
    report,
    ...(vlmResult === undefined ? {} : { vlmResult }),
    ...(renderResult === undefined ? {} : { renderResult }),
  };
}
