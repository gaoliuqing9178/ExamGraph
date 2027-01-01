/**
 * WEB-09 练习视图纯函数：题目按 usage 分组、最小判分请求体、随堂/自检掌握度计算（复用 ENGINE-08）。
 */
import { applyMasteryEvent, type MasterySignals } from '@examgraph/engine';
import type { PlanParams, QuizTrustTier, UserStudyState } from '@examgraph/schema';

import type { QuizQuestionProjection } from '../api/client.js';

export const MAX_SELFCHECK_QUESTIONS = 2;

export const TRUST_TIER_LABELS: Record<QuizTrustTier, string> = {
  human_verified: '人工核验',
  template_generated: '模板生成',
  ai_dual_verified: 'AI 双通道核验',
};

export function trustTierLabel(tier: QuizTrustTier): string {
  return TRUST_TIER_LABELS[tier];
}

export function partitionQuizItems(items: readonly QuizQuestionProjection[]): {
  inline: QuizQuestionProjection[];
  selfcheck: QuizQuestionProjection[];
} {
  return {
    inline: items.filter((item) => item.usage === 'inline'),
    selfcheck: items
      .filter((item) => item.usage === 'selfcheck')
      .slice(0, MAX_SELFCHECK_QUESTIONS),
  };
}

/** AC2：判分请求体仅含 itemId 与 answer，严禁携带任何答案键或元数据 */
export function buildGradePayload(
  itemId: string,
  answer: string,
): { itemId: string; answer: string } {
  return {
    itemId: itemId.trim(),
    answer: answer.trim(),
  };
}

export type MasteryParamsSubset = Pick<PlanParams, 'pPost' | 'pFloor'>;

export interface InlineMasteryOutcome {
  updatedState: UserStudyState;
  accuracy: number;
  previousP: number;
  nextP: number;
}

export function computeInlineMastery(
  state: UserStudyState,
  nodeId: string,
  correctCount: number,
  totalCount: number,
  params: MasteryParamsSubset,
  at: string,
): InlineMasteryOutcome {
  if (totalCount <= 0) {
    throw new RangeError('随堂题数量必须大于 0');
  }
  const accuracy = Math.min(1, Math.max(0, correctCount / totalCount));
  const previous = state.nodeStates[nodeId] ?? {
    p: params.pFloor,
    source: 'default' as const,
    updatedAt: at,
  };
  const updated = applyMasteryEvent(
    {
      nodeStates: { ...state.nodeStates, [nodeId]: previous },
      done: state.done,
    },
    { kind: 'inline', nodeId, accuracy },
    { pPost: params.pPost, at },
  );
  const next = updated.nodeStates[nodeId]!;
  return {
    updatedState: {
      ...state,
      nodeStates: updated.nodeStates,
      done: updated.done,
    },
    accuracy,
    previousP: previous.p,
    nextP: next.p,
  };
}

export interface CompleteMasteryOutcome {
  updatedState: UserStudyState;
  previousP: number;
  nextP: number;
  signals: MasterySignals;
}

/** §4.8 完成任务：p ← max(p, p′)，source = completed，加入 done */
export function computeCompleteMastery(
  state: UserStudyState,
  nodeId: string,
  params: MasteryParamsSubset,
  at: string,
): CompleteMasteryOutcome {
  const previous = state.nodeStates[nodeId] ?? {
    p: params.pFloor,
    source: 'default' as const,
    updatedAt: at,
  };
  const updated = applyMasteryEvent(
    {
      nodeStates: { ...state.nodeStates, [nodeId]: previous },
      done: state.done,
    },
    { kind: 'complete', nodeId },
    { pPost: params.pPost, at },
  );
  const next = updated.nodeStates[nodeId]!;
  return {
    updatedState: {
      ...state,
      nodeStates: updated.nodeStates,
      done: updated.done,
    },
    previousP: previous.p,
    nextP: next.p,
    signals: updated.signals,
  };
}

export interface SelfcheckMasteryOutcome {
  updatedState: UserStudyState;
  previousP: number;
  nextP: number;
  signals: MasterySignals;
}

export function computeSelfcheckMastery(
  state: UserStudyState,
  nodeId: string,
  passed: boolean,
  params: MasteryParamsSubset,
  at: string,
): SelfcheckMasteryOutcome {
  const previous = state.nodeStates[nodeId] ?? {
    p: params.pFloor,
    source: 'default' as const,
    updatedAt: at,
  };
  const updated = applyMasteryEvent(
    {
      nodeStates: { ...state.nodeStates, [nodeId]: previous },
      done: state.done,
    },
    { kind: 'selfcheck', nodeId, passed },
    { pPost: params.pPost, at },
  );
  const next = updated.nodeStates[nodeId]!;
  return {
    updatedState: {
      ...state,
      nodeStates: updated.nodeStates,
      done: updated.done,
    },
    previousP: previous.p,
    nextP: next.p,
    signals: updated.signals,
  };
}
