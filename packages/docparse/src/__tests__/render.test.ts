/**
 * PARSE-08 —— PPTX → PDF 渲染契约的纯函数侧守卫。
 *
 * 覆盖：存储键、D2-6 可见页 → 渲染页映射、PARSE-07 失配写回、
 * 转换失败的诊断码（AC4：原文仍可交给后续阶段，渲染只产出诊断）。
 */
import { describe, expect, it, vi } from 'vitest';

import {
  RENDER_TIMEOUT_MS,
  RenderChannelError,
  markDocLayoutMismatch,
  needsPptxRender,
  pageBitmapKey,
  renderPdfKey,
  renderPptx,
  resolveRenderPageMap,
  toRenderedPage,
} from '../render.js';
import type { PptxRenderChannel, PptxRenderOutput, PptxRenderRequest } from '../render.js';
import type { SlideOrder } from '../pptx/order.js';
import { buildPptx, shapes } from '../testing/pptx-builder.js';

/** 16:9 默认页：12192000×6858000 EMU = 960×540 pt */
const SLIDE_PT = { width: 960, height: 540 };
const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);

function deckWithHiddenSlide(): Uint8Array {
  return buildPptx({
    order: [1, 2, 3],
    slides: [
      { fileIndex: 1, shapes: [shapes.title(2, '第一页')] },
      { fileIndex: 2, shapes: [shapes.title(2, '隐藏页')], hidden: true },
      { fileIndex: 3, shapes: [shapes.title(2, '第三页')] },
    ],
  });
}

function deckWithoutHiddenSlide(): Uint8Array {
  return buildPptx({
    order: [1, 2],
    slides: [
      { fileIndex: 1, shapes: [shapes.title(2, '第一页')] },
      { fileIndex: 2, shapes: [shapes.title(2, '第二页')] },
    ],
  });
}

function fakeChannel(
  output: Partial<PptxRenderOutput> = {},
  onRequest?: (request: PptxRenderRequest) => void,
): PptxRenderChannel {
  return {
    convert: vi.fn(async (request: PptxRenderRequest): Promise<PptxRenderOutput> => {
      onRequest?.(request);
      return {
        pdf: output.pdf ?? PDF_BYTES,
        pageCount: output.pageCount ?? 2,
        pageSize: output.pageSize ?? SLIDE_PT,
      };
    }),
  };
}

describe('PARSE-08 存储键', () => {
  it('PDF 与页位图键符合 {courseId}/render/{docId}.pdf 与 {courseId}/page/{docId}/{n}.webp', () => {
    expect(renderPdfKey('course-1', 'doc-1')).toBe('course-1/render/doc-1.pdf');
    expect(pageBitmapKey('course-1', 'doc-1', 3)).toBe('course-1/page/doc-1/3.webp');
  });

  it('拒绝会逃出前缀的 id 与非法页号', () => {
    expect(() => renderPdfKey('course/1', 'doc-1')).toThrow(RangeError);
    expect(() => renderPdfKey('course-1', '../doc')).toThrow(RangeError);
    expect(() => renderPdfKey('', 'doc-1')).toThrow(RangeError);
    expect(() => pageBitmapKey('course-1', 'doc-1', 0)).toThrow(RangeError);
    expect(() => pageBitmapKey('course-1', 'doc-1', 1.5)).toThrow(RangeError);
  });
});

describe('PARSE-08 D2-6 可见页 → 渲染页映射', () => {
  it('渲染页数等于可见页数时为恒等映射', () => {
    const map = resolveRenderPageMap({ slides: [{ position: 1 }, { position: 2 }] }, 2);

    expect(map).toEqual({ kind: 'identity', visiblePages: 2, pdfPages: 2 });
    expect(toRenderedPage(map, 1)).toBe(1);
    expect(toRenderedPage(map, 2)).toBe(2);
    expect(toRenderedPage(map, 3)).toBeNull();
  });

  it('渲染页数与可见页数不一致时判为 unknown，不得猜映射', () => {
    const map = resolveRenderPageMap({ slides: [{ position: 1 }, { position: 2 }] }, 3);

    expect(map.kind).toBe('unknown');
    expect(toRenderedPage(map, 1)).toBeNull();
  });
});

