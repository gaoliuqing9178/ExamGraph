/** §7.3 按用户的滑动窗口限流（进程内；测试可注入时钟与规则）。 */
import { DEFAULT_RATE_LIMITS } from './config.js';
import type { RateLimitBucket, RateLimitRule } from './config.js';
import { ApiError } from './errors.js';

export interface UserRateLimiterOptions {
  now?: () => number;
  rules?: Partial<Record<RateLimitBucket, RateLimitRule>>;
}

export class UserRateLimiter {
  private readonly now: () => number;
  private readonly rules: Record<RateLimitBucket, RateLimitRule>;
  private readonly hits = new Map<string, number[]>();

  constructor(options: UserRateLimiterOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.rules = {
      courseCreate: { ...DEFAULT_RATE_LIMITS.courseCreate, ...(options.rules?.courseCreate ?? {}) },
      courseIngest: { ...DEFAULT_RATE_LIMITS.courseIngest, ...(options.rules?.courseIngest ?? {}) },
      general: { ...DEFAULT_RATE_LIMITS.general, ...(options.rules?.general ?? {}) },
    };
  }

  consume(bucket: RateLimitBucket, userId: string): void {
    const now = this.now();
    const rule = this.rules[bucket];
    const key = `${bucket}:${userId}`;
    const active = (this.hits.get(key) ?? []).filter((at) => at > now - rule.windowMs);
    if (active.length >= rule.max) {
      this.hits.set(key, active);
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
      throw new ApiError(429, 'RATE_LIMITED', '请求过于频繁，请稍后重试', true, {
        bucket,
        limit: rule.max,
        retryAfterSeconds,
      });
    }
    active.push(now);
    this.hits.set(key, active);
  }

  reset(): void {
    this.hits.clear();
  }
}
