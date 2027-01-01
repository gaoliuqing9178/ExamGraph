/**
 * AGENT-03 S2 —— 章节切分与骨架（§5.4）。
 *
 * 规则优先：用 title 块、页码与分隔页标记生成候选章首页；再交给 fast 模型纠偏。
 * 模型输出必须覆盖每个文档的全部页码且不重不漏；任何失败都按每 25 页切章并告警。
 */
import type { DocPage } from '@examgraph/schema';
import { z } from 'zod';

import { isFatalUpstreamError } from '../llm/client.js';
import { stageScope, type StageClient, type StageJob, type StageRunOptions } from './common.js';
import { loadPrompt } from './prompt.js';

export const S2_PROMPT_VERSION = 's2_v1';
const S2_PROMPT_FILE = 's2_v1.md';
const FALLBACK_CHUNK_PAGES = 25;
const OVERSIZED_DOC_MIN_PAGES = 60;
const OVERSIZED_CHAPTER_MAX_PAGES = 45;
const OVERSIZED_CANDIDATE_MIN_GAP = 10;

export interface S2SkeletonInput {
  pages: readonly DocPage[];
  courseName?: string;
}

export interface S2Chapter {
  id: string;
  title: string;
  order: number;
  docId: string;
  pageFrom: number;
  pageTo: number;
}

export interface S2Skeleton {
  chapters: S2Chapter[];
  warnings: string[];
  degraded: boolean;
  promptVersion: string;
}

export interface ChapterCandidate {
  docId: string;
  page: number;
  title: string;
  reason: string;
}

interface DocInfo {
  docId: string;
  pages: DocPage[];
  maxPage: number;
}

const TITLE_CHAPTER_RE = /^(chapter|unit|module|part|section|lecture|lesson)\s*(\d+|[ivxlc]+)\b/i;
const TITLE_CHAPTER_ZH_RE = /^第\s*[0-9一二三四五六七八九十百]+\s*[章节讲单元课]/;
const TITLE_NUMBERED_RE = /^\d{1,2}\s*[.、]\s*\S/;
const NON_CHAPTER_TITLE_RE =
  /(objectives?|summary|agenda|review|quiz|exercise|homework|references?|习题|小结|总结|目标|复习|目录)/i;
const DIVIDER_BODY_RE = /^(module|part|unit|section)\b/i;
const DIVIDER_BODY_ZH_RE = /^(模块|部分|第\s*[0-9一二三四五六七八九十百]+\s*部分)/;

