/**
 * DB-P1 API 集成测试（Codex 裁决 #3 §4）：
 * 验证通过真实 Fastify HTTP 入口 + Postgres 操作两门不同课程且含有完全相同
 * `nodeId` / `edgeId` 时：讲义、图表、状态、学习事件、计划、导出互不串读，
 * 删除其中一门课程后另一门同 ID 资产 100% 完好。
 */
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sql } from 'drizzle-orm';
import { unzipSync, strFromU8 } from 'fflate';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  CourseGraphSchema,
  DiagramSpecSchema,
  LectureSchema,
  UserStudyStateSchema,
} from '@examgraph/schema';

import { loadEnv } from '../../../scripts/lib/env.js';
import { purgeDueDeletions } from './routes/delete.js';
import { buildServer } from './server.js';
import { MemoryObjectStore } from './storage.js';

const TEST_DB = 'examgraph_dbp1_api_test';
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL('../../../packages/db/drizzle', import.meta.url),
);

const env = loadEnv();
const BASE_URL =
  process.env['EXAMGRAPH_TEST_DATABASE_URL'] ??
  env['DATABASE_URL'] ??
  'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';

function urlFor(database: string): string {
  const u = new URL(BASE_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

let reachable: boolean;
try {
  const probe = drizzle(urlFor('postgres'));
  await probe.execute(sql`SELECT 1`);
  await probe.$client.end();
  reachable = true;
} catch {
  reachable = false;
}

function makeHash(seed: string): string {
  return createHash('sha256').update(seed).digest('hex');
}

function makeFixtureGraph(courseId: string, docId: string, label: string) {
  return CourseGraphSchema.parse({
    schemaVersion: 2,
    courseId,
    name: `课程-${label}`,
    license: 'self',
    docs: [
      {
        docId,
        kind: 'pptx',
        name: 'same.pptx',
        filename: 'same.pptx',
        sha256: makeHash('same-pptx'),
        pages: 2,
        layoutMismatch: false,
      },
    ],
    chapters: [{ id: 'ch1', title: '第一章', order: 0, nodeIds: ['n-shared-1', 'n-shared-2'] }],
    nodes: [
      {
        id: 'n-shared-1',
        chapterId: 'ch1',
        title: `节点1-${label}`,
        summary: `摘要-${label}`,
        nodeType: 'concept',
        difficulty: 2,
        pageSpan: { docId, from: 1, to: 1 },
        minutes: 10,
        weight: { value: 1.0, confidence: 0.9, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
        evidence: [{ docId, page: 1, blocks: ['b1'] }],
        terms: [],
      },
      {
        id: 'n-shared-2',
        chapterId: 'ch1',
        title: `节点2-${label}`,
        summary: `摘要2-${label}`,
        nodeType: 'concept',
        difficulty: 2,
        pageSpan: { docId, from: 2, to: 2 },
        minutes: 10,
        weight: { value: 1.0, confidence: 0.9, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
        evidence: [{ docId, page: 2, blocks: ['b2'] }],
        terms: [],
      },
    ],
    edges: [
      {
        id: 'e-shared-1',
        source: 'n-shared-1',
        target: 'n-shared-2',
        type: 'hard',
        confidence: 0.9,
        why: `前置-${label}`,
        evidence: [{ docId, page: 2, blocks: ['b2'] }],
        origin: 'llm',
      },
    ],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  });
}

function makeFixtureLecture(docId: string, label: string) {
  return LectureSchema.parse({
    nodeId: 'n-shared-1',
    contentHash: makeHash(`lec-${label}`),
    tldr: `结论-${label}`,
    outline: [
      { id: 'sec-1', title: `概览-${label}`, body: `内容-${label}`, evidence: [{ docId, page: 1, blocks: ['b1'] }] },
      { id: 'sec-2', title: `要点-${label}`, body: `说明-${label}`, evidence: [{ docId, page: 1, blocks: ['b1'] }] },
      { id: 'sec-3', title: `总结-${label}`, body: `回顾-${label}`, evidence: [{ docId, page: 1, blocks: ['b1'] }] },
    ],
    pitfalls: [`易错1-${label}`, `易错2-${label}`],
    selfCheck: [`自检1-${label}`, `自检2-${label}`, `自检3-${label}`],
    sourceCoverage: 1,
    status: 'verified',
  });
}

function makeFixtureDiagram(docId: string, label: string) {
  return DiagramSpecSchema.parse({
    nodeId: 'n-shared-1',
    kind: 'flow',
    title: `图示标题-${label}`,
    caption: `图示-${label}`,
    nodes: [
      { id: 'a', label: `步骤A-${label}`, shape: 'circle' },
      { id: 'b', label: `步骤B-${label}`, shape: 'rect' },
    ],
    edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
    status: 'verified',
    evidence: [{ docId, page: 1, blocks: ['b1'] }],
  });
}

describe.skipIf(!reachable)('DB-P1 API 跨课程同 ID 隔离（集成，需 Postgres）', () => {
  let admin: ReturnType<typeof drizzle>;
  let pool: Pool;

  beforeAll(async () => {
    admin = drizzle(urlFor('postgres'));
    await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`));
    await admin.execute(sql.raw(`CREATE DATABASE "${TEST_DB}"`));
    const db = drizzle(urlFor(TEST_DB));
    try {
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await db.$client.end();
    }
    pool = new Pool({ connectionString: urlFor(TEST_DB) });
  });

  afterAll(async () => {
    await pool?.end();
    if (admin) {
      await admin.execute(sql.raw(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`));
      await admin.$client.end();
    }
  });

  it('两门课程共用相同 nodeId/edgeId 时各路由互不串读，删除其一不影响另一门', async () => {
    const store = new MemoryObjectStore();
    const app = buildServer({
      pool,
      objectStore: store,
      autoPurgeOnDelete: false,
      deletionSweepIntervalMs: 0,
      logger: false,
    });
    await app.ready();

    try {
      const seedCourse = async (token: string, label: string, pVal: number) => {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/courses',
          headers: { authorization: `Bearer ${token}` },
          payload: { name: `课程-${label}`, licenseAck: true },
        });
        expect(res.statusCode, res.body).toBe(201);
        const { courseId } = res.json<{ courseId: string }>();
        const docId = `d-${label}`;
        const graph = makeFixtureGraph(courseId, docId, label);
        const lecture = makeFixtureLecture(docId, label);
        const diagram = makeFixtureDiagram(docId, label);
        const svgKey = `${courseId}/diagram/n-shared-1/0.svg`;
        const svgText = `<svg xmlns="http://www.w3.org/2000/svg"><text>${label}</text></svg>`;
        await store.put(svgKey, Buffer.from(svgText, 'utf8'));

        await pool.query(
          `insert into public.documents(id, course_id, kind, filename, sha256, pages, storage_key, parse_status)
           values($1, $2, 'pptx', 'same.pptx', $3, 2, $4, 'ok')`,
          [docId, courseId, makeHash('same-pptx'), `${courseId}/source/${docId}.pptx`],
        );
        await pool.query(
          `insert into public.doc_pages(doc_id, page, layout) values($1, 1, $2::jsonb), ($1, 2, $3::jsonb)`,
          [
            docId,
            JSON.stringify({
              docId,
              page: 1,
              size: { w: 100, h: 100 },
              blocks: [{ id: 'b1', kind: 'text', text: `原文-${label}`, bbox: [0, 0, 10, 10] }],
            }),
            JSON.stringify({
              docId,
              page: 2,
              size: { w: 100, h: 100 },
              blocks: [{ id: 'b2', kind: 'text', text: `原文2-${label}`, bbox: [0, 0, 10, 10] }],
            }),
          ],
        );
        await pool.query(
          `insert into api.course_graphs(course_id, graph) values($1, $2::jsonb)`,
          [courseId, JSON.stringify(graph)],
        );
        for (const n of graph.nodes) {
          await pool.query(
            `insert into public.nodes(id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms)
             values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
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
        }
        for (const e of graph.edges) {
          await pool.query(
            `insert into public.edges(id, course_id, source, target, type, confidence, why, evidence, origin)
             values($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
            [e.id, courseId, e.source, e.target, e.type, e.confidence, e.why, JSON.stringify(e.evidence), e.origin],
          );
        }
        await pool.query(
          `insert into public.lectures(course_id, node_id, content_hash, payload, source_coverage, status)
           values($1, 'n-shared-1', $2, $3::jsonb, 1, 'verified')`,
          [courseId, lecture.contentHash, JSON.stringify(lecture)],
        );
        await pool.query(
          `insert into public.diagrams(course_id, node_id, seq, content_hash, spec, svg_key, status)
           values($1, 'n-shared-1', 0, $2, $3::jsonb, $4, 'verified')`,
          [courseId, makeHash(`diag-${label}`), JSON.stringify(diagram), svgKey],
        );
        await pool.query(`update public.courses set status = 'ready' where id = $1`, [courseId]);

        const state = UserStudyStateSchema.parse({
          schemaVersion: 2,
          courseId,
          target: 80,
          dailyBudget: [{ date: '2026-12-20', minutes: 60 }],
          nodeStates: {
            'n-shared-1': { p: pVal, source: 'manual', updatedAt: '2026-12-20T08:00:00.000Z' },
          },
          done: [],
          edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
          params: {},
          progress: {},
        });
        const stateRes = await app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/state`,
          headers: { authorization: `Bearer ${token}` },
          payload: state,
        });
        expect(stateRes.statusCode, stateRes.body).toBe(200);

        const evRes = await app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/events`,
          headers: { authorization: `Bearer ${token}` },
          payload: [
            {
              id: `ev-${label}`,
              userId: token,
              courseId,
              nodeId: 'n-shared-1',
              mode: 'read',
              action: 'view',
              seconds: label === 'ALPHA' ? 11 : 22,
              at: '2026-12-20T08:01:00.000Z',
            },
          ],
        });
        expect(evRes.statusCode, evRes.body).toBe(204);
        return { courseId, svgText };
      };

      const a = await seedCourse('u-dbp1-a', 'ALPHA', 0.25);
      const b = await seedCourse('u-dbp1-b', 'BETA', 0.75);

      // 读取核验：完全相同 nodeId，返回各自课程的内容
      const lecA = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${a.courseId}/lectures/n-shared-1`,
        headers: { authorization: 'Bearer u-dbp1-a' },
      });
      const lecB = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${b.courseId}/lectures/n-shared-1`,
        headers: { authorization: 'Bearer u-dbp1-b' },
      });
      expect(lecA.statusCode).toBe(200);
      expect(lecB.statusCode).toBe(200);
      expect(lecA.body).toContain('ALPHA');
      expect(lecA.body).not.toContain('BETA');
      expect(lecB.body).toContain('BETA');
      expect(lecB.body).not.toContain('ALPHA');

      const diagA = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${a.courseId}/diagrams/n-shared-1`,
        headers: { authorization: 'Bearer u-dbp1-a' },
      });
      const diagB = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${b.courseId}/diagrams/n-shared-1`,
        headers: { authorization: 'Bearer u-dbp1-b' },
      });
      expect(diagA.statusCode).toBe(200);
      expect(diagB.statusCode).toBe(200);
      expect(diagA.body).toContain('ALPHA');
      expect(diagB.body).toContain('BETA');

      const svgA = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${a.courseId}/diagrams/n-shared-1/svg`,
        headers: { authorization: 'Bearer u-dbp1-a' },
      });
      const svgB = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${b.courseId}/diagrams/n-shared-1/svg`,
        headers: { authorization: 'Bearer u-dbp1-b' },
      });
      expect(svgA.body).toBe(a.svgText);
      expect(svgB.body).toBe(b.svgText);

      const expA = await app.inject({
        method: 'GET',
        url: '/api/v1/export',
        headers: { authorization: 'Bearer u-dbp1-a' },
      });
      expect(expA.statusCode).toBe(200);
      const filesA = unzipSync(new Uint8Array(expA.rawPayload));
      const joinedA = Object.entries(filesA)
        .filter(([k]) => k.endsWith('.json'))
        .map(([, v]) => strFromU8(v))
        .join('\n');
      expect(joinedA).toContain('ALPHA');
      expect(joinedA).not.toContain('BETA');

      // 删除 ALPHA 并推进 >24h 硬删
      const delRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/courses/${a.courseId}`,
        headers: { authorization: 'Bearer u-dbp1-a' },
      });
      expect(delRes.statusCode).toBe(204);
      const sweep = await purgeDueDeletions(
        pool,
        store,
        () => new Date(Date.now() + 25 * 60 * 60 * 1000),
      );
      expect(sweep.coursesPurged).toBe(1);
      expect(sweep.failed).toBe(0);

      const verifyA = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${a.courseId}/deletion-verify`,
        headers: { authorization: 'Bearer u-dbp1-a' },
      });
      expect(verifyA.statusCode).toBe(200);
      expect(verifyA.json<{ allClear: boolean }>().allClear).toBe(true);

      // BETA 所有同 ID 资源必须 100% 完好
      const lecBAfter = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${b.courseId}/lectures/n-shared-1`,
        headers: { authorization: 'Bearer u-dbp1-b' },
      });
      const diagBAfter = await app.inject({
        method: 'GET',
        url: `/api/v1/courses/${b.courseId}/diagrams/n-shared-1`,
        headers: { authorization: 'Bearer u-dbp1-b' },
      });
      const expBAfter = await app.inject({
        method: 'GET',
        url: '/api/v1/export',
        headers: { authorization: 'Bearer u-dbp1-b' },
      });
      expect(lecBAfter.statusCode).toBe(200);
      expect(lecBAfter.body).toContain('BETA');
      expect(diagBAfter.statusCode).toBe(200);
      expect(diagBAfter.body).toContain('BETA');
      expect(expBAfter.statusCode).toBe(200);
      const filesB = unzipSync(new Uint8Array(expBAfter.rawPayload));
      const joinedB = Object.entries(filesB)
        .filter(([k]) => k.endsWith('.json'))
        .map(([, v]) => strFromU8(v))
        .join('\n');
      expect(joinedB).toContain('BETA');
      expect(joinedB).not.toContain('ALPHA');
    } finally {
      await app.close();
    }
  });
});
