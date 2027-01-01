import type { DailyBudget, PlanTask, UserStudyState } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { emptyStudyState } from '../testing/fake-api.js';
import {
  KIND_LABELS,
  MODE_BADGES,
  deriveLearningDays,
  diffPlans,
  increaseDailyBudget,
  lowerTargetPatch,
  modeBadge,
  paramsFromState,
} from './plan.js';

function task(
  id: string,
  overrides: Partial<PlanTask> = {},
): PlanTask {
  return {
    id,
    nodeId: overrides.nodeId ?? id.split(':')[0] ?? id,
    day: 1,
    minutes: 20,
    kind: 'core',
    gain: 3,
    floor: false,
    explain: {
      gain: 3,
      minutes: 20,
      prereqs: [],
      signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
      confidence: 0.8,
    },
    modes: ['read'],
    confusion: 0.4,
    diagram: 'none',
    lectureStatus: 'pending',
    audioStatus: 'none',
    ...overrides,
  };
}

describe('WEB-06 今日任务页辅助', () => {
  it('学习方式徽章与 KIND 文案覆盖全部枚举', () => {
    expect(MODE_BADGES.listen.label).toContain('听');
    expect(MODE_BADGES.practice.label).toContain('练');
    expect(MODE_BADGES.visual.label).toContain('看图');
    expect(modeBadge('listen')).toEqual(MODE_BADGES.listen);
    expect(modeBadge('read')).toEqual(MODE_BADGES.read);
    expect(KIND_LABELS).toEqual({
      prereq: '前置补课',
      core: '概念学习',
      practice: '真题演练',
    });
  });

  it('paramsFromState 与 API-03 口径一致：目标分决定 p′ 与 margin', () => {
    const base = emptyStudyState('c_1');
    expect(paramsFromState({ ...base, target: 60, params: {} })).toMatchObject({
      target: 60,
      pPost: 0.7,
      margin: 5,
      pFloor: 0.15,
      bufferRatio: 0.1,
      confusionThreshold: 0.62,
      diagramBudget: 24,
    });
    expect(paramsFromState({ ...base, target: 80, params: {} })).toMatchObject({
      target: 80,
      pPost: 0.85,
      margin: 0,
    });
    expect(paramsFromState({ ...base, target: 90, params: { pPost: 0.93 } })).toMatchObject({
      target: 90,
      pPost: 0.93,
      margin: 0,
    });
  });

  it('增加每日时长：已有日期各加 30 分钟，无预算时补今天 30 分钟', () => {
    const budgets: DailyBudget[] = [
      { date: '2026-12-21', minutes: 60 },
      { date: '2026-12-22', minutes: 30 },
    ];
    expect(increaseDailyBudget(budgets, '2026-12-21')).toEqual([
      { date: '2026-12-21', minutes: 90 },
      { date: '2026-12-22', minutes: 60 },
    ]);
    expect(increaseDailyBudget([], '2026-12-21')).toEqual([
      { date: '2026-12-21', minutes: 30 },
    ]);
  });

  it('降低目标分：90→80→60 并同步 p′/margin，60 时不可再降', () => {
    const base = emptyStudyState('c_1');
    expect(lowerTargetPatch({ ...base, target: 90 })).toEqual({
      target: 80,
      params: { target: 80, pPost: 0.85, margin: 0 },
    });
    expect(lowerTargetPatch({ ...base, target: 80 })).toEqual({
      target: 60,
      params: { target: 60, pPost: 0.7, margin: 5 },
    });
    expect(lowerTargetPatch({ ...base, target: 60 })).toBeNull();
  });

  it('按天派生学习会话：同日连续 3 个 core 且合计 ≥45 分钟合并，保留每项任务入口', () => {
    const tasks = [
      task('a:core', { nodeId: 'a', day: 1, minutes: 15 }),
      task('b:core', { nodeId: 'b', day: 1, minutes: 15 }),
      task('c:core', { nodeId: 'c', day: 1, minutes: 15 }),
      task('d:practice', { nodeId: 'd', day: 1, minutes: 15, kind: 'practice' }),
      task('e:core', { nodeId: 'e', day: 2, minutes: 15 }),
      task('f:core', { nodeId: 'f', day: 2, minutes: 15 }),
      task('g:core', { nodeId: 'g', day: 2, minutes: 15 }),
    ];
    const days = deriveLearningDays(tasks);
    expect(days.map((entry) => entry.day)).toEqual([1, 2]);
    expect(days[0]?.sessions).toHaveLength(2);
    expect(days[0]?.sessions[0]).toMatchObject({
      merged: true,
      kind: 'core',
      taskIds: ['a:core', 'b:core', 'c:core'],
    });
    expect(days[0]?.sessions[0]?.tasks.map((item) => item.nodeId)).toEqual(['a', 'b', 'c']);
    expect(days[0]?.sessions[1]).toMatchObject({
      merged: false,
      kind: 'practice',
      taskIds: ['d:practice'],
    });
    // 第二天合计 45 分钟但只有 3 个 core，仍应按规则合并
    expect(days[1]?.sessions[0]).toMatchObject({
      merged: true,
      taskIds: ['e:core', 'f:core', 'g:core'],
    });

    // 合计不足 45 分钟不合并
    const short = deriveLearningDays([
      task('x', { minutes: 10 }),
      task('y', { minutes: 10 }),
      task('z', { minutes: 10 }),
    ]);
    expect(short[0]?.sessions).toHaveLength(3);
    expect(short[0]?.sessions.every((session) => !session.merged)).toBe(true);
  });

  it('diffPlans 统计新增、顺延/调整与移出，并附带新旧耗时', () => {
    const prev = [
      task('t1', { nodeId: 'n1', day: 1, minutes: 20 }),
      task('t2', { nodeId: 'n2', day: 1, minutes: 30 }),
      task('t3', { nodeId: 'n3', day: 2, minutes: 15 }),
    ];
    const next = [
      task('t2', { nodeId: 'n2', day: 2, minutes: 45 }),
      task('t3', { nodeId: 'n3', day: 2, minutes: 15 }),
      task('t4', { nodeId: 'n4', day: 2, minutes: 25 }),
    ];
    const diff = diffPlans(prev, next);
    expect(diff.counts).toEqual({ added: 1, moved: 1, removed: 1 });
    expect(diff.added.map((item) => item.id)).toEqual(['t4']);
    expect(diff.removed.map((item) => item.id)).toEqual(['t1']);
    expect(diff.moved).toHaveLength(1);
    expect(diff.moved[0]).toMatchObject({
      previous: { id: 't2', day: 1, minutes: 30 },
      next: { id: 't2', day: 2, minutes: 45 },
    });
  });
});

describe('WEB-06 状态构造', () => {
  it('emptyStudyState 可作为 paramsFromState 输入', () => {
    const state: UserStudyState = emptyStudyState('c_1');
    expect(paramsFromState(state).target).toBe(80);
  });
});
