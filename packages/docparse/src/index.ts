/**
 * @examgraph/docparse —— PPTX / PDF → DocPage[]，runtime-agnostic。
 * INFRA-01 阶段仅提供占位导出；解析实现由 PARSE-* 交付。
 */
export const DOCPARSE_PACKAGE = '@examgraph/docparse' as const;

// ---- PARSE-02 解包与页序 ----
export { PptxParseError, unzipPptx } from './pptx/unzip.js';
export type { PptxErrorCode, PptxPackage } from './pptx/unzip.js';
export { readSlideOrder } from './pptx/order.js';
export type { PlacedSlide, SlideOrder, SlideRef } from './pptx/order.js';

// ---- PARSE-03 形状块 & PARSE-09 降级串联 ----
export { parsePptx, parsePptxWithDegradation } from './pptx/parse.js';
export type {
  ParsePptxOptions,
  ParsePptxWithDegradationOptions,
  ParsePptxWithDegradationResult,
  ParsedPresentation,
} from './pptx/parse.js';
export { readPlaceholderGeometry, readSlideShapes } from './pptx/shapes.js';
export type {
  ParseWarning,
  ParseWarningCode,
  PlaceholderGeometry,
  SlideShapesResult,
} from './pptx/shapes.js';

// ---- PARSE-01 PDF 与独立图片页 ----
export { parsePdf } from './pdf/parse.js';
export type {
  ParsePdfOptions,
  PdfAdapter,
  PdfDocument,
  PdfOcrAdapter,
  PdfOcrRequest,
  PdfOcrResult,
  PdfPageMetadata,
  PdfPageTextResult,
  PdfTextFragment,
} from './pdf/types.js';
export { parseImage } from './image/parse.js';
export type { ImageDocPage, ParseImageOptions } from './image/parse.js';

// ---- PARSE-06 阅读顺序 ----
export { READING_BUCKET_COUNT, applyReadingOrder } from './pptx/reading-order.js';

// ---- PARSE-07 坐标归一化与长宽比失配 ----
export { normalizeBBox } from './pptx/normalize.js';
export type { EmuBox, PageEmuSize } from './pptx/normalize.js';
export { LAYOUT_MISMATCH_THRESHOLD, measureLayoutMismatch } from './mismatch.js';
export type { LayoutMismatchResult, PageSize } from './mismatch.js';

// ---- PARSE-08 PPTX → PDF 渲染契约（纯函数侧） ----
export {
  RENDER_TIMEOUT_MS,
  RenderChannelError,
  markDocLayoutMismatch,
  needsPptxRender,
  pageBitmapKey,
  renderPdfKey,
  renderPptx,
  resolveRenderPageMap,
  toRenderedPage,
} from './render.js';
export type {
  PptxRenderChannel,
  PptxRenderOutput,
  PptxRenderRequest,
  PptxRenderResult,
  RenderFailureCode,
  RenderPageMap,
  RenderPptxOptions,
} from './render.js';

// ---- PARSE-04 备注与抽取输入 ----
export { readSlideNotes } from './pptx/notes.js';
export type { SlideNotesResult } from './pptx/notes.js';
export { buildExtractionSegments, renderExtractionInput } from './pptx/extraction.js';
export type { ExtractionSegment } from './pptx/extraction.js';

// ---- PARSE-05 公式：OMML 线性文本与 vision 转写 ----
export { collectFormulaTexts, transcribeFormulas } from './pptx/formula.js';
export type {
  FormulaBranch,
  FormulaTranscription,
  FormulaTranscriptionStatus,
  FormulaVisionAdapter,
  FormulaVisionRequest,
  FormulaVisionResult,
  TranscribeFormulasOptions,
  TranscribeFormulasResult,
} from './pptx/formula.js';
export { DEFAULT_VISION_TIMEOUT_MS, VisionTimeoutError, withVisionTimeout } from './vision.js';

// ---- PARSE-10 图片 VLM 图注：触发条件与 120 次上限 ----
export {
  VLM_CALL_LIMIT,
  VLM_FIRST_PAGES,
  VLM_IMAGE_AREA_RULE1,
  VLM_IMAGE_AREA_RULE2,
  VLM_SHORT_LABEL_AVG,
  VLM_TEXT_ON_PAGE_MAX,
  captionImages,
  collectCaptionCandidates,
  computePageTextStats,
  evaluateTrigger,
  imageAreaOf,
  matchTrigger,
  selectCaptionCandidates,
} from './vlm.js';
export type {
  CaptionCandidate,
  CaptionImagesOptions,
  CaptionImagesResult,
  ImageCaptionAdapter,
  ImageCaptionRecord,
  ImageCaptionRequest,
  ImageCaptionResult,
  ImageCaptionStatus,
  PageTextStats,
  VlmTriggerRule,
} from './vlm.js';

// ---- PARSE-09 五类失败与降级、诊断与 API 映射 ----
export {
  DocParseError,
  PARSE_USER_HINTS,
  evaluatePdfDegradation,
  evaluatePptxDegradation,
  hasDeliverableContent,
  isImageOnlyDocument,
  isOle2Header,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  summarizePageHealth,
} from './errors.js';
export type {
  ApiErrorMapping,
  DegradationKind,
  DegradationNotice,
  DocumentDegradationReport,
  EvaluatePptxDegradationInput,
  EvidenceViewMode,
  PageHealthSummary,
  ParseApiErrorBody,
  ParseApiErrorCode,
  UnrecoverableParseReason,
} from './errors.js';
export { pptxImages } from './pptx/media.js';
