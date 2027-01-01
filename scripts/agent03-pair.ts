/**
 * AGENT-03 AC2 节点配对评估（2026-12-15 负责人裁决）：
 * 同 docId 且 pageSpan 有交叠的预测/金标节点，按「标题归一化词元 Jaccard × 0.5 +
 * 页幅重叠度 × 0.5」降序贪心一对一配对，平局依次按 Jaccard、重叠度、pred id、gold id 稳定排序。
 *
 * 配对结果生成一份仅用于现有 `pnpm eval:f1` 的 predicted 文件：已配对节点改用金标 id；
 * 未配对节点用独立 id 且标题加评估前缀，防止 eval 的精确标题匹配产生规则外命中。
 * 映射、未配对列表与直接统计写入 .tmp/workflow/agent03/node-pairing.json。
 *
 * 用法：pnpm agent03:pair [--gold <graph.json>] [--predicted <graph.json>]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEFAULT_GOLD = join(REPO_ROOT, 'data', 'presets', 'tcpip-routing-2026', 'graph.json');
const DEFAULT_PREDICTED = join(REPO_ROOT, '.tmp', 'workflow', 'agent03', 'predicted-graph.json');
const OUTPUT_DIR = join(REPO_ROOT, '.tmp', 'workflow', 'agent03');

export interface PageSpanLike {
  docId: string;
  from: number;
  to: number;
}

export interface PairNode {
  id: string;
  title: string;
  pageSpan: PageSpanLike;
}

export interface NodePair {
  predictedId: string;
  predictedTitle: string;
  predictedPageSpan: PageSpanLike;
  goldId: string;
  goldTitle: string;
  goldPageSpan: PageSpanLike;
  titleJaccard: number;
  overlapRatio: number;
  score: number;
}

export interface PairingResult {
  pairs: NodePair[];
  unmatchedPredicted: PairNode[];
  unmatchedGold: PairNode[];
  metrics: { tp: number; fp: number; fn: number; precision: number; recall: number; f1: number };
}

export function normalizeTitle(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function titleTokens(value: string): Set<string> {
  return new Set(
    normalizeTitle(value)
      .split(' ')
      .filter((token) => token.length > 1),
  );
}

export function titleJaccard(a: string, b: string): number {
  const left = titleTokens(a);
  const right = titleTokens(b);
  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) intersection += 1;
  }
  const union = left.size + right.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function spanOverlapRatio(a: PageSpanLike, b: PageSpanLike): number {
  if (a.docId !== b.docId) return 0;
  const start = Math.max(a.from, b.from);
  const end = Math.min(a.to, b.to);
  if (end < start) return 0;
  const intersection = end - start + 1;
  const shorter = Math.min(a.to - a.from + 1, b.to - b.from + 1);
  return shorter <= 0 ? 0 : intersection / shorter;
}

interface Candidate {
  predicted: PairNode;
  gold: PairNode;
  titleJaccard: number;
  overlapRatio: number;
  score: number;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function pairNodes(predictedNodes: PairNode[], goldNodes: PairNode[]): PairingResult {
  const candidates: Candidate[] = [];
  for (const predicted of predictedNodes) {
    for (const gold of goldNodes) {
      const overlapRatio = spanOverlapRatio(predicted.pageSpan, gold.pageSpan);
      if (overlapRatio <= 0) continue;
      const jaccard = titleJaccard(predicted.title, gold.title);
      candidates.push({
        predicted,
        gold,
        titleJaccard: jaccard,
        overlapRatio,
        score: overlapRatio * 0.5 + jaccard * 0.5,
      });
    }
  }
  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.titleJaccard - a.titleJaccard ||
      b.overlapRatio - a.overlapRatio ||
      compareStrings(a.predicted.id, b.predicted.id) ||
      compareStrings(a.gold.id, b.gold.id),
  );
  const usedPredicted = new Set<string>();
  const usedGold = new Set<string>();
  const pairs: NodePair[] = [];
  for (const candidate of candidates) {
    if (usedPredicted.has(candidate.predicted.id) || usedGold.has(candidate.gold.id)) continue;
    usedPredicted.add(candidate.predicted.id);
    usedGold.add(candidate.gold.id);
    pairs.push({
      predictedId: candidate.predicted.id,
      predictedTitle: candidate.predicted.title,
      predictedPageSpan: candidate.predicted.pageSpan,
      goldId: candidate.gold.id,
      goldTitle: candidate.gold.title,
      goldPageSpan: candidate.gold.pageSpan,
      titleJaccard: candidate.titleJaccard,
      overlapRatio: candidate.overlapRatio,
      score: candidate.score,
    });
  }
  const tp = pairs.length;
  const fp = predictedNodes.length - tp;
  const fn = goldNodes.length - tp;
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    pairs,
    unmatchedPredicted: predictedNodes.filter((node) => !usedPredicted.has(node.id)),
    unmatchedGold: goldNodes.filter((node) => !usedGold.has(node.id)),
    metrics: { tp, fp, fn, precision, recall, f1 },
  };
}

export function buildEvaluationGraph<T extends { nodes: Array<Record<string, unknown>> }>(
  predictedGraph: T,
  pairing: PairingResult,
): { graph: T; pairedIdsByOriginal: Map<string, string> } {
  const goldIdByPredicted = new Map(pairing.pairs.map((pair) => [pair.predictedId, pair.goldId]));
  const pairedIdsByOriginal = new Map<string, string>();
  let unmatchedIndex = 0;
  const nodes = predictedGraph.nodes.map((node) => {
    const originalId = String(node['id']);
    const goldId = goldIdByPredicted.get(originalId);
    if (goldId !== undefined) {
      pairedIdsByOriginal.set(originalId, goldId);
      return { ...node, id: goldId };
    }
    unmatchedIndex += 1;
    const evaluationId = `pair-unmatched-${unmatchedIndex}`;
    const originalTitle = typeof node['title'] === 'string' ? node['title'] : '';
    pairedIdsByOriginal.set(originalId, evaluationId);
    return { ...node, id: evaluationId, title: `pairunmatched ${unmatchedIndex} ${originalTitle}` };
  });
  return { graph: { ...predictedGraph, nodes }, pairedIdsByOriginal };
}

function loadNodes(path: string): { raw: Record<string, unknown>; nodes: PairNode[] } {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const graph =
    typeof parsed['graph'] === 'object' && parsed['graph'] !== null
      ? (parsed['graph'] as Record<string, unknown>)
      : parsed;
  const rawNodes = Array.isArray(graph['nodes']) ? graph['nodes'] : [];
  const nodes = rawNodes.map((entry) => {
    const node = entry as Record<string, unknown>;
    const span = node['pageSpan'] as Record<string, unknown> | undefined;
    if (span === undefined || typeof span['docId'] !== 'string') {
      throw new Error(`节点 ${String(node['id'])} 缺 pageSpan.docId`);
    }
    return {
      id: String(node['id']),
      title: String(node['title'] ?? ''),
      pageSpan: {
        docId: span['docId'],
        from: Number(span['from']),
        to: Number(span['to']),
      },
    };
  });
  return { raw: graph, nodes };
}

function argValue(name: string, fallback: string): string {
  const index = process.argv.indexOf(name);
  if (index >= 0 && process.argv[index + 1] !== undefined) return resolve(process.argv[index + 1]!);
  return fallback;
}

function main(): void {
  const goldPath = argValue('--gold', DEFAULT_GOLD);
  const predictedPath = argValue('--predicted', DEFAULT_PREDICTED);
  const gold = loadNodes(goldPath);
  const predicted = loadNodes(predictedPath);
  const pairing = pairNodes(predicted.nodes, gold.nodes);
  const evaluation = buildEvaluationGraph(
    predicted.raw as { nodes: Array<Record<string, unknown>> },
    pairing,
  );
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const pairedPath = join(OUTPUT_DIR, 'predicted-paired.json');
  const mappingPath = join(OUTPUT_DIR, 'node-pairing.json');
  writeFileSync(pairedPath, `${JSON.stringify(evaluation.graph, null, 2)}\n`, 'utf8');
  const mapping = {
    rule: {
      candidate: '同 docId 且 pageSpan 有交叠（闭区间）',
      score: '0.5 * 标题归一化词元 Jaccard + 0.5 * 页幅重叠度（交集页数 / 较短页幅页数）',
      assignment: '按 score 降序贪心一对一；平局依次按 Jaccard、重叠度、predictedId、goldId 升序',
      titleTokens: 'NFKC、小写、非字母数字切分、丢弃长度 <= 1 的词元',
      pairedEvaluation: '已配对节点改用 gold id；未配对节点使用 pair-unmatched-<n> 与标题前缀，避免 eval 的标题匹配产生规则外命中',
    },
    goldPath,
    predictedPath,
    metrics: pairing.metrics,
    pairCount: pairing.pairs.length,
    pairs: pairing.pairs,
    unmatchedPredicted: pairing.unmatchedPredicted,
    unmatchedGold: pairing.unmatchedGold,
    pairedPredictedPath: pairedPath,
  };
  writeFileSync(mappingPath, `${JSON.stringify(mapping, null, 2)}\n`, 'utf8');
  console.log(
    JSON.stringify(
      {
        metrics: {
          ...pairing.metrics,
          precision: Number(pairing.metrics.precision.toFixed(4)),
          recall: Number(pairing.metrics.recall.toFixed(4)),
          f1: Number(pairing.metrics.f1.toFixed(4)),
        },
        pairCount: pairing.pairs.length,
        unmatchedPredicted: pairing.unmatchedPredicted.length,
        unmatchedGold: pairing.unmatchedGold.length,
        mappingPath,
        pairedPredictedPath: pairedPath,
        evalCommand: `pnpm eval:f1 --gold ${goldPath} --predicted ${pairedPath}`,
      },
      null,
      2,
    ),
  );
  if (pairing.metrics.f1 < 0.7) process.exitCode = 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
