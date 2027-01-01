/**
 * AGENT-08 S8 —— 讲义生成与校验（§3.4、§5.7、§5.4）。
 *
 * 输入：节点、该节点覆盖的原页块、先修摘要与全课程术语表。
 * 第 1 轮：reasoning 模型产出 Lecture（不含 sourceCoverage / contentHash / status）；
 * 第 2 轮：纯代码清洗 Markdown、校验合法证据、按 §3.4 计算 sourceCoverage；
 *          若 sourceCoverage < 0.6，仅对未锚定段做一次定向重写，达标段保持不变；
 *          仍不达标或模型不可用/超预算 → status='degraded'；
 *          模型不可用或超预算时用原页块拼出原文大纲（至少 3 段，逐段可回查原页）。
 *
 * D10 降级形状（负责人 2026-12-21 授权按建议执行）：
 * - 不修改共享 Lecture schema 的 3–6 段 / 2–4 误区 / 3 自问基数；
 * - 短源页通过把原文按句/分句/词切分补足 3 段，每段仍引用真实源块；
 * - 段术语集合为空时分母按 0 处理，视为未锚定（保守口径，降低模糊白话蒙混过关）。
 *
 * 提示词结构借鉴 OpenMAIC「大纲→讲解→动作」与 DeepTutor 章节覆盖引用提示的公开思路，
 * 仅通过自有 s8_v1.md 与源码级校验落地；不接入其编辑器、数据库、按设备游标或 Node 文件读取入口。
 */
import { createHash } from 'node:crypto';

import type { DocPage, Evidence, Lecture, NodeType } from '@examgraph/schema';
import { LectureSchema } from '@examgraph/schema';
import pLimit from 'p-limit';
import { z } from 'zod';

import {
  buildGlossaryTerms,
  collectSourceMaterial,
  computeSourceCoverage,
  extractSectionTerms,
  filterLegalEvidence,
  normalizeRawEvidence,
  sanitizeSpeakableText,
  type CoverageReport,
  type SourceBlock,
  type SourceMaterial,
  type TermEntry,
} from '../coverage.js';
import type { StageClient, StageJob, StageRunOptions } from './common.js';
import { stageScope } from './common.js';
import { loadPrompt } from './prompt.js';

export const S8_PROMPT_VERSION = 's8_v1';
const S8_PROMPT_FILE = 's8_v1.md';
export const S8_SOURCE_COVERAGE_MIN = 0.6;
const DEFAULT_S8_CONCURRENCY = 3;

export interface S8NodeInput {
  id: string;
  chapterId?: string;
  title: string;
  summary: string;
  nodeType: NodeType;
  difficulty: number;
  terms: readonly TermEntry[];
  pageSpan: { docId: string; from: number; to: number };
  evidence?: readonly Evidence[];
}

export interface S8Prerequisite {
  nodeId: string;
  title: string;
  summary?: string;
}

export interface S8Input {
  node: S8NodeInput;
  pages: readonly DocPage[];
  prerequisites?: readonly S8Prerequisite[];
  glossary?: readonly TermEntry[];
  courseName?: string;
  budgetExhausted?: boolean;
}

export type S8RunOptions = StageRunOptions;

export interface S8LectureStats {
  mode: 'llm' | 'degraded';
  rewrittenSectionIds: string[];
  evidenceFilledCount: number;
}

export interface S8LectureResult {
  nodeId: string;
  lecture: Lecture;
  coverage: CoverageReport;
  warnings: string[];
  usedRewrite: boolean;
  degraded: boolean;
  degradedReason?: string;
  workedExampleRepaired: boolean;
  llmCalls: number;
  promptVersion: string;
  stats: S8LectureStats;
}

const RawEvidenceSchema = z.object({
  page: z.number().int().min(1),
  blocks: z.array(z.string().min(1)).min(1),
});

const optionalNonEmptyString = z.preprocess(
  (value) =>
    value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
  z.string().min(1).optional(),
);

const ModelSectionSchema = z.object({
  id: optionalNonEmptyString,
  title: z.string().min(1),
  body: z.string().min(1),
  formula: optionalNonEmptyString,
  speech: optionalNonEmptyString,
  evidence: z.array(RawEvidenceSchema).min(1),
});

const ModelWorkedExampleSchema = z.object({
  stem: z.string().min(1),
  steps: z
    .array(
      z.object({
        text: z.string().min(1),
        formula: optionalNonEmptyString,
      }),
    )
    .min(3)
    .max(6),
  answer: z.string().min(1),
  evidence: z.array(RawEvidenceSchema).min(1),
});

