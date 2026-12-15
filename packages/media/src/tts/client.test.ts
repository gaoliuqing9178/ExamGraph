import { VoiceProfileSchema } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  TTSClient,
  TTSClientError,
  VOLCENGINE_VOICE_PROFILES,
  mp3DurationMs,
  type TTSProviderAdapter,
  type TTSProviderResult,
  type WordBoundary,
} from '../index.js';

function mp3Frames(count: number): Uint8Array {
  // MPEG1 Layer III, 128 kbps, 44100 Hz, no padding: 417-byte frame ≈ 26.122 ms
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const out = new Uint8Array(frame.length * count);
  for (let index = 0; index < count; index += 1) {
    out.set(frame, index * frame.length);
  }
  return out;
}

interface Call {
  text: string;
  provider: string;
  voiceName: string;
  signal: AbortSignal | undefined;
}

function mockAdapter(
  provider: 'azure' | 'volcengine',
  handler: (call: Call, attempt: number) => Promise<TTSProviderResult> | TTSProviderResult,
): { adapter: TTSProviderAdapter; calls: Call[] } {
  const calls: Call[] = [];
  const adapter: TTSProviderAdapter = {
    provider,
    async synthesize(text, profile, options) {
      const call: Call = {
        text,
        provider: profile.provider,
        voiceName: profile.voiceName,
        signal: options?.signal,
      };
      calls.push(call);
      return handler(call, calls.length);
    },
  };
  return { adapter, calls };
}

const profile = VOLCENGINE_VOICE_PROFILES['zh-female-warm'];
const azureProfile = {
  id: 'zh-female-fallback',
  provider: 'azure' as const,
  voiceName: 'zh-CN-XiaoxiaoNeural',
  rate: 1,
};

function okResult(words: WordBoundary[] = [{ text: '你好', startMs: 0, endMs: 200 }]) {
  return { audio: mp3Frames(4), format: 'mp3' as const, wordBoundaries: words };
}

