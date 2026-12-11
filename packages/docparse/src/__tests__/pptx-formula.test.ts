/**
 * PARSE-05 —— mc:AlternateContent 的 Choice/Fallback 选择、m:oMath 线性文本与 vision 转写回退。
 *
 * 期望值全部来自合成夹具源码（m:t run 序列、EMU 坐标），不手抄解析器输出。
 */
import { describe, expect, it } from 'vitest';

import type { DocPage } from '@examgraph/schema';

import { transcribeFormulas } from '../pptx/formula.js';
import type { FormulaVisionAdapter, FormulaVisionRequest } from '../pptx/formula.js';
import { parsePptx } from '../pptx/parse.js';
import { SLIDE_H_EMU, SLIDE_W_EMU, buildPptx, shapes } from '../testing/pptx-builder.js';
import type { PptxSpec, ShapeSpec } from '../testing/pptx-builder.js';
import { enumerateOMathTruth } from '../testing/omml-truth.js';

const ALT_BOX = { x: 838200, y: 2500000, cx: 4000000, cy: 1000000 };

function alternate(id: number, extra: Partial<ShapeSpec>): ShapeSpec {
  return { id, name: `Alt ${id}`, kind: 'alternate', ...ALT_BOX, ...extra };
}

function onePage(shapeList: ShapeSpec[]): PptxSpec {
  return { title: '公式夹具', order: [1], slides: [{ fileIndex: 1, shapes: shapeList }] };
}

function parse(spec: PptxSpec) {
  return parsePptx(buildPptx(spec), { docId: 'd1' });
}

/** 永不返回的 vision 替身：用于触发超时回退 */
const hangingAdapter: FormulaVisionAdapter = {
  transcribe: () => new Promise<never>(() => {}),
};

