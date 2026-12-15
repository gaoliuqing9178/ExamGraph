/**
 * AGENT-03 AC1/AC2 主金标实跑：解析 TRACK-02 主金标 PPTX，运行真实 S2/S3 入口，
 * 输出节点数、章节与用量，并把预测节点写入 .tmp/workflow/agent03/predicted-graph.json
 * 供 `pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted <file>` 评估。
 *
 * 必需环境变量：DASHSCOPE_API_KEY（缺失立即报错，绝不回落默认值或打印密钥值）。
 * 可选环境变量：DASHSCOPE_BASE_URL、DASHSCOPE_FAST_MODEL（默认 qwen3.8-flash）、
 *              DASHSCOPE_REASONING_MODEL（默认 qwen3.8-flash）、DASHSCOPE_DISABLE_THINKING（默认 1，
 *              对 qwen3 模型注入 enable_thinking:false 以控制长输入延迟与输出长度）。
 *
 * 用法：pnpm agent03:gold
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import {
  LLMClient,
  MemoryLedger,
  chatProvider,
  extractNodes,
  routesFromEnv,
  splitChapters,
  type Provider,
} from '../packages/agent/src/index.js';
import { parsePptx } from '../packages/docparse/src/index.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SOURCE_PPTX = join(
  REPO_ROOT,
  'data',
  'presets',
  'tcpip-routing-2026',
  'source',
  'TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
);
const DOC_ID = 'tcpip-2026-pptx';
const COURSE_ID = 'tcpip-routing-2026';
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_FAST_MODEL = 'qwen3.8-flash';
const DEFAULT_REASONING_MODEL = 'qwen3.8-flash';
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'agent03');
const PREDICTED_PATH = join(OUTPUT_DIR, 'predicted-graph.json');

async function main() {
  const env = loadEnv();
  const apiKey = env['DASHSCOPE_API_KEY'];
  if (apiKey === undefined || apiKey.trim() === '') {
    throw new Error('缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）');
  }
  const baseUrl = env['DASHSCOPE_BASE_URL'] ?? DEFAULT_BASE_URL;
  const fastModel = env['DASHSCOPE_FAST_MODEL'] ?? DEFAULT_FAST_MODEL;
  const reasoningModel = env['DASHSCOPE_REASONING_MODEL'] ?? DEFAULT_REASONING_MODEL;
  const provider = 'dash';
  const routes = routesFromEnv({
    LLM_FAST_PRIMARY: `${provider}:${fastModel}`,
    LLM_FAST_FALLBACK: `${provider}:${fastModel}`,
    LLM_REASONING_PRIMARY: `${provider}:${reasoningModel}`,
    LLM_REASONING_FALLBACK: `${provider}:${reasoningModel}`,
    LLM_VERIFY_PRIMARY: `${provider}:${reasoningModel}`,
    LLM_VERIFY_FALLBACK: `${provider}:${reasoningModel}`,
    LLM_VISION_PRIMARY: `${provider}:${reasoningModel}`,
    LLM_VISION_FALLBACK: `${provider}:${reasoningModel}`,
  });
  const ledger = new MemoryLedger();
  const disableThinking = env['DASHSCOPE_DISABLE_THINKING'] !== '0';
  const send: typeof fetch = async (input, init) => {
    if (disableThinking && typeof init?.body === 'string') {
      const payload = JSON.parse(init.body) as Record<string, unknown>;
      if (
        payload['enable_thinking'] === undefined &&
        typeof payload['model'] === 'string' &&
        /^qwen3/i.test(payload['model'])
      ) {
        payload['enable_thinking'] = false;
        init = { ...init, body: JSON.stringify(payload) };
      }
    }
    return fetch(input, init);
  };
  const transport = chatProvider(baseUrl, apiKey, send);
  const loggingProvider: Provider = async (req) => {
    const started = Date.now();
    try {
      const result = await transport(req);
      console.log(
        `[provider] tier=${req.tier} model=${req.model} elapsedMs=${Date.now() - started} outChars=${result.text.length}`,
      );
      return result;
    } catch (error) {
      console.log(
        `[provider] tier=${req.tier} model=${req.model} elapsedMs=${Date.now() - started} error=${error instanceof Error ? error.message : 'unknown'}`,
      );
      throw error;
    }
  };
  const client = new LLMClient(routes, { [provider]: loggingProvider }, ledger);
  const job = { courseId: COURSE_ID, jobId: 'agent03-gold-run' };

  const bytes = new Uint8Array(readFileSync(SOURCE_PPTX));
  const { pages } = parsePptx(bytes, { docId: DOC_ID });

  const s2Started = performance.now();
  const skeleton = await splitChapters(
    { pages, courseName: 'TCP/IP: Concepts and IP Routing' },
    client,
    job,
    { timeoutMs: 180_000 },
  );
  const s2ElapsedMs = performance.now() - s2Started;

  const s3Started = performance.now();
  const extracted = await extractNodes(
    { pages, chapters: skeleton.chapters, courseName: 'TCP/IP: Concepts and IP Routing' },
    client,
    job,
    { concurrency: 3, timeoutMs: 240_000 },
  );
  const s3ElapsedMs = performance.now() - s3Started;

  const usage = await ledger.read({ courseId: COURSE_ID, jobId: job.jobId, stepKey: 'total' });
  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(
    PREDICTED_PATH,
    `${JSON.stringify(
      {
        courseId: COURSE_ID,
        name: 'TCP/IP: Concepts and IP Routing',
        nodes: extracted.nodes,
        edges: [],
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  writeFileSync(
    join(OUTPUT_DIR, 'gold-run.json'),
    `${JSON.stringify({ skeleton, extracted, usage, s2ElapsedMs, s3ElapsedMs }, null, 2)}\n`,
    'utf8',
  );

  const nodeCountOk = extracted.nodes.length >= 30 && extracted.nodes.length <= 80;
  console.log(
    JSON.stringify(
      {
        provider,
        baseUrl,
        models: { fast: fastModel, reasoning: reasoningModel },
        pages: pages.length,
        s2: {
          degraded: skeleton.degraded,
          chapters: skeleton.chapters,
          warnings: skeleton.warnings,
          elapsedMs: Number(s2ElapsedMs.toFixed(1)),
        },
        s3: {
          nodeCount: extracted.nodes.length,
          nodeCountOk,
          termsCount: extracted.terms.length,
          chapters: extracted.chapters.map((entry) => ({
            chapterId: entry.chapterId,
            status: entry.status,
            attempts: entry.attempts,
            nodes: entry.nodes.length,
            ...(entry.error === undefined ? {} : { error: entry.error }),
          })),
          pendingChapters: extracted.pendingChapters,
          warnings: extracted.warnings,
          elapsedMs: Number(s3ElapsedMs.toFixed(1)),
        },
        usage,
        predictedPath: PREDICTED_PATH,
        nextCommand: `pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent03/predicted-graph.json`,
      },
      null,
      2,
    ),
  );
  if (!nodeCountOk || extracted.pendingChapters.length > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
