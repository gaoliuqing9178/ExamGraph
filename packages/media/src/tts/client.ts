/**
 * MEDIA-01 —— TTSClient 适配层（§5.8）。
 *
 * 统一接口返回 mp3 音频与词级毫秒时间戳；客户端处理主备 provider、超时与重试，
 * 并在结果中标注实际来源与是否切备。VoiceProfile 类型沿用 @examgraph/schema。
 *
 * 2026-12-15 负责人裁决：MEDIA-01 本轮以火山引擎实现并真实合成取证；
 * Azure 适配留后续批次，主备切换用 mock provider 验证。
 */
import { VoiceProfileSchema } from '@examgraph/schema';
import type { TTSProvider, VoiceProfile } from '@examgraph/schema';

export { VoiceProfileSchema };
export type { TTSProvider, VoiceProfile };

export const TTS_TIMEOUT_CODE = 'TTS_TIMEOUT';
export const TTS_ABORTED_CODE = 'TTS_ABORTED';
export const TTS_ALL_PROVIDERS_FAILED_CODE = 'TTS_ALL_PROVIDERS_FAILED';
export const TTS_INVALID_TIMESTAMPS_CODE = 'TTS_INVALID_TIMESTAMPS';

export interface WordBoundary {
  text: string;
  startMs: number;
  endMs: number;
  /** 可选：口播文本内 UTF-16 起始偏移（如 Azure WordBoundary），缺省时按顺序对齐 */
  textOffset?: number;
}

export interface TTSProviderResult {
  audio: Uint8Array;
  format: 'mp3';
  wordBoundaries: WordBoundary[];
  durationMs?: number;
}

export interface TTSProviderCallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface TTSProviderAdapter {
  readonly provider: TTSProvider;
  synthesize(
    text: string,
    profile: VoiceProfile,
    options?: TTSProviderCallOptions,
  ): Promise<TTSProviderResult>;
}

export interface TTSSynthesisResult {
  audio: Uint8Array;
  format: 'mp3';
  wordBoundaries: WordBoundary[];
  durationMs: number;
  /** 实际提供结果的 provider */
  provider: TTSProvider;
  /** 主 provider 失败后由备 provider 返回时为 true */
  fallback: boolean;
  /** 本次调用累计尝试次数（含主备） */
  attempts: number;
}

export interface TTSClientConfig {
  primary: TTSProviderAdapter;
  fallback?: TTSProviderAdapter;
  /** 切备时改写给备 provider 的 VoiceProfile；缺省沿用原 profile 并把 provider 改为备的 provider */
  fallbackProfile?: VoiceProfile;
  /** 每个 provider 最多尝试次数（含首次），默认 2 */
  maxAttempts?: number;
  /** 同一 provider 重试间隔，默认 200ms */
  retryDelayMs?: number;
  /** 单次尝试超时，默认 180000ms（生成式语音模型耗时较长） */
  timeoutMs?: number;
  /** 测试可注入的等待函数 */
  sleep?: (ms: number) => Promise<void>;
}

export class TTSClientError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'TTSClientError';
  }
}

/** 火山方舟 Seed-Audio 1.5 音色描述（与 VoiceProfile schema 一致，voiceName 为自然语言音色说明） */
export const VOLCENGINE_VOICE_PROFILES = {
  'zh-female-warm': {
    id: 'zh-female-warm',
    provider: 'volcengine',
    voiceName: '清晰温暖的中文女声',
    rate: 1,
  },
  'zh-female-calm': {
    id: 'zh-female-calm',
    provider: 'volcengine',
    voiceName: '沉稳平和的中文女声',
    rate: 1.05,
  },
} as const satisfies Record<string, VoiceProfile>;

export type VolcengineVoiceProfileId = keyof typeof VOLCENGINE_VOICE_PROFILES;

const V1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const V2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES: Record<'1' | '2' | '25', readonly number[]> = {
  '1': [44100, 48000, 32000],
  '2': [22050, 24000, 16000],
  '25': [11025, 12000, 8000],
};

/**
 * 从 MP3 字节解析时长（毫秒）：跳过 ID3v2，按 MPEG Layer III 帧头累计时长。
 * 无法识别帧时返回 0，不猜测时长。
 */
export function mp3DurationMs(audio: Uint8Array): number {
  let offset = 0;
  if (
    audio.length >= 10 &&
    audio[0] === 0x49 &&
    audio[1] === 0x44 &&
    audio[2] === 0x33
  ) {
    const size =
      ((audio[6]! & 0x7f) << 21) |
      ((audio[7]! & 0x7f) << 14) |
      ((audio[8]! & 0x7f) << 7) |
      (audio[9]! & 0x7f);
    offset = 10 + size;
  }
  let totalMs = 0;
  let position = offset;
  while (position + 4 <= audio.length) {
    if (audio[position] !== 0xff || (audio[position + 1]! & 0xe0) !== 0xe0) break;
    const byte1 = audio[position + 1]!;
    const byte2 = audio[position + 2]!;
    const versionBits = (byte1 >> 3) & 0x03;
    const layerBits = (byte1 >> 1) & 0x03;
    if (layerBits !== 1 || versionBits === 1) break;
    const bitrateIndex = (byte2 >> 4) & 0x0f;
    const sampleRateIndex = (byte2 >> 2) & 0x03;
    const padding = (byte2 >> 1) & 0x01;
    if (bitrateIndex === 0 || bitrateIndex === 15 || sampleRateIndex === 3) break;
    const version = versionBits === 3 ? '1' : versionBits === 2 ? '2' : '25';
    const bitrate = (version === '1' ? V1_L3_BITRATES : V2_L3_BITRATES)[bitrateIndex];
    const sampleRate = SAMPLE_RATES[version][sampleRateIndex];
    if (bitrate === undefined || bitrate === 0 || sampleRate === undefined) break;
    const samplesPerFrame = version === '1' ? 1152 : 576;
    const frameSize =
      Math.floor((((version === '1' ? 144 : 72) * bitrate * 1000) / sampleRate) + padding);
    if (frameSize <= 4 || position + frameSize > audio.length) break;
    totalMs += (samplesPerFrame * 1000) / sampleRate;
    position += frameSize;
  }
  return Math.round(totalMs);
}

