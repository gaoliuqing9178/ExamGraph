/** WEB-14 三档清单与纳入预览辅助（纯函数）。 */
import type {
  CourseGraph,
  DeferReason,
  ExplainCard,
  Plan,
  PlanTask,
  SprintDefer,
} from '@examgraph/schema';

export type TierKey = 'main' | 'sprint' | 'defer';

export interface TierTab {
  key: TierKey;
  label: string;
}

export const TIER_TABS: readonly TierTab[] = [
  { key: 'main', label: '主线（含保底）' },
  { key: 'sprint', label: '最后冲刺' },
  { key: 'defer', label: '建议暂缓' },
];

export const DEFER_REASON_LABELS: Record<DeferReason, string> = {
  low_ratio: '提分性价比低',
  long_chain: '先修链较长',
  low_signal: '依据信号不足',
};

export interface TierItem {
  /** 列表内唯一键（主线沿用 task.id）。 */
  key: string;
  nodeId: string;
  title: string;
  summary: string;
  basis: string;
  confidence: number;
  confidenceText: string;
  risk: string;
  reason: DeferReason | null;
  reasonLabel: string | null;
  gain: number | null;
  minutes: number | null;
  floor: boolean;
  kind: PlanTask['kind'] | null;
}

export interface TierLists {
  main: TierItem[];
  sprint: TierItem[];
  defer: TierItem[];
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function formatSignals(shares: ExplainCard['signals']): string {
  return [
    `范围 ${formatPercent(shares.scope)}`,
    `真题 ${formatPercent(shares.exam)}`,
    `作业 ${formatPercent(shares.homework)}`,
    `大纲 ${formatPercent(shares.outline)}`,
  ].join(' · ');
}

function titleFor(graph: CourseGraph | null, nodeId: string): string {
  return graph?.nodes.find((node) => node.id === nodeId)?.title ?? nodeId;
}

function summaryFor(graph: CourseGraph | null, nodeId: string): string {
  const summary = graph?.nodes.find((node) => node.id === nodeId)?.summary ?? '';
  return summary.trim();
}

function confidenceFor(graph: CourseGraph | null, nodeId: string): number {
  return graph?.nodes.find((node) => node.id === nodeId)?.weight.confidence ?? 0;
}

function explainBasis(explain: ExplainCard): string {
  const parts = [formatSignals(explain.signals)];
  if (explain.prereqs.length > 0) {
    const prereqMinutes = explain.prereqs.reduce((sum, item) => sum + item.minutes, 0);
    parts.push(`前置 ${explain.prereqs.length} 项（${prereqMinutes} 分钟）`);
  }
  return parts.join('；');
}

function sprintItem(graph: CourseGraph | null, nodeId: string): TierItem {
  const confidence = confidenceFor(graph, nodeId);
  return {
    key: `sprint:${nodeId}`,
    nodeId,
    title: titleFor(graph, nodeId),
    summary: summaryFor(graph, nodeId),
    basis: summaryFor(graph, nodeId) || '按现有权重与掌握度估算',
    confidence,
    confidenceText: formatPercent(confidence),
    risk: '仅基于现有样本估算，如老师强调请一键纳入',
    reason: null,
    reasonLabel: null,
    gain: null,
    minutes: graph?.nodes.find((node) => node.id === nodeId)?.minutes ?? null,
    floor: false,
    kind: null,
  };
}

function deferItem(graph: CourseGraph | null, defer: SprintDefer): TierItem {
  const explain = defer.explain;
  return {
    key: `defer:${defer.nodeId}`,
    nodeId: defer.nodeId,
    title: titleFor(graph, defer.nodeId),
    summary: summaryFor(graph, defer.nodeId),
    basis: explainBasis(explain),
    confidence: explain.confidence,
    confidenceText: formatPercent(explain.confidence),
    risk: explain.risk?.trim() || '暂缓项，建议完成主线后再评估',
    reason: defer.reason,
    reasonLabel: DEFER_REASON_LABELS[defer.reason],
    gain: explain.gain,
    minutes: explain.minutes,
    floor: false,
    kind: null,
  };
}

function mainItem(graph: CourseGraph | null, task: PlanTask): TierItem {
  const explain = task.explain;
  return {
    key: task.id,
    nodeId: task.nodeId,
    title: titleFor(graph, task.nodeId),
    summary: summaryFor(graph, task.nodeId),
    basis: explainBasis(explain),
    confidence: explain.confidence,
    confidenceText: formatPercent(explain.confidence),
    risk: explain.risk?.trim() || `预计提分 ${task.gain}，耗时 ${task.minutes} 分钟`,
    reason: null,
    reasonLabel: null,
    gain: task.gain,
    minutes: task.minutes,
    floor: task.floor,
    kind: task.kind,
  };
}

export function buildTierLists(graph: CourseGraph | null, plan: Plan): TierLists {
  return {
    main: plan.tasks.map((task) => mainItem(graph, task)),
    sprint: plan.sprint.map((nodeId) => sprintItem(graph, nodeId)),
    defer: plan.defer.map((item) => deferItem(graph, item)),
  };
}

export interface DisplacedTask {
  taskId: string;
  nodeId: string;
  minutes: number;
  gain: number;
}

export interface InclusionSummary {
  nodeId: string;
  totalBefore: number;
  totalAfter: number;
  /** 计划总耗时净增量（after - before）。 */
  extraMinutes: number;
  addedMinutes: number;
  displaced: DisplacedTask[];
  displacedLoss: number;
  gapBefore: number;
  gapAfter: number;
  /** 预计分变化（after.after - before.after）。 */
  scoreDelta: number;
}

/** 对比纳入前后的两份 Plan，产出模态框与结果面板共用的一组数值。 */
export function summarizeInclusion(
  before: Plan,
  after: Plan,
  nodeId: string,
): InclusionSummary {
  const beforeIds = new Set(before.tasks.map((task) => task.id));
  const afterIds = new Set(after.tasks.map((task) => task.id));
  const totalBefore = before.tasks.reduce((sum, task) => sum + task.minutes, 0);
  const totalAfter = after.tasks.reduce((sum, task) => sum + task.minutes, 0);
  const addedMinutes = after.tasks
    .filter((task) => !beforeIds.has(task.id))
    .reduce((sum, task) => sum + task.minutes, 0);
  const displaced: DisplacedTask[] = before.tasks
    .filter((task) => !afterIds.has(task.id))
    .map((task) => ({
      taskId: task.id,
      nodeId: task.nodeId,
      minutes: task.minutes,
      gain: task.gain,
    }));
  const displacedLoss = displaced.reduce((sum, item) => sum + item.gain, 0);
  return {
    nodeId,
    totalBefore,
    totalAfter,
    extraMinutes: totalAfter - totalBefore,
    addedMinutes,
    displaced,
    displacedLoss,
    gapBefore: before.expected.target - before.expected.after,
    gapAfter: after.expected.target - after.expected.after,
    scoreDelta: after.expected.after - before.expected.after,
  };
}
