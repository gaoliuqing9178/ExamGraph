/**
 * PARSE-03 / PARSE-04 —— 形状块、表格、组合坐标、空页、备注与抽取输入。
 *
 * 期望值全部来自合成夹具源码（pt → EMU 用 12700），不手抄解析器输出。
 */
import { describe, expect, it } from 'vitest';

import { buildExtractionSegments, renderExtractionInput } from '../pptx/extraction.js';
import { parsePptx } from '../pptx/parse.js';
import {
  SLIDE_H_EMU,
  SLIDE_W_EMU,
  buildPptx,
  shapes,
} from '../testing/pptx-builder.js';
import type { PptxSpec, ShapeSpec } from '../testing/pptx-builder.js';
import {
  emptySlideSpec,
  minimalSpec,
  mixedShapesSpec,
  notesHeavySpec,
  outOfOrderExpectedTitles,
  outOfOrderSpec,
} from '../testing/fixtures.js';

const PT = 12700;

function parse(spec: PptxSpec) {
  return parsePptx(buildPptx(spec), { docId: 'd1' });
}

function onePage(shapesList: ShapeSpec[]): PptxSpec {
  return { title: '单页夹具', order: [1], slides: [{ fileIndex: 1, shapes: shapesList }] };
}

describe('PARSE-03 AC1 —— 文本形状与基础坐标', () => {
  it('标题与正文各自成块，id 来自 cNvPr，按段落合并', () => {
    const { pages } = parse(onePage([shapes.title(2, '标题'), shapes.body(3, ['第一段', '第二段'])]));
    const text = pages[0]?.blocks.filter((b) => b.kind === 'text') ?? [];

    expect(text.map((b) => b.id)).toEqual(['sp2', 'sp3']);
    expect(text[1]?.text).toBe('第一段\n第二段');
    expect(text[0]?.role).toBe('title');
    expect(text[1]?.role).toBe('body');
    expect(text.map((b) => b.order)).toEqual([0, 1]);
  });

  it('bbox 用 sldSz 归一化到 0~1', () => {
    const { pages } = parse(onePage([shapes.title(2, '标题')]));
    const block = pages[0]?.blocks.find((b) => b.id === 'sp2');
    const title = shapes.title(2, '标题');

    expect(block?.bbox?.x0).toBeCloseTo(title.x / SLIDE_W_EMU, 7);
    expect(block?.bbox?.y0).toBeCloseTo(title.y / SLIDE_H_EMU, 7);
    expect(block?.bbox?.x1).toBeCloseTo((title.x + title.cx) / SLIDE_W_EMU, 7);
    expect(block?.bbox?.y1).toBeCloseTo((title.y + title.cy) / SLIDE_H_EMU, 7);
  });

  it('占位符没有自带 xfrm 时继承版式几何', () => {
    const title = shapes.title(2, '继承标题');
    const { pages } = parse(onePage([{ ...title, noXfrm: true }]));
    const block = pages[0]?.blocks.find((b) => b.id === 'sp2');

    // 合成版式的 title 占位符：838200, 365125, 10515600 × 1325563
    expect(block?.bbox?.x0).toBeCloseTo(838200 / SLIDE_W_EMU, 7);
    expect(block?.bbox?.y0).toBeCloseTo(365125 / SLIDE_H_EMU, 7);
    expect(block?.bbox?.x1).toBeCloseTo((838200 + 10515600) / SLIDE_W_EMU, 7);
    expect(block?.bbox?.y1).toBeCloseTo((365125 + 1325563) / SLIDE_H_EMU, 7);
  });
});

