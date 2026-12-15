# 验收报告 · AGENT-07

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-07 |
| feature_title | S7 融合权重与估时，校验并发布 CourseGraph；S12 汇总产物与实际用量。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T6** |
| 报告生成时间 | 2026-12-15 16:08 |
| 代码基线 | dev HEAD `35d6418003f9ac987b3c6a35fbc0aab2860f555c` + 待提交变更（`M packages/agent/src/index.ts`；`?? packages/agent/src/stages/s7-weights.ts`、`s7-weights.test.ts`、`s7-assemble.ts`、`s7-assemble.test.ts`、`s12-settle.ts`、`s12-settle.test.ts`）；验收期间源码、测试断言与规格未改动（验收开始与报告写入前 `git status --porcelain` 一致） |
| 验收方 | qa-agent07-r1（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 独立黑盒经公开入口 `assembleCourseGraph` 产出 3 节点 / 2 边 / 1 题 / 1 范围 / 1 作业图谱，`CourseGraphSchema.parse` 与 `safeParse` 均通过（`schemaVersion=2`），图内权重和 `99.99999999999997`，`pipeline` 元信息与输入一致；空证据节点被 ZodError 拒绝（§六 AC1）。 |
| AC2 | PASS | 两阶段独立黑盒：首个 S6 模型调用即抛 `TOKEN_BUDGET_EXCEEDED` 时底层仅 1 次调用、2 节点图谱通过 schema、权重和 `99.99999999999999`、带 `TOKEN_BUDGET_EXCEEDED` 告警并回退大纲；第 1 题成功后第 2 题耗尽配额时仅 2 次调用、丢弃已得不完整信号并仍发布 1 节点合法图谱、权重和 `100`；无节点与全待补均 `status=failed`、`published=false`、无 `graph`（§六 AC2）。 |
| AC3 | PASS | 本任务 `tmp/jobs/job-qa-7/` 下 3 个临时对象从有到无，`courses/...` 正式产物与 `tmp/jobs/job-qa-7-extra/`、`tmp/jobs/job-qa-70/`、`tmp/jobs/job-other/`、无斜杠同名 key 均保留；`done` 事件在删除完成后发出，重复结算幂等且删除失败时不发 `done`（§六 AC3）。 |
| AC4 | PASS | 14 行含 5 次重试与 3 次缓存命中的多阶段账本独立求和：Token `prompt=14900 / completion=4020 / total=18920`、字符 `2510`、重试 `5`、缓存命中 `3`，各阶段明细逐项一致，`done.cost={tokens:18920,chars:2510}`；`stage=S12`、`final=true`、`settledAt` 回传，结算时点按 D7 与实现注释（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成。

任务级要求核对：S7 经公开入口调用 ENGINE-07 的 `fuseWeights` / `estimateDuration`，同一输入下权重与分钟和直接调用 ENGINE-07 逐字段相同；无练习估时全部回退阅读时间并汇总 `PRACTICE_ESTIMATE_UNAVAILABLE` 告警，传入 `practiceQuestions + minutesByQtype` 后同一入口重算为 `0.6×读 + 0.4×练`（n-a 19→15.4、n-b 38→23.6），显式 `practiceMinutes=0` 生效并被引擎接受；S5 回退系数 `0.8` 经 `confidenceAdjustments` 与 `mergeGroups`（`n-will-merge → n-primary`）被 S7 消费，合并主节点发布置信度为正常节点的 `0.8` 倍；S1 `render_failed` / `partial` / `layoutMismatch` 与上游渲染不可用告警均随合法图谱交付（`CourseGraphSchema` 通过、权重和 100）；`graph.pipeline` 与结果 `pipeline` 均保留输入元信息；S12 在清理完成后发 `done` 事件（AC3 证据同时验证 `keysAtEmit` 与删除后 store 一致）。

非阻塞观察（不影响 AC 判定）：

- `packages/agent/src/stages/s7-assemble.ts:376` 使用 `const scopeConfirmed = signals?.scopeConfirmed ?? scope.length > 0;`。当调用方只提供 `signals.scopeText` 且省略 `scopeConfirmed` 时，S7 把任一 S6 范围信号默认视为已确认：独立探针显示 `runS7Pipeline` 发布图 `scopeShare=0.8631724429254359`、`confidence=0.4455834842361958` 且无 `SCOPE_UNCONFIRMED`；而 `assembleCourseGraph` 在 `scopeConfirmed: false` 时为 `scopeShare=0`、`confidence=0.03461538461538461` 并告警 `SCOPE_UNCONFIRMED`（见 §八 探针）。§4.7 与 D8 写「仅确认范围才影响可靠度及其他信号的范围外折扣」，该默认值与 `S7AssembleInput` / `computeWeightsAndMinutes` / ENGINE-07 的 `false` 默认不一致；本批 AC 与派工任务清单未覆盖此字段，建议 API-01 调用方显式传 `scopeConfirmed`，或由负责人确认默认语义。
- S7 会按 S6 信号重新计算所有节点的 `weight` / `minutes`，不保留入参节点已有 `weight`。独立探针对带既有 `weight.confidence=0.5` 且需 S5 回退的节点：S5 输出节点 `weight.confidence=0.4` 并告警“已由 0.5 降低至 0.4”，但 `runS7Pipeline` 发布图为 ENGINE-07 基础置信度乘 `0.8` 的 `0.02769230769230769`（§八 探针）。标准 S1→S7 的 S3 节点不带 `weight`，不受影响；若后续 API-01 将带权预置/金标节点送入 S5→S7，需裁决是否保留既有权重。
- 本机本次 `pnpm verify` 中 `packages/db` 44 条全部通过（无跳过），`apps/api` 按既有环境门控跳过 7 条；AGENT-07 的 AC1–AC4 与任务级核对均为纯函数/桩客户端，不依赖 DB、Docker 或真实 LLM，无阻塞点。
- 开发方新增单测经全量 `pnpm verify` 运行：`packages/agent` 13 文件 101 用例全部通过（含本批 3 个测试文件）。

## 四、复现步骤

环境：Node 22（本次 v22.20.0）/ pnpm 11（本次 11.1.3）/ Windows 11（Ubuntu 22.04 同理）；工作目录 `H:/ExamGraph`。全部 AC 核对使用内联数据与模型桩，不调用真实 LLM、网络或数据库；`DASHSCOPE_API_KEY` 未使用、未打印。

```bash
cd H:/ExamGraph
pnpm install

# 共同基线全量检查（附加检查）
pnpm verify
echo "VERIFY_EXIT_CODE=$?"

# 本批未改 Zod，仍核验导出契约
pnpm schema:check
echo "SCHEMA_CHECK_EXIT_CODE=$?"

# 公开导出与构建产物冒烟（附加检查）
pnpm --filter @examgraph/agent build
# 再执行 §七「公开导出 / 构建产物冒烟」中的 node 冒烟命令

# AC1：执行 §六 AC1 的完整 heredoc 命令（退出码 0）
# AC2：依次执行 §六 AC2 的两条完整 heredoc 命令（退出码均为 0）
# AC3：执行 §六 AC3 的完整 heredoc 命令（退出码 0）
# AC4：执行 §六 AC4 的完整 heredoc 命令（退出码 0）
# 任务级核对：依次执行 §六「任务级核对」的两条完整 heredoc 命令（退出码均为 0）
# 非阻塞观察探针：执行 §八 的两条完整 heredoc 命令（退出码均为 0）
```

**复现稳定性**：每次必现。AC1–AC4 与任务级核对均为确定性输入、模型桩与内存对象存储，无时间、随机、模型、网络或外部夹具因素；同一输入重复执行输出一致。

**最小复现数据**：无外部夹具文件；所有节点、边、页面、信号、账本与对象键均在上述命令内联构造。被测实现为 `packages/agent/src/stages/s7-weights.ts`、`s7-assemble.ts`、`s12-settle.ts`，统一由 `packages/agent/src/index.ts` 导出；构建产物由 `packages/agent/dist/index.js` 冒烟验证。

## 五、解决方案

本轮无失败或阻塞项，无需修复，维持当前实现。

回归注意：

- 后续若调整 `packages/engine/src/weights.ts`、`duration.ts`，或调整 S7 的 `confidenceAdjustments` / `mergeGroups` 映射、练习估时入参，需重跑 AC1–AC4 与任务级核对。
- 后续若调整 S12 的对象前缀规则、缓存命中口径（当前 `cacheHit=true` 不计入 Token/字符合计，仅计命中次数）或 `done` 发出顺序，需重跑 AC3–AC4。
- 非阻塞观察的可行方案（需负责人/API-01 确认后再改，不属本轮阻断项）：
  - 方案 A（`scopeConfirmed` 默认收紧）：改动文件 `packages/agent/src/stages/s7-assemble.ts:376`，将 `signals?.scopeConfirmed ?? scope.length > 0` 改为 `signals?.scopeConfirmed ?? false`；或保留默认并要求调用方显式传参并在接口文档说明。回归风险：省略该字段的调用方将出现 `SCOPE_UNCONFIRMED` 且范围外节点被乘 0.1，权重分布变化；需复跑 AC1、AC2（S6 成功用例已显式传 `scopeConfirmed: true`）与任务级核对，并通知 API-01。
  - 方案 B（取权节点保留既有权重）：若决定支持带权预置节点经 S5→S7，在 `packages/agent/src/stages/s7-weights.ts` 对 `node.weight !== undefined` 的节点保留/合并 S5 降权，或在 `runS7Pipeline` 文档与类型上禁止带权节点；回归风险：影响预置/金标图谱的权重来源与 `weightSum=100` 归一；需复跑 AC1–AC2 及带权探针。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { assembleCourseGraph, emptySignalSummary } from "./packages/agent/src/index.ts";
import { CourseGraphSchema } from "./packages/schema/src/index.ts";

const docs = [
  { docId: "d1", name: "qa-deck.pptx", kind: "pptx" as const, pages: 4, sha256: "qa-d1-sha", layoutMismatch: false },
  { docId: "d2", name: "qa-notes.pdf", kind: "pdf" as const, pages: 2, sha256: "qa-d2-sha", layoutMismatch: true },
];
const chapters = [
  { id: "ch1", title: "QA 第一章", order: 0 },
  { id: "ch2", title: "QA 第二章", order: 1 },
];
const node = (id: string, chapterId: string, docId: string, from: number, to: number) => ({
  id, chapterId, title: `知识点 ${id}`, summary: `摘要 ${id}`, nodeType: "concept" as const, difficulty: 2 as const,
  pageSpan: { docId, from, to },
  evidence: [{ docId, page: from, blocks: [`blk-${id}`] }],
  terms: [{ term: `术语-${id}`, def: `定义-${id}` }],
});
const edges = [
  { id: "e1", source: "n1", target: "n2", type: "hard" as const, confidence: 0.9, why: "先修", evidence: [{ docId: "d1", page: 1, blocks: ["blk-n1"] }], origin: "llm" as const },
  { id: "e2", source: "n2", target: "n3", type: "soft" as const, confidence: 0.7, why: "辅助", evidence: [], origin: "llm" as const },
];
const pipeline = { promptVersion: "qa-ac1-v1", models: { reasoning: "qa-stub", fast: "qa-stub-fast" }, generatedAt: "2026-12-15T08:00:00.000Z" };
const input = {
  courseId: "qa-ac1-course",
  name: "QA AC1 课程",
  license: "CC BY 4.0",
  docs,
  chapters,
  nodes: [node("n1", "ch1", "d1", 1, 2), node("n2", "ch1", "d1", 3, 3), node("n3", "ch2", "d2", 1, 2)],
  edges,
  exams: [{ id: "exam-01", examId: "qa-exam", year: 2025, questionNo: "1", qtype: "short_answer", totalScore: 10, text: "QA 题目", allocations: [{ nodeId: "n1", share: 0.6, confidence: 0.9 }, { nodeId: "n2", share: 0.4, confidence: 0.8 }] }],
  scope: [{ id: "scope-1", rawText: "重点：知识点 n1、知识点 n3", matches: [{ nodeId: "n1", emphasis: "key" as const, confidence: 0.9 }, { nodeId: "n3", emphasis: "in" as const, confidence: 0.8 }] }],
  homework: [{ id: "hw-1", text: "练习 n2", nodeIds: ["n2"] }],
  signalSummary: { examCount: 1, hasScope: true, hasHomework: true, overallConfidence: "high" as const },
  referenceYear: 2026,
  scopeConfirmed: true,
  pipeline,
};

const result = assembleCourseGraph(input);
const parsed = CourseGraphSchema.parse(result.graph);
const safe = CourseGraphSchema.safeParse(result.graph);
const weightSum = parsed.nodes.reduce((sum, n) => sum + n.weight.value, 0);
const resultWeightSum = result.weightSum;
const roundTripEqual = JSON.stringify(JSON.parse(JSON.stringify(result.graph))) === JSON.stringify(result.graph);

let invalidRejected = false;
let invalidKind = "";
try {
  assembleCourseGraph({ ...input, nodes: [{ ...node("n-bad", "ch1", "d1", 1, 1), evidence: [] }] });
} catch (error) {
  invalidRejected = true;
  const issues = (error as { issues?: { path: string[]; message: string }[] }).issues ?? [];
  invalidKind = `${(error as Error).name}; path=${JSON.stringify(issues[0]?.path ?? [])}; message=${issues[0]?.message ?? ""}`;
}

