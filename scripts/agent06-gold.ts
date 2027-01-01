/**
 * AGENT-06 AC1/AC2 真实验证脚本。
 *
 * 用法：pnpm agent06:gold
 *
 * - AC1：以确定性随机种子生成 50 道多节点题（每题 2–4 个节点，原始 share 故意不等 1），
 *   经 normalizeExamAllocations 归一后断言每题 share 之和与 1 的最大偏差。
 * - AC2：读取 TRACK-02 主金标 50 题（track02-mapping-eval.json），把题干文本与金标节点
 *   交给真实 S6 入口（reasoning 模型分摊考点），按 predicted share 降序取 Top-1 / Top-3，
 *   与 gold 考点集合比对命中率；阈值 Top-3 ≥ 0.65。
 *
 * 必需环境变量：DASHSCOPE_API_KEY（缺失立即报错，不打印密钥）。
 * 可选：DASHSCOPE_BASE_URL、DASHSCOPE_REASONING_MODEL（默认 qwen3.8-flash）、
 *      DASHSCOPE_DISABLE_THINKING（默认 1，对 qwen3/qwen4 注入 enable_thinking:false）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import type { CourseGraph, ExamQuestion } from '../packages/schema/src/index.js';
import {
  LLMClient,
  MemoryLedger,
  S6_MAX_ALLOCATIONS_PER_QUESTION,
  alignSignals,
  chatProvider,
  normalizeExamAllocations,
  routesFromEnv,
  type Provider,
  type S6Node,
} from '../packages/agent/src/index.js';
import { loadEnv } from './lib/env.js';

type ExamAllocation = ExamQuestion['allocations'][number];

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const GOLD_PATH = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const MAPPING_PATH = join(
  REPO_ROOT,
  'data',
  'presets',
  'tcpip-routing-2026',
  'annotation',
  'track02-mapping-eval.json',
);
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'agent06');
const REPORT_PATH = join(OUTPUT_DIR, 'gold-report.json');
const PREDICTED_PATH = join(OUTPUT_DIR, 'predicted-exams.json');
const COURSE_ID = 'tcpip-routing-2026';
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'qwen3.8-flash';
const TOP3_THRESHOLD = 0.65;
const SHARE_DEVIATION_THRESHOLD = 1e-9;
const S6_TIMEOUT_MS = 240_000;

interface MappingQuestion {
  id: string;
  examId: string;
  questionNo: string;
  qtype: string;
  text: string;
  gold: { nodeId: string; share: number; confidence: number }[];
}

interface MappingEval {
  courseId: string;
  questionCount: number;
  questions: MappingQuestion[];
}

function checkAc1RandomShares() {
  let seed = 0x20261215;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };
  const nodeIds = Array.from({ length: 12 }, (_, index) => `n-${index + 1}`);
  const allowed = new Set(nodeIds);
  let maxDeviation = 0;
  let multiNodeCount = 0;
  let totalAllocations = 0;
  for (let index = 0; index < 50; index += 1) {
    const count = 2 + Math.floor(random() * 3);
    const chosen = new Set<string>();
    while (chosen.size < count) chosen.add(nodeIds[Math.floor(random() * nodeIds.length)]!);
    const raw = [...chosen].map((nodeId) => ({
      nodeId,
      share: Math.round((0.1 + random() * 2.9) * 1_000_000) / 1_000_000,
      confidence: Math.round((0.4 + random() * 0.6) * 100) / 100,
    }));
    const normalized = normalizeExamAllocations(raw, allowed);
    if (normalized.length > 1) multiNodeCount += 1;
    totalAllocations += normalized.length;
    const sum = normalized.reduce((total, item) => total + item.share, 0);
    maxDeviation = Math.max(maxDeviation, Math.abs(sum - 1));
  }
  return {
    questions: 50,
    multiNodeQuestions: multiNodeCount,
    totalAllocations,
    maxShareDeviation: maxDeviation,
    threshold: SHARE_DEVIATION_THRESHOLD,
    passes: maxDeviation <= SHARE_DEVIATION_THRESHOLD && multiNodeCount > 0,
  };
}

function evaluateTopK(
  mapping: MappingEval,
  predicted: { questionNo: string; allocations: ExamAllocation[] }[],
) {
  const byNo = new Map(predicted.map((exam) => [exam.questionNo, exam.allocations]));
  const rows: {
    questionNo: string;
    goldNodeIds: string[];
    predictedNodeIds: string[];
    top1Hit: boolean;
    top3Hit: boolean;
    shareSum: number;
  }[] = [];
  let top1Hits = 0;
  let top3Hits = 0;
  for (const question of mapping.questions) {
    const allocations = byNo.get(question.questionNo) ?? [];
    const ranked = [...allocations].sort((a, b) => b.share - a.share);
    const predictedNodeIds = ranked.slice(0, S6_MAX_ALLOCATIONS_PER_QUESTION).map((item) => item.nodeId);
    const goldNodeIds = question.gold.map((item) => item.nodeId);
    const top1Hit = predictedNodeIds.length > 0 && goldNodeIds.includes(predictedNodeIds[0]!);
    const top3Hit = predictedNodeIds.some((nodeId) => goldNodeIds.includes(nodeId));
    if (top1Hit) top1Hits += 1;
    if (top3Hit) top3Hits += 1;
    rows.push({
      questionNo: question.questionNo,
      goldNodeIds,
      predictedNodeIds,
      top1Hit,
      top3Hit,
      shareSum: allocations.reduce((sum, item) => sum + item.share, 0),
    });
  }
  const total = mapping.questions.length;
  return {
    questionCount: total,
    top1HitCount: top1Hits,
    top3HitCount: top3Hits,
    top1HitRate: total === 0 ? 0 : top1Hits / total,
    top3HitRate: total === 0 ? 0 : top3Hits / total,
    top3Threshold: TOP3_THRESHOLD,
    top3Passes: total > 0 && top3Hits / total >= TOP3_THRESHOLD,
    rows,
  };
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
  let callIndex = 0;
  const loggingProvider: Provider = async (req) => {
    const started = Date.now();
    const call = (callIndex += 1);
    try {
      const result = await transport(req);
      console.log(
        `[provider] call=${call} tier=${req.tier} model=${req.model} elapsedMs=${Date.now() - started} outChars=${result.text.length}`,
      );
      return result;
    } catch (error) {
      console.log(
        `[provider] call=${call} tier=${req.tier} model=${req.model} elapsedMs=${Date.now() - started} error=${error instanceof Error ? error.message : 'unknown'}`,
      );
      throw error;
    }
  };
  const client = new LLMClient(routes, { [provider]: loggingProvider }, ledger);

  const gold = JSON.parse(readFileSync(GOLD_PATH, 'utf8')) as CourseGraph;
  const mapping = JSON.parse(readFileSync(MAPPING_PATH, 'utf8')) as MappingEval;
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const ac1 = checkAc1RandomShares();
  const examsText = mapping.questions
    .map((question) => `${question.questionNo}. ${question.text}`)
    .join('\n');
  const started = performance.now();
  const result = await alignSignals(
    {
      nodes: gold.nodes as unknown as S6Node[],
      examsText,
      examId: 'mock-2026',
      examYear: 2026,
      courseName: gold.name,
    },
    client,
    { courseId: COURSE_ID, jobId: 'agent06-gold' },
    { timeoutMs: S6_TIMEOUT_MS, concurrency: 3 },
  );
  const elapsedMs = performance.now() - started;
  const ac2 = evaluateTopK(mapping, result.exams);
  const invalidNodeIds = result.exams.flatMap((exam) => {
    const allowed = new Set(gold.nodes.map((node) => node.id));
    return exam.allocations
      .filter((allocation) => !allowed.has(allocation.nodeId))
      .map((allocation) => `${exam.id}:${allocation.nodeId}`);
  });
  const invalidQuestions = result.exams.filter(
    (exam) =>
      exam.allocations.length === 0 ||
      exam.allocations.length > S6_MAX_ALLOCATIONS_PER_QUESTION ||
      Math.abs(exam.allocations.reduce((sum, item) => sum + item.share, 0) - 1) >
        SHARE_DEVIATION_THRESHOLD,
  );
  const checks = {
    ac1RandomShareSumOk: ac1.passes,
    ac2Top3HitRateOk: ac2.top3Passes,
    allQuestionsMapped: result.exams.length === mapping.questions.length,
    noFallbackUsed: result.stats.examFallbackCount === 0,
    noInvalidNodeIds: invalidNodeIds.length === 0,
    allShareSumsOk: invalidQuestions.length === 0 && result.stats.maxShareDeviation <= SHARE_DEVIATION_THRESHOLD,
  };
  const report = {
    provider,
    baseUrl,
    model,
    goldPath: GOLD_PATH,
    mappingPath: MAPPING_PATH,
    elapsedMs: Number(elapsedMs.toFixed(1)),
    ac1,
    ac2: {
      ...ac2,
      rows: undefined,
    },
    ac2Rows: ac2.rows,
    s6: {
      promptVersion: result.promptVersion,
      skipped: result.skipped,
      degraded: result.degraded,
      signalSummary: result.signalSummary,
      stats: result.stats,
      warnings: result.warnings,
      examCount: result.exams.length,
    },
    invalidNodeIds,
    invalidQuestionIds: invalidQuestions.map((exam) => exam.id),
    checks,
    allChecksPass: Object.values(checks).every(Boolean),
    paths: { report: REPORT_PATH, predictedExams: PREDICTED_PATH },
  };
  writeFileSync(
    PREDICTED_PATH,
    `${JSON.stringify({ exams: result.exams, signalSummary: result.signalSummary, stats: result.stats }, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  const { ac2Rows: _rows, ...summary } = report;
  void _rows;
  console.log(JSON.stringify(summary, null, 2));
  if (!report.allChecksPass) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
