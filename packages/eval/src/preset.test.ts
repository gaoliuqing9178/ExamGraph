import { describe, expect, it } from 'vitest';

import type { CourseGraph } from '@examgraph/schema';

import { scoreGraph, validatePreset } from './preset.js';

function makeGraph(): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'course-1',
    name: 'Test course',
    license: 'CC0-1.0',
    docs: [
      {
        docId: 'doc-pptx',
        name: 'course.pptx',
        kind: 'pptx',
        pages: 20,
        sha256: 'a'.repeat(64),
        layoutMismatch: false,
      },
    ],
    chapters: [
      { id: 'ch1', title: 'Chapter 1', order: 0 },
      { id: 'ch2', title: 'Chapter 2', order: 1 },
    ],
    nodes: [
      {
        id: 'n-a',
        chapterId: 'ch1',
        title: 'Node A',
        summary: 'A',
        nodeType: 'concept',
        difficulty: 1,
        pageSpan: { docId: 'doc-pptx', from: 1, to: 2 },
        minutes: 10,
        weight: {
          value: 50,
          confidence: 1,
          shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        },
        evidence: [{ docId: 'doc-pptx', page: 1, blocks: ['sp1'] }],
        terms: [{ term: 'A', def: 'A' }],
      },
      {
        id: 'n-b',
        chapterId: 'ch2',
        title: 'Node B',
        summary: 'B',
        nodeType: 'calculation',
        difficulty: 3,
        pageSpan: { docId: 'doc-pptx', from: 3, to: 4 },
        minutes: 15,
        weight: {
          value: 50,
          confidence: 1,
          shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        },
        evidence: [{ docId: 'doc-pptx', page: 3, blocks: ['sp2'] }],
        terms: [{ term: 'B', def: 'B' }],
      },
    ],
    edges: [
      {
        id: 'e-a-b',
        source: 'n-a',
        target: 'n-b',
        type: 'hard',
        confidence: 1,
        why: 'A before B',
        evidence: [{ docId: 'doc-pptx', page: 3, blocks: ['sp2'] }],
        origin: 'golden',
      },
    ],
    exams: [
      {
        id: 'exam-1',
        examId: 'final',
        questionNo: '1',
        qtype: 'short_answer',
        totalScore: 10,
        text: 'Explain A and B.',
        allocations: [{ nodeId: 'n-a', share: 0.5, confidence: 1 }],
      },
    ],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 1,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'high',
    },
  };
}

function makeQuiz(): unknown[] {
  return [
    {
      id: 'q-a',
      courseId: 'course-1',
      chapterId: 'ch1',
      nodeId: 'n-a',
      qtype: 'single_choice',
      stem: 'What is A?',
      options: [
        { key: 'A', text: 'A' },
        { key: 'B', text: 'B' },
      ],
      answerKey: 'A',
      explanation: 'A',
      evidence: [{ docId: 'doc-pptx', page: 1, blocks: ['sp1'] }],
      trustTier: 'human_verified',
      usage: 'diagnostic',
    },
    {
      id: 'q-b',
      courseId: 'course-1',
      chapterId: 'ch2',
      nodeId: 'n-b',
      qtype: 'numeric_fill',
      stem: 'What is B?',
      answerKey: '42',
      numericTolerance: 0.01,
      explanation: 'B',
      evidence: [{ docId: 'doc-pptx', page: 3, blocks: ['sp2'] }],
      trustTier: 'template_generated',
      usage: 'selfcheck',
    },
    {
      id: 'q-c',
      courseId: 'course-1',
      chapterId: 'ch1',
      nodeId: 'n-a',
      qtype: 'true_false',
      stem: 'A is true.',
      answerKey: 'true',
      explanation: 'A',
      evidence: [{ docId: 'doc-pptx', page: 1, blocks: ['sp1'] }],
      trustTier: 'ai_dual_verified',
      usage: 'inline',
    },
  ];
}

describe('validatePreset', () => {
  it('接受合法主金标', () => {
    const result = validatePreset({ graph: makeGraph(), quiz: makeQuiz() });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.stats.nodes).toBe(2);
    expect(result.stats.quizItems).toBe(3);
  });

  it('拒绝权重和不为 100 的图谱', () => {
    const graph = makeGraph();
    graph.nodes[0]!.weight.value = 40;
    const result = validatePreset({ graph, quiz: makeQuiz() });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('weight');
  });

  it('拒绝 hard/soft 环', () => {
    const graph = makeGraph();
    graph.edges.push({
      id: 'e-b-a',
      source: 'n-b',
      target: 'n-a',
      type: 'soft',
      confidence: 1,
      why: 'cycle',
      evidence: [{ docId: 'doc-pptx', page: 1, blocks: ['sp1'] }],
      origin: 'golden',
    });
    const result = validatePreset({ graph, quiz: makeQuiz() });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('cycle');
  });

  it('拒绝未知节点引用', () => {
    const graph = makeGraph();
    graph.edges[0]!.source = 'n-missing';
    const result = validatePreset({ graph, quiz: makeQuiz() });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('n-missing');
  });

  it('拒绝页区间越界', () => {
    const graph = makeGraph();
    graph.nodes[0]!.pageSpan.to = 99;
    const result = validatePreset({ graph, quiz: makeQuiz() });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('pageSpan');
  });

  it('拒绝未覆盖全部节点的题库', () => {
    const quiz = makeQuiz().filter((item) => (item as { nodeId: string }).nodeId !== 'n-b');
    const result = validatePreset({ graph: makeGraph(), quiz });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('n-b');
  });

  it('拒绝缺少三种题型的题库', () => {
    const quiz = makeQuiz().filter((item) => (item as { qtype: string }).qtype !== 'true_false');
    const result = validatePreset({ graph: makeGraph(), quiz });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('qtype');
  });

  it('拒绝 numeric_fill 缺少容差', () => {
    const quiz = makeQuiz();
    delete (quiz[1] as { numericTolerance?: number }).numericTolerance;
    const result = validatePreset({ graph: makeGraph(), quiz });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('numericTolerance');
  });
});

describe('scoreGraph', () => {
  it('完全一致时 F1 为 1', () => {
    const score = scoreGraph(makeGraph(), makeGraph());
    expect(score.nodes.f1).toBe(1);
    expect(score.hard.f1).toBe(1);
    expect(score.soft.f1).toBe(0);
  });

  it('缺节点与缺边时给出可复现的 P/R/F1', () => {
    const predicted = makeGraph();
    predicted.nodes = predicted.nodes.filter((node) => node.id !== 'n-b');
    predicted.edges = [];
    const score = scoreGraph(predicted, makeGraph());
    expect(score.nodes.tp).toBe(1);
    expect(score.nodes.fp).toBe(0);
    expect(score.nodes.fn).toBe(1);
    expect(score.nodes.precision).toBe(1);
    expect(score.nodes.recall).toBe(0.5);
    expect(score.hard.tp).toBe(0);
    expect(score.hard.fn).toBe(1);
  });

  it('ID 不同但标题一致时仍能匹配节点和边', () => {
    const predicted = makeGraph();
    predicted.nodes[0]!.id = 'p-a';
    predicted.nodes[1]!.id = 'p-b';
    predicted.edges[0]!.source = 'p-a';
    predicted.edges[0]!.target = 'p-b';
    const score = scoreGraph(predicted, makeGraph());
    expect(score.nodes.f1).toBe(1);
    expect(score.hard.f1).toBe(1);
  });
});
