/**
 * PARSE-07 —— PPTX 与渲染 PDF 的长宽比失配判定（§3.2 / §6.7）。
 *
 * `|slideAspect − pdfAspect| / slideAspect > 1%` 时标记 layoutMismatch，
 * 证据面板退化为「整页渲染 + 块文本列表」；原生 PDF 不参与该判定。
 *
 * 恰好 1% 必须判 false。浮点除法会让 1.01 这类输入算出
 * 0.010000000000000009，因此比较前按 12 位有效数字收敛。
 */
export const LAYOUT_MISMATCH_THRESHOLD = 0.01;

const COMPARISON_PRECISION = 12;

export interface PageSize {
  width: number;
  height: number;
}

export interface LayoutMismatchResult {
  slideAspect: number;
  pdfAspect: number;
  relativeDeviation: number;
  layoutMismatch: boolean;
}

function aspectOf(size: PageSize, label: string): number {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) {
    throw new RangeError(`${label} 页面尺寸必须为有限正数：${size.width}×${size.height}`);
  }
  return size.width / size.height;
}

/** 输入幻灯片尺寸与渲染 PDF 页尺寸，输出相对偏差与是否失配 */
export function measureLayoutMismatch(slide: PageSize, pdf: PageSize): LayoutMismatchResult {
  const slideAspect = aspectOf(slide, 'slide');
  const pdfAspect = aspectOf(pdf, 'pdf');
  const relativeDeviation = Math.abs(slideAspect - pdfAspect) / slideAspect;
  const comparable = Number(relativeDeviation.toPrecision(COMPARISON_PRECISION));

  return {
    slideAspect,
    pdfAspect,
    relativeDeviation,
    layoutMismatch: comparable > LAYOUT_MISMATCH_THRESHOLD,
  };
}
