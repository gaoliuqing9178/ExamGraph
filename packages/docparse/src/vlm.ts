/**
 * PARSE-10 —— 图片块的 VLM 图注：§5.3 的四条触发条件 + 单课 120 次上限。
 *
 * 成本控制的关键在触发条件：只有「整页靠在图上讲」「标题页配图」「正文全是短标签的示意图」
 * 「前 3 页」才值得花一次 vision 调用。超出上限时按「页序 × 面积」降序取前 120。
 *
 * 结果写入 block 的 caption / keyTerms / latex；模型返回的 `type` 只出现在结果列表里
 * （不改 DocBlock 契约），供 AGENT-03 的 S3 抽取输入使用。
 * 任何单张图的失败或超时都只影响它自己：image 块保留、caption 省略、整页照常可解析。
 */
import type { BBox, DocBlock, DocPage } from '@examgraph/schema';

import { DEFAULT_VISION_TIMEOUT_MS, VisionTimeoutError, withVisionTimeout } from './vision.js';

/** 每门课 VLM 调用上限（§5.3） */
export const VLM_CALL_LIMIT = 120;
/** ① textOnPage < 80 */
export const VLM_TEXT_ON_PAGE_MAX = 80;
/** ① imageArea > 0.25 */
export const VLM_IMAGE_AREA_RULE1 = 0.25;
/** ② imageArea > 0.15 */
export const VLM_IMAGE_AREA_RULE2 = 0.15;
/** ③ 正文块平均 < 6 字 */
export const VLM_SHORT_LABEL_AVG = 6;
/** ④ 前 3 页 */
export const VLM_FIRST_PAGES = 3;

export type VlmTriggerRule = 1 | 2 | 3 | 4;

export interface PageTextStats {
  /** 该页 kind=text 块的字符数合计 */
  textOnPage: number;
  /** 该页存在 role=title 的块 */
  hasTitle: boolean;
  /** role=body 的 text/table 块数量（只计非空） */
  bodyBlockCount: number;
  /** 上述块的平均字符数（trim 后）；没有正文块时为 0，按「平均 0 字」参与规则 ③ */
  bodyAvgChars: number;
}

/** 页级文本统计：触发条件 ①②③ 的输入 */
export function computePageTextStats(page: DocPage): PageTextStats {
  let textOnPage = 0;
  let hasTitle = false;
  let bodyChars = 0;
  let bodyBlockCount = 0;

  for (const block of page.blocks) {
    if (block.kind === 'note') continue;
    if (block.role === 'title') hasTitle = true;
    if (block.kind === 'text') textOnPage += block.text.length;
    if ((block.kind === 'text' || block.kind === 'table') && block.role === 'body') {
      const trimmed = block.text.trim();
      if (trimmed !== '') {
        bodyBlockCount += 1;
        bodyChars += trimmed.length;
      }
    }
  }

  return {
    textOnPage,
    hasTitle,
    bodyBlockCount,
    bodyAvgChars: bodyBlockCount === 0 ? 0 : bodyChars / bodyBlockCount,
  };
}

/** 归一化 bbox 面积；无 bbox 时为 0 */
export function imageAreaOf(block: DocBlock): number {
  const bbox = block.bbox;
  if (bbox === undefined) return 0;
  const w = Math.abs(bbox.x1 - bbox.x0);
  const h = Math.abs(bbox.y1 - bbox.y0);
  return w * h;
}

/**
 * 命中即返回规则号（按 ①→④ 的固定优先级），都不满足返回 undefined。
 * 规则本身是纯函数，阈值全部来自 §5.3。
 *
 * 规则 ③ 的口径（2026-12-10 负责人裁决）：页面**没有正文块**时按「平均 0 字」处理，同样命中 ③ ——
 * 纯图页没有短标签可判，若因此漏掉图注就与 §5.3「纯图片课件走 VLM 图注」的意图相悖。
 */
export function matchTrigger(
  stats: PageTextStats,
  page: number,
  imageArea: number,
): VlmTriggerRule | undefined {
  if (stats.textOnPage < VLM_TEXT_ON_PAGE_MAX && imageArea > VLM_IMAGE_AREA_RULE1) return 1;
  if (stats.hasTitle && imageArea > VLM_IMAGE_AREA_RULE2) return 2;
  if (stats.bodyAvgChars < VLM_SHORT_LABEL_AVG) return 3;
  if (page <= VLM_FIRST_PAGES) return 4;
  return undefined;
}

