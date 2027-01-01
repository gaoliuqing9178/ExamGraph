# 验收报告 · AGENT-06

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-06 |
| feature_title | S6 多信号对齐：把真题、老师范围、作业题映射到节点上，产出 `ExamQuestion` / `ScopeSignal` / `HomeworkItem`。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T6** |
| 报告生成时间 | 2026-12-15 15:51 |
| 代码基线 | dev HEAD `b1ad71f1fd61d1d55ea9a8fab464f4a9ce00c11a` + 待提交变更（`M package.json`、`M packages/agent/src/index.ts`、`?? packages/agent/prompts/s6_exam_v1.md`、`?? packages/agent/prompts/s6_scope_v1.md`、`?? packages/agent/src/stages/s6-signals.ts`、`?? packages/agent/src/stages/s6-signals.test.ts`、`?? scripts/agent06-gold.ts`）；验收期间源码、测试断言与规格未改动（验收开始与结束后 `git status --porcelain` 一致）。 |
| 验收方 | qa-agent06-r1（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 独立黑盒生成 50 道多节点题（含重复节点、未知节点、2–6 条原始分摊）经公开入口 `alignSignals` 产出 50 题，50/50 为多节点题，share 之和最大偏差 `1.1102230246251565e-16` < `1e-9`，全部题目 ≤3 个节点（§六 AC1）。 |
| AC2 | PASS | 以真实 reasoning 模型 `qwen3.8-flash` 对金标 50 题评测：`top3HitCount=50`、`top3HitRate=1` ≥ `0.65`（`top1HitRate=0.98`、`examFallbackCount=0`、`allChecksPass=true`），独立重算产物同为 50/50 = 1.0（§六 AC2）。 |
| AC3 | PASS | 三组独立输入：仅课件时无模型调用、`skipped=true`、`degraded=true`、`overallConfidence=low` 且三类产物均为 0；仅范围产出 1 条 `ScopeSignal`；仅作业产出 2 条 `HomeworkItem` 且无模型调用（§六 AC3）。 |
| AC4 | PASS | 同一段范围文本含肯定重点 A（Routing and forwarding）与明确不考 B（ARP spoofing）：模型故意误报 A、B 与幽灵节点时，`matches` 仅保留 A、`scopeNegatedExcludedCount=1`；模型失败走词面兜底时同样仅保留 A、B 未进入肯定匹配（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成。

AC1 用独立种子 `0xC0FFEE42` 生成 50 道随机多节点题，原始分摊含 2–6 个节点，并按每 3 题注入重复节点与未知 nodeId，经公开入口 `alignSignals` 与模型桩归一化后，50 题全部产出、全部为多节点题、最多 3 个节点，逐题 `|sum(share) - 1|` 最大 `1.1102230246251565e-16`。AC2 真实调用 `DASHSCOPE_API_KEY` 对应端点与 `qwen3.8-flash`，50 题全部映射且 0 次兜底、0 个非法 nodeId，Top-3 命中率 1.0（阈值 0.65）；独立读取 `.tmp/workflow/agent06/predicted-exams.json` 重算命中率与最大 share 偏差一致。AC3 覆盖「仅课件 / 仅范围 / 仅作业」三例，仅课件不触发任何模型步骤且 `signalSummary.overallConfidence=low`，仅范围与仅作业分别产出 `ScopeSignal` 与 `HomeworkItem`。AC4 同时在模型误报路径与模型失败词面兜底路径验证：肯定项 A 保留为重点（`emphasis=key`），明确否定项 B 被排除并计入 `scopeNegatedExcludedCount=1`。

非阻塞观察：

- `pnpm verify` 中 `packages/db` 的 6 条集成测试与 `apps/api` 的 7 条测试因本机 Docker daemon 不可用按既有环境门控跳过，属基线环境条件；其余测试全部通过。
- §5.4 S6 的「模型角色」列写 `fast + reasoning`，本实现真题与范围使用 `reasoning` tier，作业与题干切分、否定守卫为确定性代码（不使用 `fast` tier）。现有 AC1–AC4 均未要求模型 tier，判定不受影响；如负责人要求 S6 必须实际调用 `fast` tier，需另行裁决并调整实现。
- AC2 为真实 LLM 单次评测，本次命中率 1.0 相对阈值 0.65 余量 0.35；后续重跑可能因模型输出波动，建议保留本次原始产物与日志。

## 四、复现步骤

环境：Node v22.20.0 / pnpm 11.1.3 / Windows 11（Ubuntu 22.04 同理）；工作目录 `H:/ExamGraph`。AC2 需要环境变量或 `.env.local` 中的 `DASHSCOPE_API_KEY`（不得打印密钥）。

```bash
# 环境准备
cd H:/ExamGraph
pnpm install

# 共同基线全量检查（附加检查）
pnpm verify
echo "VERIFY_EXIT_CODE=$?"

# Zod 导出契约检查（本批未改 schema，仍核验）
pnpm schema:check
echo "SCHEMA_CHECK_EXIT_CODE=$?"

# AC2：对 TRACK-02 金标 50 题做真实模型评测（50 次 reasoning 调用，写 .tmp/workflow/agent06/）
pnpm agent06:gold
echo "GOLD_EXIT_CODE=$?"

# AC1 / AC3 / AC4：分别复制并执行 §六 AC1、AC3、AC4 的完整 heredoc 命令
# （每个代码块均为 `cd H:/ExamGraph && pnpm exec tsx - <<'EOF' ... EOF`，退出码 0）

# 公开导出与构建产物冒烟（附加检查）
pnpm --filter @examgraph/agent build
# 再执行 §七「公开契约」中的 node 冒烟命令
```

