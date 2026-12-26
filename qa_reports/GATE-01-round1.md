# 验收报告 · GATE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | GATE-01 |
| feature_title | T7 实际走通上传、图谱发布、设置和诊断微测；解析或图谱未打通时，按 §11.2 预备原文大纲加术语表 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-25 / T7** |
| 报告生成时间 | 2026-12-25 22:08 |
| 代码基线 | `HEAD e83566ced89a77caa35c515f3ab053c13a00eb8e` + 14 项待提交变更（不含 4 个无关未跟踪文件）；清单 `BUNDLE_SHA256=2241dcb85f4a9a33eb8949d86b6da25ba93e84eb49d9e48a6cc1160fe45fcdb9`（验收前后核验一致） |
| 验收方 | `QA-WEB13-GATE01-R1`（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 虽经 `app.inject()` 实测主金标 S1–S7 在 `96.47 s`（`<12 min`）产出合法 56 节点 DAG 图谱并读写设置/微测，但**生产入口 `apps/api/src/server.ts` 未接线 `runS1S7IngestJob` 且 `scripts/gate01-run.ts` 未走 `WEB-02/03/04/05` 浏览器入口或 SSE**，判分亦硬编码 `'A'` 未核 HTTP 状态（§六 AC1） |
| AC2 | **FAIL** | 按 `TRACK-02` 主金标 + `agent03-pair.ts` 复算：独立组件口径 `AGENT-03` 节点 F1=`0.8000` ≥ `0.70`、`AGENT-04` gold-input `hard` F1=`0.6575` ≥ `0.65`；但 **`GATE-01` 端到端 S1–S7（`predicted-graph.json`）节点 F1=`0.7547` 达标而 `hard` 边 F1=`0.2750`（40 个已配对节点诱导子图 `0.4000`），远低于 `0.65`**，且 `report.json` 自身输出 `"hardEdgeF1Pass": false`（§六 AC2） |
| AC3 | **PASS** | 真实 Postgres 运行 `gate01.integration.test.ts` 通过；独立 3 轮重启探针在 S3 与 S6 提交后崩溃并换新 `LLMClient`/`PgLedger` 恢复，跨 3 轮共仅 4 次 LLM 调用（S2/S3/S4/S6 各 1 次），`usage.steps` 零重复计费，`job_events` 仅 1 组 `stage`/`checkpoint`/`done`（§六 AC3，另附测试断言过弱与 S9 账本观察） |

### Checkpoint 1 汇总（`qa_template.md §4.3` 必填）

1. **通关条件逐条核对**：
   - `AC1`（真实上传 PPTX → 合法图谱 → 保存设置 → 完成诊断微测，走 `WEB-02/03/04/05` 真实入口，12 分钟内图谱可用）：**FAIL**（`96.47 s` 达标，但生产服务未接线 `jobRunner` 且未走真实浏览器入口）。
   - `AC2`（实报主金标节点与 `hard`/`soft` 边 P/R/F1，节点 F1 ≥ `0.70`、`hard` 边 F1 ≥ `0.65`）：**FAIL**（端到端 `hard` 边 F1=`0.2750`，组件级 `gold-input` 为 `0.6575`，存在口径歧义待裁决，见 §八）。
   - `AC3`（已持久化阶段在 worker 重启后可重放，无重复模型调用及计费）：**PASS**。
2. **本周期（T1–T7）feature 判定分布**（来源：`feature_list.json`）：
   - 全仓 `69` 项：`done = 61`，`todo = 8`。
   - **T1–T6**（`36` 项）：`T1 = 5/5 done`、`T2 = 5/5 done`、`T3 = 5/5 done`、`T4 = 6/6 done`、`T5 = 7/7 done`、`T6 = 8/8 done`（全部 `PASS` 归档）。
   - **T7**（`6` 项）：`WEB-01..05` 共 `5` 项 `done`，`GATE-01` 本轮 **`FAIL`**（`0` `BLOCKED`）。
