/** ENGINE-04. Selection, packing, and three disjoint tiers share one numerical model. */
import type { PlanParams, SprintDefer } from '@examgraph/schema';

import { SelectionModel, compareId } from './closure.js';
import { selectNodes, type SelectInput, type SelectResult } from './greedy.js';
import { packTasks, type PackResult, type ScheduledTask } from './pack.js';

export const DEFER_NOTICE = '仅基于现有样本估算，如老师口头强调请一键纳入';

export function floorNodes(input: SelectInput): string[] {
  if (!(input.params.pPost > input.params.pFloor)) return [];
  const model = new SelectionModel(input);
  return model.ids.filter((id) => {
    const node = model.nodes.get(id);
    return (
      node !== undefined &&
      model.unmastered(id) &&
      node.difficulty <= 2 &&
      model.costOf(id) <= 20 &&
      model.hardDepth(id) <= 1 &&
      model.deltaE(id) > 0 &&
      node.weight.confidence >= 0.5
    );
  });
}

export interface TierInput {
  input: SelectInput;
  selection: SelectResult;
  packing: PackResult;
  selfcheckFailed?: readonly string[];
}

export function classifyTiers({ input, selection, packing, selfcheckFailed = [] }: TierInput): {
  main: string[];
  sprint: string[];
  defer: SprintDefer[];
} {
  const model = new SelectionModel(input);
  const main = new Set(packing.main);
  const failed = new Set(selfcheckFailed);
  const inMain = (id: string): boolean => main.has(id) || model.done.has(id);
  const scoreOf = (id: string): number => {
    const pending = model.pendingClosure(id, new Set([...main, ...input.done]));
    const cost = pending.reduce((sum, pre) => sum + model.costOf(pre), 0);
    const inClosure = (pre: string): boolean => inMain(pre) || pending.includes(pre);
    const gain = pending.reduce(
      (sum, pre) => sum + model.deltaE(pre) * model.softFactor(pre, inClosure),
      0,
    );
    let score = cost > 0 ? gain / cost : 0;
    const expected = model.ids.reduce(
      (sum, v) =>
        sum +
        (model.nodes.get(v)?.weight.value ?? 0) *
          (inMain(v) ? Math.max(model.p(v), input.params.pPost) : model.p(v)),
      0,
    );
    if (input.params.target === 60 && expected < input.params.target + input.params.margin) {
      score /=
        (1 + 0.2 * model.hardDepth(id)) * (1 + 0.15 * ((model.nodes.get(id)?.difficulty ?? 1) - 1));
    }
    if (input.todayPrev?.includes(id)) score *= input.params.stabilityBoost;
    return score;
  };
  const lastId = [...selection.added].reverse().find((id) => main.has(id));
  const last = [...selection.picks]
    .reverse()
    .find((pick) => lastId !== undefined && pick.closure.includes(lastId));
  const candidates = model.ids.filter(
    (id) => !main.has(id) && model.unmastered(id) && model.deltaE(id) > 0,
  );
  const sprint = candidates
    .filter((id) => failed.has(id) || (last !== undefined && scoreOf(id) >= last.score * 0.6))
    .sort(
      (a, b) =>
        Number(failed.has(b)) - Number(failed.has(a)) || scoreOf(b) - scoreOf(a) || compareId(a, b),
    )
    .slice(0, 8);
  const sprintSet = new Set(sprint);
  const defer: SprintDefer[] = candidates
    .filter((id) => !sprintSet.has(id))
    .map((id) => {
      const node = model.nodes.get(id)!;
      const prereqs = model
        .pendingClosure(id, new Set([...main, ...input.done]))
        .filter((pre) => pre !== id);
      return {
        nodeId: id,
        reason:
          prereqs.length > 0
            ? 'long_chain'
            : node.weight.confidence < 0.5
              ? 'low_signal'
              : 'low_ratio',
        explain: {
          gain: model.deltaE(id),
          minutes: model.costOf(id),
          prereqs: prereqs.map((pre) => ({ nodeId: pre, minutes: model.costOf(pre) })),
          signals: { ...node.weight.shares },
          confidence: node.weight.confidence,
          risk: DEFER_NOTICE,
        },
      };
    });
  return { main: [...main], sprint, defer };
}

export interface ScheduleInput {
  input: SelectInput;
  dailyBudget: readonly { minutes: number }[];
  params: PlanParams;
  lockedTasks?: readonly ScheduledTask[];
  selfcheckFailed?: readonly string[];
}

export function planSchedule({
  input,
  dailyBudget,
  params,
  lockedTasks = [],
  selfcheckFailed = [],
}: ScheduleInput) {
  const model = new SelectionModel({ ...input, params });
  const lockedMinutes = new Map<string, number>();
  for (const task of lockedTasks)
    lockedMinutes.set(task.nodeId, (lockedMinutes.get(task.nodeId) ?? 0) + task.minutes);
  const fullyLocked = [...lockedMinutes]
    .filter(([id, minutes]) => minutes >= model.costOf(id))
    .map(([id]) => id);
  const selectionInput: SelectInput = {
    ...input,
    params,
    graph: {
      ...input.graph,
      nodes: input.graph.nodes.map((node) => {
        const locked = lockedMinutes.get(node.id) ?? 0;
        const cost = model.costOf(node.id);
        return locked > 0 && cost > locked
          ? { ...node, minutes: (node.minutes * (cost - locked)) / cost }
          : node;
      }),
    },
    done: [...new Set([...input.done, ...fullyLocked])],
    budgetRemaining: Math.max(
      0,
      dailyBudget.reduce(
        (sum, day) => sum + Math.floor(day.minutes * (1 - params.bufferRatio)),
        0,
      ) - lockedTasks.reduce((sum, task) => sum + task.minutes, 0),
    ),
  };
  selectionInput.floorNodes = floorNodes(selectionInput);
  const selection = selectNodes(selectionInput);
  const packing = packTasks({
    input: { ...input, params, floorNodes: selectionInput.floorNodes },
    selection,
    dailyBudget,
    params,
    lockedTasks,
  });
  const tiers = classifyTiers({ input: { ...input, params }, selection, packing, selfcheckFailed });
  const expected = (selected: ReadonlySet<string>): number =>
    model.ids.reduce(
      (sum, id) =>
        sum +
        (model.nodes.get(id)?.weight.value ?? 0) *
          (selected.has(id) || model.done.has(id)
            ? Math.max(model.p(id), params.pPost)
            : model.p(id)),
      0,
    );
  return {
    ...packing,
    ...tiers,
    selection,
    expected: {
      before: expected(new Set(input.done)),
      after: expected(new Set(tiers.main)),
      target: params.target,
      threshold: params.target + params.margin,
      feasible: expected(new Set(model.ids)) >= params.target + params.margin,
    },
    warnings: [...selection.warnings, ...packing.warnings],
  };
}
