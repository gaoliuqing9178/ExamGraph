import { describe, expect, it, vi } from 'vitest';

import { createApiClient } from './client.js';
import { ApiError } from './errors.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('API 客户端统一错误处理', () => {
  it('非 2xx 收敛为 ApiError 并触发 onError', async () => {
    const onError = vi.fn();
    const client = createApiClient({
      fetchImpl: async () => new Response('boom', { status: 500 }),
      onError,
    });

    await expect(client.get('/courses')).rejects.toBeInstanceOf(ApiError);
    expect(onError).toHaveBeenCalledTimes(1);
    const error = onError.mock.calls[0]?.[0] as ApiError;
    expect(error.status).toBe(500);
    expect(error.body).toBe('boom');
    expect(error.message).toContain('请求失败（500）');
  });

  it('网络异常收敛为 status 0 的 ApiError', async () => {
    const onError = vi.fn();
    const client = createApiClient({
      fetchImpl: async () => {
        throw new TypeError('network down');
      },
      onError,
    });

    await expect(client.get('/graph')).rejects.toBeInstanceOf(ApiError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0]?.[0] as ApiError).status).toBe(0);
  });

  it('成功响应解析为 JSON', async () => {
    const client = createApiClient({ fetchImpl: async () => jsonResponse({ ok: true }) });
    await expect(client.get<{ ok: boolean }>('/health')).resolves.toEqual({ ok: true });
  });

  it('主动取消不触发统一 toast', async () => {
    const onError = vi.fn();
    const controller = new AbortController();
    const client = createApiClient({
      fetchImpl: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
      onError,
    });

    const request = client.get('/courses', { signal: controller.signal });
    controller.abort();
    await expect(request).rejects.toThrow(/Aborted/u);
    expect(onError).not.toHaveBeenCalled();
  });

  it('health 走根 /health 而不是 /api/v1/health', async () => {
    const urls: string[] = [];
    const client = createApiClient({
      fetchImpl: async (input) => {
        urls.push(String(input));
        return jsonResponse({ status: 'ok', version: '0.1.0' });
      },
    });

    await expect(client.health()).resolves.toEqual({ status: 'ok', version: '0.1.0' });
    expect(urls).toEqual(['/health']);
  });

  it('订阅 job 事件拼出 /jobs/:jobId/events', async () => {
    const urls: string[] = [];
    const client = createApiClient({
      fetchImpl: async (input) => {
        urls.push(String(input));
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('id: 1\ndata: {}\n\n'));
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      },
    });

    const subscription = client.subscribeJobEvents('job 1', { onEvent: () => undefined });
    await vi.waitFor(() => expect(urls).toHaveLength(1));
    expect(urls[0]).toBe('/api/v1/jobs/job%201/events');
    subscription.close();
  });
});
