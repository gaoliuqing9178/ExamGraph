import type { ExamQuestion, HomeworkItem, ScopeSignal } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  computeWeightsAndMinutes,
  type S7NodeInput,
  type S7WeightsInput,
} from '../index.js';

function node(overrides: Partial<S7NodeInput> & { id: string }): S7NodeInput {
  return {
    chapterId: 'ch1',
    title: `Node ${overrides.id}`,
    summary: `Summary ${overrides.id}`,
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 2 },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
    ...overrides,
  };
}

const nodes: S7NodeInput[] = [
  node({ id: 'a', pageSpan: { docId: 'd1', from: 1, to: 2 }, nodeType: 'concept' }),
  node({
    id: 'b',
    pageSpan: { docId: 'd1', from: 3, to: 8 },
    nodeType: 'calculation',
    difficulty: 4,
  }),
];

function exam(nodeId: string, overrides: Partial<ExamQuestion> = {}): ExamQuestion {
  return {
    id: `exam-${nodeId}`,
    examId: 'mock',
    year: 2026,
    questionNo: '1',
    qtype: 'short_answer',
    totalScore: 10,
    text: 'question',
    allocations: [{ nodeId, share: 1, confidence: 0.8 }],
    ...overrides,
  };
}

function examWithoutYear(nodeId: string): ExamQuestion {
  return {
    id: `exam-${nodeId}`,
    examId: 'mock',
    questionNo: '1',
    qtype: 'short_answer',
    totalScore: 10,
    text: 'question',
    allocations: [{ nodeId, share: 1, confidence: 0.8 }],
  };
}

function scope(nodeId: string, emphasis: 'in' | 'key' = 'in'): ScopeSignal {
  return { id: `scope-${nodeId}`, rawText: '', matches: [{ nodeId, emphasis, confidence: 1 }] };
}

function homework(nodeIds: string[], id = 'hw-1'): HomeworkItem {
  return { id, text: '', nodeIds };
}