3. **降级决策建议（`examgraph.md §11.2` 检查点 1）**：
   - 当前解析（S1 PPTX 178 页 0 无效证据）与图谱管线（S1–S7 `96.47 s` 产出合法 56 节点 DAG、节点 F1 `0.7547`）**均已打通**（且 T8 `AGENT-08` S8 讲义已交付），**无需**将 S8 降级为「原文大纲 + 术语表」。
   - 建议维持 **L0 主闭环优先**：① 在 `apps/api/src/server.ts` 接入默认 `runS1S7IngestJob`（或通过环境变量/独立 worker 消费 `graph` 队列）并补真实浏览器 `WEB-02→03→04→05` 端到端走查；② 请负责人裁决 `GATE-01 AC2` 口径（沿用 `AGENT-04` `gold-input` 口径，还是要求端到端 S1–S7 `hard` 边 F1 ≥ `0.65`；若选后者，须先调优 S2 章节切分与 S4 推理再重跑）；③ 另注 D11 参考指标：端到端 `predicted-graph.json` 节点数 `56 ≥ 20`、11 章每章最少 `3` 节点 `≥ 3`、`CourseGraphSchema`/DAG/证据全部 `0` 违规（讲义/题库/图表降级率归 `QA-01`/`TRACK-03`）。
4. **不做的事**：本报告不夹带新功能需求。

## 三、通过 / 失败原因

### AC1 失败
- **期望**：按 `GATE-01.acceptance[0]` 的 `check`，用主金标 PPTX 走 `WEB-02/03/04/05` 的**真实入口**（含真实 API 服务调度 S1–S7、SSE 进度推送、设置保存与诊断微测完成），12 分钟内图谱可用且产生持久结果。
- **实际**：
  1. **生产入口未接线**：`apps/api/src/server.ts:302-310` 的 `main()` 调用 `buildServer()` 时未传入 `jobRunner`，且全文件无 `runS1S7IngestJob` 引用；真实启动服务后，`POST /api/v1/courses/:id/ingest` 仅写 `queued` 任务行，不会触发 S1–S7。
  2. **绕过浏览器入口与 SSE**：`scripts/gate01-run.ts:132-246` 全部使用 Fastify `app.inject()` 直调路由，未通过 `WEB-02/03/04/05` 浏览器界面；且文件头注释（line 5）声称走了 `GET /jobs/:id/events SSE`，实际代码从未订阅该 SSE，仅 `await lastJobPromise`（line 178）。
  3. **诊断微测验真不足**：`apps/api/src/workers/ingest.ts:696` `seedDiagnosticQuiz` 每个课程仅生成前 3 章各 1 节点（实跑 `quizCount = 3`），且 `scripts/gate01-run.ts:235` 对全部 3 题硬编码 `answer: 'A'`，未按 `qtype` 提交答案亦未校验 `/grade` 响应 `statusCode === 200`。
  4. **非阻断补充发现**：`ingest.ts:285-305` S1 仅解析 `pptx`（`pdf`/`image` 缺 `doc_pages` 时仅告警跳过）；`ingest.ts:615` 将未绑定 `PgLedger` 的 `stageClient` 传给 `seedDiagnosticQuiz`，S9 消耗未计入 `jobs.checkpoint.usage`；`ingest.ts:640` 在 S7 后直接发 `done`（与 D7 裁决「S12 发最终 done」需在接 S8–S12 时对齐）；`api.monthly_usage` 未在 `ingest.ts` 回写（独立探针 `monthlyUsageRows: []`）。
- **定位**：`apps/api/src/server.ts:302-310`、`scripts/gate01-run.ts:5,132-246`、`apps/api/src/workers/ingest.ts:285-305,615,640,696`。
- **影响范围**：真实部署环境下陌生用户无法走通 T7 上传→生成图谱→微测闭环。
- **严重级别**：**P0**（CheckPoint 1 核心端到端闭环未在真实入口打通）。

