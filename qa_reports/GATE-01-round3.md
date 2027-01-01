# 验收报告 · GATE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | GATE-01 |
| feature_title | T7 实际走通上传、图谱发布、设置和诊断微测；解析或图谱未打通时，按 §11.2 预备原文大纲加术语表 |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-26 / T7** |
| 报告生成时间 | 2026-12-26 23:18 |
| 代码基线 | `HEAD dceecf7bfe802f7ff6c3e42c76163c4b27d90990` + 25 项待提交变更（不含 4 个无关未跟踪文件、`qa_reports/`、`data/fixtures/annotation/`、`docs/gate01-threshold-and-latency-review-2026-12-26.md`）；冻结清单 `.tmp/workflow/gate01-r3-freeze/manifest.json`（`BUNDLE_SHA256=7c7c95ba7278f2f3fc8ce55a2f4e5f8dd10ca8232f8beb171df2324820aa3c25`，验收前后两次核验一致，0 处失配） |
| 候选实跑配置 | `LLM_PROVIDER=deepseek`, `DEEPSEEK_MODEL=deepseek-flash`, `DEEPSEEK_REASONING_EFFORT=max`, `S4_CROSS_MODE=target_batch_verify`, `S4 timeoutMs=600000`；真值 `data/presets/tcpip-routing-2026/graph.json`（v1，SHA-256 `40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e`） |
| 验收方 | `QA-GATE01-R3`（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS**（附告警） | 核验冻结的 `WEB-02→03→04→05` 真实浏览器产物（`.tmp/workflow/gate01-browser-r3/`）与生产入口 `server.ts` 接线：主金标 PPTX 经 S1–S7 于 `636.7 s`（`10.61 min ≤ 12 min`）发布合法 8 章 / 44 节点 / 99 边 DAG（每章 ≥ 4 节点，0 无效证据），S7 保持 `running`、S12 唯一发 `done`（`844.2 s`），74 条 SSE 事件零缺口、设置刷新持久化、9 道诊断题全 HTTP 200 并写入 44 节点状态，月用量精确对账 `906871 = 906871`；**但检出 `summary.json` 误报 `s4Attempts: 0`/`s4Retries: 0`（实为 `attemptsByStep.S4 = 12`）、`crossPlusVerifyToIntraRatio = 98.4%`、首篇讲义距 S7 `26.01 s > 15 s`、`graphReadyMs > §1.3 6 min 目标`、`totalDoneMs > 12 min` 等告警（§三/§六 AC1）** |
| AC2 | **FAIL**（**连续第 3 轮 FAIL，须按 §4.2 / §6.3 立即升级终审**） | 按 `TRACK-02` v1 真值与 `scripts/agent03-pair.ts` 复算：历史组件基线 `AGENT-03` 节点 F1=`0.8000`、`AGENT-04` gold-input `hard` F1=`0.6506`（`deepseek-flash max 65k` 为 `0.6747`）均过各自门槛；**但 `GATE-01` 作准口径 S1–S7 最终图（`predicted-graph.json`）节点 F1=`0.8085` 达标而 `hard` 边 F1=`0.1964`（`tp=11, fp=59, fn=31`，`P=0.1571, R=0.2619`；诱导子图 `0.2857`；金标跨章 `hard` 召回 `0/18`），较 round 2（`0.3556`）倒退 `-0.1591`，低于 `0.65` 门槛 `-0.4536`（§六 AC2）** |
| AC3 | **PASS** | 独立在真实 Postgres 执行 `apps/api/src/gate01.integration.test.ts`（3/3 passed，743 ms），并核验 `ledger.ts`/`queue.ts`/`ingest.ts` 源码契约：两轮重启跳过已提交步且零重复模型调用/零重复入账，S7 保持 `running` 且 0 `done`，S12 清理临时对象并唯一发 `done`，`attemptsByStep`/`stageHashes`/`s4Stats` 与 3×3 诊断补齐断言全过（§六 AC3） |

### Checkpoint 1 汇总（`qa_template.md §4.3` 必填）

1. **通关条件逐条核对**：
   - `AC1`（T7 用户能上传真实 PPTX，取得合法图谱，再保存设置并完成诊断微测；12 分钟内图谱可用，设置和微测产生持久结果）：**PASS（附告警）**（`uploadAcceptedMs=2018 ms`、`graphReadyMs=636673 ms` = `10.61 min ≤ 12 min`、`firstLectureReadyMs=662684 ms` = `11.04 min`、`totalDoneMs=844207 ms` = `14.07 min`；`s4Attempts/s4Retries` 口径误报为 `0` 等告警见 §三）。
   - `AC2`（使用 `TRACK-02` 同一版真值 v1 及 `scripts/agent03-pair.ts`，分别报告 S3 节点 F1、S4 gold-input hard 边 F1 及 S1–S7 最终图全类指标；GATE-01 门槛以 S1–S7 最终图为准：节点 F1 ≥ `0.70`、`hard` 边 F1 ≥ `0.65`）：**FAIL**（最终图节点 F1=`0.8085` 达标，但 `hard` 边 F1=`0.1964 < 0.65`，`soft` 边 F1=`0.0000`，`allEdges` F1=`0.1401`，**连续第 3 轮 FAIL**）。
   - `AC3`（已持久化阶段在 worker 重启后可重放；从下一未完成步继续，已提交步骤无重复模型调用及计费）：**PASS**。
2. **本周期 feature 判定分布**（来源：`feature_list.json`）：
   - 全仓 `69` 项：`done = 62`，`todo = 7`。
   - **T1–T6**（`36/36 done`）：`T1 = 5/5`、`T2 = 5/5`、`T3 = 5/5`、`T4 = 6/6`、`T5 = 7/7`、`T6 = 8/8`。
   - **T7**（`5/6 done`）：`WEB-01..05` `done`；`GATE-01` 本轮 **`FAIL`**（`0` `BLOCKED`）。
   - **T8–T10**（`17/17 done`）：`T8 = 4/4`、`T9 = 6/6`、`T10 = 7/7`。
   - **T11–T12**（`4/10 done`）：`T11 = 4/8`（余 `QA-01`、`QA-02`、`TRACK-03`、`GATE-03`），`T12 = 0/2`（`OPS-01`、`OPS-02`）。
3. **降级决策建议（`examgraph.md §11.2` 检查点 1 + `qa_template.md §4.2` / 2026-12-26 §6.3 停止规则）**：
   - S1 PPTX 解析（178 页 0 无效证据）、S1–S7 图谱管线（8 章每章 4–7 节点、44 节点 / 99 边 DAG、1 个孤立节点 `2.27% < 15%`、节点 F1=`0.8085`）、S8 初始 5 篇讲义（0 篇降级）及 S9 诊断微测（9 道客观题全 HTTP 200）**均已打通**，**无需**按 `§11.2` 将 S8 全局降级为「原文大纲 + 术语表」。
   - **AC2 已触发连续 3 轮 FAIL 强制停止与升级规则**：Round 1 `0.2750`（`qwen3.8-flash`）→ Round 2 `0.3556`（`deepseek-flash max top5`）→ Round 3 `0.1964`（`deepseek-flash max target_batch_verify`）。依据 `qa_template.md §4.2` 与 `docs/gate01-threshold-and-latency-review-2026-12-26.md §6.3`，**不得自行开 Round 4，也不得修改金标或门槛绕过失败**；须立即升级项目负责人进行可达性评估或 feature 拆分终审（另按 §6.4，冻结本轮共同基线后可独立启动单 feature 批次 `QA-01`）。
