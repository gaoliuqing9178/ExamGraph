/**
 * ENGINE-11 AC3 真实课程证据：对 TRACK-02 主金标跑 40 次敏感性抽样并记录三态分布与耗时。
 *
 * 用法：pnpm engine11:sensitivity
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { analyzeSensitivity, buildEffectiveGraph } from '../packages/engine/src/index.js';
import { CourseGraphSchema } from '../packages/schema/src/index.js';
import { PLAN_PARAM_DEFAULTS } from '../packages/schema/src/user.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const GOLD_GRAPH_PATH = resolve(REPO_ROOT, 'data/presets/tcpip-routing-2026/graph.json');
export const GOLD_BUDGET_MINUTES = 180;

export function runGoldSensitivity(budgetRemaining = GOLD_BUDGET_MINUTES) {
  const graph = CourseGraphSchema.parse(JSON.parse(readFileSync(GOLD_GRAPH_PATH, 'utf8')));
  const effective = buildEffectiveGraph(
    graph,
    { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    { softMode: PLAN_PARAM_DEFAULTS.softMode },
  );
  const input = {
    graph: effective,
    nodeStates: {},
    done: [],
    params: PLAN_PARAM_DEFAULTS,
    budgetRemaining,
  };
  const started = performance.now();
  const result = analyzeSensitivity(input);
  const elapsedMs = performance.now() - started;
  return { courseId: graph.courseId, expectedNodes: graph.nodes.length, elapsedMs, result };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { courseId, expectedNodes, elapsedMs, result } = runGoldSensitivity();
  const sum =
    result.counts['稳健必学'] + result.counts['边界摇摆'] + result.counts['稳健暂缓'];
  console.log(
    JSON.stringify(
      {
        courseId,
        nodes: result.nodes.length,
        expectedNodes,
        iterations: result.iterations,
        seed: result.seed,
        budgetMinutes: GOLD_BUDGET_MINUTES,
        elapsedMs: Number(elapsedMs.toFixed(3)),
        counts: result.counts,
        sum,
        ok: result.nodes.length === expectedNodes && sum === result.nodes.length,
        nodesSummary: result.nodes.map(
          (entry) => `${entry.nodeId}:${entry.selectedCount}/40:${entry.state}`,
        ),
      },
      null,
      2,
    ),
  );
  if (result.nodes.length !== expectedNodes || sum !== result.nodes.length) process.exitCode = 1;
}
