/**
 * PARSE-10 AC2 / AC4 —— 120 次上限的优先级筛选、候选不足与无候选、失败降级。
 *
 * 期望集合由测试自己按「页序 × 面积降序、并列 blockId 升序」独立算出，
 * 不复用被测的 selectCaptionCandidates。
 */
import { describe, expect, it } from 'vitest';

import { DocPageSchema } from '@examgraph/schema';
import type { DocBlock, DocPage } from '@examgraph/schema';

import { VLM_CALL_LIMIT, captionImages, selectCaptionCandidates } from '../vlm.js';
import type { CaptionCandidate, ImageCaptionAdapter, ImageCaptionRequest } from '../vlm.js';

function textBlock(id: string, text: string, role: 'title' | 'body'): DocBlock {
  return { id, kind: 'text', text, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role };
}

function imageBlock(id: string, area: number): DocBlock {
  const side = Math.sqrt(area);
  return { id, kind: 'image', text: '', bbox: { x0: 0, y0: 0, x1: side, y1: side }, order: 1 };
}

function pageOf(pageNo: number, blocks: DocBlock[], hasTextLayer = true, docId = 'd1'): DocPage {
  return {
    docId,
    page: pageNo,
    kind: 'pptx',
    width: 960,
    height: 540,
    hasTextLayer,
    blocks,
  };
}

function recordingAdapter(): { adapter: ImageCaptionAdapter; calls: ImageCaptionRequest[] } {
  const calls: ImageCaptionRequest[] = [];
  return {
    calls,
    adapter: {
      caption: async (request) => {
        calls.push(request);
        return {
          caption: `图注 ${request.blockId}`,
          keyTerms: ['术语一', '术语二'],
          type: 'diagram',
        };
      },
    },
  };
}

