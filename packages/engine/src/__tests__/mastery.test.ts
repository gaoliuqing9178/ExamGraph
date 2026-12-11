/**
 * ENGINE-08 —— 掌握度更新规则（§4.8）。
 */
import type { NodeStudyState } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  applyHardPrereqCap,
  applyMasteryEvent,
  displayMastery,
  initializeFromQuiz,
  interpolateUntested,
  isHeard,
  quizPosterior,
  type MasteryEvent,
  type MasterySnapshot,
} from '../mastery.js';

const AT = '2026-12-11T00:00:00Z';
const LATER = '2026-12-11T01:00:00Z';

function state(p: number, source: NodeStudyState['source'] = 'quiz'): NodeStudyState {
  return { p, source, updatedAt: AT };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('ENGINE-08 AC1 微测 Beta 先验，显示才四舍五入', () => {
  it('2/2、1/1、0/2 的未舍入值', () => {
    expect(Math.abs(quizPosterior(2, 2) - 0.65)).toBeLessThan(1e-9);
    expect(Math.abs(quizPosterior(1, 1) - 1.6 / 3)).toBeLessThan(1e-9);
    expect(Math.abs(quizPosterior(0, 2) - 0.15)).toBeLessThan(1e-9);
  });

  it('1/1 显示为 0.53，但存储值不被舍入', () => {
    const p = quizPosterior(1, 1);
    expect(displayMastery(p)).toBe(0.53);
    expect(displayMastery(0.656)).toBe(0.66);
    expect(p).not.toBe(0.53);
    const states = initializeFromQuiz({
      nodes: [{ id: 'a', chapterId: 'c1' }],
      results: { a: { correct: 1, total: 1 } },
      hardEdges: [],
      at: AT,
    });
    expect(states.a?.p).toBe(1.6 / 3);
    expect(states.a?.source).toBe('quiz');
  });

  it('非法作答计数被拒绝', () => {
    expect(() => quizPosterior(3, 2)).toThrow(RangeError);
    expect(() => quizPosterior(-1, 2)).toThrow(RangeError);
    expect(() => quizPosterior(0.5, 2)).toThrow(RangeError);
  });
});

describe('ENGINE-08 未测节点插值', () => {
  it('0.5 × 同章已测均值 + 0.5 × 0.30', () => {
    expect(interpolateUntested(0.65)).toBeCloseTo(0.475, 12);
    const states = initializeFromQuiz({
      nodes: [
        { id: 'a', chapterId: 'c1' },
        { id: 'b', chapterId: 'c1' },
        { id: 'u', chapterId: 'c1' },
        { id: 'v', chapterId: 'c2' },
      ],
      results: { a: { correct: 2, total: 2 }, b: { correct: 0, total: 2 } },
      hardEdges: [],
      at: AT,
    });
    // 同章已测均值 (0.65 + 0.15) / 2 = 0.4 → 0.5×0.4 + 0.15 = 0.35
    expect(states.u?.p).toBeCloseTo(0.35, 12);
    expect(states.u?.source).toBe('default');
    // 本章无已测节点时以 0.30 作为均值 → 0.30
    expect(states.v?.p).toBeCloseTo(0.3, 12);
  });
});

describe('ENGINE-08 AC2 硬先修上限且 manual 例外', () => {
  it('前置 0.2、后继 0.9 → 默认压到 0.45', () => {
    const out = applyHardPrereqCap({ pre: state(0.2), post: state(0.9) }, [
      { source: 'pre', target: 'post' },
    ]);
    expect(out.post?.p).toBeCloseTo(0.45, 12);
    expect(out.pre?.p).toBe(0.2);
  });

  it('manual 时保持 0.9', () => {
    const out = applyHardPrereqCap({ pre: state(0.2), post: state(0.9, 'manual') }, [
      { source: 'pre', target: 'post' },
    ]);
    expect(out.post?.p).toBe(0.9);
  });

  it('取所有直接硬先修的最小值，并沿拓扑序传递', () => {
    const out = applyHardPrereqCap(
      { a: state(0.1), b: state(0.6), c: state(0.9), d: state(0.95) },
      [
        { source: 'a', target: 'c' },
        { source: 'b', target: 'c' },
        { source: 'c', target: 'd' },
      ],
    );
    expect(out.c?.p).toBeCloseTo(0.35, 12);
    expect(out.d?.p).toBeCloseTo(0.6, 12);
  });

  it('微测初始化后应用上限，入参不被修改', () => {
    const input = {
      nodes: [
        { id: 'pre', chapterId: 'c1' },
        { id: 'post', chapterId: 'c1' },
      ],
      results: { pre: { correct: 0, total: 2 }, post: { correct: 2, total: 2 } },
      hardEdges: [{ source: 'pre', target: 'post' }],
      at: AT,
    };
    const frozen = JSON.stringify(input);
    const states = initializeFromQuiz(input);
    expect(states.post?.p).toBeCloseTo(0.4, 12);
    expect(JSON.stringify(input)).toBe(frozen);
  });
});

describe('ENGINE-08 四种更新路径', () => {
  const base: MasterySnapshot = {
    nodeStates: { a: state(0.4), b: state(0.9, 'completed') },
    done: ['b'],
  };

  it('完成：p ← max(p, p′)，source=completed，加入 done', () => {
    const out = applyMasteryEvent(base, { kind: 'complete', nodeId: 'a' }, { pPost: 0.85, at: LATER });
    expect(out.nodeStates.a).toEqual({ p: 0.85, source: 'completed', updatedAt: LATER });
    expect(out.done).toEqual(['b', 'a']);
    expect(out.signals.replan).toBe(true);
    const again = applyMasteryEvent(base, { kind: 'complete', nodeId: 'b' }, { pPost: 0.85, at: LATER });
    expect(again.nodeStates.b?.p).toBe(0.9);
    expect(again.done).toEqual(['b']);
  });

  it('自检通过：p ← max(p, 0.85)，done 不变', () => {
    const out = applyMasteryEvent(
      base,
      { kind: 'selfcheck', nodeId: 'a', passed: true },
      { pPost: 0.85, at: LATER },
    );
    expect(out.nodeStates.a?.p).toBe(0.85);
    expect(out.done).toEqual(['b']);
    expect(out.signals).toEqual({ replan: false, confused: false, heard: false });
  });

  it('AC3 自检失败：p ≤ 0.50，移出 done，产出没懂与重排信号', () => {
    const out = applyMasteryEvent(
      base,
      { kind: 'selfcheck', nodeId: 'b', passed: false },
      { pPost: 0.85, at: LATER },
    );
    expect(out.nodeStates.b?.p).toBe(0.5);
    expect(out.nodeStates.b?.updatedAt).toBe(LATER);
    expect(out.done).toEqual([]);
    expect(out.signals).toEqual({ replan: true, confused: true, heard: false });
    // p 本已低于 0.5 时保持原值
    const low = applyMasteryEvent(
      base,
      { kind: 'selfcheck', nodeId: 'a', passed: false },
      { pPost: 0.85, at: LATER },
    );
    expect(low.nodeStates.a?.p).toBe(0.4);
  });

  it('随堂练习：p ← clamp(0.7p + 0.3a, 0, 0.95)，不移出 done', () => {
    const out = applyMasteryEvent(
      base,
      { kind: 'inline', nodeId: 'a', accuracy: 0.5 },
      { pPost: 0.85, at: LATER },
    );
    expect(out.nodeStates.a?.p).toBeCloseTo(0.43, 12);
    const top = applyMasteryEvent(
      { nodeStates: { b: state(1, 'manual') }, done: ['b'] },
      { kind: 'inline', nodeId: 'b', accuracy: 1 },
      { pPost: 0.85, at: LATER },
    );
    expect(top.nodeStates.b?.p).toBe(0.95);
    expect(top.done).toEqual(['b']);
    expect(() =>
      applyMasteryEvent(base, { kind: 'inline', nodeId: 'a', accuracy: 1.2 }, { pPost: 0.85, at: LATER }),
    ).toThrow(RangeError);
  });

  it('heard：播放 ≥ 90% 只给推荐信号，p 与状态保持', () => {
    expect(isHeard(0.9)).toBe(true);
    expect(isHeard(0.899)).toBe(false);
    const out = applyMasteryEvent(
      base,
      { kind: 'heard', nodeId: 'a', playedRatio: 0.95 },
      { pPost: 0.85, at: LATER },
    );
    expect(out.nodeStates.a).toEqual(base.nodeStates.a);
    expect(out.done).toEqual(['b']);
    expect(out.signals).toEqual({ replan: false, confused: false, heard: true });
  });

  it('越界的旧数据在更新后被收回 [0,1]', () => {
    const out = applyMasteryEvent(
      { nodeStates: { a: state(1.3) }, done: [] },
      { kind: 'complete', nodeId: 'a' },
      { pPost: 0.85, at: LATER },
    );
    expect(out.nodeStates.a?.p).toBe(1);
  });

  it('未知节点被拒绝，入参快照不被修改', () => {
    const frozen = JSON.stringify(base);
    expect(() =>
      applyMasteryEvent(base, { kind: 'complete', nodeId: 'zzz' }, { pPost: 0.85, at: LATER }),
    ).toThrow(RangeError);
    applyMasteryEvent(base, { kind: 'selfcheck', nodeId: 'b', passed: false }, { pPost: 0.85, at: LATER });
    expect(JSON.stringify(base)).toBe(frozen);
  });
});

describe('ENGINE-08 AC4 随机 1000 次更新后 p 恒在 [0,1]', () => {
  it('越界数 0', () => {
    const rand = mulberry32(20261211);
    const ids = ['n0', 'n1', 'n2', 'n3', 'n4'];
    let snapshot: MasterySnapshot = {
      nodeStates: Object.fromEntries(ids.map((id) => [id, state(rand())])),
      done: [],
    };
    let outOfRange = 0;
    for (let i = 0; i < 1000; i += 1) {
      const nodeId = ids[Math.floor(rand() * ids.length)] ?? 'n0';
      const r = rand();
      const event: MasteryEvent =
        r < 0.25
          ? { kind: 'complete', nodeId }
          : r < 0.5
            ? { kind: 'selfcheck', nodeId, passed: rand() < 0.5 }
            : r < 0.75
              ? { kind: 'inline', nodeId, accuracy: rand() }
              : { kind: 'heard', nodeId, playedRatio: rand() };
      const result = applyMasteryEvent(snapshot, event, { pPost: rand(), at: LATER });
      snapshot = { nodeStates: result.nodeStates, done: result.done };
      for (const s of Object.values(snapshot.nodeStates)) {
        if (!(s.p >= 0 && s.p <= 1)) outOfRange += 1;
      }
    }
    expect(outOfRange).toBe(0);
  });
});
