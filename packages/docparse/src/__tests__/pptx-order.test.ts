/**
 * PARSE-02 —— PPTX 解包与页序还原。
 *
 * 规格 §5.3：必须按 p:sldIdLst 的顺序取 slide（r:id 经 presentation.xml.rels 查 Target），
 * 不得按 rels 条目顺序或文件名字典序（否则 slide10 会排在 slide2 前面）。
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { PptxParseError, unzipPptx } from '../pptx/unzip.js';
import { readSlideOrder } from '../pptx/order.js';
import { outOfOrderExpectedTitles, outOfOrderSpec } from '../testing/fixtures.js';
import { SLIDE_H_EMU, SLIDE_W_EMU, buildPptx, shapes } from '../testing/pptx-builder.js';
import type { PptxSpec } from '../testing/pptx-builder.js';

/** 取某页 slide XML 里的第一个 <a:t> 文本，作为"这页是什么"的指纹 */
function firstText(pkg: ReturnType<typeof unzipPptx>, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<a:t>([^<]*)<\/a:t>/.exec(xml)?.[1] ?? '';
}

/** 4:3 页面尺寸（9144000 × 6858000 EMU） */
const FOUR_THREE_W = 9144000;

function fourThreeSpec(): PptxSpec {
  return {
    title: '4:3 夹具',
    order: [1],
    slideWidthEmu: FOUR_THREE_W,
    slideHeightEmu: SLIDE_H_EMU,
    slides: [{ fileIndex: 1, shapes: [shapes.title(2, '第四章 页面比例')] }],
  };
}

/** 5 页演示，第 4 页隐藏 */
function hiddenSlideSpec(): PptxSpec {
  return {
    title: '隐藏页夹具',
    order: [1, 2, 3, 4, 5],
    slides: [
      { fileIndex: 1, shapes: [shapes.title(2, '第一页')] },
      { fileIndex: 2, shapes: [shapes.title(2, '第二页')] },
      { fileIndex: 3, shapes: [shapes.title(2, '第三页')] },
      { fileIndex: 4, shapes: [shapes.title(2, '第四页 隐藏内容')], hidden: true },
      { fileIndex: 5, shapes: [shapes.title(2, '第五页')] },
    ],
  };
}

describe('PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致', () => {
  it('乱序夹具按 sldIdLst 还原出演示顺序', () => {
    const pkg = unzipPptx(buildPptx(outOfOrderSpec));
    const order = readSlideOrder(pkg);

    expect(order.slides.map((s) => firstText(pkg, s.path))).toEqual([
      ...outOfOrderExpectedTitles,
    ]);
  });

  it('position 是 1-based 且连续', () => {
    const order = readSlideOrder(unzipPptx(buildPptx(outOfOrderSpec)));

    expect(order.slides.map((s) => s.position)).toEqual([1, 2, 3]);
  });

  it('不是按文件名字典序（守卫：解析器若按文件名排，这两条会同时成立）', () => {
    const pkg = unzipPptx(buildPptx(outOfOrderSpec));
    const order = readSlideOrder(pkg);
    const byFileName = [...order.slides]
      .map((s) => s.path)
      .sort()
      .map((p) => firstText(pkg, p));

    expect(byFileName).not.toEqual([...outOfOrderExpectedTitles]);
  });

  it('rels 文件顺序被打乱时仍按 sldIdLst 还原（真实课件的 rels 顺序与演示顺序无关）', () => {
    const raw = unzipSync(buildPptx(outOfOrderSpec));
    const relsXml = strFromU8(raw['ppt/_rels/presentation.xml.rels'] ?? new Uint8Array());
    const entries = [...relsXml.matchAll(/<Relationship\b[^>]*\/>/g)].map((m) => m[0] ?? '');
    const reversed = [...entries].reverse();
    const tampered = { ...raw };
    tampered['ppt/_rels/presentation.xml.rels'] = strToU8(
      relsXml.replace(/<Relationship\b[^>]*\/>/g, '').replace('</Relationships>', `${reversed.join('')}</Relationships>`),
    );

    const pkg = unzipPptx(zipSync(tampered));
    const order = readSlideOrder(pkg);

    expect(order.slides.map((s) => firstText(pkg, s.path))).toEqual([
      ...outOfOrderExpectedTitles,
    ]);
  });

  it('上面那条夹具有区分力：按 rels 文件顺序排会得到另一个序列', () => {
    const raw = unzipSync(buildPptx(outOfOrderSpec));
    const relsXml = strFromU8(raw['ppt/_rels/presentation.xml.rels'] ?? new Uint8Array());
    const entries = [...relsXml.matchAll(/<Relationship\b[^>]*\/>/g)].map((m) => m[0] ?? '');
    const reversed = [...entries].reverse();
    const tampered = { ...raw };
    tampered['ppt/_rels/presentation.xml.rels'] = strToU8(
      relsXml.replace(/<Relationship\b[^>]*\/>/g, '').replace('</Relationships>', `${reversed.join('')}</Relationships>`),
    );
    const pkg = unzipPptx(zipSync(tampered));

    const byRelsFileOrder = reversed
      .filter((e) => /Type="[^"]*\/slide"/.test(e))
      .map((e) => `ppt/${/Target="([^"]+)"/.exec(e)?.[1] ?? ''}`)
      .map((p) => firstText(pkg, p));

    expect(byRelsFileOrder).not.toEqual([...outOfOrderExpectedTitles]);
  });
});