describe('PARSE-05 AC1 —— mc:AlternateContent 与 m:oMath', () => {
  it('Choice 含单个 oMath 时产出一个 formula 块，text 为 m:t 按文档序精确拼接', () => {
    const { pages, warnings } = parse(
      onePage([alternate(2, { choiceMath: [['E', '=', 'm', 'c', '2']] })]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => b.kind)).toEqual(['formula']);
    expect(blocks[0]?.id).toBe('sp2');
    expect(blocks[0]?.text).toBe('E=mc2');
    expect(blocks[0]?.bbox?.x0).toBeCloseTo(ALT_BOX.x / SLIDE_W_EMU, 7);
    expect(blocks[0]?.bbox?.y0).toBeCloseTo(ALT_BOX.y / SLIDE_H_EMU, 7);
    expect(blocks[0]?.bbox?.x1).toBeCloseTo((ALT_BOX.x + ALT_BOX.cx) / SLIDE_W_EMU, 7);
    expect(blocks[0]?.bbox?.y1).toBeCloseTo((ALT_BOX.y + ALT_BOX.cy) / SLIDE_H_EMU, 7);
    expect(warnings).toEqual([]);
  });

  it('同一形状含多个 oMath 时逐个成块，id 形如 sp2!f1 / sp2!f2', () => {
    const { pages } = parse(
      onePage([
        alternate(2, {
          choiceMath: [
            ['a', '+', 'b'],
            ['c', '=', 'd'],
          ],
        }),
      ]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => b.id)).toEqual(['sp2!f1', 'sp2!f2']);
    expect(blocks.map((b) => b.text)).toEqual(['a+b', 'c=d']);
    expect(blocks.every((b) => b.kind === 'formula')).toBe(true);
  });

  it('m:oMathPara 包裹的多个 oMath 同样逐个成块', () => {
    const { pages } = parse(
      onePage([
        alternate(2, {
          mathPara: true,
          choiceMath: [
            ['x', '²'],
            ['y', '²'],
          ],
        }),
      ]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => b.id)).toEqual(['sp2!f1', 'sp2!f2']);
    expect(blocks.map((b) => b.text)).toEqual(['x²', 'y²']);
  });

  it('Choice 同时有文本与公式时文本取 sp2、公式取 sp2!f1，互不撞号', () => {
    const { pages } = parse(
      onePage([
        alternate(2, {
          choiceParagraphs: ['质能方程'],
          choiceMath: [['E', '=', 'm', 'c', '2']],
        }),
      ]),
    );
    const blocks = pages[0]?.blocks ?? [];

    // 文本块按段落以 \n 合并（PARSE-03 既有规则）；只含公式的 a:p 贡献一个空行
    expect(blocks.map((b) => [b.id, b.kind, b.text])).toEqual([
      ['sp2', 'text', '质能方程\n'],
      ['sp2!f1', 'formula', 'E=mc2'],
    ]);
  });

  it('Choice 含 oMath 时优先 Choice，不产出 Fallback 图片', () => {
    const { pages, warnings } = parse(
      onePage([alternate(2, { choiceMath: [['E', '=', 'm', 'c', '2']], fallback: 'image' })]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => b.kind)).toEqual(['formula']);
    expect(warnings).toEqual([]);
  });

  it('Choice 有可读文本时优先 Choice，不产出 Fallback 图片', () => {
    const { pages, warnings } = parse(
      onePage([alternate(2, { choiceParagraphs: ['纯文本分支'], fallback: 'image' })]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => [b.kind, b.text])).toEqual([['text', '纯文本分支']]);
    expect(warnings).toEqual([]);
  });

  it('Choice 无 oMath 也无文本时回退 Fallback 图片并记 formula_fallback', () => {
    const { pages, warnings } = parse(
      onePage([alternate(2, { choiceParagraphs: [''], fallback: 'image' })]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => b.kind)).toEqual(['image']);
    expect(blocks[0]?.id).toBe('sp2');
    expect(blocks[0]?.text).toBe('');
    expect(warnings.map((w) => w.code)).toEqual(['formula_fallback']);
    expect(warnings[0]?.page).toBe(1);
    expect(warnings[0]?.blockId).toBe('sp2');
  });

  it('没有 Fallback 时仍走 Choice，空 Choice 不产出块也不记回退警告', () => {
    const { pages, warnings } = parse(onePage([alternate(2, { choiceParagraphs: [''] })]));

    expect(pages[0]?.blocks).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('m:r 与 m:sSub 交错时 m:t 仍按文档序拼接（同名兄弟节点不得被聚成数组）', () => {
    // 真实课件里 m:r 常与 m:sSub / m:d 交错出现；按标签聚合会把后面的 m:r 提前
    const interleaved =
      '<m:oMath>' +
      '<m:r><m:t>a</m:t></m:r>' +
      '<m:sSub><m:e><m:r><m:t>b</m:t></m:r></m:e><m:sub><m:r><m:t>1</m:t></m:r></m:sub></m:sSub>' +
      '<m:r><m:t>c</m:t></m:r>' +
      '</m:oMath>';
    const spec = onePage([alternate(2, { choiceMathXml: [interleaved] })]);
    const { pages } = parse(spec);
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => [b.id, b.kind, b.text])).toEqual([['sp2', 'formula', 'ab1c']]);

    // 与独立真值枚举器（原始 XML 标签扫描）一致
    const truth = enumerateOMathTruth(buildPptx(spec));
    expect(truth.total).toBe(1);
    expect(truth.pages[0]?.texts).toEqual(['ab1c']);
  });

  it('同页其余块与公式块共存且阅读顺序连续', () => {
    const { pages } = parse(
      onePage([
        shapes.title(2, '公式页'),
        alternate(3, { choiceMath: [['E', '=', 'm', 'c', '2']] }),
        shapes.body(4, ['正文说明']),
      ]),
    );
    const blocks = pages[0]?.blocks ?? [];

    expect(blocks.map((b) => b.id)).toEqual(['sp2', 'sp3', 'sp4']);
    expect(blocks.map((b) => b.order)).toEqual([0, 1, 2]);
    expect(blocks[1]?.kind).toBe('formula');
  });
});

