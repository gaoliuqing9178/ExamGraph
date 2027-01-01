/**
 * AGENT-03 S3 —— 按章抽取知识点并汇总为全课程节点与术语表（§5.4、§5.5）。
 *
 * - 抽取输入复用 PARSE-04 的 buildExtractionSegments / renderExtractionInput，
 *   再补入可用图注/术语（image 块的 caption/keyTerms），按章限定页码与文档。
 * - 证据只接受本章抽取输入中真实存在的 page + block；空 blocks、无效页/块、
 *   其他文档的同号页块都不计入。节点无有效证据则丢弃并告警。
 * - 单章失败独立重试 2 次（共 3 次尝试），仍失败标记待补；不拖累其他章节。
 * - 同输入、同模型响应下输出完全可复现。
 */
import type { DocPage, Evidence, NodeType } from '@examgraph/schema';
import { NodeTypeSchema } from '@examgraph/schema';
import { buildExtractionSegments, renderExtractionInput } from '@examgraph/docparse';
import pLimit from 'p-limit';
import { z } from 'zod';

import {
  ModelFailure,
  isFatalUpstreamError,
  isNonRetryableOutputError,
  type SharedAttemptBudget,
} from '../llm/client.js';
import { stageScope, type StageClient, type StageJob, type StageRunOptions } from './common.js';
import { loadPrompt } from './prompt.js';
import type { S2Chapter } from './s2-skeleton.js';

export const S3_PROMPT_VERSION = 's3_v2';
const S3_PROMPT_FILE = 's3_v2.md';
const CHAPTER_MAX_ATTEMPTS = 3;
const CHAPTER_MAX_PHYSICAL_CALLS = 4;
const DEFAULT_S3_CONCURRENCY = 3;

type Difficulty = 1 | 2 | 3 | 4 | 5;
const DifficultySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

const S3ModelNodeSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  nodeType: NodeTypeSchema,
  difficulty: DifficultySchema,
  pageSpan: z.object({ from: z.number().int().min(1), to: z.number().int().min(1) }),
  terms: z.array(z.object({ term: z.string().min(1), def: z.string() })).default([]),
  evidence: z.array(
    z.object({ page: z.number().int().min(1), blocks: z.array(z.string().min(1)) }),
  ),
});

export const S3ChapterOutputSchema = z.object({ nodes: z.array(S3ModelNodeSchema) });
export type S3ChapterOutput = z.infer<typeof S3ChapterOutputSchema>;

export interface S3Input {
  pages: readonly DocPage[];
  chapters: readonly S2Chapter[];
  courseName?: string;
}

export interface S3RunOptions extends StageRunOptions {
  concurrency?: number;
}

export interface S3NodeDraft {
  id: string;
  chapterId: string;
  title: string;
  summary: string;
  nodeType: NodeType;
  difficulty: Difficulty;
  pageSpan: { docId: string; from: number; to: number };
  terms: { term: string; def: string }[];
  evidence: Evidence[];
}

export interface S3ChapterResult {
  chapterId: string;
  status: 'ok' | 'pending';
  attempts: number;
  nodes: S3NodeDraft[];
  error?: string;
}

export interface S3Result {
  nodes: S3NodeDraft[];
  terms: { term: string; def: string }[];
  chapters: S3ChapterResult[];
  pendingChapters: string[];
  warnings: string[];
  promptVersion: string;
}

export interface ChapterExtractionInput {
  chapterId: string;
  text: string;
  /** 本章允许引用的块：page -> blockId 集合 */
  refs: ReadonlyMap<number, ReadonlySet<string>>;
}

