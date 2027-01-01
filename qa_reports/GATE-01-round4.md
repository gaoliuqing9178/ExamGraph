# 验收报告 · GATE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | GATE-01 |
| feature_title | T7 实际走通上传、图谱发布、设置和诊断微测；解析或图谱未打通时，按 §11.2 预备原文大纲加术语表 |
| 轮次 | round 4（历史 round 1–3 按原 `0.65` 门槛保留 `FAIL` 不改判） |
| **本期项目进展日期** | **2027-01-01 / T7** |
| 报告生成时间 | 2027-01-01 21:48 |
| 代码基线 | `HEAD=23a0b34fe9f9ef2c90e51c5b2179355db5665e21` + 5 个待提交变更（详见 `.tmp/workflow/gate01-r4-freeze/manifest.json`，`bundleSha256=aff7e5315321eb44626eaf4db6d98ee2706cba53b57d557088c4f90fd8f8a0b3`，另附 11 份冻结实跑产物位于 `.tmp/workflow/gate01-browser-r4/`；验收前后各核验一次均 `0` 失配） |
| 候选实跑配置 | `LLM_PROVIDER=deepseek`, `DEEPSEEK_MODEL=deepseek-flash`, `DEEPSEEK_REASONING_EFFORT=off`, `S4_CROSS_MODE=top5`, `S4_CROSS_MAX_TOKENS=16384`；`S10` `volcengine:doubao-seed-audio-1-5-261128`；`S11` `deepseek:deepseek-flash`；真值 `data/presets/tcpip-routing-2026/graph.json`（v1，SHA-256 `40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e`）；主金标 PPTX SHA-256 `f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e` |
| 验收方 | `QA-GATE01-R4`（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**（AC1–AC3 全 `PASS`，批次附加检查全部通过；附若干非阻断 P2/P3 观察项与样本局限说明，详见 §三、§八）

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 核验冻结 `.tmp/workflow/gate01-browser-r4/` 实跑产物、`apps/api/src/server.ts` / `ingest.ts` 接线、4 张截图与 `sample-diagram.svg`：主金标 178 页 PPTX 经 S1–S7 于 **`45.46 s`（`0.76 min`）** 发布合法 9 章 / 68 节点 / 108 边 DAG（权重和 `100.0000`，1970 处块引用 0 无效，孤立率 `1.47%`），首篇讲义 **`54.90 s`**（距 S7 `9.44 s ≤ 15 s`），S10（真实火山 TTS `5/5 ready` HTTP 200、`13394` 字符）+ S11（`5/5 verified` HTTP 200、SVG `6/6` 锚定）+ S12 唯一 `done` 共 **`667.69 s`（`11.13 min ≤ 12 min`）**；98 条 SSE 零缺口、设置刷新持久化、9 道诊断题全 HTTP 200 并写入 68 节点状态、`441106 = 441106` 与 `13394 = 13394` 精确对账，`s4Attempts=11 / s4Retries=1` 与 `stageHashes` `12/12` 均已修复（§六 AC1） |
| AC2 | **PASS** | 按 2026-12-30 裁决（选项二）固定 `v1` 真值与 `scripts/agent03-pair.ts` 独立复算：schema/DAG/1970 处块引用全部合法，节点 F1=`0.7458`（`44/24/6` ≥ `0.70`），双端已配对 `hard` 边反向冲突=`0`（全边亦 `0`）；**不按固定规则**逐条对照 PPTX 原页正文/备注独立核验全部 18 条双端已配对 `hard` 边（11 TP + 7 FP_both），**18/18（`100.0%`）有原页直接支撑且方向正确**（即使苛刻剔除全部 4 条存在粒度/范围 nuance 的 FP_both 仍为 `14/18 = 77.8% ≥ 0.75`）；同时如实报告 `v1` `hard` 精确匹配 F1=`0.2095`、`soft` F1=`0.1333`、`allEdges` F1=`0.1818`、诱导子图 `0.4314` 及 FP/FN 分拆与组件基线（§六 AC2） |
| AC3 | **PASS** | 独立在真实 Postgres 执行 `gate01.integration.test.ts`（3/3）、`gate01-runner.test.ts`（4/4）与 `s4-edges.test.ts`（12/12）全绿，并逐文件审查 `server.ts`、`ingest.ts`、`ledger.ts`、`queue.ts`、`tts.ts`、`diagrams.ts` 契约：已提交步重启跳过且零重复模型调用/零重复计费，S7 保持 `running`，S12 清理临时对象并唯一发 `done`，默认 S4 标签对齐 `off`，真实 S10/S11 接线及 `ttsClient: null` 诚实跳过均成立（§六 AC3） |

### Checkpoint 1 汇总（`qa_template.md §4.3` 必填）

1. **通关条件逐条核对**（`feature_list.json` `GATE-01.acceptance`）：
   - `AC1`（T7 用户能上传真实 PPTX，取得合法图谱，再保存设置并完成诊断微测；12 分钟内图谱可用，设置和微测产生持久结果）：**PASS**（`uploadAcceptedMs=1729 ms`、`graphReadyMs=45460 ms = 0.76 min`、`firstLectureReadyMs=54896 ms = 0.91 min`［距 S7 `9.44 s`］、`totalDoneMs=667689 ms = 11.13 min ≤ 12 min`）。
   - `AC2`（按 2026-12-30 裁决选项二：schema/DAG/证据合法、节点 F1 ≥`0.70`、双端已配对 `hard` 边反向冲突=`0`、可验证合理边精确率 ≥`0.75`，并如实报告 `v1` `hard` 精确匹配 P/R/F1、骨干召回率与 FP/FN 分拆）：**PASS**（节点 F1=`0.7458`、反向冲突=`0`、18/18=`100.0%` 原页可验证支撑［苛刻剔除 4 条 nuance 边为 `14/18=77.8%`］；`v1` `hard` F1=`0.2095`、`soft` F1=`0.1333`、`allEdges` F1=`0.1818`；历史 R1–R3 按原 `0.65` 门槛保留 `FAIL` 不改判）。
   - `AC3`（已持久化阶段在 worker 重启后可重放；从下一未完成步继续，已提交步骤无重复模型调用及计费）：**PASS**。
2. **全仓 69 项 feature 判定分布**（来源：`feature_list.json` 实时统计 + 本轮 `GATE-01` R4 判定）：
   - 归档基线（更新前）：`done = 64 / 69`，`todo = 5 / 69`（`GATE-01(T7)`、`TRACK-03(T11)`、`GATE-03(T11)`、`OPS-01(T12)`、`OPS-02(T12)`）。
   - 计入本轮 `GATE-01` round 4 判定：`PASS = 1`（`GATE-01`），`FAIL = 0`，`BLOCKED = 0`（待父 Agent 归档更新 `feature_list.json` 与 `INDEX.md`）。
   - 按天分布：`T1 5/5`、`T2 5/5`、`T3 5/5`、`T4 6/6`、`T5 7/7`、`T6 8/8`、`T7 5/6 done（GATE-01 本轮 PASS 待归档）`、`T8 4/4`、`T9 6/6`、`T10 7/7`、`T11 6/8`（余 `TRACK-03`、`GATE-03`）、`T12 0/2`（`OPS-01`、`OPS-02`）。
