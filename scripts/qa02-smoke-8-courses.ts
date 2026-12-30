/**
 * QA-02 AC3 —— 真实生产默认 `deepseek-flash` 8 门样本课图谱冒烟脚本（成本控制版）。
 *
 * - 默认为「图谱冒烟」范围：运行真实 S1–S7 + S12 结算，显式关闭 S8 讲义与 S9 出题（`runS8: false, seedQuiz: false`）；
 * - 取消全局 `max_tokens` 统一下限，按 `DEFAULT_STAGE_THINKING_POLICY` 分阶段分配 reasoning effort；
 * - 接入两层调用前原子预算：单课程（默认 total ≤300k, output ≤80k）与整批 8 课（默认 total ≤800k, output ≤200k）；
 * - 逐次物理调用（含失败、修复、重试、超时）写入 `.tmp/workflow/qa02/smoke-8-courses/calls.jsonl`，
 *   仅记录数量与诊断元数据，不保存思考正文或原始 prompt；未知 usage 单列，不填成 0。
 */
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_STAGE_THINKING_POLICY,
  EIGHT_COURSE_SMOKE_BUDGET,
  LLMClient,
  PreCallBudget,
  SINGLE_COURSE_TEST_BUDGET,
  chatProvider,
  routesFromEnv,
  type CallTelemetryRecord,
  type StageThinkingPolicy,
  type ThinkingEffort,
} from '../packages/agent/src/index.js';
import { CourseGraphSchema } from '../packages/schema/src/index.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { buildServer } from '../apps/api/src/server.js';
import { MemoryObjectStore } from '../apps/api/src/storage.js';
import { runCourseIngestJob } from '../apps/api/src/workers/ingest.js';
import { PgLedger } from '../apps/api/src/workers/ledger.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURE_DIR = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST_PATH = join(FIXTURE_DIR, 'manifest.json');
const MIGRATIONS_FOLDER = join(REPO_ROOT, 'packages', 'db', 'drizzle');
const OUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'qa02', 'smoke-8-courses');

interface Sample {
  course: string;
  slug: string;
  file: string;
  format: 'pptx' | 'pdf';
  pages: number;
  hasTextLayer?: boolean;
}

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function routeEnv(model: string): Record<string, string> {
  return {
    LLM_FAST_PRIMARY: `deepseek:${model}`,
    LLM_FAST_FALLBACK: `deepseek:${model}`,
    LLM_REASONING_PRIMARY: `deepseek:${model}`,
    LLM_REASONING_FALLBACK: `deepseek:${model}`,
    LLM_VERIFY_PRIMARY: `deepseek:${model}`,
    LLM_VERIFY_FALLBACK: `deepseek:${model}`,
    LLM_VISION_PRIMARY: `deepseek:${model}`,
    LLM_VISION_FALLBACK: `deepseek:${model}`,
  };
}

function parseEffort(raw: string | undefined): ThinkingEffort | undefined {
  const v = raw?.trim().toLowerCase();
  return v === 'off' || v === 'low' || v === 'medium' || v === 'high' || v === 'max'
    ? v
    : undefined;
}

