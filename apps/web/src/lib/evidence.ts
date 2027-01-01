/**
 * WEB-15 证据抽屉纯函数：归一化 bbox 映射、旋转变换、D2-6 页号映射与四种展示模式判定。
 * 严格按 block ID 叠加高亮框（禁止文本查找替代），note 或缺 bbox 的块永不画框。
 */
import type { BBox, DocBlock, DocPage } from '@examgraph/schema';

import type { DocumentPdfInfo, RenderPageMapDto } from '../api/client.js';

export type EvidenceViewMode = 'bbox' | 'ratio_mismatch' | 'scanned' | 'no_pdf';
export type PdfRotation = 0 | 90 | 180 | 270;

export interface HighlightRect {
  blockId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
}

export interface ComputedHighlights {
  rects: HighlightRect[];
  noteBlocks: DocBlock[];
  unboxedBlockIds: string[];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function rotatePoint(x: number, y: number, rotation: PdfRotation): { x: number; y: number } {
  switch (rotation) {
    case 90:
      return { x: 1 - y, y: x };
    case 180:
      return { x: 1 - x, y: 1 - y };
    case 270:
      return { x: y, y: 1 - x };
    case 0:
    default:
      return { x, y };
  }
}

export function normalizeRotation(angle: number): PdfRotation {
  const mod = ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

/**
 * 将未旋转页面上的归一化 bbox 映射到已按 rotation 顺时针旋转后的 CSS viewport 矩形。
 */
export function transformNormalizedBBox(
  bbox: BBox,
  viewportWidth: number,
  viewportHeight: number,
  rotation: PdfRotation = 0,
): { x: number; y: number; width: number; height: number } {
  const x0 = clamp01(Math.min(bbox.x0, bbox.x1));
  const y0 = clamp01(Math.min(bbox.y0, bbox.y1));
  const x1 = clamp01(Math.max(bbox.x0, bbox.x1));
  const y1 = clamp01(Math.max(bbox.y0, bbox.y1));
  const p1 = rotatePoint(x0, y0, rotation);
  const p2 = rotatePoint(x1, y1, rotation);
  const left = Math.min(p1.x, p2.x) * viewportWidth;
  const top = Math.min(p1.y, p2.y) * viewportHeight;
  const right = Math.max(p1.x, p2.x) * viewportWidth;
  const bottom = Math.max(p1.y, p2.y) * viewportHeight;
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

/**
 * 按 block ID 提取 SVG 高亮框；note 块与缺失 bbox 的块单独返回，永不生成画框。
 */
export function computeHighlightRects(
  docPage: DocPage | null,
  blockIds: readonly string[],
  viewportWidth: number,
  viewportHeight: number,
  rotation: PdfRotation = 0,
): ComputedHighlights {
  if (docPage === null) {
    return { rects: [], noteBlocks: [], unboxedBlockIds: [...new Set(blockIds)] };
  }
  const byId = new Map(docPage.blocks.map((block) => [block.id, block]));
  const seen = new Set<string>();
  const rects: HighlightRect[] = [];
  const noteBlocks: DocBlock[] = [];
  const unboxedBlockIds: string[] = [];

  for (const id of blockIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const block = byId.get(id);
    if (block === undefined) {
      unboxedBlockIds.push(id);
      continue;
    }
    if (block.kind === 'note' || block.bbox === undefined) {
      if (block.kind === 'note') noteBlocks.push(block);
      else unboxedBlockIds.push(id);
      continue;
    }
    const rect = transformNormalizedBBox(block.bbox, viewportWidth, viewportHeight, rotation);
    rects.push({
      blockId: block.id,
      ...rect,
      text: block.text,
    });
  }

  for (const block of docPage.blocks) {
    if (block.kind === 'note' && !seen.has(block.id)) {
      noteBlocks.push(block);
    }
  }

  return { rects, noteBlocks, unboxedBlockIds };
}

function hasDiagnostic(docPage: DocPage | null, code: string): boolean {
  return docPage?.diagnostics?.some((diag) => diag.code === code) ?? false;
}

/**
 * D2-6：仅在恒等映射且页号位于 [1, visiblePages] 内返回渲染 PDF 页号。
 */
export function mapVisibleToRenderedPage(
  pageMap: RenderPageMapDto | null,
  visiblePage: number,
): number | null {
  if (pageMap === null || pageMap.kind !== 'identity') return null;
  if (!Number.isInteger(visiblePage) || visiblePage < 1 || visiblePage > pageMap.visiblePages) {
    return null;
  }
  return visiblePage;
}

/**
 * 判定原页证据展示模式：
 * - no_pdf：无签名 PDF、D2-6 映射 unknown、或 PDF 加载失败；
 * - ratio_mismatch：长宽比失配 >1%，整页渲染 + 块文本列表（禁画框）；
 * - scanned：扫描无文本层，定位整页并提示（禁画框）；
 * - bbox：正常渲染 PDF + 归一化 bbox 透明 SVG 层。
 */
export function resolveEvidenceViewMode(input: {
  pdfInfo: DocumentPdfInfo | null;
  docPage: DocPage | null;
  pdfLoadFailed: boolean;
}): EvidenceViewMode {
  const { pdfInfo, docPage, pdfLoadFailed } = input;
  if (pdfInfo === null || pdfInfo.pdfUrl === null || pdfInfo.pageMap.kind !== 'identity' || pdfLoadFailed) {
    return 'no_pdf';
  }
  if (pdfInfo.layoutMismatch || hasDiagnostic(docPage, 'ratio_mismatch')) {
    return 'ratio_mismatch';
  }
  if (
    pdfInfo.scanned ||
    (docPage !== null && !docPage.hasTextLayer) ||
    hasDiagnostic(docPage, 'ocr_degraded')
  ) {
    return 'scanned';
  }
  return 'bbox';
}