**复现稳定性**：AC1、AC3、AC4 为确定性内联数据与桩客户端，每次必现且输出逐字节一致；AC2 依赖真实外部模型 `/compatible-mode/v1` 与 `qwen3.8-flash`，本次 50 题全部命中 Top-3，每次运行产生 50 次真实调用。

**最小复现数据**：

- AC2：`data/presets/tcpip-routing-2026/graph.json`（50 个节点）与 `data/presets/tcpip-routing-2026/annotation/track02-mapping-eval.json`（50 道题及 gold 分摊）。
- AC1 / AC3 / AC4：无外部夹具，节点、题目与范围文本均在上文命令内联构造。

## 五、解决方案

本轮无失败或阻塞项，无需修复，维持当前实现。

回归注意：

- 后续若调整 `normalizeExamAllocations` 的精度/最大余数分配、每题最多 3 节点截断、S6 跳过条件、否定词表或范围分句规则，需重跑 AC1–AC4。
- AC2 依赖真实模型与 `DASHSCOPE_API_KEY`，改动提示词 `packages/agent/prompts/s6_exam_v1.md` / `s6_scope_v1.md` 或 reasoning 路由后必须重跑 `pnpm agent06:gold`。
- 下游 S7（AGENT-07）消费 `exams` / `scope` / `homework` / `signalSummary` 时，需沿用本轮验证的 `ExamQuestion` / `ScopeSignal` / `HomeworkItem` / `SignalSummary` 公开字段；本批未修改 `packages/schema`。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { alignSignals } from "./packages/agent/src/index.ts";

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}
const rnd = lcg(0xC0FFEE42);
const nodeIds = Array.from({ length: 8 }, (_, i) => `qa-n${i + 1}`);
const nodes = nodeIds.map((id) => ({
  id,
  title: `Topic ${id}`,
  summary: `QA node ${id}`,
  terms: [{ term: `term-${id}`, def: "" }],
}));
const rawByIndex: { nodeId: string; share: number; confidence: number }[][] = [];
const lines: string[] = [];
for (let i = 0; i < 50; i += 1) {
  const count = 2 + Math.floor(rnd() * 5);
  const chosen = new Set<string>();
  while (chosen.size < count) chosen.add(nodeIds[Math.floor(rnd() * nodeIds.length)]!);
  const raw = [...chosen].map((nodeId) => ({
    nodeId,
    share: Math.round((0.000001 + rnd() * 4.999999) * 1_000_000) / 1_000_000,
    confidence: Math.round((0.2 + rnd() * 0.8) * 100) / 100,
  }));
  if (i % 3 === 0) {
    raw.push({ ...raw[0]!, share: Math.round(rnd() * 1_000_000) / 1_000_000 + 0.000001 });
    raw.push({ nodeId: "qa-unknown-node", share: 2.5, confidence: 0.99 });
  }
  rawByIndex.push(raw);
  lines.push(`${i + 1}. Random question ${i + 1} covering topics ${[...chosen].join(", ")}?`);
}
const client = {
  async request(scope: { stepKey: string }) {
    const index = Number(scope.stepKey.split(":")[2]) - 1;
    return {
      data: { allocations: rawByIndex[index] },
      model: "stub",
      usage: { promptTokens: 100, completionTokens: 20 },
      latencyMs: 0,
    };
  },
};
const result = await alignSignals({ nodes, examsText: lines.join("\n") }, client as any, {
  courseId: "qa-ac1",
  jobId: "qa-ac1",
});
let maxDeviation = 0;
let minSum = Infinity;
let maxSum = -Infinity;
let multiNode = 0;
let overThree = 0;
const deviations: number[] = [];
for (const exam of result.exams) {
  const sum = exam.allocations.reduce((total, item) => total + item.share, 0);
  const deviation = Math.abs(sum - 1);
  deviations.push(deviation);
  maxDeviation = Math.max(maxDeviation, deviation);
  minSum = Math.min(minSum, sum);
  maxSum = Math.max(maxSum, sum);
  if (exam.allocations.length > 1) multiNode += 1;
  if (exam.allocations.length > 3) overThree += 1;
}
const allWithin1e9 = deviations.every((d) => d < 1e-9);
console.log(JSON.stringify({
  seed: "0xC0FFEE42",
  inputQuestionCount: 50,
  producedExamCount: result.exams.length,
  multiNodeQuestions: multiNode,
  overThreeAllocations: overThree,
  totalAllocations: result.exams.reduce((n, e) => n + e.allocations.length, 0),
  maxShareDeviation: maxDeviation,
  minShareSum: minSum,
  maxShareSum: maxSum,
  threshold: 1e-9,
  allWithinThreshold: allWithin1e9,
  statsMaxShareDeviation: result.stats.maxShareDeviation,
  sample: result.exams.slice(0, 3).map((e) => ({ id: e.id, allocations: e.allocations })),
}, null, 2));
if (result.exams.length !== 50 || multiNode === 0 || !allWithin1e9) {
  process.exitCode = 1;
}
EOF
```

**真实输出**

```text
{
  "seed": "0xC0FFEE42",
  "inputQuestionCount": 50,
  "producedExamCount": 50,
  "multiNodeQuestions": 50,
  "overThreeAllocations": 0,
  "totalAllocations": 141,
  "maxShareDeviation": 1.1102230246251565e-16,
  "minShareSum": 0.9999999999999999,
  "maxShareSum": 1,
  "threshold": 1e-9,
  "allWithinThreshold": true,
  "statsMaxShareDeviation": 1.1102230246251565e-16,
  "sample": [
    {
      "id": "exam-01",
      "allocations": [
        {
          "nodeId": "qa-n2",
          "share": 0.432182,
          "confidence": 0.48
        },
        {
          "nodeId": "qa-n6",
          "share": 0.357508,
          "confidence": 0.99
        },
        {
          "nodeId": "qa-n7",
          "share": 0.21031,
          "confidence": 0.35
        }
      ]
    },
    {
      "id": "exam-02",
      "allocations": [
        {
          "nodeId": "qa-n4",
          "share": 0.37285,
          "confidence": 0.84
        },
        {
          "nodeId": "qa-n6",
          "share": 0.358356,
          "confidence": 0.68
        },
        {
          "nodeId": "qa-n5",
          "share": 0.268794,
          "confidence": 0.57
        }
      ]
    },
    {
      "id": "exam-03",
      "allocations": [
        {
          "nodeId": "qa-n1",
          "share": 0.658781,
          "confidence": 0.45
        },
        {
          "nodeId": "qa-n4",
          "share": 0.292556,
          "confidence": 0.73
        },
        {
          "nodeId": "qa-n2",
          "share": 0.048663,
          "confidence": 0.96
        }
      ]
    }
  ]
}
```

退出码：0（`process.exitCode` 未置 1）。

**判定**：PASS。50/50 产出题目、50/50 为多节点题、无超过 3 节点、share 之和最大偏差 `1.1102230246251565e-16` 远小于 `1e-9`。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm agent06:gold
```