describe('PARSE-03 AC2 —— 组合形状子坐标', () => {
  it('chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致', () => {
    const spec = onePage([
      {
        id: 5,
        kind: 'group',
        x: 100 * PT,
        y: 50 * PT,
        cx: 500 * PT,
        cy: 250 * PT,
        chOff: { x: 40 * PT, y: 20 * PT },
        chExt: { cx: 250 * PT, cy: 125 * PT },
        children: [
          { id: 6, kind: 'text', x: 50 * PT, y: 60 * PT, cx: 30 * PT, cy: 15 * PT, paragraphs: ['A'] },
          { id: 7, kind: 'text', x: 90 * PT, y: 30 * PT, cx: 20 * PT, cy: 10 * PT, paragraphs: ['B'] },
        ],
      },
    ]);
    const blocks = parse(spec).pages[0]?.blocks ?? [];
    const a = blocks.find((b) => b.id === 'sp6');
    const b = blocks.find((b) => b.id === 'sp7');

    // 上游真值：A 页内 (120,130)，尺寸 (60,30)；B 页内 (200,70)
    expect(a?.bbox?.x0).toBeCloseTo((120 * PT) / SLIDE_W_EMU, 6);
    expect(a?.bbox?.y0).toBeCloseTo((130 * PT) / SLIDE_H_EMU, 6);
    expect(a?.bbox?.x1).toBeCloseTo((180 * PT) / SLIDE_W_EMU, 6);
    expect(a?.bbox?.y1).toBeCloseTo((160 * PT) / SLIDE_H_EMU, 6);
    expect(b?.bbox?.x0).toBeCloseTo((200 * PT) / SLIDE_W_EMU, 6);
    expect(b?.bbox?.y0).toBeCloseTo((70 * PT) / SLIDE_H_EMU, 6);
  });

  it('嵌套组合逐层叠加变换', () => {
    const spec = onePage([
      {
        id: 5,
        kind: 'group',
        x: 0,
        y: 0,
        cx: SLIDE_W_EMU,
        cy: SLIDE_H_EMU,
        chOff: { x: 0, y: 0 },
        chExt: { cx: SLIDE_W_EMU, cy: SLIDE_H_EMU },
        children: [
          {
            id: 6,
            kind: 'group',
            x: 1000,
            y: 2000,
            cx: 4000,
            cy: 4000,
            chOff: { x: 0, y: 0 },
            chExt: { cx: 2000, cy: 2000 },
            children: [{ id: 7, kind: 'text', x: 100, y: 100, cx: 200, cy: 200, paragraphs: ['N'] }],
          },
        ],
      },
    ]);
    const block = parse(spec).pages[0]?.blocks.find((b) => b.id === 'sp7');

    expect(block?.bbox?.x0).toBeCloseTo(1200 / SLIDE_W_EMU, 7);
    expect(block?.bbox?.y0).toBeCloseTo(2200 / SLIDE_H_EMU, 7);
    expect(block?.bbox?.x1).toBeCloseTo(1600 / SLIDE_W_EMU, 7);
    expect(block?.bbox?.y1).toBeCloseTo(2600 / SLIDE_H_EMU, 7);
  });

  it('旋转 90° 的 bbox 按外接矩形计算', () => {
    const spec = onePage([
      { id: 8, kind: 'text', x: 1000000, y: 1000000, cx: 2000000, cy: 1000000, rot: 90, paragraphs: ['R'] },
    ]);
    const block = parse(spec).pages[0]?.blocks.find((b) => b.id === 'sp8');

    expect(block?.bbox?.x0).toBeCloseTo(1500000 / SLIDE_W_EMU, 6);
    expect(block?.bbox?.x1).toBeCloseTo(2500000 / SLIDE_W_EMU, 6);
    expect(block?.bbox?.y0).toBeCloseTo(500000 / SLIDE_H_EMU, 6);
    expect(block?.bbox?.y1).toBeCloseTo(2500000 / SLIDE_H_EMU, 6);
  });

  it('组合缺少 chOff/chExt 时保留子块并记 warning，不中断整页', () => {
    const result = parse(mixedShapesSpec);
    const page2 = result.pages[1];

    expect(page2?.blocks.some((b) => b.id === 'sp6')).toBe(true);
    expect(page2?.blocks.some((b) => b.id === 'sp7')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'geometry_missing' && w.page === 2)).toBe(true);
  });
});

