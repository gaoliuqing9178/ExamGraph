# 验收报告 · GATE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | GATE-01 |
| feature_title | T7 实际走通上传、图谱发布、设置和诊断微测；解析或图谱未打通时，按 §11.2 预备原文大纲加术语表 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-26 / T7** |
| 报告生成时间 | 2026-12-26 19:08 |
| 代码基线 | `HEAD dceecf7bfe802f7ff6c3e42c76163c4b27d90990` + 24 项待提交变更（不含 4 个无关未跟踪文件）；冻结清单 `.tmp/workflow/gate01-r2-freeze/manifest.json`（`BUNDLE_SHA256=482360160f96c3a4fef964508f5c66742717ce570c15d44c859d1cdfac1f66f3`，验收前后两次核验一致，0 处失配） |
| 候选实跑配置 | `LLM_PROVIDER=deepseek`, `DEEPSEEK_MODEL=deepseek-flash`, `DEEPSEEK_REASONING_EFFORT=max`, `S4_CROSS_MODE=top5`, `S4 timeoutMs=600000`, `maxTokensMax=65536`, `maxTokensHigh=32768`；真值 `data/presets/tcpip-routing-2026/graph.json`（v1） |
| 验收方 | `QA-GATE01-R2`（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS**（附告警） | 核验冻结的 `WEB-02→03→04→05` 真实浏览器产物与生产入口 `server.ts` 接线：主金标 PPTX 经 S1–S7 于 `668.8 s`（`11.15 min ≤ 12 min`）发布合法 44 节点 / 80 边 DAG（0 无效证据），S7 保持 `running`、S12 唯一发 `done`（`891.0 s`），设置刷新持久化、9 道诊断题全 HTTP 200 并写入 44 节点状态，月用量精确对账 `783260 = 783260`；**但存在 `summary.json` 吞掉 S4 告警、缺分步快照哈希、`graphReadyMs > §1.3 6 min 目标`、`ch9=2 < 3` 等告警（§三/§六 AC1）** |
| AC2 | **FAIL** | 按 `TRACK-02` v1 真值与 `scripts/agent03-pair.ts` 复算：历史组件基线 `AGENT-03` 节点 F1=`0.8000`、`AGENT-04` gold-input `hard` F1=`0.6506`（`deepseek-flash max 65k` 为 `0.6747`）均过各自门槛；**但按 2026-12-25 裁决作准的 S1–S7 最终图（`predicted-graph.json`）节点 F1=`0.8723` 达标而 `hard` 边 F1=`0.3556`（`tp=16, fp=32, fn=26`；41 配对节点诱导子图 `0.4571`），低于 `0.65` 门槛 `0.2944`（§六 AC2）** |
| AC3 | **PASS** | 独立执行真实 Postgres `gate01.integration.test.ts`（3/3 passed，728 ms）：S3 后崩溃与 S8 前崩溃两轮重启均跳过已提交步、零重复模型调用与计费，S7 保持 `running` / 0 `done`，S12 清理 `tmp/jobs/<jobId>/` 后唯一发 `done`，`PgLedger` `attemptId` 幂等与月度额度阻断及 3×3 诊断补齐断言全过（§六 AC3） |

### Checkpoint 1 汇总（`qa_template.md §4.3` 必填）

1. **通关条件逐条核对**：
   - `AC1`（真实 PPTX 上传 → 合法图谱 → 保存设置 → 完成诊断微测，走 `WEB-02/03/04/05` 真实入口，12 分钟内图谱可用）：**PASS（附告警）**（`graphReadyMs=668799 ms` = `11.15 min ≤ 12 min`，`summary.json` 存在吞告警与空分步哈希缺陷）。
   - `AC2`（固定真值与配对规则，分别报告组件与最终图全类 P/R/F1，GATE-01 门槛以 S1–S7 最终图为准：节点 F1 ≥ `0.70`、`hard` 边 F1 ≥ `0.65`）：**FAIL**（最终图节点 F1=`0.8723` 达标，但 `hard` 边 F1=`0.3556 < 0.65`，且连续第 2 轮 FAIL）。
   - `AC3`（已持久化阶段在 worker 重启后可重放，无重复模型调用及计费）：**PASS**。
2. **本周期 feature 判定分布**（来源：`feature_list.json`）：
   - 全仓 `69` 项：`done = 62`，`review = 0`，`todo = 7`。
   - **T1–T6**（`36/36 done`）：`T1 = 5/5`、`T2 = 5/5`、`T3 = 5/5`、`T4 = 6/6`、`T5 = 7/7`、`T6 = 8/8`。
   - **T7**（`5/6 done`）：`WEB-01..05` `done`；`GATE-01` 本轮 **`FAIL`**（`0` `BLOCKED`）。
   - **T8–T10**（`17/17 done`）：`T8 = 4/4`、`T9 = 6/6`、`T10 = 7/7`。
   - **T11–T12**（`4/10 done`）：`T11 = 4/8`（余 `QA-01`、`QA-02`、`TRACK-03`、`GATE-03`），`T12 = 0/2`（`OPS-01`、`OPS-02`）。
3. **降级决策建议（`examgraph.md §11.2` 检查点 1）**：
   - S1 PPTX 解析（178 页 0 无效证据）与 S1–S7 图谱管线（44 节点 / 80 边 DAG、0 孤立节点、节点 F1=`0.8723`）以及 S8 初始 5 篇讲义（4 篇正常 + 1 篇原文大纲降级）**均已打通**，**无需**将 S8 全局降级为「原文大纲 + 术语表」。
   - 建议维持 **L0/L1 主闭环优先**：当前端到端唯一硬阻断为 `GATE-01 AC2` 的 S1–S7 `hard` 边 F1（`0.3556` vs `0.65`）及 `S4` 跨章输入 token 比告警（`75.5%` > `60%`）。若继续攻关端到端 `hard` 边 F1，须先收紧 S4 跨章输入并调优 S2/S3/S4 衔接（注：AC2 已连续 **2** 轮 FAIL，按 `qa_template.md §4.2`，若第 3 轮仍 FAIL 须升级重审该门槛可达性或调整口径）；同时按 D11（`examgraph.md §9.4`），本轮 `predicted-graph.json` 中 `ch9` 仅 `2` 节点（`< 3`），暂属「需提示」而非严格「可用」。