const checks = {
  schemaSafeParseSuccess: safe.success,
  schemaVersion: parsed.schemaVersion,
  courseId: parsed.courseId,
  nodeCount: parsed.nodes.length,
  edgeCount: parsed.edges.length,
  examCount: parsed.exams.length,
  scopeCount: parsed.scope.length,
  homeworkCount: parsed.homework.length,
  allNodesHavePositiveMinutes: parsed.nodes.every((n) => n.minutes > 0),
  allNodesHaveEvidence: parsed.nodes.every((n) => n.evidence.length >= 1),
  weightSum,
  resultWeightSum,
  weightSumIs100: Math.abs(weightSum - 100) < 1e-9,
  pipelineMatchesInput: JSON.stringify(parsed.pipeline) === JSON.stringify(pipeline),
  resultPipelineMatchesInput: JSON.stringify(result.pipeline) === JSON.stringify(pipeline),
  jsonRoundTripEqual: roundTripEqual,
  invalidEvidenceGraphRejected: invalidRejected,
  invalidRejection: invalidKind,
};
console.log(JSON.stringify({
  checks,
  nodes: parsed.nodes.map((n) => ({ id: n.id, minutes: n.minutes, weight: n.weight })),
  pipeline: parsed.pipeline,
}, null, 2));
if (!safe.success || parsed.nodes.length !== 3 || !checks.weightSumIs100 || !checks.pipelineMatchesInput || !checks.invalidEvidenceGraphRejected) process.exitCode = 1;
EOF
echo "AC1_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "checks": {
    "schemaSafeParseSuccess": true,
    "schemaVersion": 2,
    "courseId": "qa-ac1-course",
    "nodeCount": 3,
    "edgeCount": 2,
    "examCount": 1,
    "scopeCount": 1,
    "homeworkCount": 1,
    "allNodesHavePositiveMinutes": true,
    "allNodesHaveEvidence": true,
    "weightSum": 99.99999999999997,
    "resultWeightSum": 99.99999999999997,
    "weightSumIs100": true,
    "pipelineMatchesInput": true,
    "resultPipelineMatchesInput": true,
    "jsonRoundTripEqual": true,
    "invalidEvidenceGraphRejected": true,
    "invalidRejection": "ZodError; path=[\"nodes\",0,\"evidence\"]; message=Too small: expected array to have >=1 items"
  },
  "nodes": [
    {
      "id": "n1",
      "minutes": 15,
      "weight": {
        "value": 65.68968052448027,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0.8644141527544271,
          "exam": 0.07866101279589113,
          "homework": 0,
          "outline": 0.0569248344496818
        }
      }
    },
    {
      "id": "n2",
      "minutes": 15,
      "weight": {
        "value": 2.1794005189723764,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0,
          "exam": 0.15806232815895546,
          "homework": 0.7561486175493695,
          "outline": 0.08578905429167519
        }
      }
    },
    {
      "id": "n3",
      "minutes": 15,
      "weight": {
        "value": 32.130918956547326,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0.8836206896551723,
          "exam": 0,
          "homework": 0,
          "outline": 0.11637931034482761
        }
      }
    }
  ],
  "pipeline": {
    "promptVersion": "qa-ac1-v1",
    "models": {
      "reasoning": "qa-stub",
      "fast": "qa-stub-fast"
    },
    "generatedAt": "2026-12-15T08:00:00.000Z"
  }
}
AC1_EXIT_CODE=0
```

**判定**：PASS。`CourseGraphSchema.parse` / `safeParse` 通过，3 节点、2 边、1 题、1 范围、1 作业均保留，`schemaVersion=2`，权重和 `99.99999999999997`（浮点误差内等于 100），`pipeline` 元信息与输入一致，空证据节点被 ZodError 以 `nodes.0.evidence` 拒绝。

### AC2

**执行命令（主场景：首调耗尽 / 预置耗尽 / 无节点 / 全待补）**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { runS7Pipeline, emptySignalSummary, ModelFailure } from "./packages/agent/src/index.ts";
import { CourseGraphSchema } from "./packages/schema/src/index.ts";

const pipeline = { promptVersion: "qa-ac2-v1", models: { reasoning: "qa-stub" }, generatedAt: "2026-12-15T08:10:00.000Z" };
const docs = [{ docId: "d1", name: "qa-deck.pptx", kind: "pptx" as const, pages: 2, sha256: "qa-ac2-sha", layoutMismatch: false }];
const chapters = [{ id: "ch1", title: "QA 章", order: 0 }];
const page = (n: number, blockId: string, text: string, blocks = true) => ({
  docId: "d1", page: n, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true,
  blocks: blocks ? [{ id: blockId, kind: "text" as const, role: "body" as const, order: 0, text }] : [],
});
const node = (id: string, from: number, to: number, evidenceBlocks: string[]) => ({
  id, chapterId: "ch1", title: `知识点 ${id}`, summary: `摘要 ${id}`, nodeType: "concept" as const, difficulty: 2 as const,
  pageSpan: { docId: "d1", from, to },
  evidence: evidenceBlocks.map((b) => ({ docId: "d1", page: from, blocks: [b] })),
  terms: [{ term: `术语${id}`, def: "定义" }],
});
const doc = { docId: "d1", page: 1, blocks: ["b1"] };

// Case A: existing valid + fallback nodes, budget exhausted on first S6 model call (3 exam questions + 2 scope segments queued)
const pagesA = [page(1, "b1", "第一页正文"), page(2, "b2", "第二页正文")];
let modelCallsA = 0;
const clientA = {
  async request() {
    modelCallsA += 1;
    throw new ModelFailure("TOKEN_BUDGET_EXCEEDED");
  },
};
const resultA = await runS7Pipeline({
  courseId: "qa-ac2-course",
  name: "QA AC2 课程",
  license: "CC0",
  docs,
  chapters,
  pages: pagesA,
  nodes: [
    node("n-valid", 1, 2, ["b1"]),
    node("n-fallback", 2, 2, ["missing-block"]),
  ],
  edges: [],
  signals: {
    examsText: "1. 解释第一页内容。\n2. 解释第二页内容。\n3. 比较两页内容。",
    scopeText: "重点掌握：第一页正文\n一般了解：第二页正文",
    homeworkText: "复习第一页正文",
    examId: "qa-exam",
    examYear: 2026,
  },
  referenceYear: 2026,
  pipeline,
  client: clientA,
  job: { courseId: "qa-ac2-course", jobId: "qa-ac2-job" },
});
const graphA = resultA.graph;
const schemaA = graphA ? CourseGraphSchema.safeParse(graphA) : { success: false };
const weightSumA = graphA ? graphA.nodes.reduce((s, n) => s + n.weight.value, 0) : 0;
const validNode = graphA?.nodes.find((n) => n.id === "n-valid");
const fallbackNode = graphA?.nodes.find((n) => n.id === "n-fallback");
const confirmationRatio = validNode && fallbackNode ? fallbackNode.weight.confidence / validNode.weight.confidence : null;

// Case A2: explicit budgetExhausted flag before any model call with valid nodes
let modelCallsA2 = 0;
const clientA2 = { async request() { modelCallsA2 += 1; throw new Error("SHOULD_NOT_BE_CALLED"); } };
const resultA2 = await runS7Pipeline({
  courseId: "qa-ac2-course2", name: "QA AC2 课程2", license: "CC0", docs, chapters,
  pages: [page(1, "b1", "第一页正文")],
  nodes: [node("n-solo", 1, 1, ["b1"])],
  edges: [],
  signals: { examsText: "1. 解释第一页内容。", examId: "qa-exam", examYear: 2026 },
  referenceYear: 2026, pipeline, client: clientA2, budgetExhausted: true,
  job: { courseId: "qa-ac2-course2", jobId: "qa-ac2-job2" },
});
const graphA2 = resultA2.graph;
const schemaA2 = graphA2 ? CourseGraphSchema.safeParse(graphA2) : { success: false };
const weightSumA2 = graphA2 ? graphA2.nodes.reduce((s, n) => s + n.weight.value, 0) : 0;

// Case B1: no nodes at all
let modelCallsB1 = 0;
const clientB1 = { async request() { modelCallsB1 += 1; throw new Error("SHOULD_NOT_BE_CALLED"); } };
const resultB1 = await runS7Pipeline({
  courseId: "qa-ac2-empty", name: "QA AC2 空", license: "CC0", docs, chapters,
  nodes: [], signals: { examsText: "1. 解释第一页内容。" }, referenceYear: 2026, pipeline,
  client: clientB1, job: { courseId: "qa-ac2-empty", jobId: "qa-ac2-empty-job" },
});

// Case B2: nodes exist only on an empty page -> all pending
let modelCallsB2 = 0;
const clientB2 = { async request() { modelCallsB2 += 1; throw new Error("SHOULD_NOT_BE_CALLED"); } };
const resultB2 = await runS7Pipeline({
  courseId: "qa-ac2-pending", name: "QA AC2 待补", license: "CC0", docs, chapters,
  pages: [page(1, "b1", "", false)],
  nodes: [node("n-pending", 1, 1, ["ghost"])],
  edges: [], signals: { examsText: "1. 解释第一页内容。" }, referenceYear: 2026, pipeline,
  client: clientB2, job: { courseId: "qa-ac2-pending", jobId: "qa-ac2-pending-job" },
});

const checks = {
  caseA_modelCallsIsOne: modelCallsA === 1,
  caseA_published: resultA.status === "published" && resultA.published === true && graphA !== undefined,
  caseA_schemaPasses: schemaA.success === true,
  caseA_nonEmpty: (graphA?.nodes.length ?? 0) === 2,
  caseA_nodeIds: graphA?.nodes.map((n) => n.id),
  caseA_fallbackEvidenceRebookedToB2: JSON.stringify(fallbackNode?.evidence) === JSON.stringify([{ docId: "d1", page: 2, blocks: ["b2"] }]),
  caseA_fallbackConfidenceRatio: confirmationRatio,
  caseA_confidenceAdjustedBy0_8: confirmationRatio !== null && Math.abs(confirmationRatio - 0.8) < 1e-9,
  caseA_weightSum: weightSumA,
  caseA_resultWeightSum: resultA.weightSum,
  caseA_weightSumIs100: Math.abs(weightSumA - 100) < 1e-9 && resultA.weightSum !== undefined && Math.abs(resultA.weightSum - 100) < 1e-9,
  caseA_hasBudgetWarning: resultA.warnings.some((w) => w.includes("TOKEN_BUDGET_EXCEEDED")),
  caseA_warnings: resultA.warnings,
  caseA_signalsFallbackEmpty: (graphA?.exams.length ?? -1) === 0 && (graphA?.scope.length ?? -1) === 0 && (graphA?.homework.length ?? -1) === 0,
  caseA_signalSummaryLow: JSON.stringify(graphA?.signalSummary) === JSON.stringify(emptySignalSummary()),
  caseA_allSharesOutline: graphA?.nodes.every((n) => JSON.stringify(n.weight.shares) === JSON.stringify({ scope: 0, exam: 0, homework: 0, outline: 1 })) ?? false,
  caseA_pipelineMetadata: JSON.stringify(graphA?.pipeline) === JSON.stringify(pipeline),
  caseA_stats: resultA.stats,
  caseA2_modelCallsZero: modelCallsA2 === 0,
  caseA2_published: resultA2.status === "published" && resultA2.published === true && graphA2 !== undefined,
  caseA2_schemaPasses: schemaA2.success === true,
  caseA2_weightSum: weightSumA2,
  caseA2_weightSumIs100: Math.abs(weightSumA2 - 100) < 1e-9,
  caseA2_hasBudgetWarning: resultA2.warnings.some((w) => w.includes("TOKEN_BUDGET_EXCEEDED")),
  caseA2_stats: resultA2.stats,
  caseB1_statusFailed: resultB1.status === "failed" && resultB1.published === false,
  caseB1_noGraph: resultB1.graph === undefined,
  caseB1_failure: resultB1.failure,
  caseB1_modelCallsZero: modelCallsB1 === 0,
  caseB1_warning: resultB1.warnings.some((w) => w.includes("没有可交付")),
  caseB2_statusFailed: resultB2.status === "failed" && resultB2.published === false,
  caseB2_noGraph: resultB2.graph === undefined,
  caseB2_failure: resultB2.failure,
  caseB2_pendingNodes: resultB2.pendingNodes.map((p) => p.id),
  caseB2_modelCallsZero: modelCallsB2 === 0,
  caseB2_warning: resultB2.warnings.some((w) => w.includes("待补")),
};
console.log(JSON.stringify({
  caseA_graphNodes: graphA?.nodes.map((n) => ({ id: n.id, evidence: n.evidence, weight: n.weight, minutes: n.minutes })),
  caseA_graphSignalSummary: graphA?.signalSummary,
  caseA2_graphNodes: graphA2?.nodes.map((n) => ({ id: n.id, weight: n.weight })),
  caseA2_warnings: resultA2.warnings,
  caseB1_warnings: resultB1.warnings,
  caseB2_warnings: resultB2.warnings,
  checks,
}, null, 2));
const required = [
  checks.caseA_modelCallsIsOne, checks.caseA_published, checks.caseA_schemaPasses, checks.caseA_nonEmpty,
  checks.caseA_fallbackEvidenceRebookedToB2, checks.caseA_confidenceAdjustedBy0_8, checks.caseA_weightSumIs100,
  checks.caseA_hasBudgetWarning, checks.caseA_signalsFallbackEmpty, checks.caseA_signalSummaryLow,
  checks.caseA_allSharesOutline, checks.caseA_pipelineMetadata, checks.caseA2_modelCallsZero,
  checks.caseA2_published, checks.caseA2_schemaPasses, checks.caseA2_weightSumIs100,
  checks.caseA2_hasBudgetWarning, checks.caseB1_statusFailed, checks.caseB1_noGraph,
  checks.caseB1_modelCallsZero, checks.caseB1_warning, checks.caseB2_statusFailed, checks.caseB2_noGraph,
  checks.caseB2_modelCallsZero, checks.caseB2_warning,
];
if (!required.every(Boolean)) process.exitCode = 1;
EOF
echo "AC2_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "caseA_graphNodes": [
    {
      "id": "n-valid",
      "evidence": [
        {
          "docId": "d1",
          "page": 1,
          "blocks": [
            "b1"
          ]
        }
      ],
      "weight": {
        "value": 66.66666666666666,
        "confidence": 0.03461538461538461,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      },
      "minutes": 15
    },
    {
      "id": "n-fallback",
      "evidence": [
        {
          "docId": "d1",
          "page": 2,
          "blocks": [
            "b2"
          ]
        }
      ],
      "weight": {
        "value": 33.33333333333333,
        "confidence": 0.02769230769230769,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      },
      "minutes": 15
    }
  ],
  "caseA_graphSignalSummary": {
    "examCount": 0,
    "hasScope": false,
    "hasHomework": false,
    "overallConfidence": "low"
  },
  "caseA2_graphNodes": [
    {
      "id": "n-solo",
      "weight": {
        "value": 100,
        "confidence": 0.03461538461538461,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      }
    }
  ],
  "caseA2_warnings": [
    "S7: TOKEN_BUDGET_EXCEEDED，停止后续模型调用，跳过 S6 信号并用大纲兜底发布",
    "EXAM_UNAVAILABLE",
    "HOMEWORK_UNAVAILABLE",
    "S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
  ],
  "caseB1_warnings": [
    "S7: 没有可交付的有效节点，已记录失败/待补，不发布图谱"
  ],
  "caseB2_warnings": [
    "S5: 节点 n-pending（知识点 n-pending）在文档 d1 第 1-1 页内无真实依据，标记待补并不发布",
    "S7: 1 个节点无有效依据，没有可交付节点，已记录待补且不发布图谱"
  ],
  "checks": {
    "caseA_modelCallsIsOne": true,
    "caseA_published": true,
    "caseA_schemaPasses": true,
    "caseA_nonEmpty": true,
    "caseA_nodeIds": [
      "n-valid",
      "n-fallback"
    ],
    "caseA_fallbackEvidenceRebookedToB2": true,
    "caseA_fallbackConfidenceRatio": 0.8,
    "caseA_confidenceAdjustedBy0_8": true,
    "caseA_weightSum": 99.99999999999999,
    "caseA_resultWeightSum": 99.99999999999999,
    "caseA_weightSumIs100": true,
    "caseA_hasBudgetWarning": true,
    "caseA_warnings": [
      "S5: 节点 n-fallback（知识点 n-fallback）证据无效，已回退绑定到 d1 第 2 页块 b2，后续权重计算需降低 weight.confidence（回退系数 0.8）",
      "S7: TOKEN_BUDGET_EXCEEDED，停止后续模型调用，跳过 S6 信号并用大纲兜底发布",
      "EXAM_UNAVAILABLE",
      "HOMEWORK_UNAVAILABLE",
      "S7: 2 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ],
    "caseA_signalsFallbackEmpty": true,
    "caseA_signalSummaryLow": true,
    "caseA_allSharesOutline": true,
    "caseA_pipelineMetadata": true,
    "caseA_stats": {
      "inputNodeCount": 2,
      "publishedNodeCount": 2,
      "llmCalls": 1,
      "budgetExceeded": true
    },
    "caseA2_modelCallsZero": true,
    "caseA2_published": true,
    "caseA2_schemaPasses": true,
    "caseA2_weightSum": 100,
    "caseA2_weightSumIs100": true,
    "caseA2_hasBudgetWarning": true,
    "caseA2_stats": {
      "inputNodeCount": 1,
      "publishedNodeCount": 1,
      "llmCalls": 0,
      "budgetExceeded": true
    },
    "caseB1_statusFailed": true,
    "caseB1_noGraph": true,
    "caseB1_failure": {
      "code": "NO_VALID_NODES",
      "message": "S7: 没有可交付的有效节点，已记录失败/待补，不发布图谱",
      "pendingNodeIds": []
    },
    "caseB1_modelCallsZero": true,
    "caseB1_warning": true,
    "caseB2_statusFailed": true,
    "caseB2_noGraph": true,
    "caseB2_failure": {
      "code": "NO_VALID_NODES",
      "message": "S7: 1 个节点无有效依据，没有可交付节点，已记录待补且不发布图谱",
      "pendingNodeIds": [
        "n-pending"
      ]
    },
    "caseB2_pendingNodes": [
      "n-pending"
    ],
    "caseB2_modelCallsZero": true,
    "caseB2_warning": true
  }
}
AC2_EXIT_CODE=0
```

