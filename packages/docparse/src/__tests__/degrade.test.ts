/**
 * PARSE-09 —— §5.3 五类失败与降级守卫测试（AC1–AC3）。
 *
 * 覆盖：
 * - AC1：损坏包 / 非 PPTX / .ppt 旧格式、局部坏页、全篇无文本纯图、渲染超时无 PDF、
 *        有 PDF 但比例失配（>1%），以及正常对照与未知页映射边界；
 * - AC2：21 页含 1 页畸形异常 → 20 页完整、1 页 partial、分母 21、其余页继续，
 *        并检验 §9.4 可用 partial / 不可用 partial / 正常空白页口径；
 * - AC3：解析侧区分不可恢复输入错误（映射 415 UNSUPPORTED_FORMAT）与可恢复告警。
 */
import { DocPageSchema } from '@examgraph/schema';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';

import {
  DocParseError,
  PARSE_USER_HINTS,
  PptxParseError,
  RenderChannelError,
  evaluatePdfDegradation,
  evaluatePptxDegradation,
  isImageOnlyDocument,
  isOle2Header,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  parsePdf,
  parsePptx,
  parsePptxWithDegradation,
  summarizePageHealth,
} from '../index.js';
import type { ImageCaptionAdapter, PdfAdapter, PptxRenderChannel } from '../index.js';
import { buildPptx, shapes } from '../testing/pptx-builder.js';
import type { SlideSpec } from '../testing/pptx-builder.js';

const SLIDE_PT = { width: 960, height: 540 };
const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const OLE2_LEGACY_PPT = new Uint8Array([
  0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00, 0x00, 0x00,
]);

function okChannel(
  pageCount: number,
  pageSize: { width: number; height: number } = SLIDE_PT,
): PptxRenderChannel {
  return {
    async convert() {
      return { pdf: PDF_BYTES, pageCount, pageSize };
    },
  };
}

function timeoutChannel(): PptxRenderChannel {
  return {
    async convert() {
      throw new RenderChannelError('timeout', 'PPTX → PDF 转换超过 90000 ms 已终止');
    },
  };
}

function makeDeck(count: number): Uint8Array {
  const slides: SlideSpec[] = [];
  const order: number[] = [];
  for (let i = 1; i <= count; i += 1) {
    order.push(i);
    slides.push({
      fileIndex: i,
      shapes: [
        shapes.title(2, `第 ${i} 页标题`),
        shapes.body(3, [`第 ${i} 页正文内容，确保有可抽取文本层。`]),
      ],
    });
  }
  return buildPptx({ title: `${count} 页测试课件`, order, slides });
}

function tamperZip(
  pptxBytes: Uint8Array,
  mutate: (entries: Record<string, Uint8Array>) => void,
): Uint8Array {
  const entries = unzipSync(pptxBytes);
  mutate(entries);
  return zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) });
}

function makePureImageDeck(pageCount: number): Uint8Array {
  const slides: SlideSpec[] = [];
  const order: number[] = [];
  for (let i = 1; i <= pageCount; i += 1) {
    order.push(i);
    slides.push({
      fileIndex: i,
      shapes: [shapes.image(10 + i, 500_000, 500_000, 8_000_000, 5_000_000)],
    });
  }
  return buildPptx({ title: '纯图片课件', order, slides });
}

