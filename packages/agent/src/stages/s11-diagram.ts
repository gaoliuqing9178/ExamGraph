/**
 * AGENT-09 S11 —— 图表生成、校验重写与降级（§5.10、§3.5、D9 裁决）。
 *
 * - 复用 MEDIA-04 `validateDiagramSpec`（C1–C4）、`layoutDiagramSpec`（elkjs layered/RIGHT）
 *   与 `renderDiagramSvg`（独立 SVG 导出），不修改共享 `DiagramSpec` schema（D9-6）。
 * - 首轮调用 reasoning 模型生成结构化 spec；失败时把逐条 `violations` 回填定向重写一次；
 *   再失败或模型不可用/超预算 → 产出 D9-6 合规的 `degraded` compare 对比表（两列：步骤、原文依据，
 *   `edges: []`，节点 ID `step-01`/`ev-01` 稳定排序，`caption` 说明降级原因，挂真实 `evidence`）。
 * - 借鉴 OpenMAIC 分步组织与动作折叠思路（docs/upstream-reuse.md），不接入 React SlideCanvas
 *   或未获批的 @openmaic/geometry。
 */
import { createHash } from 'node:crypto';

import {
  layoutDiagramSpec,
  renderDiagramSvg,
  validateDiagramSpec,
  type DiagramValidationContext,
  type DiagramValidationResult,
} from '@examgraph/media';
import type {
  DiagramKind,
  DiagramNode,
  DiagramSpec,
  DocPage,
  Evidence,
  Lecture,
  NodeType,
} from '@examgraph/schema';
import { DiagramSpecSchema } from '@examgraph/schema';
import pLimit from 'p-limit';
import { z } from 'zod';

import {
  collectSourceMaterial,
  normalizeRawEvidence,
  type SourceBlock,
  type TermEntry,
} from '../coverage.js';
import type { StageClient, StageJob, StageRunOptions } from './common.js';
import { stageScope } from './common.js';
import { loadPrompt } from './prompt.js';

export const S11_PROMPT_VERSION = 's11_v1';
const S11_PROMPT_FILE = 's11_v1.md';
const DEFAULT_S11_CONCURRENCY = 3;
const MAX_DEGRADED_ROWS = 9; // 2 列 × 9 行 = 18 节点上限

export interface S11NodeInput {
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

export interface S11Input {
  node: S11NodeInput;
  lecture: Lecture;
  pages: readonly DocPage[];
  confusion?: number;
  dominantFactor?: string;
  preferredKind?: DiagramKind;
  variantIndex?: number;
  budgetExhausted?: boolean;
}

export interface S11DiagramResult {
  nodeId: string;
  spec: DiagramSpec;
  svg: string;
  validation: DiagramValidationResult;
  firstPass: boolean;
  usedRewrite: boolean;
  degraded: boolean;
  degradedReason?: string;
  llmCalls: number;
  contentHash: string;
  promptVersion: string;
  recommendedKind: DiagramKind;
}

export interface S11BatchResult {
  results: S11DiagramResult[];
  total: number;
  firstPassCount: number;
  verifiedCount: number;
  degradedCount: number;
  firstPassRate: number;
  degradedRate: number;
}

const RawEvidenceSchema = z.object({
  page: z.number().int().min(1),
  blocks: z.array(z.string().min(1)).min(1),
});

const RawDiagramSchema = z.object({
  kind: z.enum(['flow', 'sequence', 'state', 'tree', 'compare']),
  title: z.string().min(1),
  caption: z.string().min(1),
  nodes: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      shape: z.enum(['rect', 'diamond', 'circle', 'note']).default('rect'),
      group: z.string().min(1).optional(),
      detail: z.string().min(1).optional(),
    }),
  ),
  edges: z
    .array(
      z.object({
        from: z.string().min(1),
        to: z.string().min(1),
        label: z.string().min(1).optional(),
        style: z.enum(['solid', 'dashed']).default('solid'),
        arrow: z.enum(['normal', 'none', 'both']).default('normal'),
      }),
    )
    .default([]),
  groups: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
      }),
    )
    .optional(),
  legend: z
    .array(
      z.object({
        label: z.string().min(1),
        color: z.string().min(1),
      }),
    )
    .optional(),
  timeOrder: z.array(z.string().min(1)).optional(),
  evidence: z.array(RawEvidenceSchema).optional(),
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function truncateChars(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  const chars = [...clean];
  if (chars.length <= maxChars) return clean;
  return chars.slice(0, maxChars).join('');
}

