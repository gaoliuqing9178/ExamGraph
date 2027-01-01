import type { Provider, ProviderRequest } from '@examgraph/agent';
import { TTSClient, type TTSProviderAdapter } from '@examgraph/media';

/** 单帧真实 LAME3.100 编码的 MPEG-2 Layer III 24kHz 32kbps 单声道静音帧（96B = 24ms），Chromium 与 WebKit 均可无错解码。 */
const SILENT_MP3_FRAME = Buffer.from(
  '//NExKwAAANIAAAAADEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMu',
  'base64',
);

/** 构造合法 MPEG-2 Layer III 24kHz 32kbps 静音音频（每帧 96B = 24ms），供 Chromium 与 WebKit 实测播放。 */
export function makeSilentMp3(frameCount = 400): Uint8Array {
  const frameSize = SILENT_MP3_FRAME.length;
  const buf = new Uint8Array(frameCount * frameSize);
  for (let i = 0; i < frameCount; i += 1) {
    buf.set(SILENT_MP3_FRAME, i * frameSize);
  }
  return buf;
}

/** 外部 TTS 边界替身：返回合法 MP3 帧与与文本偏移一致的词级毫秒时间戳。 */
export function createQa01StubTtsClient(): TTSClient {
  const adapter: TTSProviderAdapter = {
    provider: 'volcengine',
    async synthesize(text) {
      const clean = text.trim() || '音频测试。';
      const chunks = clean.match(/[^，。！？；,.!?;]+[，。！？；,.!?;]?/gu) ?? [clean];
      const totalMs = Math.max(2400, chunks.length * 1200);
      const frameCount = Math.max(100, Math.ceil(totalMs / 24));
      const audio = makeSilentMp3(frameCount);
      const actualDurationMs = frameCount * 24;
      let cursor = 0;
      const wordBoundaries = chunks.map((part, idx) => {
        const startMs = Math.round((idx * actualDurationMs) / chunks.length);
        const endMs = Math.round(((idx + 1) * actualDurationMs) / chunks.length) - 40;
        const offset = clean.indexOf(part, cursor);
        const textOffset = offset >= 0 ? offset : cursor;
        cursor = textOffset + part.length;
        return {
          text: part,
          startMs,
          endMs: Math.max(startMs + 80, endMs),
          textOffset,
        };
      });
      return {
        audio,
        format: 'mp3',
        wordBoundaries,
        durationMs: actualDurationMs,
      };
    },
  };
  return new TTSClient({
    primary: adapter,
    maxAttempts: 1,
    timeoutMs: 10_000,
  });
}

interface ParsedRef {
  page: number;
  blockId: string;
  text: string;
}

function parseDocRefs(userPrompt: string): ParsedRef[] {
  const refs: ParsedRef[] = [];
  const docRe = /\[doc=[^\s\]]+\s+page=(\d+)\s+block=([^\s\]]+)[^\]]*\]\r?\n([^\n]*)/gu;
  let m: RegExpExecArray | null;
  while ((m = docRe.exec(userPrompt)) !== null) {
    refs.push({
      page: Number(m[1]),
      blockId: m[2]!,
      text: (m[3] ?? '').trim(),
    });
  }
  if (refs.length > 0) return refs;

  // s3_v2 紧凑格式：`=== p<页码> ===` 后接 `[<blockId>(?: kind=... role=...)?] <文本>`
  let currentPage: number | null = null;
  for (const rawLine of userPrompt.split(/\r?\n/u)) {
    const pageHeader = /^=== p(\d+) ===$/u.exec(rawLine.trim());
    if (pageHeader !== null) {
      currentPage = Number(pageHeader[1]);
      continue;
    }
    if (currentPage === null) continue;
    const blockMatch = /^\[([^\s\]]+)(?:\s+[^\]]*)?\]\s*(.*)$/u.exec(rawLine);
    if (blockMatch !== null) {
      refs.push({
        page: currentPage,
        blockId: blockMatch[1]!,
        text: (blockMatch[2] ?? '').trim(),
      });
    } else if (rawLine.trim() !== '' && refs.length > 0 && refs[refs.length - 1]!.page === currentPage) {
      const prev = refs[refs.length - 1]!;
      prev.text = prev.text === '' ? rawLine.trim() : `${prev.text} ${rawLine.trim()}`;
    }
  }
  if (refs.length > 0) return refs;

  const lineRe = /\[p(\d+)\s+([^\s\]]+)\]\s*([^\n]*)/gu;
  while ((m = lineRe.exec(userPrompt)) !== null) {
    refs.push({
      page: Number(m[1]),
      blockId: m[2]!,
      text: (m[3] ?? '').trim(),
    });
  }
  if (refs.length > 0) return refs;

  const listRe = /page=(\d+),\s*blocks=(\[[^\]]+\])/gu;
  while ((m = listRe.exec(userPrompt)) !== null) {
    try {
      const blocks = JSON.parse(m[2]!) as string[];
      if (blocks[0]) {
        refs.push({ page: Number(m[1]), blockId: blocks[0], text: '' });
      }
    } catch {
      // ignore
    }
  }
  return refs;
}

