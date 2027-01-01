/**
 * `POST /api/v1/courses/:id/state` 的增量补丁与合并（D4 裁决，2026-12-18）。
 *
 * - `examDate` / `scopeText` 为 `UserStudyState` 可选字段；
 * - 补丁省略字段表示保留旧值，传 `null` 表示清除该可选字段。
 */
import { z } from 'zod';
import {
  DailyBudgetSchema,
  EdgeEditSchema,
  ExamDateSchema,
  KnowledgeEdgeSchema,
  NodeProgressSchema,
  NodeStudyStateSchema,
  PlanParamsSchema,
  ScopeTextSchema,
  UserStudyStateSchema,
} from '@examgraph/schema';
import type { UserStudyState } from '@examgraph/schema';

const NodeEditPatchSchema = z
  .object({
    minutes: z.number().positive().optional(),
    weight: z.number().min(0).max(100).optional(),
  })
  .strict();

const EditsPatchSchema = z
  .object({
    edges: z.record(z.string(), EdgeEditSchema).optional(),
    addedEdges: z.array(KnowledgeEdgeSchema).optional(),
    nodes: z.record(z.string(), NodeEditPatchSchema).optional(),
    forcedInclude: z.array(z.string().min(1)).optional(),
    diagramOverride: z.record(z.string(), z.enum(['force_on', 'force_off'])).optional(),
  })
  .strict();

export const StatePatchSchema = z
  .object({
    schemaVersion: z.literal(2).optional(),
    courseId: z.string().min(1).optional(),
    target: z.union([z.literal(60), z.literal(80), z.literal(90)]).optional(),
    dailyBudget: z.array(DailyBudgetSchema).optional(),
    examDate: ExamDateSchema.nullable().optional(),
    scopeText: ScopeTextSchema.nullable().optional(),
    nodeStates: z.record(z.string(), NodeStudyStateSchema).optional(),
    done: z.array(z.string().min(1)).optional(),
    edits: EditsPatchSchema.optional(),
    params: PlanParamsSchema.partial().optional(),
    progress: z.record(z.string(), NodeProgressSchema).optional(),
  })
  .strict();
export type StatePatch = z.infer<typeof StatePatchSchema>;

export function defaultState(courseId: string): UserStudyState {
  return {
    schemaVersion: 2,
    courseId,
    target: 80,
    dailyBudget: [],
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {},
    progress: {},
  };
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

function mergeById<T extends { id: string }>(prev: readonly T[], next: readonly T[] | undefined): T[] {
  const map = new Map<string, T>();
  for (const item of prev) map.set(item.id, item);
  for (const item of next ?? []) map.set(item.id, item);
  return [...map.values()];
}

export function mergeState(prev: UserStudyState, patch: StatePatch): UserStudyState {
  const budgets = new Map(prev.dailyBudget.map((entry) => [entry.date, entry]));
  for (const entry of patch.dailyBudget ?? []) budgets.set(entry.date, entry);
  const dailyBudget = [...budgets.values()].sort((a, b) => a.date.localeCompare(b.date));
  const edits = {
    edges: { ...prev.edits.edges, ...(patch.edits?.edges ?? {}) },
    addedEdges: mergeById(prev.edits.addedEdges, patch.edits?.addedEdges),
    nodes: { ...prev.edits.nodes, ...(patch.edits?.nodes ?? {}) },
    forcedInclude: uniqueStrings([
      ...prev.edits.forcedInclude,
      ...(patch.edits?.forcedInclude ?? []),
    ]),
    diagramOverride: { ...prev.edits.diagramOverride, ...(patch.edits?.diagramOverride ?? {}) },
  };
  const examDate =
    patch.examDate === null
      ? undefined
      : patch.examDate !== undefined
        ? patch.examDate
        : prev.examDate;
  const scopeText =
    patch.scopeText === null
      ? undefined
      : patch.scopeText !== undefined
        ? patch.scopeText
        : prev.scopeText;
  const merged: Record<string, unknown> = {
    schemaVersion: 2,
    courseId: prev.courseId,
    target: patch.target ?? prev.target,
    dailyBudget,
    nodeStates: { ...prev.nodeStates, ...(patch.nodeStates ?? {}) },
    done: uniqueStrings([...prev.done, ...(patch.done ?? [])]),
    edits,
    params: { ...prev.params, ...(patch.params ?? {}) },
    progress: { ...prev.progress, ...(patch.progress ?? {}) },
  };
  if (examDate !== undefined) merged['examDate'] = examDate;
  if (scopeText !== undefined) merged['scopeText'] = scopeText;
  return UserStudyStateSchema.parse(merged);
}
