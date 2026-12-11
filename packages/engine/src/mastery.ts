/**
 * ENGINE-08 —— 掌握度更新规则（§4.8）。
 *
 * - 微测初始化：p = (c + 0.6) / (n + 2)，先验 Beta(0.6, 1.4)；存储未舍入值，显示才四舍五入；
 * - 未直接测到：p = 0.5 × 同章已测均值 + 0.5 × 0.30（本章无已测节点时均值取 0.30）；
 * - 硬先修上限：p_v ≤ min(直接硬先修 p) + 0.25，按拓扑序传递；source = manual 不受限；
 * - 完成：p ← max(p, p′)，source = completed，加入 done；
 * - 自检：通过 p ← max(p, 0.85)；未通过 p ← min(p, 0.50)，移出 done，并给出「没懂」与重排信号；
 * - 随堂：p ← clamp(0.7p + 0.3a, 0, 0.95)，不移出 done；
 * - heard：播放 ≥ 90% 只作推荐信号，p 不变（事件持久化见 D4）。
 *
 * 纯函数：不读时间（`at` 由调用方传入）、不修改入参，同输入同输出。
 */
import type { NodeStudyState } from '@examgraph/schema';

import { topologicalOrder, type EdgeEndpoints } from './cycle.js';

/** Beta 先验 Beta(0.6, 1.4) 的两个伪计数 */
const PRIOR_SUCCESS = 0.6;
const PRIOR_TOTAL = 2;
/** 未测节点插值中的全局基线 */
const UNTESTED_BASELINE = 0.3;
/** 硬先修上限的允许超出量 */
const HARD_PREREQ_SLACK = 0.25;
const SELFCHECK_PASS_FLOOR = 0.85;
const SELFCHECK_FAIL_CEIL = 0.5;
const INLINE_KEEP = 0.7;
const INLINE_WEIGHT = 0.3;
const INLINE_CEIL = 0.95;
/** 听讲播放比例达到该值记 heard */
export const HEARD_RATIO = 0.9;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function assertUnit(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} 必须在 [0,1] 内`);
  }
}

/** 微测后验均值 (c + 0.6) / (n + 2)，返回未舍入值 */
export function quizPosterior(correct: number, total: number): number {
  if (!Number.isInteger(correct) || !Number.isInteger(total) || correct < 0 || correct > total) {
    throw new RangeError('微测计数须满足 0 ≤ correct ≤ total 且均为整数');
  }
  return (correct + PRIOR_SUCCESS) / (total + PRIOR_TOTAL);
}

/** 仅用于界面显示：保留两位小数（1/1 的 1.6/3 显示为 0.53） */
export function displayMastery(p: number): number {
  return Math.round(p * 100) / 100;
}

/** 未测节点：0.5 × 同章已测均值 + 0.5 × 0.30；本章无已测节点时均值取 0.30 */
export function interpolateUntested(chapterTestedMean: number | undefined): number {
  const mean = chapterTestedMean ?? UNTESTED_BASELINE;
  assertUnit(mean, '同章已测均值');
  return 0.5 * mean + 0.5 * UNTESTED_BASELINE;
}

/**
 * 硬先修上限：按拓扑序处理，使用前置节点已受限后的 p，因此上限沿链传递。
 * `hardEdges` 由调用方给出（通常是有效图里 type = hard 的约束边）；缺状态的端点忽略。
 */
export function applyHardPrereqCap(
  nodeStates: Readonly<Record<string, NodeStudyState>>,
  hardEdges: readonly EdgeEndpoints[],
): Record<string, NodeStudyState> {
  const out: Record<string, NodeStudyState> = { ...nodeStates };
  const prereqs = new Map<string, string[]>();
  for (const edge of hardEdges) {
    const list = prereqs.get(edge.target);
    if (list === undefined) prereqs.set(edge.target, [edge.source]);
    else list.push(edge.source);
  }
  const topo = topologicalOrder(Object.keys(nodeStates), hardEdges);
  for (const id of [...topo.order, ...topo.remaining]) {
    const current = out[id];
    if (current === undefined || current.source === 'manual') continue;
    let minPrereq = Infinity;
    for (const pre of prereqs.get(id) ?? []) {
      const preState = out[pre];
      if (preState !== undefined) minPrereq = Math.min(minPrereq, preState.p);
    }
    if (minPrereq === Infinity) continue;
    const capped = Math.min(current.p, minPrereq + HARD_PREREQ_SLACK);
    if (capped < current.p) out[id] = { ...current, p: clamp(capped, 0, 1) };
  }
  return out;
}

export interface QuizInitInput {
  nodes: readonly { id: string; chapterId: string }[];
  /** 每个被测节点的作答计数；未出现的节点按同章插值 */
  results: Readonly<Record<string, { correct: number; total: number }>>;
  hardEdges: readonly EdgeEndpoints[];
  /** 写入 updatedAt 的时间戳，由调用方提供 */
  at: string;
}

/** 微测初始化：被测节点 source = quiz，未测节点 source = default，最后应用硬先修上限 */
export function initializeFromQuiz(input: QuizInitInput): Record<string, NodeStudyState> {
  const states: Record<string, NodeStudyState> = {};
  const chapterSums = new Map<string, { sum: number; count: number }>();
  for (const node of input.nodes) {
    const result = input.results[node.id];
    if (result === undefined || result.total === 0) continue;
    const p = quizPosterior(result.correct, result.total);
    states[node.id] = { p, source: 'quiz', updatedAt: input.at };
    const acc = chapterSums.get(node.chapterId) ?? { sum: 0, count: 0 };
    chapterSums.set(node.chapterId, { sum: acc.sum + p, count: acc.count + 1 });
  }
  for (const node of input.nodes) {
    if (states[node.id] !== undefined) continue;
    const acc = chapterSums.get(node.chapterId);
    const mean = acc === undefined ? undefined : acc.sum / acc.count;
    states[node.id] = { p: interpolateUntested(mean), source: 'default', updatedAt: input.at };
  }
  return applyHardPrereqCap(states, input.hardEdges);
}

export type MasteryEvent =
  | { kind: 'complete'; nodeId: string }
  | { kind: 'selfcheck'; nodeId: string; passed: boolean }
  | { kind: 'inline'; nodeId: string; accuracy: number }
  | { kind: 'heard'; nodeId: string; playedRatio: number };

export interface MasterySnapshot {
  nodeStates: Readonly<Record<string, NodeStudyState>>;
  done: readonly string[];
}

export interface MasterySignals {
  /** 需要触发重排（完成任务、自检失败） */
  replan: boolean;
  /** 自检失败：该节点标为「没懂」，参与下一次二次判定 */
  confused: boolean;
  /** 播放达到 90%：仅供学习方式推荐 */
  heard: boolean;
}

export interface MasteryUpdateResult {
  nodeStates: Record<string, NodeStudyState>;
  done: string[];
  signals: MasterySignals;
}

export interface MasteryContext {
  /** p′（PlanParams.pPost） */
  pPost: number;
  /** 写入 updatedAt 的时间戳，由调用方提供 */
  at: string;
}

export function isHeard(playedRatio: number): boolean {
  assertUnit(playedRatio, '播放比例');
  return playedRatio >= HEARD_RATIO;
}

/** 对单个节点应用一次学习反馈，返回新快照与信号；入参不被修改 */
export function applyMasteryEvent(
  snapshot: MasterySnapshot,
  event: MasteryEvent,
  context: MasteryContext,
): MasteryUpdateResult {
  assertUnit(context.pPost, 'pPost');
  const current = snapshot.nodeStates[event.nodeId];
  if (current === undefined) throw new RangeError(`节点 ${event.nodeId} 没有掌握度状态`);

  const nodeStates: Record<string, NodeStudyState> = { ...snapshot.nodeStates };
  let done = [...snapshot.done];
  const signals: MasterySignals = { replan: false, confused: false, heard: false };
  const write = (p: number, source: NodeStudyState['source'] = current.source): void => {
    nodeStates[event.nodeId] = { p: clamp(p, 0, 1), source, updatedAt: context.at };
  };

  switch (event.kind) {
    case 'complete':
      write(Math.max(current.p, context.pPost), 'completed');
      if (!done.includes(event.nodeId)) done.push(event.nodeId);
      signals.replan = true;
      break;
    case 'selfcheck':
      if (event.passed) {
        write(Math.max(current.p, SELFCHECK_PASS_FLOOR));
      } else {
        write(Math.min(current.p, SELFCHECK_FAIL_CEIL));
        done = done.filter((id) => id !== event.nodeId);
        signals.replan = true;
        signals.confused = true;
      }
      break;
    case 'inline':
      assertUnit(event.accuracy, '随堂答对率');
      write(clamp(INLINE_KEEP * current.p + INLINE_WEIGHT * event.accuracy, 0, INLINE_CEIL));
      break;
    case 'heard':
      signals.heard = isHeard(event.playedRatio);
      break;
  }
  return { nodeStates, done, signals };
}
