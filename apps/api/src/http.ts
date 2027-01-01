import type { ZodType } from 'zod';

import { ApiError } from './errors.js';

/** 使用 Zod 校验请求输入；失败统一 400 INVALID_PAYLOAD 且不回显原始输入。 */
export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError(400, 'INVALID_PAYLOAD', '请求参数不符合契约', false, {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
      })),
    });
  }
  return parsed.data;
}
