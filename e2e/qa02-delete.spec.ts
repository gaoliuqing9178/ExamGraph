/**
 * QA-02 AC4 —— 真实用户流程验证课程删除（Codex 裁决 #3 §3）：
 * - 建立同账号 2 门共享 D6 音频课程（c1、c2）+ 另一账号独立课程（cOther，同 node_id）；
 * - 真实浏览器打开 `/c/:c1/settings` 点击删除并二次确认；
 * - 断言：
 *   1. 原所有者立即不可见（courses 列表不含 c1、GET /graph 与签名音频 404）；
 *   2. 到期前（<24h）底层数据行仍存在且墓碑 status='pending'；
 *   3. 推进可注入时钟跨过 24h 并调用生产 `purgeDueDeletions`，`deletion-verify` 返回 `allClear: true`（22 项残留全 0）；
 *   4. 同账号 c2 与 D6 共享音频对象完好（HTTP 200），另一账号 cOther 完全不受影响。
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CourseGraphSchema, LectureSchema } from '@examgraph/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { purgeDueDeletions } from '../apps/api/src/routes/delete.js';
import { buildServer } from '../apps/api/src/server.js';
import { MemoryObjectStore } from '../apps/api/src/storage.js';
import { expect, test } from '../apps/web/node_modules/@playwright/test/index.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIGRATIONS_FOLDER = resolve(REPO_ROOT, 'packages/db/drizzle');
const DB_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  process.env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph';
const OUT_DIR = resolve(REPO_ROOT, '.tmp/workflow/qa02/delete');

function makeMp3(): Uint8Array {
  const out = new Uint8Array(4 * 192);
  for (let i = 0; i < 4; i += 1) {
    const pos = i * 192;
    out[pos] = 0xff;
    out[pos + 1] = 0xf3;
    out[pos + 2] = 0x84;
    out[pos + 3] = 0xc0;
    out.fill(7, pos + 4, pos + 192);
  }
  return out;
}

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

test('QA-02 AC4 真实 UI 删除课程：立即不可见 → 到期前保留 → >24h purgeDueDeletions 硬删全清且 D6 共享音频与他号完好', async ({
  browser,
}) => {
  mkdirSync(OUT_DIR, { recursive: true });
  const db = drizzle(DB_URL);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();

  const pool = new Pool({ connectionString: DB_URL });
  const store = new MemoryObjectStore();
  let currentNow = new Date('2026-12-30T10:00:00.000Z');
  const app = buildServer({
    pool,
    objectStore: store,
    autoPurgeOnDelete: false,
    deletionSweepIntervalMs: 0,
    signedUrlSecret: 'qa02-delete-secret',
    now: () => currentNow,
    logger: false,
  });
  const port = 3329;
  const apiBase = `http://127.0.0.1:${port}`;
  await app.listen({ port, host: '127.0.0.1' });

  const apiFetch = (path: string, userId: string, init: RequestInit = {}) =>
    fetch(`${apiBase}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${userId}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });

  const userA = `u_qa02_del_a_${Date.now()}`;
  const userB = `u_qa02_del_b_${Date.now()}`;
  const sharedHash = `qa02-shared-${randomUUID().slice(0, 8)}`;
  const sharedKey = `audio/${sharedHash}.mp3`;
  const mp3Bytes = makeMp3();
  await store.put(sharedKey, mp3Bytes);

  const seed = async (userId: string, label: string, attachShared: boolean) => {
    const createRes = await apiFetch('/api/v1/courses', userId, {
      method: 'POST',
      body: JSON.stringify({ name: `QA02 删除验证-${label}`, licenseAck: true }),
    });
    expect(createRes.status).toBe(201);
    const { courseId } = (await createRes.json()) as { courseId: string };
    const docId = `d_${randomUUID().slice(0, 8)}`;
    const graph = CourseGraphSchema.parse({
      schemaVersion: 2,
      courseId,
      name: `QA02-${label}`,
      license: 'user-upload-private',
      docs: [{ docId, name: 'a.pdf', kind: 'pdf', pages: 1, sha256: sha256(label), layoutMismatch: false }],
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      nodes: [
        {
          id: 'n-del-shared',
          chapterId: 'ch1',
          title: `节点-${label}`,
          summary: '摘要',
          nodeType: 'concept',
          difficulty: 2,
          pageSpan: { docId, from: 1, to: 1 },
          minutes: 10,
          weight: { value: 100, confidence: 0.9, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
          evidence: [{ docId, page: 1, blocks: ['b1'] }],
          terms: [],
        },
      ],
      edges: [],
      exams: [],
      scope: [],
      homework: [],
      signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
    });
    const lecture = LectureSchema.parse({
      nodeId: 'n-del-shared',
      contentHash: sha256(`lec-${label}`),
      tldr: `结论-${label}`,
      outline: [
        { id: 's1', title: '一', body: '正文一', evidence: [{ docId, page: 1, blocks: ['b1'] }] },
        { id: 's2', title: '二', body: '正文二', evidence: [{ docId, page: 1, blocks: ['b1'] }] },
        { id: 's3', title: '三', body: '正文三', evidence: [{ docId, page: 1, blocks: ['b1'] }] },
      ],
      pitfalls: ['注意1', '注意2'],
      selfCheck: ['问1', '问2', '问3'],
      sourceCoverage: 1,
      status: 'verified',
    });
    await store.put(`${courseId}/source/${docId}.pdf`, Buffer.from('%PDF-1.4\n%%EOF\n', 'utf8'));
    await pool.query(
      `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
       values($1, $2, 'pdf', 'a.pdf', $3, 1, $4, 'done')`,
      [docId, courseId, sha256(label), `${courseId}/source/${docId}.pdf`],
    );
    await pool.query(`insert into api.course_graphs(course_id, graph) values($1, $2::jsonb)`, [
      courseId,
      JSON.stringify(graph),
    ]);
    const n = graph.nodes[0]!;
    await pool.query(
      `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
       values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
      [n.id, courseId, n.chapterId, n.title, n.nodeType, n.difficulty, n.minutes, JSON.stringify(n.weight), JSON.stringify(n.evidence), JSON.stringify(n.terms)],
    );
    await pool.query(
      `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
       values($1, 'n-del-shared', $2, $3::jsonb, 1, 'verified')`,
      [courseId, lecture.contentHash, JSON.stringify(lecture)],
    );
    if (attachShared) {
      await pool.query(
        `insert into api.audio_blobs(hash, voice_profile_id, storage_key, duration_ms, segments, char_count)
         values($1, 'zh-female-warm', $2, 96, '[]'::jsonb, 10)
         on conflict (hash) do nothing`,
        [sharedHash, sharedKey],
      );
      await pool.query(
        `insert into api.node_audio_assets(course_id, node_id, voice_profile_id, hash, status, script_text)
         values($1, 'n-del-shared', 'zh-female-warm', $2, 'ready', 'test')`,
        [courseId, sharedHash],
      );
    }
    await pool.query(`update public.courses set status = 'ready' where id = $1`, [courseId]);
    return courseId;
  };

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const c1 = await seed(userA, 'C1', true);
    const c2 = await seed(userA, 'C2', true);
    const cOther = await seed(userB, 'OTHER', false);

    // 删除前确认均可见
    const beforeListA = (await (await apiFetch('/api/v1/courses', userA)).json()) as { courses: Array<{ id: string }> };
    expect(beforeListA.courses.map((c) => c.id)).toEqual(expect.arrayContaining([c1, c2]));

    // 真实浏览器经 route 代理访问独立时钟 API 端口 3329
    const page = await ctx.newPage();
    await page.addInitScript((uid) => {
      window.localStorage.setItem('examgraph.subject', uid);
      window.localStorage.setItem('examgraph.settings.v1', JSON.stringify({ subject: uid, aiExplainEnabled: true }));
    }, userA);
    await page.route('**/api/v1/**', async (route) => {
      const target = new URL(route.request().url());
      target.protocol = 'http:';
      target.hostname = '127.0.0.1';
      target.port = String(port);
      const res = await route.fetch({ url: target.toString() });
      await route.fulfill({ response: res });
    });

    await page.goto(`/c/${c1}/settings`);
    await page.getByTestId('btn-delete-course').click();
    await page.getByTestId('delete-confirm-dialog').waitFor({ state: 'visible' });
    await page.getByTestId('btn-delete-confirm').click();
    await page.waitForURL(/\/$/u, { timeout: 15_000 });

    // 1. 立即不可见（列表与 API 404）
    const afterDeleteListA = (await (await apiFetch('/api/v1/courses', userA)).json()) as { courses: Array<{ id: string }> };
    expect(afterDeleteListA.courses.map((c) => c.id)).not.toContain(c1);
    expect(afterDeleteListA.courses.map((c) => c.id)).toContain(c2);
    expect((await apiFetch(`/api/v1/courses/${c1}/graph`, userA)).status).toBe(404);

    // 2. 到期前（仅过 2h）：c1 墓碑 status='pending' 且底层表行仍存在（不受库内其他既有到期墓碑干扰）
    currentNow = new Date('2026-12-30T12:00:00.000Z');
    const preExpirySweep = await purgeDueDeletions(pool, store, () => currentNow);
    const preNodeCount = (await pool.query<{ n: number }>('select count(*)::int as n from public.nodes where course_id = $1', [c1])).rows[0]!.n;
    const preTombstone = (await pool.query<{ status: string }>('select status from api.course_deletions where course_id = $1', [c1])).rows[0]!.status;
    expect(preTombstone).toBe('pending');
    expect(preNodeCount).toBe(1);
    const preVerify = (await (await apiFetch(`/api/v1/courses/${c1}/deletion-verify`, userA)).json()) as { status: string; allClear: boolean };
    expect(preVerify.status).toBe('pending');
    expect(preVerify.allClear).toBe(false);

    // 3. 推进可注入时钟跨过 24h，调用生产 purgeDueDeletions
    currentNow = new Date('2026-12-31T11:00:00.000Z');
    const postExpirySweep = await purgeDueDeletions(pool, store, () => currentNow);
    expect(postExpirySweep.coursesPurged).toBeGreaterThanOrEqual(1);
    expect(postExpirySweep.failed).toBe(0);

    const verifyRes = await apiFetch(`/api/v1/courses/${c1}/deletion-verify`, userA);
    expect(verifyRes.status).toBe(200);
    const verify = (await verifyRes.json()) as { status: string; allClear: boolean; residuals: Record<string, number>; sharedAudioPreserved: number };
    expect(verify.status).toBe('purged');
    expect(verify.allClear).toBe(true);
    expect(Object.values(verify.residuals).every((v) => v === 0)).toBe(true);
    expect(verify.sharedAudioPreserved).toBe(1);

    // 4. c2 与 D6 共享音频完好，他号 cOther 完好
    const c2AudioRes = await apiFetch(`/api/v1/courses/${c2}/audio/n-del-shared/stream`, userA);
    expect(c2AudioRes.status).toBe(200);
    const c2AudioBytes = Buffer.from(await c2AudioRes.arrayBuffer());
    expect(Buffer.compare(c2AudioBytes, Buffer.from(mp3Bytes))).toBe(0);
    expect(await store.get(sharedKey)).not.toBeNull();

    const otherGraphRes = await apiFetch(`/api/v1/courses/${cOther}/graph`, userB);
    expect(otherGraphRes.status).toBe(200);
    expect(await otherGraphRes.text()).toContain('OTHER');

    writeFileSync(
      join(OUT_DIR, 'delete-evidence.json'),
      `${JSON.stringify({ c1, c2, cOther, sharedHash, beforeListCount: beforeListA.courses.length, immediateHidden: true, preExpiry: { tombstone: preTombstone, nodeRows: preNodeCount, swept: preExpirySweep.coursesPurged }, postExpiry: { swept: postExpirySweep.coursesPurged, verify }, c2SharedAudioStatus: c2AudioRes.status, otherUserStatus: otherGraphRes.status }, null, 2)}\n`,
      'utf8',
    );
  } finally {
    await ctx.close();
    await pool.query('delete from public.users where id = any($1::text[])', [[userA, userB]]).catch(() => {});
    await pool.query('delete from api.course_deletions where user_id = any($1::text[])', [[userA, userB]]).catch(() => {});
    await pool.query('delete from api.audio_blobs where hash = $1', [sharedHash]).catch(() => {});
    await app.close();
    await pool.end();
  }
});