describe('PARSE-03 AC3 —— 表格单元格', () => {
  it('3x4 表格产出 12 个可定位的块', () => {
    const spec = onePage([
      shapes.table(5, [
        ['a', 'b', 'c', 'd'],
        ['e', 'f', 'g', 'h'],
        ['i', 'j', 'k', 'l'],
      ]),
    ]);
    const blocks = parse(spec).pages[0]?.blocks.filter((b) => b.kind === 'table') ?? [];

    expect(blocks).toHaveLength(12);
    expect(blocks.map((b) => b.id)).toEqual([
      'sp5!r1c1', 'sp5!r1c2', 'sp5!r1c3', 'sp5!r1c4',
      'sp5!r2c1', 'sp5!r2c2', 'sp5!r2c3', 'sp5!r2c4',
      'sp5!r3c1', 'sp5!r3c2', 'sp5!r3c3', 'sp5!r3c4',
    ]);
    expect(blocks.find((b) => b.id === 'sp5!r2c3')?.text).toBe('g');
    expect(blocks.every((b) => b.role === 'body')).toBe(true);
  });

  it('单元格 bbox 落在表格框内且互不重叠', () => {
    const spec = onePage([shapes.table(5, [['a', 'b'], ['c', 'd']])]);
    const blocks = parse(spec).pages[0]?.blocks.filter((b) => b.kind === 'table') ?? [];
    const a = blocks.find((b) => b.id === 'sp5!r1c1');
    const b = blocks.find((b) => b.id === 'sp5!r1c2');

    expect(a).toBeDefined();
    expect(b).toBeDefined();
    if (a !== undefined && b !== undefined) {
      expect(a.bbox).toBeDefined();
      expect(b.bbox).toBeDefined();
      if (a.bbox !== undefined && b.bbox !== undefined) {
        expect(a.bbox.x1).toBeCloseTo(b.bbox.x0, 7);
        expect(a.bbox.y0).toBeCloseTo(b.bbox.y0, 7);
      }
    }
  });
});

describe('PARSE-03 AC4 —— 页序、空页与页内 ID 唯一', () => {
  it('乱序文件名按 sldIdLst 还原为演示顺序', () => {
    const { pages } = parse(outOfOrderSpec);
    const titles = pages.map(
      (p) => p.blocks.find((b) => b.role === 'title')?.text,
    );

    expect(titles).toEqual([...outOfOrderExpectedTitles]);
  });

  it('空白页保留原页号且零块，相邻页仍指向原页', () => {
    const spec: PptxSpec = {
      title: '空页夹心',
      order: [1, 2, 3],
      slides: [
        { fileIndex: 1, shapes: [shapes.title(2, '第一页')] },
        { fileIndex: 2, shapes: [] },
        { fileIndex: 3, shapes: [shapes.image(4, 1000000, 1000000)] },
      ],
    };
    const { pages } = parse(spec);

    expect(pages.map((p) => p.page)).toEqual([1, 2, 3]);
    expect(pages[1]?.blocks).toEqual([]);
    expect(pages[0]?.blocks.some((b) => b.text === '第一页')).toBe(true);
    expect(pages[2]?.blocks.some((b) => b.kind === 'image' && b.id === 'sp4')).toBe(true);
  });

  it('empty-slide 夹具零块不抛错', () => {
    const { pages } = parse(emptySlideSpec);

    expect(pages).toHaveLength(1);
    expect(pages[0]?.blocks).toEqual([]);
    expect(pages[0]?.hasTextLayer).toBe(false);
  });

  it('所有夹具的页内块 ID 唯一', () => {
    for (const spec of [minimalSpec, mixedShapesSpec, notesHeavySpec, outOfOrderSpec]) {
      for (const page of parse(spec).pages) {
        const ids = page.blocks.map((b) => b.id);
        expect(new Set(ids).size, `${spec.title} 第 ${page.page} 页有重复 ID`).toBe(ids.length);
      }
    }
  });
});

describe('PARSE-03 其他形状：图片 / 图表 / SmartArt', () => {
  it('纯图页产出可引用的 image 块', () => {
    const { pages } = parse(onePage([shapes.image(4, 2000000, 3000000)]));
    const block = pages[0]?.blocks[0];

    expect(block?.kind).toBe('image');
    expect(block?.text).toBe('');
    expect(pages[0]?.hasTextLayer).toBe(false);
  });

  it('图表取类别名与系列名生成文本块', () => {
    const { pages } = parse(onePage([shapes.chart(4, ['甲', '乙'], ['系列一', '系列二'])]));
    const block = pages[0]?.blocks.find((b) => b.id === 'sp4');

    expect(block?.kind).toBe('text');
    expect(block?.text).toBe('类别：甲、乙\n系列：系列一、系列二');
  });

  it('SmartArt 退化为 image 块并告警', () => {
    const result = parse(onePage([shapes.diagram(6)]));
    const block = result.pages[0]?.blocks.find((b) => b.id === 'sp6');

    expect(block?.kind).toBe('image');
    expect(result.warnings.some((w) => w.code === 'diagram_degraded')).toBe(true);
  });
});

