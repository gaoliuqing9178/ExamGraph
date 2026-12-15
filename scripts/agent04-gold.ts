/**
 * AGENT-04 AC1–AC4 真实验证脚本。
 *
 * 用法：pnpm agent04:gold [--with-s3] [--predicted <S3 predicted graph path>]
 *
 * - gold-input（默认，AC1 口径）：把 TRACK-02 主金标节点交给真实 S4 推理边，用 eval scoreGraph
 *   评 hard 边 F1（`pnpm eval:f1 --type hard` 可复算），并检查 why/evidence、章内/跨章 token 比、
 *   孤立节点诊断与主金标孤立率。
 * - s3-input（可选，--with-s3）：若存在 AGENT-03 真实预测图，则把 S3 预测节点交给 S4，
 *   仅作为管线联调参考；S3 节点配对与噪声属于 AGENT-03 评估范围，不改变 AC1 的 S4 边推理口径。
 *
 * 必需环境变量：DASHSCOPE_API_KEY（缺失立即报错，不打印密钥）。
 * 可选：DASHSCOPE_BASE_URL、DASHSCOPE_REASONING_MODEL（默认 qwen3.8-flash）、
 *      DASHSCOPE_DISABLE_THINKING（默认 1，对 qwen3/qwen4 注入 enable_thinking:false）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import type { CourseGraph, KnowledgeEdge } from '../packages/schema/src/index.js';
import {
  LLMClient,
  MemoryLedger,
  chatProvider,
  diagnoseIsolatedNodes,
  extractEdges,
  isolatedNodeStats,
  routesFromEnv,
  S4_CROSS_TOKEN_RATIO_LIMIT,
  type Provider,
  type S4Node,
  type S4Result,
} from '../packages/agent/src/index.js';
import { scoreGraph } from '../packages/eval/src/index.js';
import { buildEvaluationGraph, pairNodes, type PairNode } from './agent03-pair.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const GOLD_PATH = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const DEFAULT_PREDICTED_PATH = join(REPO_ROOT, '.tmp', 'workflow', 'agent03', 'predicted-graph.json');
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'agent04');
const GOLD_PREDICTED_PATH = join(OUTPUT_DIR, 'gold-input-predicted.json');
const S3_PREDICTED_PATH = join(OUTPUT_DIR, 's3-input-predicted-paired.json');
const REPORT_PATH = join(OUTPUT_DIR, 'report.json');
const COURSE_ID = 'tcpip-routing-2026';
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'qwen3.8-flash';
const HARD_F1_THRESHOLD = 0.65;
const ISOLATED_RATE_THRESHOLD = 0.15;
const S4_TIMEOUT_MS = 240_000;

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  return value === undefined ? undefined : resolve(value);
}

function edgeChecks(edges: readonly KnowledgeEdge[]) {
  const typeCounts: Record<string, number> = {};
  let missingWhy = 0;
  let missingEvidence = 0;
  let emptyEvidenceBlocks = 0;
  for (const edge of edges) {
    typeCounts[edge.type] = (typeCounts[edge.type] ?? 0) + 1;
    if (edge.why.trim() === '') missingWhy += 1;
    if (edge.evidence.length === 0) missingEvidence += 1;
    for (const item of edge.evidence) {
      if (item.blocks.length === 0) emptyEvidenceBlocks += 1;
    }
  }
  return {
    edgeCount: edges.length,
    typeCounts,
    missingWhy,
    missingEvidence,
    emptyEvidenceBlocks,
  };
}

function runDiagnostics(nodes: readonly S4Node[], result: S4Result) {
  const independent = isolatedNodeStats(nodes, result.edges);
  const diagnosticIds = result.isolatedDiagnostics.map((item) => item.nodeId);
  const independentIds = [...independent.isolatedIds];
  return {
    diagnosticIds,
    independentIds,
    matchesDegreeZeroSet: JSON.stringify(diagnosticIds) === JSON.stringify(independentIds),
    isolatedCount: result.isolatedDiagnostics.length,
    totalNodes: nodes.length,
    isolatedRate: result.isolatedRate,
    diagnostics: result.isolatedDiagnostics,
  };
}

function summarizeRun(
  result: S4Result,
  inputNodes: readonly S4Node[],
  elapsedMs: number,
  score?: ReturnType<typeof scoreGraph>,
) {
  const diagnostics = runDiagnostics(inputNodes, result);
  return {
    promptVersion: result.promptVersion,
    elapsedMs: Number(elapsedMs.toFixed(1)),
    edgeChecks: edgeChecks(result.edges),
    stats: result.stats,
    crossTokenRatioOk: result.stats.crossToIntraRatio <= S4_CROSS_TOKEN_RATIO_LIMIT,
    warnings: result.warnings,
    isolated: diagnostics,
    ...(score === undefined ? {} : { metrics: score }),
  };
}

function toPairNodes(nodes: readonly { id: string; title: string; pageSpan: { docId: string; from: number; to: number } }[]): PairNode[] {
  return nodes.map((node) => ({
    id: node.id,
    title: node.title,
    pageSpan: { docId: node.pageSpan.docId, from: node.pageSpan.from, to: node.pageSpan.to },
  }));
}

async function main() {
  const env = loadEnv();
  const apiKey = env['DASHSCOPE_API_KEY'];
  if (apiKey === undefined || apiKey.trim() === '') {
    throw new Error('缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）');
  }
  const baseUrl = env['DASHSCOPE_BASE_URL'] ?? DEFAULT_BASE_URL;
  const model = env['DASHSCOPE_REASONING_MODEL'] ?? DEFAULT_MODEL;
  const provider = 'dash';
  const routes = routesFromEnv({
    LLM_FAST_PRIMARY: `${provider}:${model}`,
    LLM_FAST_FALLBACK: `${provider}:${model}`,
    LLM_REASONING_PRIMARY: `${provider}:${model}`,
    LLM_REASONING_FALLBACK: `${provider}:${model}`,
    LLM_VERIFY_PRIMARY: `${provider}:${model}`,
    LLM_VERIFY_FALLBACK: `${provider}:${model}`,
    LLM_VISION_PRIMARY: `${provider}:${model}`,
    LLM_VISION_FALLBACK: `${provider}:${model}`,
  });
  const ledger = new MemoryLedger();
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
  const gold = JSON.parse(readFileSync(GOLD_PATH, 'utf8')) as CourseGraph;
  mkdirSync(OUTPUT_DIR, { recursive: true });

  // ---- gold-input：仅在金标节点集上评 S4 边推理能力 ----
  const goldClient = new LLMClient(routes, { [provider]: loggingProvider }, ledger);
  const goldStarted = performance.now();
  const goldResult = await extractEdges(
    { nodes: gold.nodes as unknown as S4Node[], chapters: gold.chapters, courseName: gold.name },
    goldClient,
    { courseId: COURSE_ID, jobId: 'agent04-gold-input' },
    { timeoutMs: S4_TIMEOUT_MS, concurrency: 3 },
  );
  const goldElapsedMs = performance.now() - goldStarted;
  const goldPredicted = { ...gold, edges: goldResult.edges };
  writeFileSync(GOLD_PREDICTED_PATH, `${JSON.stringify(goldPredicted, null, 2)}\n`, 'utf8');
  const goldScore = scoreGraph(goldPredicted, gold);
  const goldSummary = summarizeRun(goldResult, gold.nodes as unknown as S4Node[], goldElapsedMs, goldScore);

  // ---- s3-input：可选补充评估（默认只评 gold-input，--with-s3 追加真实 S3 节点模式） ----
  const withS3 = process.argv.includes('--with-s3');
  const predictedPath = argValue('--predicted') ?? DEFAULT_PREDICTED_PATH;
  let s3Summary: Record<string, unknown> | null = null;
  let s3SkippedReason: string | null = null;
  if (!withS3) {
    s3SkippedReason = '默认仅评估 gold-input（传 --with-s3 追加 S3 预测节点评估）';
  } else if (existsSync(predictedPath)) {
    const predicted = JSON.parse(readFileSync(predictedPath, 'utf8')) as unknown as CourseGraph;
    const pairing = pairNodes(
      toPairNodes(predicted.nodes as unknown as Array<{ id: string; title: string; pageSpan: { docId: string; from: number; to: number } }>),
      toPairNodes(gold.nodes),
    );
    const evaluation = buildEvaluationGraph(
      predicted as unknown as { nodes: Array<Record<string, unknown>> },
      pairing,
    );
    const s3Client = new LLMClient(routes, { [provider]: loggingProvider }, ledger);
    const s3Started = performance.now();
    const s3Result = await extractEdges(
      { nodes: predicted.nodes as unknown as S4Node[], courseName: predicted.name },
      s3Client,
      { courseId: COURSE_ID, jobId: 'agent04-s3-input' },
      { timeoutMs: S4_TIMEOUT_MS, concurrency: 3 },
    );
    const s3ElapsedMs = performance.now() - s3Started;
    const mappedEdges = s3Result.edges.map((edge) => ({
      ...edge,
      source: evaluation.pairedIdsByOriginal.get(edge.source) ?? edge.source,
      target: evaluation.pairedIdsByOriginal.get(edge.target) ?? edge.target,
    }));
    const s3EvalGraph = { ...evaluation.graph, edges: mappedEdges };
    writeFileSync(S3_PREDICTED_PATH, `${JSON.stringify(s3EvalGraph, null, 2)}\n`, 'utf8');
    const s3Score = scoreGraph(s3EvalGraph as unknown as CourseGraph, gold);
    s3Summary = {
      ...summarizeRun(s3Result, predicted.nodes as unknown as S4Node[], s3ElapsedMs, s3Score),
      nodePairing: {
        pairCount: pairing.pairs.length,
        unmatchedPredicted: pairing.unmatchedPredicted.length,
        unmatchedGold: pairing.unmatchedGold.length,
        rule: '同 docId 且 pageSpan 有交叠；0.5×标题归一化词元 Jaccard + 0.5×页幅重叠度降序贪心一对一',
      },
      pairedPredictedPath: S3_PREDICTED_PATH,
    };
  } else {
    s3SkippedReason = `未找到 AGENT-03 预测图：${predictedPath}`;
  }

  // ---- AC4：主金标孤立节点诊断与比例 + 人为孤立节点正例 ----
  const goldIsolated = isolatedNodeStats(gold.nodes, gold.edges);
  const goldDiagnostics = diagnoseIsolatedNodes(gold.nodes, gold.edges);
  const goldDiagnosticIds = goldDiagnostics.map((item) => item.nodeId);
  const goldIsolatedCheck = {
    totalNodes: goldIsolated.total,
    isolatedCount: goldIsolated.isolatedCount,
    isolatedIds: goldIsolated.isolatedIds,
    isolatedRate: goldIsolated.rate,
    under15Percent: goldIsolated.rate < ISOLATED_RATE_THRESHOLD,
    diagnosticIds: goldDiagnosticIds,
    diagnosticMatchesIsolatedSet: JSON.stringify(goldDiagnosticIds) === JSON.stringify(goldIsolated.isolatedIds),
    diagnostics: goldDiagnostics,
  };
  const artificialNodes = [
    { id: 'artificial-a', title: 'A', chapterId: 'ch1' },
    { id: 'artificial-b', title: 'B', chapterId: 'ch1' },
    { id: 'artificial-isolated', title: 'Isolated', chapterId: 'ch1' },
  ];
  const artificialDiagnostics = diagnoseIsolatedNodes(artificialNodes, [
    { source: 'artificial-a', target: 'artificial-b' },
  ]);
  const artificialPositive = {
    expected: ['artificial-isolated'],
    actual: artificialDiagnostics.map((item) => item.nodeId),
    ok:
      JSON.stringify(artificialDiagnostics.map((item) => item.nodeId)) ===
      JSON.stringify(['artificial-isolated']),
    diagnostics: artificialDiagnostics,
  };

  const goldEdgeChecks = edgeChecks(goldResult.edges);
  const checks = {
    goldInputHardF1Ok: goldScore.hard.f1 >= HARD_F1_THRESHOLD,
    goldInputEdgeWhyEvidenceOk:
      goldEdgeChecks.missingWhy === 0 &&
      goldEdgeChecks.missingEvidence === 0 &&
      goldEdgeChecks.emptyEvidenceBlocks === 0,
    goldInputCrossTokenRatioOk:
      goldResult.stats.crossToIntraRatio <= S4_CROSS_TOKEN_RATIO_LIMIT,
    goldInputIsolatedDiagnosticsOk: goldSummary.isolated.matchesDegreeZeroSet,
    goldIsolatedDiagnosticsMatch: goldIsolatedCheck.diagnosticMatchesIsolatedSet,
    goldIsolatedRateUnder15: goldIsolatedCheck.under15Percent,
    artificialIsolatedPositiveOk: artificialPositive.ok,
  };
  const report = {
    provider: 'dash',
    baseUrl,
    model,
    goldPath: GOLD_PATH,
    predictedPath,
    goldInput: goldSummary,
    s3Input: s3Summary,
    s3SkippedReason,
    goldIsolated: goldIsolatedCheck,
    artificialIsolatedPositive: artificialPositive,
    checks,
    allChecksPass: Object.values(checks).every(Boolean),
    paths: {
      report: REPORT_PATH,
      goldInputPredicted: GOLD_PREDICTED_PATH,
      s3InputPredicted: s3Summary === null ? null : S3_PREDICTED_PATH,
    },
    evalCommands: {
      goldInput: `pnpm eval:f1 --gold ${GOLD_PATH} --predicted ${GOLD_PREDICTED_PATH} --type hard`,
      s3Input:
        s3Summary === null
          ? null
          : `pnpm eval:f1 --gold ${GOLD_PATH} --predicted ${S3_PREDICTED_PATH} --type hard`,
    },
  };
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report, null, 2));
  if (!report.allChecksPass) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
