/**
 * AGENT-08 S9 —— 题库生成与准入（§5.11、§5.4）。
 *
 * - 三级准入：人工题 human_verified、代码参数化模板 template_generated、
 *   通道 A 生成 + 通道 B 隐藏答案与解析盲答且完全一致才入库 ai_dual_verified；
 * - 计算型优先参数化模板（IPv4 前缀可用主机数、二进制转十进制），不调用模型；
 * - 数值题入库前补齐绝对 numericTolerance = max(0.01, |answerKey| × 0.01) 并过
 *   QuizItemValidatedSchema；证据必须引用节点原页中真实存在的 page + block；
 * - 正常模式每个主线节点至少 1 道客观题；无可入库客观题（L0 缺题/模型不可用/盲验不一致）
 *   时输出单列的开放自检 openSelfChecks（scoring='unscored'），绝不伪装成可判分题。
 */
import type { DocPage, Evidence, QuizItem, QuizOption, QuizQType, QuizUsage, NodeType } from '@examgraph/schema';
import { QuizItemValidatedSchema } from '@examgraph/schema';
import pLimit from 'p-limit';
import { z } from 'zod';

import {
  collectSourceMaterial,
  filterLegalEvidence,
  normalizeRawEvidence,
  type SourceMaterial,
  type TermEntry,
} from '../coverage.js';
import type { StageClient, StageJob, StageRunOptions } from './common.js';
import { stageScope } from './common.js';
import { loadPrompt } from './prompt.js';

export const S9_PROMPT_VERSION = 's9_v1';
const S9_GENERATE_PROMPT_FILE = 's9_generate_v1.md';
const S9_VERIFY_PROMPT_FILE = 's9_verify_v1.md';
export const S9_DEFAULT_QUESTION_COUNT = 1;
export const S9_MAX_QUESTION_COUNT = 5;
const DEFAULT_S9_CONCURRENCY = 3;

/** 参数化模板只服务计算/推导型节点；避免 concept/排期节点被日期、分数等文本误判短路。 */
const TEMPLATE_NODE_TYPES: ReadonlySet<NodeType> = new Set(['calculation', 'derivation']);

/**
 * IPv4 前缀语境模式（修复 AGENT-08 round 1 AC6 失败）：
 * 1. 点分四段 IPv4 地址后跟前缀（如 172.16.0.0/12、172.16.20.10/24）；
 * 2. 明确 IPv4/CIDR/prefix/subnet/子网/前缀/掩码 关键词邻近 `/N`，且 `/` 前不能是数字，
 *    从而排除 YYYY/MM/DD 日期（2026/12/21）与分数（1/2、3/4）。
 */
const CIDR_PATTERNS: readonly RegExp[] = [
  /\b(?:\d{1,3}\.){3}\d{1,3}\/(\d{1,2})\b/u,
  /(?:IPv4|CIDR|prefix|subnet|子网|前缀|掩码)[^\n]{0,24}(?<!\d)\/(\d{1,2})\b/iu,
];

export interface S9NodeInput {
  id: string;
  chapterId: string;
  title: string;
  summary: string;
  nodeType: NodeType;
  difficulty?: number;
  terms: readonly TermEntry[];
  pageSpan: { docId: string; from: number; to: number };
  evidence?: readonly Evidence[];
}

export interface S9Input {
  courseId: string;
  node: S9NodeInput;
  pages: readonly DocPage[];
  usage: QuizUsage;
  questionCount?: number;
  manualItems?: readonly QuizItem[];
  budgetExhausted?: boolean;
}

export type S9RunOptions = StageRunOptions;

export interface S9OpenSelfCheck {
  id: string;
  courseId: string;
  nodeId: string;
  prompt: string;
  scoring: 'unscored';
}

export interface S9Stats {
  manualCount: number;
  templateCount: number;
  aiCandidateCount: number;
  aiVerifiedCount: number;
  aiRejectedCount: number;
  openSelfCheckCount: number;
  llmCalls: number;
}

export interface S9Result {
  nodeId: string;
  items: QuizItem[];
  openSelfChecks: S9OpenSelfCheck[];
  degraded: boolean;
  warnings: string[];
  llmCalls: number;
  promptVersion: string;
  stats: S9Stats;
}

export interface S9BatchInput {
  courseId: string;
  nodes: readonly S9NodeInput[];
  pages: readonly DocPage[];
  usage: QuizUsage;
  questionCount?: number;
  manualItems?: readonly QuizItem[];
}

