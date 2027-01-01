/**
 * PARSE-04 —— 备注页（notesSlide）抽取。
 *
 * 老师的口述重点常常只在备注里，所以备注必须是**可引用**的块：
 * 留在本页 blocks 中，`kind` 与 `role` 同为 `note`，专用 `order=-1`，
 * 由消费方排除出正文阅读与朗读（§3.2 规则 2，D1 裁决）。
 */
import type { DocBlock } from '@examgraph/schema';

import { resolvePartPath, tryReadRelationships } from './rels.js';
import { extractText } from './shapes.js';
import type { ParseWarning } from './shapes.js';
import type { PptxPackage } from './unzip.js';
import { asArray, child, parseXml, path, validateXml } from './xml.js';
import type { XmlNode } from './xml.js';

/** 备注页里这些占位符不是老师的口述正文 */
const NON_BODY_PLACEHOLDERS = new Set(['sldNum', 'hdr', 'ftr', 'dt']);

export interface SlideNotesResult {
  /** 有有效备注正文时返回单个块；无备注/只有页码占位符时为 undefined */
  block?: DocBlock;
  warnings: ParseWarning[];
}

/**
 * 读取一张幻灯片的备注。
 *
 * 判定按“有效正文”而不是 notesSlide 部件数量：真实课件里大量备注页只含 sldNum 占位符。
 */
export function readSlideNotes(
  pkg: PptxPackage,
  slidePath: string,
  page: number,
): SlideNotesResult {
  const warnings: ParseWarning[] = [];
  const relsResult = tryReadRelationships(pkg, slidePath);
  if (relsResult.error !== undefined) {
    warnings.push({ code: 'notes_unreadable', page, message: relsResult.error });
    return { warnings };
  }
  const notesRel = [...relsResult.rels.values()].find((r) => r.type.endsWith('/notesSlide'));
  if (notesRel === undefined) return { warnings };

  const slideDir = slidePath.slice(0, slidePath.lastIndexOf('/'));
  const notesPath = resolvePartPath(slideDir, notesRel.target);
  const xml = pkg.text(notesPath);
  if (xml === undefined) {
    warnings.push({
      code: 'notes_unreadable',
      page,
      message: `备注关系指向的部件 ${notesPath} 不在包内`,
    });
    return { warnings };
  }

  const validity = validateXml(xml);
  if (!validity.ok) {
    warnings.push({
      code: 'notes_unreadable',
      page,
      message: `备注页 ${notesPath} XML 损坏：${validity.message}`,
    });
    return { warnings };
  }

  let notesDoc: XmlNode;
  try {
    notesDoc = parseXml(xml);
  } catch (err) {
    warnings.push({
      code: 'notes_unreadable',
      page,
      message: `备注页 ${notesPath} 解析失败：${(err as Error).message}`,
    });
    return { warnings };
  }

  const tree = path(notesDoc, 'p:notes', 'p:cSld', 'p:spTree');
  if (tree === undefined) {
    warnings.push({ code: 'notes_unreadable', page, message: `备注页 ${notesPath} 缺少 p:spTree` });
    return { warnings };
  }

  const lines: string[] = [];
  let noteId: string | undefined;

  for (const sp of asArray(child(tree, 'p:sp'))) {
    const phType = path(sp, 'p:nvSpPr', 'p:nvPr', 'p:ph');
    const type =
      typeof phType === 'object' && phType !== null
        ? (phType as Record<string, unknown>)['@_type']
        : undefined;
    if (typeof type === 'string' && NON_BODY_PLACEHOLDERS.has(type)) continue;

    const { text } = extractText(child(sp, 'p:txBody'));
    if (text.trim() === '') continue;
    lines.push(text);

    if (noteId === undefined) {
      const idNode = path(sp, 'p:nvSpPr', 'p:cNvPr');
      const id =
        typeof idNode === 'object' && idNode !== null
          ? (idNode as Record<string, unknown>)['@_id']
          : undefined;
      noteId = typeof id === 'string' ? id : undefined;
    }
  }

  if (lines.length === 0) return { warnings };

  // D2-1：备注没有可绘制位置；省略 bbox，消费方不得据此高亮。
  const block: DocBlock = {
    id: `note!sp${noteId ?? '?'}`,
    kind: 'note',
    role: 'note',
    text: lines.join('\n'),
    order: -1,
  };

  return { block, warnings };
}
