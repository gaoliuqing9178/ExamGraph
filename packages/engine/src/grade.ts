/**
 * ENGINE-09 —— 确定性判分纯函数（§5.11）。
 *
 * - 单选：答案键 A/B/C/D，归一化后全等；
 * - 判断：答案键为 "true" / "false"（QuizItemValidatedSchema），输入别名先归一化；
 * - 数值填空：`Math.abs(ans − key) <= tol`（含等号）。显式绝对容差优先；
 *   缺省时取 `max(0.01, |key| × 0.01)`，入库前由 `withDefaultNumericTolerance` 补齐。
 *
 * 纯计算：只依赖 schema 的类型，不读时间、不联网、绝不调用任何模型。
 */
import type { QuizItem } from '@examgraph/schema';

export interface GradeResult {
  correct: boolean;
  explanation: string;
}

/** 缺省绝对容差的下限与相对比例（§5.11 / D3 裁决） */
const DEFAULT_ABS_TOLERANCE = 0.01;
const DEFAULT_REL_TOLERANCE = 0.01;

/** 中文括号统一到 ASCII；全角 （） 已由全角转半角覆盖 */
const BRACKET_MAP: Readonly<Record<string, string>> = {
  '【': '[',
  '】': ']',
  '〔': '(',
  '〕': ')',
};

/**
 * 归一化只消除书写差异：全角转半角、去全部空白、中文括号统一、转小写。
 * 不剥离标点或选项文本，因此「BC」「(B)」这类实质不同的答案仍判错。
 */
export function normalizeAnswer(raw: string): string {
  let out = '';
  for (const ch of raw) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0xff01 && code <= 0xff5e) out += String.fromCodePoint(code - 0xfee0);
    else if (code === 0x3000) out += ' ';
    else out += BRACKET_MAP[ch] ?? ch;
  }
  return out.replace(/\s+/gu, '').toLowerCase();
}

/** 判断题输入别名（归一化后比较），固定集合 */
const TRUE_ALIASES: ReadonlySet<string> = new Set(['true', 't', '对', '正确', '是', '√', '✓', '✔']);
const FALSE_ALIASES: ReadonlySet<string> = new Set([
  'false',
  'f',
  '错',
  '错误',
  '否',
  '×',
  '✗',
  '✘',
  'x',
]);

function canonicalTrueFalse(raw: string): 'true' | 'false' | null {
  const normalized = normalizeAnswer(raw);
  if (TRUE_ALIASES.has(normalized)) return 'true';
  if (FALSE_ALIASES.has(normalized)) return 'false';
  return null;
}

/** 十进制数（可带符号、小数、指数）；不认十六进制、千分位、Infinity / NaN */
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/u;

function parseDecimal(raw: string): number | null {
  const normalized = normalizeAnswer(raw);
  if (!DECIMAL_PATTERN.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** §5.11：缺省绝对容差 = max(0.01, |key| × 0.01)。key=0 → 0.01，key=−200 → 2 */
export function defaultNumericTolerance(key: number): number {
  if (!Number.isFinite(key)) throw new RangeError('数值题标准答案必须是有限数');
  return Math.max(DEFAULT_ABS_TOLERANCE, Math.abs(key) * DEFAULT_REL_TOLERANCE);
}

function numericKeyOf(item: QuizItem): number {
  const key = parseDecimal(item.answerKey);
  if (key === null) throw new RangeError(`数值题 ${item.id} 的 answerKey 不是十进制数`);
  return key;
}

/**
 * 入库前补齐数值题缺省容差（显式容差保持不变）。返回新对象，不修改入参；
 * 补齐后的题目可直接交给 QuizItemValidatedSchema 做强化校验。
 */
export function withDefaultNumericTolerance(item: QuizItem): QuizItem {
  if (item.qtype !== 'numeric_fill' || item.numericTolerance !== undefined) return item;
  return { ...item, numericTolerance: defaultNumericTolerance(numericKeyOf(item)) };
}

function isCorrect(item: QuizItem, answer: string): boolean {
  switch (item.qtype) {
    case 'single_choice': {
      const normalized = normalizeAnswer(answer);
      return normalized !== '' && normalized === normalizeAnswer(item.answerKey);
    }
    case 'true_false': {
      const key = canonicalTrueFalse(item.answerKey);
      if (key === null) throw new RangeError(`判断题 ${item.id} 的 answerKey 必须是 true/false`);
      return canonicalTrueFalse(answer) === key;
    }
    case 'numeric_fill': {
      const key = numericKeyOf(item);
      const tolerance = item.numericTolerance ?? defaultNumericTolerance(key);
      if (!Number.isFinite(tolerance) || tolerance < 0) {
        throw new RangeError(`数值题 ${item.id} 的容差必须是非负有限数`);
      }
      const value = parseDecimal(answer);
      return value !== null && Math.abs(value - key) <= tolerance;
    }
  }
}

/** 确定性判分：同一题同一答案恒得同一结果 */
export function grade(item: QuizItem, answer: string): GradeResult {
  return { correct: isCorrect(item, answer), explanation: item.explanation };
}