4. **不做的事**：本报告不夹带新功能需求。

## 三、通过 / 失败原因

### AC1 通过（附重要告警与局限）
- **期望**：真实服务入口接线 `runCourseIngestJob`，通过 `WEB-02/03/04/05` 真实浏览器入口上传主金标 PPTX，12 分钟内产出合法图谱，记录 §6.2 四段耗时拆分与真实 SSE 日志，S7 保持 `running` 且仅 S12 发 `done`，设置与 9 道诊断微测持久落库，月用量精确对账，并准确输出 S4 告警、尝试/重试次数与阶段哈希。
- **实际**：核心端到端闭环全部成立（§六 AC1 冻结哈希核验、4 张截图目检、`audit.ts` 结构/SSE/Token 精确对账、`server.ts` 接线核查全部通过；round 2 发现的 `summary.json` 吞 `checkpoint.output.warnings`、`pipeline.models={}`、`storage.ts` 无效环境变量、`server.ts` 展开顺序与硬编码 `'S1'`、缺 `sse-events.log` 等缺陷均已修复）。但核验发现以下 **6 项告警/统计缺陷**：
  1. **`summary.json` 中 `s4Attempts` 与 `s4Retries` 误报为 `0`（严重度：P2）**：`scripts/gate01-browser-verify.mjs:318-323` 使用 `k.startsWith('S4:')` 过滤 `checkpoint.usage.attemptsByStep`，但 `apps/api/src/workers/ledger.ts:127-130` 与 `packages/agent/src/stages/common.ts`（外层编排器 `stepKey` 为 `'S4'`，非 `'S4:intra:...'`/`'S4:cross:...'`/`'S4:verify'`）实际写入的键名是 `'S4'`。因此 `summary.json` 输出 `"s4Attempts": 0, "s4Retries": 0`，而 `job-checkpoint.json` 与 `summary.json.attemptsByStep` 实际均为 **`"S4": 12`**（与 `intraCalls=8 + crossCalls=3 + verifyCalls=1 = 12` 吻合，`failedCalls=0`，故本轮实际重试为 `0`，但若后续发生重试或 429/5xx 退避，此脚本会把 `s4Attempts` 与 `s4Retries` 一并吞为 `0`）。
  2. **`s4Stats.crossPlusVerifyToIntraRatio = 0.9836`（`98.4% > 60%`，严重度：P2 观察）**：`s4Stats.crossToIntraRatio = 0.3575`（`6875 / 19233 = 35.7% ≤ 60%`），故未触发 `packages/agent/src/stages/s4-edges.ts:986-990` 的 60% 告警；但 `S4:verify` 提示词消耗 `12,043` tokens，合并计入后 `(6875 + 12043) / 19233 = 0.9836`（`98.4%`），`S4` 总 completion tokens 亦达 `223,164`（`S4` 阶段墙钟耗时 `511.8 s` = `8.53 min`，占 `graphReadyMs` 的 `80.4%`）。
  3. **耗时超过 `§1.3` 目标值与 `12 min` 完整完成参考线（严重度：P2 观察，按 §6.2 如实分项记录）**：
     - 上传接收 `uploadAcceptedMs = 2018 ms`（`2.02 s`）
     - S7 图谱就绪 `graphReadyMs = 636673 ms`（`10.61 min`，满足 AC1 `≤ 12 min`，余量 `83.33 s`；**超出 `§1.3` `< 6 min` 目标 `+4.61 min`**）
     - 首篇可读讲义 `firstLectureReadyMs = 662684 ms`（`11.04 min`，满足 `§1.4` `≤ 12 min` 底线，余量 `57.32 s`；**距 S7 就绪 `26.01 s`，超出 `§1.3`「图谱就绪后 15 s 内」目标 `+11.01 s`**）
     - S12 完成 `totalDoneMs = 844207 ms`（`14.07 min`，**超出 `12 min` `+2.07 min`**，且 `S10`/`S11` 仍为 `skipped_unconfigured`）
  4. **`stageHashes` 覆盖与粒度不足（严重度：P3）**：`apps/api/src/workers/ingest.ts:1224-1277` 中 `S10`/`S11` 未调用 `appendStageHash`，故 `completed` 的 12 个阶段里缺失 `S10`/`S11`；`S5`（line 942）与 `S7`（line 1083）的 `inputSha256` 仅对 `{ nodeCount, edgeCount }` 计数取哈希，致使两者 `inputSha256` 完全相同（`a27133313ad717327af35c6dbedb279f76175f6708fd0a7e3a9b5366fb60d338`）；`S9` 仅哈希 `{ sampledChapterIds }`。
  5. **`s4Stats.crossCalls` 失败口径不对称与隔离/日志观察（严重度：P3）**：`s4-edges.ts:914-915` 在 `target_batch_verify` 分支仅当 `run.ok` 为真时才累加 `crossCalls`，而 `top5`/`recall_verify` 分支（line 933）失败亦记 `crossCalls = 1`（本轮 `failedCalls=0` 未触发）。另：`n-mpls-and-rsvp-te` 为唯一孤立节点（`1/44 = 2.27% < 15%`）但进入 S8 前 5 篇讲义；`gate01-browser-r3-run.log` 为 UTF-16LE（`BOM=255,254`，`9442` 字节）；`S10`/`S11` 为 `skipped_unconfigured`（`diagramCount=0, chars=0`）。
  6. **执行口径说明**：在线浏览器 `deepseek-flash max` 产物系核验冻结目录 `.tmp/workflow/gate01-browser-r3/`（验收前后哈希与清单一致，未重跑在线模型以免覆盖产物与重复计费）；schema/DAG/证据/SSE/Token 对账均由本轮独立脚本复算通过。