4. **不做的事**：本报告不夹带新功能需求。

## 三、通过 / 失败原因

### AC1 通过（附重要告警与局限）
- **期望**：真实服务入口接线 `runCourseIngestJob`，通过 `WEB-02/03/04/05` 真实浏览器入口上传主金标 PPTX，12 分钟内产出合法图谱，S7 保持 `running` 且仅 S12 发 `done`，设置与 9 道诊断微测持久落库，月用量精确对账。
- **实际**：核验通过（全部核心行为成立，见 §六 AC1 冻结产物哈希、截图、DB 对账与 `audit.ts` 独立校验），但发现以下 **6 项告警/缺陷**（未改变 AC1 闭环事实，但须在后续修复与披露）：
  1. **`summary.json` 吞掉 S4 告警且分步快照哈希为空（严重度：P2）**：`scripts/gate01-browser-verify.mjs:251-258` 读取 `checkpoint.steps` 与 `checkpoint.steps.S4.output.warnings`，但 `pgStore()` 实际只写入 `checkpoint.output`（无 `checkpoint.steps` 键），导致 `summary.json` 输出 `"s4Warnings": []` 与 `"stageCheckpointHashes": {}`。核查 `job-checkpoint.json` 原文，`output.warnings` 实际包含 **6 条告警**：
     - `"S4 跨章输入 token 为章内输入的 75.5%，超过 60% 上限"`（超过 `packages/agent/src/stages/s4-edges.ts:27` `S4_CROSS_TOKEN_RATIO_LIMIT = 0.6`）
     - `"S6: 未提供真题、范围或作业信号（或无可用节点），跳过对齐并标降级"`
     - `"EXAM_UNAVAILABLE"`
     - `"HOMEWORK_UNAVAILABLE"`
     - `"S7: 44 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"`
     - `"S8: 1 篇初始讲义以原文大纲降级发布。"`
  2. **耗时超 `§1.3` 6 分钟目标（严重度：P2 观察）**：`graphReadyMs = 668799 ms`（`11.15 min`），满足 AC1 的 `≤ 12 min`（余量 `51.2 s`），但高于 `examgraph.md §1.3`「完整导入（200 张 PPTX）< 6 分钟（待实测）」目标；`totalDoneMs = 890979 ms`（`14.85 min`）。
  3. **浏览器日志与本地存储参数失配（严重度：P3）**：`.tmp/workflow/gate01-browser-dsmax.log` 与 `summary.json` 正文完全相同（仅 CRLF vs LF 行尾差异，故 SHA-256 不同），未保留逐条 SSE 文本日志；且 `scripts/gate01-browser-verify.mjs:81-82` 传入 `STORAGE_DRIVER: 'local'`、`STORAGE_LOCAL_DIR: storageDir`，但 `apps/api/src/storage.ts:215-229` 仅检查 `S3_ENDPOINT`（未配时固定落 `.tmp/api-objects`），致使 `.tmp/workflow/gate01-browser/storage/` 目录为空。
  4. **D11 与非核心阶段观察（严重度：P3）**：`ch9` 仅 `2` 节点（`< 3`），S8 生成 `5` 篇讲义中 `1` 篇降级为原文大纲，`S10`/`S11` 为 `skipped_unconfigured`（`diagramCount=0`, `chars=0`）；`predicted-graph.json` 顶层无 `warnings` 字段（`CourseGraphSchema` 未定义 `warnings`），`pipeline.models` 为 `{}`。
  5. **`server.ts` 默认 runner 细节（严重度：P3）**：`apps/api/src/server.ts:356-380` 在 `override=false` 时将 `...process.env` 展开在显式 `LLM_*` 键之后（宿主存在残留 `LLM_*` 变量时会覆盖 `targetModel`）；`server.ts:435-443` 失败兜底事件硬编码 `stage: 'S1'`。
  6. **执行口径说明**：AC1 浏览器在线 `deepseek-flash` 实跑产物系核验冻结目录 `.tmp/workflow/gate01-browser/`（哈希与清单一致，未重跑在线模型以免篡改哈希与重复计费）；图谱 schema / DAG / 证据 / Token 对账由本轮独立脚本复算通过。