const optionalWorkedExample = z.preprocess(
  (value) => (value === null ? undefined : value),
  ModelWorkedExampleSchema.optional(),
);

const ModelLectureSchema = z.object({
  tldr: z.string().min(1),
  outline: z.array(ModelSectionSchema).min(3).max(6),
  workedExample: optionalWorkedExample,
  pitfalls: z.array(z.string().min(1)).min(2).max(4),
  memoryHook: optionalNonEmptyString,
  selfCheck: z.array(z.string().min(1)).length(3),
});

const RewriteOutputSchema = z.object({
  sections: z
    .array(ModelSectionSchema.extend({ id: z.string().min(1) }))
    .min(1),
});

const WorkedExampleRepairSchema = z.object({
  workedExample: ModelWorkedExampleSchema,
});

type ModelSection = z.infer<typeof ModelSectionSchema>;
type ModelWorkedExample = z.infer<typeof ModelWorkedExampleSchema>;
type RewriteOutput = z.infer<typeof RewriteOutputSchema>;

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

function normalizeForMatch(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase();
}

function requiresWorkedExample(nodeType: NodeType): boolean {
  return nodeType === 'calculation' || nodeType === 'derivation';
}

function renderTerms(terms: readonly TermEntry[]): string {
  return terms
    .map((entry) => (entry.def === undefined || entry.def === '' ? entry.term : `${entry.term}: ${entry.def}`))
    .join('；');
}

function buildUserPrompt(input: S8Input, material: SourceMaterial, glossary: readonly TermEntry[]): string {
  const node = input.node;
  const prereqText =
    input.prerequisites === undefined || input.prerequisites.length === 0
      ? '无'
      : input.prerequisites
          .map((item) =>
            item.summary === undefined || item.summary === ''
              ? item.title
              : `${item.title}：${item.summary}`,
          )
          .join('；');
  return [
    `课程：${input.courseName ?? '当前课程'}`,
    `节点：${node.id} ${node.title}`,
    `节点类型：${node.nodeType}；难度：${node.difficulty}`,
    `节点摘要：${node.summary}`,
    `节点术语：${renderTerms(node.terms) || '无'}`,
    `先修摘要（读者已知）：${prereqText}`,
    `全课程术语表（优先沿用）：${renderTerms(glossary) || '无'}`,
    '',
    '原页块（只能引用以下 page 与 block，不要引用其他页或块）：',
    material.sourceText === '' ? '（无可用原文）' : material.sourceText,
    '',
    '输出语言硬要求：即使上述原页块为英文，tldr、每个 section 的 title 与 body、workedExample（stem/steps/answer）、pitfalls、memoryHook 和 selfCheck 仍必须用简体中文撰写；专业术语、协议名与命令原词可括号保留或直接嵌入中文句子（例如「二层交换机（Layer 2 switch）通过 MAC table 转发」）。',
  ].join('\n');
}

function buildRewriteUserPrompt(
  baseUser: string,
  unanchored: readonly { id: string; title: string; body: string }[],
): string {
  const list = unanchored
    .map((section) => `- id=${section.id} 标题=${section.title} 正文=${section.body}`)
    .join('\n');
  return [
    baseUser,
    '',
    '第 2 轮定向重写：只重写下列未达标段落，不得改动其他段落。请只输出 JSON：',
    '{"sections":[{"id":"原 id","title":"...","body":"...","formula":"...","speech":"...","evidence":[{"page":1,"blocks":["b1"]}]}]}',
    '每个 section 必须保留原 id，body 为纯文本（不要 Markdown），evidence 只能引用上面原页块中的 page+blocks。',
    '未达标段：',
    list,
  ].join('\n');
}

function appendWarning(warnings: string[], message: string): void {
  if (message !== '' && !warnings.includes(message)) warnings.push(message);
}

function blocksToEvidence(blocks: readonly SourceBlock[], docId: string): Evidence[] {
  const pages: number[] = [];
  const byPage = new Map<number, string[]>();
  for (const block of blocks) {
    let ids = byPage.get(block.page);
    if (ids === undefined) {
      ids = [];
      byPage.set(block.page, ids);
      pages.push(block.page);
    }
    if (!ids.includes(block.blockId)) ids.push(block.blockId);
  }
  return pages.map((page) => ({ docId, page, blocks: byPage.get(page) ?? [] }));
}