describe('AGENT-07 S7 权重融合与估时', () => {
  it('仅大纲时按页幅算权重（和为 100），估时回退阅读并汇总缺口告警', () => {
    const result = computeWeightsAndMinutes({ nodes, referenceYear: 2026 });
    expect(result.weights.a?.value).toBeCloseTo(25, 12);
    expect(result.weights.b?.value).toBeCloseTo(75, 12);
    expect(result.totalWeight).toBeCloseTo(100, 12);
    expect(result.weights.a?.confidence).toBeCloseTo(0.09 / 2.6, 12);
    expect(result.weights.a?.shares).toEqual({ scope: 0, exam: 0, homework: 0, outline: 1 });
    expect(result.minutes).toEqual({ a: 19, b: 42 });
    expect(result.durations.a).toMatchObject({ readingMinutes: 19, minutes: 19 });
    expect(result.durations.a?.practiceMinutes).toBeUndefined();
    expect(result.warnings).toContain('EXAM_UNAVAILABLE');
    expect(result.warnings).toContain('HOMEWORK_UNAVAILABLE');
    expect(result.warnings.some((w) => w.includes('PRACTICE_ESTIMATE_UNAVAILABLE'))).toBe(true);
    expect(result.adjustmentsApplied).toEqual([]);
  });

  it('接入范围/真题/作业信号并显式传入参考年份，输出与 ENGINE-07 一致', () => {
    const input: S7WeightsInput = {
      nodes,
      scope: [scope('a', 'key')],
      scopeConfirmed: true,
      exams: [
        exam('a', {
          year: 2026,
          totalScore: 20,
          allocations: [{ nodeId: 'a', share: 0.5, confidence: 0.9 }],
        }),
        examWithoutYear('b'),
      ],
      homework: [homework(['b']), homework(['a'], 'hw-2')],
      referenceYear: 2026,
    };
    const result = computeWeightsAndMinutes(input);
    expect(result.totalWeight).toBeCloseTo(100, 12);
    expect(result.weights.a?.shares.scope).toBeGreaterThan(0);
    expect(result.weights.a?.shares.exam).toBeGreaterThan(0);
    expect(result.weights.a?.shares.homework).toBeGreaterThan(0);
    expect(result.weights.a?.shares.outline).toBeGreaterThan(0);
    expect(Object.values(result.weights).reduce((sum, w) => sum + w.value, 0)).toBeCloseTo(
      100,
      12,
    );
    expect(result.weights.a?.confidence).toBeGreaterThan(0.4);
    const earlier = computeWeightsAndMinutes({ ...input, referenceYear: 2025 });
    expect(earlier.weights.a?.shares.exam).not.toEqual(result.weights.a?.shares.exam);
    expect(() => computeWeightsAndMinutes({ ...input, referenceYear: 2026.5 })).toThrow(
      RangeError,
    );
  });

  it('范围未确认时给出 SCOPE_UNCONFIRMED 且不应用范围折扣', () => {
    const result = computeWeightsAndMinutes({
      nodes,
      scope: [scope('a', 'key')],
      referenceYear: 2026,
    });
    expect(result.warnings).toContain('SCOPE_UNCONFIRMED');
    expect(result.weights.a?.shares.scope).toBe(0);
    expect(result.weights.a?.shares.outline).toBe(1);
  });

  it('消费 S5 confidenceAdjustments（含合并组映射）并按系数乘积降低 weight.confidence', () => {
    const base = computeWeightsAndMinutes({ nodes, referenceYear: 2026 });
    const baseConfidence = base.weights.a!.confidence;
    const result = computeWeightsAndMinutes({
      nodes,
      referenceYear: 2026,
      confidenceAdjustments: [
        { nodeId: 'a', factor: 0.8 },
        { nodeId: 'a', factor: 0.5 },
        { nodeId: 'merged-b', factor: 0.8 },
        { nodeId: 'unknown', factor: 0.8 },
        { nodeId: 'b', factor: Number.NaN },
      ],
      mergeGroups: [{ primaryId: 'b', mergedIds: ['merged-b'] }],
    });
    expect(result.weights.a?.confidence).toBeCloseTo(baseConfidence * 0.8 * 0.5, 6);
    expect(result.weights.b?.confidence).toBeCloseTo(baseConfidence * 0.8, 6);
    expect(result.adjustmentsApplied).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ nodeId: 'a', factor: 0.4 }),
        expect.objectContaining({ nodeId: 'b', sourceNodeId: 'merged-b', factor: 0.8 }),
      ]),
    );
    expect(result.warnings.some((w) => w.includes('unknown'))).toBe(true);
    expect(result.weights.a?.value).toBeCloseTo(base.weights.a!.value, 12);
  });

  it('有题后可用练习估时重算 minutes，首版无练习时保持阅读估时', () => {
    const recalculated = computeWeightsAndMinutes({
      nodes,
      referenceYear: 2026,
      practice: {
        practiceQuestions: [
          { nodeId: 'a', qtype: 'single' },
          { nodeId: 'a', qtype: 'numeric' },
          { nodeId: 'b', qtype: 'single' },
        ],
        minutesByQtype: { single: 2, numeric: 8 },
      },
    });
    expect(recalculated.minutes.a).toBeCloseTo(0.6 * 19 + 0.4 * 10, 12);
    expect(recalculated.minutes.b).toBeCloseTo(0.6 * 42 + 0.4 * 2, 12);
    expect(recalculated.warnings.some((w) => w.includes('PRACTICE_ESTIMATE_UNAVAILABLE'))).toBe(
      false,
    );
    const explicitZero = computeWeightsAndMinutes({
      nodes,
      referenceYear: 2026,
      practice: { practiceMinutesByNode: { a: 0, b: 0 } },
    });
    expect(explicitZero.minutes.a).toBe(15);
    expect(explicitZero.minutes.b).toBeCloseTo(0.6 * 42, 12);
    expect(explicitZero.durations.a?.practiceMinutes).toBe(0);
  });

  it('空节点集返回空权重/估时且不抛错，同输入同输出且不修改入参', () => {
    const empty = computeWeightsAndMinutes({ nodes: [], referenceYear: 2026 });
    expect(empty.weights).toEqual({});
    expect(empty.minutes).toEqual({});
    expect(empty.totalWeight).toBe(0);
    expect(empty.warnings).toContain('EMPTY_GRAPH');

    const input: S7WeightsInput = {
      nodes,
      exams: [exam('a')],
      scope: [scope('b')],
      referenceYear: 2026,
    };
    const snapshot = structuredClone(input);
    const first = computeWeightsAndMinutes(input);
    const second = computeWeightsAndMinutes(input);
    expect(second).toEqual(first);
    expect(input).toEqual(snapshot);
  });
});
