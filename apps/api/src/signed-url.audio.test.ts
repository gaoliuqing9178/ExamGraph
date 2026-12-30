/**
 * QA-01 AC1 短期签名音频 URL 与 Range 回归测试（依据 Codex 裁决二 · 方案 A）。
 *
 * 覆盖：
 * - `signAudioToken` / `verifyAudioToken`：stream 与 chunk 绑定、过期/篡改拒绝、跨类型（PDF ↔ audio）互斥拒绝；
 * - 鉴权下发子路由 `GET /api/v1/courses/:id/audio/:nodeId/play-url`；
 * - 公开签名音频路由 `GET /api/v1/audio-files/:token`：Range 206/416、响应头、TTL 缓存上限、
 *   跨课程/跨节点拒绝、课程/用户删除屏障立即失效；
 * - 既有 Bearer `/stream` 与 `/chunks/:index` 回归兼容。
 */
import { randomUUID } from 'node:crypto';

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildServer } from './server.js';
import {
  signAudioToken,
  signFileToken,
  verifyAudioToken,
  verifyFileToken,
} from './signed-url.js';
import { MemoryObjectStore } from './storage.js';

const SECRET = 'qa01-test-hmac-secret-at-least-32-bytes';
const PG_TEST = process.env['EXAMGRAPH_PG_TEST'] === '1';
const envUrl = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
  .match(/^DATABASE_URL=(.+)$/m)?.[1]
  ?.trim();
if (envUrl === undefined) throw new Error('expected DATABASE_URL in .env.example');
const DATABASE_URL = process.env['EXAMGRAPH_TEST_DATABASE_URL'] ?? envUrl;
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../packages/db/drizzle', import.meta.url));

describe('signed-url audio token unit', () => {
  it('stream 与 chunk 签名/校验成功，过期/篡改/跨类型一律拒绝', () => {
    const nowSec = 1_700_000_000;
    const streamToken = signAudioToken(
      { courseId: 'c1', nodeId: 'n1', asset: 'stream', exp: nowSec + 300 },
      SECRET,
    );
    const chunkToken = signAudioToken(
      { courseId: 'c1', nodeId: 'n1', asset: 'chunk', chunkIndex: 2, exp: nowSec + 120 },
      SECRET,
    );
    const pdfToken = signFileToken({ courseId: 'c1', docId: 'd1', exp: nowSec + 300 }, SECRET);

    expect(verifyAudioToken(streamToken, SECRET, nowSec)).toEqual({
      courseId: 'c1',
      nodeId: 'n1',
      asset: 'stream',
      exp: nowSec + 300,
    });
    expect(verifyAudioToken(chunkToken, SECRET, nowSec)).toEqual({
      courseId: 'c1',
      nodeId: 'n1',
      asset: 'chunk',
      chunkIndex: 2,
      exp: nowSec + 120,
    });

    // 跨类型互斥：PDF token 不能过 audio 校验；audio token 不能过 PDF 校验
    expect(verifyAudioToken(pdfToken, SECRET, nowSec)).toBeNull();
    expect(verifyFileToken(streamToken, SECRET, nowSec)).toBeNull();
    expect(verifyFileToken(chunkToken, SECRET, nowSec)).toBeNull();

    // 过期与篡改
    expect(verifyAudioToken(streamToken, SECRET, nowSec + 300)).toBeNull();
    expect(verifyAudioToken(streamToken, SECRET, nowSec + 301)).toBeNull();
    expect(verifyAudioToken(streamToken, `${SECRET}-other`, nowSec)).toBeNull();
    const [body, sig] = streamToken.split('.');
    expect(verifyAudioToken(`${body}.${sig!.slice(0, -1)}X`, SECRET, nowSec)).toBeNull();
    const forgedBody = Buffer.from(
      JSON.stringify({ kind: 'audio', courseId: 'c2', nodeId: 'n1', asset: 'stream', exp: nowSec + 300 }),
      'utf8',
    ).toString('base64url');
    expect(verifyAudioToken(`${forgedBody}.${sig}`, SECRET, nowSec)).toBeNull();

    // 非法 chunk 缺少/负数 chunkIndex
    expect(() =>
      signAudioToken(
        { courseId: 'c1', nodeId: 'n1', asset: 'chunk', exp: nowSec + 300 },
        SECRET,
      ),
    ).toThrow();
    const missingIdxBody = Buffer.from(
      JSON.stringify({ kind: 'audio', courseId: 'c1', nodeId: 'n1', asset: 'chunk', exp: nowSec + 300 }),
      'utf8',
    ).toString('base64url');
    expect(verifyAudioToken(`${missingIdxBody}.${sig}`, SECRET, nowSec)).toBeNull();
  });
});

