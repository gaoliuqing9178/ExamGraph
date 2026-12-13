import { ApiError, isAbortError } from './errors.js';
import { subscribeSse, type SseSubscribeOptions, type SseSubscription } from './sse.js';

export interface ApiClientOptions {
  /** 默认 '/api/v1'；可传绝对地址 */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** 统一错误出口（页面层接 UI toast） */
  onError?: (error: ApiError) => void;
}

export interface HealthResponse {
  status: string;
  version: string;
}

export interface ApiClient {
  readonly baseUrl: string;
  get: <T>(path: string, init?: RequestInit) => Promise<T>;
  health: () => Promise<HealthResponse>;
  subscribeJobEvents: (jobId: string, options: SseSubscribeOptions) => SseSubscription;
}

function joinUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//u.test(path)) return path;
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const baseUrl = options.baseUrl ?? '/api/v1';
  const fetchImpl = options.fetchImpl ?? fetch;
  const onError = options.onError;

  const requestUrl = async <T>(url: string, init?: RequestInit): Promise<T> => {
    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      if (isAbortError(error)) throw error;
      const apiError = new ApiError(`请求失败：${url}`, { status: 0, url, cause: error });
      onError?.(apiError);
      throw apiError;
    }

    if (!response.ok) {
      let body: string | undefined;
      try {
        body = await response.text();
      } catch {
        body = undefined;
      }
      const apiError = new ApiError(`请求失败（${response.status}）：${url}`, {
        status: response.status,
        url,
        ...(body === undefined ? {} : { body }),
      });
      onError?.(apiError);
      throw apiError;
    }

    return (await response.json()) as T;
  };

  const request = <T>(path: string, init?: RequestInit): Promise<T> =>
    requestUrl<T>(joinUrl(baseUrl, path), init);

  const health = async (): Promise<HealthResponse> => {
    const origin = baseUrl.replace(/\/api\/v1\/?$/u, '');
    return requestUrl<HealthResponse>(`${origin}/health`);
  };

  const subscribeJobEvents = (
    jobId: string,
    sseOptions: SseSubscribeOptions,
  ): SseSubscription => {
    const url = joinUrl(baseUrl, `/jobs/${encodeURIComponent(jobId)}/events`);
    return subscribeSse(url, { ...sseOptions, fetchImpl });
  };

  return { baseUrl, get: request, health, subscribeJobEvents };
}

let activeClient: ApiClient | null = null;

export function setApiClient(client: ApiClient): void {
  activeClient = client;
}

export function getApiClient(): ApiClient {
  if (activeClient === null) {
    throw new Error('API 客户端尚未初始化：请在 main.ts 调用 setApiClient');
  }
  return activeClient;
}
