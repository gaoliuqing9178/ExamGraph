/**
 * PARSE-11 AC2 —— 畸形与大输入回归夹具（纯函数，零 node:* 依赖，符合 ADR-3）。
 *
 * 覆盖 task 3 的四类样本：
 * 1. 空 ZIP / 损坏 ZIP / 旧格式 .ppt；
 * 2. 只有 presentation.xml 无 presentation.xml.rels；
 * 3. 超长文本（> 100,000 字符，含中文、拉丁与 XML 实体）；
 * 4. 190 张图片（触发单课 120 次 VLM 图注上限降级）。
 */
import { strToU8, unzipSync, zipSync } from 'fflate';

import { buildPptx, shapes } from '../../testing/pptx-builder.js';
import type { SlideSpec } from '../../testing/pptx-builder.js';

const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1, 0, 0, 0));

/** 超长文本夹具总字符下限 */
export const LONG_TEXT_MIN_CHARS = 100_000;
/** 多图压力夹具图片总数（超过 VLM 单课 120 上限） */
export const MANY_IMAGES_COUNT = 190;

/** 1a. 空 ZIP：合法 ZIP 归档但没有任何部件 */
export function buildEmptyZipFixture(): Uint8Array {
  return zipSync({}, { mtime: FIXED_MTIME });
}

/** 1b. 损坏 ZIP：截断的 ZIP 头字节，解压必失败 */
export function buildCorruptZipFixture(): Uint8Array {
  return Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0xff, 0xde, 0xad, 0xbe, 0xef]);
}

/** 1c. OLE2 魔数头，模拟旧格式 .ppt */
export function buildLegacyPptFixture(): Uint8Array {
  return Uint8Array.from([
    0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
}

/** 2. 只有 presentation.xml（及 slide1.xml）但缺少 presentation.xml.rels */
export function buildXmlWithoutRelsFixture(): Uint8Array {
  const valid = buildPptx({
    title: '缺少 rels 夹具',
    order: [1],
    slides: [{ fileIndex: 1, shapes: [shapes.title(2, '孤立页')] }],
  });
  const entries = unzipSync(valid);
  delete entries['ppt/_rels/presentation.xml.rels'];
  return zipSync(entries, { mtime: FIXED_MTIME });
}

export interface LongTextFixture {
  bytes: Uint8Array;
  expectedPages: number;
  sentinelStart: string;
  sentinelEnd: string;
}

/** 3. 超长文本 PPTX：5 页，每页 25,000+ 字符（合计 > 125,000 字符），含中英文与转义符号 */
export function buildLongTextPptxFixture(): LongTextFixture {
  const sentinelStart = 'LONG_TEXT_START_SENTINEL';
  const sentinelEnd = 'LONG_TEXT_END_SENTINEL';
  const unit = '计算机网络与分布式系统考点复习：TCP/IP & HTTP <200 OK> "滑动窗口"；';
  const longParagraph = unit.repeat(400); // ~20,400 chars per paragraph
  const pageCount = 5;

  const slides: SlideSpec[] = [];
  const order: number[] = [];
  for (let i = 1; i <= pageCount; i += 1) {
    order.push(i);
    const prefix = i === 1 ? `${sentinelStart} ` : '';
    const suffix = i === pageCount ? ` ${sentinelEnd}` : '';
    slides.push({
      fileIndex: i,
      shapes: [
        shapes.title(2, `超长文本测试第 ${i} 页`),
        shapes.body(3, [`${prefix}${longParagraph}${suffix}`, `第 ${i} 页补充段落：${unit.repeat(80)}`]),
      ],
    });
  }

  return {
    bytes: buildPptx({ title: '超长文本夹具', order, slides }),
    expectedPages: pageCount,
    sentinelStart,
    sentinelEnd,
  };
}

export interface ManyImagesFixture {
  bytes: Uint8Array;
  expectedPages: number;
  imageCount: number;
}

/**
 * 4. 190 张图片 PPTX：每页 5 张独立图片，共 38 页（纯图页，全部满足 VLM 触发条件 ③），
 * 用于验证大输入解析不崩且单课 VLM 上限稳定收敛在 120 次。
 */
export function buildManyImagesPptxFixture(imageCount: number = MANY_IMAGES_COUNT): ManyImagesFixture {
  const perPage = 5;
  const pageCount = Math.ceil(imageCount / perPage);
  const slides: SlideSpec[] = [];
  const order: number[] = [];

  let remaining = imageCount;
  for (let page = 1; page <= pageCount; page += 1) {
    order.push(page);
    const countOnPage = Math.min(perPage, remaining);
    remaining -= countOnPage;

    const slideShapes = [];
    for (let slot = 0; slot < countOnPage; slot += 1) {
      // 给定递增宽度，确保每张图面积不同、排序确定且全部合法落在 [0,1]
      const x = 400_000 + slot * 2_200_000;
      const y = 800_000;
      const cx = 1_600_000 + slot * 80_000;
      const cy = 2_400_000 + (page % 5) * 200_000;
      slideShapes.push(shapes.image(10 + slot, x, y, cx, cy));
    }
    slides.push({ fileIndex: page, shapes: slideShapes });
  }

  return {
    bytes: buildPptx({ title: `${imageCount} 张图片夹具`, order, slides }),
    expectedPages: pageCount,
    imageCount,
  };
}

/** 构造含指定畸形 XML 页的 PPTX，供 PARSE-09/11 回归共用 */
export function buildMalformedSlideFixture(
  totalPages: number,
  malformedPages: readonly number[],
): Uint8Array {
  const slides: SlideSpec[] = [];
  const order: number[] = [];
  for (let i = 1; i <= totalPages; i += 1) {
    order.push(i);
    slides.push({
      fileIndex: i,
      shapes: [shapes.title(2, `页 ${i}`), shapes.body(3, [`页 ${i} 正文`])],
    });
  }
  const entries = unzipSync(buildPptx({ title: '局部畸形页夹具', order, slides }));
  for (const pageNo of malformedPages) {
    const key = `ppt/slides/slide${pageNo}.xml`;
    if (entries[key] !== undefined) {
      entries[key] = strToU8('<p:sld><p:cSld><p:spTree><broken');
    }
  }
  return zipSync(entries, { mtime: FIXED_MTIME });
}
