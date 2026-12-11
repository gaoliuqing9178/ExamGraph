import { describe, expect, it } from 'vitest';

import { selectNodes } from '../greedy.js';
import { packTasks } from '../pack.js';
import { classifyTiers, floorNodes, planSchedule, DEFER_NOTICE } from '../tiers.js';
import { edge, node, params, selectionInput } from './planning-fixtures.js';

function schedule(nodes = [node('a')], days = [90]) {
  return planSchedule({
    input: selectionInput(nodes),
    dailyBudget: days.map((minutes) => ({ minutes })),
    params,
  });
}

describe('ENGINE-04 tiers', () => {
  it('AC1 disjoint tiers cover every positive-gain unmastered node', () => {
    const result = schedule(
      Array.from({ length: 30 }, (_, i) => node(String(i), 30, 10)),
      [90],
    );
    const groups = [result.main, result.sprint, result.defer.map((d) => d.nodeId)];
    expect(new Set(groups.flat()).size).toBe(30);
    expect(groups.flat()).toHaveLength(30);
  });

  it('AC2 keeps exactly eight of thirty boundary nodes', () => {
    const result = schedule(
      Array.from({ length: 30 }, (_, i) => node(String(i), 30, 10)),
      [30],
    );
    expect(result.sprint).toHaveLength(8);
  });

  it('AC3 defer includes all three reasons, explain, and the fixed notice', () => {
    const input = selectionInput(
      [
        node('a', 200),
        { ...node('b'), weight: { ...node('b').weight, confidence: 0.1 } },
        node('c', 50),
        node('d', 200),
      ],
      [edge('a', 'd')],
      0,
    );
    const selection = selectNodes(input);
    const packing = packTasks({ input, selection, dailyBudget: [], params });
    const result = classifyTiers({ input, selection, packing });
    expect(result.sprint).toEqual([]);
    expect(new Set(result.defer.map((d) => d.reason))).toEqual(
      new Set(['long_chain', 'low_signal', 'low_ratio']),
    );
    expect(
      result.defer.every((d) => d.explain.risk === DEFER_NOTICE && d.explain.minutes > 0),
    ).toBe(true);
  });

  it('AC4 reserves a feasible floor closure before ordinary greedy picks', () => {
    const floor = { ...node('floor', 20, 1), difficulty: 2 as const };
    const input = selectionInput([floor, node('greedy', 30, 99)], [], 30);
    expect(floorNodes(input)).toEqual(['floor']);
    const result = planSchedule({ input, dailyBudget: [{ minutes: 30 }], params });
    expect(result.selection.selected).toContain('floor');
    expect(result.tasks.find((t) => t.nodeId === 'floor')?.floor).toBe(true);
    expect(result.warnings.some((w) => w.includes('60%'))).toBe(true);
  });

  it('AC4 never borrows for an infeasible floor closure and warns only above 60%', () => {
    const floor = { ...node('floor', 20, 1), difficulty: 2 as const };
    const impossible = selectionInput([floor, node('pre', 90)], [edge('pre', 'floor')]);
    expect(
      planSchedule({ input: impossible, dailyBudget: [{ minutes: 30 }], params }).selection
        .selected,
    ).not.toContain('floor');
    const exact = selectionInput([{ ...floor, minutes: 18 }]);
    expect(
      planSchedule({ input: exact, dailyBudget: [{ minutes: 30 }], params }).warnings.some((w) =>
        w.includes('60%'),
      ),
    ).toBe(false);
  });

  it('prioritizes selfcheck failures in sprint when no budget exists', () => {
    const input = selectionInput([node('a')]);
    const result = planSchedule({ input, dailyBudget: [], params, selfcheckFailed: ['a'] });
    expect(result.tasks).toEqual([]);
    expect(result.sprint).toEqual(['a']);
  });

  it('preserves a locked split core and schedules its practice exactly once', () => {
    const input = {
      ...selectionInput([node('a', 90), node('b', 30)], [], 120),
      forcedInclude: ['a'],
    };
    const first = planSchedule({ input, dailyBudget: [{ minutes: 40 }, { minutes: 90 }], params });
    const locked = first.tasks.filter((t) => t.nodeId === 'a' && t.kind === 'core');
    expect(locked).toHaveLength(1);
    const next = planSchedule({
      input,
      dailyBudget: [{ minutes: 40 }, { minutes: 90 }],
      params,
      lockedTasks: locked,
    });
    expect(next.tasks.filter((t) => t.nodeId === 'a')).toEqual(
      first.tasks.filter((t) => t.nodeId === 'a'),
    );
    expect(next.tasks.reduce((sum, t) => sum + t.minutes, 0)).toBe(120);
  });

  it('never places new hard successors before a locked prerequisite on a later day', () => {
    const input = selectionInput([node('a', 30), node('b', 30)], [edge('a', 'b')]);
    const first = planSchedule({ input, dailyBudget: [{ minutes: 60 }], params });
    const locked = first.tasks
      .filter((task) => task.nodeId === 'a')
      .map((task) => ({ ...task, day: 2 }));
    const result = planSchedule({
      input,
      dailyBudget: [{ minutes: 30 }, { minutes: 60 }],
      params,
      lockedTasks: locked,
    });
    expect(result.tasks.map(({ nodeId, day }) => ({ nodeId, day }))).toEqual([
      { nodeId: 'a', day: 2 },
      { nodeId: 'b', day: 2 },
    ]);
    expect(result.tasks[0]).toEqual(locked[0]);
  });

  it('marks an eligible forced node as floor and preserves Done', () => {
    const input = {
      ...selectionInput([{ ...node('f', 20), difficulty: 2 as const }, node('done')]),
      done: ['done'],
      forcedInclude: ['f'],
    };
    const result = planSchedule({ input, dailyBudget: [{ minutes: 30 }], params });
    expect(result.tasks[0]?.floor).toBe(true);
    expect(result.selection.selected).toContain('done');
  });

  it('I7 keeps started tasks byte-for-byte and subtracts their actual day', () => {
    const initial = schedule([node('a'), node('b')], [60]);
    const locked = initial.tasks.slice(0, 1);
    const input = selectionInput([node('a'), node('b')]);
    const result = planSchedule({
      input,
      dailyBudget: [{ minutes: 60 }],
      params,
      lockedTasks: locked,
    });
    expect(result.tasks.find((t) => t.id === locked[0]?.id)).toEqual(locked[0]);
    expect(result.tasks.reduce((sum, t) => sum + t.minutes, 0)).toBe(60);
    expect(new Set(result.tasks.map((t) => t.id)).size).toBe(result.tasks.length);
    const reduced = planSchedule({
      input,
      dailyBudget: [{ minutes: 20 }],
      params,
      lockedTasks: locked,
    });
    expect(reduced.tasks).toEqual(locked);
    expect(reduced.warnings.some((w) => w.includes('锁定'))).toBe(true);
  });
});
