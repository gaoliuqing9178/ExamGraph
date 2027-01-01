/** ENGINE-10 — enrich atomic main-line tasks after scheduling, without modifying the inputs. */
import type { Plan, PlanParams, PlanTask, UserStudyState } from '@examgraph/schema';

import { SelectionModel, compareId } from './closure.js';
import { confusionFactors, confusionScore, diagramNeed, recommendModes } from './confusion.js';
import type { EffectiveGraph } from './effective-graph.js';
import type { ScheduledTask } from './pack.js';

type DesignTask = ScheduledTask & Partial<Pick<PlanTask, 'lectureStatus' | 'audioStatus'>>;
type PlanJudgment = Plan['design']['judgments'][number];

export interface DesignInput {
  graph: EffectiveGraph;
  plan: Pick<Plan, 'sprint' | 'defer' | 'expected' | 'warnings' | 'changes'> & {
    tasks: readonly DesignTask[];
  };
  state: Pick<UserStudyState, 'nodeStates' | 'done' | 'edits'>;
  params: PlanParams;
  /** Caller-owned active feedback. Repeated entries count once per feedback kind. */
  selfcheckFailed?: readonly string[];
  misunderstood?: readonly string[];
}

export function designPlan({
  graph,
  plan,
  state,
  params,
  selfcheckFailed = [],
  misunderstood = [],
}: DesignInput): Plan {
  const model = new SelectionModel({
    graph,
    nodeStates: state.nodeStates,
    done: state.done,
    params,
    budgetRemaining: 0,
  });
  const degrees = new Map(model.ids.map((id) => [id, 0]));
  let totalDegree = 0;
  for (const edge of graph.edges) {
    if (!degrees.has(edge.source) || !degrees.has(edge.target)) continue;
    degrees.set(edge.source, degrees.get(edge.source)! + 1);
    degrees.set(edge.target, degrees.get(edge.target)! + 1);
    totalDegree += 2;
  }
  const averageDegree = model.ids.length > 0 ? totalDegree / model.ids.length : 0;
  const failed = new Set(selfcheckFailed);
  const unclear = new Set(misunderstood);
  const orderedIds = [
    ...new Set([...plan.tasks].sort((a, b) => a.day - b.day).map((task) => task.nodeId)),
  ];
  const judgments: PlanJudgment[] = orderedIds.map((nodeId) => {
    const node = model.nodes.get(nodeId);
    if (node === undefined) throw new Error(`主线任务引用不存在的节点：${nodeId}`);
    const factors = confusionFactors({
      difficulty: node.difficulty,
      hardDepth: model.hardDepth(nodeId),
      minutes: state.edits.nodes[nodeId]?.minutes ?? node.minutes,
      mastery: model.p(nodeId),
      degree: degrees.get(nodeId) ?? 0,
      averageDegree,
      selfcheckFailed: failed.has(nodeId),
      misunderstood: unclear.has(nodeId),
    });
    const confusion = confusionScore(factors);
    const diagram = diagramNeed(confusion, params.confusionThreshold);
    return {
      nodeId,
      factors,
      confusion,
      diagram,
      modes: recommendModes(node.nodeType, node.difficulty, diagram),
    };
  });
  const override = state.edits.diagramOverride;
  const eligible = judgments.filter((j) => override[j.nodeId] !== 'force_off');
  const forced = eligible.filter((j) => override[j.nodeId] === 'force_on');
  const required = eligible.filter(
    (j) => override[j.nodeId] !== 'force_on' && j.diagram === 'required',
  );
  const optional = eligible.filter(
    (j) => override[j.nodeId] !== 'force_on' && j.diagram === 'optional',
  );
  const byScore = (a: PlanJudgment, b: PlanJudgment): number =>
    b.confusion - a.confusion || compareId(a.nodeId, b.nodeId);
  const candidates =
    forced.length > 0 || required.length > 0
      ? [...forced.sort(byScore), ...required.sort(byScore), ...optional.sort(byScore)]
      : [];
  const allocated = new Set(candidates.slice(0, params.diagramBudget).map((j) => j.nodeId));
  const warnings = [...plan.warnings];
  if (forced.length > params.diagramBudget)
    warnings.push('force_on 数量超过图表预算，未获配节点已降为 optional');
  for (const judgment of judgments) {
    if (override[judgment.nodeId] === 'force_off') judgment.diagram = 'none';
    else if (override[judgment.nodeId] === 'force_on') {
      judgment.diagram = allocated.has(judgment.nodeId) ? 'required' : 'optional';
    } else if (judgment.diagram === 'required' && !allocated.has(judgment.nodeId)) {
      judgment.diagram = 'optional';
    }
  }
  const byId = new Map(judgments.map((j) => [j.nodeId, j]));
  const tasks: PlanTask[] = plan.tasks.map((task) => {
    const judgment = byId.get(task.nodeId)!;
    return {
      ...task,
      confusion: judgment.confusion,
      diagram: judgment.diagram,
      modes: [...judgment.modes],
      lectureStatus: task.lectureStatus ?? 'pending',
      audioStatus: task.audioStatus ?? (judgment.modes.includes('listen') ? 'pending' : 'none'),
    };
  });
  return {
    tasks,
    sprint: [...plan.sprint],
    defer: [...plan.defer],
    expected: { ...plan.expected },
    ...(plan.changes === undefined ? {} : { changes: { ...plan.changes } }),
    warnings,
    design: {
      judgments,
      diagramQueue: orderedIds.filter((id) => allocated.has(id)),
      audioQueue: judgments.filter((j) => j.modes.includes('listen')).map((j) => j.nodeId),
      summary: {
        totalNodes: judgments.length,
        diagramRequired: judgments.filter((j) => j.diagram === 'required').length,
        listenFirst: judgments.filter((j) => j.modes[0] === 'listen').length,
      },
    },
  };
}
