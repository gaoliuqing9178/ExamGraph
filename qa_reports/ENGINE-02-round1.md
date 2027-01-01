# 验收报告 · ENGINE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-02 |
| feature_title | 闭包比率贪心 + 1-swap 局部改进。含保底预留、软先修折扣、60 分模式下的浅易偏好、今日稳定性加成。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T4**（`feature_list.json` 的 `day: "T4"`；验收执行于 2026-12-11 20:01–20:08） |
| 报告生成时间 | 2026-12-11 20:08 |
| 代码基线 | `H:\ExamGraph` 工作树，HEAD `c89e955` + 待提交变更（`packages/engine/src/{grade,mastery,closure,greedy}.ts`、`packages/engine/src/raw-import.d.ts`、`packages/engine/src/index.ts`、`packages/engine/src/__tests__/{grade,mastery,greedy}.test.ts`、`docs/handoff.md`） |
| 验收方 | qa-engine-09-08-02-round1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 独立生成 200 组随机 DAG（含 93 组 `promote`、107 组 `discount`，192/200 非空排期、28/200 触发 1-swap），独立核验 `S` 对未掌握约束先修闭合（I1），违例实例数 0、违例边数 0（§六 AC1）。 |
| AC2 | PASS | 独立种子另生 200 组随机 DAG（189/200 非空排期，非整数 `p` 放大浮点累加压力）及 `30/7` 浮点累加专项探针，独立重算 `S \ Done` 的 `c_eff` 之和，I2 违例数 0、严格超预算计数 0、`budgetUsed` 与独立重算最大偏差 0（§六 AC2）。 |
| AC3 | PASS | 在含同分并列、软先修折扣、`target=60` 惩罚、保底、强制纳入与 `todayPrev` 的综合图上同参数连续跑 50 次，结果集合大小 = 1 且入参未变；跨进程两次独立运行输出完全一致（§六 AC3）。 |
| AC4 | PASS | 100 组独立随机实例 swap 后收益均 ≥ swap 前（18 组严格提高、82 组持平、0 组降低，I1/I2 违例 0，与独立 `G(S)` 重算偏差 0）；固定叶节点替换例收益从 `8.4` 升至 `22.4`；并列例按 `(a1, b1)` 升序确定打破；补充软边联动 1-swap 探针将收益从 `52.5` 升至 `84`（§六 AC4）。 |
| AC5 | PASS | 零净预算下 `Done=["D1","D2"]` 全保留、超预算强制项 `F` 告警、新排任务为空且不误报保底超 60%；空图（预算 0 / 120）安全返回空；负净预算与 `pPost <= pFloor` 裁决边界均保留 `Done` 且不排新增任务（§六 AC5）。 |

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`SelectionModel.closure(v)` 按节点记忆化未掌握约束先修传递闭包，遇已掌握节点或 `Done` 截断；1-swap 仅换出无已选后继的叶子且排除闭包包含被换出叶子的候选。200 组独立随机图（覆盖 `discount` / `promote`）I1 违例边总数 = 0。
- **AC2**：强制纳入、保底预留、比率贪心与 1-swap 均在入集前校验净预算上界，每次 1-swap 后重算 `used`。200 组独立随机图（含非整数 `p`）及 `30/7` 浮点累加边界探针中，超过 `max(0, budgetRemaining)` 的严格计数与 `1e-9` 容差计数均为 0。
- **AC3**：所有图遍历、候选集、叶子集、受影响软后继集均按节点 id 的 UTF-16 码元升序（`compareId`）排序，无时间/随机/外部状态依赖。同参数连续 50 次调用唯一结果集合大小 = 1，跨进程两次独立运行结果一致。
- **AC4**：1-swap 目标严格按 2026-12-11 裁决 `G(S) = Σ_{u ∈ S \ Done} ΔE(u) · softFactor(u, S)`，仅接受 `delta > 1e-9` 的可行叶节点替换并保护 `Done`/强制/保底节点。100 组随机实例无一例降分（18 组严格提分），固定叶节点例、并列 `(out, in)` 升序例与软先修连带增益例全部精确命中预期。
- **AC5**：零净预算及负净预算下，正耗时闭包均因 `used + cost > budget` 被拒绝，超预算 `forcedInclude` 产生明确告警、`floorUsed > 0` 守卫避免了负预算误报 60% 告警、`Done` 全部保留、空图安全返回；`pPost <= pFloor` 入口直接拒绝并告警，符合 2026-12-11 裁决。

## 四、复现步骤

> 环境：Windows 11 / Windows PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3。以下脚本全文均列于「六、证据附录」，落盘至 `.tmp/qa/` 后可直接复制运行。

```powershell
# 0) 进入工作区并核对基线
cd H:\ExamGraph
git rev-parse --short HEAD              # 期望 c89e955

# 1) 构建 @examgraph/engine（黑盒脚本从公开 dist 导出导入）
pnpm --filter @examgraph/engine build

# 2) 按顺序独立执行 AC1–AC5 黑盒验证脚本及补充探针（脚本全文见 §六）
pnpm exec tsx .tmp/qa/engine02-ac1.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine02-ac2.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine02-ac3.ts; Write-Output "EXIT=$LASTEXITCODE"
$r1 = (pnpm exec tsx .tmp/qa/engine02-ac3.ts | Select-String 'budgetUsed|selected:|added:').Line -join '|'; $r2 = (pnpm exec tsx .tmp/qa/engine02-ac3.ts | Select-String 'budgetUsed|selected:|added:').Line -join '|'; Write-Output "RUN1=$r1"; Write-Output "RUN2=$r2"; Write-Output "CROSS_PROCESS_SAME=$($r1 -eq $r2)"
pnpm exec tsx .tmp/qa/engine02-ac4.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine02-soft-swap-probe.ts; Write-Output "PROBE_EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine02-ac5.ts; Write-Output "EXIT=$LASTEXITCODE"

# 3) 批次全量校验（同基线完整原文见 qa_reports/ENGINE-09-round1.md §七）
pnpm verify; Write-Output "EXIT_CODE=$LASTEXITCODE"
```

