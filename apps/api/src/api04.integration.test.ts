/**
 * API-04 真实栈集成测试（Postgres + 对象存储，需 EXAMGRAPH_PG_TEST=1）。
 * 覆盖：
 * - AC1: GET /api/v1/export 打包全量 JSON + 原件（SHA-256 逐字节一致）+ 音频，无其他用户数据
 * - AC2: DELETE /api/v1/courses/:id 立即软删撤销访问（含签名 PDF URL 与 SSE），异步硬删后残留计数全为 0；
 *        D6 共享音频保护（两门课共享同一哈希，删一留二仍可播，删二后物理音频与 blob 归零）；
 *        DELETE /api/v1/account 账号注销全量清理及 GET /api/v1/account/deletion-verify 验证
 * - AC3: 删除前后原所有者与另一账号隔离（课程、资产、签名 URL、SSE）
 */
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { strFromU8, unzipSync } from 'fflate';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CourseGraph, Lecture } from '@examgraph/schema';
import { TTSClient, type TTSProviderAdapter, type WordBoundary } from '@examgraph/media';

import { buildServer } from './server.js';
import { MemoryObjectStore } from './storage.js';
import { purgeDueDeletions } from './routes/delete.js';

function buildMultipartBody(
  kind: string,
  filename: string,
  content: Uint8Array,
): { contentType: string; body: Buffer } {
  const boundary = '----examgraph-api04-boundary';
  const chunks: Buffer[] = [
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n`,
      'utf8',
    ),
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
      'utf8',
    ),
    Buffer.from(content),
    Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
  ];
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(chunks),
  };
}

const PG_ENABLED = process.env['EXAMGRAPH_PG_TEST'] === '1';
const BASE_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  process.env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';
const TEST_DB = `examgraph_api04_test_${process.pid}_${Date.now()}`;
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL('../../../packages/db/drizzle', import.meta.url),
);

function urlFor(database: string): string {
  const u = new URL(BASE_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function minimalPdfBytes(tag: string): Uint8Array {
  return Buffer.from(
    `%PDF-1.4\n% ${tag}\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>endobj\nxref\n0 4\n0000000000 65535 f \ntrailer<< /Size 4 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
    'utf8',
  );
}

function makeMp3(frameCount: number, fill: number): Uint8Array {
  const out = new Uint8Array(frameCount * 192);
  for (let i = 0; i < frameCount; i += 1) {
    const pos = i * 192;
    out[pos] = 0xff;
    out[pos + 1] = 0xf3;
    out[pos + 2] = 0x84;
    out[pos + 3] = 0xc0;
    out.fill(fill, pos + 4, pos + 192);
  }
  return out;
}

function boundariesFor(ssml: string): WordBoundary[] {
  const plain = ssml.replace(/<[^>]*>/g, '');
  const out: WordBoundary[] = [];
  let t = 0;
  for (const ch of [...plain]) {
    if (/\s/u.test(ch)) continue;
    out.push({ text: ch, startMs: t, endMs: t + 25 });
    t += 25;
  }
  return out;
}

function makeSharedLecture(nodeId: string): Lecture {
  return {
    nodeId,
    contentHash: 'shared-lec-hash',
    status: 'verified',
    sourceCoverage: 0.9,
    tldr: '共享音频测试结论。',
    outline: [
      { id: 'sec-1', title: '概念', body: '网络路由决定数据包下一跳。', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] },
      { id: 'sec-2', title: '流程', body: '查表匹配最长前缀后转发。', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] },
      { id: 'sec-3', title: '总结', body: '默认路由用于兜底转发。', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] },
    ],
    pitfalls: ['注意掩码长度。', '区分静态和动态路由。'],
    selfCheck: ['什么是默认路由？', '何为最长前缀匹配？', '何时丢弃数据包？'],
  };
}

