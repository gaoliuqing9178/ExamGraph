# 验收报告 · AGENT-05

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-05 |
| feature_title | S5 确定性校验与剪环：证据合法性过滤、近重复合并、自环与重边清理、Tarjan SCC 最小代价剪环。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T6** |
| 报告生成时间 | 2026-12-15 14:50 |
| 代码基线 | dev HEAD `934c747721ebfb6dc5bb5826ddb1fa3ab3e0a9b5` + 未提交候选工作区变更（`M docs/handoff.md`、`M packages/agent/src/index.ts`；`?? packages/agent/src/validate/scc.ts`、`?? packages/agent/src/validate/scc.test.ts`、`?? packages/agent/src/stages/s5-validate.ts`、`?? packages/agent/src/stages/s5-validate.test.ts`）；验收期间源码、测试断言与规格未改动 |
| 验收方 | QA-R1-A5（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 独立构造 20 组均含人造环与 related 边的样本（3–7 节点、含额外环/弦边）：剪环后仅以 hard∪soft 做 Kahn，20/20 组 `kahnOrder=n/n`、`remaining=0`、全部节点覆盖、related 原 ID/端点/why 可回查、每组有剪环告警（`AC1_ALL_20_PASS=true`，§六 AC1）。 |
| AC2 | PASS | 4 节点 SCC 中 soft 边 `soft-c-d` 置信度 0.99、三条 hard 边 0.4/0.5/0.6：`cycleCuts` 唯一剪边为 `soft-c-d`（`fromType=soft`），三条 hard 均保留，剪后 `remaining=[]`（§六 AC2）。 |
| AC3 | PASS | 2 次剪环：`inputRelated=2`、`statsBefore=2`、`outputRelated=4`、`statsAfter=4`、`increase=2=cuts`；`e-ca` 原字段完整保留、`why` 追加固定文案 `（因形成循环依赖已自动降级，请人工核对）`，告警含 `e-ca`/`e-db` 与「循环依赖」（§六 AC3）。 |
| AC4 | PASS | 三组独立构造：同章同标题不重叠合并为 1（原因 `SAME_CHAPTER_SIMILAR_TITLE`）；同章不同标题同文档 IoU=0.875 合并为 1（原因 `PAGE_SPAN_IOU`）；两项均不命中保留 2 节点；IoU=0.7 边界不合并。门槛：编辑距离 ≤2、相似度 ≥0.88、IoU 严格 >0.7（§六 AC4）。 |
| AC5 | PASS | 三例独立构造：起始页空但页幅内有支撑块时绑定正确块 `support-3`、`weight.confidence` 0.8→0.64 并告警；整段无依据时 `n-noev` 待补未发布且关联边被丢弃；他文档同页同块 ID 时不借用，`n-otherdoc` 待补且输出不含他文档内容/ID（§六 AC5）。 |

## 三、通过 / 失败原因

全部 AC 达成。

AC1 独立黑盒用 20 组自造样本（每组的输入 hard∪soft 子图先经独立 Kahn 确认含环，`inputCyclicRemaining` 分别为 3–7 个节点），全部样本经 `validateGraph` 后 hard∪soft 子图可被独立 Kahn 完整排序、节点集合与输入完全一致、related 边按原 ID 回查且 `why` 未被改写，每组 `cycleCuts>0` 且告警含循环依赖与降级说明。AC2 在 soft 置信度高于全部 hard 的矛盾场景下仍只剪 soft 边，满足「soft 先于 hard」。AC3 两次剪环的降级边字段逐项保留、related 增量严格等于剪边数、固定文案逐字匹配 `S5_CYCLE_DOWNGRADE_SUFFIX`。AC4 分别命中两个独立条件并给出未命中/阈值边界对照；门槛为归一化后 Levenshtein 距离 ≤2 且相似度 ≥0.88（同章），以及同文档闭区间页码 IoU 严格 >0.7。AC5 三类空页场景均未产生虚假证据、未跨文档借用、未发布无据节点。

任务与交付物逐项核对：`packages/agent/src/validate/scc.ts`（232 行，Kahn/Tarjan/迭代剪环）与 `packages/agent/src/stages/s5-validate.ts`（874 行，证据过滤/回退/待补、近重复合并、自环与重边、剪环降级与告警）均已交付；`packages/agent/src/index.ts` 导出两模块。D8 同向重边优先级独立核对通过（置信度优先，平手 `hard > soft > related`，再按 why 长度/字典序/id）；自环删除、反向 related 不误删；连续两次调用字节级同输出、入参深比较不变、对输出重跑幂等；补充核对首块回退、部分无效证据、跨章逆页码决胜、边证据过滤均通过。

非阻塞观察：`S5Node.weight` 为可选，S3 节点不带权重；回退时实现通过 `confidenceAdjustments` 记录系数 0.8 并在告警中说明后续权重计算需降权，带 `weight` 的节点实测 0.8→0.64。下游 S7/AGENT-07 装配权重时需消费该调整，保证「降低 weight.confidence」在全链路落地。

## 四、复现步骤

环境：Node 22 / pnpm 11 / Windows 11 或 Ubuntu 22.04。所有独立复现均为纯函数黑盒调用，不依赖模型、网络、数据库或外部夹具；以下工作目录均为 `H:/ExamGraph`。

```bash
cd H:/ExamGraph
pnpm install

# 开发方新增单测（验证其测试实际通过）
pnpm --filter @examgraph/agent exec vitest run src/validate/scc.test.ts src/stages/s5-validate.test.ts

# 共同基线全量检查
pnpm verify
pnpm schema:check

# 独立黑盒 AC1–AC5：逐条复制并执行 §六 AC1、AC2、AC3、AC4、AC5 的「执行命令」完整 heredoc 代码块
# （每个代码块均为 `pnpm exec tsx - <<'EOF' ... EOF`，工作目录 H:/ExamGraph，退出码 0）

# 任务级与确定性核对：逐条复制并执行 §六「任务级与交付物核对」的 4 个完整 heredoc 代码块
# （D8 自环/重边、确定性与入参不变、首块回退/跨章逆页码等、Tarjan/Kahn/剪环直接调用）
```

**复现稳定性**：每次必现。全部为合成输入的确定性断言，无时间、随机、模型或网络因素；同一输入连续两次序列化结果完全一致（§六任务级核对 `sameOutput=true inputUnchanged=true rerunIdempotent=true`）。

**最小复现数据**：无外部夹具文件；全部节点、边、页面三元组均在上述命令脚本内联构造。被测实现为 `packages/agent/src/stages/s5-validate.ts` 与 `packages/agent/src/validate/scc.ts`，统一从 `packages/agent/src/index.ts` 导出。

## 五、解决方案

