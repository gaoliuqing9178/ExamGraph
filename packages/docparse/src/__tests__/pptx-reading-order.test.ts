/**
 * PARSE-06 —— 阅读顺序推断（§3.2 五条规则）。
 *
 * 期望顺序全部由合成夹具的 EMU 坐标推导，不手抄解析器输出。
 * 坐标归一化后桶高恒为 1/12，因此桶号 = floor(y 中心 × 12)。
 */
import { describe, expect, it } from 'vitest';

import { parsePptx } from '../pptx/parse.js';
import { READING_BUCKET_COUNT } from '../pptx/reading-order.js';
import { buildPptx, shapes } from '../testing/pptx-builder.js';
import type { PptxSpec, ShapeSpec } from '../testing/pptx-builder.js';
import {
  ALL_SPECS,
  emptySlideSpec,
  mixedShapesSpec,
  minimalSpec,
  notesHeavySpec,
} from '../testing/fixtures.js';

function parse(spec: PptxSpec) {
  return parsePptx(buildPptx(spec), { docId: 'd1' });
}

function onePage(shapesList: ShapeSpec[]): PptxSpec {
  return { title: '阅读顺序夹具', order: [1], slides: [{ fileIndex: 1, shapes: shapesList }] };
}

/** 排除备注后按 order 升序返回块 id */
function readableIds(page: ReturnType<typeof parse>['pages'][number] | undefined): string[] {
  return [...(page?.blocks ?? [])]
    .filter((block) => block.kind !== 'note')
    .sort((a, b) => a.order - b.order)
    .map((block) => block.id);
}

function readableOrders(page: ReturnType<typeof parse>['pages'][number] | undefined): number[] {
  return [...(page?.blocks ?? [])]
    .filter((block) => block.kind !== 'note')
    .map((block) => block.order)
    .sort((a, b) => a - b);
}

describe('PARSE-06 AC1 —— 同高双栏与跨桶上下', () => {
  it('两行两列按视觉行从左到右、按桶从上到下', () => {
    const row1 = 500000;
    const row2 = 4000000;
    // 每行两个框：y 中心同桶；两行中心相差约 0.51 个页高，分属不同桶
    const page = parse(
      onePage([
        // 形状树顺序故意打乱：顺序必须来自几何
        shapes.textBox(4, '左下', 500000, row2),
        shapes.textBox(3, '右上', 6500000, row1),
        shapes.textBox(5, '右下', 6500000, row2),
        shapes.textBox(2, '左上', 500000, row1),
      ]),
    ).pages[0];

    expect(readableIds(page)).toEqual(['sp2', 'sp3', 'sp4', 'sp5']);
    expect(readableOrders(page)).toEqual([0, 1, 2, 3]);
  });

  it('同一桶内不同视觉行仍按 x 升序（§3.2 规则 4 字面）', () => {
    // 两块 y 中心都落在桶 1（桶高 571500 EMU），y 重叠 43.75% 小于 60%，
    // 不构成同一视觉行，因此顺序只看 x：x 小（位置更低）者在前。
    const page = parse(
      onePage([
        shapes.textBox(2, 'x大y高', 7000000, 200000),
        shapes.textBox(3, 'x小y低', 1000000, 650000),
      ]),
    ).pages[0];

    expect(readableIds(page)).toEqual(['sp3', 'sp2']);
  });

  it('视觉行合并以 y 重叠超过 60% 为界：59% 不合并，61% 合并', () => {
    // 上下两块高均 800000；下方块 x 更小。合并时按 x 先出下方块，
    // 不合并时按桶（y）先出上方块。恰好 60% 受归一化浮点误差影响，取两侧值。
    const notMerged = parse(
      onePage([
        shapes.textBox(2, '上', 7000000, 0),
        shapes.textBox(3, '下', 1000000, 328000),
      ]),
    ).pages[0];
    expect(readableIds(notMerged)).toEqual(['sp2', 'sp3']);

    const merged = parse(
      onePage([
        shapes.textBox(2, '上', 7000000, 0),
        shapes.textBox(3, '下', 1000000, 312000),
      ]),
    ).pages[0];
    expect(readableIds(merged)).toEqual(['sp3', 'sp2']);
  });

  it('纵坐标相同但输入顺序相反时仍按 x 排序', () => {
    const page = parse(
      onePage([
        shapes.textBox(2, '右', 6500000, 2000000),
        shapes.textBox(3, '左', 500000, 2000000),
      ]),
    ).pages[0];

    expect(readableIds(page)).toEqual(['sp3', 'sp2']);
  });

  it('桶数量常量与 §3.2 的 12 桶一致', () => {
    expect(READING_BUCKET_COUNT).toBe(12);
    // 页高/12 = 571500 EMU；行高 800000 > 桶高，中心仍落在同一桶
    const pageH = 6858000;
    expect(pageH / READING_BUCKET_COUNT).toBeCloseTo(571500, 6);
    expect(800000).toBeGreaterThan(pageH / READING_BUCKET_COUNT);
  });
});

