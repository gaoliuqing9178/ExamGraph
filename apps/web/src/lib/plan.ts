/** WEB-06 今日任务页辅助（纯函数）。 */
import type {
  DailyBudget,
  LearnMode,
  PlanParams,
  PlanTask,
  TaskKind,
  UserStudyState,
} from '@examgraph/schema';

export const MODE_BADGES: Record<LearnMode, { icon: string; label: string }> = {
  read: { icon: '📖', label: '阅读' },
  listen: { icon: '🎧', label: '听' },
  visual: { icon: '📊', label: '看图' },
  practice: { icon: '✏️', label: '练' },
  recall: { icon: '🔁', label: '回忆' },
};

export function modeBadge(mode: LearnMode): { icon: string; label: string } {
  return MODE_BADGES[mode];
}

export const KIND_LABELS: Record<TaskKind, string> = {
  prereq: '前置补课',
  core: '概念学习',
  practice: '真题演练',
};

/** 与 API-03 `paramsFromState` / `PLAN_PARAM_DEFAULTS` 保持一致（schema 未导出默认常量）。 */
const BASE_PLAN_PARAMS: PlanParams = {
  target: 80,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount',
  softDiscount: 0.15,
  bufferRatio: 0.1,
  minChunk: 15,
  splitThreshold: 60,
  stabilityBoost: 1.15,
  swapRounds: 50,
  confusionThreshold: 0.62,
  diagramBudget: 24,
};

export function paramsFromState(state: UserStudyState): PlanParams {
  const target = state.params.target ?? state.target;
  const pPost = state.params.pPost ?? (target === 60 ? 0.7 : target === 90 ? 0.92 : 0.85);
  const margin = state.params.margin ?? (target === 60 ? 5 : 0);
  return {
    target,
    pPost,
    pFloor: state.params.pFloor ?? BASE_PLAN_PARAMS.pFloor,
    margin,
    softMode: state.params.softMode ?? BASE_PLAN_PARAMS.softMode,
    softDiscount: state.params.softDiscount ?? BASE_PLAN_PARAMS.softDiscount,
    bufferRatio: state.params.bufferRatio ?? BASE_PLAN_PARAMS.bufferRatio,
    minChunk: state.params.minChunk ?? BASE_PLAN_PARAMS.minChunk,
    splitThreshold: state.params.splitThreshold ?? BASE_PLAN_PARAMS.splitThreshold,
    stabilityBoost: state.params.stabilityBoost ?? BASE_PLAN_PARAMS.stabilityBoost,
    swapRounds: state.params.swapRounds ?? BASE_PLAN_PARAMS.swapRounds,
    confusionThreshold: state.params.confusionThreshold ?? BASE_PLAN_PARAMS.confusionThreshold,
    diagramBudget: state.params.diagramBudget ?? BASE_PLAN_PARAMS.diagramBudget,
  };
}

export function increaseDailyBudget(
  budgets: readonly DailyBudget[],
  today: string,
  step = 30,
): DailyBudget[] {
  if (budgets.length === 0) return [{ date: today, minutes: step }];
  return budgets.map((entry) => ({ date: entry.date, minutes: entry.minutes + step }));
}

export interface LowerTargetPatch {
  target: 60 | 80 | 90;
  params: { target: 60 | 80 | 90; pPost: number; margin: number };
}

export function lowerTargetPatch(state: UserStudyState): LowerTargetPatch | null {
  const current = state.target;
  if (current === 60) return null;
  if (current === 90) {
    return { target: 80, params: { target: 80, pPost: 0.85, margin: 0 } };
  }
  return { target: 60, params: { target: 60, pPost: 0.7, margin: 5 } };
}

export interface LearningSession {
  id: string;
  merged: boolean;
  kind: TaskKind;
  tasks: PlanTask[];
  taskIds: string[];
}

export interface LearningDay {
  day: number;
  sessions: LearningSession[];
  totalMinutes: number;
}

const SESSION_MERGE_MIN_TASKS = 3;
const SESSION_MERGE_MIN_MINUTES = 45;

/**
 * 从有序 Plan.tasks 派生按天任务流与学习会话（§4.5）：同一天连续 3 个 core 且合计
 * ≥ 45 分钟合并为一个会话；其余任务各自成会话。每项任务对象原样保留，节点入口不丢。
 */
export function deriveLearningDays(tasks: readonly PlanTask[]): LearningDay[] {
  const byDay = new Map<number, PlanTask[]>();
  for (const task of tasks) {
    const list = byDay.get(task.day);
    if (list === undefined) byDay.set(task.day, [task]);
    else list.push(task);
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  return days.map((day) => {
    const dayTasks = byDay.get(day) ?? [];
    const sessions: LearningSession[] = [];
    let cursor = 0;
    let sessionIndex = 0;
    while (cursor < dayTasks.length) {
      const current = dayTasks[cursor];
      if (current === undefined) break;
      if (current.kind === 'core') {
        let end = cursor;
        let total = 0;
        while (end < dayTasks.length && dayTasks[end]?.kind === 'core') {
          total += dayTasks[end]?.minutes ?? 0;
          end += 1;
        }
        const run = dayTasks.slice(cursor, end);
        if (run.length >= SESSION_MERGE_MIN_TASKS && total >= SESSION_MERGE_MIN_MINUTES) {
          sessions.push({
            id: `d${day}s${sessionIndex}`,
            merged: true,
            kind: 'core',
            tasks: run,
            taskIds: run.map((task) => task.id),
          });
          sessionIndex += 1;
          cursor = end;
          continue;
        }
      }
      sessions.push({
        id: `d${day}s${sessionIndex}`,
        merged: false,
        kind: current.kind,
        tasks: [current],
        taskIds: [current.id],
      });
      sessionIndex += 1;
      cursor += 1;
    }
    return {
      day,
      sessions,
      totalMinutes: dayTasks.reduce((sum, task) => sum + task.minutes, 0),
    };
  });
}

export interface MovedTask {
  previous: PlanTask;
  next: PlanTask;
}

export interface PlanDiff {
  added: PlanTask[];
  removed: PlanTask[];
  moved: MovedTask[];
  counts: { added: number; moved: number; removed: number };
}

/** 新旧 Plan 任务差异：新增 / 顺延或调整（day、minutes、kind 变化）/ 移出。 */
export function diffPlans(
  previousTasks: readonly PlanTask[],
  nextTasks: readonly PlanTask[],
): PlanDiff {
  const previousById = new Map(previousTasks.map((task) => [task.id, task]));
  const nextById = new Map(nextTasks.map((task) => [task.id, task]));
  const added = nextTasks.filter((task) => !previousById.has(task.id));
  const removed = previousTasks.filter((task) => !nextById.has(task.id));
  const moved: MovedTask[] = [];
  for (const next of nextTasks) {
    const previous = previousById.get(next.id);
    if (previous === undefined) continue;
    if (
      previous.day !== next.day ||
      previous.minutes !== next.minutes ||
      previous.kind !== next.kind
    ) {
      moved.push({ previous, next });
    }
  }
  return {
    added,
    removed,
    moved,
    counts: { added: added.length, moved: moved.length, removed: removed.length },
  };
}

export function hasPlanChanges(diff: PlanDiff): boolean {
  return diff.counts.added > 0 || diff.counts.moved > 0 || diff.counts.removed > 0;
}