**复现稳定性**：每次必现（纯函数算法，AC1/AC2/AC4 均采用固定种子 `202612111` / `202612112` / `202612114` 的独立 `xorshift32` PRNG，全部命令退出码均为 0）。

**最小复现数据**：脚本内自建 `CourseGraph` 并经 `buildEffectiveGraph` 合成 `EffectiveGraph`，无外部文件或服务依赖。

## 五、解决方案

本轮全部 AC 及批次附加检查均为 `PASS`，无需修复代码。

**后续回归复跑清单**（若后续修改 `packages/engine/src/{closure,greedy}.ts` 或整合 `ENGINE-03/04/05`）
- 涉及文件：`packages/engine/src/closure.ts`、`packages/engine/src/greedy.ts`、`packages/engine/src/index.ts`
- 回归风险：改动闭包截断规则、1-swap 叶子/保护集判定、`softFactor` 或预算累加可能破坏 I1/I2/I4/I6 或 `ENGINE-03` 装箱所依赖的 `rank` 与拓扑序；后续 `ENGINE-05` 性质测试将补充 500 组全链路 I1–I7 验证
- 需复跑的 AC：ENGINE-02 AC1–AC5 全量复跑、ENGINE-01 回归、以及 `pnpm verify`

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine02-ac1.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine02-ac1.ts`**

```ts
import { buildEffectiveGraph, selectNodes, type SelectInput } from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, PlanParams } from '@examgraph/schema';

function xorshift32(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function makeCourse(nodes: KnowledgeNode[], edges: KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'qa-ac1',
    name: 'QA-AC1',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

function genInstance(rand: () => number): SelectInput {
  const n = 5 + Math.floor(rand() * 46);
  const ids = Array.from({ length: n }, (_, i) => `v${String(i).padStart(3, '0')}`);
  const topoIds = [...ids];
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [topoIds[i], topoIds[j]] = [topoIds[j] ?? '', topoIds[i] ?? ''];
  }
  const nodes: KnowledgeNode[] = topoIds.map((id) => ({
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty: (1 + Math.floor(rand() * 5)) as 1 | 2 | 3 | 4 | 5,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 15 + Math.floor(rand() * 76),
    weight: {
      value: Math.round(rand() * 1500) / 100,
      confidence: Math.round(rand() * 100) / 100,
      shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  }));
  const density = [0.06, 0.14, 0.28][Math.floor(rand() * 3)] ?? 0.14;
  const edges: KnowledgeEdge[] = [];
  let eid = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (rand() >= density) continue;
      const r = rand();
      const type: KnowledgeEdge['type'] = r < 0.55 ? 'hard' : r < 0.85 ? 'soft' : 'related';
      edges.push({
        id: `e${eid++}`,
        source: topoIds[i] ?? '',
        target: topoIds[j] ?? '',
        type,
        confidence: Math.round((0.25 + rand() * 0.75) * 100) / 100,
        why: 'qa',
        evidence: [],
        origin: rand() < 0.1 ? 'user' : 'llm',
      });
    }
  }
  const softMode: PlanParams['softMode'] = rand() < 0.5 ? 'discount' : 'promote';
  const target = ([60, 80, 90] as const)[Math.floor(rand() * 3)] ?? 80;
  const pPost = target === 60 ? 0.7 : target === 80 ? 0.85 : 0.92;
  const pFloor = 0.15;
  const graph = buildEffectiveGraph(
    makeCourse(nodes, edges),
    { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    { softMode },
  );

  const nodeStates: Record<string, { p: number }> = {};
  for (const id of topoIds) {
    if (rand() < 0.12) continue;
    nodeStates[id] = { p: Math.round(rand() * 100) / 100 };
  }

  const doneSet = new Set<string>(topoIds.filter(() => rand() < 0.05));
  let changed = true;
  while (changed) {
    changed = false;
    for (const e of graph.constraintEdges) {
      if (doneSet.has(e.target) && !doneSet.has(e.source)) {
        doneSet.add(e.source);
        changed = true;
      }
    }
  }
  const done = [...doneSet].sort();

  const totalCost = nodes.reduce((acc, node) => {
    if (doneSet.has(node.id)) return acc;
    const p = nodeStates[node.id]?.p ?? pFloor;
    const ratio = Math.min(1, Math.max(0, (pPost - p) / (pPost - pFloor)));
    return acc + node.minutes * ratio;
  }, 0);
  const budgetRemaining = rand() < 0.05 ? 0 : Math.round(totalCost * (0.15 + rand() * 0.75));

  return {
    graph,
    nodeStates,
    done,
    params: {
      target,
      pPost,
      pFloor,
      margin: target === 60 ? 5 : 0,
      softMode,
      softDiscount: 0.15,
      stabilityBoost: 1.15,
      swapRounds: 50,
    },
    budgetRemaining,
    forcedInclude: topoIds.filter(() => rand() < 1.5 / n),
    floorNodes: topoIds.filter(() => rand() < 2.5 / n),
    todayPrev: topoIds.filter(() => rand() < 2 / n),
  };
}

const rand = xorshift32(202612111);
let totalEdgeViolations = 0;
let failedInstances = 0;
let nonEmptyAdded = 0;
let swappedInstances = 0;
let promoteCount = 0;

for (let i = 0; i < 200; i += 1) {
  const input = genInstance(rand);
  if (input.params.softMode === 'promote') promoteCount += 1;
  const result = selectNodes(input);
  if (result.added.length > 0) nonEmptyAdded += 1;
  if (result.swaps.length > 0) swappedInstances += 1;

  const selected = new Set(result.selected);
  const doneSet = new Set(input.done);
  let instViol = 0;
  for (const e of input.graph.constraintEdges) {
    const srcP = input.nodeStates[e.source]?.p ?? input.params.pFloor;
    const srcUnmastered = !doneSet.has(e.source) && srcP < input.params.pPost;
    if (selected.has(e.target) && srcUnmastered && !selected.has(e.source)) {
      instViol += 1;
    }
  }
  if (instViol > 0) {
    failedInstances += 1;
    totalEdgeViolations += instViol;
  }
}

console.log(`随机图组数: 200 (其中 promote 模式 ${promoteCount} 组, discount 模式 ${200 - promoteCount} 组)`);
console.log(`有效排入新任务的实例数: ${nonEmptyAdded}/200`);
console.log(`实际触发 1-swap 的实例数: ${swappedInstances}/200`);
console.log(`I1 违例实例数: ${failedInstances}`);
console.log(`I1 违例边总数: ${totalEdgeViolations}`);
console.log(`ENGINE-02 AC1 SUMMARY: ${totalEdgeViolations === 0 ? 'PASS' : 'FAIL'}`);
if (totalEdgeViolations !== 0) process.exit(1);
```

**真实输出**

```text
随机图组数: 200 (其中 promote 模式 93 组, discount 模式 107 组)
有效排入新任务的实例数: 192/200
实际触发 1-swap 的实例数: 28/200
I1 违例实例数: 0
I1 违例边总数: 0
ENGINE-02 AC1 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。200 组随机 DAG 上 I1 违例数为 0。

---

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine02-ac2.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine02-ac2.ts`**

```ts
import { buildEffectiveGraph, selectNodes, type SelectInput } from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, PlanParams } from '@examgraph/schema';

