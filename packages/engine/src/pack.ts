/** ENGINE-03. Atomic tasks before ENGINE-10 adds learning-mode judgments. */
import type { PlanParams, PlanTask } from '@examgraph/schema';

import { SelectionModel, compareId } from './closure.js';
import type { SelectInput, SelectResult } from './greedy.js';

export type ScheduledTask = Pick<
  PlanTask,
  'id' | 'nodeId' | 'day' | 'minutes' | 'kind' | 'gain' | 'floor' | 'explain'
>;

export interface PackInput {
  input: SelectInput;
  selection: SelectResult;
  dailyBudget: readonly { minutes: number }[];
  params: Pick<PlanParams, 'bufferRatio' | 'minChunk' | 'splitThreshold'>;
  /** Caller-owned tasks already started. Preserve every field and debit their actual day. */
  lockedTasks?: readonly ScheduledTask[];
}

export interface PackResult {
  tasks: ScheduledTask[];
  main: string[];
  overflow: string[];
  capacities: number[];
  warnings: string[];
}

/** Kahn layers, then selection rank, then id. Promoted soft edges are constraints too. */
function orderedNodes(
  input: SelectInput,
  selection: SelectResult,
  model: SelectionModel,
): string[] {
  const pending = new Set(selection.added.filter((id) => model.unmastered(id)));
  const ordered: string[] = [];
  const byRank = (a: string, b: string): number =>
    (selection.rank[a] ?? Infinity) - (selection.rank[b] ?? Infinity) || compareId(a, b);
  while (pending.size > 0) {
    const layer = [...pending]
      .filter(
        (id) =>
          !input.graph.constraintEdges.some(
            (e) => e.target === id && model.unmastered(e.source) && pending.has(e.source),
          ),
      )
      .sort(byRank);
    if (layer.length === 0) break;
    for (const id of layer) {
      ordered.push(id);
      pending.delete(id);
    }
  }
  return ordered;
}

export function packTasks({
  input,
  selection,
  dailyBudget,
  params,
  lockedTasks = [],
}: PackInput): PackResult {
  const capacities = dailyBudget.map(({ minutes }) =>
    Math.max(0, Math.floor(minutes * (1 - params.bufferRatio))),
  );
  const remaining = [...capacities];
  const warnings: string[] = [];
  const tasks: ScheduledTask[] = [...lockedTasks];
  for (const task of lockedTasks) {
    remaining[task.day - 1] = (remaining[task.day - 1] ?? 0) - task.minutes;
  }
  if (remaining.some((m) => m < 0))
    warnings.push('已锁定任务超过当日容量，已保留且该日不再新增任务');
  const main = new Set<string>(lockedTasks.map((t) => t.nodeId));
  const overflow: string[] = [];
  if (!(input.params.pPost > input.params.pFloor))
    return { tasks, main: [...main], overflow, capacities, warnings };
  const model = new SelectionModel(input);
  const completedDay = new Map<string, number>();
  for (const id of main) {
    const locked = lockedTasks.filter((t) => t.nodeId === id);
    if (locked.reduce((sum, t) => sum + t.minutes, 0) >= model.costOf(id))
      completedDay.set(id, Math.max(...locked.map((t) => t.day)) - 1);
  }
  let cursorDay = 0;
  for (const id of orderedNodes(input, selection, model)) {
    const cost = model.costOf(id);
    const parts: { kind: 'core' | 'practice'; minutes: number }[] =
      cost > params.splitThreshold
        ? [
            { kind: 'core', minutes: cost * 0.4 },
            { kind: 'practice', minutes: cost - cost * 0.4 },
          ]
        : [{ kind: 'core', minutes: cost }];
    const nodeLocks = lockedTasks.filter((task) => task.nodeId === id);
    const pendingParts = parts.filter((part) => !nodeLocks.some((task) => task.kind === part.kind));
    const prereqs = input.graph.constraintEdges.filter(
      (e) => e.target === id && model.unmastered(e.source),
    );
    const blocked = prereqs.some((e) => !completedDay.has(e.source));
    const trial = [...remaining];
    let day = Math.max(
      cursorDay,
      ...prereqs.map((e) => completedDay.get(e.source) ?? 0),
      ...nodeLocks.map((t) => t.day - 1),
    );
    const additions: ScheduledTask[] = [];
    for (const part of pendingParts) {
      if (blocked || part.minutes < params.minChunk) break;
      while (day < trial.length && (trial[day] ?? 0) < part.minutes) day += 1;
      if (day >= trial.length) break;
      trial[day] = (trial[day] ?? 0) - part.minutes;
      const node = model.nodes.get(id);
      if (node === undefined) break;
      additions.push({
        id: `${id}:${part.kind}`,
        nodeId: id,
        day: day + 1,
        minutes: part.minutes,
        kind: part.kind,
        gain: model.deltaE(id) * (part.minutes / cost),
        floor: input.floorNodes?.includes(id) ?? selection.floor.includes(id),
        explain: {
          gain: model.deltaE(id),
          minutes: cost,
          prereqs: model
            .closure(id)
            .filter((pre) => pre !== id)
            .map((pre) => ({ nodeId: pre, minutes: model.costOf(pre) })),
          signals: { ...node.weight.shares },
          confidence: node.weight.confidence,
        },
      });
    }
    if (blocked || additions.length !== pendingParts.length) {
      overflow.push(id);
      continue;
    }
    remaining.splice(0, remaining.length, ...trial);
    cursorDay = day;
    tasks.push(...additions);
    main.add(id);
    completedDay.set(id, day);
  }
  // Cyclic or otherwise unsortable selections are not silently discarded.
  for (const id of selection.added)
    if (model.unmastered(id) && !main.has(id) && !overflow.includes(id)) overflow.push(id);
  tasks.sort((a, b) => a.day - b.day); // Stable sort keeps locks and split parts in their original order.
  return { tasks, main: [...main], overflow, capacities, warnings };
}
