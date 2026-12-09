import { describe, expect, it, vi } from 'vitest';

import { createPdfJsAdapter } from './pdfjs.js';

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument: vi.fn(({ data }: { data: Uint8Array }) => ({
    promise: Promise.resolve({
      numPages: data[0] === 2 ? 2 : 1,
      async getPage(page: number) {
        if (page === 2) throw new Error('corrupt page');
        return {
          getViewport: () => ({
            width: 200,
            height: 100,
            convertToViewportRectangle: ([left, bottom, right, top]: readonly number[]) => [
              left ?? 0,
              100 - (top ?? 0),
              right ?? 0,
              100 - (bottom ?? 0),
            ],
          }),
          async getTextContent() {
            return {
              items: [
                { str: 'Hello', width: 40, height: 10, transform: [10, 0, 0, 10, 10, 80] },
                { str: '', width: 0, height: 10, transform: [10, 0, 0, 10, 0, 0] },
                { type: 'beginMarkedContent' },
              ],
            };
          },
        };
      },
      destroy: vi.fn(async () => {}),
    }),
    destroy: vi.fn(async () => {}),
  })),
}));

describe('createPdfJsAdapter', () => {
  it('converts PDF.js text items to top-left page-point fragments', async () => {
    const adapter = createPdfJsAdapter();
    const document = await adapter.open(new Uint8Array([1]));

    expect(document.pages).toEqual([{ page: 1, width: 200, height: 100 }]);
    await expect(document.getTextFragments(1)).resolves.toEqual([
      { text: 'Hello', bbox: { x0: 10, y0: 10, x1: 50, y1: 20 }, fontSizePt: 10 },
    ]);
    await document.close?.();
  });

  it('retains original page numbering and dimension trust after a page read failure', async () => {
    const adapter = createPdfJsAdapter();
    const document = await adapter.open(new Uint8Array([2]));

    expect(document.pages).toEqual([
      { page: 1, width: 200, height: 100 },
      { page: 2, width: 612, height: 792, dimensionsTrusted: false },
    ]);
    await expect(document.getTextFragments(2)).resolves.toEqual({
      status: 'failed',
      message: 'corrupt page',
    });
    await document.close?.();
  });
});
