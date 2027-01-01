/**
 * API-02 纯逻辑与调度单元测试（无需 Postgres）。
 * 覆盖：主线/无 Plan 权重优先选点、拓扑平手排序、前三优先并发调度、失败隔离与时间戳记录。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, Plan } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_INITIAL_LECTURE_COUNT,
  FIRST_SCREEN_LECTURE_COUNT,
  runWithPriorityConcurrency,
  selectPriorityLectureNodes,
} from './routes/lectures.js';

function makeNode(
  id: string,
  chapterId: string,
  weight: number,
  minutes = 15,
): KnowledgeNode {
  return {
    id,
    chapterId,
    title: `节点 ${id}`,
    summary: `摘要 ${id}`,
    nodeType: 'concept',
    difficulty: 1,
    pageSpan: { docId: 'doc_1', from: 1, to: 1 },
    minutes,
    weight: {
      value: weight,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  type: KnowledgeEdge['type'] = 'hard',
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type,
    confidence: 0.9,
    why: `${source}->${target}`,
    evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
    origin: 'llm',
  };
}

function makeGraph(nodes: KnowledgeNode[], edges: KnowledgeEdge[] = []): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'c_unit',
    name: '测试课程',
    license: 'personal',
    docs: [
      {
        docId: 'doc_1',
        name: 'a.pptx',
        kind: 'pptx',
        pages: 5,
        sha256: 'abc',
        layoutMismatch: false,
      },
    ],
    chapters: [
      { id: 'ch1', title: '第一章', order: 0 },
      { id: 'ch2', title: '第二章', order: 1 },
    ],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    },
    pipeline: {
      promptVersion: 'test-v1',
      models: {},
      generatedAt: '2026-12-21T00:00:00.000Z',
    },
  };
}

function makePlan(nodeIds: string[]): Plan {
  return {
    tasks: nodeIds.map((nodeId, idx) => ({
      id: `t_${idx}`,
      nodeId,
      day: Math.floor(idx / 2) + 1,
      minutes: 20,
      kind: 'core',
      gain: 5,
      floor: false,
      explain: {
        gain: 5,
        minutes: 20,
        prereqs: [],
        signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        confidence: 0.8,
      },
      modes: ['read'],
      confusion: 0.2,
      diagram: 'none',
      lectureStatus: 'pending',
      audioStatus: 'none',
    })),
    sprint: [],
    defer: [],
    expected: {
      before: 20,
      after: 70,
      target: 80,
      threshold: 80,
      feasible: false,
    },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: {
        totalNodes: nodeIds.length,
        diagramRequired: 0,
        listenFirst: 0,
      },
    },
  };
}

describe('selectPriorityLectureNodes', () => {
  it('导出 §5.4 首批 5 个与首屏 3 个默认常量', () => {
    expect(FIRST_SCREEN_LECTURE_COUNT).toBe(3);
    expect(DEFAULT_INITIAL_LECTURE_COUNT).toBe(5);
  });

  it('无 Plan 时按权重降序选取前 5，忽略未知权重并按拓扑序平手决胜', () => {
    const graph = makeGraph(
      [
        makeNode('n_low', 'ch1', 10),
        makeNode('n_tie_b', 'ch1', 40),
        makeNode('n_tie_a', 'ch2', 40),
        makeNode('n_top', 'ch2', 90),
        makeNode('n_mid1', 'ch1', 60),
        makeNode('n_mid2', 'ch2', 50),
        makeNode('n_zero', 'ch2', 0),
      ],
      // n_tie_a 必须排在 n_tie_b 之前（hard 边）
      [
        makeEdge('e1', 'n_tie_a', 'n_tie_b', 'hard'),
        // related 不影响拓扑决胜
        makeEdge('e2', 'n_low', 'n_top', 'related'),
      ],
    );

    expect(selectPriorityLectureNodes(graph, null)).toEqual([
      'n_top',
      'n_mid1',
      'n_mid2',
      'n_tie_a',
      'n_tie_b',
    ]);
  });

  it('有 Plan 时优先按主线任务顺序去重取前 5，不足则按权重补齐', () => {
    const graph = makeGraph([
      makeNode('n1', 'ch1', 10),
      makeNode('n2', 'ch1', 20),
      makeNode('n3', 'ch1', 30),
      makeNode('n4', 'ch2', 80),
      makeNode('n5', 'ch2', 95),
      makeNode('n6', 'ch2', 50),
    ]);
    // 模拟跨日拆分：n2 在 plan.tasks 出现两次，只应占一个席位
    const plan = makePlan(['n2', 'n1', 'n2', 'n3', 'missing_node']);
    expect(selectPriorityLectureNodes(graph, plan)).toEqual(['n2', 'n1', 'n3', 'n5', 'n4']);
  });

  it('节点少于 5 个时返回全部合法节点', () => {
    const graph = makeGraph([makeNode('only_b', 'ch1', 15), makeNode('only_a', 'ch1', 45)]);
    expect(selectPriorityLectureNodes(graph, null)).toEqual(['only_a', 'only_b']);
  });
});

describe('runWithPriorityConcurrency', () => {
  it('先启动前 3 个节点，任一完成后按顺序补入第 4、5 个并隔离单节点失败', async () => {
    const started: string[] = [];
    const settled: string[] = [];
    const results = await runWithPriorityConcurrency(
      ['n1', 'n2', 'n3', 'n4', 'n5'],
      3,
      async (nodeId) => {
        started.push(nodeId);
        const delay = nodeId === 'n1' ? 10 : nodeId === 'n2' ? 40 : 25;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (nodeId === 'n3') {
          settled.push(`fail:${nodeId}`);
          throw new Error('BOOM');
        }
        settled.push(`ok:${nodeId}`);
        return nodeId;
      },
    );

    expect(started.slice(0, 3)).toEqual(['n1', 'n2', 'n3']);
    expect(started.slice(3)).toEqual(['n4', 'n5']);
    expect(settled[0]).toBe('ok:n1');
    expect(results.map((item) => item.status)).toEqual([
      'fulfilled',
      'fulfilled',
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
  });

  it('并发上限严格不超过指定值', async () => {
    let active = 0;
    let peak = 0;
    await runWithPriorityConcurrency(['a', 'b', 'c', 'd', 'e'], 3, async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active -= 1;
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBe(3);
  });
});
