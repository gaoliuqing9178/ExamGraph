import { isAbortError } from './errors.js';

export interface SseEvent {
  event: string;
  /** SSE 规范：id 在后续无 id 的事件中继续沿用 */
  id: string | null;
  data: string;
}

export type SseStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface SseStatusInfo {
  /** 连续失败次数；成功建立连接后归零 */
  attempts: number;
  lastEventId: string | null;
}

export interface SseSubscribeOptions {
  onEvent: (event: SseEvent) => void;
  /** 首连时携带的游标，断线重连时自动更新 */
  lastEventId?: string;
  signal?: AbortSignal;
  /** 两次重连之间的等待时间 */
  retryDelayMs?: number;
  /** 连续失败上限，超过后进入 closed */
  maxRetries?: number;
  /** 额外请求头（如 Bearer 鉴权） */
  headers?: Record<string, string>;
  onStatusChange?: (status: SseStatus, info: SseStatusInfo) => void;
  fetchImpl?: typeof fetch;
}

export interface SseSubscription {
  close: () => void;
}

interface ParsedFrame {
  event: string;
  id: string | null;
  data: string;
}

function parseFrame(raw: string): ParsedFrame | null {
  let event = 'message';
  let id: string | null = null;
  const data: string[] = [];

  for (const line of raw.split('\n')) {
    if (line.length === 0 || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') event = value;
    else if (field === 'id') id = value;
    else if (field === 'data') data.push(value);
  }

  if (data.length === 0) return null;
  return { event, id, data: data.join('\n') };
}

/**
 * SSE 客户端（§7.2）：fetch + ReadableStream 读取，支持 Last-Event-ID 重连、
 * 15 秒注释心跳忽略与 AbortSignal 取消。
 */
export function subscribeSse(url: string, options: SseSubscribeOptions): SseSubscription {
  const fetchImpl = options.fetchImpl ?? fetch;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const maxRetries = options.maxRetries ?? 30;

  let lastEventId: string | null = options.lastEventId ?? null;
  let attempts = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const controller = new AbortController();
  const info = (): SseStatusInfo => ({ attempts, lastEventId });

  const emit = (raw: string): void => {
    const frame = parseFrame(raw);
    if (frame === null) return;
    if (frame.id !== null) lastEventId = frame.id;
    options.onEvent({ event: frame.event, id: lastEventId, data: frame.data });
  };

  const schedulerReconnect = (): void => {
    attempts += 1;
    if (attempts > maxRetries) {
      options.onStatusChange?.('closed', info());
      return;
    }
    options.onStatusChange?.('reconnecting', info());
    timer = setTimeout(() => {
      timer = null;
      void connect();
    }, retryDelayMs);
  };

  const readStream = async (response: Response): Promise<void> => {
    if (response.body === null) throw new Error('SSE 响应缺少可读流');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        emit(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
    }
  };

  const connect = async (): Promise<void> => {
    if (closed) return;
    if (attempts === 0) options.onStatusChange?.('connecting', info());

    try {
      const headers: Record<string, string> = {
        ...options.headers,
        Accept: 'text/event-stream',
      };
      if (lastEventId !== null) headers['Last-Event-ID'] = lastEventId;

      const response = await fetchImpl(url, {
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`SSE 请求失败：${response.status}`);
      if (response.body === null) throw new Error('SSE 响应缺少可读流');

      options.onStatusChange?.('open', info());
      attempts = 0;
      await readStream(response);
      if (closed) return;
      schedulerReconnect();
    } catch (error) {
      if (closed || isAbortError(error)) return;
      schedulerReconnect();
    }
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    controller.abort();
    options.onStatusChange?.('closed', info());
  };

  if (options.signal !== undefined) {
    if (options.signal.aborted) {
      close();
    } else {
      options.signal.addEventListener('abort', close, { once: true });
    }
  }

  void connect();
  return { close };
}
