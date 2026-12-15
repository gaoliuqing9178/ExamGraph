import type { DocBlock, DocPage } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope } from '../index.js';
import {
  S2_PROMPT_VERSION,
  detectChapterCandidates,
  splitChapters,
  type StageClient,
} from '../index.js';

function page(
  docId: string,
  pageNo: number,
  title: string,
  bodies: string[] = [],
): DocPage {
  const blocks: DocBlock[] = [
    { id: 'sp2', kind: 'text', role: 'title', order: 0, text: title },
    ...bodies.map(
      (text, index): DocBlock => ({
        id: `sp${index + 3}`,
        kind: 'text',
        role: 'body',
        order: index + 1,
        text,
      }),
    ),
  ];
  return {
    docId,
    page: pageNo,
    kind: 'pptx',
    width: 1280,
    height: 720,
    hasTextLayer: true,
    blocks,
  };
}

function coursePages() {
  return [
    page('d1', 1, 'Cover'),
    page('d1', 2, 'Chapter 1 Introduction', ['Overview']),
    page('d1', 3, 'Chapter 1 objectives', ['1. Learn']),
    page('d1', 4, 'Routing basics', ['MODULE 1']),
    page('d1', 5, 'Routing detail'),
    page('d1', 6, 'Chapter 2 Advanced'),
    page('d1', 7, 'Advanced detail'),
  ];
}

interface Captured {
  scope: Scope;
  req: LLMRequest<unknown>;
}

function stubClient(
  handler: (req: LLMRequest<unknown>, scope: Scope) => unknown | Promise<unknown>,
): { client: StageClient; requests: Captured[] } {
  const requests: Captured[] = [];
  const client: StageClient = {
    async request<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>> {
      requests.push({ scope, req: req as unknown as LLMRequest<unknown> });
      const value = await handler(req as unknown as LLMRequest<unknown>, scope);
      if (value instanceof Error) throw value;
      return {
        data: value as T,
        model: 'stub',
        usage: { promptTokens: 10, completionTokens: 5 },
        latencyMs: 0,
      };
    },
  };
  return { client, requests };
}

const job = { courseId: 'c1', jobId: 'j1' };

describe('AGENT-03 S2 章节切分与骨架', () => {
  it('规则候选来自 title 块、页码与分隔页标记，不含 objectives 辅助页', () => {
    const candidates = detectChapterCandidates(coursePages());
    expect(candidates.map((entry) => `${entry.docId}:${entry.page}`)).toEqual([
      'd1:1',
      'd1:2',
      'd1:4',
      'd1:6',
    ]);
    expect(candidates[0]?.reason).toContain('首页');
    expect(candidates[1]?.reason).toContain('标题');
    expect(candidates[2]?.reason).toContain('MODULE');
  });

  it('fast 纠偏调用携带页面标题与候选，并返回规范章节', async () => {
    const { client, requests } = stubClient(() => ({
      chapters: [
        { docId: 'd1', title: 'Introduction', pageFrom: 1, pageTo: 3 },
        { docId: 'd1', title: 'Routing', pageFrom: 4, pageTo: 7 },
      ],
    }));
    const result = await splitChapters({ pages: coursePages(), courseName: '网络课' }, client, job);
    expect(result).toMatchObject({
      degraded: false,
      warnings: [],
      promptVersion: S2_PROMPT_VERSION,
    });
    expect(result.chapters).toEqual([
      { id: 'ch1', title: 'Introduction', order: 0, docId: 'd1', pageFrom: 1, pageTo: 3 },
      { id: 'ch2', title: 'Routing', order: 1, docId: 'd1', pageFrom: 4, pageTo: 7 },
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.req.tier).toBe('fast');
    expect(requests[0]?.scope.stepKey).toBe('S2:skeleton');
    expect(requests[0]?.req.system).toContain('S2');
    expect(requests[0]?.req.user).toContain('网络课');
    expect(requests[0]?.req.user).toContain('d1');
    expect(requests[0]?.req.user).toContain('Chapter 1 Introduction');
    expect(requests[0]?.req.user).toContain('MODULE 1');
  });

  it('fast 纠偏失败时按每 25 页切章并告警（多文档独立切块）', async () => {
    const pages = [
      ...Array.from({ length: 30 }, (_, index) =>
        page('a', index + 1, `A 页 ${index + 1}`),
      ),
      ...Array.from({ length: 10 }, (_, index) => page('b', index + 1, `B 页 ${index + 1}`)),
    ];
    const { client } = stubClient(() => new Error('LLM_UPSTREAM_ERROR'));
    const result = await splitChapters({ pages }, client, job);
    expect(result.degraded).toBe(true);
    expect(result.warnings.join('\n')).toContain('每 25 页');
    expect(result.warnings.join('\n')).toContain('LLM_UPSTREAM_ERROR');
    expect(
      result.chapters.map((entry) => `${entry.docId}:${entry.pageFrom}-${entry.pageTo}`),
    ).toEqual(['a:1-25', 'a:26-30', 'b:1-10']);
    expect(result.chapters.map((entry) => entry.id)).toEqual(['ch1', 'ch2', 'ch3']);
    expect(result.promptVersion).toBe(S2_PROMPT_VERSION);
  });

  it('模型章节不重不漏校验失败时同样走 25 页降级', async () => {
    const { client } = stubClient(() => ({
      chapters: [
        { docId: 'd1', title: '缺页', pageFrom: 1, pageTo: 3 },
        { docId: 'd1', title: '跳页', pageFrom: 5, pageTo: 7 },
      ],
    }));
    const result = await splitChapters({ pages: coursePages() }, client, job);
    expect(result.degraded).toBe(true);
    expect(result.chapters).toEqual([
      { id: 'ch1', title: '第 1–7 页', order: 0, docId: 'd1', pageFrom: 1, pageTo: 7 },
    ]);
    expect(result.warnings.join('\n')).toContain('每 25 页');
  });

  it('空页面集不发模型调用并返回告警', async () => {
    const { client, requests } = stubClient(() => ({ chapters: [] }));
    const result = await splitChapters({ pages: [] }, client, job);
    expect(requests).toHaveLength(0);
    expect(result.chapters).toEqual([]);
    expect(result.degraded).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
