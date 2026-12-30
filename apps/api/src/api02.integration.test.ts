/**
 * API-02 集成验收测试（真实 Postgres + 真实 Fastify HTTP 入口）。
 *
 * 默认 `pnpm test` 跳过；设置 `EXAMGRAPH_PG_TEST=1` 且 Postgres 可连时运行。
 * 覆盖：
 * - AC1：图谱就绪后按主线（或无 Plan 时按权重降序）优先生成首批 5 节点（前 3 优先），记录时间戳并落库；
 * - AC2：未就绪返回 202 不阻塞（含跨课程并发读）、就绪返回 200 合法 Lecture（含 degraded）、跨账号 404；
 * - AC3：同节点并发重写去重仅 1 个在途任务与 1 次生成；完成后可再生成；失败保留旧讲义并可重试；
 * - 默认无 LLM 客户端时经 AGENT-08 真实降级产出合规原文大纲 Lecture；
 * - 月度 Token 配额耗尽返回 422 TOKEN_BUDGET_EXCEEDED，请求体严格校验。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { CourseGraphSchema, LectureSchema } from '@examgraph/schema';
import type { CourseGraph, DocPage, KnowledgeNode, Lecture, Plan } from '@examgraph/schema';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildServer } from './server.js';
import { enqueueLectureBatch, type LectureGenerator } from './routes/lectures.js';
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

function makeLecture(nodeId: string, label: string, status: Lecture['status'] = 'verified'): Lecture {
  const hash = createHash('sha256').update(`${nodeId}:${label}:${status}`).digest('hex');
  return LectureSchema.parse({
    nodeId,
    contentHash: hash,
    tldr: `${label} 一句话总结。`,
    outline: [
      {
        id: `${nodeId}-s1`,
        title: `${label} 核心概念`,
        body: `围绕 ${label} 介绍定义、前提条件和关键边界，方便对照原页快速掌握。`,
        evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
      },
      {
        id: `${nodeId}-s2`,
        title: `${label} 推导步骤`,
        body: `按照课上例题拆解 ${label} 的基本流程与每一步依赖关系。`,
        evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
      },
      {
        id: `${nodeId}-s3`,
        title: `${label} 考试要点`,
        body: `总结 ${label} 在常见题目中的考查方式及易混细节。`,
        evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
      },
    ],
    pitfalls: [`容易混淆 ${label} 的适用条件`, `忽略 ${label} 的单位与边界`],
    selfCheck: [
      `什么是 ${label}？`,
      `${label} 的前提条件有哪些？`,
      `如果条件改变，${label} 的结论如何变化？`,
    ],
    sourceCoverage: status === 'degraded' ? 0.4 : 0.85,
    status,
  });
}

function makeDocPage(docId: string, page: number, nodeTitle: string): DocPage {
  return {
    docId,
    page,
    kind: 'pptx',
    width: 1280,
    height: 720,
    hasTextLayer: true,
    blocks: [
      {
        id: 'b1',
        kind: 'text',
        role: 'body',
        text: `${nodeTitle} 定义与核心原理：IPv4 子网划分需要根据前缀长度计算主机位数与广播地址，并通过最长前缀匹配选择下一跳。`,
        bbox: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.3 },
        order: 1,
      },
      {
        id: 'b2',
        kind: 'text',
        role: 'body',
        text: `${nodeTitle} 计算步骤：先确定网络号，再减去网络地址与广播地址，最后核对边界条件与默认路由回退策略。`,
        bbox: { x0: 0.1, y0: 0.35, x1: 0.9, y1: 0.55 },
        order: 2,
      },
      {
        id: 'b3',
        kind: 'text',
        role: 'body',
        text: `${nodeTitle} 常见误区：不要把子网掩码与主机数量混淆，注意 /31 与 /32 的特殊约定。`,
        bbox: { x0: 0.1, y0: 0.6, x1: 0.9, y1: 0.8 },
        order: 3,
      },
    ],
  };
}

function makeNode(id: string, chapterId: string, weight: number, docId = 'doc_1'): KnowledgeNode {
  return {
    id,
    chapterId,
    title: `知识点 ${id}`,
    summary: `${id} 摘要`,
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { docId, from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: weight,
      confidence: 0.85,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId, page: 1, blocks: ['b1'] }],
    terms: [
      { term: 'IPv4', def: '互联网协议第四版' },
      { term: '子网划分', def: '按前缀划分网络与主机地址' },
    ],
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe.skipIf(!PG_TEST)('API-02 讲义接口与优先生成队列（真实 Postgres）', () => {
  const createdUsers: string[] = [];
  const servers: FastifyInstance[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()?.close();
    }
    if (createdUsers.length > 0) {
      await pool.query('delete from public.users where id = any($1::text[])', [createdUsers]);
      createdUsers.length = 0;
    }
  });

  function newUser(prefix: string): string {
    const id = `${prefix}_${randomUUID().slice(0, 8)}`;
    createdUsers.push(id);
    return id;
  }

  async function seedCourse(
    userId: string,
    weights: { key: string; weight: number }[],
    planNodeOrder?: string[],
  ) {
    const suffix = randomUUID().slice(0, 8);
    const courseId = `c_${suffix}`;
    const docId = `d_${suffix}`;
    const nodeIds = weights.map((item) => `n_${item.key}_${suffix}`);
    const nodes = weights.map((item, idx) =>
      makeNode(nodeIds[idx]!, idx < 3 ? 'ch1' : 'ch2', item.weight, docId),
    );
    const graph: CourseGraph = CourseGraphSchema.parse({
      schemaVersion: 2,
      courseId,
      name: `课程 ${suffix}`,
      license: 'personal',
      docs: [
        {
          docId,
          name: 'slides.pptx',
          kind: 'pptx',
          pages: 1,
          sha256: createHash('sha256').update(docId).digest('hex'),
          layoutMismatch: false,
        },
      ],
      chapters: [
        { id: 'ch1', title: '第一章', order: 0 },
        { id: 'ch2', title: '第二章', order: 1 },
      ],
      nodes,
      edges: [],
      exams: [],
      scope: [],
      homework: [],
      signalSummary: {
        examCount: 0,
        hasScope: false,
        hasHomework: false,
        overallConfidence: 'low',
      },
      pipeline: {
        promptVersion: 'test-v1',
        models: {},
        generatedAt: '2026-12-21T00:00:00.000Z',
      },
    });

    await pool.query(
      "insert into public.users(id, email) values($1, $2) on conflict (id) do nothing",
      [userId, `${userId}@example.test`],
    );
    await pool.query(
      "insert into public.courses(id, user_id, name, license, status) values($1, $2, $3, 'personal', 'ready')",
      [courseId, userId, graph.name],
    );
    await pool.query(
      "insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status) values($1, $2, 'pptx', 'slides.pptx', $3, 1, $4, 'ok')",
      [docId, courseId, graph.docs[0]!.sha256, `uploads/${courseId}/${docId}.pptx`],
    );
    await pool.query(
      'insert into public.doc_pages(doc_id, page, layout) values($1, 1, $2::jsonb)',
      [docId, JSON.stringify(makeDocPage(docId, 1, '路由转发'))],
    );
    for (const node of nodes) {
      await pool.query(
        `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
         values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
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
    await pool.query(
      'insert into api.course_graphs(course_id, graph) values($1, $2::jsonb)',
      [courseId, JSON.stringify(graph)],
    );

    if (planNodeOrder !== undefined) {
      const plan: Plan = {
        tasks: planNodeOrder.map((key, idx) => {
          const foundIdx = weights.findIndex((item) => item.key === key);
          return {
            id: `t_${idx}_${suffix}`,
            nodeId: nodeIds[foundIdx]!,
            day: idx + 1,
            minutes: 20,
            kind: 'core',
            gain: 5,
            floor: false,
            explain: {
              gain: 5,
              minutes: 20,
              prereqs: [],
              signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
              confidence: 0.85,
            },
            modes: ['read'],
            confusion: 0.2,
            diagram: 'none',
            lectureStatus: 'pending',
            audioStatus: 'none',
          };
        }),
        sprint: [],
        defer: [],
        expected: {
          before: 20,
          after: 75,
          target: 80,
          threshold: 80,
          feasible: false,
        },
        warnings: [],
        design: {
          judgments: [],
          diagramQueue: [],
          audioQueue: [],
          summary: {
            totalNodes: planNodeOrder.length,
            diagramRequired: 0,
            listenFirst: 0,
          },
        },
      };
      await pool.query(
        `insert into public.plans(id, course_id, user_id, params, payload, engine_version)
         values($1, $2, $3, '{}'::jsonb, $4::jsonb, '@examgraph/engine@0.1.0')`,
        [`p_${suffix}`, courseId, userId, JSON.stringify(plan)],
      );
    }

    return { courseId, docId, nodeIds, graph };
  }

  it('AC1：无 Plan 时按权重降序优先生成前 5 节点（前 3 先行），记录时间戳与 asset_ready 事件', async () => {
    const userId = newUser('u_a2_ac1');
    const { courseId, nodeIds } = await seedCourse(userId, [
      { key: 'a', weight: 10 },
      { key: 'b', weight: 90 },
      { key: 'c', weight: 40 },
      { key: 'd', weight: 80 },
      { key: 'e', weight: 70 },
      { key: 'f', weight: 60 },
      { key: 'g', weight: 50 },
    ]);
    // 期望顺序：b(90), d(80), e(70), f(60), g(50)
    const expected = [nodeIds[1]!, nodeIds[3]!, nodeIds[4]!, nodeIds[5]!, nodeIds[6]!];
    const started: string[] = [];

    const generator: LectureGenerator = async (ctx) => {
      started.push(ctx.node.id);
      await new Promise((resolve) => setTimeout(resolve, 15));
      return makeLecture(ctx.node.id, ctx.node.id);
    };

    const batch = await enqueueLectureBatch({
      pool,
      userId,
      courseId,
      generator,
      graphReadyAt: new Date(),
    });
    expect(batch.nodeIds).toEqual(expected);
    const outcome = await batch.done;

    expect(started.slice(0, 3)).toEqual(expected.slice(0, 3));
    expect(started.slice(3)).toEqual(expected.slice(3));
    expect(outcome.graphReadyAt).toBeTruthy();
    expect(outcome.firstReadyAt).toBeTruthy();
    expect(outcome.top3ReadyAt).toBeTruthy();
    expect(outcome.top5ReadyAt).toBeTruthy();
    expect(outcome.top5ElapsedMs).toBeLessThan(60_000);
    expect(outcome.firstElapsedMs).toBeLessThan(15_000);
    expect(outcome.nodes.map((item) => item.nodeId)).toEqual(expected);

    const rows = await pool.query<{ node_id: string; status: string }>(
      'select node_id, status from public.lectures where course_id = $1 and node_id = any($2::text[])',
      [courseId, nodeIds],
    );
    expect(rows.rows.map((r) => r.node_id).sort()).toEqual([...expected].sort());
    expect(rows.rows.every((r) => r.status === 'verified')).toBe(true);

    const events = await pool.query<{ type: string; payload: { kind?: string; nodeId?: string } }>(
      'select type, payload from public.job_events where job_id = $1 order by seq asc',
      [batch.jobId],
    );
    const readyEvents = events.rows.filter((e) => e.type === 'asset_ready');
    expect(readyEvents).toHaveLength(5);
    expect(readyEvents.every((e) => e.payload.kind === 'lecture')).toBe(true);
    expect(readyEvents.map((e) => e.payload.nodeId).sort()).toEqual([...expected].sort());
  });

  it('AC1：有 Plan 时按主线任务顺序去重取前 5 节点', async () => {
    const userId = newUser('u_a2_plan');
    const { courseId, nodeIds } = await seedCourse(
      userId,
      [
        { key: 'a', weight: 10 },
        { key: 'b', weight: 90 },
        { key: 'c', weight: 20 },
        { key: 'd', weight: 80 },
        { key: 'e', weight: 30 },
        { key: 'f', weight: 70 },
      ],
      ['a', 'c', 'a', 'e', 'b', 'f'],
    );
    const expected = [nodeIds[0]!, nodeIds[2]!, nodeIds[4]!, nodeIds[1]!, nodeIds[5]!];
    const batch = await enqueueLectureBatch({
      pool,
      userId,
      courseId,
      generator: async (ctx) => makeLecture(ctx.node.id, ctx.node.id),
    });
    expect(batch.nodeIds).toEqual(expected);
    await batch.done;
  });

  it('AC2：未就绪返回 202 不阻塞（含跨课程并发读），就绪返回 200 合法 Lecture，跨账号 404', async () => {
    const owner = newUser('u_a2_ac2');
    const other = newUser('u_a2_other');
    const courseA = await seedCourse(owner, [{ key: 'a', weight: 50 }]);
    const courseB = await seedCourse(owner, [{ key: 'b', weight: 50 }]);
    const nodeA = courseA.nodeIds[0]!;
    const nodeB = courseB.nodeIds[0]!;
    const gate = deferred<Lecture>();

    const app = buildServer({
      pool,
      objectStore: new MemoryObjectStore(),
      logger: false,
      lectureGenerator: async (ctx) => {
        if (ctx.node.id === nodeA) return gate.promise;
        return makeLecture(ctx.node.id, '课程B');
      },
    });
    servers.push(app);

    // 1. 尚无讲义与任务 → 202 pending（不阻塞）
    const pendingRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA.courseId}/lectures/${nodeA}`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(pendingRes.statusCode).toBe(202);
    expect(pendingRes.json()).toEqual({ status: 'pending' });

    // 2. 启动慢生成任务
    const triggerRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA.courseId}/lectures/${nodeA}/rewrite`,
      headers: { authorization: `Bearer ${owner}` },
      payload: {},
    });
    expect(triggerRes.statusCode).toBe(202);
    const { jobId } = triggerRes.json<{ jobId: string }>();

    // 3. 慢生成期间，读取课程 A 未就绪节点应立即返回 202 + jobId，读取课程 B 也不阻塞
    const startedAt = Date.now();
    const [runningA, pendingB] = await Promise.all([
      app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseA.courseId}/lectures/${nodeA}`,
        headers: { authorization: `Bearer ${owner}` },
      }),
      app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseB.courseId}/lectures/${nodeB}`,
        headers: { authorization: `Bearer ${owner}` },
      }),
    ]);
    expect(Date.now() - startedAt).toBeLessThan(1000);
    expect(runningA.statusCode).toBe(202);
    expect(runningA.json<{ status: string; jobId: string }>().jobId).toBe(jobId);
    expect(['queued', 'running']).toContain(runningA.json<{ status: string }>().status);
    expect(pendingB.statusCode).toBe(202);

    // 4. 跨账号与错误课程归属 → 404
    const crossUser = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA.courseId}/lectures/${nodeA}`,
      headers: { authorization: `Bearer ${other}` },
    });
    expect(crossUser.statusCode).toBe(404);
    const crossNode = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA.courseId}/lectures/${nodeB}`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(crossNode.statusCode).toBe(404);

    // 5. 放行慢生成后读回 200 合法 Lecture（含 degraded 同样直接可读）
    gate.resolve(makeLecture(nodeA, '课程A', 'degraded'));
    let readyRes = pendingRes;
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      readyRes = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseA.courseId}/lectures/${nodeA}`,
        headers: { authorization: `Bearer ${owner}` },
      });
      if (readyRes.statusCode === 200) break;
    }
    expect(readyRes.statusCode).toBe(200);
    expect(readyRes.headers['last-modified']).toBeTruthy();
    expect(Number.isNaN(Date.parse(String(readyRes.headers['last-modified'])))).toBe(false);
    const lecture = LectureSchema.parse(readyRes.json());
    expect(lecture.nodeId).toBe(nodeA);
    expect(lecture.status).toBe('degraded');
  });

  it('AC3：并发两次同节点重写仅创建一个在途任务与一次生成；完成后可再次生成；失败保留旧讲义可重试', async () => {
    const owner = newUser('u_a2_ac3');
    const course = await seedCourse(owner, [{ key: 'a', weight: 50 }]);
    const nodeId = course.nodeIds[0]!;
    let callCount = 0;
    let currentGate = deferred<Lecture>();
    let genStarted = deferred<void>();

    const app = buildServer({
      pool,
      objectStore: new MemoryObjectStore(),
      logger: false,
      lectureGenerator: async (ctx) => {
        callCount += 1;
        genStarted.resolve();
        return currentGate.promise.then((value) => ({ ...value, nodeId: ctx.node.id }));
      },
    });
    servers.push(app);

    // 并发提交两次
    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
        headers: { authorization: `Bearer ${owner}` },
        payload: { reason: '不够清晰' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
        headers: { authorization: `Bearer ${owner}` },
        payload: { reason: '补充例题' },
      }),
    ]);
    expect(r1.statusCode).toBe(202);
    expect(r2.statusCode).toBe(202);
    const job1 = r1.json<{ jobId: string }>().jobId;
    const job2 = r2.json<{ jobId: string }>().jobId;
    expect(job2).toBe(job1);

    const activeJobs = await pool.query<{ id: string }>(
      "select id from public.jobs where course_id=$1 and kind='content' and status in ('queued','running')",
      [course.courseId],
    );
    expect(activeJobs.rows).toHaveLength(1);

    // 第一次完成
    currentGate.resolve(makeLecture(nodeId, '第一版'));
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const row = await pool.query<{ status: string }>('select status from public.jobs where id=$1', [
        job1,
      ]);
      if (row.rows[0]?.status === 'done') break;
    }
    expect(callCount).toBe(1);

    // 完成后再提交合法重写 → 新 jobId，且重写期间 GET 不阻塞仍返回第一版
    currentGate = deferred<Lecture>();
    genStarted = deferred<void>();
    const r3 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
      headers: { authorization: `Bearer ${owner}` },
      payload: { reason: '再重写一次' },
    });
    expect(r3.statusCode).toBe(202);
    const job3 = r3.json<{ jobId: string }>().jobId;
    expect(job3).not.toBe(job1);

    const staleRead = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(staleRead.statusCode).toBe(200);
    expect(staleRead.json<Lecture>().tldr).toContain('第一版');

    // 注入失败 → 等待 generator 启动挂上 handler 后再 reject，避免高负载下 Unhandled Rejection
    await genStarted.promise;
    currentGate.reject(new Error('LLM_TEMP_FAILURE'));
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const row = await pool.query<{ status: string }>('select status from public.jobs where id=$1', [
        job3,
      ]);
      if (row.rows[0]?.status === 'failed') break;
    }
    expect(callCount).toBe(2);
    const failedEvents = await pool.query<{ type: string }>(
      "select type from public.job_events where job_id=$1 and type='asset_failed'",
      [job3],
    );
    expect(failedEvents.rows).toHaveLength(1);
    const kept = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(kept.statusCode).toBe(200);
    expect(kept.json<Lecture>().tldr).toContain('第一版');

    // 失败后可再次合法重写成功并覆盖为第二版
    currentGate = deferred<Lecture>();
    genStarted = deferred<void>();
    const r4 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
      headers: { authorization: `Bearer ${owner}` },
      payload: {},
    });
    expect(r4.statusCode).toBe(202);
    const job4 = r4.json<{ jobId: string }>().jobId;
    expect(job4).not.toBe(job3);
    await genStarted.promise;
    currentGate.resolve(makeLecture(nodeId, '第二版'));
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const row = await pool.query<{ status: string }>('select status from public.jobs where id=$1', [
        job4,
      ]);
      if (row.rows[0]?.status === 'done') break;
    }
    const updated = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<Lecture>().tldr).toContain('第二版');
    expect(callCount).toBe(3);
  });

  it('边界：默认无 LLM 客户端时真实调用 AGENT-08 降级产出合法大纲讲义；未知字段 400；月配额耗尽 422', async () => {
    const owner = newUser('u_a2_edge');
    const course = await seedCourse(owner, [{ key: 'a', weight: 50 }]);
    const nodeId = course.nodeIds[0]!;
    const app = buildServer({
      pool,
      objectStore: new MemoryObjectStore(),
      logger: false,
      quota: { monthlyTokens: 100 },
    });
    servers.push(app);

    // 未知字段拒绝
    const badRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
      headers: { authorization: `Bearer ${owner}` },
      payload: { reason: 'ok', extra: true },
    });
    expect(badRes.statusCode).toBe(400);

    // 默认 AGENT-08 降级生成（无外部 LLM）
    const okRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
      headers: { authorization: `Bearer ${owner}` },
      payload: {},
    });
    expect(okRes.statusCode).toBe(202);
    const { jobId } = okRes.json<{ jobId: string }>();
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const row = await pool.query<{ status: string }>('select status from public.jobs where id=$1', [
        jobId,
      ]);
      if (row.rows[0]?.status === 'done') break;
    }
    const readRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(readRes.statusCode).toBe(200);
    const degraded = LectureSchema.parse(readRes.json());
    expect(degraded.status).toBe('degraded');
    expect(degraded.outline.length).toBeGreaterThanOrEqual(3);

    // 月 Token 配额耗尽 → 422 TOKEN_BUDGET_EXCEEDED
    const now = new Date();
    const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    await pool.query(
      'insert into api.monthly_usage(user_id, month, tokens, chars) values($1, $2, 100, 0)',
      [owner, month],
    );
    const quotaRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${course.courseId}/lectures/${nodeId}/rewrite`,
      headers: { authorization: `Bearer ${owner}` },
      payload: {},
    });
    expect(quotaRes.statusCode).toBe(422);
    expect(quotaRes.json<{ error: { code: string } }>().error.code).toBe('TOKEN_BUDGET_EXCEEDED');
  });
});