（本次执行时将 stdout/stderr 原文重定向保存到 `.tmp/workflow/qa-agent06-r1-gold.log`，退出码 `GOLD_EXIT_CODE=0`；以下为该命令完整 stdout/stderr 原文。）

**真实输出**

```text
$ tsx scripts/agent06-gold.ts
[provider] call=2 tier=reasoning model=qwen3.8-flash elapsedMs=847 outChars=72
[provider] call=3 tier=reasoning model=qwen3.8-flash elapsedMs=1184 outChars=76
[provider] call=1 tier=reasoning model=qwen3.8-flash elapsedMs=1525 outChars=180
[provider] call=4 tier=reasoning model=qwen3.8-flash elapsedMs=908 outChars=134
[provider] call=5 tier=reasoning model=qwen3.8-flash elapsedMs=880 outChars=78
[provider] call=6 tier=reasoning model=qwen3.8-flash elapsedMs=970 outChars=80
[provider] call=7 tier=reasoning model=qwen3.8-flash elapsedMs=755 outChars=74
[provider] call=8 tier=reasoning model=qwen3.8-flash elapsedMs=1067 outChars=74
[provider] call=9 tier=reasoning model=qwen3.8-flash elapsedMs=663 outChars=76
[provider] call=10 tier=reasoning model=qwen3.8-flash elapsedMs=771 outChars=68
[provider] call=11 tier=reasoning model=qwen3.8-flash elapsedMs=767 outChars=75
[provider] call=13 tier=reasoning model=qwen3.8-flash elapsedMs=842 outChars=67
[provider] call=12 tier=reasoning model=qwen3.8-flash elapsedMs=1258 outChars=74
[provider] call=14 tier=reasoning model=qwen3.8-flash elapsedMs=818 outChars=78
[provider] call=16 tier=reasoning model=qwen3.8-flash elapsedMs=763 outChars=66
[provider] call=15 tier=reasoning model=qwen3.8-flash elapsedMs=1070 outChars=131
[provider] call=17 tier=reasoning model=qwen3.8-flash elapsedMs=661 outChars=72
[provider] call=18 tier=reasoning model=qwen3.8-flash elapsedMs=774 outChars=72
[provider] call=19 tier=reasoning model=qwen3.8-flash elapsedMs=906 outChars=76
[provider] call=20 tier=reasoning model=qwen3.8-flash elapsedMs=980 outChars=115
[provider] call=21 tier=reasoning model=qwen3.8-flash elapsedMs=755 outChars=77
[provider] call=22 tier=reasoning model=qwen3.8-flash elapsedMs=860 outChars=67
[provider] call=23 tier=reasoning model=qwen3.8-flash elapsedMs=849 outChars=77
[provider] call=24 tier=reasoning model=qwen3.8-flash elapsedMs=779 outChars=76
[provider] call=25 tier=reasoning model=qwen3.8-flash elapsedMs=813 outChars=76
[provider] call=26 tier=reasoning model=qwen3.8-flash elapsedMs=739 outChars=66
[provider] call=27 tier=reasoning model=qwen3.8-flash elapsedMs=723 outChars=66
[provider] call=28 tier=reasoning model=qwen3.8-flash elapsedMs=860 outChars=73
[provider] call=29 tier=reasoning model=qwen3.8-flash elapsedMs=797 outChars=74
[provider] call=30 tier=reasoning model=qwen3.8-flash elapsedMs=811 outChars=70
[provider] call=31 tier=reasoning model=qwen3.8-flash elapsedMs=897 outChars=78
[provider] call=32 tier=reasoning model=qwen3.8-flash elapsedMs=1064 outChars=126
[provider] call=33 tier=reasoning model=qwen3.8-flash elapsedMs=1012 outChars=75
[provider] call=35 tier=reasoning model=qwen3.8-flash elapsedMs=819 outChars=66
[provider] call=36 tier=reasoning model=qwen3.8-flash elapsedMs=880 outChars=80
[provider] call=37 tier=reasoning model=qwen3.8-flash elapsedMs=644 outChars=73
[provider] call=38 tier=reasoning model=qwen3.8-flash elapsedMs=848 outChars=75
[provider] call=34 tier=reasoning model=qwen3.8-flash elapsedMs=2654 outChars=71
[provider] call=39 tier=reasoning model=qwen3.8-flash elapsedMs=929 outChars=78
[provider] call=40 tier=reasoning model=qwen3.8-flash elapsedMs=842 outChars=79
[provider] call=42 tier=reasoning model=qwen3.8-flash elapsedMs=919 outChars=80
[provider] call=41 tier=reasoning model=qwen3.8-flash elapsedMs=1154 outChars=132
[provider] call=43 tier=reasoning model=qwen3.8-flash elapsedMs=1347 outChars=115
[provider] call=44 tier=reasoning model=qwen3.8-flash elapsedMs=892 outChars=67
[provider] call=45 tier=reasoning model=qwen3.8-flash elapsedMs=777 outChars=67
[provider] call=48 tier=reasoning model=qwen3.8-flash elapsedMs=788 outChars=73
[provider] call=47 tier=reasoning model=qwen3.8-flash elapsedMs=1143 outChars=128
[provider] call=46 tier=reasoning model=qwen3.8-flash elapsedMs=2163 outChars=127
[provider] call=50 tier=reasoning model=qwen3.8-flash elapsedMs=1186 outChars=123
[provider] call=49 tier=reasoning model=qwen3.8-flash elapsedMs=1992 outChars=78
{
  "provider": "dash",
  "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
  "model": "qwen3.8-flash",
  "goldPath": "H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json",
  "mappingPath": "H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\annotation\\track02-mapping-eval.json",
  "elapsedMs": 16915.2,
  "ac1": {
    "questions": 50,
    "multiNodeQuestions": 50,
    "totalAllocations": 137,
    "maxShareDeviation": 1.1102230246251565e-16,
    "threshold": 1e-9,
    "passes": true
  },
  "ac2": {
    "questionCount": 50,
    "top1HitCount": 49,
    "top3HitCount": 50,
    "top1HitRate": 0.98,
    "top3HitRate": 1,
    "top3Threshold": 0.65,
    "top3Passes": true
  },
  "s6": {
    "promptVersion": "s6_v1",
    "skipped": false,
    "degraded": false,
    "signalSummary": {
      "examCount": 50,
      "hasScope": false,
      "hasHomework": false,
      "overallConfidence": "high"
    },
    "stats": {
      "examInputCount": 50,
      "examMappedCount": 50,
      "examDroppedCount": 0,
      "examFallbackCount": 0,
      "scopeSegmentCount": 0,
      "scopeMatchedSignalCount": 0,
      "scopeMatchCount": 0,
      "scopeNegatedExcludedCount": 0,
      "scopeFallbackCount": 0,
      "homeworkInputCount": 0,
      "homeworkMatchedCount": 0,
      "llmCalls": 50,
      "maxShareDeviation": 0
    },
    "warnings": [],
    "examCount": 50
  },
  "invalidNodeIds": [],
  "invalidQuestionIds": [],
  "checks": {
    "ac1RandomShareSumOk": true,
    "ac2Top3HitRateOk": true,
    "allQuestionsMapped": true,
    "noFallbackUsed": true,
    "noInvalidNodeIds": true,
    "allShareSumsOk": true
  },
  "allChecksPass": true,
  "paths": {
    "report": "H:\\ExamGraph\\.tmp\\workflow\\agent06\\gold-report.json",
    "predictedExams": "H:\\ExamGraph\\.tmp\\workflow\\agent06\\predicted-exams.json"
  }
}
```

