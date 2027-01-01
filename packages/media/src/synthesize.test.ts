/**
 * MEDIA-03 纯函数与合成管线测试（无 node:*、无真实网络）。
 * 覆盖：
 * - 按句切分 ≤200 字分片（保留句边界与 400ms 停顿）
 * - MP3 ID3v2 / Xing / ID3v1 剥离与帧级拼接（AC3 总时长误差 < 100ms）
 * - 句级时间轴对齐：中文标点、重复词、400ms 停顿、textOffset 分支、缺词边界拒绝伪造（AC2）
 * - sha256(voiceProfileId + 口播稿) 确定性与跨音色区分
 * - p-limit(3) 并行合成、单分片就绪回调（D7 首段可播）、失败重试耗尽抛错（AC5）
 * - MAX_TTS_CHARS_PER_COURSE 默认 12 万字预算调度（AC4）
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MAX_TTS_CHARS_PER_COURSE,
  DEFAULT_TTS_CHUNK_MAX_CHARS,
  DEFAULT_TTS_CONCURRENCY,
  TTSClient,
  TTSClientError,
  TTS_INVALID_TIMESTAMPS_CODE,
  VOLCENGINE_VOICE_PROFILES,
  alignChunkWordBoundaries,
  chunkNarrationScript,
  computeAudioHash,
  concatMp3Chunks,
  extractMp3AudioFrames,
  selectAudioBudgetPlan,
  synthesizeNarration,
  type NarrationScript,
  type TTSProviderAdapter,
  type WordBoundary,
} from './index.js';

/** 构造合法 MPEG-2 Layer III 24kHz 64kbps 帧（每帧 192 字节，时长 24ms）。 */
function makeMpeg2Frame(fill = 0xaa): Uint8Array {
  const frame = new Uint8Array(192);
  frame[0] = 0xff;
  frame[1] = 0xf3; // MPEG-2 Layer III, no CRC
  frame[2] = 0x84; // 64kbps (idx 8), 24000Hz (idx 1 in MPEG-2), padding 0 → 72*64000/24000 = 192B
  frame[3] = 0xc0; // mono
  frame.fill(fill, 4);
  return frame;
}

/** 构造 Xing 元数据帧（应被剥离，不计入音频时长）。 */
function makeXingFrame(): Uint8Array {
  const frame = makeMpeg2Frame(0x00);
  // MPEG-2 mono side info = 9 bytes → 4 + 9 = 13
  frame[13] = 0x58; // X
  frame[14] = 0x69; // i
  frame[15] = 0x6e; // n
  frame[16] = 0x67; // g
  return frame;
}

/** 构造 ID3v2.3 标签（synchsafe size）。 */
function makeId3v2(payloadLen: number): Uint8Array {
  const tag = new Uint8Array(10 + payloadLen);
  tag[0] = 0x49; // I
  tag[1] = 0x44; // D
  tag[2] = 0x33; // 3
  tag[3] = 0x03;
  tag[6] = (payloadLen >> 21) & 0x7f;
  tag[7] = (payloadLen >> 14) & 0x7f;
  tag[8] = (payloadLen >> 7) & 0x7f;
  tag[9] = payloadLen & 0x7f;
  return tag;
}

