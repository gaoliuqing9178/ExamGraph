/**
 * ENGINE-11 —— 重排稳定性与敏感性分析（§4.6）。
 *
 * K = 40 次蒙特卡洛：PRNG 用 mulberry32，种子取（图 + 状态）哈希。
 * 每次对每个节点的 w（weight.value）与 c（minutes）独立乘 U(0.8, 1.2)，只跑选择
 * （selectNodes），不装箱。选中频率 f ≥ 0.9 为「稳健必学」，f ≤ 0.1 为「稳健暂缓」，
 * 其余「边界摇摆」。
 *
 * 种子不含预算：同一图 + 状态共享同一组随机扰动，预算变化时结果平滑变化。
 * 纯函数：不读时间、不修改入参；同一输入必得同一输出。
 * 异步入口在迭代间让步（可注入），避免阻塞主计划；让步调度不影响结果。
 */
import type { KnowledgeNode } from '@examgraph/schema';

import { compareId } from './closure.js';
import { selectNodes, type SelectInput } from './greedy.js';

export const SENSITIVITY_ITERATIONS = 40;
export const SENSITIVITY_FACTOR_MIN = 0.8;
export const SENSITIVITY_FACTOR_MAX = 1.2;
export const SENSITIVITY_MUST_RATIO = 0.9;
export const SENSITIVITY_DEFER_RATIO = 0.1;

export type SensitivityState = '稳健必学' | '边界摇摆' | '稳健暂缓';

export interface SensitivityNodeResult {
  nodeId: string;
  selectedCount: number;
  frequency: number;
  state: SensitivityState;
}

export interface SensitivityResult {
  iterations: number;
  /** （图 + 状态）哈希生成的 uint32 种子 */
  seed: number;
  nodes: SensitivityNodeResult[];
  counts: Record<SensitivityState, number>;
}

export interface SensitivityAsyncOptions {
  /** 迭代间让步；默认 setTimeout(0)。只影响调度，不影响结果。 */
  yield?: () => Promise<void>;
}

/** 标准 mulberry32，返回 [0, 1) 均匀分布 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function seedPayload(input: SelectInput): string {
  const nodeMap = new Map<string, KnowledgeNode>();
  for (const node of input.graph.nodes) if (!nodeMap.has(node.id)) nodeMap.set(node.id, node);
  const nodes = [...nodeMap.values()].sort((a, b) => compareId(a.id, b.id));
  const edges = [...input.graph.edges]
    .map((edge) => [
      edge.id,
      edge.source,
      edge.target,
      edge.type,
      String(edge.confidence),
      edge.constraint ? 1 : 0,
    ])
    .sort((a, b) => compareId(String(a[0] ?? ''), String(b[0] ?? '')));
  const states = Object.keys(input.nodeStates)
    .sort(compareId)
    .map((id) => [id, input.nodeStates[id]?.p]);
  const { params } = input;
  return JSON.stringify({
    graphHash: input.graph.hash,
    nodes: nodes.map((node) => [
      node.id,
      String(node.minutes),
      String(node.weight.value),
      String(node.weight.confidence),
      node.difficulty,
      node.nodeType,
    ]),
    edges,
    states,
    done: [...new Set(input.done)].sort(compareId),
    params: [
      params.target,
      String(params.pPost),
      String(params.pFloor),
      String(params.margin),
      params.softMode,
      String(params.softDiscount),
      String(params.stabilityBoost),
      params.swapRounds,
    ],
    forcedInclude: [...new Set(input.forcedInclude ?? [])],
    floorNodes: [...new Set(input.floorNodes ?? [])].sort(compareId),
    todayPrev: [...new Set(input.todayPrev ?? [])].sort(compareId),
  });
}

/** 种子取（图 + 状态）哈希；预算变化不改变抽样序列（共享随机数） */
export function sensitivitySeed(input: SelectInput): number {
  return fnv1a32(seedPayload(input));
}

/** 由选中次数判定三态；用整数比较避免 0.9/0.1 的浮点边界误差 */
export function classifySensitivity(
  selectedCount: number,
  iterations: number = SENSITIVITY_ITERATIONS,
): SensitivityState {
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new RangeError('iterations 必须是正整数');
  }
  if (!Number.isInteger(selectedCount) || selectedCount < 0 || selectedCount > iterations) {
    throw new RangeError('selectedCount 必须是 [0, iterations] 内的整数');
  }
  if (selectedCount * 10 >= iterations * 9) return '稳健必学';
  if (selectedCount * 10 <= iterations) return '稳健暂缓';
  return '边界摇摆';
}

interface IterationRunner {
  ids: string[];
  counts: Map<string, number>;
  run: () => void;
}

function createRunner(input: SelectInput, seed: number): IterationRunner {
  const nodeMap = new Map<string, KnowledgeNode>();
  for (const node of input.graph.nodes) if (!nodeMap.has(node.id)) nodeMap.set(node.id, node);
  const ids = [...nodeMap.keys()].sort(compareId);
  const counts = new Map(ids.map((id) => [id, 0]));
  const random = mulberry32(seed);
  const range = SENSITIVITY_FACTOR_MAX - SENSITIVITY_FACTOR_MIN;
  const factor = (): number => SENSITIVITY_FACTOR_MIN + range * random();

  const run = (): void => {
    const perturbed = new Map<string, KnowledgeNode>();
    for (const id of ids) {
      const node = nodeMap.get(id)!;
      const weightFactor = factor();
      const costFactor = factor();
      perturbed.set(id, {
        ...node,
        minutes: node.minutes * costFactor,
        weight: { ...node.weight, value: node.weight.value * weightFactor },
      });
    }
    const graph: SelectInput['graph'] = {
      ...input.graph,
      nodes: input.graph.nodes.map((node) => perturbed.get(node.id) ?? node),
    };
    const selection = selectNodes({ ...input, graph });
    for (const id of selection.selected) {
      const count = counts.get(id);
      if (count !== undefined) counts.set(id, count + 1);
    }
  };

  return { ids, counts, run };
}

function buildResult(
  runner: IterationRunner,
  iterations: number,
  seed: number,
): SensitivityResult {
  const counts: Record<SensitivityState, number> = {
    稳健必学: 0,
    边界摇摆: 0,
    稳健暂缓: 0,
  };
  const nodes = runner.ids.map((nodeId): SensitivityNodeResult => {
    const selectedCount = runner.counts.get(nodeId) ?? 0;
    const state = classifySensitivity(selectedCount, iterations);
    counts[state] += 1;
    return { nodeId, selectedCount, frequency: selectedCount / iterations, state };
  });
  return { iterations, seed, nodes, counts };
}

/** 同步敏感性分析（AC1/AC2/AC3 入口） */
export function analyzeSensitivity(input: SelectInput): SensitivityResult {
  const seed = sensitivitySeed(input);
  const runner = createRunner(input, seed);
  for (let i = 0; i < SENSITIVITY_ITERATIONS; i += 1) runner.run();
  return buildResult(runner, SENSITIVITY_ITERATIONS, seed);
}

const defaultYield = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** 异步敏感性分析：每次迭代后让步，不阻塞主计划 */
export async function analyzeSensitivityAsync(
  input: SelectInput,
  options: SensitivityAsyncOptions = {},
): Promise<SensitivityResult> {
  const seed = sensitivitySeed(input);
  const runner = createRunner(input, seed);
  const yieldTo = options.yield ?? defaultYield;
  for (let i = 0; i < SENSITIVITY_ITERATIONS; i += 1) {
    runner.run();
    await yieldTo();
  }
  return buildResult(runner, SENSITIVITY_ITERATIONS, seed);
}
