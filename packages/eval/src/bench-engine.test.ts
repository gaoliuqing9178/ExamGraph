import { describe, expect, it } from 'vitest';

import {
  BENCH_BUDGET_RATIOS,
  BENCH_DENSITIES,
  BENCH_ITERATIONS,
  BENCH_SEED,
  BENCH_SIZES,
  benchmarkCase,
  checkEngineBenchmark,
  createBenchWorkload,
  summarizeTimings,
  type EngineBenchReport,
} from './bench-engine.js';

function report(): EngineBenchReport {
  return {
    version: 1,
    seed: BENCH_SEED,
    iterations: BENCH_ITERATIONS,
    cases: BENCH_SIZES.flatMap((size) =>
      BENCH_BUDGET_RATIOS.flatMap((budgetRatio) =>
        (Object.keys(BENCH_DENSITIES) as (keyof typeof BENCH_DENSITIES)[]).map((density) => ({
          size,
          budgetRatio,
          density,
          seed: BENCH_SEED,
          edgeCount: 1,
          taskCount: 1,
          judgmentCount: 1,
          inputDigest: 'a'.repeat(64),
          resultDigest: 'b'.repeat(64),
          schedule: { count: 100, p50: 1, p95: 2, p99: 3 },
          judgment: { count: 100, p50: 1, p95: 2, p99: 3 },
        })),
      ),
    ),
  };
}

describe('ENGINE-06 benchmark', () => {
  it('computes nearest-rank p50/p95/p99 from actual nonempty samples', () => {
    expect(summarizeTimings(Array.from({ length: 100 }, (_, i) => 100 - i))).toEqual({
      count: 100,
      p50: 50,
      p95: 95,
      p99: 99,
    });
    expect(() => summarizeTimings([])).toThrow();
    expect(() => summarizeTimings([Number.NaN])).toThrow();
    expect(() => summarizeTimings([-1])).toThrow();
  });

  it('AC3 repeats identical inputs and actual results three times', () => {
    const conditions = {
      size: 30,
      budgetRatio: 0.5,
      density: 'medium' as const,
    };
    const inputs = Array.from({ length: 3 }, () => createBenchWorkload(conditions));
    expect(new Set(inputs.map((input) => JSON.stringify(input))).size).toBe(1);
    const rows = inputs.map((input) => benchmarkCase(input, 2));
    expect(new Set(rows.map((row) => row.inputDigest)).size).toBe(1);
    expect(new Set(rows.map((row) => row.resultDigest)).size).toBe(1);
    expect(
      rows.every((row) => row.taskCount > 0 && row.judgmentCount > 0 && row.judgment.count === 2),
    ).toBe(true);
    expect(createBenchWorkload(conditions, BENCH_SEED + 1)).not.toEqual(inputs[0]);
  });

  it.each([
    ['schedule', 99.999, true],
    ['schedule', 100, false],
    ['schedule', 100.001, false],
    ['judgment', 199.999, true],
    ['judgment', 200, false],
    ['judgment', 200.001, false],
  ] as const)('AC4 checks %s at %d ms', (metric, ms, passes) => {
    const input = report();
    const row = input.cases.find((item) => item.size === 120)!;
    row[metric] = { count: 100, p50: 1, p95: ms, p99: ms + 1 };
    expect(checkEngineBenchmark(input).length === 0).toBe(passes);
  });

  it('requires all 27 unique conditions and actual measured samples', () => {
    expect(checkEngineBenchmark(report())).toEqual([]);
    const missing = report();
    missing.cases.pop();
    expect(checkEngineBenchmark(missing)).not.toEqual([]);
    const duplicate = report();
    duplicate.cases.push(duplicate.cases[0]!);
    expect(checkEngineBenchmark(duplicate)).not.toEqual([]);
    const skipped = report();
    skipped.cases[0]!.judgmentCount = 0;
    expect(checkEngineBenchmark(skipped)).not.toEqual([]);
    const nonfinite = report();
    nonfinite.cases[0]!.schedule.p95 = Number.NaN;
    expect(checkEngineBenchmark(nonfinite)).not.toEqual([]);
    const short = report();
    short.cases[0]!.judgment.count = 99;
    expect(checkEngineBenchmark(short)).not.toEqual([]);
    const invalid = report();
    invalid.cases[0]!.judgmentCount = Number.NaN;
    expect(checkEngineBenchmark(invalid)).not.toEqual([]);
  });
});
