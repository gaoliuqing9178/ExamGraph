import { describe, expect, it } from 'vitest';

import { signFileToken, verifyFileToken } from './signed-url.js';

describe('私有文件签名 URL', () => {
  const secret = 'unit-test-secret';
  const payload = { courseId: 'c_1', docId: 'd_1', exp: 1300 };

  it('签发后可在有效期内校验还原载荷，token 不包含密钥', () => {
    const token = signFileToken(payload, secret);
    expect(token.split('.')).toHaveLength(2);
    expect(token).not.toContain(secret);
    expect(verifyFileToken(token, secret, 1000)).toEqual(payload);
    expect(verifyFileToken(token, secret, 1299)).toEqual(payload);
  });

  it('到期、篡改、换密钥或畸形 token 一律拒绝', () => {
    const token = signFileToken(payload, secret);
    expect(verifyFileToken(token, secret, 1300)).toBeNull();
    expect(verifyFileToken(token, secret, 1301)).toBeNull();

    const [body, sig] = token.split('.') as [string, string];
    const flipped = `${body}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
    expect(verifyFileToken(flipped, secret, 1000)).toBeNull();
    // 非规范 base64url：只改末字符 padding bit 也必须拒绝
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const last = sig.at(-1) ?? 'A';
    for (const candidate of alphabet) {
      if (candidate === last) continue;
      expect(verifyFileToken(`${body}.${sig.slice(0, -1)}${candidate}`, secret, 1000)).toBeNull();
    }
    expect(verifyFileToken(token, 'other-secret', 1000)).toBeNull();
    expect(verifyFileToken('not-a-token', secret, 1000)).toBeNull();
    expect(verifyFileToken(`.${sig}`, secret, 1000)).toBeNull();

    const tamperedBody = Buffer.from(
      JSON.stringify({ ...payload, docId: 'd_other' }),
      'utf8',
    ).toString('base64url');
    expect(verifyFileToken(`${tamperedBody}.${sig}`, secret, 1000)).toBeNull();
  });

  it('拒绝字段缺失或类型错误的载荷', () => {
    for (const bad of [
      { courseId: '', docId: 'd', exp: 10 },
      { courseId: 'c', docId: 'd' },
      { courseId: 'c', docId: 'd', exp: '999' },
    ]) {
      const body = Buffer.from(JSON.stringify(bad), 'utf8').toString('base64url');
      const token = signFileToken({ courseId: 'c', docId: 'd', exp: 999 }, secret);
      const sig = token.split('.')[1] as string;
      expect(verifyFileToken(`${body}.${sig}`, secret, 1)).toBeNull();
    }
  });
});
