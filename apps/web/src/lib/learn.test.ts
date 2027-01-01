import type { CourseGraph, KnowledgeNode, Lecture, Plan } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  MAX_PANE_WIDTH,
  MIN_PANE_WIDTH,
  buildOutlineItems,
  clampPaneWidth,
  formatElapsed,
  formatSourceCoverageBadge,
  modeToView,
  orderedNodeIds,
  resolveInitialView,
  viewToMode,
  visibleLearnViews,
} from './learn.js';

function makeNode(id: string, chapterId = 'ch1'): KnowledgeNode {
  return {
    id,
    chapterId,
    title: `节点 ${id}`,
    summary: `${id} 摘要`,
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { docId: 'd1', from: 1, to: 2 },
    minutes: 15,
    weight: {
      value: 25,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [{ term: 'CIDR', def: '无类别域间路由' }],
  };
}

function makeLecture(nodeId: string, status: Lecture['status'] = 'verified'): Lecture {
  return {
    nodeId,
    contentHash: 'h1',
    tldr: '一句话总结',
    outline: [
      { id: 's1', title: '定义', body: '正文 1', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] },
      { id: 's2', title: '原理', body: '正文 2', evidence: [{ docId: 'd1', page: 1, blocks: ['b2'] }] },
      { id: 's3', title: '边界', body: '正文 3', evidence: [{ docId: 'd1', page: 2, blocks: ['b3'] }] },
    ],
    workedExample: {
      stem: '例题题干',
      steps: [{ text: '步骤 1' }, { text: '步骤 2' }, { text: '步骤 3' }],
      answer: '答案',
      evidence: [{ docId: 'd1', page: 2, blocks: ['b3'] }],
    },
    pitfalls: ['误区 1', '误区 2'],
    memoryHook: '记忆锚点',
    selfCheck: ['自问 1', '自问 2', '自问 3'],
    sourceCoverage: status === 'degraded' ? 0.45 : 0.9,
    status,
  };
}