describe('PARSE-05 AC3/AC4 —— vision 转写与回退', () => {
  const formulaPages = (): DocPage[] =>
    parse(
      onePage([
        shapes.title(2, '公式页'),
        alternate(3, { choiceMath: [['E', '=', 'm', 'c', '2']] }),
        shapes.body(4, ['正文说明']),
      ]),
    ).pages;

  it('成功转写写入 latex 与 speech，text 保持线性原文', async () => {
    const seen: FormulaVisionRequest[] = [];
    const adapter: FormulaVisionAdapter = {
      transcribe: async (request) => {
        seen.push(request);
        return { latex: 'E = mc^2', speech: 'E 等于 m 乘以 c 的平方' };
      },
    };

    const pages = formulaPages();
    const { pages: out, results } = await transcribeFormulas(pages, adapter);

    expect(seen.map((r) => r.blockId)).toEqual(['sp3']);
    expect(seen[0]?.text).toBe('E=mc2');
    expect(seen[0]?.page).toBe(1);
    const formula = out[0]?.blocks.find((b) => b.id === 'sp3');
    expect(formula?.text).toBe('E=mc2');
    expect(formula?.latex).toBe('E = mc^2');
    expect(formula?.speech).toBe('E 等于 m 乘以 c 的平方');
    expect(results).toEqual([
      { page: 1, blockId: 'sp3', status: 'ok', latex: 'E = mc^2', speech: 'E 等于 m 乘以 c 的平方' },
    ]);
    // 输入页不被改写（旁路字段只写进返回值）
    expect(pages[0]?.blocks.find((b) => b.id === 'sp3')?.latex).toBeUndefined();
  });

  it('超时时保留公式线性文本，同页其余块正常，无伪造转写', async () => {
    const { pages: out, results } = await transcribeFormulas(formulaPages(), hangingAdapter, {
      timeoutMs: 20,
    });

    const blocks = out[0]?.blocks ?? [];
    const formula = blocks.find((b) => b.id === 'sp3');
    expect(formula?.kind).toBe('formula');
    expect(formula?.text).toBe('E=mc2');
    expect(formula?.latex).toBeUndefined();
    expect(formula?.speech).toBeUndefined();
    expect(blocks.map((b) => b.id)).toEqual(['sp2', 'sp3', 'sp4']);
    expect(blocks.map((b) => b.order)).toEqual([0, 1, 2]);
    expect(results.map((r) => r.status)).toEqual(['timeout']);
  });

  it('speech 含反斜杠命令视为失败，不写入任何字段', async () => {
    const adapter: FormulaVisionAdapter = {
      transcribe: async () => ({ latex: 'E = mc^2', speech: 'E 等于 \\frac{1}{2}' }),
    };
    const { pages: out, results } = await transcribeFormulas(formulaPages(), adapter);

    const formula = out[0]?.blocks.find((b) => b.id === 'sp3');
    expect(formula?.text).toBe('E=mc2');
    expect(formula?.latex).toBeUndefined();
    expect(formula?.speech).toBeUndefined();
    expect(results.map((r) => r.status)).toEqual(['failed']);
  });

  it('latex 或 speech 为空视为失败，不写入任何字段', async () => {
    const adapter: FormulaVisionAdapter = {
      transcribe: async () => ({ latex: '   ', speech: 'E 等于 m 乘以 c 的平方' }),
    };
    const { pages: out, results } = await transcribeFormulas(formulaPages(), adapter);

    const formula = out[0]?.blocks.find((b) => b.id === 'sp3');
    expect(formula?.latex).toBeUndefined();
    expect(formula?.speech).toBeUndefined();
    expect(results.map((r) => r.status)).toEqual(['failed']);
  });

  it('vision 抛错时按失败降级，其余公式继续转写', async () => {
    const spec = onePage([
      alternate(2, { choiceMath: [['a']] }),
      alternate(3, { choiceMath: [['b']] }),
    ]);
    const adapter: FormulaVisionAdapter = {
      transcribe: async (request) => {
        if (request.blockId === 'sp2') throw new Error('provider 503');
        return { latex: 'b', speech: 'b' };
      },
    };
    const { pages: out, results } = await transcribeFormulas(parse(spec).pages, adapter);

    expect(results.map((r) => [r.blockId, r.status])).toEqual([
      ['sp2', 'failed'],
      ['sp3', 'ok'],
    ]);
    expect(out[0]?.blocks.find((b) => b.id === 'sp2')?.latex).toBeUndefined();
    expect(out[0]?.blocks.find((b) => b.id === 'sp3')?.latex).toBe('b');
  });

  it('没有 formula 块时不调用 vision', async () => {
    let calls = 0;
    const adapter: FormulaVisionAdapter = {
      transcribe: async () => {
        calls += 1;
        return { latex: 'x', speech: 'x' };
      },
    };
    const { pages: out, results } = await transcribeFormulas(
      parse(onePage([shapes.body(2, ['只有正文'])])).pages,
      adapter,
    );

    expect(calls).toBe(0);
    expect(results).toEqual([]);
    expect(out[0]?.blocks.map((b) => b.id)).toEqual(['sp2']);
  });
});
