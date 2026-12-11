import type { KnowledgeNode } from '@examgraph/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ScheduledTask } from '../pack.js';
import { planSchedule, type ScheduleInput } from '../tiers.js';

import {
  EDGE_DENSITIES,
  planningCaseArbitrary,
  scheduleCase,
  type PlanningCase,
} from './generators.js';
import { edge, node, params, selectionInput } from './planning-fixtures.js';

const SEED = 2026121105;
const RUNS = 500;
const EPSILON = 1e-7;
type Schedule = ReturnType<typeof planSchedule>;

function probability(request: ScheduleInput, id: string): number {
  return request.input.nodeStates[id]?.p ?? request.params.pFloor;
}

function unmastered(request: ScheduleInput, id: string): boolean {
  return !request.input.done.includes(id) && probability(request, id) < request.params.pPost;
}

function effectiveMinutes(request: ScheduleInput, item: KnowledgeNode): number {
  const { pPost, pFloor } = request.params;
  return (
    item.minutes *
    Math.min(1, Math.max(0, (pPost - probability(request, item.id)) / (pPost - pFloor)))
  );
}

/** Independent §4.3 predicate. Do not trust the implementation's constraintEdges as an oracle. */
function constraintEdges(request: ScheduleInput) {
  return request.input.graph.edges.filter(
    (item) =>
      (item.type === 'hard' || (item.type === 'soft' && request.params.softMode === 'promote')) &&
      (item.confidence >= 0.5 || item.confirmed),
  );
}

function closure(request: ScheduleInput, root: string): string[] {
  const included = new Set<string>();
  const pending = [root];
  const edges = constraintEdges(request);
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (included.has(id) || !unmastered(request, id)) continue;
    included.add(id);
    pending.push(...edges.filter((item) => item.target === id).map((item) => item.source));
  }
  return [...included].sort();
}

function expectedScore(request: ScheduleInput, main: readonly string[]): number {
  const selected = new Set([...request.input.done, ...main]);
  return request.input.graph.nodes.reduce((sum, item) => {
    const p = probability(request, item.id);
    return (
      sum + item.weight.value * (selected.has(item.id) ? Math.max(p, request.params.pPost) : p)
    );
  }, 0);
}

function capacities(request: ScheduleInput): number[] {
  return request.dailyBudget.map((day) =>
    Math.floor(day.minutes * (1 - request.params.bufferRatio)),
  );
}

function assertBudget(request: ScheduleInput, tasks: readonly ScheduledTask[]): void {
  const daily = capacities(request);
  const total = tasks.reduce((sum, task) => sum + task.minutes, 0);
  expect(total, 'I2 total net capacity').toBeLessThanOrEqual(
    daily.reduce((sum, minutes) => sum + minutes, 0) + EPSILON,
  );
  for (let index = 0; index < daily.length; index += 1) {
    const used = tasks
      .filter((task) => task.day === index + 1)
      .reduce((sum, task) => sum + task.minutes, 0);
    expect(used, `I2 day ${index + 1} capacity`).toBeLessThanOrEqual(daily[index]! + EPSILON);
  }
  for (const task of tasks) {
    expect(task.day).toBeGreaterThanOrEqual(1);
    expect(task.day).toBeLessThanOrEqual(daily.length);
    expect(task.minutes).toBeGreaterThanOrEqual(request.params.minChunk - EPSILON);
  }
}

