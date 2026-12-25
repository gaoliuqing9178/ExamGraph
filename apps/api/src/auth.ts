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

export interface AuthenticateOptions {
  /** 仅用于注销验证路由：允许已软删/已注销用户读取自己的残留计数，不重建 users 行 */
  allowDeletedUser?: boolean;
}

/** 解析 Bearer 并确保 users 行存在；已软删/注销账号在常规路由立即拒绝 401。 */
export async function authenticateRequest(
  pool: Pool,
  header: string | undefined,
  options: AuthenticateOptions = {},
): Promise<string> {
  const userId = parseBearerSubject(header);
  if (userId === null) {
    throw new ApiError(401, 'UNAUTHORIZED', '未登录或凭据无效', false);
  }
  const deletedRes = await pool.query<{ is_deleted: boolean }>(
    `select (
       exists (select 1 from api.user_deletions ud where ud.user_id = $1)
       or exists (select 1 from public.users u where u.id = $1 and u.deleted_at is not null)
     ) as is_deleted`,
    [userId],
  );
  const isDeleted = deletedRes.rows[0]?.is_deleted === true;
  if (isDeleted) {
    if (options.allowDeletedUser === true) return userId;
    throw new ApiError(401, 'UNAUTHORIZED', '账号已注销', false);
  }
  if (options.allowDeletedUser === true) {
    // 验证路由不隐式创建不存在的用户
    return userId;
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
