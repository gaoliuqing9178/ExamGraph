/**
 * PARSE-05 AC2 / AC3 —— 成功转写的 LaTeX 必须能被显示端数学渲染器解析，且 speech 合格。
 *
 * 渲染测试适配器用 KaTeX（devDependency，仅测试用；MIT，见 docs/upstream-reuse.md）。
 * 负例对照证明适配器真的会抛错，避免「渲染错误数恒为 0」的空检查。
 */
import { renderToString } from 'katex';
import { describe, expect, it } from 'vitest';

import { transcribeFormulas } from '../pptx/formula.js';
import type { FormulaVisionAdapter } from '../pptx/formula.js';
import { parsePptx } from '../pptx/parse.js';
import { buildPptx } from '../testing/pptx-builder.js';
import type { PptxSpec, ShapeSpec } from '../testing/pptx-builder.js';

/** 渲染测试适配器：解析失败即抛错，成功返回 HTML */
function renderLatex(latex: string): string {
  return renderToString(latex, { throwOnError: true, output: 'html' });
}

const SAMPLES: readonly { runs: string[]; latex: string; speech: string }[] = [
  { runs: ['E', '=', 'm', 'c', '2'], latex: 'E = mc^2', speech: 'E 等于 m 乘以 c 的平方' },
  { runs: ['a', '/', 'b'], latex: '\\frac{a}{b}', speech: 'a 除以 b' },
  { runs: ['x', '_', 'i'], latex: '\\sum_{i=1}^{n} x_i', speech: 'x i 从一到 n 求和' },
  { runs: ['x', '2', '+', 'y', '2'], latex: '\\sqrt{x^2 + y^2}', speech: '根号下 x 平方加 y 平方' },
];

const spec: PptxSpec = {
  title: 'LaTeX 渲染夹具',
  order: [1],
  slides: [
    {
      fileIndex: 1,
      shapes: SAMPLES.map(
        (sample, i): ShapeSpec => ({
          id: i + 2,
          name: `Alt ${i + 2}`,
          kind: 'alternate',
          x: 838200,
          y: 500000 + i * 1200000,
          cx: 4000000,
          cy: 1000000,
          choiceMath: [sample.runs],
        }),
      ),
    },
  ],
};

/** T2 契约替身：按块 id 返回固定转写结果 */
const stubAdapter: FormulaVisionAdapter = {
  transcribe: async (request) => {
    const index = Number(request.blockId.replace('sp', '')) - 2;
    const sample = SAMPLES[index] ?? SAMPLES[0];
    return { latex: sample?.latex ?? '', speech: sample?.speech ?? '' };
  },
};

async function transcribe() {
  const { pages } = parsePptx(buildPptx(spec), { docId: 'd1' });
  return transcribeFormulas(pages, stubAdapter);
}

describe('PARSE-05 AC2 —— LaTeX 可被数学渲染器解析', () => {
  it('成功转写的 LaTeX 渲染错误数为 0', async () => {
    const { pages: out, results } = await transcribe();
    const ok = results.filter((r) => r.status === 'ok');

    expect(ok.length).toBe(SAMPLES.length);

    const renderErrors: string[] = [];
    for (const record of ok) {
      try {
        renderLatex(record.latex ?? '');
      } catch (err) {
        renderErrors.push(`${record.blockId}: ${(err as Error).message}`);
      }
    }
    expect(renderErrors).toEqual([]);

    // 块上的 latex 与转写结果一致，线性原文未被改写
    const formulas = out[0]?.blocks.filter((b) => b.kind === 'formula') ?? [];
    expect(formulas.map((b) => b.latex)).toEqual(SAMPLES.map((s) => s.latex));
    expect(formulas.map((b) => b.text)).toEqual(SAMPLES.map((s) => s.runs.join('')));
  });

  it('负例对照：非法 LaTeX 会让渲染适配器抛错', () => {
    expect(() => renderLatex('\\frac{')).toThrow();
    expect(() => renderLatex('\\notacommand{x}')).toThrow();
  });
});

describe('PARSE-05 AC3 —— speech 非空且不含反斜杠命令', () => {
  it('成功转写的块违规数为 0', async () => {
    const { results } = await transcribe();
    const ok = results.filter((r) => r.status === 'ok');
    const violations = ok.filter((r) => {
      const speech = r.speech ?? '';
      return speech.trim() === '' || speech.includes('\\');
    });

    expect(ok.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });
});
