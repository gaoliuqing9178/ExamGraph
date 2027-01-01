import { describe, expect, it } from 'vitest';

import { SSE_HEARTBEAT_MS } from './config.js';
import { ApiError } from './errors.js';
import {
  SSE_HEARTBEAT,
  formatSseEvent,
  parseJobEvent,
  parseLastEventId,
} from './sse.js';

describe('SSE 事件校验与格式化', () => {
  it('默认 15 秒心跳常量与注释帧格式', () => {
    expect(SSE_HEARTBEAT_MS).toBe(15_000);
    expect(SSE_HEARTBEAT).toBe(': ping\n\n');
  });

  it('接受 §7.2 七类事件并保留附加字段', () => {
    expect(parseJobEvent('stage', { stage: 'S3', chapter: 'ch_4', progress: 0.45 })).toMatchObject({
      type: 'stage',
      payload: { stage: 'S3', chapter: 'ch_4', progress: 0.45 },
    });
    expect(parseJobEvent('node_added', { node: { id: 'n1', extra: true } })?.payload).toMatchObject({
      node: { id: 'n1' },
    });
    expect(parseJobEvent('checkpoint', { stage: 'S5', payload: {}, usage: {} })?.type).toBe(
      'checkpoint',
    );
    expect(parseJobEvent('asset_ready', { kind: 'audio', nodeId: 'n1', url: '/x' })?.type).toBe(
      'asset_ready',
    );
    expect(
      parseJobEvent('asset_failed', { kind: 'diagram', nodeId: 'n1', reason: 'x' })?.type,
    ).toBe('asset_failed');
    expect(parseJobEvent('warning', { code: 'CYCLE_PRUNED', message: 'x' })?.type).toBe('warning');
    expect(parseJobEvent('done', { courseId: 'c1', stats: {}, cost: {} })?.type).toBe('done');
  });

  it('拒绝未知类型或缺少必填字段的事件', () => {
    expect(parseJobEvent('message', {})).toBeNull();
    expect(parseJobEvent('stage', { status: 'running' })).toBeNull();
    expect(parseJobEvent('stage', null)).toBeNull();
    expect(parseJobEvent('stage', [])).toBeNull();
    expect(parseJobEvent('node_added', { node: {} })).toBeNull();
    expect(parseJobEvent('checkpoint', {})).toBeNull();
    expect(parseJobEvent('asset_ready', { kind: 'audio', nodeId: 'n1' })).toBeNull();
    expect(parseJobEvent('warning', { code: 'X' })).toBeNull();
    expect(parseJobEvent('done', {})).toBeNull();
  });

  it('格式化包含 event/id/data 与空行分隔', () => {
    expect(formatSseEvent('stage', 12, { stage: 'S3' })).toBe(
      'event: stage\nid: 12\ndata: {"stage":"S3"}\n\n',
    );
  });

  it('Last-Event-ID 只接受非负整数，缺省按 0 重放', () => {
    expect(parseLastEventId(undefined)).toBe(0);
    expect(parseLastEventId('')).toBe(0);
    expect(parseLastEventId(' 0 ')).toBe(0);
    expect(parseLastEventId('42')).toBe(42);
    for (const bad of ['-1', 'abc', '1.5', '1e3', '12x', '9007199254740993']) {
      expect(() => parseLastEventId(bad)).toThrowError(ApiError);
    }
  });
});