3. **降级决策建议（`examgraph.md §11.2` 检查点 1）**：
   - S1 PPTX 解析（178 页 1970 处块引用 0 无效）、S1–S7 图谱管线（`45.46 s` 发布 9 章 68 节点 / 108 边合法 DAG，孤立率 `1.47%`）、S8 初始 5 篇讲义（`0` 篇降级，`54.90 s` 首篇就绪）、S9 诊断微测（3×3=9 道客观题全 HTTP 200）、S10 真实火山 TTS（`5/5 ready` HTTP 200、`13394` 字符）、S11 图表（`5/5 verified` HTTP 200、SVG 含锚定注记）均已端到端打通，**无需**按 `§11.2` 触发 L0 全局降级（「原文大纲 + 术语表」）。
4. **不做的事**：本报告不夹带新功能需求。

## 三、通过 / 失败原因

### 全部 AC 达成（AC1–AC3 均 `PASS`），另登记以下非阻断观察项

- **AC1 达成要点**：round 3 登记的 6 项告警中，核心项全部修复：① `s4Attempts=11` / `s4Retries=1` 已精确对应 `attemptsByStep.S4=11` 与 `s4Stats.attemptedCalls=10`（修复了 R3 误用 `'S4:'` 前缀吞为 `0` 的 bug）；② `crossToIntraRatio=crossPlusVerifyToIntraRatio=27.38% ≤ 60%`；③ `graphReadyMs=45.46 s`（≪ `§1.3` `6 min` 目标）、`firstLectureReadyMs=54.90 s`（距 S7 `9.44 s ≤ 15 s` `§1.3` 目标）、`totalDoneMs=667.69 s = 11.13 min ≤ 12 min`（其中 S10 合成 40.92 min 真实音频占 `560.20 s` = `83.9%`）；④ `S1–S12` 12/12 阶段全部写入 `stageHashes`，`S5`/`S7` `inputSha256` 已不再相同；⑤ `S10`/`S11` 已在 `server.ts` 真正接线并端到端产出 5 份 `ready` 音频与 5 份 `verified` 图表；⑥ `pipeline.models` 完整记录 `S4`/`S10`/`S11`/`default`。
- **AC2 达成要点**：按 2026-12-30 裁决（选项二）逐项验证全部达标，18 条双端已配对 `hard` 边逐条对照原页正文/备注均存在直接支撑且方向正确（0 反转），未出现 R3 中 `ch4` 演练步骤对前置节点泛连 `hard` 的问题（`ch4` 跨章入边在 R4 全部正确标为 `soft`）。
- **AC3 达成要点**：`gate01.integration.test.ts`（3/3）、`gate01-runner.test.ts`（4/4）与 `s4-edges.test.ts`（12/12）均独立实跑通过；`server.ts` / `ingest.ts` / `ledger.ts` / `queue.ts` / `tts.ts` / `diagrams.ts` 契约核查一致。

**非阻断观察项（不构成 FAIL，供后续迭代跟进）**：
1. **（P2 · 样本粒度与中英混杂）**：S3 产出 `68` 节点（金标 `50` 节点），导致 **45/63（`71.4%`）** 的预测 `hard` 边至少一端未配对，使双端已配对样本缩小至 `18` 条（11 TP + 7 FP_both）；且 `ch2` 全部 7 个节点标题输出为**中文**，其余 8 章（`ch1`, `ch3–ch9`）为**英文**，致使 `scripts/agent03-pair.ts` 的 `titleJaccard` 在 `ch2` 5/6 配对上退化为 `0.00`（本次因 `overlapRatio=1.00` 均以 `0.500` 正确配对，未发生错配）。定位：冻结产物 `predicted-graph.json`、`sse-events.log:46-66`。
2. **（P3 · `S10` 中途崩溃重试的对账边界）**：`apps/api/src/server.ts:478-506` 调用 `enqueueAudioBatch` 并返回本次 `billedChars` 作为 `prev.ttsChars` 传入 `S12`。若 `S10` 在部分节点音频已提交（并写入 `api.monthly_usage.chars`）后中途崩溃，重启重试 `S10` 时已提交节点命中全局音频缓存（`billedChars=0`），将导致 `prev.ttsChars` 小于 `api.monthly_usage.chars`（`reconciledMonthlyChars` 仍准确）。本轮实跑无重试，`13394 = 13394`。
3. **（P3 · `S10`/`S11` 子任务 SSE 事件未转发到父流）**：`apps/api/src/workers/tts.ts` 与 `apps/api/src/routes/diagrams.ts` 各自生成子 `jobId` 写 `asset_ready`，故父导入流 `sse-events.log` 在 `S10` 的 `560.20 s` 期间仅有 37 次 `: ping` 心跳（无逐条音频/图表 `asset_ready`），直到 `S10`/`S11` 各自 `checkpoint` 才刷新进度。
4. **（P3 · `S10`/`S11` `inputSha256` 粒度偏粗）**：`apps/api/src/workers/ingest.ts:1388-1402` 与 `1430-1444` 中 `S10` 与 `S11` 均哈希 `{ courseId, graphOutputSha256, configured }`，导致两者 `inputSha256` 完全相同（`cbd45a87bc2dcff3fbaab89bd11d8cdc497a57da051690d26e7ab8a7f7e6bfb7`）。
5. **（P3 · `S4` 丢弃 `22` 条非法边且 `s4Retries=1` 无明细）**：`s4Stats.invalidEdgesDropped=22`、`s4Attempts=11`、`attemptedCalls=10`（故 `s4Retries=1`）而 `failedCalls=0`，但 `s4Stats` 未记录被丢弃边的具体原因分类或哪一步发生重试（如 `S4:intra:*` 还是 `S4:cross`）。
6. **（P3 · `S10` 单阶段耗时占 `83.9%` & `01-s7-graph-ready.png` 轻微排版）**：5 篇讲义总计 `13,394` 字符（40.92 min 音频）在线串行/并发合成耗时 `560.20 s`（`9.34 min`），距离总完成 `12 min` 线余量 `52.31 s`（`4.3%`），若讲义更长或并发更慢存在突破 `12 min` 风险；另外 `01-s7-graph-ready.png` 与 `02-s12-done.png` 中第 2 个节点 `Bridges and Layer 2 switches` 的 ID 与标题同行显示，其余节点换行显示（纯 CSS 细节）。
7. **（P3 · 预置本地库连接串命中宽松密钥正则）**：`apps/api/src/server.ts:74`（`localhost:5432`）与 `scripts/gate01-browser-verify.mjs:59`（`localhost:15432`）含既有未改动本地开发默认 DB URL，非 R4 新增且无生产密钥。

### 四轮趋势对照表（纵向留痕；R1–R3 按原 `0.65` 门槛保留 `FAIL`）

