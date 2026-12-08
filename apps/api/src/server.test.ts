import { describe, expect, it } from 'vitest';

import { API_VERSION, buildServer } from './server.js';

describe('GET /health', () => {
  it('返回规格 §7.1 约定的 { status, version }', async () => {
    const app = buildServer();
    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', version: API_VERSION });
    await app.close();
  });
});

describe('buildServer 纯工厂', () => {
  it('import 模块不监听端口（无副作用）', async () => {
    const before = process.listeners('SIGTERM').length;
    const app = buildServer();

    // 未调用 listen：地址列表为空，进程内没有新增监听者
    expect(app.server.listening).toBe(false);
    expect(process.listeners('SIGTERM').length).toBe(before);
    await app.close();
  });
});
