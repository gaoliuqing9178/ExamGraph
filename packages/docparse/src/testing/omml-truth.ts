/**
 * PARSE-05 AC1 真值的独立枚举器。
 *
 * 刻意不复用 pptx/formula.ts 与 shapes.ts：直接在可见幻灯片的 XML 原文字符串上做标签扫描，
 * 清点 m:oMath（排除 m:oMathPara / m:oMathPr），并按文档序拼出每个**顶层** oMath 的
 * m:t 线性文本。mc:Fallback 里的 oMath 不计真值 —— 规格 §5.3 要求优先取 mc:Choice。
 *
 * 页范围（可见页与页号）复用 PARSE-02 已独立验收的 readSlideOrder。
 */
import { readSlideOrder } from '../pptx/order.js';
import { unzipPptx } from '../pptx/unzip.js';

export interface OMathTruthPage {
  page: number;
  /** 顶层、m:t 非空且不在 mc:Fallback 内的 oMath 线性文本（文档序） */
  texts: string[];
  /** 本页全部 m:oMath 出现次数（含 Fallback、嵌套与空公式） */
  occurrences: number;
  /** 其中位于 mc:Fallback 内的次数 */
  fallbackOccurrences: number;
}

export interface OMathTruth {
  pages: OMathTruthPage[];
  /** 真值总数（顶层 + 非空 + 非 Fallback） */
  total: number;
  occurrences: number;
  fallbackOccurrences: number;
}

/** `<m:oMath ...>` / `<m:oMath/>` / `</m:oMath>`；`<m:oMathPara` 与 `<m:oMathPr` 不会命中 */
const OMATH_TOKEN = /<m:oMath(?:\s[^>]*?)?(\/?)>|<\/m:oMath>/g;
const FALLBACK_BLOCK = /<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g;
const MATH_TEXT = /<m:t(?:\s[^>]*?)?>([^<]*)<\/m:t>/g;

function decodeEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function fallbackRanges(xml: string): Array<readonly [number, number]> {
  const ranges: Array<readonly [number, number]> = [];
  FALLBACK_BLOCK.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FALLBACK_BLOCK.exec(xml)) !== null) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}

function inRanges(ranges: ReadonlyArray<readonly [number, number]>, index: number): boolean {
  return ranges.some(([start, end]) => index >= start && index < end);
}

/** oMath 内部片段里的 m:t 按文档序拼接（与解析端同口径：不解码前先取原文再解码实体） */
function linearText(inner: string): string {
  const parts: string[] = [];
  MATH_TEXT.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MATH_TEXT.exec(inner)) !== null) {
    parts.push(decodeEntities(match[1] ?? ''));
  }
  return parts.join('');
}

function scanSlide(xml: string): Omit<OMathTruthPage, 'page'> {
  const ranges = fallbackRanges(xml);
  const stack: Array<{ start: number; inFallback: boolean }> = [];
  const texts: string[] = [];
  let occurrences = 0;
  let fallbackOccurrences = 0;

  OMATH_TOKEN.lastIndex = 0;
  let token: RegExpExecArray | null;
  while ((token = OMATH_TOKEN.exec(xml)) !== null) {
    if (token[0].startsWith('</')) {
      const open = stack.pop();
      if (open === undefined || stack.length > 0) continue; // 嵌套 oMath 归入外层
      if (open.inFallback) continue;
      const text = linearText(xml.slice(open.start, token.index));
      if (text.trim() !== '') texts.push(text);
      continue;
    }

    occurrences += 1;
    const inFallback = inRanges(ranges, token.index);
    if (inFallback) fallbackOccurrences += 1;
    // 自闭合 <m:oMath/> 没有 m:t，不计真值
    if (token[1] !== '/') stack.push({ start: token.index, inFallback });
  }

  return { texts, occurrences, fallbackOccurrences };
}

/** 枚举一份 PPTX 的公式真值 */
export function enumerateOMathTruth(bytes: Uint8Array): OMathTruth {
  const pkg = unzipPptx(bytes);
  const order = readSlideOrder(pkg);

  const pages: OMathTruthPage[] = [];
  let total = 0;
  let occurrences = 0;
  let fallbackOccurrences = 0;

  for (const slide of order.slides) {
    const xml = pkg.text(slide.path);
    if (xml === undefined) continue;
    const scanned = scanSlide(xml);
    pages.push({ page: slide.position, ...scanned });
    total += scanned.texts.length;
    occurrences += scanned.occurrences;
    fallbackOccurrences += scanned.fallbackOccurrences;
  }

  return { pages, total, occurrences, fallbackOccurrences };
}