function collapse(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

function groupDocuments(pages: readonly DocPage[]): DocInfo[] {
  const grouped = new Map<string, DocPage[]>();
  for (const page of pages) {
    const list = grouped.get(page.docId);
    if (list === undefined) grouped.set(page.docId, [page]);
    else list.push(page);
  }
  return [...grouped.entries()].map(([docId, list]) => {
    const sorted = [...list].sort((a, b) => a.page - b.page);
    return {
      docId,
      pages: sorted,
      maxPage: sorted.reduce((max, page) => Math.max(max, page.page), 0),
    };
  });
}

function titleBlocks(page: DocPage): string[] {
  return page.blocks
    .filter((block) => block.kind !== 'note' && block.role === 'title' && block.text.trim() !== '')
    .map((block) => collapse(block.text));
}

function bodyTexts(page: DocPage): string[] {
  return page.blocks
    .filter((block) => block.kind !== 'note' && block.role !== 'title' && block.text.trim() !== '')
    .map((block) => collapse(block.text));
}

export function pageTitle(page: DocPage): string {
  const titles = titleBlocks(page);
  return titles.length > 0 ? titles.join(' / ') : `第 ${page.page} 页`;
}

export function detectChapterCandidates(pages: readonly DocPage[]): ChapterCandidate[] {
  const candidates: ChapterCandidate[] = [];
  for (const doc of groupDocuments(pages)) {
    for (const [index, page] of doc.pages.entries()) {
      const titles = titleBlocks(page);
      const joined = titles.join(' / ');
      const divider = bodyTexts(page).find(
        (text) => DIVIDER_BODY_RE.test(text) || DIVIDER_BODY_ZH_RE.test(text),
      );
      let reason: string | undefined;
      if (index === 0) {
        reason = '文档首页';
      } else if (
        titles.length > 0 &&
        !NON_CHAPTER_TITLE_RE.test(joined) &&
        (TITLE_CHAPTER_RE.test(joined) ||
          TITLE_CHAPTER_ZH_RE.test(joined) ||
          TITLE_NUMBERED_RE.test(joined))
      ) {
        reason = '标题含章节标记';
      } else if (divider !== undefined) {
        reason = `页内含分隔标记：${divider.slice(0, 80)}`;
      }
      if (reason !== undefined) {
        candidates.push({
          docId: doc.docId,
          page: page.page,
          title: pageTitle(page),
          reason,
        });
      }
    }
  }
  return candidates;
}

const S2ModelChapterSchema = z.object({
  docId: z.string().min(1),
  title: z.string().min(1),
  pageFrom: z.number().int().min(1),
  pageTo: z.number().int().min(1),
});

function buildS2Schema(docs: readonly DocInfo[]) {
  const known = new Map(docs.map((doc) => [doc.docId, doc]));
  return z
    .object({ chapters: z.array(S2ModelChapterSchema).min(1) })
    .superRefine((value, ctx) => {
      value.chapters.forEach((chapter, index) => {
        const doc = known.get(chapter.docId);
        if (doc === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters', index, 'docId'],
            message: `未知 docId：${chapter.docId}`,
          });
          return;
        }
        if (chapter.pageFrom > chapter.pageTo) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters', index, 'pageFrom'],
            message: `章节 ${chapter.title} 的 pageFrom 大于 pageTo`,
          });
        }
        if (chapter.pageTo > doc.maxPage) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters', index, 'pageTo'],
            message: `章节 ${chapter.title} 的 pageTo 超出文档总页数 ${doc.maxPage}`,
          });
        }
      });
      for (const doc of docs) {
        const list = value.chapters
          .filter((chapter) => chapter.docId === doc.docId)
          .sort((a, b) => a.pageFrom - b.pageFrom);
        if (list.length === 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters'],
            message: `文档 ${doc.docId} 没有任何章节`,
          });
          continue;
        }
        let expected = 1;
        for (const chapter of list) {
          if (chapter.pageFrom !== expected) {
            ctx.addIssue({
              code: 'custom',
              path: ['chapters'],
              message: `文档 ${doc.docId} 章节未衔接：应从第 ${expected} 页开始，实际为 ${chapter.pageFrom}`,
            });
          }
          expected = chapter.pageTo + 1;
        }
        if (expected - 1 !== doc.maxPage) {
          ctx.addIssue({
            code: 'custom',
            path: ['chapters'],
            message: `文档 ${doc.docId} 章节未覆盖到最后一页 ${doc.maxPage}`,
          });
        }
      }
    });
}

function buildS2UserPrompt(
  input: S2SkeletonInput,
  docs: readonly DocInfo[],
  candidates: readonly ChapterCandidate[],
): string {
  const lines = [
    `课程：${input.courseName ?? '未命名课程'}`,
    '请把以下文档整理成覆盖全部页码的章节骨架，只输出 JSON。',
    '',
    '文档清单：',
  ];
  for (const doc of docs) {
    lines.push(`- docId=${doc.docId}，共 ${doc.maxPage} 页`);
    const docCandidates = candidates.filter((candidate) => candidate.docId === doc.docId);
    lines.push('  规则候选章首页：');
    if (docCandidates.length === 0) lines.push('  （无）');
    for (const candidate of docCandidates) {
      lines.push(`  - page ${candidate.page} | ${candidate.title} | ${candidate.reason}`);
    }
    lines.push('  全部页面标题（页码 | 标题）：');
    for (const page of doc.pages) lines.push(`  ${page.page} | ${pageTitle(page)}`);
  }
  return lines.join('\n');
}

