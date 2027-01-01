import { DocParseError, PARSE_USER_HINTS, PptxParseError } from '@examgraph/docparse';
import { describe, expect, it } from 'vitest';

import { ApiError, errorBody, mapDocParseError, toApiError } from './errors.js';

function fastifyError(code: string, statusCode: number, message = 'raw'): Error {
  return Object.assign(new Error(message), { code, statusCode });
}

describe('统一错误体与错误码映射', () => {
  it('ApiError 输出 { error: { code, message, retryable, details? } }', () => {
    const error = new ApiError(429, 'RATE_LIMITED', '请求过于频繁', true, {
      retryAfterSeconds: 12,
    });
    expect(errorBody(error)).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: '请求过于频繁',
        retryable: true,
        details: { retryAfterSeconds: 12 },
      },
    });
    expect(errorBody(new ApiError(404, 'NOT_FOUND', '不存在', false))).toEqual({
      error: { code: 'NOT_FOUND', message: '不存在', retryable: false },
    });
  });

  it('映射 Fastify 请求体错误到 §7.3 错误码', () => {
    expect(toApiError(fastifyError('FST_ERR_CTP_BODY_TOO_LARGE', 413, 'secret payload'))).toMatchObject({
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      retryable: false,
    });
    expect(toApiError(fastifyError('FST_ERR_CTP_INVALID_MEDIA_TYPE', 415))).toMatchObject({
      statusCode: 415,
      code: 'UNSUPPORTED_FORMAT',
      retryable: false,
    });
    expect(toApiError(fastifyError('FST_ERR_CTP_INVALID_JSON_BODY', 400, 'secret payload'))).toMatchObject({
      statusCode: 400,
      code: 'INVALID_PAYLOAD',
      retryable: false,
    });
    expect(toApiError(fastifyError('FST_ERR_VALIDATION', 400))).toMatchObject({
      statusCode: 400,
      code: 'INVALID_PAYLOAD',
    });
  });

  it('未知异常映射为 500 INTERNAL_ERROR，且不把原始消息带入响应', () => {
    const mapped = toApiError(new Error('SECRET_BODY_MARKER'));
    expect(mapped).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR', retryable: true });
    expect(mapped.message).not.toContain('SECRET_BODY_MARKER');
    expect(JSON.stringify(errorBody(mapped))).not.toContain('SECRET_BODY_MARKER');
  });

  it('解析层不可恢复错误映射为 415/422 且保留规范文案', () => {
    const ppt = mapDocParseError(new PptxParseError('not_a_zip', 'bad zip', 'corrupt_zip'));
    if (ppt === null) throw new Error('预期映射为 ApiError');
    expect(ppt).toMatchObject({
      statusCode: 415,
      code: 'UNSUPPORTED_FORMAT',
      message: PARSE_USER_HINTS.unsupportedFormat,
      retryable: false,
    });
    expect(ppt.details).toMatchObject({ reason: 'corrupt_zip' });

    const pdf = mapDocParseError(new DocParseError('invalid_pdf', 'broken'));
    expect(pdf).toMatchObject({
      statusCode: 422,
      code: 'PARSE_FAILED',
      retryable: false,
    });
    expect(mapDocParseError(new Error('ordinary'))).toBeNull();
    expect(toApiError(new PptxParseError('not_a_zip', 'bad', 'legacy_ppt'))).toMatchObject({
      statusCode: 415,
      code: 'UNSUPPORTED_FORMAT',
    });
  });
});
