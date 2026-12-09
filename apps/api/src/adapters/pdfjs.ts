import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import type {
  PdfAdapter,
  PdfDocument,
  PdfPageMetadata,
  PdfPageTextResult,
  PdfTextFragment,
} from '@examgraph/docparse';

interface PdfJsTextItem {
  str: string;
  width: number;
  height: number;
  transform: number[];
  fontName: string;
}

interface PdfJsViewport {
  width: number;
  height: number;
  convertToViewportRectangle(rect: readonly number[]): number[];
}

interface PdfJsPage {
  getViewport(options: { scale: number }): PdfJsViewport;
  getTextContent(): Promise<{ items: readonly (PdfJsTextItem | { type: string })[] }>;
}

interface PdfJsDocument {
  numPages: number;
  getPage(page: number): Promise<PdfJsPage>;
  destroy(): Promise<void>;
}

/** Opens PDFs with the API host's PDF.js runtime. */
export function createPdfJsAdapter(): PdfAdapter {
  return {
    async open(bytes): Promise<PdfDocument> {
      const loadingTask = getDocument({ data: bytes.slice() });
      const pdf = (await loadingTask.promise) as unknown as PdfJsDocument;
      const pages: PdfPageMetadata[] = [];
      const pageErrors = new Map<number, string>();

      for (let page = 1; page <= pdf.numPages; page += 1) {
        try {
          const pdfPage = await pdf.getPage(page);
          const viewport = pdfPage.getViewport({ scale: 1 });
          pages.push({ page, width: viewport.width, height: viewport.height });
        } catch (error) {
          pageErrors.set(page, error instanceof Error ? error.message : 'PDF 页面读取失败');
          pages.push({ page, width: 612, height: 792, dimensionsTrusted: false });
        }
      }

      return {
        pages,
        async getTextFragments(pageNumber): Promise<readonly PdfTextFragment[] | PdfPageTextResult> {
          const pageError = pageErrors.get(pageNumber);
          if (pageError !== undefined) return { status: 'failed', message: pageError };

          try {
            const pdfPage = await pdf.getPage(pageNumber);
            const viewport = pdfPage.getViewport({ scale: 1 });
            const content = await pdfPage.getTextContent();
            return content.items.flatMap((item): PdfTextFragment[] => {
              if (!('str' in item) || !('transform' in item)) return [];
              const text = item.str;
              const transform = item.transform;
              if (text.trim() === '' || transform.length < 6) return [];

              const x0 = transform[4] ?? 0;
              const baselineY = transform[5] ?? 0;
              const width = item.width;
              const height = item.height;
              if (!Number.isFinite(x0 + baselineY + width + height) || width <= 0 || height <= 0) {
                return [];
              }

              const [left, top, right, bottom] = viewport.convertToViewportRectangle([
                x0,
                baselineY,
                x0 + width,
                baselineY + height,
              ]);
              if (
                left === undefined ||
                top === undefined ||
                right === undefined ||
                bottom === undefined
              ) {
                return [];
              }
              const fontSizePt = height;
              return [{
                text,
                bbox: {
                  x0: Math.min(left, right),
                  y0: Math.min(top, bottom),
                  x1: Math.max(left, right),
                  y1: Math.max(top, bottom),
                },
                fontSizePt,
              }];
            });
          } catch (error) {
            return {
              status: 'failed',
              message: error instanceof Error ? error.message : 'PDF 文本提取失败',
            };
          }
        },
        async close() {
          await pdf.destroy();
          await loadingTask.destroy();
        },
      };
    },
  };
}
