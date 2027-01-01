import type { UserStudyState } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import type { QuizQuestionProjection } from '../api/client.js';
import { emptyStudyState } from '../testing/fake-api.js';
import {
  buildGradePayload,
  computeCompleteMastery,
  computeInlineMastery,
  computeSelfcheckMastery,
  partitionQuizItems,
  trustTierLabel,
} from './practice.js';

function quizItem(id: string, usage: QuizQuestionProjection['usage']): QuizQuestionProjection {
  return {
    id,
    courseId: 'c_1',
    chapterId: 'ch1',
    nodeId: 'n1',
    qtype: 'single_choice',
    stem: `题干 ${id}`,
    options: [
      { key: 'A', text: '选项A' },
      { key: 'B', text: '选项B' },
    ],
    evidence: [],
    trustTier: 'template_generated',
    usage,
  };
}

describe('practice（WEB-09 纯函数）', () => {
  it('按 usage 严格拆分随堂题与自检题（排除 diagnostic）', () => {
    const items = [
      quizItem('d1', 'diagnostic'),
      quizItem('i1', 'inline'),
      quizItem('i2', 'inline'),
      quizItem('s1', 'selfcheck'),
      quizItem('s2', 'selfcheck'),
      quizItem('s3', 'selfcheck'),
    ];
    const parts = partitionQuizItems(items);
    expect(parts.inline.map((q) => q.id)).toEqual(['i1', 'i2']);
    expect(parts.selfcheck.map((q) => q.id)).toEqual(['s1', 's2']);
  });

  it('判分请求体仅含 itemId 与 answer（AC2）', () => {
    const payload = buildGradePayload('q1', ' A ');
    expect(Object.keys(payload).sort()).toEqual(['answer', 'itemId']);
    expect(payload).toEqual({ itemId: 'q1', answer: 'A' });
  });

  it('随堂掌握度按 clamp(0.7p+0.3a,0,0.95) 更新并保留 done（AC3）', () => {
    const baseState: UserStudyState = {
      ...emptyStudyState('c_1'),
      done: ['n1'],
      nodeStates: {
        n1: { p: 0.6, source: 'completed', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    };
    const res1 = computeInlineMastery(
      baseState,
      'n1',
      2,
      3,
      { pPost: 0.85, pFloor: 0.15 },
      '2026-12-22T01:00:00.000Z',
    );
    expect(res1.accuracy).toBeCloseTo(2 / 3, 12);
    expect(res1.nextP).toBeCloseTo(0.7 * 0.6 + 0.3 * (2 / 3), 12);
    expect(res1.updatedState.done).toEqual(['n1']);
    expect(res1.updatedState.nodeStates['n1']?.source).toBe('completed');

    // 触及 0.95 上限
    const highState: UserStudyState = {
      ...emptyStudyState('c_1'),
      done: ['n1'],
      nodeStates: {
        n1: { p: 0.98, source: 'completed', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    };
    const resCap = computeInlineMastery(
      highState,
      'n1',
      1,
      1,
      { pPost: 0.85, pFloor: 0.15 },
      '2026-12-22T01:00:00.000Z',
    );
    expect(resCap.nextP).toBe(0.95);
    expect(resCap.updatedState.done).toEqual(['n1']);

    // 缺失初始状态时按 pFloor 兜底
    const emptyRes = computeInlineMastery(
      emptyStudyState('c_1'),
      'n1',
      1,
      2,
      { pPost: 0.85, pFloor: 0.15 },
      '2026-12-22T01:00:00.000Z',
    );
    expect(emptyRes.previousP).toBe(0.15);
    expect(emptyRes.nextP).toBeCloseTo(0.7 * 0.15 + 0.3 * 0.5, 12);
  });

  it('自检通过提升至 ≥0.85，失败截顶 ≤0.50 并移出 done + 触发重排与 confused', () => {
    const doneState: UserStudyState = {
      ...emptyStudyState('c_1'),
      done: ['n1', 'n2'],
      nodeStates: {
        n1: { p: 0.6, source: 'completed', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    };
    const passRes = computeSelfcheckMastery(
      doneState,
      'n1',
      true,
      { pPost: 0.85, pFloor: 0.15 },
      '2026-12-22T02:00:00.000Z',
    );
    expect(passRes.nextP).toBe(0.85);
    expect(passRes.updatedState.done).toEqual(['n1', 'n2']);
    expect(passRes.signals.replan).toBe(false);

    const failRes = computeSelfcheckMastery(
      { ...doneState, nodeStates: { n1: { p: 0.9, source: 'completed', updatedAt: '2026-12-22T00:00:00.000Z' } } },
      'n1',
      false,
      { pPost: 0.85, pFloor: 0.15 },
      '2026-12-22T02:00:00.000Z',
    );
    expect(failRes.nextP).toBe(0.5);
    expect(failRes.updatedState.done).toEqual(['n2']);
    expect(failRes.signals.replan).toBe(true);
    expect(failRes.signals.confused).toBe(true);
  });

  it('完成掌握度按 §4.8 max(p, p′) 更新并写入 completed 与 done', () => {
    const prevState: UserStudyState = {
      ...emptyStudyState('c_1'),
      nodeStates: {
        n1: { p: 0.3, source: 'quiz', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    };
    const t60 = computeCompleteMastery(prevState, 'n1', { pPost: 0.7, pFloor: 0.15 }, '2026-12-22T01:00:00.000Z');
    expect(t60.nextP).toBe(0.7);
    expect(t60.updatedState.done).toEqual(['n1']);
    expect(t60.updatedState.nodeStates['n1']?.source).toBe('completed');

    const t80 = computeCompleteMastery(prevState, 'n1', { pPost: 0.85, pFloor: 0.15 }, '2026-12-22T01:00:00.000Z');
    expect(t80.nextP).toBe(0.85);

    const t90 = computeCompleteMastery(prevState, 'n1', { pPost: 0.92, pFloor: 0.15 }, '2026-12-22T01:00:00.000Z');
    expect(t90.nextP).toBe(0.92);

    const highPrev: UserStudyState = {
      ...emptyStudyState('c_1'),
      nodeStates: {
        n1: { p: 0.95, source: 'manual', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    };
    const kept = computeCompleteMastery(highPrev, 'n1', { pPost: 0.85, pFloor: 0.15 }, '2026-12-22T01:00:00.000Z');
    expect(kept.nextP).toBe(0.95);
    expect(kept.updatedState.nodeStates['n1']?.source).toBe('completed');
    expect(kept.signals.replan).toBe(true);
  });

  it('trustTier 中文标签映射完整', () => {
    expect(trustTierLabel('human_verified')).toContain('人工');
    expect(trustTierLabel('template_generated')).toContain('模板');
    expect(trustTierLabel('ai_dual_verified')).toContain('双通道');
  });
});
