/**
 * MEDIA-02 口播稿生成（§5.8 第 1 步）。
 *
 * 纯规则、确定性、无 IO：输入一份 Lecture（可选源页用于解析 DocBlock.speech），
 * 输出可朗读的分段文本与带 400ms 段间停顿的 SSML。口播稿独立于音频存在，
 * 后续 TTS 合成失败仍可取回文本。
 */
import type { DocBlock, DocPage, Evidence, Lecture } from '@examgraph/schema';

export const SCRIPT_PAUSE_MS = 400;

export type ScriptSegmentKind =
  | 'intro'
  | 'tldr'
  | 'outline'
  | 'workedExample'
  | 'pitfall'
  | 'memoryHook';

export interface ScriptSegment {
  id: string;
  kind: ScriptSegmentKind;
  /** 纯口语文本，不含 Markdown 与 SSML 标记。 */
  text: string;
}

export interface NarrationScript {
  nodeId: string;
  lectureContentHash: string;
  segments: ScriptSegment[];
  /** 分段文本以换行连接，供展示与复制。 */
  text: string;
  /** 段间插入 `<break time="400ms"/>` 的完整 SSML。 */
  ssml: string;
  /** 口播正文 Unicode 字符数（不含 SSML 与分隔换行）。 */
  charCount: number;
}

export interface NarrationScriptOptions {
  /** 节点标题，用于引导语；缺省取首段标题。 */
  title?: string;
  /** 源页，用于在公式缺少 speech 时按证据块取 DocBlock.speech。 */
  pages?: readonly DocPage[];
}

export interface TtsBudgetEstimate {
  chars: number;
  segments: number;
  estimatedAudioMs: number;
}

function stripMarkdown(input: string): string {
  let text = input.replace(/\r\n?/g, '\n');
  text = text.replace(/^\s*(?:```|~~~)[^\n]*$/gm, '');
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s{0,3}>\s?/gm, '');
  text = text.replace(/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/gm, '');
  text = text.replace(/^\s{0,3}(?:[-+*]|\d+[.)])\s+/gm, '');
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/`+([^`]*)`+/g, '$1');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  text = text.replace(/__([^_\n]+)__/g, '$1');
  text = text.replace(/~~([^~\n]+)~~/g, '$1');
  text = text.replace(/(^|[^\w*])\*([^\s*][^*\n]*?)\*(?![\w*])/g, '$1$2');
  text = text.replace(/(^|[^\w_])_([^\s_][^_\n]*?)_(?![\w_])/g, '$1$2');
  // Markdown 反斜杠转义（不触碰公式转换）
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!>])/g, '$1');
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line !== '')
    .join(' ')
    .trim();
}

/** 是否残留 Markdown 结构标记；保留 a*b、x_1、distance-vector 等数学/正文符号。 */
export function hasScriptMarkdown(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
    if (/^\s{0,3}(?:[-+*]|\d+[.)])\s+/.test(line)) return true;
    if (/^\s{0,3}>\s?/.test(line)) return true;
    if (/^\s*(?:```|~~~)/.test(line)) return true;
    if (/^([-*_])(?:\s*\1){2,}\s*$/.test(line.trim())) return true;
    if (/`[^`]+`/.test(line)) return true;
    if (/\*\*[^*]+\*\*/.test(line) || /__[^_]+__/.test(line)) return true;
    if (/~~[^~]+~~/.test(line)) return true;
    if (/!?\[[^\]]*\]\([^)]*\)/.test(line)) return true;
    if (/(^|[^\w*])\*[^\s*][^*\n]*\*(?![\w*])/.test(line)) return true;
    if (/(^|[^\w_])_[^\s_][^_\n]*_(?![\w_])/.test(line)) return true;
  }
  return false;
}

