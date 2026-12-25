/**
 * AGENT-09 AC1/AC2/AC4/AC5 主金标实跑验证脚本。
 *
 * 用法：pnpm exec tsx scripts/agent09-gold.ts [--limit=N]
 *
 * - 复用主金标 PPTX（`tcpip-2026-pptx`）、50 节点 `graph.json` 与 `.tmp/workflow/agent08/lectures.json`；
 * - 调用真实 S11（reasoning 模型 + MEDIA-04 C1–C4 校验 + elkjs 布局 + SVG 导出）；
 * - AC1：主金标课程图表一次通过率 ≥ 70%；
 * - AC2：降级率 ≤ 15%；
 * - AC5：每个节点最终为 `verified` 或 `degraded` 且含有效 SVG（I9 违例数 = 0）；
 * - 导出全部独立 `.svg` 到 `.tmp/workflow/agent09/svgs/` 供 Chromium AC4 截图验证。
 *
 * 必需环境变量：DASHSCOPE_API_KEY（缺失立即报错，绝不打印密钥）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import {
  LLMClient,
  MemoryLedger,
  chatProvider,
  routesFromEnv,
  runS11Batch,
  type Provider,
  type S11Input,
} from '../packages/agent/src/index.js';
import { parsePptx } from '../packages/docparse/src/index.js';
import {
  LectureSchema,
  type CourseGraph,
  type DocPage,
  type Lecture,
} from '../packages/schema/src/index.js';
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
const GOLD_PATH = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const LECTURES_PATH = join(REPO_ROOT, '.tmp', 'workflow', 'agent08', 'lectures.json');
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'agent09');
const SVG_DIR = join(OUTPUT_DIR, 'svgs');
const COURSE_ID = 'tcpip-routing-2026';
const DOC_ID = 'tcpip-2026-pptx';
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'qwen3.8-flash';

function routeEnv(model: string): Record<string, string> {
  const provider = 'dash';
  return {
    LLM_FAST_PRIMARY: `${provider}:${model}`,
    LLM_FAST_FALLBACK: `${provider}:${model}`,
    LLM_REASONING_PRIMARY: `${provider}:${model}`,
    LLM_REASONING_FALLBACK: `${provider}:${model}`,
    LLM_VERIFY_PRIMARY: `${provider}:${model}`,
    LLM_VERIFY_FALLBACK: `${provider}:${model}`,
    LLM_VISION_PRIMARY: `${provider}:${model}`,
    LLM_VISION_FALLBACK: `${provider}:${model}`,
  };
}

function parseLimit(): number | undefined {
  const arg = process.argv.find((a) => a.startsWith('--limit='));
  if (arg === undefined) return undefined;
  const val = Number(arg.slice('--limit='.length));
  if (!Number.isInteger(val) || val <= 0) {
    throw new Error(`非法 --limit 参数：${arg}`);
  }
  return val;
}

async function main() {
  const env = loadEnv();
  const apiKey = env['DASHSCOPE_API_KEY'];
  if (apiKey === undefined || apiKey.trim() === '') {
    throw new Error('缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）');
  }
  const baseUrl = env['DASHSCOPE_BASE_URL'] ?? DEFAULT_BASE_URL;
  const model = env['DASHSCOPE_REASONING_MODEL'] ?? DEFAULT_MODEL;
  const disableThinking = env['DASHSCOPE_DISABLE_THINKING'] !== '0';
  const send: typeof fetch = async (input, init) => {
    if (disableThinking && typeof init?.body === 'string') {
      const payload = JSON.parse(init.body) as Record<string, unknown>;
      if (
        payload['enable_thinking'] === undefined &&
        typeof payload['model'] === 'string' &&
        /^qwen[34]/i.test(payload['model'])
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

  const ledger = new MemoryLedger();
  const client = new LLMClient(routesFromEnv(routeEnv(model)), { dash: loggingProvider }, ledger);
  const job = { courseId: COURSE_ID, jobId: 'agent09-gold-run' };

  const graph = JSON.parse(readFileSync(GOLD_PATH, 'utf8')) as CourseGraph;
  const rawLectures = JSON.parse(readFileSync(LECTURES_PATH, 'utf8')) as unknown[];
  const lectureByNode = new Map<string, Lecture>();
  for (const item of rawLectures) {
    const lec = LectureSchema.parse(item);
    lectureByNode.set(lec.nodeId, lec);
  }

  const parsed = parsePptx(new Uint8Array(readFileSync(SOURCE_PPTX)), { docId: DOC_ID });
  const pages: DocPage[] = parsed.pages;

  const limit = parseLimit();
  const targetNodes = limit === undefined ? graph.nodes : graph.nodes.slice(0, limit);
  const inputs: S11Input[] = targetNodes.map((node) => {
    const lecture = lectureByNode.get(node.id);
    if (lecture === undefined) throw new Error(`缺少节点讲义：${node.id}`);
    return {
      node: {
        id: node.id,
        chapterId: node.chapterId,
        title: node.title,
        summary: node.summary,
        nodeType: node.nodeType,
        difficulty: node.difficulty,
        terms: node.terms,
        pageSpan: node.pageSpan,
        evidence: node.evidence,
      },
      lecture,
      pages,
    };
  });

  mkdirSync(SVG_DIR, { recursive: true });
  const started = performance.now();
  const batch = await runS11Batch(inputs, client, job, {
    concurrency: 4,
    timeoutMs: 120_000,
  });
  const elapsedMs = Math.round(performance.now() - started);
  const usage = await ledger.read({ courseId: COURSE_ID, jobId: job.jobId, stepKey: 'total' });

  let i9Violations = 0;
  let rewritePassedCount = 0;
  const kindCounts: Record<string, number> = {};
  const details = batch.results.map((r) => {
    const svgPath = join(SVG_DIR, `${r.nodeId}.svg`);
    writeFileSync(svgPath, r.svg, 'utf8');
    if (
      (r.spec.status !== 'verified' && r.spec.status !== 'degraded') ||
      r.spec.layout === undefined ||
      !r.svg.includes('xmlns="http://www.w3.org/2000/svg"')
    ) {
      i9Violations += 1;
    }
    if (!r.firstPass && !r.degraded) rewritePassedCount += 1;
    kindCounts[r.spec.kind] = (kindCounts[r.spec.kind] ?? 0) + 1;
    return {
      nodeId: r.nodeId,
      kind: r.spec.kind,
      recommendedKind: r.recommendedKind,
      status: r.spec.status,
      firstPass: r.firstPass,
      usedRewrite: r.usedRewrite,
      degraded: r.degraded,
      degradedReason: r.degradedReason ?? null,
      llmCalls: r.llmCalls,
      nodeCount: r.spec.nodes.length,
      edgeCount: r.spec.edges.length,
      anchor: r.validation.anchor,
      unresolvedCount: r.validation.unresolved.length,
      violations: r.validation.violations,
      svgBytes: Buffer.byteLength(r.svg, 'utf8'),
    };
  });

  const report = {
    model,
    courseId: COURSE_ID,
    docId: DOC_ID,
    total: batch.total,
    firstPassCount: batch.firstPassCount,
    firstPassRate: batch.firstPassRate,
    rewritePassedCount,
    verifiedCount: batch.verifiedCount,
    degradedCount: batch.degradedCount,
    degradedRate: batch.degradedRate,
    i9Violations,
    kindCounts,
    elapsedMs,
    usage,
    ac1Pass: batch.firstPassRate >= 0.7,
    ac2Pass: batch.degradedRate <= 0.15,
    ac5Pass: i9Violations === 0,
    details,
  };

  writeFileSync(
    join(OUTPUT_DIR, 'diagrams.json'),
    `${JSON.stringify(batch.results.map((r) => ({ nodeId: r.nodeId, spec: r.spec, anchor: r.validation.anchor })), null, 2)}\n`,
    'utf8',
  );
  writeFileSync(join(OUTPUT_DIR, 'gold-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(
    JSON.stringify({
      model,
      total: report.total,
      firstPassCount: report.firstPassCount,
      firstPassRate: Number((report.firstPassRate * 100).toFixed(2)),
      rewritePassedCount: report.rewritePassedCount,
      verifiedCount: report.verifiedCount,
      degradedCount: report.degradedCount,
      degradedRate: Number((report.degradedRate * 100).toFixed(2)),
      i9Violations: report.i9Violations,
      kindCounts: report.kindCounts,
      elapsedMs: report.elapsedMs,
      ac1Pass: report.ac1Pass,
      ac2Pass: report.ac2Pass,
      ac5Pass: report.ac5Pass,
    }),
  );

  if (!report.ac1Pass || !report.ac2Pass || !report.ac5Pass) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
