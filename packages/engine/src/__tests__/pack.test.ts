import { describe, expect, it } from 'vitest';

import { selectNodes } from '../greedy.js';
import { packTasks } from '../pack.js';
import { deriveSessions } from '../session.js';
import { edge, node, params, selectionInput } from './planning-fixtures.js';

function pack(minutes: number[], days: number[], edges = [] as ReturnType<typeof edge>[]) {
  const input = selectionInput(
    minutes.map((m, i) => node(String(i), m)),
    edges,
    days.reduce((a, b) => a + b, 0),
  );
  return packTasks({
    input,
    selection: selectNodes(input),
    dailyBudget: days.map((m) => ({ minutes: m })),
    params,
  });
}

describe('ENGINE-03 packing', () => {
  it('AC1 constraints precede dependents, same layer follows rank', () => {
    const result = pack([30, 30, 30], [90], [edge('2', '0')]);
    const ids = result.tasks.map((t) => t.nodeId);
    expect(ids.indexOf('2')).toBeLessThan(ids.indexOf('0'));
    expect(new Set(ids).size).toBe(3);
  });

  it('same layer follows selection rank before node ID', () => {
    const input = selectionInput([node('a', 30, 1), node('z', 30, 99)], [], 60);
    const result = packTasks({
      input,
      selection: selectNodes(input),
      dailyBudget: [{ minutes: 60 }],
      params,
    });
    expect(result.tasks.map((task) => task.nodeId)).toEqual(['z', 'a']);
  });

  it('AC2 respects buffered daily capacity', () => {
    const input = selectionInput([node('a', 30), node('b', 30)], [], 60);
    const result = packTasks({
      input,
      selection: selectNodes(input),
      dailyBudget: [{ minutes: 60 }],
      params: { ...params, bufferRatio: 0.1 },
    });
    expect(result.capacities).toEqual([54]);
    expect(result.tasks.reduce((s, t) => s + t.minutes, 0)).toBeLessThanOrEqual(54);
  });

  it.each([[90], [40, 60]])('AC3 splits 90 minutes 40/60 on %j', (...args) => {
    const days = args as number[];
    const result = pack([90], days);
    expect(result.tasks.map(({ nodeId, kind, minutes }) => ({ nodeId, kind, minutes }))).toEqual([
      { nodeId: '0', kind: 'core', minutes: 36 },
      { nodeId: '0', kind: 'practice', minutes: 54 },
    ]);
    expect(result.tasks.reduce((s, t) => s + t.minutes, 0)).toBe(90);
  });

  it('rolls back both parts when practice cannot fit, blocks downstream, fills with independent node', () => {
    const result = pack([90, 20, 20], [50, 50, 30], [edge('0', '1')]);
    expect(result.main).toEqual(['2']);
    expect(new Set(result.overflow)).toEqual(new Set(['0', '1']));
    expect(result.tasks.map((t) => t.nodeId)).toEqual(['2']);
  });

  it('effective costs below minChunk and undersized split parts cannot create tiny tasks', () => {
    const result = pack([10, 61], [100]);
    expect(result.tasks.every((t) => t.minutes >= 15)).toBe(true);
    expect(result.overflow).toContain('0');
    const input = selectionInput([node('a', 30)], [], 30);
    const split = packTasks({
      input,
      selection: selectNodes(input),
      dailyBudget: [{ minutes: 30 }],
      params: { ...params, splitThreshold: 20 },
    });
    expect(split.tasks).toEqual([]);
    expect(split.overflow).toEqual(['a']);
  });

  it('zero capacity and all mastered are safe', () => {
    expect(pack([30], [0]).tasks).toEqual([]);
    const input = { ...selectionInput([node('a')]), nodeStates: { a: { p: 0.9 } } };
    expect(
      packTasks({ input, selection: selectNodes(input), dailyBudget: [{ minutes: 90 }], params })
        .tasks,
    ).toEqual([]);
  });
});

describe('ENGINE-03 sessions', () => {
  it('AC4 derives an exactly 45-minute three-core session without changing atomic tasks', () => {
    const { tasks } = pack([15, 15, 15], [45]);
    const before = JSON.stringify(tasks);
    const sessions = deriveSessions(tasks);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.taskIds).toEqual(tasks.map((t) => t.id));
    expect(sessions[0]?.minutes).toBe(45);
    expect(JSON.stringify(tasks)).toBe(before);
  });

  it('AC4 does not group <45 minutes, across days, or across a practice task', () => {
    const { tasks } = pack([15, 15, 15], [45]);
    expect(deriveSessions(tasks.map((t) => ({ ...t, minutes: 14 })))).toEqual([]);
    expect(deriveSessions(tasks.map((t, i) => ({ ...t, day: i === 2 ? 2 : 1 })))).toEqual([]);
    expect(
      deriveSessions(
        tasks.map((t, i) => ({ ...t, kind: i === 1 ? ('practice' as const) : t.kind })),
      ),
    ).toEqual([]);
  });
});