### AC2 失败（连续第 3 轮 FAIL）
- **期望**：按 `docs/gate01-threshold-and-latency-review-2026-12-26.md §6.1`、`docs/handoff.md §五`（2026-12-25 裁决）及 `feature_list.json` `GATE-01.acceptance[1]`，使用 `TRACK-02` v1 真值（SHA-256 `40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e`）与固定 `scripts/agent03-pair.ts`，分别报告组件指标与 S1–S7 最终图全类指标；**`GATE-01` 门槛以 S1–S7 最终图全图为准**：节点 F1 ≥ `0.70`、**`hard` 边 F1 ≥ `0.65`**。
- **实际**：
  - **组件级历史基线（仅作 `AGENT-03`/`AGENT-04` 验证，不替代端到端门槛）**：
    - `AGENT-03` S3（`.tmp/workflow/agent03/predicted-graph.json`，SHA-256 `ee8ca969...`）：节点 F1 = **`0.8000`**（`tp=44, fp=16, fn=6, P=0.7333, R=0.8800` ≥ `0.70`）。
    - `AGENT-04` gold-input 最新（`.tmp/workflow/agent04/gold-input-predicted.json`，SHA-256 `2825afc7...`）：`hard` 边 F1 = **`0.6506`**（`tp=27, fp=14, fn=15, P=0.6585, R=0.6429` ≥ `0.65`）。
    - `deepseek-flash max 65k` gold-input（`.tmp/workflow/deepseek-ab/gold-top5-max.json`，SHA-256 `f46dc4c9...`）：`hard` 边 F1 = **`0.6747`**（`tp=28, fp=13, fn=14, P=0.6829, R=0.6667` ≥ `0.65`）；`soft` 边 F1 = `0.3111`（`tp=7, fp=21, fn=10, P=0.2500, R=0.4118`）。
  - **S1–S7 最终图（`GATE-01` 作准口径，`.tmp/workflow/gate01-browser-r3/predicted-graph.json`，SHA-256 `0164366c...`）**：
    - **节点**：`tp=38, fp=6, fn=12`，`P=0.8636, R=0.7600`，**F1 = `0.8085`**（≥ `0.70`，达标；较 round 2 `0.8723` 下降 `-0.0638`）。
    - **`hard` 边**：`tp=11, fp=59, fn=31`，`P=0.1571, R=0.2619`，**F1 = `0.1964`**（**`< 0.65`，差 `-0.4536`，严重不达标**；较 round 2 `0.3556` 大幅倒退 `-0.1591`，亦低于 round 1 `0.2750`）。
    - **`soft` 边**：`tp=0, fp=28, fn=17`，`P=0.0000, R=0.0000`，**F1 = `0.0000`**。
    - **`allEdges`**：`tp=11, fp=87, fn=48`，`P=0.1122, R=0.1864`，**F1 = `0.1401`**。
    - **诱导子图诊断（仅限 38 个已配对节点，非门槛口径）**：`predHardBothPaired=49, goldHardBothPaired=28, tp=11, reversed=2, untyped=15, goldHardMatchedByPredHardOrSoft=13`，`P=0.2245, R=0.3929, F1=0.2857`（理论全图上限 `2×28/(28+42)=0.8000`）。
    - **金标 `hard` 召回与预测 `hard` 误报分解**：
      - 金标章内 `hard` 命中 **`11/24`**（`bothPaired=15`）；金标跨章 `hard` 命中 **`0/18`（`0.0%`，`bothPaired=13`）**。
      - 预测 `70` 条 `hard`（章内 `25`、跨章 `45`）= `11` TP + `21` 未配对端点 + `8` 已配对章内 FP + **`30` 已配对跨章 FP**（`11+21+8+30=70`）。
      - `S4` 跨章结果共 `60` 条（`45 hard + 15 soft`），`0` 条违反章序反向；但 `13` 条两端均已配对的金标跨章 `hard` 中 `12` 条彻底漏报（仅 `n-encapsulation -> n-tcpip-stack` 被标为 `soft`），连 `n-link-state -> n-ospf-overview`、`n-link-state -> n-ospf-neighbor`、`n-autonomous-system -> n-bgp`、`n-router -> n-acl`、`n-router -> n-vrrp`、`n-subnet-mask -> n-acl`、`n-ipv4-address -> n-arp` 均漏报！
- **定位（实证根因分析）**：
  1. **实验新提示词 `packages/agent/prompts/s4_cross_batch_v1.md:1-10` 丢失了 `buildCrossUserPrompt`（`s4-edges.ts:242`）的反模式约束**：明确禁止「综合演练章节的单个步骤引用前置机制」标 `hard` 的规则被删，导致 `ch4`（`topology`/`step2-3`/`step4-6`）大量误报 `hard`（前 12 条已配对跨章 FP 样本中就有 8 条指向 `ch4`）。
  2. **前序章摘要硬截断为 75 字（`s4-edges.ts:36`）+ 单次批处理漏召回**：`buildTargetBatchUserPrompt`（`s4-edges.ts:530-564`）将 `ch1..chN` 前序节点摘要压到 75 字符且在 3 批并行中漏掉 `12/13` 条可达金标跨章 `hard`；独立 `S4:verify`（`12,043` prompt tokens）仅改动 `6` 条边（`flipped=1, downgraded=4, dropped=1`），未能拦截大量无据跨章 `hard` 边。
  3. **上游 S3 节点粒度/合并漂移（叠加 `S2`/`S3` 提示词同时改动）**：虽然 `ch1..ch8` 恰为 8 章（每章 ≥ 4 节点），但 S3 将 `n-ipv4-address` 配到了 `n-cidr-classless-routing-and-prefix-notation`、`n-subnet-mask` 配到了 `n-subnets-and-comparison-under-mask`，令已配对金标 `hard` 可达边从 R2 的 `32/42` 降至 `28/42`（跨章从 `15/18` 降至 `13/18`），并引发 `n-subnets-... -> n-cidr-...` 等方向反转。
- **影响范围**：端到端自动建图 `hard` 边精确率仅 `15.7%`、跨章召回率 `0.0%`，严重不可用于自动剪环与依赖排期，且 **`GATE-01 AC2` 已连续 3 轮 FAIL**。
- **严重级别**：**P1**（阻断 Gate 1，触发 `qa_template.md §4.2` 升级终审）。

### 三轮趋势对照表（`qa_template.md §4.2` 核查）

| 轮次 | 配置 | 章/节点/边(`h`,`s`) | 节点 F1 (`tp/fp/fn`) | 端到端 `hard` F1 (`tp/fp/fn`, P/R) | 诱导子图 F1 | 金标 `hard` 召回(章内/跨章) | `graphReady` / `totalDone` | Tokens | AC2 判定 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Round 1 | `qwen3.8-flash` | 11 / 56 / 55 (38,12) | 0.7547 (40/16/10) | **0.2750** (11/27/31, 0.2895/0.2619) | 0.4000 | — | 96.5 s / 98.3 s | 360,985 | **FAIL (1/3)** |
| Round 2 | `deepseek-flash max top5` | 9 / 44 / 80 (48,30) | 0.8723 (41/3/9) | **0.3556** (16/32/26, 0.3333/0.3810) | 0.4571 | 12/24 · 4/18 | 668.8 s / 891.0 s | 783,260 | **FAIL (2/3)** |
| Round 3 | `deepseek-flash max target_batch_verify` | 8 / 44 / 99 (70,28) | 0.8085 (38/6/12) | **0.1964** (11/59/31, 0.1571/0.2619) | 0.2857 | 11/24 · **0/18** | 636.7 s / 844.2 s | 906,871 | **FAIL (3/3)** |