**独立复核（对本次运行产物重新计算，不使用脚本内置的 `evaluateTopK`）**

执行命令：

```bash
cd H:/ExamGraph && node - <<'EOF'
const fs = require('node:fs');
const mapping = JSON.parse(fs.readFileSync('data/presets/tcpip-routing-2026/annotation/track02-mapping-eval.json','utf8'));
const predicted = JSON.parse(fs.readFileSync('.tmp/workflow/agent06/predicted-exams.json','utf8'));
const graph = JSON.parse(fs.readFileSync('data/presets/tcpip-routing-2026/graph.json','utf8'));
const allowed = new Set(graph.nodes.map(n=>n.id));
const byNo = new Map(predicted.exams.map(e=>[e.questionNo, e]));
let top1=0, top3=0, maxDev=0, invalid=0, missing=0;
const misses=[];
for (const q of mapping.questions) {
  const exam = byNo.get(q.questionNo);
  if (!exam) { missing++; continue; }
  const ranked = [...exam.allocations].sort((a,b)=>b.share-a.share);
  const pred = ranked.slice(0,3).map(a=>a.nodeId);
  const gold = q.gold.map(g=>g.nodeId);
  if (pred.length && gold.includes(pred[0])) top1++;
  if (pred.some(id=>gold.includes(id))) top3++; else misses.push({q:q.questionNo, gold, pred});
  const sum = exam.allocations.reduce((s,a)=>s+a.share,0);
  maxDev = Math.max(maxDev, Math.abs(sum-1));
  invalid += exam.allocations.filter(a=>!allowed.has(a.nodeId)).length;
}
const n = mapping.questions.length;
console.log(JSON.stringify({
  independentRecomputeOf: '.tmp/workflow/agent06/predicted-exams.json',
  goldQuestionCount: n,
  predictedExamCount: predicted.exams.length,
  missingQuestionNos: missing,
  top1HitCount: top1,
  top3HitCount: top3,
  top1HitRate: top1/n,
  top3HitRate: top3/n,
  top3Threshold: 0.65,
  top3Passes: top3/n >= 0.65,
  maxShareDeviation: maxDev,
  invalidNodeIds: invalid,
  top3Misses: misses,
}, null, 2));
if (missing || top3/n < 0.65 || invalid || maxDev > 1e-9) process.exitCode = 1;
EOF
```

真实输出：

```text
{
  "independentRecomputeOf": ".tmp/workflow/agent06/predicted-exams.json",
  "goldQuestionCount": 50,
  "predictedExamCount": 50,
  "missingQuestionNos": 0,
  "top1HitCount": 49,
  "top3HitCount": 50,
  "top1HitRate": 0.98,
  "top3HitRate": 1,
  "top3Threshold": 0.65,
  "top3Passes": true,
  "maxShareDeviation": 0,
  "invalidNodeIds": 0,
  "top3Misses": []
}
```

