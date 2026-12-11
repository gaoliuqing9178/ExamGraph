import { describe, expect, it } from 'vitest';

import { estimateDuration, estimateReadingMinutes, type DurationNode } from '../duration.js';

function node(overrides: Partial<DurationNode> = {}): DurationNode {
  return {
    id: 'a',
    nodeType: 'calculation',
    difficulty: 3,
    pageSpan: { from: 1, to: 10 },
    ...overrides,
  };
}

describe('ENGINE-07 读练总耗时', () => {
  it.each([
    ['concept', 17],
    ['calculation', 27],
    ['derivation', 32],
    ['comprehensive', 37],
  ] as const)('使用 %s 的基础阅读时间并包含页区间两个端点', (nodeType, expected) => {
    expect(estimateReadingMinutes(node({ nodeType, pageSpan: { from: 5, to: 5 } }))).toBe(expected);
  });

  it('无练习估时回退为阅读时间并产生警告', () => {
    const result = estimateDuration({ node: node() });
    expect(result.readingMinutes).toBe(45);
    expect(result.minutes).toBe(45);
    expect(result.practiceMinutes).toBeUndefined();
    expect(result.warnings).toContain('PRACTICE_ESTIMATE_UNAVAILABLE');
  });

  it('传入实际练习估时后按 0.6读+0.4练重算，保留小数', () => {
    const result = estimateDuration({ node: node(), practiceMinutes: 23.5 });
    expect(result.readingMinutes).toBe(45);
    expect(result.practiceMinutes).toBe(23.5);
    expect(result.minutes).toBeCloseTo(36.4, 12);
    expect(result.warnings).toEqual([]);
  });

  it('显式零分钟练习参与融合', () => {
    const result = estimateDuration({ node: node(), practiceMinutes: 0 });
    expect(result.minutes).toBe(27);
    expect(result.practiceMinutes).toBe(0);
    expect(result.warnings).toEqual([]);
  });

  it('按目标节点的题目和调用方题型分钟表汇总练习时长', () => {
    const result = estimateDuration({
      node: node(),
      questions: [
        { nodeId: 'a', qtype: 'single' },
        { nodeId: 'a', qtype: 'numeric' },
        { nodeId: 'a', qtype: 'single' },
        { nodeId: 'other', qtype: 'unknown' },
      ],
      minutesByQtype: { single: 2, numeric: 10 },
    });
    expect(result.practiceMinutes).toBe(14);
    expect(result.minutes).toBeCloseTo(32.6, 12);
    expect(result.warnings).toEqual([]);
  });

  it('直接练习分钟优先于题目估算', () => {
    const result = estimateDuration({
      node: node(),
      practiceMinutes: 20,
      questions: [{ nodeId: 'a', qtype: 'unconfigured' }],
    });
    expect(result.practiceMinutes).toBe(20);
    expect(result.minutes).toBe(35);
    expect(result.warnings).toEqual([]);
  });

  it('目标节点无题时回退阅读估时', () => {
    const result = estimateDuration({
      node: node(),
      questions: [{ nodeId: 'other', qtype: 'single' }],
      minutesByQtype: { single: 2 },
    });
    expect(result.minutes).toBe(45);
    expect(result.practiceMinutes).toBeUndefined();
    expect(result.warnings).toContain('PRACTICE_ESTIMATE_UNAVAILABLE');
  });

  it('缺题型分钟配置时回退阅读并告警，不使用部分题目时长', () => {
    const questions = [
      { nodeId: 'a', qtype: 'single' },
      { nodeId: 'a', qtype: 'numeric' },
    ];
    const missingType = estimateDuration({
      node: node(),
      questions,
      minutesByQtype: { single: 2 },
    });
    const missingTable = estimateDuration({ node: node(), questions });
    for (const result of [missingType, missingTable]) {
      expect(result.minutes).toBe(45);
      expect(result.practiceMinutes).toBeUndefined();
      expect(result.warnings).toContain('PRACTICE_ESTIMATE_UNAVAILABLE');
    }
  });

  it('题型可以使用对象原型属性名，但不能读取继承的配置', () => {
    const questions = [{ nodeId: 'a', qtype: 'constructor' }];
    expect(
      estimateDuration({ node: node(), questions, minutesByQtype: { constructor: 7 } })
        .practiceMinutes,
    ).toBe(7);
    expect(
      estimateDuration({ node: node(), questions, minutesByQtype: {} }).practiceMinutes,
    ).toBeUndefined();
  });

  it('读与总学习耗时都限制在 [15,90]，练习估时参与后才截断总时间', () => {
    const low = node({ nodeType: 'concept', difficulty: 1, pageSpan: { from: 1, to: 1 } });
    const high = node({ nodeType: 'comprehensive', difficulty: 5, pageSpan: { from: 1, to: 100 } });
    expect(estimateReadingMinutes(low)).toBe(15);
    expect(estimateReadingMinutes(high)).toBe(90);
    expect(estimateDuration({ node: low, practiceMinutes: 0 }).minutes).toBe(15);
    expect(estimateDuration({ node: high, practiceMinutes: 300 }).minutes).toBe(90);
    expect(estimateDuration({ node: low, practiceMinutes: 150 }).minutes).toBe(69);
    console.log('ENGINE-07 duration bounds=15,90; reading=15 practice=150 blended=69');
  });

  it('固定类型、页幅及练习估时，difficulty 1..5 的耗时单调不减', () => {
    const values = ([1, 2, 3, 4, 5] as const).map(
      (difficulty) =>
        estimateDuration({
          node: node({ difficulty }),
          practiceMinutes: 30,
        }).minutes,
    );
    expect(values).toEqual([33, 36, 39, 42, 45]);
    expect(values.every((value, i) => i === 0 || value >= (values[i - 1] ?? 0))).toBe(true);
    console.log(`ENGINE-07 difficulty=1..5 minutes=${values.join(',')}`);
  });

  it.each([-1, NaN, Infinity])('拒绝无效直接练习分钟 %s', (practiceMinutes) => {
    expect(() => estimateDuration({ node: node(), practiceMinutes })).toThrow(RangeError);
  });

  it.each([-1, NaN, Infinity])('拒绝无效题型分钟 %s', (minutes) => {
    expect(() =>
      estimateDuration({
        node: node(),
        questions: [{ nodeId: 'a', qtype: 'single' }],
        minutesByQtype: { single: minutes },
      }),
    ).toThrow(RangeError);
  });

  it('不修改节点、题目或题型分钟表，同输入同输出', () => {
    const input = {
      node: node(),
      questions: [{ nodeId: 'a', qtype: 'single' }],
      minutesByQtype: { single: 4 },
    };
    const before = structuredClone(input);
    const result = estimateDuration(input);
    expect(input).toEqual(before);
    expect(estimateDuration(input)).toEqual(result);
  });
});