### AC2 失败
- **期望**：按 `docs/handoff.md §五`（2026-12-25 负责人裁决）及 `feature_list.json` `GATE-01.acceptance[1]`，使用 `TRACK-02` v1 真值（`data/presets/tcpip-routing-2026/graph.json`）和 `scripts/agent03-pair.ts` 固定配对规则，分别报告组件指标与 S1–S7 最终图全类指标；**`GATE-01` 门槛以 S1–S7 最终图为准**：节点 F1 ≥ `0.70`、**`hard` 边 F1 ≥ `0.65`**。
- **实际**：
  - **组件级历史基线（仅作 `AGENT-03`/`AGENT-04` 验证，不替代端到端门槛）**：
    - `AGENT-03` S3（2026-12-15，`.tmp/workflow/agent03/predicted-graph.json`）：节点 F1 = **`0.8000`**（`tp=44, fp=16, fn=6` ≥ `0.70`）。
    - `AGENT-04` gold-input 最新（`.tmp/workflow/agent04/gold-input-predicted.json`）：`hard` 边 F1 = **`0.6506`**（`tp=27, fp=14, fn=15`，`P=0.6585, R=0.6429` ≥ `0.65`）。
    - `deepseek-flash max 65k` gold-input（`.tmp/workflow/deepseek-ab/gold-top5-max.json`）：`hard` 边 F1 = **`0.6747`**（`tp=28, fp=13, fn=14`，`P=0.6829, R=0.6667` ≥ `0.65`）；`soft` 边 F1 = `0.3111`（`tp=7, fp=21, fn=10`）。
  - **S1–S7 最终图（`GATE-01` 作准口径，`.tmp/workflow/gate01-browser/predicted-graph.json`）**：
    - **节点**：`tp=41, fp=3, fn=9`，`P=0.9318`，`R=0.8200`，**F1 = `0.8723`**（≥ `0.70`，达标；较 round 1 `0.7547` 提升 `+0.1176`）。
    - **`hard` 边**：`tp=16, fp=32, fn=26`，`P=0.3333`，`R=0.3810`，**F1 = `0.3556`**（**`< 0.65`，差 `-0.2944`，不达标**；较 round 1 `0.2750` 提升 `+0.0806`，仍远低于门槛）。
    - **`soft` 边**：`tp=2, fp=28, fn=15`，`P=0.0667`，`R=0.1176`，F1 = `0.0851`。
    - **`allEdges`**：`tp=18, fp=60, fn=41`，`P=0.2308`，`R=0.3051`，F1 = `0.2628`。
    - **诱导子图诊断（仅限 41 个已配对节点，非门槛口径）**：`predHardBothPaired=38, goldHardBothPaired=32, tp=16, reversed=0, untyped=20`，`P=0.4211, R=0.5000, F1=0.4571`（较 round 1 `0.4000` 仅升 `+0.0571`）；金标 `hard` 召回拆分：章内 `12/24`（50.0%）、跨章 `4/18`（22.2%）。
    - **叠加 S4 预算比例越界告警**：`job-checkpoint.json` 记录 `S4 跨章输入 token 为章内输入的 75.5%，超过 60% 上限`（预测 9 章导致每章 top-5 选入过多跨章节点，且产出 `48` 条 `hard` + `30` 条 `soft` 边，`hard` 精确率仅 `0.3333`）。
- **定位**：`.tmp/workflow/gate01-browser/predicted-graph.json`、`.tmp/workflow/gate01-browser/job-checkpoint.json`、`packages/agent/src/stages/s4-edges.ts:27,221-265,805-827`、`packages/agent/prompts/s4_v1.md`。
- **影响范围**：端到端自动建图的先修关系精确率（`33.3%`）和跨章召回率（`22.2%`）均偏低，直接影响下游拓扑排序、剪环与排期建议可信度。
- **严重级别**：**P1**（`GATE-01 AC2` 端到端硬门槛未达标，连续第 2 轮 FAIL）。

### AC3 通过
- 真实 Postgres 下独立重跑 `apps/api/src/gate01.integration.test.ts`（3/3 passed，728 ms），验证：
  - Run 1 提交 `S1–S3` 后在 `S4` 前崩溃：`status='running'`, `steps.S2=140`, `steps.S3=260`, `api.monthly_usage.tokens` 与预期一致。
  - Run 2 跳过 `S1–S3`（`callByRun[2]` 零 S2/S3 调用、`steps.S2/S3` 不变）提交 `S4–S7` 后在 `S8` 前崩溃：`courses.status='ready'`, `jobs.status='running'`, `graphReadyAt` 非空，`done` 事件计数 `0`。
  - Run 3 从 `S8` 续跑至 `S12`（零 S2/S3/S4/S6 模型调用，`steps.S9 > 0`），`api.monthly_usage` 精确对账（含模拟 S10 `350` 字符不双记账），`tmp/jobs/<jobId>/` 已清理且正式课件保留，`done` 事件恰好 `1` 条。
  - `PgLedger` 同 `attemptId` 幂等 no-op、新 `attemptId` 照常累计并触发月额度阻断。
  - `seedDiagnosticQuiz` 固定前 3 章 × 3 题共 9 题、重跑按章补齐缺额（1+8=9）且排除 `openSelfChecks`。
- 源码契约核查通过：`apps/api/src/workers/ledger.ts`（串行锁 + `for update of c,j` + `recordedAttempts` + 同事务写 `api.monthly_usage`）、`apps/api/src/queue.ts`（`pg_advisory_lock` + `done = stage === 'S12'` + `doneExists` 防重复）、`apps/api/src/workers/ingest.ts`（S9 走 `makeStageClient(ctx)` 绑定同一 `PgLedger`，S12 只读对账不累加）。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node 22 / pnpm 11 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 核验冻结清单 BUNDLE_SHA256 与产物哈希
$m = Get-Content -LiteralPath '.tmp/workflow/gate01-r2-freeze/manifest.json' -Raw -Encoding utf8 | ConvertFrom-Json
$computed = foreach ($e in $m.entries) { $p = $e -split '  ', 2; "$((Get-FileHash -LiteralPath $p[1] -Algorithm SHA256).Hash.ToLower())  $($p[1])" }
$sha = [System.Security.Cryptography.SHA256]::Create()
$h = ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes(($computed -join "`n") + "`n")) | ForEach-Object { $_.ToString('x2') }) -join ''
"BUNDLE_ACTUAL=$h MATCH=$($h -eq $m.bundleSha256)"

# 2. AC1 & AC2：独立复算图谱 schema/DAG/证据/Token 对账与配对指标（不覆盖 .tmp/workflow/agent03/ 历史文件）
pnpm exec tsx .tmp/workflow/qa-gate01-r2/audit.ts
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/qa-gate01-r2/cand-paired.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser/predicted-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type soft

# 3. AC3：真实 Postgres 集成测试
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts

