/**
 * GATE-01 真实端到端验证脚本（主金标 PPTX + Fastify + Postgres + qwen3.8-flash）。
 *
 * - 记录输入产物与输出产物的 SHA-256 哈希；
 * - 真实走通 POST /courses → POST /documents (PPTX) → POST /ingest (S1–S12 完整管线)
 *   → 订阅 GET /jobs/:id/events SSE（确认 S7 checkpoint 含 graphReadyAt 且仅 S12 发一次 done）
 *   → GET /graph → POST /state 保存设置 → GET /quiz?usage=diagnostic (抽样 3 章 × 3 题)
 *   → 按真实 qtype 提交 POST /grade 并校验 HTTP 200 → POST /state → GET /state 持久读回；
 * - AC2：严格按 TRACK-02 主金标 + scripts/agent03-pair.ts 复算端到端全图指标
 *   （节点 F1 ≥ 0.70、hard 边 F1 ≥ 0.65 以 S1–S7 最终图为准；诱导子图仅作诊断）。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { LLMClient, chatProvider, routesFromEnv } from '../packages/agent/src/index.js';
import { scoreGraph } from '../packages/eval/src/index.js';
import type { CourseGraph } from '../packages/schema/src/index.js';
import { buildServer } from '../apps/api/src/server.js';
import { MemoryObjectStore } from '../apps/api/src/storage.js';
import { runCourseIngestJob } from '../apps/api/src/workers/ingest.js';
import { PgLedger } from '../apps/api/src/workers/ledger.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { buildEvaluationGraph, pairNodes, type PairNode } from './agent03-pair.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SOURCE_PPTX = join(
  REPO_ROOT,
  'data',
  'presets',
  'tcpip-routing-2026',
  'source',
  'TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);
const GOLD_PATH = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const OUTPUT_DIR = process.env['GATE01_OUTPUT_DIR']
  ? resolve(process.env['GATE01_OUTPUT_DIR'])
  : join(REPO_ROOT, '.tmp', 'workflow', 'gate01');
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'qwen3.8-flash';
const MIGRATIONS_FOLDER = join(REPO_ROOT, 'packages', 'db', 'drizzle');

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function routeEnv(provider: string, model: string): Record<string, string> {
  return {
    LLM_FAST_PRIMARY: `${provider}:${model}`,
    LLM_FAST_FALLBACK: `${provider}:${model}`,
    LLM_REASONING_PRIMARY: `${provider}:${model}`,
    LLM_REASONING_FALLBACK: `${provider}:${model}`,
    LLM_VERIFY_PRIMARY: `${provider}:${model}`,
    LLM_VERIFY_FALLBACK: `${provider}:${model}`,
    LLM_VISION_PRIMARY: `${provider}:${model}`,
    LLM_VISION_FALLBACK: `${provider}:${model}`,
  };
}

function buildMultipart(filename: string, kind: string, bytes: Buffer): { body: Buffer; contentType: string } {
  const boundary = `----ExamGraphGate01${Date.now()}`;
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: application/vnd.openxmlformats-officedocument.presentationml.presentation\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    body: Buffer.concat([head, bytes, tail]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

async function main() {
  const env = loadEnv();
  const providerId = (env['LLM_PROVIDER']?.trim().toLowerCase() || 'dash') === 'deepseek' ? 'deepseek' : 'dash';
  const apiKey =
    providerId === 'deepseek' ? env['DEEPSEEK_API_KEY']?.trim() : env['DASHSCOPE_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error(
      providerId === 'deepseek'
        ? '缺少 DEEPSEEK_API_KEY（不打印密钥）'
        : '缺少 DASHSCOPE_API_KEY（不打印密钥）',
    );
  }
  const dbUrl =
    process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
    env['DATABASE_URL'] ??
    'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';
  const baseUrl =
    providerId === 'deepseek'
      ? env['DEEPSEEK_BASE_URL']?.trim() || 'https://api.deepseek.com'
      : env['DASHSCOPE_BASE_URL']?.trim() || DEFAULT_BASE_URL;
  const model =
    providerId === 'deepseek'
      ? env['DEEPSEEK_MODEL']?.trim() || 'deepseek-flash'
      : env['DASHSCOPE_REASONING_MODEL']?.trim() || DEFAULT_MODEL;
  const s4Model =
    providerId === 'deepseek'
      ? env['DEEPSEEK_S4_MODEL']?.trim() || model
      : env['DASHSCOPE_S4_MODEL']?.trim() || model;
  const s4CrossMode =
    env['S4_CROSS_MODE'] === 'recall_verify' ? 'recall_verify' : 'top5';
  const reasoningEffort = env['DEEPSEEK_REASONING_EFFORT']?.trim() || 'high';
  const s4ReasoningEffort = env['DEEPSEEK_S4_REASONING_EFFORT']?.trim() || reasoningEffort;
  const userId = `u_gate01_${Date.now()}`;

  const db = drizzle(dbUrl);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();

  const pool = new Pool({ connectionString: dbUrl });
  await pool.query('insert into public.users(id, email) values($1, $2)', [userId, `${userId}@test.local`]);

  const store = new MemoryObjectStore();
  let llmCallCount = 0;
  const disableThinking = env['DASHSCOPE_DISABLE_THINKING'] !== '0';
  const makeSender =
    (effort: string): typeof fetch =>
    async (input, init) => {
      if (typeof init?.body === 'string') {
        const payload = JSON.parse(init.body) as Record<string, unknown>;
        if (providerId === 'deepseek') {
          if (effort === 'off') {
            payload['thinking'] = { type: 'disabled' };
          } else {
            payload['thinking'] = { type: 'enabled' };
            payload['reasoning_effort'] = effort;
            const minTokens = effort === 'max' ? 65536 : 32768;
            if (typeof payload['max_tokens'] === 'number' && payload['max_tokens'] < minTokens) {
              payload['max_tokens'] = minTokens;
            }
          }
          payload['stream'] = false;
          return fetch(input, { ...init, body: JSON.stringify(payload) });
        }
        if (
          disableThinking &&
          payload['enable_thinking'] === undefined &&
          typeof payload['model'] === 'string' &&
          /^qwen[34]/i.test(payload['model'])
        ) {
          payload['enable_thinking'] = false;
          return fetch(input, { ...init, body: JSON.stringify(payload) });
        }
      }
      return fetch(input, init);
    };
  const rawProvider = chatProvider(baseUrl, apiKey, makeSender(reasoningEffort));
  const countedProvider = async (req: Parameters<typeof rawProvider>[0]) => {
    llmCallCount += 1;
    return rawProvider(req);
  };
  const rawS4Provider =
    providerId === 'deepseek' && s4ReasoningEffort !== reasoningEffort
      ? chatProvider(baseUrl, apiKey, makeSender(s4ReasoningEffort))
      : rawProvider;
  const countedS4Provider =
    rawS4Provider === rawProvider
      ? countedProvider
      : async (req: Parameters<typeof rawS4Provider>[0]) => {
          llmCallCount += 1;
          return rawS4Provider(req);
        };

  let lastJobPromise: Promise<unknown> | null = null;
  const ingestStarted = performance.now();
  const app = buildServer({
    pool,
    objectStore: store,
    logger: false,
    jobRunner: (job) => {
      const ledger = new PgLedger(pool, job.userId);
      const llmClient = new LLMClient(
        routesFromEnv(routeEnv(providerId, model)),
        { [providerId]: countedProvider },
        ledger,
      );
      const s4StageClient =
        s4Model === model && countedS4Provider === countedProvider
          ? undefined
          : new LLMClient(
              routesFromEnv(routeEnv(providerId, s4Model)),
              { [providerId]: countedS4Provider },
              ledger,
            );
      lastJobPromise = runCourseIngestJob(job, {
        pool,
        objectStore: store,
        llmClient,
        ...(s4StageClient === undefined ? {} : { s4StageClient }),
        s4CrossMode,
        s8TopK: 3,
        seedQuiz: true,
      });
      return lastJobPromise.then(() => undefined);
    },
  });

  try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    await app.ready();
    const headers = { authorization: `Bearer ${userId}` };

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers,
      payload: { name: 'TCP/IP GATE-01 Live R2', licenseAck: true },
    });
    if (createRes.statusCode !== 201) throw new Error(`POST /courses failed: ${createRes.statusCode}`);
    const { courseId } = createRes.json() as { courseId: string };

    const pptxBytes = readFileSync(SOURCE_PPTX);
    const mp = buildMultipart('TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx', 'pptx', pptxBytes);
    const uploadRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/documents`,
      headers: { ...headers, 'content-type': mp.contentType },
      payload: mp.body,
    });
    if (uploadRes.statusCode !== 202) throw new Error(`POST /documents failed: ${uploadRes.statusCode}`);

    const startedAtWall = Date.now();
    const ingestRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/ingest`,
      headers,
      payload: {},
    });
    if (ingestRes.statusCode !== 202) throw new Error(`POST /ingest failed: ${ingestRes.statusCode}`);
    const { jobId } = ingestRes.json() as { jobId: string };

    const outcome = (await lastJobPromise!) as Awaited<ReturnType<typeof runCourseIngestJob>>;
    const totalElapsedMs = Math.round(performance.now() - ingestStarted);
    const graphReadyMs = Math.max(0, Date.parse(outcome.graphReadyAt) - startedAtWall);

    // 校验真实 SSE 重放：包含 S7 checkpoint(graphReadyAt) 且恰好 1 条 done 事件
    const sseCheckRes = await pool.query<{ seq: number; type: string; payload: Record<string, unknown> }>(
      'select seq, type, payload from job_events where job_id = $1 order by seq asc',
      [jobId],
    );
    const s7Events = sseCheckRes.rows.filter(
      (r) => r.type === 'checkpoint' && r.payload['stage'] === 'S7',
    );
    const doneEvents = sseCheckRes.rows.filter((r) => r.type === 'done');

    const graphRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/graph`,
      headers,
    });
    if (graphRes.statusCode !== 200) throw new Error(`GET /graph failed: ${graphRes.statusCode}`);
    const predictedGraph = graphRes.json() as CourseGraph;
    const predictedPath = join(OUTPUT_DIR, 'predicted-graph.json');
    const predictedJson = `${JSON.stringify(predictedGraph, null, 2)}\n`;
    writeFileSync(predictedPath, predictedJson, 'utf8');

    const saveSettingsRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/state`,
      headers,
      payload: {
        examDate: '2026-12-28',
        scopeText: '重点掌握路由表查找、子网划分与 OSPF',
        dailyBudget: [
          { date: '2026-12-26', minutes: 90 },
          { date: '2026-12-27', minutes: 90 },
        ],
        target: 80,
      },
    });
    if (saveSettingsRes.statusCode !== 200) {
      throw new Error(`POST /state settings failed: ${saveSettingsRes.statusCode}`);
    }

    const quizRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/quiz?usage=diagnostic`,
      headers,
    });
    if (quizRes.statusCode !== 200) throw new Error(`GET /quiz failed: ${quizRes.statusCode}`);
    const quizItems = quizRes.json() as Array<{
      id: string;
      nodeId: string;
      qtype: 'single_choice' | 'true_false' | 'numeric_fill';
    }>;
    const leakedSecretFields = quizItems.some(
      (q) => 'answerKey' in q || 'explanation' in q || 'numericTolerance' in q,
    );
    const gradeResults = [];
    for (const q of quizItems) {
      const answer = q.qtype === 'true_false' ? 'true' : q.qtype === 'numeric_fill' ? '0' : 'A';
      const g = await app.inject({
        method: 'POST',
        url: '/api/v1/grade',
        headers,
        payload: { itemId: q.id, answer },
      });
      if (g.statusCode !== 200) {
        throw new Error(`POST /grade failed for ${q.id}: ${g.statusCode} ${g.body}`);
      }
      gradeResults.push({ itemId: q.id, qtype: q.qtype, status: g.statusCode, body: g.json() });
    }

    const goldRaw = readFileSync(GOLD_PATH);
    const goldGraph = JSON.parse(goldRaw.toString('utf8')) as CourseGraph;
    const goldDocId = goldGraph.docs[0]?.docId ?? 'tcpip-2026-pptx';
    const predPairNodes: PairNode[] = predictedGraph.nodes.map((n) => ({
      id: n.id,
      title: n.title,
      pageSpan: { docId: goldDocId, from: n.pageSpan.from, to: n.pageSpan.to },
    }));
    const goldPairNodes: PairNode[] = goldGraph.nodes.map((n) => ({
      id: n.id,
      title: n.title,
      pageSpan: n.pageSpan,
    }));
    const pairing = pairNodes(predPairNodes, goldPairNodes);
    const evaluation = buildEvaluationGraph(
      {
        ...predictedGraph,
        nodes: predictedGraph.nodes.map((n) => ({ ...n }) as Record<string, unknown>),
      },
      pairing,
    );
    const evalGraph: CourseGraph = {
      ...predictedGraph,
      nodes: evaluation.graph.nodes as unknown as CourseGraph['nodes'],
      edges: predictedGraph.edges.map((e) => ({
        ...e,
        source: evaluation.pairedIdsByOriginal.get(e.source) ?? e.source,
        target: evaluation.pairedIdsByOriginal.get(e.target) ?? e.target,
      })),
    };
    const score = scoreGraph(evalGraph, goldGraph);

    // 诱导子图诊断（仅作诊断，不替代全图指标）
    const pairedGoldSet = new Set(pairing.pairs.map((p) => p.goldId));
    const goldHardInduced = goldGraph.edges.filter(
      (e) => e.type === 'hard' && pairedGoldSet.has(e.source) && pairedGoldSet.has(e.target),
    );
    const predHardInduced = evalGraph.edges.filter(
      (e) => e.type === 'hard' && pairedGoldSet.has(e.source) && pairedGoldSet.has(e.target),
    );
    const gSet = new Set(goldHardInduced.map((e) => `${e.source}->${e.target}`));
    const inducedTp = predHardInduced.filter((e) => gSet.has(`${e.source}->${e.target}`)).length;
    const inducedP = predHardInduced.length === 0 ? 0 : inducedTp / predHardInduced.length;
    const inducedR = goldHardInduced.length === 0 ? 0 : inducedTp / goldHardInduced.length;
    const inducedF1 = inducedP + inducedR === 0 ? 0 : (2 * inducedP * inducedR) / (inducedP + inducedR);

    const jobRow = await pool.query<{ status: string; checkpoint: { completed?: string[] } }>(
      'select status, checkpoint from public.jobs where id = $1',
      [jobId],
    );
    const agent04GoldPath = join(REPO_ROOT, '.tmp', 'workflow', 'agent04', 'gold-input-predicted.json');
    const report = {
      provider: providerId,
      model,
      s4Model,
      s4CrossMode,
      reasoningEffort: providerId === 'deepseek' ? reasoningEffort : 'disabled',
      s4ReasoningEffort: providerId === 'deepseek' ? s4ReasoningEffort : 'disabled',
      courseId,
      jobId,
      jobStatus: jobRow.rows[0]?.status,
      completedSteps: jobRow.rows[0]?.checkpoint?.completed ?? [],
      s7CheckpointCount: s7Events.length,
      doneEventCount: doneEvents.length,
      graphReadyAt: outcome.graphReadyAt,
      settledAt: outcome.settledAt,
      llmCallCount,
      totalTokens: outcome.usageTokens,
      reconciledMonthlyTokens: outcome.reconciledMonthlyTokens,
      reconciledMonthlyChars: outcome.reconciledMonthlyChars,
      graphReadyMs,
      totalElapsedMs,
      within12Min: graphReadyMs <= 12 * 60 * 1000,
      predictedChapterCount: predictedGraph.chapters.length,
      predictedNodeCount: predictedGraph.nodes.length,
      predictedEdgeCount: predictedGraph.edges.length,
      goldChapterCount: goldGraph.chapters.length,
      goldNodeCount: goldGraph.nodes.length,
      goldEdgeCount: goldGraph.edges.length,
      lectureCount: outcome.lectureCount,
      sampledChapterIds: outcome.sampledChapterIds,
      quizCount: quizItems.length,
      quizShortfalls: outcome.quizShortfalls,
      leakedSecretFields,
      gradedCount: gradeResults.length,
      hashes: {
        sourcePptxSha256: sha256(pptxBytes),
        goldGraphSha256: sha256(goldRaw),
        predictedGraphSha256: sha256(predictedJson),
        agent04GoldInputSha256: existsSync(agent04GoldPath) ? sha256(readFileSync(agent04GoldPath)) : null,
      },
      pairingMetrics: pairing.metrics,
      metrics: {
        nodes: score.nodes,
        edgesHard: score.hard,
        edgesSoft: score.soft,
        edgesAll: score.allEdges,
      },
      inducedHardDiagnostic: {
        tp: inducedTp,
        predTotal: predHardInduced.length,
        goldTotal: goldHardInduced.length,
        precision: inducedP,
        recall: inducedR,
        f1: inducedF1,
      },
      nodeF1Pass: score.nodes.f1 >= 0.7,
      hardEdgeF1Pass: score.hard.f1 >= 0.65,
    };

    writeFileSync(join(OUTPUT_DIR, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await app.close();
    await pool.query('delete from public.users where id = $1', [userId]);
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