describe.skipIf(!PG_TEST)('signed audio HTTP routes integration', () => {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const createdUsers: string[] = [];

  beforeAll(async () => {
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

  async function seedAudioFixture(store: MemoryObjectStore) {
    const userId = `u_sa_${randomUUID().slice(0, 8)}`;
    const otherUserId = `u_sa_other_${randomUUID().slice(0, 8)}`;
    const courseId = `c_sa_${randomUUID().slice(0, 8)}`;
    const otherCourseId = `c_sa_other_${randomUUID().slice(0, 8)}`;
    const nodeId = `n_sa_${randomUUID().slice(0, 8)}`;
    const hash = `h_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
    const streamKey = `audio/${hash}.mp3`;
    const chunkKey = `${courseId}/audio-chunks/${nodeId}/${hash}/0.mp3`;
    const streamBytes = new Uint8Array(Array.from({ length: 200 }, (_, i) => i % 256));
    const chunkBytes = new Uint8Array(Array.from({ length: 80 }, (_, i) => (i + 10) % 256));
    await store.put(streamKey, streamBytes);
    await store.put(chunkKey, chunkBytes);
    createdUsers.push(userId, otherUserId);

    await pool.query('insert into public.users(id, email) values($1, $2), ($3, $4)', [
      userId,
      `${userId}@test.local`,
      otherUserId,
      `${otherUserId}@test.local`,
    ]);
    await pool.query(
      "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'A', 'personal', 'ready'), ($3, $4, 'B', 'personal', 'ready')",
      [courseId, userId, otherCourseId, otherUserId],
    );
    await pool.query(
      `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
       values($1, $2, 'ch1', 'Node', 'concept', 2, 10, '{"value":10,"exam":0,"scope":0,"hw":0,"struct":0}'::jsonb, '[]'::jsonb, '[]'::jsonb)`,
      [nodeId, courseId],
    );
    await pool.query(
      `insert into api.audio_blobs(hash, voice_profile_id, storage_key, duration_ms, segments, char_count)
       values($1, 'zh-female-warm', $2, 2400, '[]'::jsonb, 10)`,
      [hash, streamKey],
    );
    await pool.query(
      `insert into api.node_audio_assets(course_id, node_id, voice_profile_id, hash, status, script_text, script_segments, chunk_keys)
       values($1, $2, 'zh-female-warm', $3, 'ready', '测试口播', '[]'::jsonb, $4::jsonb)`,
      [
        courseId,
        nodeId,
        hash,
        JSON.stringify([{ index: 0, storageKey: chunkKey, durationMs: 1000, sentenceIds: [], segments: [], text: '首段' }]),
      ],
    );
    return { userId, otherUserId, courseId, otherCourseId, nodeId, streamBytes, chunkBytes };
  }

  it('鉴权下发 stream/chunk 签名 URL，公开直链支持 206/416、TTL 上限、跨课程拒绝、删除屏障且保留 Bearer 路由', async () => {
    const store = new MemoryObjectStore();
    const { userId, otherUserId, courseId, otherCourseId, nodeId, streamBytes, chunkBytes } =
      await seedAudioFixture(store);
    let currentTime = new Date('2026-12-26T16:00:00.000Z');
    const app = buildServer({
      pool,
      objectStore: store,
      signedUrlSecret: SECRET,
      now: () => currentTime,
      logger: false,
      deletionSweepIntervalMs: 0,
    });
    try {
      // 1. 他人无法申请本课程签名 URL
      const forbiddenMint = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/audio/${nodeId}/play-url`,
        headers: { authorization: `Bearer ${otherUserId}` },
      });
      expect(forbiddenMint.statusCode).toBe(404);

      // 2. 合法申请 stream 签名 URL（无需 Authorization 访问公开签名路由）
      const mintStream = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/audio/${nodeId}/play-url`,
        headers: { authorization: `Bearer ${userId}` },
      });
      expect(mintStream.statusCode).toBe(200);
      const streamData = mintStream.json() as { url: string; expiresAt: string };
      expect(streamData.url).toMatch(/^\/api\/v1\/audio-files\/[^/]+$/u);

      const fullRes = await app.inject({ method: 'GET', url: streamData.url });
      expect(fullRes.statusCode).toBe(200);
      expect(fullRes.headers['content-type']).toBe('audio/mpeg');
      expect(fullRes.headers['accept-ranges']).toBe('bytes');
      expect(fullRes.headers['content-length']).toBe(String(streamBytes.byteLength));
      expect(fullRes.headers['cache-control']).toBe('private, max-age=300');
      expect(new Uint8Array(fullRes.rawPayload)).toEqual(streamBytes);

      // 3. 206 Partial Content 与 416 Range Not Satisfiable
      const partialRes = await app.inject({
        method: 'GET',
        url: streamData.url,
        headers: { range: 'bytes=10-29' },
      });
      expect(partialRes.statusCode).toBe(206);
      expect(partialRes.headers['content-type']).toBe('audio/mpeg');
      expect(partialRes.headers['accept-ranges']).toBe('bytes');
      expect(partialRes.headers['content-range']).toBe(`bytes 10-29/${streamBytes.byteLength}`);
      expect(partialRes.headers['content-length']).toBe('20');
      expect(new Uint8Array(partialRes.rawPayload)).toEqual(streamBytes.subarray(10, 30));

      const badRangeRes = await app.inject({
        method: 'GET',
        url: streamData.url,
        headers: { range: 'bytes=999-1000' },
      });
      expect(badRangeRes.statusCode).toBe(416);
      expect(badRangeRes.headers['content-range']).toBe(`bytes */${streamBytes.byteLength}`);

      // 4. Cache-Control max-age 不得超过令牌剩余 TTL
      currentTime = new Date(currentTime.getTime() + 250_000);
      const nearExpiry = await app.inject({ method: 'GET', url: streamData.url });
      expect(nearExpiry.statusCode).toBe(200);
      expect(nearExpiry.headers['cache-control']).toBe('private, max-age=50');

      // 5. 过期立即 401
      currentTime = new Date(currentTime.getTime() + 50_000);
      const expired = await app.inject({ method: 'GET', url: streamData.url });
      expect(expired.statusCode).toBe(401);

      // 6. chunk 签名 URL 支持 200 + 206
      currentTime = new Date('2026-12-26T16:00:00.000Z');
      const mintChunk = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/audio/${nodeId}/play-url?kind=chunk&chunkIndex=0`,
        headers: { authorization: `Bearer ${userId}` },
      });
      expect(mintChunk.statusCode).toBe(200);
      const chunkData = mintChunk.json() as { url: string };
      const chunkRes = await app.inject({
        method: 'GET',
        url: chunkData.url,
        headers: { range: 'bytes=0-19' },
      });
      expect(chunkRes.statusCode).toBe(206);
      expect(new Uint8Array(chunkRes.rawPayload)).toEqual(chunkBytes.subarray(0, 20));

      // 7. 跨课程签名令牌与 PDF 令牌访问音频路由被拒
      const crossCourseTok = signAudioToken(
        { courseId: otherCourseId, nodeId, asset: 'stream', exp: Math.floor(currentTime.getTime() / 1000) + 300 },
        SECRET,
      );
      const crossRes = await app.inject({ method: 'GET', url: `/api/v1/audio-files/${crossCourseTok}` });
      expect(crossRes.statusCode).toBe(404);

      const pdfTok = signFileToken(
        { courseId, docId: 'd_any', exp: Math.floor(currentTime.getTime() / 1000) + 300 },
        SECRET,
      );
      const pdfOnAudio = await app.inject({ method: 'GET', url: `/api/v1/audio-files/${pdfTok}` });
      expect(pdfOnAudio.statusCode).toBe(401);

      // 8. 既有 Bearer /stream 与 /chunks/:index 回归通过
      const bearerStream = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/audio/${nodeId}/stream`,
        headers: { authorization: `Bearer ${userId}`, range: 'bytes=0-9' },
      });
      expect(bearerStream.statusCode).toBe(206);
      expect(new Uint8Array(bearerStream.rawPayload)).toEqual(streamBytes.subarray(0, 10));

      const bearerChunk = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/audio/${nodeId}/chunks/0`,
        headers: { authorization: `Bearer ${userId}` },
      });
      expect(bearerChunk.statusCode).toBe(200);
      expect(new Uint8Array(bearerChunk.rawPayload)).toEqual(chunkBytes);

      // 9. 删除屏障：课程进入删除墓碑后，未过期的签名直链立即失效
      const liveMint = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${courseId}/audio/${nodeId}/play-url`,
        headers: { authorization: `Bearer ${userId}` },
      });
      const liveUrl = (liveMint.json() as { url: string }).url;
      await pool.query(
        `insert into api.course_deletions(course_id, user_id, requested_at, purge_after, status)
         values($1, $2, now(), now() + interval '24 hours', 'pending')`,
        [courseId, userId],
      );
      const afterCourseDel = await app.inject({ method: 'GET', url: liveUrl });
      expect(afterCourseDel.statusCode).toBe(404);
      await pool.query('delete from api.course_deletions where course_id = $1', [courseId]);

      await pool.query(
        `insert into api.user_deletions(user_id, requested_at, purge_after, status)
         values($1, now(), now() + interval '24 hours', 'pending')`,
        [userId],
      );
      const afterUserDel = await app.inject({ method: 'GET', url: liveUrl });
      expect(afterUserDel.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