| 轮次 | 配置 | 章/节点/边(`h`,`s`,`r`) | 节点 F1 (`tp/fp/fn`) | 端到端 `v1 hard` F1 (`tp/fp/fn`, P/R) | 诱导子图 F1 | 金标 `hard` 召回(章内/跨章) | 双端反向冲突 | 可验证合理边精确率 | `graphReady` / `firstLecture` / `totalDone` | Tokens / TTS 字符 | 当轮判定（门槛） |
| --- | --- | --- | --- | --- | --- | --- | ---: | --- | --- | --- | --- |
| Round 1 | `qwen3.8-flash` | 11 / 56 / 55 (38,12,5) | 0.7547 (40/16/10) | 0.2750 (11/27/31, 0.2895/0.2619) | 0.4000 | — | — | — | 96.5 s / — / 98.3 s | 360,985 / 0 | **FAIL**（旧 `0.65`） |
| Round 2 | `deepseek-flash max top5` | 9 / 44 / 80 (48,30,2) | 0.8723 (41/3/9) | 0.3556 (16/32/26, 0.3333/0.3810) | 0.4571 | 12/24 · 4/18 | — | — | 668.8 s / — / 891.0 s | 783,260 / 0 | **FAIL**（旧 `0.65`） |
| Round 3 | `deepseek-flash max target_batch_verify` | 8 / 44 / 99 (70,28,1) | 0.8085 (38/6/12) | 0.1964 (11/59/31, 0.1571/0.2619) | 0.2857 | 11/24 · 0/18 | 2 | — | 636.7 s / 662.7 s / 844.2 s | 906,871 / 0 | **FAIL**（旧 `0.65`） |
| **Round 4** | `deepseek-flash off top5 (16k)` + 真实 S10/S11 | 9 / 68 / 108 (63,43,2) | **0.7458** (44/24/6) | **0.2095** (11/52/31, 0.1746/0.2619) | **0.4314** | 9/24 · 2/18 | **0** | **18/18 (100.0%)**（严格剔除 4 nuance 仍 `14/18 = 77.8%`） | **45.5 s / 54.9 s / 667.7 s** | 441,106 / 13,394 | **PASS**（2026-12-30 选项二） |

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node 22 / pnpm 11 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 核验 R4 冻结清单（5 代码文件 bundleSha256 + 11 冻结证据文件）
$m = Get-Content -LiteralPath '.tmp/workflow/gate01-r4-freeze/manifest.json' -Raw -Encoding utf8 | ConvertFrom-Json
$computed = foreach ($e in $m.entries) { $p = $e -split '  ', 2; "$((Get-FileHash -LiteralPath $p[1] -Algorithm SHA256).Hash.ToLower())  $($p[1])" }
$sha = [System.Security.Cryptography.SHA256]::Create()
$h = ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes(($computed -join "`n") + "`n")) | ForEach-Object { $_.ToString('x2') }) -join ''
"BUNDLE_ACTUAL=$h MATCH=$($h -eq $m.bundleSha256)"
foreach ($ev in $m.evidence) { "$((Get-FileHash -LiteralPath $ev.path -Algorithm SHA256).Hash.ToLower() -eq $ev.sha256) $($ev.path)" }

# 2. AC1 & AC2：独立审计图谱/证据/SSE/用量/配对（只读脚本存 scratch）及 eval:f1 复算
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\add05c72-4d11-4f40-87bf-4e4de950be3f\scratch\audit-r4.ts'
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser-r4/paired-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser-r4/predicted-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type soft

# 3. AC3：独立执行重放/接线/S4 回归测试
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts src/gate01-runner.test.ts
pnpm --filter @examgraph/agent test -- src/stages/s4-edges.test.ts

# 4. 批次附加检查（严格串行，勿并发）
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm verify
pnpm schema:check
pnpm -r build
pnpm --filter @examgraph/api test
```

- **复现稳定性**：冻结清单核验、AC1 离线审计、AC2 既有产物 `eval:f1` 复算、AC3 集成/单测、`pnpm verify`、`schema:check`、`pnpm -r build`、全量 `@examgraph/api` PG 测试均每次必现；重新在线跑 `scripts/gate01-browser-verify.mjs` 会调用外部付费 API 且受模型输出随机性影响。
- **最小复现数据**：`.tmp/workflow/gate01-browser-r4/{01-s7-graph-ready.png,02-s12-done.png,03-setup-saved.png,04-quiz-complete.png,fp-both-edges.json,job-checkpoint.json,paired-graph.json,predicted-graph.json,sample-diagram.svg,sse-events.log,summary.json}`、`data/presets/tcpip-routing-2026/graph.json`、`data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`。

## 五、解决方案

本轮 **`GATE-01` AC1–AC3 全部 `PASS`，无阻断缺陷须修复**。针对 §三登记的 7 项非阻断观察项，给出后续可执行改进方案（可在 `TRACK-03`/`OPS-01` 或独立维护批次按需采纳）：

**建议改进方案 A（低风险可观测性与语言一致性收口）**
- 涉及文件：
  1. `packages/agent/prompts/s3_v1.md`（或 `s3_v2.md`）：明确约定节点 `title` 与源课件主语言保持一致（或统一简体中文/统一英文保留专有名词），避免 `ch2` 中文、其余章节英文混杂影响 `agent03-pair.ts` `titleJaccard` 与用户阅读一致性。
  2. `apps/api/src/workers/ingest.ts:1388-1402,1430-1444`：将 `S10` `inputSha256` 扩展为含 `lectureIds + voiceProfileId + budgetChars`，`S11` 扩展为含 `lectureIds + targetDiagramCount`，消除两者共享哈希。
  3. `apps/api/src/server.ts:478-506` 与 `apps/api/src/workers/tts.ts`：在 `enqueueAudioBatch` 返回中增加 `totalCourseChars`（或由 `S12` 直接以 `monthlyChars` 增量差值对账），防止 `S10` 半途崩溃重试时 `prev.ttsChars` 少于实扣 `api.monthly_usage.chars`；同时可选将 `S10`/`S11` 的 `asset_ready` 镜像一份至父 `jobId` SSE 流以提升长耗时阶段可见性。
  4. `packages/agent/src/stages/s4-edges.ts`：在 `S4Stats` 补充 `droppedReasons` 与重试步键计数，便于追踪 `invalidEdgesDropped=22` 与 `s4Retries=1` 的来源。
- 回归风险：改 S3 提示词会改变图谱节点数与配对结果，须在独立批次重跑 `eval:f1` 并留痕；其余 3 处仅增可观测性/对账健壮性，需回归 `gate01.integration.test.ts` 与 `gate01-runner.test.ts`。
- 预计工作量：可观测性 2–3 小时；S3 语言一致性受控实验 1–2 小时。
- 复跑清单（若实施）：`pnpm verify`、`pnpm schema:check`、`gate01.integration.test.ts`、`gate01-runner.test.ts`、`s4-edges.test.ts`；若改 S3 须重跑在线抽检与 AC2 复算。

## 六、证据附录

> 区分说明：**【本轮独立执行】** 为本验收代理在本会话内亲自运行得到；**【核验冻结浏览器产物】** 为对 `.tmp/workflow/gate01-r4-freeze/manifest.json` 哈希校验通过的 `.tmp/workflow/gate01-browser-r4/` 产物的离线核验。每条 AC 单独执行命令并附独立原文，不跨 AC 复用。

### AC1

**执行命令（【本轮独立执行】+【核验冻结浏览器产物】）**

```powershell
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\add05c72-4d11-4f40-87bf-4e4de950be3f\scratch\audit-r4.ts'
```

**真实输出（冻结 `summary.json` 关键字段、`audit-r4.ts` AC1 原文、`server.ts` diff 与截图/SVG 核验）**

```text
# .tmp/workflow/gate01-browser-r4/summary.json 核心字段原文（核验冻结浏览器产物）
  "courseId": "c_30f0a22a-a661-4588-b64f-b93ad41f279d",
  "jobId": "j_be7126b1-b6c2-4490-acf3-449477a6ec83",
  "provider": "deepseek",
  "model": "deepseek-flash",
  "s4Model": "deepseek-flash",
  "reasoningEffort": "off",
  "s4CrossMode": "top5",
  "pipelineModels": {
    "S4": "deepseek:deepseek-flash:off:top5",
    "S10": "volcengine:doubao-seed-audio-1-5-261128",
    "S11": "deepseek:deepseek-flash",
    "default": "deepseek:deepseek-flash"
  },
  "uploadAcceptedMs": 1729,
  "graphReadyMs": 45460,
  "firstLectureReadyMs": 54896,
  "totalDoneMs": 667689,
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
  "persistedNodeStates": 68,
  "jobTokensTotal": 441106,
  "monthlyTokensTotal": 441106,
  "tokensReconciledExact": true,
  "s10Status": "completed",
  "s11Status": "completed",
  "ttsChars": 13394,
  "monthlyCharsTotal": 13394,
  "charsReconciledExact": true,
  "lectureDbCount": 5,
  "audioDbCount": 5,
  "audioReadyCount": 5,
  "audioFailedCount": 0,
  "audioHttpChecks": [
    { "nodeId": "n-arp-local-host-example", "dbStatus": "ready", "httpStatus": 200, "durationMs": 527712, "segmentCount": 121 },
    { "nodeId": "n-distance-vector-routing-metrics-and-slow-convergence-fixes", "dbStatus": "ready", "httpStatus": 200, "durationMs": 598872, "segmentCount": 66 },
    { "nodeId": "n-link-state-routing-and-autonomous-systems", "dbStatus": "ready", "httpStatus": 200, "durationMs": 351840, "segmentCount": 41 },
    { "nodeId": "n-steps-1-6-hop-by-hop-packet-and-frame-processing", "dbStatus": "ready", "httpStatus": 200, "durationMs": 500736, "segmentCount": 109 },
    { "nodeId": "n-子网环境中的主机编址与vlsm", "dbStatus": "ready", "httpStatus": 200, "durationMs": 475920, "segmentCount": 116 }
  ],
  "diagramCount": 5,
  "degradedDiagramCount": 0,
  "diagramDbCount": 5,
  "diagramVerifiedCount": 5,
  "diagramDegradedCount": 0,
  "diagramHttpChecks": [
    { "nodeId": "n-arp-local-host-example", "seq": 0, "dbStatus": "verified", "specHttpStatus": 200, "svgHttpStatus": 200, "svgBytes": 4409 },
    { "nodeId": "n-distance-vector-routing-metrics-and-slow-convergence-fixes", "seq": 0, "dbStatus": "verified", "specHttpStatus": 200, "svgHttpStatus": 200, "svgBytes": 5554 },
    { "nodeId": "n-link-state-routing-and-autonomous-systems", "seq": 0, "dbStatus": "verified", "specHttpStatus": 200, "svgHttpStatus": 200, "svgBytes": 6015 },
    { "nodeId": "n-steps-1-6-hop-by-hop-packet-and-frame-processing", "seq": 0, "dbStatus": "verified", "specHttpStatus": 200, "svgHttpStatus": 200, "svgBytes": 4502 },
    { "nodeId": "n-子网环境中的主机编址与vlsm", "seq": 0, "dbStatus": "verified", "specHttpStatus": 200, "svgHttpStatus": 200, "svgBytes": 5076 }
  ],
  "monthlyUsageRows": [{ "tokens": "441106", "chars": "13394" }],
  "s4Stats": {
    "crossMode": "top5", "crossCalls": 1, "intraCalls": 9, "failedCalls": 0, "verifyCalls": 0,
    "attemptedCalls": 10, "crossPromptTokens": 6357, "intraPromptTokens": 23217,
    "totalPromptTokens": 29574, "crossToIntraRatio": 0.27380798552784597,
    "crossPlusVerifyToIntraRatio": 0.27380798552784597, "invalidEdgesDropped": 22, "duplicateEdgesMerged": 0
  },
  "s4Attempts": 11,
  "s4Retries": 1,
  "attemptsByStep": { "S2": 1, "S3": 9, "S4": 11, "S8": 5, "S9": 14, "S11": 5 },
  "apiStderrPresent": false