退出码：0。

**判定**：PASS。金标 50 题 Top-3 命中率 `1`（50/50）≥ `0.65`；全部题目映射、无兜底、无非法 nodeId、share 和均在 `1e-9` 内。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { alignSignals } from "./packages/agent/src/index.ts";

const nodes = [
  { id: "n-a", title: "Routing and forwarding", summary: "Layer 3 forwarding", terms: [{ term: "routing", def: "" }, { term: "forwarding", def: "" }] },
  { id: "n-b", title: "ARP cache security", summary: "ARP spoofing attacks", terms: [{ term: "ARP spoofing", def: "" }] },
  { id: "n-c", title: "OSPF overview", summary: "Link-state IGP", terms: [{ term: "OSPF", def: "" }] },
];
const job = { courseId: "qa-ac3", jobId: "qa-ac3" };
let calls: string[] = [];
const client = {
  async request(scope: { stepKey: string }) {
    calls.push(scope.stepKey);
    if (scope.stepKey.startsWith("S6:scope")) {
      return { data: { matches: [{ nodeId: "n-a", emphasis: "key", confidence: 0.9 }] }, model: "stub", usage: { promptTokens: 10, completionTokens: 5 }, latencyMs: 0 };
    }
    return { data: { allocations: [{ nodeId: "n-a", share: 1, confidence: 0.9 }] }, model: "stub", usage: { promptTokens: 10, completionTokens: 5 }, latencyMs: 0 };
  },
};
const summarize = (r: Awaited<ReturnType<typeof alignSignals>>) => ({
  skipped: r.skipped,
  degraded: r.degraded,
  examCount: r.exams.length,
  scopeCount: r.scope.length,
  scopeMatches: r.scope.map((s) => ({ id: s.id, rawText: s.rawText, matches: s.matches })),
  homeworkCount: r.homework.length,
  homework: r.homework,
  signalSummary: r.signalSummary,
  stats: { examInputCount: r.stats.examInputCount, scopeSegmentCount: r.stats.scopeSegmentCount, homeworkInputCount: r.stats.homeworkInputCount, homeworkMatchedCount: r.stats.homeworkMatchedCount, llmCalls: r.stats.llmCalls },
  warnings: r.warnings,
  llmStepKeys: [...calls],
});

calls = [];
const onlyCourseware = await alignSignals({ nodes, courseName: "仅课件课程" }, client as any, job);
const c1 = summarize(onlyCourseware);

calls = [];
const onlyScope = await alignSignals({ nodes, courseName: "仅范围课程", scopeText: "重点掌握：Routing and forwarding" }, client as any, job);
const c2 = summarize(onlyScope);

calls = [];
const onlyHomework = await alignSignals({ nodes, courseName: "仅作业课程", homeworkText: "1. 完成 ARP spoofing 相关作业\n2. 复习 OSPF 配置与路由转发" }, client as any, job);
const c3 = summarize(onlyHomework);

