import type { DocBlock, DocPage } from '@examgraph/schema';
import { parsePptx } from '@examgraph/docparse';
import { buildPptx } from '@examgraph/docparse/testing/pptx-builder';
import { notesHeavySpec } from '@examgraph/docparse/testing/fixtures';
import { describe, expect, it } from 'vitest';

import type { LLMRequest, LLMResponse, Scope } from '../index.js';
import {
  ModelFailure,
  S3_PROMPT_VERSION,
  buildChapterExtractionInput,
  buildCompactChapterExtractionInput,
  extractNodes,
  type S2Chapter,
  type StageClient,
} from '../index.js';

function textBlock(
  id: string,
  role: 'title' | 'body',
  order: number,
  text: string,
): DocBlock {
  return { id, kind: 'text', role, order, text };
}

function noteBlock(id: string, text: string): DocBlock {
  return { id, kind: 'note', role: 'note', order: -1, text };
}

function imageBlock(
  id: string,
  order: number,
  caption: string,
  keyTerms: string[],
): DocBlock {
  return { id, kind: 'image', role: 'body', order, text: '', caption, keyTerms };
}

function page(docId: string, pageNo: number, blocks: DocBlock[]): DocPage {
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

function simplePage(docId: string, pageNo: number, title: string, body: string): DocPage {
  return page(docId, pageNo, [
    textBlock('sp2', 'title', 0, title),
    textBlock('sp3', 'body', 1, body),
  ]);
}

function chapter(
  id: string,
  docId: string,
  pageFrom: number,
  pageTo: number,
  title = id,
): S2Chapter {
  return { id, title, order: Number(id.replace(/\D/g, '') || 1) - 1, docId, pageFrom, pageTo };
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

function rawNode(overrides: Record<string, unknown> = {}) {
  return {
    title: '知识点',
    summary: '一句话总结',
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { from: 1, to: 1 },
    terms: [],
    evidence: [{ page: 1, blocks: ['sp3'] }],
    ...overrides,
  };
}

describe('AGENT-03 S3 知识点抽取', () => {
  it('按章拼接 PARSE-04 抽取输入，含备注与图注/术语且限定本章页块', () => {
    const pages = [
      page('dA', 1, [
        textBlock('sp2', 'title', 0, '标题甲'),
        textBlock('sp3', 'body', 1, '正文内容甲'),
        noteBlock('note!sp2', '备注：强调乙'),
        imageBlock('sp4', 2, '拓扑图：两个网段', ['CIDR', 'NAT']),
      ]),
      simplePage('dA', 2, '第二页', '第二页正文'),
      simplePage('dB', 1, '另一文档', '另一文档同页块'),
    ];
    const ch = chapter('ch1', 'dA', 1, 2);
    const built = buildChapterExtractionInput(ch, pages);
    expect(built.text).toContain('[doc=dA page=1 block=sp3 kind=text role=body]\n正文内容甲');
    expect(built.text).toContain(
      '[doc=dA page=1 block=note!sp2 kind=note role=note]\n备注：强调乙',
    );
    expect(built.text).toContain('block=sp4');
    expect(built.text).toContain('拓扑图：两个网段');
    expect(built.text).toContain('CIDR, NAT');
    expect(built.text).toContain('第二页正文');
    expect(built.text).not.toContain('另一文档同页块');
    expect(built.text).not.toContain('doc=dB');
    expect([...(built.refs.get(1) ?? [])].sort()).toEqual(['note!sp2', 'sp2', 'sp3', 'sp4']);
    expect([...(built.refs.get(2) ?? [])].sort()).toEqual(['sp2', 'sp3']);
    expect(buildChapterExtractionInput(ch, pages).text).toBe(built.text);
  });

  it('紧凑渲染保留页码/块 ID/顺序/引用集合/非默认标记，省略默认 kind=text role=body', () => {
    const ch = chapter('ch1', 'dA', 1, 2, '紧凑渲染测试');
    const pages: DocPage[] = [
      page('dA', 1, [
        textBlock('b1', 'title', 0, '标题甲'),
        textBlock('b2', 'body', 1, '正文乙'),
        noteBlock('note!b1', '备注丙'),
        { id: 'b3', kind: 'table', role: 'body', order: 2, text: 'A | B' },
        { id: 'b4', kind: 'formula', role: 'body', order: 3, text: 'E=mc^2' },
        imageBlock('b5', 4, '结构图', ['核心词']),
      ]),
      page('dA', 2, [textBlock('b1', 'body', 0, '跨页同名块正文')]),
      page('dB', 1, [textBlock('b1', 'body', 0, '异文档干扰正文')]),
    ];
    const legacy = buildChapterExtractionInput(ch, pages);
    const compact = buildCompactChapterExtractionInput(ch, pages);
    expect(compact.refs).toEqual(legacy.refs);
    expect(compact.text).toContain('=== p1 ===');
    expect(compact.text).toContain('=== p2 ===');
    expect(compact.text).toContain('[b1 role=title] 标题甲');
    expect(compact.text).toContain('[b2] 正文乙');
    expect(compact.text).toContain('[note!b1 kind=note role=note] 备注丙');
    expect(compact.text).toContain('[b3 kind=table] A | B');
    expect(compact.text).toContain('[b4 kind=formula] E=mc^2');
    expect(compact.text).toContain('[b5 kind=image] caption: 结构图 | keyTerms: 核心词');
    expect(compact.text).toContain('[b1] 跨页同名块正文');
    expect(compact.text).not.toContain('doc=dA');
    expect(compact.text).not.toContain('kind=text');
    expect(compact.text).not.toContain('role=body');
    expect(compact.text).not.toContain('异文档干扰正文');
    expect(compact.text.indexOf('[b1 role=title]')).toBeLessThan(compact.text.indexOf('[b2]'));
    expect(compact.text.indexOf('=== p1 ===')).toBeLessThan(compact.text.indexOf('=== p2 ==='));
  });

  it('按章抽取并汇总节点与全课术语表，字段齐全且输出可复现', async () => {
    const pages = [
      simplePage('dA', 1, '路由基础', '路由器根据目的地址转发分组。'),
      simplePage('dA', 2, '地址与掩码', '子网掩码用于区分网络前缀。'),
      simplePage('dB', 1, 'NAT 基础', '网络地址转换改写源地址。'),
      simplePage('dB', 2, 'NAT 表项', 'NAT 表记录内网与公网的映射。'),
    ];
    const chapters = [chapter('ch1', 'dA', 1, 2, '路由'), chapter('ch2', 'dB', 1, 2, 'NAT')];
    const handler = (req: LLMRequest<unknown>, scope: Scope) => {
      if (scope.stepKey === 'S3:ch1') {
        return {
          nodes: [
            rawNode({
              title: 'Routing basics',
              summary: 'A router forwards packets by destination address.',
              nodeType: 'concept',
              difficulty: 2,
              pageSpan: { from: 1, to: 1 },
              terms: [{ term: 'CIDR', def: 'Classless inter-domain routing' }],
              evidence: [{ page: 1, blocks: ['sp3'] }],
            }),
            rawNode({
              title: 'Subnet mask',
              summary: 'A subnet mask separates network prefix and host bits.',
              nodeType: 'calculation',
              difficulty: 3,
              pageSpan: { from: 2, to: 2 },
              terms: [{ term: 'mask', def: 'Bit mask for prefix comparison' }],
              evidence: [{ page: 2, blocks: ['sp2', 'sp3'] }],
            }),
          ],
        };
      }
      expect(req.user).toContain('NAT 表项');
      return {
        nodes: [
          rawNode({
            title: 'NAT translation',
            summary: 'NAT rewrites source addresses and tracks mappings.',
            nodeType: 'concept',
            difficulty: 2,
            pageSpan: { from: 1, to: 2 },
            terms: [
              { term: 'CIDR', def: '重复定义不应覆盖首个定义' },
              { term: 'NAT', def: 'Network Address Translation' },
            ],
            evidence: [{ page: 2, blocks: ['sp3'] }],
          }),
        ],
      };
    };
    const first = stubClient(handler);
    const result = await extractNodes({ pages, chapters }, first.client, job, { concurrency: 1 });
    expect(result.promptVersion).toBe(S3_PROMPT_VERSION);
    expect(result.pendingChapters).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.nodes).toHaveLength(3);
    expect(result.nodes.map((node) => node.id)).toEqual([
      'n-routing-basics',
      'n-subnet-mask',
      'n-nat-translation',
    ]);
    for (const node of result.nodes) {
      expect(node.title.length).toBeGreaterThan(0);
      expect(node.summary.length).toBeGreaterThan(0);
      expect([1, 2, 3, 4, 5]).toContain(node.difficulty);
      expect(['concept', 'calculation', 'derivation', 'comprehensive']).toContain(node.nodeType);
      expect(node.pageSpan.docId).toBe(node.chapterId === 'ch1' ? 'dA' : 'dB');
      expect(node.terms).toEqual(expect.any(Array));
      expect(node.evidence.length).toBeGreaterThan(0);
    }
    expect(result.nodes[0]?.evidence).toEqual([{ docId: 'dA', page: 1, blocks: ['sp3'] }]);
    expect(result.nodes[2]?.pageSpan).toEqual({ docId: 'dB', from: 1, to: 2 });
    expect(result.terms).toEqual([
      { term: 'CIDR', def: 'Classless inter-domain routing' },
      { term: 'mask', def: 'Bit mask for prefix comparison' },
      { term: 'NAT', def: 'Network Address Translation' },
    ]);
    expect(result.chapters.map((entry) => [entry.chapterId, entry.status, entry.attempts])).toEqual(
      [
        ['ch1', 'ok', 1],
        ['ch2', 'ok', 1],
      ],
    );
    expect(first.requests).toHaveLength(2);
    for (const captured of first.requests) {
      expect(captured.req.tier).toBe('reasoning');
      expect(captured.req.system).toContain('S3');
      expect(captured.req.user).toContain('本课共 2 章');
      expect(captured.req.user).toContain('本章页面标题目录');
    }
    expect(first.requests.map((entry) => entry.scope.stepKey).sort()).toEqual(['S3:ch1', 'S3:ch2']);

    const second = stubClient(handler);
    const again = await extractNodes({ pages, chapters }, second.client, job, { concurrency: 1 });
    expect(JSON.stringify(again)).toBe(JSON.stringify(result));
  });

  it('AC3 过滤非法证据：同号页异文档、无效页/块、空 blocks 不计，节点无有效证据则丢弃', async () => {
    const pages = [
      page('dA', 1, [textBlock('sp2', 'title', 0, '标题'), textBlock('sp3', 'body', 1, '正文')]),
      page('dA', 2, [textBlock('sp2', 'title', 0, '第二页'), textBlock('sp5', 'body', 1, '内容')]),
      page('dB', 1, [textBlock('sp9', 'body', 0, '另一文档同号页')]),
    ];
    const ch = chapter('ch1', 'dA', 1, 2);
    const { client } = stubClient(() => ({
      nodes: [
        rawNode({
          title: 'Valid one',
          pageSpan: { from: 1, to: 2 },
          evidence: [{ page: 1, blocks: ['sp3', 'sp3'] }],
        }),
        rawNode({ title: 'Other doc page', evidence: [{ page: 1, blocks: ['sp9'] }] }),
        rawNode({ title: 'Empty blocks', evidence: [{ page: 1, blocks: [] }] }),
        rawNode({ title: 'Bad page', evidence: [{ page: 9, blocks: ['sp3'] }] }),
        rawNode({ title: 'Bad block', evidence: [{ page: 1, blocks: ['nope'] }] }),
        rawNode({
          title: 'Valid two',
          pageSpan: { from: 1, to: 9 },
          evidence: [{ page: 2, blocks: ['sp5'] }],
        }),
        rawNode({
          title: 'Mixed evidence',
          pageSpan: { from: 1, to: 2 },
          evidence: [
            { page: 1, blocks: ['sp3', 'ghost'] },
            { page: 2, blocks: [] },
          ],
        }),
      ],
    }));
    const result = await extractNodes({ pages, chapters: [ch] }, client, job);
    expect(result.nodes.map((node) => node.title)).toEqual([
      'Valid one',
      'Valid two',
      'Mixed evidence',
    ]);
    expect(result.nodes[0]?.evidence).toEqual([{ docId: 'dA', page: 1, blocks: ['sp3'] }]);
    expect(result.nodes[1]?.pageSpan).toEqual({ docId: 'dA', from: 2, to: 2 });
    expect(result.nodes[1]?.evidence).toEqual([{ docId: 'dA', page: 2, blocks: ['sp5'] }]);
    expect(result.nodes[2]?.evidence).toEqual([{ docId: 'dA', page: 1, blocks: ['sp3'] }]);
    for (const node of result.nodes) {
      expect(node.evidence.length).toBeGreaterThan(0);
      for (const item of node.evidence) {
        expect(item.docId).toBe('dA');
        expect(item.blocks.length).toBeGreaterThan(0);
      }
    }
    expect(result.warnings.join('\n')).toContain('4');
    expect(result.warnings.join('\n')).toContain('有效证据');
  });

  it('AC4 notes-heavy 实际 S3 入口收到正确页备注，正文与备注分别影响抽取', async () => {
    const { pages } = parsePptx(buildPptx(notesHeavySpec), { docId: 'd1' });
    const firstPage = pages[0]!;
    const noteBlockOnPage1 = firstPage.blocks.find((block) => block.kind === 'note');
    const noteText = notesHeavySpec.slides[0]?.notes ?? '';
    expect(noteText.length).toBeGreaterThan(0);
    expect(noteBlockOnPage1?.text).toBe(noteText);
    const noteId = noteBlockOnPage1!.id;

    const seenUsers: string[] = [];
    const handler = (req: LLMRequest<unknown>) => {
      seenUsers.push(req.user);
      if (req.user.includes(noteText) && req.user.includes(`[${noteId} kind=note role=note]`)) {
        return {
          nodes: [
            rawNode({
              title: 'Sliding window bytes',
              summary: `teacher note: ${noteText}`,
              pageSpan: { from: 1, to: 1 },
              evidence: [{ page: 1, blocks: ['sp3', noteId] }],
            }),
          ],
        };
      }
      return {
        nodes: [
          rawNode({
            title: 'Sliding window body only',
            summary: '只有正文：发送窗口与接收窗口',
            pageSpan: { from: 1, to: 1 },
            evidence: [{ page: 1, blocks: ['sp3'] }],
          }),
        ],
      };
    };
    const chapters = [chapter('ch1', 'd1', 1, 3, '窗口')];
    const withNotes = await extractNodes({ pages, chapters }, stubClient(handler).client, job);
    expect(seenUsers).toHaveLength(1);
    expect(seenUsers[0]).toContain(noteText);
    expect(seenUsers[0]).toContain(`[${noteId} kind=note role=note]`);
    expect(seenUsers[0]).not.toContain('doc=d1 page=1 block=');
    expect(withNotes.nodes).toHaveLength(1);
    expect(withNotes.nodes[0]?.summary).toContain(noteText);
    expect(withNotes.nodes[0]?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['sp3', noteId] },
    ]);

    const pagesWithoutNotes = pages.map((entry) => ({
      ...entry,
      blocks: entry.blocks.filter((block) => block.kind !== 'note'),
    }));
    const withoutNotes = await extractNodes(
      { pages: pagesWithoutNotes, chapters },
      stubClient(handler).client,
      job,
    );
    expect(seenUsers).toHaveLength(2);
    expect(seenUsers[1]).not.toContain(noteText);
    expect(seenUsers[1]).not.toContain(`[${noteId} kind=note role=note]`);
    expect(withoutNotes.nodes).toHaveLength(1);
    expect(withoutNotes.nodes[0]?.title).toBe('Sliding window body only');
    expect(withoutNotes.nodes[0]?.summary).not.toContain(noteText);
    expect(withoutNotes.nodes[0]?.evidence).toEqual([
      { docId: 'd1', page: 1, blocks: ['sp3'] },
    ]);
  });

  it('单章失败独立重试 2 次后标记待补，不影响其他章节', async () => {
    const pages = [
      simplePage('dA', 1, 'A1', '内容 A1'),
      simplePage('dA', 2, 'A2', '内容 A2'),
      simplePage('dB', 1, 'B1', '内容 B1'),
      simplePage('dB', 2, 'B2', '内容 B2'),
    ];
    const chapters = [chapter('ch1', 'dA', 1, 2, '失败章'), chapter('ch2', 'dB', 1, 2, '成功章')];
    const calls = { 'S3:ch1': 0, 'S3:ch2': 0 };
    const { client } = stubClient((_req, scope) => {
      const key = scope.stepKey as 'S3:ch1' | 'S3:ch2';
      calls[key] += 1;
      if (key === 'S3:ch1' || calls[key] <= 2) return new Error('LLM_UPSTREAM_ERROR');
      return { nodes: [rawNode({ title: 'Second chapter node' })] };
    });
    const result = await extractNodes({ pages, chapters }, client, job, { concurrency: 1 });
    expect(calls).toEqual({ 'S3:ch1': 3, 'S3:ch2': 3 });
    expect(result.chapters[0]).toMatchObject({
      chapterId: 'ch1',
      status: 'pending',
      attempts: 3,
      nodes: [],
    });
    expect(result.chapters[0]?.error).toContain('LLM_UPSTREAM_ERROR');
    expect(result.chapters[1]).toMatchObject({ chapterId: 'ch2', status: 'ok', attempts: 3 });
    expect(result.pendingChapters).toEqual(['ch1']);
    expect(result.nodes.map((node) => node.title)).toEqual(['Second chapter node']);
    expect(result.warnings.join('\n')).toContain('ch1');
    expect(result.warnings.join('\n')).toContain('重试 2 次');
    expect(result.warnings.join('\n')).toContain('待补');
  });

  it('HTTP 402 上游计费失败立即终止且不重试、不调用后续章节', async () => {
    const pages = [
      simplePage('dA', 1, 'A1', '内容 A1'),
      simplePage('dB', 1, 'B1', '内容 B1'),
    ];
    const chapters = [chapter('ch1', 'dA', 1, 1, '章一'), chapter('ch2', 'dB', 1, 1, '章二')];
    const calls = { 'S3:ch1': 0, 'S3:ch2': 0 };
    const { client } = stubClient((_req, scope) => {
      const key = scope.stepKey as 'S3:ch1' | 'S3:ch2';
      calls[key] += 1;
      return new ModelFailure('LLM_UPSTREAM_HTTP_402', 402);
    });
    await expect(
      extractNodes({ pages, chapters }, client, job, { concurrency: 1 }),
    ).rejects.toThrow('LLM_UPSTREAM_HTTP_402');
    expect(calls).toEqual({ 'S3:ch1': 1, 'S3:ch2': 0 });
  });

  it('中途触发 TOKEN_BUDGET_EXCEEDED 时停止后续章节调用并保留已抽节点（受控降级）', async () => {
    const pages = [
      simplePage('dA', 1, 'A1', '内容 A1'),
      simplePage('dB', 1, 'B1', '内容 B1'),
      simplePage('dC', 1, 'C1', '内容 C1'),
    ];
    const chapters = [
      chapter('ch1', 'dA', 1, 1, '章一'),
      chapter('ch2', 'dB', 1, 1, '章二'),
      chapter('ch3', 'dC', 1, 1, '章三'),
    ];
    const calls = { 'S3:ch1': 0, 'S3:ch2': 0, 'S3:ch3': 0 };
    const { client } = stubClient((_req, scope) => {
      const key = scope.stepKey as 'S3:ch1' | 'S3:ch2' | 'S3:ch3';
      calls[key] += 1;
      if (key === 'S3:ch1') return { nodes: [rawNode({ title: 'Chapter 1 node' })] };
      return new ModelFailure('TOKEN_BUDGET_EXCEEDED');
    });
    const result = await extractNodes({ pages, chapters }, client, job, { concurrency: 1 });
    expect(calls).toEqual({ 'S3:ch1': 1, 'S3:ch2': 1, 'S3:ch3': 0 });
    expect(result.nodes.map((n) => n.title)).toEqual(['Chapter 1 node']);
    expect(result.pendingChapters).toEqual(['ch2', 'ch3']);
    expect(result.warnings.join('\n')).toContain('TOKEN_BUDGET_EXCEEDED');
  });

  it('首章即触发 TOKEN_BUDGET_EXCEEDED（零可用节点）时显式抛错且不调用后续章节', async () => {
    const pages = [
      simplePage('dA', 1, 'A1', '内容 A1'),
      simplePage('dB', 1, 'B1', '内容 B1'),
    ];
    const chapters = [chapter('ch1', 'dA', 1, 1, '章一'), chapter('ch2', 'dB', 1, 1, '章二')];
    const calls = { 'S3:ch1': 0, 'S3:ch2': 0 };
    const { client } = stubClient((_req, scope) => {
      const key = scope.stepKey as 'S3:ch1' | 'S3:ch2';
      calls[key] += 1;
      return new ModelFailure('TOKEN_BUDGET_EXCEEDED');
    });
    await expect(
      extractNodes({ pages, chapters }, client, job, { concurrency: 1 }),
    ).rejects.toThrow('TOKEN_BUDGET_EXCEEDED');
    expect(calls).toEqual({ 'S3:ch1': 1, 'S3:ch2': 0 });
  });

  it('并发完成顺序打乱时仍按章节顺序汇总，空章节不调用模型', async () => {
    const pages = [
      simplePage('dA', 1, 'A1', '内容 A1'),
      simplePage('dB', 1, 'B1', '内容 B1'),
      page('dC', 1, []),
    ];
    const chapters = [
      chapter('ch1', 'dA', 1, 1, 'A'),
      chapter('ch2', 'dB', 1, 1, 'B'),
      chapter('ch3', 'dC', 1, 1, '空章'),
    ];
    const { client, requests } = stubClient(async (req, scope) => {
      if (scope.stepKey === 'S3:ch1') {
        await new Promise((resolve) => setTimeout(resolve, 15));
        return { nodes: [rawNode({ title: 'A node' })] };
      }
      expect(req.user).toContain('内容 B1');
      return { nodes: [rawNode({ title: 'B node' })] };
    });
    const result = await extractNodes({ pages, chapters }, client, job, { concurrency: 3 });
    expect(result.nodes.map((node) => node.title)).toEqual(['A node', 'B node']);
    expect(result.chapters.map((entry) => [entry.chapterId, entry.status, entry.attempts])).toEqual(
      [
        ['ch1', 'ok', 1],
        ['ch2', 'ok', 1],
        ['ch3', 'ok', 0],
      ],
    );
    expect(requests.map((entry) => entry.scope.stepKey).sort()).toEqual(['S3:ch1', 'S3:ch2']);
    expect(result.warnings.join('\n')).toContain('ch3');
    expect(result.warnings.join('\n')).toContain('跳过');
  });

  it('长章节（>=8 页）首次有效节点不足 2 个时重试一次并采用更完整结果', async () => {
    const pages = Array.from({ length: 10 }, (_, idx) =>
      simplePage('dA', idx + 1, `第 ${idx + 1} 页`, `正文 ${idx + 1}`),
    );
    const chapters = [chapter('ch1', 'dA', 1, 10, '大章')];
    let calls = 0;
    const { client } = stubClient((req) => {
      calls += 1;
      if (calls === 1) {
        return { nodes: [rawNode({ title: 'Mega node', pageSpan: { from: 1, to: 10 } })] };
      }
      expect(req.user).toContain('上次输出有效节点过少');
      return {
        nodes: [
          rawNode({ title: 'Topic A', pageSpan: { from: 1, to: 5 }, evidence: [{ page: 1, blocks: ['sp3'] }] }),
          rawNode({ title: 'Topic B', pageSpan: { from: 6, to: 10 }, evidence: [{ page: 6, blocks: ['sp3'] }] }),
        ],
      };
    });
    const result = await extractNodes({ pages, chapters }, client, job);
    expect(calls).toBe(2);
    expect(result.nodes.map((node) => node.title)).toEqual(['Topic A', 'Topic B']);
    expect(result.chapters[0]).toMatchObject({ chapterId: 'ch1', status: 'ok', attempts: 2 });
  });
});