export function buildChapterExtractionInput(
  chapter: S2Chapter,
  pages: readonly DocPage[],
): ChapterExtractionInput {
  const chapterPages = pages
    .filter(
      (page) =>
        page.docId === chapter.docId &&
        page.page >= chapter.pageFrom &&
        page.page <= chapter.pageTo,
    )
    .sort((a, b) => a.page - b.page);
  const segments = buildExtractionSegments(chapterPages);
  const refs = new Map<number, Set<string>>();
  const addRef = (page: number, blockId: string): void => {
    let set = refs.get(page);
    if (set === undefined) {
      set = new Set();
      refs.set(page, set);
    }
    set.add(blockId);
  };
  for (const segment of segments) addRef(segment.page, segment.blockId);
  const captions: string[] = [];
  for (const page of chapterPages) {
    for (const block of page.blocks) {
      if (block.kind !== 'image') continue;
      const caption = block.caption?.trim() ?? '';
      const keyTerms = (block.keyTerms ?? []).map((term) => term.trim()).filter((term) => term !== '');
      if (caption === '' && keyTerms.length === 0) continue;
      addRef(page.page, block.id);
      const lines = [`[doc=${page.docId} page=${page.page} block=${block.id} kind=image]`];
      if (caption !== '') lines.push(`caption: ${caption}`);
      if (keyTerms.length > 0) lines.push(`keyTerms: ${keyTerms.join(', ')}`);
      captions.push(lines.join('\n'));
    }
  }
  const base = renderExtractionInput(segments);
  const text = [base, ...captions].filter((part) => part !== '').join('\n\n');
  return { chapterId: chapter.id, text, refs };
}

/**
 * 紧凑版 S3 章节抽取渲染（仅用于 S3 模型请求，不改变 `buildChapterExtractionInput` 与 `packages/docparse`）：
 * - 章级头声明一次 `docId`，按真实页码分段输出 `=== p<page> ===`；
 * - 省略约定的默认 `kind=text` 与 `role=body`，完整保留 `note`、`table`、`formula`、`image` 等非默认标记；
 * - 正文、真实页码、原始 `blockId`、块顺序与引用集合 `refs` 严格保持不变。
 */
export function buildCompactChapterExtractionInput(
  chapter: S2Chapter,
  pages: readonly DocPage[],
): ChapterExtractionInput {
  const chapterPages = pages
    .filter(
      (page) =>
        page.docId === chapter.docId &&
        page.page >= chapter.pageFrom &&
        page.page <= chapter.pageTo,
    )
    .sort((a, b) => a.page - b.page);
  const segments = buildExtractionSegments(chapterPages);
  const refs = new Map<number, Set<string>>();
  const addRef = (page: number, blockId: string): void => {
    let set = refs.get(page);
    if (set === undefined) {
      set = new Set();
      refs.set(page, set);
    }
    set.add(blockId);
  };
  const pageLines = new Map<number, string[]>();
  const pushLine = (page: number, line: string): void => {
    let lines = pageLines.get(page);
    if (lines === undefined) {
      lines = [];
      pageLines.set(page, lines);
    }
    lines.push(line);
  };
  for (const segment of segments) {
    addRef(segment.page, segment.blockId);
    const meta: string[] = [segment.blockId];
    if (segment.kind !== 'text') meta.push(`kind=${segment.kind}`);
    if (segment.role !== undefined && segment.role !== 'body') meta.push(`role=${segment.role}`);
    pushLine(segment.page, `[${meta.join(' ')}] ${segment.text}`);
  }
  for (const page of chapterPages) {
    for (const block of page.blocks) {
      if (block.kind !== 'image') continue;
      const caption = block.caption?.trim() ?? '';
      const keyTerms = (block.keyTerms ?? []).map((term) => term.trim()).filter((term) => term !== '');
      if (caption === '' && keyTerms.length === 0) continue;
      addRef(page.page, block.id);
      const parts: string[] = [];
      if (caption !== '') parts.push(`caption: ${caption}`);
      if (keyTerms.length > 0) parts.push(`keyTerms: ${keyTerms.join(', ')}`);
      pushLine(page.page, `[${block.id} kind=image] ${parts.join(' | ')}`);
    }
  }
  const text = [...pageLines.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pageNo, lines]) => `=== p${pageNo} ===\n${lines.join('\n')}`)
    .join('\n\n');
  return { chapterId: chapter.id, text, refs };
}

function buildChapterTitleOutline(chapter: S2Chapter, pages: readonly DocPage[]): string[] {
  return pages
    .filter(
      (page) =>
        page.docId === chapter.docId &&
        page.page >= chapter.pageFrom &&
        page.page <= chapter.pageTo,
    )
    .sort((a, b) => a.page - b.page)
    .map((page) => {
      const titles = page.blocks
        .filter((block) => block.kind !== 'note' && block.role === 'title' && block.text.trim() !== '')
        .map((block) => block.text.replace(/\s+/g, ' ').trim());
      return titles.length > 0 ? `- p${page.page}: ${titles.join(' / ')}` : null;
    })
    .filter((line): line is string => line !== null);
}

