import type { KnowledgeEdge, PlanParams } from '@examgraph/schema';
import fc from 'fast-check';

import { buildEffectiveGraph } from '../effective-graph.js';
import type { ScheduleInput } from '../tiers.js';

import { course, edge, node, params } from './planning-fixtures.js';

export const EDGE_DENSITIES = { sparse: 0.03, medium: 0.15, dense: 0.45 } as const;

const vertexArbitrary = fc.record({
  minutes: fc.integer({ min: 5, max: 180 }),
  weight: fc.integer({ min: 0, max: 1_000 }),
  p: fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }),
  difficulty: fc.constantFrom(1 as const, 2 as const, 3 as const, 4 as const, 5 as const),
  confidence: fc.integer({ min: 0, max: 100 }),
  done: fc.integer({ min: 0, max: 9 }).map((value) => value === 0),
  forced: fc.integer({ min: 0, max: 11 }).map((value) => value === 0),
  previous: fc.boolean(),
});

/** Forward-only edges give an acyclic graph in both soft modes, including when edges shrink. */
export const planningCaseArbitrary = fc
  .integer({ min: 5, max: 120 })
  .chain((size) => fc.array(vertexArbitrary, { minLength: size, maxLength: size }))
  .chain((vertices) =>
    fc
      .array(fc.integer({ min: 0, max: 900 }), { minLength: 1, maxLength: 7 })
      .chain((dailyMinutes) =>
        fc.record({
          vertices: fc.constant(vertices),
          density: fc.constantFrom('sparse' as const, 'medium' as const, 'dense' as const),
          // One independent ticket per possible forward edge. Higher digits encode type and confidence.
          edgeTickets: fc.array(fc.integer({ min: 0, max: 0x7fffffff }), {
            minLength: (vertices.length * (vertices.length - 1)) / 2,
            maxLength: (vertices.length * (vertices.length - 1)) / 2,
          }),
          dailyMinutes: fc.constant(dailyMinutes),
          increases: fc.array(fc.integer({ min: 1, max: 300 }), {
            minLength: dailyMinutes.length,
            maxLength: dailyMinutes.length,
          }),
          softMode: fc.constantFrom('discount' as const, 'promote' as const),
          target: fc.constantFrom(60 as const, 80 as const, 90 as const),
          bufferPercent: fc.integer({ min: 0, max: 25 }),
          softDiscountPercent: fc.integer({ min: 0, max: 50 }),
          minChunk: fc.constantFrom(5, 10, 15),
          splitThreshold: fc.constantFrom(45, 60, 90),
        }),
      ),
  );

export type PlanningCase =
  typeof planningCaseArbitrary extends fc.Arbitrary<infer Sample> ? Sample : never;

/** Keep the counterexample small and serializable. Build production inputs only at the test boundary. */
export function scheduleCase(sample: PlanningCase): ScheduleInput {
  const totalWeight = sample.vertices.reduce((sum, vertex) => sum + vertex.weight, 0);
  const nodes = sample.vertices.map((vertex, index) => ({
    ...node(
      `n${index}`,
      vertex.minutes,
      totalWeight > 0 ? (vertex.weight / totalWeight) * 100 : 100 / sample.vertices.length,
    ),
    difficulty: vertex.difficulty,
    weight: {
      value: totalWeight > 0 ? (vertex.weight / totalWeight) * 100 : 100 / sample.vertices.length,
      confidence: vertex.confidence / 100,
      shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
    },
  }));
  const edges: KnowledgeEdge[] = [];
  let ticketIndex = 0;
  for (let target = 1; target < nodes.length; target += 1) {
    for (let source = 0; source < target; source += 1) {
      const ticket = sample.edgeTickets[ticketIndex++]!;
      if (ticket % 10_000 >= EDGE_DENSITIES[sample.density] * 10_000) continue;
      const typeCode = Math.floor(ticket / 10_000) % 10;
      edges.push({
        ...edge(`n${source}`, `n${target}`),
        type: typeCode < 6 ? 'hard' : typeCode < 9 ? 'soft' : 'related',
        confidence: (Math.floor(ticket / 100_000) % 101) / 100,
        origin: Math.floor(ticket / 10_100_000) % 10 === 0 ? 'user' : 'rule',
      });
    }
  }
  const planParams: PlanParams = {
    ...params,
    target: sample.target,
    pPost: { 60: 0.7, 80: 0.85, 90: 0.92 }[sample.target],
    margin: sample.target === 60 ? 5 : 0,
    softMode: sample.softMode,
    softDiscount: sample.softDiscountPercent / 100,
    bufferRatio: sample.bufferPercent / 100,
    minChunk: sample.minChunk,
    splitThreshold: sample.splitThreshold,
  };
  const dailyBudget = sample.dailyMinutes.map((minutes) => ({ minutes }));
  return {
    input: {
      graph: buildEffectiveGraph(
        course(nodes, edges),
        {
          edges: {},
          addedEdges: [],
          nodes: {},
          forcedInclude: [],
          diagramOverride: {},
        },
        { softMode: sample.softMode },
      ),
      nodeStates: Object.fromEntries(
        sample.vertices.flatMap((vertex, index) =>
          vertex.p === undefined ? [] : [[`n${index}`, { p: vertex.p / 100 }]],
        ),
      ),
      done: sample.vertices.flatMap((vertex, index) => (vertex.done ? [`n${index}`] : [])),
      forcedInclude: sample.vertices.flatMap((vertex, index) =>
        vertex.forced ? [`n${index}`] : [],
      ),
      todayPrev: sample.vertices.flatMap((vertex, index) => (vertex.previous ? [`n${index}`] : [])),
      params: planParams,
      budgetRemaining: dailyBudget.reduce(
        (sum, day) => sum + Math.floor(day.minutes * (1 - planParams.bufferRatio)),
        0,
      ),
    },
    dailyBudget,
    params: planParams,
  };
}
