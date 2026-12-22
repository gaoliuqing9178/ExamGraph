/**
 * WEB-15 API 集成测试：只读 PDF 签名读取 + D2-6 页号映射 + 调参 edits.nodes 生效。
 *
 * 默认 `pnpm test` 跳过；设置 `EXAMGRAPH_PG_TEST=1` 时连真实 Postgres 运行。
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderPdfKey, pageBitmapKey } from '@examgraph/docparse';
import type { CourseGraph, Plan, PlanParams, UserStudyState } from '@examgraph/schema';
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

const BASE_PARAMS: PlanParams = {
  target: 80,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount',
  softDiscount: 0.15,
  bufferRatio: 0.1,
  minChunk: 15,
  splitThreshold: 60,
  stabilityBoost: 1.15,
  swapRounds: 50,
  confusionThreshold: 0.62,
  diagramBudget: 24,
};

function makeMultiPagePdf(pageCount: number): Buffer {
  const pageIds: number[] = [];
  for (let i = 0; i < pageCount; i += 1) pageIds.push(3 + i);
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`,
    ...pageIds.map(
      () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 0 0 R >>'.replace(' /Contents 0 0 R', ''),
    ),
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

describe.skipIf(!PG_TEST)('WEB-15 API：只读 PDF 签名信息与节点调参', () => {
  const createdUsers: string[] = [];
  const servers: FastifyInstance[] = [];

  afterEach(async () => {
    while (servers.length > 0) await servers.pop()?.close();
    if (createdUsers.length > 0) {
      await pool.query('delete from public.users where id = any($1::text[])', [createdUsers]);
      createdUsers.length = 0;
    }
  });

  function newUser(prefix: string): string {
    const id = `${prefix}_${randomUUID().slice(0, 8)}`;
    createdUsers.push(id);
    return id;
  }

  async function seedCourse(args: {
    userId: string;
    courseId: string;
    store: MemoryObjectStore;
    docs: {
      docId: string;
      kind: 'pdf' | 'pptx' | 'image';
      pages: number;
      layoutMismatch: boolean;
      scanned?: boolean;
      diagnostics?: { code: string; message?: string }[];
      sourceBytes?: Uint8Array;
      renderPdfBytes?: Uint8Array;
      hasBitmap?: boolean;
    }[];
  }): Promise<void> {
    const { userId, courseId, store, docs } = args;
    await pool.query('insert into public.users(id,email) values($1,$2)', [userId, `${userId}@test.local`]);
    await pool.query(
      "insert into public.courses(id,user_id,name,license,status) values($1,$2,'WEB-15 测试','MIT','ready')",
      [courseId, userId],
    );
    const graph: CourseGraph = {
      schemaVersion: 2,
      courseId,
      name: 'WEB-15 测试',
      license: 'MIT',
      docs: docs.map((d) => ({
        docId: d.docId,
        name: `${d.docId}.${d.kind}`,
        kind: d.kind,
        pages: d.pages,
        sha256: `sha_${d.docId}`,
        layoutMismatch: d.layoutMismatch,
      })),
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      nodes: [
        {
          id: `n1_${courseId}`,
          chapterId: 'ch1',
          title: '节点一',
          summary: '摘要一',
          nodeType: 'concept',
          difficulty: 2,
          pageSpan: { docId: docs[0]!.docId, from: 1, to: 1 },
          minutes: 20,
          weight: { value: 60, confidence: 0.9, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
          evidence: [{ docId: docs[0]!.docId, page: 1, blocks: ['b1'] }],
          terms: [],
        },
        {
          id: `n2_${courseId}`,
          chapterId: 'ch1',
          title: '节点二',
          summary: '摘要二',
          nodeType: 'concept',
          difficulty: 2,
          pageSpan: { docId: docs[0]!.docId, from: 1, to: 1 },
          minutes: 20,
          weight: { value: 40, confidence: 0.9, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
          evidence: [{ docId: docs[0]!.docId, page: 1, blocks: ['b2'] }],
          terms: [],
        },
      ],
      edges: [],
      exams: [],
      scope: [],
      homework: [],
      signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
    };
    await pool.query('insert into api.course_graphs(course_id,graph) values($1,$2::jsonb)', [
      courseId,
      JSON.stringify(graph),
    ]);
    for (const node of graph.nodes) {
      await pool.query(
        `insert into public.nodes(id,course_id,chapter_id,title,node_type,difficulty,minutes,weight,evidence,terms)
         values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb)`,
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
    }
    for (const d of docs) {
      const storageKey = `${courseId}/source/${d.docId}.${d.kind}`;
      await store.put(storageKey, d.sourceBytes ?? Buffer.from('raw'));
      await pool.query(
        `insert into public.documents(id,course_id,kind,filename,sha256,pages,storage_key,parse_status)
         values($1,$2,$3,$4,$5,$6,$7,'ok')`,
        [d.docId, courseId, d.kind, `${d.docId}.${d.kind}`, `sha_${d.docId}`, d.pages, storageKey],
      );
      await pool.query(
        `insert into api.document_meta(doc_id,scanned,diagnostics)
         values($1,$2,$3::jsonb)`,
        [d.docId, d.scanned ?? false, JSON.stringify(d.diagnostics ?? [])],
      );
      for (let page = 1; page <= d.pages; page += 1) {
        await pool.query(
          `insert into public.doc_pages(doc_id,page,layout)
           values($1,$2,$3::jsonb)`,
          [
            d.docId,
            page,
            JSON.stringify({
              docId: d.docId,
              page,
              kind: d.kind,
              width: 612,
              height: 792,
              hasTextLayer: !(d.scanned ?? false),
              blocks: [],
            }),
          ],
        );
      }
      if (d.renderPdfBytes !== undefined) {
        await store.put(renderPdfKey(courseId, d.docId), d.renderPdfBytes);
      }
      if (d.hasBitmap === true) {
        await store.put(pageBitmapKey(courseId, d.docId, 1), Buffer.from('webp'));
      }
    }
  }

  it('pdf-info 为原生 PDF、渲染 PPTX、页数失配、缺失渲染与跨账号隔离返回准确契约', async () => {
    const owner = newUser('w15_own');
    const other = newUser('w15_oth');
    const courseId = `c_${randomUUID().slice(0, 8)}`;
    const store = new MemoryObjectStore();
    const nativePdf = makeMultiPagePdf(2);
    const renderedOk = makeMultiPagePdf(2);
    const renderedMismatch = makeMultiPagePdf(3);

    await seedCourse({
      userId: owner,
      courseId,
      store,
      docs: [
        { docId: `pdf_${courseId}`, kind: 'pdf', pages: 2, layoutMismatch: false, scanned: true, sourceBytes: nativePdf, hasBitmap: true },
        { docId: `pptx_ok_${courseId}`, kind: 'pptx', pages: 2, layoutMismatch: true, sourceBytes: Buffer.from('PK_FAKE'), renderPdfBytes: renderedOk },
        { docId: `pptx_map_${courseId}`, kind: 'pptx', pages: 2, layoutMismatch: false, sourceBytes: Buffer.from('PK_FAKE'), renderPdfBytes: renderedMismatch },
        { docId: `pptx_miss_${courseId}`, kind: 'pptx', pages: 2, layoutMismatch: false, diagnostics: [{ code: 'render_failed', message: 'timeout' }] },
      ],
    });
    await pool.query('insert into public.users(id,email) values($1,$2)', [other, `${other}@test.local`]);

    const app = buildServer({ pool, objectStore: store, signedUrlSecret: 'test-secret-1234', logger: false });
    servers.push(app);
    await app.ready();

    // 原生扫描 PDF
    const resPdf = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/documents/pdf_${courseId}/pdf-info`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(resPdf.statusCode).toBe(200);
    const pdfInfo = resPdf.json<{
      pdfUrl: string | null;
      hasBitmaps: boolean;
      scanned: boolean;
      layoutMismatch: boolean;
      pageMap: { kind: string; visiblePages: number; pdfPages: number };
    }>();
    expect(pdfInfo.pdfUrl).toMatch(/^\/api\/v1\/files\//);
    expect(pdfInfo.hasBitmaps).toBe(true);
    expect(pdfInfo.scanned).toBe(true);
    expect(pdfInfo.layoutMismatch).toBe(false);
    expect(pdfInfo.pageMap).toEqual({ kind: 'identity', visiblePages: 2, pdfPages: 2 });
    const fileRes = await app.inject({ method: 'GET', url: pdfInfo.pdfUrl! });
    expect(fileRes.statusCode).toBe(200);
    expect(fileRes.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(fileRes.rawPayload).equals(nativePdf)).toBe(true);

    // PPTX + 已渲染 PDF（页数匹配，layoutMismatch=true）
    const resPptxOk = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/documents/pptx_ok_${courseId}/pdf-info`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(resPptxOk.statusCode).toBe(200);
    const pptxOkInfo = resPptxOk.json<{ pdfUrl: string | null; layoutMismatch: boolean; pageMap: { kind: string } }>();
    expect(pptxOkInfo.layoutMismatch).toBe(true);
    expect(pptxOkInfo.pageMap).toEqual({ kind: 'identity', visiblePages: 2, pdfPages: 2 });
    expect(pptxOkInfo.pdfUrl).toMatch(/^\/api\/v1\/files\//);
    const renderFile = await app.inject({ method: 'GET', url: pptxOkInfo.pdfUrl! });
    expect(renderFile.statusCode).toBe(200);
    expect(renderFile.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(renderFile.rawPayload).equals(renderedOk)).toBe(true);

    // PPTX 页数不一致 → unknown 禁用定位
    const resMismatch = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/documents/pptx_map_${courseId}/pdf-info`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(resMismatch.statusCode).toBe(200);
    const mismatchInfo = resMismatch.json<{ pdfUrl: string | null; pageMap: { kind: string; visiblePages: number; pdfPages: number } }>();
    expect(mismatchInfo.pdfUrl).toBeNull();
    expect(mismatchInfo.pageMap.kind).toBe('unknown');
    expect(mismatchInfo.pageMap.visiblePages).toBe(2);
    expect(mismatchInfo.pageMap.pdfPages).toBe(3);

    // PPTX 无渲染件
    const resMiss = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/documents/pptx_miss_${courseId}/pdf-info`,
      headers: { authorization: `Bearer ${owner}` },
    });
    expect(resMiss.statusCode).toBe(200);
    const missInfo = resMiss.json<{ pdfUrl: string | null; pageMap: { kind: string } }>();
    expect(missInfo.pdfUrl).toBeNull();
    expect(missInfo.pageMap.kind).toBe('unknown');

    // 跨账号 404
    const resOther = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/documents/pdf_${courseId}/pdf-info`,
      headers: { authorization: `Bearer ${other}` },
    });
    expect(resOther.statusCode).toBe(404);
  });

  it('POST /plan 尊重 state.edits.nodes 的 minutes 与 weight 覆盖，即时重算计划', async () => {
    const owner = newUser('w15_plan');
    const courseId = `c_${randomUUID().slice(0, 8)}`;
    const store = new MemoryObjectStore();
    await seedCourse({
      userId: owner,
      courseId,
      store,
      docs: [{ docId: `pdf_${courseId}`, kind: 'pdf', pages: 1, layoutMismatch: false }],
    });

    const app = buildServer({ pool, objectStore: store, signedUrlSecret: 'test-secret-1234', logger: false });
    servers.push(app);
    await app.ready();

    const baseState: UserStudyState = {
      schemaVersion: 2,
      courseId,
      target: 80,
      dailyBudget: [{ date: '2026-12-22', minutes: 90 }],
      nodeStates: {},
      done: [],
      edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
      params: {},
      progress: {},
    };
    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/plan`,
      headers: { authorization: `Bearer ${owner}` },
      payload: { state: baseState, params: BASE_PARAMS },
    });
    expect(r1.statusCode).toBe(200);
    const p1 = r1.json<Plan>();
    const t1 = p1.tasks.find((t) => t.nodeId === `n1_${courseId}`);
    expect(t1).toBeDefined();
    expect(t1!.minutes).toBe(20);

    const editedState: UserStudyState = {
      ...baseState,
      edits: {
        ...baseState.edits,
        nodes: { [`n1_${courseId}`]: { minutes: 35, weight: 80 } },
      },
    };
    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/plan`,
      headers: { authorization: `Bearer ${owner}` },
      payload: { state: editedState, params: BASE_PARAMS },
    });
    expect(r2.statusCode).toBe(200);
    const p2 = r2.json<Plan>();
    const t2 = p2.tasks.find((t) => t.nodeId === `n1_${courseId}`);
    expect(t2).toBeDefined();
    expect(t2!.minutes).toBe(35);
    expect(p2.expected.after).toBeGreaterThan(p1.expected.after);
  });
});