function fallbackEvidence(
  text: string,
  material: SourceMaterial,
  glossary: readonly TermEntry[],
  node: S8NodeInput,
  warnings: string[],
  sectionId: string,
): Evidence[] {
  const terms = extractSectionTerms(text, glossary);
  const normalized = normalizeForMatch(text);
  const matched: SourceBlock[] = [];
  for (const block of material.blocks) {
    const haystack = normalizeForMatch(block.text);
    if (
      terms.some((term) => haystack.includes(normalizeForMatch(term))) &&
      !matched.some((item) => item.page === block.page && item.blockId === block.blockId)
    ) {
      matched.push(block);
      if (matched.length >= 2) break;
    }
  }
  if (matched.length > 0) {
    appendWarning(
      warnings,
      `S8: 段落 ${sectionId} 证据缺失或非法，已回填原页真实块以保留依据`,
    );
    return blocksToEvidence(matched, material.docId);
  }
  const first = material.blocks[0];
  if (first !== undefined) {
    appendWarning(
      warnings,
      `S8: 段落 ${sectionId} 证据缺失或非法，已回填原页真实块以保留依据`,
    );
    return blocksToEvidence([first], material.docId);
  }
  const nodeEvidence = filterLegalEvidence(node.evidence ?? [], material.docId, material.allowedRefs);
  if (nodeEvidence.length > 0) return nodeEvidence;
  if ((node.evidence ?? []).length > 0) return [...(node.evidence ?? [])];
  if (normalized === '') return [];
  throw new Error(`S8: 节点 ${node.id} 缺少可引用证据`);
}

interface NormalizedSection {
  section: Lecture['outline'][number];
  evidenceFilled: boolean;
}

function sanitizeFormula(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  let cleaned = raw.trim();
  if (cleaned === '') return undefined;
  // 去掉模型误塞入 formula 的 CLI 多行配置片段（含字面 \n 或真实换行）
  if (cleaned.includes('\\n') || cleaned.includes('\n')) return undefined;
  // 去掉模型误包在 formula 外层的 $...$ / $$...$$ 定界符（KaTeX math mode 内禁用 $）
  const wrapped = cleaned.match(/^(\$\$|\$)([\s\S]+?)\1$/u);
  if (wrapped?.[2] !== undefined) cleaned = wrapped[2].trim();
  if (cleaned === '') return undefined;
  // KaTeX 不允许在 \text{...} 内使用 \mu 等希腊字母命令，替换为对应 Unicode 符号（合并命令后空格）
  cleaned = cleaned.replace(/\\text\{([^{}]*)\}/gu, (_m, inner: string) =>
    `\\text{${inner.replace(/\\mu(?:\s+(?=[a-zA-Z])|\b)/gu, 'μ')}}`,
  );
  return cleaned;
}

function normalizeSection(
  raw: ModelSection,
  index: number,
  usedIds: Set<string>,
  material: SourceMaterial,
  glossary: readonly TermEntry[],
  node: S8NodeInput,
  warnings: string[],
  forcedId?: string,
): NormalizedSection {
  const baseId = (forcedId ?? raw.id ?? `s${index + 1}`).trim() || `s${index + 1}`;
  let id = baseId;
  let suffix = 2;
  while (usedIds.has(id)) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(id);

  let title = sanitizeSpeakableText(raw.title);
  if (title === '') title = `要点 ${index + 1}`;
  let body = sanitizeSpeakableText(raw.body);
  const warningsBefore = warnings.length;
  let evidence = normalizeRawEvidence(raw.evidence, material.docId, material.allowedRefs);
  if (body === '') {
    const first = material.blocks[0];
    body = first !== undefined ? sanitizeSpeakableText(first.text) : sanitizeSpeakableText(node.title);
    if (body === '') body = node.title;
  }
  if (evidence.length === 0) {
    evidence = fallbackEvidence(`${title} ${body}`, material, glossary, node, warnings, id);
  }
  const formula = sanitizeFormula(raw.formula);
  const section: Lecture['outline'][number] = {
    id,
    title,
    body,
    evidence,
    ...(formula === undefined ? {} : { formula }),
    ...(raw.speech === undefined || sanitizeSpeakableText(raw.speech) === ''
      ? {}
      : { speech: sanitizeSpeakableText(raw.speech) }),
  };
  return { section, evidenceFilled: warnings.length > warningsBefore };
}