const AUX_SLIDE_TITLE_RE =
  /^\s*(module\s+\d+\s+objectives?|objectives?|agenda|summary|module\s+\d+\s+summary|references?|thank\s+you|questions\??|小结|总结|课程目标|学习目标|参考文献|致谢|目录)\b/i;

function countSubstantivePages(chapter: S2Chapter, pages: readonly DocPage[]): number {
  const chapterPages = pages.filter(
    (page) =>
      page.docId === chapter.docId &&
      page.page >= chapter.pageFrom &&
      page.page <= chapter.pageTo,
  );
  if (chapterPages.length === 0) return Math.max(1, chapter.pageTo - chapter.pageFrom + 1);
  const substantive = chapterPages.filter((page) => {
    const title = page.blocks
      .filter((block) => block.kind !== 'note' && block.role === 'title' && block.text.trim() !== '')
      .map((block) => block.text.replace(/\s+/g, ' ').trim())
      .join(' / ');
    if (title !== '' && AUX_SLIDE_TITLE_RE.test(title)) return false;
    const bodyChars = page.blocks
      .filter((block) => block.kind !== 'note' && block.role !== 'title')
      .reduce((sum, block) => sum + block.text.trim().length, 0);
    // 跳过仅含章节标题的分隔页
    return bodyChars > 20;
  }).length;
  return Math.max(1, substantive);
}

function buildUserPrompt(
  input: S3Input,
  chapter: S2Chapter,
  extraction: ChapterExtractionInput,
  chapterCount: number,
): string {
  const totalPages = Math.max(
    1,
    input.chapters.reduce((sum, item) => sum + countSubstantivePages(item, input.pages), 0),
  );
  const chapterPages = countSubstantivePages(chapter, input.pages);
  const share = chapterPages / totalPages;
  // 按实质内容页占比分配节点预算，降低下限避免强行拆分单一协议，并避免辅助页拉高尾章上限。
  const perMin = Math.max(chapterPages >= 10 ? 3 : 2, Math.min(5, Math.round(34 * share)));
  const perMax = Math.max(perMin + 1, Math.min(7, Math.ceil(50 * share)));
  const outline = buildChapterTitleOutline(chapter, input.pages);
  return [
    `课程：${input.courseName ?? '未命名课程'}`,
    `章节：${chapter.id} ${chapter.title}（docId=${chapter.docId}，第 ${chapter.pageFrom}–${chapter.pageTo} 页，实质内容约 ${chapterPages}/${totalPages} 页）`,
    `全课章节（供避免跨章重复）：${input.chapters.map((item) => `${item.id}:${item.title}`).join('；')}`,
    `本课共 ${chapterCount} 章；本章占全课实质页数 ${(share * 100).toFixed(1)}%，**严格抽取 ${perMin}–${perMax} 个核心知识点**（不得超出上限 ${perMax} 个；忽略 objectives/summary/references/thank-you 等辅助页），全课目标 40–52 个。`,
    ...(outline.length > 0 ? ['', '本章页面标题目录（先按连续页段划分互不重叠的主题，再抽取节点）：', ...outline] : []),
    '',
    '本章抽取输入（章级 docId 已在上方声明；每页以 === p<页码> === 开头，省略默认 kind=text role=body）：',
    extraction.text,
  ].join('\n');
}

type ChapterRun =
  | {
      chapter: S2Chapter;
      attempts: number;
      ok: true;
      output: S3ChapterOutput;
      extraction: ChapterExtractionInput;
    }
  | {
      chapter: S2Chapter;
      attempts: number;
      ok: false;
      error: string;
      extraction: ChapterExtractionInput;
    };

