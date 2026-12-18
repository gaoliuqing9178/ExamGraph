/**
 * WEB-01/WEB-02/WEB-04 e2e 证据用 mock 服务：
 * - GET /health 返回 200，供 App 启动探活；
 * - GET /api/v1/jobs/:jobId/events 模拟 §7.2 SSE，按 Last-Event-ID 递增补发；
 *   每条连接 1.5s 后主动断开，便于验证浏览器的自动重连；
 * - 课程列表/创建/文档上传/ingest/state 读写用于 WEB-02 与 WEB-04 的浏览器级验证；
 * - GET /__state 暴露内存记录（courses/documents/states）供 e2e 断言，POST /__reset 清空。
 */
import { createServer } from 'node:http';

const SSE_CLOSE_AFTER_MS = 1500;

let courseSeq = 0;
let docSeq = 0;
let jobSeq = 0;
/** @type {Array<{id:string,name:string,status:string,createdAt:string}>} */
let courses = [];
/** @type {Array<{id:string,courseId:string,kind:string}>} */
let documents = [];
/** @type {Map<string, Record<string, unknown>>} */
let states = new Map();

function resetState() {
  courseSeq = 0;
  docSeq = 0;
  jobSeq = 0;
  courses = [];
  documents = [];
  states = new Map();
}

function defaultState(courseId) {
  return {
    schemaVersion: 2,
    courseId,
    target: 80,
    dailyBudget: [],
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {},
    progress: {},
  };
}

function mergeState(prev, patch) {
  const merged = { ...prev };
  if (patch.target !== undefined) merged.target = patch.target;
  if (patch.dailyBudget !== undefined) {
    const map = new Map(prev.dailyBudget.map((entry) => [entry.date, entry]));
    for (const entry of patch.dailyBudget) map.set(entry.date, entry);
    merged.dailyBudget = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  if (patch.examDate === null) delete merged.examDate;
  else if (patch.examDate !== undefined) merged.examDate = patch.examDate;
  if (patch.scopeText === null) delete merged.scopeText;
  else if (patch.scopeText !== undefined) merged.scopeText = patch.scopeText;
  if (patch.nodeStates !== undefined) {
    merged.nodeStates = { ...prev.nodeStates, ...patch.nodeStates };
  }
  if (patch.done !== undefined) {
    merged.done = [...new Set([...prev.done, ...patch.done])];
  }
  if (patch.edits !== undefined) {
    merged.edits = {
      ...prev.edits,
      ...patch.edits,
      edges: { ...prev.edits.edges, ...(patch.edits.edges ?? {}) },
      nodes: { ...prev.edits.nodes, ...(patch.edits.nodes ?? {}) },
      diagramOverride: {
        ...prev.edits.diagramOverride,
        ...(patch.edits.diagramOverride ?? {}),
      },
    };
  }
  if (patch.params !== undefined) merged.params = { ...prev.params, ...patch.params };
  if (patch.progress !== undefined) merged.progress = { ...prev.progress, ...patch.progress };
  return merged;
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function sendJson(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function sendError(response, status, code, message) {
  sendJson(response, status, { error: { code, message, retryable: false } });
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:4274');
  const method = request.method ?? 'GET';

  if (url.pathname === '/health') {
    sendJson(response, 200, { status: 'ok', version: 'e2e' });
    return;
  }

  if (url.pathname === '/__state' && method === 'GET') {
    sendJson(response, 200, {
      courses,
      documents,
      states: Object.fromEntries(states),
    });
    return;
  }

  if (url.pathname === '/__reset' && method === 'POST') {
    resetState();
    sendJson(response, 200, { ok: true });
    return;
  }

  const stateMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/state$/u);
  if (stateMatch !== null) {
    const courseId = decodeURIComponent(stateMatch[1] ?? '');
    if (method === 'GET') {
      sendJson(response, 200, states.get(courseId) ?? defaultState(courseId));
      return;
    }
    if (method === 'POST') {
      const prev = states.get(courseId) ?? defaultState(courseId);
      const patch = JSON.parse((await readBody(request)).toString('utf8') || '{}');
      const next = mergeState(prev, patch);
      states.set(courseId, next);
      sendJson(response, 200, next);
      return;
    }
  }

  if (url.pathname === '/api/v1/courses' && method === 'GET') {
    sendJson(response, 200, { courses });
    return;
  }

  if (url.pathname === '/api/v1/courses' && method === 'POST') {
    const body = JSON.parse((await readBody(request)).toString('utf8') || '{}');
    if (typeof body.name !== 'string' || body.name.trim() === '') {
      sendError(response, 400, 'INVALID_PAYLOAD', '课程名不能为空');
      return;
    }
    if (body.licenseAck !== true) {
      sendError(response, 400, 'INVALID_PAYLOAD', '缺少许可确认');
      return;
    }
    courseSeq += 1;
    const course = {
      id: `c_${courseSeq}`,
      name: body.name.trim(),
      status: 'parsing',
      createdAt: new Date().toISOString(),
    };
    courses.unshift(course);
    sendJson(response, 201, { courseId: course.id });
    return;
  }

  const uploadMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/documents$/u);
  if (uploadMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(uploadMatch[1] ?? '');
    if (!courses.some((course) => course.id === courseId)) {
      sendError(response, 404, 'NOT_FOUND', '资源不存在');
      return;
    }
    const raw = await readBody(request);
    const text = raw.toString('latin1');
    const kindMatch = /name="kind"\r?\n\r?\n([^\r\n]+)/u.exec(text);
    const kind = kindMatch?.[1]?.trim() ?? 'unknown';
    docSeq += 1;
    const doc = { id: `d_${docSeq}`, courseId, kind };
    documents.push(doc);
    sendJson(response, 202, { docId: doc.id });
    return;
  }

  const ingestMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/ingest$/u);
  if (ingestMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(ingestMatch[1] ?? '');
    if (!courses.some((course) => course.id === courseId)) {
      sendError(response, 404, 'NOT_FOUND', '资源不存在');
      return;
    }
    await readBody(request);
    jobSeq += 1;
    sendJson(response, 202, { jobId: `j_${jobSeq}` });
    return;
  }

  const jobMatch = url.pathname.match(/^\/api\/v1\/jobs\/([^/]+)\/events$/u);
  if (jobMatch !== null) {
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });

    const last = Number(request.headers['last-event-id'] ?? '0');
    const next = Number.isFinite(last) ? last + 1 : 1;
    response.write(`event: stage\nid: ${next}\ndata: {"stage":"S3","progress":0.5}\n\n`);

    const timer = setTimeout(() => response.end(), SSE_CLOSE_AFTER_MS);
    request.on('close', () => clearTimeout(timer));
    return;
  }

  sendError(response, 404, 'NOT_FOUND', 'not found');
});

server.listen(4274, '127.0.0.1');
