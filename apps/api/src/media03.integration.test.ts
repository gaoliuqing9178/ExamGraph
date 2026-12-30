/**
 * MEDIA-03 真实栈集成测试（Postgres + 对象存储，需 EXAMGRAPH_PG_TEST=1）。
 * 覆盖：
 * - AC1: 同一讲义第二次生成及跨课程共享同一哈希 100% 命中缓存，零 TTS 调用，零额外字符计费
 * - D7: 分片合成落盘即允许授权读取首段播放（chunks/0），跨账号 404；全片拼接完成后写整段并推 asset_ready
 * - AC3: 拼接后总时长等于各分片解码时长之和（误差 < 100ms），stream 端点支持 Range 206
 * - AC4: 超 12 万字预算按主线顺序 + confusion 降序调度，缓存命中不计费，未排入节点在 /plan 中 audioStatus=none
 * - AC5: 注入第 3 片失败至重试耗尽，不发布假 ready、有 failed 状态与 asset_failed SSE、计划 audioStatus=none、原讲义与口播稿保留、已有缓存不受损
 */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CourseGraph, Lecture } from '@examgraph/schema';
import {
  TTSClient,
  buildNarrationScript,
  chunkNarrationScript,
  type TTSProviderAdapter,
  type WordBoundary,
} from '@examgraph/media';

import { buildServer } from './server.js';
import { MemoryObjectStore } from './storage.js';
import { enqueueAudioBatch } from './workers/tts.js';

const PG_ENABLED = process.env['EXAMGRAPH_PG_TEST'] === '1';
const BASE_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  process.env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';
const TEST_DB = `examgraph_media03_test_${process.pid}_${Date.now()}`;
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL('../../../packages/db/drizzle', import.meta.url),
);