**执行命令（补充：第 1 题模型调用成功后第 2 题耗尽配额）**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { runS7Pipeline, ModelFailure, emptySignalSummary } from "./packages/agent/src/index.ts";
import { CourseGraphSchema } from "./packages/schema/src/index.ts";

const pipeline = { promptVersion: "qa-ac2b", models: { reasoning: "qa-stub" }, generatedAt: "2026-12-15T08:12:00.000Z" };
const docs = [{ docId: "d1", name: "qa.pptx", kind: "pptx" as const, pages: 1, sha256: "s", layoutMismatch: false }];
const chapters = [{ id: "ch1", title: "章", order: 0 }];
const pages = [{ docId: "d1", page: 1, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b1", kind: "text" as const, role: "body" as const, order: 0, text: "第一页正文" }] }];
const nodes = [{ id: "n-a", chapterId: "ch1", title: "路由转发", summary: "s", nodeType: "concept" as const, difficulty: 2 as const, pageSpan: { docId: "d1", from: 1, to: 1 }, evidence: [{ docId: "d1", page: 1, blocks: ["b1"] }], terms: [] }];
const callLog: string[] = [];
const client = {
  async request(scope: { stepKey: string }) {
    callLog.push(scope.stepKey);
    if (scope.stepKey === "S6:exam:1") {
      return { data: { allocations: [{ nodeId: "n-a", share: 1, confidence: 0.95 }] }, model: "stub", usage: { promptTokens: 10, completionTokens: 2 }, latencyMs: 0 };
    }
    throw new ModelFailure("TOKEN_BUDGET_EXCEEDED");
  },
};
const result = await runS7Pipeline({
  courseId: "qa-ac2b", name: "QA AC2b", license: "CC0", docs, chapters, pages, nodes, edges: [],
  signals: {
    examsText: "1. 第一题路由转发?\n2. 第二题路由转发?\n3. 第三题路由转发?",
    scopeText: "重点掌握：路由转发\n一般了解：路由转发",
    homeworkText: "复习路由转发",
    examId: "qa", examYear: 2026,
  },
  referenceYear: 2026, pipeline, client, job: { courseId: "qa-ac2b", jobId: "qa-ac2b-job" },
});
const graph = result.graph;
const wsum = graph?.nodes.reduce((s, n) => s + n.weight.value, 0) ?? 0;
const checks = {
  underlyingModelCalls: callLog.length,
  underlyingCallStepKeys: callLog,
  stoppedAfterBudgetError: callLog.length === 2 && callLog[0] === "S6:exam:1" && callLog[1] === "S6:exam:2",
  published: result.status === "published" && result.published === true && graph !== undefined,
  schemaPasses: graph !== undefined && CourseGraphSchema.safeParse(graph).success === true,
  graphNodeCount: graph?.nodes.length,
  weightSum: wsum,
  weightSumIs100: Math.abs(wsum - 100) < 1e-9,
  budgetWarning: result.warnings.some((w) => w.includes("TOKEN_BUDGET_EXCEEDED")),
  partialSignalsDiscarded: (graph?.exams.length ?? -1) === 0 && (graph?.scope.length ?? -1) === 0 && (graph?.homework.length ?? -1) === 0,
  signalSummary: graph?.signalSummary,
  allOutlineShares: graph?.nodes.every((n) => n.weight.shares.outline === 1) ?? false,
  stats: result.stats,
};
console.log(JSON.stringify({
  callLog,
  checks,
  warnings: result.warnings,
  signalSummaryExpectedLow: emptySignalSummary(),
}, null, 2));
const required = [
  checks.stoppedAfterBudgetError, checks.published, checks.schemaPasses, checks.graphNodeCount === 1,
  checks.weightSumIs100, checks.budgetWarning, checks.partialSignalsDiscarded, checks.allOutlineShares,
];
if (!required.every(Boolean)) process.exitCode = 1;
EOF
echo "AC2_MIDRUN_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "callLog": [
    "S6:exam:1",
    "S6:exam:2"
  ],
  "checks": {
    "underlyingModelCalls": 2,
    "underlyingCallStepKeys": [
      "S6:exam:1",
      "S6:exam:2"
    ],
    "stoppedAfterBudgetError": true,
    "published": true,
    "schemaPasses": true,
    "graphNodeCount": 1,
    "weightSum": 100,
    "weightSumIs100": true,
    "budgetWarning": true,
    "partialSignalsDiscarded": true,
    "signalSummary": {
      "examCount": 0,
      "hasScope": false,
      "hasHomework": false,
      "overallConfidence": "low"
    },
    "allOutlineShares": true,
    "stats": {
      "inputNodeCount": 1,
      "publishedNodeCount": 1,
      "llmCalls": 2,
      "budgetExceeded": true
    }
  },
  "warnings": [
    "S7: TOKEN_BUDGET_EXCEEDED，停止后续模型调用，跳过 S6 信号并用大纲兜底发布",
    "EXAM_UNAVAILABLE",
    "HOMEWORK_UNAVAILABLE",
    "S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
  ],
  "signalSummaryExpectedLow": {
    "examCount": 0,
    "hasScope": false,
    "hasHomework": false,
    "overallConfidence": "low"
  }
}
AC2_MIDRUN_EXIT_CODE=0
```

**判定**：PASS。已有有效节点时，无论是首个模型调用即耗尽配额（底层仅 1 次调用），还是第 1 题成功、第 2 题耗尽配额（底层仅 2 次调用，后续范围/作业模型调用均不再发生），S7 都停止后续模型调用、丢弃不完整 S6 信号并以大纲兜底交付合法非空图谱：通过 schema、权重和分别为 `99.99999999999999` 与 `100`、带 `TOKEN_BUDGET_EXCEEDED` 告警、S5 回退置信度系数 0.8 仍生效。无节点和全待补两种早期失败均 `status=failed`、`published=false`、`graph` 不存在并记录失败/待补原因，不报告可用图。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { settleJobS12, tempObjectPrefix } from "./packages/agent/src/index.ts";

class QAStore {
  keys = new Set<string>();
  deleteCalls: string[][] = [];
  async listKeys(prefix: string): Promise<string[]> {
    void prefix;
    // Returns ALL keys to prove settlement itself filters to the exact task prefix.
    return [...this.keys].sort();
  }
  async deleteKeys(keys: readonly string[]): Promise<void> {
    this.deleteCalls.push([...keys]);
    for (const key of keys) this.keys.delete(key);
  }
}

const store = new QAStore();
for (const key of [
  "courses/c-qa/graph.json",
  "courses/c-qa/audio/n-1.mp3",
  "courses/c-qa/render/d-1.pdf",
  "courses/c-other/graph.json",
  "tmp/jobs/job-qa-7/s1/raw.tmp",
  "tmp/jobs/job-qa-7/s3/partial.json",
  "tmp/jobs/job-qa-7/s12/ledger.tmp",
  "tmp/jobs/job-qa-70/keep.tmp",
  "tmp/jobs/job-qa-7-extra/keep.tmp",
  "tmp/jobs/job-other/s1/other.tmp",
  "tmp/jobs/job-qa-7",
]) store.keys.add(key);
const before = [...store.keys].sort();
const events: unknown[] = [];
let keysAtEmit: string[] = [];
const result = await settleJobS12({
  courseId: "c-qa",
  jobId: "job-qa-7",
  ledger: [{ stage: "S3", promptTokens: 10, completionTokens: 2 }],
  objects: store,
  stats: { nodes: 3 },
  settledAt: "2026-12-15T08:20:00.000Z",
  emitEvent: (event) => {
    keysAtEmit = [...store.keys].sort();
    events.push(event);
  },
});
const after = [...store.keys].sort();
const expectedDeleted = [
  "tmp/jobs/job-qa-7/s1/raw.tmp",
  "tmp/jobs/job-qa-7/s12/ledger.tmp",
  "tmp/jobs/job-qa-7/s3/partial.json",
].sort();
const expectedRemaining = [
  "courses/c-other/graph.json",
  "courses/c-qa/audio/n-1.mp3",
  "courses/c-qa/graph.json",
  "courses/c-qa/render/d-1.pdf",
  "tmp/jobs/job-other/s1/other.tmp",
  "tmp/jobs/job-qa-7",
  "tmp/jobs/job-qa-7-extra/keep.tmp",
  "tmp/jobs/job-qa-70/keep.tmp",
].sort();

const again = await settleJobS12({
  courseId: "c-qa",
  jobId: "job-qa-7",
  ledger: [],
  objects: store,
});

const failEvents: unknown[] = [];
let failError = "";
try {
  await settleJobS12({
    courseId: "c-qa",
    jobId: "job-qa-7",
    ledger: [],
    objects: {
      async listKeys() { return ["tmp/jobs/job-qa-7/still.tmp"]; },
      async deleteKeys() { throw new Error("QA_STORAGE_DOWN"); },
    },
    emitEvent: (event) => { failEvents.push(event); },
  });
} catch (error) {
  failError = error instanceof Error ? error.message : String(error);
}

const invalidIds = ["", ".", "..", "../escape", "a/b", "a\\b"];
const invalidResults = invalidIds.map((id) => {
  try { return { id, accepted: true, prefix: tempObjectPrefix(id) }; }
  catch { return { id, accepted: false }; }
});

const checks = {
  prefix: result.cleanup.prefix,
  tempObjectPrefixValue: tempObjectPrefix("job-qa-7") === "tmp/jobs/job-qa-7/",
  deletedKeysMatch: JSON.stringify(result.cleanup.deletedKeys) === JSON.stringify(expectedDeleted),
  deletedCount: result.cleanup.deletedCount,
  remainingKeysEmpty: JSON.stringify(result.cleanup.remainingKeys) === "[]",
  beforeCount: before.length,
  afterKeys: after,
  afterEqualsExpectedPreserved: JSON.stringify(after) === JSON.stringify(expectedRemaining),
  formalArtifactsPreserved: ["courses/c-qa/graph.json", "courses/c-qa/audio/n-1.mp3", "courses/c-qa/render/d-1.pdf", "courses/c-other/graph.json"].every((k) => store.keys.has(k)),
  controlTaskObjectsPreserved: ["tmp/jobs/job-qa-70/keep.tmp", "tmp/jobs/job-qa-7-extra/keep.tmp", "tmp/jobs/job-other/s1/other.tmp", "tmp/jobs/job-qa-7"].every((k) => store.keys.has(k)),
  taskTempsRemoved: expectedDeleted.every((k) => !store.keys.has(k)),
  doneEmittedOnlyAfterCleanup: JSON.stringify(keysAtEmit) === JSON.stringify(after),
  eventCount: events.length,
  eventEqualsResultDoneEvent: events.length === 1 && JSON.stringify(events[0]) === JSON.stringify(result.doneEvent),
  doneEventType: result.doneEvent.type,
  settledAt: result.settledAt,
  secondCallDeleted: again.cleanup.deletedKeys,
  secondCallDeletedCount: again.cleanup.deletedCount,
  deleteCallsTotalAfterSecond: store.deleteCalls.length,
  secondCallPreservedCount: [...store.keys].sort().length,
  deleteFailureThrown: failError === "QA_STORAGE_DOWN",
  deleteFailureNoDoneEvent: failEvents.length === 0,
  invalidJobIdsRejected: invalidResults.every((r) => r.accepted === false),
};
console.log(JSON.stringify({
  before,
  deletedKeys: result.cleanup.deletedKeys,
  afterKeys: after,
  keysAtEmit,
  doneEvent: result.doneEvent,
  againCleanup: again.cleanup,
  deleteFailure: { error: failError, emittedEvents: failEvents.length },
  invalidJobIdProbe: invalidResults,
  checks,
}, null, 2));
const required = [
  checks.tempObjectPrefixValue, checks.deletedKeysMatch, checks.deletedCount === 3,
  checks.remainingKeysEmpty, checks.afterEqualsExpectedPreserved, checks.formalArtifactsPreserved,
  checks.controlTaskObjectsPreserved, checks.taskTempsRemoved, checks.doneEmittedOnlyAfterCleanup,
  checks.eventEqualsResultDoneEvent, checks.doneEventType === "done",
  checks.secondCallDeletedCount === 0, checks.deleteCallsTotalAfterSecond === 1,
  checks.deleteFailureThrown, checks.deleteFailureNoDoneEvent, checks.invalidJobIdsRejected,
];
if (!required.every(Boolean)) process.exitCode = 1;
EOF
echo "AC3_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "before": [
    "courses/c-other/graph.json",
    "courses/c-qa/audio/n-1.mp3",
    "courses/c-qa/graph.json",
    "courses/c-qa/render/d-1.pdf",
    "tmp/jobs/job-other/s1/other.tmp",
    "tmp/jobs/job-qa-7",
    "tmp/jobs/job-qa-7-extra/keep.tmp",
    "tmp/jobs/job-qa-7/s1/raw.tmp",
    "tmp/jobs/job-qa-7/s12/ledger.tmp",
    "tmp/jobs/job-qa-7/s3/partial.json",
    "tmp/jobs/job-qa-70/keep.tmp"
  ],
  "deletedKeys": [
    "tmp/jobs/job-qa-7/s1/raw.tmp",
    "tmp/jobs/job-qa-7/s12/ledger.tmp",
    "tmp/jobs/job-qa-7/s3/partial.json"
  ],
  "afterKeys": [
    "courses/c-other/graph.json",
    "courses/c-qa/audio/n-1.mp3",
    "courses/c-qa/graph.json",
    "courses/c-qa/render/d-1.pdf",
    "tmp/jobs/job-other/s1/other.tmp",
    "tmp/jobs/job-qa-7",
    "tmp/jobs/job-qa-7-extra/keep.tmp",
    "tmp/jobs/job-qa-70/keep.tmp"
  ],
  "keysAtEmit": [
    "courses/c-other/graph.json",
    "courses/c-qa/audio/n-1.mp3",
    "courses/c-qa/graph.json",
    "courses/c-qa/render/d-1.pdf",
    "tmp/jobs/job-other/s1/other.tmp",
    "tmp/jobs/job-qa-7",
    "tmp/jobs/job-qa-7-extra/keep.tmp",
    "tmp/jobs/job-qa-70/keep.tmp"
  ],
  "doneEvent": {
    "type": "done",
    "payload": {
      "courseId": "c-qa",
      "stats": {
        "nodes": 3
      },
      "cost": {
        "tokens": 12,
        "chars": 0
      }
    }
  },
  "againCleanup": {
    "prefix": "tmp/jobs/job-qa-7/",
    "deletedKeys": [],
    "deletedCount": 0,
    "remainingKeys": []
  },
  "deleteFailure": {
    "error": "QA_STORAGE_DOWN",
    "emittedEvents": 0
  },
  "invalidJobIdProbe": [
    {
      "id": "",
      "accepted": false
    },
    {
      "id": ".",
      "accepted": false
    },
    {
      "id": "..",
      "accepted": false
    },
    {
      "id": "../escape",
      "accepted": false
    },
    {
      "id": "a/b",
      "accepted": false
    },
    {
      "id": "a\\b",
      "accepted": false
    }
  ],
  "checks": {
    "prefix": "tmp/jobs/job-qa-7/",
    "tempObjectPrefixValue": true,
    "deletedKeysMatch": true,
    "deletedCount": 3,
    "remainingKeysEmpty": true,
    "beforeCount": 11,
    "afterKeys": [
      "courses/c-other/graph.json",
      "courses/c-qa/audio/n-1.mp3",
      "courses/c-qa/graph.json",
      "courses/c-qa/render/d-1.pdf",
      "tmp/jobs/job-other/s1/other.tmp",
      "tmp/jobs/job-qa-7",
      "tmp/jobs/job-qa-7-extra/keep.tmp",
      "tmp/jobs/job-qa-70/keep.tmp"
    ],
    "afterEqualsExpectedPreserved": true,
    "formalArtifactsPreserved": true,
    "controlTaskObjectsPreserved": true,
    "taskTempsRemoved": true,
    "doneEmittedOnlyAfterCleanup": true,
    "eventCount": 1,
    "eventEqualsResultDoneEvent": true,
    "doneEventType": "done",
    "settledAt": "2026-12-15T08:20:00.000Z",
    "secondCallDeleted": [],
    "secondCallDeletedCount": 0,
    "deleteCallsTotalAfterSecond": 1,
    "secondCallPreservedCount": 8,
    "deleteFailureThrown": true,
    "deleteFailureNoDoneEvent": true,
    "invalidJobIdsRejected": true
  }
}
AC3_EXIT_CODE=0
```