const SYMBOL_WORDS: Readonly<Record<string, string>> = {
  times: '乘以',
  cdot: '乘以',
  ast: '乘以',
  div: '除以',
  pm: '正负',
  mp: '负正',
  le: '小于等于',
  leq: '小于等于',
  ge: '大于等于',
  geq: '大于等于',
  ne: '不等于',
  neq: '不等于',
  approx: '约等于',
  equiv: '恒等于',
  lt: '小于',
  gt: '大于',
  to: '得到',
  rightarrow: '得到',
  Rightarrow: '推出',
  leftarrow: '来自',
  Leftarrow: '由',
  leftrightarrow: '等价于',
  Leftrightarrow: '等价于',
  in: '属于',
  notin: '不属于',
  subset: '包含于',
  subseteq: '包含于',
  supset: '包含',
  cup: '并',
  cap: '交',
  infty: '无穷',
  sum: '求和',
  prod: '连乘',
  int: '积分',
  partial: '偏导',
  nabla: '梯度',
  forall: '任意',
  exists: '存在',
  land: '且',
  lor: '或',
  neg: '非',
  ldots: '省略',
  cdots: '省略',
  dots: '省略',
  percent: '百分之',
  quad: ' ',
  qquad: ' ',
  log: '对数',
  ln: '自然对数',
  sin: '正弦',
  cos: '余弦',
  tan: '正切',
  lim: '极限',
  max: '最大值',
  min: '最小值',
};

const GREEK_WORDS: Readonly<Record<string, string>> = {
  alpha: '阿尔法',
  beta: '贝塔',
  gamma: '伽马',
  delta: '德尔塔',
  epsilon: '艾普西龙',
  varepsilon: '艾普西龙',
  zeta: '泽塔',
  eta: '伊塔',
  theta: '西塔',
  vartheta: '西塔',
  iota: '约塔',
  kappa: '卡帕',
  lambda: '拉姆达',
  mu: '缪',
  nu: '纽',
  xi: '克西',
  pi: '派',
  rho: '柔',
  sigma: '西格玛',
  tau: '陶',
  upsilon: '宇普西龙',
  phi: '斐',
  varphi: '斐',
  chi: '凯',
  psi: '普西',
  omega: '欧米伽',
  Gamma: '伽马',
  Delta: '德尔塔',
  Theta: '西塔',
  Lambda: '拉姆达',
  Xi: '克西',
  Pi: '派',
  Sigma: '西格玛',
  Phi: '斐',
  Psi: '普西',
  Omega: '欧米伽',
};

const UNICODE_OPERATORS: Readonly<Record<string, string>> = {
  '×': '乘以',
  '·': '乘以',
  '÷': '除以',
  '≤': '小于等于',
  '≥': '大于等于',
  '≠': '不等于',
  '≈': '约等于',
  '±': '正负',
  '→': '得到',
  '←': '来自',
  '∞': '无穷',
  '∑': '求和',
  '∏': '连乘',
  '∫': '积分',
  '√': '根号',
  'α': '阿尔法',
  'β': '贝塔',
  'γ': '伽马',
  'δ': '德尔塔',
  'ε': '艾普西龙',
  'θ': '西塔',
  'λ': '拉姆达',
  'μ': '缪',
  'π': '派',
  'ρ': '柔',
  'σ': '西格玛',
  'φ': '斐',
  'ω': '欧米伽',
};

function readGroup(source: string, start: number): [string, number] {
  let index = start;
  while (index < source.length && /\s/u.test(source[index] ?? '')) index += 1;
  if (source[index] !== '{') {
    return [source[index] ?? '', index + 1];
  }
  let depth = 0;
  for (let cursor = index; cursor < source.length; cursor += 1) {
    const ch = source[cursor];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return [source.slice(index + 1, cursor), cursor + 1];
    }
  }
  return [source.slice(index + 1), source.length];
}

function isAddressHyphen(source: string, index: number): boolean {
  let start = index - 1;
  while (start >= 0 && /[0-9A-Fa-f-]/.test(source[start] ?? '')) start -= 1;
  let end = index + 1;
  while (end < source.length && /[0-9A-Fa-f-]/.test(source[end] ?? '')) end += 1;
  if (source.slice(end, end + 3) === '...') end += 3;
  const segment = source.slice(start + 1, end);
  const parts = segment.split('-');
  const okPart = (part: string): boolean =>
    /^[0-9A-Fa-f]{2}$/.test(part) || /^[0-9A-Fa-f]{1,2}\.\.\.$/.test(part);
  return parts.length >= 3 && parts.every(okPart);
}

function isRangeHyphen(source: string, index: number): boolean {
  const left = /([0-9A-Fa-f:.]+)\s*$/.exec(source.slice(0, index))?.[1] ?? '';
  const right = /^\s*([0-9A-Fa-f:.]+)/.exec(source.slice(index + 1))?.[1] ?? '';
  if (left === '' || right === '') return false;
  const ipv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
  if (ipv4.test(left) && ipv4.test(right)) return true;
  const context = source.slice(Math.max(0, index - 40), index).toLowerCase();
  return /\brange\b\s*[:=]?\s*[^=]*$/.test(context);
}

