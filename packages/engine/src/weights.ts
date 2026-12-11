/** ENGINE-07，§4.7 四路信号融合。参考年份由调用方传入，计算不读取时钟。 */
import type { ExamQuestion, HomeworkItem, PageSpan, ScopeSignal, Weight } from '@examgraph/schema';

export type WeightSignal = 'scope' | 'exam' | 'homework' | 'outline';
export type SignalValues = Record<WeightSignal, number>;
export type SignalDistributions = Record<WeightSignal, Record<string, number>>;

/** 抽取中间态可以尚无页幅，此时该节点没有大纲贡献。 */
export interface WeightNode {
  id: string;
  pageSpan?: Pick<PageSpan, 'from' | 'to'>;
}

export interface FuseWeightsInput {
  nodes: readonly WeightNode[];
  exams?: readonly ExamQuestion[];
  scope?: readonly ScopeSignal[];
  homework?: readonly HomeworkItem[];
  scopeConfirmed?: boolean;
  referenceYear: number;
}

export interface FuseWeightsResult {
  weights: Record<string, Weight>;
  distributions: SignalDistributions;
  /** 空分布信号的有效可靠度为零。 */
  reliabilities: SignalValues;
  lambdas: SignalValues;
  warnings: string[];
}

const SIGNALS: readonly WeightSignal[] = ['scope', 'exam', 'homework', 'outline'];
const PRIORITIES: SignalValues = { scope: 1, exam: 0.8, homework: 0.5, outline: 0.3 };
const PRIORITY_TOTAL = 2.6;

function zeroSignals(): SignalValues {
  return { scope: 0, exam: 0, homework: 0, outline: 0 };
}

function emptyDistributions(ids: readonly string[]): SignalDistributions {
  const empty = (): Record<string, number> => Object.fromEntries(ids.map((id) => [id, 0]));
  return { scope: empty(), exam: empty(), homework: empty(), outline: empty() };
}

function normalize(distribution: Record<string, number>): boolean {
  const total = Object.values(distribution).reduce((sum, value) => sum + value, 0);
  if (total === 0) return false;
  for (const id of Object.keys(distribution)) distribution[id] = (distribution[id] ?? 0) / total;
  return true;
}

/**
 * 输入引用仅匹配 nodes 中的 ID。真题可靠度只统计产生正贡献的题目，
 * 平均置信度只取这些题目中对有效节点产生正贡献的 allocations。
 * 返回每路归一化分布、有效可靠度及融合系数，便于解释和回放。
 */
export function fuseWeights(input: FuseWeightsInput): FuseWeightsResult {
  if (!Number.isInteger(input.referenceYear)) {
    throw new RangeError('referenceYear 必须是显式提供的整数年份');
  }
  const ids = [...new Set(input.nodes.map((node) => node.id))];
  const validIds = new Set(ids);
  const distributions = emptyDistributions(ids);
  const reliabilities = zeroSignals();
  const lambdas = zeroSignals();
  const warnings: string[] = [];
  const weights: Record<string, Weight> = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        value: 100 / ids.length,
        confidence: 0,
        shares: zeroSignals(),
      },
    ]),
  );
  if (ids.length === 0) {
    return { weights, distributions, reliabilities, lambdas, warnings: ['EMPTY_GRAPH'] };
  }

  const scope = input.scope ?? [];
  const confirmedScope = input.scopeConfirmed === true && scope.length > 0;
  for (const signal of scope) {
    for (const match of signal.matches) {
      if (!validIds.has(match.nodeId)) continue;
      const value = match.emphasis === 'key' ? 2 : 1;
      distributions.scope[match.nodeId] = Math.max(distributions.scope[match.nodeId] ?? 0, value);
    }
  }

  let examCount = 0;
  let mappingConfidenceSum = 0;
  let mappingCount = 0;
  for (const question of input.exams ?? []) {
    const decay = question.year === undefined ? 1 : 0.85 ** (input.referenceYear - question.year);
    let mapped = false;
    for (const allocation of question.allocations) {
      if (!validIds.has(allocation.nodeId)) continue;
      const contribution = question.totalScore * allocation.share * decay;
      if (contribution <= 0) continue;
      distributions.exam[allocation.nodeId] =
        (distributions.exam[allocation.nodeId] ?? 0) + contribution;
      mappingConfidenceSum += allocation.confidence;
      mappingCount++;
      mapped = true;
    }
    if (mapped) examCount++;
  }

  let homeworkCount = 0;
  for (const item of input.homework ?? []) {
    const matchedIds = [...new Set(item.nodeIds)].filter((id) => validIds.has(id));
    if (matchedIds.length === 0) continue;
    homeworkCount++;
    for (const id of matchedIds) distributions.homework[id] = (distributions.homework[id] ?? 0) + 1;
  }

  for (const node of input.nodes) {
    const span = node.pageSpan;
    if (
      span === undefined ||
      !Number.isInteger(span.from) ||
      !Number.isInteger(span.to) ||
      span.from < 1 ||
      span.to < span.from
    )
      continue;
    // 总课件页数是各节点共同的分母，最终归一化后抵消。
    distributions.outline[node.id] = span.to - span.from + 1;
  }

  // 范围是否命中取自未归一化的范围信号，重点与普通范围都视为范围内。
  if (confirmedScope) {
    for (const signal of ['exam', 'homework', 'outline'] as const) {
      for (const id of ids) {
        if ((distributions.scope[id] ?? 0) === 0)
          distributions[signal][id] = (distributions[signal][id] ?? 0) * 0.1;
      }
    }
  }

  const rawReliabilities: SignalValues = {
    scope: confirmedScope ? 1 : 0,
    exam:
      mappingCount === 0
        ? 0
        : ((1 - Math.exp(-examCount / 10)) * mappingConfidenceSum) / mappingCount,
    homework: 0.6 * (1 - Math.exp(-homeworkCount / 15)),
    outline: 0.3,
  };
  for (const signal of SIGNALS) {
    if (normalize(distributions[signal])) reliabilities[signal] = rawReliabilities[signal];
  }
  if (scope.length > 0 && !input.scopeConfirmed) warnings.push('SCOPE_UNCONFIRMED');
  if (reliabilities.exam === 0) warnings.push('EXAM_UNAVAILABLE');
  if (reliabilities.homework === 0) warnings.push('HOMEWORK_UNAVAILABLE');
  if (reliabilities.outline === 0) warnings.push('OUTLINE_UNAVAILABLE');

  const reliabilityTotal = SIGNALS.reduce(
    (sum, signal) => sum + PRIORITIES[signal] * reliabilities[signal],
    0,
  );
  if (reliabilityTotal === 0) {
    warnings.push('UNIFORM_WEIGHTS_FALLBACK');
    return { weights, distributions, reliabilities, lambdas, warnings };
  }
  for (const signal of SIGNALS)
    lambdas[signal] = (PRIORITIES[signal] * reliabilities[signal]) / reliabilityTotal;
  const confidence = reliabilityTotal / PRIORITY_TOTAL;
  for (const id of ids) {
    const contributions = zeroSignals();
    for (const signal of SIGNALS)
      contributions[signal] = lambdas[signal] * (distributions[signal][id] ?? 0);
    const total = SIGNALS.reduce((sum, signal) => sum + contributions[signal], 0);
    const shares = zeroSignals();
    if (total > 0) {
      for (const signal of SIGNALS) shares[signal] = contributions[signal] / total;
    }
    weights[id] = { value: Math.min(100, 100 * total), confidence, shares };
  }
  return { weights, distributions, reliabilities, lambdas, warnings };
}
