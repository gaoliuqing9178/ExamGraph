/** ENGINE-06 — deterministic workloads and measured production engine entry points. */
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import {
  buildEffectiveGraph,
  designPlan,
  planSchedule,
  type ScheduleInput,
} from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserStudyState } from '@examgraph/schema';
import { PLAN_PARAM_DEFAULTS } from '../../schema/src/user.js';

export const BENCH_SIZES = [30, 60, 120] as const;
export const BENCH_BUDGET_RATIOS = [0.25, 0.5, 0.75] as const;
export const BENCH_DENSITIES = {
  sparse: 0.03,
  medium: 0.15,
  dense: 0.45,
} as const;
export const BENCH_SEED = 20261212;
export const BENCH_ITERATIONS = 100;

type Density = keyof typeof BENCH_DENSITIES;

export interface BenchCondition {
  size: number;
  budgetRatio: number;
  density: Density;
}

export interface BenchWorkload {
  condition: BenchCondition;
  seed: number;
  schedule: ScheduleInput;
  state: Pick<UserStudyState, 'nodeStates' | 'done' | 'edits'>;
}

export interface TimingSummary {
  count: number;
  p50: number;
  p95: number;
  p99: number;
}

export interface EngineBenchRow extends BenchCondition {
  seed: number;
  edgeCount: number;
  taskCount: number;
  judgmentCount: number;
  inputDigest: string;
  resultDigest: string;
  schedule: TimingSummary;
  judgment: TimingSummary;
}

export interface EngineBenchReport {
  version: 1;
  seed: number;
  iterations: number;
  cases: EngineBenchRow[];
}

function randomGenerator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function createBenchWorkload(condition: BenchCondition, seed = BENCH_SEED): BenchWorkload {
  const random = randomGenerator(seed);
  const nodeTypes = ['concept', 'calculation', 'derivation', 'comprehensive'] as const;
  const nodes: KnowledgeNode[] = Array.from({ length: condition.size }, (_, index) => ({
    id: `n${String(index).padStart(3, '0')}`,
    chapterId: 'chapter',
    title: `Knowledge ${index}`,
    summary: 'Deterministic benchmark node',
    nodeType: nodeTypes[index % nodeTypes.length]!,
    difficulty: (1 + Math.floor(random() * 5)) as KnowledgeNode['difficulty'],
    minutes: 30 + Math.floor(random() * 61),
    pageSpan: { docId: 'doc', from: index + 1, to: index + 1 },
    evidence: [{ docId: 'doc', page: index + 1, blocks: ['b'] }],
    terms: [],
    weight: {
      value: 100 / condition.size,
      confidence: 0.8,
      shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
    },
  }));
  const edges: KnowledgeEdge[] = [];
  for (let target = 1; target < nodes.length; target += 1) {
    for (let source = 0; source < target; source += 1) {
      if (random() >= BENCH_DENSITIES[condition.density]) continue;
      edges.push({
        id: `e${source}-${target}`,
        source: nodes[source]!.id,
        target: nodes[target]!.id,
        type: random() < 0.7 ? 'hard' : 'soft',
        confidence: 0.9,
        why: 'Benchmark prerequisite',
        evidence: [],
        origin: 'rule',
      });
    }
  }
  const graph: CourseGraph = {
    schemaVersion: 2,
    courseId: 'benchmark',
    name: 'Engine benchmark',
    license: '',
    docs: [],
    chapters: [{ id: 'chapter', title: 'Benchmark', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    },
  };
  const state: BenchWorkload['state'] = {
    nodeStates: Object.fromEntries(
      nodes.map((node) => [
        node.id,
        {
          p: 0.15 + random() * 0.1,
          source: 'default' as const,
          updatedAt: 'benchmark',
        },
      ]),
    ),
    done: [],
    edits: {
      edges: {},
      addedEdges: [],
      nodes: {},
      forcedInclude: [],
      diagramOverride: {},
    },
  };
  const params = { ...PLAN_PARAM_DEFAULTS };
  const effective = buildEffectiveGraph(graph, state.edits, {
    softMode: params.softMode,
  });
  const totalCost = nodes.reduce(
    (sum, node) =>
      sum +
      node.minutes *
        ((params.pPost - state.nodeStates[node.id]!.p) / (params.pPost - params.pFloor)),
    0,
  );
  const dailyMinutes = Math.ceil((totalCost * condition.budgetRatio) / (1 - params.bufferRatio));
  const dailyBudget = [{ minutes: dailyMinutes }];
  return {
    condition: { ...condition },
    seed,
    state,
    schedule: {
      input: {
        graph: effective,
        nodeStates: state.nodeStates,
        done: state.done,
        params,
        budgetRemaining: Math.floor(dailyMinutes * (1 - params.bufferRatio)),
      },
      dailyBudget,
      params,
    },
  };
}

export function summarizeTimings(samples: readonly number[]): TimingSummary {
  if (samples.length === 0 || samples.some((ms) => !Number.isFinite(ms) || ms < 0))
    throw new Error('Timing samples must be nonempty, finite, and nonnegative');
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number): number => sorted[Math.ceil(sorted.length * fraction) - 1]!;
  return {
    count: sorted.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
  };
}