function convertLatex(source: string): string[] {
  const tokens: string[] = [];
  let buffer = '';
  const flush = (): void => {
    const value = buffer.trim();
    if (value !== '') tokens.push(value);
    buffer = '';
  };
  const pushToken = (value: string): void => {
    if (value.trim() !== '') tokens.push(value.trim());
  };

  let index = 0;
  while (index < source.length) {
    if (source.startsWith('->', index)) {
      flush();
      pushToken('得到');
      index += 2;
      continue;
    }
    if (source.startsWith('<-', index)) {
      flush();
      pushToken('来自');
      index += 2;
      continue;
    }
    if (source.startsWith('!=', index)) {
      flush();
      pushToken('不等于');
      index += 2;
      continue;
    }
    const ch = source[index] ?? '';
    if (ch === '\\') {
      const commandStart = index;
      let cursor = index + 1;
      if (cursor < source.length && /[A-Za-z]/.test(source[cursor] ?? '')) {
        while (cursor < source.length && /[A-Za-z]/.test(source[cursor] ?? '')) cursor += 1;
        const command = source.slice(index + 1, cursor);
        index = cursor;
        if (command === 'frac') {
          flush();
          const [numerator, afterNum] = readGroup(source, index);
          const [denominator, afterDen] = readGroup(source, afterNum);
          const left = convertLatex(numerator).join(' ');
          const right = convertLatex(denominator).join(' ');
          pushToken(`${left} 除以 ${right}`.trim());
          index = afterDen;
          continue;
        }
        if (command === 'sqrt') {
          flush();
          let cursor2 = index;
          while (cursor2 < source.length && /\s/u.test(source[cursor2] ?? '')) cursor2 += 1;
          if (source[cursor2] === '[') {
            const close = source.indexOf(']', cursor2 + 1);
            cursor2 = close === -1 ? cursor2 + 1 : close + 1;
          }
          const [radicand, afterRad] = readGroup(source, cursor2);
          pushToken(`根号 ${convertLatex(radicand).join(' ')}`.trim());
          index = afterRad;
          continue;
        }
        if (
          command === 'text' ||
          command === 'mathrm' ||
          command === 'mathbf' ||
          command === 'mathit' ||
          command === 'mathcal' ||
          command === 'mathbb' ||
          command === 'operatorname' ||
          command === 'mbox'
        ) {
          const [content, after] = readGroup(source, index);
          const trimmed = content.trim();
          const prevChar = source[commandStart - 1] ?? '';
          const nextChar = source[after] ?? '';
          if (
            command === 'text' &&
            /^[A-Za-z0-9]+$/.test(trimmed) &&
            /[A-Za-z0-9]/.test(prevChar) &&
            /[A-Za-z0-9]/.test(nextChar)
          ) {
            buffer += trimmed;
            index = after;
            continue;
          }
          flush();
          pushToken(convertLatex(content).join(' '));
          index = after;
          continue;
        }
        if (command === 'left' || command === 'right' || command === 'displaystyle') {
          continue;
        }
        const word = GREEK_WORDS[command] ?? SYMBOL_WORDS[command];
        if (word !== undefined) {
          flush();
          pushToken(word);
        }
        continue;
      }
      const escaped = source[cursor] ?? '';
      if (escaped === '_') {
        buffer += ' ';
        index = cursor + 1;
        continue;
      }
      flush();
      cursor += 1;
      index = cursor;
      if (escaped === '\\' || escaped === ',' || escaped === ';' || escaped === ':' || escaped === '!' || escaped === ' ') {
        continue;
      }
      if (escaped === '{' || escaped === '}' || escaped === '%' || escaped === '&' || escaped === '#') {
        pushToken(escaped);
      } else if (escaped === '/') {
        pushToken('斜杠');
      }
      continue;
    }
    if (ch === '_') {
      const prev = source[index - 1] ?? '';
      const next = source[index + 1] ?? '';
      const nextIsBrace = source.slice(index + 1).trimStart().startsWith('{');
      if (!nextIsBrace && /[A-Za-z0-9]/.test(prev) && /[A-Za-z]/.test(next)) {
        buffer += ' ';
        index += 1;
        continue;
      }
    }
    if (ch === '^' || ch === '_') {
      flush();
      const [raw, after] = readGroup(source, index + 1);
      const spoken = convertLatex(raw).join(' ').trim();
      if (ch === '^') {
        if (spoken === '2') pushToken('的平方');
        else if (spoken === '3') pushToken('的立方');
        else pushToken(`的 ${spoken} 次方`);
      } else {
        pushToken(`下标 ${spoken}`.trim());
      }
      index = after;
      continue;
    }
    if (ch === '{' || ch === '}') {
      index += 1;
      continue;
    }
    if (ch === '+') {
      flush();
      pushToken('加');
      index += 1;
      continue;
    }
    if (ch === '-') {
      if (isRangeHyphen(source, index)) {
        flush();
        pushToken('到');
        index += 1;
        continue;
      }
      const prev = source[index - 1] ?? '';
      const next = source[index + 1] ?? '';
      const bothAlnum = /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next);
      if (
        bothAlnum &&
        (/[A-Za-z]/.test(prev) || /[A-Za-z]/.test(next) || isAddressHyphen(source, index))
      ) {
        buffer += '-';
        index += 1;
        continue;
      }
      flush();
      pushToken('减');
      index += 1;
      continue;
    }
    if (ch === '=') {
      flush();
      pushToken('等于');
      index += 1;
      continue;
    }
    if (ch === '<') {
      flush();
      if (source[index + 1] === '=') {
        pushToken('小于等于');
        index += 2;
      } else {
        pushToken('小于');
        index += 1;
      }
      continue;
    }
    if (ch === '>') {
      flush();
      if (source[index + 1] === '=') {
        pushToken('大于等于');
        index += 2;
      } else {
        pushToken('大于');
        index += 1;
      }
      continue;
    }
    if (ch === '*') {
      flush();
      pushToken('乘以');
      index += 1;
      continue;
    }
    if (ch === '/') {
      flush();
      const before = tokens.at(-1) ?? '';
      const rest = source.slice(index + 1);
      const dotted = /(?:\d{1,3}\.){3}\d{1,3}$/.test(before);
      const numericDivision = !dotted && /\d$/.test(before) && /^\s*\d/.test(rest);
      pushToken(numericDivision ? '除以' : '斜杠');
      index += 1;
      continue;
    }
    const unicodeWord = UNICODE_OPERATORS[ch];
    if (unicodeWord !== undefined) {
      flush();
      pushToken(unicodeWord);
      index += 1;
      continue;
    }
    buffer += ch;
    index += 1;
  }
  flush();
  return tokens;
}