### AC3 通过
- 独立在真实 Postgres 运行 `apps/api/src/gate01.integration.test.ts`（3/3 passed，743 ms），并逐文件审查 `apps/api/src/workers/ledger.ts`、`apps/api/src/queue.ts`、`apps/api/src/workers/ingest.ts`、`packages/agent/src/llm/client.ts`：
  - `PgLedger` 按课程串行锁 + `for update of c,j` + `recordedAttempts` 幂等去重 + `attemptsByStep` 统计 + 同事务更新 `api.monthly_usage` 与月额度阻断。
  - `queue.ts` 使用 `pg_advisory_lock(hashtextextended($1, 231))`，仅在 `stage === 'S12'` 时置 `status='done'` 并经 `doneExists` 防重发 `done`；S7 保持 `running` 且 `courses.status='ready'`。
  - `ingest.ts` 中 `S4` 输出 `s4Stats`（含 `crossMode`/`warnings`/各阶段 token 比/校验计数）并沿 `S4→S12` 传递，`S1..S9` 与 `S12` 写入 `stageHashes`（仅 `S10`/`S11` 缺失，见 AC1 告警 4），S9 走绑定同一 `PgLedger` 的 `ctx.request`，S12 仅读对账不重复累加。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node 22 / pnpm 11 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 核验 R3 冻结清单 BUNDLE_SHA256 与 R2 产物未篡改
$m = Get-Content -LiteralPath '.tmp/workflow/gate01-r3-freeze/manifest.json' -Raw -Encoding utf8 | ConvertFrom-Json
$computed = foreach ($e in $m.entries) { $p = $e -split '  ', 2; "$((Get-FileHash -LiteralPath $p[1] -Algorithm SHA256).Hash.ToLower())  $($p[1])" }
$sha = [System.Security.Cryptography.SHA256]::Create()
$h = ($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes(($computed -join "`n") + "`n")) | ForEach-Object { $_.ToString('x2') }) -join ''
"BUNDLE_ACTUAL=$h MATCH=$($h -eq $m.bundleSha256)"

# 2. AC1 & AC2：独立审计图谱/SSE/用量/告警一致性，并复算配对前后与组件基线 F1
pnpm exec tsx .tmp/workflow/qa-gate01-r3/audit.ts
pnpm exec tsx .tmp/workflow/qa-gate01-r3/cross-diag.ts
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/qa-gate01-r3/cand-paired.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser-r3/predicted-graph.json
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

- **复现稳定性**：冻结哈希核验、AC1 离线审计、AC2 既有产物复算、AC3 集成测试、`schema:check`、`pnpm verify`、`test:e2e` 均每次必现；重新在线跑 `scripts/gate01-browser-verify.mjs` 会受 LLM 随机性影响（节点/边数、F1 与耗时均会波动）。
- **最小复现数据**：`.tmp/workflow/gate01-browser-r3/{predicted-graph.json,job-checkpoint.json,summary.json,sse-events.log,01-s7-graph-ready.png,02-s12-done.png,03-setup-saved.png,04-quiz-complete.png}`、`.tmp/workflow/gate01-browser-r3-run.log`、`data/presets/tcpip-routing-2026/graph.json`、`data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`。

## 五、解决方案

> **停止规则执行声明**：因 `GATE-01 AC2` 已连续 3 轮 FAIL，按 `qa_template.md §4.2` 与 `docs/gate01-threshold-and-latency-review-2026-12-26.md §6.3`，**禁止开发方自行开 Round 4**；以下为提交负责人终审的可执行方案选项，待书面裁决后执行。

**方案 A（负责人终审 · 架构拆分 + 门槛与标注口径治理，推荐）**
- **治理动作**：保留 `GATE-01` Round 1–3 的真实 FAIL 证据不回写；将「T7 工程闭环门禁（S1–S12 上传/发布/设置/诊断微测/重放/结构合法 100%/节点 F1≥0.70）」与「S4 端到端跨章边质量专项（目标分阶段提升全图 `hard` F1）」拆分为两个独立追踪单元（或同步修订 `examgraph.md §9.2` 与 `GATE-01 AC2` 分层口径）；同时完成 `TRACK-02` `r4-01..r4-04` 双人独立标注与 `docs/annotation-guide.md §3` 判据统一。
- **并行排期**：按 2026-12-26 §6.4，冻结本轮基线后即可单批启动 `QA-01`，不再被 `GATE-01` 无限期阻断。

**方案 B（若负责人坚持继续攻关端到端 `hard ≥ 0.65`）**
- **先回退本轮负收益实验**：弃用 `target_batch_verify` 作为线上候选，恢复 `top5` 基线（R2 `0.3556` vs R3 `0.1964`）；若要重构跨章推理，必须：① 在新提示词中保留反模式禁令（禁止 `ch4` 演练步骤对前置节点泛连 `hard`）；② 取消 75 字摘要截断或改为**单目标节点逐一检索/判定**（而非一次性大批量猜测）；③ **固定 S2/S3 产物（不混改提示词）**做离线受控对比实验并先测 `deepseek-flash` 方差，再决定是否消耗在线全链路。
- **同步修复 AC1 可观测性小缺陷（改动文件如下）**：
  1. `scripts/gate01-browser-verify.mjs:318-323`：将 `k.startsWith('S4:')` 改为精确读取 `attemptsByStep['S4']`，并由 `s4Stats`（`intraCalls + crossCalls + verifyCalls`）反算 `s4Retries = Math.max(0, Number(attemptsByStep['S4'] ?? 0) - (s4Stats.intraCalls + s4Stats.crossCalls + s4Stats.verifyCalls + s4Stats.failedCalls))`；更佳做法是在 `packages/agent/src/llm/client.ts` / `budget.ts` 显式回传 `retryCount`。
  2. `packages/agent/src/stages/s4-edges.ts:914-915,986-990`：统一 `target_batch_verify` 失败路径的 `crossCalls` 递增口径，并在 `crossPlusVerifyToIntraRatio > 0.6` 时单独发信息级告警。
  3. `apps/api/src/workers/ingest.ts:942,1083,1224-1277`：为 `S10`/`S11` 补写 `appendStageHash`，并将 `S5`/`S7` 的 `inputSha256` 从纯计数字段改为包含节点/边 ID 与内容摘要的哈希。
- **回归风险**：修改 `client.ts`/`budget.ts` 须回归 `AGENT-02` 与 `PgLedger` 幂等单测；回退或重改 `s2/s3/s4` 须先冻结对照基准。
- **预计工作量**：可观测性 3 处修复 1 小时；方案 B 离线重构实验 1–2 天（且不保证单轮达 `0.65`）。
- **验收复跑清单**：负责人终审裁决后的对应 AC + `pnpm verify` + `pnpm schema:check` + `@examgraph/web test:e2e`（如动 `server.ts`/`ingest.ts`/`ledger.ts` 须复跑 AC1/AC3）。