describe('PARSE-09 AC1 —— §5.3 五类失败与降级场景', () => {
  it('场景 1：损坏 ZIP 与 .ppt 旧格式被拒绝并映射到 415 UNSUPPORTED_FORMAT', async () => {
    const corrupt = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xaa]);
    expect(isOle2Header(OLE2_LEGACY_PPT)).toBe(true);
    expect(isOle2Header(corrupt)).toBe(false);

    for (const [bytes, expectedReason] of [
      [corrupt, 'corrupt_zip'],
      [OLE2_LEGACY_PPT, 'legacy_ppt'],
    ] as const) {
      let caught: unknown;
      try {
        await parsePptxWithDegradation({ bytes, docId: 'bad-doc' });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(PptxParseError);
      expect(caught).toBeInstanceOf(DocParseError);
      expect(isUnrecoverableParseError(caught)).toBe(true);
      expect((caught as PptxParseError).reason).toBe(expectedReason);

      const api = mapParseErrorToApi(caught);
      expect(api).not.toBeNull();
      expect(api?.httpStatus).toBe(415);
      expect(api?.recoverable).toBe(false);
      expect(api?.reason).toBe(expectedReason);
      expect(api?.body.error.code).toBe('UNSUPPORTED_FORMAT');
      expect(api?.body.error.retryable).toBe(false);
      expect(api?.body.error.message).toContain('可能已损坏或为 .ppt 旧格式');
      expect(api?.body.error.message).toContain('请另存为 .pptx');
    }
  });

  it('场景 2：局部坏页（slide XML 畸形）记录页号与 partial 诊断，其余页继续', async () => {
    const bytes = tamperZip(makeDeck(3), (entries) => {
      entries['ppt/slides/slide2.xml'] = strToU8(
        '<?xml version="1.0" encoding="UTF-8"?><p:sld><p:cSld><p:spTree><p:sp><unclosed>',
      );
    });

    const outcome = await parsePptxWithDegradation({
      bytes,
      docId: 'partial-doc',
      renderChannel: okChannel(3),
    });

    expect(outcome.report.status).toBe('degraded');
    expect(outcome.report.pages).toHaveLength(3);
    expect(outcome.report.pages.every((p) => DocPageSchema.safeParse(p).success)).toBe(true);
    expect(outcome.report.pages[0]?.diagnostics).toBeUndefined();
    expect(outcome.report.pages[0]?.blocks.some((b) => b.text.includes('第 1 页标题'))).toBe(true);
    expect(outcome.report.pages[1]?.page).toBe(2);
    expect(outcome.report.pages[1]?.blocks).toEqual([]);
    expect(outcome.report.pages[1]?.diagnostics?.some((d) => d.code === 'partial')).toBe(true);
    expect(outcome.report.pages[2]?.diagnostics).toBeUndefined();
    expect(outcome.report.pages[2]?.blocks.some((b) => b.text.includes('第 3 页标题'))).toBe(true);

    expect(outcome.report.pageHealth.partialPages).toEqual([2]);
    expect(outcome.report.pageHealth.failedPages).toEqual([2]);
    expect(outcome.report.degradations).toContainEqual(
      expect.objectContaining({ kind: 'partial_pages', recoverable: true, pages: [2] }),
    );
    expect(outcome.report.userHints).toContain(PARSE_USER_HINTS.partialPages(1));
  });

  it('场景 3：全篇无文本纯图片课件强制走 VLM 图注并给出指定提示', async () => {
    const bytes = makePureImageDeck(3);
    const captionFn = vi.fn(async (req: { page: number; blockId: string }) => ({
      caption: `第 ${req.page} 页解剖示意图`,
      keyTerms: ['解剖结构', `图${req.page}`],
      type: 'diagram',
    }));
    const vlmAdapter: ImageCaptionAdapter = { caption: captionFn };

    const outcome = await parsePptxWithDegradation({
      bytes,
      docId: 'img-only',
      vlmAdapter,
      renderChannel: okChannel(3),
    });

    expect(isImageOnlyDocument(outcome.report.pages)).toBe(true);
    expect(outcome.report.status).toBe('degraded');
    expect(outcome.report.imageOnlyDeck).toBe(true);
    expect(outcome.report.forceVlmCaption).toBe(true);
    expect(outcome.report.hasRenderedPdf).toBe(true);
    expect(outcome.report.canHighlightBBox).toBe(true);
    expect(captionFn).toHaveBeenCalledTimes(3);
    expect(outcome.vlmResult?.results).toHaveLength(3);
    expect(outcome.report.pages.every((p) => p.blocks[0]?.caption?.includes('解剖示意图'))).toBe(
      true,
    );
    expect(outcome.report.userHints).toContain(PARSE_USER_HINTS.imageOnlyDeck);
    expect(outcome.report.degradations).toContainEqual(
      expect.objectContaining({ kind: 'image_only_deck', recoverable: true }),
    );
  });

  it('场景 4：渲染超时且无 PDF 时只列原文、禁画框，原文块完整保留', async () => {
    const bytes = makeDeck(2);
    const outcome = await parsePptxWithDegradation({
      bytes,
      docId: 'timeout-doc',
      renderChannel: timeoutChannel(),
    });

    expect(outcome.report.status).toBe('degraded');
    expect(outcome.report.hasRenderedPdf).toBe(false);
    expect(outcome.report.canHighlightBBox).toBe(false);
    expect(outcome.report.layoutMismatch).toBe(false);
    expect(outcome.report.evidenceMode).toBe('text_only');
    expect(outcome.report.pages).toHaveLength(2);
    expect(outcome.report.pages[0]?.blocks.some((b) => b.text.includes('第 1 页正文'))).toBe(true);
    expect(outcome.report.pages[1]?.blocks.some((b) => b.text.includes('第 2 页正文'))).toBe(true);
    expect(
      outcome.report.pages.every((p) => p.diagnostics?.some((d) => d.code === 'render_failed')),
    ).toBe(true);
    expect(outcome.report.degradations).toContainEqual(
      expect.objectContaining({ kind: 'render_timeout', recoverable: true, code: 'render_failed' }),
    );
    expect(outcome.report.userHints).toContain(PARSE_USER_HINTS.renderTimeoutTextOnly);
  });

  it('场景 5：有 PDF 但长宽比失配 >1% 时展示整页与块文本列表且禁画框', async () => {
    const bytes = makeDeck(2);
    const outcome = await parsePptxWithDegradation({
      bytes,
      docId: 'mismatch-doc',
      // 960×600 vs 960×540 → 相对偏差 10% > 1%
      renderChannel: okChannel(2, { width: 960, height: 600 }),
    });

    expect(outcome.report.status).toBe('degraded');
    expect(outcome.report.hasRenderedPdf).toBe(true);
    expect(outcome.report.layoutMismatch).toBe(true);
    expect(outcome.report.canHighlightBBox).toBe(false);
    expect(outcome.report.evidenceMode).toBe('page_and_block_list');
    expect(
      outcome.report.pages.every((p) => p.diagnostics?.some((d) => d.code === 'ratio_mismatch')),
    ).toBe(true);
    expect(outcome.report.degradations).toContainEqual(
      expect.objectContaining({
        kind: 'ratio_mismatch',
        recoverable: true,
        code: 'ratio_mismatch',
      }),
    );
    expect(outcome.report.userHints).toContain(PARSE_USER_HINTS.ratioMismatchNoBBox);
  });

  it('正常对照：有文本层且等比渲染通过时无降级，可画框高亮', async () => {
    const bytes = makeDeck(2);
    const outcome = await parsePptxWithDegradation({
      bytes,
      docId: 'healthy-doc',
      renderChannel: okChannel(2, SLIDE_PT),
    });

    expect(outcome.report.status).toBe('ok');
    expect(outcome.report.hasRenderedPdf).toBe(true);
    expect(outcome.report.canHighlightBBox).toBe(true);
    expect(outcome.report.layoutMismatch).toBe(false);
    expect(outcome.report.imageOnlyDeck).toBe(false);
    expect(outcome.report.evidenceMode).toBe('bbox_highlight');
    expect(outcome.report.degradations).toEqual([]);
    expect(outcome.report.userHints).toEqual([]);
  });

  it('渲染成功但可见页→PDF 页映射未知时保留整页并禁画框', async () => {
    const bytes = makeDeck(2);
    // 可见页 2 张但 PDF 返回 3 页 → pageMap.kind === 'unknown'
    const outcome = await parsePptxWithDegradation({
      bytes,
      docId: 'map-unknown',
      renderChannel: okChannel(3, SLIDE_PT),
    });

    expect(outcome.report.hasRenderedPdf).toBe(true);
    expect(outcome.report.canHighlightBBox).toBe(false);
    expect(outcome.report.evidenceMode).toBe('page_and_block_list');
    expect(outcome.report.status).toBe('degraded');
  });
});