### AC2 失败
- **期望**：按 `TRACK-02` 同一版真值与匹配口径复算，逐类汇报节点与 `hard`/`soft` 边的 P/R/F1 及分母，满足节点 F1 ≥ `0.70`、`hard` 边 F1 ≥ `0.65`。
- **实际**：
  - 组件级独立口径达标：`AGENT-03` 节点 F1 = **`0.8000`**（`tp=44, fp=16, fn=6`）；`AGENT-04` `gold-input` `hard` 边 F1 = **`0.6575`**（`tp=24, fp=7, fn=18`，`P=0.7742, R=0.5714`，距门槛仅余 `+0.0075`）。
  - **端到端 `GATE-01`（`.tmp/workflow/gate01/predicted-graph.json`）`hard` 边不达标**：经 `agent03-pair.ts` 配对后，节点 F1 = **`0.7547`**（`tp=40, fp=16, fn=10` ≥ `0.70`），但 **`hard` 边 F1 = `0.2750`**（`tp=11, fp=27, fn=31`，`P=0.2895, R=0.2619`），`soft` 边 F1 = **`0.0690`**（`tp=1, fp=11, fn=16`），`allEdges` F1 = **`0.2202`**（`tp=12, fp=38, fn=47`）。即便剔除未配对节点干扰、仅在 40 个已配对节点的诱导子图上计算（`predHard=24, goldHard=31, tp=11`），`hard` 边 F1 仍仅 **`0.4000`**（`0` 反向命中，忽略边类型仅多命中 `2` 条至 `13`），与 `0.65` 差距达 `0.25–0.375`。`.tmp/workflow/gate01/report.json:107` 自身亦记录 `"hardEdgeF1Pass": false`。
  - 根因分析：端到端 S2 将主金标切为 **`11` 章**（金标为 **`8` 章**），改变 S4 章内/跨章上下文；叠加 S3 产 `56` 节点（`10` 金标未匹配、`16` 预测多出），进一步放大边误差。
- **定位**：`.tmp/workflow/gate01/report.json:80-107`、`scripts/gate01-run.ts:261-289`、`apps/api/src/workers/ingest.ts:326-425`。
- **影响范围**：端到端自动建图的先修关系精确度与召回率远低于预期，直接影响下游拓扑排序与排期质量；且 AC2 口径（`gold-input` vs 端到端）需负责人书面裁决（见 §八）。
- **严重级别**：**P1**。

### AC3 通过（附非阻断测试健壮性观察）
- 真实 Postgres 下 `gate01.integration.test.ts` 与独立 3 轮重启探针均证明：已提交步骤（S1–S3、S4–S6）在 worker 重启后跳过，不重复调用 LLM、不重复计入 `jobs.checkpoint.usage.steps` 与 `job_events`。
- **非阻断观察**：`apps/api/src/gate01.integration.test.ts:183-184` 对 `outcome.usageTokens` 与 `llmCalls` 仅使用宽松的 `toBeGreaterThanOrEqual`，未能独自锁死「零重复计费/零重复调用」；建议收紧为按步断言 `usage.steps.S2/S3` 不变及 `run2` 零 S1–S3 provider 调用。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node 22 / pnpm 11 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. AC1：检查 server.ts 是否接线默认 jobRunner
Select-String -Path apps/api/src/server.ts -Pattern 'runS1S7IngestJob|jobRunner'

# 2. AC2：独立校验 schema/DAG/证据并重算 GATE-01 端到端与 AGENT-04 gold-input P/R/F1
pnpm exec tsx .tmp/workflow/qa-gate01-f1-audit.ts
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/qa-gate01-paired.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type soft
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01/predicted-graph.json