## 六、证据附录

> 明确区分：**【本轮独立执行】** 为本验收代理在本会话内亲自运行得到的原始输出；**【核验冻结浏览器产物】** 为对冻结清单 `.tmp/workflow/gate01-r3-freeze/manifest.json` 哈希一致的 `.tmp/workflow/gate01-browser-r3/` 产物的离线核验。

### AC1

**执行命令（【核验冻结浏览器产物】+【本轮独立执行】离线结构、SSE、告警与 Token 对账脚本）**

```powershell
pnpm exec tsx .tmp/workflow/qa-gate01-r3/audit.ts
Select-String -LiteralPath 'apps/api/src/server.ts' -Pattern 'S4_CROSS_MODE|target_batch_verify|overrideSafeRoutes|modelLabels|onStepExecuted|lastStage'
Select-String -LiteralPath 'scripts/gate01-browser-verify.mjs' -Pattern 'STORAGE_DRIVER|STORAGE_LOCAL_DIR'
```

**真实输出（冻结哈希 + `summary.json` 原文 + `audit.json` 结构/对账/SSE/一致性原文 + `server.ts` 核查）**

```text
# 冻结清单验收前核验（本轮独立执行）
BUNDLE_EXPECTED=7c7c95ba7278f2f3fc8ce55a2f4e5f8dd10ca8232f8beb171df2324820aa3c25
BUNDLE_ACTUAL=7c7c95ba7278f2f3fc8ce55a2f4e5f8dd10ca8232f8beb171df2324820aa3c25
BUNDLE_MATCH=True
ENTRY_COUNT=25

# .tmp/workflow/gate01-browser-r3/summary.json 核心字段原文（核验冻结浏览器产物）
  "courseId": "c_5388d727-8330-4a3c-a15b-99e7ec45ed66",
  "jobId": "j_6c8a22c3-ee79-4ba8-9eb3-2927b08b85e1",
  "provider": "deepseek",
  "model": "deepseek-flash",
  "s4Model": "deepseek-flash",
  "reasoningEffort": "max",
  "s4CrossMode": "target_batch_verify",
  "uploadAcceptedMs": 2018,
  "graphReadyMs": 636673,
  "firstLectureReadyMs": 662684,
  "totalDoneMs": 844207,
  "within12Min": true,
  "statusAtS7": "图谱已就绪（后续资产生成中）",
  "s7CheckpointCount": 1,
  "hasS7GraphReadyAt": true,
  "jobFinalStatus": "done",
  "doneEventCount": 1,
  "chapterCount": 3,
  "sampleNotice": " 本次抽样 3 章（共 9 道客观题），未覆盖全部 8 章；开放自检题不计入客观题数量。 ",
  "quizDbCount": 9,
  "gradedCount": 9,
  "allGrade200": true,
  "persistedNodeStates": 44,
  "jobTokensTotal": 906871,
  "monthlyTokensTotal": 906871,
  "tokensReconciledExact": true,
  "monthlyUsageRows": [{ "tokens": "906871", "chars": "0" }],
  "s4Warnings": [],
  "allWarnings": [
    "S6: 未提供真题、范围或作业信号（或无可用节点），跳过对齐并标降级",
    "EXAM_UNAVAILABLE",
    "HOMEWORK_UNAVAILABLE",
    "S7: 44 个节点缺少练习估时，已按阅读时间回退（PRACTICE_ESTIMATE_UNAVAILABLE）"
  ],
  "s4Stats": {
    "warnings": [], "crossMode": "target_batch_verify",
    "crossCalls": 3, "intraCalls": 8, "failedCalls": 0, "verifyCalls": 1,
    "flippedEdges": 1, "downgradedEdges": 4, "droppedByVerify": 1,
    "crossPromptTokens": 6875, "crossToIntraRatio": 0.35745853480996204,
    "intraPromptTokens": 19233, "totalPromptTokens": 38151, "verifyPromptTokens": 12043,
    "invalidEdgesDropped": 0, "duplicateEdgesMerged": 0,
    "crossPlusVerifyToIntraRatio": 0.9836218998596162
  },
  "s4Attempts": 0,
  "s4Retries": 0,
  "attemptsByStep": { "S2": 1, "S3": 8, "S4": 12, "S8": 5, "S9": 16 },
  "apiStderrPresent": false

# .tmp/workflow/qa-gate01-r3/audit.json 节选原文（本轮独立执行）
  "schema": { "goldValid": true, "candidateValid": true },
  "candidateStructure": {
    "chapters": 8, "goldChapters": 8,
    "chapterCounts": { "ch1": 7, "ch2": 7, "ch3": 6, "ch4": 4, "ch5": 7, "ch6": 4, "ch7": 4, "ch8": 5 },
    "minNodesPerChapter": 4, "nodes": 44, "edges": 99,
    "edgeTypes": { "hard": 70, "soft": 28, "related": 1 },
    "weightSum": 100.00000000000001,
    "dag": { "isDag": true, "seen": 44, "total": 44, "badEndpoints": 0, "selfLoops": 0 },
    "evidence": { "totalPages": 178, "nodeRefs": 151, "edgeRefs": 290, "invalid": 0, "empty": 0, "missingWhy": 0 },
    "isolatedNodes": 1, "isolatedIds": ["n-mpls-and-rsvp-te"], "isolatedRate": 0.022727272727272728,
    "pipeline": {
      "promptVersion": "s1_s12_v1",
      "models": { "S4": "deepseek:deepseek-flash:max:target_batch_verify", "default": "deepseek:deepseek-flash" },
      "generatedAt": "2026-12-26T15:08:59.806Z"
    }
  },
  "tokenAccounting": {
    "prompt": 521202, "completion": 385669, "promptPlusCompletion": 906871, "stepsSum": 906871,
    "usageSteps": { "S2": 5509, "S3": 344694, "S4": 261315, "S8": 144470, "S9": 150883 },
    "recordedAttemptsCount": 42, "uniqueRecordedAttempts": 42, "attemptsSum": 42,
    "s4CallsSum": 12, "s4FailedCalls": 0, "summaryS4Attempts": 0, "summaryS4Retries": 0, "s4AttemptsMismatch": true,
    "s4PromptTokensCheck": { "intra": 19233, "cross": 6875, "verify": 12043, "sum": 38151, "reportedTotal": 38151, "exactMatch": true },
    "allMatchExact": true
  },
  "consistencyChecks": {
    "allWarningsExactMatch": true, "s4StatsExactMatch": true, "stageHashesExactMatch": true, "attemptsExactMatch": true,
    "cpStageHashKeys": ["S1","S2","S3","S4","S5","S6","S7","S8","S9","S12"],
    "missingStageHashesForCompleted": ["S10","S11"],
    "s5AndS7SameInputSha256": true
  },
  "sseAudit": {
    "totalEvents": 74, "seqGaps": 0, "lastSeq": 74, "sseHeartbeatComments": 51,
    "sseEventCounts": { "stage": 12, "checkpoint": 12, "node_added": 44, "asset_ready": 5, "done": 1 },
    "doneEventsCount": 1, "firstLectureReadyFromSseMs": 662684, "s7CheckpointFromSseMs": 636632, "s12DoneFromSseMs": 844113
  },
  "timings": {
    "uploadAcceptedMs": 2018, "graphReadyMs": 636673, "firstLectureReadyMs": 662684, "totalDoneMs": 844207,
    "graphReadyMin": 10.61, "firstLectureReadyMin": 11.04, "totalDoneMin": 14.07,
    "graphReadyWithin12Min": true, "firstLectureWithin12MinSec14": true,
    "graphReadyWithin6MinSec13": false, "totalDoneWithin12Min": false, "tokensWithin1_2MSec13": true
  }

# server.ts 关键接线检索原文（本轮独立执行）
apps\api\src\server.ts:336:    const rawCrossMode = process.env['S4_CROSS_MODE'];
apps\api\src\server.ts:337:    const s4CrossMode: 'top5' | 'recall_verify' | 'target_batch_verify' =
apps\api\src\server.ts:338:      rawCrossMode === 'target_batch_verify' || rawCrossMode === 'recall_verify'
apps\api\src\server.ts:373:    const routes = overrideSafeRoutes();
apps\api\src\server.ts:374:    function overrideSafeRoutes() {
apps\api\src\server.ts:420:    let lastStage = 'S1';
apps\api\src\server.ts:421:    const modelLabels: Record<string, string> = {
apps\api\src\server.ts:432:        modelLabels,
apps\api\src\server.ts:433:        onStepExecuted: (stepKey) => {
apps\api\src\server.ts:434:          lastStage = stepKey;
apps\api\src\server.ts:443:          stage: lastStage,
# gate01-browser-verify.mjs 已无 STORAGE_DRIVER / STORAGE_LOCAL_DIR 命中
# gate01-browser-r3-run.log 编码检测：RUN_LOG_BYTES=9442 BOM=255,254；RUN_LOG_HAS_JOB_ID=True RUN_LOG_HAS_COURSE_ID=True RUN_LOG_HAS_TOKENS=True
```