**判定**：PASS。本任务前缀 `tmp/jobs/job-qa-7/` 下 3 个临时对象被完整列出并删除（`deletedCount=3`、`remainingKeys=[]`、`taskTempsRemoved=true`）；4 个 `courses/...` 正式产物对象与 4 个对照对象（`job-qa-7-extra/`、`job-qa-70/`、`job-other/`、无斜杠 `tmp/jobs/job-qa-7`）在结算后全部保留，说明前缀匹配按完整任务路径隔离而非宽松 `startsWith('tmp/jobs/job-qa-7')`。`keysAtEmit` 与清理后 store 完全一致，确认 `done` 在清理后发出；第二次调用 `deletedCount=0` 且未追加删除调用（幂等）；存储删除抛错时不发 `done`；空、`.`、`..`、路径穿越、斜杠与反斜杠 jobId 均被拒绝。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { settleJobS12 } from "./packages/agent/src/index.ts";
import type { S12DoneEvent, S12LedgerEntry } from "./packages/agent/src/index.ts";

const ledger: S12LedgerEntry[] = [
  { stage: "S3", promptTokens: 1500, completionTokens: 400 },
  { stage: "S3", promptTokens: 1600, completionTokens: 450, retry: true },
  { stage: "S3", promptTokens: 2000, completionTokens: 500, cacheHit: true },
  { stage: "S4", promptTokens: 2400, completionTokens: 700 },
  { stage: "S4", promptTokens: 2400, completionTokens: 700, retry: true },
  { stage: "S6", promptTokens: 900, completionTokens: 120 },
  { stage: "S8", promptTokens: 3000, completionTokens: 800 },
  { stage: "S8", promptTokens: 3100, completionTokens: 850, retry: true },
  { stage: "S10", characters: 480 },
  { stage: "S10", characters: 480, retry: true },
  { stage: "S10", characters: 480, cacheHit: true },
  { stage: "S11", characters: 1250 },
  { stage: "S11", characters: 1250, cacheHit: true },
  { stage: "S11", characters: 300, retry: true },
];

// Independent recomputation from the raw ledger (no implementation helpers).
let expectedPrompt = 0, expectedCompletion = 0, expectedChars = 0, expectedEntries = 0, expectedRetries = 0, expectedCacheHits = 0;
const expectedByStage: Record<string, { promptTokens: number; completionTokens: number; tokens: number; characters: number; entries: number; retries: number; cacheHits: number }> = {};
for (const row of ledger) {
  const stage = row.stage.trim();
  const bucket = expectedByStage[stage] ?? (expectedByStage[stage] = { promptTokens: 0, completionTokens: 0, tokens: 0, characters: 0, entries: 0, retries: 0, cacheHits: 0 });
  if (row.cacheHit === true) {
    expectedCacheHits += 1;
    bucket.cacheHits += 1;
    continue;
  }
  const p = row.promptTokens ?? 0, c = row.completionTokens ?? 0, ch = row.characters ?? 0;
  expectedPrompt += p; expectedCompletion += c; expectedChars += ch; expectedEntries += 1;
  bucket.promptTokens += p; bucket.completionTokens += c; bucket.characters += ch; bucket.entries += 1;
  if (row.retry === true) { expectedRetries += 1; bucket.retries += 1; }
}
for (const bucket of Object.values(expectedByStage)) bucket.tokens = bucket.promptTokens + bucket.completionTokens;
const expectedTotalTokens = expectedPrompt + expectedCompletion;
const sortedStageKeys = Object.keys(expectedByStage).sort();
const sortedExpectedByStage = Object.fromEntries(sortedStageKeys.map((k) => [k, expectedByStage[k]]));

const events: S12DoneEvent[] = [];
const stats = { nodes: 9, lectures: 9, quizItems: 18, audioAssets: 9 };
const result = await settleJobS12({
  courseId: "c-qa-ac4",
  jobId: "job-qa-ac4",
  ledger,
  stats,
  settledAt: "2026-12-15T08:30:00.000Z",
  emitEvent: (event) => { events.push(event); },
});

// Totals if cache-hit rows were wrongly included, shown to prove the cache-hit exclusion is observable.
const tokensIfCacheIncluded = ledger.reduce((s, r) => s + (r.promptTokens ?? 0) + (r.completionTokens ?? 0), 0);
const charsIfCacheIncluded = ledger.reduce((s, r) => s + (r.characters ?? 0), 0);