function makeId3v1(): Uint8Array {
  const tag = new Uint8Array(128);
  tag[0] = 0x54; // T
  tag[1] = 0x41; // A
  tag[2] = 0x47; // G
  return tag;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function makeMp3(frameCount: number, opts: { id3v2?: boolean; xing?: boolean; id3v1?: boolean; fill?: number } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  if (opts.id3v2) parts.push(makeId3v2(128));
  if (opts.xing) parts.push(makeXingFrame());
  for (let i = 0; i < frameCount; i += 1) parts.push(makeMpeg2Frame(opts.fill ?? ((i % 200) + 1)));
  if (opts.id3v1) parts.push(makeId3v1());
  return concatBytes(parts);
}

/** 构造逐字 WordBoundary（跳过 XML 标签，仅按可朗读字符计时间，支持停顿）。 */
function charBoundariesForChunk(
  sentences: readonly { text: string; pauseAfterMs?: number }[],
  stepMs = 100,
): WordBoundary[] {
  const out: WordBoundary[] = [];
  let cursor = 0;
  for (const sentence of sentences) {
    for (const ch of [...sentence.text]) {
      out.push({ text: ch, startMs: cursor, endMs: cursor + stepMs });
      cursor += stepMs;
    }
    cursor += sentence.pauseAfterMs ?? 0;
  }
  return out;
}

function makeScript(nodeId: string, segments: NarrationScript['segments']): NarrationScript {
  const text = segments.map((s) => s.text).join('\n');
  const ssml = `<speak>${segments.map((s) => s.text).join('<break time="400ms"/>')}</speak>`;
  const charCount = segments.reduce((sum, s) => sum + [...s.text].length, 0);
  return { nodeId, lectureContentHash: 'lh-1', segments, text, ssml, charCount };
}

describe('MEDIA-03 chunkNarrationScript', () => {
  it('默认上限为 200 字，按句切分并保持段间 400ms 停顿', () => {
    expect(DEFAULT_TTS_CHUNK_MAX_CHARS).toBe(200);
    expect(DEFAULT_TTS_CONCURRENCY).toBe(3);
    expect(DEFAULT_MAX_TTS_CHARS_PER_COURSE).toBe(120_000);

    const longBody = '路由表用于决定数据包的下一跳地址。'.repeat(16); // 17*16 = 272 字
    const script = makeScript('n1', [
      { id: 'intro', kind: 'intro', text: '这一节我们讲路由表。' },
      { id: 'outline-1', kind: 'outline', text: longBody },
      { id: 'memory-hook', kind: 'memoryHook', text: '最长前缀匹配优先。' },
    ]);

    const chunks = chunkNarrationScript(script);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.charCount).toBeLessThanOrEqual(200);
      expect(chunk.sentences.length).toBeGreaterThan(0);
    }
    // 跨段处应包含 <break time="400ms"/>
    const hasBreak = chunks.some((chunk) => chunk.ssmlText.includes('<break time="400ms"/>'));
    expect(hasBreak).toBe(true);
    // 所有句子文本拼接应完整还原
    const joined = chunks.flatMap((c) => c.sentences.map((s) => s.text)).join('');
    expect(joined).toBe(script.segments.map((s) => s.text).join(''));
  });

  it('单句超过 200 字时仍按子句或硬边界切至 ≤200 字不丢字符', () => {
    const giant = `${'无标点长句内容甲乙丙丁'.repeat(25)}。`;
    const script = makeScript('n2', [{ id: 'outline-1', kind: 'outline', text: giant }]);
    const chunks = chunkNarrationScript(script, 200);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.charCount).toBeLessThanOrEqual(200);
    }
    expect(chunks.flatMap((c) => c.sentences.map((s) => s.text)).join('')).toBe(giant);
  });
});

describe('MEDIA-03 MP3 剥离与拼接（AC3）', () => {
  it('剥离 ID3v2 / Xing / ID3v1 后拼接，总时长严格等于各片时长之和（误差 0ms < 100ms）', () => {
    const c1 = makeMp3(10, { id3v2: true, xing: true, id3v1: true, fill: 1 }); // 240ms
    const c2 = makeMp3(25, { id3v2: true, xing: true, id3v1: false, fill: 2 }); // 600ms
    const c3 = makeMp3(15, { id3v2: false, xing: true, id3v1: true, fill: 3 }); // 360ms

    const f1 = extractMp3AudioFrames(c1);
    const f2 = extractMp3AudioFrames(c2);
    const f3 = extractMp3AudioFrames(c3);
    expect(f1.durationMs).toBe(240);
    expect(f2.durationMs).toBe(600);
    expect(f3.durationMs).toBe(360);

    const concat = concatMp3Chunks([c1, c2, c3]);
    expect(concat.chunkDurationsMs).toEqual([240, 600, 360]);
    expect(concat.durationMs).toBe(1200);
    expect(Math.abs(concat.durationMs - (240 + 600 + 360))).toBeLessThan(100);
    // 拼接产物中不得残留 ID3v2 或 Xing
    expect(concat.audio[0]).toBe(0xff);
    expect(concat.audio.byteLength).toBe((10 + 25 + 15) * 192);
  });

  it('无有效 MPEG 帧的音频抛错', () => {
    expect(() => extractMp3AudioFrames(new Uint8Array([1, 2, 3, 4]))).toThrow();
  });
});

