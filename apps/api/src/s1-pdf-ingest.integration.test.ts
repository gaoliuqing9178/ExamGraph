/**
 * S1 PDF 解析与上游 HTTP 402 fail-fast 集成回归守卫（Codex 裁决 #4 §2、§3）：
 * 1. 有文本层 PDF（`modern-history/outline-notes.pdf`）经 `runCourseIngestJob` S1 真实解析 18 页、落库 `doc_pages` 且 `parse_status='done'`；
 *    当 S2 返回 `HTTP 402`（`ModelFailure('LLM_UPSTREAM_HTTP_402', 402)`）时，job 立即以 `LLM_UPSTREAM_HTTP_402` 失败并停止调用 S3–S12（绝不落入 `S7: 没有可发布的节点`）。
 * 2. 无文本层扫描 PDF（`data-structures/exam-papers-p1-6.pdf`）经 `runCourseIngestJob` S1 真实解析 6 页：
 *    全部页面带 `ocr_degraded` 诊断并写入 `warnings`，在无 OCR 服务下 S7 诚实失败为 `S7: 没有可发布的节点`（此用例仅为回归守卫，绝不冒充 QA-02 AC3 通过）。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LLMClient,
  ModelFailure,
  ProviderError,
  routesFromEnv,
  type StageClient,
} from '@examgraph/agent';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MemoryObjectStore } from './storage.js';
import { runCourseIngestJob } from './workers/ingest.js';
import { PgLedger } from './workers/ledger.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const MIGRATIONS_FOLDER = resolve(REPO_ROOT, 'packages/db/drizzle');
const PG_ENABLED = process.env['EXAMGRAPH_PG_TEST'] === '1';
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function make402Client(pool: Pool, userId: string, onCall: () => void): LLMClient {
  const routes = routesFromEnv({
    LLM_FAST_PRIMARY: 'mock:m',
    LLM_FAST_FALLBACK: 'mock:m',
    LLM_REASONING_PRIMARY: 'mock:m',
    LLM_REASONING_FALLBACK: 'mock:m',
    LLM_VERIFY_PRIMARY: 'mock:m',
    LLM_VERIFY_FALLBACK: 'mock:m',
    LLM_VISION_PRIMARY: 'mock:m',
    LLM_VISION_FALLBACK: 'mock:m',
  });
  return new LLMClient(
    routes,
    {
      mock: async () => {
        onCall();
        throw new ProviderError(402);
      },
    },
    new PgLedger(pool, userId),
  );
}

describe.skipIf(!PG_ENABLED)('S1 PDF 解析与上游 402 fail-fast（集成，需 Postgres）', () => {
  let pool: Pool;
  const userIds: string[] = [];

  beforeAll(async () => {
    const db = drizzle(DB_URL);
    try {
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await db.$client.end();
    }
    pool = new Pool({ connectionString: DB_URL });
  });

  afterAll(async () => {
    if (userIds.length > 0) {
      await pool.query('delete from public.users where id = any($1::text[])', [userIds]);
    }
    await pool?.end();
  });

  async function seedPdfCourse(store: MemoryObjectStore, filename: string, relPath: string) {
    const bytes = readFileSync(resolve(REPO_ROOT, relPath));
    const userId = `u_s1pdf_${randomUUID().slice(0, 8)}`;
    const courseId = `c_s1pdf_${randomUUID().slice(0, 8)}`;
    const docId = `d_s1pdf_${randomUUID().slice(0, 8)}`;
    const jobId = `j_s1pdf_${randomUUID().slice(0, 8)}`;
    const storageKey = `${courseId}/source/${docId}.pdf`;
    userIds.push(userId);
    await store.put(storageKey, bytes);
    await pool.query(`insert into public.users(id, email) values($1, $2)`, [
      userId,
      `${userId}@test.local`,
    ]);
    await pool.query(
      `insert into public.courses(id, user_id, name, license, status) values($1, $2, $3, 'user-upload-private', 'parsing')`,
      [courseId, userId, filename],
    );
    await pool.query(
      `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
       values($1, $2, 'pdf', $3, $4, 1, $5, 'pending')`,
      [docId, courseId, filename, sha256(bytes), storageKey],
    );
    await pool.query(
      `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
       values($1, 'graph', $2, 'queued', 0, '{}'::jsonb)`,
      [jobId, courseId],
    );
    return { userId, courseId, docId, jobId };
  }

  it('有文本层 PDF 经 S1 解析落库，遇 HTTP 402 在 S2 fail-fast 且不调用后续阶段', async () => {
    const store = new MemoryObjectStore();
    const { userId, courseId, docId, jobId } = await seedPdfCourse(
      store,
      'outline-notes.pdf',
      'data/fixtures/pptx/modern-history/outline-notes.pdf',
    );
    let llmCalls = 0;
    const executed: string[] = [];

    await expect(
      runCourseIngestJob(
        { jobId, courseId, userId, inputs: {} },
        {
          pool,
          objectStore: store,
          llmClient: make402Client(pool, userId, () => {
            llmCalls += 1;
          }),
          onStepExecuted: (step) => executed.push(step),
        },
      ),
    ).rejects.toThrow('LLM_UPSTREAM_HTTP_402');

    expect(executed).toEqual(['S1', 'S2']);
    expect(llmCalls).toBe(1);

    const docRes = await pool.query<{ pages: number; parse_status: string }>(
      'select pages, parse_status from public.documents where id = $1',
      [docId],
    );
    expect(docRes.rows[0]).toEqual({ pages: 18, parse_status: 'done' });

    const pageRes = await pool.query<{ count: string; total_blocks: string }>(
      `select count(*)::text as count,
              sum(jsonb_array_length(layout->'blocks'))::text as total_blocks
       from public.doc_pages where doc_id = $1`,
      [docId],
    );
    expect(Number(pageRes.rows[0]?.count)).toBe(18);
    expect(Number(pageRes.rows[0]?.total_blocks)).toBeGreaterThan(100);

    const jobRes = await pool.query<{ completed: string[]; status: string }>(
      `select status,
              array(select jsonb_array_elements_text(coalesce(checkpoint->'completed', '[]'::jsonb))) as completed
       from public.jobs where id = $1`,
      [jobId],
    );
    expect(jobRes.rows[0]?.completed).toEqual(['S1']);
    expect(jobRes.rows[0]?.status).not.toBe('done');
  });

  it('无文本层扫描 PDF 经 S1 标 ocr_degraded 并在 S7 诚实失败（非 AC3 通过）', async () => {
    const store = new MemoryObjectStore();
    const { userId, courseId, docId, jobId } = await seedPdfCourse(
      store,
      'exam-papers-p1-6.pdf',
      'data/fixtures/pptx/data-structures/exam-papers-p1-6.pdf',
    );
    const stubStageClient: StageClient = {
      async request(_scope, req) {
        return {
          data: req.schema.parse({ chapters: [{ docId, title: '扫描页', pageFrom: 1, pageTo: 6 }] }),
          model: 'stub',
          usage: { promptTokens: 0, completionTokens: 0 },
          latencyMs: 0,
        };
      },
    };
    // 无文本层页面 S3 不应产生任何节点，确保直接验证 S1 ocr_degraded + S7 无可发布节点
    const non402Stub: StageClient = {
      async request(_scope, req) {
        if (_scope.stepKey === 'S2:skeleton') return stubStageClient.request(_scope, req);
        throw new ModelFailure('NO_TEXT_LAYER_EXPECTED');
      },
    };

    await expect(
      runCourseIngestJob(
        { jobId, courseId, userId, inputs: {} },
        {
          pool,
          objectStore: store,
          llmClient: make402Client(pool, userId, () => {}),
          stageClient: non402Stub,
          pdfOcrAdapter: null,
        },
      ),
    ).rejects.toThrow('S7: 没有可发布的节点');

    const docRes = await pool.query<{ pages: number; parse_status: string }>(
      'select pages, parse_status from public.documents where id = $1',
      [docId],
    );
    expect(docRes.rows[0]).toEqual({ pages: 6, parse_status: 'done' });

    const diagRes = await pool.query<{ degraded_pages: string }>(
      `select count(*)::text as degraded_pages
       from public.doc_pages
       where doc_id = $1
         and coalesce(layout->'diagnostics', '[]'::jsonb) @> '[{"code":"ocr_degraded"}]'::jsonb`,
      [docId],
    );
    expect(Number(diagRes.rows[0]?.degraded_pages)).toBe(6);

    const jobRes = await pool.query<{ status: string; warnings: string[] }>(
      `select status,
              array(select jsonb_array_elements_text(coalesce(checkpoint->'output'->'warnings', checkpoint->'state'->'warnings', checkpoint->'warnings', '[]'::jsonb))) as warnings
       from public.jobs where id = $1`,
      [jobId],
    );
    expect(jobRes.rows[0]?.status).not.toBe('done');
    expect(jobRes.rows[0]?.warnings.join('\n')).toContain('6/6 页缺少可用文本层');
  });
});
