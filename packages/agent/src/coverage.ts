/**
 * AGENT-08 纯代码校验工具（§3.4 / §5.7 / §5.11）。
 *
 * - 源材料收集：只接受节点 pageSpan 与合法 evidence 指向的原页块，跳过空块与其他文档；
 * - 段覆盖率：J = |T_段 ∩ T_页| / |T_段|，J ≥ 0.3 视为有依据；段内无术语时按无依据处理
 *   （D10 保守口径：分母为 0 不视为达标）；
 * - sourceCoverage = 有依据段数 / 总段数，由代码计算，绝不采信模型自报值；
 * - 证据白名单：模型只能引用源材料里真实存在的 page + block；
 * - 可朗读纯文本：清除 Markdown 标题/列表/强调/代码/链接结构，保留术语、数学符号与标点。
 */
import type { BlockKind, DocBlock, DocPage, Evidence } from '@examgraph/schema';

export const SECTION_TERM_HIT_THRESHOLD = 0.3;

export interface TermEntry {
  term: string;
  def?: string;
}

export interface SourceBlock {
  docId: string;
  page: number;
  blockId: string;
  kind: BlockKind;
  role?: string;
  text: string;
  latex?: string;
  speech?: string;
}

export interface SourceMaterial {
  docId: string;
  blocks: SourceBlock[];
  allowedRefs: Map<number, Set<string>>;
  sourceText: string;
}

export interface NodeSourceLocator {
  pageSpan: { docId: string; from: number; to: number };
  evidence?: readonly Evidence[];
}

export interface RawEvidenceItem {
  page: number;
  blocks: readonly string[];
  docId?: string;
}

export interface SectionCoverage {
  sectionId: string;
  terms: string[];
  hitTerms: string[];
  ratio: number;
  anchored: boolean;
}

export interface CoverageReport {
  sections: SectionCoverage[];
  sourceCoverage: number;
  anchoredCount: number;
  totalSections: number;
  unanchoredSectionIds: string[];
}

export interface CoverageSectionInput {
  id: string;
  title?: string;
  body: string;
}