# audit-r4.ts 独立复算输出原文（structure / accounting / stages / sse）
  "schema": { "goldValid": true, "predValid": true, "predErrors": null },
  "structure": {
    "chapters": 9,
    "chapterCounts": { "ch1": 7, "ch2": 7, "ch3": 7, "ch4": 4, "ch5": 15, "ch6": 6, "ch7": 10, "ch8": 9, "ch9": 3 },
    "minNodesPerChapter": 3, "nodes": 68, "edges": 108,
    "edgeTypes": { "hard": 63, "soft": 43, "related": 2 },
    "weightSum": 99.99999999999999,
    "dag": { "isDag": true, "seen": 68, "total": 68, "badEndpoints": 0, "selfLoops": 0 },
    "evidence": {
      "totalPages": 178, "nodeEvRefs": 726, "edgeEvRefs": 1244,
      "emptyNodeEv": 0, "emptyEdgeEv": 0, "missingWhy": 0, "invalidEvRefs": 0, "invalidSamples": []
    },
    "isolatedNodes": 1, "isolatedIds": ["n-unnumbered-interfaces-ip-unnumbered"],
    "isolatedRate": 0.014705882352941176
  },
  "accounting": {
    "prompt": 390966, "completion": 50140, "promptPlusCompletion": 441106, "stepsSum": 441106,
    "usageSteps": { "S2": 3475, "S3": 133567, "S4": 39086, "S8": 109705, "S9": 130603, "S11": 24670 },
    "attemptsByStep": { "S2": 1, "S3": 9, "S4": 11, "S8": 5, "S9": 14, "S11": 5 },
    "attemptsSum": 45, "recordedAttemptsCount": 45, "uniqueRecorded": 45,
    "summaryJobTokens": 441106, "summaryMonthlyTokens": 441106,
    "summaryTtsChars": 13394, "summaryMonthlyChars": 13394,
    "cpCostTokens": 441106, "cpCostChars": 13394,
    "cpReconciledMonthlyTokens": 441106, "cpReconciledMonthlyChars": 13394,
    "s4AttemptsFromCp": 11, "s4CallsSum": 10, "s4AttemptedCalls": 10,
    "expectedS4Retries": 1, "summaryS4Attempts": 11, "summaryS4Retries": 1,
    "s4PromptSum": 29574, "s4ReportedTotalPromptTokens": 29574,
    "exactMatch": true
  },
  "stages": {
    "cpCompleted": ["S1","S10","S11","S12","S2","S3","S4","S5","S6","S7","S8","S9"],
    "cpStageHashKeys": ["S1","S10","S11","S12","S2","S3","S4","S5","S6","S7","S8","S9"],
    "all12HaveStageHash": true,
    "sameInputHashes": ["S10,S11 => cbd45a87bc2dcff3fbaab89bd11d8cdc497a57da051690d26e7ab8a7f7e6bfb7"],
    "stageDurations": {
      "S1->S2": "1.47s", "S2->S3": "24.37s", "S3->S4": "15.15s", "S4->S5": "0.13s",
      "S5->S6": "0.13s", "S6->S7": "0.12s", "S7->S8": "40.52s", "S8->S9": "13.15s",
      "S9->S10": "560.20s", "S10->S11": "8.26s", "S11->S12": "0.02s"
    },
    "uploadAcceptedMs": 1729, "graphReadyMs": 45460, "firstLectureReadyMs": 54896,
    "firstLectureAfterS7Ms": 9436, "totalDoneMs": 667689, "warningsExactMatch": true
  },
  "sse": {
    "totalEvents": 98, "seqGaps": 0, "lastSeq": 98, "heartbeatComments": 39,
    "eventCounts": { "stage": 12, "checkpoint": 12, "node_added": 68, "asset_ready": 5, "done": 1 },
    "assetReadyKinds": { "lecture": 5 }, "s7CpCount": 1, "doneCount": 1,
    "doneEventCost": { "chars": 13394, "tokens": 441106 },
    "sseTimestampsMs": { "s7Checkpoint": 45383, "firstLecture": 54896, "done": 667332 }
  }