本轮无失败或阻塞项，无需修复。维持当前实现。后续若调整标题相似度门槛、回退降权系数、D8 优先级或跨章判定口径，应重跑 AC1–AC5 及 §六任务级核对；下游 S7/AGENT-07 装配权重时需消费 `confidenceAdjustments` 的回退系数（无 `weight` 的 S3 节点），使回退降权贯穿发布图谱。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph } from "./packages/agent/src/index.ts";
const TITLES = ["子网划分与地址聚合","路由协议与转发机制","传输层拥塞控制算法","域名系统与资源记录","网络安全与访问控制","操作系统进程调度","数据库事务隔离级别","编译原理语法分析"];
function kahn(nodeIds, edges) {
  const adj = new Map(nodeIds.map((id) => [id, []]));
  const indeg = new Map(nodeIds.map((id) => [id, 0]));
  for (const e of edges) { adj.get(e.source).push(e.target); indeg.set(e.target, (indeg.get(e.target) || 0) + 1); }
  const q = nodeIds.filter((id) => indeg.get(id) === 0);
  const order = [];
  while (q.length > 0) { const v = q.shift(); order.push(v); for (const w of adj.get(v)) { indeg.set(w, indeg.get(w) - 1); if (indeg.get(w) === 0) q.push(w); } }
  return { order, remaining: nodeIds.filter((id) => !order.includes(id)) };
}
let allPass = true;
for (let s = 0; s < 20; s++) {
  const n = 3 + (s % 5);
  const docId = "doc-" + s;
  const pages = Array.from({ length: n }, (_, i) => ({ docId, page: i + 1, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b" + (i + 1), kind: "text", role: "body", order: 0, text: "第" + (i + 1) + "页唯一正文-" + s }] }));
  const ids = Array.from({ length: n }, (_, i) => "n" + s + "-" + (i + 1));
  const nodes = ids.map((id, i) => ({ id, chapterId: "ch1", title: TITLES[i], summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId, from: i + 1, to: i + 1 }, evidence: [{ docId, page: i + 1, blocks: ["b" + (i + 1)] }] }));
  const edges = [];
  for (let i = 0; i < n; i++) {
    const type = ((s + i) % 4 === 0) ? "soft" : "hard";
    edges.push({ id: "e" + s + "-ring-" + i, source: ids[i], target: ids[(i + 1) % n], type, confidence: Math.round((0.95 - i * 0.05) * 100) / 100, why: "人造环边" + s + "-" + i, evidence: [], origin: "llm" });
  }
  if (s % 3 === 1) edges.push({ id: "e" + s + "-extra-rev", source: ids[1], target: ids[0], type: "hard", confidence: 0.77, why: "额外反向硬边", evidence: [], origin: "llm" });
  if (s % 3 === 2 && n >= 3) edges.push({ id: "e" + s + "-extra-chord", source: ids[0], target: ids[2], type: "soft", confidence: 0.66, why: "额外弦边", evidence: [], origin: "llm" });
  const dirSet = new Set(edges.map((e) => e.source + ">" + e.target));
  const relPairs = [];
  for (let i = 0; i < n && relPairs.length < 2; i++) for (let j = 0; j < n && relPairs.length < 2; j++) {
    if (i === j) continue;
    const src = ids[i], tgt = ids[j];
    if (dirSet.has(src + ">" + tgt)) continue;
    if (relPairs.some((p) => p[0] === src && p[1] === tgt)) continue;
    relPairs.push([src, tgt]);
  }
  relPairs.forEach(([src, tgt], k) => edges.push({ id: "e" + s + "-rel-" + k, source: src, target: tgt, type: "related", confidence: 0.5, why: "仅展示相关关系-" + s + "-" + k, evidence: [], origin: "llm" }));
  const inputConstraints = edges.filter((e) => e.type === "hard" || e.type === "soft");
  const inputTopo = kahn(ids, inputConstraints);
  const result = validateGraph({ nodes, edges, pages });
  const constraint = result.edges.filter((e) => e.type === "hard" || e.type === "soft");
  const topo = kahn(result.nodes.map((x) => x.id), constraint);
  const inputIdsSorted = ids.slice().sort();
  const resultIdsSorted = result.nodes.map((x) => x.id).slice().sort();
  const allNodes = JSON.stringify(inputIdsSorted) === JSON.stringify(resultIdsSorted) && topo.order.length === n && topo.remaining.length === 0;
  const relatedOk = relPairs.every(([src, tgt], k) => {
    const expectedWhy = "仅展示相关关系-" + s + "-" + k;
    const found = result.edges.find((e) => e.id === "e" + s + "-rel-" + k);
    return found !== undefined && found.type === "related" && found.source === src && found.target === tgt && found.why === expectedWhy;
  });
  const cycleWarnOk = result.cycleCuts.length > 0 && result.warnings.some((w) => w.includes("循环依赖") && w.includes("降级")) && result.warnings.length >= result.cycleCuts.length;
  const pass = inputTopo.remaining.length > 0 && allNodes && relatedOk && cycleWarnOk && result.mergeGroups.length === 0 && result.pendingNodes.length === 0;
  if (!pass) allPass = false;
  console.log("sample=" + (s + 1) + "/20 nodes=" + n + " inputConstraints=" + inputConstraints.length + " inputCyclicRemaining=" + inputTopo.remaining.length + " cuts=" + result.cycleCuts.length + " kahnOrder=" + topo.order.length + "/" + n + " remaining=" + topo.remaining.length + " allNodes=" + allNodes + " relatedById=" + relatedOk + " warnings=" + result.warnings.length + " cycleWarn=" + cycleWarnOk + " verdict=" + (pass ? "PASS" : "FAIL"));
}
console.log("AC1_ALL_20_PASS=" + allPass);
if (!allPass) process.exit(1);
EOF
```

**真实输出**

```text
sample=1/20 nodes=3 inputConstraints=3 inputCyclicRemaining=3 cuts=1 kahnOrder=3/3 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=2/20 nodes=4 inputConstraints=5 inputCyclicRemaining=4 cuts=2 kahnOrder=4/4 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=3/20 nodes=5 inputConstraints=6 inputCyclicRemaining=5 cuts=2 kahnOrder=5/5 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=4/20 nodes=6 inputConstraints=6 inputCyclicRemaining=6 cuts=1 kahnOrder=6/6 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=5/20 nodes=7 inputConstraints=8 inputCyclicRemaining=7 cuts=2 kahnOrder=7/7 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=6/20 nodes=3 inputConstraints=4 inputCyclicRemaining=3 cuts=2 kahnOrder=3/3 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=7/20 nodes=4 inputConstraints=4 inputCyclicRemaining=4 cuts=1 kahnOrder=4/4 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=8/20 nodes=5 inputConstraints=6 inputCyclicRemaining=5 cuts=2 kahnOrder=5/5 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=9/20 nodes=6 inputConstraints=7 inputCyclicRemaining=6 cuts=2 kahnOrder=6/6 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=10/20 nodes=7 inputConstraints=7 inputCyclicRemaining=7 cuts=1 kahnOrder=7/7 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=11/20 nodes=3 inputConstraints=4 inputCyclicRemaining=3 cuts=2 kahnOrder=3/3 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=12/20 nodes=4 inputConstraints=5 inputCyclicRemaining=4 cuts=2 kahnOrder=4/4 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=13/20 nodes=5 inputConstraints=5 inputCyclicRemaining=5 cuts=1 kahnOrder=5/5 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=14/20 nodes=6 inputConstraints=7 inputCyclicRemaining=6 cuts=2 kahnOrder=6/6 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=15/20 nodes=7 inputConstraints=8 inputCyclicRemaining=7 cuts=1 kahnOrder=7/7 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=16/20 nodes=3 inputConstraints=3 inputCyclicRemaining=3 cuts=1 kahnOrder=3/3 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=17/20 nodes=4 inputConstraints=5 inputCyclicRemaining=4 cuts=1 kahnOrder=4/4 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=18/20 nodes=5 inputConstraints=6 inputCyclicRemaining=5 cuts=2 kahnOrder=5/5 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
sample=19/20 nodes=6 inputConstraints=6 inputCyclicRemaining=6 cuts=1 kahnOrder=6/6 remaining=0 allNodes=true relatedById=true warnings=1 cycleWarn=true verdict=PASS
sample=20/20 nodes=7 inputConstraints=8 inputCyclicRemaining=7 cuts=2 kahnOrder=7/7 remaining=0 allNodes=true relatedById=true warnings=2 cycleWarn=true verdict=PASS
AC1_ALL_20_PASS=true
```

**判定**：PASS（20/20 组 hard∪soft 为 DAG，全部节点覆盖，related 原 ID 可回查，剪环均有告警）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph } from "./packages/agent/src/index.ts";
import { topologicalOrder } from "./packages/engine/src/index.ts";
const pages = Array.from({ length: 4 }, (_, i) => ({ docId: "d-ac2", page: i + 1, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b" + (i + 1), kind: "text", role: "body", order: 0, text: "第" + (i + 1) + "页支撑文本" }] }));
const titles = ["子网划分与地址聚合", "路由协议与转发机制", "传输层拥塞控制算法", "域名系统与资源记录"];
const nodes = ["a", "b", "c", "d"].map((id, i) => ({ id, chapterId: "ch1", title: titles[i], summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-ac2", from: i + 1, to: i + 1 }, evidence: [{ docId: "d-ac2", page: i + 1, blocks: ["b" + (i + 1)] }] }));
const edges = [
  { id: "hard-a-b", source: "a", target: "b", type: "hard", confidence: 0.4, why: "a 先于 b", evidence: [], origin: "llm" },
  { id: "hard-b-c", source: "b", target: "c", type: "hard", confidence: 0.5, why: "b 先于 c", evidence: [], origin: "llm" },
  { id: "soft-c-d", source: "c", target: "d", type: "soft", confidence: 0.99, why: "c 软先于 d", evidence: [], origin: "llm" },
  { id: "hard-d-a", source: "d", target: "a", type: "hard", confidence: 0.6, why: "d 先于 a", evidence: [], origin: "llm" },
];
const before = topologicalOrder(nodes.map((n) => n.id), edges.filter((e) => e.type === "hard" || e.type === "soft"));
const result = validateGraph({ nodes, edges, pages });
const after = topologicalOrder(result.nodes.map((n) => n.id), result.edges.filter((e) => e.type === "hard" || e.type === "soft"));
console.log("beforeRemaining=" + JSON.stringify(before.remaining));
console.log("cycleCuts=" + JSON.stringify(result.cycleCuts));
console.log("cutEdgeIds=" + JSON.stringify(result.cycleCuts.map((c) => c.edgeId)));
console.log("edgeTypes=" + JSON.stringify(result.edges.map((e) => e.id + ":" + e.type)));
console.log("afterRemaining=" + JSON.stringify(after.remaining));
console.log("softCut=" + (result.cycleCuts.length === 1 && result.cycleCuts[0].edgeId === "soft-c-d" && result.cycleCuts[0].fromType === "soft"));
console.log("hardedNotCut=" + (result.edges.find((e) => e.id === "hard-a-b").type === "hard" && result.edges.find((e) => e.id === "hard-b-c").type === "hard" && result.edges.find((e) => e.id === "hard-d-a").type === "hard"));
console.log("AC2_PASS=" + (result.cycleCuts.length === 1 && result.cycleCuts[0].edgeId === "soft-c-d" && after.remaining.length === 0));
if (!(result.cycleCuts.length === 1 && result.cycleCuts[0].edgeId === "soft-c-d" && after.remaining.length === 0)) process.exit(1);
EOF
```

**真实输出**

```text
beforeRemaining=["a","b","c","d"]
cycleCuts=[{"edgeId":"soft-c-d","source":"c","target":"d","fromType":"soft","confidence":0.99,"crossChapterBackward":false}]
cutEdgeIds=["soft-c-d"]
edgeTypes=["hard-a-b:hard","hard-b-c:hard","soft-c-d:related","hard-d-a:hard"]
afterRemaining=[]
softCut=true
hardedNotCut=true
AC2_PASS=true
```

**判定**：PASS（soft 与 hard 同处一个 SCC 时，仅剪 soft 边 `soft-c-d`，即使其置信度 0.99 高于全部 hard 边）

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph, S5_CYCLE_DOWNGRADE_SUFFIX } from "./packages/agent/src/index.ts";
const pages = Array.from({ length: 4 }, (_, i) => ({ docId: "d-ac3", page: i + 1, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "p" + (i + 1), kind: "text", role: "body", order: 0, text: "文档正文-" + (i + 1) }] }));
const titles = ["子网划分与地址聚合", "路由协议与转发机制", "传输层拥塞控制算法", "域名系统与资源记录"];
const nodes = ["A", "B", "C", "D"].map((id, i) => ({ id, chapterId: "ch1", title: titles[i], summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-ac3", from: i + 1, to: i + 1 }, evidence: [{ docId: "d-ac3", page: i + 1, blocks: ["p" + (i + 1)] }] }));
const ev = [{ docId: "d-ac3", page: 3, blocks: ["p3"] }];
const edges = [
  { id: "e-ab", source: "A", target: "B", type: "hard", confidence: 0.9, why: "A 是 B 的先修", evidence: ev, origin: "llm" },
  { id: "e-bc", source: "B", target: "C", type: "hard", confidence: 0.8, why: "B 是 C 的先修", evidence: [], origin: "rule" },
  { id: "e-ca", source: "C", target: "A", type: "hard", confidence: 0.5, why: "C 依赖 A", evidence: ev, origin: "llm" },
  { id: "e-cd", source: "C", target: "D", type: "hard", confidence: 0.7, why: "C 先于 D", evidence: [], origin: "llm" },
  { id: "e-db", source: "D", target: "B", type: "hard", confidence: 0.6, why: "D 先于 B", evidence: ev, origin: "llm" },
  { id: "e-rel-ad", source: "A", target: "D", type: "related", confidence: 0.4, why: "原有展示相关-A-D", evidence: [], origin: "golden" },
  { id: "e-rel-bd", source: "B", target: "D", type: "related", confidence: 0.45, why: "原有展示相关-B-D", evidence: [], origin: "golden" },
];
const inputRelated = edges.filter((e) => e.type === "related").length;
const result = validateGraph({ nodes, edges, pages });
const outputRelated = result.edges.filter((e) => e.type === "related").length;
const cuts = result.stats.cycleEdgesDowngraded;
console.log("cutIds=" + JSON.stringify(result.cycleCuts.map((c) => c.edgeId)));
console.log("inputRelated=" + inputRelated + " statsBefore=" + result.stats.relatedEdgeCountBefore + " outputRelated=" + outputRelated + " statsAfter=" + result.stats.relatedEdgeCountAfter + " cuts=" + cuts + " increase=" + (outputRelated - inputRelated));
console.log("relatedIncreaseEqualsCuts=" + (outputRelated - inputRelated === cuts && result.stats.relatedEdgeCountAfter - result.stats.relatedEdgeCountBefore === cuts));
const cut = result.edges.find((e) => e.id === "e-ca");
const otherCut = result.edges.find((e) => e.id === "e-db");
console.log("cutEdge=" + JSON.stringify(cut));
console.log("cutWhySuffixOk=" + (cut.type === "related" && cut.why === "C 依赖 A" + S5_CYCLE_DOWNGRADE_SUFFIX && cut.evidence.length === 1 && cut.evidence[0].page === 3 && cut.confidence === 0.5 && cut.origin === "llm" && cut.source === "C" && cut.target === "A"));
console.log("otherCutWhyOk=" + (otherCut.type === "related" && otherCut.why === "D 先于 B" + S5_CYCLE_DOWNGRADE_SUFFIX));
console.log("fixedSuffix=" + JSON.stringify(S5_CYCLE_DOWNGRADE_SUFFIX));
console.log("existingRelatedUntouched=" + (result.edges.find((e) => e.id === "e-rel-ad").why === "原有展示相关-A-D" && result.edges.find((e) => e.id === "e-rel-bd").why === "原有展示相关-B-D"));
console.log("warnings=" + JSON.stringify(result.warnings.filter((w) => w.includes("循环依赖"))));
console.log("warningOk=" + result.cycleCuts.every((c) => result.warnings.some((w) => w.includes(c.edgeId) && w.includes("循环依赖"))));
const pass = outputRelated - inputRelated === cuts && cuts === 2 && cut.type === "related" && cut.why === "C 依赖 A" + S5_CYCLE_DOWNGRADE_SUFFIX && result.warnings.some((w) => w.includes("e-ca") && w.includes("循环依赖"));
console.log("AC3_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
cutIds=["e-ca","e-db"]
inputRelated=2 statsBefore=2 outputRelated=4 statsAfter=4 cuts=2 increase=2
relatedIncreaseEqualsCuts=true
cutEdge={"id":"e-ca","source":"C","target":"A","type":"related","confidence":0.5,"why":"C 依赖 A（因形成循环依赖已自动降级，请人工核对）","evidence":[{"docId":"d-ac3","page":3,"blocks":["p3"]}],"origin":"llm"}
cutWhySuffixOk=true
otherCutWhyOk=true
fixedSuffix="（因形成循环依赖已自动降级，请人工核对）"
existingRelatedUntouched=true
warnings=["S5: 边 e-ca（C -> A，hard）因形成循环依赖已自动降级为 related，请人工核对","S5: 边 e-db（D -> B，hard）因形成循环依赖已自动降级为 related，请人工核对"]
warningOk=true
AC3_PASS=true
```

**判定**：PASS（2 条剪边未丢失，related 边数增加 2 = 剪边数，原字段保留且 `why` 追加固定文案，任务告警含边 ID 与循环依赖说明）

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import {
  validateGraph,
  levenshteinDistance,
  pageSpanIoU,
  S5_TITLE_MAX_EDIT_DISTANCE,
  S5_TITLE_MIN_SIMILARITY,
  S5_PAGE_IOU_THRESHOLD,
} from "./packages/agent/src/index.ts";
function makePages(docId, count) {
  return Array.from({ length: count }, (_, i) => ({
    docId,
    page: i + 1,
    kind: "pptx",
    width: 1280,
    height: 720,
    hasTextLayer: true,
    blocks: [{ id: "b" + (i + 1), kind: "text", role: "body", order: 0, text: docId + " 第" + (i + 1) + "页正文" }],
  }));
}
function makeNode(id, chapterId, title, docId, from, to) {
  return {
    id,
    chapterId,
    title,
    summary: "摘要",
    nodeType: "concept",
    difficulty: 2,
    terms: [],
    pageSpan: { docId, from, to },
    evidence: [{ docId, page: from, blocks: ["b" + from] }],
  };
}
console.log("thresholds: editDistance<=" + S5_TITLE_MAX_EDIT_DISTANCE + " minSimilarity>=" + S5_TITLE_MIN_SIMILARITY + " pageIoU>" + S5_PAGE_IOU_THRESHOLD);

const pages1 = makePages("d-ac4-1", 8);
const n1a = makeNode("n-title-a", "ch1", "网络层路由协议", "d-ac4-1", 1, 2);
const n1b = makeNode("n-title-b", "ch1", "网络层路由协议", "d-ac4-1", 6, 7);
const r1 = validateGraph({ nodes: [n1a, n1b], edges: [], pages: pages1 });
console.log("group1_sameTitleNoOverlap: dist=" + levenshteinDistance(n1a.title, n1b.title) + " iou=" + pageSpanIoU(n1a.pageSpan, n1b.pageSpan) + " nodes=" + r1.nodes.length + " primary=" + (r1.nodes[0] && r1.nodes[0].id) + " pageSpan=" + JSON.stringify(r1.nodes[0] && r1.nodes[0].pageSpan) + " mergeGroups=" + JSON.stringify(r1.mergeGroups));

const pages2 = makePages("d-ac4-2", 10);
const n2a = makeNode("n-iou-a", "ch1", "子网划分与地址聚合", "d-ac4-2", 2, 9);
const n2b = makeNode("n-iou-b", "ch1", "操作系统进程调度", "d-ac4-2", 3, 9);
const r2 = validateGraph({ nodes: [n2a, n2b], edges: [], pages: pages2 });
console.log("group2_diffTitleIouOver07: dist=" + levenshteinDistance(n2a.title, n2b.title) + " iou=" + pageSpanIoU(n2a.pageSpan, n2b.pageSpan) + " nodes=" + r2.nodes.length + " primary=" + (r2.nodes[0] && r2.nodes[0].id) + " mergeGroups=" + JSON.stringify(r2.mergeGroups));

const pages3 = makePages("d-ac4-3", 10);
const n3a = makeNode("n-keep-a", "ch1", "路由协议与转发机制", "d-ac4-3", 1, 2);
const n3b = makeNode("n-keep-b", "ch1", "数据库事务隔离级别", "d-ac4-3", 7, 8);
const maxLen3 = Math.max([...n3a.title].length, [...n3b.title].length);
const dist3 = levenshteinDistance(n3a.title, n3b.title);
const r3 = validateGraph({ nodes: [n3a, n3b], edges: [], pages: pages3 });
console.log("group3_bothMiss: dist=" + dist3 + " sim=" + (1 - dist3 / maxLen3) + " iou=" + pageSpanIoU(n3a.pageSpan, n3b.pageSpan) + " nodes=" + r3.nodes.length + " ids=" + JSON.stringify(r3.nodes.map((n) => n.id)) + " mergeGroups=" + JSON.stringify(r3.mergeGroups));

const n4a = makeNode("n-bound-a", "ch1", "编译器词法分析", "d-ac4-3", 1, 10);
const n4b = makeNode("n-bound-b", "ch1", "计算机网络体系结构", "d-ac4-3", 1, 7);
const boundaryIoU = pageSpanIoU(n4a.pageSpan, n4b.pageSpan);
const r4 = validateGraph({ nodes: [n4a, n4b], edges: [], pages: pages3 });
console.log("guard_iouEquals07: iou=" + boundaryIoU + " nodes=" + r4.nodes.length + " ids=" + JSON.stringify(r4.nodes.map((n) => n.id)));

const pass =
  r1.nodes.length === 1 &&
  r1.mergeGroups.length === 1 &&
  r1.mergeGroups[0].reasons.includes("SAME_CHAPTER_SIMILAR_TITLE") &&
  JSON.stringify(r1.nodes[0].evidence) === JSON.stringify([{ docId: "d-ac4-1", page: 1, blocks: ["b1"] }, { docId: "d-ac4-1", page: 6, blocks: ["b6"] }]) &&
  r2.nodes.length === 1 &&
  r2.mergeGroups.length === 1 &&
  JSON.stringify(r2.mergeGroups[0].reasons) === JSON.stringify(["PAGE_SPAN_IOU"]) &&
  r3.nodes.length === 2 &&
  r3.mergeGroups.length === 0 &&
  boundaryIoU === 0.7 &&
  r4.nodes.length === 2 &&
  S5_PAGE_IOU_THRESHOLD === 0.7 &&
  S5_TITLE_MAX_EDIT_DISTANCE === 2;
console.log("AC4_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
thresholds: editDistance<=2 minSimilarity>=0.88 pageIoU>0.7
group1_sameTitleNoOverlap: dist=0 iou=0 nodes=1 primary=n-title-a pageSpan={"docId":"d-ac4-1","from":1,"to":7} mergeGroups=[{"primaryId":"n-title-a","mergedIds":["n-title-b"],"reasons":["SAME_CHAPTER_SIMILAR_TITLE"]}]
group2_diffTitleIouOver07: dist=9 iou=0.875 nodes=1 primary=n-iou-a mergeGroups=[{"primaryId":"n-iou-a","mergedIds":["n-iou-b"],"reasons":["PAGE_SPAN_IOU"]}]
group3_bothMiss: dist=9 sim=0 iou=0 nodes=2 ids=["n-keep-a","n-keep-b"] mergeGroups=[]
guard_iouEquals07: iou=0.7 nodes=2 ids=["n-bound-a","n-bound-b"]
AC4_PASS=true
```

**判定**：PASS（两个独立条件分别命中并合并；均不命中时两节点保留；门槛列明为距离≤2、相似度≥0.88、IoU 严格>0.7）

### AC5

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph, S5_FALLBACK_CONFIDENCE_FACTOR } from "./packages/agent/src/index.ts";
function makePage(docId, pageNo, blocks) {
  return { docId, page: pageNo, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks };
}
function makeNode(overrides) {
  const pageSpan = overrides.pageSpan;
  return { chapterId: "ch1", title: overrides.title || "验证节点", summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], evidence: [{ docId: pageSpan.docId, page: pageSpan.from, blocks: ["missing"] }], ...overrides };
}
const weight = (c) => ({ value: 50, confidence: c, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } });

// Case 1: start page empty, supporting block in page span
const pages1 = [
  makePage("d-ac5-1", 2, []),
  makePage("d-ac5-1", 3, [{ id: "support-3", kind: "text", role: "body", order: 0, text: "第三页真实支撑原文" }]),
  makePage("d-ac5-1", 4, []),
];
const node1 = makeNode({ id: "n-fallback", title: "空页回退验证节点", pageSpan: { docId: "d-ac5-1", from: 2, to: 4 }, evidence: [{ docId: "d-ac5-1", page: 2, blocks: ["missing-id"] }], weight: weight(0.8) });
const r1 = validateGraph({ nodes: [node1], edges: [], pages: pages1 });
console.log("case1_nodes=" + JSON.stringify(r1.nodes.map((n) => ({ id: n.id, evidence: n.evidence, confidence: n.weight && n.weight.confidence }))));
console.log("case1_pending=" + JSON.stringify(r1.pendingNodeIds) + " fallbackIds=" + JSON.stringify(r1.stats.fallbackNodeIds) + " adjustments=" + JSON.stringify(r1.confidenceAdjustments));
console.log("case1_warnings=" + JSON.stringify(r1.warnings));
console.log("case1_boundSupport=" + (r1.nodes.length === 1 && JSON.stringify(r1.nodes[0].evidence) === JSON.stringify([{ docId: "d-ac5-1", page: 3, blocks: ["support-3"] }])));
console.log("case1_lowered=" + (r1.nodes[0] && r1.nodes[0].weight.confidence < 0.8 && Math.abs(r1.nodes[0].weight.confidence - 0.8 * S5_FALLBACK_CONFIDENCE_FACTOR) < 1e-12));
console.log("case1_warned=" + (r1.warnings.some((w) => w.includes("回退") && w.includes("降低"))));

// Case 2: entire page span lacks evidence (empty page + whitespace-only block)
const pages2 = [
  makePage("d-ac5-2", 1, [{ id: "ok1", kind: "text", role: "body", order: 0, text: "正常节点支撑" }]),
  makePage("d-ac5-2", 5, []),
  makePage("d-ac5-2", 6, [{ id: "blank", kind: "text", role: "body", order: 0, text: "   " }]),
];
const nodeOk = makeNode({ id: "n-ok", title: "正常节点", pageSpan: { docId: "d-ac5-2", from: 1, to: 1 }, evidence: [{ docId: "d-ac5-2", page: 1, blocks: ["ok1"] }] });
const nodeNoEv = makeNode({ id: "n-noev", title: "无依据节点", pageSpan: { docId: "d-ac5-2", from: 5, to: 7 }, evidence: [{ docId: "d-ac5-2", page: 5, blocks: ["ghost"] }], weight: weight(0.9) });
const edges2 = [{ id: "e-pending-ok", source: "n-noev", target: "n-ok", type: "hard", confidence: 0.8, why: "无依据节点到正常节点", evidence: [], origin: "llm" }];
const r2 = validateGraph({ nodes: [nodeOk, nodeNoEv], edges: edges2, pages: pages2 });
console.log("case2_publishedIds=" + JSON.stringify(r2.nodes.map((n) => n.id)) + " pendingIds=" + JSON.stringify(r2.pendingNodeIds) + " pending=" + JSON.stringify(r2.pendingNodes));
console.log("case2_edges=" + JSON.stringify(r2.edges) + " droppedEdges=" + r2.stats.edgesDroppedForMissingEndpoint);
console.log("case2_warnings=" + JSON.stringify(r2.warnings));
console.log("case2_pendingNotPublished=" + (!r2.nodes.some((n) => n.id === "n-noev") && r2.pendingNodes.length === 1 && r2.pendingNodes[0].status === "pending" && r2.pendingNodes[0].reason === "NO_EVIDENCE"));
console.log("case2_warned=" + r2.warnings.some((w) => w.includes("待补") && w.includes("n-noev")));

// Case 3: another doc has same page and block id; must not borrow
const pages3 = [
  makePage("d-ac5-3", 2, []),
  makePage("d-other", 2, [{ id: "sp1", kind: "text", role: "body", order: 0, text: "另一文档同页同块内容" }]),
];
const node3 = makeNode({ id: "n-otherdoc", title: "跨文档不借用节点", pageSpan: { docId: "d-ac5-3", from: 2, to: 2 }, evidence: [{ docId: "d-ac5-3", page: 2, blocks: ["sp1"] }] });
const r3 = validateGraph({ nodes: [node3], edges: [], pages: pages3 });
const r3Json = JSON.stringify(r3);
console.log("case3_nodes=" + JSON.stringify(r3.nodes) + " pendingIds=" + JSON.stringify(r3.pendingNodeIds) + " pending=" + JSON.stringify(r3.pendingNodes));
console.log("case3_warnings=" + JSON.stringify(r3.warnings));
console.log("case3_noBorrow=" + (r3.nodes.length === 0 && r3.pendingNodeIds.length === 1 && r3.pendingNodeIds[0] === "n-otherdoc" && !r3Json.includes("另一文档同页同块内容") && !r3Json.includes("d-other")));

const pass = r1.nodes.length === 1 && JSON.stringify(r1.nodes[0].evidence) === JSON.stringify([{ docId: "d-ac5-1", page: 3, blocks: ["support-3"] }]) && r1.nodes[0].weight.confidence < 0.8 && r1.warnings.some((w) => w.includes("回退") && w.includes("降低")) && r1.pendingNodes.length === 0 && r2.nodes.length === 1 && r2.nodes[0].id === "n-ok" && r2.pendingNodeIds[0] === "n-noev" && r2.edges.length === 0 && r2.warnings.some((w) => w.includes("待补")) && r3.nodes.length === 0 && r3.pendingNodeIds[0] === "n-otherdoc" && !r3Json.includes("另一文档同页同块内容") && !r3Json.includes("d-other");
console.log("AC5_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
case1_nodes=[{"id":"n-fallback","evidence":[{"docId":"d-ac5-1","page":3,"blocks":["support-3"]}],"confidence":0.64}]
case1_pending=[] fallbackIds=["n-fallback"] adjustments=[{"nodeId":"n-fallback","factor":0.8,"evidence":[{"docId":"d-ac5-1","page":3,"blocks":["support-3"]}],"weightConfidenceBefore":0.8,"weightConfidenceAfter":0.64}]
case1_warnings=["S5: 节点 n-fallback（空页回退验证节点）证据无效，已回退绑定到 d-ac5-1 第 3 页块 support-3，weight.confidence 已由 0.8 降低至 0.64"]
case1_boundSupport=true
case1_lowered=true
case1_warned=true
case2_publishedIds=["n-ok"] pendingIds=["n-noev"] pending=[{"id":"n-noev","nodeId":"n-noev","title":"无依据节点","chapterId":"ch1","pageSpan":{"docId":"d-ac5-2","from":5,"to":7},"status":"pending","reason":"NO_EVIDENCE","message":"在文档 d-ac5-2 第 5-7 页内无真实依据，标记待补并不发布"}]
case2_edges=[] droppedEdges=1
case2_warnings=["S5: 节点 n-noev（无依据节点）在文档 d-ac5-2 第 5-7 页内无真实依据，标记待补并不发布","S5: 丢弃 1 条端点不属于已发布节点的边"]
case2_pendingNotPublished=true
case2_warned=true
case3_nodes=[] pendingIds=["n-otherdoc"] pending=[{"id":"n-otherdoc","nodeId":"n-otherdoc","title":"跨文档不借用节点","chapterId":"ch1","pageSpan":{"docId":"d-ac5-3","from":2,"to":2},"status":"pending","reason":"NO_EVIDENCE","message":"在文档 d-ac5-3 第 2-2 页内无真实依据，标记待补并不发布"}]
case3_warnings=["S5: 节点 n-otherdoc（跨文档不借用节点）在文档 d-ac5-3 第 2-2 页内无真实依据，标记待补并不发布"]
case3_noBorrow=true
AC5_PASS=true
```

**判定**：PASS（回退绑定正确块并降置信度告警；整段无据待补未发布；未跨文档借用同号页同块证据）

### 任务级与交付物核对

#### D8 自环与同向重边优先级

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph } from "./packages/agent/src/index.ts";
const pages = Array.from({ length: 6 }, (_, i) => ({ docId: "d-d8", page: i + 1, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b" + (i + 1), kind: "text", role: "body", order: 0, text: "第" + (i + 1) + "页正文" }] }));
const titles = ["子网划分与地址聚合", "路由协议与转发机制", "传输层拥塞控制算法", "域名系统与资源记录", "网络安全与访问控制", "操作系统进程调度"];
const nodes = ["n1", "n2", "n3", "n4", "n5", "n6"].map((id, i) => ({ id, chapterId: "ch1", title: titles[i], summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-d8", from: i + 1, to: i + 1 }, evidence: [{ docId: "d-d8", page: i + 1, blocks: ["b" + (i + 1)] }] }));
const mk = (id, source, target, type, confidence, why) => ({ id, source, target, type, confidence, why, evidence: [], origin: "llm" });
const edges = [
  mk("self", "n1", "n1", "hard", 0.99, "自环"),
  mk("c1-soft", "n1", "n2", "soft", 0.9, "置信度优先-soft胜"),
  mk("c1-hard", "n1", "n2", "hard", 0.6, "低置信度-hard败"),
  mk("c2-hard", "n1", "n3", "hard", 0.8, "同置信度-hard胜"),
  mk("c2-soft", "n1", "n3", "soft", 0.8, "同置信度-soft败"),
  mk("c3-hard", "n1", "n4", "hard", 0.95, "同置信度-hard胜related"),
  mk("c3-related", "n1", "n4", "related", 0.95, "同置信度-related败"),
  mk("c4-soft", "n1", "n5", "soft", 0.85, "同置信度-soft胜related"),
  mk("c4-related", "n1", "n5", "related", 0.85, "同置信度-related败"),
  mk("c5-short", "n2", "n3", "related", 0.5, "短"),
  mk("c5-long", "n2", "n3", "related", 0.5, "较长说明文本ABC"),
  mk("c6-related", "n2", "n4", "related", 0.7, "置信度优先-related胜hard"),
  mk("c6-hard", "n2", "n4", "hard", 0.4, "低置信度-hard败"),
  mk("both-fwd", "n3", "n5", "related", 0.5, "反向不视为同向重边-fwd"),
  mk("both-rev", "n5", "n3", "related", 0.5, "反向不视为同向重边-rev"),
];
const result = validateGraph({ nodes, edges, pages });
const kept = result.edges.map((e) => e.id).sort();
const expected = ["both-fwd", "both-rev", "c1-soft", "c2-hard", "c3-hard", "c4-soft", "c5-long", "c6-related"].sort();
console.log("keptEdgeIds=" + JSON.stringify(kept));
console.log("expectedEdgeIds=" + JSON.stringify(expected));
console.log("exactKept=" + (JSON.stringify(kept) === JSON.stringify(expected)));
console.log("selfLoopsRemoved=" + result.stats.selfLoopsRemoved + " duplicatesRemoved=" + result.stats.duplicateEdgesRemoved + " edgesDroppedForMissingEndpoint=" + result.stats.edgesDroppedForMissingEndpoint);
console.log("warnings=" + JSON.stringify(result.warnings));
const pass = JSON.stringify(kept) === JSON.stringify(expected) && result.stats.selfLoopsRemoved === 1 && result.stats.duplicateEdgesRemoved === 6 && result.warnings.some((w) => w.includes("自环")) && result.warnings.some((w) => w.includes("重边"));
console.log("D8_SELF_LOOP_DUP_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
keptEdgeIds=["both-fwd","both-rev","c1-soft","c2-hard","c3-hard","c4-soft","c5-long","c6-related"]
expectedEdgeIds=["both-fwd","both-rev","c1-soft","c2-hard","c3-hard","c4-soft","c5-long","c6-related"]
exactKept=true
selfLoopsRemoved=1 duplicatesRemoved=6 edgesDroppedForMissingEndpoint=0
warnings=["S5: 移除 1 条自环边","S5: 同向重边清理移除 6 条，按置信度优先、平手 hard > soft > related 保留"]
D8_SELF_LOOP_DUP_PASS=true
```

#### 确定性与不修改入参

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph } from "./packages/agent/src/index.ts";
const pages = [
  { docId: "d-det", page: 1, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b1", kind: "text", role: "body", order: 0, text: "第一页内容" }] },
  { docId: "d-det", page: 2, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b2", kind: "text", role: "body", order: 0, text: "第二页内容" }] },
  { docId: "d-det", page: 3, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [] },
  { docId: "d-det", page: 4, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [] },
  { docId: "d-det", page: 5, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b5", kind: "text", role: "body", order: 0, text: "第五页支撑内容" }] },
  { docId: "d-det", page: 6, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b6", kind: "text", role: "body", order: 0, text: "第六页内容" }] },
  { docId: "d-det", page: 7, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b7", kind: "text", role: "body", order: 0, text: "第七页内容" }] },
  { docId: "d-det", page: 8, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b8", kind: "text", role: "body", order: 0, text: "第八页内容" }] },
];
const mkNode = (id, title, from, to, evidence, weightConf) => ({ id, chapterId: "ch1", title, summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-det", from, to }, evidence, ...(weightConf === undefined ? {} : { weight: { value: 50, confidence: weightConf, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } } }) });
const mkEdge = (id, source, target, type, confidence, why) => ({ id, source, target, type, confidence, why, evidence: [], origin: "llm" });
const input = {
  nodes: [
    mkNode("a", "子网划分与地址聚合", 1, 1, [{ docId: "d-det", page: 1, blocks: ["b1"] }], 0.9),
    mkNode("b", "路由协议与转发机制", 2, 2, [{ docId: "d-det", page: 2, blocks: ["b2"] }], 0.85),
    mkNode("c", "传输层拥塞控制算法", 4, 5, [{ docId: "d-det", page: 4, blocks: ["ghost"] }], 0.8),
    mkNode("dup", "子网划分与地址聚合", 7, 7, [{ docId: "d-det", page: 7, blocks: ["b7"] }], 0.9),
    mkNode("e", "域名系统与资源记录", 8, 8, [{ docId: "d-det", page: 8, blocks: ["b8"] }], 0.95),
    mkNode("p", "整个页幅无依据节点", 3, 3, [{ docId: "d-det", page: 3, blocks: ["ghost3"] }], 0.7),
  ],
  edges: [
    mkEdge("e-ab", "a", "b", "hard", 0.8, "a 先于 b"),
    mkEdge("e-bc", "b", "c", "hard", 0.7, "b 先于 c"),
    mkEdge("e-ca", "c", "a", "hard", 0.6, "c 先于 a"),
    mkEdge("e-dup-b", "dup", "b", "soft", 0.5, "合并后成为重边"),
    mkEdge("e-ae-rel", "a", "e", "related", 0.4, "展示相关"),
    mkEdge("e-p-e", "p", "e", "hard", 0.9, "端点待补"),
  ],
  pages,
};
const snapshot = JSON.stringify(input);
const first = validateGraph(input);
const snapshotAfterFirst = JSON.stringify(input);
const second = validateGraph(input);
const sameOutput = JSON.stringify(first) === JSON.stringify(second);
const inputUnchanged = snapshot === snapshotAfterFirst;
console.log("firstStats=" + JSON.stringify({ cuts: first.stats.cycleEdgesDowngraded, fallback: first.stats.fallbackNodeCount, pending: first.stats.pendingNodeCount, merged: first.stats.mergedGroupCount, dupRemoved: first.stats.duplicateEdgesRemoved, dropped: first.stats.edgesDroppedForMissingEndpoint }));
console.log("firstIds=" + JSON.stringify({ nodes: first.nodes.map((n) => n.id), edges: first.edges.map((e) => e.id + ":" + e.type), pending: first.pendingNodeIds }));
console.log("sameOutput=" + sameOutput + " inputUnchanged=" + inputUnchanged);
const rerun = validateGraph({ nodes: first.nodes, edges: first.edges, pages });
console.log("rerunWarnings=" + JSON.stringify(rerun.warnings) + " rerunCuts=" + rerun.stats.cycleEdgesDowngraded + " rerunFallback=" + rerun.stats.fallbackNodeCount + " rerunMerged=" + rerun.stats.mergedGroupCount);
console.log("rerunIdempotent=" + (JSON.stringify(rerun.nodes) === JSON.stringify(first.nodes) && JSON.stringify(rerun.edges) === JSON.stringify(first.edges) && rerun.warnings.length === 0));
const pass = sameOutput && inputUnchanged && JSON.stringify(first.nodes) === JSON.stringify(rerun.nodes) && JSON.stringify(first.edges) === JSON.stringify(rerun.edges) && rerun.warnings.length === 0 && first.stats.cycleEdgesDowngraded > 0 && first.stats.fallbackNodeCount === 1 && first.stats.pendingNodeCount === 1 && first.stats.mergedGroupCount === 1;
console.log("DETERMINISM_PURITY_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
firstStats={"cuts":1,"fallback":1,"pending":1,"merged":1,"dupRemoved":1,"dropped":1}
firstIds={"nodes":["a","b","c","e"],"edges":["e-ab:hard","e-ae-rel:related","e-bc:hard","e-ca:related"],"pending":["p"]}
sameOutput=true inputUnchanged=true
rerunWarnings=[] rerunCuts=0 rerunFallback=0 rerunMerged=0
rerunIdempotent=true
DETERMINISM_PURITY_PASS=true
```

#### 首块回退、部分无效证据、跨章逆页码、边证据过滤

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { validateGraph } from "./packages/agent/src/index.ts";
const mkPages = (docId, defs) => defs.map(([page, blocks]) => ({ docId, page, kind: "pptx", width: 1280, height: 720, hasTextLayer: true, blocks }));
const w = (c) => ({ value: 50, confidence: c, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } });
// A: start page has a supporting first block
const pagesA = mkPages("d-first", [[1, [{ id: "first", kind: "text", role: "title", order: 0, text: "首块真实正文" }, { id: "second", kind: "text", role: "body", order: 1, text: "第二块正文" }]]]);
const nodeA = { id: "n-first", chapterId: "ch1", title: "首块回退节点", summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-first", from: 1, to: 1 }, evidence: [{ docId: "d-first", page: 99, blocks: ["nope"] }], weight: w(0.9) };
const rA = validateGraph({ nodes: [nodeA], edges: [], pages: pagesA });
console.log("firstBlock_evidence=" + JSON.stringify(rA.nodes[0].evidence) + " confidence=" + rA.nodes[0].weight.confidence + " warnings=" + JSON.stringify(rA.warnings));
// B: partial invalid evidence keeps valid block and confidence
const pagesB = mkPages("d-part", [[1, [{ id: "ok", kind: "text", role: "body", order: 0, text: "唯一真实块" }]]]);
const nodeB = { ...nodeA, id: "n-part", title: "部分无效证据节点", pageSpan: { docId: "d-part", from: 1, to: 1 }, evidence: [{ docId: "d-part", page: 1, blocks: ["ok", "missing"] }, { docId: "d-part", page: 99, blocks: ["x"] }], weight: w(0.85) };
const rB = validateGraph({ nodes: [nodeB], edges: [], pages: pagesB });
console.log("partial_evidence=" + JSON.stringify(rB.nodes[0].evidence) + " confidence=" + rB.nodes[0].weight.confidence + " invalidRemoved=" + rB.stats.invalidEvidenceRefsRemoved + " fallback=" + rB.stats.fallbackNodeCount);
// C: cross-chapter backward tie-break for same-confidence hard edges
const pagesC = mkPages("d-cross", [[1, [{ id: "c1", kind: "text", role: "body", order: 0, text: "第一章正文" }]], [2, [{ id: "c2", kind: "text", role: "body", order: 0, text: "第二章正文" }]]]);
const nodesC = [
  { id: "c-one", chapterId: "ch1", title: "第一章概念", summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-cross", from: 1, to: 1 }, evidence: [{ docId: "d-cross", page: 1, blocks: ["c1"] }] },
  { id: "c-two", chapterId: "ch2", title: "第二章概念", summary: "摘要", nodeType: "concept", difficulty: 2, terms: [], pageSpan: { docId: "d-cross", from: 2, to: 2 }, evidence: [{ docId: "d-cross", page: 2, blocks: ["c2"] }] },
];
const edgesC = [
  { id: "e-forward", source: "c-one", target: "c-two", type: "hard", confidence: 0.8, why: "顺章硬边", evidence: [], origin: "llm" },
  { id: "e-backward", source: "c-two", target: "c-one", type: "hard", confidence: 0.8, why: "逆章硬边", evidence: [], origin: "llm" },
];
const rC = validateGraph({ nodes: nodesC, edges: edgesC, pages: pagesC, chapters: [{ id: "ch1", order: 0, title: "第一章" }, { id: "ch2", order: 1, title: "第二章" }] });
console.log("crossBackward_cuts=" + JSON.stringify(rC.cycleCuts.map((c) => c.edgeId + ":" + c.crossChapterBackward)) + " keptForward=" + rC.edges.find((e) => e.id === "e-forward").type);
// D: edge evidence invalid refs filtered
const edgesD = [{ id: "e-ev", source: "c-one", target: "c-two", type: "related", confidence: 0.5, why: "证据过滤", evidence: [{ docId: "d-cross", page: 1, blocks: ["c1", "ghost"] }, { docId: "d-cross", page: 88, blocks: ["z"] }], origin: "llm" }];
const rD = validateGraph({ nodes: nodesC, edges: edgesD, pages: pagesC });
console.log("edgeEvidence=" + JSON.stringify(rD.edges[0].evidence) + " invalidRemoved=" + rD.stats.invalidEvidenceRefsRemoved + " edgeKept=" + rD.edges.length);
const pass = JSON.stringify(rA.nodes[0].evidence) === JSON.stringify([{ docId: "d-first", page: 1, blocks: ["first"] }]) && Math.abs(rA.nodes[0].weight.confidence - 0.72) < 1e-12 && rA.warnings.some((x) => x.includes("回退")) && JSON.stringify(rB.nodes[0].evidence) === JSON.stringify([{ docId: "d-part", page: 1, blocks: ["ok"] }]) && rB.nodes[0].weight.confidence === 0.85 && rB.stats.invalidEvidenceRefsRemoved === 2 && rB.stats.fallbackNodeCount === 0 && JSON.stringify(rC.cycleCuts.map((c) => c.edgeId)) === JSON.stringify(["e-backward"]) && rC.cycleCuts[0].crossChapterBackward === true && rC.edges.find((e) => e.id === "e-forward").type === "hard" && JSON.stringify(rD.edges[0].evidence) === JSON.stringify([{ docId: "d-cross", page: 1, blocks: ["c1"] }]) && rD.stats.invalidEvidenceRefsRemoved === 2;
console.log("TASK_EXTRA_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
firstBlock_evidence=[{"docId":"d-first","page":1,"blocks":["first"]}] confidence=0.72 warnings=["S5: 节点 n-first（首块回退节点）证据无效，已回退绑定到 d-first 第 1 页块 first，weight.confidence 已由 0.9 降低至 0.72"]
partial_evidence=[{"docId":"d-part","page":1,"blocks":["ok"]}] confidence=0.85 invalidRemoved=2 fallback=0
crossBackward_cuts=["e-backward:true"] keptForward=hard
edgeEvidence=[{"docId":"d-cross","page":1,"blocks":["c1"]}] invalidRemoved=2 edgeKept=1
TASK_EXTRA_PASS=true
```

#### Tarjan SCC / Kahn / 剪环直接调用

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { tarjanScc, kahnTopologicalOrder, cutCyclesToDag } from "./packages/agent/src/index.ts";
const edges = [
  { id: "ab", source: "a", target: "b" },
  { id: "bc", source: "b", target: "c" },
  { id: "ca", source: "c", target: "a" },
  { id: "cd", source: "c", target: "d" },
  { id: "de", source: "d", target: "e" },
  { id: "ed", source: "e", target: "d" },
  { id: "fa", source: "f", target: "a" },
];
console.log("tarjanScc=" + JSON.stringify(tarjanScc(["a", "b", "c", "d", "e", "f"], edges)));
console.log("kahnRemaining=" + JSON.stringify(kahnTopologicalOrder(["a", "b", "c", "d", "e", "f"], edges).remaining));
const typed = [
  { id: "ab", source: "a", target: "b", type: "hard", confidence: 0.9 },
  { id: "bc", source: "b", target: "c", type: "hard", confidence: 0.5 },
  { id: "ca", source: "c", target: "a", type: "soft", confidence: 0.95 },
];
const cut = cutCyclesToDag(["a", "b", "c"], typed, {
  isConstraint: (e) => e.type !== "related",
  compareCutPriority: (l, r) => (l.type === r.type ? l.confidence - r.confidence : l.type === "soft" ? -1 : 1),
  downgrade: (e) => ({ ...e, type: "related" }),
});
console.log("directCutIds=" + JSON.stringify(cut.cut.map((r) => r.original.id)) + " resultTypes=" + JSON.stringify(cut.edges.map((e) => e.id + ":" + e.type)));
const pass = JSON.stringify(tarjanScc(["a", "b", "c", "d", "e", "f"], edges)) === JSON.stringify([["a", "b", "c"], ["d", "e"], ["f"]]) && JSON.stringify(kahnTopologicalOrder(["a", "b", "c", "d", "e", "f"], edges).remaining) === JSON.stringify(["a", "b", "c", "d", "e"]) && cut.cut.length === 1 && cut.cut[0].original.id === "ca" && cut.edges.find((e) => e.id === "ca").type === "related";
console.log("SCC_DIRECT_PASS=" + pass);
if (!pass) process.exit(1);
EOF
```

**真实输出**

```text
tarjanScc=[["a","b","c"],["d","e"],["f"]]
kahnRemaining=["a","b","c","d","e"]
directCutIds=["ca"] resultTypes=["ab:hard","bc:hard","ca:related"]
SCC_DIRECT_PASS=true
```

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 退出码 0；lint、typecheck、全量 test、check:boundaries、check:strict 正例、check:strict --negative 四探针均通过（完整原文见下） |
| `pnpm schema:check` 与 schema 公开契约 | PASS | 32/32 schema 一致，退出码 0；`git diff --stat -- packages/schema` 与 `git status --porcelain -- packages/schema` 均为空，未修改 `packages/schema` 公开契约（原文见下） |
| 本 feature 公开契约与交付物 | PASS | `packages/agent/src/index.ts` 仅新增 2 行导出（`./validate/scc.js`、`./stages/s5-validate.js`），未改其他导出；`packages/agent/src/stages/s5-validate.ts` 与 `packages/agent/src/validate/scc.ts` 存在且被导出；新增单测 2 文件 30 用例通过 |
| 无密钥入库 | PASS | 对新增/修改源码做密钥模式扫描无命中（`SECRET_SCAN_EXIT=1` 表示 grep 零匹配）；git status 无 `.env*` 变更；仓库既有 `.env.example` 未被本轮改动 |
| ADR-3 包边界 | PASS | `check:boundaries` 扫描 `packages/{schema,engine,docparse}` 88 文件 0 处违规；`packages/agent` 不在 ADR-3 受限包内 |
| 纯代码确定性/入参不变 | PASS | 新文件静态扫描无 `node:*`、`require`、`process`、`Date`、`Math.random`、`crypto`、`fetch`、`LLMClient` 命中（`PURITY_SCAN_EXIT=1` 零匹配）；§六确定性脚本 `sameOutput=true inputUnchanged=true rerunIdempotent=true` |

**`pnpm verify` 执行命令与完整原文**

```bash
cd H:/ExamGraph && pnpm verify 2>&1; echo "VERIFY_EXIT_CODE=$?"
```

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  14:47:47
packages/schema test:    Duration  303ms (import 59%, tests 26%, transform 11%, worker 4%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  14:47:48
packages/docparse test:    Duration  1.23s (tests 52%, import 38%, worker 5%, transform 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  14:47:48
packages/db test:    Duration  1.41s (import 94%, worker 3%, transform 2%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  14:47:50
packages/media test:    Duration  431ms (import 70%, tests 16%, transform 11%, worker 3%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  14:47:48
apps/web test:    Duration  1.99s (environment 85%, import 10%, tests 3%, transform 2%, worker 1%)
apps/web test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  14:47:48
packages/engine test:    Duration  41.99s (tests 96%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  14:48:31
packages/eval test:    Duration  3.38s (tests 78%, import 18%, transform 3%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  9 passed (9)
packages/agent test:       Tests  72 passed (72)
packages/agent test:    Start at  14:48:31
packages/agent test:    Duration  3.57s (tests 61%, import 33%, transform 5%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797317315615,"pid":61664,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797317315620,"pid":61664,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.404199999999946,"msg":"request completed"}
apps/api test:  Test Files  7 passed | 1 skipped (8)
apps/api test:       Tests  44 passed | 7 skipped (51)
apps/api test:    Start at  14:48:34
apps/api test:    Duration  2.84s (tests 64%, import 32%, transform 3%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  14:48:38
   Duration  7.62s (tests 91%, import 7%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-RGHzzC/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-RGHzzC/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-RGHzzC/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-RGHzzC/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
VERIFY_EXIT_CODE=0
```

**`pnpm schema:check` 与 schema 未改动核对**

```bash
cd H:/ExamGraph && pnpm schema:check 2>&1; echo "EXIT_CODE=$?"; git diff --stat -- packages/schema; git status --porcelain -- packages/schema
```

```text
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
  PASS  Chapter                一致
  PASS  KnowledgeNode          一致
  PASS  KnowledgeEdge          一致
  PASS  ExamQuestion           一致
  PASS  ScopeSignal            一致
  PASS  HomeworkItem           一致
  PASS  CourseGraph            一致
  PASS  LectureSection         一致
  PASS  Lecture                一致
  PASS  DiagramNode            一致
  PASS  DiagramEdge            一致
  PASS  DiagramSpec            一致
  PASS  AudioSegment           一致
  PASS  AudioAsset             一致
  PASS  VoiceProfile           一致
  PASS  EdgeEdit               一致
  PASS  UserEdits              一致
  PASS  UserStudyState         一致
  PASS  LearningEvent          一致
  PASS  PlanParams             一致
  PASS  ExplainCard            一致
  PASS  PlanTask               一致
  PASS  ConfusionFactors       一致
  PASS  PlanDesign             一致
  PASS  Plan                   一致
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 32 个 schema 一致
EXIT_CODE=0
```

**新增单测执行结果**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/agent exec vitest run src/validate/scc.test.ts src/stages/s5-validate.test.ts
```

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

 Test Files  2 passed (2)
      Tests  30 passed (30)
   Start at  14:45:09
   Duration  394ms (import 67%, transform 23%, tests 8%, worker 2%)
```

**工作区状态、公开契约、纯度与密钥扫描原文**

```bash
cd H:/ExamGraph && echo "--- git status --porcelain ---" && git status --porcelain && echo "--- packages/schema diff/status (expect empty) ---" && git diff --stat -- packages/schema && git status --porcelain -- packages/schema && echo "--- agent index diff ---" && git diff -- packages/agent/src/index.ts && echo "--- git diff --check (expect empty) ---" && git diff --check; echo "STATUS_CHECK_EXIT=$?"; echo "--- purity scan ---"; grep -RInE "from ['\"]node:|require\(|process\.|new Date|Date\.now|Math\.random|crypto\.|fetch\(|child_process|LLMClient" packages/agent/src/validate packages/agent/src/stages/s5-validate.ts; echo "PURITY_SCAN_EXIT=$?"; echo "--- secret scan ---"; grep -RInE "sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|api[_-]?key[[:space:]]*=|secret[[:space:]]*=|password[[:space:]]*=|Bearer [A-Za-z0-9._-]{10,}" packages/agent/src/validate packages/agent/src/stages/s5-validate.ts packages/agent/src/stages/s5-validate.test.ts packages/agent/src/index.ts; echo "SECRET_SCAN_EXIT=$?"; echo "--- tracked .env files ---"; git ls-files | grep -E "(^|/)\.env" ; echo "ENV_TRACKED_EXIT=$?"
```

```text
--- git status --porcelain ---
 M docs/handoff.md
 M packages/agent/src/index.ts
?? packages/agent/src/stages/s5-validate.test.ts
?? packages/agent/src/stages/s5-validate.ts
?? packages/agent/src/validate/
--- packages/schema diff/status (expect empty) ---
--- agent index diff ---
warning: in the working copy of 'packages/agent/src/index.ts', LF will be replaced by CRLF the next time Git touches it
diff --git a/packages/agent/src/index.ts b/packages/agent/src/index.ts
index 5d89f19..2f24be3 100644
--- a/packages/agent/src/index.ts
+++ b/packages/agent/src/index.ts
@@ -9,3 +9,5 @@ export * from './stages/common.js';
 export * from './stages/s2-skeleton.js';
 export * from './stages/s3-nodes.js';
 export * from './stages/s4-edges.js';
+export * from './validate/scc.js';
+export * from './stages/s5-validate.js';
--- git diff --check (expect empty) ---
warning: in the working copy of 'docs/handoff.md', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/src/index.ts', LF will be replaced by CRLF the next time Git touches it
STATUS_CHECK_EXIT=0
--- purity scan ---
PURITY_SCAN_EXIT=1
--- secret scan ---
SECRET_SCAN_EXIT=1
--- tracked .env files ---
.env.example
ENV_TRACKED_EXIT=0
```

说明：`PURITY_SCAN_EXIT=1`、`SECRET_SCAN_EXIT=1` 为 grep 零匹配退出码；`git ls-files` 仅命中既有 `.env.example`，本轮未改动，无 `.env` 或 `.env.local` 入库。

**交付物文件与行数**

```bash
cd H:/ExamGraph && wc -l packages/agent/src/validate/scc.ts packages/agent/src/validate/scc.test.ts packages/agent/src/stages/s5-validate.ts packages/agent/src/stages/s5-validate.test.ts
```

```text
  232 packages/agent/src/validate/scc.ts
  121 packages/agent/src/validate/scc.test.ts
  874 packages/agent/src/stages/s5-validate.ts
  913 packages/agent/src/stages/s5-validate.test.ts
 2140 total
```

## 八、规格疑问

无规格冲突或不可机器判定项。实现口径说明：

- §5.6 未给出「编辑距离过近」的具体数值门槛；实现以导出常量明确为：同章、NFKC/去空白/小写归一后 Levenshtein 距离 ≤2 且相似度 ≥0.88（`S5_TITLE_MAX_EDIT_DISTANCE=2`、`S5_TITLE_MIN_SIMILARITY=0.88`）。AC4 要求列明门槛，本轮按此核验通过。
- D8 同向重边优先级采用 handoff 2026-12-15 裁决：先比较 `confidence` 更高者；相同再按 `hard > soft > related`；仍相同按 `why` 长度降序、`why` 字典序、边 `id` 升序。独立核对与本实现一致。

## 九、结论摘要（不超过 5 行）

AGENT-05 round 1 独立验收判定 PASS。AC1–AC5 均以自造黑盒输入和公开导出独立复现通过，任务级要求（证据回退/待补、近重复两条件、自环与 D8 重边、Tarjan/Kahn/最小代价剪环及降级文案告警、确定性/不修改入参）逐项验收通过。`pnpm verify` 退出码 0，`pnpm schema:check` 32/32 一致，未修改 `packages/schema`、无密钥入库、ADR-3 边界 0 违规。验收期间未修改任何源码、测试断言或规格文件。