describe('PARSE-10 AC2 —— 单课 120 次上限与优先级筛选', () => {
  it('200 张均满足触发条件的候选图只调用排名前 120 的那些', async () => {
    // 200 页、每页一张面积相同的图、无正文：全部命中规则 ①，页序 × 面积随页号严格递增
    const pages = Array.from({ length: 200 }, (_, i) =>
      pageOf(i + 1, [imageBlock(`img-p${i + 1}`, 0.3)], false),
    );
    const { adapter, calls } = recordingAdapter();

    const { pages: out, results, candidateCount } = await captionImages(pages, adapter);

    const expectedPages = Array.from({ length: VLM_CALL_LIMIT }, (_, i) => i + 81);
    expect(candidateCount).toBe(200);
    expect(calls).toHaveLength(VLM_CALL_LIMIT);
    expect(calls.map((c) => c.page)).toEqual(expectedPages);
    expect(results.map((r) => r.blockId)).toEqual(expectedPages.map((p) => `img-p${p}`));

    for (const page of out) {
      const block = page.blocks[0];
      if (page.page <= 80) expect(block?.caption, `p${page.page} 不应被图注`).toBeUndefined();
      else expect(block?.caption).toBe(`图注 img-p${page.page}`);
    }
  });

  it('候选不足上限时只调用合格候选，不触发的不调用', async () => {
    const pages = [
      pageOf(1, [imageBlock('sp2', 0.3)], false),
      pageOf(2, [imageBlock('sp2', 0.3)], false),
      // 第 3 页：正文充足、面积小、不是前 3 页以外的触发场景 → 只有规则 ④ 命中
      pageOf(3, [textBlock('sp2', '标题', 'title'), textBlock('sp3', '字'.repeat(200), 'body'), imageBlock('sp4', 0.05)]),
      // 第 4 页：正文充足且无标题，面积小 → 不触发
      pageOf(4, [textBlock('sp2', '字'.repeat(200), 'body'), imageBlock('sp3', 0.05)]),
    ];
    const { adapter, calls } = recordingAdapter();

    const { candidateCount, results } = await captionImages(pages, adapter);

    expect(candidateCount).toBe(3);
    expect(calls.map((c) => [c.page, c.blockId])).toEqual([
      [1, 'sp2'],
      [2, 'sp2'],
      [3, 'sp4'],
    ]);
    expect(results.every((r) => r.status === 'ok')).toBe(true);
  });

  it('没有候选时不调用 vision，页面原样返回', async () => {
    const pages = [pageOf(4, [textBlock('sp2', '字'.repeat(200), 'body'), imageBlock('sp3', 0.05)])];
    const { adapter, calls } = recordingAdapter();

    const { pages: out, results, candidateCount } = await captionImages(pages, adapter);

    expect(calls).toHaveLength(0);
    expect(results).toEqual([]);
    expect(candidateCount).toBe(0);
    expect(out).toEqual(pages);
  });

  it('页面没有正文块时按平均 0 字命中规则 ③（无 title、面积小、非前 3 页）', async () => {
    // 2026-12-10 负责人裁决：无正文块视为平均 0 字。纯图页面积 ≤0.25、无 title、页号 >3 时仍应成为候选
    const pages = [pageOf(7, [imageBlock('sp2', 0.14)], false)];
    const { adapter, calls } = recordingAdapter();

    const { candidateCount, results } = await captionImages(pages, adapter);

    expect(candidateCount).toBe(1);
    expect(calls.map((c) => [c.page, c.blockId])).toEqual([[7, 'sp2']]);
    expect(results.map((r) => r.status)).toEqual(['ok']);
  });

  it('多门课合并调用时按 docId 各自取前 120（每门课配额独立，不互相摊薄）', async () => {
    const pages = [
      ...Array.from({ length: 150 }, (_, i) =>
        pageOf(i + 1, [imageBlock(`img-a${i + 1}`, 0.3)], false, 'doc-a'),
      ),
      ...Array.from({ length: 150 }, (_, i) =>
        pageOf(i + 1, [imageBlock(`img-b${i + 1}`, 0.3)], false, 'doc-b'),
      ),
    ];
    const { adapter, calls } = recordingAdapter();

    const { candidateCount, results } = await captionImages(pages, adapter);

    // 面积相同 → page × area 随页号递增，每门课取页号 31..150
    const expectedPages = Array.from({ length: VLM_CALL_LIMIT }, (_, i) => i + 31);
    expect(candidateCount).toBe(300);
    expect(calls).toHaveLength(2 * VLM_CALL_LIMIT);
    expect(results).toHaveLength(2 * VLM_CALL_LIMIT);
    expect(
      calls
        .filter((c) => c.docId === 'doc-a')
        .map((c) => c.page)
        .sort((a, b) => a - b),
    ).toEqual(expectedPages);
    expect(
      calls
        .filter((c) => c.docId === 'doc-b')
        .map((c) => c.page)
        .sort((a, b) => a - b),
    ).toEqual(expectedPages);
  });

  it('并列时按 blockId 升序取前 limit 个', () => {
    const candidates: CaptionCandidate[] = [
      { docId: 'd1', page: 2, blockId: 'sp9', area: 0.5, rule: 1 },
      { docId: 'd1', page: 1, blockId: 'sp7', area: 1, rule: 1 },
      { docId: 'd1', page: 1, blockId: 'sp3', area: 1, rule: 1 },
    ];

    // 1 × 1 = 2 × 0.5 = 1，三者并列
    expect(selectCaptionCandidates(candidates, 2).map((c) => c.blockId)).toEqual(['sp3', 'sp7']);
  });

  it('页内出现重复 blockId 时仍严格守住单课 120 次上限（不超限）', async () => {
    const pages: DocPage[] = [
      // 第 1 页放 2 个同 id 同面积的图，排序键恰好卡在 120/121 边界
      pageOf(1, [imageBlock('dup-img', 0.3), imageBlock('dup-img', 0.3)], false),
      ...Array.from({ length: VLM_CALL_LIMIT - 1 }, (_, i) =>
        pageOf(i + 2, [imageBlock(`img-p${i + 2}`, 0.3)], false),
      ),
    ];
    const { adapter, calls } = recordingAdapter();

    const { pages: out, results, candidateCount } = await captionImages(pages, adapter);

    expect(candidateCount).toBe(VLM_CALL_LIMIT + 1);
    expect(calls).toHaveLength(VLM_CALL_LIMIT);
    expect(results).toHaveLength(VLM_CALL_LIMIT);
    const page1Captioned = (out[0]?.blocks ?? []).filter((b) => b.caption !== undefined);
    expect(page1Captioned).toHaveLength(1);
  });
});

