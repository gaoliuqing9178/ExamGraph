import type { ExamQuestion, HomeworkItem, ScopeSignal } from '@examgraph/schema';
import { WeightSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { fuseWeights, type WeightNode } from '../weights.js';

const referenceYear = 2026;
const signals = ['scope', 'exam', 'homework', 'outline'] as const;

function node(id: string, pages = 1): WeightNode {
  return { id, pageSpan: { from: 1, to: pages } };
}

function exam(nodeId: string, overrides: Partial<ExamQuestion> = {}): ExamQuestion {
  return {
    id: `q-${nodeId}`,
    examId: 'exam',
    questionNo: '1',
    qtype: 'single',
    totalScore: 10,
    text: '',
    allocations: [{ nodeId, share: 1, confidence: 0.8 }],
    ...overrides,
  };
}

function scope(nodeId: string, emphasis: 'in' | 'key' = 'in'): ScopeSignal {
  return { id: `s-${nodeId}`, rawText: '', matches: [{ nodeId, emphasis, confidence: 1 }] };
}

function homework(nodeIds: string[], id = 'h'): HomeworkItem {
  return { id, text: '', nodeIds };
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

describe('ENGINE-07 四路权重融合', () => {
  it('仅大纲时按包含首尾页的页幅分配权重并给降级提示', () => {
    const result = fuseWeights({ nodes: [node('a', 2), node('b', 6)], referenceYear });
    expect(result.distributions.outline).toEqual({ a: 0.25, b: 0.75 });
    expect(result.weights.a?.value).toBeCloseTo(25, 12);
    expect(result.weights.b?.value).toBeCloseTo(75, 12);
    expect(result.reliabilities).toEqual({ scope: 0, exam: 0, homework: 0, outline: 0.3 });
    expect(result.lambdas).toEqual({ scope: 0, exam: 0, homework: 0, outline: 1 });
    expect(result.weights.a?.confidence).toBeCloseTo(0.09 / 2.6, 12);
    expect(result.weights.a?.shares).toEqual({ scope: 0, exam: 0, homework: 0, outline: 1 });
    expect(result.warnings).toContain('EXAM_UNAVAILABLE');
  });

  it('无真题且有范围和作业时 r_exam 和每个 exam share 都为零', () => {
    const result = fuseWeights({
      nodes: [node('a'), node('b')],
      scope: [scope('a')],
      scopeConfirmed: true,
      homework: [homework(['b'])],
      referenceYear,
    });
    expect(result.reliabilities.exam).toBe(0);
    expect(result.lambdas.exam).toBe(0);
    expect(Object.values(result.weights).every((weight) => weight.shares.exam === 0)).toBe(true);
    expect(result.warnings).toContain('EXAM_UNAVAILABLE');
    expect(
      Object.values(result.weights).reduce((sum, weight) => sum + weight.value, 0),
    ).toBeCloseTo(100, 12);
  });

  it('确认范围后，其他每路先按 0.1 折扣范围外分量，再各自归一化', () => {
    const result = fuseWeights({
      nodes: [node('inside'), node('outside', 9)],
      scope: [scope('inside')],
      scopeConfirmed: true,
      exams: [exam('inside', { totalScore: 1 }), exam('outside', { totalScore: 9 })],
      homework: [
        homework(['inside']),
        ...Array.from({ length: 9 }, (_, i) => homework(['outside'], `h${i}`)),
      ],
      referenceYear,
    });
    for (const signal of ['exam', 'homework', 'outline'] as const) {
      expect(result.distributions[signal].inside).toBeCloseTo(1 / 1.9, 12);
      expect(result.distributions[signal].outside).toBeCloseTo(0.9 / 1.9, 12);
    }
    const examReliability = (1 - Math.exp(-2 / 10)) * 0.8;
    const homeworkReliability = 0.6 * (1 - Math.exp(-10 / 15));
    const weightedReliability = 1 + 0.8 * examReliability + 0.5 * homeworkReliability + 0.3 * 0.3;
    const otherContribution =
      (0.8 * examReliability + 0.5 * homeworkReliability + 0.09) / weightedReliability;
    expect(result.weights.inside?.value).toBeCloseTo(
      100 * (1 / weightedReliability + otherContribution / 1.9),
      12,
    );
    expect(result.weights.outside?.value).toBeCloseTo((100 * otherContribution * 0.9) / 1.9, 12);
    expect(result.weights.inside?.confidence).toBeCloseTo(weightedReliability / 2.6, 12);
  });

  it('范围未确认时可靠度为零，同时保留其他信号原始比例', () => {
    const input = {
      nodes: [node('a'), node('b', 9)],
      exams: [exam('a', { totalScore: 1 }), exam('b', { totalScore: 9 })],
      homework: [homework(['a']), ...Array.from({ length: 9 }, (_, i) => homework(['b'], `h${i}`))],
      referenceYear,
    };
    const withoutScope = fuseWeights(input);
    const result = fuseWeights({ ...input, scope: [scope('a')], scopeConfirmed: false });
    expect(result.reliabilities.scope).toBe(0);
    expect(result.lambdas.scope).toBe(0);
    expect(result.weights).toEqual(withoutScope.weights);
    for (const signal of ['exam', 'homework', 'outline'] as const) {
      expect(result.distributions[signal]).toEqual({ a: 0.1, b: 0.9 });
    }
    expect(result.warnings).toContain('SCOPE_UNCONFIRMED');
  });

  it('重复范围匹配取最大重点值，忽略匹配数组中的顺序', () => {
    const result = fuseWeights({
      nodes: [node('a'), node('b')],
      scope: [scope('a', 'key'), scope('a'), scope('b'), scope('missing', 'key')],
      scopeConfirmed: true,
      referenceYear,
    });
    expect(result.distributions.scope.a).toBeCloseTo(2 / 3, 12);
    expect(result.distributions.scope.b).toBeCloseTo(1 / 3, 12);
    expect(Object.keys(result.distributions.scope)).toEqual(['a', 'b']);
  });

  it('真题按分值、share 和显式年份计算，缺年不衰减', () => {
    const result = fuseWeights({
      nodes: [node('a'), node('b')],
      exams: [
        exam('a', {
          totalScore: 20,
          year: 2024,
          allocations: [{ nodeId: 'a', share: 0.5, confidence: 0.6 }],
        }),
        exam('b', { totalScore: 10 }),
      ],
      referenceYear,
    });
    const oldScore = 10 * 0.85 ** 2;
    expect(result.distributions.exam.a).toBeCloseTo(oldScore / (oldScore + 10), 12);
    expect(result.distributions.exam.b).toBeCloseTo(10 / (oldScore + 10), 12);
    expect(result.reliabilities.exam).toBeCloseTo((1 - Math.exp(-2 / 10)) * 0.7, 12);
  });

  it('参考年份可回放，改变参考年份会改变缺年与有年题目的相对权重', () => {
    const input = { nodes: [node('a'), node('b')], exams: [exam('a', { year: 2025 }), exam('b')] };
    const current = fuseWeights({ ...input, referenceYear });
    const later = fuseWeights({ ...input, referenceYear: referenceYear + 1 });
    expect(current.distributions.exam.a).toBeCloseTo(0.85 / 1.85, 12);
    expect(later.distributions.exam.a).toBeCloseTo(0.85 ** 2 / (1 + 0.85 ** 2), 12);
    expect(fuseWeights({ ...input, referenceYear })).toEqual(current);
  });

  it('未知引用不进入真题有效数量、平均映射置信度或作业有效数量', () => {
    const input = {
      nodes: [node('a'), node('b')],
      exams: [exam('a', { allocations: [{ nodeId: 'a', share: 1, confidence: 0.5 }] })],
      homework: [homework(['a'])],
      referenceYear,
    };
    const baseline = fuseWeights(input);
    const result = fuseWeights({
      ...input,
      exams: [
        exam('a', {
          allocations: [
            { nodeId: 'a', share: 1, confidence: 0.5 },
            { nodeId: 'missing', share: 1, confidence: 1 },
          ],
        }),
        ...Array.from({ length: 20 }, () => exam('missing')),
      ],
      homework: [
        homework(['a', 'missing']),
        ...Array.from({ length: 20 }, () => homework(['missing'])),
      ],
    });
    expect(result.weights).toEqual(baseline.weights);
    expect(result.reliabilities).toEqual(baseline.reliabilities);
    expect(result.distributions).toEqual(baseline.distributions);
  });

  it('作业同题重复节点仅记一次，各道题分别计数', () => {
    const result = fuseWeights({
      nodes: [node('a'), node('b')],
      homework: [homework(['a', 'a', 'b']), homework(['b'], 'h2')],
      referenceYear,
    });
    expect(result.distributions.homework.a).toBeCloseTo(1 / 3, 12);
    expect(result.distributions.homework.b).toBeCloseTo(2 / 3, 12);
    expect(result.reliabilities.homework).toBeCloseTo(0.6 * (1 - Math.exp(-2 / 15)), 12);
  });

  it('空分布信号可靠度归零并重新计算 lambda', () => {
    const result = fuseWeights({
      nodes: [node('a'), node('b')],
      scope: [scope('missing')],
      scopeConfirmed: true,
      exams: [exam('a', { totalScore: 0 })],
      homework: [homework(['missing'])],
      referenceYear,
    });
    expect(result.reliabilities).toEqual({ scope: 0, exam: 0, homework: 0, outline: 0.3 });
    expect(result.lambdas).toEqual({ scope: 0, exam: 0, homework: 0, outline: 1 });
    expect(result.weights.a?.value).toBe(50);
    expect(result.weights.b?.value).toBe(50);
  });

  it('全无有效分布时非空图均分、零置信度和零贡献占比，并产生警告', () => {
    const result = fuseWeights({ nodes: [{ id: 'a' }, { id: 'b' }], referenceYear });
    expect(result.weights).toEqual({
      a: { value: 50, confidence: 0, shares: { scope: 0, exam: 0, homework: 0, outline: 0 } },
      b: { value: 50, confidence: 0, shares: { scope: 0, exam: 0, homework: 0, outline: 0 } },
    });
    expect(result.reliabilities).toEqual({ scope: 0, exam: 0, homework: 0, outline: 0 });
    expect(result.lambdas).toEqual({ scope: 0, exam: 0, homework: 0, outline: 0 });
    expect(result.warnings).toContain('UNIFORM_WEIGHTS_FALLBACK');
  });

  it('无有效可靠度的非空分布同样触发均分回退', () => {
    const result = fuseWeights({
      nodes: [{ id: 'a' }, { id: 'b' }],
      exams: [exam('a', { allocations: [{ nodeId: 'a', share: 1, confidence: 0 }] })],
      referenceYear,
    });
    expect(result.weights.a?.value).toBe(50);
    expect(result.weights.b?.value).toBe(50);
    expect(result.weights.a?.confidence).toBe(0);
    expect(result.warnings).toContain('UNIFORM_WEIGHTS_FALLBACK');
  });

  it('单节点零贡献时该节点的所有 shares 为零', () => {
    const result = fuseWeights({
      nodes: [{ id: 'a' }, { id: 'b' }],
      scope: [scope('a')],
      scopeConfirmed: true,
      referenceYear,
    });
    expect(result.weights.a?.value).toBe(100);
    expect(result.weights.b?.value).toBe(0);
    expect(result.weights.a?.shares.scope).toBe(1);
    expect(result.weights.b?.shares).toEqual({ scope: 0, exam: 0, homework: 0, outline: 0 });
    expect(result.weights.b?.confidence).toBeCloseTo(1 / 2.6, 12);
  });

  it('各节点 shares 等于该信号贡献除以该节点总贡献', () => {
    const result = fuseWeights({
      nodes: [node('a'), node('b', 3)],
      exams: [exam('a')],
      homework: [homework(['b'])],
      referenceYear,
    });
    for (const id of ['a', 'b']) {
      const total = signals.reduce(
        (sum, signal) => sum + result.lambdas[signal] * (result.distributions[signal][id] ?? 0),
        0,
      );
      const weight = result.weights[id];
      expect(weight?.value).toBeCloseTo(100 * total, 12);
      for (const signal of signals) {
        expect(weight?.shares[signal]).toBeCloseTo(
          (result.lambdas[signal] * (result.distributions[signal][id] ?? 0)) / total,
          12,
        );
      }
      expect(
        Object.values(weight?.shares ?? {}).reduce((sum, share) => sum + share, 0),
      ).toBeCloseTo(1, 12);
    }
  });

  it('空图安全返回空记录、零可靠度与零 lambda', () => {
    const result = fuseWeights({
      nodes: [],
      exams: [exam('missing')],
      scope: [scope('missing')],
      scopeConfirmed: true,
      homework: [homework(['missing'])],
      referenceYear,
    });
    expect(result.weights).toEqual({});
    for (const signal of signals) {
      expect(result.distributions[signal]).toEqual({});
      expect(result.reliabilities[signal]).toBe(0);
      expect(result.lambdas[signal]).toBe(0);
    }
    expect(JSON.stringify(result)).not.toMatch(/NaN|Infinity/);
  });

  it('节点 ID 可以使用对象原型属性名', () => {
    const result = fuseWeights({
      nodes: [node('__proto__'), node('constructor'), node('toString')],
      scope: [scope('__proto__')],
      scopeConfirmed: true,
      referenceYear,
    });
    expect(Object.keys(result.weights)).toEqual(['__proto__', 'constructor', 'toString']);
    expect(result.weights['__proto__']?.value).toBeGreaterThan(
      result.weights['constructor']?.value ?? 0,
    );
    expect(
      Object.values(result.weights).reduce((sum, weight) => sum + weight.value, 0),
    ).toBeCloseTo(100, 12);
  });

  it('不修改节点或嵌套信号输入，结果可重复', () => {
    const input = {
      nodes: [node('a'), node('b', 3)],
      exams: [exam('a')],
      scope: [scope('b')],
      scopeConfirmed: true,
      homework: [homework(['a', 'b'])],
      referenceYear,
    };
    const before = structuredClone(input);
    const first = fuseWeights(input);
    expect(input).toEqual(before);
    expect(fuseWeights(input)).toEqual(first);
  });

  it('固定 seed 的 200 组非空随机图权重和为 100，所有结果通过 Weight schema', () => {
    const random = mulberry32(0x7072026);
    let maximumDeviation = 0;
    for (let run = 0; run < 200; run++) {
      const nodes = Array.from({ length: 1 + Math.floor(random() * 120) }, (_, i) =>
        node(`n${i}`, 1 + Math.floor(random() * 20)),
      );
      const chooseNode = (): string => nodes[Math.floor(random() * nodes.length)]?.id ?? 'missing';
      const exams = Array.from({ length: Math.floor(random() * 30) }, (_, i) =>
        exam(chooseNode(), {
          id: `q${i}`,
          year: 2020 + Math.floor(random() * 7),
          totalScore: random() * 100,
          allocations: [{ nodeId: chooseNode(), share: random(), confidence: random() }],
        }),
      );
      const result = fuseWeights({
        nodes,
        exams,
        scope: Array.from({ length: Math.floor(random() * nodes.length) }, () =>
          scope(chooseNode(), random() > 0.5 ? 'key' : 'in'),
        ),
        scopeConfirmed: random() > 0.5,
        homework: Array.from({ length: Math.floor(random() * 30) }, (_, i) =>
          homework([chooseNode(), chooseNode()], `h${i}`),
        ),
        referenceYear,
      });
      const total = Object.values(result.weights).reduce((sum, weight) => sum + weight.value, 0);
      maximumDeviation = Math.max(maximumDeviation, Math.abs(total - 100));
      for (const weight of Object.values(result.weights))
        expect(WeightSchema.safeParse(weight).success).toBe(true);
      for (const signal of signals) {
        expect(result.reliabilities[signal]).toBeGreaterThanOrEqual(0);
        expect(result.reliabilities[signal]).toBeLessThanOrEqual(1);
        const distributionTotal = Object.values(result.distributions[signal]).reduce(
          (sum, value) => sum + value,
          0,
        );
        expect(distributionTotal === 0 || Math.abs(distributionTotal - 1) < 1e-12).toBe(true);
      }
    }
    console.log(
      `ENGINE-07 seed=0x7072026 random graphs=200 maximum weight-sum deviation=${maximumDeviation}`,
    );
    expect(maximumDeviation).toBeLessThan(0.01);
  });
});