describe('MEDIA-01 TTSClient', () => {
  it('VoiceProfile 音色配置符合 schema 且以火山引擎为 provider', () => {
    const entries = Object.entries(VOLCENGINE_VOICE_PROFILES);
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, value] of entries) {
      expect(key).toBe(value.id);
      expect(VoiceProfileSchema.parse(value)).toEqual(value);
      expect(value.provider).toBe('volcengine');
      expect(value.voiceName.length).toBeGreaterThan(0);
      expect(value.rate).toBeGreaterThanOrEqual(0.9);
      expect(value.rate).toBeLessThanOrEqual(1.2);
    }
  });

  it('mp3DurationMs 跳过 ID3v2 并累计帧时长', () => {
    expect(mp3DurationMs(new Uint8Array())).toBe(0);
    expect(mp3DurationMs(new Uint8Array([1, 2, 3]))).toBe(0);
    const one = mp3DurationMs(mp3Frames(1));
    expect(one).toBeGreaterThan(20);
    expect(one).toBeLessThan(30);
    expect(mp3DurationMs(mp3Frames(10))).toBe(Math.round((1152 * 1000 * 10) / 44100));
    const tagged = new Uint8Array(10 + 12 + 417 * 2);
    tagged.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 12], 0);
    tagged.set(mp3Frames(2), 22);
    expect(mp3DurationMs(tagged)).toBe(mp3DurationMs(mp3Frames(2)));
  });

  it('主 provider 成功时返回音频、词级时间戳、时长与来源', async () => {
    const sleeps: number[] = [];
    const primary = mockAdapter('volcengine', () => okResult());
    const fallback = mockAdapter('azure', () => okResult());
    const client = new TTSClient({
      primary: primary.adapter,
      fallback: fallback.adapter,
      retryDelayMs: 10,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    const result = await client.synthesize('你好', profile);
    expect(result.format).toBe('mp3');
    expect(result.audio).toEqual(mp3Frames(4));
    expect(result.durationMs).toBe(Math.round((1152 * 1000 * 4) / 44100));
    expect(result.wordBoundaries).toEqual([{ text: '你好', startMs: 0, endMs: 200 }]);
    expect(result.provider).toBe('volcengine');
    expect(result.fallback).toBe(false);
    expect(result.attempts).toBe(1);
    expect(primary.calls).toHaveLength(1);
    expect(primary.calls[0]).toMatchObject({ text: '你好', provider: 'volcengine' });
    expect(primary.calls[0]?.signal).toBeInstanceOf(AbortSignal);
    expect(fallback.calls).toHaveLength(0);
    expect(sleeps).toEqual([]);
  });

  it('主 provider 失败自动重试后切备，返回备来源并标注 fallback', async () => {
    const sleeps: number[] = [];
    const primary = mockAdapter('volcengine', () => {
      throw new Error('HTTP 500');
    });
    const fallback = mockAdapter('azure', () => okResult());
    const client = new TTSClient({
      primary: primary.adapter,
      fallback: fallback.adapter,
      fallbackProfile: azureProfile,
      maxAttempts: 2,
      retryDelayMs: 25,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    const result = await client.synthesize('你好', profile);
    expect(primary.calls).toHaveLength(2);
    expect(fallback.calls).toHaveLength(1);
    expect(primary.calls.every((call) => call.provider === 'volcengine')).toBe(true);
    expect(fallback.calls[0]?.provider).toBe('azure');
    expect(fallback.calls[0]?.voiceName).toBe('zh-CN-XiaoxiaoNeural');
    expect(sleeps).toEqual([25]);
    expect(result.provider).toBe('azure');
    expect(result.fallback).toBe(true);
    expect(result.attempts).toBe(3);
    expect(result.wordBoundaries).toEqual([{ text: '你好', startMs: 0, endMs: 200 }]);
  });

  it('主 provider 重试后成功时不切备', async () => {
    const sleeps: number[] = [];
    const primary = mockAdapter('volcengine', (_call, attempt) => {
      if (attempt === 1) throw new Error('temporary');
      return okResult();
    });
    const fallback = mockAdapter('azure', () => okResult());
    const client = new TTSClient({
      primary: primary.adapter,
      fallback: fallback.adapter,
      maxAttempts: 2,
      retryDelayMs: 5,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    const result = await client.synthesize('你好', profile);
    expect(primary.calls).toHaveLength(2);
    expect(fallback.calls).toHaveLength(0);
    expect(result.fallback).toBe(false);
    expect(result.provider).toBe('volcengine');
    expect(result.attempts).toBe(2);
    expect(sleeps).toEqual([5]);
  });

  it('超时触发切备且不阻塞主流程', async () => {
    const primary = mockAdapter(
      'volcengine',
      (_call, _attempt) =>
        new Promise<TTSProviderResult>((_resolve, reject) => {
          // 永不主动完成，只响应中止信号
          void _attempt;
          (_call.signal as AbortSignal | undefined)?.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    const fallback = mockAdapter('azure', () => okResult());
    const client = new TTSClient({
      primary: primary.adapter,
      fallback: fallback.adapter,
      fallbackProfile: azureProfile,
      maxAttempts: 1,
      timeoutMs: 25,
    });
    const started = Date.now();
    const result = await client.synthesize('你好', profile);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(primary.calls).toHaveLength(1);
    expect(fallback.calls).toHaveLength(1);
    expect(result.fallback).toBe(true);
    expect(result.provider).toBe('azure');
  });

  it('全部失败抛 TTSClientError，非法时间戳视为失败并切备', async () => {
    const badWords = [{ text: '坏', startMs: -1, endMs: 10 }];
    const primaryBad = mockAdapter('volcengine', () => okResult(badWords));
    const fallbackGood = mockAdapter('azure', () => okResult());
    const recover = new TTSClient({
      primary: primaryBad.adapter,
      fallback: fallbackGood.adapter,
      fallbackProfile: azureProfile,
      maxAttempts: 1,
    });
    const recovered = await recover.synthesize('你好', profile);
    expect(recovered.fallback).toBe(true);
    expect(recovered.provider).toBe('azure');

    const fail = mockAdapter('volcengine', () => {
      throw new Error('down');
    });
    const failFallback = mockAdapter('azure', () => {
      throw new Error('also down');
    });
    const client = new TTSClient({
      primary: fail.adapter,
      fallback: failFallback.adapter,
      maxAttempts: 2,
      sleep: async () => {},
    });
    await expect(client.synthesize('你好', profile)).rejects.toSatisfy((error: unknown) => {
      return error instanceof TTSClientError && error.code === 'TTS_ALL_PROVIDERS_FAILED';
    });
    expect(fail.calls).toHaveLength(2);
    expect(failFallback.calls).toHaveLength(2);
  });

  it('逆序时间戳被校验为失败并触发切备', async () => {
    const primary = mockAdapter('volcengine', () =>
      okResult([
        { text: '你', startMs: 100, endMs: 200 },
        { text: '好', startMs: 50, endMs: 60 },
      ]),
    );
    const fallback = mockAdapter('azure', () => okResult());
    const recover = new TTSClient({
      primary: primary.adapter,
      fallback: fallback.adapter,
      fallbackProfile: azureProfile,
      maxAttempts: 1,
    });
    const recovered = await recover.synthesize('你好', profile);
    expect(recovered.fallback).toBe(true);
    expect(recovered.provider).toBe('azure');

    const failOnly = new TTSClient({ primary: primary.adapter, maxAttempts: 1 });
    await expect(failOnly.synthesize('你好', profile)).rejects.toSatisfy((error: unknown) => {
      return error instanceof TTSClientError && error.code === 'TTS_ALL_PROVIDERS_FAILED';
    });
  });

  it('外部中止时直接抛 TTS_ABORTED 且不调用 provider', async () => {
    const primary = mockAdapter('volcengine', () => okResult());
    const client = new TTSClient({ primary: primary.adapter });
    const controller = new AbortController();
    controller.abort();
    await expect(client.synthesize('你好', profile, controller.signal)).rejects.toSatisfy(
      (error: unknown) => error instanceof TTSClientError && error.code === 'TTS_ABORTED',
    );
    expect(primary.calls).toHaveLength(0);
  });
});