/** 组合外部中止信号与单次超时；调用方必须在 finally 中 dispose。 */
export function withTimeoutSignal(
  signal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(TTS_TIMEOUT_CODE));
  }, Math.max(1, timeoutMs));
  const onAbort = (): void => {
    controller.abort(signal?.reason);
  };
  if (signal !== undefined) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

function awaitWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(
      signal.reason instanceof Error ? signal.reason : new Error(TTS_TIMEOUT_CODE),
    );
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(signal.reason instanceof Error ? signal.reason : new Error(TTS_TIMEOUT_CODE));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error('TTS_PROVIDER_FAILED'));
      },
    );
  });
}

function validateWordBoundaries(words: readonly WordBoundary[]): WordBoundary[] {
  let previousStart = -Infinity;
  return words.map((word) => {
    if (
      typeof word.text !== 'string' ||
      word.text.trim() === '' ||
      !Number.isFinite(word.startMs) ||
      !Number.isFinite(word.endMs) ||
      word.startMs < 0 ||
      word.endMs < word.startMs ||
      word.startMs < previousStart
    ) {
      throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
    }
    previousStart = word.startMs;
    if (
      word.textOffset !== undefined &&
      (!Number.isInteger(word.textOffset) || word.textOffset < 0)
    ) {
      throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
    }
    return word.textOffset === undefined
      ? { text: word.text, startMs: word.startMs, endMs: word.endMs }
      : {
          text: word.text,
          startMs: word.startMs,
          endMs: word.endMs,
          textOffset: word.textOffset,
        };
  });
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export class TTSClient {
  private readonly primary: TTSProviderAdapter;
  private readonly fallback: TTSProviderAdapter | undefined;
  private readonly fallbackProfile: VoiceProfile | undefined;
  private readonly maxAttempts: number;
  private readonly retryDelayMs: number;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(config: TTSClientConfig) {
    this.primary = config.primary;
    this.fallback = config.fallback;
    this.fallbackProfile = config.fallbackProfile;
    this.maxAttempts = Math.max(1, Math.floor(config.maxAttempts ?? 2));
    this.retryDelayMs = Math.max(0, config.retryDelayMs ?? 200);
    this.timeoutMs = Math.max(1, config.timeoutMs ?? 180_000);
    this.sleep = config.sleep ?? defaultSleep;
  }

  async synthesize(
    text: string,
    profile: VoiceProfile,
    signal?: AbortSignal,
  ): Promise<TTSSynthesisResult> {
    if (signal?.aborted) throw new TTSClientError(TTS_ABORTED_CODE);
    const candidates: Array<{ adapter: TTSProviderAdapter; isFallback: boolean }> = [
      { adapter: this.primary, isFallback: false },
    ];
    if (this.fallback !== undefined) {
      candidates.push({ adapter: this.fallback, isFallback: true });
    }
    let attempts = 0;
    for (const { adapter, isFallback } of candidates) {
      const effectiveProfile = this.profileFor(adapter, isFallback, profile);
      for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
        if (signal?.aborted) throw new TTSClientError(TTS_ABORTED_CODE);
        attempts += 1;
        const timeout = withTimeoutSignal(signal, this.timeoutMs);
        try {
          const raw = await awaitWithSignal(
            adapter.synthesize(text, effectiveProfile, {
              signal: timeout.signal,
              timeoutMs: this.timeoutMs,
            }),
            timeout.signal,
          );
          if (!(raw.audio instanceof Uint8Array) || raw.audio.byteLength === 0) {
            throw new TTSClientError('TTS_EMPTY_AUDIO');
          }
          const wordBoundaries = validateWordBoundaries(raw.wordBoundaries);
          const durationMs =
            raw.durationMs !== undefined && Number.isFinite(raw.durationMs)
              ? raw.durationMs
              : mp3DurationMs(raw.audio);
          return {
            audio: raw.audio,
            format: 'mp3',
            wordBoundaries,
            durationMs,
            provider: adapter.provider,
            fallback: isFallback,
            attempts,
          };
        } catch {
          if (signal?.aborted) throw new TTSClientError(TTS_ABORTED_CODE);
          if (attempt + 1 < this.maxAttempts && this.retryDelayMs > 0) {
            await this.sleep(this.retryDelayMs);
          }
        } finally {
          timeout.dispose();
        }
      }
    }
    throw new TTSClientError(TTS_ALL_PROVIDERS_FAILED_CODE);
  }

  private profileFor(
    adapter: TTSProviderAdapter,
    isFallback: boolean,
    profile: VoiceProfile,
  ): VoiceProfile {
    if (adapter.provider === profile.provider) return profile;
    if (isFallback && this.fallbackProfile !== undefined) return this.fallbackProfile;
    return { ...profile, provider: adapter.provider };
  }
}
