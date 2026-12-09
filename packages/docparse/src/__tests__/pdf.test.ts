import { describe, expect, it, vi } from 'vitest';

import { parsePdf } from '../pdf/parse.js';
import type { PdfAdapter, PdfOcrAdapter, PdfTextFragment } from '../pdf/types.js';

function fragment(
  text: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fontSizePt: number,
): PdfTextFragment {
  return { text, bbox: { x0, y0, x1, y1 }, fontSizePt };
}

function adapterFor(
  pages: { page: number; width: number; height: number; fragments?: PdfTextFragment[]; error?: string }[],
): PdfAdapter {
  return {
    async open() {
      return {
        pages: pages.map(({ page, width, height }) => ({ page, width, height })),
        async getTextFragments(page) {
          const result = pages.find((candidate) => candidate.page === page);
          if (result?.error !== undefined) throw new Error(result.error);
          return result?.fragments ?? [];
        },
        async close() {},
      };
    },
  };
}

describe('parsePdf', () => {
  it('merges adjacent fragments on a visual line, splits distant columns, and normalizes geometry', async () => {
    const adapter = adapterFor([
      {
        page: 1,
        width: 200,
        height: 100,
        fragments: [
          fragment('The', 10, 10, 30, 20, 10),
          fragment('Topic', 35, 10, 70, 20, 10),
          fragment('Body', 10, 40, 50, 50, 10),
          fragment('Other column', 150, 40, 190, 50, 10),
          fragment('Large title', 20, 60, 180, 90, 30),
        ],
      },
    ]);

    const pages = await parsePdf({ bytes: new Uint8Array(), docId: 'doc-native', adapter });
    const page = pages[0];
    expect(page).toBeDefined();
    expect(page?.page).toBe(1);
    expect(page?.kind).toBe('pdf');
    expect(page?.hasTextLayer).toBe(true);
    expect(page?.width).toBe(200);
    expect(page?.height).toBe(100);
    expect(page?.blocks.map((block) => block.text)).toEqual([
      'The Topic',
      'Body',
      'Other column',
      'Large title',
    ]);
    expect(page?.blocks[0]?.bbox).toEqual({ x0: 0.05, y0: 0.1, x1: 0.35, y1: 0.2 });
    expect(page?.blocks[0]?.fontSize).toBe(0.1);
    expect(page?.blocks[3]?.role).toBe('title');
    expect(page?.blocks[0]?.role).toBe('body');
    expect(page?.blocks.map((block) => block.id)).toEqual(['L1', 'L2', 'L3', 'L4']);
  });

  it('retains the strict five-percent area threshold and the page 90th percentile for large titles', async () => {
    const adapter = adapterFor([
      {
        page: 1,
        width: 100,
        height: 100,
        fragments: [
          fragment('exact area threshold', 0, 0, 25, 20, 30),
          fragment('large enough', 0, 30, 30, 50, 30),
          fragment('same percentile but small', 60, 60, 70, 70, 30),
          fragment('body', 0, 80, 20, 90, 10),
          fragment('body two', 60, 80, 80, 90, 10),
        ],
      },
    ]);

    const pages = await parsePdf({ bytes: new Uint8Array(), adapter });
    expect(pages[0]?.blocks.map((block) => block.role)).toEqual([
      'body',
      'title',
      'body',
      'body',
      'body',
    ]);
  });

  it('recognizes a compact centered chapter heading among normal-sized lines, but not a left-aligned chapter reference', async () => {
    const pages = await parsePdf({
      bytes: new Uint8Array(),
      adapter: adapterFor([{
        page: 1,
        width: 600,
        height: 800,
        fragments: [
          fragment('Chapter 2: Energy', 260, 50, 340, 62, 12),
          fragment('Chapter 3 is covered tomorrow.', 60, 80, 258, 92, 12),
          fragment('Body text', 60, 200, 150, 212, 12),
          fragment('Large but inline formula', 60, 350, 210, 369, 19),
        ],
      }]),
    });

    expect(pages[0]?.blocks.map(({ id, role }) => [id, role])).toEqual([
      ['L1', 'title'], ['L2', 'body'], ['L3', 'body'], ['L4', 'body'],
    ]);
  });

  it('recognizes compact prominent title lines without promoting a separate mild header', async () => {
    const pages = await parsePdf({
      bytes: new Uint8Array(),
      adapter: adapterFor([{
        page: 1,
        width: 600,
        height: 800,
        fragments: [
          fragment('Running header', 250, 35, 350, 49, 14),
          fragment('Body line one', 60, 90, 220, 102, 12),
          fragment('Body line two', 60, 110, 220, 122, 12),
          fragment('THE FOUNDATIONS OF', 200, 440, 400, 462, 22),
          fragment('EXPERIMENTAL DESIGN', 215, 480, 385, 502, 22),
          fragment('Body line three', 60, 600, 220, 612, 12),
        ],
      }]),
    });

    expect(pages[0]?.blocks.filter(({ role }) => role === 'title').map(({ id }) => id)).toEqual(['L4', 'L5']);
  });

  it('does not infer compact titles from OCR fragments', async () => {
    const [page] = await parsePdf({
      bytes: new Uint8Array(),
      adapter: adapterFor([{ page: 1, width: 600, height: 800 }]),
      ocr: {
        async recognize({ width, height }) {
          return {
            coordinateSpace: { unit: 'pt', origin: 'top-left', width, height },
            coordinatesTrusted: true,
            fragments: [
              fragment('第一章：目标', 260, 50, 340, 70, 20),
              fragment('Body text', 60, 100, 150, 112, 12),
            ],
          };
        },
      },
    });

    expect(page?.blocks.map(({ role }) => role)).toEqual(['body', 'body']);
  });

  it('keeps short native-text titles as a text layer and assigns stable page-local line ids', async () => {
    const adapter = adapterFor([
      {
        page: 2,
        width: 612,
        height: 792,
        fragments: [fragment('Unit 4', 40, 40, 90, 55, 16)],
      },
    ]);

    const pages = await parsePdf({ bytes: new Uint8Array(), adapter });
    expect(pages[0]?.page).toBe(2);
    expect(pages[0]?.hasTextLayer).toBe(true);
    expect(pages[0]?.blocks).toHaveLength(1);
    expect(pages[0]?.blocks[0]?.id).toBe('L1');
    expect(pages[0]?.blocks[0]?.text).toBe('Unit 4');
  });

  it('automatically calls OCR for a page with no non-empty native text and marks the downgrade', async () => {
    const recognize = vi.fn(async (_request: { page: number }) => ({
      coordinateSpace: { unit: 'pt' as const, origin: 'top-left' as const, width: 200, height: 100 },
      coordinatesTrusted: true,
      fragments: [fragment('Scanned answer', 10, 20, 110, 35, 14)],
    }));
    const ocr: PdfOcrAdapter = { recognize };
    const pages = await parsePdf({
      bytes: new Uint8Array([1, 2, 3]),
      docId: 'scan-doc',
      adapter: adapterFor([{ page: 4, width: 200, height: 100, fragments: [fragment('  ', 0, 0, 1, 1, 1)] }]),
      ocr,
    });

    expect(recognize).toHaveBeenCalledOnce();
    expect(recognize.mock.calls[0]?.[0]?.page).toBe(4);
    expect(pages).toHaveLength(1);
    expect(pages[0]?.page).toBe(4);
    expect(pages[0]?.docId).toBe('scan-doc');
    expect(pages[0]?.hasTextLayer).toBe(false);
    expect(pages[0]?.blocks[0]?.text).toBe('Scanned answer');
    expect(pages[0]?.diagnostics?.map(({ code }) => code)).toContain('ocr_degraded');
    expect(pages[0]?.blocks[0]?.bbox).toEqual({ x0: 0.05, y0: 0.2, x1: 0.55, y1: 0.35 });
  });

  it('uses page-level fallback for OCR output without trustworthy coordinates', async () => {
    const ocr: PdfOcrAdapter = {
      async recognize() {
        return {
          coordinateSpace: { unit: 'pt', origin: 'top-left', width: 10, height: 10 },
          coordinatesTrusted: false,
          fragments: [fragment('Recognized but unlocated', 1, 1, 9, 3, 2)],
        };
      },
    };
    const pages = await parsePdf({
      bytes: new Uint8Array(),
      adapter: adapterFor([{ page: 1, width: 200, height: 100 }]),
      ocr,
    });

    expect(pages[0]?.hasTextLayer).toBe(false);
    expect(pages[0]?.blocks).toHaveLength(1);
    expect(pages[0]?.blocks[0]?.text).toBe('Recognized but unlocated');
    expect(pages[0]?.blocks[0]).not.toHaveProperty('bbox');
    expect(pages[0]?.diagnostics?.map(({ code }) => code)).toContain('render_failed');
  });

  it('keeps failed pages at their original number and continues with other pages', async () => {
    const pages = await parsePdf({
      bytes: new Uint8Array(),
      adapter: adapterFor([
        { page: 1, width: 200, height: 100, error: 'page text extraction failed' },
        { page: 2, width: 200, height: 100, fragments: [fragment('Next page', 10, 10, 60, 20, 10)] },
      ]),
    });

    expect(pages.map((page) => page.page)).toEqual([1, 2]);
    expect(pages[0]?.blocks).toEqual([]);
    expect(pages[0]?.diagnostics?.map(({ code }) => code)).toContain('partial');
    expect(pages[1]?.blocks[0]?.text).toBe('Next page');
  });

  it('omits bbox when page dimensions are not trustworthy', async () => {
    const pages = await parsePdf({
      bytes: new Uint8Array(),
      adapter: {
        async open() {
          return {
            pages: [{ page: 1, width: 612, height: 792, dimensionsTrusted: false }],
            async getTextFragments() {
              return [fragment('Located text', 10, 10, 80, 20, 10)];
            },
          };
        },
      },
    });

    expect(pages[0]?.blocks[0]?.text).toBe('Located text');
    expect(pages[0]?.blocks[0]).not.toHaveProperty('bbox');
  });

  it('uses an explicit scan-page hint without disabling automatic empty-page OCR', async () => {
    const recognize = vi.fn(async () => ({
      coordinateSpace: { unit: 'pt' as const, origin: 'top-left' as const, width: 200, height: 100 },
      coordinatesTrusted: true,
      fragments: [fragment('Native remains', 10, 10, 80, 20, 10)],
    }));
    const pages = await parsePdf({
      bytes: new Uint8Array(),
      adapter: adapterFor([{ page: 3, width: 200, height: 100, fragments: [fragment('Native remains', 10, 10, 80, 20, 10)] }]),
      ocr: { recognize },
      scanPages: [3],
    });

    expect(recognize).toHaveBeenCalledOnce();
    expect(pages[0]?.hasTextLayer).toBe(true);
    expect(pages[0]?.blocks.map((block) => block.text)).toEqual(['Native remains']);
  });
});
