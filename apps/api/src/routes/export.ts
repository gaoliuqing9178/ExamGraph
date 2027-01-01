/**
 * API-04 —— 全量导出接口（§7.1 `GET /api/v1/export`）。
 *
 * - 仅导出当前登录账号未删除的课程（经 withUserContext + RLS 强制隔离，绝不含他人数据）；
 * - 打包 manifest.json（逐文件字节数与 SHA-256）、各课程全量 JSON 事实源、
 *   原始课件文件、已就绪音频与图表 SVG；
 * - 复用锁文件既有 fflate（二进制 STORE 零压缩，JSON deflate）。
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { zipSync, type Zippable } from 'fflate';
import type { Pool } from 'pg';

import { SCHEMA_VERSION } from '@examgraph/schema';

import { requestUser } from '../auth.js';
import { withUserContext } from '../db.js';
import type { ObjectStore } from '../storage.js';

export interface ExportRouteDeps {
  pool: Pool;
  objectStore: ObjectStore;
  now: () => Date;
}

interface ExportManifestFile {
  path: string;
  size: number;
  sha256: string;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function jsonBytes(value: unknown): Uint8Array {
  return Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

const SAFE_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

function exportFileExtension(kind: string, filename: string): string {
  if (kind !== 'image') return kind;
  const dot = filename.lastIndexOf('.');
  if (dot >= 0 && dot < filename.length - 1) {
    const ext = filename.slice(dot + 1).toLowerCase();
    if (SAFE_IMAGE_EXTS.has(ext)) return ext;
  }
  return 'image';
}

export function registerExportRoutes(app: FastifyInstance, deps: ExportRouteDeps): void {
  const { pool, objectStore, now } = deps;

  app.get('/api/v1/export', async (request, reply) => {
    const userId = requestUser(request);
    const exportedAt = now();
    const dateStamp = exportedAt.toISOString().slice(0, 10);

    const payload = await withUserContext(pool, userId, async (client) => {
      const coursesRes = await client.query<{
        id: string;
        name: string;
        license: string;
        status: string;
        created_at: Date;
      }>(
        `select id, name, license, status, created_at
         from public.courses
         where user_id = $1
         order by created_at asc, id asc`,
        [userId],
      );

      const usageRes = await client.query<{
        month: string;
        tokens: string;
        chars: string;
      }>(
        `select month, tokens, chars
         from api.monthly_usage
         where user_id = $1
         order by month asc`,
        [userId],
      );

      const courseBundles = [];
      for (const course of coursesRes.rows) {
        const courseId = course.id;
        // 同一 PoolClient 上顺序执行查询，避免 pg@9 并发查询弃用警告
        const graphRes = await client.query<{ graph: unknown; updated_at: Date }>(
          'select graph, updated_at from api.course_graphs where course_id = $1',
          [courseId],
        );
        const stateRes = await client.query<{ state: unknown; updated_at: Date }>(
          'select state, updated_at from api.user_study_state where user_id = $1 and course_id = $2',
          [userId, courseId],
        );
        const docsRes = await client.query<{
          id: string;
          kind: string;
          filename: string;
          sha256: string;
          pages: number;
          storage_key: string;
          parse_status: string;
          scanned: boolean | null;
          diagnostics: unknown;
          uploaded_at: Date | null;
        }>(
          `select d.id, d.kind, d.filename, d.sha256, d.pages, d.storage_key, d.parse_status,
                  m.scanned, m.diagnostics, m.uploaded_at
           from public.documents d
           left join api.document_meta m on m.doc_id = d.id
           where d.course_id = $1
           order by d.id asc`,
          [courseId],
        );
        const pagesRes = await client.query<{ doc_id: string; page: number; layout: unknown }>(
          `select p.doc_id, p.page, p.layout
           from public.doc_pages p
           join public.documents d on d.id = p.doc_id
           where d.course_id = $1
           order by p.doc_id asc, p.page asc`,
          [courseId],
        );
        const nodesRes = await client.query('select * from public.nodes where course_id = $1 order by id asc', [courseId]);
        const edgesRes = await client.query('select * from public.edges where course_id = $1 order by id asc', [courseId]);
        const lecturesRes = await client.query<{
          node_id: string;
          content_hash: string;
          payload: unknown;
          source_coverage: number;
          status: string;
          updated_at: Date;
        }>(
          `select l.node_id, l.content_hash, l.payload, l.source_coverage, l.status, l.updated_at
           from public.lectures l
           join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
           where n.course_id = $1
           order by l.node_id asc`,
          [courseId],
        );
        const diagramsRes = await client.query<{
          node_id: string;
          seq: number;
          content_hash: string;
          spec: unknown;
          svg_key: string | null;
          status: string;
        }>(
          `select dg.node_id, dg.seq, dg.content_hash, dg.spec, dg.svg_key, dg.status
           from public.diagrams dg
           join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id
           where n.course_id = $1
           order by dg.node_id asc, dg.seq asc`,
          [courseId],
        );
        const nodeAudioRes = await client.query<{
          node_id: string;
          voice_profile_id: string;
          hash: string | null;
          status: string;
          script_text: string;
          script_segments: unknown;
          error_code: string | null;
          updated_at: Date;
          storage_key: string | null;
          duration_ms: number | null;
          segments: unknown;
        }>(
          `select r.node_id, r.voice_profile_id, r.hash, r.status, r.script_text, r.script_segments,
                  r.error_code, r.updated_at, b.storage_key, b.duration_ms, b.segments
           from api.node_audio_assets r
           left join api.audio_blobs b on b.hash = r.hash
           where r.course_id = $1
           order by r.node_id asc`,
          [courseId],
        );
        const legacyAudioRes = await client.query<{
          hash: string;
          node_id: string;
          voice_profile_id: string;
          storage_key: string;
          duration_ms: number;
          segments: unknown;
        }>(
          `select a.hash, a.node_id, a.voice_profile_id, a.storage_key, a.duration_ms, a.segments
           from public.audio_assets a
           join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
           where n.course_id = $1
           order by a.node_id asc, a.hash asc`,
          [courseId],
        );
        const quizRes = await client.query<{
          id: string;
          node_id: string;
          qtype: string;
          stem: string;
          options: unknown;
          answer_key: string;
          trust_tier: string;
          payload: unknown;
        }>(
          `select q.id, q.node_id, q.qtype, q.stem, q.options, q.answer_key, q.trust_tier, p.payload
           from public.quiz_items q
           left join api.quiz_payloads p on p.id = q.id
           where q.course_id = $1
           order by q.id asc`,
          [courseId],
        );
        const plansRes = await client.query<{
          id: string;
          params: unknown;
          payload: unknown;
          engine_version: string;
          created_at: Date;
        }>(
          `select id, params, payload, engine_version, created_at
           from public.plans
           where user_id = $1 and course_id = $2
           order by created_at desc, id desc`,
          [userId, courseId],
        );
        const feedbackRes = await client.query<{ node_id: string; kind: string; updated_at: Date }>(
          `select node_id, kind, updated_at
           from api.plan_feedback
           where user_id = $1 and course_id = $2
           order by node_id asc, kind asc`,
          [userId, courseId],
        );
        const nodeStatesRes = await client.query<{
          node_id: string;
          p: number;
          source: string;
          updated_at: Date;
        }>(
          `select s.node_id, s.p, s.source, s.updated_at
           from public.user_node_state s
           join public.nodes n on n.course_id = s.course_id and n.id = s.node_id
           where s.user_id = $1 and n.course_id = $2
           order by s.node_id asc`,
          [userId, courseId],
        );
        const eventsRes = await client.query<{
          id: string;
          node_id: string;
          mode: string;
          action: string;
          seconds: number;
          at: Date;
        }>(
          `select e.id, e.node_id, e.mode, e.action, e.seconds, e.at
           from public.learning_events e
           join public.nodes n on n.course_id = e.course_id and n.id = e.node_id
           where e.user_id = $1 and n.course_id = $2
           order by e.at asc, e.id asc`,
          [userId, courseId],
        );
        const judgmentsRes = await client.query(
          `select * from public.diagram_judgments where course_id = $1 order by node_id asc`,
          [courseId],
        );
        const jobsRes = await client.query(
          `select * from public.jobs where course_id = $1 order by id asc`,
          [courseId],
        );
        const jobEventsRes = await client.query(
          `select e.job_id, e.seq, e.type, e.payload
           from public.job_events e
           join public.jobs j on j.id = e.job_id
           where j.course_id = $1
           order by e.job_id asc, e.seq asc`,
          [courseId],
        );

        courseBundles.push({
          course: {
            id: course.id,
            name: course.name,
            license: course.license,
            status: course.status,
            createdAt: new Date(course.created_at).toISOString(),
          },
          graph: graphRes.rows[0]?.graph ?? null,
          state: stateRes.rows[0]?.state ?? null,
          documents: docsRes.rows,
          docPages: pagesRes.rows,
          nodes: nodesRes.rows,
          edges: edgesRes.rows,
          lectures: lecturesRes.rows,
          diagrams: diagramsRes.rows,
          nodeAudio: nodeAudioRes.rows,
          legacyAudio: legacyAudioRes.rows,
          quiz: quizRes.rows,
          plans: plansRes.rows,
          planFeedback: feedbackRes.rows,
          nodeStates: nodeStatesRes.rows,
          learningEvents: eventsRes.rows,
          diagramJudgments: judgmentsRes.rows,
          jobs: jobsRes.rows,
          jobEvents: jobEventsRes.rows,
        });
      }

      return {
        usage: usageRes.rows.map((row) => ({
          month: row.month,
          tokens: Number(row.tokens),
          chars: Number(row.chars),
        })),
        courseBundles,
      };
    });

    const entries: Zippable = {};
    const manifestFiles: ExportManifestFile[] = [];

    const addEntry = (path: string, bytes: Uint8Array, level: 0 | 6): void => {
      entries[path] = [bytes, { level }];
      manifestFiles.push({
        path,
        size: bytes.byteLength,
        sha256: sha256Hex(bytes),
      });
    };

    addEntry('usage.json', jsonBytes(payload.usage), 6);

    for (const bundle of payload.courseBundles) {
      const prefix = `courses/${bundle.course.id}`;
      addEntry(`${prefix}/course.json`, jsonBytes(bundle.course), 6);
      if (bundle.graph !== null) addEntry(`${prefix}/graph.json`, jsonBytes(bundle.graph), 6);
      if (bundle.state !== null) addEntry(`${prefix}/state.json`, jsonBytes(bundle.state), 6);
      addEntry(`${prefix}/documents.json`, jsonBytes(bundle.documents), 6);
      addEntry(`${prefix}/doc-pages.json`, jsonBytes(bundle.docPages), 6);
      addEntry(`${prefix}/nodes.json`, jsonBytes(bundle.nodes), 6);
      addEntry(`${prefix}/edges.json`, jsonBytes(bundle.edges), 6);
      addEntry(`${prefix}/lectures.json`, jsonBytes(bundle.lectures), 6);
      addEntry(`${prefix}/diagrams.json`, jsonBytes(bundle.diagrams), 6);
      addEntry(
        `${prefix}/audio.json`,
        jsonBytes({ nodeAudio: bundle.nodeAudio, legacyAudio: bundle.legacyAudio }),
        6,
      );
      addEntry(`${prefix}/quiz.json`, jsonBytes(bundle.quiz), 6);
      addEntry(`${prefix}/plans.json`, jsonBytes(bundle.plans), 6);
      addEntry(`${prefix}/plan-feedback.json`, jsonBytes(bundle.planFeedback), 6);
      addEntry(`${prefix}/node-states.json`, jsonBytes(bundle.nodeStates), 6);
      addEntry(`${prefix}/learning-events.json`, jsonBytes(bundle.learningEvents), 6);
      addEntry(`${prefix}/diagram-judgments.json`, jsonBytes(bundle.diagramJudgments), 6);
      addEntry(`${prefix}/jobs.json`, jsonBytes(bundle.jobs), 6);
      addEntry(`${prefix}/job-events.json`, jsonBytes(bundle.jobEvents), 6);

      // 原始上传课件字节（保持原样，level: 0 零压缩保速度）
      for (const doc of bundle.documents) {
        const stored = await objectStore.get(doc.storage_key);
        if (stored !== null) {
          const ext = exportFileExtension(doc.kind, doc.filename);
          addEntry(`${prefix}/files/${doc.id}.${ext}`, stored.body, 0);
        }
      }

      // 该课程引用的已就绪音频字节（去重按 hash）
      const audioMap = new Map<string, string>();
      for (const row of bundle.nodeAudio) {
        if (row.status === 'ready' && row.hash !== null && row.storage_key !== null) {
          audioMap.set(row.hash, row.storage_key);
        }
      }
      for (const row of bundle.legacyAudio) {
        audioMap.set(row.hash, row.storage_key);
      }
      for (const [hash, key] of audioMap) {
        const stored = await objectStore.get(key);
        if (stored !== null) {
          addEntry(`${prefix}/audio/${hash}.mp3`, stored.body, 0);
        }
      }

      // 图表 SVG（如存在）
      for (const dg of bundle.diagrams) {
        if (dg.svg_key === null) continue;
        const stored = await objectStore.get(dg.svg_key);
        if (stored !== null) {
          addEntry(`${prefix}/diagrams/${dg.node_id}-${dg.seq}.svg`, stored.body, 6);
        }
      }
    }

    const manifest = {
      schemaVersion: SCHEMA_VERSION,
      userId,
      exportedAt: exportedAt.toISOString(),
      courses: payload.courseBundles.map((b) => ({
        id: b.course.id,
        name: b.course.name,
        status: b.course.status,
      })),
      files: manifestFiles,
    };
    entries['manifest.json'] = [jsonBytes(manifest), { level: 6 }];

    const archive = zipSync(entries);
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="examgraph-export-${dateStamp}.zip"`)
      .header('cache-control', 'private, no-store')
      .send(Buffer.from(archive));
  });
}
