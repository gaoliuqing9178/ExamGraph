import { PlanSchema, type KnowledgeNode, type UserStudyState } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { designPlan } from '../index.js';
import { planSchedule } from '../tiers.js';
import type { ScheduledTask } from '../pack.js';
import { edge, node, params, selectionInput } from './planning-fixtures.js';

function setup(nodes: KnowledgeNode[], edges = [] as ReturnType<typeof edge>[]) {
  const input = selectionInput(nodes, edges, 10_000);
  const state: Pick<UserStudyState, 'nodeStates' | 'done' | 'edits'> = {
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  };
  const scheduled = planSchedule({ input, dailyBudget: [{ minutes: 10_000 }], params });
  return { graph: input.graph, plan: scheduled, state, params };
}

function task(id: string, day = 1): ScheduledTask {
  return {
    id: `${id}:core`,
    nodeId: id,
    day,
    minutes: 30,
    kind: 'core',
    gain: 1,
    floor: false,
    explain: {
      gain: 1,
      minutes: 30,
      prereqs: [],
      signals: { scope: 0, exam: 0, homework: 0, outline: 1 },
      confidence: 1,
    },
  };
}

describe('ENGINE-10 plan design', () => {
  it('AC1 returns a schema-valid Plan through the public entry and is byte-identical 20 times', () => {
    const input = setup([node('a', 90), { ...node('b'), difficulty: 5 }], [edge('a', 'b')]);
    const before = JSON.stringify(input);
    const results = Array.from({ length: 20 }, () => JSON.stringify(designPlan(input)));
    expect(new Set(results).size).toBe(1);
    expect(PlanSchema.safeParse(JSON.parse(results[0]!)).success).toBe(true);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('AC4 allocates 24 of 40 candidates by override and score, queues in learning order', () => {
    const nodes = Array.from({ length: 40 }, (_, i) => ({
      ...node(`n${String(i).padStart(2, '0')}`, 90),
      difficulty: 5 as const,
    }));
    const input = setup(nodes);
    input.plan.tasks = nodes.map((n) => task(n.id));
    input.state.edits.diagramOverride = { n00: 'force_off', n39: 'force_on' };
    input.state.nodeStates.n39 = { p: 1, source: 'manual', updatedAt: 'fixed' };
    const result = designPlan(input);
    const allocated = [
      ...Array.from({ length: 23 }, (_, i) => `n${String(i + 1).padStart(2, '0')}`),
      'n39',
    ];
    expect(result.design.diagramQueue).toEqual(allocated);
    expect(result.design.diagramQueue).toHaveLength(24);
    expect(result.design.judgments.find((j) => j.nodeId === 'n00')?.diagram).toBe('none');
    expect(result.design.judgments.find((j) => j.nodeId === 'n24')?.diagram).toBe('optional');
    expect(result.design.summary).toEqual({ totalNodes: 40, diagramRequired: 24, listenFirst: 0 });
  });

  it('AC4 caps force_on alone, breaks ties by ID, and deduplicates split tasks', () => {
    const input = setup([node('z'), node('a'), node('b')]);
    input.params = { ...params, diagramBudget: 2 };
    input.plan.tasks = [
      task('z', 2),
      task('b'),
      task('a'),
      { ...task('a', 2), id: 'a:practice', kind: 'practice' },
    ];
    input.state.edits.diagramOverride = { z: 'force_on', a: 'force_on', b: 'force_on' };
    const result = designPlan(input);
    expect(result.design.diagramQueue).toEqual(['b', 'a']);
    expect(result.design.audioQueue).toEqual(['b', 'a', 'z']);
    expect(result.design.judgments).toHaveLength(3);
    expect(result.tasks.filter((t) => t.nodeId === 'a').map((t) => t.confusion)).toEqual([
      0.35, 0.35,
    ]);
    expect(result.design.judgments.find((j) => j.nodeId === 'z')?.diagram).toBe('optional');
    expect(result.warnings.some((w) => w.includes('force_on'))).toBe(true);
  });

  it('does not generate all-low diagrams and can spend remaining slots on optional nodes', () => {
    const low = setup([node('a'), node('b')]);
    expect(designPlan(low).design.diagramQueue).toEqual([]);
    const input = setup([
      { ...node('high', 90), difficulty: 5 },
      { ...node('mid', 90), difficulty: 4 },
    ]);
    expect(designPlan(input).design.diagramQueue).toEqual(['high', 'mid']);
    expect(designPlan(input).design.judgments.find((j) => j.nodeId === 'mid')?.diagram).toBe(
      'optional',
    );
    expect(
      designPlan({ ...input, params: { ...params, diagramBudget: 0 } }).design.diagramQueue,
    ).toEqual([]);
  });

  it('uses full overridden minutes, default mastery, and effective relation degree', () => {
    const input = setup([node('a', 90), node('b', 90), node('c')], [edge('a', 'b')]);
    input.state.edits.nodes.a = { minutes: 15 };
    const result = designPlan(input);
    expect(result.design.judgments.find((j) => j.nodeId === 'a')?.factors).toMatchObject({
      timeCost: 0,
      relationLoad: 1,
      unmastered: 0.85,
      chainDepth: 0,
    });
    expect(result.design.judgments.find((j) => j.nodeId === 'b')?.factors).toMatchObject({
      timeCost: 1,
      relationLoad: 1,
      chainDepth: 0.25,
    });
    expect(result.design.judgments.find((j) => j.nodeId === 'c')?.factors.relationLoad).toBe(0);
  });

  it('AC5 deduplicates explicit feedback and never infers it from view progress', () => {
    const input = setup([node('a')]);
    const result = designPlan({ ...input, selfcheckFailed: ['a', 'a'], misunderstood: ['a', 'a'] });
    expect(result.design.judgments[0]?.factors.penalty).toBe(0.5);
    expect(designPlan(input).design.judgments[0]?.factors.penalty).toBe(0);
  });

  it('preserves asset statuses and primary recommendation when diagram slots run out', () => {
    const input = setup([{ ...node('a', 90), difficulty: 5 }]);
    const plan = {
      ...input.plan,
      tasks: [
        { ...input.plan.tasks[0]!, lectureStatus: 'ready' as const, audioStatus: 'ready' as const },
      ],
    };
    const result = designPlan({ ...input, plan, params: { ...params, diagramBudget: 0 } });
    expect(result.tasks[0]).toMatchObject({
      modes: ['visual', 'practice', 'read'],
      lectureStatus: 'ready',
      audioStatus: 'ready',
      diagram: 'optional',
    });
  });

  it('handles empty plans and rejects task references absent from the graph', () => {
    const input = setup([]);
    expect(designPlan(input).design).toEqual({
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 },
    });
    expect(() =>
      designPlan({ ...input, plan: { ...input.plan, tasks: [task('missing')] } }),
    ).toThrow('missing');
  });
});