/** 将已知 LaTeX 公式转成口语读法；保证结果不含反斜杠命令。 */
export function latexToSpeech(latex: string): string {
  const tokens = convertLatex(latex.replace(/\r?\n/g, ' ').trim());
  return tokens
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();
}

function normalizeFormulaKey(value: string): string {
  return value.replace(/\s+/g, '').replace(/\\(?:left|right)/g, '');
}

function findBlockSpeech(
  pages: readonly DocPage[] | undefined,
  evidence: readonly Evidence[],
  formula: string,
): string | undefined {
  if (pages === undefined) return undefined;
  const key = normalizeFormulaKey(formula);
  for (const item of evidence) {
    const page = pages.find((entry) => entry.docId === item.docId && entry.page === item.page);
    if (page === undefined) continue;
    for (const blockId of item.blocks) {
      const block: DocBlock | undefined = page.blocks.find((entry) => entry.id === blockId);
      if (block === undefined || block.kind === 'note' || block.speech === undefined) continue;
      const speech = block.speech.trim();
      if (speech === '') continue;
      const candidates = [block.latex, block.text]
        .filter((value): value is string => value !== undefined && value.trim() !== '')
        .map((value) => normalizeFormulaKey(value));
      if (key === '' || candidates.includes(key)) return speech;
    }
  }
  return undefined;
}

function spokenFormula(args: {
  formula: string;
  explicitSpeech?: string | undefined;
  evidence: readonly Evidence[];
  pages: readonly DocPage[] | undefined;
}): string {
  const explicit = args.explicitSpeech === undefined ? '' : stripMarkdown(args.explicitSpeech);
  if (explicit !== '') return explicit;
  const blockSpeech = findBlockSpeech(args.pages, args.evidence, args.formula);
  if (blockSpeech !== undefined) {
    const cleaned = stripMarkdown(blockSpeech);
    if (cleaned !== '') return cleaned;
  }
  return stripMarkdown(latexToSpeech(args.formula));
}

