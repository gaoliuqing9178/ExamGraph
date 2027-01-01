/**
 * ENGINE-09 —— 确定性判分（§5.11）。
 *
 * 判分只做字符串 / 数值比较，绝不调用任何模型；同一题同一答案恒得同一结果。
 */
import type { QuizItem } from '@examgraph/schema';
import { QuizItemValidatedSchema } from '@examgraph/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

import gradeSource from '../grade.ts?raw';
import {
  defaultNumericTolerance,
  grade,
  normalizeAnswer,
  withDefaultNumericTolerance,
} from '../grade.js';

function makeItem(overrides: Partial<QuizItem>): QuizItem {
  return {
    id: 'q1',
    courseId: 'c1',
    chapterId: 'ch1',
    nodeId: 'n1',
    qtype: 'single_choice',
    stem: '题干',
    options: [
      { key: 'A', text: '甲' },
      { key: 'B', text: '乙' },
      { key: 'C', text: '丙' },
      { key: 'D', text: '丁' },
    ],
    answerKey: 'B',
    explanation: '解析文本',
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    trustTier: 'human_verified',
    usage: 'inline',
    ...overrides,
  };
}

const single = makeItem({});
const trueFalse = makeItem({ qtype: 'true_false', answerKey: 'true' });
const trueFalseNo = makeItem({ qtype: 'true_false', answerKey: 'false' });
const numeric = makeItem({ qtype: 'numeric_fill', answerKey: '2.5', numericTolerance: 0.25 });

describe('ENGINE-09 归一化', () => {
  it('去空白、全角转半角、统一大小写与中文括号', () => {
    expect(normalizeAnswer('  Ａ ')).toBe('a');
    expect(normalizeAnswer('（１２．５）')).toBe('(12.5)');
    expect(normalizeAnswer('【x】')).toBe('[x]');
    expect(normalizeAnswer('〔Y〕')).toBe('(y)');
    expect(normalizeAnswer('T r\tU\u3000e')).toBe('true');
  });
});

describe('ENGINE-09 AC1 同一题同一答案 1000 次结果一致', () => {
  it.each([
    ['single_choice', single, 'b'],
    ['true_false', trueFalse, '对'],
    ['numeric_fill', numeric, '2.6'],
  ] as const)('%s', (_name, item, answer) => {
    const results = new Set<string>();
    for (let i = 0; i < 1000; i += 1) results.add(JSON.stringify(grade(item, answer)));
    expect(results.size).toBe(1);
  });
});

describe('ENGINE-09 AC2 规范化只消除书写差异，错误答案仍判错', () => {
  const cases: [string, QuizItem, string, boolean][] = [
    // 单选
    ['单选 正确原样', single, 'B', true],
    ['单选 小写', single, 'b', true],
    ['单选 全角', single, 'Ｂ', true],
    ['单选 前后空白', single, ' B\n', true],
    ['单选 错误选项', single, 'C', false],
    ['单选 错误选项全角', single, 'ｃ', false],
    ['单选 空串', single, '', false],
    ['单选 多选拼接', single, 'BC', false],
    ['单选 选项文本', single, '乙', false],
    // 判断
    ['判断 true', trueFalse, 'true', true],
    ['判断 TRUE 大写', trueFalse, 'TRUE', true],
    ['判断 全角 ｔｒｕｅ', trueFalse, 'ｔｒｕｅ', true],
    ['判断 别名 对', trueFalse, '对', true],
    ['判断 别名 √', trueFalse, '√', true],
    ['判断 false 判错', trueFalse, 'false', false],
    ['判断 别名 错 判错', trueFalse, '错', false],
    ['判断 空串', trueFalse, '', false],
    ['判断 非法词', trueFalse, 'maybe', false],
    ['判断 否定题 false', trueFalseNo, 'False', true],
    ['判断 否定题 ×', trueFalseNo, '×', true],
    ['判断 否定题 对 判错', trueFalseNo, '对', false],
    // 数值
    ['数值 精确', numeric, '2.5', true],
    ['数值 全角数字', numeric, '２．５', true],
    ['数值 带空白', numeric, ' 2 .5 ', true],
    ['数值 科学计数', numeric, '2.5E0', true],
    ['数值 容差内', numeric, '2.7', true],
    ['数值 容差外', numeric, '3', false],
    ['数值 符号错', numeric, '-2.5', false],
    ['数值 空串', numeric, '', false],
    ['数值 非数值', numeric, 'abc', false],
    ['数值 半截数字', numeric, '2.5abc', false],
    ['数值 无穷', numeric, 'Infinity', false],
    ['数值 十六进制不认', numeric, '0x2', false],
  ];

  it.each(cases)('%s', (_name, item, answer, expected) => {
    expect(grade(item, answer).correct).toBe(expected);
  });

  it('返回题目的解析文本', () => {
    expect(grade(single, 'C')).toEqual({ correct: false, explanation: '解析文本' });
    expect(grade(single, 'B')).toEqual({ correct: true, explanation: '解析文本' });
  });
});

