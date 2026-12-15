/**
 * MEDIA-01 火山引擎（火山方舟 Ark 音频生成 Seed-Audio 1.5）provider。
 *
 * 依据 2026-12-15 负责人裁决与实测：用 Ark LLM Key 调用
 * POST https://ark.cn-beijing.volces.com/api/v3/contents/generations
 * - 模型 doubao-seed-audio-1-5-261128，output_format=mp3
 * - include=["subtitles.jsonl"] 获取逐字时间戳（秒，字段 char/start/end）
 * - 响应给出音频与字幕的临时 TOS URL；本 provider 下载音频字节与字幕内容
 * - 文本中的 <break time="400ms"/> 转为带时间轴与静默间隔的朗读提示
 *
 * 缺字幕/时间戳时返回空边界，绝不伪造；非法时间戳/错误响应直接拒绝。
 */
import {
  mp3DurationMs,
  withTimeoutSignal,
  type TTSProviderAdapter,
  type TTSProviderResult,
  type WordBoundary,
  type VoiceProfile,
} from './client.js';

export const DEFAULT_VOLCENGINE_BASE_URL =
  'https://ark.cn-beijing.volces.com/api/v3/contents/generations';
export const DEFAULT_VOLCENGINE_MODEL = 'doubao-seed-audio-1-5-261128';
export const DEFAULT_VOLCENGINE_SAMPLE_RATE = 24000;
export const DEFAULT_VOLCENGINE_TIMEOUT_MS = 180_000;

export interface VolcengineTTSConfig {
  /** 火山方舟 API Key（Bearer 鉴权） */
  apiKey: string;
  baseUrl?: string;
  model?: string;
  sampleRate?: number;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class TTSProviderError extends Error {
  readonly status: number;
  readonly code: string | number | undefined;

  constructor(status: number, code?: string | number) {
    super('TTS_UPSTREAM_ERROR');
    this.name = 'TTSProviderError';
    this.status = status;
    this.code = code;
  }
}

function roundMs(seconds: number): number {
  return Number((seconds * 1000).toFixed(3));
}

function stripSsml(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

interface PromptPart {
  text: string;
  pauseAfterMs?: number;
}

function splitPauses(text: string): PromptPart[] {
  const parts: PromptPart[] = [];
  const breakRe = /<break\s+time="(\d+)ms"\s*\/>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = breakRe.exec(text)) !== null) {
    const segment = stripSsml(text.slice(lastIndex, match.index)).trim();
    const pause = Number(match[1]);
    if (segment !== '') {
      const part: PromptPart = { text: segment };
      if (Number.isFinite(pause) && pause > 0) part.pauseAfterMs = pause;
      parts.push(part);
    }
    lastIndex = match.index + match[0].length;
  }
  const tail = stripSsml(text.slice(lastIndex)).trim();
  if (tail !== '') parts.push({ text: tail });
  if (parts.length === 0) {
    const fallback = stripSsml(text).trim();
    if (fallback !== '') parts.push({ text: fallback });
  }
  return parts;
}

export function buildVolcenginePrompt(text: string, profile: VoiceProfile): string {
  const parts = splitPauses(text);
  const pauseMs = parts.find((part) => part.pauseAfterMs !== undefined)?.pauseAfterMs ?? 0;
  if (pauseMs <= 0) {
    return `请用${profile.voiceName}朗读以下文本，只朗读文本本身，不要添加或删减内容：${parts
      .map((part) => part.text)
      .join('')}`;
  }
  // 实测 Seed-Audio 中文朗读约 4.9 字/秒；按该速率估算时间段并按停顿标签留白
  const timeline: string[] = [];
  let cursor = 0;
  for (const part of parts) {
    const durationSec = Math.max(0.5, part.text.length / 4.9);
    const start = cursor;
    const end = cursor + durationSec;
    timeline.push(`[${start.toFixed(2)}s:${end.toFixed(2)}s]“${part.text}”`);
    cursor = end + (part.pauseAfterMs ?? 0) / 1000;
  }
  return `请用${profile.voiceName}按以下时间轴朗读，严格在指定时间点开始与结束，时间段之间的空白表示静默停顿（约 ${pauseMs} 毫秒），不要添加或删减文字：${timeline.join('')}`;
}

export function parseVolcengineSubtitles(text: string): WordBoundary[] {
  const boundaries: WordBoundary[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new TTSProviderError(502, 'INVALID_SUBTITLES');
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new TTSProviderError(502, 'INVALID_SUBTITLES');
    }
    const record = parsed as { char?: unknown; start?: unknown; end?: unknown };
    const char = record.char;
    const start = record.start;
    const end = record.end;
    if (
      typeof char !== 'string' ||
      char === '' ||
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end < start
    ) {
      throw new TTSProviderError(502, 'INVALID_TIMESTAMP');
    }
    boundaries.push({ text: char, startMs: roundMs(start), endMs: roundMs(end) });
  }
  return boundaries;
}

