/**
 * WEB-01 e2e 证据用 mock 服务：
 * - GET /health 返回 200，供 App 启动探活；
 * - GET /api/v1/jobs/:jobId/events 模拟 §7.2 SSE，按 Last-Event-ID 递增补发；
 *   每条连接 1.5s 后主动断开，便于验证浏览器的自动重连。
 */
import { createServer } from 'node:http';

const SSE_CLOSE_AFTER_MS = 1500;

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:5174');

  if (url.pathname === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ status: 'ok', version: 'e2e' }));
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

  response.writeHead(404, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: 'not found' }));
});

server.listen(5174, '127.0.0.1');
