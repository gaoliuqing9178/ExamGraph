/**
 * QA-01 外部 LLM 替身与真实 S2/S3(s3_v2 紧凑格式)/S4/S5 契约回归守卫：
 * 防止 S3 提示词或抽取输入格式升级后，e2e 替身提取不到页块引用导致 S7 抛出
 * `S7: 没有可发布的节点` 并在 CI `pnpm test:e2e` 中超时失败。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  alignSignals,
  assembleCourseGraph,
  extractEdges,
  extractNodes,
  generateDiagramForNode,
  generateLecture,
  generateQuizForNode,
  splitChapters,
  validateGraph,
  type StageClient,
} from '@examgraph/agent';
import { parsePptx } from '@examgraph/docparse';
import { CourseGraphSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { createQa01StubLlmProvider } from '../../../e2e/qa01-external-stubs.js';

const MINIMAL_PPTX = fileURLToPath(
  new URL('../../../data/fixtures/pptx/minimal.pptx', import.meta.url),
);
const TCPIP_PPTX = fileURLToPath(
  new URL(
    '../../../data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
    import.meta.url,
  ),
);

function makeStubStageClient(): StageClient {
  const provider = createQa01StubLlmProvider();
  return {
    async request(_scope, req) {
      const res = await provider({
        tier: req.tier,
        model: 'stub:qa01',
        system: req.system,
        user: req.user,
        temperature: req.temperature ?? 0,
        maxTokens: req.maxTokens ?? 4096,
        signal: new AbortController().signal,
      });
      return {
        data: req.schema.parse(JSON.parse(res.text)),
        model: 'stub:qa01',
        usage: res.usage,
        latencyMs: 0,
      };
    },
  };
}

describe('e2e/qa01-external-stubs 与真实 S2–S5 紧凑格式兼容守卫', () => {
  it('minimal.pptx 经真实 S2→S3(s3_v2)→S4→S5 产出有效节点与合法块级证据', async () => {
    const bytes = new Uint8Array(readFileSync(MINIMAL_PPTX));
    const parsed = parsePptx(bytes, { docId: 'd-min' });
    const client = makeStubStageClient();
    const job = { courseId: 'c-min', jobId: 'j-min' };

    const skeleton = await splitChapters({ pages: parsed.pages, courseName: 'Minimal' }, client, job);
    expect(skeleton.chapters.length).toBeGreaterThanOrEqual(1);

    const s3 = await extractNodes(
      { pages: parsed.pages, chapters: skeleton.chapters, courseName: 'Minimal' },
      client,
      job,
      { concurrency: 2 },
    );
    expect(s3.nodes.length).toBeGreaterThanOrEqual(1);
    expect(s3.pendingChapters).toEqual([]);

    const s4 = await extractEdges(
      {
        nodes: s3.nodes,
        chapters: skeleton.chapters.map((c) => ({ id: c.id, title: c.title, order: c.order })),
        courseName: 'Minimal',
      },
      client,
      job,
    );
    const s5 = validateGraph({
      nodes: s3.nodes,
      edges: s4.edges,
      pages: parsed.pages,
      chapters: skeleton.chapters,
    });
    expect(s5.nodes.length).toBeGreaterThanOrEqual(1);
    expect(s5.pendingNodeIds).toEqual([]);
  });

  it('178 页真实主金标 PPTX 经真实 S2(含超长章护栏)→S3(s3_v2)→S4→S5 稳定产出 ≥3 章可发布图谱', async () => {
    const bytes = new Uint8Array(readFileSync(TCPIP_PPTX));
    const parsed = parsePptx(bytes, { docId: 'd-tcpip' });
    const client = makeStubStageClient();
    const job = { courseId: 'c-tcpip', jobId: 'j-tcpip' };

    const skeleton = await splitChapters({ pages: parsed.pages, courseName: 'TCP/IP' }, client, job);
    expect(skeleton.chapters.length).toBeGreaterThanOrEqual(3);

    const s3 = await extractNodes(
      { pages: parsed.pages, chapters: skeleton.chapters, courseName: 'TCP/IP' },
      client,
      job,
      { concurrency: 4 },
    );
    expect(s3.nodes.length).toBeGreaterThanOrEqual(12);
    expect(s3.pendingChapters).toEqual([]);

    const s4 = await extractEdges(
      {
        nodes: s3.nodes,
        chapters: skeleton.chapters.map((c) => ({ id: c.id, title: c.title, order: c.order })),
        courseName: 'TCP/IP',
      },
      client,
      job,
    );
    expect(s4.edges.length).toBeGreaterThanOrEqual(8);

    const s5 = validateGraph({
      nodes: s3.nodes,
      edges: s4.edges,
      pages: parsed.pages,
      chapters: skeleton.chapters,
    });
    expect(s5.nodes.length).toBeGreaterThanOrEqual(12);
    expect(s5.pendingNodeIds).toEqual([]);

    const s6 = await alignSignals(
      {
        nodes: s5.nodes,
        examsText: '1. Explain IPv4 subnetting and routing table lookup.',
        scopeText: '重点掌握子网掩码与核心机制',
        courseName: 'TCP/IP',
      },
      client,
      job,
    );
    const s7 = assembleCourseGraph({
      courseId: job.courseId,
      name: 'TCP/IP',
      license: 'user-upload-private',
      docs: [
        {
          docId: 'd-tcpip',
          name: 'TCPIP.pptx',
          kind: 'pptx',
          pages: parsed.pages.length,
          sha256: '0'.repeat(64),
          layoutMismatch: false,
        },
      ],
      chapters: skeleton.chapters.map((c) => ({ id: c.id, title: c.title, order: c.order })),
      nodes: s5.nodes,
      edges: s5.edges,
      exams: s6.exams,
      scope: s6.scope,
      homework: s6.homework,
      signalSummary: s6.signalSummary,
      referenceYear: 2026,
      pipeline: {
        promptVersion: 's1_s12_v1',
        models: { fast: 'stub', reasoning: 'stub', verify: 'stub' },
        generatedAt: '2026-12-30T00:00:00.000Z',
      },
    });
    const graph = CourseGraphSchema.parse(s7.graph);
    expect(graph.chapters.length).toBeGreaterThanOrEqual(3);
    expect(graph.nodes.length).toBeGreaterThanOrEqual(12);

    const firstNode = graph.nodes[0]!;
    const lectureRes = await generateLecture(
      {
        node: {
          id: firstNode.id,
          chapterId: firstNode.chapterId,
          title: firstNode.title,
          summary: firstNode.summary,
          nodeType: firstNode.nodeType,
          difficulty: firstNode.difficulty,
          terms: firstNode.terms,
          pageSpan: firstNode.pageSpan,
          evidence: firstNode.evidence,
        },
        pages: parsed.pages,
        prerequisites: [],
      },
      client,
      job,
    );
    expect(lectureRes.lecture.outline.length).toBeGreaterThanOrEqual(3);

    const quizRes = await generateQuizForNode(
      {
        courseId: job.courseId,
        node: {
          id: firstNode.id,
          chapterId: firstNode.chapterId,
          title: firstNode.title,
          summary: firstNode.summary,
          nodeType: firstNode.nodeType,
          difficulty: firstNode.difficulty,
          terms: firstNode.terms,
          pageSpan: firstNode.pageSpan,
          evidence: firstNode.evidence,
        },
        pages: parsed.pages,
        usage: 'diagnostic',
        questionCount: 3,
      },
      client,
      job,
    );
    expect(quizRes.items.length).toBe(3);

    const diagRes = await generateDiagramForNode(
      {
        node: {
          id: firstNode.id,
          chapterId: firstNode.chapterId,
          title: firstNode.title,
          summary: firstNode.summary,
          nodeType: firstNode.nodeType,
          difficulty: firstNode.difficulty,
          terms: firstNode.terms,
          pageSpan: firstNode.pageSpan,
          evidence: firstNode.evidence,
        },
        lecture: lectureRes.lecture,
        pages: parsed.pages,
      },
      client,
      job,
    );
    expect(diagRes.spec.nodes.length).toBeGreaterThanOrEqual(2);
    expect(diagRes.svg).toContain('<svg');
  });
});
