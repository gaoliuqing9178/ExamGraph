/**
 * API-03 计划接口：计算 Plan（含二次判定）、dry-run 预览、计划落库与历史保留。
 *
 * 公开契约（D4/D5 局部裁决）：
 * - POST /api/v1/courses/:id/plan：`{ state, params, lockedTasks?, selfcheckFailed?,
 *   misunderstood?, today? }`。完整 state 校验后写回 `api.user_study_state` 与
 *   `user_node_state`；计算有效图（含环检测）→ 排期 → 资产快照 → ENGINE-10 二次判定；
 *   写 `plans`（保留每用户每课程最近 20 份）与 `diagram_judgments` 当前索引。
 * - POST /api/v1/courses/:id/plan/dry-run：`{ edit, state?, params?, lockedTasks?,
 *   selfcheckFailed?, misunderstood?, today? }`。`edit` 为 `UserEdits` 的部分叠加层，
 *   返回 `{ ...Plan, dryRun: true }`，不写任何存储（plans/state/user_node_state/
 *   diagram_judgments/api.plan_feedback/jobs 均不变）。成环返回 400 INVALID_PAYLOAD，
 *   `details = { reason: 'cycle', cycle: string[] }`。
 * - 反馈：`selfcheckFailed` / `misunderstood` 为当前有效反馈集合，传入即替换该类集合
 *   （`[]` 清空，省略则保留已存值），持久化到 `api.plan_feedback`；`addMisunderstood`
 *   （D4 方案 A，2026-12-22）在既有集合基础上追加去重，不删除历史行；`addSelfcheckFailed`
 *   （2026-12-22）对称追加 `selfcheck_failed` 集合；每节点每类贡献
 *   0.25 penalty（由 ENGINE-10 去重计算）。
 * - 锁定：`lockedTasks` 显式传入今日已开始原子任务（PlanTask 形状），原样交给引擎；
 *   省略时按 `learning_events` 当日（UTC 日期，可由 `today` 覆盖）与 `state.progress`
 *   的节点集合（排除 `state.done`）从最近一份计划或本次基础排期派生并锁定。
 * - 资产快照：`lectures.status`（verified→ready、degraded→degraded、其余→pending）与
 *   `audio_assets` 是否存在（存在→ready，否则交给引擎按 modes 给 pending/none）；
 *   锁定任务已有的 lectureStatus/audioStatus 保留。
 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {
  CourseGraphSchema,
  PlanParamsSchema,
  PlanSchema,
  PlanTaskSchema,
  UserEditsSchema,
  UserStudyStateSchema,
} from '@examgraph/schema';
import type {
  CourseGraph,
  Plan,
  PlanParams,
  PlanTask,
  UserEdits,
  UserStudyState,
} from '@examgraph/schema';
import { designPlan, planSchedule, previewUserEdits } from '@examgraph/engine';
import type { EffectiveGraph, ScheduledTask, SelectInput } from '@examgraph/engine';

import { requestUser } from '../auth.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';

export const PLAN_ENGINE_VERSION = '@examgraph/engine@0.1.0';
export const PLAN_HISTORY_LIMIT = 20;

export interface PlanRouteDeps {
  pool: Pool;
  now: () => Date;
}

const TODAY_SCHEMA = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, '日期无效');

const PlanBodySchema = z.object({
  state: UserStudyStateSchema,
  params: PlanParamsSchema,
  lockedTasks: z.array(PlanTaskSchema).optional(),
  selfcheckFailed: z.array(z.string().min(1)).optional(),
  addSelfcheckFailed: z.array(z.string().min(1)).optional(),
  misunderstood: z.array(z.string().min(1)).optional(),
  addMisunderstood: z.array(z.string().min(1)).optional(),
  today: TODAY_SCHEMA.optional(),
}).strict();

const DryRunBodySchema = z.object({
  edit: UserEditsSchema.partial(),
  state: UserStudyStateSchema.optional(),
  params: PlanParamsSchema.optional(),
  lockedTasks: z.array(PlanTaskSchema).optional(),
  selfcheckFailed: z.array(z.string().min(1)).optional(),
  addSelfcheckFailed: z.array(z.string().min(1)).optional(),
  misunderstood: z.array(z.string().min(1)).optional(),
  addMisunderstood: z.array(z.string().min(1)).optional(),
  today: TODAY_SCHEMA.optional(),
}).strict();

const PlanDryRunSchema = PlanSchema.extend({ dryRun: z.literal(true) });

const BASE_PARAMS: PlanParams = {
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

const NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

interface FeedbackSets {
  selfcheckFailed: string[];
  misunderstood: string[];
}

interface FeedbackPersist {
  selfcheckFailed?: string[];
  misunderstood?: string[];
}

interface FeedbackOverrides {
  selfcheckFailed?: string[] | undefined;
  addSelfcheckFailed?: string[] | undefined;
  misunderstood?: string[] | undefined;
  addMisunderstood?: string[] | undefined;
}

type UserEditsPatch = { [K in keyof UserEdits]?: UserEdits[K] | undefined };

interface AssetSnapshot {
  lectureStatus: Map<string, PlanTask['lectureStatus']>;
  audioReady: Set<string>;
  audioNone: Set<string>;
}

function defaultState(courseId: string): UserStudyState {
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

function mergeAddedEdges(prev: UserEdits['addedEdges'], next: UserEdits['addedEdges'] | undefined) {
  const map = new Map(prev.map((edge) => [edge.id, edge]));
  for (const edge of next ?? []) map.set(edge.id, edge);
  return [...map.values()];
}

function mergeEdits(base: UserEdits, patch: UserEditsPatch): UserEdits {
  return UserEditsSchema.parse({
    edges: { ...base.edges, ...(patch.edges ?? {}) },
    addedEdges: mergeAddedEdges(base.addedEdges, patch.addedEdges),
    nodes: { ...base.nodes, ...(patch.nodes ?? {}) },
    forcedInclude: uniqueStrings([...base.forcedInclude, ...(patch.forcedInclude ?? [])]),
    diagramOverride: { ...base.diagramOverride, ...(patch.diagramOverride ?? {}) },
  });
}

function paramsFromState(state: UserStudyState): PlanParams {
  const target = state.params.target ?? state.target;
  const pPost =
    state.params.pPost ?? (target === 60 ? 0.7 : target === 90 ? 0.92 : 0.85);
  const margin = state.params.margin ?? (target === 60 ? 5 : 0);
  return PlanParamsSchema.parse({ ...BASE_PARAMS, ...state.params, target, pPost, margin });
}

function resolveEffectiveGraph(
  graph: CourseGraph,
  edits: UserEdits,
  params: PlanParams,
): EffectiveGraph {
  const preview = previewUserEdits(graph, edits, { softMode: params.softMode });
  if (!preview.ok) {
    throw new ApiError(400, 'INVALID_PAYLOAD', '编辑存在循环依赖', false, {
      reason: 'cycle',
      cycle: [...preview.cycle],
    });
  }
  return preview.graph;
}

function validateLockedTasks(tasks: readonly PlanTask[], graph: CourseGraph): void {
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const seen = new Set<string>();
  for (const task of tasks) {
    if (!nodeIds.has(task.nodeId)) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'lockedTasks 包含不在图谱中的节点', false);
    }
    if (seen.has(task.id)) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'lockedTasks 任务 id 重复', false);
    }
    seen.add(task.id);
  }
}

function validateFeedbackIds(
  ids: readonly string[],
  graph: CourseGraph,
  field: string,
): string[] {
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const unique = uniqueStrings(ids);
  if (unique.some((id) => !nodeIds.has(id))) {
    throw new ApiError(400, 'INVALID_PAYLOAD', `${field} 包含不在图谱中的节点`, false);
  }
  return unique.sort();
}

async function readStoredFeedback(
  client: PoolClient,
  userId: string,
  courseId: string,
): Promise<FeedbackSets> {
  const rows = await client.query<{ node_id: string; kind: string }>(
    `select node_id, kind from api.plan_feedback
     where user_id = $1 and course_id = $2`,
    [userId, courseId],
  );
  const selfcheckFailed: string[] = [];
  const misunderstood: string[] = [];
  for (const row of rows.rows) {
    if (row.kind === 'selfcheck_failed') selfcheckFailed.push(row.node_id);
    else if (row.kind === 'misunderstood') misunderstood.push(row.node_id);
  }
  return { selfcheckFailed: selfcheckFailed.sort(), misunderstood: misunderstood.sort() };
}

interface ResolvedFeedback {
  sets: FeedbackSets;
  persist: FeedbackPersist;
}

function resolveFeedback(
  stored: FeedbackSets,
  graph: CourseGraph,
  overrides: FeedbackOverrides,
): ResolvedFeedback {
  const graphIds = new Set(graph.nodes.map((node) => node.id));
  const selfcheck = new Set(stored.selfcheckFailed.filter((id) => graphIds.has(id)));
  const misunderstood = new Set(stored.misunderstood.filter((id) => graphIds.has(id)));
  const persist: FeedbackPersist = {};
  if (overrides.selfcheckFailed !== undefined) {
    const next = validateFeedbackIds(overrides.selfcheckFailed, graph, 'selfcheckFailed');
    selfcheck.clear();
    for (const id of next) selfcheck.add(id);
    persist.selfcheckFailed = next;
  }
  if (overrides.addSelfcheckFailed !== undefined) {
    const additions = validateFeedbackIds(overrides.addSelfcheckFailed, graph, 'addSelfcheckFailed');
    if (additions.length > 0) {
      for (const id of additions) selfcheck.add(id);
      persist.selfcheckFailed = [...selfcheck].sort();
    }
  }
  if (overrides.misunderstood !== undefined) {
    const next = validateFeedbackIds(overrides.misunderstood, graph, 'misunderstood');
    misunderstood.clear();
    for (const id of next) misunderstood.add(id);
    persist.misunderstood = next;
  }
  if (overrides.addMisunderstood !== undefined) {
    const additions = validateFeedbackIds(overrides.addMisunderstood, graph, 'addMisunderstood');
    if (additions.length > 0) {
      for (const id of additions) misunderstood.add(id);
      persist.misunderstood = [...misunderstood].sort();
    }
  }
  return {
    sets: {
      selfcheckFailed: [...selfcheck].sort(),
      misunderstood: [...misunderstood].sort(),
    },
    persist,
  };
}

async function writeFeedback(
  client: PoolClient,
  userId: string,
  courseId: string,
  persist: FeedbackPersist,
): Promise<void> {
  const kinds: readonly (readonly [string, string[] | undefined])[] = [
    ['selfcheck_failed', persist.selfcheckFailed],
    ['misunderstood', persist.misunderstood],
  ];
  for (const [kind, ids] of kinds) {
    if (ids === undefined) continue;
    await client.query(
      'delete from api.plan_feedback where user_id = $1 and course_id = $2 and kind = $3',
      [userId, courseId, kind],
    );
    for (const nodeId of ids) {
      await client.query(
        `insert into api.plan_feedback(user_id, course_id, node_id, kind)
         values ($1, $2, $3, $4)`,
        [userId, courseId, nodeId, kind],
      );
    }
  }
}

async function loadAssetSnapshot(
  client: PoolClient,
  courseId: string,
  nodeIds: readonly string[],
): Promise<AssetSnapshot> {
  const lectureStatus = new Map<string, PlanTask['lectureStatus']>();
  const audioReady = new Set<string>();
  const audioNone = new Set<string>();
  if (nodeIds.length === 0) return { lectureStatus, audioReady, audioNone };
  const lectures = await client.query<{ node_id: string; status: string }>(
    `select l.node_id, l.status from public.lectures l
     join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
     where n.course_id = $1 and l.node_id = any($2::text[])`,
    [courseId, nodeIds],
  );
  for (const row of lectures.rows) {
    lectureStatus.set(
      row.node_id,
      row.status === 'verified' ? 'ready' : row.status === 'degraded' ? 'degraded' : 'pending',
    );
  }
  const audio = await client.query<{ node_id: string }>(
    `select distinct a.node_id from public.audio_assets a
     join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
     where n.course_id = $1 and a.node_id = any($2::text[])
     union
     select distinct r.node_id from api.node_audio_assets r
     where r.course_id = $1 and r.status = 'ready' and r.node_id = any($2::text[])`,
    [courseId, nodeIds],
  );
  for (const row of audio.rows) audioReady.add(row.node_id);
  const degradedAudio = await client.query<{ node_id: string }>(
    `select distinct r.node_id from api.node_audio_assets r
     where r.course_id = $1 and r.status in ('failed', 'none') and r.node_id = any($2::text[])`,
    [courseId, nodeIds],
  );
  for (const row of degradedAudio.rows) {
    if (!audioReady.has(row.node_id)) audioNone.add(row.node_id);
  }
  return { lectureStatus, audioReady, audioNone };
}

type DesignTask = ScheduledTask & Partial<Pick<PlanTask, 'lectureStatus' | 'audioStatus'>>;

function enrichTasks(tasks: readonly ScheduledTask[], assets: AssetSnapshot): DesignTask[] {
  return tasks.map((task) => {
    const existing = task as Partial<PlanTask>;
    const lectureStatus =
      existing.lectureStatus ?? assets.lectureStatus.get(task.nodeId) ?? 'pending';
    const audioStatus =
      existing.audioStatus ??
      (assets.audioReady.has(task.nodeId)
        ? 'ready'
        : assets.audioNone.has(task.nodeId)
          ? 'none'
          : undefined);
    return {
      ...task,
      lectureStatus,
      ...(audioStatus === undefined ? {} : { audioStatus }),
    };
  });
}

async function loadGraph(client: PoolClient, courseId: string): Promise<CourseGraph> {
  const res = await client.query<{ graph: unknown }>(
    'select graph from api.course_graphs where course_id = $1',
    [courseId],
  );
  if (res.rows[0] === undefined) throw NOT_FOUND();
  return CourseGraphSchema.parse(res.rows[0].graph);
}

async function loadStoredState(
  client: PoolClient,
  userId: string,
  courseId: string,
): Promise<UserStudyState | null> {
  const res = await client.query<{ state: unknown }>(
    'select state from api.user_study_state where user_id = $1 and course_id = $2',
    [userId, courseId],
  );
  const row = res.rows[0];
  return row === undefined ? null : UserStudyStateSchema.parse(row.state);
}

async function loadLatestPlan(
  client: PoolClient,
  userId: string,
  courseId: string,
): Promise<Plan | null> {
  const res = await client.query<{ payload: unknown }>(
    `select payload from public.plans
     where user_id = $1 and course_id = $2
     order by created_at desc, id desc limit 1`,
    [userId, courseId],
  );
  const row = res.rows[0];
  if (row === undefined) return null;
  try {
    return PlanSchema.parse(row.payload);
  } catch {
    return null;
  }
}

async function deriveImplicitLockedTasks(
  client: PoolClient,
  args: {
    userId: string;
    courseId: string;
    graph: CourseGraph;
    state: UserStudyState;
    today: string;
    baseTasks: readonly ScheduledTask[];
  },
): Promise<ScheduledTask[]> {
  const { userId, courseId, graph, state, today, baseTasks } = args;
  const started = new Set<string>();
  const events = await client.query<{ node_id: string }>(
    `select distinct e.node_id from public.learning_events e
     join public.nodes n on n.course_id = e.course_id and n.id = e.node_id
     where e.user_id = $1 and n.course_id = $2
       and (e.at AT TIME ZONE 'UTC')::date = $3::date`,
    [userId, courseId, today],
  );
  for (const row of events.rows) started.add(row.node_id);
  for (const nodeId of Object.keys(state.progress)) started.add(nodeId);
  for (const nodeId of state.done) started.delete(nodeId);
  if (started.size === 0) return [];

  const latest = await loadLatestPlan(client, userId, courseId);
  const candidates: ScheduledTask[] = latest === null ? [...baseTasks] : [...latest.tasks];
  if (latest !== null) {
    const known = new Set(latest.tasks.map((task) => task.id));
    for (const task of baseTasks) if (!known.has(task.id)) candidates.push(task);
  }
  const baseIndex = new Map(baseTasks.map((task, index) => [task.id, index]));
  const graphIds = new Set(graph.nodes.map((node) => node.id));
  const picked = candidates
    .filter((task) => started.has(task.nodeId) && graphIds.has(task.nodeId))
    .sort((a, b) => {
      const ai = baseIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const bi = baseIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ai - bi;
    });
  const seen = new Set<string>();
  return picked.filter((task) => {
    if (seen.has(task.id)) return false;
    seen.add(task.id);
    return true;
  });
}

function applyNodeEdits(effective: EffectiveGraph, nodeEdits: UserEdits['nodes']): EffectiveGraph {
  if (Object.keys(nodeEdits).length === 0) return effective;
  return {
    ...effective,
    nodes: effective.nodes.map((node) => {
      const edit = nodeEdits[node.id];
      if (edit === undefined) return node;
      if (edit.minutes === undefined && edit.weight === undefined) return node;
      return {
        ...node,
        ...(edit.minutes === undefined ? {} : { minutes: edit.minutes }),
        ...(edit.weight === undefined ? {} : { weight: { ...node.weight, value: edit.weight } }),
      };
    }),
  };
}

async function buildPlanWithReads(args: {
  client: PoolClient;
  userId: string;
  courseId: string;
  graph: CourseGraph;
  state: UserStudyState;
  params: PlanParams;
  feedback: FeedbackSets;
  explicitLockedTasks: PlanTask[] | undefined;
  today: string;
}): Promise<Plan> {
  const { client, userId, courseId, graph, state, params, feedback, explicitLockedTasks, today } =
    args;
  const effective = applyNodeEdits(resolveEffectiveGraph(graph, state.edits, params), state.edits.nodes);
  const assets = await loadAssetSnapshot(
    client,
    courseId,
    graph.nodes.map((node) => node.id),
  );
  const selectInput: SelectInput = {
    graph: effective,
    nodeStates: state.nodeStates,
    done: state.done,
    params,
    budgetRemaining: 0,
    forcedInclude: state.edits.forcedInclude,
  };
  const baseScheduled = planSchedule({
    input: selectInput,
    dailyBudget: state.dailyBudget,
    params,
    ...(explicitLockedTasks === undefined ? {} : { lockedTasks: explicitLockedTasks }),
    selfcheckFailed: feedback.selfcheckFailed,
  });
  let scheduled = baseScheduled;
  if (explicitLockedTasks === undefined) {
    const implicit = await deriveImplicitLockedTasks(client, {
      userId,
      courseId,
      graph,
      state,
      today,
      baseTasks: baseScheduled.tasks,
    });
    if (implicit.length > 0) {
      scheduled = planSchedule({
        input: selectInput,
        dailyBudget: state.dailyBudget,
        params,
        lockedTasks: implicit,
        selfcheckFailed: feedback.selfcheckFailed,
      });
    }
  }
  const tasks = enrichTasks(scheduled.tasks, assets);
  const plan = designPlan({
    graph: effective,
    plan: { ...scheduled, tasks },
    state,
    params,
    selfcheckFailed: feedback.selfcheckFailed,
    misunderstood: feedback.misunderstood,
  });
  return PlanSchema.parse(plan);
}

async function persistState(
  client: PoolClient,
  userId: string,
  courseId: string,
  state: UserStudyState,
  now: Date,
): Promise<void> {
  await client.query(
    `insert into api.user_study_state(user_id, course_id, state, updated_at)
     values ($1, $2, $3::jsonb, $4)
     on conflict (user_id, course_id)
     do update set state = excluded.state, updated_at = excluded.updated_at`,
    [userId, courseId, JSON.stringify(state), now],
  );
  const nodeIds = Object.keys(state.nodeStates);
  if (nodeIds.length === 0) return;
  const existing = await client.query<{ id: string }>(
    'select id from public.nodes where course_id = $1 and id = any($2::text[])',
    [courseId, nodeIds],
  );
  const allowed = new Set(existing.rows.map((row) => row.id));
  for (const [nodeId, nodeState] of Object.entries(state.nodeStates)) {
    if (!allowed.has(nodeId)) continue;
    const parsedAt = new Date(nodeState.updatedAt);
    const updatedAt = Number.isNaN(parsedAt.getTime()) ? now : parsedAt;
    await client.query(
      `insert into public.user_node_state(user_id, course_id, node_id, p, source, updated_at)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (user_id, course_id, node_id)
       do update set p = excluded.p, source = excluded.source, updated_at = excluded.updated_at`,
      [userId, courseId, nodeId, nodeState.p, nodeState.source, updatedAt],
    );
  }
}

async function persistPlanArtifacts(
  client: PoolClient,
  args: {
    userId: string;
    courseId: string;
    state: UserStudyState;
    params: PlanParams;
    plan: Plan;
    persistFeedback: FeedbackPersist;
    now: Date;
  },
): Promise<void> {
  const { userId, courseId, state, params, plan, persistFeedback, now } = args;
  await persistState(client, userId, courseId, state, now);
  await writeFeedback(client, userId, courseId, persistFeedback);

  const nodeIds = plan.design.judgments.map((judgment) => judgment.nodeId);
  const knownNodes = await client.query<{ id: string }>(
    'select id from public.nodes where course_id = $1 and id = any($2::text[])',
    [courseId, nodeIds.length === 0 ? [] : nodeIds],
  );
  const known = new Set(knownNodes.rows.map((row) => row.id));
  await client.query('delete from public.diagram_judgments where course_id = $1', [courseId]);
  for (const judgment of plan.design.judgments) {
    if (!known.has(judgment.nodeId)) continue;
    await client.query(
      `insert into public.diagram_judgments(course_id, node_id, confusion, factors, required)
       values ($1, $2, $3, $4::jsonb, $5)`,
      [
        courseId,
        judgment.nodeId,
        judgment.confusion,
        JSON.stringify(judgment.factors),
        judgment.diagram === 'required',
      ],
    );
  }

  const planId = `p_${randomUUID()}`;
  await client.query(
    `insert into public.plans(id, course_id, user_id, params, payload, engine_version, created_at)
     values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, clock_timestamp())`,
    [planId, courseId, userId, JSON.stringify(params), JSON.stringify(plan), PLAN_ENGINE_VERSION],
  );
  await client.query(
    `delete from public.plans
     where user_id = $1 and course_id = $2
       and id not in (
         select id from public.plans
         where user_id = $1 and course_id = $2
         order by created_at desc, id desc
         limit $3
       )`,
    [userId, courseId, PLAN_HISTORY_LIMIT],
  );
}

export function registerPlanRoutes(app: FastifyInstance, deps: PlanRouteDeps): void {
  const { pool, now } = deps;

  async function assertCourseOwned(
    client: PoolClient,
    userId: string,
    courseId: string,
  ): Promise<void> {
    const res = await client.query('select id from public.courses where id = $1 and user_id = $2', [
      courseId,
      userId,
    ]);
    if (res.rowCount === 0) throw NOT_FOUND();
  }

  app.post('/api/v1/courses/:id/plan', async (request, reply) => {
    const userId = requestUser(request);
    const paramsInput = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const body = parseInput(PlanBodySchema, request.body);
    if (body.state.courseId !== paramsInput.id) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'state.courseId 与路径不一致', false);
    }
    const today = body.today ?? now().toISOString().slice(0, 10);
    const plan = await withUserContext(pool, userId, async (client) => {
      await assertCourseOwned(client, userId, paramsInput.id);
      const graph = await loadGraph(client, paramsInput.id);
      const storedFeedback = await readStoredFeedback(client, userId, paramsInput.id);
      const feedback = resolveFeedback(storedFeedback, graph, body);
      if (body.lockedTasks !== undefined) validateLockedTasks(body.lockedTasks, graph);
      const computed = await buildPlanWithReads({
        client,
        userId,
        courseId: paramsInput.id,
        graph,
        state: body.state,
        params: body.params,
        feedback: feedback.sets,
        explicitLockedTasks: body.lockedTasks,
        today,
      });
      await persistPlanArtifacts(client, {
        userId,
        courseId: paramsInput.id,
        state: body.state,
        params: body.params,
        plan: computed,
        persistFeedback: feedback.persist,
        now: now(),
      });
      return computed;
    });
    return reply.send(plan);
  });

  app.post('/api/v1/courses/:id/plan/dry-run', async (request, reply) => {
    const userId = requestUser(request);
    const paramsInput = parseInput(z.object({ id: z.string().min(1) }), request.params);
    const body = parseInput(DryRunBodySchema, request.body);
    if (body.state !== undefined && body.state.courseId !== paramsInput.id) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'state.courseId 与路径不一致', false);
    }
    const today = body.today ?? now().toISOString().slice(0, 10);
    const preview = await withUserContext(pool, userId, async (client) => {
      await assertCourseOwned(client, userId, paramsInput.id);
      const graph = await loadGraph(client, paramsInput.id);
      const baseState =
        body.state ?? (await loadStoredState(client, userId, paramsInput.id)) ?? defaultState(paramsInput.id);
      const state: UserStudyState = {
        ...baseState,
        edits: mergeEdits(baseState.edits, body.edit),
      };
      const params = body.params ?? paramsFromState(state);
      const storedFeedback = await readStoredFeedback(client, userId, paramsInput.id);
      const feedback = resolveFeedback(storedFeedback, graph, body);
      if (body.lockedTasks !== undefined) validateLockedTasks(body.lockedTasks, graph);
      const computed = await buildPlanWithReads({
        client,
        userId,
        courseId: paramsInput.id,
        graph,
        state,
        params,
        feedback: feedback.sets,
        explicitLockedTasks: body.lockedTasks,
        today,
      });
      return computed;
    });
    return reply.send(PlanDryRunSchema.parse({ ...preview, dryRun: true as const }));
  });
}