describe('WEB-07 learn helpers', () => {
  it('visibleLearnViews 与 AI 讲解开关联动', () => {
    expect(visibleLearnViews(true).map((v) => v.key)).toEqual([
      'lecture',
      'listen',
      'diagram',
      'source',
      'practice',
    ]);
    expect(visibleLearnViews(false).map((v) => v.key)).toEqual(['source', 'practice']);
  });

  it('modeToView / viewToMode 覆盖全部五种 LearnMode 与五视图', () => {
    expect(modeToView('read', true)).toBe('lecture');
    expect(modeToView('listen', true)).toBe('listen');
    expect(modeToView('visual', true)).toBe('diagram');
    expect(modeToView('practice', true)).toBe('practice');
    expect(modeToView('recall', true)).toBe('lecture');

    expect(modeToView('read', false)).toBe('source');
    expect(modeToView('listen', false)).toBe('source');
    expect(modeToView('visual', false)).toBe('source');
    expect(modeToView('recall', false)).toBe('source');
    expect(modeToView('practice', false)).toBe('practice');

    expect(viewToMode('lecture')).toBe('read');
    expect(viewToMode('source')).toBe('read');
    expect(viewToMode('listen')).toBe('listen');
    expect(viewToMode('diagram')).toBe('visual');
    expect(viewToMode('practice')).toBe('practice');
  });

  it('resolveInitialView 按 sessionView > savedProgress.view > savedProgress.mode > modes[0] 优先级解析', () => {
    // AC2：无历史进度按 modes[0]
    expect(resolveInitialView({ aiExplainEnabled: true, recommendedModes: ['visual', 'read'] })).toBe('diagram');
    expect(resolveInitialView({ aiExplainEnabled: true, recommendedModes: ['listen'] })).toBe('listen');
    expect(resolveInitialView({ aiExplainEnabled: true, recommendedModes: ['practice'] })).toBe('practice');
    expect(resolveInitialView({ aiExplainEnabled: true, recommendedModes: ['read'] })).toBe('lecture');
    expect(resolveInitialView({ aiExplainEnabled: false, recommendedModes: ['visual'] })).toBe('source');
    expect(resolveInitialView({ aiExplainEnabled: false, recommendedModes: ['practice'] })).toBe('practice');

    // AC3：有历史进度且带 view='source'（即使 mode='read' 也精确恢复原页）
    expect(
      resolveInitialView({
        aiExplainEnabled: true,
        savedProgress: { mode: 'read', view: 'source', scrollY: 120 },
        recommendedModes: ['visual'],
      }),
    ).toBe('source');

    // 旧进度无 view 字段时按 mode 回退
    expect(
      resolveInitialView({
        aiExplainEnabled: true,
        savedProgress: { mode: 'listen', audioMs: 4500 },
        recommendedModes: ['read'],
      }),
    ).toBe('listen');

    // AI 讲解关闭时已保存的 AI 视图回退到原页
    expect(
      resolveInitialView({
        aiExplainEnabled: false,
        savedProgress: { mode: 'listen', view: 'listen', audioMs: 4500 },
        recommendedModes: ['practice'],
      }),
    ).toBe('source');

    // AC4：会话内手动切换优先级最高（无 ?selfcheck=1 时）
    expect(
      resolveInitialView({
        aiExplainEnabled: true,
        sessionView: 'practice',
        savedProgress: { mode: 'listen', view: 'listen' },
        recommendedModes: ['visual'],
      }),
    ).toBe('practice');

    // GATE-02 人工走查回归：?selfcheck=1 显式意图优先于已保存的 sessionView / savedProgress
    expect(
      resolveInitialView({
        aiExplainEnabled: true,
        sessionView: 'lecture',
        savedProgress: { mode: 'read', view: 'lecture' },
        recommendedModes: ['read'],
        preferPractice: true,
      }),
    ).toBe('practice');
  });

  it('clampPaneWidth、formatElapsed、buildOutlineItems 与 formatSourceCoverageBadge', () => {
    expect(clampPaneWidth(50)).toBe(MIN_PANE_WIDTH);
    expect(clampPaneWidth(999)).toBe(MAX_PANE_WIDTH);
    expect(clampPaneWidth(280)).toBe(280);

    expect(formatElapsed(270)).toBe('4 分 30 秒');
    expect(formatElapsed(5)).toBe('0 分 05 秒');

    const outline = buildOutlineItems(makeLecture('n1'), makeNode('n1'));
    expect(outline.map((item) => item.label)).toEqual([
      '一句话结论',
      '定义',
      '原理',
      '边界',
      '例题',
      '常见误区',
      '记忆锚点',
      '自检',
    ]);
    expect(buildOutlineItems(null, makeNode('n1')).length).toBeGreaterThanOrEqual(1);

    expect(formatSourceCoverageBadge(makeLecture('n1', 'degraded'))?.degraded).toBe(true);
    expect(formatSourceCoverageBadge(makeLecture('n1', 'verified'))?.degraded).toBe(false);
    expect(formatSourceCoverageBadge(null)).toBeNull();
  });

  it('orderedNodeIds 先取 Plan 主线去重顺序再补齐剩余节点', () => {
    const graph: CourseGraph = {
      schemaVersion: 2,
      courseId: 'c1',
      name: '课',
      license: 'p',
      docs: [],
      chapters: [{ id: 'ch1', title: '一', order: 0 }],
      nodes: [makeNode('a'), makeNode('b'), makeNode('c')],
      edges: [],
      exams: [],
      scope: [],
      homework: [],
      signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
    };
    const plan: Plan = {
      tasks: [
        {
          id: 't1',
          nodeId: 'c',
          day: 1,
          minutes: 15,
          kind: 'core',
          gain: 5,
          floor: false,
          explain: {
            gain: 5,
            minutes: 15,
            prereqs: [],
            signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
            confidence: 0.8,
          },
          modes: ['read'],
          confusion: 0.2,
          diagram: 'none',
          lectureStatus: 'ready',
          audioStatus: 'none',
        },
        {
          id: 't2',
          nodeId: 'c',
          day: 2,
          minutes: 15,
          kind: 'practice',
          gain: 5,
          floor: false,
          explain: {
            gain: 5,
            minutes: 15,
            prereqs: [],
            signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
            confidence: 0.8,
          },
          modes: ['practice'],
          confusion: 0.2,
          diagram: 'none',
          lectureStatus: 'ready',
          audioStatus: 'none',
        },
      ],
      sprint: [],
      defer: [],
      expected: { before: 10, after: 40, target: 80, threshold: 80, feasible: false },
      warnings: [],
      design: {
        judgments: [],
        diagramQueue: [],
        audioQueue: [],
        summary: { totalNodes: 3, diagramRequired: 0, listenFirst: 0 },
      },
    };
    expect(orderedNodeIds(graph, plan)).toEqual(['c', 'a', 'b']);
  });
});