# 3. AC3：真实 Postgres 集成测试与独立 3 轮中断重放探针
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts
pnpm exec tsx .tmp/workflow/qa-gate01-ac3-probe.ts
```

- **复现稳定性**：AC1 接线检查、AC2 既有产物重算、AC3 重放探针均每次必现；重新在线跑 `scripts/gate01-run.ts` 会受 `qwen3.8-flash` 随机性影响（节点/边数及 F1 会有波动）。
- **最小复现数据**：`.tmp/workflow/gate01/{predicted-graph.json,report.json}`、`.tmp/workflow/agent04/{gold-input-predicted.json,report.json}`、`data/presets/tcpip-routing-2026/graph.json`、`data/fixtures/pptx/minimal.pptx`。

## 五、解决方案

**修复方案 A（推荐）**
1. **AC1 · 接线真实服务入口与浏览器走查**
   - 改动文件：`apps/api/src/server.ts`、`apps/api/src/workers/ingest.ts`、`scripts/gate01-run.ts`（及新增 Playwright 走查脚本）。
   - 改动内容：
     - 在 `server.ts` `main()` 中为 `buildServer()` 注入默认 `jobRunner`（从环境变量构建 `LLMClient` + `createObjectStoreFromEnv()` + `runS1S7IngestJob`；无 LLM key 时显式报错/降级日志，不静默卡死在 `queued`）。
     - `ingest.ts` 中 `seedDiagnosticQuiz` 改为传入 `boundClient`（`llmClient.withLedger(ledger)`）以便 S9 消耗记账；待 S12 全管线接线时统一由 S12 回写 `api.monthly_usage` 与最终 `done`。
     - 用真实浏览器（Playwright）启动 Fastify + Postgres + Vite，以主金标 PPTX 完整走通 `WEB-02` 上传 → `WEB-03` SSE 进度订阅 → `WEB-04` 保存设置 → `WEB-05` 诊断微测（按真实 `qtype` 答题并断言 `/grade` 200 及刷新持久读回）。
     - 若需保留 `scripts/gate01-run.ts` 作 CLI 烟测，应真正订阅 `/api/v1/jobs/:jobId/events` 并按 `qtype` 提交且校验 `g.statusCode === 200`。
2. **AC2 · 裁决口径或调优 S2/S4**
   - **路径 1（需负责人裁决）**：若确认 `GATE-01 AC2` 沿用 `AGENT-03/04` 各自口径（节点用 S3 预测图、边用 `gold-input`），须同步修订 `feature_list.json` `GATE-01.acceptance[1]` 表述并明示端到端 `hard` 边 F1 现值（`0.2750`）作为基线观察项。
   - **路径 2（工程调优）**：若要求端到端 S1–S7 `hard` 边 F1 ≥ `0.65`，须调整 S2 章节切分策略（当前 `11` 章 vs 金标 `8` 章）与 S4 依赖提示/跨章摘要筛选（提高已配对子图 `0.4000 → ≥0.65`），同时注意 `AGENT-04` `gold-input` 当前 `0.6575` 余量偏薄（仅 `+0.0075`）。
3. **AC3 · 收紧回归断言（非阻断加固）**
   - 改动文件：`apps/api/src/gate01.integration.test.ts`
   - 改动内容：在 `run1` 后记录 `usage.steps.S2`、`usage.steps.S3` 与 `run2` 期间各阶段调用列表，将第 183–184 行 `toBeGreaterThanOrEqual` 改为断言 `S1/S2/S3` 调用数为 `0` 且 `S2/S3` Token 计数严格等于 `run1`。
- **回归风险**：修改 `server.ts` 默认 `jobRunner` 时须保持 `buildServer()` 无副作用（不在 import 或测试缺 key 时自动发外网请求）；调整 S2/S4 prompt 须同步复跑 `AGENT-03`/`AGENT-04` 全量 AC 与 `pnpm verify`。
- **预计工作量**：AC1 接线与浏览器走查 2–4 小时；AC3 断言收紧 0.5 小时；AC2 视裁决（若走调优需 0.5–1.5 天）。
- **验收复跑清单**：`GATE-01` AC1、AC2、AC3 + `pnpm verify` + `pnpm schema:check`；若动 S2/S4 另复跑 `AGENT-03`、`AGENT-04`。

## 六、证据附录

### AC1

**执行命令**

```powershell
Select-String -Path apps/api/src/server.ts -Pattern 'runS1S7IngestJob|jobRunner'
Get-Content .tmp/workflow/gate01/report.json
pnpm exec tsx .tmp/workflow/qa-gate01-f1-audit.ts
```

**真实输出（`server.ts` 接线检索 + `report.json` 与 `gate01Structure` 核心字段）**

```text
apps\api\src\server.ts:68:  jobRunner?: (job: IngestJob) => void | Promise<void>;
apps\api\src\server.ts:223:      ...(options.jobRunner === undefined ? {} : { jobRunner: options.jobRunner }),

