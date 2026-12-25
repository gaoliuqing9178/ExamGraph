/**
 * MEDIA-03 —— TTS 合成管线纯函数核心（§5.8、§3.6、§5.4）。
 *
 * 严格遵循 ADR-3：仅使用 Web 标准 API（TextEncoder / crypto.subtle），无 node:*、无 IO。
 * - 按句切分 ≤200 字分片，保留段间 400ms 停顿；
 * - 剥离 ID3v2 / Xing / Info / VBRI / ID3v1 元数据后做 MPEG Layer III 帧级拼接，
 *   保证总时长等于各分片解码时长之和（AC3）；
 * - 按句 ID、textOffset（Azure）或单调字符/标点对齐（火山引擎）聚合 AudioSegment，
 *   缺词边界或任一句无匹配时直接抛错，严禁伪造精确时间轴（AC2）；
 * - 并发度上限 3，单分片就绪回调支撑 D7 首段先播；
 * - MAX_TTS_CHARS_PER_COURSE 默认 12 万字预算调度（AC4）。
 */
import type { AudioSegment, VoiceProfile } from '@examgraph/schema';

import { SCRIPT_PAUSE_MS, type NarrationScript, type ScriptSegmentKind } from './script.js';
import {
  TTSClientError,
  TTS_INVALID_TIMESTAMPS_CODE,
  type TTSClient,
  type TTSProvider,
  type WordBoundary,
} from './tts/client.js';

export const DEFAULT_TTS_CHUNK_MAX_CHARS = 200;
export const DEFAULT_TTS_CONCURRENCY = 3;
export const DEFAULT_MAX_TTS_CHARS_PER_COURSE = 120_000;

export interface ChunkSentence {
  sentenceId: string;
  segmentId: string;
  segmentKind: ScriptSegmentKind;
  text: string;
  /** 本句在分片纯文本中的 UTF-16 起始偏移 */
  charOffset: number;
  /** 句后停顿（段边界为 SCRIPT_PAUSE_MS = 400ms，段内为 0） */
  pauseAfterMs: number;
}

export interface NarrationChunk {
  index: number;
  sentences: ChunkSentence[];
  plainText: string;
  /** 传给 TTSClient 的文本；跨段处含 `<break time="400ms"/>` */
  ssmlText: string;
  /** 分片正文 Unicode 码点数（不含 XML 标签） */
  charCount: number;
}

export interface ExtractedMp3Frames {
  frames: Uint8Array;
  frameCount: number;
  /** 解码帧精确总时长（毫秒，保留 3 位小数） */
  durationMs: number;
  sampleRate: number;
  bitrate: number;
}

export interface ConcatenatedMp3 {
  audio: Uint8Array;
  /** 整数毫秒（与 AudioAsset / DB integer 一致） */
  durationMs: number;
  /** 精确毫秒总时长（内部偏移累加用） */
  exactDurationMs: number;
  chunkDurationsMs: number[];
  chunkExactDurationsMs: number[];
}

export interface SynthesizedChunkInfo {
  index: number;
  totalChunks: number;
  audio: Uint8Array;
  durationMs: number;
  sentenceIds: string[];
  segments: AudioSegment[];
  text: string;
  provider: TTSProvider;
  fallback: boolean;
  attempts: number;
}

export interface SynthesizeNarrationOptions {
  maxChunkChars?: number;
  concurrency?: number;
  signal?: AbortSignal;
  /** 每完成一个合法分片即回调（用于 D7 首段落盘先播） */
  onChunkReady?: (chunk: SynthesizedChunkInfo) => void | Promise<void>;
}

export interface SynthesizeNarrationResult {
  hash: string;
  audio: Uint8Array;
  format: 'mp3';
  durationMs: number;
  chunkDurationsMs: number[];
  segments: AudioSegment[];
  chunkCount: number;
  charCount: number;
  provider: TTSProvider;
  fallback: boolean;
  attempts: number;
}

export interface AudioBudgetCandidate {
  nodeId: string;
  charCount: number;
  /** 主线顺序索引（0-based），非主线节点为 null */
  mainLineOrder: number | null;
  confusion: number;
  cached: boolean;
}

export interface AudioBudgetDecision extends AudioBudgetCandidate {
  billedChars: number;
}

export interface AudioBudgetPlan {
  selected: AudioBudgetDecision[];
  skipped: AudioBudgetCandidate[];
  totalBilledChars: number;
  cachedCount: number;
  budgetChars: number;
}

