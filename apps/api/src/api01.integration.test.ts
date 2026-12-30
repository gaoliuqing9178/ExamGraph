/**
 * API-01 集成验收测试（真实 Postgres + 真实 HTTP/SSE 入口）。
 *
 * 默认 `pnpm test` 跳过；设置 `EXAMGRAPH_PG_TEST=1` 且本机 Postgres 可连时运行，
 * 测试开始前自动应用 `packages/db/drizzle` 迁移（幂等），结束后清理本文件创建的用户。
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { buildPptx, shapes } from '@examgraph/docparse/testing/pptx-builder';
import { PARSE_USER_HINTS, pageBitmapKey } from '@examgraph/docparse';
import type { CourseGraph, DocPage, QuizItem } from '@examgraph/schema';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  MAX_FILE_BYTES,
  MAX_TEXT_BYTES,
  quotaResetAt,
  monthKey,
} from './config.js';
import { buildServer } from './server.js';
import type { ServerOptions } from './server.js';
import { MemoryObjectStore } from './storage.js';
import type { ObjectStore } from './storage.js';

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

function makePdf(lines: readonly { text: string; size: number; x: number; y: number }[] = []): Buffer {
  const content = lines
    .map(({ text, size, x, y }) => `BT /F1 ${size} Tf ${x} ${y} Td (${text}) Tj ET\n`)
    .join('');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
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

function textPptx(): Buffer {
  const bytes = buildPptx({
    title: 'API-01 课件',
    order: [1],
    slides: [
      {
        fileIndex: 1,
        shapes: [shapes.title(2, '第一章'), shapes.body(3, ['正文内容用于上传校验。'])],
      },
    ],
  });
  return Buffer.from(bytes);
}

function imageOnlyPptx(): Buffer {
  const bytes = buildPptx({
    title: '纯图片课件',
    order: [1],
    slides: [{ fileIndex: 1, shapes: [shapes.image(2, 0, 0)] }],
  });
  return Buffer.from(bytes);
}

function multipartParts(
  boundary: string,
  parts: readonly { name: string; filename?: string; contentType?: string; data: string | Buffer }[],
): Buffer {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename !== undefined) head += `; filename="${part.filename}"`;
    head += '\r\n';
    if (part.contentType !== undefined) head += `Content-Type: ${part.contentType}\r\n`;
    head += '\r\n';
    chunks.push(
      Buffer.from(head, 'utf8'),
      typeof part.data === 'string' ? Buffer.from(part.data, 'utf8') : part.data,
      Buffer.from('\r\n', 'utf8'),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return Buffer.concat(chunks);
}

function simpleGraph(courseId: string, name = 'API-01 图谱'): CourseGraph {
  return {
    schemaVersion: 2,
    courseId,
    name,
    license: 'user-upload',
    docs: [
      {
        docId: 'doc-graph',
        name: 'notes.pdf',
        kind: 'pdf',
        pages: 1,
        sha256: 'sha-graph',
        layoutMismatch: false,
      },
    ],
    chapters: [
      { id: 'ch1', title: '第一章', order: 0 },
      { id: 'ch2', title: '第二章', order: 1 },
    ],
    nodes: [
      {
        id: 'n1',
        chapterId: 'ch1',
        title: '节点一',
        summary: '',
        nodeType: 'concept',
        difficulty: 2,
        pageSpan: { docId: 'doc-graph', from: 1, to: 1 },
        minutes: 20,
        weight: {
          value: 60,
          confidence: 0.8,
          shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        },
        evidence: [{ docId: 'doc-graph', page: 1, blocks: ['b1'] }],
        terms: [],
      },
      {
        id: 'n2',
        chapterId: 'ch2',
        title: '节点二',
        summary: '',
        nodeType: 'concept',
        difficulty: 3,
        pageSpan: { docId: 'doc-graph', from: 1, to: 1 },
        minutes: 30,
        weight: {
          value: 40,
          confidence: 0.7,
          shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        },
        evidence: [{ docId: 'doc-graph', page: 1, blocks: ['b2'] }],
        terms: [],
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        type: 'hard',
        confidence: 0.9,
        why: '先修',
        evidence: [],
        origin: 'llm',
      },
    ],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: {
      examCount: 0,
      hasScope: false,
      hasHomework: false,
      overallConfidence: 'low',
    },
  };
}

function makeQuizItem(
  base: Pick<
    QuizItem,
    'id' | 'courseId' | 'chapterId' | 'nodeId' | 'qtype' | 'stem' | 'answerKey' | 'explanation'
  > &
    Partial<Pick<QuizItem, 'options' | 'numericTolerance' | 'usage' | 'trustTier'>>,
): QuizItem {
  return {
    id: base.id,
    courseId: base.courseId,
    chapterId: base.chapterId,
    nodeId: base.nodeId,
    qtype: base.qtype,
    stem: base.stem,
    ...(base.options === undefined ? {} : { options: base.options }),
    answerKey: base.answerKey,
    ...(base.numericTolerance === undefined ? {} : { numericTolerance: base.numericTolerance }),
    explanation: base.explanation,
    evidence: [{ docId: 'doc-graph', page: 1, blocks: ['b1'] }],
    trustTier: base.trustTier ?? 'human_verified',
    usage: base.usage ?? 'diagnostic',
  };
}

interface SseFrame {
  kind: 'event' | 'heartbeat';
  raw: string;
  at: number;
  event?: string;
  id?: string;
  data?: string;
}

interface SseClient {
  status: number;
  contentType: string;
  frames: SseFrame[];
  waitFor: (predicate: (frames: SseFrame[]) => boolean, timeoutMs?: number) => Promise<void>;
  close: () => void;
}

function parseEventFrame(raw: string, at: number): SseFrame {
  let event = 'message';
  let id: string | undefined;
  const data: string[] = [];
  for (const line of raw.split('\n')) {
    if (line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'id') id = value;
    else if (field === 'data') data.push(value);
  }
  const frame: SseFrame = { kind: 'event', raw, at, event };
  if (id !== undefined) frame.id = id;
  if (data.length > 0) frame.data = data.join('\n');
  return frame;
}

async function openSse(url: string, headers: Record<string, string>): Promise<SseClient> {
  const controller = new AbortController();
  const response = await fetch(url, {
    headers: { Accept: 'text/event-stream', ...headers },
    signal: controller.signal,
  });
  const frames: SseFrame[] = [];
  const contentType = response.headers.get('content-type') ?? '';
  if (response.body === null) {
    return {
      status: response.status,
      contentType,
      frames,
      waitFor: async () => undefined,
      close: () => controller.abort(),
    };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let closed = false;
  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const raw = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (raw.length > 0) {
            const at = Date.now();
            const lines = raw.split('\n');
            const isComment = lines.every((line) => line.startsWith(':'));
            if (isComment) frames.push({ kind: 'heartbeat', raw, at });
            else frames.push(parseEventFrame(raw, at));
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
    } catch {
      closed = true;
    }
  })();
  const waitFor = async (
    predicate: (list: SseFrame[]) => boolean,
    timeoutMs = 4000,
  ): Promise<void> => {
    const began = Date.now();
    while (!predicate(frames)) {
      if (Date.now() - began > timeoutMs) {
        throw new Error(`SSE 等待超时，当前帧：${JSON.stringify(frames)}`);
      }
      await sleep(10);
    }
  };
  const close = (): void => {
    if (closed) return;
    controller.abort();
    closed = true;
    void pump.catch(() => undefined);
  };
  return { status: response.status, contentType, frames, waitFor, close };
}

describe.runIf(PG_TEST)('API-01 真实入口集成验收', () => {
  const apps: FastifyInstance[] = [];
  const users: string[] = [];
  const stores: MemoryObjectStore[] = [];

  function newUser(tag = 'u'): string {
    const userId = `u_${tag}_${randomUUID()}`;
    users.push(userId);
    return userId;
  }

  function makeApp(
    options: Partial<Omit<ServerOptions, 'pool' | 'objectStore'>> & {
      store?: ObjectStore;
    } = {},
  ): { app: FastifyInstance; store: ObjectStore } {
    const { store: storeOption, ...rest } = options;
    const store = storeOption ?? new MemoryObjectStore();
    const app = buildServer({
      pool,
      objectStore: store,
      ...(rest.logger === undefined && rest.logStream === undefined ? { logger: false } : {}),
      ...rest,
    });
    apps.push(app);
    if (store instanceof MemoryObjectStore) stores.push(store);
    return { app, store };
  }

  function auth(userId: string): Record<string, string> {
    return { authorization: `Bearer ${userId}` };
  }

  async function createCourse(
    app: FastifyInstance,
    userId: string,
    name = 'API-01 测试课程',
  ): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { ...auth(userId), 'content-type': 'application/json' },
      payload: JSON.stringify({ name, licenseAck: true }),
    });
    expect(res.statusCode, res.body).toBe(201);
    const body = res.json<{ courseId: string }>();
    expect(body.courseId).toMatch(/^c_/);
    return body.courseId;
  }

  async function ingest(
    app: FastifyInstance,
    userId: string,
    courseId: string,
    payload: Record<string, unknown> = {},
  ) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/ingest`,
      headers: { ...auth(userId), 'content-type': 'application/json' },
      payload: JSON.stringify(payload),
    });
  }

  async function uploadDocument(
    app: FastifyInstance,
    userId: string,
    courseId: string,
    kind: string,
    data: Buffer,
    options: { filename?: string; scanned?: boolean; boundary?: string } = {},
  ) {
    const boundary = options.boundary ?? `----examgraph${randomUUID().replace(/-/g, '')}`;
    const parts: { name: string; filename?: string; contentType?: string; data: string | Buffer }[] =
      [{ name: 'kind', data: kind }];
    if (options.scanned !== undefined) {
      parts.push({ name: 'scanned', data: options.scanned ? 'true' : 'false' });
    }
    parts.push({
      name: 'file',
      filename: options.filename ?? `sample.${kind}`,
      contentType: 'application/octet-stream',
      data,
    });
    const body = multipartParts(boundary, parts);
    return app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/documents`,
      headers: {
        ...auth(userId),
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });
  }

  async function seedNode(nodeId: string, courseId: string, chapterId = 'ch1'): Promise<void> {
    await pool.query(
      `insert into public.nodes(id,course_id,chapter_id,title,node_type,difficulty,minutes,weight,evidence,terms)
       values($1,$2,$3,$4,'concept',2,20,$5::jsonb,$6::jsonb,'[]'::jsonb)
       on conflict (course_id, id) do nothing`,
      [
        nodeId,
        courseId,
        chapterId,
        `节点 ${nodeId}`,
        JSON.stringify({
          value: 100,
          confidence: 0.8,
          shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
        }),
        JSON.stringify([{ docId: 'doc-graph', page: 1, blocks: ['b1'] }]),
      ],
    );
  }

  async function seedQuiz(item: QuizItem): Promise<void> {
    await pool.query(
      `insert into public.quiz_items(id,course_id,node_id,qtype,stem,options,answer_key,trust_tier)
       values($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
      [
        item.id,
        item.courseId,
        item.nodeId,
        item.qtype,
        item.stem,
        item.options === undefined ? null : JSON.stringify(item.options),
        item.answerKey,
        item.trustTier,
      ],
    );
    await pool.query(
      `insert into api.quiz_payloads(id,payload) values($1,$2::jsonb)`,
      [item.id, JSON.stringify(item)],
    );
  }

  async function seedGraph(courseId: string, graph: CourseGraph = simpleGraph(courseId)): Promise<void> {
    await pool.query(
      `insert into api.course_graphs(course_id,graph) values($1,$2::jsonb)
       on conflict (course_id) do update set graph=excluded.graph, updated_at=now()`,
      [courseId, JSON.stringify(graph)],
    );
  }

  async function listen(app: FastifyInstance): Promise<string> {
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address() as AddressInfo;
    return `http://127.0.0.1:${address.port}`;
  }

  afterEach(async () => {
    for (const app of apps.splice(0)) {
      try {
        await app.close();
      } catch {
        // 已关闭或连接已释放
      }
    }
    stores.splice(0);
    const ids = users.splice(0);
    if (ids.length > 0) {
      await pool.query('delete from public.users where id = any($1::text[])', [ids]);
    }
  });

  // ------------------------------------------------------------ AC3

  it('AC3 请求级错误与可恢复解析告警在 API 边界正确区分', async () => {
    const { app } = makeApp();
    const user = newUser('ac3');
    const courseId = await createCourse(app, user);

    // 1. 无效载荷：schema 校验失败与非法 JSON
    const badSchema = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { ...auth(user), 'content-type': 'application/json' },
      payload: JSON.stringify({ name: 'x', licenseAck: false }),
    });
    expect(badSchema.statusCode).toBe(400);
    expect(badSchema.json()).toMatchObject({
      error: { code: 'INVALID_PAYLOAD', retryable: false },
    });
    expect(typeof badSchema.json<{ error: { message: string } }>().error.message).toBe('string');

    const badJson = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { ...auth(user), 'content-type': 'application/json' },
      payload: '{"name": "x", ',
    });
    expect(badJson.statusCode).toBe(400);
    expect(badJson.json()).toMatchObject({
      error: { code: 'INVALID_PAYLOAD', retryable: false },
    });

    const badKind = await uploadDocument(app, user, courseId, 'doc', textPptx());
    expect(badKind.statusCode).toBe(400);
    expect(badKind.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });

    // 2. 旧格式 .ppt（OLE2 头）与损坏包 -> 415 UNSUPPORTED_FORMAT
    const ole2 = Buffer.from([
      0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const legacy = await uploadDocument(app, user, courseId, 'pptx', ole2, {
      filename: 'legacy.ppt',
    });
    expect(legacy.statusCode, legacy.body).toBe(415);
    expect(legacy.json()).toMatchObject({
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message: PARSE_USER_HINTS.unsupportedFormat,
        retryable: false,
      },
    });

    const corrupt = await uploadDocument(
      app,
      user,
      courseId,
      'pptx',
      Buffer.from('this is not a zip package'),
      { filename: 'broken.pptx' },
    );
    expect(corrupt.statusCode, corrupt.body).toBe(415);
    expect(corrupt.json()).toMatchObject({
      error: { code: 'UNSUPPORTED_FORMAT', retryable: false, message: PARSE_USER_HINTS.unsupportedFormat },
    });

    const badPdf = await uploadDocument(
      app,
      user,
      courseId,
      'pdf',
      Buffer.from('%PDF-1.4\nbroken-body\n%%EOF\n'),
      { filename: 'broken.pdf' },
    );
    expect(badPdf.statusCode, badPdf.body).toBe(422);
    expect(badPdf.json()).toMatchObject({
      error: { code: 'PARSE_FAILED', retryable: false },
    });

    // 3. 可局部/降级解析的文件仍受理 202，不变成整份 415
    const degraded = await uploadDocument(app, user, courseId, 'pptx', imageOnlyPptx(), {
      filename: 'images.pptx',
    });
    expect(degraded.statusCode, degraded.body).toBe(202);
    const degradedDocId = degraded.json<{ docId: string }>().docId;
    const degradedRow = await pool.query<{ parse_status: string; pages: number }>(
      'select parse_status, pages from public.documents where id=$1',
      [degradedDocId],
    );
    expect(degradedRow.rows[0]).toEqual({ parse_status: 'degraded', pages: 1 });

    const validPptx = await uploadDocument(app, user, courseId, 'pptx', textPptx(), {
      filename: 'valid.pptx',
    });
    expect(validPptx.statusCode, validPptx.body).toBe(202);
    expect(validPptx.json<{ uploadUrl?: string }>().uploadUrl).toBeUndefined();

    // D2-5 独立图片上传：doc_kind 枚举迁移含 image，有效 PNG 头可受理
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48,
      0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    ]);
    const imageRes = await uploadDocument(app, user, courseId, 'image', pngBytes, {
      filename: 'figure.png',
    });
    expect(imageRes.statusCode, imageRes.body).toBe(202);
    const imageDocId = imageRes.json<{ docId: string }>().docId;
    const imageRow = await pool.query<{ kind: string; pages: number; parse_status: string }>(
      'select kind, pages, parse_status from public.documents where id=$1',
      [imageDocId],
    );
    expect(imageRow.rows[0]).toEqual({ kind: 'image', pages: 1, parse_status: 'uploaded' });
    const badImage = await uploadDocument(app, user, courseId, 'image', Buffer.from('not-image'), {
      filename: 'bad.png',
    });
    expect(badImage.statusCode, badImage.body).toBe(415);
    expect(badImage.json()).toMatchObject({
      error: { code: 'UNSUPPORTED_FORMAT', retryable: false },
    });
    const wrongFileCount = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseId}/documents`,
      headers: {
        ...auth(user),
        'content-type': `multipart/form-data; boundary=XB`,
      },
      payload: multipartParts('XB', [
        { name: 'kind', data: 'pptx' },
        { name: 'file', filename: 'a.pptx', data: textPptx() },
        { name: 'file', filename: 'b.pptx', data: textPptx() },
      ]),
    });
    expect(wrongFileCount.statusCode).toBe(400);
    expect(wrongFileCount.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });

    // 4. 有效 PDF 上传返回 5 分钟签名 URL（无需 Bearer 即可按签名读取），
    //    scanned 标记随文档持久化，过期/篡改签名被拒绝
    let clock = new Date('2026-12-15T08:00:00.000Z');
    const { app: app2 } = makeApp({ now: () => clock, signedUrlSecret: 'integration-secret' });
    const user2 = newUser('ac3b');
    const course2 = await createCourse(app2, user2);
    const pdfBytes = makePdf([{ text: 'Private PDF Body', size: 12, x: 20, y: 150 }]);
    const pdfUpload = await uploadDocument(app2, user2, course2, 'pdf', pdfBytes, {
      filename: 'private.pdf',
      scanned: true,
    });
    expect(pdfUpload.statusCode, pdfUpload.body).toBe(202);
    const pdfBody = pdfUpload.json<{ docId: string; uploadUrl: string }>();
    expect(pdfBody.uploadUrl).toMatch(/^\/api\/v1\/files\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const meta = await pool.query<{ scanned: boolean }>(
      'select scanned from api.document_meta where doc_id=$1',
      [pdfBody.docId],
    );
    expect(meta.rows[0]?.scanned).toBe(true);

    const fileRes = await app2.inject({ method: 'GET', url: pdfBody.uploadUrl });
    expect(fileRes.statusCode, fileRes.body).toBe(200);
    expect(fileRes.headers['content-type']).toMatch(/^application\/pdf/);
    expect(Buffer.compare(fileRes.rawPayload, pdfBytes)).toBe(0);

    const tamperedUrl = `${pdfBody.uploadUrl.slice(0, -1)}${pdfBody.uploadUrl.endsWith('A') ? 'B' : 'A'}`;
    const tampered = await app2.inject({ method: 'GET', url: tamperedUrl });
    expect(tampered.statusCode).toBe(401);
    expect(tampered.json()).toMatchObject({ error: { code: 'UNAUTHORIZED', retryable: false } });

    clock = new Date(clock.getTime() + 301_000);
    const expired = await app2.inject({ method: 'GET', url: pdfBody.uploadUrl });
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });

  // ------------------------------------------------------------ AC4

  it(
    'AC4 文本请求恰好 8 MB 受理、多一字节 413 PAYLOAD_TOO_LARGE',
    async () => {
      const { app } = makeApp();
      const user = newUser('ac4text');
      const courseId = await createCourse(app, user);
      const eightMb = 8 * 1024 * 1024;
      expect(MAX_TEXT_BYTES).toBe(eightMb);
      const prefix = '{"examsText":"';
      const suffix = '"}';
      const padding = eightMb - Buffer.byteLength(prefix) - Buffer.byteLength(suffix);
      expect(padding).toBeGreaterThan(0);
      const exact = `${prefix}${'a'.repeat(padding)}${suffix}`;
      expect(Buffer.byteLength(exact, 'utf8')).toBe(eightMb);
      const over = `${prefix}${'a'.repeat(padding + 1)}${suffix}`;
      expect(Buffer.byteLength(over, 'utf8')).toBe(eightMb + 1);

      const ok = await app.inject({
        method: 'POST',
        url: `/api/v1/courses/${courseId}/ingest`,
        headers: { ...auth(user), 'content-type': 'application/json' },
        payload: exact,
      });
      expect(ok.statusCode, ok.body.slice(0, 300)).toBe(202);
      expect(ok.json<{ jobId: string }>().jobId).toMatch(/^j_/);

      const tooLarge = await app.inject({
        method: 'POST',
        url: `/api/v1/courses/${courseId}/ingest`,
        headers: { ...auth(user), 'content-type': 'application/json' },
        payload: over,
      });
      expect(tooLarge.statusCode).toBe(413);
      expect(tooLarge.json()).toMatchObject({
        error: { code: 'PAYLOAD_TOO_LARGE', retryable: false },
      });
    },
    120_000,
  );

  it(
    'AC4 multipart 单文件恰好 200 MB 受理、多一字节 413 PAYLOAD_TOO_LARGE',
    async () => {
      let putCount = 0;
      let putBytes = 0;
      const store: ObjectStore = {
        async put(_key, body) {
          putCount += 1;
          putBytes = body.byteLength;
        },
        async get() {
          return null;
        },
        async delete() {},
        async list() {
          return [];
        },
        async deleteMany() {},
      };
      const { app } = makeApp({ store });
      const user = newUser('ac4file');
      const courseId = await createCourse(app, user);
      expect(courseId).toBeTruthy();

      async function send(size: number) {
        const boundary = `----examgraph${randomUUID().replace(/-/g, '')}`;
        const file = Buffer.alloc(size, 0x20);
        const body = multipartParts(boundary, [
          { name: 'kind', data: 'pdf' },
          { name: 'file', filename: 'large.pdf', data: file },
        ]);
        return app.inject({
          method: 'POST',
          url: `/api/v1/courses/${courseId}/documents`,
          headers: {
            ...auth(user),
            'content-type': `multipart/form-data; boundary=${boundary}`,
          },
          payload: body,
        });
      }

      const exact = await send(MAX_FILE_BYTES);
      expect(MAX_FILE_BYTES).toBe(200 * 1024 * 1024);
      expect(exact.statusCode, exact.body.slice(0, 300)).toBe(202);
      expect(exact.json<{ docId: string }>().docId).toMatch(/^d_/);
      expect(putCount).toBe(1);
      expect(putBytes).toBe(MAX_FILE_BYTES);

      const over = await send(200 * 1024 * 1024 + 1);
      expect(over.statusCode, over.body.slice(0, 300)).toBe(413);
      expect(over.json()).toMatchObject({
        error: { code: 'PAYLOAD_TOO_LARGE', retryable: false },
      });
      expect(putCount).toBe(1);
    },
    180_000,
  );

  // ------------------------------------------------------------ AC1 / AC2

  it('AC1 带 Last-Event-ID 的鉴权重连补发断线事件且续传不重不漏，跨账号拒绝', async () => {
    const { app } = makeApp();
    const userA = newUser('ac1a');
    const userB = newUser('ac1b');
    const courseA = await createCourse(app, userA);
    await createCourse(app, userB, 'B 的课程');
    const ingestRes = await ingest(app, userA, courseA, { examsText: '范围标记' });
    expect(ingestRes.statusCode, ingestRes.body).toBe(202);
    const jobId = ingestRes.json<{ jobId: string }>().jobId;

    const base = await listen(app);
    const sseUrl = `${base}/api/v1/jobs/${jobId}/events`;

    // 连接 B 账号的直接读取先验证越权
    const forbidden = await fetch(sseUrl, { headers: { ...auth(userB), 'Last-Event-ID': '0' } });
    expect(forbidden.status).toBe(404);
    expect(forbidden.headers.get('content-type')).toMatch(/application\/json/);
    expect(await forbidden.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    const anonymous = await fetch(sseUrl);
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });

    // 断线前已持久化 seq 1..3
    await pool.query(
      `insert into public.job_events(job_id,seq,type,payload) values
       ($1,1,'stage',$2::jsonb),
       ($1,2,'stage',$3::jsonb),
       ($1,3,'warning',$4::jsonb)`,
      [
        jobId,
        JSON.stringify({ stage: 'S1', status: 'running', progress: 0.1 }),
        JSON.stringify({ stage: 'S2', status: 'running', progress: 0.3 }),
        JSON.stringify({ code: 'W1', message: '已知告警' }),
      ],
    );

    const first = await openSse(sseUrl, { ...auth(userA), 'Last-Event-ID': '1' });
    expect(first.status).toBe(200);
    expect(first.contentType).toMatch(/^text\/event-stream/);
    await first.waitFor((frames) => frames.filter((f) => f.kind === 'event').length >= 2);
    expect(first.frames.filter((f) => f.kind === 'event').map((f) => f.id)).toEqual(['2', '3']);

    // 断线/在线期间新产生 seq 4
    await pool.query(
      `insert into public.job_events(job_id,seq,type,payload) values($1,4,'checkpoint',$2::jsonb)`,
      [
        jobId,
        JSON.stringify({ stage: 'S3', payload: { ok: true }, usage: { prompt: 1, completion: 2 } }),
      ],
    );
    await first.waitFor((frames) => frames.filter((f) => f.kind === 'event').length >= 3);
    first.close();

    // 再断线重连：Last-Event-ID=3 只补发 seq 4，不重复 2/3
    const second = await openSse(sseUrl, { ...auth(userA), 'Last-Event-ID': '3' });
    await second.waitFor((frames) => frames.some((f) => f.kind === 'event'));
    await sleep(80);
    second.close();
    const secondEvents = second.frames.filter((f) => f.kind === 'event');
    expect(secondEvents.map((f) => f.id)).toEqual(['4']);

    // 从未携带 Last-Event-ID 的首次连接从 seq 1 全量重放，且与原始 job_events 逐项一致
    const full = await openSse(sseUrl, auth(userA));
    await full.waitFor((frames) => frames.filter((f) => f.kind === 'event').length >= 4);
    await sleep(50);
    full.close();
    const allEvents = full.frames.filter((f) => f.kind === 'event');
    expect(allEvents.map((f) => f.id)).toEqual(['1', '2', '3', '4']);
    const rows = await pool.query<{ seq: number; type: string; payload: unknown }>(
      'select seq, type, payload from public.job_events where job_id=$1 order by seq asc',
      [jobId],
    );
    expect(allEvents).toHaveLength(rows.rows.length);
    for (let i = 0; i < rows.rows.length; i += 1) {
      const row = rows.rows[i]!;
      const frame = allEvents[i]!;
      expect(frame.id).toBe(String(row.seq));
      expect(frame.event).toBe(row.type);
      expect(JSON.parse(frame.data ?? 'null')).toEqual(row.payload);
    }

    // 新增一个结构不合法的持久化事件：SSE 先过 Zod，跳过该行但继续发送后续合法事件
    await pool.query(
      `insert into public.job_events(job_id,seq,type,payload) values
       ($1,5,'stage',$2::jsonb),
       ($1,6,'warning',$3::jsonb)`,
      [jobId, JSON.stringify({ status: 'missing-stage' }), JSON.stringify({ code: 'W2', message: 'ok' })],
    );
    const filtered = await openSse(sseUrl, { ...auth(userA), 'Last-Event-ID': '4' });
    await filtered.waitFor((frames) => frames.some((f) => f.kind === 'event' && f.id === '6'));
    await sleep(60);
    filtered.close();
    const filteredEvents = filtered.frames.filter((f) => f.kind === 'event');
    expect(filteredEvents.map((f) => f.id)).toEqual(['6']);
  });

  it('AC2 空闲 SSE 按间隔发送 : ping 注释心跳，不占业务事件序号', async () => {
    const { app } = makeApp({ sseHeartbeatMs: 150, ssePollMs: 20 });
    const user = newUser('ac2');
    const courseId = await createCourse(app, user);
    const ingestRes = await ingest(app, user, courseId);
    expect(ingestRes.statusCode).toBe(202);
    const jobId = ingestRes.json<{ jobId: string }>().jobId;
    const base = await listen(app);
    const sseUrl = `${base}/api/v1/jobs/${jobId}/events`;

    const client = await openSse(sseUrl, auth(user));
    expect(client.status).toBe(200);
    await client.waitFor(
      (frames) => frames.filter((f) => f.kind === 'heartbeat').length >= 2,
      3000,
    );
    const heartbeats = client.frames.filter((f) => f.kind === 'heartbeat');
    expect(heartbeats[0]?.raw).toBe(': ping');
    expect(heartbeats[1]?.raw).toBe(': ping');
    const gap = (heartbeats[1]?.at ?? 0) - (heartbeats[0]?.at ?? 0);
    expect(gap).toBeGreaterThanOrEqual(100);
    expect(gap).toBeLessThan(600);
    expect(client.frames.filter((f) => f.kind === 'event')).toHaveLength(0);

    await pool.query(
      `insert into public.job_events(job_id,seq,type,payload) values($1,1,'stage',$2::jsonb)`,
      [jobId, JSON.stringify({ stage: 'S1', status: 'running', progress: 0 })],
    );
    await client.waitFor((frames) => frames.some((f) => f.kind === 'event' && f.id === '1'));
    await pool.query(
      `insert into public.job_events(job_id,seq,type,payload) values($1,2,'warning',$2::jsonb)`,
      [jobId, JSON.stringify({ code: 'W', message: '事件后继续' })],
    );
    await client.waitFor((frames) => frames.some((f) => f.kind === 'event' && f.id === '2'));
    // 心跳在业务事件前后持续出现且从未写入 id: 行
    await client.waitFor(
      (frames) => frames.filter((f) => f.kind === 'heartbeat').length >= 3,
      3000,
    );
    client.close();
    const events = client.frames.filter((f) => f.kind === 'event');
    expect(events.map((f) => f.id)).toEqual(['1', '2']);
    expect(client.frames.filter((f) => f.kind === 'heartbeat').every((f) => !f.raw.includes('id:'))).toBe(
      true,
    );
  });

  // ------------------------------------------------------------ AC5

  it('AC5 双账号隔离：图谱/布局/位图/状态/事件/SSE 越权 404，应用角色 RLS 行隔离', async () => {
    const { app, store } = makeApp();
    const userA = newUser('ac5a');
    const userB = newUser('ac5b');
    const courseA = await createCourse(app, userA, 'A 私有课');
    const courseB = await createCourse(app, userB, 'B 私有课');

    const pdfBytes = makePdf([{ text: 'marker A page text', size: 12, x: 20, y: 150 }]);
    const upload = await uploadDocument(app, userA, courseA, 'pdf', pdfBytes, {
      filename: 'a.pdf',
    });
    expect(upload.statusCode, upload.body).toBe(202);
    const docIdA = upload.json<{ docId: string }>().docId;

    await seedGraph(courseA, simpleGraph(courseA, 'A 的私有图谱'));
    const layout: DocPage = {
      docId: docIdA,
      page: 1,
      kind: 'pdf',
      width: 300,
      height: 200,
      hasTextLayer: true,
      blocks: [{ id: 'L1', kind: 'text', text: 'marker A private layout', order: 0 }],
    };
    await pool.query(`insert into public.doc_pages(doc_id,page,layout) values($1,1,$2::jsonb)`, [
      docIdA,
      JSON.stringify(layout),
    ]);
    const bitmap = Buffer.from('RIFFxxxxWEBPmarkerA');
    await store.put(pageBitmapKey(courseA, docIdA, 1), bitmap);
    await seedNode('nA', courseA);
    await seedQuiz(
      makeQuizItem({
        id: 'qA',
        courseId: courseA,
        chapterId: 'ch1',
        nodeId: 'nA',
        qtype: 'single_choice',
        stem: 'A 私有题',
        options: [
          { key: 'A', text: '甲' },
          { key: 'B', text: '乙' },
        ],
        answerKey: 'A',
        explanation: 'A 解析',
      }),
    );
    const stateRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/state`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({ target: 90 }),
    });
    expect(stateRes.statusCode).toBe(200);
    const ingestRes = await ingest(app, userA, courseA);
    expect(ingestRes.statusCode).toBe(202);
    const jobA = ingestRes.json<{ jobId: string }>().jobId;
    await pool.query(
      `insert into public.job_events(job_id,seq,type,payload) values($1,1,'warning',$2::jsonb)`,
      [jobA, JSON.stringify({ code: 'PRIVATE_EVENT', message: 'A 私有事件' })],
    );
    await pool.query(
      `insert into public.user_node_state(user_id,course_id,node_id,p,source) values($1,$2,$3,0.5,'quiz')`,
      [userA, courseA, 'nA'],
    );
    await pool.query(
      `insert into public.learning_events(user_id,course_id,node_id,mode,action,seconds,at)
       values($1,$2,$3,'read','open',1,now())`,
      [userA, courseA, 'nA'],
    );

    // 授权用户 A 全部可读
    expect((await app.inject({ method: 'GET', url: `/api/v1/courses/${courseA}/graph`, headers: auth(userA) })).statusCode).toBe(200);
    expect(
      (await app.inject({ method: 'GET', url: `/api/v1/courses/${courseA}/doc-pages?docId=${docIdA}&page=1`, headers: auth(userA) })).statusCode,
    ).toBe(200);
    const bitmapResA = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/pages/${docIdA}/1.png`,
      headers: auth(userA),
    });
    expect(bitmapResA.statusCode).toBe(200);
    expect(bitmapResA.headers['content-type']).toMatch(/^image\/webp/);
    expect(Buffer.compare(bitmapResA.rawPayload, bitmap)).toBe(0);

    // B 读取 A 的任何私有资源均 404，且不泄漏内容
    const crossChecks: {
      method: 'GET' | 'POST' | 'DELETE';
      url: string;
      payload?: unknown;
    }[] = [
      { method: 'GET', url: `/api/v1/courses/${courseA}/graph` },
      { method: 'GET', url: `/api/v1/courses/${courseA}/doc-pages?docId=${docIdA}&page=1` },
      { method: 'GET', url: `/api/v1/courses/${courseA}/pages/${docIdA}/1.png` },
      { method: 'GET', url: `/api/v1/courses/${courseA}/quiz` },
      { method: 'GET', url: `/api/v1/courses/${courseA}/state` },
      { method: 'POST', url: `/api/v1/courses/${courseA}/state`, payload: { target: 60 } },
      { method: 'POST', url: `/api/v1/courses/${courseA}/events`, payload: [] },
      { method: 'DELETE', url: `/api/v1/jobs/${jobA}` },
      { method: 'GET', url: `/api/v1/jobs/${jobA}/events` },
    ];
    for (const check of crossChecks) {
      const res = await app.inject({
        method: check.method,
        url: check.url,
        headers: {
          ...auth(userB),
          ...(check.payload === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(check.payload === undefined ? {} : { payload: JSON.stringify(check.payload) }),
      });
      expect(res.statusCode, `${check.method} ${check.url} -> ${res.body}`).toBe(404);
      expect(res.body).not.toContain('marker');
      expect(res.json()).toMatchObject({ error: { code: 'NOT_FOUND', retryable: false } });
    }
    const bState = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseB}/state`,
      headers: auth(userB),
    });
    expect(bState.statusCode).toBe(200);
    expect(bState.json<{ courseId: string }>().courseId).toBe(courseB);

    // 应用角色 examgraph_app + app.user_id 下检查行级隔离
    const client = await pool.connect();
    let rolledBack = false;
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE examgraph_app');

      await client.query("select set_config('app.user_id', $1, true)", [userA]);
      const aCourses = await client.query<{ id: string }>('select id from public.courses order by id');
      expect(aCourses.rows.map((r) => r.id)).toEqual([courseA]);
      const aDocs = await client.query<{ id: string }>('select id from public.documents');
      expect(aDocs.rows.map((r) => r.id)).toEqual([docIdA]);
      const aGraphs = await client.query<{ course_id: string }>('select course_id from api.course_graphs');
      expect(aGraphs.rows.map((r) => r.course_id)).toEqual([courseA]);
      const aEvents = await client.query<{ job_id: string }>('select job_id from public.job_events');
      expect(aEvents.rows.map((r) => r.job_id)).toEqual([jobA]);
      const aPayloads = await client.query<{ id: string }>('select id from api.quiz_payloads');
      expect(aPayloads.rows.map((r) => r.id)).toEqual(['qA']);
      const aState = await client.query<{ course_id: string }>('select course_id from api.user_study_state');
      expect(aState.rows.map((r) => r.course_id)).toEqual([courseA]);
      const aMeta = await client.query<{ doc_id: string }>('select doc_id from api.document_meta');
      expect(aMeta.rows.map((r) => r.doc_id)).toEqual([docIdA]);
      const aUsers = await client.query<{ id: string }>('select id from public.users');
      expect(aUsers.rows.map((r) => r.id)).toEqual([userA]);
      expect((await client.query('select doc_id from public.doc_pages')).rows).toEqual([{ doc_id: docIdA }]);
      expect((await client.query<{ id: string }>('select id from public.nodes')).rows.map((r) => r.id)).toEqual(['nA']);
      expect((await client.query<{ id: string }>('select id from public.quiz_items')).rows.map((r) => r.id)).toEqual(['qA']);
      expect((await client.query<{ node_id: string }>('select node_id from public.user_node_state')).rows).toEqual([{ node_id: 'nA' }]);
      expect((await client.query<{ n: number }>('select count(*)::int as n from public.learning_events')).rows[0]?.n).toBe(1);
      expect((await client.query<{ id: string }>('select id from public.jobs')).rows.map((r) => r.id)).toEqual([jobA]);

      await client.query("select set_config('app.user_id', $1, true)", [userB]);
      const bCourses = await client.query<{ id: string }>('select id from public.courses order by id');
      expect(bCourses.rows.map((r) => r.id)).toEqual([courseB]);
      expect((await client.query('select id from public.documents')).rows).toEqual([]);
      expect((await client.query('select doc_id from public.doc_pages')).rows).toEqual([]);
      expect((await client.query('select id from public.nodes')).rows).toEqual([]);
      expect((await client.query('select id from public.quiz_items')).rows).toEqual([]);
      expect((await client.query('select node_id from public.user_node_state')).rows).toEqual([]);
      expect((await client.query('select id from public.learning_events')).rows).toEqual([]);
      expect((await client.query('select id from public.jobs')).rows).toEqual([]);
      expect((await client.query('select course_id from api.course_graphs')).rows).toEqual([]);
      expect((await client.query('select job_id from public.job_events')).rows).toEqual([]);
      expect((await client.query('select id from api.quiz_payloads')).rows).toEqual([]);
      expect((await client.query('select course_id from api.user_study_state')).rows).toEqual([]);
      expect((await client.query('select doc_id from api.document_meta')).rows).toEqual([]);

      await client.query("select set_config('app.user_id', '', true)");
      expect((await client.query('select id from public.courses')).rows).toEqual([]);
      await client.query('ROLLBACK');
      rolledBack = true;
    } finally {
      if (!rolledBack) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // 忽略回滚异常，避免污染连接池
        }
      }
      client.release();
    }
  });

  it('AC5 按用户限流：5/天创建、3/小时 ingest、60/分一般接口返回 429', async () => {
    // 5/天
    const { app: createApp } = makeApp();
    const createUser = newUser('rlcreate');
    for (let i = 0; i < 5; i += 1) {
      await createCourse(createApp, createUser, `课程 ${i}`);
    }
    const sixth = await createApp.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { ...auth(createUser), 'content-type': 'application/json' },
      payload: JSON.stringify({ name: '第 6 门', licenseAck: true }),
    });
    expect(sixth.statusCode).toBe(429);
    const sixthBody = sixth.json<{
      error: { code: string; retryable: boolean; details: { bucket: string; limit: number; retryAfterSeconds: number } };
    }>();
    expect(sixthBody).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
        retryable: true,
        details: { bucket: 'courseCreate', limit: 5 },
      },
    });
    expect(sixthBody.error.details.retryAfterSeconds).toBeGreaterThan(0);
    expect(sixth.headers['retry-after']).toBe(String(sixthBody.error.details.retryAfterSeconds));

    // 3/小时 ingest
    const { app: ingestApp } = makeApp();
    const ingestUser = newUser('rlingest');
    const ingestCourse = await createCourse(ingestApp, ingestUser);
    for (let i = 0; i < 3; i += 1) {
      const res = await ingest(ingestApp, ingestUser, ingestCourse, { examsText: `第 ${i} 次` });
      expect(res.statusCode, res.body).toBe(202);
    }
    const fourth = await ingest(ingestApp, ingestUser, ingestCourse, { examsText: '第 4 次' });
    expect(fourth.statusCode).toBe(429);
    expect(fourth.json()).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
        retryable: true,
        details: { bucket: 'courseIngest', limit: 3 },
      },
    });
    const jobCount = await pool.query<{ n: number }>(
      'select count(*)::int as n from public.jobs where course_id=$1',
      [ingestCourse],
    );
    expect(jobCount.rows[0]?.n).toBe(3);

    // 60/分一般接口
    const { app: generalApp } = makeApp();
    const generalUser = newUser('rlgeneral');
    await createCourse(generalApp, generalUser);
    for (let i = 0; i < 60; i += 1) {
      const res = await generalApp.inject({
        method: 'GET',
        url: '/api/v1/courses',
        headers: auth(generalUser),
      });
      expect(res.statusCode, `第 ${i + 1} 次：${res.body}`).toBe(200);
    }
    const over = await generalApp.inject({
      method: 'GET',
      url: '/api/v1/courses',
      headers: auth(generalUser),
    });
    expect(over.statusCode).toBe(429);
    expect(over.json()).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
        retryable: true,
        details: { bucket: 'general', limit: 60 },
      },
    });
  });

  it('AC5 pino 默认 logger 脱敏：请求正文、文本与答案标记不出现在日志', async () => {
    const lines: string[] = [];
    const { app } = makeApp({
      logStream: {
        write(msg: string) {
          lines.push(msg);
        },
      },
    });
    const user = newUser('log');
    const marker = `SECRET_MARKER_${randomUUID()}`;
    const courseId = await createCourse(app, user, `${marker} 课程名`);
    const res = await ingest(app, user, courseId, { examsText: marker, scopeText: marker });
    expect(res.statusCode).toBe(202);
    // 触发一个业务错误与一次带敏感字段的显式日志探针
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/courses',
      headers: { ...auth(user), 'content-type': 'application/json' },
      payload: JSON.stringify({ name: marker, licenseAck: false }),
    });
    expect(bad.statusCode).toBe(400);
    app.log.info(
      {
        examsText: marker,
        scopeText: marker,
        answer: marker,
        req: { headers: { authorization: `Bearer ${user}` } },
      },
      'redaction_probe',
    );
    app.log.info(
      {
        body: { examsText: marker, homeworkText: marker, stem: marker, answer: marker, explanation: marker },
      },
      'redaction_probe_nested',
    );
    await sleep(50);
    const logs = lines.join('\n');
    expect(logs).toContain('redaction_probe');
    expect(logs).toContain('redaction_probe_nested');
    expect(logs).toContain('[REDACTED]');
    expect(logs).not.toContain(marker);
    expect(logs).not.toContain(`Bearer ${user}`);
  });

  it('AC5 月额度耗尽返回 422 与恢复时间，重置后恢复', async () => {
    const clock = new Date('2026-12-15T10:00:00.000Z');
    const { app } = makeApp({
      now: () => clock,
      quota: { monthlyTokens: 100, monthlyChars: 50 },
    });
    const user = newUser('quota');
    const courseId = await createCourse(app, user);
    const month = monthKey(clock);
    const resetsAt = quotaResetAt(clock);
    expect(month).toBe('2026-12');
    expect(resetsAt).toBe('2027-01-01T00:00:00.000Z');

    await pool.query(
      `insert into api.monthly_usage(user_id,month,tokens,chars) values($1,$2,100,0)`,
      [user, month],
    );
    const tokenExceeded = await ingest(app, user, courseId);
    expect(tokenExceeded.statusCode).toBe(422);
    const tokenBody = tokenExceeded.json<{ error: { code: string; retryable: boolean; message: string; details: { resetsAt: string; kind: string; used: number; limit: number } } }>();
    expect(tokenBody).toMatchObject({
      error: {
        code: 'TOKEN_BUDGET_EXCEEDED',
        retryable: true,
        details: { kind: 'tokens', used: 100, limit: 100, resetsAt },
      },
    });
    expect(tokenBody.error.message).toContain(resetsAt);

    await pool.query(`update api.monthly_usage set tokens=0, chars=50 where user_id=$1 and month=$2`, [
      user,
      month,
    ]);
    const ttsExceeded = await ingest(app, user, courseId);
    expect(ttsExceeded.statusCode).toBe(422);
    const ttsBody = ttsExceeded.json<{ error: { code: string; retryable: boolean; message: string; details: { resetsAt: string; kind: string } } }>();
    expect(ttsBody).toMatchObject({
      error: {
        code: 'TTS_BUDGET_EXCEEDED',
        retryable: true,
        details: { kind: 'chars', resetsAt },
      },
    });
    expect(ttsBody.error.message).toContain(resetsAt);

    await pool.query(`update api.monthly_usage set chars=0 where user_id=$1 and month=$2`, [
      user,
      month,
    ]);
    const ok = await ingest(app, user, courseId);
    expect(ok.statusCode, ok.body).toBe(202);
  });

  // ------------------------------------------------------------ AC6

  it('AC6 诊断取题投影、服务端判分（显式/默认容差）与状态保存读回', async () => {
    const { app } = makeApp();
    const userA = newUser('ac6a');
    const userB = newUser('ac6b');
    const courseA = await createCourse(app, userA, '诊断课');
    const courseA2 = await createCourse(app, userA, '另一门课');
    const courseB = await createCourse(app, userB, '别人的课');
    await seedNode('n1', courseA, 'ch1');
    await seedNode('n2', courseA, 'ch2');
    await seedNode('nOther', courseA2, 'ch1');
    await seedNode('nB', courseB, 'ch1');

    const q1 = makeQuizItem({
      id: 'q1',
      courseId: courseA,
      chapterId: 'ch1',
      nodeId: 'n1',
      qtype: 'single_choice',
      stem: '单选题干',
      options: [
        { key: 'A', text: '选项 A' },
        { key: 'B', text: '选项 B' },
        { key: 'C', text: '选项 C' },
        { key: 'D', text: '选项 D' },
      ],
      answerKey: 'B',
      explanation: '因为选 B',
    });
    const q2 = makeQuizItem({
      id: 'q2',
      courseId: courseA,
      chapterId: 'ch1',
      nodeId: 'n1',
      qtype: 'numeric_fill',
      stem: '默认容差数值题',
      answerKey: '-200',
      explanation: '默认容差解析',
    });
    const q3 = makeQuizItem({
      id: 'q3',
      courseId: courseA,
      chapterId: 'ch2',
      nodeId: 'n2',
      qtype: 'numeric_fill',
      stem: '显式容差数值题',
      answerKey: '100',
      numericTolerance: 5,
      explanation: '显式容差解析',
    });
    const q4 = makeQuizItem({
      id: 'q4',
      courseId: courseA,
      chapterId: 'ch1',
      nodeId: 'n1',
      qtype: 'single_choice',
      stem: '自检题',
      options: [
        { key: 'A', text: '对' },
        { key: 'B', text: '错' },
      ],
      answerKey: 'A',
      explanation: '自检解析',
      usage: 'selfcheck',
    });
    const qOther = makeQuizItem({
      id: 'qOther',
      courseId: courseA2,
      chapterId: 'ch1',
      nodeId: 'nOther',
      qtype: 'single_choice',
      stem: '另一门课的题',
      options: [
        { key: 'A', text: '甲' },
        { key: 'B', text: '乙' },
      ],
      answerKey: 'A',
      explanation: '不应出现在本课',
    });
    const qB = makeQuizItem({
      id: 'qB',
      courseId: courseB,
      chapterId: 'ch1',
      nodeId: 'nB',
      qtype: 'single_choice',
      stem: '他课私题',
      options: [
        { key: 'A', text: '甲' },
        { key: 'B', text: '乙' },
      ],
      answerKey: 'B',
      explanation: '他课解析',
    });
    for (const item of [q1, q2, q3, q4, qOther, qB]) await seedQuiz(item);

    // usage + chapter 取题，投影省略三个敏感字段
    const quizRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/quiz?usage=diagnostic&chapter=ch1`,
      headers: auth(userA),
    });
    expect(quizRes.statusCode, quizRes.body).toBe(200);
    const items = quizRes.json<Record<string, unknown>[]>();
    expect(Array.isArray(items)).toBe(true);
    expect(items.map((it) => it['id'])).toEqual(['q1', 'q2']);
    for (const item of items) {
      expect(Object.hasOwn(item, 'answerKey')).toBe(false);
      expect(Object.hasOwn(item, 'explanation')).toBe(false);
      expect(Object.hasOwn(item, 'numericTolerance')).toBe(false);
    }
    expect(quizRes.body).not.toContain('answerKey');
    expect(quizRes.body).not.toContain('explanation');
    expect(quizRes.body).not.toContain('numericTolerance');
    expect(items[0]).toMatchObject({
      id: 'q1',
      courseId: courseA,
      chapterId: 'ch1',
      nodeId: 'n1',
      qtype: 'single_choice',
      usage: 'diagnostic',
      trustTier: 'human_verified',
    });

    const selfcheck = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/quiz?usage=selfcheck`,
      headers: auth(userA),
    });
    expect(selfcheck.statusCode).toBe(200);
    expect(selfcheck.json<{ id: string }[]>().map((it) => it.id)).toEqual(['q4']);

    const byNode = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/quiz?nodeId=n2`,
      headers: auth(userA),
    });
    expect(byNode.json<{ id: string }[]>().map((it) => it.id)).toEqual(['q3']);

    const all = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/quiz`,
      headers: auth(userA),
    });
    expect(all.json<{ id: string }[]>().map((it) => it.id).sort()).toEqual(['q1', 'q2', 'q3', 'q4']);

    const badUsage = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/quiz?usage=exam`,
      headers: auth(userA),
    });
    expect(badUsage.statusCode).toBe(400);
    expect(badUsage.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });

    const crossQuiz = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/quiz`,
      headers: auth(userB),
    });
    expect(crossQuiz.statusCode).toBe(404);

    // 服务端判分：单选、判断/数值默认容差与显式容差
    async function gradeItem(userId: string, itemId: string, answer: string) {
      return app.inject({
        method: 'POST',
        url: '/api/v1/grade',
        headers: { ...auth(userId), 'content-type': 'application/json' },
        payload: JSON.stringify({ itemId, answer }),
      });
    }
    const g1 = await gradeItem(userA, 'q1', 'B');
    expect(g1.statusCode, g1.body).toBe(200);
    expect(g1.json()).toEqual({ correct: true, explanation: '因为选 B' });
    expect((await gradeItem(userA, 'q1', 'C')).json()).toEqual({
      correct: false,
      explanation: '因为选 B',
    });

    // 默认容差 max(0.01, |-200|*0.01) = 2
    expect((await gradeItem(userA, 'q2', '-201.5')).json()).toEqual({
      correct: true,
      explanation: '默认容差解析',
    });
    expect((await gradeItem(userA, 'q2', '-202.5')).json()).toEqual({
      correct: false,
      explanation: '默认容差解析',
    });
    expect((await gradeItem(userA, 'q2', '不是数字')).json()).toEqual({
      correct: false,
      explanation: '默认容差解析',
    });

    // 显式容差 5
    expect((await gradeItem(userA, 'q3', '104.9')).json()).toEqual({
      correct: true,
      explanation: '显式容差解析',
    });
    expect((await gradeItem(userA, 'q3', '105.1')).json()).toEqual({
      correct: false,
      explanation: '显式容差解析',
    });

    // 隔离：B 不能判 A 的题，也不能取他课私题
    const crossGrade = await gradeItem(userB, 'q1', 'B');
    expect(crossGrade.statusCode).toBe(404);
    expect(crossGrade.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });

    const badGrade = await app.inject({
      method: 'POST',
      url: '/api/v1/grade',
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({ itemId: 'q1' }),
    });
    expect(badGrade.statusCode).toBe(400);
    expect(badGrade.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });

    // 状态默认值读回
    const initialRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/state`,
      headers: auth(userA),
    });
    expect(initialRes.statusCode, initialRes.body).toBe(200);
    expect(initialRes.json()).toMatchObject({
      schemaVersion: 2,
      courseId: courseA,
      target: 80,
      dailyBudget: [],
      nodeStates: {},
      done: [],
      edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
      params: {},
      progress: {},
    });

    // 增量写状态
    const patch1 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/state`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({
        target: 90,
        dailyBudget: [{ date: '2026-12-16', minutes: 120 }],
        nodeStates: {
          n1: { p: 0.4, source: 'quiz', updatedAt: '2026-12-15T10:00:00.000Z' },
        },
        done: ['n1'],
        progress: { n1: { mode: 'read', sectionId: 's1', scrollY: 12 } },
        edits: { nodes: { n1: { minutes: 15 } }, forcedInclude: ['n2'] },
      }),
    });
    expect(patch1.statusCode, patch1.body).toBe(200);
    const state1 = patch1.json<Record<string, unknown>>();
    expect(state1).toMatchObject({
      schemaVersion: 2,
      courseId: courseA,
      target: 90,
      dailyBudget: [{ date: '2026-12-16', minutes: 120 }],
      done: ['n1'],
      edits: { nodes: { n1: { minutes: 15 } }, forcedInclude: ['n2'] },
      progress: { n1: { mode: 'read', sectionId: 's1', scrollY: 12 } },
    });
    expect(state1['nodeStates']).toMatchObject({
      n1: { p: 0.4, source: 'quiz', updatedAt: '2026-12-15T10:00:00.000Z' },
    });

    const patch2 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/state`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({
        dailyBudget: [{ date: '2026-12-17', minutes: 60 }],
        examDate: '2026-12-20',
        scopeText: '第 1–4 章全部；重点：CIDR 子网划分',
        nodeStates: {
          n2: { p: 0.7, source: 'manual', updatedAt: '2026-12-15T11:00:00.000Z' },
        },
        done: ['n2'],
        edits: { edges: { e1: { action: 'confirm' } } },
        params: { confusionThreshold: 0.5 },
      }),
    });
    expect(patch2.statusCode, patch2.body).toBe(200);
    const state2 = patch2.json<Record<string, unknown>>();
    expect(state2).toMatchObject({
      target: 90,
      dailyBudget: [
        { date: '2026-12-16', minutes: 120 },
        { date: '2026-12-17', minutes: 60 },
      ],
      done: ['n1', 'n2'],
      edits: {
        nodes: { n1: { minutes: 15 } },
        forcedInclude: ['n2'],
        edges: { e1: { action: 'confirm' } },
      },
      params: { confusionThreshold: 0.5 },
      examDate: '2026-12-20',
      scopeText: '第 1–4 章全部；重点：CIDR 子网划分',
    });
    expect(state2['nodeStates']).toMatchObject({
      n1: { p: 0.4 },
      n2: { p: 0.7 },
    });

    const mismatch = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/state`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({ courseId: courseA2, target: 60 }),
    });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });

    // 第二台设备/新实例读回服务端状态
    const { app: secondDevice } = makeApp();
    const readback = await secondDevice.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseA}/state`,
      headers: auth(userA),
    });
    expect(readback.statusCode).toBe(200);
    expect(readback.json()).toEqual(state2);

    const nodeStateRows = await pool.query<{ node_id: string; p: number; source: string }>(
      'select node_id, p, source from public.user_node_state where user_id=$1 order by node_id',
      [userA],
    );
    expect(nodeStateRows.rows).toEqual([
      { node_id: 'n1', p: 0.4, source: 'quiz' },
      { node_id: 'n2', p: 0.7, source: 'manual' },
    ]);

    // D4：null 清除可选字段后读回一致；非法日期 400
    const patch3 = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/state`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({ scopeText: null }),
    });
    expect(patch3.statusCode, patch3.body).toBe(200);
    expect(patch3.json()).toMatchObject({ examDate: '2026-12-20' });
    expect(patch3.json()).not.toHaveProperty('scopeText');

    const badExamDate = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/state`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify({ examDate: '2026/12/20' }),
    });
    expect(badExamDate.statusCode).toBe(400);
    expect(badExamDate.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });


    // 课程列表按账号隔离
    const listA = await app.inject({
      method: 'GET',
      url: '/api/v1/courses',
      headers: auth(userA),
    });
    expect(listA.statusCode).toBe(200);
    const listBody = listA.json<{
      courses: { id: string; name: string; status: string; createdAt: string }[];
    }>();
    expect(listBody.courses.map((c) => c.id).sort()).toEqual([courseA, courseA2].sort());
    expect(listBody.courses.every((c) => c.status === 'parsing' && typeof c.createdAt === 'string')).toBe(
      true,
    );
    const listB = await app.inject({
      method: 'GET',
      url: '/api/v1/courses',
      headers: auth(userB),
    });
    expect(listB.json<{ courses: { id: string }[] }>().courses.map((c) => c.id)).toEqual([courseB]);

    // 学习事件批量上报 204，并校验归属与节点存在
    const eventsRes = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/events`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify([
        {
          id: 'ev1',
          userId: userA,
          courseId: courseA,
          nodeId: 'n1',
          mode: 'read',
          action: 'open',
          seconds: 12,
          at: '2026-12-15T10:01:00.000Z',
        },
        {
          id: 'ev2',
          userId: userA,
          courseId: courseA,
          nodeId: 'n2',
          mode: 'practice',
          action: 'complete',
          seconds: 30,
          at: '2026-12-15T10:02:00.000Z',
        },
      ]),
    });
    expect(eventsRes.statusCode, eventsRes.body).toBe(204);
    const eventRows = await pool.query<{ n: number }>(
      'select count(*)::int as n from public.learning_events where user_id=$1 and node_id in ($2,$3)',
      [userA, 'n1', 'n2'],
    );
    expect(eventRows.rows[0]?.n).toBe(2);

    const spoofed = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/events`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify([
        {
          id: 'ev3',
          userId: userB,
          courseId: courseA,
          nodeId: 'n1',
          mode: 'read',
          action: 'open',
          seconds: 1,
          at: '2026-12-15T10:03:00.000Z',
        },
      ]),
    });
    expect(spoofed.statusCode).toBe(400);
    expect(spoofed.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });

    const unknownNode = await app.inject({
      method: 'POST',
      url: `/api/v1/courses/${courseA}/events`,
      headers: { ...auth(userA), 'content-type': 'application/json' },
      payload: JSON.stringify([
        {
          id: 'ev4',
          userId: userA,
          courseId: courseA,
          nodeId: 'nMissing',
          mode: 'read',
          action: 'open',
          seconds: 1,
          at: '2026-12-15T10:03:00.000Z',
        },
      ]),
    });
    expect(unknownNode.statusCode).toBe(400);
    expect(unknownNode.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });
  });

  // ------------------------------------------------------------ 其他契约

  it('§7.1 图谱章节筛选、页面布局与位图读取、任务取消 204', async () => {
    const { app, store } = makeApp();
    const user = newUser('misc');
    const courseId = await createCourse(app, user);

    await seedGraph(courseId);
    const graph = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/graph`,
      headers: auth(user),
    });
    expect(graph.statusCode).toBe(200);
    expect(graph.json<CourseGraph>().nodes.map((n) => n.id)).toEqual(['n1', 'n2']);

    const chapter = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/graph?chapter=ch2`,
      headers: auth(user),
    });
    expect(chapter.statusCode).toBe(200);
    const filtered = chapter.json<CourseGraph>();
    expect(filtered.nodes.map((n) => n.id)).toEqual(['n2']);
    expect(filtered.edges).toEqual([]);
    expect(filtered.chapters.map((c) => c.id)).toEqual(['ch2']);

    const missingChapter = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/graph?chapter=nope`,
      headers: auth(user),
    });
    expect(missingChapter.statusCode).toBe(404);

    const pdfBytes = makePdf([{ text: 'Layout Page', size: 12, x: 20, y: 150 }]);
    const upload = await uploadDocument(app, user, courseId, 'pdf', pdfBytes, { filename: 'p.pdf' });
    expect(upload.statusCode).toBe(202);
    const docId = upload.json<{ docId: string }>().docId;
    const layout: DocPage = {
      docId,
      page: 1,
      kind: 'pdf',
      width: 300,
      height: 200,
      hasTextLayer: true,
      blocks: [{ id: 'L1', kind: 'text', text: 'Layout Page', order: 0 }],
    };
    await pool.query('insert into public.doc_pages(doc_id,page,layout) values($1,1,$2::jsonb)', [
      docId,
      JSON.stringify(layout),
    ]);
    const pageRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=${docId}&page=1`,
      headers: auth(user),
    });
    expect(pageRes.statusCode, pageRes.body).toBe(200);
    expect(pageRes.json()).toEqual(layout);

    const badPage = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=${docId}&page=0`,
      headers: auth(user),
    });
    expect(badPage.statusCode).toBe(400);
    const missingDoc = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/doc-pages?docId=missing&page=1`,
      headers: auth(user),
    });
    expect(missingDoc.statusCode).toBe(404);

    const bitmap = Buffer.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);
    await store.put(pageBitmapKey(courseId, docId, 1), bitmap);
    const bitmapRes = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/pages/${docId}/1.png`,
      headers: auth(user),
    });
    expect(bitmapRes.statusCode).toBe(200);
    expect(bitmapRes.headers['content-type']).toMatch(/^image\/webp/);
    expect(Buffer.compare(bitmapRes.rawPayload, bitmap)).toBe(0);
    const missingBitmap = await app.inject({
      method: 'GET',
      url: `/api/v1/courses/${courseId}/pages/${docId}/2.png`,
      headers: auth(user),
    });
    expect(missingBitmap.statusCode).toBe(404);

    const ingestRes = await ingest(app, user, courseId);
    const jobId = ingestRes.json<{ jobId: string }>().jobId;
    const cancel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${jobId}`,
      headers: auth(user),
    });
    expect(cancel.statusCode).toBe(204);
    expect(cancel.body).toBe('');
    const cancelled = await pool.query<{ status: string }>(
      'select status from public.jobs where id=$1',
      [jobId],
    );
    expect(cancelled.rows[0]?.status).toBe('cancelled');
    const cancelAgain = await app.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${jobId}`,
      headers: auth(user),
    });
    expect(cancelAgain.statusCode).toBe(204);
    const missingJob = await app.inject({
      method: 'DELETE',
      url: '/api/v1/jobs/j_missing',
      headers: auth(user),
    });
    expect(missingJob.statusCode).toBe(404);

    // 缺少登录信息与未知路由统一错误体
    expect((await app.inject({ method: 'GET', url: '/api/v1/courses' })).statusCode).toBe(401);
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    const unknown = await app.inject({
      method: 'GET',
      url: '/api/v1/not-a-route',
      headers: auth(user),
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ error: { code: 'NOT_FOUND', retryable: false } });
  });
});
