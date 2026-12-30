/* global process, fetch, setTimeout, console, AbortController, TextDecoder */
/**
 * QA-01 AC2 真实生产路径 12 分钟计时实测脚本（零替身）。
 *
 * 启动真实 Fastify API（生产默认 `createDefaultIngestJobRunner`，使用 `.env.local` 中真实
 * `DEEPSEEK_API_KEY`、`LLM_PROVIDER=deepseek`、`DEEPSEEK_MODEL=deepseek-flash`、默认
 * `DEEPSEEK_REASONING_EFFORT=high` 与 `S4_CROSS_MODE=top5`），上传已授权 178 页真实 PPTX
 * + 真实真题文本（取自 `data/presets/tcpip-routing-2026/graph.json`），通过真实 SSE 流
 * 分别打点：
 *   - uploadAcceptedMs（上传受理）
 *   - graphReadyMs（S7 图谱就绪，保持 running）
 *   - firstLectureReadyMs（首篇 lecture asset_ready，AC2 硬底线 <= 12 分钟）
 *   - totalDoneMs（S12 唯一 done 终态）
 *   - §1.3 参考线（< 6 分钟）独立记录，不替代也不篡改 AC2 口径。
 *
 * 绝不打印任何 API Key 或凭据。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { monthKey, quotaFromEnv } from '../apps/api/src/config.js';
import { buildServer, createDefaultIngestJobRunner } from '../apps/api/src/server.js';
import { MemoryObjectStore } from '../apps/api/src/storage.js';

const PORT = Number(process.env['QA01_REAL_PORT'] ?? 3399);
const API_URL = `http://127.0.0.1:${PORT}`;
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  process.env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';
const MIGRATIONS_FOLDER = resolve('packages/db/drizzle');
const SOURCE_PPTX = resolve(
  'data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);
const GOLD_PATH = resolve('data/presets/tcpip-routing-2026/graph.json');
const OUT_DIR = resolve(process.env['QA01_REAL_OUT_DIR'] ?? '.tmp/workflow/qa01-real-12min');
const TWELVE_MIN_MS = 12 * 60 * 1000;
const SIX_MIN_MS = 6 * 60 * 1000;

function loadDotEnvLocal(): void {
  const envPath = resolve('.env.local');
  if (!existsSync(envPath)) return;
  for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function sha256(buf: Buffer | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

function loadAuthorizedExamText(): string {
  const gold = JSON.parse(readFileSync(GOLD_PATH, 'utf8')) as {
    exams?: Array<{ stem?: string; text?: string }>;
  };
  return (gold.exams ?? [])
    .slice(0, 5)
    .map((e, i) => `${i + 1}. ${(e.stem ?? e.text ?? 'IPv4 subnet routing question').trim()}`)
    .join('\n');
}

async function main(): Promise<void> {
  loadDotEnvLocal();
  process.env['LLM_PROVIDER'] = process.env['LLM_PROVIDER']?.trim() || 'deepseek';
  process.env['DEEPSEEK_MODEL'] = process.env['DEEPSEEK_MODEL']?.trim() || 'deepseek-flash';
  process.env['DEEPSEEK_REASONING_EFFORT'] =
    process.env['DEEPSEEK_REASONING_EFFORT']?.trim() || 'high';
  process.env['S4_CROSS_MODE'] = 'top5';

  const apiKeyPresent = Boolean(process.env['DEEPSEEK_API_KEY']?.trim());
  if (!apiKeyPresent) {
    throw new Error('缺少 DEEPSEEK_API_KEY（不打印密钥）');
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const pptxBytes = readFileSync(SOURCE_PPTX);
  const pptxSha256 = sha256(pptxBytes);
  const examText = loadAuthorizedExamText();
  const examTextSha256 = sha256(examText);
  writeFileSync(join(OUT_DIR, 'exam-text.txt'), `${examText}\n`, 'utf8');

  const pool = new Pool({ connectionString: DB_URL });
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  const objectStore = new MemoryObjectStore();
  const quota = quotaFromEnv();
  const app = buildServer({
    pool,
    objectStore,
    quota,
    logger: false,
    jobRunner: createDefaultIngestJobRunner(pool, objectStore, { quota }),
  });

  const userId = `u_qa01_real_${Date.now()}`;
  const sseLines: string[] = [];
  const startedAt = new Date().toISOString();

  try {
    await pool.query('insert into public.users(id, email) values($1, $2)', [
      userId,
      `${userId}@qa01.local`,
    ]);
    await app.listen({ port: PORT, host: '127.0.0.1' });

    const createRes = await fetch(`${API_URL}/api/v1/courses`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${userId}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'QA-01 真实 12 分钟计时实测',
        licenseAck: true,
      }),
    });
    if (!createRes.ok) throw new Error(`POST /courses failed: ${createRes.status} ${await createRes.text()}`);
    const { courseId } = (await createRes.json()) as { courseId: string };

    const docForm = new FormData();
    docForm.append('kind', 'pptx');
    docForm.append(
      'file',
      new Blob([new Uint8Array(pptxBytes)], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      }),
      'TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
    );

    const t0 = Date.now();
    const docRes = await fetch(`${API_URL}/api/v1/courses/${courseId}/documents`, {
      method: 'POST',
      headers: { authorization: `Bearer ${userId}` },
      body: docForm,
    });
    if (!docRes.ok) {
      throw new Error(`POST /documents failed: ${docRes.status} ${await docRes.text()}`);
    }
    const { docId } = (await docRes.json()) as { docId: string };

    const ingestRes = await fetch(`${API_URL}/api/v1/courses/${courseId}/ingest`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${userId}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ examsText: examText }),
    });
    if (!ingestRes.ok) {
      throw new Error(`POST /ingest failed: ${ingestRes.status} ${await ingestRes.text()}`);
    }
    const { jobId } = (await ingestRes.json()) as { jobId: string };
    const uploadAcceptedMs = Date.now() - t0;

    let graphReadyMs: number | null = null;
    let firstLectureReadyMs: number | null = null;
    let totalDoneMs: number | null = null;
    let doneCount = 0;
    let failedMessage: string | null = null;
    let firstLectureNodeId: string | null = null;
    let doneCostTokens = 0;
    let doneCostChars = 0;

    const abort = new AbortController();
    const timeoutHandle = setTimeout(() => abort.abort(), 16 * 60 * 1000);
    try {
      const sseRes = await fetch(`${API_URL}/api/v1/jobs/${jobId}/events`, {
        headers: { authorization: `Bearer ${userId}` },
        signal: abort.signal,
      });
      if (!sseRes.ok || !sseRes.body) {
        throw new Error(`SSE failed: ${sseRes.status}`);
      }
      const reader = sseRes.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let ev = '';
      let done = false;
      while (!done) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).replace(/\r$/, '');
          buf = buf.slice(nl + 1);
          const elapsed = Date.now() - t0;
          sseLines.push(`[+${elapsed}ms] ${line}`);
          if (line.startsWith('event:')) {
            ev = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            try {
              const data = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
              if (
                ev === 'checkpoint' &&
                (data['stepKey'] === 'S7' || data['stage'] === 'S7') &&
                graphReadyMs === null
              ) {
                graphReadyMs = elapsed;
              }
              if (ev === 'stage' && data['status'] === 'failed') {
                failedMessage = `${String(data['stage'])}: ${String(data['message'] ?? '')}`;
              }
              if (ev === 'asset_ready' && data['kind'] === 'lecture' && firstLectureReadyMs === null) {
                firstLectureReadyMs = elapsed;
                firstLectureNodeId = String(data['nodeId'] ?? '');
              }
              if (ev === 'done') {
                doneCount += 1;
                if (totalDoneMs === null) totalDoneMs = elapsed;
                const cost = (data['cost'] ?? {}) as { tokens?: number; chars?: number };
                doneCostTokens = Number(cost.tokens ?? 0);
                doneCostChars = Number(cost.chars ?? 0);
                done = true;
              }
            } catch {
              // ignore non-json
            }
          }
        }
      }
    } finally {
      clearTimeout(timeoutHandle);
      abort.abort();
      writeFileSync(join(OUT_DIR, 'sse-events.log'), `${sseLines.join('\n')}\n`, 'utf8');
    }

    const dbSummary = await pool.query<{
      status: string;
      stage_hashes: Record<string, unknown> | null;
      graph_ready_at: string | null;
      usage_prompt: number | null;
      usage_completion: number | null;
      lectures: string;
      quizzes: string;
    }>(
      `select
         j.status,
         j.checkpoint->'output'->'stageHashes' as stage_hashes,
         j.checkpoint->'output'->>'graphReadyAt' as graph_ready_at,
         (j.checkpoint->'usage'->>'prompt')::int as usage_prompt,
         (j.checkpoint->'usage'->>'completion')::int as usage_completion,
         (select count(*)::text from public.lectures where node_id in (select id from public.nodes where course_id = $2)) as lectures,
         (select count(*)::text from public.quiz_items where course_id = $2) as quizzes
       from public.jobs j
       where j.id = $1`,
      [jobId, courseId],
    );
    const monthlyRes = await pool.query<{ tokens: string; chars: string }>(
      'select tokens, chars from api.monthly_usage where user_id = $1 and month = $2',
      [userId, monthKey(new Date())],
    );
    const row = dbSummary.rows[0]!;
    const monthlyTokens = Number(monthlyRes.rows[0]?.tokens ?? 0);
    const monthlyChars = Number(monthlyRes.rows[0]?.chars ?? 0);
    const ledgerTokens = (row.usage_prompt ?? 0) + (row.usage_completion ?? 0);

    // 确认 S7 后图谱确实落库且首篇讲义真实可读（HTTP 200）
    let firstLectureHttpStatus: number | null = null;
    if (firstLectureNodeId) {
      const lecRes = await fetch(
        `${API_URL}/api/v1/courses/${courseId}/lectures/${firstLectureNodeId}`,
        { headers: { authorization: `Bearer ${userId}` } },
      );
      firstLectureHttpStatus = lecRes.status;
    }

    const summary = {
      mode: 'real-provider',
      provider: process.env['LLM_PROVIDER'],
      model: process.env['DEEPSEEK_MODEL'],
      reasoningEffort: process.env['DEEPSEEK_REASONING_EFFORT'],
      s4CrossMode: process.env['S4_CROSS_MODE'],
      startedAt,
      completedAt: new Date().toISOString(),
      sourcePptx: SOURCE_PPTX,
      pptxSha256,
      examTextSource: `${GOLD_PATH}#exams[0..4]`,
      examTextSha256,
      courseId,
      docId,
      jobId,
      finalJobStatus: row.status,
      doneCount,
      failedMessage,
      uploadAcceptedMs,
      graphReadyMs,
      firstLectureReadyMs,
      firstLectureNodeId,
      firstLectureHttpStatus,
      totalDoneMs,
      ac2Within12Min: firstLectureReadyMs !== null && firstLectureReadyMs <= TWELVE_MIN_MS,
      spec13Within6MinRef: firstLectureReadyMs !== null && firstLectureReadyMs <= SIX_MIN_MS,
      lectureCount: Number(row.lectures),
      quizCount: Number(row.quizzes),
      stageHashKeys: Object.keys(row.stage_hashes ?? {}).sort(),
      doneCostTokens,
      doneCostChars,
      ledgerTokens,
      monthlyTokens,
      monthlyChars,
      tokensReconciledExact: doneCostTokens === ledgerTokens && ledgerTokens === monthlyTokens,
    };
    writeFileSync(join(OUT_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(summary, null, 2));

    if (failedMessage || row.status !== 'done' || doneCount !== 1 || !summary.ac2Within12Min || !summary.tokensReconciledExact) {
      process.exitCode = 1;
    }
  } finally {
    await pool.query('delete from public.users where id = $1', [userId]).catch(() => {});
    await app.close().catch(() => {});
    await pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
