/**
 * QA-01 E2E 真实后端服务入口（仅替换外部 LLM / TTS 边界；鉴权、上传、队列、
 * Postgres、PgLedger、SSE、S1–S12、讲义/音频/图表路由、判分与学习状态全部走真实生产实现）。
 * 严禁在生产默认启动中使用本文件。
 */
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LLMClient,
  generateQuizForNode,
  routesFromEnv,
} from '@examgraph/agent';
import { CourseGraphSchema, DocPageSchema, type DocPage } from '@examgraph/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { buildServer } from '../apps/api/src/server.js';
import { enqueueDiagramBatch } from '../apps/api/src/routes/diagrams.js';
import { MemoryObjectStore } from '../apps/api/src/storage.js';
import { withUserContext } from '../apps/api/src/db.js';
import { runCourseIngestJob } from '../apps/api/src/workers/ingest.js';
import { PgLedger } from '../apps/api/src/workers/ledger.js';
import { enqueueAudioBatch } from '../apps/api/src/workers/tts.js';
import { createQa01StubLlmProvider, createQa01StubTtsClient } from './qa01-external-stubs.js';

const PORT = Number(process.env['QA01_API_PORT'] ?? 3299);
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  process.env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIGRATIONS_FOLDER = resolve(REPO_ROOT, 'packages/db/drizzle');

function stubRoutes() {
  return routesFromEnv({
    LLM_FAST_PRIMARY: 'stub:qa01-fast',
    LLM_FAST_FALLBACK: 'stub:qa01-fast',
    LLM_REASONING_PRIMARY: 'stub:qa01-reasoning',
    LLM_REASONING_FALLBACK: 'stub:qa01-reasoning',
    LLM_VERIFY_PRIMARY: 'stub:qa01-verify',
    LLM_VERIFY_FALLBACK: 'stub:qa01-verify',
    LLM_VISION_PRIMARY: 'stub:qa01-vision',
    LLM_VISION_FALLBACK: 'stub:qa01-vision',
  });
}

async function seedInlineAndSelfcheck(
  pool: Pool,
  userId: string,
  courseId: string,
  jobId: string,
  llmClient: LLMClient,
) {
  const { graph, pages } = await withUserContext(pool, userId, async (db) => {
    const gRes = await db.query<{ graph: unknown }>(
      'select graph from api.course_graphs where course_id = $1',
      [courseId],
    );
    const pRes = await db.query<{ layout: unknown }>(
      `select p.layout from public.doc_pages p
       join public.documents d on d.id = p.doc_id
       where d.course_id = $1
       order by p.doc_id asc, p.page asc`,
      [courseId],
    );
    const parsedPages: DocPage[] = [];
    for (const row of pRes.rows) {
      const ok = DocPageSchema.safeParse(row.layout);
      if (ok.success) parsedPages.push(ok.data);
    }
    return { graph: CourseGraphSchema.parse(gRes.rows[0]!.graph), pages: parsedPages };
  });

  const stageClient = { request: (scope: Parameters<LLMClient['request']>[0], req: Parameters<LLMClient['request']>[1]) => llmClient.request(scope, req) };
  // 为全部节点（至多 24 个）补齐 3 道随堂练习 + 1 道客观自检题（全部经真实 generateQuizForNode 与 /grade 路径）
  const targets = [...graph.nodes]
    .sort((a, b) => b.weight.value - a.weight.value || a.id.localeCompare(b.id))
    .slice(0, 24);

  for (const node of targets) {
    for (const spec of [
      { usage: 'inline' as const, count: 3 },
      { usage: 'selfcheck' as const, count: 1 },
    ]) {
      const res = await generateQuizForNode(
        {
          courseId,
          node: {
            id: node.id,
            chapterId: node.chapterId,
            title: node.title,
            summary: node.summary,
            nodeType: node.nodeType,
            difficulty: node.difficulty,
            terms: node.terms,
            pageSpan: node.pageSpan,
            evidence: node.evidence,
          },
          pages,
          usage: spec.usage,
          questionCount: spec.count,
        },
        stageClient,
        { courseId, jobId },
      );
      await withUserContext(pool, userId, async (db) => {
        for (const item of res.items) {
          const itemId = `q_${spec.usage}_${randomUUID().slice(0, 8)}`;
          const stored = { ...item, id: itemId, usage: spec.usage };
          await db.query(
            `insert into public.quiz_items(id, course_id, node_id, qtype, stem, options, answer_key, trust_tier)
             values($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
             on conflict (id) do nothing`,
            [
              itemId,
              courseId,
              node.id,
              stored.qtype,
              stored.stem,
              stored.options ? JSON.stringify(stored.options) : null,
              stored.answerKey,
              stored.trustTier,
            ],
          );
          await db.query(
            `insert into api.quiz_payloads(id, payload) values($1, $2::jsonb)
             on conflict (id) do nothing`,
            [itemId, JSON.stringify(stored)],
          );
        }
      });
    }
  }
}