function buildLectureText(lecture: Lecture): string {
  const parts: string[] = [lecture.tldr];
  for (const section of lecture.outline) {
    parts.push(section.title, section.body);
  }
  if (lecture.workedExample !== undefined) {
    parts.push(lecture.workedExample.stem);
    for (const step of lecture.workedExample.steps) parts.push(step.text);
    parts.push(lecture.workedExample.answer);
  }
  parts.push(...lecture.pitfalls);
  if (lecture.memoryHook) parts.push(lecture.memoryHook);
  return parts.filter((item) => item.trim() !== '').join('\n');
}

function buildPageText(blocks: readonly SourceBlock[]): string {
  return blocks.map((block) => block.text).join('\n');
}

function collectFallbackEvidence(input: S11Input, blocks: readonly SourceBlock[]): Evidence[] {
  const fromNode = input.node.evidence ?? [];
  if (fromNode.length > 0) {
    return fromNode.map((ev) => ({
      docId: ev.docId,
      page: ev.page,
      blocks: [...ev.blocks],
    }));
  }
  for (const section of input.lecture.outline) {
    if (section.evidence.length > 0) {
      return section.evidence.map((ev) => ({
        docId: ev.docId,
        page: ev.page,
        blocks: [...ev.blocks],
      }));
    }
  }
  const firstBlock = blocks[0];
  if (firstBlock !== undefined) {
    return [{ docId: input.node.pageSpan.docId, page: firstBlock.page, blocks: [firstBlock.blockId] }];
  }
  return [{ docId: input.node.pageSpan.docId, page: Math.max(1, input.node.pageSpan.from), blocks: ['p-fallback'] }];
}

export function chooseDiagramKind(input: S11Input): DiagramKind {
  if (input.preferredKind !== undefined) return input.preferredKind;
  const text = `${input.node.title} ${input.node.summary}`.toLowerCase();
  if (/状态|state|handshake|连接|重传|fsm|lifecycle/.test(text)) return 'state';
  if (/时序|sequence|报文交互|交换顺序|三次握手|四次挥手/.test(text)) return 'sequence';
  if (/层级|分类|体系|树|tree|结构|hierarchy/.test(text)) return 'tree';
  if (
    input.node.nodeType === 'calculation' ||
    /对比|区别|比较|compare|vs\b|权衡|优缺点/.test(text)
  ) {
    return 'compare';
  }
  if (input.dominantFactor === 'depth' && input.node.nodeType === 'derivation') return 'tree';
  return 'flow';
}

export function computeDiagramContentHash(input: S11Input, variantIndex = input.variantIndex ?? 0): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        nodeId: input.node.id,
        lectureHash: input.lecture.contentHash,
        promptVersion: S11_PROMPT_VERSION,
        variantIndex,
      }),
    )
    .digest('hex');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * D9-6 降级规格：严格复用现有 `DiagramSpec`（无 schema 改动）。
 * `kind='compare'`、两列 `group`（步骤、原文依据）、`edges=[]`、`status='degraded'`、
 * 稳定 ID（`step-01`/`ev-01`...）、`caption` 注明降级原因、`evidence` 指向真实页块。
 */
