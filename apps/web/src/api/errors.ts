/**
 * 统一 API 错误：请求失败、非 2xx 与网络异常都收敛到该类型，
 * 由客户端注入的 onError 统一转成 UI toast（WEB-01 AC3）。
 */
export interface ApiErrorOptions {
  status: number;
  url: string;
  body?: string;
  cause?: unknown;
  code?: string;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly url: string;
  readonly body: string | null;
  readonly code: string | null;
  readonly details: unknown;

  constructor(message: string, options: ApiErrorOptions) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ApiError';
    this.status = options.status;
    this.url = options.url;
    this.body = options.body ?? null;
    this.code = options.code ?? null;
    this.details = options.details;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}
