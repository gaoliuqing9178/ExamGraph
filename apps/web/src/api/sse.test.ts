import { describe, expect, it } from 'vitest';

import { subscribeSse, type SseEvent, type SseStatus } from './sse.js';

const encoder = new TextEncoder();

function streamResponse(chunks: string[], keepOpen = false): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        if (!keepOpen) controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}

async function waitFor(predicate: () => boolean, timeoutMs = 500): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor 超时');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('SSE 客户端', () => {
  it('解析 event/id/data 多行并忽略注释心跳', async () => {
    const events: SseEvent[] = [];
    const statuses: SseStatus[] = [];
    const subscription = subscribeSse('/events', {
      onEvent: (event) => events.push(event),
      onStatusChange: (status) => statuses.push(status),
      fetchImpl: async () =>
        streamResponse([
          ': ping\n\nevent: stage\nid: 1\ndata: {"stage":"S3"}\n\n',
          'event: warning\nid: 2\ndata: 第一行\ndata: 第二行\n\n',
        ], true),
    });

    await waitFor(() => events.length === 2);
    expect(events[0]).toEqual({ event: 'stage', id: '1', data: '{"stage":"S3"}' });
    expect(events[1]).toEqual({ event: 'warning', id: '2', data: '第一行\n第二行' });
    expect(statuses[0]).toBe('connecting');
    expect(statuses).toContain('open');
    subscription.close();
  });

  it('断线后带 Last-Event-ID 自动重连', async () => {
    const events: SseEvent[] = [];
    const headersSeen: Array<string | null> = [];
    let calls = 0;

    const subscription = subscribeSse('/jobs/j1/events', {
      retryDelayMs: 5,
      maxRetries: 3,
      onEvent: (event) => events.push(event),
      fetchImpl: async (_input, init) => {
        calls += 1;
        headersSeen.push(new Headers(init?.headers).get('last-event-id'));
        return streamResponse([`event: stage\nid: ${calls}\ndata: {"call":${calls}}\n\n`]);
      },
    });

    await waitFor(() => events.length >= 2);
    expect(headersSeen[0]).toBeNull();
    expect(headersSeen[1]).toBe('1');
    expect(events.map((event) => event.id)).toEqual(['1', '2']);
    subscription.close();
  });

  it('close 后停止重连并进入 closed', async () => {
    const statuses: SseStatus[] = [];
    let calls = 0;
    const subscription = subscribeSse('/events', {
      retryDelayMs: 5,
      maxRetries: 10,
      onEvent: () => undefined,
      onStatusChange: (status) => statuses.push(status),
      fetchImpl: async () => {
        calls += 1;
        throw new TypeError('offline');
      },
    });

    await waitFor(() => calls >= 2);
    subscription.close();
    const callsAtClose = calls;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).toBe(callsAtClose);
    expect(statuses.at(-1)).toBe('closed');
  });

  it('外部 AbortSignal 取消订阅', async () => {
    const controller = new AbortController();
    const statuses: SseStatus[] = [];
    const subscription = subscribeSse('/events', {
      signal: controller.signal,
      retryDelayMs: 5,
      onEvent: () => undefined,
      onStatusChange: (status) => statuses.push(status),
      fetchImpl: async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    });

    controller.abort();
    await waitFor(() => statuses.at(-1) === 'closed');
    expect(statuses.at(-1)).toBe('closed');
    subscription.close();
  });
});