function normalizeWorkedExample(
  raw: ModelWorkedExample | undefined,
  material: SourceMaterial,
  glossary: readonly TermEntry[],
  node: S8NodeInput,
  warnings: string[],
): Lecture['workedExample'] | undefined {
  if (raw === undefined) return undefined;
  let evidence = normalizeRawEvidence(raw.evidence, material.docId, material.allowedRefs);
  if (evidence.length === 0) {
    const text = `${raw.stem} ${raw.steps.map((step) => step.text).join(' ')} ${raw.answer}`;
    evidence = fallbackEvidence(text, material, glossary, node, warnings, 'workedExample');
  }
  const stem = sanitizeSpeakableText(raw.stem) || raw.stem.trim();
  const answer = sanitizeSpeakableText(raw.answer) || raw.answer.trim();
  const steps = raw.steps.map((step) => {
    const text = sanitizeSpeakableText(step.text) || step.text.trim();
    const stepFormula = sanitizeFormula(step.formula);
    return {
      text,
      ...(stepFormula === undefined ? {} : { formula: stepFormula }),
    };
  });
  if (evidence.length === 0 || stem === '' || answer === '' || steps.length < 3) return undefined;
  return { stem, steps, answer, evidence };
}

function truncateText(text: string, maxChars: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, maxChars).join('').trim()}…`;
}

function splitUnitText(text: string): [string, string] | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const sentenceParts = trimmed
    .split(/(?<=[。！？.!?；;])\s*/u)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (sentenceParts.length >= 2) {
    const mid = Math.max(1, Math.floor(sentenceParts.length / 2));
    return [sentenceParts.slice(0, mid).join(' '), sentenceParts.slice(mid).join(' ')];
  }
  const clauseParts = trimmed
    .split(/[,，、]\s*/u)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (clauseParts.length >= 2) {
    const mid = Math.max(1, Math.floor(clauseParts.length / 2));
    return [clauseParts.slice(0, mid).join('，'), clauseParts.slice(mid).join('，')];
  }
  const words = trimmed.split(/\s+/u).filter((part) => part !== '');
  if (words.length >= 2) {
    const mid = Math.max(1, Math.floor(words.length / 2));
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  const chars = Array.from(trimmed);
  if (chars.length >= 2) {
    const mid = Math.max(1, Math.floor(chars.length / 2));
    return [chars.slice(0, mid).join(''), chars.slice(mid).join('')];
  }
  return null;
}

const MAX_DEGRADED_SECTION_CHARS = 1200;

interface OutlineUnit {
  title?: string;
  text: string;
  evidence: Evidence[];
}

function collapseRepeatedPhrases(text: string): string {
  let out = text.replace(/\s+/gu, ' ').trim();
  const repeatRe = /\b([A-Za-z0-9]+(?:\s+[A-Za-z0-9]+){0,3})(?:\s+\1\b)+/giu;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = out.replace(repeatRe, '$1');
    if (next === out) break;
    out = next;
  }
  return out.trim();
}

function formatDegradedTitle(blocks: readonly SourceBlock[], index: number): string {
  if (blocks.length === 0) return `原文要点 ${index + 1}`;
  let minPage = Infinity;
  let maxPage = -Infinity;
  for (const block of blocks) {
    if (block.page < minPage) minPage = block.page;
    if (block.page > maxPage) maxPage = block.page;
  }
  if (!Number.isFinite(minPage) || !Number.isFinite(maxPage)) return `原文要点 ${index + 1}`;
  if (minPage === maxPage) return `第 ${minPage} 页要点（${index + 1}）`;
  return `第 ${minPage}–${maxPage} 页要点（${index + 1}）`;
}

function capDegradedText(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= MAX_DEGRADED_SECTION_CHARS) return text;
  const budget = MAX_DEGRADED_SECTION_CHARS - 20;
  return `${chars.slice(0, budget).join('').trim()}…（其余请对照原页）`;
}

function buildDegradedOutlineUnits(material: SourceMaterial, node: S8NodeInput): OutlineUnit[] {
  const seenText = new Set<string>();
  const cleanedEntries: { block: SourceBlock; text: string }[] = [];
  for (const block of material.blocks) {
    const text = collapseRepeatedPhrases(sanitizeSpeakableText(block.text));
    if (text === '') continue;
    const key = normalizeForMatch(text);
    if (seenText.has(key)) continue;
    seenText.add(key);
    cleanedEntries.push({ block, text });
  }

  const units: OutlineUnit[] = [];
  if (cleanedEntries.length === 0) {
    const nodeEvidence = node.evidence ?? [];
    if (nodeEvidence.length === 0) throw new Error(`S8: 节点 ${node.id} 缺少可引用证据`);
    units.push({ text: node.summary || node.title, evidence: [...nodeEvidence] });
  } else if (cleanedEntries.length <= 3) {
    for (const entry of cleanedEntries) {
      units.push({
        title: formatDegradedTitle([entry.block], units.length),
        text: capDegradedText(entry.text),
        evidence: blocksToEvidence([entry.block], material.docId),
      });
    }
  } else {
    // 均衡切分为 3–6 段，合并短表头/单字标签，避免前 5 块拆成碎词而第 6 块堆成数千字巨墙
    const totalChars = cleanedEntries.reduce((sum, entry) => sum + Array.from(entry.text).length, 0);
    const targetCount = Math.min(6, Math.max(3, Math.ceil(totalChars / 450)));
    const targetChars = Math.max(120, Math.ceil(totalChars / targetCount));
    const groups: { block: SourceBlock; text: string }[][] = [];
    let current: { block: SourceBlock; text: string }[] = [];
    let currentChars = 0;

    for (let i = 0; i < cleanedEntries.length; i += 1) {
      const entry = cleanedEntries[i]!;
      const len = Array.from(entry.text).length;
      const pageChanged =
        current.length > 0 && current[current.length - 1]!.block.page !== entry.block.page;
      const shouldFlush =
        current.length > 0 &&
        groups.length < targetCount - 1 &&
        ((currentChars >= targetChars && currentChars >= 40) ||
          (pageChanged && currentChars >= 120));
      if (shouldFlush) {
        groups.push(current);
        current = [];
        currentChars = 0;
      }
      current.push(entry);
      currentChars += len + 2;
    }
    if (current.length > 0) groups.push(current);

    // 合并过短分组（如孤立 1–2 字符表头/节点标签 "C"/"D"/"R2"）到字数较少的相邻分组
    const groupTextLen = (group: readonly { text: string }[]): number =>
      Array.from(group.map((entry) => entry.text).join('； ')).length;
    while (groups.length > 1) {
      const shortIdx = groups.findIndex((group) => groupTextLen(group) < 20);
      if (shortIdx < 0) break;
      const shortGroup = groups[shortIdx]!;
      if (shortIdx === 0) {
        groups[1] = [...shortGroup, ...groups[1]!];
      } else if (shortIdx === groups.length - 1) {
        groups[shortIdx - 1] = [...groups[shortIdx - 1]!, ...shortGroup];
      } else {
        const leftLen = groupTextLen(groups[shortIdx - 1]!);
        const rightLen = groupTextLen(groups[shortIdx + 1]!);
        if (leftLen <= rightLen) {
          groups[shortIdx - 1] = [...groups[shortIdx - 1]!, ...shortGroup];
        } else {
          groups[shortIdx + 1] = [...shortGroup, ...groups[shortIdx + 1]!];
        }
      }
      groups.splice(shortIdx, 1);
    }

    for (const [index, group] of groups.entries()) {
      const groupBlocks = group.map((entry) => entry.block);
      const joined = group.map((entry) => entry.text).join('； ');
      units.push({
        title: formatDegradedTitle(groupBlocks, index),
        text: capDegradedText(joined),
        evidence: blocksToEvidence(groupBlocks, material.docId),
      });
    }
  }

  let guard = 0;
  while (units.length < 3 && guard < 8) {
    guard += 1;
    let bestIndex = -1;
    let bestLength = 0;
    for (const [index, unit] of units.entries()) {
      const length = Array.from(unit.text).length;
      if (length > bestLength && splitUnitText(unit.text) !== null) {
        bestLength = length;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) break;
    const target = units[bestIndex];
    if (target === undefined) break;
    const parts = splitUnitText(target.text);
    if (parts === null) break;
    units.splice(
      bestIndex,
      1,
      { text: parts[0], evidence: target.evidence },
      { text: parts[1], evidence: target.evidence },
    );
  }
  const last = units[units.length - 1];
  while (units.length < 3) {
    const text = last?.text ?? (node.summary || node.title);
    units.push({ text, evidence: last?.evidence ?? [] });
  }
  return units.slice(0, 6);
}

function buildDegradedLectureBase(
  input: S8Input,
  material: SourceMaterial,
  glossary: readonly TermEntry[],
): { lecture: Omit<Lecture, 'contentHash'>; coverage: CoverageReport } {
  const node = input.node;
  const units = buildDegradedOutlineUnits(material, node);
  const outline: Lecture['outline'] = units.map((unit, index) => ({
    id: `s${index + 1}`,
    title: unit.title ?? `原文要点 ${index + 1}`,
    body: sanitizeSpeakableText(unit.text) || node.title,
    evidence: unit.evidence,
  }));
  const coverage = computeSourceCoverage(outline, material.sourceText, glossary);
  const firstText = outline[0]?.body ?? '';
  const tldr = truncateText(firstText, 120) || sanitizeSpeakableText(node.title) || node.title;
  const pitfalls = [
    '本文为模型不可用或超预算时的原文大纲，未经过讲解校验，请以原页为准。',
    '原文摘录可能包含课件中的简写与断句，建议对照原页核验上下文。',
  ];
  const selfCheck = [
    `请用自己的话概括“${node.title}”的核心要点。`,
    `“${node.title}”中出现了哪些关键术语？它们分别是什么意思？`,
    `对照原页，“${node.title}”有哪些容易混淆或遗漏的地方？`,
  ];
  return {
    lecture: {
      nodeId: node.id,
      tldr,
      outline,
      pitfalls,
      selfCheck,
      sourceCoverage: coverage.sourceCoverage,
      status: 'degraded',
    },
    coverage,
  };
}

function canonicalHashInput(lecture: Omit<Lecture, 'contentHash'>): string {
  return JSON.stringify({
    nodeId: lecture.nodeId,
    tldr: lecture.tldr,
    outline: lecture.outline.map((section) => ({
      id: section.id,
      title: section.title,
      body: section.body,
      ...(section.formula === undefined ? {} : { formula: section.formula }),
      ...(section.speech === undefined ? {} : { speech: section.speech }),
      evidence: section.evidence.map((item) => ({
        docId: item.docId,
        page: item.page,
        blocks: [...item.blocks],
      })),
    })),
    ...(lecture.workedExample === undefined
      ? {}
      : {
          workedExample: {
            stem: lecture.workedExample.stem,
            steps: lecture.workedExample.steps.map((step) => ({
              text: step.text,
              ...(step.formula === undefined ? {} : { formula: step.formula }),
            })),
            answer: lecture.workedExample.answer,
            evidence: lecture.workedExample.evidence.map((item) => ({
              docId: item.docId,
              page: item.page,
              blocks: [...item.blocks],
            })),
          },
        }),
    pitfalls: lecture.pitfalls,
    ...(lecture.memoryHook === undefined ? {} : { memoryHook: lecture.memoryHook }),
    selfCheck: lecture.selfCheck,
    sourceCoverage: lecture.sourceCoverage,
    status: lecture.status,
  });
}

function finalizeLecture(base: Omit<Lecture, 'contentHash'>): Lecture {
  const contentHash = createHash('sha256').update(canonicalHashInput(base)).digest('hex');
  return LectureSchema.parse({ ...base, contentHash });
}

function buildMaterials(input: S8Input): { material: SourceMaterial; glossary: TermEntry[] } {
  const material = collectSourceMaterial(input.node, input.pages);
  const glossary = buildGlossaryTerms([...input.node.terms, ...(input.glossary ?? [])]);
  return { material, glossary };
}

function degradedResult(
  input: S8Input,
  material: SourceMaterial,
  glossary: readonly TermEntry[],
  reason: string,
  llmCalls: number,
): S8LectureResult {
  const { lecture: base, coverage } = buildDegradedLectureBase(input, material, glossary);
  const lecture = finalizeLecture(base);
  const warnings = [
    `S8: ${reason}，已降级为原文大纲（status=degraded）`,
  ];
  return {
    nodeId: input.node.id,
    lecture,
    coverage,
    warnings,
    usedRewrite: false,
    degraded: true,
    degradedReason: reason,
    workedExampleRepaired: false,
    llmCalls,
    promptVersion: S8_PROMPT_VERSION,
    stats: { mode: 'degraded', rewrittenSectionIds: [], evidenceFilledCount: 0 },
  };
}

/**
 * 生成单个节点的 Lecture。模型不可用、超预算或输入 budgetExhausted 时返回原文大纲降级讲义。
 */
export async function generateLecture(
  input: S8Input,
  client: StageClient | undefined,
  job: StageJob,
  options: S8RunOptions = {},
): Promise<S8LectureResult> {
  const { material, glossary } = buildMaterials(input);
  const node = input.node;

  if (input.budgetExhausted === true) {
    return degradedResult(input, material, glossary, 'TOKEN_BUDGET_EXCEEDED', 0);
  }
  if (client === undefined) {
    return degradedResult(input, material, glossary, 'MODEL_UNAVAILABLE', 0);
  }

  const system = loadPrompt(S8_PROMPT_FILE);
  const baseUser = buildUserPrompt(input, material, glossary);
  const scope = stageScope(job, `S8:${node.id}`);
  let llmCalls = 0;
  let raw: z.infer<typeof ModelLectureSchema>;
  llmCalls += 1;
  try {
    const response = await client.request(scope, {
      tier: 'reasoning',
      system,
      user: baseUser,
      schema: ModelLectureSchema,
      temperature: 0.1,
      maxTokens: 4096,
      reasoningEffort: 'off',
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    raw = ModelLectureSchema.parse(response.data);
  } catch (error) {
    if (options.signal?.aborted === true) throw error;
    return degradedResult(input, material, glossary, errorMessage(error), llmCalls);
  }

  const warnings: string[] = [];
  let evidenceFilledCount = 0;
  const usedIds = new Set<string>();
  const sections = raw.outline.map((item, index) => {
    const normalized = normalizeSection(item, index, usedIds, material, glossary, node, warnings);
    if (normalized.evidenceFilled) evidenceFilledCount += 1;
    return normalized.section;
  });

  const tldr = sanitizeSpeakableText(raw.tldr) || sanitizeSpeakableText(node.summary) || node.title;
  let workedExample = normalizeWorkedExample(raw.workedExample, material, glossary, node, warnings);
  const pitfalls = raw.pitfalls.map((item, index) => sanitizeSpeakableText(item) || `常见误区 ${index + 1}`);
  const memoryHook =
    raw.memoryHook === undefined ? undefined : sanitizeSpeakableText(raw.memoryHook) || undefined;
  const selfCheck = raw.selfCheck.map(
    (item, index) => sanitizeSpeakableText(item) || `关于“${node.title}”的自问 ${index + 1}`,
  );

  let coverage = computeSourceCoverage(sections, material.sourceText, glossary);
  let usedRewrite = false;
  const rewrittenSectionIds: string[] = [];

  if (coverage.sourceCoverage < S8_SOURCE_COVERAGE_MIN) {
    const unanchored = sections
      .filter((section) => coverage.unanchoredSectionIds.includes(section.id))
      .map((section) => ({ id: section.id, title: section.title, body: section.body }));
    if (unanchored.length > 0) {
      const rewriteUser = buildRewriteUserPrompt(baseUser, unanchored);
      llmCalls += 1;
      try {
        const response = await client.request(stageScope(job, `S8:${node.id}:rewrite`), {
          tier: 'reasoning',
          system,
          user: rewriteUser,
          schema: RewriteOutputSchema,
          temperature: 0.1,
          maxTokens: 4096,
          reasoningEffort: 'off',
          ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        });
        const output = RewriteOutputSchema.parse(response.data) as RewriteOutput;
        const unanchoredIds = new Set(unanchored.map((item) => item.id));
        const replaced = new Set<string>();
        for (const rawSection of output.sections) {
          if (!unanchoredIds.has(rawSection.id) || replaced.has(rawSection.id)) continue;
          const targetIndex = sections.findIndex((section) => section.id === rawSection.id);
          if (targetIndex < 0) continue;
          // 替换同一槽位时允许复用原段 id
          usedIds.delete(rawSection.id);
          const normalized = normalizeSection(
            rawSection,
            targetIndex,
            usedIds,
            material,
            glossary,
            node,
            warnings,
            rawSection.id,
          );
          if (normalized.evidenceFilled) evidenceFilledCount += 1;
          sections[targetIndex] = normalized.section;
          replaced.add(rawSection.id);
          rewrittenSectionIds.push(rawSection.id);
        }
        usedRewrite = true;
        coverage = computeSourceCoverage(sections, material.sourceText, glossary);
      } catch (error) {
        if (options.signal?.aborted === true) throw error;
        appendWarning(warnings, `S8: 定向重写失败（${errorMessage(error)}），保留首轮段落`);
      }
    }
  }

  let workedExampleRepaired = false;
  if (
    requiresWorkedExample(node.nodeType) &&
    workedExample === undefined &&
    raw.workedExample === undefined
  ) {
    llmCalls += 1;
    try {
      const response = await client.request(stageScope(job, `S8:${node.id}:worked-example`), {
        tier: 'reasoning',
        system,
        user: [
          baseUser,
          '',
          '上次输出缺少 workedExample。计算/推导型节点必须给出 workedExample（3–6 步并附原页证据）。',
          '请只输出 JSON：{"workedExample":{"stem":"...","steps":[{"text":"..."}],"answer":"...","evidence":[{"page":1,"blocks":["b1"]}]}}',
        ].join('\n'),
        schema: WorkedExampleRepairSchema,
        temperature: 0.1,
        maxTokens: 2048,
        reasoningEffort: 'off',
        ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
      const parsed = WorkedExampleRepairSchema.parse(response.data);
      const normalized = normalizeWorkedExample(parsed.workedExample, material, glossary, node, warnings);
      if (normalized !== undefined) {
        workedExample = normalized;
        workedExampleRepaired = true;
      }
    } catch (error) {
      if (options.signal?.aborted === true) throw error;
      appendWarning(warnings, `S8: workedExample 补全失败（${errorMessage(error)}）`);
    }
  }
  if (requiresWorkedExample(node.nodeType) && workedExample === undefined) {
    appendWarning(warnings, 'S8: 计算/推导型节点缺少合法 workedExample');
  }

  const status: Lecture['status'] =
    coverage.sourceCoverage >= S8_SOURCE_COVERAGE_MIN ? 'verified' : 'degraded';
  if (status === 'degraded') {
    appendWarning(
      warnings,
      `S8: sourceCoverage=${coverage.sourceCoverage.toFixed(4)} 低于 ${S8_SOURCE_COVERAGE_MIN}，讲义标记 degraded`,
    );
  }

  const base: Omit<Lecture, 'contentHash'> = {
    nodeId: node.id,
    tldr,
    outline: sections,
    ...(workedExample === undefined ? {} : { workedExample }),
    pitfalls: pitfalls.slice(0, 4),
    ...(memoryHook === undefined ? {} : { memoryHook }),
    selfCheck: selfCheck.slice(0, 3),
    sourceCoverage: coverage.sourceCoverage,
    status,
  };
  // 兜底保证 schema 约束（正常模型输出已由 ModelLectureSchema 保证 2–4 / 3）
  while (base.pitfalls.length < 2) base.pitfalls.push('请对照原页核验常见误区。');
  const lecture = finalizeLecture(base);

  return {
    nodeId: node.id,
    lecture,
    coverage,
    warnings: uniqueStrings(warnings),
    usedRewrite,
    degraded: status === 'degraded',
    workedExampleRepaired,
    llmCalls,
    promptVersion: S8_PROMPT_VERSION,
    stats: { mode: 'llm', rewrittenSectionIds, evidenceFilledCount },
  };
}

/** 直接构造原文大纲降级讲义（供调用方在已知模型不可用时使用）。 */
export function buildDegradedLecture(input: S8Input, reason = 'MODEL_UNAVAILABLE'): S8LectureResult {
  const { material, glossary } = buildMaterials(input);
  return degradedResult(input, material, glossary, reason, 0);
}

export interface S8BatchInput {
  nodes: readonly S8NodeInput[];
  pages: readonly DocPage[];
  glossary?: readonly TermEntry[];
  prerequisites?: Readonly<Record<string, readonly S8Prerequisite[]>>;
  courseName?: string;
}

export interface S8BatchOptions extends StageRunOptions {
  concurrency?: number;
  budgetExhausted?: boolean;
}

export interface S8BatchStats {
  nodeCount: number;
  verified: number;
  degraded: number;
  llmCalls: number;
  meanSourceCoverage: number;
}

export interface S8BatchResult {
  lectures: S8LectureResult[];
  warnings: string[];
  budgetExhausted: boolean;
  stats: S8BatchStats;
}

/** 批量生成讲义（S8 第二批/第三批），保持输入节点顺序。 */
export async function runS8Batch(
  input: S8BatchInput,
  client: StageClient | undefined,
  job: StageJob,
  options: S8BatchOptions = {},
): Promise<S8BatchResult> {
  const limit = pLimit(options.concurrency ?? DEFAULT_S8_CONCURRENCY);
  const lectures = await Promise.all(
    input.nodes.map((node) =>
      limit(async () => {
        const prerequisites = input.prerequisites?.[node.id];
        const nodeInput: S8Input = {
          node,
          pages: input.pages,
          ...(prerequisites === undefined ? {} : { prerequisites }),
          ...(input.glossary === undefined ? {} : { glossary: input.glossary }),
          ...(input.courseName === undefined ? {} : { courseName: input.courseName }),
          ...(options.budgetExhausted === true ? { budgetExhausted: true } : {}),
        };
        return generateLecture(nodeInput, client, job, {
          ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        });
      }),
    ),
  );
  const uniqueWarnings: string[] = [];
  for (const result of lectures) {
    for (const warning of result.warnings) {
      appendWarning(uniqueWarnings, `${result.nodeId}: ${warning}`);
    }
  }
  const totalCoverage = lectures.reduce((sum, item) => sum + item.lecture.sourceCoverage, 0);
  return {
    lectures,
    warnings: uniqueWarnings,
    budgetExhausted: options.budgetExhausted === true,
    stats: {
      nodeCount: lectures.length,
      verified: lectures.filter((item) => item.lecture.status === 'verified').length,
      degraded: lectures.filter((item) => item.lecture.status === 'degraded').length,
      llmCalls: lectures.reduce((sum, item) => sum + item.llmCalls, 0),
      meanSourceCoverage: lectures.length === 0 ? 0 : totalCoverage / lectures.length,
    },
  };
}
