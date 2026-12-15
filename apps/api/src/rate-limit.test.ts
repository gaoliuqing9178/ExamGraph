import { describe, expect, it } from 'vitest';

import { ApiError } from './errors.js';
import { UserRateLimiter } from './rate-limit.js';

function catchApiError(run: () => void): ApiError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('预期抛出 ApiError');
}

describe('UserRateLimiter 滑动窗口', () => {
  it('POST /courses 每用户每天 5 次，第 6 次 429 并给出恢复秒数', () => {
    let now = 1_000_000;
    const limiter = new UserRateLimiter({ now: () => now });
    for (let i = 0; i < 5; i += 1) limiter.consume('courseCreate', 'u1');
    const error = catchApiError(() => limiter.consume('courseCreate', 'u1'));
    expect(error).toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMITED',
      retryable: true,
      details: { bucket: 'courseCreate', limit: 5, retryAfterSeconds: 86_400 },
    });

    // 另一用户不受影响
    limiter.consume('courseCreate', 'u2');

    // 窗口滑过后恢复
    now += 86_400_000;
    limiter.consume('courseCreate', 'u1');
  });

  it('ingest 每小时 3 次，其他接口每分钟 60 次', () => {
    let now = 0;
    const limiter = new UserRateLimiter({ now: () => now });
    for (let i = 0; i < 3; i += 1) limiter.consume('courseIngest', 'u');
    const ingestErr = catchApiError(() => limiter.consume('courseIngest', 'u'));
    expect(ingestErr.details).toMatchObject({
      bucket: 'courseIngest',
      limit: 3,
      retryAfterSeconds: 3600,
    });

    for (let i = 0; i < 60; i += 1) limiter.consume('general', 'u');
    const generalErr = catchApiError(() => limiter.consume('general', 'u'));
    expect(generalErr.details).toMatchObject({
      bucket: 'general',
      limit: 60,
      retryAfterSeconds: 60,
    });

    // 部分时间滑过，retryAfterSeconds 按最早一条剩余时间计算
    now = 30_000;
    expect(catchApiError(() => limiter.consume('general', 'u')).details).toMatchObject({
      retryAfterSeconds: 30,
    });
    now = 59_999;
    expect(catchApiError(() => limiter.consume('general', 'u')).details).toMatchObject({
      retryAfterSeconds: 1,
    });
    now = 60_000;
    limiter.consume('general', 'u');
  });

  it('支持注入自定义规则并可 reset', () => {
    let now = 0;
    const limiter = new UserRateLimiter({
      now: () => now,
      rules: { general: { max: 2, windowMs: 1000 } },
    });
    limiter.consume('general', 'u');
    limiter.consume('general', 'u');
    const error = catchApiError(() => limiter.consume('general', 'u'));
    expect(error.details).toEqual({ bucket: 'general', limit: 2, retryAfterSeconds: 1 });
    limiter.reset();
    now += 1;
    limiter.consume('general', 'u');
  });
});