describe('MEDIA-03 句级时间轴对齐（AC2）', () => {
  it('处理中文标点、重复词与 400ms 停顿并叠加前片时长偏移', () => {
    const script = makeScript('n-align', [
      { id: 'intro', kind: 'intro', text: '路由表查找路由表。' },
      { id: 'tldr', kind: 'tldr', text: '路由表查找下一跳！' },
    ]);
    const chunks = chunkNarrationScript(script);
    expect(chunks).toHaveLength(1);
    const chunk = chunks[0]!;
    const boundaries = charBoundariesForChunk(chunk.sentences, 80);

    const aligned = alignChunkWordBoundaries(chunk, boundaries, 1500);
    expect(aligned).toHaveLength(2);
    expect(aligned[0]!.sentenceId).toBe('intro');
    expect(aligned[0]!.startMs).toBe(1500);
    // 第一句 9 字 × 80ms = 720ms，随后 400ms 停顿 → 第二句起点 1500 + 720 + 400 = 2620ms
    expect(aligned[0]!.endMs).toBe(2220);
    expect(aligned[1]!.sentenceId).toBe('tldr');
    expect(aligned[1]!.startMs).toBe(2620);
    expect(aligned[1]!.endMs).toBe(2620 + 9 * 80);
  });

  it('支持带 textOffset 的词边界（Azure 风格）', () => {
    const script = makeScript('n-offset', [
      { id: 's1', kind: 'intro', text: '第一句测试。' },
      { id: 's2', kind: 'tldr', text: '第二句测试。' },
    ]);
    const chunk = chunkNarrationScript(script)[0]!;
    const s2Offset = chunk.sentences[1]!.charOffset;
    const aligned = alignChunkWordBoundaries(
      chunk,
      [
        { text: '第一句', textOffset: 0, startMs: 0, endMs: 400 },
        { text: '测试', textOffset: 3, startMs: 400, endMs: 700 },
        { text: '第二句', textOffset: s2Offset, startMs: 1100, endMs: 1500 },
        { text: '测试', textOffset: s2Offset + 3, startMs: 1500, endMs: 1850 },
      ],
      200,
    );
    expect(aligned.map((s) => [s.sentenceId, s.startMs, s.endMs])).toEqual([
      ['s1', 200, 900],
      ['s2', 1300, 2050],
    ]);
  });

  it('缺词边界或某句完全无匹配边界时严禁伪造精确时间，直接抛错', () => {
    const script = makeScript('n-missing', [
      { id: 's1', kind: 'intro', text: '子网划分。' },
      { id: 's2', kind: 'tldr', text: '默认网关。' },
    ]);
    const chunk = chunkNarrationScript(script)[0]!;
    expect(() => alignChunkWordBoundaries(chunk, [], 0)).toThrow(TTSClientError);
    expect(() =>
      alignChunkWordBoundaries(chunk, charBoundariesForChunk([chunk.sentences[0]!], 100), 0),
    ).toThrow(new RegExp(TTS_INVALID_TIMESTAMPS_CODE));
  });
});

describe('MEDIA-03 computeAudioHash', () => {
  it('sha256(voiceProfileId + 口播稿) 确定性且随音色/文本变化', async () => {
    const h1 = await computeAudioHash('zh-female-warm', '你好世界。');
    const h2 = await computeAudioHash('zh-female-warm', '你好世界。');
    const h3 = await computeAudioHash('zh-female-calm', '你好世界。');
    const h4 = await computeAudioHash('zh-female-warm', '你好世界！');
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toBe(h4);
  });
});

