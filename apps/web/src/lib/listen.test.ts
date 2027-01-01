import { describe, expect, it } from 'vitest';
import type { AudioSegment, Lecture } from '@examgraph/schema';

import {
  PLAYBACK_RATES,
  activeSegmentIndex,
  estimateQuotaChars,
  formatAudioReason,
  formatQuotaExceededMessage,
  formatTimeMs,
  shouldEmitHeard,
  sumMergedPlayedMs,
} from './listen.js';

const SEGMENTS: AudioSegment[] = [
  { sentenceId: 'tldr-0', startMs: 0, endMs: 3200, text: '一句话结论：CIDR 用前缀长度表示网络号。' },
  { sentenceId: 's1-0', startMs: 3600, endMs: 7400, text: '先看斜线二十六这个写法。' },
  { sentenceId: 's1-1', startMs: 7400, endMs: 11200, text: '三十二减二十六等于六个主机位。' },
  { sentenceId: 's2-0', startMs: 11600, endMs: 15000, text: '可用主机数是二的六次方减二。' },
];

const SAMPLE_LECTURE: Lecture = {
  nodeId: 'n1',
  contentHash: 'h1',
  tldr: 'CIDR 用前缀长度表示网络号。',
  outline: [
    {
      id: 's1',
      title: '前缀',
      body: '三十二减二十六等于六个主机位。',
      evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    },
    {
      id: 's2',
      title: '主机',
      body: '可用主机数是六十四减二。',
      evidence: [{ docId: 'd1', page: 1, blocks: ['b2'] }],
    },
    {
      id: 's3',
      title: '边界',
      body: '注意 /31 和 /32。',
      evidence: [{ docId: 'd1', page: 1, blocks: ['b3'] }],
    },
  ],
  pitfalls: ['忘记减二', '混淆网络号'],
  selfCheck: ['主机位怎么算？', '广播地址是什么？', '/32 表示什么？'],
  sourceCoverage: 0.9,
  status: 'verified',
};

describe('WEB-12 listen helpers', () => {
  it('PLAYBACK_RATES 固定为 1.0 / 1.25 / 1.5', () => {
    expect(PLAYBACK_RATES).toEqual([1, 1.25, 1.5]);
  });

  it('activeSegmentIndex 精确匹配句区间、段间停顿与边界值', () => {
    expect(activeSegmentIndex([], 0)).toBe(-1);
    expect(activeSegmentIndex(SEGMENTS, -100)).toBe(-1);
    expect(activeSegmentIndex(SEGMENTS, 0)).toBe(0);
    expect(activeSegmentIndex(SEGMENTS, 3199)).toBe(0);
    // 400ms 段间停顿内保持前一句，避免字幕闪烁
    expect(activeSegmentIndex(SEGMENTS, 3400)).toBe(0);
    expect(activeSegmentIndex(SEGMENTS, 3600)).toBe(1);
    expect(activeSegmentIndex(SEGMENTS, 7400)).toBe(2);
    expect(activeSegmentIndex(SEGMENTS, 11600)).toBe(3);
    expect(activeSegmentIndex(SEGMENTS, 16000)).toBe(3);
  });

  it('activeSegmentIndex 在首句延迟开始时返回 -1', () => {
    const delayed: AudioSegment[] = [{ sentenceId: 's0', startMs: 500, endMs: 2000, text: '延迟' }];
    expect(activeSegmentIndex(delayed, 200)).toBe(-1);
    expect(activeSegmentIndex(delayed, 500)).toBe(0);
  });

  it('formatTimeMs 格式化 MM:SS 并保护非法值', () => {
    expect(formatTimeMs(-50)).toBe('00:00');
    expect(formatTimeMs(Number.NaN)).toBe('00:00');
    expect(formatTimeMs(12_000)).toBe('00:12');
    expect(formatTimeMs(278_400)).toBe('04:38');
    expect(formatTimeMs(3_605_000)).toBe('60:05');
  });

  it('estimateQuotaChars 优先使用服务端口播稿 Unicode 码点数，缺失时按讲义估算', () => {
    expect(estimateQuotaChars('你好😀世界', SAMPLE_LECTURE)).toBe(5);
    expect(estimateQuotaChars('   ', SAMPLE_LECTURE)).toBeGreaterThan(20);
    expect(estimateQuotaChars(null, null)).toBe(0);
  });

  it('shouldEmitHeard 复用引擎 HEARD_RATIO=0.9 且仅触发一次', () => {
    expect(shouldEmitHeard(0.899, false)).toBe(false);
    expect(shouldEmitHeard(0.9, false)).toBe(true);
    expect(shouldEmitHeard(1, true)).toBe(false);
  });

  it('sumMergedPlayedMs 合并重叠与乱序播放区间且不重复累计', () => {
    expect(sumMergedPlayedMs([])).toBe(0);
    expect(sumMergedPlayedMs([[0, 10_000], [5_000, 15_000]])).toBe(15_000);
    expect(sumMergedPlayedMs([[17_000, 19_500], [0, 2_000]])).toBe(4_500);
    expect(sumMergedPlayedMs([[10_000, 8_000], [-100, 3_000]])).toBe(3_000);
  });

  it('formatQuotaExceededMessage 与 formatAudioReason 提取恢复时间与中文原因', () => {
    expect(formatQuotaExceededMessage({ resetsAt: '2027-01-01T00:00:00.000Z' })).toContain(
      '2027-01-01T00:00:00.000Z',
    );
    expect(formatQuotaExceededMessage(undefined)).toContain('配额已耗尽');
    expect(formatAudioReason('TTS_BUDGET_EXCEEDED')).toContain('配额');
    expect(formatAudioReason('TTS_PROVIDER_NOT_CONFIGURED')).toContain('未配置');
    expect(formatAudioReason('CUSTOM_ERR')).toContain('CUSTOM_ERR');
  });
});