function assertSchedule(request: ScheduleInput, result: Schedule): void {
  const selected = new Set(result.selection.selected);
  const main = new Set(result.main);
  for (const id of selected) {
    if (!unmastered(request, id)) continue;
    for (const prerequisite of closure(request, id))
      expect(selected.has(prerequisite), `I1 selection ${id} needs ${prerequisite}`).toBe(true);
  }
  for (const id of main) {
    for (const prerequisite of closure(request, id))
      expect(main.has(prerequisite), `I1 main ${id} needs ${prerequisite}`).toBe(true);
  }
  const selectionCost = request.input.graph.nodes
    .filter((item) => selected.has(item.id) && unmastered(request, item.id))
    .reduce((sum, item) => sum + effectiveMinutes(request, item), 0);
  expect(selectionCost, 'I2 selection consumes at most net capacity').toBeLessThanOrEqual(
    request.input.budgetRemaining + EPSILON,
  );
  expect(result.selection.budgetUsed).toBeCloseTo(selectionCost, 7);
  assertBudget(request, result.tasks);
  for (const id of main) {
    const item = request.input.graph.nodes.find((candidate) => candidate.id === id)!;
    const minutes = result.tasks
      .filter((task) => task.nodeId === id)
      .reduce((sum, task) => sum + task.minutes, 0);
    expect(minutes, `I2 actual cost of ${id}`).toBeCloseTo(effectiveMinutes(request, item), 7);
  }
  for (const item of constraintEdges(request)) {
    if (!main.has(item.target) || !unmastered(request, item.source)) continue;
    const sourceIndexes = result.tasks.flatMap((task, index) =>
      task.nodeId === item.source ? [index] : [],
    );
    const targetIndexes = result.tasks.flatMap((task, index) =>
      task.nodeId === item.target ? [index] : [],
    );
    expect(sourceIndexes.length, `I3 missing prerequisite ${item.source}`).toBeGreaterThan(0);
    expect(Math.max(...sourceIndexes), `I3 ${item.source} before ${item.target}`).toBeLessThan(
      Math.min(...targetIndexes),
    );
    expect(result.tasks[Math.max(...sourceIndexes)]!.day).toBeLessThanOrEqual(
      result.tasks[Math.min(...targetIndexes)]!.day,
    );
  }
  for (const item of request.input.graph.nodes) {
    if (!unmastered(request, item.id)) {
      expect(
        result.tasks.some((task) => task.nodeId === item.id),
        `I6 mastered/Done ${item.id}`,
      ).toBe(false);
    }
  }
  for (const id of request.input.done)
    expect(selected.has(id), `I6 Done ${id} retained`).toBe(true);
  const sprint = new Set(result.sprint);
  const deferred = new Set(result.defer.map((item) => item.nodeId));
  expect(main.size + sprint.size + deferred.size).toBe(
    new Set([...main, ...sprint, ...deferred]).size,
  );
  const candidates = request.input.graph.nodes
    .filter(
      (item) =>
        unmastered(request, item.id) &&
        item.weight.value * (request.params.pPost - probability(request, item.id)) > 0,
    )
    .map((item) => item.id);
  const positiveMain = [...main].filter((id) => candidates.includes(id));
  expect([...new Set([...positiveMain, ...sprint, ...deferred])].sort()).toEqual(candidates.sort());
  expect(result.sprint.length).toBeLessThanOrEqual(8);
  for (const item of result.defer) {
    expect(['long_chain', 'low_signal', 'low_ratio']).toContain(item.reason);
    expect(item.explain).toMatchObject({
      gain: expect.any(Number),
      minutes: expect.any(Number),
      prereqs: expect.any(Array),
      signals: expect.any(Object),
      confidence: expect.any(Number),
      risk: '仅基于现有样本估算，如老师口头强调请一键纳入',
    });
  }
  expect([...new Set(result.tasks.map((task) => task.nodeId))].sort()).toEqual([...main].sort());
  expect(result.expected.before).toBeCloseTo(expectedScore(request, []), 10);
  expect(result.expected.after).toBeCloseTo(expectedScore(request, result.main), 10);
}

