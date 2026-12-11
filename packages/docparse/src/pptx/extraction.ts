/**
 * PARSE-04 —— 供 S3（知识点抽取）使用的确定性输入。
 *
 * 只做拼接：正文与备注都保留 `docId/page/blockId`，任何展示文本都能回到原块。
 * 结构化片段供调用方按章节分组，字符串渲染供直接拼 prompt。
 */
import type { BlockRole, DocBlock, DocPage } from '@examgraph/schema';

export interface ExtractionSegment {
  docId: string;
  /** 1-based 页号 */
  page: number;
  blockId: string;
  kind: DocBlock['kind'];
  role?: BlockRole;
  text: string;
}

/**
 * 按页、块在 DocPage.blocks 中的顺序生成片段。
 * 无正文的块（纯图片且尚无 VLM 图注）不会进入抽取输入。
 */
export function buildExtractionSegments(pages: readonly DocPage[]): ExtractionSegment[] {
  const out: ExtractionSegment[] = [];
  for (const page of pages) {
    for (const block of page.blocks) {
      if (block.text.trim() === '') continue;
      const segment: ExtractionSegment = {
        docId: page.docId,
        page: page.page,
        blockId: block.id,
        kind: block.kind,
        text: block.text,
      };
      if (block.role !== undefined) segment.role = block.role;
      out.push(segment);
    }
  }
  return out;
}

/** 每个片段一个带页/块引用的头行，正文原样保留在下一段 */
export function renderExtractionInput(segments: readonly ExtractionSegment[]): string {
  return segments
    .map((s) => {
      const role = s.role === undefined ? '' : ` role=${s.role}`;
      return `[doc=${s.docId} page=${s.page} block=${s.blockId} kind=${s.kind}${role}]\n${s.text}`;
    })
    .join('\n\n');
}
