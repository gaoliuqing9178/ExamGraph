import { describe, expect, it } from 'vitest';
import type { CourseGraph, Plan, PlanTask } from '@examgraph/schema';

import { emptyCourseGraph } from '../testing/fake-api.js';
import {
  DEFER_REASON_LABELS,
  TIER_TABS,
  buildTierLists,
  summarizeInclusion,
} from './tiers.js';

function graph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  const node = (id: string, title: string, confidence: number) => ({
    id,
    chapterId: 'ch1',
    title,
    summary: `${title} 的摘要`,
    nodeType: 'concept' as const,
    difficulty: 1 as const,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: 25,
      confidence,
      shares: { scope: 0.4, exam: 0.3, homework: 0.2, outline: 0.1 },
    },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  });
  return {
    ...base,
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: [
      node('n1', '节点一', 0.9),
      node('n2', '节点二', 0.6),
      node('n3', '节点三', 0.7),
      node('n_extra', '节点四', 0.4),
    ],
  };
}

function task(id: string, nodeId: string, minutes: number, gain: number, floor = false): PlanTask {
  return {
    id,
    nodeId,
    day: 1,
    minutes,
    kind: 'core',
    gain,
    floor,
    explain: {
      gain,
      minutes,
      prereqs: [],
      signals: { scope: 0.4, exam: 0.3, homework: 0.2, outline: 0.1 },
      confidence: 0.8,
      risk: '按现有信号估算',
    },
    modes: ['read'],
    confusion: 0.4,
    diagram: 'none',
    lectureStatus: 'pending',
    audioStatus: 'none',
  };
}

function plan(tasks: PlanTask[], overrides: Partial<Plan> = {}): Plan {
  return {
    tasks,
    sprint: ['n3'],
    defer: [
      {
        nodeId: 'n_extra',
        reason: 'low_ratio',
        explain: {
          gain: 1.2,
          minutes: 20,
          prereqs: [],
          signals: { scope: 0.1, exam: 0.1, homework: 0.1, outline: 0.1 },
          confidence: 0.4,
          risk: '仅基于现有样本估算，如老师口头强调请一键纳入',
        },
      },
    ],
    expected: { before: 40, after: 70, target: 80, threshold: 80, feasible: false },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 },
    },
    ...overrides,
  };
}

describe('WEB-14 三档清单辅助', () => {
  it('三档标签与暂缓原因映射齐全', () => {
    expect(TIER_TABS.map((tab) => tab.label)).toEqual(['主线（含保底）', '最后冲刺', '建议暂缓']);
    expect(Object.keys(DEFER_REASON_LABELS).sort()).toEqual(['long_chain', 'low_ratio', 'low_signal']);
  });

  it('构建三档条目：主线含保底，每条带依据、置信度、风险，暂缓原因全部合法', () => {
    const lists = buildTierLists(graph(), plan([task('n1:core', 'n1', 20, 4, true), task('n2:core', 'n2', 25, 5)]));
    expect(lists.main).toHaveLength(2);
    expect(lists.main[0]).toMatchObject({
      nodeId: 'n1',
      title: '节点一',
      floor: true,
      confidenceText: '80%',
    });
    expect(lists.main[0]?.basis).toContain('范围 40%');
    expect(lists.main[0]?.risk).toContain('按现有信号估算');
    expect(lists.sprint).toHaveLength(1);
    expect(lists.sprint[0]).toMatchObject({
      nodeId: 'n3',
      title: '节点三',
      confidenceText: '70%',
      reason: null,
    });
    expect(lists.sprint[0]?.risk.length).toBeGreaterThan(0);
    expect(lists.defer).toHaveLength(1);
    expect(lists.defer[0]).toMatchObject({
      nodeId: 'n_extra',
      reason: 'low_ratio',
      reasonLabel: DEFER_REASON_LABELS.low_ratio,
      confidenceText: '40%',
    });
    const missingReason = [...lists.sprint, ...lists.defer].filter(
      (item) => item.reason !== null && !(item.reason in DEFER_REASON_LABELS),
    );
    expect(missingReason).toHaveLength(0);
  });

  it('dry-run 摘要计算耗时增量、被挤出任务与分差', () => {
    const before = plan([task('n1:core', 'n1', 20, 4), task('n2:core', 'n2', 20, 5)]);
    const after = plan([task('n3:core', 'n3', 25, 6), task('n1:core', 'n1', 20, 4)], {
      sprint: ['n2'],
      expected: { before: 40, after: 73, target: 80, threshold: 80, feasible: false },
    });
    const summary = summarizeInclusion(before, after, 'n3');
    expect(summary.extraMinutes).toBe(5);
    expect(summary.totalBefore).toBe(40);
    expect(summary.totalAfter).toBe(45);
    expect(summary.displaced).toEqual([
      { taskId: 'n2:core', nodeId: 'n2', minutes: 20, gain: 5 },
    ]);
    expect(summary.displacedLoss).toBe(5);
    expect(summary.gapBefore).toBe(10);
    expect(summary.gapAfter).toBe(7);
    expect(summary.scoreDelta).toBe(3);
  });
});
