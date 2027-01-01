/**
 * API-04 —— 课程删除、账号注销、共享音频引用计数 GC 与删除验证（§7.1、§8.2、D6 裁决）。
 *
 * - DELETE /api/v1/courses/:id：立即写入 api.course_deletions 软删墓碑并取消在途任务，
 *   配合 RESTRICTIVE RLS 与 signed-url/sse 守卫在删除瞬间撤销全部访问，返回 204；
 *   随后异步清理所属对象存储与数据库行，并在 24h 内完成硬删；
 * - 共享音频保护（D6）：gcAudioBlobIfUnreferenced 以 per-hash advisory lock 检查
 *   api.node_audio_assets + public.audio_assets 剩余引用，仅归零时才删物理对象与 api.audio_blobs；
 * - GET /api/v1/courses/:id/deletion-verify：返回实时资产残留计数与保留共享音频数；
 * - DELETE /api/v1/account：软删用户并联动软删所有课程（常规路由即刻 401），异步全量清理；
 * - GET /api/v1/account/deletion-verify：仅 allowDeletedUser 放行，返回全账号资产残留计数。
 */
import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';

import { requestUser } from '../auth.js';
import { withUserContext } from '../db.js';
import { ApiError } from '../errors.js';
import { parseInput } from '../http.js';
import type { ObjectStore } from '../storage.js';

export const HARD_DELETE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_DELETION_SWEEP_INTERVAL_MS = 15 * 60 * 1000;

const ParamsCourse = z.object({ id: z.string().min(1) });
const NOT_FOUND = (): ApiError => new ApiError(404, 'NOT_FOUND', '资源不存在', false);

export interface DeleteRouteDeps {
  pool: Pool;
  objectStore: ObjectStore;
  now: () => Date;
  autoPurgeOnDelete?: boolean;
  trackTask?: (task: Promise<void>) => void;
}

export interface AudioKeyEntry {
  hash: string;
  storageKey: string;
}

export interface CourseAssetsSnapshot {
  candidateAudioHashes: string[];
  /** 遗留 public.audio_assets 中的 audio/ 真实键（含非默认命名），与 hash 分离持久化以免重试丢失 */
  candidateAudioKeys: AudioKeyEntry[];
  scopedObjectKeys: string[];
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter((v) => v !== ''))].sort();
}

function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === 'string' && v !== '');
}

function parseAudioKeyEntries(raw: unknown): AudioKeyEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: AudioKeyEntry[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Partial<AudioKeyEntry>;
    if (
      typeof rec.hash === 'string' &&
      rec.hash !== '' &&
      typeof rec.storageKey === 'string' &&
      rec.storageKey !== ''
    ) {
      out.push({ hash: rec.hash, storageKey: rec.storageKey });
    }
  }
  return out;
}

