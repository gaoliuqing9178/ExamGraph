/**
 * AGENT-07 S7 —— 权重融合与估时（§4.7、§5.4）。
 *
 * - 调用 ENGINE-07 纯函数 `fuseWeights` / `estimateDuration`，参考年份必须由调用方显式传入。
 * - 消费 S5 的 `confidenceAdjustments`（含合并组到主节点的映射），按节点汇总系数乘积后
 *   降低 `weight.confidence`，保证空页回退的降权在全链路落地。
 * - 无练习估时时按阅读时间回退并汇总告警；有题/有练习估时后再次调用同一入口即可重算。
 */
import type {
  ExamQuestion,
  HomeworkItem,
  KnowledgeNode,
  ScopeSignal,
  Weight,
} from '@examgraph/schema';
import { estimateDuration, fuseWeights } from '@examgraph/engine';
import type { DurationEstimate, EstimateDurationInput } from '@examgraph/engine';

import type { S5ConfidenceAdjustment, S5MergeGroup } from './s5-validate.js';

export type S7NodeInput = Pick<
  KnowledgeNode,
  | 'id'
  | 'chapterId'
  | 'title'
  | 'summary'
  | 'nodeType'
  | 'difficulty'
  | 'pageSpan'
  | 'evidence'
  | 'terms'
> & {
  weight?: Weight;
  minutes?: number;
};

export interface S7PracticeInput {
  practiceMinutesByNode?: Readonly<Record<string, number>>;
  practiceQuestions?: readonly { nodeId: string; qtype: string }[];
  minutesByQtype?: Readonly<Record<string, number>>;
}

export interface S7WeightsInput {
  nodes: readonly S7NodeInput[];
  exams?: readonly ExamQuestion[];
  scope?: readonly ScopeSignal[];
  homework?: readonly HomeworkItem[];
  scopeConfirmed?: boolean;
  referenceYear: number;
  confidenceAdjustments?: readonly Pick<S5ConfidenceAdjustment, 'nodeId' | 'factor'>[];
  mergeGroups?: readonly Pick<S5MergeGroup, 'primaryId' | 'mergedIds'>[];
  practice?: S7PracticeInput;
}

export interface S7AdjustmentApplied {
  nodeId: string;
  sourceNodeId: string;
  factor: number;
  confidenceBefore: number;
  confidenceAfter: number;
}

export interface S7WeightsResult {
  weights: Record<string, Weight>;
  minutes: Record<string, number>;
  durations: Record<string, DurationEstimate>;
  totalWeight: number;
  warnings: string[];
  adjustmentsApplied: S7AdjustmentApplied[];
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function resolveAdjustments(
  nodeIds: ReadonlySet<string>,
  adjustments: readonly Pick<S5ConfidenceAdjustment, 'nodeId' | 'factor'>[],
  mergeGroups: readonly Pick<S5MergeGroup, 'primaryId' | 'mergedIds'>[],
  warnings: string[],
): Map<string, { factor: number; sourceNodeId: string }> {
  const mergedToPrimary = new Map<string, string>();
  for (const group of mergeGroups) {
    for (const mergedId of group.mergedIds) mergedToPrimary.set(mergedId, group.primaryId);
  }
  const resolved = new Map<string, { factor: number; sourceNodeId: string }>();
  for (const adjustment of adjustments) {
    const factor = adjustment.factor;
    if (!Number.isFinite(factor) || factor < 0 || factor > 1) {
      warnings.push(
        `S7: 置信度调整系数无效（${adjustment.nodeId}=${String(factor)}），已忽略`,
      );
      continue;
    }
    let target = adjustment.nodeId;
    if (!nodeIds.has(target)) {
      const primary = mergedToPrimary.get(target);
      if (primary !== undefined && nodeIds.has(primary)) target = primary;
      else {
        warnings.push(`S7: 置信度调整引用了未知节点 ${adjustment.nodeId}，已忽略`);
        continue;
      }
    }
    const existing = resolved.get(target);
    if (existing === undefined) {
      resolved.set(target, {
        factor,
        sourceNodeId: target === adjustment.nodeId ? target : adjustment.nodeId,
      });
    } else {
      existing.factor *= factor;
    }
  }
  return resolved;
}

/**
 * 融合四路信号、应用 S5 降权并估算每个节点耗时。纯函数，不读取时钟、不修改入参。
 */
export function computeWeightsAndMinutes(input: S7WeightsInput): S7WeightsResult {
  const fused = fuseWeights({
    nodes: input.nodes.map((node) => ({ id: node.id, pageSpan: node.pageSpan })),
    exams: input.exams ?? [],
    scope: input.scope ?? [],
    homework: input.homework ?? [],
    scopeConfirmed: input.scopeConfirmed ?? false,
    referenceYear: input.referenceYear,
  });
  const warnings = [...fused.warnings];
  const uniqueNodes: S7NodeInput[] = [];
  const seen = new Set<string>();
  for (const node of input.nodes) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    uniqueNodes.push(node);
  }
  const ids = new Set(uniqueNodes.map((node) => node.id));
  const weights: Record<string, Weight> = {};
  for (const node of uniqueNodes) {
    const weight = fused.weights[node.id];
    weights[node.id] =
      weight === undefined
        ? {
            value: 0,
            confidence: 0,
            shares: { scope: 0, exam: 0, homework: 0, outline: 0 },
          }
        : {
            value: weight.value,
            confidence: weight.confidence,
            shares: { ...weight.shares },
          };
  }