function compareBudgets(lower: ScheduleInput, higher: ScheduleInput) {
  const low = planSchedule(lower);
  const high = planSchedule(higher);
  const before = expectedScore(lower, low.main);
  const after = expectedScore(higher, high.main);
  const lowCapacity = capacities(lower).reduce((sum, minutes) => sum + minutes, 0);
  const highCapacity = capacities(higher).reduce((sum, minutes) => sum + minutes, 0);
  const newlyFeasible = (lower.input.forcedInclude ?? []).flatMap((id) => {
    const ids = closure(lower, id);
    const cost = lower.input.graph.nodes
      .filter((item) => ids.includes(item.id))
      .reduce((sum, item) => sum + effectiveMinutes(lower, item), 0);
    return cost > lowCapacity + EPSILON && cost <= highCapacity + EPSILON
      ? [{ nodeId: id, closure: ids, cost }]
      : [];
  });
  const relativeDrop = before === 0 ? 0 : (before - after) / before;
  return {
    lowBudget: lower.dailyBudget,
    highBudget: higher.dailyBudget,
    before,
    after,
    relativeDrop,
    exceedsTolerance: before - after > before * 0.01 + EPSILON,
    exempt: newlyFeasible.length > 0,
    newlyFeasible,
    lowMain: low.main,
    highMain: high.main,
    lowSelection: low.selection.selected,
    highSelection: high.selection.selected,
    lowTasks: low.tasks.map(({ nodeId, day, minutes }) => ({ nodeId, day, minutes })),
    highTasks: high.tasks.map(({ nodeId, day, minutes }) => ({ nodeId, day, minutes })),
    lowOverflow: low.overflow,
    highOverflow: high.overflow,
  };
}

function increasedBudget(sample: PlanningCase, request: ScheduleInput): ScheduleInput {
  return {
    ...request,
    dailyBudget: request.dailyBudget.map((day, index) => ({
      minutes: day.minutes + sample.increases[index]!,
    })),
  };
}

function assertRun<T>(details: fc.RunDetails<T>): void {
  if (details.failed) {
    const report = `seed=${details.seed} path=${details.counterexamplePath} minimal counterexample=${fc.stringify(details.counterexample)}`;
    console.error(report);
    throw new Error(report, { cause: details.errorInstance });
  }
}

function assertReplan(request: ScheduleInput, initial: Schedule): void {
  const lockedTasks = structuredClone(initial.tasks.slice(0, 3));
  const replanning: ScheduleInput = {
    ...request,
    lockedTasks,
    dailyBudget: request.dailyBudget.map((day, index) => ({
      minutes: index % 2 === 0 ? Math.floor(day.minutes / 2) : day.minutes + 60,
    })),
  };
  const snapshot = structuredClone(replanning);
  const result = planSchedule(replanning);
  expect(replanning, 'I7 replan input untouched').toEqual(snapshot);
  for (const locked of lockedTasks)
    expect(
      result.tasks.filter((task) => task.id === locked.id),
      `I7 ${locked.id} exact lock`,
    ).toEqual([locked]);
  const lockedIds = new Set(lockedTasks.map((task) => task.id));
  for (const [index, capacity] of capacities(replanning).entries()) {
    const locks = lockedTasks
      .filter((task) => task.day === index + 1)
      .reduce((sum, task) => sum + task.minutes, 0);
    const fresh = result.tasks
      .filter((task) => task.day === index + 1 && !lockedIds.has(task.id))
      .reduce((sum, task) => sum + task.minutes, 0);
    expect(fresh, 'I7 locks consume their actual day').toBeLessThanOrEqual(
      Math.max(0, capacity - locks) + EPSILON,
    );
  }
  const totalCapacity = capacities(replanning).reduce((sum, minutes) => sum + minutes, 0);
  if (lockedTasks.reduce((sum, task) => sum + task.minutes, 0) >= totalCapacity) {
    expect(result.tasks.filter((task) => !lockedIds.has(task.id))).toEqual([]);
  }
}