describe('ENGINE-09 AC3 数值比较含等号与容差含义', () => {
  it('恰等于容差判对，再超 1e-9 判错（显式容差 0.25）', () => {
    expect(grade(numeric, '2.75').correct).toBe(true);
    expect(grade(numeric, '2.25').correct).toBe(true);
    expect(grade(numeric, String(2.75 + 1e-9)).correct).toBe(false);
    expect(grade(numeric, String(2.25 - 1e-9)).correct).toBe(false);
  });

  it('缺省容差：标准答案 0 → 0.01，−200 → 2', () => {
    expect(defaultNumericTolerance(0)).toBe(0.01);
    expect(defaultNumericTolerance(-200)).toBe(2);
    expect(defaultNumericTolerance(0.5)).toBe(0.01);
  });

  it('入库前补齐缺省容差，显式容差保持不变，补齐后通过强化校验', () => {
    const zero = withDefaultNumericTolerance(makeItem({ qtype: 'numeric_fill', answerKey: '0' }));
    const neg = withDefaultNumericTolerance(makeItem({ qtype: 'numeric_fill', answerKey: '-200' }));
    const explicit = withDefaultNumericTolerance(
      makeItem({ qtype: 'numeric_fill', answerKey: '-200', numericTolerance: 0.5 }),
    );
    expect(zero.numericTolerance).toBe(0.01);
    expect(neg.numericTolerance).toBe(2);
    expect(explicit.numericTolerance).toBe(0.5);
    for (const item of [zero, neg, explicit]) {
      expect(QuizItemValidatedSchema.safeParse(item).success).toBe(true);
    }
    // 非数值题原样返回
    expect(withDefaultNumericTolerance(single)).toEqual(single);
  });

  it('缺省容差边界：0 题 ±0.01 判对、再超 1e-9 判错；−200 题 ±2 判对', () => {
    const zero = makeItem({ qtype: 'numeric_fill', answerKey: '0' });
    expect(grade(zero, '0.01').correct).toBe(true);
    expect(grade(zero, '-0.01').correct).toBe(true);
    expect(grade(zero, String(0.01 + 1e-9)).correct).toBe(false);
    const neg = makeItem({ qtype: 'numeric_fill', answerKey: '-200' });
    expect(grade(neg, '-198').correct).toBe(true);
    expect(grade(neg, '-202').correct).toBe(true);
    expect(grade(neg, String(-198 + 1e-9)).correct).toBe(false);
  });

  it('标准答案不是有限十进制数时拒绝判分（数据错误不被静默判错）', () => {
    const overflow = makeItem({ qtype: 'numeric_fill', answerKey: '1e999', numericTolerance: 1 });
    expect(() => grade(overflow, '1e999')).toThrow(RangeError);
    const text = makeItem({ qtype: 'numeric_fill', answerKey: '约 3', numericTolerance: 1 });
    expect(() => grade(text, '3')).toThrow(RangeError);
  });

  it('显式非默认容差优先于缺省公式', () => {
    const tight = makeItem({ qtype: 'numeric_fill', answerKey: '-200', numericTolerance: 0.5 });
    expect(grade(tight, '-199.5').correct).toBe(true);
    expect(grade(tight, '-199').correct).toBe(false);
  });
});

describe('ENGINE-09 AC4 判分保持纯计算', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('三种题型判分期间网络入口调用数为 0', () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('判分不得联网')));
    vi.stubGlobal('fetch', fetchSpy);
    grade(single, 'B');
    grade(trueFalse, '错');
    grade(numeric, '2.4');
    expect(fetchSpy).toHaveBeenCalledTimes(0);
  });

  it('grade.ts 只有类型导入，没有运行时依赖', () => {
    const imports = [...gradeSource.matchAll(/^\s*import\s+(type\s+)?[^;]*?from\s+'([^']+)'/gm)];
    expect(imports.length).toBeGreaterThan(0);
    for (const match of imports) {
      expect(match[1], `运行时导入 ${match[2] ?? ''}`).toBe('type ');
    }
    expect(gradeSource).not.toMatch(/\bfetch\s*\(|\bimport\s*\(|XMLHttpRequest|WebSocket/);
  });
});