function normalizeForMatch(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase();
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function blockText(block: DocBlock): string {
  if (block.kind === 'image') {
    const caption = block.caption?.trim() ?? '';
    const keyTerms = (block.keyTerms ?? []).map((item) => item.trim()).filter((item) => item !== '');
    return [caption, keyTerms.join('、')].filter((part) => part !== '').join(' ');
  }
  if (block.kind === 'formula') {
    return (
      block.text.trim() ||
      block.speech?.trim() ||
      block.latex?.trim() ||
      ''
    );
  }
  return block.text.trim();
}

/** 从 DocPage[] 收集节点可引用的原页块；pageSpan 与 evidence 页合并，其他文档/空块忽略。 */
export function collectSourceMaterial(
  node: NodeSourceLocator,
  pages: readonly DocPage[],
): SourceMaterial {
  const docId = node.pageSpan.docId;
  const wanted = new Set<number>();
  for (let page = node.pageSpan.from; page <= node.pageSpan.to; page += 1) wanted.add(page);
  for (const evidence of node.evidence ?? []) {
    if (evidence.docId === docId) wanted.add(evidence.page);
  }
  const selected = pages
    .filter((page) => page.docId === docId && wanted.has(page.page))
    .sort((a, b) => a.page - b.page);
  const blocks: SourceBlock[] = [];
  const allowedRefs = new Map<number, Set<string>>();
  for (const page of selected) {
    for (const block of page.blocks) {
      const text = blockText(block);
      if (text === '') continue;
      const item: SourceBlock = {
        docId,
        page: page.page,
        blockId: block.id,
        kind: block.kind,
        text,
        ...(block.role === undefined ? {} : { role: block.role }),
        ...(block.latex === undefined || block.latex.trim() === ''
          ? {}
          : { latex: block.latex }),
        ...(block.speech === undefined || block.speech.trim() === ''
          ? {}
          : { speech: block.speech }),
      };
      blocks.push(item);
      let refs = allowedRefs.get(page.page);
      if (refs === undefined) {
        refs = new Set<string>();
        allowedRefs.set(page.page, refs);
      }
      refs.add(block.id);
    }
  }
  const sourceText = blocks
    .map(
      (block) =>
        `[doc=${block.docId} page=${block.page} block=${block.blockId} kind=${block.kind}${
          block.role === undefined ? '' : ` role=${block.role}`
        }]\n${block.text}`,
    )
    .join('\n\n');
  return { docId, blocks, allowedRefs, sourceText };
}

/** 合并节点术语与全课程术语表，忽略长度 < 2 的条目并按规范化术语去重。 */
export function buildGlossaryTerms(entries: readonly TermEntry[]): TermEntry[] {
  const seen = new Set<string>();
  const out: TermEntry[] = [];
  for (const entry of entries) {
    const term = entry.term.trim();
    if (codePointLength(term) < 2) continue;
    const key = normalizeForMatch(term);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    const def = entry.def?.trim() ?? '';
    out.push(def === '' ? { term } : { term, def });
  }
  return out;
}

export function extractSectionTerms(text: string, glossary: readonly TermEntry[]): string[] {
  const normalized = normalizeForMatch(text);
  if (normalized === '') return [];
  const terms: string[] = [];
  for (const entry of glossary) {
    const term = entry.term.trim();
    if (codePointLength(term) < 2) continue;
    const key = normalizeForMatch(term);
    if (key === '' || terms.includes(term)) continue;
    if (normalized.includes(key)) terms.push(term);
  }
  return terms;
}

export function computeSectionCoverage(
  text: string,
  sourceText: string,
  glossary: readonly TermEntry[],
): Omit<SectionCoverage, 'sectionId'> {
  const terms = extractSectionTerms(text, glossary);
  const normalizedSource = normalizeForMatch(sourceText);
  const hitTerms = terms.filter((term) => normalizedSource.includes(normalizeForMatch(term)));
  const ratio = terms.length === 0 ? 0 : hitTerms.length / terms.length;
  const anchored = terms.length > 0 && ratio >= SECTION_TERM_HIT_THRESHOLD;
  return { terms, hitTerms, ratio, anchored };
}

export function computeSourceCoverage(
  sections: readonly CoverageSectionInput[],
  sourceText: string,
  glossary: readonly TermEntry[],
): CoverageReport {
  const reports: SectionCoverage[] = sections.map((section) => {
    const text = `${section.title ?? ''}\n${section.body}`;
    return { sectionId: section.id, ...computeSectionCoverage(text, sourceText, glossary) };
  });
  const anchored = reports.filter((item) => item.anchored);
  return {
    sections: reports,
    sourceCoverage: reports.length === 0 ? 0 : anchored.length / reports.length,
    anchoredCount: anchored.length,
    totalSections: reports.length,
    unanchoredSectionIds: reports.filter((item) => !item.anchored).map((item) => item.sectionId),
  };
}

function accumulateRawEvidence(
  items: readonly RawEvidenceItem[],
  docId: string,
  refs: ReadonlyMap<number, ReadonlySet<string>>,
): Evidence[] {
  const pages: number[] = [];
  const byPage = new Map<number, string[]>();
  for (const item of items) {
    if (item.docId !== undefined && item.docId !== docId) continue;
    const allowed = refs.get(item.page);
    if (allowed === undefined) continue;
    let blocks = byPage.get(item.page);
    if (blocks === undefined) {
      blocks = [];
      byPage.set(item.page, blocks);
      pages.push(item.page);
    }
    for (const blockId of item.blocks) {
      if (!allowed.has(blockId) || blocks.includes(blockId)) continue;
      blocks.push(blockId);
    }
  }
  const out: Evidence[] = [];
  for (const page of pages) {
    const blocks = byPage.get(page) ?? [];
    if (blocks.length === 0) continue;
    out.push({ docId, page, blocks });
  }
  return out;
}

/** 过滤模型返回的 page+blocks 证据，只保留 refs 中真实存在的引用，并按页合并去重。 */
export function normalizeRawEvidence(
  items: readonly RawEvidenceItem[],
  docId: string,
  refs: ReadonlyMap<number, ReadonlySet<string>>,
): Evidence[] {
  return accumulateRawEvidence(items, docId, refs);
}

/** 过滤已带 docId 的 Evidence，规则与 normalizeRawEvidence 一致。 */
export function filterLegalEvidence(
  evidence: readonly Evidence[],
  docId: string,
  refs: ReadonlyMap<number, ReadonlySet<string>>,
): Evidence[] {
  return accumulateRawEvidence(
    evidence.map((item) => ({ page: item.page, blocks: item.blocks, docId: item.docId })),
    docId,
    refs,
  );
}

/**
 * 把可能带 Markdown 结构标记的文本清理为可朗读纯文本。
 * 只移除结构标记（标题/列表/引用/围栏/强调/行内代码/链接），不删除普通数学运算符与标点。
 */
export function sanitizeSpeakableText(input: string): string {
  let text = input.replace(/\r\n?/g, '\n');
  // 围栏代码块：去围栏行，保留内容
  text = text.replace(/^\s*(?:```|~~~)[^\n]*$/gm, '');
  // 标题 / 引用 / 分割线 / 列表标记
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s{0,3}>\s?/gm, '');
  text = text.replace(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/gm, '');
  text = text.replace(/^\s{0,3}(?:[-+*]|\d+[.)])\s+/gm, '');
  // 图片与链接
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  // 行内代码
  text = text.replace(/`+([^`]*)`+/g, '$1');
  // 粗体 / 删除线 / 斜体（仅匹配包裹性的强调语法，避免误伤 a*b、x_1）
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  text = text.replace(/__([^_\n]+)__/g, '$1');
  text = text.replace(/~~([^~\n]+)~~/g, '$1');
  text = text.replace(/(^|[^\w*])\*([^\s*][^*\n]*?)\*(?![\w*])/g, '$1$2');
  text = text.replace(/(^|[^\w_])_([^\s_][^_\n]*?)_(?![\w_])/g, '$1$2');
  // 合并空白与换行
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line !== '')
    .join(' ')
    .trim();
}

/** 是否残留 Markdown 结构标记（标题、列表、强调、行内/围栏代码等）。 */
export function hasMarkdownStructure(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
    if (/^\s{0,3}(?:[-+*]|\d+[.)])\s+/.test(line)) return true;
    if (/^\s{0,3}>\s?/.test(line)) return true;
    if (/^\s*(?:```|~~~)/.test(line)) return true;
    if (/`[^`]+`/.test(line)) return true;
    if (/\*\*[^*]+\*\*/.test(line) || /__[^_]+__/.test(line)) return true;
    if (/(^|[^\w*])\*[^\s*][^*\n]*\*(?![\w*])/.test(line)) return true;
    if (/(^|[^\w_])_[^\s_][^_\n]*_(?![\w_])/.test(line)) return true;
  }
  return false;
}
