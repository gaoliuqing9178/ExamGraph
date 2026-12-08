import { describe, expect, it } from 'vitest';

import { createDb } from './db.js';

describe('createDb', () => {
  it('DATABASE_URL 缺失时抛错，而不是静默连到别处', () => {
    expect(() => createDb(undefined)).toThrow(/DATABASE_URL/);
    expect(() => createDb('')).toThrow(/DATABASE_URL/);
  });

  it('带 schema：关系查询入口覆盖 §3.8 的表', async () => {
    const db = createDb('postgresql://user:pass@localhost:5432/does-not-connect');

    // 只创建实例，不发查询 —— pg Pool 是惰性的，这里不会真的连库
    expect(db.query.users).toBeDefined();
    expect(db.query.learningEvents).toBeDefined();
    expect(db.query.audioAssets).toBeDefined();

    await db.$client.end();
  });
});