# 4. 批次附加检查
pnpm schema:check
pnpm --filter @examgraph/agent build; pnpm --filter @examgraph/api build; pnpm --filter @examgraph/web build
$env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm verify
pnpm --filter @examgraph/web test:e2e
```

- **复现稳定性**：冻结哈希核验、AC1 离线结构/对账核验、AC2 既有产物重算、AC3 Postgres 集成测试、`pnpm verify`、`schema:check`、`test:e2e` 均每次必现；重新在线跑 `scripts/gate01-browser-verify.mjs` 会受 `deepseek-flash` 随机性影响（节点数、边数、F1 与耗时均会波动）。
- **最小复现数据**：`.tmp/workflow/gate01-browser/{predicted-graph.json,job-checkpoint.json,summary.json,01-s7-graph-ready.png,02-s12-done.png,03-setup-saved.png,04-quiz-complete.png}`、`data/presets/tcpip-routing-2026/graph.json`、`data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`、`.tmp/workflow/agent03/predicted-graph.json`、`.tmp/workflow/agent04/gold-input-predicted.json`、`.tmp/workflow/deepseek-ab/gold-top5-max.json`。

## 五、解决方案

**修复方案 A（推荐：修复 AC2 边质量 + 补齐 AC1 可观测性缺陷）**
1. **AC2 · 改善端到端 `hard` 边精确率与跨章召回率并压回 60% 比例上限**
   - 改动文件：`packages/agent/src/stages/s4-edges.ts`、`packages/agent/prompts/s4_v1.md`（视需 `packages/agent/src/stages/s2-skeleton.ts`、`packages/agent/prompts/s2_v1.md`、`packages/agent/src/stages/s3-nodes.ts`）。
   - 改动内容：
     - **先修 S4 跨章输入预算超限（`75.5% > 60%`）**：当章数较多（如 9 章）且单章节点偏少（如 `ch9=2`）时，动态下调每章选入上限或压缩跨章摘要长度，确保 `crossToIntraRatio <= 0.60` 不触发告警。
     - **诊断并收紧端到端 `hard` 误报（当前 `fp=32, P=0.3333`）与跨章漏报（当前 `4/18`）**：对比 `predicted-graph.json`（`node F1=0.8723`, `hard F1=0.3556`, `induced F1=0.4571`）与 `gold-top5-max.json`（`hard F1=0.6747`），重点排查：① S3 节点粒度/边界/摘要是否丢失「直接依赖前置术语」线索（导致金标输入 `0.6747` 掉到端到端诱导子图 `0.4571`）；② `s4-edges.ts:259-265` 的核心节点排序改用 `outDegree/degree` 后是否把第 1–2 章基础被依赖节点与后续消费者错位；③ 评估启用 `crossMode='recall_verify'` 或独立 `s4_verify_v1` 复审过滤虚假 `hard` 边（同步控制 token 比例 ≤ 60% 与耗时）。
     - **风险提示**：若第 3 轮仍因 LLM 端到端级联误差无法稳定达 `0.65`，按 `qa_template.md §4.2` 必须升级由项目负责人重新审视 `GATE-01 AC2` 门槛可达性（参考 `examgraph.md §9.2` 与真实基线分布），不得无限盲调。
2. **AC1 · 修复验证脚本与服务端小缺陷（建议同步处理）**
   - 改动文件：`scripts/gate01-browser-verify.mjs`、`apps/api/src/server.ts`、`apps/api/src/workers/ingest.ts`（如需）。
   - 改动内容：
     - `scripts/gate01-browser-verify.mjs:251-258` 改为直接读取 `checkpoint?.output?.warnings` 过滤 `S4` 告警并保留完整 `allWarnings`；若需分步快照哈希，在运行期通过订阅 SSE `checkpoint` 事件逐阶段采集 `stage -> sha256(payload)` 并同时把完整 SSE 事件文本写入日志（勿仅把 `summary.json` 复制成 `.log`）。
     - `scripts/gate01-browser-verify.mjs:81-82` 删除无效的 `STORAGE_DRIVER`/`STORAGE_LOCAL_DIR`（或在 `storage.ts` 按规格支持）；`server.ts:356-380` 统一 `buildRoutes` 展开顺序避免环境变量误覆盖；`server.ts:435-443` 失败兜底事件使用真实失败阶段而非硬编码 `'S1'`；`ingest.ts:906` 将实际运行的 `provider:model` 填入 `pipeline.models`。
     - 若需满足 `§1.3` `< 6 min` 目标，后续评估并行化或调整 `reasoning_effort`（当前 `deepseek-flash max` 达 `11.15 min`）。
- **回归风险**：修改 `s2/s3/s4` 提示词或选点策略须同步复跑 `AGENT-03`/`AGENT-04` 单测、`pnpm verify`、`pnpm --filter @examgraph/web test:e2e`，并重新冻结基线跑 `scripts/gate01-browser-verify.mjs`。
- **预计工作量**：AC1 脚本/日志/告警修复 1–2 小时；AC2 排查与调优重跑 0.5–1.5 天。
- **验收复跑清单**：`GATE-01` AC1（如改 `server.ts`/`ingest.ts`/脚本）、AC2（必跑）、AC3（如改 `queue.ts`/`ledger.ts`/`ingest.ts`）+ 全量 `pnpm verify` + `pnpm schema:check` + `@examgraph/web test:e2e`；若改 `s2/s3/s4` 另复跑 `AGENT-03`、`AGENT-04` 回归。

## 六、证据附录

> 明确区分：**【本轮独立执行】** 为本验收代理在本会话内亲自运行得到的原始输出；**【核验冻结浏览器产物】** 为对冻结清单 `.tmp/workflow/gate01-r2-freeze/manifest.json` 哈希一致的 `.tmp/workflow/gate01-browser/` 产物的离线核验。

### AC1

**执行命令（【核验冻结浏览器产物】+【本轮独立执行】离线结构与对账脚本）**

```powershell
# 核对产物哈希（含 sourcePptx / goldV1 / predictedGraph / summary / jobCheckpoint / browserLog / 4 张截图）
# 并独立校验 schema / DAG / 证据 / 章节数 / Token 对账
pnpm exec tsx .tmp/workflow/qa-gate01-r2/audit.ts
Get-Content -LiteralPath '.tmp/workflow/gate01-browser/summary.json' -Raw -Encoding utf8
Get-Content -LiteralPath '.tmp/workflow/gate01-browser/job-checkpoint.json' -Raw -Encoding utf8 | ConvertFrom-Json | Select-Object -ExpandProperty output | Select-Object -ExpandProperty warnings
Select-String -LiteralPath 'apps/api/src/server.ts' -Pattern 'createDefaultIngestJobRunner|runCourseIngestJob|jobRunner'
Select-String -LiteralPath 'apps/api/src/storage.ts' -Pattern 'process\.env|ObjectStore|createObjectStoreFromEnv'
```

**真实输出（冻结哈希 + `summary.json` 原文 + `audit.ts` 结构与对账原文 + `warnings` 原文 + `server.ts` 接线原文）**

```text
# 冻结产物哈希核验（本轮独立执行）
BUNDLE_EXPECTED=482360160f96c3a4fef964508f5c66742717ce570c15d44c859d1cdfac1f66f3
BUNDLE_ACTUAL=482360160f96c3a4fef964508f5c66742717ce570c15d44c859d1cdfac1f66f3
BUNDLE_MATCH=True
FILE_MISMATCHES=0
ARTIFACT data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx: match=True actual=f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e
ARTIFACT data/presets/tcpip-routing-2026/graph.json: match=True actual=40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e
ARTIFACT .tmp/workflow/gate01-browser/predicted-graph.json: match=True actual=ce517f0097c092537ebd11b4b039a5d1ca0967e3c0155839fb442fe178598d30
ARTIFACT .tmp/workflow/gate01-browser/summary.json: match=True actual=4bf2ba2c37f3e5fc01b1f23314f0f5b9894d25d8b3fcef006d7f03a0c22cfa1a
ARTIFACT .tmp/workflow/gate01-browser/job-checkpoint.json: match=True actual=584f7276431d8b3c9c106f6f5ca6e521cca66b8911a5ff0b6405d6f133dded93
ARTIFACT .tmp/workflow/gate01-browser-dsmax.log: match=True actual=fbe28e8b6aa66b69bd7a06bafcf83ccb14d46265eb6b98ed3ce13fa9d8a9d0aa
ARTIFACT .tmp/workflow/gate01-r2-freeze/working-tree.diff: match=True actual=a80e5995dd4964855c277eeccfef75ad3fe2c0df8e9d994442a70f1b415ff560
ARTIFACT .tmp/workflow/gate01-browser/01-s7-graph-ready.png: match=True actual=1eef098c7ef50c8240bd03ab75da92529200c68d289590d637629eecf58cf84c
ARTIFACT .tmp/workflow/gate01-browser/02-s12-done.png: match=True actual=d2df54d99ed533d864597f5310f0f09165c283fbee1ab2488321741e17be8b03
ARTIFACT .tmp/workflow/gate01-browser/03-setup-saved.png: match=True actual=d75fe702a7856e286969087d67963b6cc88eddf72590057866c905a5f9606313
ARTIFACT .tmp/workflow/gate01-browser/04-quiz-complete.png: match=True actual=5fc656fc8b23bf16e14d8a2b58399be9cdbfd5f08883e2f65b5ea812726f3b38