/** 单个 image 块在本页是否触发图注；返回命中的规则号 */
export function evaluateTrigger(page: DocPage, block: DocBlock): VlmTriggerRule | undefined {
  if (block.kind !== 'image') return undefined;
  return matchTrigger(computePageTextStats(page), page.page, imageAreaOf(block));
}

export interface CaptionCandidate {
  docId: string;
  page: number;
  blockId: string;
  /** 归一化 bbox 面积 */
  area: number;
  rule: VlmTriggerRule;
  bbox?: BBox;
}

interface IndexedCandidate extends CaptionCandidate {
  pageIndex: number;
  blockIndex: number;
}

function collectIndexedCandidates(
  pages: readonly DocPage[],
  forceAllImages = false,
): IndexedCandidate[] {
  const out: IndexedCandidate[] = [];
  pages.forEach((page, pageIndex) => {
    const stats = computePageTextStats(page);
    page.blocks.forEach((block, blockIndex) => {
      if (block.kind !== 'image') return;
      const area = imageAreaOf(block);
      const matched = matchTrigger(stats, page.page, area);
      const rule = matched ?? (forceAllImages ? 3 : undefined);
      if (rule === undefined) return;
      out.push({
        docId: page.docId,
        page: page.page,
        blockId: block.id,
        area,
        rule,
        pageIndex,
        blockIndex,
        ...(block.bbox === undefined ? {} : { bbox: block.bbox }),
      });
    });
  });
  return out;
}

/** 收集全部满足触发条件的 image 块（文档序） */
export function collectCaptionCandidates(pages: readonly DocPage[]): CaptionCandidate[] {
  return collectIndexedCandidates(pages).map(({ pageIndex: _p, blockIndex: _b, ...candidate }) => candidate);
}

/** 「页序 × 面积」降序；并列按 blockId 升序，再按页号与 docId 兜底，保证确定性 */
function compareCandidates(a: CaptionCandidate, b: CaptionCandidate): number {
  const keyA = a.page * a.area;
  const keyB = b.page * b.area;
  if (keyA !== keyB) return keyB - keyA;
  if (a.blockId !== b.blockId) return a.blockId < b.blockId ? -1 : 1;
  if (a.page !== b.page) return a.page - b.page;
  if (a.docId !== b.docId) return a.docId < b.docId ? -1 : 1;
  return 0;
}

/** 超出上限时按「页序 × 面积」降序取前 limit 个 */
export function selectCaptionCandidates(
  candidates: readonly CaptionCandidate[],
  limit: number = VLM_CALL_LIMIT,
): CaptionCandidate[] {
  const sorted = [...candidates].sort(compareCandidates);
  return sorted.slice(0, Math.max(0, limit));
}

export interface ImageCaptionRequest {
  docId: string;
  page: number;
  blockId: string;
  /** 归一化 bbox，供宿主裁剪或定位图片 */
  bbox?: BBox;
  signal: AbortSignal;
}

export interface ImageCaptionResult {
  caption: string;
  keyTerms: string[];
  /** 模型给出的图类型；按裁决只进结果列表，不写入 DocBlock */
  type: string;
  latex?: string;
}

/** 生产 provider 与计费归 AGENT-02；docparse 只认这个注入契约 */
export interface ImageCaptionAdapter {
  caption(request: ImageCaptionRequest): Promise<ImageCaptionResult>;
}

export type ImageCaptionStatus = 'ok' | 'failed' | 'timeout';

export interface ImageCaptionRecord {
  page: number;
  blockId: string;
  status: ImageCaptionStatus;
  caption?: string;
  keyTerms?: string[];
  type?: string;
  message?: string;
}

export interface CaptionImagesOptions {
  limit?: number;
  timeoutMs?: number;
  /** 全篇纯图课件时强制收集全部 image 块（仍受单课 limit 上限约束） */
  forceAllImages?: boolean;
}

export interface CaptionImagesResult {
  pages: DocPage[];
  /** 逐次调用的记录（文档序），长度即实际调用数 */
  results: ImageCaptionRecord[];
  /** 满足触发条件的候选总数 */
  candidateCount: number;
}