describe('PARSE-04 AC1 —— 备注收录与归属', () => {
  it('notes-heavy 三页备注逐页归属原页', () => {
    const { pages } = parse(notesHeavySpec);
    const expected = notesHeavySpec.slides.map((slide) => slide.notes ?? '');

    expect(pages).toHaveLength(3);
    pages.forEach((page, i) => {
      const note = page.blocks.find((b) => b.kind === 'note');
      expect(note?.text).toBe(expected[i]);
      expect(note?.role).toBe('note');
      expect(note).not.toHaveProperty('bbox');
      expect(note?.order).toBe(-1);
    });
  });

  it('无备注页不产生伪备注', () => {
    const { pages } = parse(emptySlideSpec);

    expect(pages[0]?.blocks.some((b) => b.kind === 'note')).toBe(false);
  });

  it('备注页只有页码占位符时不当作备注正文', () => {
    const spec: PptxSpec = {
      title: '页码备注',
      order: [1],
      slides: [
        {
          fileIndex: 1,
          shapes: [shapes.title(2, '标题')],
          notes: '',
          notesSlideNumber: true,
        },
      ],
    };
    const { pages } = parse(spec);

    expect(pages[0]?.blocks.some((b) => b.kind === 'note')).toBe(false);
  });

  it('备注原文保真：引号与 XML 实体解码后不变', () => {
    const notes = '他说："先算 RTO & 再重传" <重点>';
    const spec: PptxSpec = {
      title: '引号备注',
      order: [1],
      slides: [{ fileIndex: 1, shapes: [shapes.title(2, '标题')], notes }],
    };
    const note = parse(spec).pages[0]?.blocks.find((b) => b.kind === 'note');

    expect(note?.text).toBe(notes);
  });
});

describe('PARSE-04 AC2 —— 备注 order 与正文序列', () => {
  it('插入备注不改变正文块的 ID 与相对顺序', () => {
    const withNotes = parse(notesHeavySpec).pages[0];
    const spec: PptxSpec = {
      title: '无备注对照',
      order: [1],
      slides: [{ fileIndex: 1, shapes: notesHeavySpec.slides[0]?.shapes ?? [] }],
    };
    const withoutNotes = parse(spec).pages[0];

    const bodyIds = (page: typeof withNotes) =>
      page?.blocks.filter((b) => b.kind !== 'note').map((b) => b.id) ?? [];

    expect(bodyIds(withNotes)).toEqual(bodyIds(withoutNotes));
    expect(withNotes?.blocks.filter((b) => b.kind !== 'note').map((b) => b.order)).toEqual([0, 1]);
  });
});

describe('PARSE-04 AC3 —— 抽取输入', () => {
  it('结构化片段包含备注原文与页/块引用', () => {
    const { pages } = parse(notesHeavySpec);
    const segments = buildExtractionSegments(pages);
    const note = segments.find((s) => s.blockId.startsWith('note!'));

    expect(note).toEqual({
      docId: 'd1',
      page: 1,
      blockId: 'note!sp2',
      kind: 'note',
      role: 'note',
      text: notesHeavySpec.slides[0]?.notes ?? '',
    });
  });

  it('字符串渲染带确定性头行，正文与备注片段逐项匹配', () => {
    const { pages } = parse(notesHeavySpec);
    const rendered = renderExtractionInput(buildExtractionSegments(pages));
    const firstNote = notesHeavySpec.slides[0]?.notes ?? '';
    const thirdNote = notesHeavySpec.slides[2]?.notes ?? '';

    expect(rendered).toContain(
      `[doc=d1 page=1 block=note!sp2 kind=note role=note]\n${firstNote}`,
    );
    expect(rendered).toContain(`[doc=d1 page=3 block=note!sp2 kind=note role=note]\n${thirdNote}`);
  });

  it('无备注页不产生备注片段', () => {
    const { pages } = parse(emptySlideSpec);

    expect(buildExtractionSegments(pages)).toEqual([]);
    expect(renderExtractionInput([])).toBe('');
  });
});