describe('PARSE-06 AC2 —— 标题前缀', () => {
  it('单标题 order=0，正文在其后', () => {
    const page = parse(minimalSpec).pages[0];

    expect(readableIds(page)).toEqual(['sp2', 'sp3']);
    expect(page?.blocks.find((block) => block.role === 'title')?.order).toBe(0);
  });

  it('双标题占 0 和 1，正文均在标题之后', () => {
    const page = parse(
      onePage([
        shapes.body(4, ['正文先出现在形状树里']),
        shapes.title(2, '标题一'),
        shapes.title(3, '标题二'),
      ]),
    ).pages[0];

    const titles = (page?.blocks ?? []).filter((block) => block.role === 'title');
    expect(titles.map((block) => block.order)).toEqual([0, 1]);
    const body = page?.blocks.find((block) => block.id === 'sp4');
    expect(body?.order).toBe(2);
    expect(readableIds(page)).toEqual(['sp2', 'sp3', 'sp4']);
  });

  it('无标题页不产生伪标题', () => {
    const page = parse(
      onePage([
        shapes.textBox(2, '甲', 500000, 500000),
        shapes.textBox(3, '乙', 500000, 2000000),
      ]),
    ).pages[0];

    expect((page?.blocks ?? []).some((block) => block.role === 'title')).toBe(false);
  });
});

describe('PARSE-06 AC3 —— 同高左右文本框', () => {
  it('左侧 order 小于右侧', () => {
    const page = parse(
      onePage([
        shapes.textBox(2, '右', 7000000, 3000000),
        shapes.textBox(3, '左', 838200, 3000000),
      ]),
    ).pages[0];

    const left = page?.blocks.find((block) => block.id === 'sp3');
    const right = page?.blocks.find((block) => block.id === 'sp2');
    expect(left?.order).toBeLessThan(right?.order ?? -1);
  });
});

describe('PARSE-06 AC4 —— 可阅读块 order 连续', () => {
  it('所有合成夹具逐页为 0..n-1，无空洞无重复', () => {
    for (const { name, spec } of ALL_SPECS) {
      for (const page of parse(spec).pages) {
        const orders = readableOrders(page);
        const expected = Array.from({ length: orders.length }, (_, i) => i);
        expect(orders, `${name} 第 ${page.page} 页`).toEqual(expected);
      }
    }
  });

  it('空页与仅备注页的可阅读集合为空', () => {
    expect(readableOrders(parse(emptySlideSpec).pages[0])).toEqual([]);

    const onlyNote = parse({
      title: '仅备注',
      order: [1],
      slides: [{ fileIndex: 1, shapes: [], notes: '只有备注' }],
    }).pages[0];
    expect(readableOrders(onlyNote)).toEqual([]);
    expect(onlyNote?.blocks.filter((block) => block.kind === 'note').map((block) => block.order)).toEqual([-1]);
  });

  it('备注不参与正文排序但仍保留 order=-1', () => {
    const page = parse(notesHeavySpec).pages[0];

    expect(readableOrders(page)).toEqual([0, 1]);
    expect(page?.blocks.filter((block) => block.kind === 'note').map((block) => block.order)).toEqual([-1]);
  });
});

describe('PARSE-06 §3.2 规则 5 —— 组合形状展开后参与排序', () => {
  it('mixed-shapes 第二页按坐标排列组合内文本框、图片与底部文本框', () => {
    const page = parse(mixedShapesSpec).pages[1];

    expect(readableIds(page)).toEqual(['sp2', 'sp6', 'sp7', 'sp8', 'sp9']);
  });
});