function extractTermsFromText(text: string): string[] {
  const words = text
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/u)
    .filter((w) => w.length >= 3 && !/^(the|and|for|with|that|this|from|are|was|not)$/iu.test(w));
  return [...new Set(words)].slice(0, 6);
}

function respondJson(data: unknown, promptTokens = 120, completionTokens = 80) {
  return {
    text: JSON.stringify(data),
    usage: { promptTokens, completionTokens },
  };
}

export interface Qa01StubLlmOptions {
  /** 在 S8 讲义阶段注入 TimeoutError（用于 AC4 模型超时降级）。 */
  failLectureTimeout?: boolean;
  /** 记录实际被调用的阶段标签。 */
  onCall?: (tag: string) => void;
}

/**
 * 外部 LLM 边界替身：严格从真实管线生成的 prompt 中提取真实页/块 ID 与术语，
 * 产出合规结构化 JSON（不替代 S1–S12 任何编排、校验、账本、落库或 SSE 逻辑）。
 */
export function createQa01StubLlmProvider(options: Qa01StubLlmOptions = {}): Provider {
  let quizSeq = 0;

  return async (req: ProviderRequest) => {
    const sys = req.system;
    const usr = req.user;

    // 1. S2 章节骨架切分
    if (sys.startsWith('# S2 ')) {
      options.onCall?.('S2');
      const docMatch = /docId=([^\s，,]+)，共\s*(\d+)\s*页/u.exec(usr);
      const docId = docMatch?.[1] ?? 'd1';
      const maxPage = Math.max(1, Number(docMatch?.[2] ?? 1));
      const cut1 = Math.max(1, Math.floor(maxPage / 3));
      const cut2 = Math.max(cut1 + 1, Math.floor((maxPage * 2) / 3));
      const chapters =
        maxPage >= 3
          ? [
              { docId, title: '基础概念与架构', pageFrom: 1, pageTo: cut1 },
              { docId, title: '核心机制与协议', pageFrom: cut1 + 1, pageTo: cut2 },
              { docId, title: '进阶应用与实战', pageFrom: cut2 + 1, pageTo: maxPage },
            ]
          : [{ docId, title: '课程主章', pageFrom: 1, pageTo: maxPage }];
      return respondJson({ chapters }, 240, 110);
    }

    // 2. S3 知识点抽取（引用真实解析页与块 ID）
    if (sys.startsWith('# S3 ')) {
      options.onCall?.('S3');
      const refs = parseDocRefs(usr).filter((r) => r.text.length > 0);
      const byPage = new Map<number, ParsedRef[]>();
      for (const r of refs) {
        const arr = byPage.get(r.page) ?? [];
        arr.push(r);
        byPage.set(r.page, arr);
      }
      const pages = [...byPage.keys()].sort((a, b) => a - b);
      const groupCount = Math.min(8, Math.max(1, Math.min(pages.length, 8)));
      const chunkSize = Math.max(1, Math.ceil(pages.length / groupCount));
      const nodes = [];
      for (let i = 0; i < pages.length; i += chunkSize) {
        const slice = pages.slice(i, i + chunkSize);
        const from = slice[0]!;
        const to = slice[slice.length - 1]!;
        const firstRef = byPage.get(from)?.[0] ?? refs[0]!;
        const rawSnippet = (firstRef.text || `第 ${from} 页知识点`).replace(/\s+/gu, ' ');
        const title = rawSnippet.slice(0, 36).trim() || `核心概念 ${from}`;
        const terms = extractTermsFromText(
          slice.flatMap((p) => (byPage.get(p) ?? []).slice(0, 2).map((b) => b.text)).join(' '),
        );
        nodes.push({
          title: `${title} (${from}-${to})`,
          summary: `围绕第 ${from}–${to} 页讲解 ${terms.slice(0, 3).join('、') || title} 的定义、原理与典型应用场景。`,
          nodeType: nodes.length % 2 === 0 ? 'concept' : 'comprehensive',
          difficulty: ((nodes.length % 3) + 2) as 2 | 3 | 4,
          pageSpan: { from, to },
          terms: (terms.length > 0 ? terms : [`概念${from}`]).slice(0, 4).map((t) => ({
            term: t,
            def: `${t} 在第 ${from}–${to} 页中的核心定义`,
          })),
          evidence: slice.slice(0, 3).map((p) => ({
            page: p,
            blocks: (byPage.get(p) ?? []).slice(0, 3).map((b) => b.blockId),
          })),
        });
      }
      return respondJson({ nodes }, 320, 220);
    }

    // 3. S4 先修边推理（确定性无环链，零跨章冲突）
    if (sys.startsWith('# S4 ')) {
      options.onCall?.('S4');
      if (usr.includes('跨章先修推理')) {
        return respondJson({ edges: [] }, 140, 20);
      }
      const ids = [...usr.matchAll(/^- id=([^\s;]+)/gmu)].map((m) => m[1]!);
      const edges = [];
      for (let i = 0; i < ids.length - 1; i += 1) {
        edges.push({
          source: ids[i]!,
          target: ids[i + 1]!,
          type: 'hard',
          confidence: 0.9,
          why: `${ids[i]} 是理解 ${ids[i + 1]} 的前置基础。`,
        });
      }
      return respondJson({ edges }, 180, 90);
    }

    // 4. S6 真题/范围对齐
    if (sys.startsWith('# S6 ')) {
      options.onCall?.('S6');
      const nodeIds = [
        ...usr.matchAll(/(?:^- id=|\bid=)([a-zA-Z0-9_-]+)|\[([a-zA-Z0-9_-]+)\]/gmu),
      ]
        .map((m) => m[1] ?? m[2] ?? '')
        .filter((id) => id.startsWith('n-'));
      if (sys.startsWith('# S6 范围')) {
        return respondJson(
          {
            matches: nodeIds.slice(0, 2).map((nodeId) => ({
              nodeId,
              emphasis: 'key',
              confidence: 0.85,
            })),
          },
          100,
          40,
        );
      }
      const targetId = nodeIds[0];
      return respondJson(
        {
          allocations: targetId ? [{ nodeId: targetId, share: 1, confidence: 0.9 }] : [],
        },
        120,
        45,
      );
    }

    // 5. S9 盲验通道
    if (sys.startsWith('# S9 客观题独立盲答') || req.tier === 'verify') {
      options.onCall?.('S9:verify');
      return respondJson({ answer: 'A' }, 60, 10);
    }

    // 6. S9 诊断/随堂/自检出题
    if (sys.startsWith('# S9 客观题生成')) {
      options.onCall?.('S9:gen');
      const refs = parseDocRefs(usr);
      const firstPage = refs[0]?.page ?? 1;
      const firstBlock = refs[0]?.blockId ?? 'sp1';
      const countMatch = /请生成\s*(\d+)\s*道/u.exec(usr);
      const count = Math.min(6, Math.max(1, Number(countMatch?.[1] ?? 1)));
      const titleMatch = /节点[：:]\s*([^\n]+)/u.exec(usr);
      const nodeLabel = titleMatch?.[1]?.trim() || '当前知识点';
      const questions = Array.from({ length: count }, () => {
        quizSeq += 1;
        return {
          qtype: 'single_choice' as const,
          stem: `[QA01-${quizSeq}] 关于 ${nodeLabel}（第 ${firstPage} 页），下列哪项陈述符合原页定义？`,
          options: [
            { key: 'A' as const, text: '按原页定义与前置条件执行正确处理流程' },
            { key: 'B' as const, text: '忽略所有前置约束并跳过校验' },
            { key: 'C' as const, text: '仅在离线打印场景有效' },
            { key: 'D' as const, text: '与本课程内容完全无关' },
          ],
          answerKey: 'A',
          explanation: `依据第 ${firstPage} 页原页定义，A 项表述正确。`,
          evidence: [{ page: firstPage, blocks: [firstBlock] }],
        };
      });
      return respondJson({ questions }, 190, 140);
    }

    // 7. S11 图表生成（直接选用【可选短标签候选】以保证 C2 锚定命中且引用真实页块）
    if (sys.includes('图表结构生成器（S11）')) {
      options.onCall?.('S11');
      const refs = parseDocRefs(usr);
      const firstPage = refs[0]?.page ?? 1;
      const firstBlock = refs[0]?.blockId ?? 'sp1';
      const secondBlock = refs[1]?.blockId ?? firstBlock;
      const titleMatch = /标题：([^\n]+)/u.exec(usr);
      const title = titleMatch?.[1]?.trim() || '知识点流程图';
      const candidateSection = /【可选短标签候选】[\s\S]*?(?=\n\n【|\n【|$)/u.exec(usr)?.[0] ?? '';
      const candLabels = [...candidateSection.matchAll(/^- "([^"]+)"$/gmu)]
        .map((m) => m[1]!.trim())
        .filter((s) => s.length > 0 && [...s].length <= 18);
      const fallbackTerms = extractTermsFromText(refs.map((r) => r.text).join(' ')).filter(
        (s) => [...s].length <= 18,
      );
      const pool = candLabels.length > 0 ? candLabels : fallbackTerms;
      const a = pool[0] ?? '输入概念';
      const b = pool[1] ?? a;
      const c = pool[2] ?? b;
      return respondJson(
        {
          kind: 'flow',
          title: `${title} 流程`,
          caption: `基于原页内容整理 ${a} 到 ${c} 的核心流程`,
          nodes: [
            { id: 's1', label: a, shape: 'rect', detail: `源自第 ${firstPage} 页` },
            { id: 's2', label: b, shape: 'rect', detail: '核心处理步骤' },
            { id: 's3', label: c, shape: 'rect', detail: '最终判定输出' },
          ],
          edges: [
            { from: 's1', to: 's2', label: '开始', style: 'solid', arrow: 'normal' },
            { from: 's2', to: 's3', label: '结束', style: 'solid', arrow: 'normal' },
          ],
          evidence: [{ page: firstPage, blocks: [firstBlock, secondBlock] }],
        },
        210,
        150,
      );
    }

    // 8. S8 讲义生成（含可选超时故障注入）
    if (sys.startsWith('# S8 ')) {
      options.onCall?.('S8');
      if (options.failLectureTimeout) {
        const err = new Error('Simulated upstream LLM timeout');
        err.name = 'TimeoutError';
        throw err;
      }
      const refs = parseDocRefs(usr);
      const ev = refs.length > 0 ? refs.slice(0, 3) : [{ page: 1, blockId: 'sp1', text: '定义' }];
      const termMatch = /节点术语：([^\n]+)/u.exec(usr);
      const terms = (termMatch?.[1] ?? '概念')
        .split(/[、；;]/u)
        .map((s) => s.split(/[:：]/u)[0]?.trim() ?? '')
        .filter((s) => s.length > 0 && s !== '无');
      const termText = terms.length > 0 ? terms.join('、') : '核心概念';
      const snippet = ev.map((r) => r.text.slice(0, 40)).filter(Boolean).join('；');
      const mkSec = (idx: number, heading: string) => ({
        id: `sec-${idx}`,
        title: heading,
        body: `围绕 ${termText} 展开说明：${snippet || '结合原页定义理解步骤与适用条件'}。`,
        evidence: [
          {
            page: ev[Math.min(idx - 1, ev.length - 1)]!.page,
            blocks: [ev[Math.min(idx - 1, ev.length - 1)]!.blockId],
          },
        ],
      });
      if (usr.includes('第 2 轮定向重写')) {
        return respondJson({ sections: [mkSec(1, '核心要点重写'), mkSec(2, '机制展开重写')] }, 160, 110);
      }
      const needsWorked =
        usr.includes('节点类型：calculation') || usr.includes('节点类型：derivation');
      return respondJson(
        {
          tldr: `一句话结论：掌握 ${termText} 的定义与工作步骤即可快速解题。`,
          outline: [mkSec(1, '核心定义'), mkSec(2, '关键机制'), mkSec(3, '应用场景')],
          ...(needsWorked
            ? {
                workedExample: {
                  stem: `结合第 ${ev[0]!.page} 页定义说明 ${terms[0] ?? '核心概念'} 的应用步骤。`,
                  steps: [
                    { text: `先识别 ${terms[0] ?? '核心概念'} 的前置输入条件。` },
                    { text: '按原页步骤完成校验并给出最终结论。' },
                  ],
                  answer: `按第 ${ev[0]!.page} 页规则完成处理。`,
                  evidence: [{ page: ev[0]!.page, blocks: [ev[0]!.blockId] }],
                },
              }
            : {}),
          pitfalls: [
            `误区一：混淆 ${terms[0] ?? '基础概念'} 与相邻层概念的适用范围。`,
            `误区二：忽略原页给出的前置条件与边界值。`,
          ],
          memoryHook: `先抓 ${terms[0] ?? '定义'}，再推机制与边界。`,
          selfCheck: [
            `能否用一句话解释 ${terms[0] ?? '核心概念'}？`,
            '它与上一节知识点的直接依赖关系是什么？',
            '遇到边界条件时该如何判断处理方式？',
          ],
        },
        260,
        240,
      );
    }

    options.onCall?.('UNKNOWN');
    return respondJson({}, 50, 10);
  };
}
