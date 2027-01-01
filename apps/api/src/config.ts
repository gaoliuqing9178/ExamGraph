/** API-01 统一上限、配额与 SSE 默认值（§7.3、D2-4、D7）。 */
export const MAX_FILE_BYTES = 200 * 1024 * 1024;
export const MAX_TEXT_BYTES = 8 * 1024 * 1024;
/** multipart 除文件外的边界与文本字段开销上限（单文件上限之外）。 */
export const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
export const MAX_MULTIPART_BODY_BYTES = MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES;
/** 同步格式校验只对不超过 8 MB 的文件执行；更大文件在解析阶段校验。 */
export const SYNC_VALIDATE_MAX_BYTES = 8 * 1024 * 1024;
export const SIGNED_URL_TTL_SECONDS = 300;
export const SSE_HEARTBEAT_MS = 15_000;
export const SSE_POLL_MS = 50;
export const DEFAULT_MONTHLY_TOKEN_QUOTA = 5_000_000;
export const DEFAULT_MONTHLY_TTS_CHAR_QUOTA = 200_000;
export const DEFAULT_MAX_TTS_CHARS_PER_COURSE = 120_000;
export const RATE_LIMIT_COURSE_CREATE = 5;
export const RATE_LIMIT_COURSE_INGEST = 3;
export const RATE_LIMIT_GENERAL = 60;

export interface QuotaConfig {
  monthlyTokens: number;
  monthlyChars: number;
}

export interface RateLimitRule {
  max: number;
  windowMs: number;
}

export type RateLimitBucket = 'courseCreate' | 'courseIngest' | 'general';

export const DEFAULT_RATE_LIMITS: Readonly<Record<RateLimitBucket, RateLimitRule>> = {
  courseCreate: { max: RATE_LIMIT_COURSE_CREATE, windowMs: 24 * 60 * 60 * 1000 },
  courseIngest: { max: RATE_LIMIT_COURSE_INGEST, windowMs: 60 * 60 * 1000 },
  general: { max: RATE_LIMIT_GENERAL, windowMs: 60 * 1000 },
};

function envInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

/** 单用户单月 Token 与 TTS 字符上限，环境变量注入（§7.3）。 */
export function quotaFromEnv(env: NodeJS.ProcessEnv = process.env): QuotaConfig {
  return {
    monthlyTokens: envInt(env['MONTHLY_TOKEN_QUOTA'], DEFAULT_MONTHLY_TOKEN_QUOTA),
    monthlyChars: envInt(env['MONTHLY_TTS_CHAR_QUOTA'], DEFAULT_MONTHLY_TTS_CHAR_QUOTA),
  };
}

/** 单课程 TTS 合成字符预算（§5.8 默认 12 万字，可通过 MAX_TTS_CHARS_PER_COURSE 覆盖）。 */
export function maxTtsCharsPerCourseFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  return envInt(env['MAX_TTS_CHARS_PER_COURSE'], DEFAULT_MAX_TTS_CHARS_PER_COURSE);
}

/** 自然月（UTC）标识与恢复时间。 */
export function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function quotaResetAt(date: Date): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString();
}
