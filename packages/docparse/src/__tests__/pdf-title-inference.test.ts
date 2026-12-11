import { describe, expect, it } from 'vitest';

import { parsePdf } from '../pdf/parse.js';
import type { PdfAdapter, PdfTextFragment } from '../pdf/types.js';

const titleSamples: { text: string; fragments: PdfTextFragment[] }[] = [
  {
    text: 'Linear Algebra',
    fragments: [
      { text: 'Linear Algebra', bbox: { x0: 15, y0: 15, x1: 220, y1: 45 }, fontSizePt: 30 },
      { text: 'Body line', bbox: { x0: 20, y0: 70, x1: 100, y1: 82 }, fontSizePt: 12 },
    ],
  },
  {
    text: 'Course outline',
    fragments: [
      { text: 'Course outline', bbox: { x0: 25, y0: 20, x1: 235, y1: 50 }, fontSizePt: 32 },
      { text: 'Section overview', bbox: { x0: 25, y0: 75, x1: 125, y1: 88 }, fontSizePt: 13 },
    ],
  },
];

function onePageAdapter(fragments: readonly PdfTextFragment[]): PdfAdapter {
  return {
    async open() {
      return {
        pages: [{ page: 1, width: 300, height: 200 }],
        async getTextFragments() {
          return fragments;
        },
      };
    },
  };
}

describe('PARSE-01 known-title PDF fixtures', () => {
  it.each(titleSamples)('maps the known first-page title $text to L1', async ({ text, fragments }) => {
    const [page] = await parsePdf({
      bytes: new Uint8Array(),
      adapter: onePageAdapter(fragments),
    });
    const titles = page?.blocks.filter(({ role }) => role === 'title').map(({ id, text: actual }) => ({ id, text: actual }));

    expect(titles).toEqual([{ id: 'L1', text }]);
  });
});