const checks = {
  onlyCoursewareSkipped: c1.skipped === true && c1.degraded === true && c1.examCount === 0 && c1.scopeCount === 0 && c1.homeworkCount === 0 && c1.signalSummary.overallConfidence === "low" && c1.llmStepKeys.length === 0,
  onlyScopeAligned: c2.skipped === false && c2.scopeCount === 1 && c2.scopeMatches[0]?.matches.some((m) => m.nodeId === "n-a") === true && c2.signalSummary.hasScope === true && c2.examCount === 0 && c2.homeworkCount === 0,
  onlyHomeworkAligned: c3.skipped === false && c3.homeworkCount >= 1 && c3.signalSummary.hasHomework === true && c3.homework.some((h) => h.nodeIds.includes("n-b")) === true && c3.examCount === 0 && c3.scopeCount === 0,
};
console.log(JSON.stringify({ case1_onlyCourseware: c1, case2_onlyScope: c2, case3_onlyHomework: c3, checks }, null, 2));
if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
EOF
```

**真实输出**

```text
{
  "case1_onlyCourseware": {
    "skipped": true,
    "degraded": true,
    "examCount": 0,
    "scopeCount": 0,
    "scopeMatches": [],
    "homeworkCount": 0,
    "homework": [],
    "signalSummary": {
      "examCount": 0,
      "hasScope": false,
      "hasHomework": false,
      "overallConfidence": "low"
    },
    "stats": {
      "examInputCount": 0,
      "scopeSegmentCount": 0,
      "homeworkInputCount": 0,
      "homeworkMatchedCount": 0,
      "llmCalls": 0
    },
    "warnings": [
      "S6: 未提供真题、范围或作业信号（或无可用节点），跳过对齐并标降级"
    ],
    "llmStepKeys": []
  },
  "case2_onlyScope": {
    "skipped": false,
    "degraded": false,
    "examCount": 0,
    "scopeCount": 1,
    "scopeMatches": [
      {
        "id": "scope-1",
        "rawText": "重点掌握：Routing and forwarding",
        "matches": [
          {
            "nodeId": "n-a",
            "emphasis": "key",
            "confidence": 0.9
          }
        ]
      }
    ],
    "homeworkCount": 0,
    "homework": [],
    "signalSummary": {
      "examCount": 0,
      "hasScope": true,
      "hasHomework": false,
      "overallConfidence": "high"
    },
    "stats": {
      "examInputCount": 0,
      "scopeSegmentCount": 1,
      "homeworkInputCount": 0,
      "homeworkMatchedCount": 0,
      "llmCalls": 1
    },
    "warnings": [],
    "llmStepKeys": [
      "S6:scope:1"
    ]
  },
  "case3_onlyHomework": {
    "skipped": false,
    "degraded": false,
    "examCount": 0,
    "scopeCount": 0,
    "scopeMatches": [],
    "homeworkCount": 2,
    "homework": [
      {
        "id": "hw-1",
        "text": "完成 ARP spoofing 相关作业",
        "nodeIds": [
          "n-b"
        ]
      },
      {
        "id": "hw-2",
        "text": "复习 OSPF 配置与路由转发",
        "nodeIds": [
          "n-c"
        ]
      }
    ],
    "signalSummary": {
      "examCount": 0,
      "hasScope": false,
      "hasHomework": true,
      "overallConfidence": "medium"
    },
    "stats": {
      "examInputCount": 0,
      "scopeSegmentCount": 0,
      "homeworkInputCount": 2,
      "homeworkMatchedCount": 2,
      "llmCalls": 0
    },
    "warnings": [],
    "llmStepKeys": []
  },
  "checks": {
    "onlyCoursewareSkipped": true,
    "onlyScopeAligned": true,
    "onlyHomeworkAligned": true
  }
}
```

退出码：0。

**判定**：PASS。仅课件例 `skipped=true`、`degraded=true`、`overallConfidence=low` 且三类产物为 0、`llmCalls=0`；仅范围例产出 `ScopeSignal`（`matches=[n-a key]`、`hasScope=true`）；仅作业例产出 2 条 `HomeworkItem`（`hasHomework=true`）且无模型调用。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm exec tsx - <<'EOF'
import { alignSignals, isNegatedClause } from "./packages/agent/src/index.ts";

const nodes = [
  { id: "n-a", title: "Routing and forwarding", summary: "Layer 3 forwarding", terms: [{ term: "routing", def: "forwarding" }] },
  { id: "n-b", title: "ARP cache security", summary: "ARP spoofing attacks", terms: [{ term: "ARP spoofing", def: "attack" }] },
  { id: "n-c", title: "OSPF overview", summary: "Link-state IGP", terms: [{ term: "OSPF", def: "IGP" }] },
];
const rawText = "指定考点：Routing and forwarding（重点掌握）；明确不考：ARP spoofing。";
const job = { courseId: "qa-ac4", jobId: "qa-ac4" };
const stubClient = (handler: () => unknown) => ({
  async request() {
    return { data: handler(), model: "stub", usage: { promptTokens: 10, completionTokens: 5 }, latencyMs: 0 };
  },
});

// Path 1: model mistakenly reports both A and explicitly-negated B (plus ghost)
const modelLeaky = await alignSignals(
  { nodes, scopeText: rawText },
  stubClient(() => ({
    matches: [
      { nodeId: "n-a", emphasis: "key", confidence: 0.92 },
      { nodeId: "n-b", emphasis: "in", confidence: 0.95 },
      { nodeId: "n-ghost", emphasis: "key", confidence: 0.99 },
    ],
  })) as any,
  job,
);
const aInModelPath = modelLeaky.scope[0]?.matches.some((m) => m.nodeId === "n-a") ?? false;
const bInModelPath = modelLeaky.scope[0]?.matches.some((m) => m.nodeId === "n-b") ?? false;

// Path 2: model fails completely -> deterministic lexical fallback must still keep A and drop B
const fallback = await alignSignals(
  { nodes, scopeText: rawText },
  { async request() { throw new Error("QA_MODEL_DOWN"); } } as any,
  job,
);
const aInFallback = fallback.scope[0]?.matches.some((m) => m.nodeId === "n-a") ?? false;
const bInFallback = fallback.scope[0]?.matches.some((m) => m.nodeId === "n-b") ?? false;

const output = {
  rawText,
  modelLeakyPath: {
    scopeCount: modelLeaky.scope.length,
    matches: modelLeaky.scope[0]?.matches ?? [],
    scopeNegatedExcludedCount: modelLeaky.stats.scopeNegatedExcludedCount,
    warnings: modelLeaky.warnings,
    aInMatches: aInModelPath,
    bInPositiveMatches: bInModelPath,
  },
  lexicalFallbackPath: {
    scopeFallbackCount: fallback.stats.scopeFallbackCount,
    scopeCount: fallback.scope.length,
    matches: fallback.scope[0]?.matches ?? [],
    scopeNegatedExcludedCount: fallback.stats.scopeNegatedExcludedCount,
    warnings: fallback.warnings,
    aInMatches: aInFallback,
    bInPositiveMatches: bInFallback,
  },
  clauseNegation: {
    positiveClauseNegated: isNegatedClause("指定考点：Routing and forwarding（重点掌握）"),
    negativeClauseNegated: isNegatedClause("明确不考：ARP spoofing"),
  },
  checks: {
    aKeptAndBExcludedModelPath: aInModelPath === true && bInModelPath === false && modelLeaky.stats.scopeNegatedExcludedCount === 1,
    aKeptAndBExcludedFallbackPath: aInFallback === true && bInFallback === false,
  },
};
console.log(JSON.stringify(output, null, 2));
if (!Object.values(output.checks).every(Boolean)) process.exitCode = 1;
EOF
```

**真实输出**

```text
{
  "rawText": "指定考点：Routing and forwarding（重点掌握）；明确不考：ARP spoofing。",
  "modelLeakyPath": {
    "scopeCount": 1,
    "matches": [
      {
        "nodeId": "n-a",
        "emphasis": "key",
        "confidence": 0.92
      }
    ],
    "scopeNegatedExcludedCount": 1,
    "warnings": [
      "S6: 范围文本明确否定 1 个节点，已从肯定匹配中排除"
    ],
    "aInMatches": true,
    "bInPositiveMatches": false
  },
  "lexicalFallbackPath": {
    "scopeFallbackCount": 1,
    "scopeCount": 1,
    "matches": [
      {
        "nodeId": "n-a",
        "emphasis": "key",
        "confidence": 0.8
      }
    ],
    "scopeNegatedExcludedCount": 1,
    "warnings": [
      "S6: 范围第 1 段模型对齐失败，已使用词面兜底（QA_MODEL_DOWN）",
      "S6: 范围文本明确否定 1 个节点，已从肯定匹配中排除"
    ],
    "aInMatches": true,
    "bInPositiveMatches": false
  },
  "clauseNegation": {
    "positiveClauseNegated": false,
    "negativeClauseNegated": true
  },
  "checks": {
    "aKeptAndBExcludedModelPath": true,
    "aKeptAndBExcludedFallbackPath": true
  }
}
```

