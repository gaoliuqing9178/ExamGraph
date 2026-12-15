/**
 * AGENT-06 S6 —— 多信号对齐（§5.4、§1.2、§9.2）。
 *
 * - 真题：本地确定性切分题干与分值，再交给 reasoning 模型把每道题分摊到 1–3 个节点；
 *   share 在规范化阶段统一归一到 1（最大余数法，固定 1e-6 精度），模型输出非法/失败时
 *   按节点标题与术语做确定性词面兜底，仍无匹配的题目丢弃并告警。
 * - 范围：按段落/行对齐节点标题与术语，区分 in / key；明确否定项（不考/不要求/…）在
 *   模型输出后仍由确定性否定守卫排除，模型失败时用确定性词面匹配兜底。
 * - 作业：按行切分条目，按节点标题与术语做确定性匹配，不调用模型。
 * - 三类信号全无有效样本时跳过并标降级（degraded），signalSummary.overallConfidence=low。
 */
import type {
  ExamQuestion,
  HomeworkItem,
  OverallConfidence,
  ScopeSignal,
  SignalSummary,
} from '@examgraph/schema';
import pLimit from 'p-limit';
import { z } from 'zod';

import { stageScope, type StageClient, type StageJob, type StageRunOptions } from './common.js';
import { loadPrompt } from './prompt.js';

export const S6_PROMPT_VERSION = 's6_v1';
const S6_EXAM_PROMPT_FILE = 's6_exam_v1.md';
const S6_SCOPE_PROMPT_FILE = 's6_scope_v1.md';
export const S6_MAX_ALLOCATIONS_PER_QUESTION = 3;
const S6_MAX_HOMEWORK_NODES = 3;
const S6_MAX_ATTEMPTS = 3;
const DEFAULT_S6_CONCURRENCY = 3;
const DEFAULT_EXAM_ID = 'uploaded-exam';
const DEFAULT_TOTAL_SCORE = 1;
const SHARE_UNITS = 1_000_000;
const SCOPE_PROMPT_MAX_TOKENS = 2048;
const EXAM_PROMPT_MAX_TOKENS = 2048;
const EXAM_MAX_NODE_SUMMARY_CHARS = 300;

export interface S6Node {
  id: string;
  title: string;
  summary?: string;
  terms?: readonly { term: string; def?: string }[];
  chapterId?: string;
  nodeType?: string;
  difficulty?: number;
  pageSpan?: { docId: string; from: number; to: number };
}

export interface S6Input {
  nodes: readonly S6Node[];
  examsText?: string;
  scopeText?: string;
  homeworkText?: string;
  examId?: string;
  examYear?: number;
  courseName?: string;
}

export interface S6RunOptions extends StageRunOptions {
  concurrency?: number;
}

export interface S6Stats {
  examInputCount: number;
  examMappedCount: number;
  examDroppedCount: number;
  examFallbackCount: number;
  scopeSegmentCount: number;
  scopeMatchedSignalCount: number;
  scopeMatchCount: number;
  scopeNegatedExcludedCount: number;
  scopeFallbackCount: number;
  homeworkInputCount: number;
  homeworkMatchedCount: number;
  llmCalls: number;
  maxShareDeviation: number;
}

export interface S6Result {
  exams: ExamQuestion[];
  scope: ScopeSignal[];
  homework: HomeworkItem[];
  signalSummary: SignalSummary;
  skipped: boolean;
  degraded: boolean;
  warnings: string[];
  stats: S6Stats;
  promptVersion: string;
}

export const S6ModelAllocationSchema = z.object({
  nodeId: z.string().min(1),
  share: z.number().min(0),
  confidence: z.number().min(0).max(1),
});

export const S6ExamOutputSchema = z.object({
  allocations: z.array(S6ModelAllocationSchema),
});

export const S6ModelScopeMatchSchema = z.object({
  nodeId: z.string().min(1),
  emphasis: z.enum(['in', 'key']),
  confidence: z.number().min(0).max(1),
});

export const S6ScopeOutputSchema = z.object({
  matches: z.array(S6ModelScopeMatchSchema),
});

export type ExamAllocation = ExamQuestion['allocations'][number];
export type ScopeMatch = ScopeSignal['matches'][number];

export interface SplitExamQuestion {
  questionNo: string;
  text: string;
  totalScore: number;
  qtype: string;
}