describe('PARSE-02 AC2 —— 隐藏页被跳过', () => {
  it('第 4 页隐藏时输出页数 = 总页数 − 1', () => {
    const order = readSlideOrder(unzipPptx(buildPptx(hiddenSlideSpec())));

    expect(order.totalSlides).toBe(5);
    expect(order.slides).toHaveLength(4);
  });

  it('隐藏页内容不出现在结果中', () => {
    const pkg = unzipPptx(buildPptx(hiddenSlideSpec()));
    const order = readSlideOrder(pkg);
    const texts = order.slides.map((s) => firstText(pkg, s.path));

    expect(texts).toEqual(['第一页', '第二页', '第三页', '第五页']);
    expect(texts.join('|')).not.toContain('隐藏内容');
  });

  it('被跳过的页记录在 hiddenSlides 里，便于排障', () => {
    const pkg = unzipPptx(buildPptx(hiddenSlideSpec()));
    const order = readSlideOrder(pkg);

    expect(order.hiddenSlides.map((s) => s.path)).toEqual(['ppt/slides/slide4.xml']);
    expect(firstText(pkg, order.hiddenSlides[0]?.path ?? '')).toBe('第四页 隐藏内容');
  });
});

describe('PARSE-02 AC3 —— sldSz 被正确读出并用于归一化', () => {
  it('16:9 样本的宽高比约为 1.778', () => {
    const order = readSlideOrder(unzipPptx(buildPptx(outOfOrderSpec)));

    expect(order.slideWidthEmu).toBe(SLIDE_W_EMU);
    expect(order.slideHeightEmu).toBe(SLIDE_H_EMU);
    expect(order.aspectRatio).toBeCloseTo(1.778, 3);
  });

  it('4:3 样本的宽高比约为 1.333', () => {
    const order = readSlideOrder(unzipPptx(buildPptx(fourThreeSpec())));

    expect(order.slideWidthEmu).toBe(FOUR_THREE_W);
    expect(order.slideHeightEmu).toBe(SLIDE_H_EMU);
    expect(order.aspectRatio).toBeCloseTo(1.333, 3);
  });
});

describe('PARSE-02 —— docProps/app.xml 交叉校验', () => {
  it('声明页数与实际一致时 slideCountMismatch 为 false', () => {
    const order = readSlideOrder(unzipPptx(buildPptx(hiddenSlideSpec())));

    expect(order.declaredSlideCount).toBe(5);
    expect(order.slideCountMismatch).toBe(false);
  });

  it('声明页数与实际不一致时只置标志位，不抛错（真实样本存在 app.xml 写 0 的情况）', () => {
    const bytes = buildPptx(hiddenSlideSpec());
    const raw = unzipSync(bytes);
    const appXml = strFromU8(raw['docProps/app.xml'] ?? new Uint8Array());
    const tampered = { ...raw };
    tampered['docProps/app.xml'] = strToU8(appXml.replace(/<Slides>\d+<\/Slides>/, '<Slides>0</Slides>'));
    const order = readSlideOrder(unzipPptx(zipSync(tampered)));

    expect(order.declaredSlideCount).toBe(0);
    expect(order.totalSlides).toBe(5);
    expect(order.slideCountMismatch).toBe(true);
    expect(order.slides).toHaveLength(4);
  });

  it('缺 app.xml 时 declaredSlideCount 为 null 且不算失配', () => {
    const raw = unzipSync(buildPptx(hiddenSlideSpec()));
    delete raw['docProps/app.xml'];
    const order = readSlideOrder(unzipPptx(zipSync(raw)));

    expect(order.declaredSlideCount).toBeNull();
    expect(order.slideCountMismatch).toBe(false);
  });
});

describe('PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级）', () => {
  it('非 ZIP 字节被拒绝，错误码为 not_a_zip', () => {
    const garbage = Uint8Array.from([0x00, 0x01, 0x02, 0x03, 0x04]);

    expect(() => unzipPptx(garbage)).toThrowError(PptxParseError);
    try {
      unzipPptx(garbage);
    } catch (err) {
      expect((err as PptxParseError).code).toBe('not_a_zip');
    }
  });

  it('合法 ZIP 但没有 ppt/presentation.xml 时报 not_a_pptx', () => {
    const zip = zipSync({ 'hello.txt': strToU8('not a pptx') });

    try {
      unzipPptx(zip);
      expect.unreachable('应当抛出 PptxParseError');
    } catch (err) {
      expect(err).toBeInstanceOf(PptxParseError);
      expect((err as PptxParseError).code).toBe('not_a_pptx');
    }
  });

  it('sldIdLst 引用了 rels 里不存在的 rId 时报 not_a_pptx', () => {
    const raw = unzipSync(buildPptx(outOfOrderSpec));
    const rels = strFromU8(raw['ppt/_rels/presentation.xml.rels'] ?? new Uint8Array());
    const tampered = { ...raw };
    tampered['ppt/_rels/presentation.xml.rels'] = strToU8(
      rels.replace(/Id="rId2"/g, 'Id="rId9999"'),
    );

    try {
      readSlideOrder(unzipPptx(zipSync(tampered)));
      expect.unreachable('应当抛出 PptxParseError');
    } catch (err) {
      expect(err).toBeInstanceOf(PptxParseError);
      expect((err as PptxParseError).code).toBe('not_a_pptx');
    }
  });
});

describe('PARSE-02 —— 确定性', () => {
  it('同一输入两次解析结果完全一致', () => {
    const bytes = buildPptx(hiddenSlideSpec());

    expect(readSlideOrder(unzipPptx(bytes))).toEqual(readSlideOrder(unzipPptx(bytes)));
  });
});