```

**截图与 SVG 人工目检（【核验冻结浏览器产物】）**：
- `01-s7-graph-ready.png`：`jobId: j_be7126b1-b6c2-4490-acf3-449477a6ec83`、`图谱已就绪（后续资产生成中）`、最新游标 `83`、绿色横幅「图谱已就绪，可先设置备考参数或开始微测；……」、`S1–S7 completed`、`S8 running`（`58%`）、`知识点预览（68）`（已按最终图谱对齐）、`Token 176128 / 5000000`（`3.52%` = `3475 + 133567 + 39086`）、`字符 0 / 200000`（`0.00%`）。
- `02-s12-done.png`：`连接状态: 已完成`、最新游标 `98`、`S1–S12 completed`（`100%`）、讲义已就绪徽章可见、`Token 441106 / 5000000`（`8.82%`）、`字符 13394 / 200000`（`6.70%`）。
- `03-setup-saved.png`：刷新后保留 `80 分`、`p' = 0.85, margin = 0`、考试日期 `12/28/2026`、每日预算 `12/26/2026 90 分钟`、考试范围「重点掌握子网掩码与 OSPF」。
- `04-quiz-complete.png`：「本次抽样 3 章（共 9 道客观题），未覆盖全部 9 章；开放自检题不计入客观题数量。」、`已答 9 / 9 剩余 0 题`、`General routing concepts 3 题` / `TCP/IP 3 题` / `Internet Protocol behavior 3 题`、`已按 ENGINE-08 初始化并写入 68 个节点的掌握度；总用时 00:00`。
- `sample-diagram.svg`（4409 B）：合法 SVG 流程图「本地目的地址的 ARP 解析流程」（6 个节点 `n1..n6` 依次连线无重叠），页脚明示 `AI 生成图表 · 已校验 6/6 个标签可对应原文`。

**判定**：**PASS**。

### AC2

**执行命令（【本轮独立执行】）**

```powershell
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser-r4/paired-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted 'C:\Users\lx8nb\.gemini\antigravity\brain\add05c72-4d11-4f40-87bf-4e4de950be3f\scratch\qa-paired.json'
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser-r4/predicted-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type soft
```

**真实输出（完整原样）**

```text
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/gate01-browser-r4/paired-graph.json"
{
  "nodes": { "tp": 44, "fp": 24, "fn": 6, "precision": 0.6470588235294118, "recall": 0.88, "f1": 0.7457627118644068 },
  "hard": { "tp": 11, "fp": 52, "fn": 31, "precision": 0.1746031746031746, "recall": 0.2619047619047619, "f1": 0.20952380952380953 },
  "soft": { "tp": 4, "fp": 39, "fn": 13, "precision": 0.09302325581395349, "recall": 0.23529411764705882, "f1": 0.13333333333333333 },
  "allEdges": { "tp": 15, "fp": 91, "fn": 44, "precision": 0.14150943396226415, "recall": 0.2542372881355932, "f1": 0.18181818181818182 }
}
FROZEN_PAIRED_EVAL_EXIT=0

$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" "C:\\Users\\lx8nb\\.gemini\\antigravity\\brain\\add05c72-4d11-4f40-87bf-4e4de950be3f\\scratch\\qa-paired.json"
{
  "nodes": { "tp": 44, "fp": 24, "fn": 6, "precision": 0.6470588235294118, "recall": 0.88, "f1": 0.7457627118644068 },
  "hard": { "tp": 11, "fp": 52, "fn": 31, "precision": 0.1746031746031746, "recall": 0.2619047619047619, "f1": 0.20952380952380953 },
  "soft": { "tp": 4, "fp": 39, "fn": 13, "precision": 0.09302325581395349, "recall": 0.23529411764705882, "f1": 0.13333333333333333 },
  "allEdges": { "tp": 15, "fp": 91, "fn": 44, "precision": 0.14150943396226415, "recall": 0.2542372881355932, "f1": 0.18181818181818182 }
}
QA_PAIRED_EVAL_EXIT=0

$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/gate01-browser-r4/predicted-graph.json"
{
  "nodes": { "tp": 9, "fp": 59, "fn": 41, "precision": 0.1323529411764706, "recall": 0.18, "f1": 0.15254237288135591 },
  "hard": { "tp": 1, "fp": 62, "fn": 41, "precision": 0.015873015873015872, "recall": 0.023809523809523808, "f1": 0.019047619047619046 },
  "soft": { "tp": 0, "fp": 43, "fn": 17, "precision": 0, "recall": 0, "f1": 0 },
  "allEdges": { "tp": 1, "fp": 105, "fn": 58, "precision": 0.009433962264150943, "recall": 0.01694915254237288, "f1": 0.01212121212121212 }
}
EVAL_RAW_EXIT=0

$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/agent04/gold-input-predicted.json" "--type" "hard"
{ "type": "hard", "tp": 27, "fp": 14, "fn": 15, "precision": 0.6585365853658537, "recall": 0.6428571428571429, "f1": 0.6506024096385543 }
A04_HARD_EXIT=0

$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/deepseek-ab/gold-top5-max.json" "--type" "hard"
{ "type": "hard", "tp": 28, "fp": 13, "fn": 14, "precision": 0.6829268292682927, "recall": 0.6666666666666666, "f1": 0.674698795180723 }
DS_MAX_HARD_EXIT=0

$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/deepseek-ab/gold-top5-max.json" "--type" "soft"
{ "type": "soft", "tp": 7, "fp": 21, "fn": 10, "precision": 0.25, "recall": 0.4117647058823529, "f1": 0.3111111111111111 }
DS_MAX_SOFT_EXIT=0

# 哈希对照与配对/边分拆（摘自 audit-r4.ts 输出，含独立配对一致性）
  "hashes": {
    "sourcePptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
    "goldV1Sha256": "40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e",
    "predictedGraphSha256": "7cee4d74f3a4ff30e2e92b0b037610204f48707898a3b89c67044504fd90fa30",
    "frozenPairedSha256": "34682da6da458f3053857ff1e015fb7d17483fff254baec84bb5c9d1db453f52",
    "qaPairedSha256": "7aa89f819148a9828bb26d3771d2aa358ae358ffc55992ca65bd26b52afe2166",
    "frozenPairedMatches": true,
    "fpBothMatchesFrozen": true
  },
  "pairingAndEdges": {
    "predHardTotal": 63, "predHardIntra": 55, "predHardCross": 8,
    "predHardTp": 11, "predHardUnpaired": 45, "predHardFpBoth": 7, "predHardBothPairedTotal": 18,
    "predHardReversed": [], "predHardInGoldSoft": [],
    "goldHardTotal": 42,
    "goldHardIntraHit": "9/24 (bothPaired=17)",
    "goldHardCrossHit": "2/18 (bothPaired=16)",
    "goldHardBothPairedTotal": 33,
    "goldHardBothPairedSoft": ["n-l2-switch->n-router", "n-ipv4-address->n-subnet-mask", "n-router->n-mpls", "n-ipv4-header->n-acl"],
    "fnUnreachableCount": 9, "fnReachableCount": 22,
    "fnReachableByCat": { "DEVICE_OR_STACK_LINEAR_CHAIN": 2, "HUB_ROUTER_FANOUT": 6, "FOUNDATIONAL_CONCEPT_PREREQ": 14 },
    "inducedHardP": 0.6111111111111112, "inducedHardR": 0.3333333333333333, "inducedHardF1": 0.43137254901960786,
    "backwardCross": [], "anyReversedAgainstGoldHard": []
  }
```