**截图人工目检（核验冻结浏览器产物）**：
- `01-s7-graph-ready.png`：`jobId: j_6c8a22c3-ee79-4ba8-9eb3-2927b08b85e1`、`图谱已就绪（后续资产生成中）`、游标 `59`、绿色 `graph-ready-banner`、`S1..S7 completed`、`S8 running`（`58%`）、`知识点预览（44）`、`Token 611518 / 5000000`（`12.23%`，`= 5509 + 344694 + 261315`）。
- `02-s12-done.png`：`已完成`、游标 `74`、`S1..S12 completed`（`100%`）、`讲义 已就绪` 徽章可见、`Token 906871 / 5000000`（`18.14%`，`= 611518 + 144470 + 150883`）。
- `03-setup-saved.png`：刷新后保留 `目标分 80`、`考试日期 12/28/2026`、`每日预算 12/26/2026 90 分钟`、`考试范围 重点掌握子网掩码与 OSPF`。
- `04-quiz-complete.png`：「本次抽样 3 章（共 9 道客观题），未覆盖全部 8 章；开放自检题不计入客观题数量。」、`已答 9 / 9 剩余 0 题`、`General routing concepts 3 题` / `TCP/IP 3 题` / `Internet Protocol behavior 3 题`、`已按 ENGINE-08 初始化并写入 44 个节点的掌握度`（`总用时 00:00` 因 Playwright 自动作答）。

**判定**：**PASS（附告警）**（`s4Attempts`/`s4Retries` 误报 `0`、`crossPlusVerifyToIntraRatio=98.4%`、首篇讲义距 S7 `26.01 s > 15 s`、图谱 `10.61 min > 6 min`、S12 `14.07 min > 12 min`、`S10/S11` 缺 `stageHashes` 已如实登记）。

### AC2

**执行命令（【本轮独立执行】）**

```powershell
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/qa-gate01-r3/cand-paired.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/gate01-browser-r3/predicted-graph.json
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type hard
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/deepseek-ab/gold-top5-max.json --type soft
pnpm exec tsx .tmp/workflow/qa-gate01-r3/cross-diag.ts
```

**真实输出（完整原样）**

