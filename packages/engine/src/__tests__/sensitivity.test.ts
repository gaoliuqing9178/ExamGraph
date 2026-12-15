import { describe, expect, it } from 'vitest';

import {
  SENSITIVITY_ITERATIONS,
  analyzeSensitivity,
  analyzeSensitivityAsync,
  classifySensitivity,
  mulberry32,
  sensitivitySeed,
} from '../index.js';
import type { SensitivityResult, SensitivityState } from '../index.js';
import { edge, node, selectionInput } from './planning-fixtures.js';

function fixture() {
  const nodes = [
    node('a', 10, 8),
    node('b', 20, 6),
    node('c', 15, 5),
    node('d', 25, 4),
    node('e', 12, 3),
  ];
  return selectionInput(nodes, [edge('a', 'b'), edge('c', 'd')], 25);
}

function soloInput() {
  return selectionInput([node('solo', 30, 10)], [], 0);
}

function frequencyCase(target: number): { budget: number; result: SensitivityResult } {
  const solo = soloInput();
  const selectedCountAt = (budget: number): number =>
    analyzeSensitivity({ ...solo, budgetRemaining: budget }).nodes[0]!.selectedCount;
  let lo = 24;
  let hi = 36;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (selectedCountAt(mid) >= target) hi = mid;
    else lo = mid;
  }
  return { budget: hi, result: analyzeSensitivity({ ...solo, budgetRemaining: hi }) };
}

