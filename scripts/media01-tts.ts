/**
 * MEDIA-01 真实合成取证：用火山方舟 Seed-Audio 1.5（Ark contents/generations）
 * 走 TTSClient/Volcengine provider 真实合成 AC1 单句、AC2 200 字中文、AC4 400ms 停顿样本，
 * 保存 mp3 与逐字时间戳到 .tmp/workflow/media01/ 并输出覆盖/越界/停顿指标。
 *
 * 必需环境变量：ARK_API_KEY（亦可 VOLC_TTS_API_KEY；缺失立即报错，绝不打印密钥值）。
 * 可选环境变量：ARK_AUDIO_MODEL（默认 doubao-seed-audio-1-5-261128）、
 *              ARK_AUDIO_BASE_URL（默认 Ark contents/generations 地址）。
 *
 * 用法：pnpm media01:tts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_VOLCENGINE_BASE_URL,
  DEFAULT_VOLCENGINE_MODEL,
  TTSClient,
  VOLCENGINE_VOICE_PROFILES,
  createVolcengineProvider,
  type TTSSynthesisResult,
} from '../packages/media/src/index.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'media01');

const AC1_TEXT = '路由选择是计算机网络的核心功能。';
const AC2_TEXT =
  '路由选择是计算机网络的核心功能之一。当数据包从源主机出发时，沿途的每一台路由器都会根据目的地址查找路由表，并选择一条合适的路径将数据包转发到下一跳。静态路由由管理员手工配置，适合网络拓扑简单且变化较少的场景；动态路由则由路由协议自动学习和更新，能够适应链路故障与拓扑变化。常见的内部网关协议包括距离向量协议和链路状态协议，它们通过交换路由信息计算最短路径。数据包每经过一台路由器，其生存时间就会减一，为零时被丢弃，避免无限循环。';
const AC4_TEXT = '子网划分用于隔离广播域。<break time="400ms"/>路由表决定下一跳。';
const AC4_PAUSE_MS = 400;
const AC4_FIRST_SEGMENT = '子网划分用于隔离广播域。';

function plainText(text: string): string {
  return text.replace(/<break\s+time="\d+ms"\s*\/>/g, '').trim();
}

function lcsLength(a: string[], b: string[]): number {
  const previous = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = 0;
    for (let j = 1; j <= b.length; j += 1) {
      const saved = previous[j]!;
      if (a[i - 1] === b[j - 1]) {
        previous[j] = diagonal + 1;
      } else {
        previous[j] = Math.max(previous[j]!, previous[j - 1]!);
      }
      diagonal = saved;
    }
  }
  return previous[b.length]!;
}

function analyze(result: TTSSynthesisResult, inputText: string) {
  const fullExpected = [...plainText(inputText)];
  const fullActual = result.wordBoundaries.map((boundary) => boundary.text);
  const spoken = (chars: string[]) => chars.filter((char) => /[A-Za-z0-9一-鿿]/.test(char));
  const expected = spoken(fullExpected);
  const actualChars = spoken(fullActual);
  const lcs = lcsLength(expected, actualChars);
  const missingCount = expected.length - lcs;
  const extraCount = actualChars.length - lcs;
  const punctuationMismatchCount =
    fullExpected.join('') === fullActual.join('') ? 0 : Math.max(1, Math.abs(fullExpected.length - fullActual.length));
  const boundaries = result.wordBoundaries;
  const negativeCount = boundaries.filter(
    (boundary) => boundary.startMs < 0 || boundary.endMs < 0,
  ).length;
  const unorderedCount = boundaries.filter((boundary, index) => {
    if (boundary.endMs < boundary.startMs) return true;
    if (index === 0) return false;
    const previous = boundaries[index - 1]!;
    return boundary.startMs < previous.startMs;
  }).length;
  const outOfRangeCount = boundaries.filter(
    (boundary) =>
      boundary.startMs > result.durationMs || boundary.endMs > result.durationMs,
  ).length;
  let maxGapMs = 0;
  let maxGapAfter = '';
  for (let index = 1; index < boundaries.length; index += 1) {
    const previous = boundaries[index - 1]!;
    const current = boundaries[index]!;
    const gap = current.startMs - previous.endMs;
    if (gap > maxGapMs) {
      maxGapMs = gap;
      maxGapAfter = `${previous.text}(${previous.endMs})->${current.text}(${current.startMs})`;
    }
  }
  return {
    inputChars: expected.length,
    boundaryCount: boundaries.length,
    boundaryTextMatches: missingCount === 0 && extraCount === 0,
    missingCount,
    extraCount,
    punctuationMismatchCount,
    negativeCount,
    unorderedCount,
    outOfRangeCount,
    maxInternalGapMs: maxGapMs,
    maxGapAfter,
  };
}

async function synthCase(
  client: TTSClient,
  name: string,
  text: string,
): Promise<{ summary: Record<string, unknown>; result: TTSSynthesisResult }> {
  const started = performance.now();
  const result = await client.synthesize(text, VOLCENGINE_VOICE_PROFILES['zh-female-warm']);
  const elapsedMs = performance.now() - started;
  const metrics = analyze(result, text);
  const audioPath = join(OUTPUT_DIR, `${name}.mp3`);
  writeFileSync(audioPath, result.audio);
  writeFileSync(
    join(OUTPUT_DIR, `${name}.json`),
    `${JSON.stringify(
      {
        name,
        inputText: text,
        provider: result.provider,
        fallback: result.fallback,
        attempts: result.attempts,
        format: result.format,
        elapsedMs: Number(elapsedMs.toFixed(1)),
        audioBytes: result.audio.byteLength,
        durationMs: result.durationMs,
        metrics,
        wordBoundaries: result.wordBoundaries,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  return {
    result,
    summary: {
      name,
      elapsedMs: Number(elapsedMs.toFixed(1)),
      audioBytes: result.audio.byteLength,
      durationMs: result.durationMs,
      ...metrics,
      audioPath,
      detailPath: join(OUTPUT_DIR, `${name}.json`),
    },
  };
}

async function main() {
  const env = loadEnv();
  const apiKey = env['ARK_API_KEY'] ?? env['VOLC_TTS_API_KEY'];
  if (apiKey === undefined || apiKey.trim() === '') {
    throw new Error('缺少环境变量 ARK_API_KEY（请配置环境变量或在本地 .env.local 注入）');
  }
  const baseUrl = env['ARK_AUDIO_BASE_URL'] ?? DEFAULT_VOLCENGINE_BASE_URL;
  const model = env['ARK_AUDIO_MODEL'] ?? DEFAULT_VOLCENGINE_MODEL;
  const provider = createVolcengineProvider({ apiKey, baseUrl, model, timeoutMs: 300_000 });
  const client = new TTSClient({ primary: provider, timeoutMs: 300_000, maxAttempts: 2 });

  mkdirSync(OUTPUT_DIR, { recursive: true });

  const ac1 = await synthCase(client, 'ac1-single', AC1_TEXT);
  const ac2 = await synthCase(client, 'ac2-200zh', AC2_TEXT);
  const ac4 = await synthCase(client, 'ac4-pause400', AC4_TEXT);

  const ac4Boundaries = ac4.result.wordBoundaries;
  const prefixLength = [...AC4_FIRST_SEGMENT].length;
  const beforePause = ac4Boundaries[prefixLength - 1];
  const afterPause = ac4Boundaries[prefixLength];
  const measuredPauseMs =
    beforePause !== undefined && afterPause !== undefined
      ? afterPause.startMs - beforePause.endMs
      : null;

  const checks = {
    ac1HasMp3AndTimestamps:
      ac1.result.format === 'mp3' &&
      ac1.result.audio.byteLength > 0 &&
      ac1.result.durationMs > 0 &&
      ac1.result.wordBoundaries.length > 0,
    ac2PlayableDurationReasonable:
      ac2.result.audio.byteLength > 0 &&
      ac2.result.durationMs >= AC2_TEXT.length * 80 &&
      ac2.summary['negativeCount'] === 0 &&
      ac2.summary['unorderedCount'] === 0 &&
      ac2.summary['outOfRangeCount'] === 0,
    ac2TextCoverage: ac2.summary['missingCount'] === 0 && ac2.summary['extraCount'] === 0,
    ac4TextCoverage: ac4.summary['missingCount'] === 0 && ac4.summary['extraCount'] === 0,
    ac4TimestampsValid:
      ac4.summary['negativeCount'] === 0 &&
      ac4.summary['unorderedCount'] === 0 &&
      ac4.summary['outOfRangeCount'] === 0,
    ac4HasPause: measuredPauseMs !== null && measuredPauseMs > 0,
  };

  const report = {
    provider: 'volcengine',
    endpoint: baseUrl,
    model,
    profile: VOLCENGINE_VOICE_PROFILES['zh-female-warm'].id,
    cases: {
      ac1: ac1.summary,
      ac2: { ...ac2.summary, chineseCharCount: (AC2_TEXT.match(/[一-鿿]/g) ?? []).length },
      ac4: {
        ...ac4.summary,
        requestedPauseMs: AC4_PAUSE_MS,
        measuredPauseMs,
        pauseAfter: beforePause,
        pauseBefore: afterPause,
      },
    },
    checks,
  };
  writeFileSync(join(OUTPUT_DIR, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report, null, 2));
  if (Object.values(checks).some((value) => !value)) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