function makeGraph(courseId: string, nodeId: string, docId: string): CourseGraph {
  return {
    schemaVersion: 2,
    courseId,
    name: `课程 ${courseId}`,
    license: 'user-upload-private',
    docs: [
      {
        docId,
        name: 'notes.pdf',
        kind: 'pdf',
        pages: 1,
        sha256: 'doc-sha',
        layoutMismatch: false,
      },
    ],
    chapters: [{ id: 'ch1', title: '第一章', order: 1 }],
    nodes: [
      {
        id: nodeId,
        chapterId: 'ch1',
        title: '共享路由节点',
        summary: '摘要',
        nodeType: 'concept',
        difficulty: 3,
        minutes: 20,
        weight: { value: 100, shares: { scope: 0, exam: 0, homework: 0, outline: 1 }, confidence: 0.8 },
        terms: [{ term: '路由', def: '转发' }],
        pageSpan: { docId, from: 1, to: 1 },
        evidence: [{ docId, page: 1, blocks: ['b1'] }],
      },
    ],
    edges: [],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'medium',
    },
  };
}

async function attachGraphAndLecture(
  pool: Pool,
  courseId: string,
  nodeId: string,
  docId: string,
): Promise<void> {
  const graph = makeGraph(courseId, nodeId, docId);
  await pool.query('insert into api.course_graphs(course_id, graph) values ($1, $2::jsonb)', [
    courseId,
    JSON.stringify(graph),
  ]);
  const n = graph.nodes[0]!;
  await pool.query(
    `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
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
  const lec = makeSharedLecture(nodeId);
  await pool.query(
    `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
     values ($1, $2, $3, $4::jsonb, $5, $6)`,
    [courseId, nodeId, lec.contentHash, JSON.stringify(lec), lec.sourceCoverage, lec.status],
  );
}

async function waitForJobDone(pool: Pool, jobId: string): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const res = await pool.query<{ status: string }>('select status from public.jobs where id=$1', [jobId]);
    if (res.rows[0]?.status === 'done') return;
    if (res.rows[0]?.status === 'failed') throw new Error(`JOB_FAILED:${jobId}`);
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`JOB_TIMEOUT:${jobId}`);
}

async function waitForPurged(
  app: ReturnType<typeof buildServer>,
  url: string,
  auth: string,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const res = await app.inject({ method: 'GET', url, headers: { authorization: auth } });
    if (res.statusCode === 200) {
      const body = res.json<Record<string, unknown>>();
      if (body['status'] === 'purged') return body;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`PURGE_TIMEOUT:${url}`);
}

describe.skipIf(!PG_ENABLED)('API-04 导出、删除、共享音频保护与账号注销集成测试', () => {
  let admin: Pool;
  let pool: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: urlFor('postgres') });
    await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${TEST_DB}"`);
    pool = new Pool({ connectionString: urlFor(TEST_DB) });
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`);
    await admin?.end();
  });

  it('AC1 + AC2 + AC3: 导出原件字节一致且隔离；删除即撤销（含签名 URL/SSE）；共享音频删一留二；注销全清', async () => {
    const store = new MemoryObjectStore();
    let ttsCalls = 0;
    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        ttsCalls += 1;
        return { audio: makeMp3(10, 7), format: 'mp3', wordBoundaries: boundariesFor(text) };
      },
    };
    const app = buildServer({
      pool,
      objectStore: store,
      ttsClient: new TTSClient({ primary: adapter, maxAttempts: 1, retryDelayMs: 0 }),
      logger: false,
    });

    // 用户 A 创建课程 cA，用户 B 创建课程 cB
    const cARes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { authorization: 'Bearer u-a' },
      payload: { name: '课程A', licenseAck: true },
    });
    const cA = cARes.json<{ courseId: string }>().courseId;

    const cBRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { authorization: 'Bearer u-b' },
      payload: { name: '课程B', licenseAck: true },
    });
    const cB = cBRes.json<{ courseId: string }>().courseId;

    // 上传原件 PDF（拿签名 URL）
    const pdfA = minimalPdfBytes('OWNER-A-PDF');
    const mpA = buildMultipartBody('pdf', 'notes-a.pdf', pdfA);
    const upA = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cA}/documents`,
      headers: { authorization: 'Bearer u-a', 'content-type': mpA.contentType },
      payload: mpA.body,
    });
    expect(upA.statusCode).toBe(202);
    const { docId: docA, uploadUrl: signedUrlA } = upA.json<{ docId: string; uploadUrl: string }>();

    const pdfB = minimalPdfBytes('OWNER-B-PDF');
    const mpB = buildMultipartBody('pdf', 'notes-b.pdf', pdfB);
    const upB = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cB}/documents`,
      headers: { authorization: 'Bearer u-b', 'content-type': mpB.contentType },
      payload: mpB.body,
    });
    expect(upB.statusCode).toBe(202);
    const { docId: docB } = upB.json<{ docId: string }>();

    await attachGraphAndLecture(pool, cA, 'n-a', docA);
    await attachGraphAndLecture(pool, cB, 'n-b', docB);

    // 写入状态与 ingest 任务（用于 SSE 隔离验证）
    await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cA}/state`,
      headers: { authorization: 'Bearer u-a' },
      payload: { target: 90, done: ['n-a'] },
    });
    const ingestA = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cA}/ingest`,
      headers: { authorization: 'Bearer u-a' },
      payload: {},
    });
    expect(ingestA.statusCode).toBe(202);
    const jobA = ingestA.json<{ jobId: string }>().jobId;

    // 两个账号合成相同讲义 → 共享同一音频 hash（仅调用 1 次 TTS）
    const audioJobA = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cA}/audio/n-a`,
      headers: { authorization: 'Bearer u-a' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    await waitForJobDone(pool, audioJobA.json<{ jobId: string }>().jobId);
    expect(ttsCalls).toBe(1);

    const audioJobB = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cB}/audio/n-b`,
      headers: { authorization: 'Bearer u-b' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    await waitForJobDone(pool, audioJobB.json<{ jobId: string }>().jobId);
    expect(ttsCalls).toBe(1);

    const metaA = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cA}/audio/n-a`,
        headers: { authorization: 'Bearer u-a' },
      })
    ).json<{ hash: string; storageKey: string }>();

    // AC3 删除前：所有者可读，另一账号不可读
    expect(
      (await app.inject({ method: 'GET', url: signedUrlA })).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/courses/${cA}/graph`,
          headers: { authorization: 'Bearer u-b' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/jobs/${jobA}/events`,
          headers: { authorization: 'Bearer u-b' },
        })
      ).statusCode,
    ).toBe(404);

    // AC1: 导出用户 A 全量 zip，核对 manifest、JSON、原文件 SHA-256，不含用户 B 数据
    const expA = await app.inject({
      method: 'GET',
      url: '/api/v1/export',
      headers: { authorization: 'Bearer u-a' },
    });
    expect(expA.statusCode).toBe(200);
    expect(expA.headers['content-type']).toContain('application/zip');
    const files = unzipSync(new Uint8Array(expA.rawPayload));
    const names = Object.keys(files);
    expect(names).toContain('manifest.json');
    expect(names.some((n) => n.includes(cB))).toBe(false);
    expect(names).toContain(`courses/${cA}/files/${docA}.pdf`);
    expect(sha256(files[`courses/${cA}/files/${docA}.pdf`]!)).toBe(sha256(pdfA));
    expect(names).toContain(`courses/${cA}/audio/${metaA.hash}.mp3`);
    const exportedState = JSON.parse(strFromU8(files[`courses/${cA}/state.json`]!)) as {
      target: number;
      done: string[];
    };
    expect(exportedState.target).toBe(90);
    expect(exportedState.done).toEqual(['n-a']);
    const manifest = JSON.parse(strFromU8(files['manifest.json']!)) as {
      files: Array<{ path: string; sha256: string }>;
    };
    for (const entry of manifest.files) {
      expect(sha256(files[entry.path]!)).toBe(entry.sha256);
    }

    // AC2: 删除课程 A → 立即撤销访问（graph / signed URL / SSE / audio）
    const delA = await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/${cA}`,
      headers: { authorization: 'Bearer u-a' },
    });
    expect(delA.statusCode).toBe(204);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/courses/${cA}/graph`,
          headers: { authorization: 'Bearer u-a' },
        })
      ).statusCode,
    ).toBe(404);
    expect((await app.inject({ method: 'GET', url: signedUrlA })).statusCode).toBe(404);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/jobs/${jobA}/events`,
          headers: { authorization: 'Bearer u-a' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/courses/${cA}/graph`,
          headers: { authorization: 'Bearer u-b' },
        })
      ).statusCode,
    ).toBe(404);
    // 跨账号不能查询 A 的删除验证接口
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/courses/${cA}/deletion-verify`,
          headers: { authorization: 'Bearer u-b' },
        })
      ).statusCode,
    ).toBe(404);

    // 等待异步硬删完成 → 残留计数全 0，但共享音频仍在（用户 B 仍可播放！）
    const verifyA = await waitForPurged(app, `/api/v1/courses/${cA}/deletion-verify`, 'Bearer u-a');
    expect(verifyA['allClear']).toBe(true);
    expect(verifyA['sharedAudioPreserved']).toBe(1);
    const residualsA = verifyA['residuals'] as Record<string, number>;
    for (const value of Object.values(residualsA)) {
      expect(value).toBe(0);
    }
    expect(await store.get(metaA.storageKey)).not.toBeNull();
    const streamB = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${cB}/audio/n-b/stream`,
      headers: { authorization: 'Bearer u-b' },
    });
    expect(streamB.statusCode).toBe(200);
    expect(streamB.rawPayload.byteLength).toBe(10 * 192);

    // 注销用户 B（最后一份共享引用）→ 立即 401，硬删后物理音频与 blob 归零
    const delUserB = await app.inject({
      method: 'DELETE',
      url: '/api/v1/account',
      headers: { authorization: 'Bearer u-b' },
    });
    expect(delUserB.statusCode).toBe(204);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/courses',
          headers: { authorization: 'Bearer u-b' },
        })
      ).statusCode,
    ).toBe(401);

    const verifyB = await waitForPurged(app, '/api/v1/account/deletion-verify', 'Bearer u-b');
    expect(verifyB['allClear']).toBe(true);
    expect(verifyB['sharedAudioPreserved']).toBe(0);
    const residualsB = verifyB['residuals'] as Record<string, number>;
    for (const value of Object.values(residualsB)) {
      expect(value).toBe(0);
    }
    expect(await store.get(metaA.storageKey)).toBeNull();
    const blobLeft = await pool.query('select 1 from api.audio_blobs where hash=$1', [metaA.hash]);
    expect(blobLeft.rowCount).toBe(0);

    await app.close();
  });

  it('AC2 补: 失败清理可通过 purgeDueDeletions 重试归零，并清理孤立非共享音频', async () => {
    const inner = new MemoryObjectStore();
    let failDelete = true;
    const flakyStore = {
      put: inner.put.bind(inner),
      get: inner.get.bind(inner),
      list: inner.list.bind(inner),
      async delete(key: string) {
        if (failDelete && key.startsWith('audio/')) throw new Error('S3_TEMP_DOWN');
        await inner.delete(key);
      },
      async deleteMany(keys: readonly string[]) {
        await inner.deleteMany(keys);
      },
    };
    const app = buildServer({
      pool,
      objectStore: flakyStore,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      ttsClient: new TTSClient({
        primary: {
          provider: 'volcengine',
          async synthesize(text) {
            return { audio: makeMp3(6, 4), format: 'mp3', wordBoundaries: boundariesFor(text) };
          },
        },
        maxAttempts: 1,
        retryDelayMs: 0,
      }),
      logger: false,
    });

    const cRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { authorization: 'Bearer u-retry' },
      payload: { name: '重试删除课', licenseAck: true },
    });
    const cid = cRes.json<{ courseId: string }>().courseId;
    const pdf = minimalPdfBytes('RETRY-PDF');
    const mp = buildMultipartBody('pdf', 'retry.pdf', pdf);
    const up = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cid}/documents`,
      headers: { authorization: 'Bearer u-retry', 'content-type': mp.contentType },
      payload: mp.body,
    });
    await attachGraphAndLecture(pool, cid, 'n-retry', up.json<{ docId: string }>().docId);
    const aj = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cid}/audio/n-retry`,
      headers: { authorization: 'Bearer u-retry' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    await waitForJobDone(pool, aj.json<{ jobId: string }>().jobId);
    const meta = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cid}/audio/n-retry`,
        headers: { authorization: 'Bearer u-retry' },
      })
    ).json<{ hash: string; storageKey: string }>();

    // 删除 → 立即撤销，手动执行 24h 后到期清理：首次因 S3 故障标记 failed 且保留 blob
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/courses/${cid}`,
          headers: { authorization: 'Bearer u-retry' },
        })
      ).statusCode,
    ).toBe(204);

    const after24h = () => new Date(Date.now() + 25 * 60 * 60 * 1000);
    const firstSweep = await purgeDueDeletions(pool, flakyStore, after24h);
    expect(firstSweep.failed).toBe(1);
    expect(await inner.get(meta.storageKey)).not.toBeNull();
    const failVerify = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cid}/deletion-verify`,
        headers: { authorization: 'Bearer u-retry' },
      })
    ).json<{ status: string; allClear: boolean; residuals: Record<string, number> }>();
    expect(failVerify.status).toBe('failed');
    expect(failVerify.allClear).toBe(false);
    expect(failVerify.residuals['unreferencedAudioBlobs']).toBe(1);

    // 恢复 S3 后再次 sweep → 残留全归零
    failDelete = false;
    const secondSweep = await purgeDueDeletions(pool, flakyStore, after24h);
    expect(secondSweep.coursesPurged).toBe(1);
    expect(secondSweep.failed).toBe(0);
    expect(await inner.get(meta.storageKey)).toBeNull();
    const okVerify = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cid}/deletion-verify`,
        headers: { authorization: 'Bearer u-retry' },
      })
    ).json<{ status: string; allClear: boolean; residuals: Record<string, number> }>();
    expect(okVerify.status).toBe('purged');
    expect(okVerify.allClear).toBe(true);
    for (const count of Object.values(okVerify.residuals)) expect(count).toBe(0);

    await app.close();
  });

  it('AC3 补: 课程删除会立即中断已打开的 SSE 连接且不再推送后续事件', async () => {
    const store = new MemoryObjectStore();
    const app = buildServer({
      pool,
      objectStore: store,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      sseHeartbeatMs: 100,
      ssePollMs: 25,
      logger: false,
    });
    const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
    const cRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { authorization: 'Bearer u-sse-del' },
      payload: { name: 'SSE 删除课', licenseAck: true },
    });
    const cid = cRes.json<{ courseId: string }>().courseId;
    const ing = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${cid}/ingest`,
      headers: { authorization: 'Bearer u-sse-del' },
      payload: {},
    });
    const jobId = ing.json<{ jobId: string }>().jobId;

    const sseRes = await fetch(`${baseUrl}/api/v1/jobs/${jobId}/events`, {
      headers: { authorization: 'Bearer u-sse-del' },
    });
    expect(sseRes.status).toBe(200);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let seenChunk = '';
    // 等待流真正建立（收到一次心跳）
    const ping = await reader.read();
    seenChunk += decoder.decode(ping.value);
    expect(seenChunk.length).toBeGreaterThan(0);

    // 软删课程 → 已打开的 SSE 流必须在短时间内结束
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/${cid}`,
      headers: { authorization: 'Bearer u-sse-del' },
    });
    expect(delRes.statusCode).toBe(204);

    // 即使有人绕过常规入口向该 job 追加事件，流也不应再收到事件且应关闭
    await pool.query(
      `insert into public.job_events(job_id, seq, type, payload) values($1, 1, 'warning', $2::jsonb)`,
      [jobId, JSON.stringify({ code: 'AFTER_DELETE', message: 'should-not-deliver' })],
    );

    const endRead = await Promise.race([
      (async () => {
        let rest = '';
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) return { closed: true, rest };
          rest += decoder.decode(chunk.value);
        }
      })(),
      new Promise<{ closed: boolean; rest: string }>((resolve) =>
        setTimeout(() => resolve({ closed: false, rest: '' }), 1500),
      ),
    ]);
    expect(endRead.closed).toBe(true);
    expect(endRead.rest).not.toContain('AFTER_DELETE');

    await pool.query('delete from public.courses where id = $1', [cid]);
    await pool.query('delete from api.course_deletions where course_id = $1', [cid]);
    await app.close();
  });

  it('AC2 回归(round 1 缺陷 1): 遗留仅写 public.audio_assets(audio/<hash>.mp3, 无 audio_blobs) 删除后物理对象归零', async () => {
    const store = new MemoryObjectStore();
    const app = buildServer({
      pool,
      objectStore: store,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      logger: false,
    });
    const cRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { authorization: 'Bearer u-legacy' },
      payload: { name: '遗留音频课', licenseAck: true },
    });
    const cid = cRes.json<{ courseId: string }>().courseId;
    await attachGraphAndLecture(pool, cid, 'n-legacy', 'd-legacy');
    const legacyHash = 'legacy-only-hash-regression';
    const legacyKey = `audio/${legacyHash}.mp3`;
    await store.put(legacyKey, makeMp3(4, 2));
    await pool.query(
      `insert into public.audio_assets(hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
       values($1, $2, 'n-legacy', 'zh-female-warm', $3, 96, '[]'::jsonb)`,
      [legacyHash, cid, legacyKey],
    );

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/courses/${cid}`,
          headers: { authorization: 'Bearer u-legacy' },
        })
      ).statusCode,
    ).toBe(204);

    const sweep = await purgeDueDeletions(
      pool,
      store,
      () => new Date(Date.now() + 25 * 60 * 60 * 1000),
    );
    expect(sweep.coursesPurged).toBe(1);
    expect(sweep.failed).toBe(0);
    expect(await store.get(legacyKey)).toBeNull();

    const verify = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cid}/deletion-verify`,
        headers: { authorization: 'Bearer u-legacy' },
      })
    ).json<{ status: string; allClear: boolean; residuals: Record<string, number> }>();
    expect(verify.status).toBe('purged');
    expect(verify.allClear).toBe(true);
    expect(verify.residuals['objects']).toBe(0);
    expect(verify.residuals['audioRefs']).toBe(0);

    await app.close();
  });

  it('AC2 回归(round 1 缺陷 1 补): 共享 hash 一侧在 public.audio_assets 仍有引用时删另一侧不得误删物理对象', async () => {
    const store = new MemoryObjectStore();
    const app = buildServer({
      pool,
      objectStore: store,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      logger: false,
    });
    const c1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/courses',
        headers: { authorization: 'Bearer u-mix-1' },
        payload: { name: '混引1', licenseAck: true },
      })
    ).json<{ courseId: string }>().courseId;
    const c2 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/courses',
        headers: { authorization: 'Bearer u-mix-2' },
        payload: { name: '混引2', licenseAck: true },
      })
    ).json<{ courseId: string }>().courseId;
    await attachGraphAndLecture(pool, c1, 'n-mix-1', 'd-mix-1');
    await attachGraphAndLecture(pool, c2, 'n-mix-2', 'd-mix-2');
    const sharedHash = 'mixed-legacy-shared-hash';
    const sharedKey = `audio/${sharedHash}.mp3`;
    await store.put(sharedKey, makeMp3(5, 3));
    await pool.query(
      `insert into api.audio_blobs(hash, voice_profile_id, storage_key, duration_ms, segments, char_count)
       values($1, 'zh-female-warm', $2, 120, '[]'::jsonb, 10)`,
      [sharedHash, sharedKey],
    );
    await pool.query(
      `insert into api.node_audio_assets(node_id, course_id, voice_profile_id, hash, status, script_text)
       values('n-mix-1', $1, 'zh-female-warm', $2, 'ready', 't')`,
      [c1, sharedHash],
    );
    await pool.query(
      `insert into public.audio_assets(hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
       values($1, $2, 'n-mix-2', 'zh-female-warm', $3, 120, '[]'::jsonb)`,
      [sharedHash, c2, sharedKey],
    );

    await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/${c1}`,
      headers: { authorization: 'Bearer u-mix-1' },
    });
    await purgeDueDeletions(pool, store, () => new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(await store.get(sharedKey)).not.toBeNull();
    expect(
      (await pool.query('select 1 from api.audio_blobs where hash=$1', [sharedHash])).rowCount,
    ).toBe(1);

    await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/${c2}`,
      headers: { authorization: 'Bearer u-mix-2' },
    });
    await purgeDueDeletions(pool, store, () => new Date(Date.now() + 25 * 60 * 60 * 1000));
    expect(await store.get(sharedKey)).toBeNull();
    expect(
      (await pool.query('select 1 from api.audio_blobs where hash=$1', [sharedHash])).rowCount,
    ).toBe(0);

    await app.close();
  });

  it('AC2 回归(round 1 缺陷 2): server 内置周期调度自动清理到期 pending 与 failed 墓碑', async () => {
    const store = new MemoryObjectStore();
    const fakeNow = () => new Date(Date.now() + 25 * 60 * 60 * 1000);
    // 先在关闭自动立即清理且无定时器的实例中软删，模拟进程重启前留下 pending 墓碑
    const setupApp = buildServer({
      pool,
      objectStore: store,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      logger: false,
    });
    const cid = (
      await setupApp.inject({
        method: 'POST',
        url: '/api/v1/courses',
        headers: { authorization: 'Bearer u-sched' },
        payload: { name: '定时清理课', licenseAck: true },
      })
    ).json<{ courseId: string }>().courseId;
    const mp = buildMultipartBody('image', 'diagram.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const up = await setupApp.inject({
      method: 'POST',
      url: `/api/v1/courses/${cid}/documents`,
      headers: { authorization: 'Bearer u-sched', 'content-type': mp.contentType },
      payload: mp.body,
    });
    expect(up.statusCode).toBe(202);
    // 顺带验证 P3 修复：kind='image' 导出保留 .png 扩展名
    const exp = await setupApp.inject({
      method: 'GET',
      url: '/api/v1/export',
      headers: { authorization: 'Bearer u-sched' },
    });
    const names = Object.keys(unzipSync(new Uint8Array(exp.rawPayload)));
    expect(names).toContain(`courses/${cid}/files/${up.json<{ docId: string }>().docId}.png`);

    await setupApp.inject({
      method: 'DELETE',
      url: `/api/v1/courses/${cid}`,
      headers: { authorization: 'Bearer u-sched' },
    });
    await setupApp.close();

    // 模拟服务重启：同时放入一个未到期 failed 墓碑，验证调度器自动清扫到期 pending 与未到期 failed
    const failCid = (
      await (async () => {
        const tmp = buildServer({
          pool,
          objectStore: store,
          autoPurgeOnDelete: false,
          deletionSweepIntervalMs: 0,
          logger: false,
        });
        const r = await tmp.inject({
          method: 'POST',
          url: '/api/v1/courses',
          headers: { authorization: 'Bearer u-sched-fail' },
          payload: { name: '失败重试课', licenseAck: true },
        });
        const id = r.json<{ courseId: string }>().courseId;
        await tmp.inject({
          method: 'DELETE',
          url: `/api/v1/courses/${id}`,
          headers: { authorization: 'Bearer u-sched-fail' },
        });
        await pool.query(
          `update api.course_deletions
           set status = 'failed', purge_after = $2, error_code = 'S3_TEMP_DOWN'
           where course_id = $1`,
          [id, new Date(fakeNow().getTime() + 20 * 60 * 60 * 1000)],
        );
        await tmp.close();
        return id;
      })()
    );

    const restartedApp = buildServer({
      pool,
      objectStore: store,
      now: fakeNow,
      deletionSweepIntervalMs: 40,
      logger: false,
    });
    const verified = await waitForPurged(
      restartedApp,
      `/api/v1/courses/${cid}/deletion-verify`,
      'Bearer u-sched',
    );
    expect(verified['allClear']).toBe(true);
    expect(await store.list(`${cid}/`)).toEqual([]);
    const verifiedFail = await waitForPurged(
      restartedApp,
      `/api/v1/courses/${failCid}/deletion-verify`,
      'Bearer u-sched-fail',
    );
    expect(verifiedFail['allClear']).toBe(true);
    await restartedApp.close();
  });

  it('AC2 回归(round 2 缺陷 1): 非默认 audio/ 路径遗留音频首次 GC 失败后，未清前 allClear=false 且重试后归零', async () => {
    const inner = new MemoryObjectStore();
    let failDelete = true;
    const flakyStore = {
      put: inner.put.bind(inner),
      get: inner.get.bind(inner),
      list: inner.list.bind(inner),
      async delete(key: string) {
        if (failDelete && key.startsWith('audio/')) throw new Error('S3_TEMP_DOWN');
        await inner.delete(key);
      },
      async deleteMany(keys: readonly string[]) {
        await inner.deleteMany(keys);
      },
    };
    const app = buildServer({
      pool,
      objectStore: flakyStore,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      logger: false,
    });
    const cid = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/courses',
        headers: { authorization: 'Bearer u-custom-retry' },
        payload: { name: '非默认遗留音频重试课', licenseAck: true },
      })
    ).json<{ courseId: string }>().courseId;
    await attachGraphAndLecture(pool, cid, 'n-cust-r', 'd-cust-r');
    const customHash = 'audio_custom_retry_hash';
    const customKey = 'audio/custom-legacy/a.mp3';
    await inner.put(customKey, makeMp3(4, 6));
    await pool.query(
      `insert into public.audio_assets(hash, course_id, node_id, voice_profile_id, storage_key, duration_ms, segments)
       values($1, $2, 'n-cust-r', 'zh-female-warm', $3, 96, '[]'::jsonb)`,
      [customHash, cid, customKey],
    );

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/v1/courses/${cid}`,
          headers: { authorization: 'Bearer u-custom-retry' },
        })
      ).statusCode,
    ).toBe(204);

    const after24h = () => new Date(Date.now() + 25 * 60 * 60 * 1000);
    const sweep1 = await purgeDueDeletions(pool, flakyStore, after24h);
    expect(sweep1.failed).toBe(1);
    expect(await inner.get(customKey)).not.toBeNull();

    // 首次失败后核验不得假阴性返回 allClear: true / objects: 0
    const verifyFail = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cid}/deletion-verify`,
        headers: { authorization: 'Bearer u-custom-retry' },
      })
    ).json<{ status: string; allClear: boolean; residuals: Record<string, number> }>();
    expect(verifyFail.status).toBe('failed');
    expect(verifyFail.allClear).toBe(false);
    expect(verifyFail.residuals['objects']).toBe(1);

    // 恢复 S3 后重试 → 仍能通过墓碑中持久化的 candidate_audio_keys 删除真实非默认键并归零
    failDelete = false;
    const sweep2 = await purgeDueDeletions(pool, flakyStore, after24h);
    expect(sweep2.coursesPurged).toBe(1);
    expect(sweep2.failed).toBe(0);
    expect(await inner.get(customKey)).toBeNull();

    const verifyOk = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${cid}/deletion-verify`,
        headers: { authorization: 'Bearer u-custom-retry' },
      })
    ).json<{ status: string; allClear: boolean; residuals: Record<string, number> }>();
    expect(verifyOk.status).toBe('purged');
    expect(verifyOk.allClear).toBe(true);
    expect(verifyOk.residuals['objects']).toBe(0);

    await app.close();
  });
});