```text
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/qa-gate01-r3/cand-paired.json"
{
  "nodes": {
    "tp": 38,
    "fp": 6,
    "fn": 12,
    "precision": 0.8636363636363636,
    "recall": 0.76,
    "f1": 0.8085106382978724
  },
  "hard": {
    "tp": 11,
    "fp": 59,
    "fn": 31,
    "precision": 0.15714285714285714,
    "recall": 0.2619047619047619,
    "f1": 0.19642857142857142
  },
  "soft": {
    "tp": 0,
    "fp": 28,
    "fn": 17,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "allEdges": {
    "tp": 11,
    "fp": 87,
    "fn": 48,
    "precision": 0.11224489795918367,
    "recall": 0.1864406779661017,
    "f1": 0.14012738853503184
  }
}
CAND_PAIRED_EXIT=0
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/gate01-browser-r3/predicted-graph.json"
{
  "nodes": {
    "tp": 8,
    "fp": 36,
    "fn": 42,
    "precision": 0.18181818181818182,
    "recall": 0.16,
    "f1": 0.1702127659574468
  },
  "hard": {
    "tp": 1,
    "fp": 69,
    "fn": 41,
    "precision": 0.014285714285714285,
    "recall": 0.023809523809523808,
    "f1": 0.017857142857142856
  },
  "soft": {
    "tp": 0,
    "fp": 28,
    "fn": 17,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "allEdges": {
    "tp": 1,
    "fp": 97,
    "fn": 58,
    "precision": 0.01020408163265306,
    "recall": 0.01694915254237288,
    "f1": 0.012738853503184712
  }
}
CAND_RAW_EXIT=0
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

# 诱导子图与跨章诊断（摘自 audit.json 与 cross-diag.ts 原文）
  "hashes": {
    "sourcePptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
    "goldV1Sha256": "40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e",
    "predictedGraphSha256": "0164366c348ca1ae2afd51113fe2f7f1ffda3e48724ca4072dec04aab6a4f6b4",
    "qaPairedSha256": "eec52ef44c0b52058f62a9dccc369e7e1352287f53205ebc6ca5a1dfbc56ff9b",
    "pairedForEvalMatchesRecomputed": true
  },
  "inducedHardDiagnostic": {
    "predHardTotal": 70, "predHardBothPaired": 49, "goldHardTotal": 42, "goldHardBothPaired": 28,
    "maxPossibleEndToEndHardF1": 0.8, "tp": 11, "reversedMatches": 2,
    "untypedMatchesOnBothPaired": 15, "goldHardMatchedByPredHardOrSoft": 13,
    "precision": 0.22448979591836735, "recall": 0.39285714285714285, "f1": 0.2857142857142857
  },
  "breakdown": {
    "goldIntraHardHits": "11/24 (bothPaired=15)",
    "goldCrossHardHits": "0/18 (bothPaired=13)",
    "predHardUnpaired": 21, "predHardPairedIntraFp": 8, "predHardPairedCrossFp": 30
  },
  "historical_agent03_s3": { "sha256": "ee8ca9690d7122a853f0ea316ceed5a3c658003af060e0649044b419213362d5", "nodeCount": 60, "f1": 0.8 }

PRED_CROSS_COUNTS: { hard: 45, soft: 15, total: 60 }
GOLD_CROSS_HARD_BOTH_PAIRED (13/18):
  G: n-encapsulation(ch1-general-routing) -> n-tcpip-stack(ch2-tcpip-addressing) | P: n-routable-protocols-addressing-and-encapsulation(ch1) -> n-the-tcp-ip-protocol-stack-and-the-osi-model(ch2) | direct=soft rev=none
  G: n-subnet-mask(ch2-tcpip-addressing) -> n-route-determine(ch3-ip-behavior) | P: n-subnets-and-comparison-under-mask(ch2) -> n-route-determination-local-or-remote(ch3) | direct=MISS rev=none
  G: n-link-state(ch1-general-routing) -> n-ospf-overview(ch5-routing-protocols) | P: n-link-state-routing(ch1) -> n-ospf-open-shortest-path-first(ch5) | direct=MISS rev=none
  G: n-autonomous-system(ch1-general-routing) -> n-bgp(ch5-routing-protocols) | P: n-autonomous-system-as(ch1) -> n-bgp-4-the-routing-protocol-of-the-internet(ch5) | direct=MISS rev=none
  G: n-router(ch1-general-routing) -> n-acl(ch6-access-extra) | P: n-routers(ch1) -> n-acls-in-2026-extended-named-ipv6-and-stateful-firewalls(ch6) | direct=MISS rev=none
  G: n-ipv4-address(ch2-tcpip-addressing) -> n-secondary-address(ch6-access-extra) | P: n-cidr-classless-routing-and-prefix-notation(ch2) -> n-secondary-addresses-and-ip-unnumbered(ch6) | direct=MISS rev=none
  G: n-ipv4-address(ch2-tcpip-addressing) -> n-multicast-basics(ch8-multicast-mpls) | P: n-cidr-classless-routing-and-prefix-notation(ch2) -> n-ip-multicast-addresses-and-mac-mapping(ch8) | direct=MISS rev=none
  G: n-router(ch1-general-routing) -> n-vrrp(ch8-multicast-mpls) | P: n-routers(ch1) -> n-vrrp-default-gateway-redundancy(ch8) | direct=MISS rev=none
  G: n-ipv4-address(ch2-tcpip-addressing) -> n-route-determine(ch3-ip-behavior) | P: n-cidr-classless-routing-and-prefix-notation(ch2) -> n-route-determination-local-or-remote(ch3) | direct=MISS rev=none
  G: n-router(ch1-general-routing) -> n-ospf-overview(ch5-routing-protocols) | P: n-routers(ch1) -> n-ospf-open-shortest-path-first(ch5) | direct=MISS rev=none
  G: n-subnet-mask(ch2-tcpip-addressing) -> n-acl(ch6-access-extra) | P: n-subnets-and-comparison-under-mask(ch2) -> n-acls-in-2026-extended-named-ipv6-and-stateful-firewalls(ch6) | direct=MISS rev=none
  G: n-link-state(ch1-general-routing) -> n-ospf-neighbor(ch5-routing-protocols) | P: n-link-state-routing(ch1) -> n-ospf-neighbors-dr-bdr-and-lsas(ch5) | direct=MISS rev=none
  G: n-ipv4-address(ch2-tcpip-addressing) -> n-arp(ch3-ip-behavior) | P: n-cidr-classless-routing-and-prefix-notation(ch2) -> n-address-resolution-arp-rfc-826(ch3) | direct=MISS rev=none
REVERSED_HARD_MATCHES:
  P: n-routable-protocols-addressing-and-encapsulation -> n-routers | GOLD: n-router -> n-encapsulation
  P: n-subnets-and-comparison-under-mask -> n-cidr-classless-routing-and-prefix-notation | GOLD: n-ipv4-address -> n-subnet-mask
PRED_BACKWARD_OR_SAME_ORDER_CROSS: []
```

**判定**：**FAIL（连续第 3 轮 FAIL）**（S1–S7 最终图 `hard` 边 F1 = `0.1964 < 0.65`，金标跨章 `hard` 召回 `0/18`，诱导子图诊断 `0.2857` 亦远低于 `0.65`）。

### AC3

**执行命令（【本轮独立执行】）**

```powershell
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/gate01.integration.test.ts
"AC3_IT_EXIT=$LASTEXITCODE"
```

**真实输出（完整原样）**

```text
$ vitest run "src/gate01.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/gate01.integration.test.ts (3 tests) 743ms
   ✓ GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding (3)
     ✓ S7 仅发布图谱保持 running，S12 唯一发 done；重启跳过已提交步且零重复调用/零重复入账 554ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  23:14:30
   Duration  1.50s (tests 54%, import 39%, transform 7%)

AC3_IT_EXIT=0
```

**源码契约核验**：已逐行阅读 `apps/api/src/workers/ledger.ts`（163 行）、`apps/api/src/queue.ts`（137 行）、`apps/api/src/workers/ingest.ts`（1409 行）及 `apps/api/src/gate01.integration.test.ts`（573 行）：确认 `PgLedger` 串行锁/`for update of c,j`/`recordedAttempts` 幂等/`attemptsByStep` 计数/月额度同事务写入、`queue.ts` `pg_advisory_lock` 与 `S12` 唯一发 `done`、`ingest.ts` 持久化 `s4Stats`/`stageHashes`（`S1..S9,S12`）与 S7 保持 `running`、以及 3×3 诊断微测补齐与排除 `openSelfChecks` 契约均与测试一致。

**判定**：**PASS**。

## 七、批次附加检查

