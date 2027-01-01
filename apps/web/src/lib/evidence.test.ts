import type { DocPage } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import type { DocumentPdfInfo } from '../api/client.js';
import {
  computeHighlightRects,
  mapVisibleToRenderedPage,
  resolveEvidenceViewMode,
  transformNormalizedBBox,
} from './evidence.js';

function makePage(overrides: Partial<DocPage> = {}): DocPage {
  return {
    docId: 'd_1',
    page: 2,
    kind: 'pptx',
    width: 720,
    height: 405,
    hasTextLayer: true,
    blocks: [
      { id: 'sp1', kind: 'text', role: 'title', order: 0, text: '标题', bbox: { x0: 0.1, y0: 0.1, x1: 0.5, y1: 0.2 } },
      { id: 'sp2', kind: 'text', role: 'body', order: 1, text: '重复词', bbox: { x0: 0.1, y0: 0.3, x1: 0.3, y1: 0.4 } },
      { id: 'sp3', kind: 'text', role: 'body', order: 2, text: '重复词', bbox: { x0: 0.6, y0: 0.7, x1: 0.9, y1: 0.85 } },
      { id: 'note-1', kind: 'note', role: 'note', order: -1, text: '这是老师演讲备注，不可画框' },
      {
        id: 'note-with-legacy-bbox',
        kind: 'note',
        role: 'note',
        order: -1,
        text: '旧数据残留 bbox 的备注，也不可画框',
        bbox: { x0: 0.2, y0: 0.2, x1: 0.5, y1: 0.4 },
      },
    ],
    ...overrides,
  };
}

function makePdfInfo(overrides: Partial<DocumentPdfInfo> = {}): DocumentPdfInfo {
  return {
    docId: 'd_1',
    kind: 'pptx',
    pages: 5,
    pdfUrl: '/api/v1/files/tok',
    hasBitmaps: false,
    layoutMismatch: false,
    scanned: false,
    diagnostics: [],
    pageMap: { kind: 'identity', visiblePages: 5, pdfPages: 5 },
    ...overrides,
  };
}

describe('WEB-15 evidence 纯函数几何与降级判定', () => {
  it('按 block ID 精确生成叠加框，支持不相邻块与重复词并排除 note/无 bbox 块', () => {
    const page = makePage();
    const result = computeHighlightRects(
      page,
      ['sp2', 'sp3', 'sp3', 'note-1', 'note-with-legacy-bbox', 'missing'],
      1000,
      500,
      0,
    );
    expect(result.rects).toHaveLength(2);
    expect(result.rects.map((r) => r.blockId)).toEqual(['sp2', 'sp3']);
    expect(result.rects[0]).toMatchObject({ x: 100, y: 150, width: 200, height: 50 });
    expect(result.rects[1]).toMatchObject({ x: 600, y: 350, width: 300, height: 75 });
    expect(result.noteBlocks.map((b) => b.id)).toEqual(['note-1', 'note-with-legacy-bbox']);
    expect(result.unboxedBlockIds).toEqual(['missing']);
  });

  it('将越界 bbox clamp 到 [0,1]，并正确支持 0/90/180/270 顺时针旋转', () => {
    const clamped = transformNormalizedBBox({ x0: -0.2, y0: 0.1, x1: 1.4, y1: 0.5 }, 1000, 500, 0);
    expect(clamped).toEqual({ x: 0, y: 50, width: 1000, height: 200 });

    const r90 = transformNormalizedBBox({ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.6 }, 500, 1000, 90);
    expect(r90.x).toBeCloseTo((1 - 0.6) * 500);
    expect(r90.y).toBeCloseTo(0.1 * 1000);
    expect(r90.width).toBeCloseTo(0.4 * 500);
    expect(r90.height).toBeCloseTo(0.2 * 1000);

    const r180 = transformNormalizedBBox({ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.6 }, 1000, 500, 180);
    expect(r180.x).toBeCloseTo(0.7 * 1000);
    expect(r180.y).toBeCloseTo(0.4 * 500);
    expect(r180.width).toBeCloseTo(0.2 * 1000);
    expect(r180.height).toBeCloseTo(0.4 * 500);

    const r270 = transformNormalizedBBox({ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.6 }, 500, 1000, 270);
    expect(r270.x).toBeCloseTo(0.2 * 500);
    expect(r270.y).toBeCloseTo(0.7 * 1000);
    expect(r270.width).toBeCloseTo(0.4 * 500);
    expect(r270.height).toBeCloseTo(0.2 * 1000);
  });

  it('区分 bbox / ratio_mismatch / scanned / no_pdf 四种展示模式', () => {
    const normalPage = makePage();
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo(), docPage: normalPage, pdfLoadFailed: false })).toBe('bbox');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo({ pdfUrl: null }), docPage: normalPage, pdfLoadFailed: false })).toBe('no_pdf');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo({ pageMap: { kind: 'unknown', visiblePages: 5, pdfPages: 6, reason: 'mismatch' } }), docPage: normalPage, pdfLoadFailed: false })).toBe('no_pdf');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo(), docPage: normalPage, pdfLoadFailed: true })).toBe('no_pdf');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo({ layoutMismatch: true }), docPage: normalPage, pdfLoadFailed: false })).toBe('ratio_mismatch');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo(), docPage: makePage({ diagnostics: [{ code: 'ratio_mismatch' }] }), pdfLoadFailed: false })).toBe('ratio_mismatch');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo({ scanned: true }), docPage: normalPage, pdfLoadFailed: false })).toBe('scanned');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo(), docPage: makePage({ hasTextLayer: false }), pdfLoadFailed: false })).toBe('scanned');
    expect(resolveEvidenceViewMode({ pdfInfo: makePdfInfo(), docPage: makePage({ diagnostics: [{ code: 'ocr_degraded' }] }), pdfLoadFailed: false })).toBe('scanned');
  });

  it('D2-6 mapVisibleToRenderedPage 仅在 identity 且页号合法时返回渲染页号', () => {
    expect(mapVisibleToRenderedPage({ kind: 'identity', visiblePages: 5, pdfPages: 5 }, 1)).toBe(1);
    expect(mapVisibleToRenderedPage({ kind: 'identity', visiblePages: 5, pdfPages: 5 }, 5)).toBe(5);
    expect(mapVisibleToRenderedPage({ kind: 'identity', visiblePages: 5, pdfPages: 5 }, 0)).toBeNull();
    expect(mapVisibleToRenderedPage({ kind: 'identity', visiblePages: 5, pdfPages: 5 }, 6)).toBeNull();
    expect(mapVisibleToRenderedPage({ kind: 'unknown', visiblePages: 5, pdfPages: 6, reason: 'diff' }, 1)).toBeNull();
  });
});
