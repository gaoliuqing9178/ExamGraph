/**
 * PARSE-07 AC1 —— EMU 坐标归一化到 0~1，并修正越界与翻转。
 */
import { describe, expect, it } from 'vitest';

import { parsePptx } from '../pptx/parse.js';
import { normalizeBBox } from '../pptx/normalize.js';
import { SLIDE_H_EMU, SLIDE_W_EMU, buildPptx, shapes } from '../testing/pptx-builder.js';
import type { PptxSpec, ShapeSpec } from '../testing/pptx-builder.js';
import { ALL_SPECS } from '../testing/fixtures.js';

function parse(spec: PptxSpec) {
  return parsePptx(buildPptx(spec), { docId: 'd1' });
}

function onePage(shapesList: ShapeSpec[]): PptxSpec {
  return { title: '归一化夹具', order: [1], slides: [{ fileIndex: 1, shapes: shapesList }] };
}

describe('PARSE-07 AC1 —— normalizeBBox', () => {
  it('整页 EMU 矩形归一化为 0~1', () => {
    expect(
      normalizeBBox(
        { x0: 0, y0: 0, x1: SLIDE_W_EMU, y1: SLIDE_H_EMU },
        { widthEmu: SLIDE_W_EMU, heightEmu: SLIDE_H_EMU },
      ),
    ).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 });
  });

  it('按页宽高分别归一化，保留小数精度', () => {
    expect(
      normalizeBBox(
        { x0: 200, y0: 100, x1: 400, y1: 300 },
        { widthEmu: 1000, heightEmu: 1000 },
      ),
    ).toEqual({ x0: 0.2, y0: 0.1, x1: 0.4, y1: 0.3 });
  });

  it('越界坐标 clamp 到 [0,1]', () => {
    expect(
      normalizeBBox(
        { x0: -100, y0: -50, x1: 1200, y1: 1500 },
        { widthEmu: 1000, heightEmu: 1000 },
      ),
    ).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 });
  });

  it('x0>x1 或 y0>y1 的翻转被修正', () => {
    expect(
      normalizeBBox(
        { x0: 400, y0: 300, x1: 200, y1: 100 },
        { widthEmu: 1000, heightEmu: 1000 },
      ),
    ).toEqual({ x0: 0.2, y0: 0.1, x1: 0.4, y1: 0.3 });
  });

  it('页尺寸非正数时拒绝', () => {
    expect(() =>
      normalizeBBox({ x0: 0, y0: 0, x1: 1, y1: 1 }, { widthEmu: 0, heightEmu: 1000 }),
    ).toThrow(RangeError);
    expect(() =>
      normalizeBBox({ x0: 0, y0: 0, x1: 1, y1: 1 }, { widthEmu: 1000, heightEmu: -1 }),
    ).toThrow(RangeError);
  });
});

describe('PARSE-07 AC1 —— 解析产物全样本断言', () => {
  it('所有合成夹具的可绘块 bbox 均在 [0,1] 且无翻转', () => {
    for (const { name, spec } of ALL_SPECS) {
      for (const page of parse(spec).pages) {
        for (const block of page.blocks) {
          if (block.kind === 'note') {
            expect(block.bbox, `${name} 备注不应有 bbox`).toBeUndefined();
            continue;
          }
          const bbox = block.bbox;
          expect(bbox, `${name} ${block.id} 缺少 bbox`).toBeDefined();
          if (bbox === undefined) continue;
          expect(bbox.x0, `${name} ${block.id} x0`).toBeGreaterThanOrEqual(0);
          expect(bbox.y0, `${name} ${block.id} y0`).toBeGreaterThanOrEqual(0);
          expect(bbox.x1, `${name} ${block.id} x1`).toBeLessThanOrEqual(1);
          expect(bbox.y1, `${name} ${block.id} y1`).toBeLessThanOrEqual(1);
          expect(bbox.x0, `${name} ${block.id} 左边界`).toBeLessThanOrEqual(bbox.x1);
          expect(bbox.y0, `${name} ${block.id} 上边界`).toBeLessThanOrEqual(bbox.y1);
        }
      }
    }
  });

  it('越出页面的形状经解析后被 clamp', () => {
    const page = parse(
      onePage([
        {
          ...shapes.textBox(2, '越界', -500000, 6900000),
          cx: 2000000,
          cy: 1000000,
        },
      ]),
    ).pages[0];
    const bbox = page?.blocks.find((block) => block.id === 'sp2')?.bbox;

    expect(bbox).toEqual({ x0: 0, y0: 1, x1: 1500000 / SLIDE_W_EMU, y1: 1 });
  });
});