export interface S9BatchOptions extends StageRunOptions {
  concurrency?: number;
  budgetExhausted?: boolean;
}

export interface S9BatchStats extends S9Stats {
  nodeCount: number;
  itemCount: number;
}

export interface S9BatchResult {
  items: QuizItem[];
  openSelfChecks: S9OpenSelfCheck[];
  degradedNodeIds: string[];
  warnings: string[];
  budgetExhausted: boolean;
  promptVersion: string;
  stats: S9BatchStats;
}

const RawEvidenceSchema = z.object({
  page: z.number().int().min(1),
  blocks: z.array(z.string().min(1)).min(1),
});

const GeneratedQuestionSchema = z.object({
  qtype: z.enum(['single_choice', 'true_false', 'numeric_fill']),
  stem: z.string().min(1),
  options: z
    .array(
      z.object({
        key: z.enum(['A', 'B', 'C', 'D']),
        text: z.string().min(1),
      }),
    )
    .optional(),
  answerKey: z.union([z.string(), z.number()]),
  explanation: z.string().default(''),
  evidence: z.array(RawEvidenceSchema).min(1),
});

const GenerateOutputSchema = z.object({
  questions: z.array(GeneratedQuestionSchema).min(1),
});

const VerifyOutputSchema = z.object({
  answer: z.union([z.string().min(1), z.number()]),
});

type GeneratedQuestion = z.infer<typeof GeneratedQuestionSchema>;