export function buildDegradedDiagram(input: S11Input, reason: string): DiagramSpec {
  const source = collectSourceMaterial(input.node, input.pages);
  const fallbackEvidence = collectFallbackEvidence(input, source.blocks);
  const cleanReason = truncateChars(reason || '校验未通过', 60);

  const rowSources: Array<{ stepText: string; detail: string; evLabel: string; ev?: Evidence }> = [];
  for (const section of input.lecture.outline) {
    if (rowSources.length >= MAX_DEGRADED_ROWS) break;
    const ev = section.evidence[0] ?? fallbackEvidence[0];
    rowSources.push({
      stepText: section.title,
      detail: section.body,
      evLabel:
        ev !== undefined
          ? `第 ${ev.page} 页 ${ev.blocks.slice(0, 2).join(',')}`
          : `第 ${input.node.pageSpan.from} 页`,
      ...(ev === undefined ? {} : { ev }),
    });
  }
  if (rowSources.length === 0) {
    const ev = fallbackEvidence[0];
    rowSources.push({
      stepText: input.node.title,
      detail: input.lecture.tldr || input.node.summary,
      evLabel: ev !== undefined ? `第 ${ev.page} 页 ${ev.blocks.slice(0, 2).join(',')}` : '原文',
      ...(ev === undefined ? {} : { ev }),
    });
  }

  const nodes: DiagramNode[] = [];
  const evidenceMap = new Map<string, Evidence>();
  for (let i = 0; i < rowSources.length; i += 1) {
    const row = rowSources[i]!;
    const idx = pad2(i + 1);
    nodes.push({
      id: `step-${idx}`,
      label: truncateChars(row.stepText, 18) || `步骤 ${idx}`,
      shape: 'rect',
      group: 'step',
      detail: row.detail,
    });
    nodes.push({
      id: `ev-${idx}`,
      label: truncateChars(row.evLabel, 18) || '原文依据',
      shape: 'note',
      group: 'evidence',
      ...(row.ev === undefined
        ? {}
        : { detail: `${row.ev.docId} 第 ${row.ev.page} 页 块 ${row.ev.blocks.join(', ')}` }),
    });
    if (row.ev !== undefined) {
      evidenceMap.set(`${row.ev.docId}:${row.ev.page}:${row.ev.blocks.join(',')}`, row.ev);
    }
  }

  const evidence = evidenceMap.size > 0 ? [...evidenceMap.values()] : fallbackEvidence;
  return DiagramSpecSchema.parse({
    nodeId: input.node.id,
    kind: 'compare',
    title: truncateChars(input.node.title, 40),
    caption: `图表校验未通过（${cleanReason}），已降级为步骤与原文依据对比表。`,
    groups: [
      { id: 'step', label: '步骤' },
      { id: 'evidence', label: '原文依据' },
    ],
    nodes,
    edges: [],
    evidence,
    status: 'degraded',
  });
}

function buildEvidenceList(
  rawEvidence: readonly { page: number; blocks: string[] }[] | undefined,
  docId: string,
  allowedRefs: ReadonlyMap<number, ReadonlySet<string>>,
  fallback: readonly Evidence[],
): Evidence[] {
  if (rawEvidence !== undefined && rawEvidence.length > 0) {
    const legal = normalizeRawEvidence(rawEvidence, docId, allowedRefs);
    if (legal.length > 0) return legal;
  }
  return fallback.map((ev) => ({ docId: ev.docId, page: ev.page, blocks: [...ev.blocks] }));
}

function normalizeAnchorCheck(text: string): string {
  return text.replace(/[\s\u3000]+/gu, '').toLowerCase();
}

/**
 * 从节点自身的讲义正文与术语表中提取已验证的短标签候选（2–18 字符、原字连续出现）。
 * 仅做确定性切分与长度过滤，不引入任何外部词库，也不放宽 C1–C4 校验。
 */
