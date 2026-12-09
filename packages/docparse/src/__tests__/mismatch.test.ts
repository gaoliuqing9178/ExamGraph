/**
 * PARSE-07 AC2/AC3 —— PPTX 与渲染 PDF 的长宽比失配判定（§3.2）。
 *
 * 阈值：|slideAspect − pdfAspect| / slideAspect > 1% 才算失配；
 * 恰好 1% 必须判 false。比较前按 12 位有效数字收敛，避免浮点噪声
 * 把「恰好 1%」算成 1.0000000000000009%。
 */
import { describe, expect, it } from 'vitest';

import { LAYOUT_MISMATCH_THRESHOLD, measureLayoutMismatch } from '../mismatch.js';

describe('PARSE-07 AC2 —— 阈值两侧与等值', () => {
  it('同比例（16:9 对 960×540）判 false，偏差为 0', () => {
    const result = measureLayoutMismatch(
      { width: 12192000, height: 6858000 },
      { width: 960, height: 540 },
    );

    expect(result.layoutMismatch).toBe(false);
    expect(result.relativeDeviation).toBe(0);
  });

  it('恰好 1% 判 false', () => {
    const result = measureLayoutMismatch({ width: 1000, height: 1000 }, { width: 1010, height: 1000 });

    expect(result.relativeDeviation).toBeCloseTo(LAYOUT_MISMATCH_THRESHOLD, 12);
    expect(result.layoutMismatch).toBe(false);
  });

  it('超过 1%（1.1%）判 true', () => {
    const result = measureLayoutMismatch({ width: 1000, height: 1000 }, { width: 1011, height: 1000 });

    expect(result.relativeDeviation).toBeGreaterThan(LAYOUT_MISMATCH_THRESHOLD);
    expect(result.layoutMismatch).toBe(true);
  });

  it('阈值常量为 1%', () => {
    expect(LAYOUT_MISMATCH_THRESHOLD).toBe(0.01);
  });
});

describe('PARSE-07 AC3 —— 非等比拉伸', () => {
  it('同一 PPTX 配置等比的 PDF 判 false', () => {
    const result = measureLayoutMismatch(
      { width: 12192000, height: 6858000 },
      { width: 1280, height: 720 },
    );

    expect(result.layoutMismatch).toBe(false);
  });

  it('等比与非等比两种 PDF 尺寸只有后者置位', () => {
    const slide = { width: 12192000, height: 6858000 };
    const proportional = measureLayoutMismatch(slide, { width: 1280, height: 720 });
    const stretched = measureLayoutMismatch(slide, { width: 1280, height: 768 });

    expect(proportional.layoutMismatch).toBe(false);
    expect(stretched.relativeDeviation).toBeGreaterThan(LAYOUT_MISMATCH_THRESHOLD);
    expect(stretched.layoutMismatch).toBe(true);
  });

  it('尺寸非法时拒绝', () => {
    expect(() =>
      measureLayoutMismatch({ width: 0, height: 100 }, { width: 100, height: 100 }),
    ).toThrow(RangeError);
    expect(() =>
      measureLayoutMismatch({ width: 100, height: 100 }, { width: 100, height: Number.NaN }),
    ).toThrow(RangeError);
  });
});