describe('PARSE-10 AC4 —— 图注失败与降级', () => {
  const page = (): DocPage =>
    pageOf(1, [
      textBlock('sp2', '标题', 'title'),
      textBlock('sp3', '正文说明', 'body'),
      imageBlock('sp4', 0.4),
    ]);

  it('vision 抛错时保留 image 块、caption 省略、整页通过 schema 校验', async () => {
    const adapter: ImageCaptionAdapter = {
      caption: async () => {
        throw new Error('provider 503');
      },
    };

    const { pages: out, results } = await captionImages([page()], adapter);
    const blocks = out[0]?.blocks ?? [];
    const image = blocks.find((b) => b.id === 'sp4');

    expect(results.map((r) => [r.blockId, r.status])).toEqual([['sp4', 'failed']]);
    expect(image?.kind).toBe('image');
    expect(image?.caption).toBeUndefined();
    expect(image?.keyTerms).toBeUndefined();
    expect(image?.bbox).toBeDefined();
    expect(blocks.map((b) => b.id)).toEqual(['sp2', 'sp3', 'sp4']);
    expect(() => DocPageSchema.parse(out[0])).not.toThrow();
  });

  it('超时时同样降级，不伪造 caption', async () => {
    const adapter: ImageCaptionAdapter = { caption: () => new Promise<never>(() => {}) };

    const { pages: out, results } = await captionImages([page()], adapter, { timeoutMs: 20 });
    const image = out[0]?.blocks.find((b) => b.id === 'sp4');

    expect(results.map((r) => r.status)).toEqual(['timeout']);
    expect(image?.caption).toBeUndefined();
    expect(() => DocPageSchema.parse(out[0])).not.toThrow();
  });

  it('caption 为空视为失败，不写入任何字段', async () => {
    const adapter: ImageCaptionAdapter = {
      caption: async () => ({ caption: '   ', keyTerms: ['a', 'b'], type: 'diagram' }),
    };

    const { pages: out, results } = await captionImages([page()], adapter);
    const image = out[0]?.blocks.find((b) => b.id === 'sp4');

    expect(results.map((r) => r.status)).toEqual(['failed']);
    expect(image?.caption).toBeUndefined();
    expect(image?.keyTerms).toBeUndefined();
  });

  it('成功时写入 caption / keyTerms / latex，type 只进结果列表', async () => {
    const adapter: ImageCaptionAdapter = {
      caption: async () => ({
        caption: '细胞结构示意图',
        keyTerms: ['细胞膜', '线粒体'],
        type: 'anatomy',
        latex: 'E = mc^2',
      }),
    };

    const { pages: out, results } = await captionImages([page()], adapter);
    const image = out[0]?.blocks.find((b) => b.id === 'sp4');

    expect(image?.caption).toBe('细胞结构示意图');
    expect(image?.keyTerms).toEqual(['细胞膜', '线粒体']);
    expect(image?.latex).toBe('E = mc^2');
    expect(Object.keys(image ?? {})).not.toContain('type');
    expect(results[0]?.type).toBe('anatomy');
    expect(() => DocPageSchema.parse(out[0])).not.toThrow();
  });

  it('不提供 latex 时不写 latex 字段', async () => {
    const { adapter } = recordingAdapter();

    const { pages: out } = await captionImages([page()], adapter);
    const image = out[0]?.blocks.find((b) => b.id === 'sp4');

    expect(image?.caption).toBe('图注 sp4');
    expect(Object.keys(image ?? {})).not.toContain('latex');
  });
});