export interface S6RawAllocation {
  nodeId: string;
  share: number;
  confidence: number;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// ---- 题干切分 ----

const QUESTION_START_PATTERNS: readonly RegExp[] = [
  /^\s*(?:第\s*)?(\d{1,3})\s*(?:题\s*[:：.、]?|[.．、)）:：])\s*(?!\d)(.*)$/,
  /^\s*[（(]\s*(\d{1,2})\s*[)）]\s*(.*)$/,
  /^\s*(?:Q|q|Question|Problem)\s*[.:：]?\s*(\d{1,3})\s*[.．、:：)）]?\s*(.*)$/,
];

const SCORE_PATTERNS: readonly RegExp[] = [
  /[（(【[]\s*(\d+(?:\.\d+)?)\s*分\s*[）)】]]/,
  /[（(【[]\s*(\d+(?:\.\d+)?)\s*(?:points?|marks?|pts)\s*[）)】]]/i,
  /(?:分值|满分|总分)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*分?/,
  /\b(\d+(?:\.\d+)?)\s*(?:points?|marks?|pts)\b/i,
  /(\d+(?:\.\d+)?)\s*分(?![析解钟])/,
];

function matchQuestionStart(line: string): { questionNo: string; rest: string } | null {
  const cleaned = line.replace(/^\s*\*{1,2}/, '').replace(/\*{1,2}\s*$/, '');
  for (const pattern of QUESTION_START_PATTERNS) {
    const match = pattern.exec(cleaned);
    if (match === null) continue;
    const rawNo = match[1] ?? '';
    const normalizedNo = rawNo.replace(/^0+(?=\d)/, '');
    return { questionNo: normalizedNo === '' ? '1' : normalizedNo, rest: match[2] ?? '' };
  }
  return null;
}

function detectQtype(text: string): string {
  if (/判断|对错|true\s*(?:or|[/-])?\s*false/i.test(text)) return 'true_false';
  if (/选择|choice/i.test(text)) return 'choice';
  if (/计算|calculate|compute|\bsolve\b/i.test(text)) return 'calculation';
  return 'short_answer';
}

function trimQuestionText(raw: string): string {
  return raw
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n')
    .trim();
}

function extractScore(raw: string, defaultTotalScore: number): { text: string; totalScore: number } {
  for (const pattern of SCORE_PATTERNS) {
    const match = pattern.exec(raw);
    if (match === null) continue;
    const parsed = Number.parseFloat(match[1] ?? '');
    if (!Number.isFinite(parsed) || parsed < 0) continue;
    const stripped = raw.replace(match[0], ' ');
    return {
      text: trimQuestionText(stripped),
      totalScore: parsed,
    };
  }
  return { text: trimQuestionText(raw), totalScore: defaultTotalScore };
}

interface RawQuestionBlock {
  questionNo?: string;
  text: string;
}

function splitIntoBlocks(normalized: string): RawQuestionBlock[] {
  const lines = normalized.split('\n');
  const starts: { lineIndex: number; questionNo: string; rest: string }[] = [];
  for (const [lineIndex, line] of lines.entries()) {
    const match = matchQuestionStart(line);
    if (match !== null) starts.push({ lineIndex, ...match });
  }
  if (starts.length > 0) {
    const blocks: RawQuestionBlock[] = [];
    for (const [index, start] of starts.entries()) {
      const endLine = starts[index + 1]?.lineIndex ?? lines.length;
      const inline = start.rest.trim();
      const following = lines
        .slice(start.lineIndex + 1, endLine)
        .map((line) => line.trim())
        .filter((line) => line !== '');
      const text = [inline, ...following].filter((part) => part !== '').join('\n').trim();
      if (text !== '') blocks.push({ questionNo: start.questionNo, text });
    }
    return blocks;
  }
  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (paragraphs.length > 1) return paragraphs.map((text) => ({ text }));
  const nonEmpty = lines.map((line) => line.trim()).filter((line) => line !== '');
  if (nonEmpty.length === 0) return [];
  if (nonEmpty.length === 1) return [{ text: nonEmpty[0] as string }];
  const questionLines = nonEmpty.filter((line) => /[?？]\s*$/.test(line));
  if (questionLines.length === nonEmpty.length) {
    return nonEmpty.map((text) => ({ text }));
  }
  return [{ text: nonEmpty.join('\n') }];
}

/**
 * 将粘贴的真题原文切成题目：支持「1.」「2、」「3)」「第 4 题」「Q5:」「(6)」等编号，
 * 无编号时按空行或问句行切分；括号/分值标记提取总分并从题干中移除。
 */