# .tmp/workflow/gate01-browser/summary.json 原文（核验冻结浏览器产物）
{
  "courseId": "c_2600aa4f-d3a7-43f8-921e-4e845c4300a1",
  "jobId": "j_ec8b3c2b-b0ee-4818-902d-079b3ccd1f34",
  "provider": "deepseek",
  "model": "deepseek-flash",
  "s4Model": "deepseek-flash",
  "reasoningEffort": "max",
  "s4CrossMode": "top5",
  "graphReadyMs": 668799,
  "totalDoneMs": 890979,
  "within12Min": true,
  "statusAtS7": "图谱已就绪（后续资产生成中）",
  "s7CheckpointCount": 1,
  "hasS7GraphReadyAt": true,
  "jobFinalStatus": "done",
  "doneEventCount": 1,
  "chapterCount": 3,
  "sampleNotice": " 本次抽样 3 章（共 9 道客观题），未覆盖全部 9 章；开放自检题不计入客观题数量。 ",
  "quizDbCount": 9,
  "gradedCount": 9,
  "allGrade200": true,
  "persistedNodeStates": 44,
  "jobTokensTotal": 783260,
  "monthlyTokensTotal": 783260,
  "tokensReconciledExact": true,
  "monthlyUsageRows": [
    {
      "tokens": "783260",
      "chars": "0"
    }
  ],
  "s4Warnings": [],
  "hashes": {
    "sourcePptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
    "predictedGraphSha256": "ce517f0097c092537ebd11b4b039a5d1ca0967e3c0155839fb442fe178598d30",
    "stageCheckpointHashes": {}
  },
  "apiStderrPresent": false
}