# .tmp/workflow/gate01/report.json (节选字段原文)
  "model": "qwen3.8-flash",
  "courseId": "c_331ac914-826c-481a-9016-00f657af56f2",
  "jobId": "j_5cc5862d-8464-4bf8-b22c-422c863a9ca3",
  "jobStatus": "done",
  "completedSteps": ["S1", "S2", "S3", "S4", "S5", "S6", "S7"],
  "llmCallCount": 30,
  "totalTokens": 360985,
  "graphReadyMs": 96468,
  "totalElapsedMs": 98274,
  "within12Min": true,
  "predictedNodeCount": 56,
  "predictedEdgeCount": 55,
  "goldNodeCount": 50,
  "goldEdgeCount": 59,
  "quizCount": 3,
  "leakedSecretFields": false,
  "gradedCount": 3,
  "settingsPersisted": true

# qa-gate01-f1-audit.ts 输出（schema / DAG / 证据 / 章节 / §1.3 核对）
  "schemaValidation": {
    "gold": true,
    "gate01Predicted": true,
    "agent04GoldInput": true
  },
  "gate01Structure": {
    "chapters": 11,
    "nodes": 56,
    "minNodesPerChapter": 3,
    "chapterNodeCounts": {
      "ch1": 3, "ch2": 5, "ch3": 6, "ch4": 6, "ch5": 6, "ch6": 6,
      "ch7": 3, "ch8": 4, "ch9": 6, "ch10": 6, "ch11": 5
    },
    "edges": 55,
    "edgeTypes": { "hard": 38, "soft": 12, "related": 5 },
    "weightSum": 99.99999999999994,
    "dag": { "isDag": true, "seen": 56, "total": 56, "badEndpoints": 0 },
    "evidence": { "nodeRefs": 459, "edgeRefs": 479, "invalid": 0, "empty": 0 },
    "isolatedNodes": 2,
    "graphReadyMs": 96468,
    "totalElapsedMs": 98274,
    "totalTokens": 360985,
    "llmCallCount": 30,
    "quizCount": 3,
    "leakedSecretFields": false
  }