**FP / FN 完整分拆**：
- **预测 `hard`（`63` 条）= `11` TP + `52` FP**：
  - `unpaired`（至少一端未配对）：**`45`**（`ch5=10, ch3=8, ch8=7, ch7=7, ch1=4, ch2=2, ch6=2, ch9=1, ch1->ch2=1, ch2->ch6=1, ch2->ch8=1, ch7->ch8=1`；人工抽查均无 `ch4` 滥连）。
  - `gold_soft`（同向命中金标 `soft`）：**`0`**。
  - `reversed`（反向命中金标 `hard`/`soft`）：**`0`**。
  - 双端已配对 `FP_both`：**`7`**（详见下表逐条 PPTX 核验；按内容含协议/机制依赖及两处折叠/传递直连）。
- **金标 `hard`（`42` 条）= `11` TP + `31` FN**：
  - 不可达（缺端点）：**`9`**（`n-ipv4-header->n-protocol-port`, `n-protocol-port->n-demux`, `n-arp->n-gratuitous-arp`, `n-arp->n-arp-security`, `n-six-steps->n-step1`, `n-step1->n-step2-3`, `n-step2-3->n-step4-6`, `n-autonomous-system->n-bgp`, `n-protocol-port->n-acl`）。
  - 可达未中：**`22`**（含 `4` 条被标为 `soft`：`n-l2-switch->n-router`, `n-ipv4-address->n-subnet-mask`, `n-router->n-mpls`, `n-ipv4-header->n-acl`）：
    - `HUB_ROUTER_FANOUT`：**`6`**（`n-router->n-distance-vector/link-state/acl/mpls/vrrp/ospf-overview`）。
    - `DEVICE_OR_STACK_LINEAR_CHAIN`：**`2`**（`n-l2-switch->n-router`, `n-encapsulation->n-tcpip-stack`）。
    - `FOUNDATIONAL_CONCEPT_PREREQ`：**`14`**（`n-ipv4-address->n-subnet-mask/secondary-address/ipv6-motivation/multicast-basics/route-determine/arp`, `n-next-hop->n-arp`, `n-link-state->n-ospf-overview/ospf-neighbor`, `n-ospf-overview->n-ospf-neighbor`, `n-multicast-basics->n-igmp-mld`, `n-igmp-mld->n-multicast-routing`, `n-ipv4-header->n-acl`, `n-subnet-mask->n-acl`）。
- **历史组件基线参考**：`AGENT-03` S3 `0.8000`（见 R3 报告）；`AGENT-04` gold-input `0.6506`；`deepseek-flash max 65k` `hard 0.6747` / `soft 0.3111`。

**全部 18 条双端已配对 `hard` 边逐边对照 PPTX 原页独立核验（不按固定规则归类）**