const checks = {
  stage: result.stage,
  final: result.final,
  settledAt: result.settledAt,
  tokensEqualIndependent: JSON.stringify(result.usage.tokens) === JSON.stringify({ prompt: expectedPrompt, completion: expectedCompletion, total: expectedTotalTokens }),
  charactersEqualIndependent: result.usage.characters === expectedChars,
  entriesEqualIndependent: result.usage.entries === expectedEntries,
  retriesEqualIndependent: result.usage.retries === expectedRetries,
  cacheHitsEqualIndependent: result.usage.cacheHits === expectedCacheHits,
  byStageEqualIndependent: JSON.stringify(result.usage.byStage) === JSON.stringify(sortedExpectedByStage),
  doneEventMatches: JSON.stringify(result.doneEvent) === JSON.stringify({
    type: "done",
    payload: { courseId: "c-qa-ac4", stats, cost: { tokens: expectedTotalTokens, chars: expectedChars } },
  }),
  emittedOnceEqual: events.length === 1 && JSON.stringify(events[0]) === JSON.stringify(result.doneEvent),
};
console.log(JSON.stringify({
  ledgerRows: ledger.length,
  independentExpected: {
    tokens: { prompt: expectedPrompt, completion: expectedCompletion, total: expectedTotalTokens },
    characters: expectedChars,
    entries: expectedEntries,
    retries: expectedRetries,
    cacheHits: expectedCacheHits,
    byStage: sortedExpectedByStage,
  },
  actualUsage: result.usage,
  doneEvent: result.doneEvent,
  emittedEventCount: events.length,
  cacheHitVisibility: { tokensIfCacheIncluded, charsIfCacheIncluded, actualTokens: result.usage.tokens.total, actualChars: result.usage.characters },
  cleanup: result.cleanup,
  checks,
}, null, 2));
const required = [
  checks.stage === "S12", checks.final === true, checks.settledAt === "2026-12-15T08:30:00.000Z",
  checks.tokensEqualIndependent, checks.charactersEqualIndependent, checks.entriesEqualIndependent,
  checks.retriesEqualIndependent, checks.cacheHitsEqualIndependent, checks.byStageEqualIndependent,
  checks.doneEventMatches, checks.emittedOnceEqual,
];
if (!required.every(Boolean)) process.exitCode = 1;
EOF
echo "AC4_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "ledgerRows": 14,
  "independentExpected": {
    "tokens": {
      "prompt": 14900,
      "completion": 4020,
      "total": 18920
    },
    "characters": 2510,
    "entries": 11,
    "retries": 5,
    "cacheHits": 3,
    "byStage": {
      "S10": {
        "promptTokens": 0,
        "completionTokens": 0,
        "tokens": 0,
        "characters": 960,
        "entries": 2,
        "retries": 1,
        "cacheHits": 1
      },
      "S11": {
        "promptTokens": 0,
        "completionTokens": 0,
        "tokens": 0,
        "characters": 1550,
        "entries": 2,
        "retries": 1,
        "cacheHits": 1
      },
      "S3": {
        "promptTokens": 3100,
        "completionTokens": 850,
        "tokens": 3950,
        "characters": 0,
        "entries": 2,
        "retries": 1,
        "cacheHits": 1
      },
      "S4": {
        "promptTokens": 4800,
        "completionTokens": 1400,
        "tokens": 6200,
        "characters": 0,
        "entries": 2,
        "retries": 1,
        "cacheHits": 0
      },
      "S6": {
        "promptTokens": 900,
        "completionTokens": 120,
        "tokens": 1020,
        "characters": 0,
        "entries": 1,
        "retries": 0,
        "cacheHits": 0
      },
      "S8": {
        "promptTokens": 6100,
        "completionTokens": 1650,
        "tokens": 7750,
        "characters": 0,
        "entries": 2,
        "retries": 1,
        "cacheHits": 0
      }
    }
  },
  "actualUsage": {
    "tokens": {
      "prompt": 14900,
      "completion": 4020,
      "total": 18920
    },
    "characters": 2510,
    "entries": 11,
    "retries": 5,
    "cacheHits": 3,
    "byStage": {
      "S10": {
        "promptTokens": 0,
        "completionTokens": 0,
        "tokens": 0,
        "characters": 960,
        "entries": 2,
        "retries": 1,
        "cacheHits": 1
      },
      "S11": {
        "promptTokens": 0,
        "completionTokens": 0,
        "tokens": 0,
        "characters": 1550,
        "entries": 2,
        "retries": 1,
        "cacheHits": 1
      },
      "S3": {
        "promptTokens": 3100,
        "completionTokens": 850,
        "tokens": 3950,
        "characters": 0,
        "entries": 2,
        "retries": 1,
        "cacheHits": 1
      },
      "S4": {
        "promptTokens": 4800,
        "completionTokens": 1400,
        "tokens": 6200,
        "characters": 0,
        "entries": 2,
        "retries": 1,
        "cacheHits": 0
      },
      "S6": {
        "promptTokens": 900,
        "completionTokens": 120,
        "tokens": 1020,
        "characters": 0,
        "entries": 1,
        "retries": 0,
        "cacheHits": 0
      },
      "S8": {
        "promptTokens": 6100,
        "completionTokens": 1650,
        "tokens": 7750,
        "characters": 0,
        "entries": 2,
        "retries": 1,
        "cacheHits": 0
      }
    }
  },
  "doneEvent": {
    "type": "done",
    "payload": {
      "courseId": "c-qa-ac4",
      "stats": {
        "nodes": 9,
        "lectures": 9,
        "quizItems": 18,
        "audioAssets": 9
      },
      "cost": {
        "tokens": 18920,
        "chars": 2510
      }
    }
  },
  "emittedEventCount": 1,
  "cacheHitVisibility": {
    "tokensIfCacheIncluded": 21420,
    "charsIfCacheIncluded": 4240,
    "actualTokens": 18920,
    "actualChars": 2510
  },
  "cleanup": {
    "prefix": "tmp/jobs/job-qa-ac4/",
    "deletedKeys": [],
    "deletedCount": 0,
    "remainingKeys": []
  },
  "checks": {
    "stage": "S12",
    "final": true,
    "settledAt": "2026-12-15T08:30:00.000Z",
    "tokensEqualIndependent": true,
    "charactersEqualIndependent": true,
    "entriesEqualIndependent": true,
    "retriesEqualIndependent": true,
    "cacheHitsEqualIndependent": true,
    "byStageEqualIndependent": true,
    "doneEventMatches": true,
    "emittedOnceEqual": true
  }
}
AC4_EXIT_CODE=0
```

**判定**：PASS。独立按账本逐行求和得到 Token `prompt=14900`、`completion=4020`、`total=18920`、字符 `2510`、非缓存条目 `11`、重试 `5`、缓存命中 `3`，与 `result.usage` 总体及 `byStage`（S3/S4/S6/S8/S10/S11）逐项相等；重试行逐条计入，缓存命中行不计入 Token/字符合计（若误计入会变为 `21420` / `4240`，实测 `18920` / `2510` 可区分）。`doneEvent.payload.cost = {tokens:18920, chars:2510}` 且只发一次；`stage=S12`、`final=true`、`settledAt` 回传。结算时点：`docs/handoff.md` §五 D7 局部裁决（2026-12-12，AGENT-01/02 本轮）“图谱就绪与最终完成分离，只有 S12 结算写最终 done”，`packages/agent/src/stages/s12-settle.ts:4-11` 注释明确 S12 在所有生成阶段（含后续 S8–S11 资产）完成后运行并为唯一最终 done 写入点；本项输出结构 `stage:'S12', final:true` 与之相符（真实 S1–S12 端到端对账归 QA-01）。

### 任务级核对

**执行命令（S7 调用 ENGINE-07、首版估时回退与有题重算）**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { computeWeightsAndMinutes } from "./packages/agent/src/index.ts";
import { fuseWeights, estimateDuration } from "./packages/engine/src/index.ts";

const nodes = [
  { id: "n-a", chapterId: "ch1", title: "路由转发", summary: "Layer 3", nodeType: "concept" as const, difficulty: 3 as const, pageSpan: { docId: "d1", from: 1, to: 2 }, evidence: [{ docId: "d1", page: 1, blocks: ["b1"] }], terms: [] },
  { id: "n-b", chapterId: "ch1", title: "拥塞控制", summary: "TCP", nodeType: "calculation" as const, difficulty: 4 as const, pageSpan: { docId: "d1", from: 3, to: 6 }, evidence: [{ docId: "d1", page: 3, blocks: ["b3"] }], terms: [] },
  { id: "n-c", chapterId: "ch2", title: "DNS 记录", summary: "Resolve", nodeType: "derivation" as const, difficulty: 2 as const, pageSpan: { docId: "d2", from: 1, to: 3 }, evidence: [{ docId: "d2", page: 1, blocks: ["p1"] }], terms: [] },
];
const exams = [{ id: "exam-01", examId: "qa", year: 2025, questionNo: "1", qtype: "short_answer", totalScore: 20, text: "q", allocations: [{ nodeId: "n-a", share: 0.7, confidence: 0.9 }, { nodeId: "n-b", share: 0.3, confidence: 0.8 }] }];
const scope = [{ id: "scope-1", rawText: "重点 a", matches: [{ nodeId: "n-a", emphasis: "key" as const, confidence: 0.9 }] }];
const homework = [{ id: "hw-1", text: "hw", nodeIds: ["n-b"] }];
const baseInput = { nodes, exams, scope, homework, scopeConfirmed: true, referenceYear: 2026 };

const agentNoPractice = computeWeightsAndMinutes(baseInput);
const engineFused = fuseWeights({ nodes: nodes.map((n) => ({ id: n.id, pageSpan: n.pageSpan })), exams, scope, homework, scopeConfirmed: true, referenceYear: 2026 });
const engineDurations = Object.fromEntries(nodes.map((n) => [n.id, estimateDuration({ node: { id: n.id, nodeType: n.nodeType, difficulty: n.difficulty, pageSpan: n.pageSpan } })]));

const practiceQuestions = [
  { nodeId: "n-a", qtype: "single" }, { nodeId: "n-a", qtype: "numeric" },
  { nodeId: "n-b", qtype: "single" },
];
const minutesByQtype = { single: 2, numeric: 8 };
const practiceWithQuestions = { practiceQuestions, minutesByQtype };
const agentRecalculated = computeWeightsAndMinutes({ ...baseInput, practice: practiceWithQuestions });
const engineRecalculated = Object.fromEntries(nodes.map((n) => {
  const questions = practiceQuestions.filter((q) => q.nodeId === n.id);
  return [n.id, estimateDuration({ node: { id: n.id, nodeType: n.nodeType, difficulty: n.difficulty, pageSpan: n.pageSpan }, questions, minutesByQtype })];
}));

const agentExplicitZero = computeWeightsAndMinutes({ ...baseInput, practice: { practiceMinutesByNode: { "n-a": 0, "n-b": 0 } } });
const engineExplicitZero = Object.fromEntries(nodes.map((n) => {
  const extra = n.id === "n-a" || n.id === "n-b" ? { practiceMinutes: 0 } : {};
  return [n.id, estimateDuration({ node: { id: n.id, nodeType: n.nodeType, difficulty: n.difficulty, pageSpan: n.pageSpan }, ...extra })];
}));

const weightsEqualDirect = nodes.every((n) => JSON.stringify(agentNoPractice.weights[n.id]) === JSON.stringify(engineFused.weights[n.id]))
  && Math.abs(agentNoPractice.totalWeight - Object.values(engineFused.weights).reduce((s, w) => s + w.value, 0)) < 1e-12;
const blendCheckedNodes = ["n-a", "n-b"];
const recalculatedBlendOk = blendCheckedNodes.every((id) => {
  const reading = agentRecalculated.durations[id]!.readingMinutes;
  const practice = agentRecalculated.durations[id]!.practiceMinutes!;
  const expected = Math.min(90, Math.max(15, 0.6 * reading + 0.4 * practice));
  return Math.abs(agentRecalculated.minutes[id]! - expected) < 1e-12;
});

const checks = {
  weightsEqualDirectEngine07: weightsEqualDirect,
  totalWeight: agentNoPractice.totalWeight,
  totalWeightIs100: Math.abs(agentNoPractice.totalWeight - 100) < 1e-9,
  noPracticeMinutesEqualDirectEngine07: nodes.every((n) => agentNoPractice.minutes[n.id] === engineDurations[n.id]!.minutes),
  noPracticeMinutesEqualReading: nodes.every((n) => agentNoPractice.minutes[n.id] === agentNoPractice.durations[n.id]!.readingMinutes),
  noPracticeDurationsWarn: nodes.every((n) => agentNoPractice.durations[n.id]!.warnings.includes("PRACTICE_ESTIMATE_UNAVAILABLE")),
  noPracticeSummaryWarning: agentNoPractice.warnings.some((w) => w.includes("缺少练习估时") && w.includes("3 个节点")),
  recalculatedMinutesEqualDirectEngine07: nodes.every((n) => agentRecalculated.minutes[n.id] === engineRecalculated[n.id]!.minutes),
  recalculatedBlendMatchesFormulaForProvidedNodes: recalculatedBlendOk,
  recalculatedProvidedNodesDurationsClean: blendCheckedNodes.every((id) => agentRecalculated.durations[id]!.warnings.length === 0),
  recalculatedUncoveredNodeFallsBackToReading: agentRecalculated.minutes["n-c"] === 31 && agentRecalculated.durations["n-c"]!.warnings.includes("PRACTICE_ESTIMATE_UNAVAILABLE"),
  recalculatedWarningCountsOneNode: agentRecalculated.warnings.some((w) => w.includes("1 个节点缺少练习估时")),
  recalculatedChangedMinutes: JSON.stringify(agentRecalculated.minutes) !== JSON.stringify(agentNoPractice.minutes),
  explicitZeroMinutesEqualDirectEngine07: nodes.every((n) => agentExplicitZero.minutes[n.id] === engineExplicitZero[n.id]!.minutes),
  explicitZeroPracticeKept: agentExplicitZero.durations["n-a"]!.practiceMinutes === 0 && agentExplicitZero.durations["n-b"]!.practiceMinutes === 0,
};
console.log(JSON.stringify({
  agentNoPractice: { weights: agentNoPractice.weights, minutes: agentNoPractice.minutes, warnings: agentNoPractice.warnings },
  directEngineNoPractice: { weights: engineFused.weights, minutes: Object.fromEntries(nodes.map((n) => [n.id, engineDurations[n.id]!.minutes])), readings: Object.fromEntries(nodes.map((n) => [n.id, engineDurations[n.id]!.readingMinutes])) },
  agentRecalculated: { minutes: agentRecalculated.minutes, warnings: agentRecalculated.warnings, durations: agentRecalculated.durations },
  directEngineRecalculated: Object.fromEntries(nodes.map((n) => [n.id, engineRecalculated[n.id]!.minutes])),
  agentExplicitZero: { minutes: agentExplicitZero.minutes, durations: agentExplicitZero.durations, warnings: agentExplicitZero.warnings },
  directEngineExplicitZero: Object.fromEntries(nodes.map((n) => [n.id, engineExplicitZero[n.id]!.minutes])),
  checks,
}, null, 2));
const required = [
  checks.weightsEqualDirectEngine07, checks.totalWeightIs100, checks.noPracticeMinutesEqualDirectEngine07,
  checks.noPracticeMinutesEqualReading, checks.noPracticeDurationsWarn, checks.noPracticeSummaryWarning,
  checks.recalculatedMinutesEqualDirectEngine07, checks.recalculatedBlendMatchesFormulaForProvidedNodes,
  checks.recalculatedProvidedNodesDurationsClean, checks.recalculatedUncoveredNodeFallsBackToReading,
  checks.recalculatedWarningCountsOneNode, checks.recalculatedChangedMinutes,
  checks.explicitZeroMinutesEqualDirectEngine07, checks.explicitZeroPracticeKept,
];
if (!required.every(Boolean)) process.exitCode = 1;
EOF
echo "ENGINE07_PARITY_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "agentNoPractice": {
    "weights": {
      "n-a": {
        "value": 96.1381330430464,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0.8859609772615303,
          "exam": 0.05497495758770097,
          "homework": 0,
          "outline": 0.059064065150768695
        }
      },
      "n-b": {
        "value": 3.010120613924417,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0,
          "exam": 0.0752488563626745,
          "homework": 0.5474699857155692,
          "outline": 0.37728115792175637
        }
      },
      "n-c": {
        "value": 0.8517463430291642,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      }
    },
    "minutes": {
      "n-a": 19,
      "n-b": 38,
      "n-c": 31
    },
    "warnings": [
      "S7: 3 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ]
  },
  "directEngineNoPractice": {
    "weights": {
      "n-a": {
        "value": 96.1381330430464,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0.8859609772615303,
          "exam": 0.05497495758770097,
          "homework": 0,
          "outline": 0.059064065150768695
        }
      },
      "n-b": {
        "value": 3.010120613924417,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0,
          "exam": 0.0752488563626745,
          "homework": 0.5474699857155692,
          "outline": 0.37728115792175637
        }
      },
      "n-c": {
        "value": 0.8517463430291642,
        "confidence": 0.45156094624079324,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      }
    },
    "minutes": {
      "n-a": 19,
      "n-b": 38,
      "n-c": 31
    },
    "readings": {
      "n-a": 19,
      "n-b": 38,
      "n-c": 31
    }
  },
  "agentRecalculated": {
    "minutes": {
      "n-a": 15.4,
      "n-b": 23.6,
      "n-c": 31
    },
    "warnings": [
      "S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ],
    "durations": {
      "n-a": {
        "minutes": 15.4,
        "readingMinutes": 19,
        "practiceMinutes": 10,
        "warnings": []
      },
      "n-b": {
        "minutes": 23.6,
        "readingMinutes": 38,
        "practiceMinutes": 2,
        "warnings": []
      },
      "n-c": {
        "minutes": 31,
        "readingMinutes": 31,
        "warnings": [
          "PRACTICE_ESTIMATE_UNAVAILABLE"
        ]
      }
    }
  },
  "directEngineRecalculated": {
    "n-a": 15.4,
    "n-b": 23.6,
    "n-c": 31
  },
  "agentExplicitZero": {
    "minutes": {
      "n-a": 15,
      "n-b": 22.8,
      "n-c": 31
    },
    "durations": {
      "n-a": {
        "minutes": 15,
        "readingMinutes": 19,
        "practiceMinutes": 0,
        "warnings": []
      },
      "n-b": {
        "minutes": 22.8,
        "readingMinutes": 38,
        "practiceMinutes": 0,
        "warnings": []
      },
      "n-c": {
        "minutes": 31,
        "readingMinutes": 31,
        "warnings": [
          "PRACTICE_ESTIMATE_UNAVAILABLE"
        ]
      }
    },
    "warnings": [
      "S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ]
  },
  "directEngineExplicitZero": {
    "n-a": 15,
    "n-b": 22.8,
    "n-c": 31
  },
  "checks": {
    "weightsEqualDirectEngine07": true,
    "totalWeight": 99.99999999999997,
    "totalWeightIs100": true,
    "noPracticeMinutesEqualDirectEngine07": true,
    "noPracticeMinutesEqualReading": true,
    "noPracticeDurationsWarn": true,
    "noPracticeSummaryWarning": true,
    "recalculatedMinutesEqualDirectEngine07": true,
    "recalculatedBlendMatchesFormulaForProvidedNodes": true,
    "recalculatedProvidedNodesDurationsClean": true,
    "recalculatedUncoveredNodeFallsBackToReading": true,
    "recalculatedWarningCountsOneNode": true,
    "recalculatedChangedMinutes": true,
    "explicitZeroMinutesEqualDirectEngine07": true,
    "explicitZeroPracticeKept": true
  }
}
ENGINE07_PARITY_EXIT_CODE=0
```

