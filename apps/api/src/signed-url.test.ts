import { createHmac } from 'node:crypto';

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

  it('支持可选 variant=render，未传或 source 时不改变既有载荷', () => {
    const sourceToken = signFileToken(payload, secret);
    const explicitSourceToken = signFileToken({ ...payload, variant: 'source' }, secret);
    expect(explicitSourceToken).toBe(sourceToken);
    expect(verifyFileToken(sourceToken, secret, 1000)).toEqual(payload);

    const renderPayload = { ...payload, variant: 'render' as const };
    const renderToken = signFileToken(renderPayload, secret);
    expect(renderToken).not.toBe(sourceToken);
    expect(verifyFileToken(renderToken, secret, 1000)).toEqual(renderPayload);

    const [body, sig] = renderToken.split('.') as [string, string];
    const tampered = Buffer.from(
      JSON.stringify({ ...payload, variant: 'source' }),
      'utf8',
    ).toString('base64url');
    expect(verifyFileToken(`${tampered}.${sig}`, secret, 1000)).toBeNull();
    expect(verifyFileToken(`${body}.${sig}`, secret, 1000)).toEqual(renderPayload);
  });

  it('拒绝字段缺失或类型错误的载荷', () => {
    for (const bad of [
      { courseId: '', docId: 'd', exp: 10 },
      { courseId: 'c', docId: 'd' },
      { courseId: 'c', docId: 'd', exp: '999' },
      { courseId: 'c', docId: 'd', exp: 999, variant: 'evil' },
    ]) {
      const body = Buffer.from(JSON.stringify(bad), 'utf8').toString('base64url');
      const sig = createHmac('sha256', secret).update(body).digest('base64url');
      expect(verifyFileToken(`${body}.${sig}`, secret, 1)).toBeNull();
    }
  });
});