export function splitExamQuestions(
  rawText: string,
  options: { defaultTotalScore?: number } = {},
): SplitExamQuestion[] {
  const defaultTotalScore = options.defaultTotalScore ?? DEFAULT_TOTAL_SCORE;
  const normalized = rawText
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/\u3000/g, ' ')
    .trim();
  if (normalized === '') return [];
  const blocks = splitIntoBlocks(normalized);
  return blocks.map((block, index) => {
    const { text, totalScore } = extractScore(block.text, defaultTotalScore);
    return {
      questionNo: block.questionNo ?? String(index + 1),
      text: text === '' ? block.text.trim() : text,
      totalScore,
      qtype: detectQtype(text === '' ? block.text : text),
    };
  });
}

// ---- share 归一化 ----

function allowedSetOf(allowedNodeIds: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  return allowedNodeIds instanceof Set ? allowedNodeIds : new Set(allowedNodeIds);
}

/**
 * 过滤未知节点与非正 share，合并重复节点（share 求和、confidence 取最大值），
 * 按 share 降序截取至多 maxNodes 个，再用最大余数法归一到 1（1e-6 精度）。
 */
export function normalizeExamAllocations(
  raw: readonly S6RawAllocation[],
  allowedNodeIds: ReadonlySet<string> | readonly string[],
  maxNodes: number = S6_MAX_ALLOCATIONS_PER_QUESTION,
): ExamAllocation[] {
  const allowed = allowedSetOf(allowedNodeIds);
  const merged = new Map<string, { share: number; confidence: number }>();
  for (const item of raw) {
    const nodeId = item.nodeId.trim();
    if (nodeId === '' || !allowed.has(nodeId)) continue;
    if (!Number.isFinite(item.share) || item.share <= 0) continue;
    const confidence = Number.isFinite(item.confidence) ? clamp(item.confidence, 0, 1) : 0;
    const existing = merged.get(nodeId);
    if (existing === undefined) {
      merged.set(nodeId, { share: item.share, confidence });
    } else {
      merged.set(nodeId, {
        share: existing.share + item.share,
        confidence: Math.max(existing.confidence, confidence),
      });
    }
  }
  if (merged.size === 0) return [];
  const limit = Math.max(1, Math.floor(maxNodes));
  const entries = [...merged.entries()]
    .map(([nodeId, value]) => ({ nodeId, share: value.share, confidence: value.confidence }))
    .sort(
      (left, right) =>
        right.share - left.share ||
        right.confidence - left.confidence ||
        compareStrings(left.nodeId, right.nodeId),
    )
    .slice(0, limit);
  const total = entries.reduce((sum, item) => sum + item.share, 0);
  if (!(total > 0)) return [];
  const scaled = entries.map((item, index) => {
    const exact = (item.share / total) * SHARE_UNITS;
    const units = Math.floor(exact);
    return { ...item, index, units, fraction: exact - units };
  });
  let remaining = SHARE_UNITS - scaled.reduce((sum, item) => sum + item.units, 0);
  const byFraction = [...scaled].sort(
    (left, right) => right.fraction - left.fraction || left.index - right.index,
  );
  for (const item of byFraction) {
    if (remaining <= 0) break;
    item.units += 1;
    remaining -= 1;
  }
  return scaled
    .filter((item) => item.units > 0)
    .map((item) => ({
      nodeId: item.nodeId,
      share: item.units / SHARE_UNITS,
      confidence: round6(item.confidence),
    }));
}

function shareDeviation(allocations: readonly ExamAllocation[]): number {
  const sum = allocations.reduce((total, item) => total + item.share, 0);
  return Math.abs(sum - 1);
}

// ---- 文本匹配与否定判断 ----

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'with',
]);

function normalizeKeyword(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isUsableKeyword(value: string): boolean {
  const normalized = normalizeKeyword(value);
  if (normalized === '') return false;
  if ([...normalized.replace(/\s+/g, '')].length < 2) return false;
  if (STOPWORDS.has(normalized)) return false;
  if (/^\d+$/.test(normalized)) return false;
  return true;
}

function containsKeyword(haystack: string, keyword: string): boolean {
  const needle = normalizeKeyword(keyword);
  if (needle === '') return false;
  const text = normalizeKeyword(haystack);
  if (text === '') return false;
  let start = 0;
  for (;;) {
    const index = text.indexOf(needle, start);
    if (index < 0) return false;
    const before = index === 0 ? '' : (text[index - 1] ?? '');
    const afterIndex = index + needle.length;
    const after = afterIndex >= text.length ? '' : (text[afterIndex] ?? '');
    const leftOk =
      !/[a-z0-9]/.test(needle[0] ?? '') || before === '' || !/[a-z0-9]/.test(before);
    const rightOk =
      !/[a-z0-9]/.test(needle[needle.length - 1] ?? '') ||
      after === '' ||
      !/[a-z0-9]/.test(after);
    if (leftOk && rightOk) return true;
    start = index + 1;
  }
}

function titleTokens(title: string): string[] {
  return normalizeKeyword(title)
    .split(' ')
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token) && !/^\d+$/.test(token));
}

