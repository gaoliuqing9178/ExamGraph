import { describe, expect, it } from 'vitest';

import { UserStudyStateSchema } from '@examgraph/schema';

import { StatePatchSchema, defaultState, mergeState } from './state.js';

describe('UserStudyState 增量合并（D4 裁决：examDate / scopeText）', () => {
  it('写入 examDate 与 scopeText 并在后续补丁中保留', () => {
    const initial = defaultState('c_1');
    const patch = StatePatchSchema.parse({
      target: 90,
      examDate: '2026-12-20',
      scopeText: '第 1–4 章全部；重点：CIDR 子网划分',
    });
    const first = mergeState(initial, patch);

    expect(first.target).toBe(90);
    expect(first.examDate).toBe('2026-12-20');
    expect(first.scopeText).toBe('第 1–4 章全部；重点：CIDR 子网划分');

    const second = mergeState(first, StatePatchSchema.parse({ target: 60 }));
    expect(second.examDate).toBe('2026-12-20');
    expect(second.scopeText).toBe('第 1–4 章全部；重点：CIDR 子网划分');
    expect(UserStudyStateSchema.parse(second)).toEqual(second);
  });

  it('更新 examDate / scopeText 覆盖旧值', () => {
    const first = mergeState(defaultState('c_1'), StatePatchSchema.parse({
      examDate: '2026-12-20',
      scopeText: '旧范围',
    }));
    const second = mergeState(first, StatePatchSchema.parse({
      examDate: '2026-12-22',
      scopeText: '新范围',
    }));
    expect(second.examDate).toBe('2026-12-22');
    expect(second.scopeText).toBe('新范围');
  });

  it('null 可清除 examDate / scopeText，省略则保留', () => {
    const first = mergeState(defaultState('c_1'), StatePatchSchema.parse({
      examDate: '2026-12-20',
      scopeText: '范围',
    }));
    const cleared = mergeState(first, StatePatchSchema.parse({ examDate: null }));
    expect(cleared).not.toHaveProperty('examDate');
    expect(cleared.scopeText).toBe('范围');

    const clearedAll = mergeState(cleared, StatePatchSchema.parse({ scopeText: null }));
    expect(clearedAll).not.toHaveProperty('scopeText');
    expect(UserStudyStateSchema.parse(clearedAll)).toEqual(clearedAll);
  });

  it('非法 examDate 在补丁校验阶段被拒绝', () => {
    expect(StatePatchSchema.safeParse({ examDate: '2026/12/20' }).success).toBe(false);
    expect(StatePatchSchema.safeParse({ examDate: '2026-02-30' }).success).toBe(false);
    expect(StatePatchSchema.safeParse({ scopeText: 123 }).success).toBe(false);
  });

  it('默认状态不含可选字段，旧字段语义保持不变', () => {
    const state = defaultState('c_1');
    expect(state).not.toHaveProperty('examDate');
    expect(state).not.toHaveProperty('scopeText');
    expect(state.schemaVersion).toBe(2);
    expect(state.target).toBe(80);
  });
});