function fallbackSkeleton(docs: readonly DocInfo[], reason: string): S2Skeleton {
  const chapters: S2Chapter[] = [];
  for (const doc of docs) {
    for (let from = 1; from <= doc.maxPage; from += FALLBACK_CHUNK_PAGES) {
      const to = Math.min(doc.maxPage, from + FALLBACK_CHUNK_PAGES - 1);
      chapters.push({
        id: `ch${chapters.length + 1}`,
        title: `第 ${from}–${to} 页`,
        order: chapters.length,
        docId: doc.docId,
        pageFrom: from,
        pageTo: to,
      });
    }
  }
  return {
    chapters,
    warnings: [`S2 fast 纠偏失败，按每 25 页切章并告警：${reason}`],
    degraded: true,
    promptVersion: S2_PROMPT_VERSION,
  };
}

function mergeTinyAdjacentChapters(raw: S2Chapter[]): S2Chapter[] {
  const byDoc = new Map<string, S2Chapter[]>();
  for (const ch of raw) {
    const list = byDoc.get(ch.docId) ?? [];
    list.push({ ...ch });
    byDoc.set(ch.docId, list);
  }
  const merged: S2Chapter[] = [];
  for (const list of byDoc.values()) {
    list.sort((a, b) => a.pageFrom - b.pageFrom);
    const totalPages = list.reduce((s, c) => s + Math.max(1, c.pageTo - c.pageFrom + 1), 0);
    if (totalPages >= 80) {
      let changed = true;
      while (changed && list.length > 2) {
        changed = false;
        for (let i = 0; i < list.length; i += 1) {
          const cur = list[i]!;
          const len = cur.pageTo - cur.pageFrom + 1;
          if (len >= 8) continue;
          const prev = i > 0 ? list[i - 1]! : undefined;
          const next = i + 1 < list.length ? list[i + 1]! : undefined;
          const prevSum = prev ? prev.pageTo - prev.pageFrom + 1 + len : Infinity;
          const nextSum = next ? next.pageTo - next.pageFrom + 1 + len : Infinity;
          if (Math.min(prevSum, nextSum) > 25) continue;
          if (prev && prevSum <= nextSum) {
            list[i - 1] = {
              ...prev,
              pageTo: cur.pageTo,
              title: `${prev.title} & ${cur.title}`.slice(0, 80),
            };
            list.splice(i, 1);
          } else if (next) {
            list[i + 1] = {
              ...next,
              pageFrom: cur.pageFrom,
              title: cur.pageFrom === 1 ? next.title : `${cur.title} & ${next.title}`.slice(0, 80),
            };
            list.splice(i, 1);
          }
          changed = true;
          break;
        }
      }
    }
    merged.push(...list);
  }
  return merged.map((ch, index) => ({
    ...ch,
    id: `ch${index + 1}`,
    order: index,
  }));
}

