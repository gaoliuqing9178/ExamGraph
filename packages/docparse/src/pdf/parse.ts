import type { BBox, DocBlock, DocPage } from '@examgraph/schema';

import { DocParseError } from '../errors.js';
import type { ParsePdfOptions, PdfPageMetadata, PdfPageTextResult, PdfTextFragment } from './types.js';

interface PdfLineDraft {
  fragments: PdfTextFragment[];
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  fontSizePt: number;
}

interface CoordinateTransform {
  scaleX: number;
  scaleY: number;
  trusted: boolean;
}

function isPageTextResult(
  result: readonly PdfTextFragment[] | PdfPageTextResult,
): result is PdfPageTextResult {
  return !Array.isArray(result);
}

function fragmentBounds(fragment: PdfTextFragment) {
  return {
    x0: Math.min(fragment.bbox.x0, fragment.bbox.x1),
    y0: Math.min(fragment.bbox.y0, fragment.bbox.y1),
    x1: Math.max(fragment.bbox.x0, fragment.bbox.x1),
    y1: Math.max(fragment.bbox.y0, fragment.bbox.y1),
  };
}

function verticalOverlapRatio(a: PdfTextFragment, b: PdfTextFragment): number {
  const first = fragmentBounds(a);
  const second = fragmentBounds(b);
  const overlap = Math.max(0, Math.min(first.y1, second.y1) - Math.max(first.y0, second.y0));
  const smallerHeight = Math.min(first.y1 - first.y0, second.y1 - second.y0);
  return smallerHeight > 0 ? overlap / smallerHeight : 0;
}

function mergeFragmentText(fragments: readonly PdfTextFragment[]): string {
  return fragments.reduce((text, fragment, index) => {
    const value = fragment.text.trim();
    if (index === 0) return value;
    const previous = fragments[index - 1]?.text.trimEnd() ?? '';
    const needsSpace = /[A-Za-z0-9]$/.test(previous) && /^[A-Za-z0-9]/.test(value);
    return `${text}${needsSpace ? ' ' : ''}${value}`;
  }, '');
}

function createLine(fragments: readonly PdfTextFragment[]): PdfLineDraft {
  const first = fragments[0];
  if (first === undefined) throw new Error('PDF 行至少需要一个文本片段');
  const bounds = fragments.map(fragmentBounds);
  return {
    fragments: [...fragments],
    text: mergeFragmentText(fragments),
    bbox: {
      x0: Math.min(...bounds.map((bbox) => bbox.x0)),
      y0: Math.min(...bounds.map((bbox) => bbox.y0)),
      x1: Math.max(...bounds.map((bbox) => bbox.x1)),
      y1: Math.max(...bounds.map((bbox) => bbox.y1)),
    },
    fontSizePt: Math.max(...fragments.map((fragment) => fragment.fontSizePt)),
  };
}