**执行命令（S1 告警、S5 confidenceAdjustments + 合并组映射、pipeline 元信息）**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { runS7Pipeline, validateGraph } from "./packages/agent/src/index.ts";
import { CourseGraphSchema } from "./packages/schema/src/index.ts";

const pipeline = { promptVersion: "qa-task-v1", models: { reasoning: "qa-stub" }, generatedAt: "2026-12-15T08:40:00.000Z" };
const docs = [{ docId: "d1", name: "qa-deck.pptx", kind: "pptx" as const, pages: 3, sha256: "qa-task-sha", layoutMismatch: true }];
const chapters = [{ id: "ch1", title: "QA 章", order: 0 }];
const pages = [
  {
    docId: "d1", page: 1, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true,
    blocks: [{ id: "b1", kind: "text" as const, role: "body" as const, order: 0, text: "第一页正文" }],
    diagnostics: [
      { code: "render_failed", message: "LibreOffice 超时（>90 s）" },
      { code: "partial", message: "slide XML 解析异常" },
    ],
  },
  {
    docId: "d1", page: 2, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true,
    blocks: [{ id: "b2", kind: "text" as const, role: "body" as const, order: 0, text: "第二页正文" }],
  },
  {
    docId: "d1", page: 3, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true,
    blocks: [{ id: "b3", kind: "text" as const, role: "body" as const, order: 0, text: "第三页正文" }],
  },
];
const node = (id: string, title: string, pageNo: number, evidenceBlocks: string[]) => ({
  id, chapterId: "ch1", title, summary: `摘要 ${id}`, nodeType: "concept" as const, difficulty: 2 as const,
  pageSpan: { docId: "d1", from: pageNo, to: pageNo },
  evidence: [{ docId: "d1", page: pageNo, blocks: evidenceBlocks }],
  terms: [{ term: `术语${id}`, def: "定义" }],
});
const nodes = [
  node("n-ok", "正常节点", 1, ["b1"]),
  node("n-primary", "重复标题节点", 2, ["b2"]),
  node("n-will-merge", "重复标题节点", 2, ["missing-block"]),
];
const edges = [
  { id: "e1", source: "n-ok", target: "n-primary", type: "hard" as const, confidence: 0.9, why: "先修", evidence: [{ docId: "d1", page: 1, blocks: ["b1"] }], origin: "llm" as const },
];

const s5 = validateGraph({ nodes, edges, pages });
let modelCalls = 0;
const client = { async request() { modelCalls += 1; throw new Error("SHOULD_NOT_BE_CALLED"); } };
const result = await runS7Pipeline({
  courseId: "qa-task-course",
  name: "QA 任务核对课程",
  license: "CC0",
  docs,
  chapters,
  pages,
  nodes,
  edges,
  referenceYear: 2026,
  pipeline,
  client,
  job: { courseId: "qa-task-course", jobId: "qa-task-job" },
  upstreamWarnings: ["S1: 某文档渲染不可用"],
});
const graph = result.graph;
const schema = graph ? CourseGraphSchema.safeParse(graph) : { success: false };
const weightSum = graph ? graph.nodes.reduce((s, n) => s + n.weight.value, 0) : 0;
const okNode = graph?.nodes.find((n) => n.id === "n-ok");
const primaryNode = graph?.nodes.find((n) => n.id === "n-primary");
const confidenceRatio = okNode && primaryNode ? primaryNode.weight.confidence / okNode.weight.confidence : null;
const warnIncludes = (needle: string) => result.warnings.some((w) => w.includes(needle));

