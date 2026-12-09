/**
 * PARSE-03/04/06 的解析入口：字节 → DocPage[]（含备注块与阅读顺序）。
 *
 * 页序与尺寸由 PARSE-02 的 readSlideOrder 提供；本层只负责逐页抽块。
 * 单页失败不丢弃其余页：该页保留原页号，依赖块的消费方按 partial 处理。
 */
import type { DocPage } from '@examgraph/schema';

import { readSlideNotes } from './notes.js';
import { readSlideOrder } from './order.js';
import type { SlideOrder } from './order.js';
import { applyReadingOrder } from './reading-order.js';
import { readSlideShapes } from './shapes.js';
import type { ParseWarning } from './shapes.js';
import { unzipPptx } from './unzip.js';

export interface ParsePptxOptions {
  /** 缺省为 `doc`；调用方应传课程内的稳定文档 id */
  docId?: string;
}

export interface ParsedPresentation {
  pages: DocPage[];
  warnings: ParseWarning[];
  /** 页序、sldSz 与隐藏页信息，供后续 PARSE-07 复用 */
  order: SlideOrder;
}

const EMU_PER_PT = 12700;

function hasTextLayer(blocks: readonly DocPage['blocks'][number][]): boolean {
  return blocks.some(
    (b) =>
      b.kind !== 'image' && b.kind !== 'chart' && b.kind !== 'note' && b.text.trim() !== '',
  );
}

export function parsePptx(bytes: Uint8Array, options: ParsePptxOptions = {}): ParsedPresentation {
  const pkg = unzipPptx(bytes);
  const order = readSlideOrder(pkg);
  const docId = options.docId ?? 'doc';
  const widthPt = order.slideWidthEmu / EMU_PER_PT;
  const heightPt = order.slideHeightEmu / EMU_PER_PT;

  const warnings: ParseWarning[] = [];
  const pages: DocPage[] = [];

  for (const slide of order.slides) {
    const shapes = readSlideShapes(
      pkg,
      slide.path,
      slide.position,
      order.slideWidthEmu,
      order.slideHeightEmu,
    );
    const notes = readSlideNotes(pkg, slide.path, slide.position);
    warnings.push(...shapes.warnings, ...notes.warnings);

    // PARSE-06：标题前缀、y 分桶、桶内 x，备注保持 order=-1 并排除出正文序列
    const blocks = applyReadingOrder([
      ...shapes.blocks,
      ...(notes.block === undefined ? [] : [notes.block]),
    ]);

    pages.push({
      docId,
      page: slide.position,
      kind: 'pptx',
      width: widthPt,
      height: heightPt,
      hasTextLayer: hasTextLayer(blocks),
      blocks,
    });
  }

  warnings.sort(
    (a, b) => a.page - b.page || a.code.localeCompare(b.code) || (a.blockId ?? '').localeCompare(b.blockId ?? ''),
  );

  return { pages, warnings, order };
}
