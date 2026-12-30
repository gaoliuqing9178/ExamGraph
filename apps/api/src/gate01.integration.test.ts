/**
 * GATE-01 真实 Postgres 集成测试（AC3 + S7/S12 父任务生命周期 + PgLedger 幂等与月度对账 + T7 3×3 诊断微测）。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { LLMClient, routesFromEnv, type Provider } from '@examgraph/agent';
import { CourseGraphSchema, type CourseGraph, type DocPage } from '@examgraph/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { monthKey } from './config.js';
import { MemoryObjectStore } from './storage.js';
import { runCourseIngestJob, seedDiagnosticQuiz } from './workers/ingest.js';
import { PgLedger } from './workers/ledger.js';

const PG_TEST = process.env['EXAMGRAPH_PG_TEST'] === '1';
const envUrl = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
  .match(/^DATABASE_URL=(.+)$/m)?.[1]
  ?.trim();
if (envUrl === undefined) throw new Error('expected DATABASE_URL in .env.example');
const DATABASE_URL: string = process.env['EXAMGRAPH_TEST_DATABASE_URL'] ?? envUrl;
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../packages/db/drizzle', import.meta.url));
const SAMPLE_PPTX = fileURLToPath(
  new URL('../../../data/fixtures/pptx/minimal.pptx', import.meta.url),
);

const pool = new Pool({ connectionString: DATABASE_URL });
const createdUsers: string[] = [];

beforeAll(async () => {
  if (!PG_TEST) return;
  const db = drizzle(DATABASE_URL);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();
});

afterEach(async () => {
  while (createdUsers.length > 0) {
    const uid = createdUsers.pop()!;
    await pool.query('delete from public.users where id = $1', [uid]);
  }
});

afterAll(async () => {
  await pool.end();
});

function makeMockRoutes() {
  return routesFromEnv({
    LLM_FAST_PRIMARY: 'mock:m',
    LLM_FAST_FALLBACK: 'mock:m',
    LLM_REASONING_PRIMARY: 'mock:m',
    LLM_REASONING_FALLBACK: 'mock:m',
    LLM_VERIFY_PRIMARY: 'mock:m',
    LLM_VERIFY_FALLBACK: 'mock:m',
    LLM_VISION_PRIMARY: 'mock:m',
    LLM_VISION_FALLBACK: 'mock:m',
  });
}

async function seedMinimalCourse(userId: string, courseId: string, docId: string, jobId: string) {
  const store = new MemoryObjectStore();
  const pptxBytes = new Uint8Array(readFileSync(SAMPLE_PPTX));
  const storageKey = `${courseId}/source/${docId}.pptx`;
  await store.put(storageKey, pptxBytes);
  // 预置任务临时对象与正式对象，验证 S12 仅清理 tmp/jobs/<jobId>/
  await store.put(`tmp/jobs/${jobId}/scratch.json`, new Uint8Array([1, 2, 3]));

  await pool.query('insert into public.users(id, email) values($1, $2)', [
    userId,
    `${userId}@test.local`,
  ]);
  await pool.query(
    "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'GATE-01 Replay Course', 'personal', 'parsing')",
    [courseId, userId],
  );
  await pool.query(
    `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
     values($1, $2, 'pptx', 'minimal.pptx', $3, 1, $4, 'queued')`,
    [docId, courseId, createHash('sha256').update(pptxBytes).digest('hex'), storageKey],
  );
  await pool.query(
    `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
     values($1, 'graph', $2, 'queued', 0, '{}'::jsonb)`,
    [jobId, courseId],
  );
  return { store, storageKey };
}

describe.skipIf(!PG_TEST)('GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding', () => {
  it('S7 仅发布图谱保持 running，S12 唯一发 done；重启跳过已提交步且零重复调用/零重复入账', async () => {
    const userId = `u_g01_${randomUUID().slice(0, 8)}`;
    const courseId = `c_g01_${randomUUID().slice(0, 8)}`;
    const docId = `d_g01_${randomUUID().slice(0, 8)}`;
    const jobId = `j_g01_${randomUUID().slice(0, 8)}`;
    createdUsers.push(userId);
    const fixedNow = new Date('2026-12-25T15:00:00.000Z');
    const month = monthKey(fixedNow);
    const { store, storageKey } = await seedMinimalCourse(userId, courseId, docId, jobId);

    const stepRuns: string[] = [];
    const callByRun: Record<number, string[]> = { 1: [], 2: [], 3: [] };
    let currentRun = 1;
    let totalExpectedTokens = 0;

    const provider: Provider = async (req) => {
      const sys = req.system;
      const stageTag = sys.includes('S2 ')
        ? 'S2'
        : sys.includes('S3 ')
          ? 'S3'
          : sys.includes('S4 ')
            ? 'S4'
            : sys.includes('S6 ')
              ? 'S6'
              : sys.includes('S8 ')
                ? 'S8'
                : sys.includes('S9') || req.user.includes('单选题') || req.user.includes('生成')
                  ? 'S9'
                  : 'OTHER';
      callByRun[currentRun]!.push(stageTag);

      if (stageTag === 'S2') {
        totalExpectedTokens += 140;
        return {
          text: JSON.stringify({ chapters: [{ title: '第一章', docId, pageFrom: 1, pageTo: 1 }] }),
          usage: { promptTokens: 100, completionTokens: 40 },
        };
      }
      if (stageTag === 'S3') {
        totalExpectedTokens += 260;
        const blk =
          /=== p\d+ ===\r?\n\[([^\s\]]+)/.exec(req.user)?.[1] ??
          /block=([^\s\]]+)/.exec(req.user)?.[1] ??
          'b1';
        return {
          text: JSON.stringify({
            nodes: [
              {
                title: '基础概念一',
                summary: '验证 S1–S12 重放管线',
                nodeType: 'concept',
                difficulty: 2,
                pageSpan: { from: 1, to: 1 },
                terms: [{ term: '测试术语', def: '定义' }],
                evidence: [{ page: 1, blocks: [blk] }],
              },
            ],
          }),
          usage: { promptTokens: 200, completionTokens: 60 },
        };
      }
      if (stageTag === 'S4') {
        totalExpectedTokens += 150;
        return {
          text: JSON.stringify({ edges: [] }),
          usage: { promptTokens: 120, completionTokens: 30 },
        };
      }
      if (stageTag === 'S6') {
        totalExpectedTokens += 100;
        return {
          text: JSON.stringify({ matches: [] }),
          usage: { promptTokens: 80, completionTokens: 20 },
        };
      }
      if (stageTag === 'S9') {
        totalExpectedTokens += 90;
        // 返回盲答/生成均不通过的非法题，触发开放自检并仍真实记账 S9 Token
        return {
          text: JSON.stringify({ items: [] }),
          usage: { promptTokens: 60, completionTokens: 30 },
        };
      }
      totalExpectedTokens += 50;
      return {
        text: JSON.stringify({}),
        usage: { promptTokens: 30, completionTokens: 20 },
      };
    };

    // Run 1: S1..S3 提交后在 S4 前崩溃
    currentRun = 1;
    const client1 = new LLMClient(makeMockRoutes(), { mock: provider }, new PgLedger(pool, userId, { now: () => fixedNow }));
    await expect(
      runCourseIngestJob(
        { jobId, courseId, userId, inputs: {} },
        {
          pool,
          objectStore: store,
          llmClient: client1,
          now: () => fixedNow,
          onStepExecuted: (k) => stepRuns.push(`run1:${k}`),
          failBeforeStep: (k) => {
            if (k === 'S4') throw new Error('CRASH_BEFORE_S4');
          },
        },
      ),
    ).rejects.toThrow('CRASH_BEFORE_S4');

    expect(stepRuns).toEqual(['run1:S1', 'run1:S2', 'run1:S3']);
    const cp1 = await pool.query<{ status: string; usage: { steps: Record<string, number> } }>(
      "select status, checkpoint->'usage' as usage from public.jobs where id = $1",
      [jobId],
    );
    expect(cp1.rows[0]?.status).toBe('running');
    const s2AfterRun1 = cp1.rows[0]!.usage.steps['S2'];
    const s3AfterRun1 = cp1.rows[0]!.usage.steps['S3'];
    expect(s2AfterRun1).toBe(140);
    expect(s3AfterRun1).toBe(260);
    const m1 = await pool.query<{ tokens: string }>(
      'select tokens from api.monthly_usage where user_id = $1 and month = $2',
      [userId, month],
    );
    expect(Number(m1.rows[0]?.tokens ?? 0)).toBe(totalExpectedTokens);

    // Run 2: S4..S7 提交后在 S8 前崩溃 — 关键断言：S7 已发布图谱但父 job 仍 running、0 个 done 事件！
    currentRun = 2;
    const client2 = new LLMClient(makeMockRoutes(), { mock: provider }, new PgLedger(pool, userId, { now: () => fixedNow }));
    await expect(
      runCourseIngestJob(
        { jobId, courseId, userId, inputs: {} },
        {
          pool,
          objectStore: store,
          llmClient: client2,
          now: () => fixedNow,
          onStepExecuted: (k) => stepRuns.push(`run2:${k}`),
          failBeforeStep: (k) => {
            if (k === 'S8') throw new Error('CRASH_BEFORE_S8');
          },
        },
      ),
    ).rejects.toThrow('CRASH_BEFORE_S8');

    expect(callByRun[2]!.filter((s) => s === 'S2' || s === 'S3')).toEqual([]);
    const cp2 = await pool.query<{
      status: string;
      completed: string[];
      graphReadyAt: string | null;
      steps: Record<string, number>;
    }>(
      `select status,
              checkpoint->'completed' as completed,
              checkpoint->'output'->>'graphReadyAt' as "graphReadyAt",
              checkpoint->'usage'->'steps' as steps
       from public.jobs where id = $1`,
      [jobId],
    );
    expect(cp2.rows[0]?.status).toBe('running');
    expect(cp2.rows[0]?.completed).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
    expect(cp2.rows[0]?.graphReadyAt).toBeTruthy();
    expect(cp2.rows[0]?.steps['S2']).toBe(s2AfterRun1);
    expect(cp2.rows[0]?.steps['S3']).toBe(s3AfterRun1);

    const courseAfterS7 = await pool.query<{ status: string }>(
      'select status from public.courses where id = $1',
      [courseId],
    );
    expect(courseAfterS7.rows[0]?.status).toBe('ready');
    const doneAfterS7 = await pool.query<{ c: string }>(
      "select count(*)::text as c from job_events where job_id = $1 and type = 'done'",
      [jobId],
    );
    expect(doneAfterS7.rows[0]?.c).toBe('0');

    // Run 3: 从 S8 继续至 S12 终结；模拟 S10 已入账 350 字符（S12 对账不重复累加 monthly_usage）
    currentRun = 3;
    const client3 = new LLMClient(makeMockRoutes(), { mock: provider }, new PgLedger(pool, userId, { now: () => fixedNow }));
    const outcome = await runCourseIngestJob(
      { jobId, courseId, userId, inputs: {} },
      {
        pool,
        objectStore: store,
        llmClient: client3,
        now: () => fixedNow,
        onStepExecuted: (k) => stepRuns.push(`run3:${k}`),
        onS10: async () => {
          await pool.query(
            `insert into api.monthly_usage(user_id, month, tokens, chars)
             values($1, $2, 0, 350)
             on conflict (user_id, month) do update set chars = api.monthly_usage.chars + 350`,
            [userId, month],
          );
          return { status: 'completed', chars: 350 };
        },
      },
    );

    expect(stepRuns).toEqual([
      'run1:S1', 'run1:S2', 'run1:S3',
      'run2:S4', 'run2:S5', 'run2:S6', 'run2:S7',
      'run3:S8', 'run3:S9', 'run3:S10', 'run3:S11', 'run3:S12',
    ]);
    // run3 不得重跑 S1–S7 模型调用，且 S9 调用已写入同一 PgLedger（steps.S9 > 0）
    expect(callByRun[3]!.filter((s) => ['S2', 'S3', 'S4', 'S6'].includes(s))).toEqual([]);

    const finalJob = await pool.query<{
      status: string;
      completed: string[];
      steps: Record<string, number>;
      attemptsByStep: Record<string, number> | null;
      s4Stats: { crossMode?: string; warnings?: string[] } | null;
      stageHashes: Record<string, { inputSha256: string; outputSha256: string }> | null;
    }>(
      `select status,
              checkpoint->'completed' as completed,
              checkpoint->'usage'->'steps' as steps,
              checkpoint->'usage'->'attemptsByStep' as "attemptsByStep",
              checkpoint->'output'->'s4Stats' as "s4Stats",
              checkpoint->'output'->'stageHashes' as "stageHashes"
       from public.jobs where id = $1`,
      [jobId],
    );
    expect(finalJob.rows[0]?.status).toBe('done');
    expect(finalJob.rows[0]?.completed).toEqual([
      'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12',
    ]);
    expect(finalJob.rows[0]?.steps['S2']).toBe(s2AfterRun1);
    expect(finalJob.rows[0]?.steps['S3']).toBe(s3AfterRun1);
    expect(finalJob.rows[0]?.steps['S9']).toBeGreaterThan(0);
    expect(finalJob.rows[0]?.s4Stats?.crossMode).toBe('top5');
    expect(Array.isArray(finalJob.rows[0]?.s4Stats?.warnings)).toBe(true);
    expect(finalJob.rows[0]?.attemptsByStep?.['S2']).toBe(1);
    for (const st of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12']) {
      expect(finalJob.rows[0]?.stageHashes?.[st]?.inputSha256).toMatch(/^[0-9a-f]{64}$/u);
      expect(finalJob.rows[0]?.stageHashes?.[st]?.outputSha256).toMatch(/^[0-9a-f]{64}$/u);
    }
    expect(finalJob.rows[0]?.stageHashes?.['S5']?.inputSha256).not.toBe(
      finalJob.rows[0]?.stageHashes?.['S7']?.inputSha256,
    );

    // 精确对账：S12 不得重复累加 api.monthly_usage
    const mFinal = await pool.query<{ tokens: string; chars: string }>(
      'select tokens, chars from api.monthly_usage where user_id = $1 and month = $2',
      [userId, month],
    );
    expect(Number(mFinal.rows[0]?.tokens ?? 0)).toBe(totalExpectedTokens);
    expect(Number(mFinal.rows[0]?.chars ?? 0)).toBe(350);
    expect(outcome.usageTokens).toBe(totalExpectedTokens);
    expect(outcome.reconciledMonthlyTokens).toBe(totalExpectedTokens);
    expect(outcome.reconciledMonthlyChars).toBe(350);

    // 临时对象已清理、正式课件保留、done 事件恰好 1 条
    expect(await store.list(`tmp/jobs/${jobId}/`)).toEqual([]);
    expect(await store.get(storageKey)).not.toBeNull();
    const doneFinal = await pool.query<{ c: string }>(
      "select count(*)::text as c from job_events where job_id = $1 and type = 'done'",
      [jobId],
    );
    expect(doneFinal.rows[0]?.c).toBe('1');
  });

  it('PgLedger 同一 attemptId 幂等不双记账，重试新 attemptId 照常记账且触发月度额度阻断', async () => {
    const userId = `u_led_${randomUUID().slice(0, 8)}`;
    const courseId = `c_led_${randomUUID().slice(0, 8)}`;
    const jobId = `j_led_${randomUUID().slice(0, 8)}`;
    createdUsers.push(userId);
    const fixedNow = new Date('2026-12-25T15:00:00.000Z');
    const month = monthKey(fixedNow);

    await pool.query('insert into public.users(id, email) values($1, $2)', [userId, `${userId}@test.local`]);
    await pool.query(
      "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'Ledger Test', 'personal', 'parsing')",
      [courseId, userId],
    );
    await pool.query(
      `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
       values($1, 'graph', $2, 'running', 0, '{}'::jsonb)`,
      [jobId, courseId],
    );

    const ledger = new PgLedger(pool, userId, { monthlyTokenLimit: 500, now: () => fixedNow });
    const scope = { courseId, jobId, stepKey: 'S3' };

    await ledger.add(scope, { promptTokens: 200, completionTokens: 100, attemptId: 'att-1' });
    // 相同 attemptId 重放：必须 no-op
    await ledger.add(scope, { promptTokens: 200, completionTokens: 100, attemptId: 'att-1' });
    let state = await ledger.read(scope);
    expect(state.step).toBe(300);
    expect(state.blocked).toBe(false);

    // 重试产生的新 attemptId：必须照常累加并触发月额度阻断
    await ledger.add(scope, { promptTokens: 150, completionTokens: 100, attemptId: 'att-2' });
    state = await ledger.read(scope);
    expect(state.step).toBe(550);
    expect(state.blocked).toBe(true);

    const mRow = await pool.query<{ tokens: string }>(
      'select tokens from api.monthly_usage where user_id = $1 and month = $2',
      [userId, month],
    );
    expect(Number(mRow.rows[0]?.tokens ?? 0)).toBe(550);
  });

  it('T7 seedDiagnosticQuiz：固定抽样 3 章 × 3 题共 9 题，重跑按章补齐且排除 openSelfChecks', async () => {
    const userId = `u_q9_${randomUUID().slice(0, 8)}`;
    const courseId = `c_q9_${randomUUID().slice(0, 8)}`;
    const docId = `d_q9_${randomUUID().slice(0, 8)}`;
    const jobId = `j_q9_${randomUUID().slice(0, 8)}`;
    createdUsers.push(userId);

    const chapters = [
      { id: 'ch1', title: '第一章', order: 0 },
      { id: 'ch2', title: '第二章', order: 1 },
      { id: 'ch3', title: '第三章', order: 2 },
      { id: 'ch4', title: '第四章（不抽样）', order: 3 },
    ];
    const nodes = chapters.map((ch, i) => ({
      id: `${courseId}_n_${i + 1}`,
      chapterId: ch.id,
      title: `节点 ${i + 1}`,
      summary: `摘要 ${i + 1}`,
      nodeType: 'concept' as const,
      difficulty: 2 as const,
      pageSpan: { docId, from: i + 1, to: i + 1 },
      minutes: 15,
      weight: { value: 25, confidence: 0.8, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
      evidence: [{ docId, page: i + 1, blocks: ['b1'] }],
      terms: [{ term: `术语${i + 1}`, def: `定义${i + 1}` }],
    }));
    const graph: CourseGraph = CourseGraphSchema.parse({
      schemaVersion: 2,
      courseId,
      name: 'Quiz 3x3 Course',
      license: 'personal',
      docs: [{ docId, name: 'deck.pptx', kind: 'pptx', pages: 4, sha256: 'a'.repeat(64), layoutMismatch: false }],
      chapters,
      nodes,
      edges: [],
      exams: [],
      scope: [],
      homework: [],
      signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
    });

    await pool.query('insert into public.users(id, email) values($1, $2)', [userId, `${userId}@test.local`]);
    await pool.query(
      "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'Quiz 3x3', 'personal', 'ready')",
      [courseId, userId],
    );
    await pool.query(
      `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
       values($1, $2, 'pptx', 'deck.pptx', $3, 4, 'k', 'done')`,
      [docId, courseId, 'a'.repeat(64)],
    );
    for (let i = 0; i < 4; i += 1) {
      const page: DocPage = {
        docId,
        page: i + 1,
        kind: 'pptx',
        width: 960,
        height: 540,
        hasTextLayer: true,
        blocks: [{ id: 'b1', text: `第 ${i + 1} 章知识点核心内容，包含术语${i + 1}的定义与说明。`, bbox: { x0: 0.1, y0: 0.1, x1: 0.8, y1: 0.2 }, kind: 'text', role: 'body', order: 0 }],
        diagnostics: [],
      };
      await pool.query('insert into public.doc_pages(doc_id, page, layout) values($1, $2, $3::jsonb)', [
        docId,
        i + 1,
        JSON.stringify(page),
      ]);
    }
    await pool.query('insert into api.course_graphs(course_id, graph) values($1, $2::jsonb)', [
      courseId,
      JSON.stringify(graph),
    ]);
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
    }

    // 预插入 ch1 的 1 道已有诊断题，验证重跑按章补齐而非整体跳过
    const preQuizId = `q_pre_${courseId}`;
    await pool.query(
      `insert into public.quiz_items(id, course_id, node_id, qtype, stem, options, answer_key, trust_tier)
       values($1, $2, $3, 'true_false', '预置题', null, 'true', 'human_verified')`,
      [preQuizId, courseId, nodes[0]!.id],
    );
    await pool.query(
      `insert into api.quiz_payloads(id, payload) values($1, $2::jsonb)`,
      [
        preQuizId,
        JSON.stringify({
          id: preQuizId,
          courseId,
          nodeId: nodes[0]!.id,
          qtype: 'true_false',
          usage: 'diagnostic',
          stem: '预置题',
          answerKey: 'true',
          explanation: '说明',
          evidence: [{ docId, page: 1, blocks: ['b1'] }],
          difficulty: 2,
          trustTier: 'human_verified',
        }),
      ],
    );

    let genIdx = 0;
    const fakeStageClient = {
      async request(_scope: { stepKey: string }, req: { system: string; user: string; tier: string }) {
        // S9 盲验阶段（verify）返回 { answer: 'A' }，与出题通道一致
        if (req.tier === 'verify') {
          return {
            data: { answer: 'A' },
            model: 'mock',
            usage: { promptTokens: 10, completionTokens: 5 },
            latencyMs: 1,
          };
        }
        const chMatch = /_n_(\d+)/.exec(req.user);
        const pageNo = Number(chMatch?.[1] ?? 1);
        const countMatch = /请生成\s*(\d+)\s*道/.exec(req.user);
        const askCount = Number(countMatch?.[1] ?? 1);
        const questions = Array.from({ length: askCount }, () => {
          genIdx += 1;
          return {
            qtype: 'single_choice' as const,
            stem: `第 ${genIdx} 道测试题（页 ${pageNo}）`,
            options: [
              { key: 'A' as const, text: '正确选项' },
              { key: 'B' as const, text: '干扰项 B' },
              { key: 'C' as const, text: '干扰项 C' },
              { key: 'D' as const, text: '干扰项 D' },
            ],
            answerKey: 'A',
            explanation: '依据原页定义。',
            evidence: [{ page: pageNo, blocks: ['b1'] }],
          };
        });
        return {
          data: { questions },
          model: 'mock',
          usage: { promptTokens: 20, completionTokens: 10 },
          latencyMs: 1,
        };
      },
    };

    const summary = await seedDiagnosticQuiz(
      pool,
      userId,
      courseId,
      jobId,
      fakeStageClient as never,
    );

    expect(summary.sampledChapterIds).toEqual(['ch1', 'ch2', 'ch3']);
    expect(summary.chapterCounts).toEqual({ ch1: 3, ch2: 3, ch3: 3 });
    expect(summary.insertedCount).toBe(8); // ch1 已有 1 道，仅补 8 道达 9 道！
    expect(summary.totalDiagnosticCount).toBe(9);
    expect(summary.shortfalls).toEqual([]);

    const dbCount = await pool.query<{ c: string }>(
      'select count(*)::text as c from public.quiz_items where course_id = $1',
      [courseId],
    );
    expect(dbCount.rows[0]?.c).toBe('9');
  });
});
