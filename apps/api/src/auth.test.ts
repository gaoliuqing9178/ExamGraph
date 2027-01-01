import { describe, expect, it } from 'vitest';

import { bindRequestUser, parseBearerSubject, requestUser } from './auth.js';
import { ApiError } from './errors.js';

describe('Bearer 身份解析', () => {
  it('接受 Bearer 后的合法 subject 并忽略大小写与前后空白', () => {
    expect(parseBearerSubject('Bearer u_123')).toBe('u_123');
    expect(parseBearerSubject('bearer  abc.DEF-1:2 ')).toBe('abc.DEF-1:2');
  });

  it('拒绝缺失、非 Bearer、空 subject、非法字符或超长 subject', () => {
    const bad = [
      undefined,
      '',
      'Basic abc',
      'Bearer ',
      'Bearer    ',
      'Bearer a b',
      'Bearer ../x',
      `Bearer ${'a'.repeat(129)}`,
      'Bearer token/with/slash',
    ];
    for (const header of bad) expect(parseBearerSubject(header)).toBeNull();
    expect(parseBearerSubject(`Bearer ${'a'.repeat(128)}`)).toBe('a'.repeat(128));
  });

  it('请求绑定身份可读回，未绑定时抛 401', () => {
    const req = {};
    expect(() => requestUser(req)).toThrowError(ApiError);
    bindRequestUser(req, 'u_9');
    expect(requestUser(req)).toBe('u_9');
  });
});
