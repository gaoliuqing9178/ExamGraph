import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { parsePdf } from '@examgraph/docparse';

import { createPdfJsAdapter } from './pdfjs.js';

/** Each fixture has its own catalog, page tree and single source page. */
function makePdf(lines: readonly { text: string; size: number; x: number; y: number }[]): Uint8Array {
  const stream = lines
    .map(({ text, size, x, y }) => `BT /F1 ${size} Tf ${x} ${y} Td (${text}) Tj ET\n`)
    .join('');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const body = { text: 'Body text', size: 10, x: 20, y: 25 };
const titles = [
  { text: 'Linear Algebra', size: 29, x: 20, y: 140 },
  { text: 'Data Structures', size: 30, x: 25, y: 125 },
  { text: 'Modern History', size: 28, x: 40, y: 135 },
  { text: 'Philosophy of Law', size: 28, x: 15, y: 150 },
  { text: 'Microeconomics', size: 30, x: 30, y: 130 },
];

const realFirstPages = [
  {
    file: 'linear-algebra/notes.pdf',
    titles: [{ id: 'L3', text: '第一章：行列式' }],
  },
  {
    file: 'jurisprudence/philosophy-of-law.pdf',
    titles: [
      { id: 'L18', text: 'AN INTRODUCTION TO THE' },
      { id: 'L19', text: 'PHILOSOPHY OF LAW' },
    ],
  },
  {
    file: 'modern-history/outline-notes.pdf',
    titles: [{ id: 'L1', text: '中国近代史纲要知识点' }],
  },
];

describe('PARSE-01 AC3 real PDF first pages', () => {
  for (const { file, titles: expectedTitles } of realFirstPages) {
    const source = new URL(`../../../../data/fixtures/pptx/${file}`, import.meta.url);
    it.skipIf(!existsSync(source))(`recognizes the manually labeled first-page title in ${file}`, async () => {
      const pdfjs = createPdfJsAdapter();
      const [page] = await parsePdf({
        bytes: new Uint8Array(readFileSync(source)),
        adapter: {
          async open(bytes) {
            const document = await pdfjs.open(bytes);
            return { ...document, pages: document.pages.slice(0, 1) };
          },
        },
      });

      const actualTitles = page?.blocks.filter(({ role }) => role === 'title').map(({ id, text }) => ({ id, text }));
      console.log(`source=${file} page=1 expected=${JSON.stringify(expectedTitles)} actual=${JSON.stringify(actualTitles)}`);
      expect(page?.hasTextLayer).toBe(true);
      expect(actualTitles).toEqual(expectedTitles);
    });
  }
});

describe('PARSE-01 AC3 native PDF title fixtures', () => {
  it.each(titles)('marks the known title on the first page of $text', async (title) => {
    const [page] = await parsePdf({
      bytes: makePdf([title, body]),
      adapter: createPdfJsAdapter(),
    });

    const actualTitles = page?.blocks.filter(({ role }) => role === 'title') ?? [];
    console.log(`source=independent-generated-pdf/${title.text} page=1 expectedTitleBlockId=L1 actualTitleBlockIds=${actualTitles.map(({ id }) => id).join(',') || 'none'} expectedText=${JSON.stringify(title.text)}`);
    expect(page?.hasTextLayer).toBe(true);
    expect(actualTitles.map(({ id, text }) => ({ id, text })))
      .toEqual([{ id: 'L1', text: title.text }]);
    expect(page?.blocks[1]).toMatchObject({ id: 'L2', role: 'body', text: body.text });
  });

  it('retains a short native-text page without assigning it the title role', async () => {
    const recognize = vi.fn();
    const [page] = await parsePdf({
      bytes: makePdf([{ text: 'Unit 4', size: 11, x: 20, y: 145 }]),
      adapter: createPdfJsAdapter(),
      ocr: { recognize },
    });

    console.log(`source=independent-generated-pdf/short-body page=1 expectedTitleBlockIds=none actualTitleBlockIds=${page?.blocks.filter(({ role }) => role === 'title').map(({ id }) => id).join(',') || 'none'} hasTextLayer=${String(page?.hasTextLayer)} OCRcalls=${recognize.mock.calls.length}`);
    expect(recognize).not.toHaveBeenCalled();
    expect(page?.hasTextLayer).toBe(true);
    expect(page?.blocks).toHaveLength(1);
    expect(page?.blocks[0]).toMatchObject({ id: 'L1', role: 'body', text: 'Unit 4' });
    expect(page?.diagnostics).toBeUndefined();
  });
});