describe('ENGINE-05 randomized planning invariants', () => {
  it('500 DAGs run real selection, packing and tiers with I1–I7, daily capacity and immutable inputs', () => {
    const coverage = {
      sparse: 0,
      medium: 0,
      dense: 0,
      discount: 0,
      promote: 0,
      nodesMin: 120,
      nodesMax: 0,
      locked: 0,
      prerequisiteOrderChecks: 0,
      dailyCapacityChecks: 0,
      hard: 0,
      soft: 0,
      related: 0,
      done: 0,
      forced: 0,
    };
    const monotonicity: ReturnType<typeof compareBudgets>[] = [];
    const details = fc.check(
      fc.property(planningCaseArbitrary, (sample) => {
        const request = scheduleCase(sample);
        coverage[sample.density] += 1;
        coverage[sample.softMode] += 1;
        coverage.nodesMin = Math.min(coverage.nodesMin, sample.vertices.length);
        coverage.nodesMax = Math.max(coverage.nodesMax, sample.vertices.length);
        for (const item of request.input.graph.edges) coverage[item.type] += 1;
        coverage.done += request.input.done.length;
        coverage.forced += request.input.forcedInclude?.length ?? 0;
        const snapshot = structuredClone(request);
        const result = planSchedule(request);
        assertSchedule(request, result);
        expect(planSchedule(request), 'I4 identical complete output').toEqual(result);
        expect(request, 'I4 no input mutation').toEqual(snapshot);
        assertReplan(request, result);
        if (result.tasks.length > 0) coverage.locked += 1;
        if (
          constraintEdges(request).some(
            (item) => result.main.includes(item.target) && unmastered(request, item.source),
          )
        ) {
          coverage.prerequisiteOrderChecks += 1;
        }
        coverage.dailyCapacityChecks += 1;
        const higher = increasedBudget(sample, request);
        const higherSnapshot = structuredClone(higher);
        const comparison = compareBudgets(request, higher);
        expect(request, 'I5 lower input untouched').toEqual(snapshot);
        expect(higher, 'I5 higher input untouched').toEqual(higherSnapshot);
        monotonicity.push(comparison);
      }),
      { seed: SEED, numRuns: RUNS },
    );
    console.info(
      '[ENGINE-05 structural]',
      JSON.stringify({ seed: SEED, runs: details.numRuns, coverage, densities: EDGE_DENSITIES }),
    );
    assertRun(details);
    expect(details.numRuns).toBe(RUNS);
    for (const count of [
      coverage.sparse,
      coverage.medium,
      coverage.dense,
      coverage.discount,
      coverage.promote,
    ])
      expect(count).toBeGreaterThan(0);
    expect(coverage.locked).toBeGreaterThanOrEqual(200);
    expect(coverage.prerequisiteOrderChecks).toBeGreaterThanOrEqual(200);
    expect(coverage.dailyCapacityChecks).toBe(RUNS);
    expect(coverage.nodesMin).toBe(5);
    expect(coverage.nodesMax).toBe(120);
    for (const count of [
      coverage.hard,
      coverage.soft,
      coverage.related,
      coverage.done,
      coverage.forced,
    ])
      expect(count).toBeGreaterThan(0);
    const violations = monotonicity.filter((item) => item.exceedsTolerance && !item.exempt);
    const exemptions = monotonicity.filter((item) => item.exempt);
    const exceeded = monotonicity.filter((item) => item.exceedsTolerance);
    const worstIndex = monotonicity.reduce(
      (worst, item, index) =>
        item.relativeDrop > monotonicity[worst]!.relativeDrop ? index : worst,
      0,
    );
    // D8: I5 is a recorded diagnostic. I1/I2/I3/I4/I6/I7 above remain strict assertions.
    console.info(
      '[ENGINE-05 I5 statistics]',
      JSON.stringify({
        seed: SEED,
        pairs: monotonicity.length,
        withinTolerance: RUNS - exceeded.length,
        overTolerance: exceeded.length,
        nonExemptViolations: violations.length,
        exemptions: exemptions.length,
        overToleranceExemptions: exceeded.filter((item) => item.exempt).length,
        maxRelativeDrop: monotonicity[worstIndex]!.relativeDrop,
        worstRun: worstIndex + 1,
        worstCase: monotonicity[worstIndex],
      }),
    );
    console.info(
      '[ENGINE-05 I5 deviations, zero-based run index]',
      JSON.stringify({
        seed: SEED,
        relativeDrops: monotonicity.map((item) => item.relativeDrop),
      }),
    );
    for (const [index, item] of monotonicity.entries()) {
      if (item.exempt || item.exceedsTolerance) {
        console.info(
          '[ENGINE-05 I5 case]',
          JSON.stringify({
            seed: SEED,
            runIndex: index,
            lowBudget: item.lowBudget,
            highBudget: item.highBudget,
            before: item.before,
            after: item.after,
            relativeDrop: item.relativeDrop,
            exceedsTolerance: item.exceedsTolerance,
            exempt: item.exempt,
            newlyFeasible: item.newlyFeasible,
          }),
        );
      }
    }
    expect(monotonicity).toHaveLength(RUNS);
  }, 180_000);

  it('AC2 deliberately injected I2 overflow shrinks and replays with seed, path and minimal counterexample', () => {
    const failure = fc.property(
      fc.integer({ min: 1, max: 1_000 }),
      fc.integer({ min: 1, max: 1_000 }),
      (budget, overflow) => {
        const request: ScheduleInput = {
          input: selectionInput([node('x')]),
          dailyBudget: [{ minutes: budget }],
          params,
        };
        const task: ScheduledTask = {
          id: 'injected',
          nodeId: 'x',
          day: 1,
          minutes: budget + overflow,
          kind: 'core',
          gain: 1,
          floor: false,
          explain: {
            gain: 1,
            minutes: budget + overflow,
            prereqs: [],
            signals: { scope: 0, exam: 0, homework: 0, outline: 1 },
            confidence: 1,
          },
        };
        // The independent capacity assertion must reject an intentionally broken result.
        assertBudget(request, [task]);
      },
    );
    const details = fc.check(failure, { seed: SEED, numRuns: 100 });
    expect(details.failed).toBe(true);
    if (!details.failed) throw new Error('Injected I2 violation was not detected');
    expect(details.numShrinks).toBeGreaterThan(0);
    expect(details.counterexample).toEqual([1, 1]);
    expect(details.errorInstance).toBeInstanceOf(Error);
    expect((details.errorInstance as Error).message).toContain('I2 total net capacity');
    if (details.counterexamplePath === null) throw new Error('Missing reproduction path');
    const replay = fc.check(failure, {
      seed: details.seed,
      path: details.counterexamplePath,
      numRuns: 1,
    });
    expect(replay.failed).toBe(true);
    expect(replay.counterexample).toEqual(details.counterexample);
    console.info(
      `[ENGINE-05 AC2] seed=${details.seed} path=${details.counterexamplePath} shrinks=${details.numShrinks} minimal counterexample=${fc.stringify(details.counterexample)}`,
    );
  });

  it('I5 positive decline within 1% uses the lower-budget expected score as denominator', () => {
    const request: ScheduleInput = {
      input: selectionInput([node('a', 50, 50), node('b', 60, 49.8), node('c', 30, 0.2)]),
      dailyBudget: [{ minutes: 50 }, { minutes: 30 }],
      params,
    };
    const comparison = compareBudgets(request, {
      ...request,
      dailyBudget: [{ minutes: 65 }, { minutes: 45 }],
    });
    expect(comparison.before).toBeCloseTo(50.14, 10);
    expect(comparison.after).toBeCloseTo(50, 10);
    expect(comparison.relativeDrop).toBeCloseTo(0.14 / 50.14, 10);
    expect(comparison.exceedsTolerance).toBe(false);
    expect(comparison.exempt).toBe(false);
    console.info('[ENGINE-05 I5 within tolerance]', JSON.stringify({ seed: SEED, ...comparison }));
  });

  it('I5 known non-exempt 57→50 decline is diagnosed and shrinks to a replayable three-node counterexample', () => {
    const request: ScheduleInput = {
      input: selectionInput([node('a', 50, 50), node('b', 60, 40), node('c', 30, 10)]),
      dailyBudget: [{ minutes: 50 }, { minutes: 30 }],
      params,
    };
    const comparison = compareBudgets(request, {
      ...request,
      dailyBudget: [{ minutes: 65 }, { minutes: 45 }],
    });
    expect(comparison.before).toBe(57);
    expect(comparison.after).toBe(50);
    expect(comparison.relativeDrop).toBeCloseTo(7 / 57, 12);
    expect(comparison.exceedsTolerance).toBe(true);
    expect(comparison.exempt).toBe(false);
    expect(comparison.newlyFeasible).toEqual([]);
    expect(comparison.lowTasks).toEqual([
      { nodeId: 'a', day: 1, minutes: 50 },
      { nodeId: 'c', day: 2, minutes: 30 },
    ]);
    expect(comparison.highTasks).toEqual([{ nodeId: 'a', day: 1, minutes: 50 }]);
    const property = fc.property(fc.integer({ min: 0, max: 14 }), (extra) => {
      const diagnostic = compareBudgets(request, {
        ...request,
        dailyBudget: [{ minutes: 65 + extra }, { minutes: 45 + extra }],
      });
      return !diagnostic.exceedsTolerance || diagnostic.exempt;
    });
    const details = fc.check(property, { seed: SEED, numRuns: 100 });
    expect(details.failed).toBe(true);
    expect(details.counterexample).toEqual([0]);
    if (details.counterexamplePath === null)
      throw new Error('Missing I5 diagnostic reproduction path');
    const replay = fc.check(property, {
      seed: details.seed,
      path: details.counterexamplePath,
      numRuns: 1,
    });
    expect(replay.failed).toBe(true);
    expect(replay.counterexample).toEqual(details.counterexample);
    console.warn(
      '[ENGINE-05 I5 known non-exempt violation]',
      JSON.stringify({
        seed: details.seed,
        path: details.counterexamplePath,
        shrinks: details.numShrinks,
        minimalCounterexample: {
          nodes: request.input.graph.nodes.map((item) => ({
            id: item.id,
            minutes: item.minutes,
            weight: item.weight.value,
            p: 0.15,
          })),
          edges: [],
          done: [],
          forcedInclude: [],
          params,
          ...comparison,
        },
      }),
    );
  });

  it('I5 known over-tolerance forced-closure exception remains visible with both scores and closure', () => {
    const input = selectionInput([node('forced', 100, 1), node('valuable', 90, 99)]);
    input.forcedInclude = ['forced'];
    const request: ScheduleInput = { input, dailyBudget: [{ minutes: 90 }], params };
    const comparison = compareBudgets(request, { ...request, dailyBudget: [{ minutes: 100 }] });
    expect(comparison.before).toBeCloseTo(84.3, 10);
    expect(comparison.after).toBeCloseTo(15.7, 10);
    expect(comparison.exceedsTolerance).toBe(true);
    expect(comparison.exempt).toBe(true);
    expect(comparison.newlyFeasible).toEqual([
      { nodeId: 'forced', closure: ['forced'], cost: 100 },
    ]);
    console.info('[ENGINE-05 I5 known forced exception]', JSON.stringify(comparison));
  });

  it('I1/I3 independently include promoted soft constraints and stop at mastered prerequisites', () => {
    const input = selectionInput(
      [node('a', 30, 10), node('b', 30, 20), node('c', 30, 70)],
      [{ ...edge('a', 'b'), type: 'soft' }, edge('b', 'c')],
    );
    const request: ScheduleInput = { input, dailyBudget: [{ minutes: 120 }], params };
    expect(closure(request, 'c')).toEqual(['b', 'c']);
    const promoted = { ...request, params: { ...params, softMode: 'promote' as const } };
    expect(closure(promoted, 'c')).toEqual(['a', 'b', 'c']);
    const mastered = { ...promoted, input: { ...input, nodeStates: { b: { p: 0.9 } } } };
    expect(closure(mastered, 'c')).toEqual(['c']);
  });
});
