import { describe, expect, it } from 'vitest';

import {
  settleJobS12,
  tempObjectPrefix,
  type S12DoneEvent,
  type S12LedgerEntry,
  type SettlementObjectStore,
} from '../index.js';

class MemoryObjectStore implements SettlementObjectStore {
  readonly keys = new Set<string>();
  deletedCalls: string[][] = [];

  async listKeys(prefix: string): Promise<string[]> {
    return [...this.keys].filter((key) => key.startsWith(prefix)).sort();
  }

  async deleteKeys(keys: readonly string[]): Promise<void> {
    this.deletedCalls.push([...keys]);
    for (const key of keys) this.keys.delete(key);
  }
}

const ledger: S12LedgerEntry[] = [
  { stage: 'S3', promptTokens: 1200, completionTokens: 300 },
  { stage: 'S3', promptTokens: 1300, completionTokens: 350, retry: true },
  { stage: 'S6', promptTokens: 800, completionTokens: 150 },
  { stage: 'S8', promptTokens: 2000, completionTokens: 500 },
  { stage: 'S10', characters: 520 },
  { stage: 'S10', characters: 520, cacheHit: true },
  { stage: 'S11', promptTokens: 500, completionTokens: 100, retry: true },
  { stage: 'S10', characters: 900, cacheHit: true },
];

describe('AGENT-07 S12 结算与用量对账', () => {
  it('AC4：按实际 usage 对账，重试逐条计入、缓存命中不计入，Token 与字符分别等于账本合计', async () => {
    const events: S12DoneEvent[] = [];
    const result = await settleJobS12({
      courseId: 'c1',
      jobId: 'job-1',
      ledger,
      stats: { nodes: 12 },
      settledAt: '2026-12-15T08:00:00.000Z',
      emitEvent: (event) => {
        events.push(event);
      },
    });
    expect(result.stage).toBe('S12');
    expect(result.final).toBe(true);
    expect(result.settledAt).toBe('2026-12-15T08:00:00.000Z');
    expect(result.usage.tokens).toEqual({ prompt: 5800, completion: 1400, total: 7200 });
    expect(result.usage.characters).toBe(520);
    expect(result.usage.entries).toBe(6);
    expect(result.usage.retries).toBe(2);
    expect(result.usage.cacheHits).toBe(2);
    expect(result.usage.byStage.S3).toEqual({
      promptTokens: 2500,
      completionTokens: 650,
      tokens: 3150,
      characters: 0,
      entries: 2,
      retries: 1,
      cacheHits: 0,
    });
    expect(result.usage.byStage.S10).toMatchObject({
      tokens: 0,
      characters: 520,
      entries: 1,
      retries: 0,
      cacheHits: 2,
    });
    expect(result.usage.byStage.S11).toMatchObject({ tokens: 600, retries: 1 });
    expect(result.doneEvent).toEqual({
      type: 'done',
      payload: {
        courseId: 'c1',
        stats: { nodes: 12 },
        cost: { tokens: 7200, chars: 520 },
      },
    });
    expect(events).toEqual([result.doneEvent]);
    expect(result.cleanup).toEqual({
      prefix: 'tmp/jobs/job-1/',
      deletedKeys: [],
      deletedCount: 0,
      remainingKeys: [],
    });
  });

  it('AC3：只清理本任务前缀临时对象，保留正式产物与其他任务对象', async () => {
    const store = new MemoryObjectStore();
    for (const key of [
      'courses/c-1/graph.json',
      'courses/c-1/audio/n-1.mp3',
      'courses/c-1/render/d-1.pdf',
      'tmp/jobs/job-1/s1/raw.tmp',
      'tmp/jobs/job-1/s3/partial.json',
      'tmp/jobs/job-10/s1/keep.tmp',
      'tmp/jobs/job-2/s1/other.tmp',
      'tmp/jobs/job-1-extra/keep.tmp',
    ]) {
      store.keys.add(key);
    }
    const events: S12DoneEvent[] = [];
    let keysAtEmit: string[] = [];
    const result = await settleJobS12({
      courseId: 'c-1',
      jobId: 'job-1',
      ledger: [{ stage: 'S3', promptTokens: 10, completionTokens: 2 }],
      objects: store,
      emitEvent: (event) => {
        keysAtEmit = [...store.keys].sort();
        events.push(event);
      },
    });
    expect(result.cleanup).toEqual({
      prefix: 'tmp/jobs/job-1/',
      deletedKeys: ['tmp/jobs/job-1/s1/raw.tmp', 'tmp/jobs/job-1/s3/partial.json'],
      deletedCount: 2,
      remainingKeys: [],
    });
    expect([...store.keys].sort()).toEqual(
      [
        'courses/c-1/audio/n-1.mp3',
        'courses/c-1/graph.json',
        'courses/c-1/render/d-1.pdf',
        'tmp/jobs/job-1-extra/keep.tmp',
        'tmp/jobs/job-10/s1/keep.tmp',
        'tmp/jobs/job-2/s1/other.tmp',
      ].sort(),
    );
    expect(keysAtEmit).toEqual([...store.keys].sort());
    expect(events).toEqual([result.doneEvent]);
    expect(result.doneEvent.payload.cost).toEqual({ tokens: 12, chars: 0 });
    expect(store.deletedCalls).toEqual([
      ['tmp/jobs/job-1/s1/raw.tmp', 'tmp/jobs/job-1/s3/partial.json'],
    ]);

    const again = await settleJobS12({
      courseId: 'c-1',
      jobId: 'job-1',
      ledger: [],
      objects: store,
    });
    expect(again.cleanup.deletedKeys).toEqual([]);
    expect(again.cleanup.deletedCount).toBe(0);
    expect(again.usage.tokens.total).toBe(0);
    expect(again.usage.characters).toBe(0);
    expect(store.deletedCalls).toHaveLength(1);
  });

  it('校验账本与任务前缀，清理失败时不发 done 事件', async () => {
    expect(tempObjectPrefix('job-1')).toBe('tmp/jobs/job-1/');
    expect(() => tempObjectPrefix('../escape')).toThrow();
    expect(() => tempObjectPrefix('a/b')).toThrow();
    expect(() => tempObjectPrefix('')).toThrow();
    await expect(
      settleJobS12({
        courseId: 'c1',
        jobId: 'job-1',
        ledger: [{ stage: 'S3', promptTokens: -1 }],
      }),
    ).rejects.toThrow(RangeError);
    await expect(
      settleJobS12({
        courseId: 'c1',
        jobId: 'job-1',
        ledger: [{ stage: 'S10', characters: 1.5 }],
      }),
    ).rejects.toThrow(RangeError);
    await expect(
      settleJobS12({
        courseId: 'c1',
        jobId: 'job-1',
        ledger: [{ stage: ' ' }],
      }),
    ).rejects.toThrow();

    const events: S12DoneEvent[] = [];
    const failing: SettlementObjectStore = {
      async listKeys() {
        return ['tmp/jobs/job-1/a.tmp'];
      },
      async deleteKeys() {
        throw new Error('STORAGE_DOWN');
      },
    };
    await expect(
      settleJobS12({
        courseId: 'c1',
        jobId: 'job-1',
        ledger: [],
        objects: failing,
        emitEvent: (event) => {
          events.push(event);
        },
      }),
    ).rejects.toThrow('STORAGE_DOWN');
    expect(events).toEqual([]);
  });
});
