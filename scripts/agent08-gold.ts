/**
 * AGENT-08 AC1–AC5 主金标实跑验证脚本。
 *
 * 用法：pnpm agent08:gold [--with-s9]
 *
 * - 解析 TRACK-02 主金标 PPTX 为 DocPage[]，将 gold.json 的 50 个节点交给真实 S8
 *   （reasoning 模型 + 真实源码级校验）生成讲义；
 * - AC1：统计 sourceCoverage 均值（门槛 ≥0.75）与分布；
 * - AC2：逐段检查合法证据（缺失数必须为 0）；
 * - AC3：检查正文无 Markdown 结构；
 * - AC4/AC5：统计降级与定向重写次数、workedExample 证据合法性；
 * - 可选 --with-s9：对主金标前 5 个节点实跑 S9（真实 reasoning + verify 盲答）。
 *
 * 必需环境变量：DASHSCOPE_API_KEY（缺失立即报错，不打印密钥）。
 * 可选：DASHSCOPE_BASE_URL、DASHSCOPE_REASONING_MODEL（默认 qwen3.8-flash）、
 *      DASHSCOPE_DISABLE_THINKING（默认 1，对 qwen3/qwen4 注入 enable_thinking:false）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import type {
  CourseGraph,
  DocPage,
  Evidence,
  KnowledgeNode,
  Lecture,
} from '../packages/schema/src/index.js';
import { LectureSchema } from '../packages/schema/src/index.js';
import {
  LLMClient,
  MemoryLedger,
  chatProvider,
  collectSourceMaterial,
  generateQuizForNode,
  hasMarkdownStructure,
  routesFromEnv,
  runS8Batch,
  type Provider,
  type S8NodeInput,
  type S8Prerequisite,
  type TermEntry,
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
const GOLD_PATH = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'agent08');
const LECTURES_PATH = join(OUTPUT_DIR, 'lectures.json');
const REPORT_PATH = join(OUTPUT_DIR, 'gold-report.json');
const COURSE_ID = 'tcpip-routing-2026';
const DOC_ID = 'tcpip-2026-pptx';
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'qwen3.8-flash';
const SOURCE_COVERAGE_THRESHOLD = 0.75;

function legalEvidenceCount(evidence: readonly Evidence[], refs: ReadonlyMap<number, ReadonlySet<string>>): number {
  let count = 0;
  for (const item of evidence) {
    if (item.docId !== DOC_ID) continue;
    const allowed = refs.get(item.page);
    if (allowed === undefined) continue;
    if (item.blocks.length > 0 && item.blocks.every((blockId) => allowed.has(blockId))) count += 1;
  }
  return count;
}

function missingEvidenceCount(lecture: Lecture, refs: ReadonlyMap<number, ReadonlySet<string>>): number {
  let missing = 0;
  for (const section of lecture.outline) {
    if (legalEvidenceCount(section.evidence, refs) === 0) missing += 1;
  }
  return missing;
}

function distribution(values: readonly number[]) {
  return {
    lt_0_6: values.filter((value) => value < 0.6).length,
    from_0_6_to_0_75: values.filter((value) => value >= 0.6 && value < 0.75).length,
    from_0_75_to_0_9: values.filter((value) => value >= 0.75 && value < 0.9).length,
    ge_0_9: values.filter((value) => value >= 0.9).length,
  };
}

function nodeToS8Input(node: KnowledgeNode): S8NodeInput {
  return {
    id: node.id,
    chapterId: node.chapterId,
    title: node.title,
    summary: node.summary,
    nodeType: node.nodeType,
    difficulty: node.difficulty,
    terms: node.terms,
    pageSpan: node.pageSpan,
    evidence: node.evidence,
  };
}

function truncateText(text: string, maxChars: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, maxChars).join('')}…`;
}

function buildPrerequisites(graph: CourseGraph): Record<string, S8Prerequisite[]> {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const result: Record<string, S8Prerequisite[]> = {};
  for (const node of graph.nodes) result[node.id] = [];
  for (const edge of graph.edges) {
    if (edge.type === 'related') continue;
    const target = byId.get(edge.target);
    const source = byId.get(edge.source);
    if (target === undefined || source === undefined) continue;
    const list = result[edge.target] ?? [];
    if (list.some((item) => item.nodeId === source.id)) continue;
    list.push({
      nodeId: source.id,
      title: source.title,
      summary: truncateText(source.summary, 160),
    });
    result[edge.target] = list;
  }
  return result;
}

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

async function main() {
  const env = loadEnv();
  const apiKey = env['DASHSCOPE_API_KEY'];
  if (apiKey === undefined || apiKey.trim() === '') {
    throw new Error('缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）');
  }
  const baseUrl = env['DASHSCOPE_BASE_URL'] ?? DEFAULT_BASE_URL;
  const model = env['DASHSCOPE_REASONING_MODEL'] ?? DEFAULT_MODEL;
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
  const client = new LLMClient(routesFromEnv(routeEnv(model)), { dash: loggingProvider }, ledger);
  const job = { courseId: COURSE_ID, jobId: 'agent08-gold-run' };

  const graph = JSON.parse(readFileSync(GOLD_PATH, 'utf8')) as CourseGraph;
  const bytes = new Uint8Array(readFileSync(SOURCE_PPTX));
  const parsed = parsePptx(bytes, { docId: DOC_ID });
  const pages: DocPage[] = parsed.pages;

  if (process.argv.includes('--s9-only')) {
    const sample = graph.nodes.slice(0, 5);
    const output = [];
    for (const node of sample) {
      const result = await generateQuizForNode(
        {
          courseId: COURSE_ID,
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
          pages,
          usage: 'inline',
        },
        client,
        { courseId: COURSE_ID, jobId: 'agent08-s9-run' },
      );
      output.push({
        nodeId: node.id,
        items: result.items,
        openSelfChecks: result.openSelfChecks,
        warnings: result.warnings,
        stats: result.stats,
        llmCalls: result.llmCalls,
      });
      console.log(
        JSON.stringify({
          nodeId: node.id,
          itemCount: result.items.length,
          trustTiers: result.items.map((item) => item.trustTier),
          usages: result.items.map((item) => item.usage),
          openSelfChecks: result.openSelfChecks.length,
          warnings: result.warnings,
        }),
      );
    }
    mkdirSync(OUTPUT_DIR, { recursive: true });
    const s9Path = join(OUTPUT_DIR, 's9-report.json');
    writeFileSync(s9Path, `${JSON.stringify({ model, output }, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify({ s9ReportPath: s9Path }));
    return;
  }

  const s8Nodes = graph.nodes.map(nodeToS8Input);
  const glossary: TermEntry[] = graph.nodes.flatMap((node) => node.terms);
  const prerequisites = buildPrerequisites(graph);

  const started = performance.now();
  const batch = await runS8Batch(
    {
      nodes: s8Nodes,
      pages,
      glossary,
      prerequisites,
      courseName: graph.name,
    },
    client,
    job,
    { concurrency: 3, timeoutMs: 240_000 },
  );
  const elapsedMs = performance.now() - started;
  const usage = await ledger.read({ courseId: COURSE_ID, jobId: job.jobId, stepKey: 'total' });

  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const rows = batch.lectures.map((result) => {
    const node = nodeById.get(result.nodeId);
    const material = node === undefined
      ? { allowedRefs: new Map<number, Set<string>>() }
      : collectSourceMaterial(nodeToS8Input(node), pages);
    const missingEvidence = missingEvidenceCount(result.lecture, material.allowedRefs);
    const markdownSections = result.lecture.outline.filter((section) => hasMarkdownStructure(section.body)).length;
    const requiresWorkedExample =
      result.lecture.status !== 'degraded' &&
      (node?.nodeType === 'calculation' || node?.nodeType === 'derivation');
    const workedExampleLegal =
      result.lecture.workedExample === undefined
        ? 0
        : legalEvidenceCount(result.lecture.workedExample.evidence, material.allowedRefs);
    const schemaOk = LectureSchema.safeParse(result.lecture).success;
    return {
      nodeId: result.nodeId,
      nodeType: node?.nodeType ?? null,
      status: result.lecture.status,
      sourceCoverage: result.lecture.sourceCoverage,
      sectionCount: result.lecture.outline.length,
      unanchoredSectionIds: result.coverage.unanchoredSectionIds,
      missingEvidence,
      markdownSections,
      workedExample:
        requiresWorkedExample === true
          ? {
              required: true,
              present: result.lecture.workedExample !== undefined,
              legalEvidenceCount: workedExampleLegal,
              repaired: result.workedExampleRepaired,
            }
          : {
              required: false,
              present: result.lecture.workedExample !== undefined,
              legalEvidenceCount: workedExampleLegal,
              repaired: result.workedExampleRepaired,
            },
      usedRewrite: result.usedRewrite,
      rewrittenSectionIds: result.stats.rewrittenSectionIds,
      evidenceFilledCount: result.stats.evidenceFilledCount,
      degraded: result.degraded,
      schemaOk,
      llmCalls: result.llmCalls,
      warnings: result.warnings,
    };
  });

  const coverages = rows.map((row) => row.sourceCoverage);
  const meanCoverage =
    coverages.length === 0 ? 0 : coverages.reduce((sum, value) => sum + value, 0) / coverages.length;
  const missingEvidenceTotal = rows.reduce((sum, row) => sum + row.missingEvidence, 0);
  const markdownSectionsTotal = rows.reduce((sum, row) => sum + row.markdownSections, 0);
  const schemaFailures = rows.filter((row) => !row.schemaOk).map((row) => row.nodeId);
  const calcDerivation = rows.filter((row) => row.workedExample.required);
  const workedExampleFailures = calcDerivation
    .filter((row) => !row.workedExample.present || row.workedExample.legalEvidenceCount === 0)
    .map((row) => row.nodeId);
  const ac1Pass = meanCoverage >= SOURCE_COVERAGE_THRESHOLD;
  const ac2Pass = missingEvidenceTotal === 0;
  const ac3Pass = markdownSectionsTotal === 0;

  const s9Summary = { ran: false, nodes: [] as Record<string, unknown>[] };
  if (process.argv.includes('--with-s9')) {
    s9Summary.ran = true;
    const sampleNodes = graph.nodes.slice(0, 5);
    for (const node of sampleNodes) {
      const result = await generateQuizForNode(
        {
          courseId: COURSE_ID,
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
          pages,
          usage: 'inline',
        },
        client,
        { courseId: COURSE_ID, jobId: 'agent08-gold-s9' },
      );
      s9Summary.nodes.push({
        nodeId: node.id,
        itemCount: result.items.length,
        trustTiers: result.items.map((item) => item.trustTier),
        usages: result.items.map((item) => item.usage),
        openSelfChecks: result.openSelfChecks.length,
        warnings: result.warnings,
        stats: result.stats,
      });
    }
  }

  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(
    LECTURES_PATH,
    `${JSON.stringify(batch.lectures.map((item) => item.lecture), null, 2)}\n`,
    'utf8',
  );
  const report = {
    generatedAt: new Date().toISOString(),
    provider: 'dashscope-compatible',
    model,
    courseId: COURSE_ID,
    nodeCount: graph.nodes.length,
    elapsedMs: Number(elapsedMs.toFixed(1)),
    usage,
    ac1: {
      threshold: SOURCE_COVERAGE_THRESHOLD,
      meanSourceCoverage: meanCoverage,
      distribution: distribution(coverages),
      min: coverages.length === 0 ? null : Math.min(...coverages),
      max: coverages.length === 0 ? null : Math.max(...coverages),
      passes: ac1Pass,
    },
    ac2: {
      missingEvidenceCount: missingEvidenceTotal,
      passes: ac2Pass,
    },
    ac3: {
      markdownSectionCount: markdownSectionsTotal,
      passes: ac3Pass,
    },
    ac4Ac5: {
      statusCounts: {
        verified: rows.filter((row) => row.status === 'verified').length,
        degraded: rows.filter((row) => row.status === 'degraded').length,
        draft: rows.filter((row) => row.status === 'draft').length,
      },
      usedRewriteCount: rows.filter((row) => row.usedRewrite).length,
      rewrittenSectionCount: rows.reduce((sum, row) => sum + row.rewrittenSectionIds.length, 0),
      evidenceFilledCount: rows.reduce((sum, row) => sum + row.evidenceFilledCount, 0),
      calcDerivationWorkedExampleRequired: calcDerivation.length,
      workedExampleFailures,
    },
    schemaFailures,
    batchStats: batch.stats,
    rows,
    s9Summary,
    outputPaths: { lectures: LECTURES_PATH, report: REPORT_PATH },
  };
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(
    JSON.stringify(
      {
        ac1: report.ac1,
        ac2: report.ac2,
        ac3: report.ac3,
        ac4Ac5: report.ac4Ac5,
        schemaFailures,
        batchStats: batch.stats,
        usage,
        elapsedMs: report.elapsedMs,
        s9: s9Summary.ran ? s9Summary : undefined,
        reportPath: REPORT_PATH,
        lecturesPath: LECTURES_PATH,
      },
      null,
      2,
    ),
  );
  if (!ac1Pass || !ac2Pass || !ac3Pass || schemaFailures.length > 0 || workedExampleFailures.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
