/**
 * API-03 集成验收测试（真实 Postgres + 真实 HTTP 入口）。
 *
 * 默认 `pnpm test` 跳过；设置 `EXAMGRAPH_PG_TEST=1` 且本机 Postgres 可连时运行。
 * 测试开始前自动应用 `packages/db/drizzle` 迁移，结束后清理本文件创建的用户。
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { z } from 'zod';
import {
  CourseGraphSchema,
  PlanSchema,
  UserStudyStateSchema,
} from '@examgraph/schema';
import type {
  CourseGraph,
  KnowledgeNode,
  NodeType,
  Plan,
  PlanParams,
  UserStudyState,
} from '@examgraph/schema';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildServer } from './server.js';
import { MemoryObjectStore } from './storage.js';

const PG_TEST = process.env['EXAMGRAPH_PG_TEST'] === '1';
const envUrl = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
  .match(/^DATABASE_URL=(.+)$/m)?.[1]
  ?.trim();
if (envUrl === undefined) throw new Error('expected DATABASE_URL in .env.example');
const DATABASE_URL: string = process.env['EXAMGRAPH_TEST_DATABASE_URL'] ?? envUrl;
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../packages/db/drizzle', import.meta.url));
const pool = new Pool({ connectionString: DATABASE_URL });

beforeAll(async () => {
  if (!PG_TEST) return;
  const db = drizzle(DATABASE_URL);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();
});

afterAll(async () => {
  await pool.end();
});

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

const DAYS = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];

interface NodeIds {
  a: string;
  b: string;
  c: string;
  d: string;
  e: string;
  edge: string;
  doc: string;
}

function makeIds(tag = ''): NodeIds {
  const s = `${tag}${randomUUID().slice(0, 8)}`;
  return {
    a: `nA_${s}`,
    b: `nB_${s}`,
    c: `nC_${s}`,
    d: `nD_${s}`,
    e: `nE_${s}`,
    edge: `eAB_${s}`,
    doc: `doc_${s}`,
  };
}

function makeNode(
  id: string,
  docId: string,
  nodeType: NodeType,
  difficulty: 1 | 2 | 3 | 4 | 5,
  minutes: number,
  weightValue: number,
): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `节点 ${id}`,
    summary: '',
    nodeType,
    difficulty,
    pageSpan: { docId, from: 1, to: 1 },
    minutes,
    weight: {
      value: weightValue,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId, page: 1, blocks: [`b_${id}`] }],
    terms: [],
  };
}

function makeGraph(courseId: string, ids: NodeIds): CourseGraph {
  return {
    schemaVersion: 2,
    courseId,
    name: 'API-03 计划测试图谱',
    license: 'user-upload-private',
    docs: [
      {
        docId: ids.doc,
        name: 'plan.pdf',
        kind: 'pdf',
        pages: 1,
        sha256: 'plan-sha',
        layoutMismatch: false,
      },
    ],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: [
      makeNode(ids.a, ids.doc, 'concept', 2, 20, 30),
      makeNode(ids.b, ids.doc, 'calculation', 5, 70, 30),
      makeNode(ids.c, ids.doc, 'concept', 3, 30, 15),
      makeNode(ids.d, ids.doc, 'concept', 1, 15, 15),
      makeNode(ids.e, ids.doc, 'concept', 5, 90, 10),
    ],
    edges: [
      {
        id: ids.edge,
        source: ids.a,
        target: ids.b,
        type: 'hard',
        confidence: 0.9,
        why: '先修',
        evidence: [{ docId: ids.doc, page: 1, blocks: [`b_${ids.a}`] }],
        origin: 'llm',
      },
    ],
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
}

function makeState(
  courseId: string,
  overrides: Partial<UserStudyState> = {},
): UserStudyState {
  return {
    schemaVersion: 2,
    courseId,
    target: 80,
    dailyBudget: DAYS.map((date) => ({ date, minutes: 90 })),
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {},
    progress: {},
    ...overrides,
  };
}

describe.runIf(PG_TEST)('API-03 真实入口集成验收', () => {
  const apps: FastifyInstance[] = [];
  const users: string[] = [];

  function newUser(tag = 'plan'): string {
    const userId = `u_${tag}_${randomUUID()}`;
    users.push(userId);
    return userId;
  }

  function auth(userId: string): Record<string, string> {
    return { authorization: `Bearer ${userId}` };
  }

  const FIXED_NOW = new Date('2026-12-15T10:00:00.000Z');

  function makeApp(now: () => Date = () => FIXED_NOW): FastifyInstance {
    const app = buildServer({
      pool,
      objectStore: new MemoryObjectStore(),
      logger: false,
      now,
    });
    apps.push(app);
    return app;
  }

  async function createCourse(app: FastifyInstance, userId: string, name = '计划课程'): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { ...auth(userId), 'content-type': 'application/json' },
      payload: JSON.stringify({ name, licenseAck: true }),
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json<{ courseId: string }>().courseId;
  }

  async function seedGraph(courseId: string, graph: CourseGraph): Promise<void> {
    const parsed = CourseGraphSchema.parse(graph);
    await pool.query(
      `insert into api.course_graphs(course_id, graph) values ($1, $2::jsonb)
       on conflict (course_id) do update set graph = excluded.graph, updated_at = now()`,
      [courseId, JSON.stringify(parsed)],
    );
    for (const node of parsed.nodes) {
      await pool.query(
        `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
         values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb)`,
        [
          node.id,
          courseId,
          node.chapterId,
          node.title,
          node.nodeType,
          node.difficulty,
          node.minutes,
          JSON.stringify(node.weight),
          JSON.stringify(node.evidence),
          JSON.stringify(node.terms),
        ],
      );
    }
  }

  async function setupCourse(
    app: FastifyInstance,
    userId: string,
    options: { name?: string; tag?: string } = {},
  ): Promise<{ courseId: string; ids: NodeIds; graph: CourseGraph }> {
    const courseId = await createCourse(app, userId, options.name ?? '计划课程');
    const ids = makeIds(options.tag ?? '');
    const graph = makeGraph(courseId, ids);
    await seedGraph(courseId, graph);
    return { courseId, ids, graph };
  }

  async function postPlan(
    app: FastifyInstance,
    userId: string,
    courseId: string,
    body: Record<string, unknown>,
  ) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/plan`,
      headers: { ...auth(userId), 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });
  }

  async function postDryRun(
    app: FastifyInstance,
    userId: string,
    courseId: string,
    body: Record<string, unknown>,
  ) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/plan/dry-run`,
      headers: { ...auth(userId), 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });
  }

  async function snapshotStores(userId: string, courseId: string) {
    const plans = await pool.query(
      `select id, params, payload, engine_version, created_at from public.plans
       where user_id = $1 and course_id = $2 order by id`,
      [userId, courseId],
    );
    const state = await pool.query(
      'select state, updated_at from api.user_study_state where user_id = $1 and course_id = $2',
      [userId, courseId],
    );
    const nodeStates = await pool.query(
      'select node_id, p, source, updated_at from public.user_node_state where user_id = $1 order by node_id',
      [userId],
    );
    const judgments = await pool.query(
      `select course_id, node_id, confusion, factors, required from public.diagram_judgments
       where course_id = $1 order by node_id`,
      [courseId],
    );
    const feedback = await pool.query(
      `select node_id, kind, updated_at from api.plan_feedback
       where user_id = $1 and course_id = $2 order by kind, node_id`,
      [userId, courseId],
    );
    const jobs = await pool.query(
      'select id, status, checkpoint from public.jobs where course_id = $1 order by id',
      [courseId],
    );
    const events = await pool.query(
      `select e.id, e.node_id, e.action, e.at from public.learning_events e
       join public.nodes n on n.course_id = e.course_id and n.id = e.node_id where e.user_id = $1 and n.course_id = $2 order by e.id`,
      [userId, courseId],
    );
    return {
      plans: plans.rows,
      state: state.rows,
      nodeStates: nodeStates.rows,
      judgments: judgments.rows,
      feedback: feedback.rows,
      jobs: jobs.rows,
      events: events.rows,
    };
  }

  afterEach(async () => {
    for (const app of apps.splice(0)) {
      try {
        await app.close();
      } catch {
        // 已关闭
      }
    }
    const ids = users.splice(0);
    if (ids.length > 0) {
      await pool.query('delete from public.users where id = any($1::text[])', [ids]);
    }
  });

  it('AC1 dry-run 返回 dryRun 标记预览且不写任何存储，成环返回环路径', async () => {
    const app = makeApp();
    const user = newUser('ac1');
    const { courseId, ids } = await setupCourse(app, user);
    const graphNodes = [ids.a, ids.b, ids.c, ids.d, ids.e];

    await pool.query(
      `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
       values ($1, $2, 'lec-hash', '{}'::jsonb, 1, 'verified')`,
      [courseId, ids.a],
    );
    await pool.query(
      `insert into public.audio_assets(hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
       values ($1, $2, $3, 'voice', 'audio/a.mp3', 1000, '[]'::jsonb)`,
      [`audio_${ids.a}`, courseId, ids.a],
    );
    await pool.query(
      `insert into public.jobs(id, kind, course_id, status, progress)
       values ($1, 'graph', $2, 'queued', 0)`,
      [`j_${ids.a}`, courseId],
    );

    const state = makeState(courseId, {
      nodeStates: {
        [ids.a]: { p: 0.55, source: 'manual', updatedAt: '2026-12-15T09:00:00.000Z' },
      },
    });
    const first = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      selfcheckFailed: [ids.c],
    });
    expect(first.statusCode, first.body).toBe(200);
    expect(PlanSchema.safeParse(first.json()).success).toBe(true);

    const before = await snapshotStores(user, courseId);
    expect(before.plans.length).toBe(1);
    expect(before.judgments.length).toBeGreaterThan(0);
    expect(before.feedback.length).toBe(1);
    expect(before.state.length).toBe(1);
    expect(before.nodeStates.length).toBe(1);
    expect(before.jobs.length).toBe(1);

    const dryRes = await postDryRun(app, user, courseId, {
      edit: { edges: { [ids.edge]: { action: 'delete' } } },
    });
    expect(dryRes.statusCode, dryRes.body).toBe(200);
    const dryBody = dryRes.json<Record<string, unknown>>();
    expect(dryBody['dryRun']).toBe(true);
    expect(PlanDryRunSchema.safeParse(dryBody).success).toBe(true);
    const after = await snapshotStores(user, courseId);
    expect(after).toEqual(before);

    // 改边/纳入叠加预览：使用显式状态与参数也可预览且仍不落库
    const dry2 = await postDryRun(app, user, courseId, {
      edit: { forcedInclude: [ids.e] },
      state: {
        ...state,
        target: 90,
        nodeStates: {
          [ids.b]: { p: 0.3, source: 'manual', updatedAt: '2026-12-15T09:00:00.000Z' },
        },
      },
      params: BASE_PARAMS,
      selfcheckFailed: [ids.b],
    });
    expect(dry2.statusCode, dry2.body).toBe(200);
    expect(dry2.json<{ dryRun: boolean }>().dryRun).toBe(true);
    expect(await snapshotStores(user, courseId)).toEqual(before);

    // 成环拒绝并返回闭合环路径
    const cycleRes = await postDryRun(app, user, courseId, {
      edit: {
        addedEdges: [
          {
            id: `rev_${ids.a}`,
            source: ids.b,
            target: ids.a,
            type: 'hard',
            confidence: 1,
            why: '反向新增',
            evidence: [],
            origin: 'user',
          },
        ],
      },
    });
    expect(cycleRes.statusCode, cycleRes.body).toBe(400);
    const cycleBody = cycleRes.json<{
      error: { code: string; retryable: boolean; details: { reason: string; cycle: string[] } };
    }>();
    expect(cycleBody.error.code).toBe('INVALID_PAYLOAD');
    expect(cycleBody.error.retryable).toBe(false);
    expect(cycleBody.error.details.reason).toBe('cycle');
    const cycle = cycleBody.error.details.cycle;
    expect(cycle.length).toBeGreaterThanOrEqual(3);
    expect(cycle[0]).toBe(cycle.at(-1));
    expect(cycle).toContain(ids.a);
    expect(cycle).toContain(ids.b);
    expect(await snapshotStores(user, courseId)).toEqual(before);

    // 只读检查之上：dry-run 未新增计划/判定/反馈/任务/事件
    expect(before.plans.length).toBe(1);
    expect(before.jobs.length).toBe(1);
    expect(before.events.length).toBe(0);
    expect(graphNodes).toHaveLength(5);
  });

  it('AC2 同一图谱、状态、参数、锁定与资产快照重放相同 Plan；反馈持久化可清除', async () => {
    const app = makeApp();
    const user = newUser('ac2');
    const { courseId, ids } = await setupCourse(app, user);

    await pool.query(
      `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
       values ($1, $2, 'lec-hash', '{}'::jsonb, 1, 'verified')`,
      [courseId, ids.a],
    );
    await pool.query(
      `insert into public.audio_assets(hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
       values ($1, $2, $3, 'voice', 'audio/a.mp3', 1000, '[]'::jsonb)`,
      [`audio_${ids.a}`, courseId, ids.a],
    );

    const state = makeState(courseId);
    const baselineRes = await postPlan(app, user, courseId, { state, params: BASE_PARAMS });
    expect(baselineRes.statusCode, baselineRes.body).toBe(200);
    const baseline = baselineRes.json<Plan>();
    expect(baseline.tasks.length).toBeGreaterThan(0);
    const aTask = baseline.tasks.find((task) => task.nodeId === ids.a);
    const cTask = baseline.tasks.find((task) => task.nodeId === ids.c);
    const dTask = baseline.tasks.find((task) => task.nodeId === ids.d);
    expect(aTask?.lectureStatus).toBe('ready');
    expect(aTask?.audioStatus).toBe('ready');
    expect(cTask?.lectureStatus).toBe('pending');
    expect(dTask).toBeDefined();
    const locked = dTask === undefined ? [] : [dTask];

    const body = {
      state,
      params: BASE_PARAMS,
      lockedTasks: locked,
      selfcheckFailed: [ids.c],
      misunderstood: [ids.b],
      today: '2026-12-15',
    };
    const first = await postPlan(app, user, courseId, body);
    expect(first.statusCode, first.body).toBe(200);
    const second = await postPlan(app, user, courseId, body);
    expect(second.statusCode, second.body).toBe(200);
    expect(second.body).toBe(first.body);
    const planA = first.json<Plan>();
    const planB = second.json<Plan>();
    expect(PlanSchema.safeParse(planA).success).toBe(true);
    expect(planB).toEqual(planA);
    if (dTask !== undefined) {
      expect(planA.tasks.some((task) => task.id === dTask.id)).toBe(true);
    }
    const judgeC = planA.design.judgments.find((j) => j.nodeId === ids.c);
    const judgeB = planA.design.judgments.find((j) => j.nodeId === ids.b);
    expect(judgeC?.factors.penalty).toBe(0.25);
    expect(judgeB?.factors.penalty).toBe(0.25);

    // 省略反馈字段时沿用服务端已存反馈（跨设备/跨请求）；再显式传 [] 清除
    const noFeedback = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      lockedTasks: locked,
      today: '2026-12-15',
    });
    expect(noFeedback.statusCode, noFeedback.body).toBe(200);
    const persisted = noFeedback.json<Plan>();
    expect(persisted.design.judgments.find((j) => j.nodeId === ids.c)?.factors.penalty).toBe(0.25);
    expect(persisted.design.judgments.find((j) => j.nodeId === ids.b)?.factors.penalty).toBe(0.25);
    expect(JSON.stringify(persisted)).toBe(JSON.stringify(planA));

    const cleared = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      lockedTasks: locked,
      selfcheckFailed: [],
      misunderstood: [],
      today: '2026-12-15',
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    const clearedPlan = cleared.json<Plan>();
    expect(clearedPlan.design.judgments.find((j) => j.nodeId === ids.c)?.factors.penalty).toBe(0);
    expect(clearedPlan.design.judgments.find((j) => j.nodeId === ids.b)?.factors.penalty).toBe(0);
    const fbRows = await pool.query<{ n: number }>(
      'select count(*)::int as n from api.plan_feedback where user_id=$1 and course_id=$2',
      [user, courseId],
    );
    expect(fbRows.rows[0]?.n).toBe(0);

    // 状态写回与用户节点状态同步：plan 请求中的完整 state 落库
    const stateRows = await pool.query<{ state: unknown }>(
      'select state from api.user_study_state where user_id=$1 and course_id=$2',
      [user, courseId],
    );
    expect(UserStudyStateSchema.safeParse(stateRows.rows[0]?.state).success).toBe(true);
    const storedPlans = await pool.query<{
      params: unknown;
      engine_version: string;
    }>(
      `select params, engine_version from public.plans
       where user_id=$1 and course_id=$2 order by created_at desc, id desc limit 1`,
      [user, courseId],
    );
    expect(storedPlans.rows[0]?.engine_version).toBe('@examgraph/engine@0.1.0');
    expect(storedPlans.rows[0]?.params).toEqual(BASE_PARAMS);
  });

  it('状态/进度/学习事件驱动今日已开始任务锁定，显式锁定任务在紧张预算下保留', async () => {
    const app = makeApp();
    const user = newUser('lock');
    const { courseId, ids } = await setupCourse(app, user);
    const state = makeState(courseId);

    const initial = await postPlan(app, user, courseId, { state, params: BASE_PARAMS });
    expect(initial.statusCode, initial.body).toBe(200);
    const initialPlan = initial.json<Plan>();
    const cTask = initialPlan.tasks.find((task) => task.nodeId === ids.c);
    expect(cTask).toBeDefined();

    // 学习事件记录今日开始 N.d；状态进度记录 N.c 已开始
    const evRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/events`,
      headers: { ...auth(user), 'content-type': 'application/json' },
      payload: JSON.stringify([
        {
          id: 'ev-lock-1',
          userId: user,
          courseId,
          nodeId: ids.d,
          mode: 'read',
          action: 'open',
          seconds: 5,
          at: '2026-12-15T09:00:00.000Z',
        },
      ]),
    });
    expect(evRes.statusCode, evRes.body).toBe(204);

    const tightState = makeState(courseId, {
      dailyBudget: [{ date: '2026-12-16', minutes: 30 }],
      progress: { [ids.c]: { mode: 'read', sectionId: 'sec-1' } },
    });
    // 先通过 API-01 状态写入（增量）留下进度，再由 plan 请求完整状态
    const statePatch = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/state`,
      headers: { ...auth(user), 'content-type': 'application/json' },
      payload: JSON.stringify({ progress: { [ids.c]: { mode: 'read', sectionId: 'sec-1' } } }),
    });
    expect(statePatch.statusCode).toBe(200);
    const stored = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/state`,
      headers: auth(user),
    });
    expect(stored.statusCode).toBe(200);
    const fetchedState = UserStudyStateSchema.parse(stored.json());

    const lockedRes = await postPlan(app, user, courseId, {
      state: { ...tightState, progress: fetchedState.progress },
      params: BASE_PARAMS,
      today: '2026-12-15',
    });
    expect(lockedRes.statusCode, lockedRes.body).toBe(200);
    const lockedPlan = lockedRes.json<Plan>();
    expect(lockedPlan.tasks.some((task) => task.nodeId === ids.c)).toBe(true);
    expect(lockedPlan.tasks.some((task) => task.nodeId === ids.d)).toBe(true);

    // 已完成节点即使今日有事件/进度也不再锁定；未完成且已开始的节点继续保留
    const doneRes = await postPlan(app, user, courseId, {
      state: makeState(courseId, {
        dailyBudget: [{ date: '2026-12-16', minutes: 30 }],
        progress: { [ids.c]: { mode: 'read' } },
        done: [ids.d],
      }),
      params: BASE_PARAMS,
      today: '2026-12-15',
    });
    expect(doneRes.statusCode, doneRes.body).toBe(200);
    const donePlan = doneRes.json<Plan>();
    expect(donePlan.tasks.some((task) => task.nodeId === ids.c)).toBe(true);
    expect(donePlan.tasks.some((task) => task.nodeId === ids.d)).toBe(false);

    // 显式 lockedTasks 传入时原样保留（即使预算极紧）
    const explicitRes = await postPlan(app, user, courseId, {
      state: makeState(courseId, { dailyBudget: [{ date: '2026-12-16', minutes: 30 }] }),
      params: BASE_PARAMS,
      lockedTasks: [cTask as NonNullable<typeof cTask>],
      today: '2026-12-15',
    });
    expect(explicitRes.statusCode, explicitRes.body).toBe(200);
    const explicitPlan = explicitRes.json<Plan>();
    expect(explicitPlan.tasks.some((task) => task.id === cTask?.id && task.nodeId === ids.c)).toBe(
      true,
    );
  });

  it('AC3 diagramQueue 为选入制图节点在学习顺序中的去重子序列', async () => {
    const app = makeApp();
    const user = newUser('ac3');
    const { courseId, ids } = await setupCourse(app, user);
    const res = await postPlan(app, user, courseId, {
      state: makeState(courseId),
      params: BASE_PARAMS,
    });
    expect(res.statusCode, res.body).toBe(200);
    const plan = res.json<Plan>();
    expect(PlanSchema.safeParse(plan).success).toBe(true);

    const orderedNodeIds = [
      ...new Set(
        [...plan.tasks].sort((a, b) => a.day - b.day).map((task) => task.nodeId),
      ),
    ];
    const judgmentById = new Map(plan.design.judgments.map((j) => [j.nodeId, j]));
    expect(judgmentById.size).toBe(new Set(plan.design.judgments.map((j) => j.nodeId)).size);

    // 有非制图任务
    const nonDiagramSelected = orderedNodeIds.filter(
      (id) => judgmentById.get(id)?.diagram === 'none',
    );
    expect(nonDiagramSelected.length).toBeGreaterThan(0);

    // 跨日拆分节点：同一节点出现多个任务且分布在多天（拆分任务共用同一判定）
    const splitNodeIds = orderedNodeIds.filter(
      (id) => plan.tasks.filter((task) => task.nodeId === id).length > 1,
    );
    expect(splitNodeIds).toContain(ids.b);
    expect(splitNodeIds).toContain(ids.e);
    const eDays = new Set(plan.tasks.filter((task) => task.nodeId === ids.e).map((task) => task.day));
    expect(eDays.size, '节点 e 应跨日拆分').toBeGreaterThan(1);
    const eTasks = plan.tasks.filter((task) => task.nodeId === ids.e);
    expect(eTasks.map((task) => task.kind).sort()).toEqual(['core', 'practice']);
    const bTasks = plan.tasks.filter((task) => task.nodeId === ids.b);
    expect(bTasks.map((task) => task.kind).sort()).toEqual(['core', 'practice']);

    // 预期队列：按学习顺序（day 升序、同日任务数组顺序）去重后取获配制图节点
    const expectedQueue = orderedNodeIds.filter((id) => {
      const judgment = judgmentById.get(id);
      if (judgment === undefined) return false;
      if (judgment.diagram === 'none') return false;
      if (judgment.diagram === 'required') return true;
      // 本用例无 optional 档候选时不应出现 optional 分配歧义
      return false;
    });
    // 本图谱全部候选仅有 required/none 两档（diagramBudget=24 足够容纳）
    expect(plan.design.judgments.every((j) => j.diagram !== 'optional')).toBe(true);
    expect(plan.design.diagramQueue).toEqual(expectedQueue);
    expect(plan.design.diagramQueue).toEqual([ids.e, ids.b]);
    expect(new Set(plan.design.diagramQueue).size).toBe(plan.design.diagramQueue.length);
    expect(plan.design.diagramQueue.filter((id) => id === ids.b)).toHaveLength(1);
    expect(plan.design.diagramQueue.filter((id) => id === ids.e)).toHaveLength(1);
    const storedJudgments = await pool.query<{ node_id: string; required: boolean }>(
      'select node_id, required from public.diagram_judgments where course_id=$1 order by node_id',
      [courseId],
    );
    const requiredByStored = new Map(
      storedJudgments.rows.map((row) => [row.node_id, row.required]),
    );
    expect(requiredByStored.get(ids.b)).toBe(true);
    expect(requiredByStored.get(ids.e)).toBe(true);
    expect(requiredByStored.get(ids.a)).toBe(false);
    expect(requiredByStored.get(ids.c)).toBe(false);
    expect(requiredByStored.get(ids.d)).toBe(false);
    for (const judgment of plan.design.judgments) {
      expect(requiredByStored.get(judgment.nodeId)).toBe(judgment.diagram === 'required');
    }
  });

  it('计划接口校验、权限隔离与无图课程边界', async () => {
    const app = makeApp();
    const user = newUser('perm');
    const other = newUser('other');
    const { courseId, ids } = await setupCourse(app, user);
    const state = makeState(courseId);

    const unauth = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/plan`,
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ state, params: BASE_PARAMS }),
    });
    expect(unauth.statusCode).toBe(401);

    const mismatch = await postPlan(app, user, courseId, {
      state: makeState('another-course'),
      params: BASE_PARAMS,
    });
    expect(mismatch.statusCode, mismatch.body).toBe(400);
    expect(mismatch.json<{ error: { code: string } }>().error.code).toBe('INVALID_PAYLOAD');

    const dryMismatch = await postDryRun(app, user, courseId, {
      edit: {},
      state: makeState('another-course'),
    });
    expect(dryMismatch.statusCode, dryMismatch.body).toBe(400);
    expect(dryMismatch.json<{ error: { code: string } }>().error.code).toBe('INVALID_PAYLOAD');

    const invalidToday = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      today: '2026-02-30',
    });
    expect(invalidToday.statusCode, invalidToday.body).toBe(400);
    expect(invalidToday.json<{ error: { code: string } }>().error.code).toBe('INVALID_PAYLOAD');

    const unknownDependency = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      selfcheckFailed: ['unknown-node'],
    });
    expect(unknownDependency.statusCode, unknownDependency.body).toBe(400);
    const unknownLock = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      lockedTasks: [
        {
          id: 'bad-lock',
          nodeId: 'unknown-node',
          day: 1,
          minutes: 15,
          kind: 'core',
          gain: 0,
          floor: false,
          explain: {
            gain: 0,
            minutes: 15,
            prereqs: [],
            signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
            confidence: 0.8,
          },
          modes: ['read'],
          confusion: 0,
          diagram: 'none',
          lectureStatus: 'pending',
          audioStatus: 'none',
        },
      ],
    });
    expect(unknownLock.statusCode, unknownLock.body).toBe(400);
    const rowsAfterErrors = await pool.query<{ n: number }>(
      'select count(*)::int as n from public.plans where user_id=$1 and course_id=$2',
      [user, courseId],
    );
    expect(rowsAfterErrors.rows[0]?.n).toBe(0);

    // 创建但尚未产出图谱的课程：计划与 dry-run 均 404
    const emptyCourseId = await createCourse(app, user, '无图谱课程');
    const noGraph = await postPlan(app, user, emptyCourseId, {
      state: makeState(emptyCourseId),
      params: BASE_PARAMS,
    });
    expect(noGraph.statusCode).toBe(404);
    const dryNoGraph = await postDryRun(app, user, emptyCourseId, { edit: {} });
    expect(dryNoGraph.statusCode).toBe(404);

    // 跨账号访问他人课程：404 且不产生写入
    const crossPlan = await postPlan(app, other, courseId, { state, params: BASE_PARAMS });
    expect(crossPlan.statusCode).toBe(404);
    const crossDry = await postDryRun(app, other, courseId, { edit: {} });
    expect(crossDry.statusCode).toBe(404);
    const otherRows = await pool.query<{ n: number }>(
      'select count(*)::int as n from public.plans where user_id=$1',
      [other],
    );
    expect(otherRows.rows[0]?.n).toBe(0);

    // 重复 lockedTasks 任务 id 拒绝；body 含未知字段拒绝
    const baseline = await postPlan(app, user, courseId, { state, params: BASE_PARAMS });
    expect(baseline.statusCode, baseline.body).toBe(200);
    const baselinePlan = baseline.json<Plan>();
    const task = baselinePlan.tasks[0];
    expect(task).toBeDefined();
    if (task !== undefined) {
      const dup = await postPlan(app, user, courseId, {
        state,
        params: BASE_PARAMS,
        lockedTasks: [task, { ...task }],
      });
      expect(dup.statusCode, dup.body).toBe(400);
    }
    const unknownField = await postPlan(app, user, courseId, {
      state,
      params: BASE_PARAMS,
      extra: true,
    });
    expect(unknownField.statusCode, unknownField.body).toBe(400);

    // 计划写回 state 时同步所有已知节点掌握状态
    const stateWithNodes = makeState(courseId, {
      nodeStates: {
        [ids.a]: { p: 0.42, source: 'manual', updatedAt: '2026-12-15T09:30:00.000Z' },
        'unknown-node': { p: 0.9, source: 'manual', updatedAt: '2026-12-15T09:30:00.000Z' },
      },
    });
    const synced = await postPlan(app, user, courseId, {
      state: stateWithNodes,
      params: BASE_PARAMS,
    });
    expect(synced.statusCode, synced.body).toBe(200);
    const nodeRows = await pool.query<{ node_id: string; p: number; source: string }>(
      'select node_id, p, source from public.user_node_state where user_id=$1 order by node_id',
      [user],
    );
    expect(nodeRows.rows).toEqual([{ node_id: ids.a, p: 0.42, source: 'manual' }]);
    const storedState = await pool.query<{ state: unknown }>(
      'select state from api.user_study_state where user_id=$1 and course_id=$2',
      [user, courseId],
    );
    const parsedStored = UserStudyStateSchema.parse(storedState.rows[0]?.state);
    expect(parsedStored.nodeStates[ids.a]?.p).toBe(0.42);
    expect(parsedStored.nodeStates[ids.a]?.source).toBe('manual');

    // dry-run 未显式传 state 时读取服务端已存状态，并按 target 推导默认参数（60 → margin 5）
    const targetPatch = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/state`,
      headers: { ...auth(user), 'content-type': 'application/json' },
      payload: JSON.stringify({ target: 60 }),
    });
    expect(targetPatch.statusCode, targetPatch.body).toBe(200);
    const dryState = await postDryRun(app, user, courseId, { edit: {} });
    expect(dryState.statusCode, dryState.body).toBe(200);
    const dryStatePlan = dryState.json<Plan & { dryRun: boolean }>();
    expect(dryStatePlan.dryRun).toBe(true);
    expect(dryStatePlan.expected.target).toBe(60);
    expect(dryStatePlan.expected.threshold).toBe(65);
    expect(dryStatePlan.tasks.length).toBeGreaterThan(0);
  });

  it('AC4 每用户每课程仅保留最近 20 份计划，另一门课程历史完整', async () => {
    const app = makeApp();
    const user = newUser('ac4');
    const courseA = await setupCourse(app, user, { name: '课程 A', tag: 'a' });
    const courseB = await setupCourse(app, user, { name: '课程 B', tag: 'b' });

    const bPayloads: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const state = makeState(courseB.courseId, {
        nodeStates: {
          [courseB.ids.a]: {
            p: (i + 1) / 100,
            source: 'manual',
            updatedAt: '2026-12-15T09:00:00.000Z',
          },
        },
      });
      const res = await postPlan(app, user, courseB.courseId, { state, params: BASE_PARAMS });
      expect(res.statusCode, res.body).toBe(200);
      bPayloads.push(JSON.stringify(res.json<Plan>()));
    }

    const aPayloads: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const state = makeState(courseA.courseId, {
        nodeStates: {
          [courseA.ids.a]: {
            p: i / 100,
            source: 'manual',
            updatedAt: '2026-12-15T09:00:00.000Z',
          },
        },
      });
      const res = await postPlan(app, user, courseA.courseId, { state, params: BASE_PARAMS });
      expect(res.statusCode, res.body).toBe(200);
      aPayloads.push(JSON.stringify(res.json<Plan>()));
    }
    expect(new Set(aPayloads).size).toBe(25);
    expect(new Set(bPayloads).size).toBe(3);

    const aRows = await pool.query<{ payload: unknown }>(
      `select payload from public.plans
       where user_id = $1 and course_id = $2
       order by created_at desc, id desc`,
      [user, courseA.courseId],
    );
    expect(aRows.rows.length).toBe(20);
    const storedA = aRows.rows.map((row) => JSON.parse(JSON.stringify(row.payload)) as unknown);
    expect(storedA).toEqual(aPayloads.slice(5).reverse().map((raw) => JSON.parse(raw) as unknown));

    const bRows = await pool.query<{ payload: unknown }>(
      `select payload from public.plans
       where user_id = $1 and course_id = $2
       order by created_at desc, id desc`,
      [user, courseB.courseId],
    );
    expect(bRows.rows.length).toBe(3);
    expect(bRows.rows.map((row) => JSON.parse(JSON.stringify(row.payload)) as unknown)).toEqual(
      [...bPayloads].reverse().map((raw) => JSON.parse(raw) as unknown),
    );

    const countAll = await pool.query<{ n: number }>(
      'select count(*)::int as n from public.plans where user_id = $1',
      [user],
    );
    expect(countAll.rows[0]?.n).toBe(23);
  });

  it('addMisunderstood 跨会话增量追加去重，不删除历史反馈，且拒绝非法 nodeId 与 dry-run 零写入', async () => {
    const app = makeApp();
    const user = newUser('addfb');
    const course = await setupCourse(app, user, { name: '增量反馈课程', tag: 'f' });
    const state = makeState(course.courseId);

    // 1. 会话 1 追加节点 a（同时验证 selfcheckFailed 独立保留）
    const r1 = await postPlan(app, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      selfcheckFailed: [course.ids.c],
      addMisunderstood: [course.ids.a],
    });
    expect(r1.statusCode, r1.body).toBe(200);
    const p1 = r1.json<Plan>();
    expect(p1.design.judgments.find((j) => j.nodeId === course.ids.a)?.factors.penalty).toBe(0.25);

    // 2. 新会话 2 仅传 addMisunderstood: [b]，不得删除 a 或 selfcheckFailed
    const app2 = makeApp();
    const r2 = await postPlan(app2, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      addMisunderstood: [course.ids.b],
    });
    expect(r2.statusCode, r2.body).toBe(200);
    // 重复追加已有节点 a，集合仍保持 [a, b] 去重
    const r2dup = await postPlan(app2, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      addMisunderstood: [course.ids.a],
    });
    expect(r2dup.statusCode, r2dup.body).toBe(200);
    const p2 = r2dup.json<Plan>();
    expect(p2.design.judgments.find((j) => j.nodeId === course.ids.a)?.factors.penalty).toBe(0.25);
    expect(p2.design.judgments.find((j) => j.nodeId === course.ids.b)?.factors.penalty).toBe(0.25);
    expect(p2.design.judgments.find((j) => j.nodeId === course.ids.c)?.factors.penalty).toBe(0.25);

    const rows = await pool.query<{ node_id: string; kind: string }>(
      `select node_id, kind from api.plan_feedback
       where user_id = $1 and course_id = $2
       order by kind asc, node_id asc`,
      [user, course.courseId],
    );
    expect(rows.rows).toEqual([
      { node_id: course.ids.a, kind: 'misunderstood' },
      { node_id: course.ids.b, kind: 'misunderstood' },
      { node_id: course.ids.c, kind: 'selfcheck_failed' },
    ]);

    // 3. dry-run 带 addMisunderstood 仅预览，不落库
    const dryRes = await app2.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/plan/dry-run`,
      headers: { authorization: `Bearer ${user}` },
      payload: { edit: {}, addMisunderstood: [course.ids.d] },
    });
    expect(dryRes.statusCode, dryRes.body).toBe(200);
    expect(
      dryRes.json<Plan>().design.judgments.find((j) => j.nodeId === course.ids.d)?.factors.penalty,
    ).toBe(0.25);
    const afterDry = await pool.query<{ node_id: string }>(
      `select node_id from api.plan_feedback
       where user_id = $1 and course_id = $2 and kind = 'misunderstood'
       order by node_id asc`,
      [user, course.courseId],
    );
    expect(afterDry.rows.map((r) => r.node_id)).toEqual([course.ids.a, course.ids.b]);

    // 4. 非法节点 ID → 400 且不改变已有集合
    const badRes = await postPlan(app2, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      addMisunderstood: ['unknown_node_xyz'],
    });
    expect(badRes.statusCode).toBe(400);
    const afterBad = await pool.query<{ node_id: string }>(
      `select node_id from api.plan_feedback
       where user_id = $1 and course_id = $2 and kind = 'misunderstood'
       order by node_id asc`,
      [user, course.courseId],
    );
    expect(afterBad.rows.map((r) => r.node_id)).toEqual([course.ids.a, course.ids.b]);
  });

  it('addSelfcheckFailed 跨会话增量追加去重，不删除历史反馈，且拒绝非法 nodeId 与 dry-run 零写入', async () => {
    const app = makeApp();
    const user = newUser('addsc');
    const course = await setupCourse(app, user, { name: '自检增量反馈课程', tag: 's' });
    const state = makeState(course.courseId);

    const r1 = await postPlan(app, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      misunderstood: [course.ids.c],
      addSelfcheckFailed: [course.ids.a],
    });
    expect(r1.statusCode, r1.body).toBe(200);
    expect(
      r1.json<Plan>().design.judgments.find((j) => j.nodeId === course.ids.a)?.factors.penalty,
    ).toBe(0.25);

    const app2 = makeApp();
    const r2 = await postPlan(app2, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      addSelfcheckFailed: [course.ids.b],
    });
    expect(r2.statusCode, r2.body).toBe(200);
    const r2dup = await postPlan(app2, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      addSelfcheckFailed: [course.ids.a],
    });
    expect(r2dup.statusCode, r2dup.body).toBe(200);

    const rows = await pool.query<{ node_id: string; kind: string }>(
      `select node_id, kind from api.plan_feedback
       where user_id = $1 and course_id = $2
       order by kind asc, node_id asc`,
      [user, course.courseId],
    );
    expect(rows.rows).toEqual([
      { node_id: course.ids.c, kind: 'misunderstood' },
      { node_id: course.ids.a, kind: 'selfcheck_failed' },
      { node_id: course.ids.b, kind: 'selfcheck_failed' },
    ]);

    const dryRes = await app2.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/plan/dry-run`,
      headers: { authorization: `Bearer ${user}` },
      payload: { edit: {}, addSelfcheckFailed: [course.ids.d] },
    });
    expect(dryRes.statusCode, dryRes.body).toBe(200);
    expect(
      dryRes.json<Plan>().design.judgments.find((j) => j.nodeId === course.ids.d)?.factors.penalty,
    ).toBe(0.25);
    const afterDry = await pool.query<{ node_id: string }>(
      `select node_id from api.plan_feedback
       where user_id = $1 and course_id = $2 and kind = 'selfcheck_failed'
       order by node_id asc`,
      [user, course.courseId],
    );
    expect(afterDry.rows.map((r) => r.node_id)).toEqual([course.ids.a, course.ids.b]);

    const badRes = await postPlan(app2, user, course.courseId, {
      state,
      params: BASE_PARAMS,
      addSelfcheckFailed: ['unknown_node_sc'],
    });
    expect(badRes.statusCode).toBe(400);
  });
});