describe('PARSE-08 渲染成功路径', () => {
  it('等比 PDF 不置失配，映射恒等，无诊断', async () => {
    const result = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pageCount: 2, pageSize: { width: 1280, height: 720 } }),
    });

    expect(result.status).toBe('ok');
    expect(result.pdf).toBe(PDF_BYTES);
    expect(result.pageCount).toBe(2);
    expect(result.layoutMismatch).toBe(false);
    expect(result.mismatch?.relativeDeviation).toBe(0);
    expect(result.pageMap).toEqual({ kind: 'identity', visiblePages: 2, pdfPages: 2 });
    expect(result.diagnostics).toEqual([]);
    expect(result.error).toBeUndefined();
  });

  it('非等比 PDF 置失配并产出 ratio_mismatch 诊断', async () => {
    const result = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pageCount: 2, pageSize: { width: 960, height: 600 } }),
    });

    expect(result.status).toBe('ok');
    expect(result.layoutMismatch).toBe(true);
    expect(result.mismatch?.relativeDeviation).toBeGreaterThan(0.01);
    expect(result.diagnostics).toEqual([
      { code: 'ratio_mismatch', message: expect.stringContaining('长宽比') },
    ]);
  });

  it('隐藏页不导出时映射恒等；被导出时判 unknown 并告警', async () => {
    const bytes = deckWithHiddenSlide();

    const excluded = await renderPptx({ bytes, channel: fakeChannel({ pageCount: 2 }) });
    expect(excluded.pageMap).toEqual({ kind: 'identity', visiblePages: 2, pdfPages: 2 });
    expect(excluded.warnings).toEqual([]);

    const exported = await renderPptx({ bytes, channel: fakeChannel({ pageCount: 3 }) });
    expect(exported.pageMap.kind).toBe('unknown');
    expect(exported.warnings).toHaveLength(1);
    expect(exported.warnings[0]).toContain('3');
  });

  it('默认超时为 90 s，自定义超时透传给通道', async () => {
    expect(RENDER_TIMEOUT_MS).toBe(90_000);

    const seen: PptxRenderRequest[] = [];
    await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({}, (request) => seen.push(request)),
    });
    await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({}, (request) => seen.push(request)),
      timeoutMs: 1_234,
    });

    expect(seen[0]?.timeoutMs).toBe(90_000);
    expect(seen[1]?.timeoutMs).toBe(1_234);
  });

  it('优先使用调用方传入的页序，不重复解包', async () => {
    const order: SlideOrder = {
      slideWidthEmu: 12_192_000,
      slideHeightEmu: 6_858_000,
      aspectRatio: 12_192_000 / 6_858_000,
      slides: [1, 2, 3].map((position) => ({
        path: `ppt/slides/slide${position}.xml`,
        relId: `rId${position + 1}`,
        slideId: String(255 + position),
        position,
      })),
      hiddenSlides: [],
      totalSlides: 3,
      declaredSlideCount: 3,
      slideCountMismatch: false,
    };

    const result = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pageCount: 3 }),
      order,
    });

    expect(result.pageMap).toEqual({ kind: 'identity', visiblePages: 3, pdfPages: 3 });
  });
});