describe('MEDIA-03 synthesizeNarration（并行、首段回调、重试耗尽 AC5）', () => {
  it('并发不超过 3，每片就绪触发 onChunkReady（首段可先播放），拼接与时间轴准确', async () => {
    let active = 0;
    let peak = 0;
    const readyIndexes: number[] = [];
    const script = makeScript('n-par', [
      { id: 's1', kind: 'intro', text: '一二三四五六七八九十。'.repeat(10) },
      { id: 's2', kind: 'outline', text: '甲乙丙丁戊己庚辛壬癸。'.repeat(10) },
      { id: 's3', kind: 'outline', text: '子丑寅卯辰巳午未申酉。'.repeat(10) },
      { id: 's4', kind: 'memoryHook', text: '乾坤坎离震巽艮兑。'.repeat(10) },
    ]);
    const chunks = chunkNarrationScript(script);
    expect(chunks.length).toBeGreaterThanOrEqual(3);

    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 15));
        active -= 1;
        const idx = chunks.findIndex((c) => c.ssmlText === text);
        const chunk = chunks[idx]!;
        return {
          audio: makeMp3(10 + idx * 5, { id3v2: true, xing: true, fill: idx + 1 }),
          format: 'mp3',
          wordBoundaries: charBoundariesForChunk(chunk.sentences, 20),
        };
      },
    };
    const client = new TTSClient({ primary: adapter, maxAttempts: 2, retryDelayMs: 0 });
    const result = await synthesizeNarration(
      script,
      VOLCENGINE_VOICE_PROFILES['zh-female-warm'],
      client,
      {
        onChunkReady: (chunk) => {
          readyIndexes.push(chunk.index);
        },
      },
    );

    expect(peak).toBeLessThanOrEqual(3);
    expect(readyIndexes.sort((a, b) => a - b)).toEqual(chunks.map((_, i) => i));
    const expectedDuration = chunks.reduce((sum, _, i) => sum + (10 + i * 5) * 24, 0);
    expect(result.durationMs).toBe(expectedDuration);
    expect(result.segments.length).toBe(chunks.reduce((sum, c) => sum + c.sentences.length, 0));
    expect(result.segments[0]!.startMs).toBe(0);
    // 第 2 片首句应从第 1 片解码时长开始
    const secondChunkFirstSentenceId = chunks[1]!.sentences[0]!.sentenceId;
    expect(
      result.segments.find((s) => s.sentenceId === secondChunkFirstSentenceId)?.startMs,
    ).toBe(10 * 24);
  });

  it('第 3 片重试耗尽时整体失败并拒绝发布假 ready 结果', async () => {
    const script = makeScript('n-fail', [
      { id: 's1', kind: 'intro', text: `${'甲乙丙丁戊己庚辛'.repeat(20)}。` },
      { id: 's2', kind: 'outline', text: `${'戊己庚辛壬癸子丑'.repeat(20)}。` },
      { id: 's3', kind: 'outline', text: `${'壬癸子丑寅卯辰巳'.repeat(20)}。` },
    ]);
    const chunks = chunkNarrationScript(script);
    expect(chunks.length).toBe(3);

    const calls = new Map<number, number>();
    const adapter: TTSProviderAdapter = {
      provider: 'volcengine',
      async synthesize(text) {
        const idx = chunks.findIndex((c) => c.ssmlText === text);
        calls.set(idx, (calls.get(idx) ?? 0) + 1);
        if (idx === 2) throw new Error('INJECTED_CHUNK_3_FAILURE');
        const chunk = chunks[idx]!;
        return {
          audio: makeMp3(10),
          format: 'mp3',
          wordBoundaries: charBoundariesForChunk(chunk.sentences, 20),
        };
      },
    };
    const client = new TTSClient({ primary: adapter, maxAttempts: 2, retryDelayMs: 0 });
    await expect(
      synthesizeNarration(script, VOLCENGINE_VOICE_PROFILES['zh-female-warm'], client),
    ).rejects.toThrow(TTSClientError);
    expect(calls.get(2)).toBe(2);
  });
});

describe('MEDIA-03 selectAudioBudgetPlan（AC4）', () => {
  it('按主线顺序 + confusion 降序控制预算，缓存命中不计费，超限节点跳过不超支', () => {
    const plan = selectAudioBudgetPlan(
      [
        { nodeId: 'n-extra-hi', charCount: 15_000, mainLineOrder: null, confusion: 0.9, cached: false },
        { nodeId: 'n-m2-big', charCount: 60_000, mainLineOrder: 1, confusion: 0.5, cached: false },
        { nodeId: 'n-m1', charCount: 70_000, mainLineOrder: 0, confusion: 0.4, cached: false },
        { nodeId: 'n-m3-fit', charCount: 40_000, mainLineOrder: 2, confusion: 0.8, cached: false },
        { nodeId: 'n-cached', charCount: 50_000, mainLineOrder: 3, confusion: 0.2, cached: true },
        { nodeId: 'n-extra-lo', charCount: 10_000, mainLineOrder: null, confusion: 0.3, cached: false },
      ],
      120_000,
    );

    expect(plan.selected.map((x) => x.nodeId)).toEqual(['n-m1', 'n-m3-fit', 'n-cached', 'n-extra-lo']);
    expect(plan.skipped.map((x) => x.nodeId)).toEqual(['n-m2-big', 'n-extra-hi']);
    expect(plan.totalBilledChars).toBe(120_000);
    expect(plan.totalBilledChars).toBeLessThanOrEqual(120_000);
    expect(plan.cachedCount).toBe(1);
  });
});