const V1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const V2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES: Record<'1' | '2' | '25', readonly number[]> = {
  '1': [44100, 48000, 32000],
  '2': [22050, 24000, 16000],
  '25': [11025, 12000, 8000],
};

function roundMs3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function codePointLength(value: string): number {
  return [...value].length;
}

function splitByCharLimit(text: string, maxChars: number): string[] {
  const chars = [...text];
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += maxChars) {
    out.push(chars.slice(i, i + maxChars).join(''));
  }
  return out;
}

function splitByPatternKeepingDelimiter(text: string, delimiterRe: RegExp): string[] {
  const parts: string[] = [];
  let lastIndex = 0;
  delimiterRe.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = delimiterRe.exec(text)) !== null) {
    const end = match.index + match[0].length;
    const slice = text.slice(lastIndex, end);
    if (slice !== '') parts.push(slice);
    lastIndex = end;
  }
  const tail = text.slice(lastIndex);
  if (tail !== '') parts.push(tail);
  return parts;
}

function splitSegmentIntoSentences(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (trimmed === '') return [];
  const rawSentences = splitByPatternKeepingDelimiter(
    trimmed,
    /[。！？；.!?;]+[”’」』）】"')\]\s]*/g,
  );
  const out: string[] = [];
  for (const sentence of rawSentences) {
    if (codePointLength(sentence) <= maxChars) {
      out.push(sentence);
      continue;
    }
    const clauses = splitByPatternKeepingDelimiter(sentence, /[，、：,:]+[”’」』）】"')\]\s]*/g);
    let buffer = '';
    for (const clause of clauses) {
      if (codePointLength(clause) > maxChars) {
        if (buffer !== '') {
          out.push(buffer);
          buffer = '';
        }
        out.push(...splitByCharLimit(clause, maxChars));
        continue;
      }
      if (buffer !== '' && codePointLength(buffer) + codePointLength(clause) > maxChars) {
        out.push(buffer);
        buffer = clause;
      } else {
        buffer += clause;
      }
    }
    if (buffer !== '') out.push(buffer);
  }
  return out;
}

/**
 * 将 NarrationScript 按句切分为 ≤maxChars 字的分片；跨段边界在 ssmlText 中保留 400ms 停顿。
 */
export function chunkNarrationScript(
  script: NarrationScript,
  maxChars = DEFAULT_TTS_CHUNK_MAX_CHARS,
): NarrationChunk[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const units: Array<{
    sentenceId: string;
    segmentId: string;
    segmentKind: ScriptSegmentKind;
    text: string;
    pauseAfterMs: number;
  }> = [];

  const nonEmptySegments = script.segments.filter((segment) => segment.text.trim() !== '');
  for (let segIdx = 0; segIdx < nonEmptySegments.length; segIdx += 1) {
    const segment = nonEmptySegments[segIdx]!;
    const pieces = splitSegmentIntoSentences(segment.text, limit);
    const hasNextSegment = segIdx + 1 < nonEmptySegments.length;
    for (let pieceIdx = 0; pieceIdx < pieces.length; pieceIdx += 1) {
      const piece = pieces[pieceIdx]!;
      const sentenceId = pieces.length === 1 ? segment.id : `${segment.id}-s${pieceIdx + 1}`;
      const isLastInSegment = pieceIdx + 1 === pieces.length;
      units.push({
        sentenceId,
        segmentId: segment.id,
        segmentKind: segment.kind,
        text: piece,
        pauseAfterMs: isLastInSegment && hasNextSegment ? SCRIPT_PAUSE_MS : 0,
      });
    }
  }

  const chunks: NarrationChunk[] = [];
  let bucket: typeof units = [];
  let bucketChars = 0;

  const flush = (): void => {
    if (bucket.length === 0) return;
    let charOffset = 0;
    const sentences: ChunkSentence[] = [];
    const ssmlParts: string[] = [];
    for (let i = 0; i < bucket.length; i += 1) {
      const unit = bucket[i]!;
      sentences.push({ ...unit, charOffset });
      charOffset += unit.text.length;
      ssmlParts.push(escapeXml(unit.text));
      if (i + 1 < bucket.length && unit.pauseAfterMs > 0) {
        ssmlParts.push(`<break time="${unit.pauseAfterMs}ms"/>`);
      }
    }
    const plainText = sentences.map((s) => s.text).join('');
    chunks.push({
      index: chunks.length,
      sentences,
      plainText,
      ssmlText: ssmlParts.join(''),
      charCount: bucketChars,
    });
    bucket = [];
    bucketChars = 0;
  };

  for (const unit of units) {
    const len = codePointLength(unit.text);
    if (bucket.length > 0 && bucketChars + len > limit) flush();
    bucket.push(unit);
    bucketChars += len;
  }
  flush();
  return chunks;
}

function isMetadataMp3Frame(
  audio: Uint8Array,
  frameStart: number,
  frameSize: number,
  version: '1' | '2' | '25',
  channelMode: number,
): boolean {
  const isMono = channelMode === 3;
  const sideInfo = version === '1' ? (isMono ? 17 : 32) : isMono ? 9 : 17;
  const xingPos = frameStart + 4 + sideInfo;
  if (xingPos + 4 <= frameStart + frameSize) {
    const tag = String.fromCharCode(
      audio[xingPos]!,
      audio[xingPos + 1]!,
      audio[xingPos + 2]!,
      audio[xingPos + 3]!,
    );
    if (tag === 'Xing' || tag === 'Info') return true;
  }
  const vbriPos = frameStart + 36;
  if (vbriPos + 4 <= frameStart + frameSize) {
    const tag = String.fromCharCode(
      audio[vbriPos]!,
      audio[vbriPos + 1]!,
      audio[vbriPos + 2]!,
      audio[vbriPos + 3]!,
    );
    if (tag === 'VBRI') return true;
  }
  return false;
}

/**
 * 剥离 ID3v2 / Xing / Info / VBRI / ID3v1 元数据，仅保留真实 MPEG Layer III 音频帧。
 */
export function extractMp3AudioFrames(audio: Uint8Array): ExtractedMp3Frames {
  let start = 0;
  let end = audio.byteLength;

  if (end >= 10 && audio[0] === 0x49 && audio[1] === 0x44 && audio[2] === 0x33) {
    const flags = audio[5]!;
    const size =
      ((audio[6]! & 0x7f) << 21) |
      ((audio[7]! & 0x7f) << 14) |
      ((audio[8]! & 0x7f) << 7) |
      (audio[9]! & 0x7f);
    start = 10 + size + ((flags & 0x10) !== 0 ? 10 : 0);
  }
  if (
    end - start >= 128 &&
    audio[end - 128] === 0x54 &&
    audio[end - 127] === 0x41 &&
    audio[end - 126] === 0x47
  ) {
    end -= 128;
  }

  const slices: Uint8Array[] = [];
  let totalBytes = 0;
  let totalMs = 0;
  let frameCount = 0;
  let firstSampleRate = 0;
  let firstBitrate = 0;
  let checkedMetadata = false;
  let pos = start;

  while (pos + 4 <= end) {
    if (audio[pos] !== 0xff || (audio[pos + 1]! & 0xe0) !== 0xe0) break;
    const byte1 = audio[pos + 1]!;
    const byte2 = audio[pos + 2]!;
    const byte3 = audio[pos + 3]!;
    const versionBits = (byte1 >> 3) & 0x03;
    const layerBits = (byte1 >> 1) & 0x03;
    if (layerBits !== 1 || versionBits === 1) break;
    const bitrateIndex = (byte2 >> 4) & 0x0f;
    const sampleRateIndex = (byte2 >> 2) & 0x03;
    const padding = (byte2 >> 1) & 0x01;
    const channelMode = (byte3 >> 6) & 0x03;
    if (bitrateIndex === 0 || bitrateIndex === 15 || sampleRateIndex === 3) break;
    const version: '1' | '2' | '25' =
      versionBits === 3 ? '1' : versionBits === 2 ? '2' : '25';
    const bitrate = (version === '1' ? V1_L3_BITRATES : V2_L3_BITRATES)[bitrateIndex];
    const sampleRate = SAMPLE_RATES[version][sampleRateIndex];
    if (bitrate === undefined || bitrate === 0 || sampleRate === undefined) break;
    const samplesPerFrame = version === '1' ? 1152 : 576;
    const frameSize = Math.floor(
      ((version === '1' ? 144 : 72) * bitrate * 1000) / sampleRate + padding,
    );
    if (frameSize <= 4 || pos + frameSize > end) break;

    if (!checkedMetadata) {
      checkedMetadata = true;
      if (isMetadataMp3Frame(audio, pos, frameSize, version, channelMode)) {
        pos += frameSize;
        continue;
      }
    }

    if (frameCount === 0) {
      firstSampleRate = sampleRate;
      firstBitrate = bitrate;
    }
    const frame = audio.subarray(pos, pos + frameSize);
    slices.push(frame);
    totalBytes += frameSize;
    totalMs += (samplesPerFrame * 1000) / sampleRate;
    frameCount += 1;
    pos += frameSize;
  }

  if (frameCount === 0) {
    throw new Error('INVALID_MP3_AUDIO');
  }
  const frames = new Uint8Array(totalBytes);
  let offset = 0;
  for (const slice of slices) {
    frames.set(slice, offset);
    offset += slice.byteLength;
  }
  return {
    frames,
    frameCount,
    durationMs: roundMs3(totalMs),
    sampleRate: firstSampleRate,
    bitrate: firstBitrate,
  };
}

/** 顺序拼接多个 MP3 分片，返回剥离元数据后的纯音频流及准确时长。 */
export function concatMp3Chunks(chunks: readonly Uint8Array[]): ConcatenatedMp3 {
  if (chunks.length === 0) throw new Error('EMPTY_MP3_CHUNKS');
  const extracted = chunks.map((chunk) => extractMp3AudioFrames(chunk));
  const totalBytes = extracted.reduce((sum, item) => sum + item.frames.byteLength, 0);
  const audio = new Uint8Array(totalBytes);
  let offset = 0;
  let exactTotal = 0;
  for (const item of extracted) {
    audio.set(item.frames, offset);
    offset += item.frames.byteLength;
    exactTotal += item.durationMs;
  }
  const exactDurationMs = roundMs3(exactTotal);
  return {
    audio,
    durationMs: Math.round(exactDurationMs),
    exactDurationMs,
    chunkDurationsMs: extracted.map((item) => Math.round(item.durationMs)),
    chunkExactDurationsMs: extracted.map((item) => item.durationMs),
  };
}

function isSpokenChar(ch: string): boolean {
  return /[A-Za-z0-9\p{Script=Han}]/u.test(ch);
}

function normalizeMatchChar(ch: string): string {
  return ch.toLowerCase();
}

function assertValidBoundaries(boundaries: readonly WordBoundary[]): void {
  let prevStart = -Infinity;
  for (const wb of boundaries) {
    if (
      typeof wb.text !== 'string' ||
      wb.text.trim() === '' ||
      !Number.isFinite(wb.startMs) ||
      !Number.isFinite(wb.endMs) ||
      wb.startMs < 0 ||
      wb.endMs < wb.startMs ||
      wb.startMs < prevStart
    ) {
      throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
    }
    prevStart = wb.startMs;
  }
}

/**
 * 将单分片词边界聚合为句级 AudioSegment 并叠加前片解码时长偏移。
 * 缺词边界或任一句完全无匹配边界时直接抛 TTS_INVALID_TIMESTAMPS，严禁伪造时间轴。
 */
export function alignChunkWordBoundaries(
  chunk: NarrationChunk,
  wordBoundaries: readonly WordBoundary[],
  offsetMs: number,
): AudioSegment[] {
  if (chunk.sentences.length === 0) return [];
  if (wordBoundaries.length === 0) {
    throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
  }
  if (!Number.isFinite(offsetMs) || offsetMs < 0) {
    throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
  }
  assertValidBoundaries(wordBoundaries);

  const spans: Array<{ startMs: number; endMs: number } | null> = chunk.sentences.map(() => null);
  const record = (sentenceIdx: number, startMs: number, endMs: number): void => {
    const current = spans[sentenceIdx];
    if (current === null || current === undefined) {
      spans[sentenceIdx] = { startMs, endMs };
    } else {
      current.startMs = Math.min(current.startMs, startMs);
      current.endMs = Math.max(current.endMs, endMs);
    }
  };

  const allHaveOffset = wordBoundaries.every(
    (wb) =>
      typeof wb.textOffset === 'number' &&
      Number.isInteger(wb.textOffset) &&
      wb.textOffset >= 0,
  );

  if (allHaveOffset) {
    for (const wb of wordBoundaries) {
      const start = wb.textOffset!;
      const end = start + Math.max(1, wb.text.length);
      for (let i = 0; i < chunk.sentences.length; i += 1) {
        const sentence = chunk.sentences[i]!;
        const sStart = sentence.charOffset;
        const sEnd = sStart + sentence.text.length;
        if (end > sStart && start < sEnd) {
          record(i, wb.startMs, wb.endMs);
        }
      }
    }
  } else {
    // 顺序单调匹配：优先精确匹配含标点的字符，若标点差异则限定窗口内匹配可朗读字符
    const flat: Array<{ raw: string; norm: string; spoken: boolean; sentenceIdx: number }> = [];
    for (let i = 0; i < chunk.sentences.length; i += 1) {
      for (const ch of [...chunk.sentences[i]!.text]) {
        if (/\s/u.test(ch)) continue;
        flat.push({
          raw: ch,
          norm: normalizeMatchChar(ch),
          spoken: isSpokenChar(ch),
          sentenceIdx: i,
        });
      }
    }

    let cursor = 0;
    for (const wb of wordBoundaries) {
      const tokenChars = [...wb.text].filter((ch) => !/\s/u.test(ch));
      if (tokenChars.length === 0) continue;
      const firstRaw = tokenChars[0]!;
      const firstNorm = normalizeMatchChar(firstRaw);
      const firstSpoken = isSpokenChar(firstRaw);
      const maxLookahead = Math.min(flat.length, cursor + (firstSpoken ? 10 : 4));

      let matchedPos = -1;
      for (let p = cursor; p < maxLookahead; p += 1) {
        if (flat[p]!.norm === firstNorm) {
          matchedPos = p;
          break;
        }
      }
      if (matchedPos === -1) continue;

      const startIdx = flat[matchedPos]!.sentenceIdx;
      record(startIdx, wb.startMs, wb.endMs);
      let nextCursor = matchedPos + 1;

      for (let k = 1; k < tokenChars.length; k += 1) {
        const norm = normalizeMatchChar(tokenChars[k]!);
        const searchEnd = Math.min(flat.length, nextCursor + 4);
        for (let p = nextCursor; p < searchEnd; p += 1) {
          if (flat[p]!.norm === norm) {
            record(flat[p]!.sentenceIdx, wb.startMs, wb.endMs);
            nextCursor = p + 1;
            break;
          }
        }
      }
      cursor = nextCursor;
    }
  }

  const segments: AudioSegment[] = [];
  let prevStart = -Infinity;
  for (let i = 0; i < chunk.sentences.length; i += 1) {
    const span = spans[i];
    if (span === null || span === undefined) {
      throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
    }
    const startMs = roundMs3(offsetMs + span.startMs);
    const endMs = roundMs3(offsetMs + span.endMs);
    if (startMs < 0 || endMs < startMs || startMs < prevStart) {
      throw new TTSClientError(TTS_INVALID_TIMESTAMPS_CODE);
    }
    prevStart = startMs;
    segments.push({
      sentenceId: chunk.sentences[i]!.sentenceId,
      startMs,
      endMs,
      text: chunk.sentences[i]!.text,
    });
  }
  return segments;
}

/** 全局缓存哈希：sha256(voiceProfileId + '\n' + 口播稿)。 */
export async function computeAudioHash(voiceProfileId: string, scriptText: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${voiceProfileId}\n${scriptText}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (const byte of view) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

async function runBounded<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  if (items.length === 0) return results;
  const limit = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  let cursor = 0;
  let firstError: unknown;
  let hasError = false;

  const runner = async (): Promise<void> => {
    while (!hasError) {
      const idx = cursor;
      if (idx >= items.length) return;
      cursor += 1;
      try {
        results[idx] = await worker(items[idx]!, idx);
      } catch (error) {
        if (!hasError) {
          hasError = true;
          firstError = error;
        }
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: limit }, () => runner()));
  if (hasError) throw firstError;
  return results;
}

/**
 * 执行完整 TTS 合成：分片（≤200 字）→ 并发 ≤3 合成（每片完成即回调）→
 * 帧级拼接 → 按解码时长累加偏移对齐句级时间轴。
 */
export async function synthesizeNarration(
  script: NarrationScript,
  profile: VoiceProfile,
  client: TTSClient,
  options: SynthesizeNarrationOptions = {},
): Promise<SynthesizeNarrationResult> {
  const chunks = chunkNarrationScript(
    script,
    options.maxChunkChars ?? DEFAULT_TTS_CHUNK_MAX_CHARS,
  );
  if (chunks.length === 0) {
    throw new TTSClientError('TTS_EMPTY_SCRIPT');
  }
  const hash = await computeAudioHash(profile.id, script.text);
  const concurrency = Math.min(
    DEFAULT_TTS_CONCURRENCY,
    Math.max(1, Math.floor(options.concurrency ?? DEFAULT_TTS_CONCURRENCY)),
  );
  const abortController = new AbortController();
  const onParentAbort = (): void => {
    abortController.abort(options.signal?.reason);
  };
  if (options.signal !== undefined) {
    if (options.signal.aborted) abortController.abort(options.signal.reason);
    else options.signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const chunkResults = await runBounded(chunks, concurrency, async (chunk) => {
      try {
        const synthesized = await client.synthesize(
          chunk.ssmlText,
          profile,
          abortController.signal,
        );
        const frames = extractMp3AudioFrames(synthesized.audio);
        // 立刻校验单分片时间轴完整性，防止缺词边界时误回调 onChunkReady 或发布假 ready
        const localSegments = alignChunkWordBoundaries(chunk, synthesized.wordBoundaries, 0);
        const chunkInfo: SynthesizedChunkInfo = {
          index: chunk.index,
          totalChunks: chunks.length,
          audio: frames.frames,
          durationMs: Math.round(frames.durationMs),
          sentenceIds: chunk.sentences.map((s) => s.sentenceId),
          segments: localSegments,
          text: chunk.plainText,
          provider: synthesized.provider,
          fallback: synthesized.fallback,
          attempts: synthesized.attempts,
        };
        if (options.onChunkReady !== undefined) {
          await options.onChunkReady(chunkInfo);
        }
        return {
          chunk,
          audio: synthesized.audio,
          wordBoundaries: synthesized.wordBoundaries,
          provider: synthesized.provider,
          fallback: synthesized.fallback,
          attempts: synthesized.attempts,
        };
      } catch (error) {
        abortController.abort(error);
        throw error;
      }
    });

    const concatenated = concatMp3Chunks(chunkResults.map((item) => item.audio));
    const segments: AudioSegment[] = [];
    let offsetMs = 0;
    let totalAttempts = 0;
    let usedFallback = false;
    let lastProvider: TTSProvider = profile.provider;

    for (let i = 0; i < chunkResults.length; i += 1) {
      const item = chunkResults[i]!;
      const chunkSegments = alignChunkWordBoundaries(item.chunk, item.wordBoundaries, offsetMs);
      segments.push(...chunkSegments);
      offsetMs += concatenated.chunkExactDurationsMs[i]!;
      totalAttempts += item.attempts;
      if (item.fallback) usedFallback = true;
      lastProvider = item.provider;
    }

    return {
      hash,
      audio: concatenated.audio,
      format: 'mp3',
      durationMs: concatenated.durationMs,
      chunkDurationsMs: concatenated.chunkDurationsMs,
      segments,
      chunkCount: chunks.length,
      charCount: script.charCount,
      provider: lastProvider,
      fallback: usedFallback,
      attempts: totalAttempts,
    };
  } finally {
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * 课程级 TTS 字符预算调度（§5.8、MEDIA-03 AC4）：
 * 主线顺序优先 → 非主线按 confusion 降序 → ID 升序；
 * 缓存命中零计费并直接纳入；未命中节点按剩余预算纳入，超限节点跳过（audioStatus='none'）。
 */
export function selectAudioBudgetPlan(
  candidates: readonly AudioBudgetCandidate[],
  budgetChars = DEFAULT_MAX_TTS_CHARS_PER_COURSE,
): AudioBudgetPlan {
  const limit = Math.max(0, Math.floor(budgetChars));
  const sorted = [...candidates].sort((a, b) => {
    const aMain = a.mainLineOrder !== null;
    const bMain = b.mainLineOrder !== null;
    if (aMain !== bMain) return aMain ? -1 : 1;
    if (aMain && bMain && a.mainLineOrder !== b.mainLineOrder) {
      return a.mainLineOrder! - b.mainLineOrder!;
    }
    if (b.confusion !== a.confusion) return b.confusion - a.confusion;
    return a.nodeId.localeCompare(b.nodeId);
  });

  const selected: AudioBudgetDecision[] = [];
  const skipped: AudioBudgetCandidate[] = [];
  let totalBilledChars = 0;
  let cachedCount = 0;

  for (const candidate of sorted) {
    if (candidate.cached) {
      selected.push({ ...candidate, billedChars: 0 });
      cachedCount += 1;
      continue;
    }
    const cost = Math.max(0, Math.floor(candidate.charCount));
    if (totalBilledChars + cost <= limit) {
      totalBilledChars += cost;
      selected.push({ ...candidate, billedChars: cost });
    } else {
      skipped.push(candidate);
    }
  }

  return {
    selected,
    skipped,
    totalBilledChars,
    cachedCount,
    budgetChars: limit,
  };
}