describe('PARSE-08 转换失败可诊断（AC4）', () => {
  it('通道超时：失败但保留可见页信息，产出 render_failed 诊断', async () => {
    const channel: PptxRenderChannel = {
      convert: vi.fn(async () => {
        throw new RenderChannelError('timeout', '转换超过 90 s 已终止');
      }),
    };

    const result = await renderPptx({ bytes: deckWithoutHiddenSlide(), channel });

    expect(result.status).toBe('failed');
    expect(result.pdf).toBeUndefined();
    expect(result.layoutMismatch).toBe(false);
    expect(result.error).toEqual({ code: 'timeout', message: '转换超过 90 s 已终止' });
    expect(result.diagnostics).toEqual([
      { code: 'render_failed', message: '转换超过 90 s 已终止' },
    ]);
    expect(result.pageMap).toEqual({ kind: 'unknown', visiblePages: 2, pdfPages: 0, reason: expect.any(String) });
  });

  it('容器不可用与未知异常各自有稳定原因码', async () => {
    const unavailable: PptxRenderChannel = {
      convert: vi.fn(async () => {
        throw new RenderChannelError('container_unavailable', 'docker 守护进程不可用');
      }),
    };
    const broken: PptxRenderChannel = {
      convert: vi.fn(async () => {
        throw new Error('soffice 退出码 1');
      }),
    };

    const a = await renderPptx({ bytes: deckWithoutHiddenSlide(), channel: unavailable });
    const b = await renderPptx({ bytes: deckWithoutHiddenSlide(), channel: broken });

    expect(a.error?.code).toBe('container_unavailable');
    expect(b.error?.code).toBe('conversion_failed');
    expect(b.error?.message).toContain('soffice 退出码 1');
  });

  it('空产物、非 PDF 头与非法页尺寸都判失败', async () => {
    const empty = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pdf: new Uint8Array() }),
    });
    const notPdf = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pdf: new Uint8Array([0x50, 0x4b, 0x03, 0x04]) }),
    });
    const zeroPages = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pageCount: 0 }),
    });
    const badSize = await renderPptx({
      bytes: deckWithoutHiddenSlide(),
      channel: fakeChannel({ pageSize: { width: 0, height: 540 } }),
    });

    expect(empty.error?.code).toBe('empty_output');
    expect(notPdf.error?.code).toBe('empty_output');
    expect(zeroPages.error?.code).toBe('empty_output');
    expect(badSize.error?.code).toBe('invalid_page_size');
    for (const result of [empty, notPdf, zeroPages, badSize]) {
      expect(result.status).toBe('failed');
      expect(result.pdf).toBeUndefined();
      expect(result.diagnostics[0]?.code).toBe('render_failed');
    }
  });

  it('非 PPTX 输入不调用通道，直接判 invalid_input', async () => {
    const convert = vi.fn(async () => {
      throw new Error('不应被调用');
    });

    const result = await renderPptx({
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]),
      channel: { convert },
    });

    expect(convert).not.toHaveBeenCalled();
    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('invalid_input');
  });
});

describe('PARSE-08 写回 CourseGraph.docs[].layoutMismatch', () => {
  interface DocMetaLike {
    docId: string;
    name: string;
    kind: 'pptx' | 'pdf' | 'image';
    pages: number;
    sha256: string;
    layoutMismatch: boolean;
  }

  const docs: DocMetaLike[] = [
    {
      docId: 'doc-1',
      name: '课件一',
      kind: 'pptx',
      pages: 2,
      sha256: 'a'.repeat(64),
      layoutMismatch: false,
    },
    {
      docId: 'doc-2',
      name: '课件二',
      kind: 'pdf',
      pages: 6,
      sha256: 'b'.repeat(64),
      layoutMismatch: false,
    },
  ];

  it('只改目标文档，其余原样返回', () => {
    const next = markDocLayoutMismatch(docs, 'doc-1', true);

    expect(next[0]?.layoutMismatch).toBe(true);
    expect(next[1]).toEqual(docs[1]);
    expect(docs[0]?.layoutMismatch).toBe(false);
  });

  it('未知 docId 抛错，不静默丢弃', () => {
    expect(() => markDocLayoutMismatch(docs, 'doc-9', true)).toThrow(RangeError);
  });
});

describe('PARSE-08 原生 PDF 旁路', () => {
  it('只有 pptx 需要转换', () => {
    expect(needsPptxRender('pptx')).toBe(true);
    expect(needsPptxRender('pdf')).toBe(false);
    expect(needsPptxRender('image')).toBe(false);
  });
});