function mergeAudioKeyEntries(
  ...groups: readonly (readonly AudioKeyEntry[])[]
): AudioKeyEntry[] {
  const seen = new Set<string>();
  const out: AudioKeyEntry[] = [];
  for (const group of groups) {
    for (const entry of group) {
      const k = `${entry.hash}\0${entry.storageKey}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ hash: entry.hash, storageKey: entry.storageKey });
    }
  }
  return out.sort((a, b) =>
    a.hash === b.hash ? a.storageKey.localeCompare(b.storageKey) : a.hash.localeCompare(b.hash),
  );
}

function groupAudioKeysByHash(entries: readonly AudioKeyEntry[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const entry of entries) {
    const list = map.get(entry.hash) ?? [];
    if (!list.includes(entry.storageKey)) list.push(entry.storageKey);
    map.set(entry.hash, list);
  }
  return map;
}

function safeErrorCode(error: unknown): string {
  if (error instanceof Error && /^[A-Z0-9_]{3,64}$/.test(error.message)) {
    return error.message;
  }
  return 'DELETE_CLEANUP_FAILED';
}

async function collectCourseAssets(
  client: Pool | PoolClient,
  objectStore: ObjectStore,
  courseId: string,
): Promise<CourseAssetsSnapshot> {
  // 兼容传入单连接 PoolClient：顺序执行 SQL，避免 pg@9 并发查询弃用警告
  const docKeysRes = await client.query<{ storage_key: string }>(
    'select storage_key from public.documents where course_id = $1',
    [courseId],
  );
  const svgKeysRes = await client.query<{ svg_key: string | null }>(
    `select dg.svg_key from public.diagrams dg
     join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id
     where n.course_id = $1 and dg.svg_key is not null`,
    [courseId],
  );
  const nodeHashesRes = await client.query<{ hash: string }>(
    `select distinct hash from api.node_audio_assets
     where course_id = $1 and hash is not null`,
    [courseId],
  );
  const legacyAudioRes = await client.query<{ hash: string; storage_key: string }>(
    `select a.hash, a.storage_key from public.audio_assets a
     join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
     where n.course_id = $1`,
    [courseId],
  );
  const listedKeys = await objectStore.list(`${courseId}/`);

  const candidateAudioHashes = uniqueStrings([
    ...nodeHashesRes.rows.map((r) => r.hash),
    ...legacyAudioRes.rows.map((r) => r.hash),
  ]);
  // 持久化 public.audio_assets 中的所有 audio/ 真实键（包括非默认路径），不放入 scopedObjectKeys 以防误删共享引用
  const candidateAudioKeys = mergeAudioKeyEntries(
    legacyAudioRes.rows
      .filter((r) => r.storage_key.startsWith('audio/'))
      .map((r) => ({ hash: r.hash, storageKey: r.storage_key })),
  );
  // 仅收集课程私有前缀或非全局 audio/ 下的 legacy key；共享 audio/ 键交由 GC 按引用计数清理
  const scopedObjectKeys = uniqueStrings([
    ...listedKeys,
    ...docKeysRes.rows.map((r) => r.storage_key),
    ...svgKeysRes.rows.map((r) => r.svg_key ?? ''),
    ...legacyAudioRes.rows
      .map((r) => r.storage_key)
      .filter((key) => !key.startsWith('audio/')),
  ]);
  return { candidateAudioHashes, candidateAudioKeys, scopedObjectKeys };
}

/**
 * D6 引用计数 GC：仅当 `api.node_audio_assets` 与 `public.audio_assets` 均无任何引用时，
 * 才删除对象存储 `audio/<hash>.mp3`（及遗留路径）与 `api.audio_blobs` 行。
 * 即使无 `api.audio_blobs` 行（遗留仅写入 `public.audio_assets` 的情况），也会清理对应物理对象。
 * 对象删除失败时抛出并回滚事务，保留 blob 行待下次重试清理。
 */
export async function gcAudioBlobIfUnreferenced(
  pool: Pool,
  objectStore: ObjectStore,
  hash: string,
  extraStorageKeys: readonly string[] = [],
): Promise<'deleted' | 'preserved' | 'missing'> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`audio_gc:${hash}`]);
    const refRes = await client.query<{ refs: string }>(
      `select (
         (select count(*) from api.node_audio_assets where hash = $1)
         + (select count(*) from public.audio_assets where hash = $1)
       )::text as refs`,
      [hash],
    );
    const refs = Number(refRes.rows[0]?.refs ?? 0);
    if (refs > 0) {
      await client.query('COMMIT');
      return 'preserved';
    }
    const blobRes = await client.query<{ storage_key: string }>(
      'select storage_key from api.audio_blobs where hash = $1',
      [hash],
    );
    const blobKey = blobRes.rows[0]?.storage_key;
    const keysToDelete = uniqueStrings([
      blobKey ?? `audio/${hash}.mp3`,
      ...extraStorageKeys,
    ]);
    let deletedAny = false;
    for (const key of keysToDelete) {
      if (blobKey !== undefined || (await objectStore.get(key)) !== null) {
        await objectStore.delete(key);
        deletedAny = true;
      }
    }
    if (blobKey !== undefined) {
      await client.query('delete from api.audio_blobs where hash = $1', [hash]);
    }
    await client.query('COMMIT');
    return deletedAny || blobKey !== undefined ? 'deleted' : 'missing';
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

/**
 * 物理清除已软删的课程：删对象存储私有前缀 → 级联硬删 DB 行 → 对候选音频 hash 做引用计数 GC。
 * 必须已存在 `api.course_deletions` 墓碑才会执行，防止误删活跃课程。
 */
export async function purgeCourse(
  pool: Pool,
  objectStore: ObjectStore,
  courseId: string,
  now: () => Date = () => new Date(),
): Promise<{ status: 'purged' | 'skipped' | 'failed'; errorCode?: string }> {
  const tombstone = await pool.query<{
    status: string;
    candidate_audio_hashes: unknown;
    candidate_audio_keys: unknown;
    scoped_object_keys: unknown;
  }>(
    `select status, candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
     from api.course_deletions where course_id = $1`,
    [courseId],
  );
  const row = tombstone.rows[0];
  if (row === undefined) return { status: 'skipped' };

  try {
    // 补充可能在中途写入的新对象或新音频引用（含非默认 legacy audio/ 真实键，必须在硬删 courses 前落库）
    const liveAssets = await collectCourseAssets(pool, objectStore, courseId);
    const candidateHashes = uniqueStrings([
      ...parseStringArray(row.candidate_audio_hashes),
      ...liveAssets.candidateAudioHashes,
    ]);
    const candidateKeys = mergeAudioKeyEntries(
      parseAudioKeyEntries(row.candidate_audio_keys),
      liveAssets.candidateAudioKeys,
    );
    const scopedKeys = uniqueStrings([
      ...parseStringArray(row.scoped_object_keys),
      ...liveAssets.scopedObjectKeys,
    ]);

    await pool.query(
      `update api.course_deletions
       set candidate_audio_hashes = $2::jsonb,
           candidate_audio_keys = $3::jsonb,
           scoped_object_keys = $4::jsonb
       where course_id = $1`,
      [
        courseId,
        JSON.stringify(candidateHashes),
        JSON.stringify(candidateKeys),
        JSON.stringify(scopedKeys),
      ],
    );

    if (scopedKeys.length > 0) {
      await objectStore.deleteMany(scopedKeys);
    }

    const legacyAudioKeysByHash = groupAudioKeysByHash(candidateKeys);

    // 硬删课程：ON DELETE CASCADE 自动清除全部子表及 api.node_audio_assets 引用
    await pool.query('delete from public.courses where id = $1', [courseId]);

    for (const hash of candidateHashes) {
      await gcAudioBlobIfUnreferenced(
        pool,
        objectStore,
        hash,
        legacyAudioKeysByHash.get(hash) ?? [],
      );
    }

    await pool.query(
      `update api.course_deletions
       set status = 'purged', purged_at = $2, error_code = null
       where course_id = $1`,
      [courseId, now()],
    );
    return { status: 'purged' };
  } catch (error) {
    const errorCode = safeErrorCode(error);
    try {
      await pool.query(
        `update api.course_deletions set status = 'failed', error_code = $2 where course_id = $1`,
        [courseId, errorCode],
      );
    } catch {
      // 忽略收尾写入失败
    }
    return { status: 'failed', errorCode };
  }
}

/** 物理清除已软删的账号及其全部课程（保留其他账号仍引用的共享音频）。 */
export async function purgeUser(
  pool: Pool,
  objectStore: ObjectStore,
  userId: string,
  now: () => Date = () => new Date(),
): Promise<{ status: 'purged' | 'skipped' | 'failed'; errorCode?: string }> {
  const tombstone = await pool.query<{
    status: string;
    candidate_audio_hashes: unknown;
    candidate_audio_keys: unknown;
    scoped_object_keys: unknown;
  }>(
    `select status, candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
     from api.user_deletions where user_id = $1`,
    [userId],
  );
  const row = tombstone.rows[0];
  if (row === undefined) return { status: 'skipped' };

  try {
    const coursesRes = await pool.query<{ course_id: string }>(
      `select id as course_id from public.courses where user_id = $1
       union
       select course_id from api.course_deletions where user_id = $1`,
      [userId],
    );
    const candidateHashes = new Set<string>(parseStringArray(row.candidate_audio_hashes));
    let candidateKeys = parseAudioKeyEntries(row.candidate_audio_keys);
    const scopedKeys = new Set<string>(parseStringArray(row.scoped_object_keys));

    for (const c of coursesRes.rows) {
      const cd = await pool.query<{
        candidate_audio_hashes: unknown;
        candidate_audio_keys: unknown;
        scoped_object_keys: unknown;
      }>(
        'select candidate_audio_hashes, candidate_audio_keys, scoped_object_keys from api.course_deletions where course_id = $1',
        [c.course_id],
      );
      if (cd.rows[0] !== undefined) {
        for (const h of parseStringArray(cd.rows[0].candidate_audio_hashes)) candidateHashes.add(h);
        candidateKeys = mergeAudioKeyEntries(
          candidateKeys,
          parseAudioKeyEntries(cd.rows[0].candidate_audio_keys),
        );
        for (const k of parseStringArray(cd.rows[0].scoped_object_keys)) scopedKeys.add(k);
      }
      const res = await purgeCourse(pool, objectStore, c.course_id, now);
      if (res.status === 'failed') {
        throw new Error(res.errorCode ?? 'COURSE_PURGE_FAILED');
      }
    }

    await pool.query(
      `update api.user_deletions
       set candidate_audio_hashes = $2::jsonb,
           candidate_audio_keys = $3::jsonb,
           scoped_object_keys = $4::jsonb
       where user_id = $1`,
      [
        userId,
        JSON.stringify([...candidateHashes].sort()),
        JSON.stringify(candidateKeys),
        JSON.stringify([...scopedKeys].sort()),
      ],
    );

    // 删用户（级联清除 api.monthly_usage / plans / user_node_state / learning_events / user_study_state）
    await pool.query('delete from public.users where id = $1', [userId]);

    const keysByHash = groupAudioKeysByHash(candidateKeys);
    for (const hash of [...candidateHashes].sort()) {
      await gcAudioBlobIfUnreferenced(pool, objectStore, hash, keysByHash.get(hash) ?? []);
    }

    await pool.query(
      `update api.user_deletions
       set status = 'purged', purged_at = $2, error_code = null
       where user_id = $1`,
      [userId, now()],
    );
    return { status: 'purged' };
  } catch (error) {
    const errorCode = safeErrorCode(error);
    try {
      await pool.query(
        `update api.user_deletions set status = 'failed', error_code = $2 where user_id = $1`,
        [userId, errorCode],
      );
    } catch {
      // 忽略收尾写入失败
    }
    return { status: 'failed', errorCode };
  }
}

/** 扫描并清理所有到期或先前失败的软删墓碑（24h 物理硬删兜底）。 */
export async function purgeDueDeletions(
  pool: Pool,
  objectStore: ObjectStore,
  now: () => Date = () => new Date(),
  options: { includePending?: boolean } = {},
): Promise<{ coursesPurged: number; usersPurged: number; failed: number }> {
  const cutoff = now();
  const includePending = options.includePending === true;
  let coursesPurged = 0;
  let usersPurged = 0;
  let failed = 0;

  const userRows = await pool.query<{ user_id: string }>(
    includePending
      ? `select user_id from api.user_deletions where status in ('pending', 'failed') order by requested_at asc`
      : `select user_id from api.user_deletions where (status = 'pending' and purge_after <= $1) or status = 'failed' order by requested_at asc`,
    includePending ? [] : [cutoff],
  );
  for (const row of userRows.rows) {
    const res = await purgeUser(pool, objectStore, row.user_id, now);
    if (res.status === 'purged') usersPurged += 1;
    else if (res.status === 'failed') failed += 1;
  }

  const courseRows = await pool.query<{ course_id: string }>(
    includePending
      ? `select course_id from api.course_deletions where status in ('pending', 'failed') order by requested_at asc`
      : `select course_id from api.course_deletions where (status = 'pending' and purge_after <= $1) or status = 'failed' order by requested_at asc`,
    includePending ? [] : [cutoff],
  );
  for (const row of courseRows.rows) {
    const res = await purgeCourse(pool, objectStore, row.course_id, now);
    if (res.status === 'purged') coursesPurged += 1;
    else if (res.status === 'failed') failed += 1;
  }

  return { coursesPurged, usersPurged, failed };
}

/**
 * 生产调度入口：定期调用 purgeDueDeletions 处理到期（24h）及 failed 重试墓碑。
 * 带并发防重入锁与 timer.unref()，调用返回函数可在服务关闭时干净停止。
 */
export function startDeletionSweepScheduler(
  pool: Pool,
  objectStore: ObjectStore,
  now: () => Date = () => new Date(),
  intervalMs: number = DEFAULT_DELETION_SWEEP_INTERVAL_MS,
  onError?: (error: unknown) => void,
): () => Promise<void> {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    return async () => undefined;
  }
  let inFlight: Promise<void> | null = null;
  let stopped = false;
  const tick = (): void => {
    if (inFlight !== null || stopped) return;
    inFlight = purgeDueDeletions(pool, objectStore, now)
      .then(() => undefined)
      .catch((error: unknown) => {
        onError?.(error);
      })
      .finally(() => {
        inFlight = null;
      });
  };
  const timer = setInterval(tick, Math.max(10, Math.floor(intervalMs)));
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    if (inFlight !== null) {
      await inFlight;
    }
  };
}

async function countCourseResiduals(
  pool: Pool,
  objectStore: ObjectStore,
  courseId: string,
  candidateHashes: readonly string[],
  candidateAudioKeys: readonly AudioKeyEntry[],
  scopedKeys: readonly string[],
): Promise<{ residuals: Record<string, number>; sharedAudioPreserved: number }> {
  const countOne = async (sql: string, params: readonly unknown[]): Promise<number> => {
    const res = await pool.query<{ n: string }>(sql, params as unknown[]);
    return Number(res.rows[0]?.n ?? 0);
  };

  const [
    courses,
    documents,
    docPages,
    nodes,
    edges,
    lectures,
    diagrams,
    nodeAudioRefs,
    legacyAudioRefs,
    quizItems,
    plans,
    userNodeState,
    learningEvents,
    jobs,
    jobEvents,
    diagramJudgments,
    courseGraphs,
    userStudyState,
    quizPayloads,
    documentMeta,
    planFeedback,
  ] = await Promise.all([
    countOne('select count(*)::text as n from public.courses where id = $1', [courseId]),
    countOne('select count(*)::text as n from public.documents where course_id = $1', [courseId]),
    countOne(
      'select count(*)::text as n from public.doc_pages p join public.documents d on d.id = p.doc_id where d.course_id = $1',
      [courseId],
    ),
    countOne('select count(*)::text as n from public.nodes where course_id = $1', [courseId]),
    countOne('select count(*)::text as n from public.edges where course_id = $1', [courseId]),
    countOne(
      'select count(*)::text as n from public.lectures l join public.nodes n on n.course_id = l.course_id and n.id = l.node_id where n.course_id = $1',
      [courseId],
    ),
    countOne(
      'select count(*)::text as n from public.diagrams dg join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id where n.course_id = $1',
      [courseId],
    ),
    countOne('select count(*)::text as n from api.node_audio_assets where course_id = $1', [courseId]),
    countOne(
      'select count(*)::text as n from public.audio_assets a join public.nodes n on n.course_id = a.course_id and n.id = a.node_id where n.course_id = $1',
      [courseId],
    ),
    countOne('select count(*)::text as n from public.quiz_items where course_id = $1', [courseId]),
    countOne('select count(*)::text as n from public.plans where course_id = $1', [courseId]),
    countOne(
      'select count(*)::text as n from public.user_node_state s join public.nodes n on n.course_id = s.course_id and n.id = s.node_id where n.course_id = $1',
      [courseId],
    ),
    countOne(
      'select count(*)::text as n from public.learning_events e join public.nodes n on n.course_id = e.course_id and n.id = e.node_id where n.course_id = $1',
      [courseId],
    ),
    countOne('select count(*)::text as n from public.jobs where course_id = $1', [courseId]),
    countOne(
      'select count(*)::text as n from public.job_events e join public.jobs j on j.id = e.job_id where j.course_id = $1',
      [courseId],
    ),
    countOne('select count(*)::text as n from public.diagram_judgments where course_id = $1', [courseId]),
    countOne('select count(*)::text as n from api.course_graphs where course_id = $1', [courseId]),
    countOne('select count(*)::text as n from api.user_study_state where course_id = $1', [courseId]),
    countOne(
      'select count(*)::text as n from api.quiz_payloads p join public.quiz_items q on q.id = p.id where q.course_id = $1',
      [courseId],
    ),
    countOne(
      'select count(*)::text as n from api.document_meta m join public.documents d on d.id = m.doc_id where d.course_id = $1',
      [courseId],
    ),
    countOne('select count(*)::text as n from api.plan_feedback where course_id = $1', [courseId]),
  ]);

  let unreferencedAudioBlobs = 0;
  let sharedAudioPreserved = 0;
  let unreferencedAudioObjects = 0;
  const keysByHash = groupAudioKeysByHash(candidateAudioKeys);
  for (const hash of candidateHashes) {
    const refs = await countOne(
      `select (
         (select count(*) from api.node_audio_assets where hash = $1)
         + (select count(*) from public.audio_assets where hash = $1)
       )::text as n`,
      [hash],
    );
    const blobExists = await countOne(
      'select count(*)::text as n from api.audio_blobs where hash = $1',
      [hash],
    );
    if (refs > 0) {
      sharedAudioPreserved += 1;
    } else {
      if (blobExists > 0) unreferencedAudioBlobs += 1;
      const keysToProbe = uniqueStrings([`audio/${hash}.mp3`, ...(keysByHash.get(hash) ?? [])]);
      for (const key of keysToProbe) {
        if ((await objectStore.get(key)) !== null) unreferencedAudioObjects += 1;
      }
    }
  }

  const remainingPrefix = await objectStore.list(`${courseId}/`);
  const existingScoped = new Set<string>(remainingPrefix);
  for (const key of scopedKeys) {
    if (existingScoped.has(key)) continue;
    if ((await objectStore.get(key)) !== null) existingScoped.add(key);
  }

  return {
    residuals: {
      courses,
      documents,
      docPages,
      nodes,
      edges,
      lectures,
      diagrams,
      audioRefs: nodeAudioRefs + legacyAudioRefs,
      unreferencedAudioBlobs,
      quizItems,
      plans,
      userNodeState,
      learningEvents,
      jobs,
      jobEvents,
      diagramJudgments,
      courseGraphs,
      userStudyState,
      quizPayloads,
      documentMeta,
      planFeedback,
      objects: existingScoped.size + unreferencedAudioObjects,
    },
    sharedAudioPreserved,
  };
}

export function registerDeleteRoutes(app: FastifyInstance, deps: DeleteRouteDeps): void {
  const { pool, objectStore, now } = deps;
  const autoPurge = deps.autoPurgeOnDelete !== false;

  const schedule = (fn: () => Promise<void>): void => {
    const task = new Promise<void>((resolve) => {
      setImmediate(() => {
        void fn()
          .catch(() => {
            // 错误已落 tombstones.error_code
          })
          .finally(resolve);
      });
    });
    deps.trackTask?.(task);
  };

  app.delete('/api/v1/courses/:id', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsCourse, request.params);
    const courseId = params.id;
    const requestedAt = now();
    const purgeAfter = new Date(requestedAt.getTime() + HARD_DELETE_WINDOW_MS);

    await withUserContext(pool, userId, async (client) => {
      const owned = await client.query<{ id: string }>(
        'select id from public.courses where id = $1 and user_id = $2 for update',
        [courseId, userId],
      );
      if (owned.rowCount === 0) throw NOT_FOUND();

      const assets = await collectCourseAssets(client, objectStore, courseId);
      await client.query(
        `update public.jobs set status = 'cancelled'
         where course_id = $1 and status not in ('done', 'failed', 'cancelled')`,
        [courseId],
      );
      await client.query(
        `insert into api.course_deletions(
           course_id, user_id, requested_at, purge_after, status,
           candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
         )
         values($1, $2, $3, $4, 'pending', $5::jsonb, $6::jsonb, $7::jsonb)`,
        [
          courseId,
          userId,
          requestedAt,
          purgeAfter,
          JSON.stringify(assets.candidateAudioHashes),
          JSON.stringify(assets.candidateAudioKeys),
          JSON.stringify(assets.scopedObjectKeys),
        ],
      );
    });

    if (autoPurge) {
      schedule(async () => {
        await purgeCourse(pool, objectStore, courseId, now);
      });
    }
    return reply.code(204).send();
  });

  app.get('/api/v1/courses/:id/deletion-verify', async (request, reply) => {
    const userId = requestUser(request);
    const params = parseInput(ParamsCourse, request.params);
    const courseId = params.id;

    const meta = await pool.query<{
      status: 'pending' | 'purged' | 'failed';
      requested_at: Date;
      purge_after: Date;
      purged_at: Date | null;
      candidate_audio_hashes: unknown;
      candidate_audio_keys: unknown;
      scoped_object_keys: unknown;
    }>(
      `select status, requested_at, purge_after, purged_at,
              candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
       from api.course_deletions
       where course_id = $1 and user_id = $2`,
      [courseId, userId],
    );
    const tombstone = meta.rows[0];
    if (tombstone === undefined) {
      const active = await pool.query(
        'select id from public.courses where id = $1 and user_id = $2',
        [courseId, userId],
      );
      if (active.rowCount === 0) throw NOT_FOUND();
      const assets = await collectCourseAssets(pool, objectStore, courseId);
      const counts = await countCourseResiduals(
        pool,
        objectStore,
        courseId,
        assets.candidateAudioHashes,
        assets.candidateAudioKeys,
        assets.scopedObjectKeys,
      );
      return reply.send({
        courseId,
        status: 'active',
        allClear: false,
        residuals: counts.residuals,
        sharedAudioPreserved: counts.sharedAudioPreserved,
      });
    }

    const candidateHashes = parseStringArray(tombstone.candidate_audio_hashes);
    const candidateAudioKeys = parseAudioKeyEntries(tombstone.candidate_audio_keys);
    const scopedKeys = parseStringArray(tombstone.scoped_object_keys);
    const counts = await countCourseResiduals(
      pool,
      objectStore,
      courseId,
      candidateHashes,
      candidateAudioKeys,
      scopedKeys,
    );
    const allClear =
      tombstone.status === 'purged' &&
      Object.values(counts.residuals).every((count) => count === 0);

    return reply.send({
      courseId,
      status: tombstone.status,
      requestedAt: new Date(tombstone.requested_at).toISOString(),
      purgeAfter: new Date(tombstone.purge_after).toISOString(),
      ...(tombstone.purged_at === null
        ? {}
        : { purgedAt: new Date(tombstone.purged_at).toISOString() }),
      allClear,
      residuals: counts.residuals,
      sharedAudioPreserved: counts.sharedAudioPreserved,
    });
  });

  app.delete('/api/v1/account', async (request, reply) => {
    const userId = requestUser(request);
    const requestedAt = now();
    const purgeAfter = new Date(requestedAt.getTime() + HARD_DELETE_WINDOW_MS);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const userRes = await client.query<{ id: string }>(
        'select id from public.users where id = $1 for update',
        [userId],
      );
      if (userRes.rowCount === 0) throw NOT_FOUND();

      const coursesRes = await client.query<{ id: string }>(
        'select id from public.courses where user_id = $1',
        [userId],
      );
      const userHashes = new Set<string>();
      let userAudioKeys: AudioKeyEntry[] = [];
      const userKeys = new Set<string>();
      for (const c of coursesRes.rows) {
        const assets = await collectCourseAssets(client, objectStore, c.id);
        for (const h of assets.candidateAudioHashes) userHashes.add(h);
        userAudioKeys = mergeAudioKeyEntries(userAudioKeys, assets.candidateAudioKeys);
        for (const k of assets.scopedObjectKeys) userKeys.add(k);
        await client.query(
          `update public.jobs set status = 'cancelled'
           where course_id = $1 and status not in ('done', 'failed', 'cancelled')`,
          [c.id],
        );
        await client.query(
          `insert into api.course_deletions(
             course_id, user_id, requested_at, purge_after, status,
             candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
           )
           values($1, $2, $3, $4, 'pending', $5::jsonb, $6::jsonb, $7::jsonb)
           on conflict (course_id) do nothing`,
          [
            c.id,
            userId,
            requestedAt,
            purgeAfter,
            JSON.stringify(assets.candidateAudioHashes),
            JSON.stringify(assets.candidateAudioKeys),
            JSON.stringify(assets.scopedObjectKeys),
          ],
        );
      }

      await client.query('update public.users set deleted_at = $2 where id = $1', [
        userId,
        requestedAt,
      ]);
      await client.query(
        `insert into api.user_deletions(
           user_id, requested_at, purge_after, status,
           candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
         )
         values($1, $2, $3, 'pending', $4::jsonb, $5::jsonb, $6::jsonb)
         on conflict (user_id) do nothing`,
        [
          userId,
          requestedAt,
          purgeAfter,
          JSON.stringify([...userHashes].sort()),
          JSON.stringify(userAudioKeys),
          JSON.stringify([...userKeys].sort()),
        ],
      );
      await client.query('COMMIT');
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

    if (autoPurge) {
      schedule(async () => {
        await purgeUser(pool, objectStore, userId, now);
      });
    }
    return reply.code(204).send();
  });

  app.get(
    '/api/v1/account/deletion-verify',
    { config: { allowDeletedUser: true } },
    async (request, reply) => {
      const userId = requestUser(request);
      const countOne = async (sql: string, params: readonly unknown[]): Promise<number> => {
        const res = await pool.query<{ n: string }>(sql, params as unknown[]);
        return Number(res.rows[0]?.n ?? 0);
      };

      const tombstoneRes = await pool.query<{
        status: 'pending' | 'purged' | 'failed';
        requested_at: Date;
        purge_after: Date;
        purged_at: Date | null;
        candidate_audio_hashes: unknown;
        candidate_audio_keys: unknown;
        scoped_object_keys: unknown;
      }>(
        `select status, requested_at, purge_after, purged_at,
                candidate_audio_hashes, candidate_audio_keys, scoped_object_keys
         from api.user_deletions where user_id = $1`,
        [userId],
      );
      const tombstone = tombstoneRes.rows[0];
      if (tombstone === undefined) {
        const exists = await countOne('select count(*)::text as n from public.users where id = $1', [
          userId,
        ]);
        if (exists === 0) throw NOT_FOUND();
      }

      const [users, courses, plans, userNodeState, learningEvents, userStudyState, monthlyUsage, planFeedback] =
        await Promise.all([
          countOne('select count(*)::text as n from public.users where id = $1', [userId]),
          countOne('select count(*)::text as n from public.courses where user_id = $1', [userId]),
          countOne('select count(*)::text as n from public.plans where user_id = $1', [userId]),
          countOne('select count(*)::text as n from public.user_node_state where user_id = $1', [
            userId,
          ]),
          countOne('select count(*)::text as n from public.learning_events where user_id = $1', [
            userId,
          ]),
          countOne('select count(*)::text as n from api.user_study_state where user_id = $1', [
            userId,
          ]),
          countOne('select count(*)::text as n from api.monthly_usage where user_id = $1', [
            userId,
          ]),
          countOne('select count(*)::text as n from api.plan_feedback where user_id = $1', [
            userId,
          ]),
        ]);

      const candidateHashes = tombstone ? parseStringArray(tombstone.candidate_audio_hashes) : [];
      const candidateAudioKeys = tombstone ? parseAudioKeyEntries(tombstone.candidate_audio_keys) : [];
      const scopedKeys = tombstone ? parseStringArray(tombstone.scoped_object_keys) : [];
      const keysByHash = groupAudioKeysByHash(candidateAudioKeys);
      let unreferencedAudioBlobs = 0;
      let sharedAudioPreserved = 0;
      let unreferencedAudioObjects = 0;
      for (const hash of candidateHashes) {
        const refs = await countOne(
          `select (
             (select count(*) from api.node_audio_assets where hash = $1)
             + (select count(*) from public.audio_assets where hash = $1)
           )::text as n`,
          [hash],
        );
        const blobExists = await countOne(
          'select count(*)::text as n from api.audio_blobs where hash = $1',
          [hash],
        );
        if (refs > 0) {
          sharedAudioPreserved += 1;
        } else {
          if (blobExists > 0) unreferencedAudioBlobs += 1;
          const keysToProbe = uniqueStrings([`audio/${hash}.mp3`, ...(keysByHash.get(hash) ?? [])]);
          for (const key of keysToProbe) {
            if ((await objectStore.get(key)) !== null) unreferencedAudioObjects += 1;
          }
        }
      }
      let remainingScopedObjects = 0;
      for (const key of scopedKeys) {
        if ((await objectStore.get(key)) !== null) remainingScopedObjects += 1;
      }

      const residuals = {
        users,
        courses,
        plans,
        userNodeState,
        learningEvents,
        userStudyState,
        monthlyUsage,
        planFeedback,
        unreferencedAudioBlobs,
        objects: remainingScopedObjects + unreferencedAudioObjects,
      };
      const status = tombstone?.status ?? 'active';
      const allClear =
        status === 'purged' && Object.values(residuals).every((count) => count === 0);

      return reply.send({
        userId,
        status,
        ...(tombstone === undefined
          ? {}
          : {
              requestedAt: new Date(tombstone.requested_at).toISOString(),
              purgeAfter: new Date(tombstone.purge_after).toISOString(),
              ...(tombstone.purged_at === null
                ? {}
                : { purgedAt: new Date(tombstone.purged_at).toISOString() }),
            }),
        allClear,
        residuals,
        sharedAudioPreserved,
      });
    },
  );
}
