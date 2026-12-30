/**
 * MEDIA-03 —— S10 TTS 合成 worker 与 §7.1 音频路由（D6、D7 裁决）。
 *
 * - 全局内容缓存：`api.audio_blobs(hash PK)` 与私有节点绑定 `api.node_audio_assets` 解耦，
 *   跨课程/跨用户复用同一 `hash = sha256(voiceProfileId + '\n' + 口播稿)`，零额外 API 调用与计费；
 * - D7 分片先播：每片合成校验通过即写入对象存储 `${courseId}/audio-chunks/${nodeId}/${hash}/${index}.mp3`
 *   并登记 `chunk_keys`，`GET .../audio/:nodeId` 立即透出 `firstChunkUrl` 供授权客户端播放；
 *   全部拼接完成后写入 `audio/<hash>.mp3` + `api.audio_blobs` + `api.node_audio_assets(ready)`，
 *   清理临时分片并推 SSE `asset_ready`；
 * - 分阶段失败（AC5）：失败时绝不写假 `ready` 或污染 `api.audio_blobs`，保留原讲义与口播稿，
 *   状态置 `failed`（`/plan` 映射为 `audioStatus='none'`），清理临时分片并推 `asset_failed`；
 * - 课程预算（AC4）：`MAX_TTS_CHARS_PER_COURSE` 默认 12 万字，按主线顺序 + confusion 降序调度，
 *   缓存命中零计费，未排入节点置 `status='none'`（`/plan` 映射为 `audioStatus='none'`）。
 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {
  AudioAssetSchema,
  AudioSegmentSchema,
  CourseGraphSchema,
  DocPageSchema,
  LectureSchema,
  PlanSchema,
  type AudioAsset,
  type AudioSegment,
  type CourseGraph,
  type DocPage,
  type Lecture,
  type Plan,
  type VoiceProfile,
} from '@examgraph/schema';
import {
  DEFAULT_MAX_TTS_CHARS_PER_COURSE,
  TTSClientError,
  VOLCENGINE_VOICE_PROFILES,
  buildNarrationScript,
  chunkNarrationScript,
  computeAudioHash,
  selectAudioBudgetPlan,
  synthesizeNarration,
  type NarrationScript,
  type ScriptSegment,
  type TTSClient,
} from '@examgraph/media';

import { requestUser } from '../auth.js';
import { SIGNED_URL_TTL_SECONDS, monthKey, quotaResetAt, type QuotaConfig } from '../config.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import { signAudioToken, verifyAudioToken } from '../signed-url.js';
import type { ObjectStore } from '../storage.js';
import { appendEvent } from './ledger.js';

export const DEFAULT_VOICE_PROFILE_ID = 'zh-female-warm';

const NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

const ParamsAudio = z.object({
  id: z.string().min(1),
  nodeId: z.string().min(1),
});

const ParamsAudioChunk = z.object({
  id: z.string().min(1),
  nodeId: z.string().min(1),
  index: z.string().regex(/^\d+$/),
});

const ParamsSignedAudio = z.object({
  token: z.string().min(1),
});

const PlayUrlQuery = z
  .object({
    kind: z.enum(['stream', 'chunk']).default('stream'),
    chunkIndex: z.string().regex(/^\d+$/).optional(),
  })
  .strict();

const GenerateAudioBody = z
  .object({
    voiceProfileId: z.string().min(1).optional(),
  })
  .strict();

interface StoredChunkMeta {
  index: number;
  storageKey: string;
  durationMs: number;
  sentenceIds: string[];
  segments: AudioSegment[];
  text: string;
}

interface BlobRow {
  hash: string;
  voice_profile_id: string;
  storage_key: string;
  duration_ms: number;
  segments: unknown;
  char_count: number;
}

export interface AudioRouteDeps {
  pool: Pool;
  objectStore: ObjectStore;
  quota: QuotaConfig;
  now: () => Date;
  signedUrlSecret?: string;
  ttsClient?: TTSClient;
  voiceProfiles?: Readonly<Record<string, VoiceProfile>>;
  trackTask?: (task: Promise<void>) => void;
}

function sendAudioWithRange(
  request: FastifyRequest,
  reply: FastifyReply,
  body: Uint8Array,
  maxAgeSeconds: number,
) {
  const total = body.byteLength;
  const safeMaxAge = Math.max(0, Math.floor(maxAgeSeconds));
  const rangeHeader =
    typeof request.headers.range === 'string' ? request.headers.range : undefined;
  const range = parseByteRange(rangeHeader, total);
  if (rangeHeader !== undefined && range === null) {
    return reply
      .code(416)
      .header('content-range', `bytes */${total}`)
      .send();
  }
  const cacheControl = safeMaxAge > 0 ? `private, max-age=${safeMaxAge}` : 'private, no-store';
  if (range !== null) {
    const slice = Buffer.from(body.subarray(range.start, range.end + 1));
    return reply
      .code(206)
      .header('content-type', 'audio/mpeg')
      .header('accept-ranges', 'bytes')
      .header('content-range', `bytes ${range.start}-${range.end}/${total}`)
      .header('content-length', String(slice.byteLength))
      .header('cache-control', cacheControl)
      .send(slice);
  }
  return reply
    .header('content-type', 'audio/mpeg')
    .header('accept-ranges', 'bytes')
    .header('content-length', String(total))
    .header('cache-control', cacheControl)
    .send(Buffer.from(body));
}

export interface EnqueueAudioBatchOptions {
  pool: Pool;
  objectStore: ObjectStore;
  userId: string;
  courseId: string;
  plan?: Plan | null;
  voiceProfileId?: string;
  voiceProfiles?: Readonly<Record<string, VoiceProfile>>;
  budgetChars?: number;
  ttsClient?: TTSClient;
  now?: () => Date;
}

export interface AudioBatchOutcome {
  jobId: string;
  courseId: string;
  selectedNodeIds: string[];
  skippedNodeIds: string[];
  cachedNodeIds: string[];
  failedNodeIds: string[];
  billedChars: number;
  budgetChars: number;
}

export function audioBlobKey(hash: string): string {
  return `audio/${hash}.mp3`;
}

export function audioChunkPrefix(courseId: string, nodeId: string, hash: string): string {
  return `${courseId}/audio-chunks/${nodeId}/${hash}/`;
}

export function audioChunkKey(
  courseId: string,
  nodeId: string,
  hash: string,
  index: number,
): string {
  return `${audioChunkPrefix(courseId, nodeId, hash)}${index}.mp3`;
}

export function audioUrl(courseId: string, nodeId: string): string {
  return `/api/v1/courses/${encodeURIComponent(courseId)}/audio/${encodeURIComponent(nodeId)}`;
}

export function audioStreamUrl(courseId: string, nodeId: string): string {
  return `${audioUrl(courseId, nodeId)}/stream`;
}

export function audioChunkUrl(courseId: string, nodeId: string, index: number): string {
  return `${audioUrl(courseId, nodeId)}/chunks/${index}`;
}

export function resolveVoiceProfile(
  voiceProfileId?: string,
  extraProfiles?: Readonly<Record<string, VoiceProfile>>,
): VoiceProfile {
  const id = voiceProfileId ?? DEFAULT_VOICE_PROFILE_ID;
  const catalog: Readonly<Record<string, VoiceProfile>> = {
    ...VOLCENGINE_VOICE_PROFILES,
    ...(extraProfiles ?? {}),
  };
  const profile = Object.hasOwn(catalog, id) ? catalog[id] : undefined;
  if (profile === undefined) {
    throw new ApiError(400, 'INVALID_PAYLOAD', `不支持的音色：${id}`, false);
  }
  return profile;
}

function safeErrorCode(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof TTSClientError) return error.code;
  if (error instanceof Error && error.message !== '') {
    if (/^[A-Z0-9_]{3,64}$/.test(error.message)) return error.message;
  }
  return 'TTS_SYNTHESIS_FAILED';
}

function parseSegments(raw: unknown): AudioSegment[] {
  const parsed = z.array(AudioSegmentSchema).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

function parseChunkMetas(raw: unknown): StoredChunkMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredChunkMeta[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Partial<StoredChunkMeta>;
    if (
      typeof record.index !== 'number' ||
      !Number.isInteger(record.index) ||
      record.index < 0 ||
      typeof record.storageKey !== 'string' ||
      record.storageKey === ''
    ) {
      continue;
    }
    out.push({
      index: record.index,
      storageKey: record.storageKey,
      durationMs: typeof record.durationMs === 'number' ? record.durationMs : 0,
      sentenceIds: Array.isArray(record.sentenceIds)
        ? record.sentenceIds.filter((x): x is string => typeof x === 'string')
        : [],
      segments: parseSegments(record.segments),
      text: typeof record.text === 'string' ? record.text : '',
    });
  }
  return out.sort((a, b) => a.index - b.index);
}

function parseScriptSegments(raw: unknown): ScriptSegment[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is ScriptSegment => {
    if (typeof item !== 'object' || item === null) return false;
    const rec = item as Partial<ScriptSegment>;
    return typeof rec.id === 'string' && typeof rec.kind === 'string' && typeof rec.text === 'string';
  });
}

async function assertCourseAndNode(
  client: PoolClient,
  userId: string,
  courseId: string,
  nodeId: string,
): Promise<{ title: string }> {
  const res = await client.query<{ title: string }>(
    `select n.title
     from public.nodes n
     join public.courses c on c.id = n.course_id
     where c.id = $1 and c.user_id = $2 and n.id = $3`,
    [courseId, userId, nodeId],
  );
  const row = res.rows[0];
  if (row === undefined) throw NOT_FOUND();
  return { title: row.title };
}

async function loadLectureAndPages(
  client: PoolClient,
  courseId: string,
  nodeId: string,
): Promise<{ lecture: Lecture; pages: DocPage[] } | null> {
  const lecRes = await client.query<{ payload: unknown }>(
    `select l.payload
     from public.lectures l
     join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
     where n.course_id = $1 and l.node_id = $2`,
    [courseId, nodeId],
  );
  const rawLecture = lecRes.rows[0]?.payload;
  if (rawLecture === undefined) return null;
  const lecture = LectureSchema.parse(rawLecture);

  const pageRes = await client.query<{ layout: unknown }>(
    `select p.layout
     from public.doc_pages p
     join public.documents d on d.id = p.doc_id
     where d.course_id = $1
     order by p.doc_id asc, p.page asc`,
    [courseId],
  );
  const pages: DocPage[] = [];
  for (const row of pageRes.rows) {
    const parsed = DocPageSchema.safeParse(row.layout);
    if (parsed.success) pages.push(parsed.data);
  }
  return { lecture, pages };
}

/**
 * 全局内容哈希缓存只读查询：仅返回内容寻址的不可变音频元数据，不暴露任何他账号信息。
 */
async function findGlobalAudioBlob(pool: Pool, hash: string): Promise<BlobRow | null> {
  const res = await pool.query<BlobRow>(
    `select hash, voice_profile_id, storage_key, duration_ms, segments, char_count
     from api.audio_blobs where hash = $1`,
    [hash],
  );
  return res.rows[0] ?? null;
}

async function isCourseDeleted(pool: Pool, courseId: string): Promise<boolean> {
  const res = await pool.query<{ deleted: boolean }>(
    `select (
       exists (select 1 from api.course_deletions cd where cd.course_id = $1)
       or not exists (select 1 from public.courses c where c.id = $1)
       or exists (
         select 1 from public.courses c
         join api.user_deletions ud on ud.user_id = c.user_id
         where c.id = $1
       )
     ) as deleted`,
    [courseId],
  );
  return res.rows[0]?.deleted === true;
}

async function deleteKeysQuietly(store: ObjectStore, keys: readonly string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    await store.deleteMany(keys);
  } catch {
    // 清理临时分片失败不覆盖主流程状态
  }
}

async function assertMonthlyCharQuota(
  client: PoolClient,
  userId: string,
  quota: QuotaConfig,
  neededChars: number,
  at: Date,
): Promise<void> {
  const month = monthKey(at);
  const usageRes = await client.query<{ chars: string }>(
    'select chars from api.monthly_usage where user_id = $1 and month = $2',
    [userId, month],
  );
  const usedChars = Number(usageRes.rows[0]?.chars ?? 0);
  if (usedChars + neededChars > quota.monthlyChars) {
    const resetsAt = quotaResetAt(at);
    throw new ApiError(
      422,
      'TTS_BUDGET_EXCEEDED',
      `本月语音字符额度不足，将于 ${resetsAt} 恢复`,
      true,
      { kind: 'chars', used: usedChars, needed: neededChars, limit: quota.monthlyChars, resetsAt },
    );
  }
}

async function incrementMonthlyChars(
  client: PoolClient,
  userId: string,
  chars: number,
  at: Date,
): Promise<void> {
  if (chars <= 0) return;
  const month = monthKey(at);
  await client.query(
    `insert into api.monthly_usage(user_id, month, tokens, chars)
     values($1, $2, 0, $3)
     on conflict (user_id, month)
     do update set chars = api.monthly_usage.chars + excluded.chars`,
    [userId, month, Math.floor(chars)],
  );
}

async function bindCachedAudio(options: {
  pool: Pool;
  userId: string;
  courseId: string;
  nodeId: string;
  jobId: string;
  profile: VoiceProfile;
  script: NarrationScript;
  blob: BlobRow;
  now: () => Date;
}): Promise<boolean> {
  const { pool, userId, courseId, nodeId, jobId, profile, script, blob, now } = options;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `audio_gc:${blob.hash}`,
    ]);
    // 锁内复核 blob 仍存在，避免与并发 GC 产生 FK 竞态
    const stillExists = await client.query('select 1 from api.audio_blobs where hash = $1', [
      blob.hash,
    ]);
    if ((stillExists.rowCount ?? 0) === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query('SET LOCAL ROLE examgraph_app');
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    await client.query('select id from public.jobs where id = $1 for update', [jobId]);
    await client.query(
      `insert into api.node_audio_assets(
         node_id, course_id, voice_profile_id, hash, status,
         script_text, script_segments, chunk_keys, error_code, updated_at
       )
       values($1, $2, $3, $4, 'ready', $5, $6::jsonb, '[]'::jsonb, null, $7)
       on conflict (course_id, node_id) do update
       set voice_profile_id = excluded.voice_profile_id,
           hash = excluded.hash,
           status = 'ready',
           script_text = excluded.script_text,
           script_segments = excluded.script_segments,
           chunk_keys = '[]'::jsonb,
           error_code = null,
           updated_at = excluded.updated_at`,
      [
        nodeId,
        courseId,
        profile.id,
        blob.hash,
        script.text,
        JSON.stringify(script.segments),
        now(),
      ],
    );
    await client.query(
      "update public.jobs set status = 'done', progress = 1 where id = $1 and status <> 'cancelled'",
      [jobId],
    );
    await appendEvent(client, jobId, 'asset_ready', {
      kind: 'audio',
      nodeId,
      url: audioUrl(courseId, nodeId),
      streamUrl: audioStreamUrl(courseId, nodeId),
      hash: blob.hash,
      durationMs: blob.duration_ms,
      cached: true,
    });
    await client.query('COMMIT');
    return true;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // 忽略回滚错误
    }
    throw error;
  } finally {
    client.release();
  }
}

async function executeAudioJob(options: {
  pool: Pool;
  objectStore: ObjectStore;
  userId: string;
  courseId: string;
  nodeId: string;
  jobId: string;
  profile: VoiceProfile;
  script: NarrationScript;
  hash: string;
  ttsClient?: TTSClient;
  now: () => Date;
}): Promise<{ ok: boolean; cached: boolean; billedChars: number; errorCode?: string }> {
  const { pool, objectStore, userId, courseId, nodeId, jobId, profile, script, hash, now } =
    options;
  const writtenChunkKeys: string[] = [];
  const totalChunks = chunkNarrationScript(script).length;

  try {
    const started = await withUserContext(pool, userId, async (client) => {
      const updated = await client.query(
        "update public.jobs set status = 'running' where id = $1 and status = 'queued' returning id",
        [jobId],
      );
      return (updated.rowCount ?? 0) > 0;
    });
    if (!started) return { ok: false, cached: false, billedChars: 0, errorCode: 'CANCELLED' };

    // 二次检查缓存（并发情况下另一请求可能刚刚合成完）
    const existingBlob = await findGlobalAudioBlob(pool, hash);
    if (existingBlob !== null) {
      const stored = await objectStore.get(existingBlob.storage_key);
      if (stored !== null) {
        const bound = await bindCachedAudio({
          pool,
          userId,
          courseId,
          nodeId,
          jobId,
          profile,
          script,
          blob: existingBlob,
          now,
        });
        if (bound) return { ok: true, cached: true, billedChars: 0 };
      }
    }

    if (options.ttsClient === undefined) {
      throw new TTSClientError('TTS_PROVIDER_NOT_CONFIGURED');
    }

    // D7: 仅用于维护已落盘分片列表的串行写入队列
    const readyChunks = new Map<number, StoredChunkMeta>();
    let chunkPersistChain: Promise<void> = Promise.resolve();

    const result = await synthesizeNarration(script, profile, options.ttsClient, {
      onChunkReady: async (chunk) => {
        if (await isCourseDeleted(pool, courseId)) {
          throw new TTSClientError('COURSE_DELETED');
        }
        const key = audioChunkKey(courseId, nodeId, hash, chunk.index);
        await objectStore.put(key, chunk.audio, 'audio/mpeg');
        writtenChunkKeys.push(key);
        const meta: StoredChunkMeta = {
          index: chunk.index,
          storageKey: key,
          durationMs: chunk.durationMs,
          sentenceIds: chunk.sentenceIds,
          segments: chunk.segments,
          text: chunk.text,
        };
        readyChunks.set(chunk.index, meta);

        const persist = chunkPersistChain.then(async () => {
          if (await isCourseDeleted(pool, courseId)) return;
          const ordered = [...readyChunks.values()].sort((a, b) => a.index - b.index);
          const progress = Math.min(0.95, ordered.length / Math.max(1, totalChunks));
          await withUserContext(pool, userId, async (client) => {
            const state = await client.query<{ status: string }>(
              'select status from public.jobs where id = $1 for update',
              [jobId],
            );
            if (state.rows[0]?.status === 'cancelled') return;
            await client.query(
              `update api.node_audio_assets
               set chunk_keys = $2::jsonb, updated_at = $3
               where node_id = $1 and course_id = $4`,
              [nodeId, JSON.stringify(ordered), now(), courseId],
            );
            await client.query('update public.jobs set progress = $2 where id = $1', [
              jobId,
              progress,
            ]);
          });
        });
        chunkPersistChain = persist.catch(() => {});
        await persist;
      },
    });
    await chunkPersistChain;

    // 课程若在合成途中被删，立即放弃发布并清理分片，绝不写入孤儿 blob
    if (await isCourseDeleted(pool, courseId)) {
      await deleteKeysQuietly(objectStore, writtenChunkKeys);
      return { ok: false, cached: false, billedChars: 0, errorCode: 'COURSE_DELETED' };
    }

    // 单事务持有 audio_gc:<hash> 锁完成软删/取消复核 + blob 写入 + 切换 examgraph_app 绑定引用，彻底消除 GC 与软删竞态
    const storageKey = audioBlobKey(hash);
    const publishClient = await pool.connect();
    let didPutObject = false;
    let committed = false;
    try {
      await publishClient.query('BEGIN');
      await publishClient.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `audio_gc:${hash}`,
      ]);
      const deletedCheck = await publishClient.query<{ deleted: boolean }>(
        `select (
           exists (select 1 from api.course_deletions cd where cd.course_id = $1)
           or not exists (select 1 from public.courses c where c.id = $1)
           or exists (
             select 1 from public.courses c
             join api.user_deletions ud on ud.user_id = c.user_id
             where c.id = $1
           )
         ) as deleted`,
        [courseId],
      );
      if (deletedCheck.rows[0]?.deleted === true) {
        await publishClient.query('ROLLBACK');
        await deleteKeysQuietly(objectStore, writtenChunkKeys);
        return { ok: false, cached: false, billedChars: 0, errorCode: 'COURSE_DELETED' };
      }
      const cancelledCheck = await publishClient.query<{ status: string }>(
        'select status from public.jobs where id = $1 for update',
        [jobId],
      );
      if ((cancelledCheck.rowCount ?? 0) === 0 || cancelledCheck.rows[0]?.status === 'cancelled') {
        await publishClient.query('ROLLBACK');
        await deleteKeysQuietly(objectStore, writtenChunkKeys);
        return { ok: false, cached: false, billedChars: 0, errorCode: 'CANCELLED' };
      }
      const existedBeforePut = await publishClient.query(
        'select 1 from api.audio_blobs where hash = $1',
        [hash],
      );
      await objectStore.put(storageKey, result.audio, 'audio/mpeg');
      didPutObject = (existedBeforePut.rowCount ?? 0) === 0;
      await publishClient.query(
        `insert into api.audio_blobs(hash, voice_profile_id, storage_key, duration_ms, segments, char_count)
         values($1, $2, $3, $4, $5::jsonb, $6)
         on conflict (hash) do nothing`,
        [
          hash,
          profile.id,
          storageKey,
          Math.max(0, Math.round(result.durationMs)),
          JSON.stringify(result.segments),
          Math.max(0, Math.floor(script.charCount)),
        ],
      );
      await publishClient.query('SET LOCAL ROLE examgraph_app');
      await publishClient.query("select set_config('app.user_id', $1, true)", [userId]);
      await publishClient.query(
        `insert into api.node_audio_assets(
           node_id, course_id, voice_profile_id, hash, status,
           script_text, script_segments, chunk_keys, error_code, updated_at
         )
         values($1, $2, $3, $4, 'ready', $5, $6::jsonb, '[]'::jsonb, null, $7)
         on conflict (course_id, node_id) do update
         set voice_profile_id = excluded.voice_profile_id,
             hash = excluded.hash,
             status = 'ready',
             script_text = excluded.script_text,
             script_segments = excluded.script_segments,
             chunk_keys = '[]'::jsonb,
             error_code = null,
             updated_at = excluded.updated_at`,
        [nodeId, courseId, profile.id, hash, script.text, JSON.stringify(script.segments), now()],
      );
      await incrementMonthlyChars(publishClient, userId, script.charCount, now());
      await publishClient.query("update public.jobs set status = 'done', progress = 1 where id = $1", [
        jobId,
      ]);
      await appendEvent(publishClient, jobId, 'asset_ready', {
        kind: 'audio',
        nodeId,
        url: audioUrl(courseId, nodeId),
        streamUrl: audioStreamUrl(courseId, nodeId),
        hash,
        durationMs: result.durationMs,
        cached: false,
      });
      await publishClient.query('COMMIT');
      committed = true;
    } catch (error) {
      try {
        await publishClient.query('ROLLBACK');
      } catch {
        // 忽略回滚错误
      }
      if (!committed && didPutObject) {
        try {
          const checkBlob = await pool.query('select 1 from api.audio_blobs where hash = $1', [
            hash,
          ]);
          if ((checkBlob.rowCount ?? 0) === 0) {
            await objectStore.delete(storageKey);
          }
        } catch {
          // 清理回滚产生的孤立新对象失败时不覆盖原始异常
        }
      }
      throw error;
    } finally {
      publishClient.release();
    }

    await deleteKeysQuietly(objectStore, writtenChunkKeys);
    return { ok: true, cached: false, billedChars: script.charCount };
  } catch (error) {
    const code = safeErrorCode(error);
    await deleteKeysQuietly(objectStore, writtenChunkKeys);
    try {
      if (!(await isCourseDeleted(pool, courseId))) {
        await withUserContext(pool, userId, async (client) => {
          const state = await client.query<{ status: string }>(
            'select status from public.jobs where id = $1 for update',
            [jobId],
          );
          if (state.rows[0]?.status === 'cancelled') return;

          // AC5: 保留已有口播稿与原讲义；绝不发布虚假 ready 或 hash
          await client.query(
            `insert into api.node_audio_assets(
               node_id, course_id, voice_profile_id, hash, status,
               script_text, script_segments, chunk_keys, error_code, updated_at
             )
             values($1, $2, $3, null, 'failed', $4, $5::jsonb, '[]'::jsonb, $6, $7)
             on conflict (course_id, node_id) do update
             set voice_profile_id = excluded.voice_profile_id,
                 hash = null,
                 status = 'failed',
                 script_text = excluded.script_text,
                 script_segments = excluded.script_segments,
                 chunk_keys = '[]'::jsonb,
                 error_code = excluded.error_code,
                 updated_at = excluded.updated_at`,
            [nodeId, courseId, profile.id, script.text, JSON.stringify(script.segments), code, now()],
          );
          await client.query(
            "update public.jobs set status = 'failed', error = $2::jsonb where id = $1",
            [jobId, JSON.stringify({ code, message: '语音合成失败，已保留讲义与口播稿' })],
          );
          await appendEvent(client, jobId, 'asset_failed', {
            kind: 'audio',
            nodeId,
            reason: code,
          });
        });
      }
    } catch {
      // 关闭/清理期间忽略收尾异常
    }
    return { ok: false, cached: false, billedChars: 0, errorCode: code };
  }
}

function parseByteRange(
  header: string | undefined,
  totalLength: number,
): { start: number; end: number } | null {
  if (header === undefined || !header.startsWith('bytes=')) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match === null) return null;
  const startRaw = match[1]!;
  const endRaw = match[2]!;
  if (startRaw === '' && endRaw === '') return null;
  if (startRaw === '') {
    const suffix = Number(endRaw);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    const start = Math.max(0, totalLength - suffix);
    return { start, end: totalLength - 1 };
  }
  const start = Number(startRaw);
  const end = endRaw === '' ? totalLength - 1 : Math.min(totalLength - 1, Number(endRaw));
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= totalLength ||
    end < start
  ) {
    return null;
  }
  return { start, end };
}

/**
 * 批量音频生成（§5.8 / L1 预生成，AC4）：
 * 按主线顺序 + confusion 降序控制字符预算，缓存命中零计费，超限节点置 status='none'。
 */
export async function enqueueAudioBatch(
  options: EnqueueAudioBatchOptions,
): Promise<AudioBatchOutcome> {
  const { pool, objectStore, userId, courseId } = options;
  const now = options.now ?? (() => new Date());
  const profile = resolveVoiceProfile(options.voiceProfileId, options.voiceProfiles);
  const budgetChars = Math.max(
    0,
    Math.floor(options.budgetChars ?? DEFAULT_MAX_TTS_CHARS_PER_COURSE),
  );

  const loaded = await withUserContext(pool, userId, async (client) => {
    const owned = await client.query<{ id: string }>(
      'select id from public.courses where id = $1 and user_id = $2',
      [courseId, userId],
    );
    if (owned.rowCount === 0) throw NOT_FOUND();

    const graphRes = await client.query<{ graph: unknown }>(
      'select graph from api.course_graphs where course_id = $1',
      [courseId],
    );
    if (graphRes.rows[0] === undefined) throw NOT_FOUND();
    const graph: CourseGraph = CourseGraphSchema.parse(graphRes.rows[0].graph);

    const pageRes = await client.query<{ layout: unknown }>(
      `select p.layout from public.doc_pages p
       join public.documents d on d.id = p.doc_id
       where d.course_id = $1`,
      [courseId],
    );
    const pages: DocPage[] = [];
    for (const row of pageRes.rows) {
      const parsed = DocPageSchema.safeParse(row.layout);
      if (parsed.success) pages.push(parsed.data);
    }

    const lectureRes = await client.query<{ node_id: string; payload: unknown }>(
      `select l.node_id, l.payload from public.lectures l
       join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
       where n.course_id = $1
       order by l.node_id asc`,
      [courseId],
    );
    const lectures = new Map<string, Lecture>();
    for (const row of lectureRes.rows) {
      lectures.set(row.node_id, LectureSchema.parse(row.payload));
    }

    let plan: Plan | null = options.plan ?? null;
    if (options.plan === undefined) {
      const planRes = await client.query<{ payload: unknown }>(
        `select payload from public.plans
         where user_id = $1 and course_id = $2
         order by created_at desc, id desc limit 1`,
        [userId, courseId],
      );
      const rawPlan = planRes.rows[0]?.payload;
      if (rawPlan !== undefined) {
        const parsedPlan = PlanSchema.safeParse(rawPlan);
        if (parsedPlan.success) plan = parsedPlan.data;
      }
    }

    return { graph, pages, lectures, plan };
  });

  const mainLineOrder = new Map<string, number>();
  const confusionByNode = new Map<string, number>();
  if (loaded.plan !== null) {
    let idx = 0;
    for (const task of loaded.plan.tasks) {
      if (!mainLineOrder.has(task.nodeId)) {
        mainLineOrder.set(task.nodeId, idx);
        idx += 1;
      }
    }
    for (const judgment of loaded.plan.design.judgments) {
      confusionByNode.set(judgment.nodeId, judgment.confusion);
    }
  }

  const candidateMap = new Map<
    string,
    { script: NarrationScript; hash: string; blob: BlobRow | null }
  >();
  const budgetInputs = [];
  for (const node of loaded.graph.nodes) {
    const lecture = loaded.lectures.get(node.id);
    if (lecture === undefined) continue;
    const script = buildNarrationScript(lecture, { title: node.title, pages: loaded.pages });
    const hash = await computeAudioHash(profile.id, script.text);
    const blob = await findGlobalAudioBlob(pool, hash);
    const cached = blob !== null && (await objectStore.get(blob.storage_key)) !== null;
    candidateMap.set(node.id, { script, hash, blob: cached ? blob : null });
    budgetInputs.push({
      nodeId: node.id,
      charCount: script.charCount,
      mainLineOrder: mainLineOrder.get(node.id) ?? null,
      confusion: confusionByNode.get(node.id) ?? 0,
      cached,
    });
  }

  const budgetPlan = selectAudioBudgetPlan(budgetInputs, budgetChars);
  const jobId = `j_${randomUUID()}`;
  const selectedNodeIds = budgetPlan.selected.map((x) => x.nodeId);
  const skippedNodeIds = budgetPlan.skipped.map((x) => x.nodeId);

  await withUserContext(pool, userId, async (client) => {
    await client.query(
      `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
       values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
      [
        jobId,
        courseId,
        JSON.stringify({
          task: 'audio_batch',
          nodeIds: selectedNodeIds,
          skippedNodeIds,
          budgetChars,
          voiceProfileId: profile.id,
        }),
      ],
    );
    for (const skipped of budgetPlan.skipped) {
      const entry = candidateMap.get(skipped.nodeId)!;
      await client.query(
        `insert into api.node_audio_assets(
           node_id, course_id, voice_profile_id, hash, status,
           script_text, script_segments, chunk_keys, error_code, updated_at
         )
         values($1, $2, $3, null, 'none', $4, $5::jsonb, '[]'::jsonb, 'TTS_BUDGET_EXCEEDED', $6)
         on conflict (course_id, node_id) do update
         set voice_profile_id = excluded.voice_profile_id,
             hash = null,
             status = 'none',
             script_text = excluded.script_text,
             script_segments = excluded.script_segments,
             chunk_keys = '[]'::jsonb,
             error_code = 'TTS_BUDGET_EXCEEDED',
             updated_at = excluded.updated_at`,
        [
          skipped.nodeId,
          courseId,
          profile.id,
          entry.script.text,
          JSON.stringify(entry.script.segments),
          now(),
        ],
      );
    }
  });

  const cachedNodeIds: string[] = [];
  const failedNodeIds: string[] = [];
  let billedChars = 0;

  for (const decision of budgetPlan.selected) {
    const entry = candidateMap.get(decision.nodeId)!;
    const nodeJobId = `j_${randomUUID()}`;
    await withUserContext(pool, userId, async (client) => {
      await client.query(
        `insert into api.node_audio_assets(
           node_id, course_id, voice_profile_id, hash, status,
           script_text, script_segments, chunk_keys, error_code, updated_at
         )
         values($1, $2, $3, null, 'pending', $4, $5::jsonb, '[]'::jsonb, null, $6)
         on conflict (course_id, node_id) do update
         set voice_profile_id = excluded.voice_profile_id,
             hash = null,
             status = 'pending',
             script_text = excluded.script_text,
             script_segments = excluded.script_segments,
             chunk_keys = '[]'::jsonb,
             error_code = null,
             updated_at = excluded.updated_at`,
        [
          decision.nodeId,
          courseId,
          profile.id,
          entry.script.text,
          JSON.stringify(entry.script.segments),
          now(),
        ],
      );
      await client.query(
        `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
         values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
        [
          nodeJobId,
          courseId,
          JSON.stringify({
            task: 'audio_gen',
            nodeId: decision.nodeId,
            voiceProfileId: profile.id,
            hash: entry.hash,
          }),
        ],
      );
    });

    if (entry.blob !== null) {
      const bound = await bindCachedAudio({
        pool,
        userId,
        courseId,
        nodeId: decision.nodeId,
        jobId: nodeJobId,
        profile,
        script: entry.script,
        blob: entry.blob,
        now,
      });
      if (bound) {
        cachedNodeIds.push(decision.nodeId);
        continue;
      }
    }

    const res = await executeAudioJob({
      pool,
      objectStore,
      userId,
      courseId,
      nodeId: decision.nodeId,
      jobId: nodeJobId,
      profile,
      script: entry.script,
      hash: entry.hash,
      ...(options.ttsClient === undefined ? {} : { ttsClient: options.ttsClient }),
      now,
    });
    if (res.ok) {
      if (res.cached) cachedNodeIds.push(decision.nodeId);
      else billedChars += res.billedChars;
    } else {
      failedNodeIds.push(decision.nodeId);
    }
  }

  await withUserContext(pool, userId, async (client) => {
    await client.query(
      "update public.jobs set status = $2, progress = 1 where id = $1 and status <> 'cancelled'",
      [
        jobId,
        selectedNodeIds.length > 0 && failedNodeIds.length === selectedNodeIds.length
          ? 'failed'
          : 'done',
      ],
    );
  });

  return {
    jobId,
    courseId,
    selectedNodeIds,
    skippedNodeIds,
    cachedNodeIds,
    failedNodeIds,
    billedChars,
    budgetChars,
  };
}

export function registerAudioRoutes(app: FastifyInstance, deps: AudioRouteDeps): void {
  const { pool, objectStore, quota, now } = deps;

  app.get('/api/v1/courses/:id/audio/:nodeId', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsAudio, request.params);

    const outcome = await withUserContext<
      | { kind: 'ready'; asset: AudioAsset; updatedAt?: Date | string }
      | {
          kind: 'degraded';
          status: 'failed' | 'none';
          voiceProfileId: string;
          reason: string;
          scriptText: string;
          scriptSegments: ScriptSegment[];
        }
      | {
          kind: 'pending';
          status: 'pending' | 'queued' | 'running';
          jobId?: string;
          readyChunks?: number;
          readyChunkUrls?: string[];
          firstChunkUrl?: string;
          scriptText?: string;
        }
    >(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);

      const refRes = await client.query<{
        voice_profile_id: string;
        hash: string | null;
        status: 'pending' | 'ready' | 'failed' | 'none';
        script_text: string;
        script_segments: unknown;
        chunk_keys: unknown;
        error_code: string | null;
        updated_at: Date | string;
        blob_storage_key: string | null;
        blob_duration_ms: number | null;
        blob_segments: unknown;
      }>(
        `select r.voice_profile_id, r.hash, r.status, r.script_text, r.script_segments,
                r.chunk_keys, r.error_code, r.updated_at,
                b.storage_key as blob_storage_key,
                b.duration_ms as blob_duration_ms,
                b.segments as blob_segments
         from api.node_audio_assets r
         left join api.audio_blobs b on b.hash = r.hash
         where r.course_id = $1 and r.node_id = $2`,
        [params.id, params.nodeId],
      );
      const row = refRes.rows[0];
      if (row !== undefined) {
        if (row.status === 'ready' && row.hash !== null && row.blob_storage_key !== null) {
          const asset: AudioAsset = AudioAssetSchema.parse({
            hash: row.hash,
            nodeId: params.nodeId,
            voiceProfileId: row.voice_profile_id,
            storageKey: row.blob_storage_key,
            format: 'mp3',
            durationMs: row.blob_duration_ms ?? 0,
            segments: parseSegments(row.blob_segments),
            status: 'ready',
          });
          return { kind: 'ready' as const, asset, updatedAt: row.updated_at };
        }
        if (row.status === 'failed' || row.status === 'none') {
          return {
            kind: 'degraded' as const,
            status: row.status,
            voiceProfileId: row.voice_profile_id,
            reason: row.error_code ?? (row.status === 'none' ? 'TTS_BUDGET_EXCEEDED' : 'TTS_SYNTHESIS_FAILED'),
            scriptText: row.script_text,
            scriptSegments: parseScriptSegments(row.script_segments),
          };
        }
        const chunks = parseChunkMetas(row.chunk_keys);
        const activeJob = await client.query<{ id: string; status: string }>(
          `select id, status from public.jobs
           where kind = 'content' and course_id = $1
             and status in ('queued', 'running')
             and checkpoint->>'task' = 'audio_gen'
             and checkpoint->>'nodeId' = $2
           order by id desc limit 1`,
          [params.id, params.nodeId],
        );
        const job = activeJob.rows[0];
        const hasChunk0 = chunks.some((chunk) => chunk.index === 0);
        return {
          kind: 'pending' as const,
          status: job?.status === 'running' ? ('running' as const) : job !== undefined ? ('queued' as const) : ('pending' as const),
          ...(job === undefined ? {} : { jobId: job.id }),
          readyChunks: chunks.length,
          readyChunkUrls: chunks.map((chunk) => audioChunkUrl(params.id, params.nodeId, chunk.index)),
          ...(hasChunk0 ? { firstChunkUrl: audioChunkUrl(params.id, params.nodeId, 0) } : {}),
          scriptText: row.script_text,
        };
      }

      // 兼容直接写入 public.audio_assets 的旧夹具数据
      const legacy = await client.query<{
        hash: string;
        voice_profile_id: string;
        storage_key: string;
        duration_ms: number;
        segments: unknown;
      }>(
        `select a.hash, a.voice_profile_id, a.storage_key, a.duration_ms, a.segments
         from public.audio_assets a
         join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
         where n.course_id = $1 and a.node_id = $2
         limit 1`,
        [params.id, params.nodeId],
      );
      const legacyRow = legacy.rows[0];
      if (legacyRow !== undefined) {
        const asset: AudioAsset = AudioAssetSchema.parse({
          hash: legacyRow.hash,
          nodeId: params.nodeId,
          voiceProfileId: legacyRow.voice_profile_id,
          storageKey: legacyRow.storage_key,
          format: 'mp3',
          durationMs: legacyRow.duration_ms,
          segments: parseSegments(legacyRow.segments),
          status: 'ready',
        });
        return { kind: 'ready' as const, asset };
      }

      return { kind: 'pending' as const, status: 'pending' as const };
    });

    if (outcome.kind === 'ready') {
      if (outcome.updatedAt !== undefined) {
        const date = new Date(outcome.updatedAt);
        if (!Number.isNaN(date.getTime())) {
          void reply.header('last-modified', date.toUTCString());
        }
      }
      return reply.code(200).send(outcome.asset);
    }
    if (outcome.kind === 'degraded') {
      // 返回 202 保持与现有 web client 兼容（避免将 failed 误判为 ready AudioAsset），且不带假 hash/storageKey/segments
      return reply.code(202).send({
        status: outcome.status,
        nodeId: params.nodeId,
        voiceProfileId: outcome.voiceProfileId,
        reason: outcome.reason,
        scriptText: outcome.scriptText,
        scriptSegments: outcome.scriptSegments,
      });
    }
    return reply.code(202).send({
      status: outcome.status,
      ...(outcome.jobId === undefined ? {} : { jobId: outcome.jobId }),
      ...(outcome.readyChunks === undefined ? {} : { readyChunks: outcome.readyChunks }),
      ...(outcome.readyChunkUrls === undefined ? {} : { readyChunkUrls: outcome.readyChunkUrls }),
      ...(outcome.firstChunkUrl === undefined ? {} : { firstChunkUrl: outcome.firstChunkUrl }),
      ...(outcome.scriptText === undefined ? {} : { scriptText: outcome.scriptText }),
    });
  });

  app.get('/api/v1/courses/:id/audio/:nodeId/stream', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsAudio, request.params);

    const storageKey = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);
      const refRes = await client.query<{ storage_key: string | null }>(
        `select b.storage_key
         from api.node_audio_assets r
         join api.audio_blobs b on b.hash = r.hash
         where r.course_id = $1 and r.node_id = $2 and r.status = 'ready'`,
        [params.id, params.nodeId],
      );
      if (refRes.rows[0]?.storage_key !== undefined && refRes.rows[0]?.storage_key !== null) {
        return refRes.rows[0].storage_key;
      }
      const legacy = await client.query<{ storage_key: string }>(
        `select a.storage_key from public.audio_assets a
         join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
         where n.course_id = $1 and a.node_id = $2 limit 1`,
        [params.id, params.nodeId],
      );
      return legacy.rows[0]?.storage_key ?? null;
    });
    if (storageKey === null) throw NOT_FOUND();

    const stored = await objectStore.get(storageKey);
    if (stored === null) throw NOT_FOUND();
    return sendAudioWithRange(request, reply, stored.body, 300);
  });

  app.get('/api/v1/courses/:id/audio/:nodeId/play-url', async (request) => {
    if (deps.signedUrlSecret === undefined || deps.signedUrlSecret === '') {
      throw NOT_FOUND();
    }
    const userId = requestUser(request);
    const params = parseInput(ParamsAudio, request.params);
    const query = parseInput(PlayUrlQuery, request.query ?? {});
    const isChunk = query.kind === 'chunk';
    const chunkIndex = isChunk ? Number(query.chunkIndex ?? '0') : undefined;
    if (isChunk && (chunkIndex === undefined || !Number.isSafeInteger(chunkIndex) || chunkIndex < 0)) {
      throw new ApiError(400, 'INVALID_PAYLOAD', '分片序号必须是非负整数', false);
    }

    const exists = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);
      if (isChunk) {
        const res = await client.query<{ chunk_keys: unknown }>(
          `select chunk_keys from api.node_audio_assets
           where course_id = $1 and node_id = $2`,
          [params.id, params.nodeId],
        );
        const metas = parseChunkMetas(res.rows[0]?.chunk_keys);
        return metas.some((meta) => meta.index === chunkIndex);
      }
      const refRes = await client.query<{ storage_key: string | null }>(
        `select b.storage_key
         from api.node_audio_assets r
         join api.audio_blobs b on b.hash = r.hash
         where r.course_id = $1 and r.node_id = $2 and r.status = 'ready'`,
        [params.id, params.nodeId],
      );
      if (refRes.rows[0]?.storage_key !== undefined && refRes.rows[0]?.storage_key !== null) {
        return true;
      }
      const legacy = await client.query<{ storage_key: string }>(
        `select a.storage_key from public.audio_assets a
         join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
         where n.course_id = $1 and a.node_id = $2 limit 1`,
        [params.id, params.nodeId],
      );
      return (legacy.rows[0]?.storage_key ?? null) !== null;
    });
    if (!exists) throw NOT_FOUND();

    const nowSec = Math.floor(now().getTime() / 1000);
    const exp = nowSec + SIGNED_URL_TTL_SECONDS;
    const token = signAudioToken(
      isChunk
        ? {
            courseId: params.id,
            nodeId: params.nodeId,
            asset: 'chunk',
            chunkIndex: chunkIndex!,
            exp,
          }
        : {
            courseId: params.id,
            nodeId: params.nodeId,
            asset: 'stream',
            exp,
          },
      deps.signedUrlSecret,
    );
    return {
      url: `/api/v1/audio-files/${token}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  });

  app.get('/api/v1/audio-files/:token', { config: { public: true } }, async (request, reply) => {
    if (deps.signedUrlSecret === undefined || deps.signedUrlSecret === '') {
      throw new ApiError(401, 'UNAUTHORIZED', '签名 URL 无效或已过期', false);
    }
    const params = parseInput(ParamsSignedAudio, request.params);
    const nowSec = Math.floor(now().getTime() / 1000);
    const payload = verifyAudioToken(params.token, deps.signedUrlSecret, nowSec);
    if (payload === null) {
      throw new ApiError(401, 'UNAUTHORIZED', '签名 URL 无效或已过期', false);
    }
    if (await isCourseDeleted(pool, payload.courseId)) {
      throw NOT_FOUND();
    }

    let storageKey: string | null;
    if (payload.asset === 'chunk') {
      const res = await pool.query<{ chunk_keys: unknown }>(
        `select r.chunk_keys
         from api.node_audio_assets r
         join public.courses c on c.id = r.course_id
         where r.course_id = $1 and r.node_id = $2
           and not exists (select 1 from api.course_deletions cd where cd.course_id = c.id)
           and not exists (select 1 from api.user_deletions ud where ud.user_id = c.user_id)`,
        [payload.courseId, payload.nodeId],
      );
      const metas = parseChunkMetas(res.rows[0]?.chunk_keys);
      storageKey = metas.find((meta) => meta.index === payload.chunkIndex)?.storageKey ?? null;
    } else {
      const refRes = await pool.query<{ storage_key: string | null }>(
        `select b.storage_key
         from api.node_audio_assets r
         join public.courses c on c.id = r.course_id
         join api.audio_blobs b on b.hash = r.hash
         where r.course_id = $1 and r.node_id = $2 and r.status = 'ready'
           and not exists (select 1 from api.course_deletions cd where cd.course_id = c.id)
           and not exists (select 1 from api.user_deletions ud where ud.user_id = c.user_id)`,
        [payload.courseId, payload.nodeId],
      );
      if (refRes.rows[0]?.storage_key !== undefined && refRes.rows[0]?.storage_key !== null) {
        storageKey = refRes.rows[0].storage_key;
      } else {
        const legacy = await pool.query<{ storage_key: string }>(
          `select a.storage_key from public.audio_assets a
           join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
           join public.courses c on c.id = n.course_id
           where n.course_id = $1 and a.node_id = $2
             and not exists (select 1 from api.course_deletions cd where cd.course_id = c.id)
             and not exists (select 1 from api.user_deletions ud where ud.user_id = c.user_id)
           limit 1`,
          [payload.courseId, payload.nodeId],
        );
        storageKey = legacy.rows[0]?.storage_key ?? null;
      }
    }
    if (storageKey === null) throw NOT_FOUND();

    const stored = await objectStore.get(storageKey);
    if (stored === null) throw NOT_FOUND();
    const remainingTtl = Math.min(SIGNED_URL_TTL_SECONDS, Math.max(0, payload.exp - nowSec));
    return sendAudioWithRange(request, reply, stored.body, remainingTtl);
  });

  app.get('/api/v1/courses/:id/audio/:nodeId/chunks/:index', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsAudioChunk, request.params);
    const chunkIndex = Number(params.index);
    if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0) {
      throw new ApiError(400, 'INVALID_PAYLOAD', '分片序号必须是非负整数', false);
    }

    const storageKey = await withUserContext(pool, userId, async (client) => {
      await assertCourseAndNode(client, userId, params.id, params.nodeId);
      const res = await client.query<{ chunk_keys: unknown }>(
        `select chunk_keys from api.node_audio_assets
         where course_id = $1 and node_id = $2`,
        [params.id, params.nodeId],
      );
      const metas = parseChunkMetas(res.rows[0]?.chunk_keys);
      return metas.find((meta) => meta.index === chunkIndex)?.storageKey ?? null;
    });
    if (storageKey === null) throw NOT_FOUND();
    const stored = await objectStore.get(storageKey);
    if (stored === null) throw NOT_FOUND();
    return reply
      .header('content-type', 'audio/mpeg')
      .header('cache-control', 'private, no-store')
      .send(Buffer.from(stored.body));
  });

  app.post('/api/v1/courses/:id/audio/:nodeId', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsAudio, request.params);
    const bodyInput: unknown = request.body === undefined ? {} : request.body;
    const body = parseInput(GenerateAudioBody, bodyInput);
    const profile = resolveVoiceProfile(body.voiceProfileId, deps.voiceProfiles);
    const at = now();
    const lockKey = `audio_gen:${params.id}:${params.nodeId}`;

    const prep = await withUserContext(pool, userId, async (client) => {
      const node = await assertCourseAndNode(client, userId, params.id, params.nodeId);
      await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey]);

      const active = await client.query<{ id: string }>(
        `select id from public.jobs
         where kind = 'content' and course_id = $1
           and status in ('queued', 'running')
           and checkpoint->>'task' = 'audio_gen'
           and checkpoint->>'nodeId' = $2
         limit 1`,
        [params.id, params.nodeId],
      );
      const activeId = active.rows[0]?.id;
      if (activeId !== undefined) {
        return { kind: 'deduped' as const, jobId: activeId };
      }

      const loaded = await loadLectureAndPages(client, params.id, params.nodeId);
      if (loaded === null) {
        throw new ApiError(422, 'INVALID_PAYLOAD', '讲义尚未就绪，暂无法生成音频', true, {
          reason: 'lecture_not_ready',
        });
      }
      const script = buildNarrationScript(loaded.lecture, {
        title: node.title,
        pages: loaded.pages,
      });
      return { kind: 'new' as const, script };
    });

    if (prep.kind === 'deduped') {
      return reply.code(202).send({ jobId: prep.jobId });
    }

    const hash = await computeAudioHash(profile.id, prep.script.text);
    const existingBlob = await findGlobalAudioBlob(pool, hash);
    const hasCachedObject =
      existingBlob !== null && (await objectStore.get(existingBlob.storage_key)) !== null;

    const jobId = `j_${randomUUID()}`;
    await withUserContext(pool, userId, async (client) => {
      if (!hasCachedObject) {
        await assertMonthlyCharQuota(client, userId, quota, prep.script.charCount, at);
      }
      // open-notebook 分阶段持久化：合成前先保存口播稿，失败亦保留文本
      await client.query(
        `insert into api.node_audio_assets(
           node_id, course_id, voice_profile_id, hash, status,
           script_text, script_segments, chunk_keys, error_code, updated_at
         )
         values($1, $2, $3, null, 'pending', $4, $5::jsonb, '[]'::jsonb, null, $6)
         on conflict (course_id, node_id) do update
         set voice_profile_id = excluded.voice_profile_id,
             hash = null,
             status = 'pending',
             script_text = excluded.script_text,
             script_segments = excluded.script_segments,
             chunk_keys = '[]'::jsonb,
             error_code = null,
             updated_at = excluded.updated_at`,
        [
          params.nodeId,
          params.id,
          profile.id,
          prep.script.text,
          JSON.stringify(prep.script.segments),
          at,
        ],
      );
      await client.query(
        `insert into public.jobs(id, kind, course_id, status, progress, checkpoint)
         values($1, 'content', $2, 'queued', 0, $3::jsonb)`,
        [
          jobId,
          params.id,
          JSON.stringify({
            task: 'audio_gen',
            nodeId: params.nodeId,
            voiceProfileId: profile.id,
            hash,
            cached: hasCachedObject,
          }),
        ],
      );
    });

    const task =
      hasCachedObject && existingBlob !== null
        ? bindCachedAudio({
            pool,
            userId,
            courseId: params.id,
            nodeId: params.nodeId,
            jobId,
            profile,
            script: prep.script,
            blob: existingBlob,
            now,
          }).then(async (bound) => {
            if (!bound) {
              await executeAudioJob({
                pool,
                objectStore,
                userId,
                courseId: params.id,
                nodeId: params.nodeId,
                jobId,
                profile,
                script: prep.script,
                hash,
                ...(deps.ttsClient === undefined ? {} : { ttsClient: deps.ttsClient }),
                now,
              });
            }
          })
        : executeAudioJob({
            pool,
            objectStore,
            userId,
            courseId: params.id,
            nodeId: params.nodeId,
            jobId,
            profile,
            script: prep.script,
            hash,
            ...(deps.ttsClient === undefined ? {} : { ttsClient: deps.ttsClient }),
            now,
          }).then(() => undefined);

    deps.trackTask?.(task);
    return reply.code(202).send({ jobId, ...(hasCachedObject ? { cached: true } : {}) });
  });
}