function joinSentence(parts: readonly string[]): string {
  const nonEmpty = parts.map((part) => part.trim()).filter((part) => part !== '');
  if (nonEmpty.length === 0) return '';
  return nonEmpty
    .join('。')
    .replace(/。+/g, '。')
    .replace(/^。|。$/g, '')
    .trim();
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 从 Lecture 派生口播稿；同输入必得同输出。 */
export function buildNarrationScript(
  lecture: Lecture,
  options: NarrationScriptOptions = {},
): NarrationScript {
  const segments: ScriptSegment[] = [];
  const rawTitle = options.title ?? lecture.outline[0]?.title ?? lecture.nodeId;
  const title = stripMarkdown(rawTitle) || lecture.nodeId;
  const tldr = stripMarkdown(lecture.tldr);
  const intro: ScriptSegment = {
    id: 'intro',
    kind: 'intro',
    text: `这一节我们讲 ${title}。`,
  };
  segments.push(intro);
  if (tldr !== '') {
    segments.push({ id: 'tldr', kind: 'tldr', text: `先说结论：${tldr}` });
  }
  for (const [index, section] of lecture.outline.entries()) {
    const partTitle = stripMarkdown(section.title);
    const body = stripMarkdown(section.body);
    const parts = [partTitle, body];
    if (section.formula !== undefined && section.formula.trim() !== '') {
      const formula = spokenFormula({
        formula: section.formula,
        explicitSpeech: section.speech,
        evidence: section.evidence,
        pages: options.pages,
      });
      if (formula !== '') parts.push(formula);
    } else if (section.speech !== undefined) {
      const speech = stripMarkdown(section.speech);
      if (speech !== '') parts.push(speech);
    }
    const text = joinSentence(parts);
    if (text !== '') {
      segments.push({ id: `outline-${index + 1}`, kind: 'outline', text });
    }
  }
  if (lecture.workedExample !== undefined) {
    for (const [index, step] of lecture.workedExample.steps.entries()) {
      const stepText = stripMarkdown(step.text);
      const parts = [stepText];
      if (step.formula !== undefined && step.formula.trim() !== '') {
        const formula = spokenFormula({
          formula: step.formula,
          evidence: lecture.workedExample.evidence,
          pages: options.pages,
        });
        if (formula !== '') parts.push(formula);
      }
      const text = joinSentence(parts);
      if (text !== '') {
        segments.push({
          id: `worked-example-${index + 1}`,
          kind: 'workedExample',
          text,
        });
      }
    }
  }
  for (const [index, pitfall] of lecture.pitfalls.entries()) {
    const text = stripMarkdown(pitfall);
    if (text !== '') {
      segments.push({ id: `pitfall-${index + 1}`, kind: 'pitfall', text });
    }
  }
  if (lecture.memoryHook !== undefined) {
    const hook = stripMarkdown(lecture.memoryHook);
    if (hook !== '') {
      segments.push({ id: 'memory-hook', kind: 'memoryHook', text: hook });
    }
  }

  let charCount = 0;
  for (const segment of segments) {
    segment.text = stripMarkdown(segment.text);
    charCount += [...segment.text].length;
  }
  const text = segments.map((segment) => segment.text).join('\n');
  const ssml = `<speak>${segments
    .map((segment) => escapeXml(segment.text))
    .join(`<break time="${SCRIPT_PAUSE_MS}ms"/>`)}</speak>`;
  return {
    nodeId: lecture.nodeId,
    lectureContentHash: lecture.contentHash,
    segments: segments.filter((segment) => segment.text !== ''),
    text,
    ssml,
    charCount,
  };
}

/** 字符预算估算：按口播正文 Unihan 字符计数（1 字符 = 250ms 的保守估算）。 */
export function estimateTtsBudget(script: NarrationScript): TtsBudgetEstimate {
  const chars = script.segments.reduce((sum, segment) => sum + [...segment.text].length, 0);
  return {
    chars,
    segments: script.segments.length,
    estimatedAudioMs: Math.round(chars * 250),
  };
}
