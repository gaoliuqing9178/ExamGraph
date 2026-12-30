/**
 * GATE-02 AC2 批量只读接口集成测试：
 * - GET /api/v1/courses/:id/lectures（RLS 隔离、按 nodeId 升序返回已就绪讲义与 generatedAtByNode）
 * - GET /api/v1/courses/:id/doc-pages?docId=...&pages=1,3（兼容既有单页 ?page=1，拒绝非法 pages）
 *
 * 默认 `pnpm test` 跳过；设置 `EXAMGRAPH_PG_TEST=1` 时连真实 Postgres 运行。
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { DocPage, Lecture } from '@examgraph/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildServer } from './server.js';
import { MemoryObjectStore } from './storage.js';

const PG_TEST = process.env['EXAMGRAPH_PG_TEST'] === '1';
const envUrl = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
  .match(/^DATABASE_URL=(.+)$/m)?.[1]
  ?.trim();
if (envUrl === undefined) throw new Error('expected DATABASE_URL in .env.example');
const DATABASE_URL: string = process.env['EXAMGRAPH_TEST_DATABASE_URL'] ?? envUrl;
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../packages/db/drizzle', import.meta.url));
const pool = new Pool({ connectionString: DATABASE_URL });

beforeAll(async () => {
  if (!PG_TEST) return;
  const db = drizzle(DATABASE_URL);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await db.$client.end();
});

afterAll(async () => {
  await pool.end();
});

function makeLecture(nodeId: string, docId: string, page: number): Lecture {
  return {
    nodeId,
    contentHash: 'a'.repeat(64),
    tldr: `${nodeId} 总结`,
    outline: [
      { id: 's1', title: '定义', body: '正文一。', evidence: [{ docId, page, blocks: ['b1'] }] },
      { id: 's2', title: '机制', body: '正文二。', evidence: [{ docId, page, blocks: ['b1'] }] },
      { id: 's3', title: '要点', body: '正文三。', evidence: [{ docId, page, blocks: ['b1'] }] },
    ],
    pitfalls: ['误区一', '误区二'],
    selfCheck: ['自检一', '自检二', '自检三'],
    sourceCoverage: 1,
    status: 'verified',
  };
}

function makePage(docId: string, page: number): DocPage {
  return {
    docId,
    page,
    kind: 'pptx',
    width: 720,
    height: 405,
    hasTextLayer: true,
    blocks: [{ id: 'b1', kind: 'text', role: 'body', order: 0, text: `第 ${page} 页内容` }],
  };
}

describe.skipIf(!PG_TEST)('GATE-02 AC2 批量只读讲义与原页接口', () => {
  const apps: FastifyInstance[] = [];
  const createdUsers: string[] = [];

  afterEach(async () => {
    while (apps.length > 0) await apps.pop()?.close();
    for (const userId of createdUsers.splice(0)) {
      await pool.query('delete from public.users where id = $1', [userId]);
    }
  });

  it('批量返回本课讲义与指定多页 doc-pages，兼容单页且严格 RLS 隔离', async () => {
    const owner = `u_g02b_${randomUUID().slice(0, 8)}`;
    const other = `u_g02b_o_${randomUUID().slice(0, 8)}`;
    const courseId = `c_g02b_${randomUUID().slice(0, 6)}`;
    const docId = `d_g02b_${randomUUID().slice(0, 6)}`;
    const n1 = `n1_${randomUUID().slice(0, 6)}`;
    const n2 = `n2_${randomUUID().slice(0, 6)}`;
    createdUsers.push(owner, other);

    await pool.query('insert into public.users(id, email) values($1, $2), ($3, $4)', [
      owner,
      `${owner}@test.local`,
      other,
      `${other}@test.local`,
    ]);
    await pool.query(
      "insert into public.courses(id, user_id, name, license, status) values($1, $2, 'batch-test', 'CC-BY-4.0', 'ready')",
      [courseId, owner],
    );
    await pool.query(
      `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
       values($1, $2, 'pptx', 's.pptx', $3, 3, $4, 'ok')`,
      [docId, courseId, 'b'.repeat(64), `${courseId}/${docId}.pptx`],
    );
    for (const p of [1, 2, 3]) {
      await pool.query('insert into public.doc_pages(doc_id, page, layout) values($1, $2, $3::jsonb)', [
        docId,
        p,
        JSON.stringify(makePage(docId, p)),
      ]);
    }
    for (const nodeId of [n1, n2]) {
      await pool.query(
        `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
         values($1, $2, 'ch1', $1, 'concept', 2, 15, '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)`,
        [nodeId, courseId],
      );
    }
    await pool.query(
      `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
       values($1, $2, $3, $4::jsonb, 1, 'verified'), ($1, $5, $3, $6::jsonb, 1, 'verified')`,
      [courseId, n1, 'a'.repeat(64), JSON.stringify(makeLecture(n1, docId, 1)), n2, JSON.stringify(makeLecture(n2, docId, 3))],
    );

    const app = buildServer({ pool, objectStore: new MemoryObjectStore(), signedUrlSecret: 'test-secret', logger: false });
    apps.push(app);
    await app.ready();

    // 1) 批量讲义（本人 200；跨账号 404）
    const lecRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/lectures`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(lecRes.statusCode).toBe(200);
    const lecBody = lecRes.json<{ lectures: Lecture[]; generatedAtByNode: Record<string, string> }>();
    expect(lecBody.lectures.map((item) => item.nodeId).sort()).toEqual([n1, n2].sort());
    expect(lecBody.generatedAtByNode[n1]).toBeTruthy();

    const otherLec = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/lectures`,
      headers: { authorization: `Bearer ${other}` },
    });
    expect(otherLec.statusCode).toBe(404);

    // 2) 批量多页 doc-pages（本人 200；去重升序；跨账号空列表 404；非法参数 400）
    const pagesRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=${encodeURIComponent(docId)}&pages=3,1,3`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(pagesRes.statusCode).toBe(200);
    const pagesBody = pagesRes.json<{ pages: DocPage[] }>();
    expect(pagesBody.pages.map((p) => p.page)).toEqual([1, 3]);

    const otherPages = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=${encodeURIComponent(docId)}&pages=1,3`,
      headers: { authorization: `Bearer ${other}` },
    });
    expect(otherPages.statusCode).toBe(404);

    const badPages = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=${encodeURIComponent(docId)}&pages=0,abc`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(badPages.statusCode).toBe(400);

    // 3) 兼容单页 ?page=2
    const singleRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=${encodeURIComponent(docId)}&page=2`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(singleRes.statusCode).toBe(200);
    expect(singleRes.json<DocPage>().page).toBe(2);
  });
});