function positionKey(pageIndex: number, blockIndex: number): string {
  return `${pageIndex}\u0000${blockIndex}`;
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === 'string');
}

async function captionOne(
  page: DocPage,
  block: DocBlock,
  adapter: ImageCaptionAdapter,
  timeoutMs: number,
): Promise<{ block: DocBlock; record: ImageCaptionRecord }> {
  try {
    const result = await withVisionTimeout(
      (signal) =>
        adapter.caption({
          docId: page.docId,
          page: page.page,
          blockId: block.id,
          ...(block.bbox === undefined ? {} : { bbox: block.bbox }),
          signal,
        }),
      timeoutMs,
    );

    const caption = typeof result.caption === 'string' ? result.caption : '';
    if (caption.trim() === '') {
      return {
        block,
        record: {
          page: page.page,
          blockId: block.id,
          status: 'failed',
          message: 'vision 返回的 caption 为空',
        },
      };
    }

    const keyTerms = stringList(result.keyTerms);
    const latex = typeof result.latex === 'string' && result.latex.trim() !== '' ? result.latex : undefined;

    return {
      block: {
        ...block,
        caption,
        ...(keyTerms === undefined ? {} : { keyTerms }),
        ...(latex === undefined ? {} : { latex }),
      },
      record: {
        page: page.page,
        blockId: block.id,
        status: 'ok',
        caption,
        ...(keyTerms === undefined ? {} : { keyTerms }),
        ...(typeof result.type === 'string' ? { type: result.type } : {}),
      },
    };
  } catch (err) {
    return {
      block,
      record: {
        page: page.page,
        blockId: block.id,
        status: err instanceof VisionTimeoutError ? 'timeout' : 'failed',
        message: (err as Error).message,
      },
    };
  }
}

/**
 * 按触发条件与上限对 image 块做图注，成功才写 caption / keyTerms / latex。
 * 输入页不被改写；失败或超时的块保留为可引用的 image 块（caption 省略）。
 *
 * 上限按 **docId 分组各自计**（每门课独立配额）：多门课的页合并调用时不会互相摊薄。
 */
export async function captionImages(
  pages: readonly DocPage[],
  adapter: ImageCaptionAdapter,
  options: CaptionImagesOptions = {},
): Promise<CaptionImagesResult> {
  const limit = options.limit ?? VLM_CALL_LIMIT;
  const timeoutMs = options.timeoutMs ?? DEFAULT_VISION_TIMEOUT_MS;

  const candidates = collectIndexedCandidates(pages, options.forceAllImages === true);
  const byDoc = new Map<string, IndexedCandidate[]>();
  for (const candidate of candidates) {
    const group = byDoc.get(candidate.docId);
    if (group === undefined) byDoc.set(candidate.docId, [candidate]);
    else group.push(candidate);
  }

  // 用 (pageIndex, blockIndex) 定位入选块，避免页内重复 blockId 把单课调用数推过上限
  const selected = new Set<string>();
  const cap = Math.max(0, limit);
  for (const group of byDoc.values()) {
    const sorted = [...group].sort(
      (a, b) => compareCandidates(a, b) || a.pageIndex - b.pageIndex || a.blockIndex - b.blockIndex,
    );
    for (const candidate of sorted.slice(0, cap)) {
      selected.add(positionKey(candidate.pageIndex, candidate.blockIndex));
    }
  }

  const results: ImageCaptionRecord[] = [];
  const outPages: DocPage[] = [];

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex];
    if (page === undefined) continue;
    const blocks: DocBlock[] = [];
    for (let blockIndex = 0; blockIndex < page.blocks.length; blockIndex += 1) {
      const block = page.blocks[blockIndex];
      if (block === undefined) continue;
      if (block.kind !== 'image' || !selected.has(positionKey(pageIndex, blockIndex))) {
        blocks.push(block);
        continue;
      }
      const outcome = await captionOne(page, block, adapter, timeoutMs);
      results.push(outcome.record);
      blocks.push(outcome.block);
    }
    outPages.push({ ...page, blocks });
  }

  return { pages: outPages, results, candidateCount: candidates.length };
}