const checks = {
  s5Adjustments: s5.confidenceAdjustments.map((a) => ({ nodeId: a.nodeId, factor: a.factor })),
  s5MergeGroups: s5.mergeGroups,
  s5Stats: { fallbackNodeIds: s5.stats.fallbackNodeIds, mergedGroupCount: s5.stats.mergedGroupCount, mergedNodeCount: s5.stats.mergedNodeCount, publishedNodeCount: s5.stats.publishedNodeCount },
  s5PublishedNodeIds: s5.nodes.map((n) => n.id),
  modelCallsZeroForPureCodeRun: modelCalls === 0,
  publishedWithWarnings: result.status === "published" && result.published === true && graph !== undefined,
  schemaPasses: schema.success === true,
  nodeIds: graph?.nodes.map((n) => n.id),
  mergedNodeRemoved: !graph?.nodes.some((n) => n.id === "n-will-merge"),
  weightSum,
  weightSumIs100: Math.abs(weightSum - 100) < 1e-9,
  primaryConfidenceRatio: confidenceRatio,
  s5AdjustmentMappedThroughMergeGroupAndApplied: confidenceRatio !== null && Math.abs(confidenceRatio - 0.8) < 1e-9,
  okConfidence: okNode?.weight.confidence,
  primaryConfidence: primaryNode?.weight.confidence,
  warning_has_render_failed: warnIncludes("render_failed"),
  warning_has_partial: warnIncludes("partial"),
  warning_has_layout_mismatch: warnIncludes("长宽比失配"),
  warning_has_upstream_render_unavailable: warnIncludes("某文档渲染不可用"),
  warning_has_s5_fallback: warnIncludes("回退绑定到 d1 第 2 页块 b2"),
  warning_has_s5_merge: warnIncludes("合并"),
  warnings: result.warnings,
  graphPipelineMetadata: JSON.stringify(graph?.pipeline) === JSON.stringify(pipeline),
  resultPipelineMetadata: JSON.stringify(result.pipeline) === JSON.stringify(pipeline),
  edgesPreserved: graph?.edges.map((e) => e.id),
  allEvidenceBlocksExist: graph?.nodes.every((n) => n.evidence.every((ev) => {
    const p = pages.find((pg) => pg.page === ev.page);
    return p !== undefined && ev.blocks.every((b) => p.blocks.some((blk) => blk.id === b));
  })) ?? false,
  stats: result.stats,
};
console.log(JSON.stringify({
  graphNodes: graph?.nodes.map((n) => ({ id: n.id, evidence: n.evidence, weight: n.weight, minutes: n.minutes })),
  graphEdges: graph?.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, type: e.type })),
  graphPipeline: graph?.pipeline,
  resultWarnings: result.warnings,
  checks,
}, null, 2));
const required = [
  checks.modelCallsZeroForPureCodeRun, checks.publishedWithWarnings, checks.schemaPasses,
  checks.mergedNodeRemoved, checks.weightSumIs100, checks.s5AdjustmentMappedThroughMergeGroupAndApplied,
  checks.warning_has_render_failed, checks.warning_has_partial, checks.warning_has_layout_mismatch,
  checks.warning_has_upstream_render_unavailable, checks.warning_has_s5_fallback,
  checks.warning_has_s5_merge, checks.graphPipelineMetadata, checks.resultPipelineMetadata,
  checks.allEvidenceBlocksExist,
];
if (!required.every(Boolean)) process.exitCode = 1;
EOF
echo "S5_S1_TASK_EXIT_CODE=$?"
```

**真实输出**

```text
{
  "graphNodes": [
    {
      "id": "n-ok",
      "evidence": [
        {
          "docId": "d1",
          "page": 1,
          "blocks": [
            "b1"
          ]
        }
      ],
      "weight": {
        "value": 50,
        "confidence": 0.03461538461538461,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      },
      "minutes": 15
    },
    {
      "id": "n-primary",
      "evidence": [
        {
          "docId": "d1",
          "page": 2,
          "blocks": [
            "b2"
          ]
        }
      ],
      "weight": {
        "value": 50,
        "confidence": 0.02769230769230769,
        "shares": {
          "scope": 0,
          "exam": 0,
          "homework": 0,
          "outline": 1
        }
      },
      "minutes": 15
    }
  ],
  "graphEdges": [
    {
      "id": "e1",
      "source": "n-ok",
      "target": "n-primary",
      "type": "hard"
    }
  ],
  "graphPipeline": {
    "promptVersion": "qa-task-v1",
    "models": {
      "reasoning": "qa-stub"
    },
    "generatedAt": "2026-12-15T08:40:00.000Z"
  },
  "resultWarnings": [
    "S1: 某文档渲染不可用",
    "S1: 文档 qa-deck.pptx（d1）长宽比失配超过 1%，已禁用 bbox 高亮，改为整页与块文本列表",
    "S1: d1 第 1 页 render_failed：LibreOffice 超时（>90 s）",
    "S1: d1 第 1 页 partial：slide XML 解析异常",
    "S5: 节点 n-will-merge（重复标题节点）证据无效，已回退绑定到 d1 第 2 页块 b2，后续权重计算需降低 weight.confidence（回退系数 0.8）",
    "S5: 近重复节点已合并：n-primary ← n-will-merge（SAME_CHAPTER_SIMILAR_TITLE、PAGE_SPAN_IOU）",
    "EXAM_UNAVAILABLE",
    "HOMEWORK_UNAVAILABLE",
    "S7: 2 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
  ],
  "checks": {
    "s5Adjustments": [
      {
        "nodeId": "n-will-merge",
        "factor": 0.8
      }
    ],
    "s5MergeGroups": [
      {
        "primaryId": "n-primary",
        "mergedIds": [
          "n-will-merge"
        ],
        "reasons": [
          "SAME_CHAPTER_SIMILAR_TITLE",
          "PAGE_SPAN_IOU"
        ]
      }
    ],
    "s5Stats": {
      "fallbackNodeIds": [
        "n-will-merge"
      ],
      "mergedGroupCount": 1,
      "mergedNodeCount": 1,
      "publishedNodeCount": 2
    },
    "s5PublishedNodeIds": [
      "n-ok",
      "n-primary"
    ],
    "modelCallsZeroForPureCodeRun": true,
    "publishedWithWarnings": true,
    "schemaPasses": true,
    "nodeIds": [
      "n-ok",
      "n-primary"
    ],
    "mergedNodeRemoved": true,
    "weightSum": 100,
    "weightSumIs100": true,
    "primaryConfidenceRatio": 0.8,
    "s5AdjustmentMappedThroughMergeGroupAndApplied": true,
    "okConfidence": 0.03461538461538461,
    "primaryConfidence": 0.02769230769230769,
    "warning_has_render_failed": true,
    "warning_has_partial": true,
    "warning_has_layout_mismatch": true,
    "warning_has_upstream_render_unavailable": true,
    "warning_has_s5_fallback": true,
    "warning_has_s5_merge": true,
    "warnings": [
      "S1: 某文档渲染不可用",
      "S1: 文档 qa-deck.pptx（d1）长宽比失配超过 1%，已禁用 bbox 高亮，改为整页与块文本列表",
      "S1: d1 第 1 页 render_failed：LibreOffice 超时（>90 s）",
      "S1: d1 第 1 页 partial：slide XML 解析异常",
      "S5: 节点 n-will-merge（重复标题节点）证据无效，已回退绑定到 d1 第 2 页块 b2，后续权重计算需降低 weight.confidence（回退系数 0.8）",
      "S5: 近重复节点已合并：n-primary ← n-will-merge（SAME_CHAPTER_SIMILAR_TITLE、PAGE_SPAN_IOU）",
      "EXAM_UNAVAILABLE",
      "HOMEWORK_UNAVAILABLE",
      "S7: 2 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ],
    "graphPipelineMetadata": true,
    "resultPipelineMetadata": true,
    "edgesPreserved": [
      "e1"
    ],
    "allEvidenceBlocksExist": true,
    "stats": {
      "inputNodeCount": 3,
      "publishedNodeCount": 2,
      "llmCalls": 0,
      "budgetExceeded": false
    }
  }
}
S5_S1_TASK_EXIT_CODE=0
```

**判定**：PASS。S7 对同一输入计算出的 weights/minutes 与直接调用 ENGINE-07 `fuseWeights` / `estimateDuration` 逐字段一致；无练习估时时全部回退阅读估时并告警，传入练习后重算为 `0.6×读 + 0.4×练`（n-a 19→15.4，n-b 38→23.6），未覆盖节点 n-c 保留回退与告警；显式 0 练习分钟被引擎接受（n-a 15、n-b 22.8）。S5 输出 `confidenceAdjustments=[{nodeId:'n-will-merge',factor:0.8}]` 与 `mergeGroups=[{primaryId:'n-primary',mergedIds:['n-will-merge']}]`，S7 正确映射到主节点并使发布置信度成为 `0.03461538461538461 × 0.8 = 0.02769230769230769`；S1 渲染不可用、局部坏页 `render_failed`/`partial` 与长宽比失配告警全部保留，仍交付通过 schema 且权重和 100 的合法图谱；`pipeline` 元信息在结果与图谱中一致。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 退出码 0；lint、typecheck、全量 test（`packages/agent` 13 文件 101 用例通过）、`check:boundaries`（88 文件 0 违规）、`check:strict` 正向与 `--negative` 四探针全部通过；完整原文见下。`apps/api` 7 条测试按既有环境门控跳过，`packages/db` 本次 44 条全部通过。 |
| `pnpm schema:check` 与公开契约 | PASS | 退出码 0，32/32 schema 一致；`git diff -- packages/schema package.json packages/agent/package.json packages/engine/src packages/docparse/src apps/api/src` 为 0 行；`packages/agent/src/index.ts` 仅新增 3 行导出；无新增依赖、无 schema 字段/API 路径变更。 |
| 本 feature 交付物与公开导出 | PASS | 三个产物 `packages/agent/src/stages/s7-weights.ts`、`s7-assemble.ts`、`s12-settle.ts` 及对应 3 个测试文件均存在；构建退出码 0；从 `dist/index.js` 冒烟确认导出 `S7_PIPELINE_VERSION` / `assembleCourseGraph` / `runS7Pipeline` / `computeWeightsAndMinutes` / `S12_TEMP_PREFIX_ROOT` / `tempObjectPrefix` / `settleJobS12`，并实际调用 dist 的 `settleJobS12` 与 `computeWeightsAndMinutes` 成功。 |
| 无密钥入库 | PASS | 变更/新增文件扫描无命中（仅输出 `SECRET_SCAN_DONE`）；`.env.local` 被 `.gitignore:11` 忽略且未被 git 跟踪；报告未写入任何密钥值。 |
| ADR-3 包边界 | PASS | `check:boundaries` 对 `packages/{schema,engine,docparse}` 扫描 88 个源文件 0 处违规；新增代码均在 `packages/agent`（不在受禁三包内），并对 6 个新增/修改文件静态扫描 `node:`/`fs`/`path`/`os`/`http`/`net`/`child_process`/`process.`/`fetch(` 无命中（grep 退出码 1）。 |
| 基线完整性与验收只读 | PASS | 验收前后 `git status --porcelain` 均为派工单列出的 7 个路径；`git diff --stat` 仅 `packages/agent/src/index.ts | 3 +++`；未修改源码、测试断言或规格。SHA256 见下。 |

**`pnpm verify` 执行命令与退出码**

```bash
cd H:/ExamGraph && pnpm verify > .tmp/workflow/agent07-r1/verify.log 2>&1; ec=$?; echo "VERIFY_EXIT_CODE=$ec"; tail -n 80 .tmp/workflow/agent07-r1/verify.log
```

退出码 `VERIFY_EXIT_CODE=0`。以下为日志 `H:/ExamGraph/.tmp/workflow/agent07-r1/verify.log` 完整原文：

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
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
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
packages/schema test:    Start at  16:03:33
packages/schema test:    Duration  257ms (import 59%, tests 26%, transform 12%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  16:03:34
packages/docparse test:    Duration  1.07s (tests 47%, import 41%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  16:03:35
packages/media test:    Duration  363ms (import 71%, tests 14%, transform 11%, worker 3%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  16:03:34
apps/web test:    Duration  1.79s (environment 84%, import 10%, tests 3%, transform 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  16:03:34
packages/db test:    Duration  2.83s (tests 54%, import 44%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  16:03:33
packages/engine test:    Duration  39.30s (tests 95%, import 4%, transform 1%, worker 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  16:04:13
packages/eval test:    Duration  2.87s (tests 78%, import 18%, transform 3%, worker 2%)
packages/eval test: Done
packages/agent test:  Test Files  13 passed (13)
packages/agent test:       Tests  101 passed (101)
packages/agent test:    Start at  16:04:13
packages/agent test:    Duration  3.52s (tests 52%, import 40%, transform 6%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797321857948,"pid":80472,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797321857951,"pid":80472,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.6358999999999924,"msg":"request completed"}
apps/api test:  Test Files  7 passed | 1 skipped (8)
apps/api test:       Tests  44 passed | 7 skipped (51)
apps/api test:    Start at  16:04:17
apps/api test:    Duration  2.33s (tests 65%, import 30%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  16:04:20
   Duration  6.22s (tests 91%, import 7%, transform 1%)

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
.tmp/strict-l9IX3w/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-l9IX3w/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-l9IX3w/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-l9IX3w/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**`pnpm schema:check` 执行命令与真实输出**

```bash
cd H:/ExamGraph && pnpm schema:check > .tmp/workflow/agent07-r1/schema-check.log 2>&1; ec=$?; echo "SCHEMA_CHECK_EXIT_CODE=$ec"; cat .tmp/workflow/agent07-r1/schema-check.log
```

```text
SCHEMA_CHECK_EXIT_CODE=0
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
```

**公开契约与依赖核对**

执行命令：

```bash
cd H:/ExamGraph && git diff -- packages/agent/package.json package.json packages/schema packages/engine/src packages/docparse/src apps/api/src | head -20; echo "CONTRACT_DIFF_LINES=$(git diff -- packages/agent/package.json package.json packages/schema packages/engine/src packages/docparse/src apps/api/src | wc -l)"
```

真实输出：

```text
CONTRACT_DIFF_LINES=0
```

执行命令：

```bash
cd H:/ExamGraph && git diff -- packages/agent/src/index.ts
```

真实输出：

```text
diff --git a/packages/agent/src/index.ts b/packages/agent/src/index.ts
index 1845930..1e3f44f 100644
--- a/packages/agent/src/index.ts
+++ b/packages/agent/src/index.ts
@@ -12,3 +12,6 @@ export * from './stages/s4-edges.js';
 export * from './validate/scc.js';
 export * from './stages/s5-validate.js';
 export * from './stages/s6-signals.js';
+export * from './stages/s7-weights.js';
+export * from './stages/s7-assemble.js';
+export * from './stages/s12-settle.js';
```

**公开导出 / 构建产物冒烟**

执行命令：

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/agent build > .tmp/workflow/agent07-r1/build.log 2>&1; ec=$?; echo "AGENT_BUILD_EXIT_CODE=$ec"; cat .tmp/workflow/agent07-r1/build.log
```

真实输出：

```text
AGENT_BUILD_EXIT_CODE=0
$ tsup
[34mCLI[39m Building entry: src/index.ts
[34mCLI[39m Using tsconfig: tsconfig.json
[34mCLI[39m tsup v9.0.0
[34mCLI[39m Using tsup config: H:\ExamGraph\packages\agent\tsup.config.ts
[34mCLI[39m Target: node22
[34mCLI[39m Cleaning output folder
[34mESM[39m Build start
[32mESM[39m [1mdist\index.js     [22m[32m121.04 KB[39m
[32mESM[39m [1mdist\index.js.map [22m[32m285.40 KB[39m
[32mESM[39m ⚡️ Build success in 208ms
[34mDTS[39m Build start
[32mDTS[39m ⚡️ Build success in 765ms
[34mDTS[39m [1mdist\index.d.ts [22m[32m29.59 KB[39m
```

执行命令：

```bash
cd H:/ExamGraph && node --input-type=module -e "
import * as m from './packages/agent/dist/index.js';
const names = ['S7_PIPELINE_VERSION','assembleCourseGraph','runS7Pipeline','computeWeightsAndMinutes','S12_TEMP_PREFIX_ROOT','tempObjectPrefix','settleJobS12'];
console.log('exported:', names.map((k) => k + '=' + typeof m[k]).join(' '));
console.log('S7_PIPELINE_VERSION:', m.S7_PIPELINE_VERSION, 'S12_TEMP_PREFIX_ROOT:', m.S12_TEMP_PREFIX_ROOT);
const r = await m.settleJobS12({ courseId: 'c-dist', jobId: 'job-dist', ledger: [{ stage: 'S3', promptTokens: 5, completionTokens: 2 }] });
console.log('dist settleJobS12:', JSON.stringify({ stage: r.stage, final: r.final, usage: r.usage, cleanup: r.cleanup, doneEvent: r.doneEvent }));
const w = m.computeWeightsAndMinutes({ nodes: [{ id: 'n1', chapterId: 'ch', title: 't', summary: 's', nodeType: 'concept', difficulty: 2, pageSpan: { docId: 'd', from: 1, to: 1 }, evidence: [{ docId: 'd', page: 1, blocks: ['b'] }], terms: [] }], referenceYear: 2026 });
console.log('dist computeWeightsAndMinutes:', JSON.stringify({ totalWeight: w.totalWeight, minutes: w.minutes, warnings: w.warnings }));
" ; echo "DIST_SMOKE_EXIT_CODE=$?"
```

真实输出：

```text
exported: S7_PIPELINE_VERSION=string assembleCourseGraph=function runS7Pipeline=function computeWeightsAndMinutes=function S12_TEMP_PREFIX_ROOT=string tempObjectPrefix=function settleJobS12=function
S7_PIPELINE_VERSION: s7_v1 S12_TEMP_PREFIX_ROOT: tmp/jobs/
dist settleJobS12: {"stage":"S12","final":true,"usage":{"tokens":{"prompt":5,"completion":2,"total":7},"characters":0,"entries":1,"retries":0,"cacheHits":0,"byStage":{"S3":{"promptTokens":5,"completionTokens":2,"tokens":7,"characters":0,"entries":1,"retries":0,"cacheHits":0}}},"cleanup":{"prefix":"tmp/jobs/job-dist/","deletedKeys":[],"deletedCount":0,"remainingKeys":[]},"doneEvent":{"type":"done","payload":{"courseId":"c-dist","stats":{},"cost":{"tokens":7,"chars":0}}}}
dist computeWeightsAndMinutes: {"totalWeight":100,"minutes":{"n1":15},"warnings":["EXAM_UNAVAILABLE","HOMEWORK_UNAVAILABLE","S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"]}
DIST_SMOKE_EXIT_CODE=0
```

**无密钥入库扫描**

```bash
cd H:/ExamGraph && { git diff --name-only; git ls-files --others --exclude-standard; } 2>/dev/null | sort -u | grep -v '^\.env\.local$' | while read f; do if [ -f "$f" ]; then grep -lE '(sk-[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9._-]{20,}|ARK_API_KEY=[A-Za-z0-9._-]{16,}|DASHSCOPE_API_KEY=[A-Za-z0-9._-]{16,})' "$f"; fi; done; echo "SECRET_SCAN_DONE"; git check-ignore -v .env.local; git ls-files --error-unmatch .env.local 2>&1 || true
```

真实输出：

```text
SECRET_SCAN_DONE
.gitignore:11:.env.local	.env.local
error: pathspec '.env.local' did not match any file(s) known to git
Did you forget to 'git add'?
```

**基线完整性与关键文件 SHA256**

```bash
cd H:/ExamGraph && git status --porcelain && git rev-parse HEAD && sha256sum packages/agent/src/index.ts packages/agent/src/stages/s7-weights.ts packages/agent/src/stages/s7-weights.test.ts packages/agent/src/stages/s7-assemble.ts packages/agent/src/stages/s7-assemble.test.ts packages/agent/src/stages/s12-settle.ts packages/agent/src/stages/s12-settle.test.ts && git diff --stat
```

真实输出：

```text
 M packages/agent/src/index.ts
?? packages/agent/src/stages/s12-settle.test.ts
?? packages/agent/src/stages/s12-settle.ts
?? packages/agent/src/stages/s7-assemble.test.ts
?? packages/agent/src/stages/s7-assemble.ts
?? packages/agent/src/stages/s7-weights.test.ts
?? packages/agent/src/stages/s7-weights.ts
35d6418003f9ac987b3c6a35fbc0aab2860f555c
610c9602217ea2e5d5f0b0b5b17bfc0f06975a9992faada410c3f01c61e828e3 *packages/agent/src/index.ts
2a6c11728561a0212bb11582fd957ed4350d4dd1a440685d3c42e8e0757dfbbc *packages/agent/src/stages/s7-weights.ts
18ff90ba4e19c902209be7cc44978b8fef677543287c57bf071959b49b5a55ab *packages/agent/src/stages/s7-weights.test.ts
9323754ab2be90598d6f1629209859fb3292175a2c4ffca0970c1d283003dfe8 *packages/agent/src/stages/s7-assemble.ts
283d31a1eb4ac9940635b733be93089f3815cf35185b8c0d41aef9861f8a3557 *packages/agent/src/stages/s7-assemble.test.ts
f6a7a013c30addfc147b4694972905557442ec29f89c4c0aeed1d55e91589904 *packages/agent/src/stages/s12-settle.ts
35440807457f5f364a18ac41afd324c809ed8dd399c78e78c9fd9944abeeb381 *packages/agent/src/stages/s12-settle.test.ts
 packages/agent/src/index.ts | 3 +++
 1 file changed, 3 insertions(+)
```

## 八、规格疑问（可选）

本轮未发现 `feature_list.json` 的 AGENT-07 AC 与 `examgraph.md` 冲突，也无不可机器判定的验收项。以下两项为不影响本轮判定的实现口径观察，建议在 API-01 接线上线前确认：

1. `packages/agent/src/stages/s7-assemble.ts:376` 的 `scopeConfirmed` 默认值（`signals?.scopeConfirmed ?? scope.length > 0`）与 §4.7 / D8「仅确认范围才影响可靠度及其他信号的范围外折扣」及 ENGINE-07 的 `scopeConfirmed=false` 默认不一致。若负责人认定范围信号出现即代表用户已确认，应在规格/接口注释明确；若要求显式确认，建议改为默认 `false` 并由调用方传 `scopeConfirmed`。
2. `runS7Pipeline` 基于 S6 信号重新计算所有节点 `weight`/`minutes`，不保留入参节点已有 `weight`；带权节点经 S5 回退后，S5 告警中的绝对 `weight.confidence`（0.5→0.4）不会原样出现在发布图（发布图为重算基础置信度 × 0.8）。标准 S3 节点无 `weight` 不受影响；若预置/金标带权节点后续经 S1–S7 流水线，需确认保留规则。

非阻塞观察探针 1（`scopeConfirmed` 默认值）：

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { runS7Pipeline, assembleCourseGraph, emptySignalSummary } from "./packages/agent/src/index.ts";

const pipeline = { promptVersion: "qa-probe", models: {}, generatedAt: "2026-12-15T08:50:00.000Z" };
const docs = [{ docId: "d1", name: "qa.pptx", kind: "pptx" as const, pages: 1, sha256: "s", layoutMismatch: false }];
const chapters = [{ id: "ch1", title: "章", order: 0 }];
const pages = [{ docId: "d1", page: 1, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b1", kind: "text" as const, role: "body" as const, order: 0, text: "路由转发" }] }];
const nodes = [{ id: "n-a", chapterId: "ch1", title: "路由转发", summary: "s", nodeType: "concept" as const, difficulty: 2 as const, pageSpan: { docId: "d1", from: 1, to: 1 }, evidence: [{ docId: "d1", page: 1, blocks: ["b1"] }], terms: [] }];
const scope = [{ id: "scope-1", rawText: "重点掌握：路由转发", matches: [{ nodeId: "n-a", emphasis: "key" as const, confidence: 0.9 }] }];

const r = await runS7Pipeline({
  courseId: "c-probe", name: "probe", license: "CC0", docs, chapters, pages, nodes,
  signals: { examsText: "1. 路由转发?", scopeText: "重点掌握：路由转发" },
  referenceYear: 2026, pipeline,
  client: { async request() { return { data: scope.length > 0 && false ? {} : { allocations: [{ nodeId: "n-a", share: 1, confidence: 0.9 }], matches: [{ nodeId: "n-a", emphasis: "key", confidence: 0.9 }] }, model: "stub", usage: { promptTokens: 1, completionTokens: 1 }, latencyMs: 0 }; } },
});
const p = assembleCourseGraph({
  courseId: "c-probe", name: "probe", license: "CC0", docs, chapters, nodes, edges: [],
  exams: [], scope, homework: [], signalSummary: emptySignalSummary(),
  referenceYear: 2026, scopeConfirmed: false, pipeline,
});
console.log(JSON.stringify({
  runS7Pipeline_scopeConfirmedOmitted: {
    status: r.status,
    warnings: r.pipeline ? r.warnings : [],
    scopeShare: r.graph?.nodes[0]?.weight.shares.scope,
    confidence: r.graph?.nodes[0]?.weight.confidence,
    hasSCOPE_UNCONFIRMED: r.warnings.some((w) => w.includes("SCOPE_UNCONFIRMED")),
  },
  assembleCourseGraph_explicitFalse: {
    warnings: p.warnings,
    scopeShare: p.graph.nodes[0]?.weight.shares.scope,
    confidence: p.graph.nodes[0]?.weight.confidence,
    hasSCOPE_UNCONFIRMED: p.warnings.some((w) => w.includes("SCOPE_UNCONFIRMED")),
  },
}, null, 2));
EOF
echo "SCOPE_CONFIRMED_PROBE_EXIT_CODE=$?"
```

真实输出：

```text
{
  "runS7Pipeline_scopeConfirmedOmitted": {
    "status": "published",
    "warnings": [
      "HOMEWORK_UNAVAILABLE",
      "S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ],
    "scopeShare": 0.8631724429254359,
    "confidence": 0.4455834842361958,
    "hasSCOPE_UNCONFIRMED": false
  },
  "assembleCourseGraph_explicitFalse": {
    "warnings": [
      "SCOPE_UNCONFIRMED",
      "EXAM_UNAVAILABLE",
      "HOMEWORK_UNAVAILABLE",
      "S7: 1 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
    ],
    "scopeShare": 0,
    "confidence": 0.03461538461538461,
    "hasSCOPE_UNCONFIRMED": true
  }
}
SCOPE_CONFIRMED_PROBE_EXIT_CODE=0
```

非阻塞观察探针 2（带权节点经 S5 回退后进入 S7）：

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { runS7Pipeline, validateGraph } from "./packages/agent/src/index.ts";
const pipeline = { promptVersion: "qa-probe2", models: {}, generatedAt: "2026-12-15T08:55:00.000Z" };
const docs = [{ docId: "d1", name: "qa.pptx", kind: "pptx" as const, pages: 1, sha256: "s", layoutMismatch: false }];
const chapters = [{ id: "ch1", title: "章", order: 0 }];
const pages = [{ docId: "d1", page: 1, kind: "pptx" as const, width: 1280, height: 720, hasTextLayer: true, blocks: [{ id: "b1", kind: "text" as const, role: "body" as const, order: 0, text: "第一页正文" }] }];
const weighted = [{ id: "n-w", chapterId: "ch1", title: "加权节点", summary: "s", nodeType: "concept" as const, difficulty: 2 as const, pageSpan: { docId: "d1", from: 1, to: 1 }, weight: { value: 100, confidence: 0.5, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } }, minutes: 20, evidence: [{ docId: "d1", page: 1, blocks: ["missing"] }], terms: [] }];
const s5 = validateGraph({ nodes: weighted, edges: [], pages });
const r = await runS7Pipeline({ courseId: "c-probe2", name: "p2", license: "CC0", docs, chapters, pages, nodes: weighted, edges: [], referenceYear: 2026, pipeline });
console.log(JSON.stringify({
  s5OutNode: { weight: s5.nodes[0]?.weight, warnings: s5.warnings, confidenceAdjustments: s5.confidenceAdjustments },
  s7GraphNode: { weight: r.graph?.nodes[0]?.weight, minutes: r.graph?.nodes[0]?.minutes },
  s5LoweredConfidenceRetainedInPublishedGraph: Math.abs((r.graph?.nodes[0]?.weight.confidence ?? 0) - (s5.nodes[0]?.weight?.confidence ?? -1)) < 1e-12,
  s5LoweredConfidence: s5.nodes[0]?.weight?.confidence,
  publishedConfidence: r.graph?.nodes[0]?.weight.confidence,
}, null, 2));
EOF
echo "WEIGHTED_S5_PROBE_EXIT_CODE=$?"
```

真实输出：

```text
{
  "s5OutNode": {
    "weight": {
      "value": 100,
      "confidence": 0.4,
      "shares": {
        "scope": 0,
        "exam": 0,
        "homework": 0,
        "outline": 1
      }
    },
    "warnings": [
      "S5: 节点 n-w（加权节点）证据无效，已回退绑定到 d1 第 1 页块 b1，weight.confidence 已由 0.5 降低至 0.4"
    ],
    "confidenceAdjustments": [
      {
        "nodeId": "n-w",
        "factor": 0.8,
        "evidence": [
          {
            "docId": "d1",
            "page": 1,
            "blocks": [
              "b1"
            ]
          }
        ],
        "weightConfidenceBefore": 0.5,
        "weightConfidenceAfter": 0.4
      }
    ]
  },
  "s7GraphNode": {
    "weight": {
      "value": 100,
      "confidence": 0.02769230769230769,
      "shares": {
        "scope": 0,
        "exam": 0,
        "homework": 0,
        "outline": 1
      }
    },
    "minutes": 15
  },
  "s5LoweredConfidenceRetainedInPublishedGraph": false,
  "s5LoweredConfidence": 0.4,
  "publishedConfidence": 0.02769230769230769
}
WEIGHTED_S5_PROBE_EXIT_CODE=0
```

## 九、结论摘要（不超过 5 行）

AGENT-07（T6，round 1）独立验收判定 **PASS**：AC1 产出 CourseGraph 通过 SCHEMA-01 校验；AC2 已有有效节点后熔断停止后续模型调用并发布权重和 100、带 `TOKEN_BUDGET_EXCEEDED` 告警的合法图谱，无有效节点时不报告可用图；AC3 仅清理本任务临时对象并保留正式与其他任务对象，清理后发 `done`；AC4 按实际账本独立对账 Token=18920、字符=2510（重试逐条计入、缓存命中不计入），结算阶段按 D7 为 S12 最终 done。同基线 `pnpm verify` 退出码 0（agent 101 用例通过、88 文件 0 边界违规、严格模式正反例通过）、32/32 schema 一致、公开导出与无密钥检查通过。非阻塞观察两项（`runS7Pipeline` 省略 `scopeConfirmed` 默认视为已确认；带权节点入参经 S7 重算不保留原 `weight`），建议 API-01 接入前确认。下一步：归档报告、更新 INDEX 与 feature 状态并按 feature 提交。