describe('ENGINE-11 敏感性分析', () => {
  it('mulberry32 同种子序列一致、不同种子不同且落在 [0,1)', () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    const c = mulberry32(12346);
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    const seqC = Array.from({ length: 5 }, () => c());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const value of seqA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('AC1 同种子连跑 10 次输出完全一致（输出哈希唯一）且不修改入参', () => {
    const input = fixture();
    const snapshot = JSON.stringify(input);
    const results = Array.from({ length: 10 }, () =>
      JSON.stringify(analyzeSensitivity(input)),
    );
    expect(new Set(results).size).toBe(1);
    expect(JSON.stringify(input)).toBe(snapshot);

    const result = JSON.parse(results[0]!) as SensitivityResult;
    expect(result.iterations).toBe(SENSITIVITY_ITERATIONS);
    expect(result.nodes.map((entry) => entry.nodeId)).toEqual(
      [...result.nodes.map((entry) => entry.nodeId)].sort(),
    );
    expect(result.nodes.reduce((sum, entry) => sum + entry.selectedCount, 0)).toBeGreaterThan(0);
    expect(
      result.counts['稳健必学'] + result.counts['边界摇摆'] + result.counts['稳健暂缓'],
    ).toBe(result.nodes.length);
  });

  it('种子取（图 + 状态）哈希：状态变化改变种子，预算不改变抽样', () => {
    const base = fixture();
    const seed = sensitivitySeed(base);
    expect(sensitivitySeed({ ...base })).toBe(seed);
    expect(sensitivitySeed({ ...base, nodeStates: { a: { p: 0.9 } } })).not.toBe(seed);
    expect(sensitivitySeed({ ...base, done: ['a'] })).not.toBe(seed);
    expect(sensitivitySeed({ ...base, budgetRemaining: base.budgetRemaining + 50 })).toBe(seed);
  });

  it('AC3 三态阈值在 4/40、5/40、35/40、36/40 与端点处正确', () => {
    expect(classifySensitivity(4, 40)).toBe('稳健暂缓');
    expect(classifySensitivity(5, 40)).toBe('边界摇摆');
    expect(classifySensitivity(35, 40)).toBe('边界摇摆');
    expect(classifySensitivity(36, 40)).toBe('稳健必学');
    expect(classifySensitivity(0, 40)).toBe('稳健暂缓');
    expect(classifySensitivity(40, 40)).toBe('稳健必学');
    expect(() => classifySensitivity(-1, 40)).toThrow(RangeError);
    expect(() => classifySensitivity(41, 40)).toThrow(RangeError);
    expect(() => classifySensitivity(1, 0)).toThrow(RangeError);
  });

  it('AC3 合成输入实际选中 4/40、5/40、35/40、36/40 时分别落入对应三态', () => {
    const cases: Array<[number, SensitivityState]> = [
      [4, '稳健暂缓'],
      [5, '边界摇摆'],
      [35, '边界摇摆'],
      [36, '稳健必学'],
    ];
    for (const [target, state] of cases) {
      const { result } = frequencyCase(target);
      const entry = result.nodes[0]!;
      expect(entry.selectedCount).toBe(target);
      expect(entry.frequency).toBe(target / 40);
      expect(entry.state).toBe(state);
      expect(result.counts[state]).toBe(1);
    }
  });

  it('w 与 c 都按 U(0.8, 1.2) 独立扰动并参与选择', () => {
    const solo = soloInput();
    const atCost = analyzeSensitivity({ ...solo, budgetRemaining: 30 }).nodes[0]!;
    expect(atCost.selectedCount).toBeGreaterThan(10);
    expect(atCost.selectedCount).toBeLessThan(30);

    // 两个同成本节点争一个预算位（关闭 1-swap，只看贪心比值）；权重差 1.8 倍时
    // 低权重节点仍可凭权重/成本扰动入选（仅扰动 c 永远无法弥补 1.8 倍权重差）。
    const base = selectionInput([node('low0', 30, 10), node('high0', 30, 18)], [], 40);
    const tie = { ...base, params: { ...base.params, swapRounds: 0 } };
    const tieResult = analyzeSensitivity(tie);
    const low = tieResult.nodes.find((entry) => entry.nodeId === 'low0')!;
    const high = tieResult.nodes.find((entry) => entry.nodeId === 'high0')!;
    expect(low.selectedCount).toBeGreaterThan(0);
    expect(high.selectedCount).toBeGreaterThan(0);
    expect(low.selectedCount + high.selectedCount).toBe(40);
  });

  it('AC2 120 节点 40 次抽样总耗时 < 500 ms', () => {
    const nodes = Array.from({ length: 120 }, (_, index) =>
      node(`n${String(index).padStart(3, '0')}`, 10 + (index % 5) * 4, 1 + (index % 7)),
    );
    const edges = Array.from({ length: 40 }, (_, index) =>
      edge(`n${String(index).padStart(3, '0')}`, `n${String(index + 1).padStart(3, '0')}`),
    );
    const input = selectionInput(nodes, edges, 240);
    analyzeSensitivity(input);
    const started = performance.now();
    const result = analyzeSensitivity(input);
    const elapsedMs = performance.now() - started;
    expect(result.nodes).toHaveLength(120);
    expect(result.nodes.reduce((sum, entry) => sum + entry.selectedCount, 0)).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(500);
  }, 60_000);

  it('异步入口逐次让步、结果与同步一致且不阻塞其他任务', async () => {
    const input = fixture();
    const sync = analyzeSensitivity(input);
    let yields = 0;
    const asyncResult = await analyzeSensitivityAsync(input, {
      yield: async () => {
        yields += 1;
        await Promise.resolve();
      },
    });
    expect(asyncResult).toEqual(sync);
    expect(yields).toBe(SENSITIVITY_ITERATIONS);

    const events: string[] = [];
    setTimeout(() => events.push('timer'), 0);
    const defaultResult = await analyzeSensitivityAsync(input);
    events.push('done');
    expect(defaultResult).toEqual(sync);
    expect(events[0]).toBe('timer');
  });

  it('Done 节点按选中频率归为稳健必学且计数和覆盖全部节点', () => {
    const base = fixture();
    const result = analyzeSensitivity({ ...base, done: ['a'] });
    const done = result.nodes.find((entry) => entry.nodeId === 'a')!;
    expect(done.selectedCount).toBe(40);
    expect(done.frequency).toBe(1);
    expect(done.state).toBe('稳健必学');
    expect(
      result.counts['稳健必学'] + result.counts['边界摇摆'] + result.counts['稳健暂缓'],
    ).toBe(5);
  });
});