interface NodeMatchScore {
  score: number;
  titleMatched: boolean;
  termMatches: number;
}

function scoreNodeAgainstText(node: S6Node, text: string): NodeMatchScore {
  let score = 0;
  let titleMatched = false;
  let termMatches = 0;
  if (isUsableKeyword(node.title) && containsKeyword(text, node.title)) {
    titleMatched = true;
    score += 3;
  }
  for (const term of node.terms ?? []) {
    if (!isUsableKeyword(term.term)) continue;
    if (containsKeyword(text, term.term)) {
      termMatches += 1;
      score += 2;
    }
  }
  if (!titleMatched) {
    const tokens = titleTokens(node.title);
    if (tokens.length > 0) {
      const matched = tokens.filter((token) => containsKeyword(text, token)).length;
      const coverage = matched / tokens.length;
      if (coverage >= 0.5) score += coverage;
    }
  }
  return { score, titleMatched, termMatches };
}

const NEGATION_PATTERNS: readonly RegExp[] = [
  /不(?:考|考查|考试|要求|需要|涉及|包含|包括|作要求|做要求|在(?:考试)?范围|属于(?:考试)?范围)/,
  /无需(?:掌握|学习|复习|了解)/,
  /不用(?:掌握|学习|复习)/,
  /不在[^，,。；;\n]{0,12}(?:范围|考纲|考试)/,
  /除[^，,。；;\n]{0,20}外/,
  /跳过|排除|略过/,
  /\b(?:not|never)\s+(?:be\s+)?(?:tested|examined|assessed|required|included|covered|in\s+scope|on\s+the\s+exam)\b/i,
  /\b(?:exclude[ds]?|excluding|skip(?:ped)?|omit(?:ted)?|out\s+of\s+scope)\b/i,
  /\b(?:do\s+not|don't|need\s+not|no\s+need\s+to)\s+(?:test|study|review|cover|learn)\b/i,
  /\bexcept\b/i,
  /\bnot\s+in\s+(?:the\s+)?(?:exam|scope|syllabus)\b/i,
];

/** 判断一个分句是否含明确否定（不考/不要求/除…外/not tested/exclude 等）。 */
export function isNegatedClause(clause: string): boolean {
  const text = clause.normalize('NFKC');
  return NEGATION_PATTERNS.some((pattern) => pattern.test(text));
}

const KEY_MARKER_PATTERN =
  /重点|必考|核心|要求掌握|重点掌握|熟练掌握|高频|必会|\bkey\b|\bimportant\b|\bcore\b|\bcritical\b|\bmust(?:\s+know)?\b|\bfocus\b/i;

function splitClauses(segment: string): string[] {
  return segment
    .split(/[；;。!！?？\n，,]+/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

function mentionsNode(node: S6Node, text: string): boolean {
  if (isUsableKeyword(node.title) && containsKeyword(text, node.title)) return true;
  return (node.terms ?? []).some(
    (term) => isUsableKeyword(term.term) && containsKeyword(text, term.term),
  );
}

function isNodeNegated(node: S6Node, segment: string): boolean {
  return splitClauses(segment).some(
    (clause) => isNegatedClause(clause) && mentionsNode(node, clause),
  );
}

// ---- 真题模型调用与兜底 ----

function describeNodeForPrompt(node: S6Node): string {
  const parts = [`- id=${node.id} | title=${node.title}`];
  const terms = (node.terms ?? []).map((item) => item.term.trim()).filter((item) => item !== '');
  if (terms.length > 0) parts.push(`terms=${terms.join('、')}`);
  const summary = (node.summary ?? '').trim();
  if (summary !== '') {
    const truncated =
      summary.length > EXAM_MAX_NODE_SUMMARY_CHARS
        ? `${summary.slice(0, EXAM_MAX_NODE_SUMMARY_CHARS)}…`
        : summary;
    parts.push(`summary: ${truncated}`);
  }
  return parts.join(' | ');
}

function buildNodeCatalog(nodes: readonly S6Node[]): string {
  return nodes.map(describeNodeForPrompt).join('\n');
}

function buildExamUserPrompt(
  input: S6Input,
  catalog: string,
  question: SplitExamQuestion,
): string {
  return [
    `课程：${input.courseName ?? '未命名课程'}`,
    '任务：把下面这道真题的考查内容分摊到候选知识点。',
    '候选知识点（只能使用这些 nodeId）：',
    catalog,
    '',
    `题目编号：${question.questionNo}`,
    `题型：${question.qtype}`,
    `总分：${question.totalScore}`,
    '题干：',
    question.text,
  ].join('\n');
}

function lexicalExamAllocations(text: string, nodes: readonly S6Node[]): ExamAllocation[] {
  const scored = nodes
    .map((node) => ({ node, ...scoreNodeAgainstText(node, text) }))
    .filter((item) => item.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || compareStrings(left.node.id, right.node.id),
    )
    .slice(0, S6_MAX_ALLOCATIONS_PER_QUESTION);
  if (scored.length === 0) return [];
  return normalizeExamAllocations(
    scored.map((item) => ({
      nodeId: item.node.id,
      share: item.score,
      confidence: round6(clamp(0.45 + 0.08 * Math.min(item.score, 3), 0.45, 0.7)),
    })),
    new Set(nodes.map((node) => node.id)),
  );
}

interface ExamRun {
  index: number;
  question: SplitExamQuestion;
  mapped: boolean;
  allocations: ExamAllocation[];
  fallback: boolean;
  attempts: number;
  error?: string;
}

async function runExamQuestion(
  input: S6Input,
  question: SplitExamQuestion,
  index: number,
  catalog: string,
  system: string,
  client: StageClient,
  job: StageJob,
  options: S6RunOptions,
): Promise<ExamRun> {
  const allowed = new Set(input.nodes.map((node) => node.id));
  const user = buildExamUserPrompt(input, catalog, question);
  const scope = stageScope(job, `S6:exam:${index + 1}`);
  let attempts = 0;
  let lastError = 'UNKNOWN';
  for (let attempt = 0; attempt < S6_MAX_ATTEMPTS; attempt += 1) {
    attempts += 1;
    try {
      const response = await client.request(scope, {
        tier: 'reasoning',
        system,
        user,
        schema: S6ExamOutputSchema,
        temperature: 0.1,
        maxTokens: EXAM_PROMPT_MAX_TOKENS,
        ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
      const checked = S6ExamOutputSchema.parse(response.data);
      const allocations = normalizeExamAllocations(checked.allocations, allowed);
      if (allocations.length === 0) throw new Error('EMPTY_ALLOCATIONS');
      return { index, question, mapped: true, allocations, fallback: false, attempts };
    } catch (error) {
      if (options.signal?.aborted) throw error;
      lastError = error instanceof Error ? error.message : String(error);
      if (lastError === 'TOKEN_BUDGET_EXCEEDED') break;
    }
  }
  const fallback = lexicalExamAllocations(question.text, input.nodes);
  if (fallback.length > 0) {
    return {
      index,
      question,
      mapped: true,
      allocations: fallback,
      fallback: true,
      attempts,
      error: lastError,
    };
  }
  return {
    index,
    question,
    mapped: false,
    allocations: [],
    fallback: false,
    attempts,
    error: lastError,
  };
}

function makeExamQuestionId(
  questionNo: string,
  index: number,
  used: Set<string>,
): string {
  const digits = /^\d+$/.test(questionNo)
    ? questionNo.padStart(2, '0')
    : String(index + 1).padStart(2, '0');
  const base = `exam-${digits}`;
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

// ---- 范围与作业 ----

function splitScopeSegments(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

function buildScopeUserPrompt(input: S6Input, catalog: string, segment: string): string {
  return [
    `课程：${input.courseName ?? '未命名课程'}`,
    '任务：根据下面这段考试范围文本，输出明确覆盖的知识点（emphasis 区分 in / key；明确否定项不得输出）。',
    '候选知识点（只能使用这些 nodeId）：',
    catalog,
    '',
    '考试范围文本：',
    segment,
  ].join('\n');
}

function sortScopeMatches(matches: readonly ScopeMatch[]): ScopeMatch[] {
  return [...matches].sort((left, right) => {
    const rank = (item: ScopeMatch): number => (item.emphasis === 'key' ? 0 : 1);
    return (
      rank(left) - rank(right) ||
      right.confidence - left.confidence ||
      compareStrings(left.nodeId, right.nodeId)
    );
  });
}

function lexicalScopeMatches(
  segment: string,
  nodes: readonly S6Node[],
): { matches: ScopeMatch[]; negatedExcluded: number } {
  const clauses = splitClauses(segment);
  const positiveClauses: string[] = [];
  const negatedClauses: string[] = [];
  for (const clause of clauses) {
    if (isNegatedClause(clause)) negatedClauses.push(clause);
    else positiveClauses.push(clause);
  }
  const matches: ScopeMatch[] = [];
  let negatedExcluded = 0;
  for (const node of nodes) {
    const positive = positiveClauses.find((clause) => mentionsNode(node, clause));
    const negated = negatedClauses.some((clause) => mentionsNode(node, clause));
    if (negated) {
      negatedExcluded += 1;
      continue;
    }
    if (positive === undefined) continue;
    const scored = scoreNodeAgainstText(node, positive);
    const emphasis = KEY_MARKER_PATTERN.test(positive) ? 'key' : 'in';
    const confidence = round6(scored.titleMatched ? 0.8 : 0.65);
    matches.push({ nodeId: node.id, emphasis, confidence });
  }
  return { matches: sortScopeMatches(matches), negatedExcluded };
}

interface ScopeRun {
  index: number;
  segment: string;
  matches: ScopeMatch[];
  fallback: boolean;
  attempts: number;
  negatedExcluded: number;
  error?: string;
}

async function runScopeSegment(
  input: S6Input,
  segment: string,
  index: number,
  catalog: string,
  system: string,
  client: StageClient,
  job: StageJob,
  options: S6RunOptions,
): Promise<ScopeRun> {
  const nodesById = new Map(input.nodes.map((node) => [node.id, node]));
  const user = buildScopeUserPrompt(input, catalog, segment);
  const scope = stageScope(job, `S6:scope:${index + 1}`);
  let attempts = 0;
  let lastError = 'UNKNOWN';
  for (let attempt = 0; attempt < S6_MAX_ATTEMPTS; attempt += 1) {
    attempts += 1;
    try {
      const response = await client.request(scope, {
        tier: 'reasoning',
        system,
        user,
        schema: S6ScopeOutputSchema,
        temperature: 0.1,
        maxTokens: SCOPE_PROMPT_MAX_TOKENS,
        ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
      const checked = S6ScopeOutputSchema.parse(response.data);
      const byNode = new Map<string, ScopeMatch>();
      for (const item of checked.matches) {
        const nodeId = item.nodeId.trim();
        const node = nodesById.get(nodeId);
        if (node === undefined) continue;
        if (isNodeNegated(node, segment)) continue;
        const next: ScopeMatch = {
          nodeId,
          emphasis: item.emphasis,
          confidence: round6(clamp(item.confidence, 0, 1)),
        };
        const existing = byNode.get(nodeId);
        if (
          existing === undefined ||
          (existing.emphasis !== 'key' && next.emphasis === 'key') ||
          (existing.emphasis === next.emphasis && next.confidence > existing.confidence)
        ) {
          byNode.set(nodeId, next);
        }
      }
      let negatedExcluded = 0;
      const modelIds = new Set(checked.matches.map((item) => item.nodeId.trim()));
      for (const nodeId of modelIds) {
        const node = nodesById.get(nodeId);
        if (node !== undefined && isNodeNegated(node, segment)) negatedExcluded += 1;
      }
      return {
        index,
        segment,
        matches: sortScopeMatches([...byNode.values()]),
        fallback: false,
        attempts,
        negatedExcluded,
      };
    } catch (error) {
      if (options.signal?.aborted) throw error;
      lastError = error instanceof Error ? error.message : String(error);
      if (lastError === 'TOKEN_BUDGET_EXCEEDED') break;
    }
  }
  const lexical = lexicalScopeMatches(segment, input.nodes);
  return {
    index,
    segment,
    matches: lexical.matches,
    fallback: true,
    attempts,
    negatedExcluded: lexical.negatedExcluded,
    error: lastError,
  };
}

function splitHomeworkItems(text: string): string[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const stripped = lines
    .map((line) =>
      line
        .replace(
          /^\s*(?:[-*•·]|\(?\d+(?:\.(?!\d))?[.)、）]|第\s*\d+\s*题\s*[:：.、]?)\s*/,
          '',
        )
        .trim(),
    )
    .filter((line) => line !== '');
  if (stripped.length === 1) {
    const segments = (stripped[0] as string)
      .split(/[；;]/)
      .map((part) => part.trim())
      .filter((part) => part !== '');
    if (segments.length > 1) return segments;
  }
  return stripped;
}

function matchHomeworkItem(
  text: string,
  nodes: readonly S6Node[],
): { nodeIds: string[] } {
  const scored = nodes
    .map((node) => ({ node, ...scoreNodeAgainstText(node, text) }))
    .filter((item) => item.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.termMatches - left.termMatches ||
        compareStrings(left.node.id, right.node.id),
    )
    .slice(0, S6_MAX_HOMEWORK_NODES + 1);
  const picked: string[] = [];
  for (const item of scored) {
    if (isNodeNegated(item.node, text)) continue;
    picked.push(item.node.id);
    if (picked.length >= S6_MAX_HOMEWORK_NODES) break;
  }
  return { nodeIds: picked };
}

// ---- summary ----

function buildSignalSummary(
  exams: readonly ExamQuestion[],
  scope: readonly ScopeSignal[],
  homework: readonly HomeworkItem[],
): SignalSummary {
  const examCount = exams.length;
  const hasScope = scope.length > 0;
  const hasHomework = homework.length > 0;
  if (!examCount && !hasScope && !hasHomework) {
    return { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' };
  }
  let weighted = 0;
  let weights = 0;
  if (examCount > 0) {
    let sum = 0;
    let count = 0;
    for (const exam of exams) {
      for (const allocation of exam.allocations) {
        sum += allocation.confidence;
        count += 1;
      }
    }
    const average = count > 0 ? sum / count : 0;
    weighted += average * 0.8;
    weights += 0.8;
  }
  if (hasScope) {
    let sum = 0;
    let count = 0;
    for (const signal of scope) {
      for (const match of signal.matches) {
        sum += match.confidence;
        count += 1;
      }
    }
    const average = count > 0 ? sum / count : 0;
    weighted += average * 1.0;
    weights += 1.0;
  }
  if (hasHomework) {
    weighted += 0.6 * 0.5;
    weights += 0.5;
  }
  const confidence = weights > 0 ? weighted / weights : 0;
  const overallConfidence: OverallConfidence =
    confidence >= 0.75 ? 'high' : confidence >= 0.5 ? 'medium' : 'low';
  return { examCount, hasScope, hasHomework, overallConfidence };
}

function emptyStats(): S6Stats {
  return {
    examInputCount: 0,
    examMappedCount: 0,
    examDroppedCount: 0,
    examFallbackCount: 0,
    scopeSegmentCount: 0,
    scopeMatchedSignalCount: 0,
    scopeMatchCount: 0,
    scopeNegatedExcludedCount: 0,
    scopeFallbackCount: 0,
    homeworkInputCount: 0,
    homeworkMatchedCount: 0,
    llmCalls: 0,
    maxShareDeviation: 0,
  };
}

function buildSkippedResult(warnings: string[]): S6Result {
  return {
    exams: [],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    },
    skipped: true,
    degraded: true,
    warnings,
    stats: emptyStats(),
    promptVersion: S6_PROMPT_VERSION,
  };
}

export async function alignSignals(
  input: S6Input,
  client: StageClient,
  job: StageJob,
  options: S6RunOptions = {},
): Promise<S6Result> {
  const nodes = input.nodes;
  const examsText = (input.examsText ?? '').trim();
  const scopeText = (input.scopeText ?? '').trim();
  const homeworkText = (input.homeworkText ?? '').trim();
  if (nodes.length === 0 || (examsText === '' && scopeText === '' && homeworkText === '')) {
    return buildSkippedResult([
      'S6: 未提供真题、范围或作业信号（或无可用节点），跳过对齐并标降级',
    ]);
  }

  const warnings: string[] = [];
  const stats = emptyStats();
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? DEFAULT_S6_CONCURRENCY));
  const limit = pLimit(concurrency);

  // ---- 真题 ----
  const questions = examsText === '' ? [] : splitExamQuestions(examsText);
  stats.examInputCount = questions.length;
  const exams: ExamQuestion[] = [];
  if (questions.length > 0) {
    const system = loadPrompt(S6_EXAM_PROMPT_FILE);
    const catalog = buildNodeCatalog(nodes);
    const runs = await Promise.all(
      questions.map((question, index) =>
        limit(() =>
          runExamQuestion(
            input,
            question,
            index,
            catalog,
            system,
            client,
            job,
            options,
          ),
        ),
      ),
    );
    const usedIds = new Set<string>();
    for (const run of runs) {
      stats.llmCalls += run.attempts;
      if (!run.mapped) {
        stats.examDroppedCount += 1;
        warnings.push(
          `S6: 第 ${run.question.questionNo} 题未能对齐到任何知识点，已跳过（${run.error ?? 'UNKNOWN'}）`,
        );
        continue;
      }
      if (run.fallback) {
        stats.examFallbackCount += 1;
        warnings.push(
          `S6: 第 ${run.question.questionNo} 题模型分摊失败，已使用词面兜底（${run.error ?? 'UNKNOWN'}）`,
        );
      }
      const examId = (input.examId ?? DEFAULT_EXAM_ID).trim() || DEFAULT_EXAM_ID;
      const year =
        input.examYear !== undefined && Number.isInteger(input.examYear)
          ? input.examYear
          : undefined;
      const question: ExamQuestion = {
        id: makeExamQuestionId(run.question.questionNo, run.index, usedIds),
        examId,
        ...(year === undefined ? {} : { year }),
        questionNo: run.question.questionNo,
        qtype: run.question.qtype,
        totalScore: run.question.totalScore,
        text: run.question.text,
        allocations: run.allocations,
      };
      stats.maxShareDeviation = Math.max(
        stats.maxShareDeviation,
        shareDeviation(question.allocations),
      );
      exams.push(question);
    }
    stats.examMappedCount = exams.length;
  }

  // ---- 范围 ----
  const scopeSegments = scopeText === '' ? [] : splitScopeSegments(scopeText);
  stats.scopeSegmentCount = scopeSegments.length;
  const scope: ScopeSignal[] = [];
  if (scopeSegments.length > 0) {
    const system = loadPrompt(S6_SCOPE_PROMPT_FILE);
    const catalog = buildNodeCatalog(nodes);
    const runs = await Promise.all(
      scopeSegments.map((segment, index) =>
        limit(() =>
          runScopeSegment(
            input,
            segment,
            index,
            catalog,
            system,
            client,
            job,
            options,
          ),
        ),
      ),
    );
    for (const run of runs) {
      stats.llmCalls += run.attempts;
      stats.scopeNegatedExcludedCount += run.negatedExcluded;
      if (run.fallback) {
        stats.scopeFallbackCount += 1;
        warnings.push(
          `S6: 范围第 ${run.index + 1} 段模型对齐失败，已使用词面兜底（${run.error ?? 'UNKNOWN'}）`,
        );
      }
      if (run.matches.length === 0) continue;
      const signal: ScopeSignal = {
        id: `scope-${run.index + 1}`,
        rawText: run.segment,
        matches: run.matches,
      };
      scope.push(signal);
    }
    stats.scopeMatchedSignalCount = scope.length;
    stats.scopeMatchCount = scope.reduce((sum, signal) => sum + signal.matches.length, 0);
    if (stats.scopeNegatedExcludedCount > 0) {
      warnings.push(
        `S6: 范围文本明确否定 ${stats.scopeNegatedExcludedCount} 个节点，已从肯定匹配中排除`,
      );
    }
  }

  // ---- 作业 ----
  const homeworkItems = homeworkText === '' ? [] : splitHomeworkItems(homeworkText);
  stats.homeworkInputCount = homeworkItems.length;
  const homework: HomeworkItem[] = [];
  let unmatchedHomework = 0;
  for (const [index, text] of homeworkItems.entries()) {
    const matched = matchHomeworkItem(text, nodes);
    if (matched.nodeIds.length === 0) {
      unmatchedHomework += 1;
      continue;
    }
    homework.push({ id: `hw-${index + 1}`, text, nodeIds: matched.nodeIds });
  }
  stats.homeworkMatchedCount = homework.length;
  if (unmatchedHomework > 0) {
    warnings.push(`S6: ${unmatchedHomework} 项作业未匹配到知识点，已跳过`);
  }

  if (exams.length === 0 && scope.length === 0 && homework.length === 0) {
    return {
      ...buildSkippedResult([
        ...warnings,
        'S6: 未提供有效样本（真题/范围/作业均未产出信号），跳过对齐并标降级',
      ]),
      stats: { ...stats, llmCalls: stats.llmCalls },
    };
  }

  const signalSummary = buildSignalSummary(exams, scope, homework);
  const degraded =
    stats.examFallbackCount > 0 ||
    stats.scopeFallbackCount > 0 ||
    stats.examDroppedCount > 0;
  return {
    exams,
    scope,
    homework,
    signalSummary,
    skipped: false,
    degraded,
    warnings,
    stats,
    promptVersion: S6_PROMPT_VERSION,
  };
}