function buildMultipart(
  filename: string,
  kind: 'pptx' | 'pdf',
  bytes: Buffer,
): { body: Buffer; contentType: string } {
  const boundary = `----ExamGraphQa02_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const mime =
    kind === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${mime}\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return { body: Buffer.concat([head, bytes, tail]), contentType: `multipart/form-data; boundary=${boundary}` };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const env = loadEnv();
  const apiKey = env['DEEPSEEK_API_KEY']?.trim();
  if (!apiKey) throw new Error('缺少 DEEPSEEK_API_KEY（不打印密钥）');
  const baseUrl = env['DEEPSEEK_BASE_URL']?.trim() || 'https://api.deepseek.com';
  const model = env['DEEPSEEK_MODEL']?.trim() || 'deepseek-flash';
  const stageEffortOverrides: Partial<StageThinkingPolicy> = {};
  const s3Override = parseEffort(process.env['QA02_S3_EFFORT']);
  const s4Override = parseEffort(process.env['QA02_S4_EFFORT']);
  if (s3Override !== undefined) stageEffortOverrides.S3 = s3Override;
  if (s4Override !== undefined) stageEffortOverrides.S4 = s4Override;
  const effectivePolicy = { ...DEFAULT_STAGE_THINKING_POLICY, ...stageEffortOverrides };

  const onlySlugs = process.env['QA02_ONLY_SLUGS']
    ? new Set(process.env['QA02_ONLY_SLUGS'].split(',').map((s) => s.trim()).filter(Boolean))
    : null;
  const runS8 = process.env['QA02_RUN_S8'] === '1';
  const seedQuiz = process.env['QA02_SEED_QUIZ'] === '1';
  const batchBudget = new PreCallBudget({
    maxTotalTokens: Number(
      process.env['QA02_BATCH_MAX_TOTAL_TOKENS'] ?? EIGHT_COURSE_SMOKE_BUDGET.maxTotalTokens,
    ),
    maxCompletionTokens: Number(
      process.env['QA02_BATCH_MAX_COMPLETION_TOKENS'] ??
        EIGHT_COURSE_SMOKE_BUDGET.maxCompletionTokens,
    ),
  });
  const courseMaxTotal = Number(
    process.env['QA02_COURSE_MAX_TOTAL_TOKENS'] ?? SINGLE_COURSE_TEST_BUDGET.maxTotalTokens,
  );
  const courseMaxCompletion = Number(
    process.env['QA02_COURSE_MAX_COMPLETION_TOKENS'] ??
      SINGLE_COURSE_TEST_BUDGET.maxCompletionTokens,
  );
  const dbUrl =
    process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
    'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';

  const db = drizzle(dbUrl);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as { samples: Sample[] };
  const samples = manifest.samples.filter((s) => onlySlugs === null || onlySlugs.has(s.slug));
  const callsLogPath = join(OUT_DIR, 'calls.jsonl');
  writeFileSync(callsLogPath, '', 'utf8');
  console.log(
    `QA-02 AC3 graph-smoke starting: ${samples.length} courses, model=${model}, runS8=${runS8}, seedQuiz=${seedQuiz}, policy=${JSON.stringify(effectivePolicy)}`,
  );

  const pool = new Pool({ connectionString: dbUrl });
  const store = new MemoryObjectStore();
  const userId = `u_qa02_smoke_${Date.now()}`;
  const app = buildServer({
    pool,
    objectStore: store,
    autoPurgeOnDelete: false,
    deletionSweepIntervalMs: 0,
    rateLimits: {
      courseCreate: { max: 50, windowMs: 86_400_000 },
      courseIngest: { max: 50, windowMs: 3_600_000 },
      general: { max: 600, windowMs: 60_000 },
    },
    logger: false,
  });
  await app.ready();

  const results: Array<Record<string, unknown>> = [];
  let budgetExhausted = false;
  try {
    for (const sample of samples) {
      if (budgetExhausted) {
        results.push({
          slug: sample.slug,
          course: sample.course,
          format: sample.format,
          pages: sample.pages,
          hasTextLayer: sample.hasTextLayer ?? true,
          status: 'BUDGET_EXHAUSTED',
          schemaValid: false,
          error: '整批预算耗尽，验证未完成',
        });
        continue;
      }
      const t0 = performance.now();
      const filePath = join(FIXTURE_DIR, sample.file);
      const fileBytes = readFileSync(filePath);
      const inputSha256 = sha256(fileBytes);
      const filename = sample.file.split('/').at(-1) ?? `${sample.slug}.${sample.format}`;
      console.log(`\n[${sample.slug}] start (${sample.format}, ${sample.pages}p, sha=${inputSha256.slice(0, 12)}...)`);

      const courseBudget = new PreCallBudget({
        maxTotalTokens: courseMaxTotal,
        maxCompletionTokens: courseMaxCompletion,
      });
      const onCallRecord = (record: CallTelemetryRecord) => {
        appendFileSync(callsLogPath, `${JSON.stringify({ slug: sample.slug, ...record })}\n`, 'utf8');
      };
      const rawProvider = chatProvider(baseUrl, apiKey, fetch, { providerKind: 'deepseek' });
      const llmClient = new LLMClient(
        routesFromEnv(routeEnv(model)),
        { deepseek: rawProvider },
        new PgLedger(pool, userId),
        undefined,
        {
          budgets: [courseBudget, batchBudget],
          onCallRecord,
          stageEffortOverrides,
        },
      );

      let entry: Record<string, unknown>;
      try {
        const createRes = await app.inject({
          method: 'POST',
          url: '/api/v1/courses',
          headers: { authorization: `Bearer ${userId}` },
          payload: { name: `QA02-${sample.slug}-${sample.course}`, licenseAck: true },
        });
        if (createRes.statusCode !== 201) {
          throw new Error(`CREATE_COURSE_${createRes.statusCode}:${createRes.body}`);
        }
        const { courseId } = createRes.json<{ courseId: string }>();

        const mp = buildMultipart(filename, sample.format, fileBytes);
        const docRes = await app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/documents`,
          headers: { authorization: `Bearer ${userId}`, 'content-type': mp.contentType },
          payload: mp.body,
        });
        if (docRes.statusCode !== 202) {
          throw new Error(`UPLOAD_DOC_${docRes.statusCode}:${docRes.body}`);
        }
        const jobId = `j_${randomUUID()}`;
        await pool.query(
          `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
           values($1, 'graph', $2, 'queued', 0, '{}'::jsonb)`,
          [jobId, courseId],
        );

        const outcome = await runCourseIngestJob(
          { jobId, courseId, userId, inputs: {} },
          {
            pool,
            objectStore: store,
            llmClient,
            s4CrossMode: 'top5',
            runS8,
            seedQuiz,
            ...(runS8 ? { s8TopK: 1 } : {}),
            modelLabels: {
              fast: `deepseek:${model}:${effectivePolicy.S2}`,
              reasoning: `deepseek:${model}:${effectivePolicy.S3}`,
              verify: `deepseek:${model}:${effectivePolicy.S9_verify}`,
            },
          },
        );
        const parsed = CourseGraphSchema.safeParse(outcome.graph);
        const outputJson = JSON.stringify(outcome.graph);
        const outputSha256 = sha256(outputJson);
        writeFileSync(join(OUT_DIR, `${sample.slug}.graph.json`), `${JSON.stringify(outcome.graph, null, 2)}\n`, 'utf8');

        const apiGraphRes = await app.inject({
          method: 'GET',
          url: `/api/v1/courses/${courseId}/graph`,
          headers: { authorization: `Bearer ${userId}` },
        });
        const apiGraphParsed = apiGraphRes.statusCode === 200 ? CourseGraphSchema.safeParse(apiGraphRes.json()) : null;
        const cSnap = courseBudget.snapshot();
        const elapsedMs = Math.round(performance.now() - t0);
        entry = {
          slug: sample.slug,
          course: sample.course,
          format: sample.format,
          pages: sample.pages,
          hasTextLayer: sample.hasTextLayer ?? true,
          courseId,
          jobId,
          status: parsed.success && apiGraphParsed?.success === true ? 'PASS' : 'SCHEMA_FAIL',
          schemaValid: parsed.success,
          apiGetGraphStatus: apiGraphRes.statusCode,
          apiGraphSchemaValid: apiGraphParsed?.success ?? false,
          s8Status: runS8 ? 'completed' : 'skipped_graph_smoke',
          s9Status: seedQuiz ? 'completed' : 'skipped_graph_smoke',
          s12Status: 'settled',
          nodeCount: outcome.graph.nodes.length,
          chapterCount: outcome.graph.chapters.length,
          edgeCount: outcome.graph.edges.length,
          warningsCount: outcome.warnings.length,
          warnings: outcome.warnings.slice(0, 10),
          inputSha256,
          outputSha256,
          llmCalls: cSnap.callsAttempted,
          blockedCalls: cSnap.callsBlocked,
          unknownUsageCalls: cSnap.unknownUsageCalls,
          promptTokens: cSnap.promptTokens,
          completionTokens: cSnap.completionTokens,
          reasoningTokens: cSnap.reasoningTokens,
          totalTokens: cSnap.totalTokens,
          unresolvedReservedTotalTokens: cSnap.unresolvedReservedTotalTokens,
          elapsedMs,
        };
      } catch (err) {
        const cSnap = courseBudget.snapshot();
        const msg = err instanceof Error ? err.message : String(err);
        const isBudget = msg.includes('TOKEN_BUDGET_EXCEEDED');
        if (isBudget && batchBudget.snapshot().callsBlocked > 0) budgetExhausted = true;
        const elapsedMs = Math.round(performance.now() - t0);
        entry = {
          slug: sample.slug,
          course: sample.course,
          format: sample.format,
          pages: sample.pages,
          hasTextLayer: sample.hasTextLayer ?? true,
          status: isBudget ? 'BUDGET_EXHAUSTED' : 'ERROR',
          schemaValid: false,
          s8Status: runS8 ? 'incomplete' : 'skipped_graph_smoke',
          s9Status: seedQuiz ? 'incomplete' : 'skipped_graph_smoke',
          s12Status: 'not_reached',
          error: isBudget ? `预算耗尽，验证未完成 (${msg})` : msg,
          inputSha256,
          llmCalls: cSnap.callsAttempted,
          blockedCalls: cSnap.callsBlocked,
          unknownUsageCalls: cSnap.unknownUsageCalls,
          promptTokens: cSnap.promptTokens,
          completionTokens: cSnap.completionTokens,
          reasoningTokens: cSnap.reasoningTokens,
          totalTokens: cSnap.totalTokens,
          unresolvedReservedTotalTokens: cSnap.unresolvedReservedTotalTokens,
          elapsedMs,
        };
      }
      results.push(entry);
      console.log(
        `[${sample.slug}] -> ${String(entry['status'])} nodes=${String(entry['nodeCount'] ?? '-')} edges=${String(entry['edgeCount'] ?? '-')} tok=${String(entry['totalTokens'] ?? 0)} (out=${String(entry['completionTokens'] ?? 0)}, reason=${String(entry['reasoningTokens'] ?? 0)}, unknown=${String(entry['unknownUsageCalls'] ?? 0)}) elapsed=${String(entry['elapsedMs'])}ms${entry['error'] ? ` err=${String(entry['error'])}` : ''}`,
      );
      writeFileSync(join(OUT_DIR, 'summary.partial.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8');
    }
  } finally {
    await app.close();
    if (process.env['QA02_KEEP_DB'] !== '1') {
      await pool.query('delete from public.users where id = $1', [userId]).catch(() => undefined);
    }
    await pool.end();
  }

  const passed = results.filter((r) => r['schemaValid'] === true && r['apiGraphSchemaValid'] === true).length;
  const bSnap = batchBudget.snapshot();
  const summary = {
    mode: runS8 || seedQuiz ? 'full-content' : 'graph-smoke',
    provider: 'deepseek',
    model,
    stagePolicy: effectivePolicy,
    s8Enabled: runS8,
    s9SeedQuizEnabled: seedQuiz,
    batchBudget: bSnap,
    callsLogPath,
    totalCourses: results.length,
    schemaValidCount: passed,
    allPassed: passed === results.length,
    generatedAt: new Date().toISOString(),
    results,
  };
  const summaryPath = join(OUT_DIR, 'summary.json');
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(`\nQA-02 AC3 COMPLETE (${summary.mode}): ${passed}/${results.length} schema-valid, batchTokens=${bSnap.totalTokens} (out=${bSnap.completionTokens}, reason=${bSnap.reasoningTokens}, unknownCalls=${bSnap.unknownUsageCalls}) -> ${summaryPath}`);
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