function xorshift32(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function makeCourse(nodes: KnowledgeNode[], edges: KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'qa-ac2',
    name: 'QA-AC2',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

function indepCostOf(input: SelectInput, id: string): number {
  const node = input.graph.nodes.find((n) => n.id === id);
  if (!node) return 0;
  const p = input.nodeStates[id]?.p ?? input.params.pFloor;
  const ratio = Math.min(1, Math.max(0, (input.params.pPost - p) / (input.params.pPost - input.params.pFloor)));
  return node.minutes * ratio;
}

function genInstance(rand: () => number): SelectInput {
  const n = 6 + Math.floor(rand() * 45);
  const ids = Array.from({ length: n }, (_, i) => `k${String(i).padStart(3, '0')}`);
  const nodes: KnowledgeNode[] = ids.map((id) => ({
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'calculation',
    difficulty: (1 + Math.floor(rand() * 5)) as 1 | 2 | 3 | 4 | 5,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 15 + Math.floor(rand() * 76),
    weight: {
      value: Math.round(rand() * 2000) / 100,
      confidence: 0.8,
      shares: { scope: 0, exam: 0, homework: 0, outline: 1 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  }));
  const density = [0.05, 0.15, 0.25][Math.floor(rand() * 3)] ?? 0.15;
  const edges: KnowledgeEdge[] = [];
  let eid = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (rand() >= density) continue;
      const r = rand();
      const type: KnowledgeEdge['type'] = r < 0.6 ? 'hard' : r < 0.9 ? 'soft' : 'related';
      edges.push({
        id: `e${eid++}`,
        source: ids[i] ?? '',
        target: ids[j] ?? '',
        type,
        confidence: 0.4 + rand() * 0.6,
        why: 'qa',
        evidence: [],
        origin: 'llm',
      });
    }
  }
  const softMode: PlanParams['softMode'] = rand() < 0.5 ? 'discount' : 'promote';
  const target = ([60, 80, 90] as const)[Math.floor(rand() * 3)] ?? 80;
  const pPost = target === 60 ? 0.7 : target === 80 ? 0.85 : 0.92;
  const pFloor = 0.15;
  const graph = buildEffectiveGraph(
    makeCourse(nodes, edges),
    { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    { softMode },
  );
  const nodeStates: Record<string, { p: number }> = {};
  for (const id of ids) {
    if (rand() < 0.1) continue;
    nodeStates[id] = { p: rand() * 0.98 };
  }
  const doneSet = new Set<string>(ids.filter(() => rand() < 0.04));
  let changed = true;
  while (changed) {
    changed = false;
    for (const e of graph.constraintEdges) {
      if (doneSet.has(e.target) && !doneSet.has(e.source)) {
        doneSet.add(e.source);
        changed = true;
      }
    }
  }
  const done = [...doneSet].sort();
  const base: SelectInput = {
    graph,
    nodeStates,
    done,
    params: {
      target,
      pPost,
      pFloor,
      margin: target === 60 ? 5 : 0,
      softMode,
      softDiscount: 0.15,
      stabilityBoost: 1.15,
      swapRounds: 50,
    },
    budgetRemaining: 0,
    forcedInclude: ids.filter(() => rand() < 1.5 / n),
    floorNodes: ids.filter(() => rand() < 3 / n),
    todayPrev: ids.filter(() => rand() < 2 / n),
  };
  const total = ids.reduce((s, id) => (doneSet.has(id) ? s : s + indepCostOf(base, id)), 0);
  const budgetRemaining = rand() < 0.06 ? 0 : total * (0.1 + rand() * 0.8);
  return { ...base, budgetRemaining };
}

const rand = xorshift32(202612112);
let violationsEps = 0;
let violationsStrict = 0;
let maxOverBudget = 0;
let maxReportedDiff = 0;
let nonEmpty = 0;

for (let i = 0; i < 200; i += 1) {
  const input = genInstance(rand);
  const result = selectNodes(input);
  if (result.added.length > 0) nonEmpty += 1;
  const actual = result.added.reduce((s, id) => s + indepCostOf(input, id), 0);
  const limit = Math.max(0, input.budgetRemaining);
  const over = actual - limit;
  if (over > maxOverBudget) maxOverBudget = over;
  if (over > 1e-9) violationsEps += 1;
  if (over > 0) violationsStrict += 1;
  const diff = Math.abs(actual - result.budgetUsed);
  if (diff > maxReportedDiff) maxReportedDiff = diff;
}

const floatNodes: KnowledgeNode[] = Array.from({ length: 21 }, (_, i) => ({
  id: `f${String(i).padStart(2, '0')}`,
  chapterId: 'ch1',
  title: `f${i}`,
  summary: '',
  nodeType: 'concept',
  difficulty: 2,
  pageSpan: { docId: 'd1', from: 1, to: 1 },
  minutes: 10,
  weight: { value: 10 + i * 0.1, confidence: 0.8, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
  evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
  terms: [],
}));
const floatInput: SelectInput = {
  graph: buildEffectiveGraph(
    makeCourse(floatNodes, []),
    { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    { softMode: 'discount' },
  ),
  nodeStates: Object.fromEntries(floatNodes.map((n) => [n.id, { p: 0.55 }])),
  done: [],
  params: {
    target: 80,
    pPost: 0.85,
    pFloor: 0.15,
    margin: 0,
    softMode: 'discount',
    softDiscount: 0.15,
    stabilityBoost: 1.15,
    swapRounds: 50,
  },
  budgetRemaining: 30,
};
const floatRes = selectNodes(floatInput);
const floatActual = floatRes.added.reduce((s, id) => s + indepCostOf(floatInput, id), 0);

console.log(`随机图组数: 200 (非空排期 ${nonEmpty}/200)`);
console.log(`I2 违例数 (> budget + 1e-9): ${violationsEps}`);
console.log(`严格超预算计数 (> budget, 含 1e-15 级浮点误差): ${violationsStrict}, 最大超出=${maxOverBudget}`);
console.log(`budgetUsed 与独立重算最大差值: ${maxReportedDiff}`);
console.log(`浮点累加探针 (budget=30, 单节点 30/7): selectedCount=${floatRes.added.length} actualCost=${floatActual} reported=${floatRes.budgetUsed} withinEps=${floatActual <= 30 + 1e-9}`);
console.log(`ENGINE-02 AC2 SUMMARY: ${violationsEps === 0 && floatActual <= 30 + 1e-9 ? 'PASS' : 'FAIL'}`);
if (violationsEps !== 0 || floatActual > 30 + 1e-9) process.exit(1);
```

**真实输出**

```text
随机图组数: 200 (非空排期 189/200)
I2 违例数 (> budget + 1e-9): 0
严格超预算计数 (> budget, 含 1e-15 级浮点误差): 0, 最大超出=0
budgetUsed 与独立重算最大差值: 0
浮点累加探针 (budget=30, 单节点 30/7): selectedCount=7 actualCost=29.999999999999993 reported=29.999999999999993 withinEps=true
ENGINE-02 AC2 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。独立 200 组随机图及浮点累加探针上 I2 违例数为 0。

---

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine02-ac3.ts; Write-Output "EXIT=$LASTEXITCODE"
$r1 = (pnpm exec tsx .tmp/qa/engine02-ac3.ts | Select-String 'budgetUsed|selected:|added:').Line -join '|'; $r2 = (pnpm exec tsx .tmp/qa/engine02-ac3.ts | Select-String 'budgetUsed|selected:|added:').Line -join '|'; Write-Output "RUN1=$r1"; Write-Output "RUN2=$r2"; Write-Output "CROSS_PROCESS_SAME=$($r1 -eq $r2)"
```

**脚本全文 `.tmp/qa/engine02-ac3.ts`**

```ts
import { buildEffectiveGraph, selectNodes, type SelectInput } from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode } from '@examgraph/schema';

function makeNode(id: string, minutes: number, weight: number, difficulty: 1 | 2 | 3 | 4 | 5 = 3): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes,
    weight: { value: weight, confidence: 0.8, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function makeEdge(source: string, target: string, type: KnowledgeEdge['type'] = 'hard'): KnowledgeEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    type,
    confidence: 0.9,
    why: 'qa',
    evidence: [],
    origin: 'llm',
  };
}

const course: CourseGraph = {
  schemaVersion: 2,
  courseId: 'qa-ac3',
  name: 'QA-AC3',
  license: 'MIT',
  docs: [],
  chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
  nodes: [
    makeNode('done0', 20, 15, 1),
    makeNode('pre1', 20, 5, 2),
    makeNode('forced1', 20, 4, 2),
    makeNode('floor1', 15, 6, 1),
    makeNode('tie_b', 20, 10, 2),
    makeNode('tie_a', 20, 10, 2),
    makeNode('soft_s', 30, 6, 2),
    makeNode('soft_t', 25, 18, 3),
    makeNode('big_x', 60, 35, 4),
    makeNode('big_y', 60, 35, 4),
  ],
  edges: [
    makeEdge('pre1', 'forced1', 'hard'),
    makeEdge('soft_s', 'soft_t', 'soft'),
  ],
  exams: [],
  scope: [],
  homework: [],
  signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
};

const graph = buildEffectiveGraph(
  course,
  { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  { softMode: 'discount' },
);

const input: SelectInput = {
  graph,
  nodeStates: { done0: { p: 0.9 }, pre1: { p: 0.2 }, soft_t: { p: 0.25 } },
  done: ['done0'],
  params: {
    target: 60,
    pPost: 0.7,
    pFloor: 0.15,
    margin: 5,
    softMode: 'discount',
    softDiscount: 0.15,
    stabilityBoost: 1.15,
    swapRounds: 50,
  },
  budgetRemaining: 135,
  forcedInclude: ['forced1'],
  floorNodes: ['floor1'],
  todayPrev: ['tie_b'],
};

const snapInput = JSON.stringify(input);
const results = new Set<string>();
for (let i = 0; i < 50; i += 1) {
  results.add(JSON.stringify(selectNodes(input)));
}
const inputUnchanged = JSON.stringify(input) === snapInput;
const sample = JSON.parse([...results][0] ?? '{}');

console.log('同参数调用次数: 50');
console.log('唯一结果集合大小:', results.size);
console.log('入参未被修改:', inputUnchanged);
console.log('selected:', JSON.stringify(sample.selected));
console.log('added:', JSON.stringify(sample.added));
console.log('swaps:', JSON.stringify(sample.swaps));
console.log('budgetUsed:', sample.budgetUsed, 'gainBeforeSwap:', sample.gainBeforeSwap, 'gainAfterSwap:', sample.gainAfterSwap);

const ok = results.size === 1 && inputUnchanged;
console.log(`ENGINE-02 AC3 SUMMARY: ${ok ? 'PASS' : 'FAIL'}`);
if (!ok) process.exit(1);
```

**真实输出**

```text
同参数调用次数: 50
唯一结果集合大小: 1
入参未被修改: true
selected: ["done0","floor1","forced1","pre1","soft_t","tie_a","tie_b"]
added: ["pre1","forced1","floor1","tie_b","soft_t","tie_a"]
swaps: []
budgetUsed: 113.63636363636364 gainBeforeSwap: 25.884999999999998 gainAfterSwap: 25.884999999999998
ENGINE-02 AC3 SUMMARY: PASS
EXIT=0
```

跨进程一致性核对输出：

```text
RUN1=selected: ["done0","floor1","forced1","pre1","soft_t","tie_a","tie_b"]|added: ["pre1","forced1","floor1","tie_b","soft_t","tie_a"]|budgetUsed: 113.63636363636364 gainBeforeSwap: 25.884999999999998 gainAfterSwap: 25.884999999999998
RUN2=selected: ["done0","floor1","forced1","pre1","soft_t","tie_a","tie_b"]|added: ["pre1","forced1","floor1","tie_b","soft_t","tie_a"]|budgetUsed: 113.63636363636364 gainBeforeSwap: 25.884999999999998 gainAfterSwap: 25.884999999999998
CROSS_PROCESS_SAME=True
```

**判定**：PASS。同参数 50 次调用及跨进程复跑结果完全唯一（结果集合大小 = 1），满足 I4。

---

### AC4

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine02-ac4.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine02-soft-swap-probe.ts; Write-Output "PROBE_EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine02-ac4.ts`**

```ts
import { buildEffectiveGraph, selectNodes, selectionGain, type SelectInput } from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, PlanParams } from '@examgraph/schema';

function xorshift32(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

function makeNode(id: string, minutes: number, weight: number, difficulty: 1 | 2 | 3 | 4 | 5 = 3): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes,
    weight: { value: weight, confidence: 0.85, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function makeEdge(source: string, target: string, type: KnowledgeEdge['type'] = 'hard', confidence = 0.9): KnowledgeEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    type,
    confidence,
    why: 'qa',
    evidence: [],
    origin: 'llm',
  };
}

function makeCourse(nodes: KnowledgeNode[], edges: KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'qa-ac4',
    name: 'QA-AC4',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

function indepGain(input: SelectInput, selectedArr: readonly string[]): number {
  const S = new Set(selectedArr);
  const done = new Set(input.done);
  const pOf = (id: string) => input.nodeStates[id]?.p ?? input.params.pFloor;
  const unmastered = (id: string) => !done.has(id) && pOf(id) < input.params.pPost;

  let total = 0;
  for (const node of input.graph.nodes) {
    if (!S.has(node.id) || !unmastered(node.id)) continue;
    const dE = node.weight.value * Math.max(0, input.params.pPost - pOf(node.id));
    let factor = 1;
    if (input.params.softMode === 'discount') {
      const hasMissingSoft = input.graph.edges.some(
        (e) =>
          e.target === node.id &&
          e.type === 'soft' &&
          !e.constraint &&
          (e.confidence >= 0.5 || e.confirmed) &&
          unmastered(e.source) &&
          !S.has(e.source),
      );
      if (hasMissingSoft) factor = 1 - input.params.softDiscount;
    }
    total += dE * factor;
  }
  return total;
}

function indepCost(input: SelectInput, added: readonly string[]): number {
  let total = 0;
  for (const id of added) {
    const node = input.graph.nodes.find((n) => n.id === id);
    if (!node) continue;
    const p = input.nodeStates[id]?.p ?? input.params.pFloor;
    const r = Math.min(1, Math.max(0, (input.params.pPost - p) / (input.params.pPost - input.params.pFloor)));
    total += node.minutes * r;
  }
  return total;
}

function indepI1Violations(input: SelectInput, selectedArr: readonly string[]): number {
  const S = new Set(selectedArr);
  const done = new Set(input.done);
  let v = 0;
  for (const e of input.graph.constraintEdges) {
    const srcP = input.nodeStates[e.source]?.p ?? input.params.pFloor;
    if (S.has(e.target) && !done.has(e.source) && srcP < input.params.pPost && !S.has(e.source)) v += 1;
  }
  return v;
}

console.log('== 1. 100 组随机实例 swap 前后收益对比 ==');
const rand = xorshift32(202612114);
let worseCount = 0;
let improvedCount = 0;
let equalCount = 0;
let constraintBroken = 0;
let gainMismatch = 0;

for (let idx = 0; idx < 100; idx += 1) {
  const n = 6 + Math.floor(rand() * 25);
  const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(2, '0')}`);
  const nodes = ids.map((id) =>
    makeNode(id, 15 + Math.floor(rand() * 76), Math.round((1 + rand() * 25) * 100) / 100, (1 + Math.floor(rand() * 5)) as 1 | 2 | 3 | 4 | 5),
  );
  const edges: KnowledgeEdge[] = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (rand() >= 0.14) continue;
      const r = rand();
      edges.push(makeEdge(ids[i] ?? '', ids[j] ?? '', r < 0.5 ? 'hard' : r < 0.85 ? 'soft' : 'related', 0.35 + rand() * 0.65));
    }
  }
  const softMode: PlanParams['softMode'] = rand() < 0.6 ? 'discount' : 'promote';
  const graph = buildEffectiveGraph(
    makeCourse(nodes, edges),
    { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    { softMode },
  );
  const nodeStates: Record<string, { p: number }> = {};
  for (const id of ids) nodeStates[id] = { p: Math.round(rand() * 75) / 100 };
  const budgetRemaining = 40 + Math.floor(rand() * 220);

  const input: SelectInput = {
    graph,
    nodeStates,
    done: [],
    params: {
      target: 80,
      pPost: 0.85,
      pFloor: 0.15,
      margin: 0,
      softMode,
      softDiscount: 0.15,
      stabilityBoost: 1.15,
      swapRounds: 50,
    },
    budgetRemaining,
  };

  const before = selectNodes({ ...input, params: { ...input.params, swapRounds: 0 } });
  const after = selectNodes(input);
  const gBefore = indepGain(input, before.selected);
  const gAfter = indepGain(input, after.selected);
  const apiBefore = selectionGain(input, before.selected);
  const apiAfter = selectionGain(input, after.selected);

  if (Math.abs(gBefore - apiBefore) > 1e-9 || Math.abs(gAfter - apiAfter) > 1e-9) gainMismatch += 1;
  if (gAfter < gBefore - 1e-9) worseCount += 1;
  else if (gAfter > gBefore + 1e-9) improvedCount += 1;
  else equalCount += 1;

  if (indepI1Violations(input, after.selected) > 0 || indepCost(input, after.added) > budgetRemaining + 1e-9) {
    constraintBroken += 1;
  }
}

console.log(`随机 100 组: improved=${improvedCount}, equal=${equalCount}, worse=${worseCount}, constraintBroken=${constraintBroken}, gainMismatch=${gainMismatch}`);

console.log('== 2. 固定图例 A：叶节点替换严格提高收益，且保持 I1 / I2 ==');
const gA = buildEffectiveGraph(
  makeCourse(
    [makeNode('A', 25, 12), makeNode('B', 85, 32), makeNode('M', 20, 5)],
    [makeEdge('M', 'B', 'hard')],
  ),
  { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  { softMode: 'discount' },
);
const inA: SelectInput = {
  graph: gA,
  nodeStates: { A: { p: 0.15 }, B: { p: 0.15 }, M: { p: 0.9 } },
  done: [],
  params: {
    target: 80,
    pPost: 0.85,
    pFloor: 0.15,
    margin: 0,
    softMode: 'discount',
    softDiscount: 0.15,
    stabilityBoost: 1.15,
    swapRounds: 50,
  },
  budgetRemaining: 100,
};
const resABefore = selectNodes({ ...inA, params: { ...inA.params, swapRounds: 0 } });
const resAAfter = selectNodes(inA);
const aOk =
  JSON.stringify(resABefore.added) === JSON.stringify(['A']) &&
  JSON.stringify(resAAfter.added) === JSON.stringify(['B']) &&
  resAAfter.gainAfterSwap > resAAfter.gainBeforeSwap + 1e-9 &&
  indepI1Violations(inA, resAAfter.selected) === 0 &&
  indepCost(inA, resAAfter.added) <= 100 + 1e-9;
console.log(
  `固定例 A: before=${JSON.stringify(resABefore.added)}(gain=${resABefore.gainAfterSwap.toFixed(4)}) -> after=${JSON.stringify(resAAfter.added)}(gain=${resAAfter.gainAfterSwap.toFixed(4)}) swaps=${JSON.stringify(resAAfter.swaps)} cost=${indepCost(inA, resAAfter.added)} I1viol=${indepI1Violations(inA, resAAfter.selected)} ok=${aOk}`,
);

console.log('== 3. 固定图例 B：并列改进按 (out, in) 升序确定性打破 ==');
const gB = buildEffectiveGraph(
  makeCourse(
    [makeNode('a2', 20, 10), makeNode('a1', 20, 10), makeNode('b2', 90, 30), makeNode('b1', 90, 30)],
    [],
  ),
  { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  { softMode: 'discount' },
);
const inB2: SelectInput = {
  graph: gB,
  nodeStates: {},
  done: [],
  params: {
    target: 80,
    pPost: 0.85,
    pFloor: 0.15,
    margin: 0,
    softMode: 'discount',
    softDiscount: 0.15,
    stabilityBoost: 1.15,
    swapRounds: 50,
  },
  budgetRemaining: 110,
};
const resB = selectNodes(inB2);
const bOk = resB.swaps.length === 1 && resB.swaps[0]?.out === 'a1' && resB.swaps[0]?.in === 'b1';
console.log(`并列例 B: swaps=${JSON.stringify(resB.swaps)} added=${JSON.stringify(resB.added)} ok=${bOk}`);

const allOk = worseCount === 0 && constraintBroken === 0 && gainMismatch === 0 && aOk && bOk;
console.log(`ENGINE-02 AC4 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**脚本全文 `.tmp/qa/engine02-soft-swap-probe.ts`（补充：软先修连带增益 1-swap 探针）**

```ts
import { buildEffectiveGraph, selectNodes, selectionGain, type SelectInput } from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode } from '@examgraph/schema';

function makeNode(id: string, minutes: number, weight: number): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes,
    weight: { value: weight, confidence: 0.9, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}
function makeEdge(source: string, target: string, type: KnowledgeEdge['type']): KnowledgeEdge {
  return { id: `${source}->${target}`, source, target, type, confidence: 0.9, why: 'qa', evidence: [], origin: 'llm' };
}
function makeCourse(nodes: KnowledgeNode[], edges: KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'qa-probe',
    name: 'QA-PROBE',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

const g1 = buildEffectiveGraph(
  makeCourse([makeNode('T', 10, 100), makeNode('L', 20, 20), makeNode('V', 20, 25)], [makeEdge('L', 'T', 'soft')]),
  { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  { softMode: 'discount' },
);
const in1: SelectInput = {
  graph: g1,
  nodeStates: {},
  done: [],
  params: {
    target: 80,
    pPost: 0.85,
    pFloor: 0.15,
    margin: 0,
    softMode: 'discount',
    softDiscount: 0.5,
    stabilityBoost: 1.15,
    swapRounds: 50,
  },
  budgetRemaining: 30,
};
const r1Before = selectNodes({ ...in1, params: { ...in1.params, swapRounds: 0 } });
const r1After = selectNodes(in1);
console.log('软边联动 1-swap 探针:');
console.log('  before:', JSON.stringify(r1Before.added), 'gain=', selectionGain(in1, r1Before.selected));
console.log('  after :', JSON.stringify(r1After.added), 'gain=', selectionGain(in1, r1After.selected), 'swaps=', JSON.stringify(r1After.swaps));
const ok =
  JSON.stringify(r1Before.added) === JSON.stringify(['T', 'V']) &&
  JSON.stringify(r1After.added) === JSON.stringify(['T', 'L']) &&
  Math.abs(r1After.gainBeforeSwap - 52.5) < 1e-9 &&
  Math.abs(r1After.gainAfterSwap - 84) < 1e-9;
console.log('PROBE RESULT:', ok ? 'PASS' : 'FAIL');
if (!ok) process.exit(1);
```

**真实输出**

```text
== 1. 100 组随机实例 swap 前后收益对比 ==
随机 100 组: improved=18, equal=82, worse=0, constraintBroken=0, gainMismatch=0
== 2. 固定图例 A：叶节点替换严格提高收益，且保持 I1 / I2 ==
固定例 A: before=["A"](gain=8.4000) -> after=["B"](gain=22.4000) swaps=[{"out":"A","in":"B","delta":14}] cost=85 I1viol=0 ok=true
== 3. 固定图例 B：并列改进按 (out, in) 升序确定性打破 ==
并列例 B: swaps=[{"out":"a1","in":"b1","delta":14}] added=["a2","b1"] ok=true
ENGINE-02 AC4 SUMMARY: PASS
EXIT=0
```

软边联动 1-swap 补充探针输出：

```text
软边联动 1-swap 探针:
  before: ["T","V"] gain= 52.5
  after : ["T","L"] gain= 84 swaps= [{"out":"V","in":"L","delta":31.5}]
PROBE RESULT: PASS
PROBE_EXIT=0
```

**判定**：PASS。100 组随机实例收益全部 `after ≥ before` 且无约束破坏；固定叶节点替换例与软边联动例均严格提分并维持 I1/I2；并列严格按 `(out, in)` 升序确定打破。

---

### AC5

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine02-ac5.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine02-ac5.ts`**

```ts
import { buildEffectiveGraph, selectNodes, type SelectInput } from '@examgraph/engine';
import type { CourseGraph, KnowledgeEdge, KnowledgeNode } from '@examgraph/schema';

function makeNode(id: string, minutes: number, weight: number): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes,
    weight: { value: weight, confidence: 0.9, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function makeEdge(source: string, target: string): KnowledgeEdge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    type: 'hard',
    confidence: 0.95,
    why: 'qa',
    evidence: [],
    origin: 'llm',
  };
}

function makeCourse(nodes: KnowledgeNode[], edges: KnowledgeEdge[]): CourseGraph {
  return {
    schemaVersion: 2,
    courseId: 'qa-ac5',
    name: 'QA-AC5',
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes,
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

const baseParams: SelectInput['params'] = {
  target: 80,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount',
  softDiscount: 0.15,
  stabilityBoost: 1.15,
  swapRounds: 50,
};

let allOk = true;
const check = (label: string, ok: boolean, detail: string) => {
  if (!ok) allOk = false;
  console.log(`${label}: ${detail} ok=${ok}`);
};

console.log('== 1. 零净预算 + Done 非空 + 强制项闭包需正耗时 + 保底节点 ==');
const g1 = buildEffectiveGraph(
  makeCourse(
    [makeNode('D1', 30, 15), makeNode('D2', 20, 10), makeNode('P', 25, 10), makeNode('F', 30, 20), makeNode('L', 15, 25)],
    [makeEdge('P', 'F')],
  ),
  { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  { softMode: 'discount' },
);
const r1 = selectNodes({
  graph: g1,
  nodeStates: { D1: { p: 0.9 }, D2: { p: 0.88 }, P: { p: 0.2 }, F: { p: 0.2 }, L: { p: 0.15 } },
  done: ['D2', 'D1'],
  params: baseParams,
  budgetRemaining: 0,
  forcedInclude: ['F'],
  floorNodes: ['L'],
});
check('selected 保留全部 Done', JSON.stringify(r1.selected) === JSON.stringify(['D1', 'D2']), `selected=${JSON.stringify(r1.selected)}`);
check('added 为空', r1.added.length === 0, `added=${JSON.stringify(r1.added)}`);
check('budgetUsed === 0', r1.budgetUsed === 0, `budgetUsed=${r1.budgetUsed}`);
check('超预算强制项 F 有明确告警', r1.warnings.some((w) => w.includes('F') && w.includes('超出剩余预算')), `warnings=${JSON.stringify(r1.warnings)}`);
check('不误报保底超 60%', !r1.warnings.some((w) => w.includes('60%')), `warnings=${JSON.stringify(r1.warnings)}`);

console.log('== 2. 空图（零预算与正预算） ==');
const gEmpty = buildEffectiveGraph(
  makeCourse([], []),
  { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
  { softMode: 'discount' },
);
const rEmpty0 = selectNodes({ graph: gEmpty, nodeStates: {}, done: [], params: baseParams, budgetRemaining: 0 });
const rEmpty120 = selectNodes({ graph: gEmpty, nodeStates: {}, done: [], params: baseParams, budgetRemaining: 120 });
check('空图 budget=0 安全返回空结果', rEmpty0.selected.length === 0 && rEmpty0.added.length === 0 && rEmpty0.warnings.length === 0, JSON.stringify(rEmpty0));
check('空图 budget=120 安全返回空结果', rEmpty120.selected.length === 0 && rEmpty120.added.length === 0 && rEmpty120.warnings.length === 0, JSON.stringify(rEmpty120));

console.log('== 3. 负净预算（锁定时长超出当日预算） ==');
const rNeg = selectNodes({
  graph: g1,
  nodeStates: { D1: { p: 0.9 }, P: { p: 0.2 }, F: { p: 0.2 }, L: { p: 0.15 } },
  done: ['D1'],
  params: baseParams,
  budgetRemaining: -15,
  forcedInclude: ['F'],
  floorNodes: ['L'],
});
check('负净预算保留 Done、不排新增、强制项告警、不误报 60%', JSON.stringify(rNeg.selected) === JSON.stringify(['D1']) && rNeg.added.length === 0 && rNeg.warnings.length === 1 && rNeg.warnings[0]?.includes('F') === true, JSON.stringify({ selected: rNeg.selected, added: rNeg.added, warnings: rNeg.warnings }));

console.log('== 4. 参数边界 pPost <= pFloor（2026-12-11 裁决） ==');
const rEq = selectNodes({
  graph: g1,
  nodeStates: {},
  done: ['D1'],
  params: { ...baseParams, pPost: 0.15, pFloor: 0.15 },
  budgetRemaining: 100,
  forcedInclude: ['F'],
});
const rLt = selectNodes({
  graph: g1,
  nodeStates: {},
  done: ['D1'],
  params: { ...baseParams, pPost: 0.1, pFloor: 0.15 },
  budgetRemaining: 100,
});
check('pPost === pFloor 拒绝排新任务、保留 Done 并告警', JSON.stringify(rEq.selected) === JSON.stringify(['D1']) && rEq.added.length === 0 && rEq.warnings.some((w) => w.includes('pPost')), JSON.stringify({ selected: rEq.selected, added: rEq.added, warnings: rEq.warnings }));
check('pPost < pFloor 拒绝排新任务、保留 Done 并告警', JSON.stringify(rLt.selected) === JSON.stringify(['D1']) && rLt.added.length === 0 && rLt.warnings.some((w) => w.includes('pPost')), JSON.stringify({ selected: rLt.selected, added: rLt.added, warnings: rLt.warnings }));

console.log(`ENGINE-02 AC5 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
== 1. 零净预算 + Done 非空 + 强制项闭包需正耗时 + 保底节点 ==
selected 保留全部 Done: selected=["D1","D2"] ok=true
added 为空: added=[] ok=true
budgetUsed === 0: budgetUsed=0 ok=true
超预算强制项 F 有明确告警: warnings=["强制纳入节点 F 的前置闭包超出剩余预算，已跳过"] ok=true
不误报保底超 60%: warnings=["强制纳入节点 F 的前置闭包超出剩余预算，已跳过"] ok=true
== 2. 空图（零预算与正预算） ==
空图 budget=0 安全返回空结果: {"selected":[],"added":[],"rank":{},"picks":[],"floor":[],"budgetUsed":0,"gainBeforeSwap":0,"gainAfterSwap":0,"swaps":[],"warnings":[]} ok=true
空图 budget=120 安全返回空结果: {"selected":[],"added":[],"rank":{},"picks":[],"floor":[],"budgetUsed":0,"gainBeforeSwap":0,"gainAfterSwap":0,"swaps":[],"warnings":[]} ok=true
== 3. 负净预算（锁定时长超出当日预算） ==
负净预算保留 Done、不排新增、强制项告警、不误报 60%: {"selected":["D1"],"added":[],"warnings":["强制纳入节点 F 的前置闭包超出剩余预算，已跳过"]} ok=true
== 4. 参数边界 pPost <= pFloor（2026-12-11 裁决） ==
pPost === pFloor 拒绝排新任务、保留 Done 并告警: {"selected":["D1"],"added":[],"warnings":["参数无效：pPost（0.15）必须大于 pFloor（0.15），未排新增任务"]} ok=true
pPost < pFloor 拒绝排新任务、保留 Done 并告警: {"selected":["D1"],"added":[],"warnings":["参数无效：pPost（0.1）必须大于 pFloor（0.15），未排新增任务"]} ok=true
ENGINE-02 AC5 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。零净预算、负净预算、空图及 `pPost <= pFloor` 边界全部符合规格与 2026-12-11 裁决。

---

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 共同基线（HEAD `c89e955` + 本批待提交变更）完整输出与退出码 `0` 归档于 `qa_reports/ENGINE-09-round1.md` §七（`packages/engine` 6 文件 119 tests 全过、`check:boundaries` 14 文件 0 违规、`check:strict` 正反例全过）。 |
| 本 feature 的公开契约 | PASS | `packages/engine/src/closure.ts` 与 `packages/engine/src/greedy.ts` 交付对应 `artifacts`；`packages/engine/src/index.ts` 导出 `SelectionModel`、`selectNodes`、`selectionGain` 及 5 个接口/类型；`packages/schema` 无改动，32 份 JSON Schema 零漂移（见 `ENGINE-09-round1.md` §七）。 |
| 无密钥入库 & 纯函数核查 | PASS | 共同基线 10 个文件密钥扫描 `SECRET_HITS=0`（原文见 `ENGINE-09-round1.md` §七）；`closure.ts` 与 `greedy.ts` 非纯/IO API 扫描 `IMPURE_HITS=0`。 |

## 八、规格疑问（可选）

无阻塞性规格冲突。附 1 条接口使用约定备忘：
- `SelectInput.graph` 接收由 `ENGINE-01` 的 `buildEffectiveGraph` 预构建的 `EffectiveGraph`，其中 `constraintEdges` 已按 `options.softMode` 筛选；调用方（如后续 `ENGINE-03/04` 编排入口）需保证 `buildEffectiveGraph(..., { softMode })` 与 `SelectInput.params.softMode` 保持一致，避免跨模式混用。

## 九、结论摘要（不超过 5 行）

`ENGINE-02`（round 1）总判定 **`PASS`**。AC1–AC5 经独立黑盒脚本（导入 `@examgraph/engine` dist 公开导出）全部通过：随机 200 组 I1 违例 0、独立随机 200 组与浮点累加探针 I2 违例 0、同参数 50 次及跨进程确定性唯一、100 组随机与固定叶节点/并列/软边联动 1-swap 全部达标、零/负净预算与空图及 `pPost<=pFloor` 边界正确。共同基线 `pnpm verify` 全绿，无阻塞，可随本批归档提交。