function splitOversizedChapters(
  chapters: readonly S2Chapter[],
  docs: readonly DocInfo[],
  candidates: readonly ChapterCandidate[],
): { chapters: S2Chapter[]; warnings: string[] } {
  const maxPageByDoc = new Map(docs.map((d) => [d.docId, d.maxPage]));
  const result: S2Chapter[] = [];
  const warnings: string[] = [];

  const subChunk = (docId: string, baseTitle: string, from: number, to: number): S2Chapter[] => {
    const out: S2Chapter[] = [];
    for (let start = from; start <= to; start += FALLBACK_CHUNK_PAGES) {
      const end = Math.min(to, start + FALLBACK_CHUNK_PAGES - 1);
      out.push({
        id: 'tmp',
        title: start === from && end === to ? baseTitle : `${baseTitle}（第 ${start}–${end} 页）`,
        order: 0,
        docId,
        pageFrom: start,
        pageTo: end,
      });
    }
    return out;
  };

  for (const ch of chapters) {
    const docMax = maxPageByDoc.get(ch.docId) ?? 0;
    const span = ch.pageTo - ch.pageFrom + 1;
    if (docMax < OVERSIZED_DOC_MIN_PAGES || span <= OVERSIZED_CHAPTER_MAX_PAGES) {
      result.push(ch);
      continue;
    }
    // 优先沿规则候选标题（间距 >= 10 页，避开相邻页重复标题）切分；仍超 45 页的区段再按 25 页细分
    const splits: ChapterCandidate[] = [];
    let lastPage = ch.pageFrom;
    const eligible = candidates
      .filter((c) => c.docId === ch.docId && c.page > ch.pageFrom && c.page <= ch.pageTo)
      .sort((a, b) => a.page - b.page);
    for (const c of eligible) {
      if (c.page - lastPage < OVERSIZED_CANDIDATE_MIN_GAP) continue;
      if (ch.pageTo - c.page + 1 < OVERSIZED_CANDIDATE_MIN_GAP) continue;
      splits.push(c);
      lastPage = c.page;
    }
    const pieces: S2Chapter[] = [];
    if (splits.length > 0) {
      let cursor = ch.pageFrom;
      let cursorTitle = ch.title;
      for (const s of splits) {
        const segEnd = s.page - 1;
        pieces.push(...subChunk(ch.docId, cursorTitle, cursor, segEnd));
        cursor = s.page;
        cursorTitle = collapse(s.title).slice(0, 60);
      }
      pieces.push(...subChunk(ch.docId, cursorTitle, cursor, ch.pageTo));
    } else {
      pieces.push(...subChunk(ch.docId, ch.title, ch.pageFrom, ch.pageTo));
    }
    warnings.push(
      `S2: 检测到超长章节「${ch.title}」（第 ${ch.pageFrom}–${ch.pageTo} 页，共 ${span} 页），已按${splits.length > 0 ? '规则候选与' : ''}页块切分为 ${pieces.length} 章。`,
    );
    result.push(...pieces);
  }

  return {
    chapters: result.map((ch, index) => ({ ...ch, id: `ch${index + 1}`, order: index })),
    warnings,
  };
}

export async function splitChapters(
  input: S2SkeletonInput,
  client: StageClient,
  job: StageJob,
  options: StageRunOptions = {},
): Promise<S2Skeleton> {
  const docs = groupDocuments(input.pages);
  if (docs.length === 0) {
    return {
      chapters: [],
      warnings: ['S2 没有可切分的文档页面'],
      degraded: true,
      promptVersion: S2_PROMPT_VERSION,
    };
  }
  const candidates = detectChapterCandidates(input.pages);
  const schema = buildS2Schema(docs);
  const docOrder = new Map(docs.map((doc, index) => [doc.docId, index]));
  try {
    const response = await client.request(stageScope(job, 'S2:skeleton'), {
      tier: 'fast',
      system: loadPrompt(S2_PROMPT_FILE),
      user: buildS2UserPrompt(input, docs, candidates),
      schema,
      temperature: 0.1,
      maxTokens: 2048,
      reasoningEffort: 'off',
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    const checked = schema.parse(response.data);
    const ordered = [...checked.chapters].sort(
      (a, b) =>
        (docOrder.get(a.docId) ?? 0) - (docOrder.get(b.docId) ?? 0) || a.pageFrom - b.pageFrom,
    );
    const rawChapters = ordered.map(
      (chapter, index): S2Chapter => ({
        id: `ch${index + 1}`,
        title: collapse(chapter.title),
        order: index,
        docId: chapter.docId,
        pageFrom: chapter.pageFrom,
        pageTo: chapter.pageTo,
      }),
    );
    const mergedChapters = mergeTinyAdjacentChapters(rawChapters);
    const guarded = splitOversizedChapters(mergedChapters, docs, candidates);
    const chapters = guarded.chapters;
    const warnings = [
      ...(mergedChapters.length < rawChapters.length
        ? [`S2: 已自动合并 ${rawChapters.length - mergedChapters.length} 个过短相邻章节（<8 页且合并后 ≤25 页）。`]
        : []),
      ...guarded.warnings,
    ];
    return { chapters, warnings, degraded: false, promptVersion: S2_PROMPT_VERSION };
  } catch (error) {
    if (options.signal?.aborted || isFatalUpstreamError(error)) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    return fallbackSkeleton(docs, reason);
  }
}
