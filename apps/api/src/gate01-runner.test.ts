/**
 * GATE-01 round 4 生产入口接线与默认配置回归测试（先红后绿）：
 * - `createDefaultTtsClientFromEnv` 仅在配置 `ARK_API_KEY` / `VOLC_TTS_API_KEY` 时构建火山客户端；
 * - `createDefaultIngestJobRunner` 的 `pipeline.models.S4` 默认标签与 `DEFAULT_STAGE_THINKING_POLICY.S4`（`off`）一致；
 * - `createDefaultIngestJobRunner` 接线真实 `S10`（`enqueueAudioBatch`，仅在提供/配置 TTS 客户端时启用）
 *   与 `S11`（`enqueueDiagramBatch`，按已有讲义数限定 `count`，避免无讲义节点触发 `LECTURE_NOT_READY`），
 *   并保证 `S1–S12` `stageHashes` 完整及 Token / TTS 字符与 `api.monthly_usage` 精确对账。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { DEFAULT_STAGE_THINKING_POLICY } from '@examgraph/agent';
import { TTSClient, type TTSProviderAdapter } from '@examgraph/media';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { monthKey } from './config.js';
import { createDefaultIngestJobRunner, createDefaultTtsClientFromEnv } from './server.js';
import { MemoryObjectStore } from './storage.js';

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
const SAMPLE_PPTX_A = fileURLToPath(
  new URL('../../../data/fixtures/pptx/notes-heavy.pptx', import.meta.url),
);
const SAMPLE_PPTX_B = fileURLToPath(
  new URL('../../../data/fixtures/pptx/out-of-order.pptx', import.meta.url),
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

function buildTinyMp3(frameCount = 4): Uint8Array {
  // 有效 MPEG1 Layer3 128kbps 44.1kHz 帧（每帧 417 字节）
  const frameSize = 417;
  const out = new Uint8Array(frameCount * frameSize);
  for (let i = 0; i < frameCount; i += 1) {
    const offset = i * frameSize;
    out[offset] = 0xff;
    out[offset + 1] = 0xfb;
    out[offset + 2] = 0x90;
    out[offset + 3] = 0x00;
  }
  return out;
}

function makeFakeTtsClient(calls: { count: number }): TTSClient {
  const mp3 = buildTinyMp3(4);
  const adapter: TTSProviderAdapter = {
    provider: 'volcengine',
    async synthesize(text) {
      calls.count += 1;
      const chars = Array.from(text.replace(/<[^>]*>/g, '')).filter((c) => c.trim() !== '');
      const boundaries = chars.map((ch, idx) => ({
        text: ch,
        startMs: idx * 60,
        endMs: idx * 60 + 50,
      }));
      const durationMs = Math.max(200, boundaries.length * 60);
      return {
        audio: mp3,
        format: 'mp3',
        durationMs,
        wordBoundaries: boundaries,
      };
    },
  };
  return new TTSClient({ primary: adapter, maxAttempts: 1, timeoutMs: 5000 });
}

function makeFakeLlmFetch(
  docIds: string[],
  usageCounters: { calls: number; totalTokens: number },
): typeof fetch {
  return async (_input, init) => {
    usageCounters.calls += 1;
    const rawBody = typeof init?.body === 'string' ? init.body : '{}';
    const body = JSON.parse(rawBody) as {
      messages?: Array<{ role: string; content: string }>;
    };
    const sys = body.messages?.find((m) => m.role === 'system')?.content ?? '';
    const usr = body.messages?.find((m) => m.role === 'user')?.content ?? '';
    const parsePageBlks = () => {
      const found: Array<{ page: number; blk: string }> = [];
      const re = /=== p(\d+) ===\r?\n\[([^\s\]]+)/gu;
      let m: RegExpExecArray | null;
      while ((m = re.exec(usr)) !== null) {
        found.push({ page: Number(m[1]), blk: m[2]! });
      }
      if (found.length === 0) {
        const blk = /block=([^\s\]]+)/u.exec(usr)?.[1] ?? 'b1';
        found.push({ page: 1, blk });
      }
      return found;
    };
    const pageBlks = parsePageBlks();
    const blk = pageBlks[0]?.blk ?? 'b1';

    let payload: unknown;
    if (sys.includes('S2 ')) {
      payload = {
        chapters: docIds.map((id, idx) => ({
          title: `第${idx + 1}章`,
          docId: id,
          pageFrom: 1,
          pageTo: docIds.length > 1 ? 3 : 1,
        })),
      };
    } else if (sys.includes('S3 ')) {
      payload = {
        nodes: pageBlks.map((pb, i) => ({
          title: `基础概念_${usageCounters.calls}_${pb.page}_${i + 1}`,
          summary: `第 ${pb.page} 页核心概念，验证 S8 top-5 与 S11 讲义数对齐及 S10/S11 计费对账。`,
          nodeType: 'concept',
          difficulty: (pb.page % 3) + 1,
          pageSpan: { from: pb.page, to: pb.page },
          terms: [{ term: `测试术语_${pb.page}`, def: `第 ${pb.page} 页中的测试术语定义。` }],
          evidence: [{ page: pb.page, blocks: [pb.blk] }],
        })),
      };
    } else if (sys.includes('S4 ')) {
      payload = { edges: [] };
    } else if (sys.includes('S6 ')) {
      payload = { matches: [] };
    } else if (sys.includes('S11')) {
      payload = {
        kind: 'flow',
        title: '基础概念流程',
        caption: '核心概念示意图',
        nodes: [
          { id: 's1', label: '测试术语', shape: 'rect' },
          { id: 's2', label: '核心概念', shape: 'rect' },
        ],
        edges: [{ from: 's1', to: 's2', style: 'solid', arrow: 'single' }],
        evidence: [{ page: pageBlks[0]?.page ?? 1, blocks: [blk] }],
      };
    } else if (sys.includes('S8 ')) {
      payload = {
        tldr: '一句话掌握核心概念与测试术语。',
        outline: [
          { title: '定义', body: '核心概念来自原文与测试术语定义。', evidence: [{ page: pageBlks[0]?.page ?? 1, blocks: [blk] }] },
          { title: '机制', body: '说明测试术语如何支持核心概念。', evidence: [{ page: pageBlks[0]?.page ?? 1, blocks: [blk] }] },
          { title: '要点', body: '复习时重点核对原块内容。', evidence: [{ page: pageBlks[0]?.page ?? 1, blocks: [blk] }] },
        ],
        pitfalls: ['不要忽略原页术语定义。', '不要混淆概念与示例。'],
        selfQuestions: ['核心概念的定义是什么？', '它位于哪一页？', '常见误区有哪些？'],
      };
    } else {
      payload = { items: [] };
    }

    const promptTokens = 100;
    const completionTokens = 50;
    usageCounters.totalTokens += promptTokens + completionTokens;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
}

async function seedCourseWithDocs(
  userId: string,
  courseId: string,
  jobId: string,
  docs: Array<{ docId: string; path: string; filename: string; pages: number }>,
) {
  const store = new MemoryObjectStore();
  await pool.query('insert into public.users(id, email) values($1, $2)', [
    userId,
    `${userId}@test.local`,
  ]);
  await pool.query(
    "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'GATE-01 Runner Test', 'personal', 'parsing')",
    [courseId, userId],
  );
  for (const doc of docs) {
    const pptxBytes = new Uint8Array(readFileSync(doc.path));
    const storageKey = `${courseId}/source/${doc.docId}.pptx`;
    await store.put(storageKey, pptxBytes);
    await pool.query(
      `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
       values($1, $2, 'pptx', $3, $4, $5, $6, 'queued')`,
      [
        doc.docId,
        courseId,
        doc.filename,
        createHash('sha256').update(pptxBytes).digest('hex'),
        doc.pages,
        storageKey,
      ],
    );
  }
  await pool.query(
    `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
     values($1, 'graph', $2, 'queued', 0, '{}'::jsonb)`,
    [jobId, courseId],
  );
  return store;
}

describe('GATE-01 createDefaultTtsClientFromEnv', () => {
  it('未配置 ARK_API_KEY / VOLC_TTS_API_KEY 时返回 undefined', () => {
    expect(createDefaultTtsClientFromEnv({})).toBeUndefined();
    expect(createDefaultTtsClientFromEnv({ ARK_API_KEY: '   ' })).toBeUndefined();
  });

  it('配置 ARK_API_KEY 或 VOLC_TTS_API_KEY 时返回 TTSClient', () => {
    expect(createDefaultTtsClientFromEnv({ ARK_API_KEY: 'test-key' })).toBeInstanceOf(TTSClient);
    expect(createDefaultTtsClientFromEnv({ VOLC_TTS_API_KEY: 'test-key-2' })).toBeInstanceOf(
      TTSClient,
    );
  });
});

describe.skipIf(!PG_TEST)('GATE-01 createDefaultIngestJobRunner wiring', () => {
  it('S4 默认标签对齐 DEFAULT_STAGE_THINKING_POLICY.S4，且接线真实 S10/S11 与精确对账', async () => {
    const userId = `u_g01r_${randomUUID().slice(0, 8)}`;
    const courseId = `c_g01r_${randomUUID().slice(0, 8)}`;
    const docIdA = `d_g01ra_${randomUUID().slice(0, 8)}`;
    const docIdB = `d_g01rb_${randomUUID().slice(0, 8)}`;
    const jobId = `j_g01r_${randomUUID().slice(0, 8)}`;
    createdUsers.push(userId);
    const store = await seedCourseWithDocs(userId, courseId, jobId, [
      { docId: docIdA, path: SAMPLE_PPTX_A, filename: 'notes-heavy.pptx', pages: 3 },
      { docId: docIdB, path: SAMPLE_PPTX_B, filename: 'out-of-order.pptx', pages: 3 },
    ]);

    const prevProvider = process.env['LLM_PROVIDER'];
    const prevKey = process.env['DEEPSEEK_API_KEY'];
    const prevEffort = process.env['DEEPSEEK_REASONING_EFFORT'];
    const prevS4Effort = process.env['DEEPSEEK_S4_REASONING_EFFORT'];
    process.env['LLM_PROVIDER'] = 'deepseek';
    process.env['DEEPSEEK_API_KEY'] = 'test-deepseek-key';
    delete process.env['DEEPSEEK_REASONING_EFFORT'];
    delete process.env['DEEPSEEK_S4_REASONING_EFFORT'];

    const ttsCalls = { count: 0 };
    const llmUsage = { calls: 0, totalTokens: 0 };
    const fixedNow = new Date('2027-01-01T12:00:00.000Z');
    try {
      const runner = createDefaultIngestJobRunner(pool, store, {
        now: () => fixedNow,
        ttsClient: makeFakeTtsClient(ttsCalls),
        fetch: makeFakeLlmFetch([docIdA, docIdB], llmUsage),
      });
      await runner({ jobId, courseId, userId, inputs: {} });

      const graphRes = await pool.query<{ graph: { pipeline: { models: Record<string, string> } } }>(
        'select graph from api.course_graphs where course_id = $1',
        [courseId],
      );
      const models = graphRes.rows[0]?.graph.pipeline.models ?? {};
      expect(models['S4']).toContain(`:${DEFAULT_STAGE_THINKING_POLICY.S4}:`);
      expect(models['S4']).not.toContain(':high:');
      expect(models['S10']).toMatch(/^volcengine:/u);
      expect(models['S11']).toMatch(/^deepseek:/u);

      const jobRes = await pool.query<{
        status: string;
        checkpoint: {
          output: {
            stats: { s10Status: string; s11Status: string; diagramCount: number };
            cost: { tokens: number; chars: number };
            stageHashes: Record<string, unknown>;
          };
          usage: { prompt: number; completion: number };
        };
      }>('select status, checkpoint from public.jobs where id = $1', [jobId]);
      const job = jobRes.rows[0]!;
      expect(job.status).toBe('done');
      expect(job.checkpoint.output.stats.s10Status).toBe('completed');
      expect(job.checkpoint.output.stats.s11Status).toBe('completed');
      expect(job.checkpoint.output.stats.diagramCount).toBeGreaterThanOrEqual(1);
      expect(ttsCalls.count).toBeGreaterThanOrEqual(1);
      expect(Object.keys(job.checkpoint.output.stageHashes).sort()).toEqual([
        'S1', 'S10', 'S11', 'S12', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9',
      ]);

      const usageRes = await pool.query<{ tokens: string; chars: string }>(
        'select tokens, chars from api.monthly_usage where user_id = $1 and month = $2',
        [userId, monthKey(fixedNow)],
      );
      const monthlyTokens = Number(usageRes.rows[0]?.tokens ?? 0);
      const monthlyChars = Number(usageRes.rows[0]?.chars ?? 0);
      expect(monthlyTokens).toBe(job.checkpoint.usage.prompt + job.checkpoint.usage.completion);
      expect(monthlyChars).toBe(job.checkpoint.output.cost.chars);
      expect(monthlyChars).toBeGreaterThan(0);

      const audioRows = await pool.query<{ status: string }>(
        'select status from api.node_audio_assets where course_id = $1',
        [courseId],
      );
      expect(audioRows.rows.some((r) => r.status === 'ready')).toBe(true);
      const diagRows = await pool.query<{ status: string; svg_key: string | null }>(
        'select status, svg_key from public.diagrams where course_id = $1',
        [courseId],
      );
      expect(diagRows.rows.length).toBe(5);
      expect(diagRows.rows[0]?.svg_key).not.toBeNull();
    } finally {
      if (prevProvider === undefined) delete process.env['LLM_PROVIDER'];
      else process.env['LLM_PROVIDER'] = prevProvider;
      if (prevKey === undefined) delete process.env['DEEPSEEK_API_KEY'];
      else process.env['DEEPSEEK_API_KEY'] = prevKey;
      if (prevEffort === undefined) delete process.env['DEEPSEEK_REASONING_EFFORT'];
      else process.env['DEEPSEEK_REASONING_EFFORT'] = prevEffort;
      if (prevS4Effort === undefined) delete process.env['DEEPSEEK_S4_REASONING_EFFORT'];
      else process.env['DEEPSEEK_S4_REASONING_EFFORT'] = prevS4Effort;
    }
  });

  it('显式传 ttsClient: null 时 S10 诚实跳过（skipped_unconfigured），不伪造音频', async () => {
    const userId = `u_g01r_${randomUUID().slice(0, 8)}`;
    const courseId = `c_g01r_${randomUUID().slice(0, 8)}`;
    const docId = `d_g01r_${randomUUID().slice(0, 8)}`;
    const jobId = `j_g01r_${randomUUID().slice(0, 8)}`;
    createdUsers.push(userId);
    const store = await seedCourseWithDocs(userId, courseId, jobId, [
      { docId, path: SAMPLE_PPTX, filename: 'minimal.pptx', pages: 1 },
    ]);

    const prevProvider = process.env['LLM_PROVIDER'];
    const prevKey = process.env['DEEPSEEK_API_KEY'];
    process.env['LLM_PROVIDER'] = 'deepseek';
    process.env['DEEPSEEK_API_KEY'] = 'test-deepseek-key';

    const llmUsage = { calls: 0, totalTokens: 0 };
    try {
      const runner = createDefaultIngestJobRunner(pool, store, {
        now: () => new Date('2027-01-01T12:00:00.000Z'),
        ttsClient: null,
        fetch: makeFakeLlmFetch([docId], llmUsage),
      });
      await runner({ jobId, courseId, userId, inputs: {} });

      const jobRes = await pool.query<{
        checkpoint: { output: { stats: { s10Status: string }; cost: { chars: number } } };
      }>('select checkpoint from public.jobs where id = $1', [jobId]);
      expect(jobRes.rows[0]?.checkpoint.output.stats.s10Status).toBe('skipped_unconfigured');
      expect(jobRes.rows[0]?.checkpoint.output.cost.chars).toBe(0);
    } finally {
      if (prevProvider === undefined) delete process.env['LLM_PROVIDER'];
      else process.env['LLM_PROVIDER'] = prevProvider;
      if (prevKey === undefined) delete process.env['DEEPSEEK_API_KEY'];
      else process.env['DEEPSEEK_API_KEY'] = prevKey;
    }
  });
});