退出码：0。

**判定**：PASS。模型误报 A + B + 幽灵节点时仅 A（`emphasis=key`）进入 `matches`，B 未进入肯定匹配且 `scopeNegatedExcludedCount=1`；模型失败词面兜底路径同样仅保留 A，B 未进入 `matches`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 退出码 0；`lint`、`typecheck`、全量 `test`（含 agent 10 文件 85 用例）、`check:boundaries`（88 文件 0 违规）、`check:strict` 正向、`check:strict --negative` 四探针全部通过；完整原文见下。Docker 不可用环境下 `packages/db` 6 条、`apps/api` 7 条测试按既有环境门控跳过，属基线条件。 |
| `pnpm schema:check` 与公开契约 | PASS | 退出码 0，32/32 schema 一致；`git diff -- packages/schema` 与 `git status --porcelain -- packages/schema` 为空，未修改任何 schema 字段、API 路径或已有包导出。 |
| 本 feature 交付物与公开导出 | PASS | 交付物 `packages/agent/src/stages/s6-signals.ts`、`packages/agent/prompts/s6_exam_v1.md`、`packages/agent/prompts/s6_scope_v1.md`、`packages/agent/src/stages/s6-signals.test.ts`、`scripts/agent06-gold.ts` 均存在；`packages/agent/src/index.ts` 仅新增 `export * from './stages/s6-signals.js';`；`package.json` 仅新增 `agent06:gold` 脚本；`packages/agent` 依赖未新增（`p-limit` / `zod` 为既有依赖）。构建退出码 0，构建产物 `dist/index.js` 实测导出 `S6_PROMPT_VERSION` / `S6_MAX_ALLOCATIONS_PER_QUESTION` / `splitExamQuestions` / `normalizeExamAllocations` / `isNegatedClause` / `alignSignals`，且 `alignSignals` 从 dist 能读取 `prompts/s6_scope_v1.md` 并产出 `ScopeSignal`。 |
| 无密钥入库 | PASS | 扫描修改/新增文件无命中（仅输出 `SECRET_SCAN_DONE`）；`.env.local` 被 `.gitignore:11` 忽略且未被 git 跟踪（`error: pathspec '.env.local' did not match any file(s) known to git`）；报告未写入任何密钥值。 |
| ADR-3 包边界 | PASS | `check:boundaries` 对 `packages/{schema,engine,docparse}` 扫描 88 个源文件 0 处违规；`packages/agent` 不在受限包范围内；`s6-signals.ts` 静态扫描无 `node:*`、`process.`、`fetch(` 命中，仅依赖公开的 `common.js` / `prompt.js` / `p-limit` / `zod`。 |
| 基线完整性与验收只读 | PASS | 验收前后 `git status --porcelain` 均为派工单列出的 7 个路径，未修改源码、测试断言或规格；基线关键文件 SHA256 见下。 |

**`pnpm verify` 执行命令与退出码**

```bash
cd H:/ExamGraph && pnpm verify > .tmp/workflow/qa-agent06-r1-verify.log 2>&1; ec=$?; echo "VERIFY_EXIT_CODE=$ec"
```