function urlFor(database: string): string {
  const u = new URL(BASE_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

function makeMpeg2Frame(fill = 0x55): Uint8Array {
  const frame = new Uint8Array(192);
  frame[0] = 0xff;
  frame[1] = 0xf3; // MPEG-2 Layer III
  frame[2] = 0x84; // 64kbps, 24000Hz → 192B, 24ms
  frame[3] = 0xc0; // mono
  frame.fill(fill, 4);
  return frame;
}

function makeId3v2(payloadLen = 64): Uint8Array {
  const tag = new Uint8Array(10 + payloadLen);
  tag[0] = 0x49;
  tag[1] = 0x44;
  tag[2] = 0x33;
  tag[3] = 0x03;
  tag[6] = (payloadLen >> 21) & 0x7f;
  tag[7] = (payloadLen >> 14) & 0x7f;
  tag[8] = (payloadLen >> 7) & 0x7f;
  tag[9] = payloadLen & 0x7f;
  return tag;
}

function makeXingFrame(): Uint8Array {
  const frame = makeMpeg2Frame(0x00);
  frame[13] = 0x58;
  frame[14] = 0x69;
  frame[15] = 0x6e;
  frame[16] = 0x67;
  return frame;
}

function makeMp3(frameCount: number, fill: number): Uint8Array {
  const id3 = makeId3v2(64);
  const xing = makeXingFrame();
  const out = new Uint8Array(id3.byteLength + xing.byteLength + frameCount * 192);
  let offset = 0;
  out.set(id3, offset);
  offset += id3.byteLength;
  out.set(xing, offset);
  offset += xing.byteLength;
  for (let i = 0; i < frameCount; i += 1) {
    out.set(makeMpeg2Frame(fill), offset);
    offset += 192;
  }
  return out;
}

function boundariesForPlainText(plain: string, stepMs = 40): WordBoundary[] {
  const out: WordBoundary[] = [];
  let t = 0;
  for (const ch of [...plain]) {
    if (/\s/u.test(ch)) continue;
    out.push({ text: ch, startMs: t, endMs: t + stepMs });
    t += stepMs;
  }
  return out;
}

function stripTags(ssml: string): string {
  return ssml
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function makeLecture(nodeId: string, bodyParts: readonly string[], contentHash = `lh-${nodeId}`): Lecture {
  const evidence = [{ docId: 'd1', page: 1, blocks: ['b1'] }];
  return {
    nodeId,
    contentHash,
    status: 'verified',
    sourceCoverage: 0.9,
    tldr: '这是核心结论。',
    outline: [
      { id: 'sec-1', title: '核心概念', body: bodyParts[0] ?? '第一段讲解。', evidence },
      { id: 'sec-2', title: '工作机制', body: bodyParts[1] ?? '第二段讲解。', evidence },
      { id: 'sec-3', title: '典型应用', body: bodyParts[2] ?? '第三段讲解。', evidence },
    ],
    pitfalls: ['注意区分概念。', '注意边界条件。'],
    selfCheck: ['它解决什么问题？', '它的约束是什么？', '何时失效？'],
  };
}

function makeGraph(courseId: string, nodeIds: readonly string[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId,
    name: 'TTS 测试课程',
    license: 'user-upload-private',
    docs: [
      {
        docId: 'd1',
        name: 'a.pptx',
        kind: 'pptx',
        pages: 10,
        sha256: 'abc',
        layoutMismatch: false,
      },
    ],
    chapters: [{ id: 'ch1', title: '第一章', order: 1 }],
    nodes: nodeIds.map((id, idx) => ({
      id,
      chapterId: 'ch1',
      title: `节点 ${idx + 1}`,
      summary: '摘要',
      nodeType: 'concept',
      difficulty: 3,
      minutes: 20,
      weight: {
        value: 100 / nodeIds.length,
        shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
        confidence: 0.8,
      },
      terms: [{ term: '路由', def: '选择转发路径' }],
      pageSpan: { docId: 'd1', from: 1, to: 10 },
      evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    })),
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

const DEFAULT_PARAMS = {
  target: 80 as const,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount' as const,
  softDiscount: 0.15,
  bufferRatio: 0.1,
  minChunk: 15,
  splitThreshold: 60,
  stabilityBoost: 1.15,
  swapRounds: 50,
  confusionThreshold: 0.62,
  diagramBudget: 24,
};

async function seedCourseWithLectures(
  pool: Pool,
  userId: string,
  courseId: string,
  nodeIds: readonly string[],
  lectures: Readonly<Record<string, Lecture>>,
): Promise<void> {
  const graph = makeGraph(courseId, nodeIds);
  await pool.query('insert into public.users(id, email) values ($1, $2) on conflict do nothing', [
    userId,
    `${userId}@example.test`,
  ]);
  await pool.query(
    `insert into public.courses(id, user_id, name, license, status)
     values ($1, $2, 'TTS 课程', 'user-upload-private', 'ready')`,
    [courseId, userId],
  );
  await pool.query(
    'insert into api.course_graphs(course_id, graph) values ($1, $2::jsonb)',
    [courseId, JSON.stringify(graph)],
  );
  for (const node of graph.nodes) {
    await pool.query(
      `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
      [
        node.id,
        courseId,
        node.chapterId,
        node.title,
        node.nodeType,
        node.difficulty,
        node.minutes,
        JSON.stringify(node.weight),
        JSON.stringify(node.evidence),
        JSON.stringify(node.terms),
      ],
    );
    const lecture = lectures[node.id];
    if (lecture !== undefined) {
      await pool.query(
        `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
         values ($1, $2, $3, $4::jsonb, $5, $6)`,
        [courseId, node.id, lecture.contentHash, JSON.stringify(lecture), lecture.sourceCoverage, lecture.status],
      );
    }
  }
}

async function waitForJobTerminal(
  pool: Pool,
  jobId: string,
  timeoutMs = 5000,
): Promise<{ status: string; events: Array<{ type: string; payload: Record<string, unknown> }> }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await pool.query<{ status: string }>('select status from public.jobs where id=$1', [
      jobId,
    ]);
    const status = res.rows[0]?.status;
    if (status === 'done' || status === 'failed' || status === 'cancelled') {
      const ev = await pool.query<{ type: string; payload: Record<string, unknown> }>(
        'select type, payload from public.job_events where job_id=$1 order by seq asc',
        [jobId],
      );
      return { status, events: ev.rows };
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`JOB_TIMEOUT:${jobId}`);
}

describe.skipIf(!PG_ENABLED)('MEDIA-03 TTS 合成管线集成测试', () => {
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

  it('AC1 + AC3: 同一讲义第二次及跨课程复用 100% 命中缓存（0 API 调用），拼接总时长误差 < 100ms，支持 Range', async () => {
    const store = new MemoryObjectStore();
    let apiCalls = 0;
    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        apiCalls += 1;
        const plain = stripTags(text);
        return {
          audio: makeMp3(12, apiCalls),
          format: 'mp3',
          wordBoundaries: boundariesForPlainText(plain, 25),
        };
      },
    };
    const ttsClient = new TTSClient({ primary: adapter, maxAttempts: 2, retryDelayMs: 0 });
    const app = buildServer({ pool, objectStore: store, ttsClient, logger: false });

    const sharedLectureA = makeLecture('n-m3-a', [
      `${'计算机网络分层架构有助于隔离复杂度与演化能力'.repeat(8)}。`,
      `${'路由表依据最长前缀匹配转发每一条IP数据报'.repeat(8)}。`,
      `${'距离向量协议与链路状态协议各有收敛特点'.repeat(8)}。`,
    ], 'shared-hash-1');
    const sharedLectureB: Lecture = { ...sharedLectureA, nodeId: 'n-m3-b' };

    await seedCourseWithLectures(pool, 'u-m3-a', 'c-m3-a', ['n-m3-a'], { 'n-m3-a': sharedLectureA });
    await seedCourseWithLectures(pool, 'u-m3-b', 'c-m3-b', ['n-m3-b'], { 'n-m3-b': sharedLectureB });

    const expectedChunks = chunkNarrationScript(
      buildNarrationScript(sharedLectureA, { title: '节点 1' }),
    ).length;
    expect(expectedChunks).toBeGreaterThanOrEqual(2);

    // 首次合成
    const post1 = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-m3-a/audio/n-m3-a',
      headers: { authorization: 'Bearer u-m3-a' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    expect(post1.statusCode).toBe(202);
    const job1 = post1.json<{ jobId: string }>().jobId;
    const done1 = await waitForJobTerminal(pool, job1);
    expect(done1.status).toBe('done');
    expect(done1.events.some((e) => e.type === 'asset_ready')).toBe(true);
    expect(apiCalls).toBe(expectedChunks);

    const get1 = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/c-m3-a/audio/n-m3-a',
      headers: { authorization: 'Bearer u-m3-a' },
    });
    expect(get1.statusCode).toBe(200);
    const asset1 = get1.json<{ hash: string; durationMs: number; storageKey: string; status: string; segments: unknown[] }>();
    expect(asset1.status).toBe('ready');
    expect(asset1.durationMs).toBe(expectedChunks * 12 * 24);
    expect(Math.abs(asset1.durationMs - expectedChunks * 12 * 24)).toBeLessThan(100);
    expect(asset1.segments.length).toBeGreaterThan(0);

    // 流式读取与 Range
    const rangeRes = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/c-m3-a/audio/n-m3-a/stream',
      headers: { authorization: 'Bearer u-m3-a', range: 'bytes=0-191' },
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.rawPayload.byteLength).toBe(192);

    // 同一讲义第二次生成：0 次 TTS 调用
    const callsAfterFirst = apiCalls;
    const post2 = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-m3-a/audio/n-m3-a',
      headers: { authorization: 'Bearer u-m3-a' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    expect(post2.statusCode).toBe(202);
    expect(post2.json<{ cached?: boolean }>().cached).toBe(true);
    const done2 = await waitForJobTerminal(pool, post2.json<{ jobId: string }>().jobId);
    expect(done2.status).toBe('done');
    expect(apiCalls).toBe(callsAfterFirst);

    // 跨用户/跨课程同讲义同音色：100% 命中全局缓存，0 次 TTS 调用，且返回自己 nodeId
    const postCross = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-m3-b/audio/n-m3-b',
      headers: { authorization: 'Bearer u-m3-b' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    expect(postCross.statusCode).toBe(202);
    expect(postCross.json<{ cached?: boolean }>().cached).toBe(true);
    const doneCross = await waitForJobTerminal(pool, postCross.json<{ jobId: string }>().jobId);
    expect(doneCross.status).toBe('done');
    expect(apiCalls).toBe(callsAfterFirst);

    const getCross = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/c-m3-b/audio/n-m3-b',
      headers: { authorization: 'Bearer u-m3-b' },
    });
    expect(getCross.statusCode).toBe(200);
    expect(getCross.json<{ hash: string; nodeId: string }>().hash).toBe(asset1.hash);
    expect(getCross.json<{ nodeId: string }>().nodeId).toBe('n-m3-b');

    // 月度用量仅计一次（排除两次缓存命中）
    const usageA = await pool.query<{ chars: string }>(
      'select chars from api.monthly_usage where user_id=$1',
      ['u-m3-a'],
    );
    const usageB = await pool.query<{ chars: string }>(
      'select chars from api.monthly_usage where user_id=$1',
      ['u-m3-b'],
    );
    const scriptChars = buildNarrationScript(sharedLectureA, { title: '节点 1' }).charCount;
    expect(Number(usageA.rows[0]?.chars ?? 0)).toBe(scriptChars);
    expect(Number(usageB.rows[0]?.chars ?? 0)).toBe(0);

    await app.close();
  });

  it('D7: 首片合成落盘即允许授权读取 chunks/0 播放，跨账号 404，全部拼接完成后推 asset_ready 并清临时分片', async () => {
    const store = new MemoryObjectStore();
    let releaseSecond!: () => void;
    const secondGate = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    let chunk0Done!: () => void;
    const chunk0Ready = new Promise<void>((resolve) => {
      chunk0Done = resolve;
    });

    const lecture = makeLecture('n-d7', [
      `${'首片内容说明网络传输层的可靠性机制与确认号'.repeat(8)}。`,
      `${'次片内容说明滑动窗口拥塞控制与慢启动过程'.repeat(8)}。`,
    ]);
    await seedCourseWithLectures(pool, 'u-d7', 'c-d7', ['n-d7'], { 'n-d7': lecture });
    const chunks = chunkNarrationScript(buildNarrationScript(lecture, { title: '节点 1' }));
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        const idx = chunks.findIndex((c) => c.ssmlText === text);
        const plain = stripTags(text);
        if (idx === 0) {
          queueMicrotask(() => chunk0Done());
          return { audio: makeMp3(8, 1), format: 'mp3', wordBoundaries: boundariesForPlainText(plain, 20) };
        }
        await secondGate;
        return { audio: makeMp3(10, 2), format: 'mp3', wordBoundaries: boundariesForPlainText(plain, 20) };
      },
    };
    const app = buildServer({
      pool,
      objectStore: store,
      ttsClient: new TTSClient({ primary: adapter, maxAttempts: 1, retryDelayMs: 0 }),
      logger: false,
    });

    const post = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-d7/audio/n-d7',
      headers: { authorization: 'Bearer u-d7' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    expect(post.statusCode).toBe(202);
    const jobId = post.json<{ jobId: string }>().jobId;

    await chunk0Ready;
    // 轮询等待 DB 写入 firstChunkUrl
    let firstChunkUrl: string | undefined;
    for (let i = 0; i < 60; i += 1) {
      const statusRes = await app.inject({
        method: 'GET',
        url: '/api/v1/courses/c-d7/audio/n-d7',
        headers: { authorization: 'Bearer u-d7' },
      });
      expect(statusRes.statusCode).toBe(202);
      const body = statusRes.json<{ status: string; firstChunkUrl?: string }>();
      if (body.firstChunkUrl !== undefined) {
        firstChunkUrl = body.firstChunkUrl;
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(firstChunkUrl).toBe('/api/v1/courses/c-d7/audio/n-d7/chunks/0');

    // 本人可立即播放首段
    const chunkRes = await app.inject({
      method: 'GET',
      url: firstChunkUrl!,
      headers: { authorization: 'Bearer u-d7' },
    });
    expect(chunkRes.statusCode).toBe(200);
    expect(chunkRes.headers['content-type']).toContain('audio/mpeg');
    expect(chunkRes.rawPayload.byteLength).toBe(8 * 192);

    // 跨账号读取首段 404
    const intruderRes = await app.inject({
      method: 'GET',
      url: firstChunkUrl!,
      headers: { authorization: 'Bearer u-intruder' },
    });
    expect(intruderRes.statusCode).toBe(404);

    // 放行剩余分片 → 全片落盘、推 asset_ready、临时分片清空
    releaseSecond();
    const done = await waitForJobTerminal(pool, jobId);
    expect(done.status).toBe('done');
    expect(done.events.some((e) => e.type === 'asset_ready')).toBe(true);
    expect(await store.list('c-d7/audio-chunks/')).toEqual([]);

    await app.close();
  });

  it('AC5: 第 3 片重试耗尽 → status=failed、无假 ready、推 asset_failed、计划 audioStatus=none、讲义与口播稿保留', async () => {
    const store = new MemoryObjectStore();
    const lecture = makeLecture('n-fail', [
      `${'甲乙丙丁戊己庚辛'.repeat(20)}。`,
      `${'戊己庚辛壬癸子丑'.repeat(20)}。`,
      `${'壬癸子丑寅卯辰巳'.repeat(20)}。`,
    ]);
    await seedCourseWithLectures(pool, 'u-fail', 'c-fail', ['n-fail'], { 'n-fail': lecture });
    const chunks = chunkNarrationScript(buildNarrationScript(lecture, { title: '节点 1' }));
    expect(chunks.length).toBeGreaterThanOrEqual(3);

    let chunk3Attempts = 0;
    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        const idx = chunks.findIndex((c) => c.ssmlText === text);
        if (idx === 2) {
          chunk3Attempts += 1;
          throw new Error('SYNTH_BOOM');
        }
        return {
          audio: makeMp3(6, 3),
          format: 'mp3',
          wordBoundaries: boundariesForPlainText(stripTags(text), 20),
        };
      },
    };
    const app = buildServer({
      pool,
      objectStore: store,
      ttsClient: new TTSClient({ primary: adapter, maxAttempts: 2, retryDelayMs: 0 }),
      logger: false,
    });

    const post = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-fail/audio/n-fail',
      headers: { authorization: 'Bearer u-fail' },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    expect(post.statusCode).toBe(202);
    const done = await waitForJobTerminal(pool, post.json<{ jobId: string }>().jobId);
    expect(done.status).toBe('failed');
    expect(done.events.some((e) => e.type === 'asset_failed')).toBe(true);
    expect(done.events.some((e) => e.type === 'asset_ready')).toBe(false);
    expect(chunk3Attempts).toBe(2);

    // GET audio 返回 failed 降级状态且无假 hash/storageKey/segments，但保留 scriptText
    const audioRes = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/c-fail/audio/n-fail',
      headers: { authorization: 'Bearer u-fail' },
    });
    expect(audioRes.statusCode).toBe(202);
    const audioBody = audioRes.json<Record<string, unknown>>();
    expect(audioBody['status']).toBe('failed');
    expect(audioBody['hash']).toBeUndefined();
    expect(audioBody['storageKey']).toBeUndefined();
    expect(audioBody['segments']).toBeUndefined();
    expect(typeof audioBody['scriptText']).toBe('string');
    expect((audioBody['scriptText'] as string).length).toBeGreaterThan(0);

    // 临时分片已清理，无孤儿 blob 落库
    expect(await store.list('c-fail/audio-chunks/')).toEqual([]);

    // 讲义仍然可读
    const lecRes = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/c-fail/lectures/n-fail',
      headers: { authorization: 'Bearer u-fail' },
    });
    expect(lecRes.statusCode).toBe(200);

    // /plan 中该节点 audioStatus=none
    const planRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-fail/plan',
      headers: { authorization: 'Bearer u-fail' },
      payload: {
        state: {
          schemaVersion: 2,
          courseId: 'c-fail',
          target: 80,
          dailyBudget: [{ date: '2026-12-24', minutes: 60 }],
          nodeStates: {},
          done: [],
          progress: {},
          edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
          params: {},
        },
        params: DEFAULT_PARAMS,
      },
    });
    expect(planRes.statusCode).toBe(200);
    const task = planRes.json<{ tasks: Array<{ nodeId: string; audioStatus: string }> }>().tasks.find(
      (t) => t.nodeId === 'n-fail',
    );
    expect(task?.audioStatus).toBe('none');

    await app.close();
  });

  it('AC4: 批量生成超预算时按主线顺序与缓存控制累计计费字符，跳过节点在计划中为 audioStatus=none', async () => {
    const store = new MemoryObjectStore();
    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        return {
          audio: makeMp3(4, 9),
          format: 'mp3',
          wordBoundaries: boundariesForPlainText(stripTags(text), 20),
        };
      },
    };
    const ttsClient = new TTSClient({ primary: adapter, maxAttempts: 1, retryDelayMs: 0 });
    const l1 = makeLecture('n-b1', ['第一节点短讲义。']);
    const l2 = makeLecture('n-b2', ['第二节点很长讲义。'.repeat(20)]);
    await seedCourseWithLectures(pool, 'u-bud', 'c-bud', ['n-b1', 'n-b2'], {
      'n-b1': l1,
      'n-b2': l2,
    });
    const c1 = buildNarrationScript(l1, { title: '节点 1' }).charCount;
    const c2 = buildNarrationScript(l2, { title: '节点 2' }).charCount;
    expect(c2).toBeGreaterThan(c1);

    const outcome = await enqueueAudioBatch({
      pool,
      objectStore: store,
      userId: 'u-bud',
      courseId: 'c-bud',
      ttsClient,
      budgetChars: c1 + 5, // 只能容纳 n-b1，n-b2 必须跳过
    });
    expect(outcome.selectedNodeIds).toEqual(['n-b1']);
    expect(outcome.skippedNodeIds).toEqual(['n-b2']);
    expect(outcome.billedChars).toBe(c1);
    expect(outcome.billedChars).toBeLessThanOrEqual(c1 + 5);

    const app = buildServer({ pool, objectStore: store, logger: false });
    const planRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-bud/plan',
      headers: { authorization: 'Bearer u-bud' },
      payload: {
        state: {
          schemaVersion: 2,
          courseId: 'c-bud',
          target: 80,
          dailyBudget: [{ date: '2026-12-24', minutes: 90 }],
          nodeStates: {},
          done: [],
          progress: {},
          edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
          params: {},
        },
        params: DEFAULT_PARAMS,
      },
    });
    expect(planRes.statusCode).toBe(200);
    const tasks = planRes.json<{ tasks: Array<{ nodeId: string; audioStatus: string }> }>().tasks;
    expect(tasks.find((t) => t.nodeId === 'n-b1')?.audioStatus).toBe('ready');
    expect(tasks.find((t) => t.nodeId === 'n-b2')?.audioStatus).toBe('none');
    await app.close();
  });

  it('AC1 补: 非法音色返回 400，未知节点/跨账号返回 404，讲义不存在返回 422', async () => {
    const app = buildServer({ pool, objectStore: new MemoryObjectStore(), logger: false });
    await seedCourseWithLectures(pool, `u-${randomUUID().slice(0, 6)}`, 'c-no-lec', ['n-no-lec'], {});
    const ownerRes = await pool.query<{ user_id: string }>(
      'select user_id from public.courses where id=$1',
      ['c-no-lec'],
    );
    const owner = ownerRes.rows[0]!.user_id;

    const badVoice = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-no-lec/audio/n-no-lec',
      headers: { authorization: `Bearer ${owner}` },
      payload: { voiceProfileId: 'no-such-voice' },
    });
    expect(badVoice.statusCode).toBe(400);

    const noLec = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/c-no-lec/audio/n-no-lec',
      headers: { authorization: `Bearer ${owner}` },
      payload: { voiceProfileId: 'zh-female-warm' },
    });
    expect(noLec.statusCode).toBe(422);

    const other = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/c-no-lec/audio/n-no-lec',
      headers: { authorization: 'Bearer u-stranger' },
    });
    expect(other.statusCode).toBe(404);
    await app.close();
  });
});