  const adjustments = resolveAdjustments(
    ids,
    input.confidenceAdjustments ?? [],
    input.mergeGroups ?? [],
    warnings,
  );
  const adjustmentsApplied: S7AdjustmentApplied[] = [];
  for (const nodeId of [...adjustments.keys()].sort(compareStrings)) {
    const adjustment = adjustments.get(nodeId);
    const current = weights[nodeId];
    if (adjustment === undefined || current === undefined || adjustment.factor === 1) continue;
    const before = current.confidence;
    const after = clamp(before * adjustment.factor, 0, 1);
    weights[nodeId] = { ...current, confidence: after };
    adjustmentsApplied.push({
      nodeId,
      sourceNodeId: adjustment.sourceNodeId,
      factor: round6(adjustment.factor),
      confidenceBefore: before,
      confidenceAfter: after,
    });
  }

  const practice = input.practice;
  const minutes: Record<string, number> = {};
  const durations: Record<string, DurationEstimate> = {};
  let missingPractice = 0;
  for (const node of uniqueNodes) {
    const directTable = practice?.practiceMinutesByNode;
    const rawDirect =
      directTable !== undefined && Object.hasOwn(directTable, node.id)
        ? directTable[node.id]
        : undefined;
    const durationInput: EstimateDurationInput = {
      node: {
        id: node.id,
        nodeType: node.nodeType,
        difficulty: node.difficulty,
        pageSpan: node.pageSpan,
      },
      ...(typeof rawDirect === 'number' ? { practiceMinutes: rawDirect } : {}),
      ...(practice?.practiceQuestions === undefined
        ? {}
        : { questions: practice.practiceQuestions }),
      ...(practice?.minutesByQtype === undefined
        ? {}
        : { minutesByQtype: practice.minutesByQtype }),
    };
    const duration = estimateDuration(durationInput);
    durations[node.id] = duration;
    minutes[node.id] = duration.minutes;
    if (duration.warnings.includes('PRACTICE_ESTIMATE_UNAVAILABLE')) missingPractice += 1;
  }
  if (missingPractice > 0) {
    warnings.push(
      `S7: ${missingPractice} 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）`,
    );
  }
  const totalWeight = uniqueNodes.reduce(
    (sum, node) => sum + (weights[node.id]?.value ?? 0),
    0,
  );
  return {
    weights,
    minutes,
    durations,
    totalWeight,
    warnings,
    adjustmentsApplied,
  };
}