```

**补充核查**：`Select-String -Path scripts/gate01-run.ts -Pattern 'events|answer:'` 可确认 `gate01-run.ts` 从未请求 `/jobs/:id/events`（仅 line 5 注释提及），且 line 235 对 `/grade` 硬编码 `answer: 'A'` 未校验响应状态码。`graphReadyMs=96468ms`（1.61 min，低于 `12 min` 及 §1.3 `6 min`）与 `totalTokens=360985`（低于 §1.3 `1,200,000`）均达标。

**判定**：**FAIL**（真实服务 `server.ts` 未接线 `runS1S7IngestJob`，且未走 `WEB-02/03/04/05` 真实浏览器入口与 SSE）。

### AC2

**执行命令**

```powershell
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/qa-gate01-paired.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type soft
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01/predicted-graph.json
```

**真实输出（完整原样）**

```text
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/qa-gate01-paired.json"
{
  "nodes": {
    "tp": 40,
    "fp": 16,
    "fn": 10,
    "precision": 0.7142857142857143,
    "recall": 0.8,
    "f1": 0.7547169811320756
  },
  "hard": {
    "tp": 11,
    "fp": 27,
    "fn": 31,
    "precision": 0.2894736842105263,
    "recall": 0.2619047619047619,
    "f1": 0.2750000000000001
  },
  "soft": {
    "tp": 1,
    "fp": 11,
    "fn": 16,
    "precision": 0.08333333333333333,
    "recall": 0.058823529411764705,
    "f1": 0.06896551724137931
  },
  "allEdges": {
    "tp": 12,
    "fp": 38,
    "fn": 47,
    "precision": 0.24,
    "recall": 0.2033898305084746,
    "f1": 0.22018348623853212
  }
}
PAIRED_EXIT=0
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/agent04/gold-input-predicted.json" "--type" "hard"
{
  "type": "hard",
  "tp": 24,
  "fp": 7,
  "fn": 18,
  "precision": 0.7741935483870968,
  "recall": 0.5714285714285714,
  "f1": 0.6575342465753424
}
A4_HARD_EXIT=0
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/agent04/gold-input-predicted.json" "--type" "soft"
{
  "type": "soft",
  "tp": 2,
  "fp": 11,
  "fn": 15,
  "precision": 0.15384615384615385,
  "recall": 0.11764705882352941,
  "f1": 0.13333333333333333
}
A4_SOFT_EXIT=0
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/gate01/predicted-graph.json"
{
  "nodes": {
    "tp": 4,
    "fp": 52,
    "fn": 46,
    "precision": 0.07142857142857142,
    "recall": 0.08,
    "f1": 0.07547169811320756
  },
  "hard": {
    "tp": 0,
    "fp": 38,
    "fn": 42,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "soft": {
    "tp": 0,
    "fp": 12,
    "fn": 17,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "allEdges": {
    "tp": 0,
    "fp": 50,
    "fn": 59,
    "precision": 0,
    "recall": 0,
    "f1": 0
  }
}
RAW_EXIT=0
```

**附加诊断（摘自 `qa-gate01-f1-audit.ts`，与 `.tmp/workflow/gate01/report.json` 逐字段 `true` 一致）**

```text
  "gate01HardEdgeDiagnostics": {
    "predHardTotal": 38,
    "predHardBothEndpointsPaired": 24,
    "goldHardTotal": 42,
    "goldHardBothEndpointsPaired": 31,
    "exactTp": 11,
    "reversedDirectionMatches": 0,
    "untypedEndpointMatchesOnBothPaired": 13,
    "inducedPrecision": 0.4583333333333333,
    "inducedRecall": 0.3548387096774194,
    "inducedF1": 0.4
  },
  "agent03NodePairing": {
    "tp": 44, "fp": 16, "fn": 6,
    "precision": 0.7333333333333333, "recall": 0.88, "f1": 0.8
  },
  "reportConsistency": {
    "gReportMatchesNodes": true,
    "gReportMatchesHard": true,
    "gReportMatchesSoft": true,
    "gReportMatchesAll": true
  }
```

**判定**：**FAIL**（`AGENT-03` `0.8000` 与 `AGENT-04` `gold-input` `0.6575` 各自达标，但 `GATE-01` 端到端 `hard` 边 F1 仅 `0.2750`、诱导子图 `0.4000`，远低于 `0.65`）。

### AC3

**执行命令 1（仓库集成测试）**

```powershell
$env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts
```

**真实输出 1**

```text
$ vitest run "src/gate01.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/gate01.integration.test.ts (1 test) 498ms
   ✓ GATE-01 AC3 S1–S7 checkpoint restart replay (1)
     ✓ S3 已提交后模拟崩溃，重启恢复跳过 S1–S3（零重复调用及计费）并完成 S4–S7 发布 451ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  21:58:14
   Duration  1.44s (import 50%, tests 38%, transform 11%)
```

**执行命令 2（独立 3 轮中断重放与逐阶段计费核验探针）**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-gate01-ac3-probe.ts
```

**真实输出 2**

```text
AC3_PROBE_EXIT=0
{
  "crashErr": "SIMULATED_CRASH_BEFORE_S4",
  "outcome2": { "crashed": "SIMULATED_CRASH_BEFORE_S7" },
  "stepRuns": ["run1:S1", "run1:S2", "run1:S3", "run2:S4", "run2:S5", "run2:S6", "run3:S7"],
  "callLog": [
    { "run": 1, "stageGuess": "S2", "prompt": 100, "completion": 40, "sysHead": "# S2 章节切分与骨架（s2_v1） 你是课程结构助手。输入是同一门课的若干文档的页面标题清单和规则候选章首页。请把" },
    { "run": 1, "stageGuess": "S3", "prompt": 200, "completion": 60, "sysHead": "# S3 知识点抽取（s3_v1） 你是课程知识点抽取助手。输入是一章的抽取材料（正文、表格、公式、原页备注与可用图注" },
    { "run": 2, "stageGuess": "S4", "prompt": 120, "completion": 30, "sysHead": "# S4 先修依赖推理（s4_v1） 你是课程先修依赖分析助手。输入是若干知识点节点（每项含节点 ID、标题、摘要，以" },
    { "run": 2, "stageGuess": "S6", "prompt": 80, "completion": 20, "sysHead": "# S6 范围信号对齐（s6_scope_v1） 你是课程考试范围分析助手。输入是一门课程的知识点节点列表（每项含 n" }
  ],
  "run1Db": { "status": "running", "progress": 0.42857142857142855, "completed": ["S1", "S2", "S3"], "usage": { "steps": { "S2": 140, "S3": 260 }, "prompt": 300, "completion": 100 } },
  "run2Db": { "status": "running", "progress": 0.8571428571428571, "completed": ["S1", "S2", "S3", "S4", "S5", "S6"], "usage": { "steps": { "S2": 140, "S3": 260, "S4": 150, "S6": 100 }, "prompt": 500, "completion": 150 } },
  "run3Db": { "status": "done", "progress": 1, "completed": ["S1", "S2", "S3", "S4", "S5", "S6", "S7"], "usage": { "steps": { "S2": 140, "S3": 260, "S4": 150, "S6": 100 }, "prompt": 500, "completion": 150 } },
  "outcome3UsageTokens": 650,
  "outcome3NodeCount": 1,
  "eventsAfterRun1": [
    { "seq": 1, "type": "stage", "stage": "S1" }, { "seq": 2, "type": "checkpoint", "stage": "S1" },
    { "seq": 3, "type": "stage", "stage": "S2" }, { "seq": 4, "type": "checkpoint", "stage": "S2" },
    { "seq": 5, "type": "stage", "stage": "S3" }, { "seq": 6, "type": "node_added", "stage": null },
    { "seq": 7, "type": "checkpoint", "stage": "S3" }
  ],
  "eventsFinal": [
    { "seq": 1, "type": "stage", "stage": "S1" }, { "seq": 2, "type": "checkpoint", "stage": "S1" },
    { "seq": 3, "type": "stage", "stage": "S2" }, { "seq": 4, "type": "checkpoint", "stage": "S2" },
    { "seq": 5, "type": "stage", "stage": "S3" }, { "seq": 6, "type": "node_added", "stage": null },
    { "seq": 7, "type": "checkpoint", "stage": "S3" }, { "seq": 8, "type": "stage", "stage": "S4" },
    { "seq": 9, "type": "checkpoint", "stage": "S4" }, { "seq": 10, "type": "stage", "stage": "S5" },
    { "seq": 11, "type": "checkpoint", "stage": "S5" }, { "seq": 12, "type": "stage", "stage": "S6" },
    { "seq": 13, "type": "checkpoint", "stage": "S6" }, { "seq": 14, "type": "stage", "stage": "S7" },
    { "seq": 15, "type": "checkpoint", "stage": "S7" }, { "seq": 16, "type": "done", "stage": null }
  ],
  "monthlyUsageRows": []
}
```

**判定**：**PASS**（S1–S3 与 S4–S6 提交后重启均从下一未完成步继续，零重复 LLM 调用、零重复计费，事件序列无重复）。

## 七、批次附加检查

同一候选基线（`HEAD e83566ced89a77caa35c515f3ab053c13a00eb8e` + 14 项待提交变更，`BUNDLE_SHA256=2241dcb85f4a9a33eb8949d86b6da25ba93e84eb49d9e48a6cc1160fe45fcdb9`）的全量检查原文归档于 **`qa_reports/WEB-13-round1.md` 第七节**，结果均为通过：

| 检查项 | 结果 | 引用位置 |
|--------|------|----------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | `qa_reports/WEB-13-round1.md` §七 |
| `pnpm schema:check` | **PASS**（`32/32` 一致，`SCHEMA_EXIT=0`） | `qa_reports/WEB-13-round1.md` §七 |
| `pnpm --filter @examgraph/web build` / `@examgraph/api build` | **PASS**（均退出 `0`） | `qa_reports/WEB-13-round1.md` §七 |
| `pnpm --filter @examgraph/web test:e2e` | **PASS**（`38 passed`） | `qa_reports/WEB-13-round1.md` §七 |
| 公开契约 / ADR-3 包边界 / 密钥扫描 | **PASS**（88/0，`secretHits=0`） | `qa_reports/WEB-13-round1.md` §七 |

## 八、规格疑问（可选）

- **疑问 1 · `GATE-01 AC2` 口径冲突（需裁决）**：`feature_list.json` `GATE-01.acceptance[1]` 同时写「用 TRACK-02 同一版真值与匹配口径复算，核对 AGENT-03/04 的各自门槛」与「节点 F1 ≥0.70、hard 边 F1 ≥0.65」。然而 `docs/handoff.md §五`（2026-12-15）已裁决 `AGENT-04 AC1` 仅使用 **`gold-input`** 口径（当前 `0.6575 ≥ 0.65`），而 `GATE-01` 端到端实跑 S1–S7 的 `hard` 边 F1 仅为 **`0.2750`**（已配对子图 `0.4000`）。
  - 建议：负责人书面明确 `GATE-01 AC2` 采用 `gold-input` 还是端到端 S1–S7 门槛。按 `qa_template.md §3.2`，在裁决前本报告严判 **`FAIL`**。
- **疑问 2 · `done` 时点与 `api.monthly_usage`**：`ingest.ts:640` 在 S7 后直接发出 `done` 事件（以适配 `WEB-03` 结束状态），与 D7 局部裁决「S7 发布图谱但不发 `done`，S12 发最终 `done`」存在口径差异；`api.monthly_usage` 当前未回写。请在接入 S8–S12 完整管线时统一。
- **疑问 3 · 诊断微测题量口径**：`seedDiagnosticQuiz` 为前 3 章各生成 1 节点（`quizCount = 3`），与 `WEB-05`「每章 2–3 题」口径不一致，建议明确 T7 诊断最低题量。
- 需裁决方：**项目负责人**。

## 九、结论摘要

`GATE-01` round 1 总判定为 **`FAIL`**：AC3（真实 Postgres 3 轮中断重放零重复调用与计费）`PASS`，共同基线全量门禁全绿；但 AC1 `FAIL`（`server.ts` 未接线 `runS1S7IngestJob`、`gate01-run.ts` 未走 `WEB-02/03/04/05` 浏览器入口及 SSE 且判分硬编码 `'A'`，尽管 S1–S7 自身 `96.47 s` 产出了合法 56 节点 DAG 图谱），AC2 `FAIL`（端到端 `hard` 边 F1=`0.2750`、诱导子图 `0.4000`，远低于 `0.65`，尽管组件口径 `AGENT-03` `0.8000` / `AGENT-04` `gold-input` `0.6575` 各自达标）。无需触发 `§11.2` 将 S8 降级为原文大纲；请接线真实服务并走浏览器闭环，且由负责人裁决 AC2 口径后开 round 2 复验。
