/**
 * AGENT-09 集成验收测试（真实 Postgres + 真实 Fastify HTTP 入口）。
 *
 * 默认 `pnpm test` 跳过；设置 `EXAMGRAPH_PG_TEST=1` 且 Postgres 可连时运行。
 * 覆盖：
 * - GET 202 pending/queued/running、200 DiagramSpec + D9 锚定计数头、SVG 直出、跨账号 404；
 * - AC3 普通并发请求只生成和保存 1 次，同内容再次请求复用（零新任务、零 LLM）；讲义更新后重新生成 seq=0；
 * - AC3 L2 变体 `{ variant: true }` 递增 seq=1/2（最多 3 张），第 4 张 422；禁用 L2 返回 422；
 * - SSE `asset_ready`（verified）与 `asset_failed(degraded=true)`（degraded）；
 * - L1 `enqueueDiagramBatch` 按 `plan.design.diagramQueue` 预生成 top-12 并满足 I9（0 遗漏）；
 * - 月度 Token 配额耗尽 422 TOKEN_BUDGET_EXCEEDED，以及默认无 LLM 客户端降级 D9-6 对比表。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { layoutDiagramSpec, renderDiagramSvg, validateDiagramSpec } from '@examgraph/media';
import { CourseGraphSchema, DiagramSpecSchema, LectureSchema, PlanSchema } from '@examgraph/schema';
import type { CourseGraph, DocPage, KnowledgeNode, Lecture, Plan } from '@examgraph/schema';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildServer } from './server.js';
import {
  enqueueDiagramBatch,
  selectPriorityDiagramNodes,
  type DiagramGenerator,
} from './routes/diagrams.js';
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

const createdUsers: string[] = [];
const openApps: FastifyInstance[] = [];

afterEach(async () => {
  while (openApps.length > 0) {
    const app = openApps.pop()!;
    await app.close();
  }
  while (createdUsers.length > 0) {
    const userId = createdUsers.pop()!;
    await pool.query('delete from public.users where id = $1', [userId]);
  }
});

async function seedUser(label: string): Promise<{ userId: string; token: string }> {
  const userId = `u_diag_${label}_${randomUUID().slice(0, 8)}`;
  await pool.query('insert into public.users(id, email) values($1, $2)', [
    userId,
    `${userId}@test.local`,
  ]);
  createdUsers.push(userId);
  return { userId, token: userId };
}

function makeDocPage(docId: string, page: number): DocPage {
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
        text: '收到分组后读取目的地址，查找最长前缀匹配的路由表项并转发分组。',
        bbox: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.4 },
        order: 1,
      },
      {
        id: 'b2',
        kind: 'text',
        role: 'body',
        text: '若无匹配项则走默认路由或丢弃分组。',
        bbox: { x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.7 },
        order: 2,
      },
    ],
  };
}

function makeNode(id: string, docId: string, page: number, weightVal: number): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `节点 ${id}`,
    summary: `讲解 ${id} 的最长前缀匹配流程`,
    nodeType: 'concept',
    difficulty: 2,
    minutes: 10,
    weight: {
      value: weightVal,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    terms: [
      { term: '最长前缀匹配', def: '选择掩码最长的匹配项' },
      { term: '默认路由', def: '0.0.0.0/0 兜底项' },
    ],
    pageSpan: { docId, from: page, to: page },
    evidence: [{ docId, page, blocks: ['b1', 'b2'] }],
  };
}

function makeLecture(nodeId: string, version = 'v1'): Lecture {
  return LectureSchema.parse({
    nodeId,
    contentHash: createHash('sha256').update(`${nodeId}:${version}`).digest('hex'),
    tldr: '路由器执行最长前缀匹配并转发分组。',
    outline: [
      {
        id: 's1',
        title: '读取目的地址',
        body: `(${version}) 收到分组后读取目的地址。`,
        evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
      },
      {
        id: 's2',
        title: '最长前缀匹配',
        body: '查找最长前缀匹配的路由表项。',
        evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
      },
      {
        id: 's3',
        title: '默认路由',
        body: '若无匹配项则走默认路由或丢弃分组。',
        evidence: [{ docId: 'doc_1', page: 1, blocks: ['b2'] }],
      },
    ],
    pitfalls: ['忽略默认路由', '按书写顺序匹配路由表'],
    selfCheck: ['什么是最长前缀匹配？', '无匹配项怎么办？', '何时丢弃分组？'],
    sourceCoverage: 0.9,
    status: 'verified',
  });
}

async function seedCourseFixture(
  userId: string,
  nodeCount = 14,
  seedLectures = true,
): Promise<{ courseId: string; graph: CourseGraph; plan: Plan }> {
  const courseId = `c_diag_${randomUUID().slice(0, 8)}`;
  const docId = 'doc_1';
  const nodes: KnowledgeNode[] = [];
  for (let i = 1; i <= nodeCount; i += 1) {
    nodes.push(makeNode(`n${String(i).padStart(2, '0')}`, docId, 1, nodeCount + 1 - i));
  }
  const graph = CourseGraphSchema.parse({
    schemaVersion: 2,
    courseId,
    name: '路由原理测试课程',
    license: 'personal',
    docs: [
      {
        docId,
        name: 'deck.pptx',
        kind: 'pptx',
        pages: 1,
        sha256: 'a'.repeat(64),
        layoutMismatch: false,
      },
    ],
    chapters: [{ id: 'ch1', title: '第一章 路由基础', order: 0 }],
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
      generatedAt: new Date().toISOString(),
    },
  });
  const plan = PlanSchema.parse({
    tasks: nodes.map((n, idx) => ({
      id: `t_${n.id}`,
      nodeId: n.id,
      day: 1,
      minutes: 10,
      kind: 'core',
      gain: n.weight.value,
      floor: idx < 3,
      explain: {
        gain: n.weight.value,
        minutes: 10,
        prereqs: [],
        signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        confidence: 0.8,
      },
      modes: ['read', 'visual'],
      confusion: 0.72,
      diagram: 'required',
      lectureStatus: 'ready',
      audioStatus: 'none',
    })),
    sprint: nodes.slice(0, 3).map((n) => n.id),
    defer: [],
    expected: { before: 40, after: 80, target: 75, threshold: 60, feasible: true },
    warnings: [],
    design: {
      judgments: nodes.map((n) => ({
        nodeId: n.id,
        confusion: 0.72,
        factors: {
          difficulty: 0.4,
          chainDepth: 0.2,
          timeCost: 0.2,
          unmastered: 0.8,
          relationLoad: 0.6,
          penalty: 0,
        },
        diagram: 'required',
        modes: ['read', 'visual'],
      })),
      diagramQueue: nodes.map((n) => n.id),
      audioQueue: [],
      summary: { totalNodes: nodeCount, diagramRequired: nodeCount, listenFirst: 0 },
    },
  });

  await pool.query(
    `insert into public.courses(id, user_id, name, license, status)
     values($1, $2, $3, 'self_study', 'ready')`,
    [courseId, userId, graph.name],
  );
  await pool.query(
    `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
     values($1, $2, 'pptx', 'deck.pptx', $3, 1, $4, 'done')`,
    [docId, courseId, 'a'.repeat(64), `${courseId}/deck.pptx`],
  );
  await pool.query(
    'insert into public.doc_pages(doc_id, page, layout) values($1, 1, $2::jsonb)',
    [docId, JSON.stringify(makeDocPage(docId, 1))],
  );
  await pool.query(
    'insert into api.course_graphs(course_id, graph) values($1, $2::jsonb)',
    [courseId, JSON.stringify(graph)],
  );
  for (const n of nodes) {
    await pool.query(
      `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
       values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
      [
        n.id,
        courseId,
        n.chapterId,
        n.title,
        n.nodeType,
        n.difficulty,
        n.minutes,
        JSON.stringify(n.weight),
        JSON.stringify(n.evidence),
        JSON.stringify(n.terms),
      ],
    );
    if (seedLectures) {
      const lec = makeLecture(n.id);
      await pool.query(
        `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
         values($1, $2, $3, $4::jsonb, $5, $6)`,
        [courseId, n.id, lec.contentHash, JSON.stringify(lec), lec.sourceCoverage, lec.status],
      );
    }
  }
  await pool.query(
    `insert into public.plans(id, user_id, course_id, params, payload, engine_version)
     values($1, $2, $3, '{}'::jsonb, $4::jsonb, '0.1.0')`,
    [`p_${randomUUID().slice(0, 8)}`, userId, courseId, JSON.stringify(plan)],
  );

  return { courseId, graph, plan };
}

function makeFakeVerifiedGenerator(
  counter: { calls: number },
  opts: { delayMs?: number; degradeOn?: Set<string> } = {},
): DiagramGenerator {
  return async (ctx) => {
    counter.calls += 1;
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const degrade = opts.degradeOn?.has(ctx.node.id) === true;
    const rawSpec = degrade
      ? DiagramSpecSchema.parse({
          nodeId: ctx.node.id,
          kind: 'compare',
          title: `降级 ${ctx.node.id}`,
          caption: '校验未通过（模拟降级），已降级为步骤与原文依据对比表。',
          groups: [
            { id: 'step', label: '步骤' },
            { id: 'evidence', label: '原文依据' },
          ],
          nodes: [
            { id: 'step-01', label: '读取目的地址', shape: 'rect', group: 'step' },
            { id: 'ev-01', label: '第 1 页 b1', shape: 'note', group: 'evidence' },
          ],
          edges: [],
          evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1'] }],
          status: 'degraded',
        })
      : DiagramSpecSchema.parse({
          nodeId: ctx.node.id,
          kind: ctx.variantIndex > 0 ? 'state' : 'flow',
          title: `${ctx.node.title} v${ctx.variantIndex}`,
          caption: '说明最长前缀匹配流程。',
          nodes: [
            { id: 'a', label: '读取目的地址', shape: 'circle' },
            { id: 'b', label: '最长前缀匹配', shape: 'rect' },
            { id: 'c', label: '默认路由', shape: 'rect' },
          ],
          edges: [
            { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
            { from: 'b', to: 'c', label: '否', style: 'dashed', arrow: 'normal' },
          ],
          evidence: [{ docId: 'doc_1', page: 1, blocks: ['b1', 'b2'] }],
          status: 'verified',
        });
    const laidOut = await layoutDiagramSpec(rawSpec);
    const validation = validateDiagramSpec(laidOut, {
      lectureText: '读取目的地址 查找最长前缀匹配 默认路由',
      pageText: '收到分组后读取目的地址 若无匹配项则走默认路由',
      terms: ['最长前缀匹配', '默认路由'],
    });
    const svg = renderDiagramSvg(laidOut, { anchor: validation.anchor });
    return {
      nodeId: ctx.node.id,
      spec: laidOut,
      svg,
      validation,
      firstPass: !degrade,
      usedRewrite: degrade,
      degraded: degrade,
      ...(degrade ? { degradedReason: 'SIMULATED_DEGRADE' } : {}),
      llmCalls: degrade ? 2 : 1,
      contentHash: createHash('sha256').update(`${ctx.node.id}:${ctx.lecture.contentHash}:${ctx.variantIndex}`).digest('hex'),
      promptVersion: 's11_v1',
      recommendedKind: rawSpec.kind,
    };
  };
}

async function waitJobDone(jobId: string, timeoutMs = 5000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await pool.query<{ status: string }>('select status from public.jobs where id = $1', [jobId]);
    const status = res.rows[0]?.status;
    if (status === 'done' || status === 'failed' || status === 'cancelled') return status;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`JOB_TIMEOUT:${jobId}`);
}

describe.skipIf(!PG_TEST)('AGENT-09 diagram API & batch integration', () => {
  it('GET 202/200/SVG、跨账号 404 与 AC3 普通并发复用 + L2 变体上限 3 张', async () => {
    const owner = await seedUser('owner');
    const other = await seedUser('other');
    const { courseId } = await seedCourseFixture(owner.userId, 3);
    const store = new MemoryObjectStore();
    const counter = { calls: 0 };
    const app = buildServer({
      pool,
      objectStore: store,
      logger: false,
      diagramGenerator: makeFakeVerifiedGenerator(counter, { delayMs: 60 }),
    });
    openApps.push(app);

    // 1. 初始未就绪 → 202 pending；跨账号 → 404
    const pendingRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(pendingRes.statusCode).toBe(202);
    expect(pendingRes.json()).toEqual({ status: 'pending' });

    const crossRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${other.token}` },
    });
    expect(crossRes.statusCode).toBe(404);

    // 2. 并发 4 次普通请求 → 原子去重仅建 1 个 job、1 次生成、1 行数据
    const burst = await Promise.all(
      Array.from({ length: 4 }, () =>
        app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/diagrams/n01`,
          headers: { authorization: `Bearer ${owner.token}` },
          payload: {},
        }),
      ),
    );
    expect(burst.every((r) => r.statusCode === 202)).toBe(true);
    const jobIds = new Set(burst.map((r) => (r.json() as { jobId: string }).jobId));
    expect(jobIds.size).toBe(1);
    const firstJobId = [...jobIds][0]!;
    expect(await waitJobDone(firstJobId)).toBe('done');
    expect(counter.calls).toBe(1);

    // 3. 再次普通请求（同内容哈希）→ 直接复用（0 新 job、0 LLM 调用、reused: true）
    const jobsBeforeReuse = await pool.query<{ c: string }>(
      "select count(*)::text as c from public.jobs where course_id = $1 and checkpoint->>'task' = 'diagram_gen'",
      [courseId],
    );
    const reuseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {},
    });
    expect(reuseRes.statusCode).toBe(202);
    expect(reuseRes.json()).toMatchObject({ reused: true, seq: 0 });
    expect(counter.calls).toBe(1);
    const jobsAfterReuse = await pool.query<{ c: string }>(
      "select count(*)::text as c from public.jobs where course_id = $1 and checkpoint->>'task' = 'diagram_gen'",
      [courseId],
    );
    expect(jobsAfterReuse.rows[0]?.c).toBe(jobsBeforeReuse.rows[0]?.c);

    // 4. GET 200 + 锚定计数头 + SVG 直出 + 跨账号 SVG 404
    const readyRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(readyRes.statusCode).toBe(200);
    expect(readyRes.headers['x-diagram-seq']).toBe('0');
    expect(readyRes.headers['x-diagram-status']).toBe('verified');
    expect(readyRes.headers['x-diagram-anchor-hits']).toBe('3');
    expect(readyRes.headers['x-diagram-anchor-total']).toBe('3');
    const parsedSpec = DiagramSpecSchema.parse(readyRes.json());
    expect(parsedSpec.layout?.nodes['a']).toBeDefined();

    const svgRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01/svg?seq=0`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(svgRes.statusCode).toBe(200);
    expect(svgRes.headers['content-type']).toContain('image/svg+xml');
    expect(svgRes.headers['x-content-type-options']).toBe('nosniff');
    expect(svgRes.body).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svgRes.body).toContain('最长前缀匹配');

    const crossSvg = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01/svg?seq=0`,
      headers: { authorization: `Bearer ${other.token}` },
    });
    expect(crossSvg.statusCode).toBe(404);

    // 5. L2 显式变体生成 seq=1 与 seq=2；第 4 张（已有 3 行）被 422 拒绝
    const v1 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { variant: true },
    });
    expect(v1.statusCode).toBe(202);
    expect(v1.json()).toMatchObject({ seq: 1, reused: false });
    expect(await waitJobDone((v1.json() as { jobId: string }).jobId)).toBe('done');

    const v2 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { variant: true },
    });
    expect(v2.statusCode).toBe(202);
    expect(v2.json()).toMatchObject({ seq: 2, reused: false });
    expect(await waitJobDone((v2.json() as { jobId: string }).jobId)).toBe('done');

    const v3 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { variant: true },
    });
    expect(v3.statusCode).toBe(422);

    const rowCount = await pool.query<{ c: string }>(
      'select count(*)::text as c from public.diagrams where course_id = $1 and node_id = $2',
      [courseId, 'n01'],
    );
    expect(rowCount.rows[0]?.c).toBe('3');
    expect(counter.calls).toBe(3);

    // 6. 指定不存在 seq → 404
    const missingSeq = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01?seq=9`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(missingSeq.statusCode).toBe(404);

    // 7. 确认 SSE asset_ready 落盘
    const events = await pool.query<{ type: string; payload: Record<string, unknown> }>(
      'select type, payload from job_events where job_id = $1 order by seq asc',
      [firstJobId],
    );
    expect(events.rows.some((e) => e.type === 'asset_ready' && e.payload['kind'] === 'diagram')).toBe(true);

    // 8. 讲义 contentHash 变更后，普通请求重新生成 seq=0
    const updatedLecture = makeLecture('n01', 'v2');
    await pool.query(
      'update public.lectures set content_hash = $2, payload = $3::jsonb where node_id = $1',
      ['n01', updatedLecture.contentHash, JSON.stringify(updatedLecture)],
    );
    const regenRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {},
    });
    expect(regenRes.statusCode).toBe(202);
    expect(regenRes.json()).toMatchObject({ reused: false, seq: 0 });
    expect(await waitJobDone((regenRes.json() as { jobId: string }).jobId)).toBe('done');
    expect(counter.calls).toBe(4);
  });

  it('月度 Token 配额耗尽时返回 422 TOKEN_BUDGET_EXCEEDED', async () => {
    const owner = await seedUser('quota');
    const { courseId } = await seedCourseFixture(owner.userId, 1);
    const month = new Date().toISOString().slice(0, 7);
    await pool.query(
      `insert into api.monthly_usage(user_id, month, tokens, chars)
       values($1, $2, 10000000, 0)
       on conflict (user_id, month) do update set tokens = excluded.tokens`,
      [owner.userId, month],
    );
    const app = buildServer({
      pool,
      objectStore: new MemoryObjectStore(),
      logger: false,
      quota: { monthlyTokens: 100 },
    });
    openApps.push(app);
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {},
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: { code: 'TOKEN_BUDGET_EXCEEDED' } });
  });

  it('禁用 L2 变体时返回 422；无 LLM 客户端默认走 D9-6 degraded 并推 asset_failed(degraded=true)', async () => {
    const owner = await seedUser('l1');
    const { courseId } = await seedCourseFixture(owner.userId, 2);
    const store = new MemoryObjectStore();
    const app = buildServer({
      pool,
      objectStore: store,
      logger: false,
      diagramVariantsEnabled: false,
    });
    openApps.push(app);

    const varBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { variant: true },
    });
    expect(varBlocked.statusCode).toBe(422);

    const ord = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
      payload: {},
    });
    expect(ord.statusCode).toBe(202);
    const jobId = (ord.json() as { jobId: string }).jobId;
    expect(await waitJobDone(jobId)).toBe('done');

    const getRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/diagrams/n01`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.headers['x-diagram-status']).toBe('degraded');
    const spec = DiagramSpecSchema.parse(getRes.json());
    expect(spec.kind).toBe('compare');
    expect(spec.status).toBe('degraded');
    expect(spec.edges).toEqual([]);

    const events = await pool.query<{ type: string; payload: Record<string, unknown> }>(
      'select type, payload from job_events where job_id = $1 order by seq asc',
      [jobId],
    );
    expect(
      events.rows.some(
        (e) =>
          e.type === 'asset_failed' &&
          e.payload['kind'] === 'diagram' &&
          e.payload['degraded'] === true,
      ),
    ).toBe(true);
  });

  it('enqueueDiagramBatch 按 diagramQueue 预生成 top-12 并满足 I9（0 遗漏）', async () => {
    const owner = await seedUser('batch');
    const { courseId, graph, plan } = await seedCourseFixture(owner.userId, 14);
    expect(selectPriorityDiagramNodes(graph, plan, 12)).toHaveLength(12);

    const store = new MemoryObjectStore();
    const counter = { calls: 0 };
    const handle = await enqueueDiagramBatch({
      pool,
      objectStore: store,
      userId: owner.userId,
      courseId,
      plan,
      generator: makeFakeVerifiedGenerator(counter, { degradeOn: new Set(['n04', 'n11']) }),
    });
    expect(handle.nodeIds).toHaveLength(12);
    const outcome = await handle.done;
    expect(outcome.verifiedCount).toBe(10);
    expect(outcome.degradedCount).toBe(2);
    expect(outcome.failedCount).toBe(0);
    expect(counter.calls).toBe(12);

    const dbRows = await pool.query<{ node_id: string; status: string; svg_key: string | null }>(
      `select dg.node_id, dg.status, dg.svg_key
       from public.diagrams dg
       join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id
       where n.course_id = $1
       order by dg.node_id asc`,
      [courseId],
    );
    expect(dbRows.rowCount).toBe(12);
    for (const row of dbRows.rows) {
      expect(['verified', 'degraded']).toContain(row.status);
      expect(row.svg_key).not.toBeNull();
      expect(await store.get(row.svg_key!)).not.toBeNull();
    }
  });
});
