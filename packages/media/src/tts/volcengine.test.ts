import { describe, expect, it } from 'vitest';

import {
  DEFAULT_VOLCENGINE_BASE_URL,
  DEFAULT_VOLCENGINE_MODEL,
  VOLCENGINE_VOICE_PROFILES,
  createVolcengineProvider,
} from '../index.js';

function mp3Frames(count: number): Uint8Array {
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const out = new Uint8Array(frame.length * count);
  for (let index = 0; index < count; index += 1) {
    out.set(frame, index * frame.length);
  }
  return out;
}

interface Captured {
  url: string;
  init: RequestInit;
}

interface Route {
  status?: number;
  body: string | Uint8Array;
}

function routedFetch(routes: Record<string, Route>): { fetchImpl: typeof fetch; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init: init ?? {} });
    const route = routes[url];
    if (route === undefined) throw new Error(`unexpected fetch: ${url}`);
    const status = route.status ?? 200;
    if (typeof route.body === 'string') {
      return new Response(route.body, { status });
    }
    return new Response(Buffer.from(route.body), { status });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const AUDIO_URL = 'https://tos.example/audio.mp3';
const SUBTITLE_URL = 'https://tos.example/subs.jsonl';

function generationBody(options: { subtitles?: boolean; usage?: boolean } = {}): string {
  const content: Record<string, unknown> = { audios: [{ url: AUDIO_URL }] };
  if (options.subtitles !== false) {
    content.subtitles = [{ format: 'jsonl', url: SUBTITLE_URL }];
  }
  return JSON.stringify({
    content,
    output_format: 'mp3',
    ...(options.usage === false ? {} : { usage: { duration_ms: 5000, final_duration_ms: 300 } }),
  });
}

const profile = VOLCENGINE_VOICE_PROFILES['zh-female-warm'];