async function main() {
  const pool = new Pool({ connectionString: DB_URL });
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  const objectStore = new MemoryObjectStore();
  const ttsClient = createQa01StubTtsClient();
  const stubProvider = createQa01StubLlmProvider();
  const routes = stubRoutes();
  const createdUsers = new Set<string>();

  const makeBoundClient = () => ({
    request: async (
      scope: Parameters<LLMClient['request']>[0],
      req: Parameters<LLMClient['request']>[1],
    ) => {
      const ownerRes = await pool.query<{ user_id: string }>(
        'select user_id from public.courses where id = $1',
        [scope.courseId],
      );
      const ownerId = ownerRes.rows[0]?.user_id;
      if (!ownerId) throw new Error(`COURSE_NOT_FOUND:${scope.courseId}`);
      return new LLMClient(routes, { stub: stubProvider }, new PgLedger(pool, ownerId)).request(
        scope,
        req,
      );
    },
  });

  const app = buildServer({
    pool,
    objectStore,
    ttsClient,
    logger: false,
    rateLimits: {
      courseCreate: { max: 50, windowMs: 86_400_000 },
      courseIngest: { max: 50, windowMs: 3_600_000 },
      general: { max: 600, windowMs: 60_000 },
    },
    lectureClient: makeBoundClient(),
    diagramClient: makeBoundClient(),
    jobRunner: async (job) => {
      createdUsers.add(job.userId);
      const ledger = new PgLedger(pool, job.userId);
      const llmClient = new LLMClient(routes, { stub: stubProvider }, ledger);
      await runCourseIngestJob(job, {
        pool,
        objectStore,
        llmClient,
        s8TopK: 24,
        onS10: async () => {
          const outcome = await enqueueAudioBatch({
            pool,
            objectStore,
            userId: job.userId,
            courseId: job.courseId,
            ttsClient,
          });
          return {
            status: 'completed',
            chars: outcome.billedChars,
          };
        },
        onS11: async ({ stageClient }) => {
          await seedInlineAndSelfcheck(pool, job.userId, job.courseId, job.jobId, llmClient);
          const handle = await enqueueDiagramBatch({
            pool,
            objectStore,
            userId: job.userId,
            courseId: job.courseId,
            count: 24,
            ...(stageClient === undefined ? {} : { diagramClient: stageClient }),
          });
          const res = await handle.done;
          return {
            status: res.failedCount > 0 ? 'degraded' : 'completed',
            diagramCount: res.verifiedCount + res.degradedCount,
            degradedDiagramCount: res.degradedCount,
          };
        },
      });
    },
  });

  // 仅测试用辅助端点（不替代任何业务 API）
  app.post('/__qa01/ensure-user', async (req, reply) => {
    const body = req.body as { userId?: string };
    const userId = body.userId?.trim();
    if (!userId) return reply.code(400).send({ error: 'missing userId' });
    await pool.query(
      'insert into public.users(id, email) values($1, $2) on conflict (id) do nothing',
      [userId, `${userId}@qa01.local`],
    );
    createdUsers.add(userId);
    return { ok: true, userId, stubSha: createHash('sha256').update(userId).digest('hex').slice(0, 8) };
  });

  app.post('/__qa01/cleanup-user', async (req) => {
    const body = req.body as { userId?: string };
    if (body.userId) {
      await pool.query('delete from public.users where id = $1', [body.userId]).catch(() => {});
      createdUsers.delete(body.userId);
    }
    return { ok: true };
  });

  app.get('/__qa01/health', async () => ({
    ok: true,
    mode: 'qa01-real-stack-external-stub',
    marker: join('e2e', 'qa01-api-server.ts'),
  }));

  await app.listen({ port: PORT, host: '127.0.0.1' });

  const shutdown = async () => {
    for (const uid of createdUsers) {
      await pool.query('delete from public.users where id = $1', [uid]).catch(() => {});
    }
    await app.close().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => { void shutdown(); });
  process.on('SIGINT', () => { void shutdown(); });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
