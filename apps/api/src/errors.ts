/** §7.3 统一错误体、错误码映射与脱敏日志。 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { mapParseErrorToApi } from '@examgraph/docparse';

export type ApiErrorCode =
  | 'INVALID_PAYLOAD'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'PARSE_FAILED'
  | 'RATE_LIMITED'
  | 'TOKEN_BUDGET_EXCEEDED'
  | 'TTS_BUDGET_EXCEEDED'
  | 'LLM_UPSTREAM_ERROR'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    retryable: boolean;
    details?: Record<string, unknown>;
  };
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly retryable: boolean;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    retryable: boolean,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export function errorBody(error: ApiError): ApiErrorBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      ...(error.details === undefined ? {} : { details: error.details }),
    },
  };
}

/** 把 docparse 不可恢复错误映射为 §7.3 的 415/422。 */
export function mapDocParseError(error: unknown): ApiError | null {
  const mapped = mapParseErrorToApi(error);
  if (mapped === null) return null;
  return new ApiError(
    mapped.httpStatus,
    mapped.body.error.code,
    mapped.body.error.message,
    mapped.body.error.retryable,
    mapped.body.error.details,
  );
}

interface FastifyErrorLike {
  code?: unknown;
  statusCode?: unknown;
}

/** 任意异常 → ApiError；未知异常不把原始消息或请求内容带入响应。 */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const parseMapped = mapDocParseError(error);
  if (parseMapped !== null) return parseMapped;

  const like = (typeof error === 'object' && error !== null ? error : {}) as FastifyErrorLike;
  const code = typeof like.code === 'string' ? like.code : undefined;
  const status = typeof like.statusCode === 'number' ? like.statusCode : undefined;

  if (code === 'FST_ERR_CTP_BODY_TOO_LARGE' || status === 413) {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', '请求体超过大小上限', false);
  }
  if (code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE' || status === 415) {
    return new ApiError(415, 'UNSUPPORTED_FORMAT', '不支持的请求内容类型', false);
  }
  if (
    code === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
    code === 'FST_ERR_CTP_EMPTY_JSON_BODY' ||
    code === 'FST_ERR_CTP_INVALID_CONTENT_LENGTH' ||
    code === 'FST_ERR_VALIDATION' ||
    status === 400
  ) {
    return new ApiError(400, 'INVALID_PAYLOAD', '请求参数不符合契约', false);
  }
  return new ApiError(500, 'INTERNAL_ERROR', '服务内部错误', true);
}

export function sendApiError(reply: FastifyReply, error: ApiError): void {
  const retryAfter = error.details?.['retryAfterSeconds'];
  if (typeof retryAfter === 'number' && Number.isFinite(retryAfter) && retryAfter > 0) {
    reply.header('Retry-After', String(Math.ceil(retryAfter)));
  }
  reply
    .code(error.statusCode)
    .header('content-type', 'application/json; charset=utf-8')
    .send(errorBody(error));
}

export function installErrorHandlers(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    const apiError = toApiError(error);
    if (apiError.statusCode >= 500) {
      // 只记错误类别与名称，绝不打印原始异常消息/请求正文（§8.2）
      request.log.error(
        { code: apiError.code, errorName: error instanceof Error ? error.name : 'unknown' },
        'api_error',
      );
    } else if (apiError.statusCode === 429 || apiError.statusCode === 401) {
      request.log.warn({ code: apiError.code }, 'api_client_error');
    }
    sendApiError(reply, apiError);
  });
  app.setNotFoundHandler((_request, reply) => {
    sendApiError(reply, new ApiError(404, 'NOT_FOUND', '资源不存在', false));
  });
}