| # | 类别 | 配对金标边（预测边 / 页幅） | PPTX 页码与原句依据（正文/备注直引） | 独立合理性判定 | 需人工确认处 / Nuance |
|---|---|---|---|---|---|
| 1 | `TP` | `n-arp -> n-proxy-arp` (`p76 -> p89–92`) | p89 `[sp5]`: `"An extension of ARP that routers can run: answer on behalf of hosts on other subnets (RFC 1027)"` | **合理（强支撑）** | 无 |
| 2 | `TP` | `n-distance-vector -> n-rip` (`p24–35 -> p106–108`) | p106 `[sp4]`: `"One of the historically most used interior protocols; a direct implementation of distance vector"`; `"Loops mitigated by split horizon, poison reverse, hold-down and triggered updates"` | **合理（强支撑）** | 无 |
| 3 | `TP` | `n-internetwork -> n-l2-switch` (`p6–8 -> p9–12`) | p7 `[sp12]`: `"Bridge / Layer 2 switch (forwards by MAC)"`; p9 `[sp32]`: `"Operates at the data link layer: decides by destination MAC"` | **合理（强支撑）** | 无 |
| 4 | `TP` | `n-topology -> n-six-steps` (`p94–95 -> p96`) | p95 `[NOTE]`: `"Four LANs interconnected by routers W, X, Y and Z. User A (172.16.25.22) wants to communicate with user B (172.16.27.23)"` / `"Six steps on the next slides."` | **合理（强支撑）** | 无 |
| 5 | `TP` | `n-ipv6-addressing -> n-ipv6-routing` (`p151 -> p154`) | p151 `[sp20]`: `"Subnets are /64 by convention (SLAAC requires it)"`; p154 `[NOTE]`: `"longest prefix match on prefixes of up to 128 bits."` | **合理（强支撑）** | 无 |
| 6 | `TP` | `n-ipv6-addressing -> n-ipv6-nd` (`p151 -> p153`) | p153 `[sp6/sp8/sp13]`: `"Link-local fe80:: + interface ID"`、`"prefix 2001:db8:10::/64 (A flag)"`、`"solicited-node multicast ff02::1:ffxx:xxxx"`（均依赖 p151 地址分类与无广播） | **合理（强支撑）** | 无 |
| 7 | `TP` | `n-route-determine -> n-next-hop` (`p69–72 -> p73–75`) | p69 `[sp10]`: `"Remote → look up the next hop (gateway) and resolve its MAC"`; p73 `[sp4]`: `"Remote destination: an intermediate step is required before address resolution Next-hop gateway lookup: which router to use to reach the remote network?"` | **合理（强支撑）** | 无 |
| 8 | `TP` | `n-router -> n-encapsulation` (`p13–16 -> p17–20`) | p13 `[sp4]`: `"Routing decision based on the network address (IP), not the data-link (MAC) address"`、`"Rewrite the data-link header at every hop and decrement the TTL (IPv4) / Hop Limit (IPv6)"`; p17 `[sp7]`: `"Designed for internetworks with several LAN/WAN links joined by routers"`; p18 `[NOTE]`: `"the network part (prefix), which the router uses to decide the next hop"` | **合理（有支撑）** | 教学顺序上与金标一致（p13–16→p17–20），但部分教师亦可将封装视作路由器概念前置，建议人工留痕确认 |
| 9 | `TP` | `n-tcpip-stack -> n-ipv4-header` (`p45–49 -> p50–51`) | p49 `[sp50!r2c2]`: `"32-bit addressing, forwarding, fragmentation; connectionless, best effort"`（p50 详拆其首部字段） | **合理（强支撑）** | 无 |
| 10 | `TP` | `n-subnet-mask -> n-route-determine` (`p59–61 -> p69–72`) | p60 `[sp4]`: `"Comparison under mask: bitwise AND between address and mask; the host bits are zeroed and the subnet identifier remains"`、`"Used by the host (local or remote destination?)"`; p69 `[sp4]`: `"The source uses its IP, its mask and the destination IP in the decision (comparison under mask of both addresses)"` | **合理（强支撑）** | 无 |
| 11 | `TP` | `n-subnet-mask -> n-vlsm` (`p59–61 -> p62–66`) | p65 `[sp2]`: `"Masks off the octet boundary (VLSM)"`; p65 `[NOTE]`: `"With VLSM, a /24 block can be split into subnets of different sizes, as the next slide shows."` | **合理（强支撑）** | 无 |
| 12 | `FP_both` | `n-admin-distance -> n-redistribution` (`p109 -> p115–117`) | p117 `[sp38]`: `"Feedback: a route returns to its domain of origin with a better metric → loop or suboptimal path Defenses: route tags + route-maps; prefix filters; AD (external 170 > RIP 120); one-way redistribution + default route"`; p117 `[NOTE]`: `"external EIGRP has AD 170 precisely to lose against RIP, 120, in case of feedback"` | **合理（有直接支撑）** | **边界提示**：单向重分发（p115–116）不依赖 AD，双向重分发防环（p117）直接依赖 AD |
| 13 | `FP_both` | `n-eigrp -> n-ecmp` (`p110–112 -> p114`) | p111 `[sp7]`: `"metric = 256 × ( 10,000,000 / minimum_bandwidth[kbps] + Σ delay[µs] / 10 )"`; p114 `[sp4]`: `"EIGRP variance N: also uses paths up to N times worse, if they are feasible successors (unequal cost)"` | **合理（有直接支撑）** | **边界提示**：通用 ECMP 不限 EIGRP，但 p114 标题与要点明含 EIGRP unequal-cost variance（需复合度量） |
| 14 | `FP_both` | `n-internetwork -> n-router` (`p6–8 -> p13–16`) | p7 `[sp12]`: `"Router (forwards by IP address)"`; p8 `[sp37]`: `"The highlighted layer is the one that decides forwarding: destination MAC (Layer 2) or destination IP address (Layer 3)."`; p13 `[sp4]`: `"Operate at the network layer of the OSI model (the Internet layer of TCP/IP)"` | **合理（强支撑）** | 金标经 `internetwork→l2-switch→router` 传递，因 R4 把 `l2-switch→router` 标为 `soft`，该直连边在 R4 图中非传递冗余 |
| 15 | `FP_both` | `n-ipv4-header -> n-demux` (`p50–51 -> p52–53`) | p51 `[sp5]`: `"Demultiplexing at the Internet layer"`、p51 `[NOTE]`: `"It is the first stage of demultiplexing; the second is the port, inside the TCP/UDP segment."`; p53 `[sp2]`: `"Receiving a frame: demultiplexing at three levels"`、p53 `[NOTE]`: `"(2) the IP layer validates the header and uses the Protocol field to deliver to TCP, UDP, ICMP, etc."` | **合理（强支撑）** | 金标两跳 `ipv4-header→protocol-port→demux` 因 R4 将 p51 併入源、p52 併入目标而自然坍缩为直连 |
| 16 | `FP_both` | `n-encapsulation -> n-ipv4-header` (`p17–20 -> p50–51`) | p20 `[sp2]`: `"Encapsulation: an IPv4 packet inside an Ethernet frame"`; p20 `[NOTE]`: `"The IPv4 header is detailed in Module 2."`（课件明文前向交叉引用 p50） | **合理（有直接支撑）** | **边界提示**：金标经 `encapsulation→tcpip-stack→ipv4-header`；R4 漏了 `encapsulation→tcpip-stack` 而保留跨章直连 |
| 17 | `FP_both` | `n-six-steps -> n-step2-3` (`p96 -> p97–102`) | p96 `[sp2]`: `"The data transfer process: the six steps"`; p96 `[NOTE]`: `"Map of the six steps to be detailed: (1) A sends the initial packet to X; (2) X receives and processes the packet; (3) X forwards the packet to W (next hop); (4) W receives the packet; (5) W delivers the packet to B; (6) B receives the packet."` | **合理（强支撑）** | 金标 `six-steps→step1→step2-3→step4-6` 因 R4 合并步骤 1–6 为单节点而自然坍缩为直连 |
| 18 | `FP_both` | `n-subnet-mask -> n-next-hop` (`p59–61 -> p73–75`) | p60 `[sp4]`: `"and by the router (which route matches the destination? longest prefix)"`; p74 `[sp4]`: `"Selection by longest prefix match: the most specific route wins; /0 (default) matches everything and is used last"` | **合理（强支撑）** | **边界提示**：金标省略直连、经 `subnet-mask→route-determine→next-hop`；直连语义正确但含轻微传递快捷 |

- **汇总统计**：`18/18 = 100.0%` 具备 PPTX 原页正文/备注直接支撑且方向正确；若作最严苛敏感性剔除（移出 #12/#13/#16/#18 共 4 条带边界提示的 `FP_both`），精确率仍为 **`14/18 = 77.8% ≥ 75.0%`**。

**判定**：**PASS**。

### AC3

**执行命令（【本轮独立执行】）**

```powershell
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts src/gate01-runner.test.ts
pnpm --filter @examgraph/agent test -- src/stages/s4-edges.test.ts
```

**真实输出（完整原样）**

```text
=== AC3_API_EXIT=0 ===
$ vitest run "src/gate01.integration.test.ts" "src/gate01-runner.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/gate01.integration.test.ts (3 tests) 829ms
   ✓ GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding (3)
     ✓ S7 仅发布图谱保持 running，S12 唯一发 done；重启跳过已提交步且零重复调用/零重复入账 631ms
 ✓ src/gate01-runner.test.ts (4 tests) 2352ms
   ✓ GATE-01 createDefaultIngestJobRunner wiring (2)
     ✓ S4 默认标签对齐 DEFAULT_STAGE_THINKING_POLICY.S4，且接线真实 S10/S11 与精确对账 1778ms
     ✓ 显式传 ttsClient: null 时 S10 诚实跳过（skipped_unconfigured），不伪造音频 532ms

 Test Files  2 passed (2)
      Tests  7 passed (7)
   Start at  21:47:08
   Duration  3.84s (tests 56%, import 37%, transform 6%)

=== AC3_S4_EXIT=0 ===
$ vitest run "src/stages/s4-edges.test.ts"

 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/stages/s4-edges.test.ts (12 tests) 63ms

 Test Files  1 passed (1)
      Tests  12 passed (12)
   Start at  21:47:13
   Duration  537ms (import 55%, transform 27%, tests 17%, worker 1%)
```

**源码契约审查**：
- `apps/api/src/workers/ledger.ts`：`PgLedger` 串行锁 + `for update of c,j` + `recordedAttempts` 按 `attemptId` 幂等去重 + `attemptsByStep` + 同事务同步 `api.monthly_usage.tokens` 与月额度阻断。
- `apps/api/src/queue.ts`：`pg_advisory_lock(hashtextextended($1, 231))`，`stage === 'S12'` 方置 `status='done'` 且经 `doneExists` 防重发 `done`。
- `apps/api/src/server.ts` + `apps/api/src/workers/ingest.ts`：`createDefaultTtsClientFromEnv` 仅在配置 `ARK_API_KEY`/`VOLC_TTS_API_KEY` 时启用火山客户端；`s4ReasoningEffort` 默认对齐 `DEFAULT_STAGE_THINKING_POLICY.S4`（`off`）；`onS10` 调 `enqueueAudioBatch`、`onS11` 按已有讲义数 `min(DEFAULT_INITIAL_DIAGRAM_COUNT, lectureCount)` 调 `enqueueDiagramBatch`（防 `LECTURE_NOT_READY`）；`S1–S12` 全量写入 `stageHashes`（P3 重试边界见 §三观察 2）。
- `packages/agent/src/stages/s4-edges.ts`：`S4_MAX_TOKENS=8192`（章内）、`S4_CROSS_MAX_TOKENS=16384`（跨章防截断），并经 `s4-edges.test.ts` 断言验证。

