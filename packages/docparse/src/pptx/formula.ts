/**
 * PARSE-05 —— OMML 公式：线性文本抽取与 vision 转写（LaTeX + 口语读法）。
 *
 * 规格 §5.3「公式处理」：m:oMath 里的 m:t 拼起来是线性文本，直接展示会丢结构；
 * 抽出线性文本后交给 vision tier 还原 LaTeX，并同时生成口语读法写入 speech。
 * **这是唯一允许模型"改写"原文的地方**，且结果只作为旁路字段（latex / speech），
 * 绝不回写 text；转写失败或超时一律保留线性原文。
 *
 * 解析侧（collectOMath / ommlLinearText）由 shapes.ts 在遍历形状时同步调用，
 * 转写（transcribeFormulas）是独立的异步 pass：parsePptx 保持同步与确定性。
 */
import type { BBox, DocBlock, DocPage } from '@examgraph/schema';
import { XMLParser } from 'fast-xml-parser';

import { DEFAULT_VISION_TIMEOUT_MS, VisionTimeoutError, withVisionTimeout } from '../vision.js';

/**
 * 公式必须按**文档序**取 m:t。默认解析会把同名兄弟节点聚成数组
 * （`m:r` 与 `m:sSub` 交错时顺序就丢了），因此公式单独用 preserveOrder 再解析一次。
 */
const orderedParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
});

type OrderedNode = Record<string, unknown>;

/** 公式所属分支：普通形状 / mc:Choice / mc:Fallback（与 shapes.ts 的遍历分支一一对应） */
export type FormulaBranch = 'none' | 'choice' | 'fallback';

export function formulaKey(branch: FormulaBranch, shapeId: string): string {
  return `${branch}\u0000${shapeId}`;
}

const SHAPE_TAGS = new Set(['p:sp', 'p:pic', 'p:graphicFrame', 'p:grpSp']);
const NV_TAGS = ['p:nvSpPr', 'p:nvPicPr', 'p:nvGraphicFramePr', 'p:nvGrpSpPr'] as const;

function tagOf(node: OrderedNode): string | undefined {
  for (const key of Object.keys(node)) {
    if (key !== ':@' && key !== '#text') return key;
  }
  return undefined;
}

function childrenOf(node: OrderedNode, tag: string): OrderedNode[] {
  const value = node[tag];
  return Array.isArray(value) ? (value as OrderedNode[]) : [];
}

function attrsOf(node: OrderedNode): Record<string, unknown> {
  const attrs = node[':@'];
  return typeof attrs === 'object' && attrs !== null ? (attrs as Record<string, unknown>) : {};
}

/** 形状的 cNvPr id（与 shapes.ts 的 shapeId 读同一个属性） */
function shapeIdOf(children: readonly OrderedNode[]): string | undefined {
  for (const child of children) {
    const tag = tagOf(child);
    if (tag === undefined || !(NV_TAGS as readonly string[]).includes(tag)) continue;
    for (const grand of childrenOf(child, tag)) {
      if (tagOf(grand) !== 'p:cNvPr') continue;
      const id = attrsOf(grand)['@_id'];
      if (typeof id === 'string') return id;
    }
  }
  return undefined;
}

/** 单个 oMath 内部：m:t 按文档序拼接（不 trim、不插分隔符） */
function mathTextOf(nodes: readonly OrderedNode[]): string {
  const parts: string[] = [];

  const walk = (list: readonly OrderedNode[]): void => {
    for (const node of list) {
      const tag = tagOf(node);
      if (tag === undefined) continue;
      if (tag === 'm:t') {
        for (const child of childrenOf(node, 'm:t')) {
          const text = child['#text'];
          if (typeof text === 'string') parts.push(text);
          else if (typeof text === 'number') parts.push(String(text));
        }
        continue;
      }
      walk(childrenOf(node, tag));
    }
  };

  walk(nodes);
  return parts.join('');
}

/**
 * 收集一张幻灯片里「每个形状、每个分支」的 oMath 线性文本（文档序）。
 *
 * 只取**顶层** oMath（嵌套归入外层），只收 m:t 非空的；
 * mc:AlternateContent 只看第一个 mc:Choice 与第一个 mc:Fallback，与 shapes.ts 的遍历口径一致。
 * 返回 Map 的键是 `formulaKey(branch, shapeId)`。
 */