export function benchmarkCase(
  workload: BenchWorkload,
  iterations = BENCH_ITERATIONS,
): EngineBenchRow {
  if (!Number.isInteger(iterations) || iterations < 1)
    throw new Error('iterations must be a positive integer');
  const { schedule, state } = workload;
  const planned = planSchedule(schedule);
  const designInput = {
    graph: schedule.input.graph,
    plan: planned,
    state,
    params: schedule.params,
  };
  const designed = designPlan(designInput);
  if (planned.tasks.length === 0 || designed.design.judgments.length === 0)
    throw new Error('Benchmark requires actual main-line tasks and judgments');
  const expectedSchedule = digest(planned);
  const expectedResult = digest(designed);
  const scheduleSamples: number[] = [];
  const judgmentSamples: number[] = [];
  // Warm production paths before timing. Hashing stays outside every timed interval.
  for (let warmup = 0; warmup < 5; warmup += 1) {
    planSchedule(schedule);
    designPlan(designInput);
  }
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    let start = performance.now();
    const actualSchedule = planSchedule(schedule);
    scheduleSamples.push(performance.now() - start);
    start = performance.now();
    const actualDesign = designPlan(designInput);
    judgmentSamples.push(performance.now() - start);
    if (digest(actualSchedule) !== expectedSchedule || digest(actualDesign) !== expectedResult)
      throw new Error('Engine result changed for an identical benchmark input');
  }
  return {
    ...workload.condition,
    seed: workload.seed,
    edgeCount: schedule.input.graph.edges.length,
    taskCount: planned.tasks.length,
    judgmentCount: designed.design.judgments.length,
    inputDigest: digest(workload),
    resultDigest: expectedResult,
    schedule: summarizeTimings(scheduleSamples),
    judgment: summarizeTimings(judgmentSamples),
  };
}

export function runEngineBenchmark(seed = BENCH_SEED): EngineBenchReport {
  const cases: EngineBenchRow[] = [];
  for (const size of BENCH_SIZES) {
    for (const budgetRatio of BENCH_BUDGET_RATIOS) {
      for (const density of Object.keys(BENCH_DENSITIES) as Density[]) {
        cases.push(benchmarkCase(createBenchWorkload({ size, budgetRatio, density }, seed)));
      }
    }
  }
  return { version: 1, seed, iterations: BENCH_ITERATIONS, cases };
}

/** Reject incomplete reports as well as every >= limit or nonfinite measurement. */
export function checkEngineBenchmark(report: EngineBenchReport): string[] {
  const failures: string[] = [];
  if (
    report.version !== 1 ||
    report.iterations !== BENCH_ITERATIONS ||
    !Number.isInteger(report.seed)
  )
    failures.push('Invalid benchmark metadata');
  const expected = new Set<string>();
  for (const size of BENCH_SIZES)
    for (const ratio of BENCH_BUDGET_RATIOS)
      for (const density of Object.keys(BENCH_DENSITIES))
        expected.add(`${size}/${ratio}/${density}`);
  for (const row of report.cases) {
    const key = `${row.size}/${row.budgetRatio}/${row.density}`;
    if (!expected.delete(key)) failures.push(`Unexpected or duplicate condition ${key}`);
    if (
      !BENCH_SIZES.some((size) => row.size === size) ||
      !BENCH_BUDGET_RATIOS.some((ratio) => row.budgetRatio === ratio)
    )
      failures.push(`Invalid condition types ${key}`);
    if (
      row.seed !== report.seed ||
      !Number.isInteger(row.taskCount) ||
      row.taskCount <= 0 ||
      !Number.isInteger(row.judgmentCount) ||
      row.judgmentCount <= 0 ||
      row.judgmentCount > row.size ||
      !/^[a-f\d]{64}$/.test(row.inputDigest) ||
      !/^[a-f\d]{64}$/.test(row.resultDigest)
    )
      failures.push(`Invalid workload evidence ${key}`);
    for (const [name, timing, limit] of [
      ['schedule', row.schedule, 100],
      ['judgment', row.judgment, 200],
    ] as const) {
      if (
        timing.count !== BENCH_ITERATIONS ||
        ![timing.p50, timing.p95, timing.p99].every((ms) => Number.isFinite(ms) && ms >= 0) ||
        timing.p50 > timing.p95 ||
        timing.p95 > timing.p99
      )
        failures.push(`Invalid ${name} samples ${key}`);
      if (row.size === 120 && timing.p95 >= limit)
        failures.push(`${key} ${name} p95=${timing.p95} ms >= ${limit} ms`);
    }
  }
  if (expected.size > 0) failures.push(`Missing conditions: ${[...expected].join(', ')}`);
  return failures;
}