| 检查项 | 结果 | 证据（原文汇总与退出码） |
|--------|------|--------------------------|
| 冻结清单 R3 验收前后哈希核验 | **PASS** | 前：`BUNDLE_ACTUAL=7c7c95ba7278f2f3fc8ce55a2f4e5f8dd10ca8232f8beb171df2324820aa3c25`（`BUNDLE_MATCH=True`, `ENTRY_COUNT=25`）；后：`BUNDLE_AFTER=7c7c95ba7278f2f3fc8ce55a2f4e5f8dd10ca8232f8beb171df2324820aa3c25`（`BUNDLE_MATCH_AFTER=True`, `FILE_MISMATCHES_AFTER=0`） |
| R2 冻结产物未覆盖核查 | **PASS** | `R2_MANIFEST_SHA256=d01e55e2...`、`R2_PRED_SHA256=ce517f00...`、`GOLD_V1_SHA256=40902911...` 与清单一致；`.tmp/workflow/gate01-browser/` 及 R2 报告/diff 共 9 项产物 `R2_ARTIFACT_MISMATCHES=0`（注：R2 代码清单 `R2_BUNDLE_MATCH=False` 属预期，因 R3 在同一工作树迭代修改了部分文件） |
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（含 `packages/db` 6 条跳过说明） | 日志 `.tmp/workflow/qa-gate01-r3/verify.log`；`VERIFY_EXIT=0`；`eslint .` 通过；根及各包 `typecheck` 全部 Done；`schema 2/85`、`media 8/66`、`db 1 passed \| 1 skipped (38 passed \| 6 skipped)`（`migration.test.ts` 默认 `:5432` 未可达而跳过）、`docparse 17/192`、`engine 14/207`、`agent 17/150`、`web 32/200`、`eval 6/32`、`api 26/135`（含 `gate01.integration.test.ts` 3/3 passed 1141ms）、根 `vitest 14/115`；`check-boundaries`：`合计：88 个文件，0 处违规（允许范围：0）`；`check-strict` 正向 PASS、反例 4/4（`TS7006`/`TS18047`/`TS2532`/`TS2375`）PASS |
| `pnpm schema:check` | **PASS** | `全部 32 个 schema 一致`，`SCHEMA_CHECK_EXIT=0` |
| `@examgraph/agent` / `@examgraph/api` / `@examgraph/web` 构建 | **PASS** | `AGENT_BUILD_EXIT=0`（`dist/index.js 218.22 KB`、`dist/index.d.ts 42.65 KB`）、`API_BUILD_EXIT=0`（`dist/server.js 239.94 KB`、`dist/queue.js`、`dist/workers/vision.js`）、`WEB_BUILD_EXIT=0`（`built in 840ms`，2907 modules；Vite 大包 chunk 提示无错误） |
| `pnpm --filter @examgraph/web test:e2e` | **PASS** | 日志 `.tmp/workflow/qa-gate01-r3/e2e.log`；`39 passed (50.3s)`，`E2E_EXIT=0` |
| 公开契约（schema/API/导出）与受保护基线 | **PASS** | `git status --short -- packages/schema packages/engine packages/docparse schemas apps/api/src/routes data/presets/tcpip-routing-2026/graph.json scripts/agent03-pair.ts qa_reports/GATE-01-round1.md qa_reports/GATE-01-round2.md` 仅列出未跟踪的 `qa_reports/GATE-01-round2.md`，零源码/契约/真值改动 |
| ADR-3 包边界 | **PASS** | `合计：88 个文件，0 处违规（允许范围：0）` |
| 密钥扫描（25 冻结文件 + 5 个 R3 产物文件） | **PASS** | 初扫宽松 `sk-` 正则命中 4 行（`predicted-graph.json:1`、`sse-events.log:289/297/305`），经安全脱敏分类确认全部为边 ID 内子串 `n-under-mask-n-...`（`PREFIX='n-under-ma'`, `IS_REAL_BOUNDARY=False`）；加词边界正则后 `STRICT_SECRET_HITS=0` |
| `summary.json` / `checkpoint` / `sse-events.log` / `pipeline.models` 一致性 | **有告警** | `allWarnings`、`s4Stats`、`stageCheckpointHashes`、`attemptsByStep` 均与 `job-checkpoint.json` 一致且 `pipeline.models` 已回填；但 `s4Attempts=0`/`s4Retries=0` 与 `attemptsByStep.S4=12` 失配（误用 `'S4:'` 前缀），`crossPlusVerifyToIntraRatio=98.4%` 无告警，`S10/S11` 缺 `stageHashes`，`S5/S7` 仅哈希计数（详见 §三 AC1） |

## 八、规格疑问（可选）

- **疑问 1 · `GATE-01 AC2` 端到端 `hard ≥ 0.65` 连续 3 轮 FAIL（需终审裁决）**：`examgraph.md §9.2` 原文为「如实汇报（公开研究 70%–76% F1 作参照）」，而 2026-12-25/2026-12-26 裁决维持端到端 `hard ≥ 0.65`。三轮实跑均远低于门槛（`0.2750`、`0.3556`、`0.1964`），且本轮受 `s4_cross_batch_v1` 丢失反模式规则与 S3 节点漂移叠加影响，跨章 `hard` 召回跌至 `0/18`。请负责人依据 `qa_template.md §4.2` 与 `§6.3` 书面决定：拆分 feature / 修订分层口径，还是冻结 S2/S3 后单独重构 S4 跨章检索。
- **疑问 2 · `§1.3` 导入与首屏讲义耗时目标**：本轮 `graphReadyMs = 10.61 min`（高于 `< 6 min`）、`firstLectureReadyMs = 11.04 min`（距 S7 `26.01 s`，高于 `15 s`）、`totalDoneMs = 14.07 min`（高于 `12 min`，且 `S10/S11` 未启用）。待后续 `OPS-01` 以 200 张 PPTX 生产默认档校准。
- **疑问 3 · 单项归因范围偏差提示**：`design-note.md` 声明仅做 `S4` 单项架构实验且不改 `S2`/`S3`，但本轮冻结清单同时包含 `packages/agent/prompts/s2_v1.md`、`s2-skeleton.ts`、`s3_v1.md`、`s3-nodes.ts` 的待提交改动（源自 R2 工作树），造成无法严格隔离 S4 改动与 S3 节点漂移的因果贡献（`ch1..ch8` 节点配对从 R2 的 `41/50` 变为 R3 的 `38/50`）。
- 需裁决方：**项目负责人**。

## 九、结论摘要

`GATE-01` round 3 总判定为 **`FAIL`**：AC1（冻结真实浏览器闭环、`10.61 min ≤ 12 min` 合法 8 章 44 节点 / 99 边 DAG、74 条 SSE 零缺口、9 道诊断题、`906871` 精确对账）`PASS（附告警）`，AC3（真实 Postgres 3/3）`PASS`，全量门禁（`VERIFY_EXIT=0` 含 `packages/db` 6 跳过、`schema:check` 32/32、三包构建、E2E 39/39、ADR-3 88/0、密钥 0 命中、前后冻结哈希与 R2 不可变）全绿；但 AC2 **`FAIL`**（节点 F1=`0.8085`，**`hard` 边 F1=`0.1964 < 0.65`**，跨章 `hard` 召回 **`0/18`**，诱导子图 `0.2857`），已达**连续 3 轮 FAIL**。按 `qa_template.md §4.2` 与 `§6.3`，停止自行开 round 4，立即升级负责人终审；冻结本轮基线后可按 `§6.4` 独立启动 `QA-01`。