真实输出（退出码 `VERIFY_EXIT_CODE=0`，以下为该命令写入日志的完整原文）：

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  15:49:07
packages/schema test:    Duration  264ms (import 59%, tests 26%, transform 12%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  15:49:08
packages/docparse test:    Duration  1.08s (tests 48%, import 36%, transform 11%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  15:49:08
packages/db test:    Duration  1.13s (import 95%, worker 3%, transform 2%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  15:49:09
packages/media test:    Duration  335ms (import 69%, tests 17%, transform 10%, worker 4%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  15:49:08
apps/web test:    Duration  1.67s (environment 86%, import 9%, tests 3%, transform 2%, worker 1%)
apps/web test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  15:49:08
packages/engine test:    Duration  37.62s (tests 95%, import 4%, transform 1%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  15:49:46
packages/eval test:    Duration  2.90s (tests 77%, import 18%, transform 3%, worker 2%)
packages/eval test: Done
packages/agent test:  Test Files  10 passed (10)
packages/agent test:       Tests  85 passed (85)
packages/agent test:    Start at  15:49:46
packages/agent test:    Duration  3.49s (tests 59%, import 34%, transform 5%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797320990462,"pid":83916,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797320990465,"pid":83916,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.5966999999999985,"msg":"request completed"}
apps/api test:  Test Files  7 passed | 1 skipped (8)
apps/api test:       Tests  44 passed | 7 skipped (51)
apps/api test:    Start at  15:49:49
apps/api test:    Duration  2.32s (tests 65%, import 31%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  15:49:52
   Duration  6.05s (tests 91%, import 7%, transform 1%, worker 1%)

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
.tmp/strict-3iOsp0/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-3iOsp0/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-3iOsp0/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-3iOsp0/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

说明：`apps/api` 与 `packages/db` 的跳过项来自既有环境门控（本机 Docker daemon 不可用），跳过数量为 7 + 6，无失败项。完整日志保留在 `H:/ExamGraph/.tmp/workflow/qa-agent06-r1-verify.log`。

**`pnpm schema:check` 执行命令与真实输出**

```bash
cd H:/ExamGraph && pnpm schema:check; echo "SCHEMA_CHECK_EXIT_CODE=$?"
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
SCHEMA_CHECK_EXIT_CODE=0
```

**公开导出 / 构建产物冒烟**

执行命令：

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/agent build > .tmp/workflow/qa-agent06-r1-build.log 2>&1; ec=$?; echo "AGENT_BUILD_EXIT_CODE=$ec"; tail -n 25 .tmp/workflow/qa-agent06-r1-build.log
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
[32mESM[39m [1mdist\index.js     [22m[32m103.58 KB[39m
[32mESM[39m [1mdist\index.js.map [22m[32m239.54 KB[39m
[32mESM[39m ⚡️ Build success in 209ms
[34mDTS[39m Build start
[32mDTS[39m ⚡️ Build success in 730ms
[32mDTS[39m [1mdist\index.d.ts [22m[32m21.75 KB[39m
```

执行命令：

```bash
cd H:/ExamGraph && node --input-type=module -e "
import * as m from './packages/agent/dist/index.js';
console.log('exported:', ['S6_PROMPT_VERSION','S6_MAX_ALLOCATIONS_PER_QUESTION','splitExamQuestions','normalizeExamAllocations','isNegatedClause','alignSignals','loadPrompt'].map(k=>k+'='+typeof m[k]).join(' '));
console.log('promptVersion:', m.S6_PROMPT_VERSION);
const nodes=[{id:'n-a',title:'Routing and forwarding',summary:'',terms:[{term:'routing',def:''}]}];
const client={async request(){return {data:{matches:[{nodeId:'n-a',emphasis:'key',confidence:0.9}]},model:'stub',usage:{promptTokens:1,completionTokens:1},latencyMs:0};}};
const r=await m.alignSignals({nodes,scopeText:'重点掌握：Routing and forwarding'},client,{courseId:'qa-dist',jobId:'qa-dist'});
console.log('dist alignSignals scope:', JSON.stringify(r.scope), 'skipped:', r.skipped, 'promptVersion:', r.promptVersion);
" ; echo "DIST_SMOKE_EXIT_CODE=$?"
```

真实输出：

```text
exported: S6_PROMPT_VERSION=string S6_MAX_ALLOCATIONS_PER_QUESTION=number splitExamQuestions=function normalizeExamAllocations=function isNegatedClause=function alignSignals=function loadPrompt=undefined
promptVersion: s6_v1
dist alignSignals scope: [{"id":"scope-1","rawText":"重点掌握：Routing and forwarding","matches":[{"nodeId":"n-a","emphasis":"key","confidence":0.9}]}] skipped: false promptVersion: s6_v1
DIST_SMOKE_EXIT_CODE=0
```

**无密钥入库扫描**

执行命令：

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

执行命令：

```bash
cd H:/ExamGraph && git rev-parse HEAD && sha256sum package.json packages/agent/src/index.ts packages/agent/prompts/s6_exam_v1.md packages/agent/prompts/s6_scope_v1.md packages/agent/src/stages/s6-signals.ts packages/agent/src/stages/s6-signals.test.ts scripts/agent06-gold.ts
```

真实输出：

```text
b1ad71f1fd61d1d55ea9a8fab464f4a9ce00c11a
e5237c5ac57494dd3b55ca85ab0e84cb06e1391fdb60d8d2aea6cb48d80e5910 *package.json
984db35d2e37eaab50ac9b384588177a33f2d3bcb1aaade9d1815048c92dd29f *packages/agent/src/index.ts
25feae316b48081d4d30f2f28d7916bbfd66aeffa23907893e4624ca1f54eb68 *packages/agent/prompts/s6_exam_v1.md
8903b9c1d564ca4368a9c0aaea7ad8ff076b77fe0a5a525c393e238c5b5f813b *packages/agent/prompts/s6_scope_v1.md
736b316f0d32cd32f1037036fe72775309686a29c68aa0682b8c0a8c3120a913 *packages/agent/src/stages/s6-signals.ts
794dcf4a28f08d5ac0cabfce0082cd7fb95bf3aefaccbf3752c9d31463f142f5 *packages/agent/src/stages/s6-signals.test.ts
2cbb9b218685638bd20a6ad8ab879036157f0fdab96a9d8970bb20077ab66084 *scripts/agent06-gold.ts
```

验收开始与报告写入前 `git status --porcelain` 均为：

```text
 M package.json
 M packages/agent/src/index.ts
?? packages/agent/prompts/s6_exam_v1.md
?? packages/agent/prompts/s6_scope_v1.md
?? packages/agent/src/stages/s6-signals.test.ts
?? packages/agent/src/stages/s6-signals.ts
?? scripts/agent06-gold.ts
```

未改动任何源码、测试断言或规格。

## 八、规格疑问

本轮未发现 `feature_list.json` 的 AC 与 `examgraph.md` 冲突，也未发现不可机器判定的验收项。§5.4 模型角色 `fast + reasoning` 与本实现实际仅使用 `reasoning`（作业/题干切分/守卫为确定性代码）的差异已作为非阻塞观察记录在 §三，不影响本轮 AC 判定。

## 九、结论摘要（不超过 5 行）

AGENT-06（T6，round 1）独立验收判定 **PASS**：AC1 随机 50 题 share 和最大偏差 `1.1102230246251565e-16`；AC2 真实模型金标 50 题 Top-3 命中率 1.0 ≥ 0.65；AC3 仅课件跳过且 `overallConfidence=low`，仅范围/仅作业均正确产出信号；AC4 肯定 A 保留、明确否定 B 排除。共同基线 `pnpm verify` 退出码 0（32/32 schema 一致、88 文件 0 边界违规、agent 85 用例通过），无阻塞点。下一步：归档报告、更新 INDEX 与 feature 状态并按 feature 提交。