describe('MEDIA-01 火山方舟 Seed-Audio TTS provider', () => {
  it('按 Ark contents/generations 提交请求，下载音频并解析 subtitles.jsonl 字符时间戳', async () => {
    const audio = mp3Frames(12);
    const subtitles = [
      JSON.stringify({ char: '你', start: 0.1, end: 0.2 }),
      JSON.stringify({ char: '好', start: 0.2, end: 0.35 }),
    ].join('\n');
    const { fetchImpl, calls } = routedFetch({
      [DEFAULT_VOLCENGINE_BASE_URL]: { body: generationBody() },
      [AUDIO_URL]: { body: audio },
      [SUBTITLE_URL]: { body: subtitles },
    });
    const provider = createVolcengineProvider({ apiKey: 'secret-test-key', fetch: fetchImpl });
    const result = await provider.synthesize('你好', { ...profile, rate: 1.1 });

    expect(calls.map((call) => call.url)).toEqual([
      DEFAULT_VOLCENGINE_BASE_URL,
      AUDIO_URL,
      SUBTITLE_URL,
    ]);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.redirect).toBe('error');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer secret-test-key');
    expect(headers['Content-Type']).toBe('application/json');
    const payload = JSON.parse(String(calls[0]?.init.body)) as {
      model: string;
      content: Array<{ type: string; text: string }>;
      output_format: string;
      include: string[];
      audio_config: { sample_rate: number; speech_rate: number };
    };
    expect(payload.model).toBe(DEFAULT_VOLCENGINE_MODEL);
    expect(payload.content).toHaveLength(1);
    expect(payload.content[0]?.type).toBe('text');
    expect(payload.content[0]?.text).toContain(profile.voiceName);
    expect(payload.content[0]?.text).toContain('你好');
    expect(payload.output_format).toBe('mp3');
    expect(payload.include).toEqual(['subtitles.jsonl']);
    expect(payload.audio_config).toMatchObject({ sample_rate: 24000, speech_rate: 10 });

    expect(result.format).toBe('mp3');
    expect(result.audio).toEqual(audio);
    expect(result.wordBoundaries).toEqual([
      { text: '你', startMs: 100, endMs: 200 },
      { text: '好', startMs: 200, endMs: 350 },
    ]);
    expect(result.durationMs).toBe(Math.round((1152 * 1000 * 12) / 44100));
  });

  it('带 400ms 停顿的 SSML 文本转为时间轴提示，不把标签送给模型朗读', async () => {
    const subtitles = [
      { char: '第', start: 0.1, end: 0.2 },
      { char: '一', start: 0.2, end: 0.3 },
      { char: '段', start: 0.3, end: 0.4 },
      { char: '。', start: 0.4, end: 0.4 },
      { char: '第', start: 0.8, end: 0.9 },
      { char: '二', start: 0.9, end: 1.0 },
      { char: '段', start: 1.0, end: 1.1 },
      { char: '。', start: 1.1, end: 1.1 },
    ]
      .map((entry) => JSON.stringify(entry))
      .join('\n');
    const { fetchImpl, calls } = routedFetch({
      [DEFAULT_VOLCENGINE_BASE_URL]: { body: generationBody() },
      [AUDIO_URL]: { body: mp3Frames(20) },
      [SUBTITLE_URL]: { body: subtitles },
    });
    const provider = createVolcengineProvider({ apiKey: 'secret-test-key', fetch: fetchImpl });
    const result = await provider.synthesize('第一段。<break time="400ms"/>第二段。', profile);
    const payload = JSON.parse(String(calls[0]?.init.body)) as {
      content: Array<{ type: string; text: string }>;
    };
    const prompt = payload.content[0]?.text ?? '';
    expect(prompt).not.toContain('<break');
    expect(prompt).toContain('时间轴');
    expect(prompt).toContain('约 400 毫秒');
    expect(prompt).toContain('第一段。');
    expect(prompt).toContain('第二段。');
    expect(result.wordBoundaries.map((boundary) => boundary.text).join('')).toBe('第一段。第二段。');
    const firstEnd = result.wordBoundaries[3]!.endMs;
    const secondStart = result.wordBoundaries[4]!.startMs;
    expect(secondStart - firstEnd).toBe(400);
  });

  it('HTTP 错误、缺音频、坏 JSON、下载失败与非法时间戳都被拒绝且不泄露密钥', async () => {
    const key = 'secret-test-key';
    const assertSafeError = async (promise: Promise<unknown>) => {
      await expect(promise).rejects.toSatisfy((error: unknown) => {
        return (
          error instanceof Error &&
          error.name === 'TTSProviderError' &&
          /TTS_\w+/.test(error.message) &&
          !error.message.includes(key)
        );
      });
    };

    const http500 = createVolcengineProvider({
      apiKey: key,
      fetch: routedFetch({ [DEFAULT_VOLCENGINE_BASE_URL]: { status: 500, body: '' } }).fetchImpl,
    });
    await assertSafeError(http500.synthesize('你好', profile));

    const badJson = createVolcengineProvider({
      apiKey: key,
      fetch: routedFetch({ [DEFAULT_VOLCENGINE_BASE_URL]: { body: 'not-json' } }).fetchImpl,
    });
    await assertSafeError(badJson.synthesize('你好', profile));

    const missingAudio = createVolcengineProvider({
      apiKey: key,
      fetch: routedFetch({
        [DEFAULT_VOLCENGINE_BASE_URL]: { body: JSON.stringify({ content: { audios: [] } }) },
      }).fetchImpl,
    });
    await assertSafeError(missingAudio.synthesize('你好', profile));

    const insecureAudio = createVolcengineProvider({
      apiKey: key,
      fetch: routedFetch({
        [DEFAULT_VOLCENGINE_BASE_URL]: {
          body: JSON.stringify({ content: { audios: [{ url: 'http://tos.example/a.mp3' }] } }),
        },
        'http://tos.example/a.mp3': { body: mp3Frames(2) },
      }).fetchImpl,
    });
    await assertSafeError(insecureAudio.synthesize('你好', profile));

    const audioDownloadFails = createVolcengineProvider({
      apiKey: key,
      fetch: routedFetch({
        [DEFAULT_VOLCENGINE_BASE_URL]: { body: generationBody() },
        [AUDIO_URL]: { status: 404, body: '' },
        [SUBTITLE_URL]: { body: '' },
      }).fetchImpl,
    });
    await assertSafeError(audioDownloadFails.synthesize('你好', profile));

    for (const badSubtitles of [
      'not-json',
      JSON.stringify({ char: '你', start: 0.5, end: 0.2 }),
      JSON.stringify({ char: '你', start: -0.1, end: 0.2 }),
      JSON.stringify({ char: '你', start: 0.1, end: '0.2' }),
      JSON.stringify({ char: '', start: 0.1, end: 0.2 }),
    ]) {
      const invalid = createVolcengineProvider({
        apiKey: key,
        fetch: routedFetch({
          [DEFAULT_VOLCENGINE_BASE_URL]: { body: generationBody() },
          [AUDIO_URL]: { body: mp3Frames(2) },
          [SUBTITLE_URL]: { body: badSubtitles },
        }).fetchImpl,
      });
      await assertSafeError(invalid.synthesize('你好', profile));
    }
  });

  it('缺少字幕时不伪造词级时间戳，返回空边界', async () => {
    const { fetchImpl, calls } = routedFetch({
      [DEFAULT_VOLCENGINE_BASE_URL]: { body: generationBody({ subtitles: false }) },
      [AUDIO_URL]: { body: mp3Frames(2) },
    });
    const provider = createVolcengineProvider({ apiKey: 'secret-test-key', fetch: fetchImpl });
    const result = await provider.synthesize('你好', profile);
    expect(result.wordBoundaries).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  it('缺少 API Key、非 https 地址或音色 provider 不匹配时拒绝', async () => {
    expect(() => createVolcengineProvider({ apiKey: '' })).toThrow(/MISSING_TTS_API_KEY/);
    expect(() => createVolcengineProvider({ apiKey: '   ' })).toThrow(/MISSING_TTS_API_KEY/);
    expect(() =>
      createVolcengineProvider({ apiKey: 'secret-test-key', baseUrl: 'http://example.com/tts' }),
    ).toThrow(/INVALID_TTS_CONFIG/);
    const provider = createVolcengineProvider({
      apiKey: 'secret-test-key',
      fetch: routedFetch({}).fetchImpl,
    });
    await expect(
      provider.synthesize('你好', { ...profile, provider: 'azure' }),
    ).rejects.toThrow(/TTS_\w+/);
  });
});
