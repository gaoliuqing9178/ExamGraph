import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { LocalObjectStore, MemoryObjectStore } from './storage.js';

describe('MemoryObjectStore', () => {
  it('按前缀列出并删除对象', async () => {
    const store = new MemoryObjectStore();
    await store.put('tmp/jobs/j1/a.webp', new Uint8Array([1, 2]));
    await store.put('tmp/jobs/j1/b.webp', new Uint8Array([3]));
    await store.put('tmp/jobs/j10/c.webp', new Uint8Array([4]));
    expect(await store.list('tmp/jobs/j1/')).toEqual(['tmp/jobs/j1/a.webp', 'tmp/jobs/j1/b.webp']);
    expect(await store.get('tmp/jobs/j1/a.webp')).toEqual({ body: new Uint8Array([1, 2]) });
    await store.deleteMany(['tmp/jobs/j1/a.webp', 'tmp/jobs/j1/b.webp']);
    expect(await store.list('tmp/jobs/j1/')).toEqual([]);
    expect(await store.get('tmp/jobs/j10/c.webp')).not.toBeNull();
    await store.delete('tmp/jobs/j10/c.webp');
    expect(await store.get('tmp/jobs/j10/c.webp')).toBeNull();
  });

  it('拒绝路径穿越与空段 key', async () => {
    const store = new MemoryObjectStore();
    for (const key of ['../x', 'a/../b', '/abs', 'a//b', 'a\\b', '']) {
      await expect(store.put(key, new Uint8Array([1]))).rejects.toThrow(RangeError);
    }
  });
});

describe('LocalObjectStore', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  it('读写、按前缀列出与删除，并阻止越出根目录', async () => {
    const root = await mkdtemp(join(tmpdir(), 'examgraph-storage-'));
    dirs.push(root);
    const store = new LocalObjectStore(root);
    await store.put('courses/c1/source/d1.pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    await store.put('courses/c1/page/d1/1.webp', new Uint8Array([9]));
    await store.put('courses/c2/source/d2.pdf', new Uint8Array([8]));

    expect(await store.list('courses/c1/')).toEqual([
      'courses/c1/page/d1/1.webp',
      'courses/c1/source/d1.pdf',
    ]);
    const got = await store.get('courses/c1/source/d1.pdf');
    expect(got?.body).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    expect(await store.get('courses/c1/missing.pdf')).toBeNull();

    await store.deleteMany(['courses/c1/page/d1/1.webp', 'courses/c1/source/d1.pdf']);
    expect(await store.list('courses/c1/')).toEqual([]);
    expect(await store.list('courses/')).toEqual(['courses/c2/source/d2.pdf']);

    await expect(store.put('../escape.txt', new Uint8Array([1]))).rejects.toThrow(RangeError);
    await expect(store.get('../escape.txt')).rejects.toThrow(RangeError);
  });
});