export function collectFormulaTexts(xml: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  // 绝大多数幻灯片没有公式，跳过第二次解析
  if (!xml.includes('m:oMath')) return out;

  const root = orderedParser.parse(xml) as OrderedNode[];

  const walk = (
    nodes: readonly OrderedNode[],
    shapeId: string | undefined,
    branch: FormulaBranch,
  ): void => {
    for (const node of nodes) {
      const tag = tagOf(node);
      if (tag === undefined) continue;
      const children = childrenOf(node, tag);

      if (tag === 'm:oMath') {
        if (shapeId === undefined) continue;
        const text = mathTextOf(children);
        if (text.trim() === '') continue;
        const key = formulaKey(branch, shapeId);
        const list = out.get(key);
        if (list === undefined) out.set(key, [text]);
        else list.push(text);
        continue; // 不再深入：嵌套 oMath 归入外层
      }

      if (tag === 'mc:AlternateContent') {
        let choiceSeen = false;
        let fallbackSeen = false;
        for (const child of children) {
          const childTag = tagOf(child);
          if (childTag === 'mc:Choice') {
            if (choiceSeen) continue;
            choiceSeen = true;
            walk(childrenOf(child, 'mc:Choice'), shapeId, 'choice');
          } else if (childTag === 'mc:Fallback') {
            if (fallbackSeen) continue;
            fallbackSeen = true;
            walk(childrenOf(child, 'mc:Fallback'), shapeId, 'fallback');
          }
        }
        continue;
      }

      const nextShapeId = SHAPE_TAGS.has(tag) ? (shapeIdOf(children) ?? shapeId) : shapeId;
      walk(children, nextShapeId, branch);
    }
  };

  walk(root, undefined, 'none');
  return out;
}

export interface FormulaVisionRequest {
  docId: string;
  page: number;
  blockId: string;
  /** m:t 拼接的线性原文；调用方只读，不得改写 */
  text: string;
  /** 归一化 bbox，供宿主裁剪公式位图（可选） */
  bbox?: BBox;
  signal: AbortSignal;
}

export interface FormulaVisionResult {
  latex: string;
  speech: string;
}

/** 生产 provider 在 AGENT-02 接线；T2 用契约替身 */
export interface FormulaVisionAdapter {
  transcribe(request: FormulaVisionRequest): Promise<FormulaVisionResult>;
}

export type FormulaTranscriptionStatus = 'ok' | 'failed' | 'timeout';

export interface FormulaTranscription {
  page: number;
  blockId: string;
  status: FormulaTranscriptionStatus;
  latex?: string;
  speech?: string;
  message?: string;
}

export interface TranscribeFormulasOptions {
  timeoutMs?: number;
}

export interface TranscribeFormulasResult {
  pages: DocPage[];
  results: FormulaTranscription[];
}

/**
 * 成功转写的判定：latex 与 speech 都非空，且 speech 不含反斜杠命令
 * （口语读法是给 TTS 念的，夹带 \frac 之类命令等于没转写）。
 */
function isAcceptable(result: FormulaVisionResult): boolean {
  const latex = typeof result.latex === 'string' ? result.latex.trim() : '';
  const speech = typeof result.speech === 'string' ? result.speech.trim() : '';
  if (latex === '' || speech === '') return false;
  return !speech.includes('\\');
}

async function transcribeOne(
  page: DocPage,
  block: DocBlock,
  adapter: FormulaVisionAdapter,
  timeoutMs: number,
): Promise<{ block: DocBlock; record: FormulaTranscription }> {
  try {
    const result = await withVisionTimeout(
      (signal) =>
        adapter.transcribe({
          docId: page.docId,
          page: page.page,
          blockId: block.id,
          text: block.text,
          ...(block.bbox === undefined ? {} : { bbox: block.bbox }),
          signal,
        }),
      timeoutMs,
    );

    if (!isAcceptable(result)) {
      return {
        block,
        record: {
          page: page.page,
          blockId: block.id,
          status: 'failed',
          message: 'vision 返回的 latex/speech 不合格（为空或含反斜杠命令）',
        },
      };
    }

    return {
      block: { ...block, latex: result.latex, speech: result.speech },
      record: {
        page: page.page,
        blockId: block.id,
        status: 'ok',
        latex: result.latex,
        speech: result.speech,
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
 * 对 pages 里的 formula 块逐个调用 vision，成功才写 latex / speech。
 * 输入页不被改写；任何单个公式的失败或超时都只影响它自己，其余块原样保留。
 */
export async function transcribeFormulas(
  pages: readonly DocPage[],
  adapter: FormulaVisionAdapter,
  options: TranscribeFormulasOptions = {},
): Promise<TranscribeFormulasResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_VISION_TIMEOUT_MS;
  const results: FormulaTranscription[] = [];
  const outPages: DocPage[] = [];

  for (const page of pages) {
    const blocks: DocBlock[] = [];
    for (const block of page.blocks) {
      if (block.kind !== 'formula') {
        blocks.push(block);
        continue;
      }
      const outcome = await transcribeOne(page, block, adapter, timeoutMs);
      results.push(outcome.record);
      blocks.push(outcome.block);
    }
    outPages.push({ ...page, blocks });
  }

  return { pages: outPages, results };
}
