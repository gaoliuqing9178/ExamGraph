/**
 * PARSE-10 AC1 —— §5.3 四条 VLM 触发条件，各有正反用例（共 8 条）。
 *
 * 每个用例只让一条规则可能命中：其余三条的输入都被刻意排除，
 * 因此断言的是「哪一条规则命中」而不是「有没有命中」。
 */
import { describe, expect, it } from 'vitest';

import type { DocBlock, DocPage } from '@examgraph/schema';

import { evaluateTrigger } from '../vlm.js';

function textBlock(id: string, text: string, role: 'title' | 'body'): DocBlock {
  return { id, kind: 'text', text, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role };
}

/** 边长 sqrt(area) 的正方形 bbox，面积恰为 area */
function imageBlock(id: string, area: number): DocBlock {
  const side = Math.sqrt(area);
  return { id, kind: 'image', text: '', bbox: { x0: 0, y0: 0, x1: side, y1: side }, order: 1 };
}

function pageOf(pageNo: number, blocks: DocBlock[]): DocPage {
  return {
    docId: 'd1',
    page: pageNo,
    kind: 'pptx',
    width: 960,
    height: 540,
    hasTextLayer: true,
    blocks,
  };
}

const body = (chars: number, id = 'sp2'): DocBlock => textBlock(id, '字'.repeat(chars), 'body');

describe('PARSE-10 AC1 —— VLM 触发条件', () => {
  it('① 正：textOnPage < 80 且 imageArea > 0.25 时命中规则 1', () => {
    const page = pageOf(5, [body(40), imageBlock('sp3', 0.3)]);

    expect(evaluateTrigger(page, page.blocks[1] as DocBlock)).toBe(1);
  });

  it('① 反：imageArea 恰为 0.25（不大于）时不命中', () => {
    const page = pageOf(5, [body(40), imageBlock('sp3', 0.25)]);

    expect(evaluateTrigger(page, page.blocks[1] as DocBlock)).toBeUndefined();
  });

  it('② 正：标题所在页且 imageArea > 0.15 时命中规则 2', () => {
    const page = pageOf(5, [
      textBlock('sp2', '标题', 'title'),
      body(100, 'sp3'),
      imageBlock('sp4', 0.16),
    ]);

    expect(evaluateTrigger(page, page.blocks[2] as DocBlock)).toBe(2);
  });

  it('② 反：同面积但本页没有 title 块时不命中', () => {
    const page = pageOf(5, [body(103, 'sp2'), imageBlock('sp4', 0.16)]);

    expect(evaluateTrigger(page, page.blocks[1] as DocBlock)).toBeUndefined();
  });

  it('③ 正：正文块平均 < 6 字时命中规则 3', () => {
    const blocks: DocBlock[] = Array.from({ length: 20 }, (_, i) => body(4, `sp${i + 2}`));
    const page = pageOf(5, [...blocks, imageBlock('sp99', 0.1)]);

    // 20 × 4 字 = 80 字，textOnPage 不小于 80，规则 ① 被排除
    expect(evaluateTrigger(page, page.blocks[20] as DocBlock)).toBe(3);
  });

  it('③ 反：正文块平均恰为 6 字（不小于）时不命中', () => {
    const blocks: DocBlock[] = Array.from({ length: 20 }, (_, i) => body(6, `sp${i + 2}`));
    const page = pageOf(5, [...blocks, imageBlock('sp99', 0.1)]);

    expect(evaluateTrigger(page, page.blocks[20] as DocBlock)).toBeUndefined();
  });

  it('④ 正：前 3 页命中规则 4', () => {
    const page = pageOf(3, [body(200), imageBlock('sp3', 0.05)]);

    expect(evaluateTrigger(page, page.blocks[1] as DocBlock)).toBe(4);
  });

  it('④ 反：第 4 页起不命中', () => {
    const page = pageOf(4, [body(200), imageBlock('sp3', 0.05)]);

    expect(evaluateTrigger(page, page.blocks[1] as DocBlock)).toBeUndefined();
  });
});
