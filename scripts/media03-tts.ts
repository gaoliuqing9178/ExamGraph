/**
 * MEDIA-03 真实多片 TTS 合成取证（使用 .env.local 中的 ARK_API_KEY，绝不打印密钥）。
 * - 合成 3 段独立真实讲义样本（中文标点+重复词、CIDR/公式口语+workedExample、TCP 易错点+400ms 停顿）；
 * - 输出逐分片 MP3、拼接 MP3、report.json 及空白人工听测清单至 .tmp/workflow/media03/；
 * - 用 ffprobe 复核每段总时长误差 < 100ms 与各分片可解码性。
 *
 * 用法：pnpm tsx scripts/media03-tts.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Lecture } from '@examgraph/schema';
import {
  DEFAULT_VOLCENGINE_BASE_URL,
  DEFAULT_VOLCENGINE_MODEL,
  TTSClient,
  VOLCENGINE_VOICE_PROFILES,
  buildNarrationScript,
  chunkNarrationScript,
  createVolcengineProvider,
  synthesizeNarration,
  type SynthesizedChunkInfo,
} from '../packages/media/src/index.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'media03');

function ffprobeDurationMs(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' },
  ).trim();
  const sec = Number(out);
  if (!Number.isFinite(sec)) throw new Error(`FFPROBE_INVALID:${filePath}:${out}`);
  return Math.round(sec * 1000);
}

interface SampleSpec {
  id: string;
  title: string;
  lecture: Lecture;
}

const SAMPLES: readonly SampleSpec[] = [
  {
    id: 'sample-1-routing',
    title: '路由表与最长前缀匹配',
    lecture: {
      nodeId: 'n-routing-table',
      contentHash: 'media03-live-sample-1',
      status: 'verified',
      sourceCoverage: 0.92,
      tldr: '路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。',
      outline: [
        {
          id: 'sec-1',
          title: '路由表查找',
          body: '当数据包抵达路由器时，路由器读取目的地址并查找路由表。如果路由表里有多条匹配项，路由器必须选择掩码最长的一条路由表项，这就是最长前缀匹配。路由表找不到匹配项时，路由器会使用默认路由表项。',
          evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
        },
        {
          id: 'sec-2',
          title: '转发与丢弃',
          body: '选中路由表项后，路由器把数据包发往下一跳接口，同时把生存时间减一。若生存时间减为零，路由器丢弃数据包，防止环路无限转发。',
          evidence: [{ docId: 'd1', page: 2, blocks: ['b1'] }],
        },
        {
          id: 'sec-3',
          title: '常见易错点',
          body: '很多同学误以为先匹配先命中，其实路由表匹配看掩码长度，不看书写顺序；静态路由和动态路由共用同一张路由表。',
          evidence: [{ docId: 'd1', page: 3, blocks: ['b1'] }],
        },
      ],
      pitfalls: ['路由表匹配看最长前缀，不是从上到下第一条。'],
      selfCheck: ['什么是路由表？', '何为最长前缀匹配？', '生存时间为零怎么办？'],
    },
  },
  {
    id: 'sample-2-cidr-formula',
    title: 'CIDR 子网可用主机数计算',
    lecture: {
      nodeId: 'n-cidr',
      contentHash: 'media03-live-sample-2',
      status: 'verified',
      sourceCoverage: 0.9,
      tldr: '无分类域间路由通过前缀长度划分网络位和主机位，可用主机数等于二的主机位次方减二。',
      outline: [
        {
          id: 'sec-1',
          title: '主机位计算',
          body: 'IPv4 地址共三十二位。如果前缀是斜杠二十六，主机位就是三十二减二十六等于六位。',
          formula: '2^{32-26}-2 = 62',
          evidence: [{ docId: 'd1', page: 4, blocks: ['b1'] }],
        },
        {
          id: 'sec-2',
          title: '为什么要减二',
          body: '减掉的两个地址分别是全零的网络地址，以及全一的广播地址，它们都不能分配给普通主机接口。',
          evidence: [{ docId: 'd1', page: 4, blocks: ['b2'] }],
        },
        {
          id: 'sec-3',
          title: '快速校验技巧',
          body: '先算块大小，再核对子网边界。每个子网的首地址一定能被块大小整除，末尾地址一定是下一块首地址减一。',
          evidence: [{ docId: 'd1', page: 5, blocks: ['b1'] }],
        },
      ],
      workedExample: {
        stem: '计算 /26 子网的可用主机数。',
        steps: [
          { text: '先求主机位数：三十二减二十六等于六。' },
          { text: '再求可用主机数：六十四减二等于六十二。' },
        ],
        answer: '62',
        evidence: [{ docId: 'd1', page: 5, blocks: ['b2'] }],
      },
      pitfalls: ['别把总地址数六十四误当成可用主机数六十二。'],
      memoryHook: '网络广播各留一，可用主机减掉二。',
      selfCheck: ['/26 有多少可用主机？', '为什么减二？', '块大小怎么算？'],
    },
  },
  {
    id: 'sample-3-tcp-handshake',
    title: 'TCP 三次握手与超时重传',
    lecture: {
      nodeId: 'n-tcp-handshake',
      contentHash: 'media03-live-sample-3',
      status: 'verified',
      sourceCoverage: 0.91,
      tldr: '三次握手同步双方的初始序列号，并确认彼此的发送和接收能力都正常。',
      outline: [
        {
          id: 'sec-1',
          title: '三次握手过程',
          body: '客户端先发送同步报文。服务端收到后，回复同步加确认报文。客户端最后发回确认报文，连接建立完成。',
          evidence: [{ docId: 'd1', page: 8, blocks: ['b1'] }],
        },
        {
          id: 'sec-2',
          title: '为什么不能两次',
          body: '如果只握手两次，旧的延迟同步报文到达服务端就会误建连接，浪费服务端资源；第三次确认可以防止旧连接错误激活。',
          evidence: [{ docId: 'd1', page: 9, blocks: ['b1'] }],
        },
        {
          id: 'sec-3',
          title: '超时与重复确认',
          body: '传输途中若报文丢失，发送端既可能等待超时重传，也可能在收到三个重复确认后触发快速重传。',
          evidence: [{ docId: 'd1', page: 10, blocks: ['b1'] }],
        },
      ],
      pitfalls: ['第三次握手报文可以携带应用数据，前两次不行。'],
      memoryHook: '一发同步二同步确认，三回确认连接稳。',
      selfCheck: ['两次握手会怎样？', '快速重传条件？', '哪次可带数据？'],
    },
  },
];

async function runSample(
  spec: SampleSpec,
  client: TTSClient,
  profile: (typeof VOLCENGINE_VOICE_PROFILES)['zh-female-warm'],
  model: string,
) {
  const sampleDir = join(OUTPUT_DIR, spec.id);
  mkdirSync(sampleDir, { recursive: true });
  const script = buildNarrationScript(spec.lecture, { title: spec.title });
  const chunks = chunkNarrationScript(script);

  const chunkPaths: Array<{
    index: number;
    path: string;
    frameDurationMs: number;
    ffprobeDurationMs: number;
  }> = [];
  const started = performance.now();
  const result = await synthesizeNarration(script, profile, client, {
    concurrency: 3,
    onChunkReady: (info: SynthesizedChunkInfo) => {
      const path = join(sampleDir, `chunk-${info.index}.mp3`);
      writeFileSync(path, info.audio);
      chunkPaths.push({
        index: info.index,
        path,
        frameDurationMs: info.durationMs,
        ffprobeDurationMs: ffprobeDurationMs(path),
      });
    },
  });
  const elapsedMs = Math.round(performance.now() - started);
  chunkPaths.sort((a, b) => a.index - b.index);

  const concatPath = join(sampleDir, 'combined.mp3');
  writeFileSync(concatPath, result.audio);
  const combinedFfprobeMs = ffprobeDurationMs(concatPath);
  const sumChunkFrameMs = result.chunkDurationsMs.reduce((a, b) => a + b, 0);
  const sumChunkFfprobeMs = chunkPaths.reduce((a, c) => a + c.ffprobeDurationMs, 0);
  const frameDiffMs = Math.abs(result.durationMs - sumChunkFrameMs);
  const ffprobeDiffMs = Math.abs(combinedFfprobeMs - sumChunkFfprobeMs);

  const report = {
    id: spec.id,
    title: spec.title,
    model,
    profileId: profile.id,
    hash: result.hash,
    elapsedMs,
    charCount: script.charCount,
    chunkCount: chunks.length,
    provider: result.provider,
    fallback: result.fallback,
    attempts: result.attempts,
    combinedPath: concatPath,
    combinedBytes: result.audio.byteLength,
    frameDurationMs: result.durationMs,
    sumChunkFrameMs,
    frameDiffMs,
    ffprobeCombinedMs: combinedFfprobeMs,
    sumChunkFfprobeMs,
    ffprobeDiffMs,
    chunks: chunkPaths,
    segments: result.segments,
    checks: {
      frameDurationDiffUnder100ms: frameDiffMs < 100,
      ffprobeDurationDiffUnder100ms: ffprobeDiffMs < 100,
      allSegmentsMonotonicAndInRange: result.segments.every((seg, i) => {
        const prev = i > 0 ? result.segments[i - 1]! : undefined;
        return (
          seg.startMs >= 0 &&
          seg.endMs >= seg.startMs &&
          seg.endMs <= result.durationMs + 50 &&
          (prev === undefined || seg.startMs >= prev.startMs)
        );
      }),
    },
  };
  writeFileSync(join(sampleDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return report;
}

async function main(): Promise<void> {
  const env = loadEnv();
  const apiKey = env['ARK_API_KEY'] ?? env['VOLC_TTS_API_KEY'];
  if (apiKey === undefined || apiKey.trim() === '') {
    throw new Error('缺少 ARK_API_KEY（请通过环境变量或 .env.local 注入）');
  }
  const baseUrl = env['ARK_AUDIO_BASE_URL'] ?? DEFAULT_VOLCENGINE_BASE_URL;
  const model = env['ARK_AUDIO_MODEL'] ?? DEFAULT_VOLCENGINE_MODEL;
  const profile = VOLCENGINE_VOICE_PROFILES['zh-female-warm'];

  mkdirSync(OUTPUT_DIR, { recursive: true });
  const provider = createVolcengineProvider({ apiKey, baseUrl, model, timeoutMs: 300_000 });
  const client = new TTSClient({ primary: provider, timeoutMs: 300_000, maxAttempts: 2 });

  const requested = process.argv.slice(2);
  const targets = requested.length > 0 ? SAMPLES.filter((s) => requested.includes(s.id)) : SAMPLES;
  const reports = [];
  for (const spec of targets) {
    reports.push(await runSample(spec, client, profile, model));
  }

  // 生成空白人工听测记录模板（供真人听测者填写，绝不由 Agent 代填）
  const lines: string[] = [
    '# MEDIA-03 人工听测记录（待真人填写）',
    '',
    '- 声明人（非开发/验收 Agent）：<待填写>',
    '- 听测日期：<YYYY-MM-DD>',
    '- 声明原文：<待填写：本人实际听完以下 3 段音频并独立核对句级起始时间>',
    '',
  ];
  for (const r of reports) {
    lines.push(`## ${r.id} · ${r.title}`);
    lines.push(`- 音频：\`${r.combinedPath}\`（总时长 ${r.ffprobeCombinedMs} ms，${r.chunkCount} 分片，SHA-256 hash=${r.hash}）`);
    lines.push('');
    lines.push('| sentenceId | 报告 startMs | 报告 endMs | 实听 startMs | 误差 ms | 文本 |');
    lines.push('|---|---:|---:|---|---|---|');
    for (const seg of r.segments) {
      lines.push(`| ${seg.sentenceId} | ${seg.startMs} | ${seg.endMs} | <待填> | <待填> | ${seg.text} |`);
    }
    lines.push('');
  }
  writeFileSync(join(OUTPUT_DIR, 'human-listening-checklist.md'), `${lines.join('\n')}\n`, 'utf8');
  writeFileSync(join(OUTPUT_DIR, 'summary.json'), `${JSON.stringify({ samples: reports }, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ sampleCount: reports.length, reports: reports.map((r) => ({ id: r.id, chunkCount: r.chunkCount, ffprobeCombinedMs: r.ffprobeCombinedMs, frameDiffMs: r.frameDiffMs, ffprobeDiffMs: r.ffprobeDiffMs, checks: r.checks, combinedPath: r.combinedPath })) }, null, 2));
  if (reports.some((r) => Object.values(r.checks).some((ok) => !ok))) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