# audit.ts 输出（本轮独立执行，schema / DAG / 证据 / Token 对账 / 告警原文）
AUDIT_EXIT=0
  "schema": { "goldValid": true, "candidateValid": true },
  "candidateStructure": {
    "courseId": "c_2600aa4f-d3a7-43f8-921e-4e845c4300a1",
    "chapters": 9,
    "goldChapters": 8,
    "chapterCounts": {
      "ch1": 7, "ch2": 7, "ch3": 5, "ch4": 4, "ch5": 7,
      "ch6": 4, "ch7": 4, "ch8": 4, "ch9": 2
    },
    "minNodesPerChapter": 2,
    "nodes": 44,
    "goldNodes": 50,
    "edges": 80,
    "goldEdges": 59,
    "edgeTypes": { "hard": 48, "soft": 30, "related": 2 },
    "weightSum": 100,
    "dag": { "isDag": true, "seen": 44, "total": 44, "badEndpoints": 0, "selfLoops": 0 },
    "evidence": { "docPages": 178, "nodeRefs": 463, "edgeRefs": 819, "invalid": 0, "empty": 0 },
    "isolatedNodes": 0,
    "isolatedRate": 0,
    "pipeline": { "promptVersion": "s1_s12_v1", "models": {}, "generatedAt": "2026-12-26T10:53:07.927Z" },
    "signalSummary": { "examCount": 0, "hasScope": false, "hasHomework": false, "overallConfidence": "low" }
  },
  "tokenAccounting": {
    "usagePrompt": 448314,
    "usageCompletion": 334946,
    "promptPlusCompletion": 783260,
    "stepTokenSum": 783260,
    "usageSteps": { "S2": 5254, "S3": 359348, "S4": 207103, "S8": 126885, "S9": 84670 },
    "recordedAttemptsCount": 35,
    "outputCostTokens": 783260,
    "reconciledMonthlyTokens": 783260,
    "summaryJobTokensTotal": 783260,
    "summaryMonthlyTokensTotal": 783260,
    "allMatchExact": true
  },
  "checkpointWarnings": [
    "S4 跨章输入 token 为章内输入的 75.5%，超过 60% 上限",
    "S6: 未提供真题、范围或作业信号（或无可用节点），跳过对齐并标降级",
    "EXAM_UNAVAILABLE",
    "HOMEWORK_UNAVAILABLE",
    "S7: 44 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）",
    "S8: 1 篇初始讲义以原文大纲降级发布。"
  ],
  "passGates": {
    "graphReadyMs": 668799,
    "graphReadyWithin12Min": true,
    "graphReadyWithin6MinSec13": false,
    "tokensWithin1_2MSec13": true
  }

