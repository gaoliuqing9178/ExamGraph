/**
 * D4/D5 登录来源：`Authorization: Bearer <subject>`（本地/受控部署下 subject 即用户标识）。
 * 首次请求按用户惰性建行；所有后续 DB 访问在 `withUserContext` 下切换为应用角色。
 */
import type { Pool } from 'pg';

import { withUserContext } from './db.js';
import { ApiError } from './errors.js';

const BEARER = /^Bearer\s+(.+)$/i;
const SUBJECT = /^[A-Za-z0-9._:-]{1,128}$/;

export function parseBearerSubject(header: string | undefined): string | null {
  if (header === undefined) return null;
  const match = BEARER.exec(header.trim());
  if (match === null) return null;
  const subject = (match[1] ?? '').trim();
  if (!SUBJECT.test(subject)) return null;
  return subject;
}

const requestUsers = new WeakMap<object, string>();

export function bindRequestUser(request: object, userId: string): void {
  requestUsers.set(request, userId);
}

export function requestUser(request: object): string {
  const userId = requestUsers.get(request);
  if (userId === undefined) {
    throw new ApiError(401, 'UNAUTHORIZED', '未登录或凭据无效', false);
  }
  return userId;
}

/** 解析 Bearer 并确保 users 行存在；失败统一 401。 */
export async function authenticateRequest(pool: Pool, header: string | undefined): Promise<string> {
  const userId = parseBearerSubject(header);
  if (userId === null) {
    throw new ApiError(401, 'UNAUTHORIZED', '未登录或凭据无效', false);
  }
  await withUserContext(pool, userId, async (client) => {
    await client.query(
      `insert into public.users(id,email) values($1,$2)
       on conflict (id) do nothing`,
      [userId, `${userId}@local.invalid`],
    );
  });
  return userId;
}
