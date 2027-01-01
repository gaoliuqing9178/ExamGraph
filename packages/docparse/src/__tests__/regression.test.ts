/**
 * PARSE-11 AC2 —— 畸形输入与大输入回归测试（可移植包内，零 node:* 依赖）。
 *
 * 覆盖四类夹具（feature_list.json PARSE-11 task 3 & AC2）：
 * 1. 空 ZIP / 损坏 ZIP / 旧格式 .ppt → 结构化不可恢复错误（415 UNSUPPORTED_FORMAT）；
 * 2. 只有 XML 无 rels → 结构化不可恢复错误（missing_relationships → 415 UNSUPPORTED_FORMAT）；
 * 3. 超长文本 → 完整解析不截断、不抛异常、坐标合法且通过 DocPageSchema；
 * 4. 190 张图片 → 完整抽取 190 个可引用 image 块，VLM 图注按单课 120 上限预算降级，无未捕获异常。
 */
import { DocPageSchema } from '@examgraph/schema';
import { describe, expect, it, vi } from 'vitest';

import {
  VLM_CALL_LIMIT,
  captionImages,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  parsePptx,
  summarizePageHealth,
} from '../index.js';
import type { ImageCaptionAdapter } from '../index.js';
import {
  LONG_TEXT_MIN_CHARS,
  MANY_IMAGES_COUNT,
  buildCorruptZipFixture,
  buildEmptyZipFixture,
  buildLegacyPptFixture,
  buildLongTextPptxFixture,
  buildManyImagesPptxFixture,
  buildXmlWithoutRelsFixture,
} from './fixtures/malformed.js';

describe('PARSE-11 AC2 —— 畸形输入返回可定位的结构化错误', () => {
  it('空 ZIP、损坏 ZIP 与 .ppt 旧格式返回稳定可映射的 415 诊断，无未捕获崩溃', () => {
    const cases = [
      { name: '空 ZIP', bytes: buildEmptyZipFixture(), reason: 'not_a_pptx' },
      { name: '损坏 ZIP', bytes: buildCorruptZipFixture(), reason: 'corrupt_zip' },
      { name: '旧格式 .ppt', bytes: buildLegacyPptFixture(), reason: 'legacy_ppt' },
    ] as const;

    for (const item of cases) {
      let caught: unknown;
      try {
        parsePptx(item.bytes, { docId: item.name });
      } catch (err) {
        caught = err;
      }

      expect(isUnrecoverableParseError(caught), item.name).toBe(true);
      const api = mapParseErrorToApi(caught);
      expect(api?.httpStatus, item.name).toBe(415);
      expect(api?.reason, item.name).toBe(item.reason);
      expect(api?.body.error.code, item.name).toBe('UNSUPPORTED_FORMAT');
      expect(api?.body.error.retryable, item.name).toBe(false);
    }
  });

  it('只有 presentation.xml 没有 presentation.xml.rels 返回 missing_relationships 诊断', () => {
    let caught: unknown;
    try {
      parsePptx(buildXmlWithoutRelsFixture(), { docId: 'xml-no-rels' });
    } catch (err) {
      caught = err;
    }

    expect(isUnrecoverableParseError(caught)).toBe(true);
    const api = mapParseErrorToApi(caught);
    expect(api?.httpStatus).toBe(415);
    expect(api?.reason).toBe('missing_relationships');
    expect(api?.body.error.code).toBe('UNSUPPORTED_FORMAT');
    expect(api?.body.error.details?.['reason']).toBe('missing_relationships');
  });
});

describe('PARSE-11 AC2 —— 合法大输入仍可完整完成或按预算降级', () => {
  it('超长文本 PPTX 完整解析且坐标与 schema 全部合法', () => {
    const fixture = buildLongTextPptxFixture();
    const parsed = parsePptx(fixture.bytes, { docId: 'long-text' });

    expect(parsed.pages).toHaveLength(fixture.expectedPages);
    expect(parsed.pages.every((p) => DocPageSchema.safeParse(p).success)).toBe(true);

    const totalChars = parsed.pages.reduce(
      (sum, page) => sum + page.blocks.reduce((acc, b) => acc + b.text.length, 0),
      0,
    );
    expect(totalChars).toBeGreaterThanOrEqual(LONG_TEXT_MIN_CHARS);
    expect(parsed.pages[0]?.blocks.some((b) => b.text.includes(fixture.sentinelStart))).toBe(true);
    expect(
      parsed.pages.at(-1)?.blocks.some((b) => b.text.includes(fixture.sentinelEnd)),
    ).toBe(true);

    const health = summarizePageHealth(parsed.pages);
    expect(health.failedCount).toBe(0);
    expect(health.partialPages).toEqual([]);
  });

  it('190 张图片 PPTX 全部产出可引用 image 块，VLM 图注按 120 上限预算降级', async () => {
    const fixture = buildManyImagesPptxFixture(MANY_IMAGES_COUNT);
    const parsed = parsePptx(fixture.bytes, { docId: 'many-images' });

    expect(parsed.pages).toHaveLength(fixture.expectedPages);
    expect(parsed.pages.every((p) => DocPageSchema.safeParse(p).success)).toBe(true);

    const imageBlocks = parsed.pages.flatMap((p) => p.blocks.filter((b) => b.kind === 'image'));
    expect(imageBlocks).toHaveLength(MANY_IMAGES_COUNT);
    for (const block of imageBlocks) {
      expect(block.bbox).toBeDefined();
      expect(block.bbox?.x0).toBeGreaterThanOrEqual(0);
      expect(block.bbox?.x1).toBeLessThanOrEqual(1);
      expect(block.bbox?.y0).toBeGreaterThanOrEqual(0);
      expect(block.bbox?.y1).toBeLessThanOrEqual(1);
    }

    const captionFn = vi.fn(async (req: { page: number; blockId: string }) => ({
      caption: `固定图注 p${req.page}-${req.blockId}`,
      keyTerms: ['示意图', `页${req.page}`],
      type: 'diagram',
    }));
    const adapter: ImageCaptionAdapter = { caption: captionFn };
    const captioned = await captionImages(parsed.pages, adapter);

    expect(captioned.candidateCount).toBe(MANY_IMAGES_COUNT);
    expect(captionFn).toHaveBeenCalledTimes(VLM_CALL_LIMIT);
    expect(captioned.results).toHaveLength(VLM_CALL_LIMIT);

    const outImages = captioned.pages.flatMap((p) => p.blocks.filter((b) => b.kind === 'image'));
    expect(outImages).toHaveLength(MANY_IMAGES_COUNT);
    expect(outImages.filter((b) => b.caption !== undefined)).toHaveLength(VLM_CALL_LIMIT);
    expect(outImages.filter((b) => b.caption === undefined)).toHaveLength(
      MANY_IMAGES_COUNT - VLM_CALL_LIMIT,
    );
    expect(captioned.pages.every((p) => DocPageSchema.safeParse(p).success)).toBe(true);
  });
});