interface CandidateQuestion {
  qtype: QuizQType;
  stem: string;
  options?: QuizOption[];
  answerKey: string;
  explanation: string;
  evidence: Evidence[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function uniqueStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (item === '' || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function appendWarning(warnings: string[], message: string): void {
  if (message !== '' && !warnings.includes(message)) warnings.push(message);
}

/** 数值题默认绝对容差：max(0.01, |标准答案| × 0.01)。非数值返回 NaN。 */
export function defaultNumericTolerance(answerKey: string | number): number {
  const value = typeof answerKey === 'number' ? answerKey : Number.parseFloat(answerKey);
  if (!Number.isFinite(value)) return Number.NaN;
  return Math.max(0.01, Math.abs(value) * 0.01);
}

/** 通道 A/B 答案一致性：单选忽略大小写，判断归一化，数值按数值相等（1e-9）。 */
export function answersAgree(qtype: QuizQType, a: string, b: string): boolean {
  const left = a.trim();
  const right = b.trim();
  if (qtype === 'single_choice') return left.toUpperCase() === right.toUpperCase();
  if (qtype === 'true_false') return left.toLowerCase() === right.toLowerCase();
  const na = Number(left);
  const nb = Number(right);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return false;
  return Math.abs(na - nb) <= 1e-9;
}

function prepareQuizItem(item: QuizItem): QuizItem {
  if (item.qtype !== 'numeric_fill') return item;
  const tolerance =
    item.numericTolerance === undefined
      ? defaultNumericTolerance(item.answerKey)
      : item.numericTolerance;
  return { ...item, numericTolerance: tolerance };
}

function admitItem(
  item: QuizItem,
  material: SourceMaterial,
  courseId: string,
  nodeId: string,
  usage: QuizUsage,
  trustTier: QuizItem['trustTier'],
): QuizItem | null {
  const legalEvidence = filterLegalEvidence(item.evidence, material.docId, material.allowedRefs);
  if (legalEvidence.length === 0) return null;
  let base: QuizItem = {
    ...item,
    courseId,
    nodeId,
    evidence: legalEvidence,
    usage,
    trustTier,
  };
  if (base.qtype === 'single_choice') {
    const options = base.options ?? [];
    const keys = new Set(options.map((option) => option.key));
    if (keys.size !== options.length || !keys.has(base.answerKey.trim().toUpperCase() as QuizOption['key'])) {
      return null;
    }
    base = {
      id: base.id,
      courseId: base.courseId,
      chapterId: base.chapterId,
      nodeId: base.nodeId,
      qtype: base.qtype,
      stem: base.stem,
      options,
      answerKey: base.answerKey.trim().toUpperCase(),
      explanation: base.explanation,
      evidence: base.evidence,
      trustTier: base.trustTier,
      usage: base.usage,
    };
  } else if (base.qtype === 'true_false') {
    const normalized = base.answerKey.trim().toLowerCase();
    if (normalized !== 'true' && normalized !== 'false') return null;
    base = {
      id: base.id,
      courseId: base.courseId,
      chapterId: base.chapterId,
      nodeId: base.nodeId,
      qtype: base.qtype,
      stem: base.stem,
      answerKey: normalized,
      explanation: base.explanation,
      evidence: base.evidence,
      trustTier: base.trustTier,
      usage: base.usage,
    };
  } else {
    const numeric = Number.parseFloat(base.answerKey.trim());
    if (!Number.isFinite(numeric)) return null;
    const prepared = prepareQuizItem({ ...base, answerKey: base.answerKey.trim() });
    if (
      prepared.numericTolerance === undefined ||
      !Number.isFinite(prepared.numericTolerance) ||
      prepared.numericTolerance <= 0
    ) {
      return null;
    }
    base = prepared;
  }
  const checked = QuizItemValidatedSchema.safeParse(base);
  if (!checked.success) return null;
  return checked.data;
}

function normalizeGeneratedQuestion(
  raw: GeneratedQuestion,
  material: SourceMaterial,
): CandidateQuestion | null {
  const evidence = normalizeRawEvidence(raw.evidence, material.docId, material.allowedRefs);
  if (evidence.length === 0) return null;
  const stem = raw.stem.trim();
  if (stem === '') return null;
  const answerKey = String(raw.answerKey).trim();
  if (answerKey === '') return null;
  const explanation = raw.explanation.trim();
  if (raw.qtype === 'single_choice') {
    const options = (raw.options ?? []).map((option) => ({
      key: option.key,
      text: option.text.trim(),
    }));
    if (options.length < 2) return null;
    if (new Set(options.map((option) => option.key)).size !== options.length) return null;
    const normalizedKey = answerKey.toUpperCase();
    if (!options.some((option) => option.key === normalizedKey)) return null;
    return { qtype: raw.qtype, stem, options, answerKey: normalizedKey, explanation, evidence };
  }
  if (raw.qtype === 'true_false') {
    const normalizedKey = answerKey.toLowerCase();
    if (normalizedKey !== 'true' && normalizedKey !== 'false') return null;
    return { qtype: raw.qtype, stem, answerKey: normalizedKey, explanation, evidence };
  }
  const numeric = Number.parseFloat(answerKey);
  if (!Number.isFinite(numeric)) return null;
  return { qtype: raw.qtype, stem, answerKey, explanation, evidence };
}

function buildGenerateUserPrompt(
  input: S9Input,
  material: SourceMaterial,
  needed: number,
): string {
  const node = input.node;
  return [
    `课程：${input.courseId}`,
    `节点：${node.id} ${node.title}`,
    `章节：${node.chapterId}；节点类型：${node.nodeType}${node.difficulty === undefined ? '' : `；难度：${node.difficulty}`}`,
    `节点摘要：${node.summary}`,
    `术语：${node.terms.map((term) => term.term).join('、') || '无'}`,
    `请生成 ${needed} 道可独立作答的客观题。`,
    '',
    '原页块（evidence 只能引用以下 page 与 block）：',
    material.sourceText === '' ? '（无可用原文）' : material.sourceText,
  ].join('\n');
}

function buildVerifyUserPrompt(candidate: CandidateQuestion, material: SourceMaterial): string {
  const lines = [
    '请仅根据下列题干、选项与原页块独立作答，不要参考任何未提供的答案。',
    `题型：${candidate.qtype}`,
    `题干：${candidate.stem}`,
  ];
  if (candidate.options !== undefined) {
    lines.push('选项：');
    for (const option of candidate.options) lines.push(`${option.key}. ${option.text}`);
  }
  lines.push('', '原页块：', material.sourceText === '' ? '（无可用原文）' : material.sourceText);
  lines.push('', '只输出 JSON：{"answer":"..."}');
  return lines.join('\n');
}

interface TemplateMatch {
  block: SourceMaterial['blocks'][number];
  match: RegExpExecArray;
}

function findTemplateMatch(material: SourceMaterial, pattern: RegExp): TemplateMatch | null {
  for (const block of material.blocks) {
    const regex = new RegExp(pattern.source, pattern.flags);
    const match = regex.exec(block.text);
    if (match !== null) return { block, match };
  }
  return null;
}

function generateTemplateItems(
  courseId: string,
  node: S9NodeInput,
  material: SourceMaterial,
  usage: QuizUsage,
  limit: number,
): QuizItem[] {
  const items: QuizItem[] = [];
  if (limit <= 0) return items;
  if (!TEMPLATE_NODE_TYPES.has(node.nodeType)) return items;
  let cidr: TemplateMatch | null = null;
  for (const pattern of CIDR_PATTERNS) {
    cidr = findTemplateMatch(material, pattern);
    if (cidr !== null) break;
  }
  if (cidr !== null) {
    const prefix = Number.parseInt(cidr.match[1] ?? '', 10);
    if (Number.isInteger(prefix) && prefix >= 1 && prefix <= 30) {
      const hostBits = 32 - prefix;
      const usable = 2 ** hostBits - 2;
      const answerKey = String(usable);
      const item = admitItem(
        {
          id: `q-${courseId}-${node.id}-template-cidr-1`,
          courseId,
          chapterId: node.chapterId,
          nodeId: node.id,
          qtype: 'numeric_fill',
          stem: `一个 IPv4 前缀 /${prefix} 包含多少个可用主机地址？`,
          answerKey,
          explanation: `IPv4 地址共 32 位，主机位为 ${hostBits} 位，可用主机数 2^${hostBits} - 2 = ${usable}。`,
          evidence: [{ docId: material.docId, page: cidr.block.page, blocks: [cidr.block.blockId] }],
          trustTier: 'template_generated',
          usage,
        },
        material,
        courseId,
        node.id,
        usage,
        'template_generated',
      );
      if (item !== null) items.push(item);
      if (items.length >= limit) return items;
    }
  }
  const binary = findTemplateMatch(material, /\b(?:binary|二进制)\s*([01]{2,16})\b/iu);
  if (binary !== null) {
    const digits = binary.match[1] ?? '';
    const decimal = Number.parseInt(digits, 2);
    if (Number.isFinite(decimal)) {
      const answerKey = String(decimal);
      const item = admitItem(
        {
          id: `q-${courseId}-${node.id}-template-binary-1`,
          courseId,
          chapterId: node.chapterId,
          nodeId: node.id,
          qtype: 'numeric_fill',
          stem: `二进制数 ${digits} 对应的十进制值是多少？`,
          answerKey,
          explanation: `按位权展开：${digits}₂ = ${decimal}₁₀。`,
          evidence: [{ docId: material.docId, page: binary.block.page, blocks: [binary.block.blockId] }],
          trustTier: 'template_generated',
          usage,
        },
        material,
        courseId,
        node.id,
        usage,
        'template_generated',
      );
      if (item !== null) items.push(item);
    }
  }
  return items.slice(0, limit);
}

function buildOpenSelfChecks(courseId: string, node: S9NodeInput): S9OpenSelfCheck[] {
  const prompts = [
    `请用自己的话解释“${node.title}”的核心概念。`,
    `请结合原页内容，举一个“${node.title}”的应用或例子。`,
  ];
  return prompts.map((prompt, index) => ({
    id: `open-${courseId}-${node.id}-${index + 1}`,
    courseId,
    nodeId: node.id,
    prompt,
    scoring: 'unscored' as const,
  }));
}

function emptyStats(): S9Stats {
  return {
    manualCount: 0,
    templateCount: 0,
    aiCandidateCount: 0,
    aiVerifiedCount: 0,
    aiRejectedCount: 0,
    openSelfCheckCount: 0,
    llmCalls: 0,
  };
}

function clampQuestionCount(value: number | undefined): number {
  if (value === undefined) return S9_DEFAULT_QUESTION_COUNT;
  if (!Number.isFinite(value)) return S9_DEFAULT_QUESTION_COUNT;
  return Math.min(S9_MAX_QUESTION_COUNT, Math.max(1, Math.floor(value)));
}

/**
 * 为单个节点生成/准入题目：人工题 → 参数化模板 → AI 双通道盲验；无题可入则降级开放自检。
 */
export async function generateQuizForNode(
  input: S9Input,
  client: StageClient | undefined,
  job: StageJob,
  options: S9RunOptions = {},
): Promise<S9Result> {
  const node = input.node;
  const target = clampQuestionCount(input.questionCount);
  const material = collectSourceMaterial(node, input.pages);
  const warnings: string[] = [];
  const items: QuizItem[] = [];
  const usedIds = new Set<string>();
  const stats = emptyStats();
  let llmCalls = 0;

  const addItem = (item: QuizItem, idBase: string): boolean => {
    let id = item.id.trim() || idBase;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${idBase}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    items.push({ ...item, id });
    return true;
  };

  // 1. 人工题
  for (const [index, raw] of (input.manualItems ?? []).entries()) {
    if (items.length >= target) break;
    if (raw.nodeId !== node.id) {
      appendWarning(warnings, `S9: 人工题 ${raw.id} 的 nodeId 与当前节点不一致，已跳过`);
      continue;
    }
    const admitted = admitItem(
      raw,
      material,
      input.courseId,
      node.id,
      input.usage,
      'human_verified',
    );
    if (admitted === null) {
      appendWarning(warnings, `S9: 人工题 ${raw.id} 校验或证据不合法，已拒绝`);
      continue;
    }
    addItem(admitted, `q-${input.courseId}-${node.id}-manual-${index + 1}`);
    stats.manualCount += 1;
  }

  // 2. 参数化模板（计算型优先；不调用模型）
  if (items.length < target) {
    const templateItems = generateTemplateItems(
      input.courseId,
      node,
      material,
      input.usage,
      target - items.length,
    );
    for (const [index, item] of templateItems.entries()) {
      if (items.length >= target) break;
      addItem(item, `q-${input.courseId}-${node.id}-template-${index + 1}`);
      stats.templateCount += 1;
    }
  }

  // 3. AI 通道 A 生成 + 通道 B 盲验
  if (items.length < target) {
    if (input.budgetExhausted === true) {
      appendWarning(warnings, 'S9: TOKEN_BUDGET_EXCEEDED，跳过 AI 出题');
    } else if (client === undefined) {
      appendWarning(warnings, 'S9: 缺少模型客户端，跳过 AI 出题');
    } else {
      const needed = target - items.length;
      const generateSystem = loadPrompt(S9_GENERATE_PROMPT_FILE);
      const verifySystem = loadPrompt(S9_VERIFY_PROMPT_FILE);
      let generated: GeneratedQuestion[] = [];
      llmCalls += 1;
      try {
        const response = await client.request(stageScope(job, `S9:${node.id}:generate`), {
          tier: 'reasoning',
          system: generateSystem,
          user: buildGenerateUserPrompt(input, material, needed),
          schema: GenerateOutputSchema,
          temperature: 0.1,
          maxTokens: 2048,
          reasoningEffort: 'off',
          ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        });
        generated = GenerateOutputSchema.parse(response.data).questions;
      } catch (error) {
        if (options.signal?.aborted === true) throw error;
        appendWarning(warnings, `S9: AI 出题失败（${errorMessage(error)}）`);
      }

      stats.aiCandidateCount += generated.length;
      let index = 0;
      for (const rawQuestion of generated) {
        index += 1;
        if (items.length >= target) break;
        const candidate = normalizeGeneratedQuestion(rawQuestion, material);
        if (candidate === null) {
          stats.aiRejectedCount += 1;
          appendWarning(warnings, `S9: AI 候选题 #${index} 证据或题型校验不合法，已拒绝`);
          continue;
        }
        let verifyAnswer: string;
        llmCalls += 1;
        try {
          const response = await client.request(stageScope(job, `S9:${node.id}:verify:${index}`), {
            tier: 'verify',
            system: verifySystem,
            user: buildVerifyUserPrompt(candidate, material),
            schema: VerifyOutputSchema,
            maxTokens: 1024,
            reasoningEffort: 'high',
            ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
            ...(options.signal === undefined ? {} : { signal: options.signal }),
          });
          verifyAnswer = String(VerifyOutputSchema.parse(response.data).answer).trim();
        } catch (error) {
          if (options.signal?.aborted === true) throw error;
          stats.aiRejectedCount += 1;
          appendWarning(warnings, `S9: AI 候选题 #${index} 盲验失败（${errorMessage(error)}），未入库`);
          if (errorMessage(error).includes('TOKEN_BUDGET_EXCEEDED')) break;
          continue;
        }
        if (!answersAgree(candidate.qtype, candidate.answerKey, verifyAnswer)) {
          stats.aiRejectedCount += 1;
          appendWarning(
            warnings,
            `S9: AI 候选题 #${index} 盲验答案不一致（通道 A=${candidate.answerKey}，通道 B=${verifyAnswer}），未入库`,
          );
          continue;
        }
        const draft: QuizItem = {
          id: `q-${input.courseId}-${node.id}-ai-${index}`,
          courseId: input.courseId,
          chapterId: node.chapterId,
          nodeId: node.id,
          qtype: candidate.qtype,
          stem: candidate.stem,
          ...(candidate.options === undefined ? {} : { options: candidate.options }),
          answerKey: candidate.answerKey,
          ...(candidate.qtype === 'numeric_fill'
            ? { numericTolerance: defaultNumericTolerance(candidate.answerKey) }
            : {}),
          explanation: candidate.explanation,
          evidence: candidate.evidence,
          trustTier: 'ai_dual_verified',
          usage: input.usage,
        };
        const admitted = admitItem(
          draft,
          material,
          input.courseId,
          node.id,
          input.usage,
          'ai_dual_verified',
        );
        if (admitted === null) {
          stats.aiRejectedCount += 1;
          appendWarning(warnings, `S9: AI 候选题 #${index} 准入校验失败，未入库`);
          continue;
        }
        addItem(admitted, `q-${input.courseId}-${node.id}-ai-${index}`);
        stats.aiVerifiedCount += 1;
      }
    }
  }

  let openSelfChecks: S9OpenSelfCheck[] = [];
  let degraded = false;
  if (items.length === 0) {
    degraded = true;
    openSelfChecks = buildOpenSelfChecks(input.courseId, node);
    stats.openSelfCheckCount = openSelfChecks.length;
    appendWarning(warnings, 'S9: 未获得可入库客观题，降级为不计分的开放自检（L0）');
  } else if (items.length < target) {
    appendWarning(
      warnings,
      `S9: 仅准入 ${items.length} 道题（目标 ${target}），仍满足主线节点至少 1 道客观题`,
    );
  }

  return {
    nodeId: node.id,
    items,
    openSelfChecks,
    degraded,
    warnings: uniqueStrings(warnings),
    llmCalls,
    promptVersion: S9_PROMPT_VERSION,
    stats: { ...stats, llmCalls },
  };
}

export async function runS9Batch(
  input: S9BatchInput,
  client: StageClient | undefined,
  job: StageJob,
  options: S9BatchOptions = {},
): Promise<S9BatchResult> {
  const limit = pLimit(options.concurrency ?? DEFAULT_S9_CONCURRENCY);
  let budgetExhausted = options.budgetExhausted === true;
  const results = await Promise.all(
    input.nodes.map((node) =>
      limit(async () => {
        const manualItems = (input.manualItems ?? []).filter((item) => item.nodeId === node.id);
        const nodeInput: S9Input = {
          courseId: input.courseId,
          node,
          pages: input.pages,
          usage: input.usage,
          ...(input.questionCount === undefined ? {} : { questionCount: input.questionCount }),
          ...(manualItems.length === 0 ? {} : { manualItems }),
          ...(budgetExhausted ? { budgetExhausted: true } : {}),
        };
        const result = await generateQuizForNode(nodeInput, client, job, {
          ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        });
        if (result.warnings.some((warning) => warning.includes('TOKEN_BUDGET_EXCEEDED'))) {
          budgetExhausted = true;
        }
        return result;
      }),
    ),
  );

  const items: QuizItem[] = [];
  const openSelfChecks: S9OpenSelfCheck[] = [];
  const warnings: string[] = [];
  const stats: S9BatchStats = { ...emptyStats(), nodeCount: results.length, itemCount: 0 };
  for (const result of results) {
    items.push(...result.items);
    openSelfChecks.push(...result.openSelfChecks);
    for (const warning of result.warnings) warnings.push(`${result.nodeId}: ${warning}`);
    stats.manualCount += result.stats.manualCount;
    stats.templateCount += result.stats.templateCount;
    stats.aiCandidateCount += result.stats.aiCandidateCount;
    stats.aiVerifiedCount += result.stats.aiVerifiedCount;
    stats.aiRejectedCount += result.stats.aiRejectedCount;
    stats.openSelfCheckCount += result.stats.openSelfCheckCount;
    stats.llmCalls += result.llmCalls;
  }
  stats.itemCount = items.length;
  return {
    items,
    openSelfChecks,
    degradedNodeIds: results.filter((item) => item.degraded).map((item) => item.nodeId),
    warnings: uniqueStrings(warnings),
    budgetExhausted,
    promptVersion: S9_PROMPT_VERSION,
    stats,
  };
}