function assertHttpsUrl(raw: unknown, code: string): string {
  if (typeof raw !== 'string' || raw === '') throw new TTSProviderError(502, code);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new TTSProviderError(502, code);
  }
  if (url.protocol !== 'https:') throw new TTSProviderError(502, code);
  return raw;
}

interface ArkGenerationResponse {
  content?: {
    audios?: Array<{ url?: unknown }>;
    subtitles?: Array<{ format?: unknown; url?: unknown }>;
  };
  usage?: { duration_ms?: unknown; final_duration_ms?: unknown };
}

export function createVolcengineProvider(config: VolcengineTTSConfig): TTSProviderAdapter {
  const apiKey = config.apiKey.trim();
  if (apiKey === '') throw new Error('MISSING_TTS_API_KEY');
  const baseUrl = config.baseUrl ?? DEFAULT_VOLCENGINE_BASE_URL;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error('INVALID_TTS_CONFIG');
  }
  if (parsedUrl.protocol !== 'https:') throw new Error('INVALID_TTS_CONFIG');
  const fetchImpl = config.fetch ?? fetch;
  const model = config.model ?? DEFAULT_VOLCENGINE_MODEL;
  const sampleRate = config.sampleRate ?? DEFAULT_VOLCENGINE_SAMPLE_RATE;
  const timeoutMs = config.timeoutMs ?? DEFAULT_VOLCENGINE_TIMEOUT_MS;

  return {
    provider: 'volcengine',
    async synthesize(text, profile, options): Promise<TTSProviderResult> {
      if (profile.provider !== 'volcengine') {
        throw new TTSProviderError(400, 'PROVIDER_MISMATCH');
      }
      if (text.trim() === '') throw new TTSProviderError(400, 'EMPTY_TEXT');
      const prompt = buildVolcenginePrompt(text, profile);
      const payload = {
        model,
        content: [{ type: 'text', text: prompt }],
        output_format: 'mp3',
        include: ['subtitles.jsonl'],
        audio_config: {
          sample_rate: sampleRate,
          speech_rate: Math.round((profile.rate - 1) * 100),
        },
      };
      const timeout = withTimeoutSignal(options?.signal, options?.timeoutMs ?? timeoutMs);
      try {
        let generation: Response;
        try {
          generation = await fetchImpl(baseUrl, {
            method: 'POST',
            redirect: 'error',
            signal: timeout.signal,
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });
        } catch (error) {
          if (options?.signal?.aborted) throw error;
          throw new TTSProviderError(503);
        }
        if (!generation.ok) throw new TTSProviderError(generation.status);
        let body: unknown;
        try {
          body = JSON.parse(await generation.text());
        } catch {
          throw new TTSProviderError(502, 'INVALID_JSON');
        }
        const parsed = body as ArkGenerationResponse;
        const audioUrl = assertHttpsUrl(parsed.content?.audios?.[0]?.url, 'MISSING_AUDIO');
        const subtitleEntry = parsed.content?.subtitles?.find(
          (entry) => entry.format === 'jsonl' && typeof entry.url === 'string',
        );
        let wordBoundaries: WordBoundary[] = [];
        try {
          const audioResponse = await fetchImpl(audioUrl, { signal: timeout.signal });
          if (!audioResponse.ok) throw new TTSProviderError(audioResponse.status);
          const audio = new Uint8Array(await audioResponse.arrayBuffer());
          if (audio.byteLength === 0) throw new TTSProviderError(502, 'EMPTY_AUDIO');
          if (subtitleEntry !== undefined) {
            const subtitleUrl = assertHttpsUrl(subtitleEntry.url, 'INVALID_SUBTITLES');
            const subtitleResponse = await fetchImpl(subtitleUrl, { signal: timeout.signal });
            if (!subtitleResponse.ok) throw new TTSProviderError(subtitleResponse.status);
            wordBoundaries = parseVolcengineSubtitles(await subtitleResponse.text());
          }
          const durationMs = mp3DurationMs(audio);
          const usageDuration =
            typeof parsed.usage?.final_duration_ms === 'number'
              ? parsed.usage.final_duration_ms
              : typeof parsed.usage?.duration_ms === 'number'
                ? parsed.usage.duration_ms
                : 0;
          return {
            audio,
            format: 'mp3',
            wordBoundaries,
            durationMs: durationMs > 0 ? durationMs : usageDuration,
          };
        } catch (error) {
          if (options?.signal?.aborted) throw error;
          if (error instanceof TTSProviderError) throw error;
          throw new TTSProviderError(503);
        }
      } finally {
        timeout.dispose();
      }
    },
  };
}