function mergeLines(fragments: readonly PdfTextFragment[]): PdfLineDraft[] {
  const sorted = fragments
    .filter((fragment) => fragment.text.trim() !== '')
    .map((fragment) => ({ fragment, bbox: fragmentBounds(fragment) }))
    .filter(({ bbox, fragment }) =>
      Number.isFinite(bbox.x0 + bbox.y0 + bbox.x1 + bbox.y1 + fragment.fontSizePt) &&
      bbox.x1 > bbox.x0 && bbox.y1 > bbox.y0 &&
      fragment.fontSizePt > 0,
    )
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows: PdfTextFragment[][] = [];

  for (const { fragment } of sorted) {
    let bestRow: PdfTextFragment[] | undefined;
    let bestOverlap = 0;
    for (const row of rows) {
      const overlap = Math.max(...row.map((current) => verticalOverlapRatio(current, fragment)));
      if (overlap > bestOverlap) {
        bestRow = row;
        bestOverlap = overlap;
      }
    }
    if (bestRow !== undefined && bestOverlap >= 0.5) bestRow.push(fragment);
    else rows.push([fragment]);
  }

  const lines = rows.flatMap((row) => {
    const fragmentsByX = [...row].sort((a, b) => fragmentBounds(a).x0 - fragmentBounds(b).x0);
    const segments: PdfTextFragment[][] = [];
    for (const fragment of fragmentsByX) {
      const segment = segments.at(-1);
      const previous = segment?.at(-1);
      if (segment === undefined || previous === undefined) {
        segments.push([fragment]);
        continue;
      }
      const previousBounds = fragmentBounds(previous);
      const bounds = fragmentBounds(fragment);
      const gap = bounds.x0 - previousBounds.x1;
      const maxHeight = Math.max(previousBounds.y1 - previousBounds.y0, bounds.y1 - bounds.y0);
      if (gap > maxHeight * 2) segments.push([fragment]);
      else segment.push(fragment);
    }
    return segments.map(createLine);
  });

  return lines.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

function normalizeBBox(
  bounds: PdfLineDraft['bbox'],
  page: PdfPageMetadata,
  transform: CoordinateTransform,
): BBox | undefined {
  if (
    !transform.trusted ||
    !Number.isFinite(page.width) ||
    page.width <= 0 ||
    !Number.isFinite(page.height) ||
    page.height <= 0 ||
    !Number.isFinite(bounds.x0 + bounds.y0 + bounds.x1 + bounds.y1)
  ) {
    return undefined;
  }
  const x0 = Math.max(0, Math.min(1, (bounds.x0 * transform.scaleX) / page.width));
  const y0 = Math.max(0, Math.min(1, (bounds.y0 * transform.scaleY) / page.height));
  const x1 = Math.max(0, Math.min(1, (bounds.x1 * transform.scaleX) / page.width));
  const y1 = Math.max(0, Math.min(1, (bounds.y1 * transform.scaleY) / page.height));
  if (!Number.isFinite(x0 + y0 + x1 + y1) || x0 >= x1 || y0 >= y1) return undefined;
  return { x0, y0, x1, y1 };
}

function fontPercentile(sortedSizes: readonly number[], fraction: number): number {
  const index = Math.ceil(sortedSizes.length * fraction) - 1;
  return sortedSizes[index] ?? Number.POSITIVE_INFINITY;
}

// Require a heading marker, not merely a mention such as “Chapter 2 describes …”.
const CHAPTER_HEADING = /^(?:chapter\s+\d+|第[\d零〇一二三四五六七八九十百千两]+[章节篇部卷])(?:\s*[:：]|\s*$)/iu;

function isPdfTitle(
  line: PdfLineDraft,
  bbox: BBox,
  p90: number,
  median: number,
  allowCompactTitles: boolean,
): boolean {
  const area = (bbox.x1 - bbox.x0) * (bbox.y1 - bbox.y0);
  const reachesP90 = line.fontSizePt >= p90;
  if (reachesP90 && area > 0.05) return true;
  if (!allowCompactTitles) return false;

  const nearTop = bbox.y0 <= 0.2;
  const centered = Math.abs((bbox.x0 + bbox.x1) / 2 - 0.5) <= 0.08;
  // Relative prominence distinguishes compact titles from ordinary body text;
  // centering also admits cover titles below preliminary material.
  if (reachesP90 && line.fontSizePt >= median * 1.25 && (nearTop || centered)) return true;

  // A centered chapter heading can use the body font, even below P90.
  return nearTop && centered && line.fontSizePt >= median * 0.95 && CHAPTER_HEADING.test(line.text);
}

function makeBlocks(
  lines: readonly PdfLineDraft[],
  page: PdfPageMetadata,
  transform: CoordinateTransform,
  nativeText: boolean,
): DocBlock[] {
  const sizes = lines.map(({ fontSizePt }) => fontSizePt).sort((a, b) => a - b);
  const p90 = fontPercentile(sizes, 0.9);
  const median = fontPercentile(sizes, 0.5);
  return lines.map((line, index) => {
    const bbox = normalizeBBox(line.bbox, page, transform);
    return {
      id: `L${index + 1}`,
      kind: 'text',
      text: line.text,
      ...(bbox === undefined ? {} : { bbox }),
      order: index,
      fontSize: page.height > 0 ? line.fontSizePt / page.height : 0,
      role: bbox !== undefined && isPdfTitle(line, bbox, p90, median, nativeText && lines.length > 1)
        ? 'title'
        : 'body',
    };
  });
}

function diagnostic(
  code: NonNullable<DocPage['diagnostics']>[number]['code'],
  message: string,
): NonNullable<DocPage['diagnostics']>[number] {
  return { code, message };
}

export async function parsePdf(options: ParsePdfOptions): Promise<DocPage[]> {
  const { bytes, docId = 'doc', adapter, ocr, scanPages = [] } = options;
  let document;
  try {
    document = await adapter.open(bytes);
  } catch (error) {
    if (error instanceof DocParseError) throw error;
    throw new DocParseError(
      'invalid_pdf',
      `PDF 打开失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const pages: DocPage[] = [];
  const hintedScans = new Set(scanPages);

  try {
    for (const metadata of document.pages) {
      const diagnostics: NonNullable<DocPage['diagnostics']> = [];
      let fragments: readonly PdfTextFragment[] = [];
      let extractionFailed = false;
      try {
        const result = await document.getTextFragments(metadata.page);
        if (isPageTextResult(result)) {
          if (result.status === 'failed') {
            extractionFailed = true;
            diagnostics.push(diagnostic('partial', result.message ?? 'PDF 文本提取失败'));
          } else {
            fragments = result.fragments;
          }
        } else {
          fragments = result;
        }
      } catch (error) {
        extractionFailed = true;
        diagnostics.push(
          diagnostic('partial', error instanceof Error ? error.message : 'PDF 文本提取失败'),
        );
      }

      const nativeLines = mergeLines(fragments);
      const needsOcr = nativeLines.length === 0 || hintedScans.has(metadata.page);
      let lines = nativeLines;
      let transform: CoordinateTransform = {
        scaleX: 1,
        scaleY: 1,
        trusted: metadata.dimensionsTrusted !== false,
      };
      if (needsOcr) {
        diagnostics.push(diagnostic('ocr_degraded', '该页无可用文本层或已标记为扫描页'));
        if (ocr !== undefined) {
          try {
            const result = await ocr.recognize({
              bytes,
              page: metadata.page,
              width: metadata.width,
              height: metadata.height,
            });
            lines = mergeLines(result.fragments);
            const sizeMatches =
              result.coordinateSpace.width > 0 &&
              result.coordinateSpace.height > 0 &&
              Math.abs(result.coordinateSpace.width - metadata.width) <= metadata.width * 0.01 &&
              Math.abs(result.coordinateSpace.height - metadata.height) <= metadata.height * 0.01;
            transform = {
              scaleX: metadata.width / result.coordinateSpace.width,
              scaleY: metadata.height / result.coordinateSpace.height,
              trusted:
                result.coordinatesTrusted &&
                metadata.dimensionsTrusted !== false &&
                result.coordinateSpace.unit === 'pt' &&
                result.coordinateSpace.origin === 'top-left' &&
                sizeMatches,
            };
            if (!transform.trusted && lines.length > 0) {
              diagnostics.push(diagnostic('render_failed', 'OCR 坐标系或页尺寸未通过校验'));
            }
          } catch (error) {
            diagnostics.push(
              diagnostic('render_failed', error instanceof Error ? error.message : 'OCR 识别失败'),
            );
            lines = [];
            transform = { scaleX: 1, scaleY: 1, trusted: false };
          }
        }
      }

      const blocks = makeBlocks(lines, metadata, transform, !needsOcr);
      if (extractionFailed && blocks.length === 0) {
        diagnostics.push(diagnostic('render_failed', '该页无法提取内容，已定位到整页'));
      }

      pages.push({
        docId,
        page: metadata.page,
        kind: 'pdf',
        width: metadata.width,
        height: metadata.height,
        hasTextLayer: nativeLines.length > 0,
        blocks,
        ...(diagnostics.length === 0 ? {} : { diagnostics }),
      });
    }
  } finally {
    await document.close?.();
  }

  return pages;
}