describe('PARSE-09 AC2 —— 21 页含 1 页异常的诊断与失败页统计', () => {
  it('21 页中第 11 页 XML 畸形：20 页完整、1 页 partial、分母 21、其余页继续', () => {
    const bytes = tamperZip(makeDeck(21), (entries) => {
      entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
    });

    const parsed = parsePptx(bytes, { docId: 'deck-21' });
    const report = evaluatePptxDegradation({
      pages: parsed.pages,
      warnings: parsed.warnings,
    });

    expect(parsed.pages).toHaveLength(21);
    expect(parsed.pages.map((p) => p.page)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(parsed.pages.every((p) => DocPageSchema.safeParse(p).success)).toBe(true);

    // 第 11 页带 partial 诊断，其余 20 页无 partial 且保留正文
    for (const page of parsed.pages) {
      if (page.page === 11) {
        expect(page.diagnostics?.some((d) => d.code === 'partial')).toBe(true);
        expect(page.blocks).toEqual([]);
      } else {
        expect(page.diagnostics).toBeUndefined();
        expect(page.blocks.some((b) => b.text.includes(`第 ${page.page} 页标题`))).toBe(true);
      }
    }

    expect(report.pageHealth).toEqual({
      totalVisiblePages: 21,
      completePages: 20,
      normalBlankPages: 0,
      partialPages: [11],
      usablePartialPages: [],
      unusablePartialPages: [11],
      failedPages: [11],
      failedCount: 1,
      failureRate: 1 / 21,
      hasPartialPages: true,
    });
    expect(report.userHints).toContain('1 页解析不完整');
  });

  it('§9.4 口径区分：正常空白页计成功，有有效正文的 partial 页单列不进失败分子', () => {
    const base = buildPptx({
      title: '混合页健康测试',
      order: [1, 2, 3, 4],
      slides: [
        { fileIndex: 1, shapes: [shapes.title(2, '完整页')] },
        { fileIndex: 2, shapes: [] }, // 正常空白页
        { fileIndex: 3, shapes: [shapes.title(2, '备注损坏但正文完整')], notes: '原备注' },
        { fileIndex: 4, shapes: [shapes.title(2, '将被破坏的整页')] },
      ],
    });
    const bytes = tamperZip(base, (entries) => {
      // 第 3 页仅备注 XML 损坏，幻灯片正文完整 → usable partial
      expect(entries['ppt/notesSlides/notesSlide3.xml']).toBeDefined();
      entries['ppt/notesSlides/notesSlide3.xml'] = strToU8('<p:notes><broken');
      // 第 4 页缺少 p:spTree → unusable partial（进失败分子）
      expect(entries['ppt/slides/slide4.xml']).toBeDefined();
      entries['ppt/slides/slide4.xml'] = strToU8(
        '<?xml version="1.0" encoding="UTF-8"?><p:sld><p:cSld/></p:sld>',
      );
    });

    const parsed = parsePptx(bytes, { docId: 'health-mix' });
    const summary = summarizePageHealth(parsed.pages);

    expect(summary.totalVisiblePages).toBe(4);
    expect(summary.completePages).toBe(2); // 第 1 页 + 第 2 页正常空白
    expect(summary.normalBlankPages).toBe(1);
    expect(summary.partialPages).toEqual([3, 4]);
    expect(summary.usablePartialPages).toEqual([3]);
    expect(summary.unusablePartialPages).toEqual([4]);
    expect(summary.failedPages).toEqual([4]);
    expect(summary.failedCount).toBe(1);
    expect(summary.failureRate).toBeCloseTo(0.25, 6);
  });

  it('带演讲者备注的 21 页 PPTX 中第 11 页 slide11.xml 畸形：备注不得掩盖失败页统计', () => {
    const order = Array.from({ length: 21 }, (_, i) => i + 1);
    const slides: SlideSpec[] = order.map((i) => ({
      fileIndex: i,
      shapes: [shapes.title(2, `标题 ${i}`), shapes.body(3, [`第 ${i} 页正文`])],
      notes: `第 ${i} 页口述备注`,
    }));
    const bytes = tamperZip(buildPptx({ title: '21 页带备注课件', order, slides }), (entries) => {
      expect(entries['ppt/slides/slide11.xml']).toBeDefined();
      entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
    });

    const parsed = parsePptx(bytes, { docId: 'notes-21-bad11' });
    const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
    const p11 = parsed.pages[10];

    expect(p11?.page).toBe(11);
    expect(p11?.hasTextLayer).toBe(false);
    expect(p11?.blocks.filter((b) => b.kind !== 'note')).toEqual([]);
    expect(p11?.blocks.some((b) => b.kind === 'note')).toBe(true);
    expect(p11?.diagnostics?.some((d) => d.code === 'partial')).toBe(true);
    expect(report.pageHealth).toEqual({
      totalVisiblePages: 21,
      completePages: 20,
      normalBlankPages: 0,
      partialPages: [11],
      usablePartialPages: [],
      unusablePartialPages: [11],
      failedPages: [11],
      failedCount: 1,
      failureRate: 1 / 21,
      hasPartialPages: true,
    });
    expect(report.userHints).toContain('1 页解析不完整');
  });

  it('正常无形状但有非空演讲者备注的完整页计入完整页且不误算为空白页', () => {
    const bytes = buildPptx({
      title: '仅备注完整页',
      order: [1, 2],
      slides: [
        { fileIndex: 1, shapes: [], notes: '本页仅口述说明' },
        { fileIndex: 2, shapes: [] },
      ],
    });
    const parsed = parsePptx(bytes, { docId: 'note-only-healthy' });
    const summary = summarizePageHealth(parsed.pages);

    expect(summary.totalVisiblePages).toBe(2);
    expect(summary.completePages).toBe(2);
    expect(summary.normalBlankPages).toBe(1);
    expect(summary.failedCount).toBe(0);
  });
});

describe('PARSE-09 AC3 —— 区分不可恢复输入错误与可恢复告警', () => {
  it('坏包、空 ZIP、无 rels、损坏 presentation.xml 均抛出稳定可映射的不可恢复错误', () => {
    const emptyZip = zipSync({});
    const nonPptxZip = zipSync({ 'readme.txt': strToU8('plain zip') });
    const noRelsZip = tamperZip(makeDeck(1), (entries) => {
      delete entries['ppt/_rels/presentation.xml.rels'];
    });
    const brokenPresentation = tamperZip(makeDeck(1), (entries) => {
      entries['ppt/presentation.xml'] = strToU8('<p:presentation><broken');
    });

    const cases: readonly { label: string; bytes: Uint8Array; reason: string }[] = [
      { label: '空 ZIP', bytes: emptyZip, reason: 'not_a_pptx' },
      { label: '非 PPTX ZIP', bytes: nonPptxZip, reason: 'not_a_pptx' },
      { label: '无 presentation.xml.rels', bytes: noRelsZip, reason: 'missing_relationships' },
      { label: '损坏 presentation.xml', bytes: brokenPresentation, reason: 'corrupt_structure' },
    ];

    for (const item of cases) {
      let caught: unknown;
      try {
        parsePptx(item.bytes, { docId: item.label });
      } catch (err) {
        caught = err;
      }

      expect(isUnrecoverableParseError(caught), item.label).toBe(true);
      const api = mapParseErrorToApi(caught);
      expect(api, item.label).not.toBeNull();
      expect(api?.httpStatus, item.label).toBe(415);
      expect(api?.reason, item.label).toBe(item.reason);
      expect(api?.body.error.code, item.label).toBe('UNSUPPORTED_FORMAT');
      expect(api?.body.error.retryable, item.label).toBe(false);
    }

    // PDF 不可恢复错误映射为 422 PARSE_FAILED
    const pdfErr = new DocParseError('invalid_pdf', 'PDF 文件头损坏');
    expect(isUnrecoverableParseError(pdfErr)).toBe(true);
    const pdfApi = mapParseErrorToApi(pdfErr);
    expect(pdfApi?.httpStatus).toBe(422);
    expect(pdfApi?.body.error.code).toBe('PARSE_FAILED');
    expect(pdfApi?.body.error.retryable).toBe(false);

    // 未知内部异常不伪装为 415 输入格式错误
    const unknownErr = new TypeError('unexpected runtime error');
    expect(isUnrecoverableParseError(unknownErr)).toBe(false);
    expect(mapParseErrorToApi(unknownErr)).toBeNull();
  });

  it('单页 slideN.xml.rels XML 损坏时不中断整份解析，记为 usable partial 并保留文本块', () => {
    const bytes = tamperZip(makeDeck(2), (entries) => {
      expect(entries['ppt/slides/_rels/slide1.xml.rels']).toBeDefined();
      entries['ppt/slides/_rels/slide1.xml.rels'] = strToU8('<Relationships><broken');
    });

    const parsed = parsePptx(bytes, { docId: 'bad-slide-rels' });
    const summary = summarizePageHealth(parsed.pages);

    expect(parsed.pages).toHaveLength(2);
    expect(parsed.pages[0]?.blocks.some((b) => b.text.includes('第 1 页标题'))).toBe(true);
    expect(parsed.pages[0]?.diagnostics?.some((d) => d.code === 'partial')).toBe(true);
    expect(parsed.pages[1]?.diagnostics).toBeUndefined();
    expect(summary.partialPages).toEqual([1]);
    expect(summary.usablePartialPages).toEqual([1]);
    expect(summary.failedCount).toBe(0);
  });

  it('局部坏页返回可恢复结果而非抛错，扫描 PDF 降级同样区分可恢复告警与失败页', async () => {
    // 1. 局部坏页不抛错
    const partialBytes = tamperZip(makeDeck(2), (entries) => {
      entries['ppt/slides/slide1.xml'] = strToU8('<p:sld><broken');
    });
    const parsed = parsePptx(partialBytes, { docId: 'rec-pptx' });
    const pptxReport = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
    expect(pptxReport.status).toBe('degraded');
    expect(pptxReport.degradations.every((d) => d.recoverable)).toBe(true);
    expect(pptxReport.pageHealth.partialPages).toEqual([1]);
    expect(pptxReport.pages[1]?.blocks.length).toBeGreaterThan(0);

    // 2. PDF 扫描页与单页提取失败
    const adapter: PdfAdapter = {
      async open() {
        return {
          pages: [
            { page: 1, width: 612, height: 792 },
            { page: 2, width: 612, height: 792 },
          ],
          async getTextFragments(page) {
            if (page === 1) return []; // 扫描页无文本层
            return { status: 'failed', message: '流解码失败' }; // 局部坏页
          },
          async close() {},
        };
      },
    };
    const pdfPages = await parsePdf({ bytes: new Uint8Array(), docId: 'scan-and-bad', adapter });
    const pdfReport = evaluatePdfDegradation(pdfPages);
    expect(pdfReport.status).toBe('degraded');
    expect(pdfReport.hasRenderedPdf).toBe(true);
    expect(pdfReport.canHighlightBBox).toBe(false);
    expect(pdfReport.evidenceMode).toBe('page_only');
    expect(pdfReport.pageHealth.totalVisiblePages).toBe(2);
    expect(pdfReport.pageHealth.partialPages).toEqual([2]);
    expect(pdfReport.pageHealth.failedPages).toEqual([2]);
    expect(pdfReport.userHints).toContain(PARSE_USER_HINTS.scanPdfPageOnly);
  });

  it('parsePdf 遇到损坏 PDF 打开失败时包装为不可恢复 DocParseError(invalid_pdf) 并映射 422 PARSE_FAILED', async () => {
    const brokenPdfAdapter: PdfAdapter = {
      async open() {
        throw new Error('Invalid PDF structure');
      },
    };

    let caught: unknown;
    try {
      await parsePdf({
        bytes: Uint8Array.from([0x00, 0x01, 0x02]),
        docId: 'corrupt-pdf',
        adapter: brokenPdfAdapter,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DocParseError);
    expect(isUnrecoverableParseError(caught)).toBe(true);
    const api = mapParseErrorToApi(caught);
    expect(api?.httpStatus).toBe(422);
    expect(api?.reason).toBe('invalid_pdf');
    expect(api?.body.error.code).toBe('PARSE_FAILED');
    expect(api?.body.error.retryable).toBe(false);
  });

  it('混合 PDF（第 1 页有文本 bbox、第 2 页无文本扫描页无 bbox）仍提示整页定位', async () => {
    const mixedPdfAdapter: PdfAdapter = {
      async open() {
        return {
          pages: [
            { page: 1, width: 612, height: 792 },
            { page: 2, width: 612, height: 792 },
          ],
          async getTextFragments(page) {
            if (page === 1) {
              return [{ text: '正常文本页', bbox: { x0: 40, y0: 40, x1: 200, y1: 60 }, fontSizePt: 14 }];
            }
            return [];
          },
          async close() {},
        };
      },
    };
    const pages = await parsePdf({ bytes: new Uint8Array(), docId: 'mixed-pdf', adapter: mixedPdfAdapter });
    const report = evaluatePdfDegradation(pages);

    expect(report.status).toBe('degraded');
    expect(report.canHighlightBBox).toBe(true);
    expect(report.userHints).toContain(PARSE_USER_HINTS.scanPdfPageOnly);
  });
});