# server.ts 接线检索原文（本轮独立执行）
49: import { runCourseIngestJob } from './workers/ingest.js';
72:   jobRunner?: (job: IngestJob) => void | Promise<void>;
226:       ...(options.jobRunner === undefined ? {} : { jobRunner: options.jobRunner }),
307: export function createDefaultIngestJobRunner(
426:       await runCourseIngestJob(job, {
460:     jobRunner: createDefaultIngestJobRunner(pool, objectStore, { quota }),
```

**截图人工目检（核验冻结浏览器产物）**：
- `01-s7-graph-ready.png`：显示 `jobId: j_ec8b3c2b-b0ee-4818-902d-079b3ccd1f34`、连接状态 `图谱已就绪（后续资产生成中）`、最新游标 `59`、绿色 `graph-ready-banner`（含「前往设置」「前往诊断微测」链接）、`S1..S7 completed`、`S8 running`（`58%`）、`知识点预览（44）`、`Token 571705 / 5000000`（`= 5254 + 359348 + 207103`）。
- `02-s12-done.png`：连接状态 `已完成`、最新游标 `74`、`S1..S12 completed`（`100%`）、节点 `n-the-slow-convergence-problem-count-to-infinity` 出现 `讲义 已就绪` 徽章、`Token 783260 / 5000000`（`15.67%`）。
- `03-setup-saved.png`：刷新后保留 `目标分 80`、`考试日期 12/28/2026`、`每日预算 12/26/2026 90 分钟`、`考试范围 重点掌握子网掩码与 OSPF`。
- `04-quiz-complete.png`：显示抽样提示「本次抽样 3 章（共 9 道客观题），未覆盖全部 9 章；开放自检题不计入客观题数量。」、`已答 9 / 9 剩余 0 题`、3 个章节徽章各 3 题、`已按 ENGINE-08 初始化并写入 44 个节点的掌握度`（`总用时 00:00` 因 Playwright 自动秒答）。

**判定**：**PASS（附告警）**（满足 AC1 全部闭环标准与 `≤ 12 min` 门槛；`summary.json` 吞 S4 告警、缺分步哈希、`> 6 min §1.3 目标` 及 `storage.ts` 忽略环境变量等告警已如实登记于 §三）。

### AC2

**执行命令（【本轮独立执行】）**

```powershell
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/qa-gate01-r2/cand-paired.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser/predicted-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type soft
```

**真实输出（完整原样）**

```text
=== EVAL:F1 CANDIDATE PAIRED (ALL) ===
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/qa-gate01-r2/cand-paired.json"
{
  "nodes": {
    "tp": 41,
    "fp": 3,
    "fn": 9,
    "precision": 0.9318181818181818,
    "recall": 0.82,
    "f1": 0.8723404255319149
  },
  "hard": {
    "tp": 16,
    "fp": 32,
    "fn": 26,
    "precision": 0.3333333333333333,
    "recall": 0.38095238095238093,
    "f1": 0.35555555555555557
  },
  "soft": {
    "tp": 2,
    "fp": 28,
    "fn": 15,
    "precision": 0.06666666666666667,
    "recall": 0.11764705882352941,
    "f1": 0.0851063829787234
  },
  "allEdges": {
    "tp": 18,
    "fp": 60,
    "fn": 41,
    "precision": 0.23076923076923078,
    "recall": 0.3050847457627119,
    "f1": 0.26277372262773724
  }
}
CAND_PAIRED_EXIT=0
=== EVAL:F1 CANDIDATE RAW UNPAIRED (ALL) ===
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/gate01-browser/predicted-graph.json"
{
  "nodes": {
    "tp": 9,
    "fp": 35,
    "fn": 41,
    "precision": 0.20454545454545456,
    "recall": 0.18,
    "f1": 0.1914893617021277
  },
  "hard": {
    "tp": 1,
    "fp": 47,
    "fn": 41,
    "precision": 0.020833333333333332,
    "recall": 0.023809523809523808,
    "f1": 0.022222222222222223
  },
  "soft": {
    "tp": 0,
    "fp": 30,
    "fn": 17,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "allEdges": {
    "tp": 1,
    "fp": 77,
    "fn": 58,
    "precision": 0.01282051282051282,
    "recall": 0.01694915254237288,
    "f1": 0.014598540145985401
  }
}
CAND_RAW_EXIT=0
=== EVAL:F1 AGENT04 GOLD-INPUT LATEST (HARD) ===
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/agent04/gold-input-predicted.json" "--type" "hard"
{
  "type": "hard",
  "tp": 27,
  "fp": 14,
  "fn": 15,
  "precision": 0.6585365853658537,
  "recall": 0.6428571428571429,
  "f1": 0.6506024096385543
}
A04_HARD_EXIT=0
=== EVAL:F1 DEEPSEEK-AB GOLD-TOP5-MAX 65K (HARD) ===
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/deepseek-ab/gold-top5-max.json" "--type" "hard"
{
  "type": "hard",
  "tp": 28,
  "fp": 13,
  "fn": 14,
  "precision": 0.6829268292682927,
  "recall": 0.6666666666666666,
  "f1": 0.674698795180723
}
DS_MAX_HARD_EXIT=0
=== EVAL:F1 DEEPSEEK-AB GOLD-TOP5-MAX 65K (SOFT) ===
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/deepseek-ab/gold-top5-max.json" "--type" "soft"
{
  "type": "soft",
  "tp": 7,
  "fp": 21,
  "fn": 10,
  "precision": 0.25,
  "recall": 0.4117647058823529,
  "f1": 0.3111111111111111
}
DS_MAX_SOFT_EXIT=0
```

**附加诊断与输入哈希原文（摘自 `.tmp/workflow/qa-gate01-r2/audit.json`，本轮独立执行）**

```text
  "hashes": {
    "sourcePptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
    "goldV1Sha256": "40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e",
    "candidatePredictedSha256": "ce517f0097c092537ebd11b4b039a5d1ca0967e3c0155839fb442fe178598d30",
    "candidatePairedSha256": "4307335a9d316583ab44c54e2ad64c8b7b87e67d11889ed11982bdc5d169b5af"
  },
  "inducedHardDiagnostic": {
    "predHardTotal": 48,
    "predHardBothPaired": 38,
    "goldHardTotal": 42,
    "goldHardBothPaired": 32,
    "tp": 16,
    "reversedMatches": 0,
    "untypedMatchesOnBothPaired": 20,
    "precision": 0.42105263157894735,
    "recall": 0.5,
    "f1": 0.45714285714285713
  },
  "recallBreakdown": {
    "goldIntraHardHits": "12/24",
    "goldCrossHardHits": "4/18"
  },
  "historicalComponents": {
    "agent03_s3_2026_12_15": {
      "sha256": "ee8ca9690d7122a853f0ea316ceed5a3c658003af060e0649044b419213362d5",
      "nodeCount": 60,
      "pairingMetrics": { "tp": 44, "fp": 16, "fn": 6, "precision": 0.7333333333333333, "recall": 0.88, "f1": 0.8 }
    },
    "agent04_gold_input_latest": {
      "sha256": "2825afc7f06875cea7ea0c4bb8522d494510468ecfca12279bf273a007edf6d9"
    },
    "ds_gold_top5_max_65k": {
      "sha256": "f46dc4c97302b6a9b3bc2017671815ad83a521a5c47bd2b887ed916a867d19b5"
    },
    "r13_dsmax_e2e": {
      "sha256": "f5df5653d66b0071b1ec6c799a4c51ea7d1a58067a04c801dba2688aa98e9769",
      "pairingMetrics": { "tp": 41, "fp": 5, "fn": 9, "f1": 0.8541666666666666 },
      "edgeScore": { "hard": { "tp": 9, "fp": 12, "fn": 33, "f1": 0.2857142857142857 } }
    }
  }
```

**判定**：**FAIL**（S1–S7 最终图 `hard` 边 F1 = `0.3556 < 0.65`，诱导子图诊断 `0.4571` 亦远低于 `0.65`，且伴随 `S4` 跨章输入 `75.5% > 60%` 告警）。

### AC3

**执行命令（【本轮独立执行】）**

```powershell
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts
```

**真实输出（完整原样）**

```text
$ vitest run "src/gate01.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/gate01.integration.test.ts (3 tests) 728ms
   ✓ GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding (3)
     ✓ S7 仅发布图谱保持 running，S12 唯一发 done；重启跳过已提交步且零重复调用/零重复入账 534ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  19:03:52
   Duration  1.49s (tests 53%, import 39%, transform 7%)

AC3_IT_EXIT=0
```

**源码契约核验**：已逐行阅读 `apps/api/src/workers/ledger.ts`（158 行）、`apps/api/src/queue.ts`（137 行）、`apps/api/src/workers/ingest.ts`（1284 行）与 `apps/api/src/gate01.integration.test.ts`（557 行）：S3 提交后崩溃重启跳过 S1–S3、S7 发布后保持 `running` 且 0 `done`、S8 前崩溃重启跳过 S1–S7、S12 清理 `tmp/jobs/<jobId>/` 与精确对账后唯一发 `done`、`PgLedger` `attemptId` 幂等与月度额度阻断均已收紧断言并实跑通过。

**判定**：**PASS**。

## 七、批次附加检查

所有附加检查均由本验收代理在同一冻结基线（`HEAD dceecf7bfe802f7ff6c3e42c76163c4b27d90990` + 24 项待提交变更，`BUNDLE_SHA256=482360160f96c3a4fef964508f5c66742717ce570c15d44c859d1cdfac1f66f3`）上**本轮独立执行**。

| 检查项 | 结果 | 证据（原文汇总与退出码） |
|--------|------|--------------------------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（含 `packages/db` 6 条跳过说明） | 日志 `.tmp/workflow/qa-gate01-r2/verify.log`；`VERIFY_EXIT=0`；`eslint .` 通过；根及各包 `typecheck` 全部 Done；`schema 2/85`、`media 8/66`、`db 1 passed \| 1 skipped (38 passed \| 6 skipped)`（注：`migration.test.ts` 探测默认 `DATABASE_URL` 端口 `:5432` 未可达而跳过）、`docparse 17/192`、`engine 14/207`、`agent 17/148`、`web 32/200`、`eval 6/32`、`api 26/135`（含 `gate01.integration.test.ts` 3/3 passed 1123ms）、根 `vitest 14/115`；`check-boundaries`：`合计：88 个文件，0 处违规（允许范围：0）`；`check-strict` 正向 PASS、反例 4/4（TS7006/TS18047/TS2532/TS2375）PASS |
| `pnpm schema:check` | **PASS** | `全部 32 个 schema 一致`，`SCHEMA_CHECK_EXIT=0` |
| `@examgraph/agent` / `@examgraph/api` / `@examgraph/web` 构建 | **PASS** | `AGENT_BUILD_EXIT=0`（`dist/index.js 212.52 KB`、`dist/index.d.ts 42.44 KB`）、`API_BUILD_EXIT=0`（`dist/server.js 234.50 KB`、`dist/queue.js`、`dist/workers/vision.js`）、`WEB_BUILD_EXIT=0`（`built in 816ms`，2907 modules；Vite 大包 chunk 告警无错误） |
| `pnpm --filter @examgraph/web test:e2e` | **PASS** | 日志 `.tmp/workflow/qa-gate01-r2/e2e.log`；`39 passed (44.7s)`，`E2E_EXIT=0` |
| 公开契约（schema/API/导出） | **PASS** | `git status --short -- packages/schema packages/engine packages/docparse schemas apps/api/src/routes` 为空，零破坏性变更；`tsconfig.json` 仅增 `apps/api/src/fastify.d.ts` |
| ADR-3 包边界 | **PASS** | `合计：88 个文件，0 处违规（允许范围：0）` |
| 密钥扫描（24 冻结文件 + 4 产物文件） | **PASS** | `SECRET_HITS=0`（未命中 `sk-`/`DEEPSEEK_API_KEY=`/`DASHSCOPE_API_KEY=`/私钥/`AIza`/`ghp_` 等） |
| 冻结清单验收前后哈希核验 | **PASS** | 前：`BUNDLE_ACTUAL=482360160f96c3a4fef964508f5c66742717ce570c15d44c859d1cdfac1f66f3`（`FILE_MISMATCHES=0`）；后：`BUNDLE_AFTER=482360160f96c3a4fef964508f5c66742717ce570c15d44c859d1cdfac1f66f3`（`BUNDLE_MATCH_AFTER=True`, `FILE_MISMATCHES_AFTER=0`） |
| S4 告警与分步快照哈希核查 | **有告警** | `job-checkpoint.json` 含 `S4 跨章输入 token 为章内输入的 75.5%，超过 60% 上限`（及其他 5 条告警），但 `summary.json` 误报 `s4Warnings: []` 且 `stageCheckpointHashes: {}`（详见 §三 AC1） |

## 八、规格疑问（可选）

- **疑问 1 · `§1.3` 导入耗时目标 vs `AC1` 12 分钟门槛**：`examgraph.md §1.3` 将「完整导入（200 张 PPTX）」标为 `< 6 分钟（待实测）`，而 `GATE-01 AC1` 为 `12 分钟内图谱可用`。本轮 `deepseek-flash max` 实测 `graphReadyMs = 668.8 s`（`11.15 min`），落于 `[6 min, 12 min]` 区间；建议在 T11 压测前决定是校准 `§1.3` 目标还是降低推理耗时。
- **疑问 2 · `GATE-01 AC2` 端到端 `hard` 边 F1 门槛可达性**：在相同 `deepseek-flash max` 模型下，`gold-input` 组件 `hard` F1 为 `0.6747`（余量 `+0.0247`），而端到端 S1–S7 `hard` F1 仅为 `0.3556`（诱导子图 `0.4571`），且已连续第 2 轮 FAIL。请负责人预备在 round 3 前后依据 `qa_template.md §4.2` 与 `examgraph.md §9.2` 评估 S1–S7 级联误差下的门槛可达性。
- 需裁决方：**项目负责人**。

## 九、结论摘要

`GATE-01` round 2 总判定为 **`FAIL`**：AC1（核验冻结的 `WEB-02/03/04/05` 真实浏览器产物与生产 `server.ts` 接线，11.15 min 发布合法 44 节点 / 80 边 DAG、S7/S12 生命周期与 9 题诊断及 `783260` 用量精确对账）`PASS（附告警）`，AC3（真实 Postgres 3 项中断重放/幂等/3×3 诊断集成测试全过）`PASS`，全量门禁（`pnpm verify`、`schema:check`、三包构建、39 条 E2E、ADR-3、密钥扫描、前后冻结哈希）全绿；但 AC2 **`FAIL`**（S1–S7 最终图节点 F1=`0.8723` 达标，**`hard` 边 F1=`0.3556 < 0.65`**，诱导子图 `0.4571`，且触发 `S4` 跨章输入 `75.5% > 60%` 告警）。另有 `summary.json` 误报 `s4Warnings: []` / 空分步哈希、`graphReadyMs > 6 min` 等告警已记录；无需触发 `§11.2` 全局降级 S8，请先修复 S4 跨章预算与端到端 `hard` 边质量及脚本告警采集后再开 round 3 复验。
