import { describe, expect, it } from 'vitest';

import { runGoldSensitivity } from './engine11-sensitivity.js';

describe('ENGINE-11 主金标敏感性', () => {
  it('AC3 主金标 40 次抽样三态计数之和等于节点数并记录耗时', () => {
    const { expectedNodes, elapsedMs, result } = runGoldSensitivity();
    expect(result.iterations).toBe(40);
    expect(expectedNodes).toBe(50);
    expect(result.nodes).toHaveLength(expectedNodes);
    const sum =
      result.counts['稳健必学'] + result.counts['边界摇摆'] + result.counts['稳健暂缓'];
    expect(sum).toBe(expectedNodes);
    expect(result.nodes.reduce((total, entry) => total + entry.selectedCount, 0)).toBeGreaterThan(
      0,
    );
    expect(elapsedMs).toBeLessThan(500);
    console.log(
      `gold sensitivity counts=${JSON.stringify(result.counts)} elapsedMs=${elapsedMs.toFixed(2)}`,
    );
  });
});
