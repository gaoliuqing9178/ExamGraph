/**
 * QA-01 AC4 —— Testcontainers 隔离 Postgres 下的真实 PPTX S1–S12 集成测试与故障注入。
 *
 * 仅在显式设置 `EXAMGRAPH_TC_TEST=1` 时启动全新 `postgres:16-alpine` 容器（避免影响无 Docker 的常规单测）：
 * 1. 正常路径：178 页真实 PPTX 走完 S1–S12（含 S10 `enqueueAudioBatch` 与 S11 `enqueueDiagramBatch`），
 *    核验 12 个阶段 `stageHashes` 归属、`S5.inputSha256 !== S7.inputSha256`、S7 保持 running / S12 唯一 `done`、
 *    实际 Token 与 TTS 字符与 `api.monthly_usage` 精确一致、`tmp/jobs/<jobId>/` 已清理、
 *    **I9**（每个 `required` 图表节点均落库 `verified`/`degraded` 且 evidence 非空）与
 *    **I10**（每个主线任务节点至少有 1 种可用学习方式：讲义 / 音频 / 原页）；
 * 2. 模型超时降级（S8 抛 `TimeoutError`）：讲义自动降级 `status='degraded'`，I10 仍成立；
 * 3. Token 额度/预算熔断（极低 `monthlyTokenLimit: 500`）：`PgLedger` 阻断超额调用并受控收敛，
 *    产出预算熔断告警且 I10 仍成立；
 * 4. LibreOffice 不可用：`renderDocument` 经 `createLibreOfficeChannel` 注入不可用通道，
 *    返回 `status='failed'` 且不丢弃已解析页、不阻断 S1–S12，I10 仍成立。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { LLMClient, routesFromEnv } from '@examgraph/agent';
import { parsePptx } from '@examgraph/docparse';
import { buildEffectiveGraph, designPlan, planSchedule } from '@examgraph/engine';
import {
  CourseGraphSchema,
  DiagramSpecSchema,
  PlanParamsSchema,
  PlanSchema,
  type CourseGraph,
  type Plan,
  type PlanParams,
  type UserStudyState,
} from '@examgraph/schema';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  createQa01StubLlmProvider,
  createQa01StubTtsClient,
} from '../../../e2e/qa01-external-stubs.js';
import { monthKey } from './config.js';
import { withUserContext } from './db.js';
import { enqueueDiagramBatch } from './routes/diagrams.js';
import { MemoryObjectStore } from './storage.js';
import { runCourseIngestJob } from './workers/ingest.js';
import { PgLedger } from './workers/ledger.js';
import { createLibreOfficeChannel, renderDocument } from './workers/render.js';
import { enqueueAudioBatch } from './workers/tts.js';

const TC_TEST = process.env['EXAMGRAPH_TC_TEST'] === '1';
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../packages/db/drizzle', import.meta.url));
const SOURCE_PPTX = fileURLToPath(
  new URL(
    '../../../data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
    import.meta.url,
  ),
);

function stubRoutes() {
  return routesFromEnv({
    LLM_FAST_PRIMARY: 'stub:tc-fast',
    LLM_FAST_FALLBACK: 'stub:tc-fast',
    LLM_REASONING_PRIMARY: 'stub:tc-reasoning',
    LLM_REASONING_FALLBACK: 'stub:tc-reasoning',
    LLM_VERIFY_PRIMARY: 'stub:tc-verify',
    LLM_VERIFY_FALLBACK: 'stub:tc-verify',
    LLM_VISION_PRIMARY: 'stub:tc-vision',
    LLM_VISION_FALLBACK: 'stub:tc-vision',
  });
}

const BASE_PARAMS: PlanParams = PlanParamsSchema.parse({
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
});

function makeCoursePlan(graph: CourseGraph): Plan {
  const nowIso = '2026-12-26T16:00:00.000Z';
  const nodeStates: UserStudyState['nodeStates'] = {};
  for (const n of graph.nodes) {
    nodeStates[n.id] = { p: 0.2, source: 'default', updatedAt: nowIso };
  }
  const state: Pick<UserStudyState, 'nodeStates' | 'done' | 'edits'> = {
    nodeStates,
    done: [],
    edits: {
      edges: {},
      addedEdges: [],
      nodes: {},
      forcedInclude: [],
      diagramOverride: {},
    },
  };
  const effective = buildEffectiveGraph(graph, state.edits, BASE_PARAMS);
  const scheduled = planSchedule({
    input: {
      graph: effective,
      nodeStates: state.nodeStates,
      done: state.done,
      params: BASE_PARAMS,
      budgetRemaining: 0,
      forcedInclude: [],
    },
    dailyBudget: [{ minutes: 120 }, { minutes: 120 }],
    params: BASE_PARAMS,
  });
  return PlanSchema.parse(
    designPlan({
      graph: effective,
      plan: scheduled,
      state,
      params: BASE_PARAMS,
    }),
  );
}

async function seedRealPptxCourse(
  pool: Pool,
  store: MemoryObjectStore,
  pptxBytes: Uint8Array,
  prefix: string,
) {
  const userId = `u_${prefix}_${randomUUID().slice(0, 8)}`;
  const courseId = `c_${prefix}_${randomUUID().slice(0, 8)}`;
  const docId = `d_${prefix}_${randomUUID().slice(0, 8)}`;
  const jobId = `j_${prefix}_${randomUUID().slice(0, 8)}`;
  const storageKey = `${courseId}/source/${docId}.pptx`;
  await store.put(storageKey, pptxBytes);
  await store.put(`tmp/jobs/${jobId}/scratch-1.json`, new Uint8Array([1, 2, 3]));
  await store.put(`tmp/jobs/${jobId}/nested/scratch-2.bin`, new Uint8Array([4, 5]));

  await pool.query('insert into public.users(id, email) values($1, $2)', [
    userId,
    `${userId}@tc.local`,
  ]);
  await pool.query(
    "insert into public.courses(id, user_id, name, license, status) values($1, $2, $3, 'personal', 'parsing')",
    [courseId, userId, `QA-01 TC ${prefix}`],
  );
  await pool.query(
    `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
     values($1, $2, 'pptx', 'TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx', $3, 178, $4, 'queued')`,
    [docId, courseId, createHash('sha256').update(pptxBytes).digest('hex'), storageKey],
  );
  await pool.query(
    `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
     values($1, 'graph', $2, 'queued', 0, '{}'::jsonb)`,
    [jobId, courseId],
  );
  return { userId, courseId, docId, jobId, storageKey };
}

async function assertI10(pool: Pool, userId: string, courseId: string, plan: Plan) {
  const mainNodeIds = [...new Set(plan.tasks.map((t) => t.nodeId))];
  expect(mainNodeIds.length).toBeGreaterThan(0);

  const modes = await withUserContext(pool, userId, async (db) => {
    const lecRes = await db.query<{ node_id: string }>(
      `select node_id from public.lectures where course_id = $1 and node_id = any($2::text[])`,
      [courseId, mainNodeIds],
    );
    const audRes = await db.query<{ node_id: string }>(
      `select node_id from api.node_audio_assets where course_id = $1 and status = 'ready'`,
      [courseId],
    );
    const pageRes = await db.query<{ node_id: string }>(
      `select distinct n.id as node_id
       from public.nodes n
       join public.doc_pages p on p.doc_id in (select id from public.documents where course_id = $1)
       where n.course_id = $1 and n.id = any($2::text[])`,
      [courseId, mainNodeIds],
    );
    return {
      lectures: new Set(lecRes.rows.map((r) => r.node_id)),
      audio: new Set(audRes.rows.map((r) => r.node_id)),
      pages: new Set(pageRes.rows.map((r) => r.node_id)),
    };
  });

  const uncovered = mainNodeIds.filter(
    (nid) => !modes.lectures.has(nid) && !modes.audio.has(nid) && !modes.pages.has(nid),
  );
  expect(uncovered).toEqual([]);
  return { mainNodeCount: mainNodeIds.length, lectureHits: modes.lectures.size, audioHits: modes.audio.size, pageHits: modes.pages.size };
}

describe.skipIf(!TC_TEST)('QA-01 AC4 Testcontainers S1–S12 integration & fault injection', () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;
  let pptxBytes: Uint8Array;
  const createdUsers: string[] = [];

  beforeAll(async () => {
    pptxBytes = new Uint8Array(readFileSync(SOURCE_PPTX));
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    pool = new Pool({ connectionString: container.getConnectionUri() });
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  }, 120_000);

  afterEach(async () => {
    while (createdUsers.length > 0) {
      const uid = createdUsers.pop()!;
      await pool.query('delete from public.users where id = $1', [uid]);
    }
  });

  afterAll(async () => {
    await pool?.end();
    await container?.stop();
  }, 60_000);

  it('正常路径：178 页真实 PPTX 走完 S1–S12，对账精确、临时对象已清、I9/I10 非空成立', async () => {
    const store = new MemoryObjectStore();
    const { userId, courseId, jobId, storageKey } = await seedRealPptxCourse(pool, store, pptxBytes, 'ok');
    createdUsers.push(userId);
    const fixedNow = new Date('2026-12-26T16:00:00.000Z');
    const provider = createQa01StubLlmProvider();
    const ttsClient = createQa01StubTtsClient();
    const llmClient = new LLMClient(stubRoutes(), { stub: provider }, new PgLedger(pool, userId, { now: () => fixedNow }));
    let builtPlan: Plan | undefined;
    let statusAtS7: string | undefined;

    const outcome = await runCourseIngestJob(
      { jobId, courseId, userId, inputs: { examsText: '1. Explain IPv4 subnetting and routing tables.' } },
      {
        pool,
        objectStore: store,
        llmClient,
        now: () => fixedNow,
        s8TopK: 24,
        onStepExecuted: async (stepKey) => {
          if (stepKey === 'S8') {
            const st = await pool.query<{ status: string }>('select status from public.jobs where id = $1', [jobId]);
            statusAtS7 = st.rows[0]?.status;
          }
        },
        onS10: async ({ graph }) => {
          builtPlan = makeCoursePlan(graph);
          const audio = await enqueueAudioBatch({
            pool,
            objectStore: store,
            userId,
            courseId,
            plan: builtPlan,
            ttsClient,
            now: () => fixedNow,
          });
          return { status: audio.failedNodeIds.length > 0 ? 'degraded' : 'completed', chars: audio.billedChars };
        },
        onS11: async ({ graph, stageClient }) => {
          const plan = builtPlan ?? makeCoursePlan(graph);
          builtPlan = plan;
          const reqIds = plan.design.judgments
            .filter((j) => j.diagram === 'required')
            .map((j) => j.nodeId);
          const handle = await enqueueDiagramBatch({
            pool,
            objectStore: store,
            userId,
            courseId,
            plan,
            count: Math.max(12, reqIds.length),
            ...(stageClient === undefined ? {} : { diagramClient: stageClient }),
            now: () => fixedNow,
          });
          const res = await handle.done;
          return {
            status: res.failedCount > 0 ? 'degraded' : 'completed',
            diagramCount: res.verifiedCount + res.degradedCount,
            degradedDiagramCount: res.degradedCount,
          };
        },
      },
    );

    // 1. D7 生命周期：S7 后父任务仍为 running；S12 后唯一一条 done 事件
    expect(statusAtS7).toBe('running');
    const jobRow = await pool.query<{
      status: string;
      stage_hashes: Record<string, { inputSha256: string; outputSha256: string }>;
      usage_prompt: number;
      usage_completion: number;
    }>(
      `select status,
              checkpoint->'output'->'stageHashes' as stage_hashes,
              (checkpoint->'usage'->>'prompt')::int as usage_prompt,
              (checkpoint->'usage'->>'completion')::int as usage_completion
       from public.jobs where id = $1`,
      [jobId],
    );
    const j = jobRow.rows[0]!;
    expect(j.status).toBe('done');
    expect(Object.keys(j.stage_hashes).sort()).toEqual([
      'S1', 'S10', 'S11', 'S12', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9',
    ]);
    expect(j.stage_hashes['S5']!.inputSha256).not.toBe(j.stage_hashes['S7']!.inputSha256);

    const doneEvents = await pool.query<{ c: string }>(
      "select count(*)::text as c from public.job_events where job_id = $1 and type = 'done'",
      [jobId],
    );
    expect(Number(doneEvents.rows[0]!.c)).toBe(1);

    // 2. 月度总账精确对账（Token + TTS chars）
    const monthly = await pool.query<{ tokens: string; chars: string }>(
      'select tokens, chars from api.monthly_usage where user_id = $1 and month = $2',
      [userId, monthKey(fixedNow)],
    );
    const expectedTokens = j.usage_prompt + j.usage_completion;
    expect(expectedTokens).toBeGreaterThan(0);
    expect(Number(monthly.rows[0]!.tokens)).toBe(expectedTokens);
    expect(outcome.usageTokens).toBe(expectedTokens);
    expect(outcome.reconciledMonthlyTokens).toBe(expectedTokens);
    expect(outcome.ttsChars).toBeGreaterThan(0);
    expect(Number(monthly.rows[0]!.chars)).toBe(outcome.ttsChars);
    expect(outcome.reconciledMonthlyChars).toBe(outcome.ttsChars);

    // 3. tmp/jobs/<jobId>/ 临时对象已清理且原件保留
    expect(await store.list(`tmp/jobs/${jobId}/`)).toEqual([]);
    expect(await store.get(storageKey)).not.toBeNull();
    expect(outcome.cleanupDeletedCount).toBe(2);

    // 4. I9：所有 required 图表节点都有 verified 或 degraded 且 evidence 非空
    const graph = CourseGraphSchema.parse(outcome.graph);
    const plan = builtPlan ?? makeCoursePlan(graph);
    const requiredNodeIds = plan.design.judgments
      .filter((jd) => jd.diagram === 'required')
      .map((jd) => jd.nodeId);
    const diagRes = await withUserContext(pool, userId, async (db) => {
      return db.query<{ node_id: string; status: string; spec: unknown }>(
        'select node_id, status, spec from public.diagrams where course_id = $1 and node_id = any($2::text[]) and seq = 0',
        [courseId, requiredNodeIds],
      );
    });
    const diagByNode = new Map(diagRes.rows.map((r) => [r.node_id, r]));
    for (const reqNodeId of requiredNodeIds) {
      const row = diagByNode.get(reqNodeId);
      expect(row, `I9 missing diagram for required node ${reqNodeId}`).toBeDefined();
      expect(['verified', 'degraded']).toContain(row!.status);
      const spec = DiagramSpecSchema.parse(row!.spec);
      expect(spec.evidence.length).toBeGreaterThan(0);
    }

    // 5. I10：所有主线任务节点至少有 1 种可用学习方式
    const i10 = await assertI10(pool, userId, courseId, plan);
    expect(i10.lectureHits).toBeGreaterThan(0);
    expect(i10.audioHits).toBeGreaterThan(0);
  }, 180_000);

  it('故障注入 1（模型超时）：S8 抛出 TimeoutError 后自动降级为 degraded 讲义，I10 仍成立', async () => {
    const store = new MemoryObjectStore();
    const { userId, courseId, jobId } = await seedRealPptxCourse(pool, store, pptxBytes, 'timeout');
    createdUsers.push(userId);
    const provider = createQa01StubLlmProvider({ failLectureTimeout: true });
    const llmClient = new LLMClient(stubRoutes(), { stub: provider }, new PgLedger(pool, userId));

    const outcome = await runCourseIngestJob(
      { jobId, courseId, userId, inputs: {} },
      { pool, objectStore: store, llmClient, s8TopK: 5 },
    );

    const jobRow = await pool.query<{ status: string }>('select status from public.jobs where id = $1', [jobId]);
    expect(jobRow.rows[0]!.status).toBe('done');
    expect(outcome.warnings.some((w) => w.includes('S8:') && w.includes('降级'))).toBe(true);

    const lecRows = await withUserContext(pool, userId, async (db) => {
      return db.query<{ status: string }>(
        'select status from public.lectures where course_id = $1',
        [courseId],
      );
    });
    expect(lecRows.rows.length).toBeGreaterThan(0);
    expect(lecRows.rows.every((r) => r.status === 'degraded')).toBe(true);
    expect(await store.list(`tmp/jobs/${jobId}/`)).toEqual([]);

    const plan = makeCoursePlan(CourseGraphSchema.parse(outcome.graph));
    await assertI10(pool, userId, courseId, plan);
  }, 180_000);

  it('故障注入 2（额度/Token 熔断）：极低 monthlyTokenLimit 触发 TOKEN_BUDGET_EXCEEDED，受控降级且不超界', async () => {
    const store = new MemoryObjectStore();
    const { userId, courseId, jobId } = await seedRealPptxCourse(pool, store, pptxBytes, 'budget');
    createdUsers.push(userId);
    const fixedNow = new Date('2026-12-26T16:30:00.000Z');
    const calledTags: string[] = [];
    const provider = createQa01StubLlmProvider({ onCall: (t) => calledTags.push(t) });
    const llmClient = new LLMClient(
      stubRoutes(),
      { stub: provider },
      new PgLedger(pool, userId, { monthlyTokenLimit: 500, now: () => fixedNow }),
    );

    const outcome = await runCourseIngestJob(
      { jobId, courseId, userId, inputs: {} },
      { pool, objectStore: store, llmClient, monthlyTokenLimit: 500, now: () => fixedNow, s8TopK: 5 },
    );

    const jobRow = await pool.query<{ status: string }>('select status from public.jobs where id = $1', [jobId]);
    expect(jobRow.rows[0]!.status).toBe('done');
    // 超过 500 阈值后后续请求被 PgLedger 阻断（一次调用在阈值前跨过，之后不再继续调用）
    expect(calledTags.length).toBeLessThanOrEqual(4);
    expect(outcome.warnings.some((w) => w.includes('降级') || w.includes('TOKEN_BUDGET_EXCEEDED'))).toBe(true);
    expect(await store.list(`tmp/jobs/${jobId}/`)).toEqual([]);

    const monthly = await pool.query<{ tokens: string }>(
      'select tokens from api.monthly_usage where user_id = $1 and month = $2',
      [userId, monthKey(fixedNow)],
    );
    expect(Number(monthly.rows[0]?.tokens ?? 0)).toBe(outcome.reconciledMonthlyTokens);

    const plan = makeCoursePlan(CourseGraphSchema.parse(outcome.graph));
    await assertI10(pool, userId, courseId, plan);
  }, 180_000);

  it('故障注入 3（LibreOffice 不可用）：renderDocument 返回 failed 且保留已解析原页、不阻断 S1–S12', async () => {
    const store = new MemoryObjectStore();
    const { userId, courseId, docId, jobId } = await seedRealPptxCourse(pool, store, pptxBytes, 'lo-down');
    createdUsers.push(userId);
    const parsed = parsePptx(pptxBytes, { docId });

    const loChannel = createLibreOfficeChannel({
      container: 'nonexistent-lo-container',
      lock: {
        acquire: async () => ({ release: async () => {} }),
      },
      exec: async () => {
        throw new Error('Error response from daemon: No such container: nonexistent-lo-container');
      },
    });
    const renderResult = await renderDocument({
      courseId,
      docId,
      kind: 'pptx',
      bytes: pptxBytes,
      pages: parsed.pages,
      storage: {
        get: async (k) => (await store.get(k))!.body,
        put: async (k, body) => {
          await store.put(k, body);
        },
        exists: async (k) => (await store.get(k)) !== null,
      },
      channel: loChannel,
    });
    expect(renderResult.status).toBe('failed');
    expect(renderResult.pdfKey).toBeNull();
    expect(renderResult.pages.length).toBe(parsed.pages.length);
    expect(renderResult.warnings.length + renderResult.diagnostics.length).toBeGreaterThan(0);

    // 即使渲染不可用，S1–S12 依然能凭已解析页正常完成并保持 I10
    const provider = createQa01StubLlmProvider();
    const llmClient = new LLMClient(stubRoutes(), { stub: provider }, new PgLedger(pool, userId));
    const outcome = await runCourseIngestJob(
      { jobId, courseId, userId, inputs: {} },
      { pool, objectStore: store, llmClient, s8TopK: 5 },
    );
    const jobRow = await pool.query<{ status: string }>('select status from public.jobs where id = $1', [jobId]);
    expect(jobRow.rows[0]!.status).toBe('done');
    expect(await store.list(`tmp/jobs/${jobId}/`)).toEqual([]);
    const plan = makeCoursePlan(CourseGraphSchema.parse(outcome.graph));
    await assertI10(pool, userId, courseId, plan);
  }, 180_000);
});