export function extractAnchorCandidates(
  lecture: Lecture,
  terms: readonly TermEntry[],
  lectureText: string,
  maxItems = 36,
): string[] {
  const normLecture = normalizeAnchorCheck(lectureText);
  const normTerms = terms.map((t) => normalizeAnchorCheck(t.term));
  const out: string[] = [];
  const seen = new Set<string>();

  const tryAdd = (raw: string, requireInLecture: boolean): void => {
    if (out.length >= maxItems) return;
    const cleaned = raw.replace(/^[\s\-•·\d.、()（）「」『』"']+|[\s。；;，,：:、()（）「」『』"']+$/gu, '').trim();
    const len = [...cleaned].length;
    if (len < 2 || len > 18) return;
    const norm = normalizeAnchorCheck(cleaned);
    if (norm === '' || seen.has(norm)) return;
    const inLecture = normLecture.includes(norm);
    const inTerms = normTerms.some((t) => t === norm || t.includes(norm));
    if (requireInLecture ? !inLecture : !inLecture && !inTerms) return;
    seen.add(norm);
    out.push(cleaned);
  };

  // 优先级 1：讲义小节标题（及其短片段）
  for (const section of lecture.outline) {
    tryAdd(section.title, true);
    for (const part of section.title.split(/[：:、，,与及和/()（）|]+/u)) {
      tryAdd(part, true);
    }
  }
  // 优先级 2：节点术语（≤ 18 字符）
  for (const term of terms) {
    tryAdd(term.term, false);
  }
  // 优先级 3：tldr / 段落首句 / 易错点中的短子句
  const snippetSources = [
    lecture.tldr,
    ...lecture.outline.map((s) => s.body),
    ...lecture.pitfalls,
  ];
  for (const text of snippetSources) {
    for (const part of text.split(/[。；;，,：:、（）()]+/u)) {
      const trimmed = part.trim();
      const len = [...trimmed].length;
      if (len >= 2 && len <= 16) {
        tryAdd(trimmed, true);
      }
    }
  }

  return out;
}

function buildPromptUserMessage(
  input: S11Input,
  lectureText: string,
  pageBlocks: readonly SourceBlock[],
  recommendedKind: DiagramKind,
  fallbackEvidence: readonly Evidence[],
  variantIndex: number,
  violations?: readonly string[],
): string {
  const candidates = extractAnchorCandidates(input.lecture, input.node.terms, lectureText);
  const termsText =
    input.node.terms.length > 0
      ? input.node.terms
          .map((t) => {
            const len = [...t.term].length;
            const lenNote = len > 18 ? ` [长度=${len}>18，禁止整词放入 label，可放 detail]` : ` [长度=${len}]`;
            return t.def !== undefined && t.def.trim() !== ''
              ? `- ${t.term}${lenNote}：${t.def}`
              : `- ${t.term}${lenNote}`;
          })
          .join('\n')
      : '（无）';

  const evidenceCatalog = new Map<number, Set<string>>();
  for (const block of pageBlocks) {
    const set = evidenceCatalog.get(block.page) ?? new Set<string>();
    set.add(block.blockId);
    evidenceCatalog.set(block.page, set);
  }
  for (const ev of fallbackEvidence) {
    const set = evidenceCatalog.get(ev.page) ?? new Set<string>();
    for (const blockId of ev.blocks) set.add(blockId);
    evidenceCatalog.set(ev.page, set);
  }
  const availableEv = [...evidenceCatalog.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([page, ids]) => `- page=${page}, blocks=${JSON.stringify([...ids].slice(0, 12))}`)
    .join('\n');

  const pageExcerpt = pageBlocks
    .slice(0, 24)
    .map((block) => `[p${block.page} ${block.blockId}] ${truncateChars(block.text, 120)}`)
    .join('\n');

  const lines = [
    `【节点信息】`,
    `标题：${input.node.title}`,
    `摘要：${input.node.summary}`,
    `类型：${input.node.nodeType}｜difficulty：${input.node.difficulty}`,
    `推荐图型（kind）：${recommendedKind}`,
    ...(input.confusion === undefined ? [] : [`难懂度（confusion）：${input.confusion.toFixed(2)}`]),
    ...(input.dominantFactor === undefined ? [] : [`主导因素：${input.dominantFactor}`]),
    ...(variantIndex > 0 ? [`变体序号：${variantIndex}（请换一种清晰的视角/图型组织，同时严格遵守全部约束）`] : []),
    '',
    '【可选短标签候选】（全部 ≤ 18 字且逐字出自本节点讲义/术语表；node.label 请直接从下列各项原样选取）',
    candidates.length > 0 ? candidates.map((c) => `- "${c}"`).join('\n') : '（请从下方【讲义正文】截取 ≤ 18 字连续短语）',
    '',
    '【讲义正文】（用于理解因果/步骤/对比关系并撰写 detail 与 caption）',
    lectureText,
    '',
    '【术语表】',
    termsText,
    '',
    '【原页文本】（仅用于核对证据页块，禁止把未出现在【讲义正文】里的英文词写入 label）',
    pageExcerpt || '（无）',
    '',
    '【可用证据】（evidence 字段只能从下列页与块 ID 选取）',
    availableEv,
  ];

  if (violations !== undefined && violations.length > 0) {
    lines.push(
      '',
      '【上轮校验失败，必须逐项修正后重新输出完整 JSON】',
      ...violations.map((v, i) => `${i + 1}. ${v}`),
      '强制要求：所有非例外 node.label 必须逐字取自【可选短标签候选】；edge.label 省略或仅用“是/否/超时/失败/成功/开始/结束”；flow/tree 绝不可成环！',
    );
  }

  return lines.join('\n');
}

export async function generateDiagramForNode(
  input: S11Input,
  client: StageClient | undefined,
  job: StageJob,
  options: StageRunOptions = {},
): Promise<S11DiagramResult> {
  const recommendedKind = chooseDiagramKind(input);
  const variantIndex = input.variantIndex ?? 0;
  const contentHash = computeDiagramContentHash(input, variantIndex);

  const finalizeDegraded = async (
    reason: string,
    llmCalls: number,
    usedRewrite: boolean,
  ): Promise<S11DiagramResult> => {
    const rawDegraded = buildDegradedDiagram(input, reason);
    const laidOut = await layoutDiagramSpec(rawDegraded);
    const lectureText = buildLectureText(input.lecture);
    const source = collectSourceMaterial(input.node, input.pages);
    const validation = validateDiagramSpec(laidOut, {
      lectureText,
      pageText: buildPageText(source.blocks),
      terms: input.node.terms.map((t) => t.term),
    });
    const svg = renderDiagramSvg(laidOut, { anchor: validation.anchor });
    return {
      nodeId: input.node.id,
      spec: laidOut,
      svg,
      validation,
      firstPass: false,
      usedRewrite,
      degraded: true,
      degradedReason: reason,
      llmCalls,
      contentHash,
      promptVersion: S11_PROMPT_VERSION,
      recommendedKind,
    };
  };

  if (input.budgetExhausted === true || client === undefined) {
    return finalizeDegraded(
      input.budgetExhausted === true ? 'TOKEN_BUDGET_EXCEEDED' : 'LLM_NOT_CONFIGURED',
      0,
      false,
    );
  }

  const systemPrompt = loadPrompt(S11_PROMPT_FILE);
  const source = collectSourceMaterial(input.node, input.pages);
  const lectureText = buildLectureText(input.lecture);
  const pageText = buildPageText(source.blocks);
  const termNames = input.node.terms.map((t) => t.term);
  const fallbackEvidence = collectFallbackEvidence(input, source.blocks);

  const runAttempt = async (
    priorViolations?: readonly string[],
  ): Promise<{
    spec?: DiagramSpec;
    validation?: DiagramValidationResult;
    violationTexts: string[];
    error?: string;
  }> => {
    const userPrompt = buildPromptUserMessage(
      input,
      lectureText,
      source.blocks,
      recommendedKind,
      fallbackEvidence,
      variantIndex,
      priorViolations,
    );
    const scope = stageScope(
      job,
      priorViolations === undefined ? `S11:${input.node.id}` : `S11:${input.node.id}:rewrite`,
    );
    const resp = await client.request(scope, {
      tier: 'reasoning',
      system: systemPrompt,
      user: userPrompt,
      schema: RawDiagramSchema,
      temperature: variantIndex > 0 ? 0.5 : 0.2,
      maxTokens: 4096,
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    const parsed = RawDiagramSchema.safeParse(resp.data);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const errMsg = `结构不合法（${first?.path.join('.') || 'root'}）：${first?.message ?? 'schema mismatch'}`;
      return { violationTexts: [errMsg], error: errMsg };
    }

    const raw = parsed.data;
    const evidence = buildEvidenceList(
      raw.evidence,
      input.node.pageSpan.docId,
      source.allowedRefs,
      fallbackEvidence,
    );
    const candidate: DiagramSpec = {
      nodeId: input.node.id,
      kind: raw.kind,
      title: raw.title.trim(),
      caption: raw.caption.trim(),
      nodes: raw.nodes.map((node) => ({
        id: node.id,
        label: node.label.trim(),
        shape: node.shape,
        ...(node.group === undefined ? {} : { group: node.group }),
        ...(node.detail === undefined ? {} : { detail: node.detail }),
      })),
      edges: raw.edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        ...(edge.label === undefined ? {} : { label: edge.label.trim() }),
        style: edge.style,
        arrow: edge.arrow,
      })),
      ...(raw.groups === undefined ? {} : { groups: raw.groups }),
      ...(raw.legend === undefined ? {} : { legend: raw.legend }),
      evidence,
      status: 'verified',
    };

    const valCtx: DiagramValidationContext = {
      lectureText,
      pageText,
      terms: termNames,
      ...(raw.timeOrder === undefined ? {} : { timeOrder: raw.timeOrder }),
    };
    const validation = validateDiagramSpec(candidate, valCtx);
    if (validation.passed) {
      return { spec: candidate, validation, violationTexts: [] };
    }
    return {
      spec: candidate,
      validation,
      violationTexts: validation.violations.map((v) => `[${v.axis}] ${v.detail}`),
    };
  };

  let llmCalls = 0;
  let lastViolations: string[];

  try {
    llmCalls += 1;
    const first = await runAttempt();
    if (first.spec !== undefined && first.validation?.passed === true) {
      const laidOut = await layoutDiagramSpec(first.spec);
      const svg = renderDiagramSvg(laidOut, { anchor: first.validation.anchor });
      return {
        nodeId: input.node.id,
        spec: laidOut,
        svg,
        validation: first.validation,
        firstPass: true,
        usedRewrite: false,
        degraded: false,
        llmCalls,
        contentHash,
        promptVersion: S11_PROMPT_VERSION,
        recommendedKind,
      };
    }
    lastViolations = first.violationTexts;
  } catch (error) {
    if (options.signal?.aborted) throw error;
    lastViolations = [errorMessage(error)];
  }

  // 失败仅定向重写一次（§5.10）
  try {
    llmCalls += 1;
    const second = await runAttempt(lastViolations);
    if (second.spec !== undefined && second.validation?.passed === true) {
      const laidOut = await layoutDiagramSpec(second.spec);
      const svg = renderDiagramSvg(laidOut, { anchor: second.validation.anchor });
      return {
        nodeId: input.node.id,
        spec: laidOut,
        svg,
        validation: second.validation,
        firstPass: false,
        usedRewrite: true,
        degraded: false,
        llmCalls,
        contentHash,
        promptVersion: S11_PROMPT_VERSION,
        recommendedKind,
      };
    }
    lastViolations = second.violationTexts;
  } catch (error) {
    if (options.signal?.aborted) throw error;
    lastViolations = [errorMessage(error)];
  }

  return finalizeDegraded(lastViolations[0] ?? '图表校验未通过', llmCalls, true);
}

export async function runS11Batch(
  inputs: readonly S11Input[],
  client: StageClient | undefined,
  job: StageJob,
  options: StageRunOptions & { concurrency?: number } = {},
): Promise<S11BatchResult> {
  const limit = pLimit(Math.max(1, Math.floor(options.concurrency ?? DEFAULT_S11_CONCURRENCY)));
  const results = await Promise.all(
    inputs.map((input) => limit(() => generateDiagramForNode(input, client, job, options))),
  );
  const total = results.length;
  const firstPassCount = results.filter((r) => r.firstPass).length;
  const degradedCount = results.filter((r) => r.degraded).length;
  const verifiedCount = total - degradedCount;
  return {
    results,
    total,
    firstPassCount,
    verifiedCount,
    degradedCount,
    firstPassRate: total === 0 ? 0 : firstPassCount / total,
    degradedRate: total === 0 ? 0 : degradedCount / total,
  };
}