async function runChapter(
  input: S3Input,
  chapter: S2Chapter,
  system: string,
  client: StageClient,
  job: StageJob,
  options: S3RunOptions,
): Promise<ChapterRun> {
  const extraction = buildCompactChapterExtractionInput(chapter, input.pages);
  if (extraction.text.trim() === '') {
    return { chapter, attempts: 0, ok: true, output: { nodes: [] }, extraction };
  }
  const user = buildUserPrompt(input, chapter, extraction, input.chapters.length);
  const chapterPages = Math.max(1, chapter.pageTo - chapter.pageFrom + 1);
  const scope = stageScope(job, `S3:${chapter.id}`);
  const attemptBudget: SharedAttemptBudget = { used: 0, max: CHAPTER_MAX_PHYSICAL_CALLS };
  let attempts = 0;
  let lastError = 'UNKNOWN';
  let retriedUnderExtracted = false;
  let bestOutput: S3ChapterOutput | undefined;
  let bestValidCount = -1;
  let activeUser = user;
  while (attempts < CHAPTER_MAX_ATTEMPTS) {
    if (attemptBudget.used >= attemptBudget.max) {
      lastError = 'CALL_LIMIT_EXCEEDED';
      break;
    }
    attempts += 1;
    try {
      const response = await client.request(scope, {
        tier: 'reasoning',
        system,
        user: activeUser,
        schema: S3ChapterOutputSchema,
        temperature: 0.1,
        maxTokens: 4096,
        attemptBudget,
        initialRetryReason: attempts > 1 ? 'outer_retry' : 'initial',
        ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
      const checked = S3ChapterOutputSchema.parse(response.data);
      const { nodes: valid } = validateChapterNodes(chapter, checked, extraction);
      if (valid.length > bestValidCount) {
        bestValidCount = valid.length;
        bestOutput = checked;
      }
      if (
        chapterPages >= 8 &&
        valid.length < 2 &&
        !retriedUnderExtracted &&
        attempts < CHAPTER_MAX_ATTEMPTS
      ) {
        retriedUnderExtracted = true;
        activeUser = `${user}\n\n提醒：上次输出有效节点过少（仅 ${valid.length} 个），未能覆盖这 ${chapterPages} 页章节的核心知识点。请重新按自然主题完整抽取，确保每个节点引用输入中真实存在的 page 与 blocks。`;
        continue;
      }
      return { chapter, attempts, ok: true, output: bestOutput ?? checked, extraction };
    } catch (error) {
      if (options.signal?.aborted || isFatalUpstreamError(error)) throw error;
      lastError = error instanceof Error ? error.message : String(error);
      if (bestOutput !== undefined) {
        return { chapter, attempts, ok: true, output: bestOutput, extraction };
      }
      if (isNonRetryableOutputError(error)) break;
    }
  }
  return { chapter, attempts, ok: false, error: lastError, extraction };
}

interface ValidatedNode {
  title: string;
  summary: string;
  nodeType: NodeType;
  difficulty: Difficulty;
  pageSpan: { docId: string; from: number; to: number };
  terms: { term: string; def: string }[];
  evidence: Evidence[];
}

function validateChapterNodes(
  chapter: S2Chapter,
  output: S3ChapterOutput,
  extraction: ChapterExtractionInput,
): { nodes: ValidatedNode[]; dropped: number } {
  const nodes: ValidatedNode[] = [];
  let dropped = 0;
  for (const raw of output.nodes) {
    const merged = new Map<number, string[]>();
    for (const item of raw.evidence) {
      const allowed = extraction.refs.get(item.page);
      if (allowed === undefined) continue;
      const blocks: string[] = [];
      for (const blockId of item.blocks) {
        if (!allowed.has(blockId) || blocks.includes(blockId)) continue;
        blocks.push(blockId);
      }
      if (blocks.length === 0) continue;
      const existing = merged.get(item.page) ?? [];
      for (const blockId of blocks) if (!existing.includes(blockId)) existing.push(blockId);
      merged.set(item.page, existing);
    }
    if (merged.size === 0) {
      dropped += 1;
      continue;
    }
    const evidence: Evidence[] = [...merged.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([page, blocks]) => ({ docId: chapter.docId, page, blocks }));
    const evidencePages = evidence.map((item) => item.page);
    const minPage = Math.min(...evidencePages);
    const maxPage = Math.max(...evidencePages);
    const spanValid =
      raw.pageSpan.from <= raw.pageSpan.to &&
      raw.pageSpan.from >= chapter.pageFrom &&
      raw.pageSpan.to <= chapter.pageTo;
    const pageSpan = spanValid
      ? { docId: chapter.docId, from: raw.pageSpan.from, to: raw.pageSpan.to }
      : { docId: chapter.docId, from: minPage, to: maxPage };
    const terms: { term: string; def: string }[] = [];
    const seenTerms = new Set<string>();
    for (const term of raw.terms) {
      const name = term.term.trim();
      if (name === '' || seenTerms.has(name)) continue;
      seenTerms.add(name);
      terms.push({ term: name, def: term.def.trim() });
    }
    nodes.push({
      title: raw.title.trim(),
      summary: raw.summary.trim(),
      nodeType: raw.nodeType,
      difficulty: raw.difficulty,
      pageSpan,
      terms,
      evidence,
    });
  }
  return { nodes, dropped };
}

function slugifyTitle(title: string): string {
  const words = title.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words === null || words.length === 0 ? 'node' : words.join('-');
}

function assignNodeId(title: string, used: Set<string>): string {
  const base = `n-${slugifyTitle(title)}`;
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

export async function extractNodes(
  input: S3Input,
  client: StageClient,
  job: StageJob,
  options: S3RunOptions = {},
): Promise<S3Result> {
  const chapters = [...input.chapters].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
  if (chapters.length === 0) {
    return {
      nodes: [],
      terms: [],
      chapters: [],
      pendingChapters: [],
      warnings: ['S3 没有可抽取的章节'],
      promptVersion: S3_PROMPT_VERSION,
    };
  }
  const system = loadPrompt(S3_PROMPT_FILE);
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? DEFAULT_S3_CONCURRENCY));
  const limit = pLimit(concurrency);
  let fatalError: unknown = null;
  let budgetExhausted = false;
  const runs = await Promise.all(
    chapters.map((chapter) =>
      limit(async () => {
        if (fatalError !== null) throw fatalError;
        if (budgetExhausted) {
          return {
            chapter,
            attempts: 0,
            ok: false as const,
            error: 'TOKEN_BUDGET_EXCEEDED',
            extraction: { chapterId: chapter.id, text: '', refs: new Map<number, Set<string>>() },
          };
        }
        try {
          const run = await runChapter(input, chapter, system, client, job, options);
          if (!run.ok && run.error === 'TOKEN_BUDGET_EXCEEDED') {
            budgetExhausted = true;
          }
          return run;
        } catch (error) {
          if (isFatalUpstreamError(error) && fatalError === null) {
            fatalError = error;
          }
          throw error;
        }
      }),
    ),
  );

  const usedIds = new Set<string>();
  const nodes: S3NodeDraft[] = [];
  const chapterResults: S3ChapterResult[] = [];
  const pendingChapters: string[] = [];
  const warnings: string[] = [];
  const termMap = new Map<string, string>();

  for (const run of runs) {
    const { chapter } = run;
    if (run.ok) {
      if (run.attempts === 0) {
        chapterResults.push({ chapterId: chapter.id, status: 'ok', attempts: 0, nodes: [] });
        warnings.push(`S3 第 ${chapter.id} 章没有可抽取文本，跳过`);
        continue;
      }
      const { nodes: valid, dropped } = validateChapterNodes(chapter, run.output, run.extraction);
      if (dropped > 0) warnings.push(`S3 第 ${chapter.id} 章丢弃 ${dropped} 个无有效证据的节点`);
      const chapterNodes = valid.map((node): S3NodeDraft => {
        const id = assignNodeId(node.title, usedIds);
        return { id, chapterId: chapter.id, ...node };
      });
      for (const node of chapterNodes) {
        nodes.push(node);
        for (const term of node.terms) {
          if (!termMap.has(term.term)) termMap.set(term.term, term.def);
        }
      }
      chapterResults.push({
        chapterId: chapter.id,
        status: 'ok',
        attempts: run.attempts,
        nodes: chapterNodes,
      });
    } else {
      pendingChapters.push(chapter.id);
      warnings.push(
        `S3 第 ${chapter.id} 章（${chapter.title}）抽取失败，已重试 2 次，标记待补：${run.error}`,
      );
      chapterResults.push({
        chapterId: chapter.id,
        status: 'pending',
        attempts: run.attempts,
        nodes: [],
        error: run.error,
      });
    }
  }

  if (nodes.length === 0 && budgetExhausted) {
    throw new ModelFailure('TOKEN_BUDGET_EXCEEDED');
  }

  return {
    nodes,
    terms: [...termMap.entries()].map(([term, def]) => ({ term, def })),
    chapters: chapterResults,
    pendingChapters,
    warnings,
    promptVersion: S3_PROMPT_VERSION,
  };
}