**判定**：**PASS**。

## 七、批次附加检查

| 检查项 | 结果 | 证据（原文汇总与退出码） |
|--------|------|--------------------------|
| 冻结清单验收前后哈希核验 | **PASS** | 前：`BUNDLE_ACTUAL=aff7e5315321eb44626eaf4db6d98ee2706cba53b57d557088c4f90fd8f8a0b3`（`BUNDLE_MATCH=True`, `CODE_MISMATCHES=0`, `EV_COUNT=11`, `EV_MISMATCHES=0`）；后：`BUNDLE_AFTER=aff7e5315321eb44626eaf4db6d98ee2706cba53b57d557088c4f90fd8f8a0b3`（`BUNDLE_MATCH_AFTER=True`, `CODE_MISMATCHES_AFTER=0`, `EV_MISMATCHES_AFTER=0`） |
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（含既有环境门控跳过说明） | 日志 `C:\Users\lx8nb\.gemini\antigravity\brain\add05c72-4d11-4f40-87bf-4e4de950be3f\scratch\verify.log`；`VERIFY_EXIT=0`；`eslint .` 通过；根及 9 包 `typecheck` 全部 Done；`schema 2/85`、`media 8/66`、`db 1 passed \| 3 skipped (38 passed \| 11 skipped)`（跳过 `course-scoped-keys.test.ts` 3 / `deletion-audio-keys-repair.test.ts` 2 / `migration.test.ts` 6）、`docparse 17/192`、`engine 14/207`、`agent 18/169`、`web 32/201`、`eval 6/32`、`api 33 passed \| 1 skipped (151 passed \| 4 skipped)`（跳过 `qa01.testcontainers.test.ts` 4）、根 `14/115`；合计 **`1,256 passed \| 15 skipped (1,271)`**；`check-boundaries`：`合计：88 个文件，0 处违规（允许范围：0）`；`check-strict` 正向 PASS、反例 4/4（`TS7006`/`TS18047`/`TS2532`/`TS2375`）PASS |
| `pnpm schema:check` | **PASS** | `全部 32 个 schema 一致`，`SCHEMA_CHECK_EXIT=0` |
| `pnpm -r build` | **PASS** | `Scope: 9 of 10 workspace projects`，`BUILD_EXIT=0`（`web` `built in 1.09s`、`eval` `dist\index.d.ts 1.34 KB`、`agent` `dist\index.d.ts 48.55 KB`、`api` `dist\{queue,server,workers/vision}.js` 全部 Done） |
| `EXAMGRAPH_PG_TEST=1 ... pnpm --filter @examgraph/api test` | **PASS** | 日志 `scratch\api-pg.log`；`API_PG_TEST_EXIT=0`；`Test Files  33 passed \| 1 skipped (34)`、`Tests  151 passed \| 4 skipped (155)`（含 `gate01.integration.test.ts`、`gate01-runner.test.ts`、`api01/03/04`、`db-p1`、`media03`、`tesseract-ocr`、`server.test.ts`） |
| 公开契约与受保护路径 | **PASS** | `git status --short -- packages/schema packages/docparse packages/engine schemas apps/api/src/routes data/presets/tcpip-routing-2026/graph.json scripts/agent03-pair.ts qa_reports/GATE-01-round1.md qa_reports/GATE-01-round2.md qa_reports/GATE-01-round3.md` 输出为空（零改动） |
| ADR-3 包边界 | **PASS** | `packages/schema` 13 / `packages/engine` 32 / `packages/docparse` 43，`合计：88 个文件，0 处违规（允许范围：0）` |
| 5 个变更文件密钥扫描 | **PASS**（含既有本地默认串说明） | `SECRET_HITS=2`：`apps/api/src/server.ts:74`（`postgresql://...@localhost:5432/examgraph`）与 `scripts/gate01-browser-verify.mjs:59`（`postgresql://...@localhost:15432/examgraph`）均为既有未改动的本地开发默认 DB 连接串，R4 diff 内无任何新密钥或外部 API Key（未读取/打印 `.env.local`） |

## 八、规格疑问（可选）

- **疑问 1 · 18 条双端已配对 `hard` 边中 4 条 `FP_both` + 1 条 `TP` 的教学口径与样本规模**：在 R4 68 节点图上，`45/63`（`71.4%`）预测 `hard` 边因粒度更细而未落入双端配对集合；已配对 `18` 条边虽 `18/18` 获原页支撑（剔除 4 条 nuance 边仍 `14/18=77.8%`），但 `v1 hard` 精确匹配 F1 仍为 `0.2095`、`soft` F1 为 `0.1333`。后续 `TRACK-03` 或人工抽检如欲更严谨衡量全图质量，可评估补充跨语言/合并粒度配对说明，或抽检未配对边样本（本次验收已目检全部 45 条未配对 `hard` 边的理由，未见幻觉）。
- **疑问 2 · `S3` 节点标题语言混杂**：`ch2` 为纯中文标题、`ch1/ch3–ch9` 为英文标题，影响双语课件的 `titleJaccard` 配对与展示一致性，建议负责人确认是否统一要求简体中文（保留英文术语原词）。
- **疑问 3 · `S10` 长耗时对 `12 min` 完整交付线余量**：本轮 `totalDoneMs=667.69 s`（`11.13 min`），`S10` 单阶段占 `560.20 s`（`83.9%`），若讲义更长或并发限流，建议在 `OPS-01`/`TRACK-03` 评估默认预生成篇数或异步不阻塞 `done` 策略（当前 `firstLectureReadyMs=54.90 s` 已远优于 `12 min` 与 `15 s` 首屏目标）。
- 需裁决方：**项目负责人**（均不阻断本轮 `GATE-01` 通关）。

## 九、结论摘要

`GATE-01` round 4 总判定为 **`PASS`**：AC1（真实浏览器端到端 178 页 PPTX、`45.46 s` 图谱就绪、`54.90 s` 首篇讲义、`11.13 min` 完成含真实 S10 火山 TTS 5/5 与 S11 SVG 5/5、98 SSE 零缺口、9 题微测与 `441106`/`13394` 精确对账）、AC2（按 2026-12-30 裁决选项二：schema/DAG/1970 块引用合法、节点 F1=`0.7458`、反向冲突=`0`、全部 18 条双端已配对 `hard` 边原页独立核验 `18/18=100.0%` 支撑且苛刻剔除 4 nuance 仍 `77.8%`；历史 R1–R3 保留 `0.65` 门槛 `FAIL`）、AC3（`gate01.integration`/`gate01-runner`/`s4-edges` 全绿及源码契约核验）均通过。串行 `pnpm verify`（`1256 passed | 15 skipped`）、`schema:check` 32/32、`pnpm -r build`、全量 `@examgraph/api` PG（`151 passed | 4 skipped`）、保护路径、ADR-3 88/0 与前后冻结哈希 0 失配全部通过。另登记 7 项非阻断观察项与 3 项规格建议，可归档 `GATE-01` 并推进后续 `TRACK-03`/`GATE-03`。
