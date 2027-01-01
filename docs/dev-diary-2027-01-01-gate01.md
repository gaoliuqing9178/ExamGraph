# ExamGraph 开发日报 · 2027-01-01 · GATE-01

## 一、本轮交付

| feature | 状态 | 独立验收报告 | 核心结论 |
|---|---|---|---|
| `GATE-01` | ✅ `done` | [round 1](../qa_reports/GATE-01-round1.md)（FAIL）、[round 2](../qa_reports/GATE-01-round2.md)（FAIL）、[round 3](../qa_reports/GATE-01-round3.md)（FAIL）、[round 4](../qa_reports/GATE-01-round4.md)（**PASS**） | AC1–AC3 全 PASS（按 2026-12-30 裁决选项二），串行全量门禁与 32/32 schema 校验退出码 `0`；历史 R1–R3 保留原 `0.65` 门槛 `FAIL` |

## 二、验收关键数据

- **AC1（真实浏览器端到端 + 真实 `S10`/`S11` 供应商）**：
  - 9 章（`min=3`）/ 68 节点 / 108 边（`hard=63, soft=43, related=2`），schema/DAG/1970 处块引用（`726+1244`）`0` 无效，孤立率 `1.47%`，权重和 `100.0000`。
  - 四段耗时：`uploadAcceptedMs=1,729 ms`、`graphReadyMs=45,460 ms`（`0.76 min` ≪ `6 min` §1.3 目标）、`firstLectureReadyMs=54,896 ms`（`0.91 min`，距 S7 `9.44 s ≤ 15 s`）、`totalDoneMs=667,689 ms`（`11.13 min ≤ 12 min`，其中 `S10` 占 `560.20 s` = `83.9%`）。
  - 生命周期与对账：S7 保持 `running`（`statusAtS7=图谱已就绪（后续资产生成中）`），S12 唯一发 `done`（98 SSE 零缺口、39 `: ping`）；`stageHashes` `12/12` 齐全；`S10` 火山方舟 `doubao-seed-audio-1-5-261128` **`5/5 ready` HTTP 200**、`S11` `deepseek-flash` 图表 **`5/5 verified` HTTP 200**（`sample-diagram.svg` `6/6` 锚定）；3×3=9 题诊断微测全 HTTP 200 并写入 68 节点状态；设置刷新持久化；Token **`441,106 = 441,106`**、TTS 字符 **`13,394 = 13,394`** 精确对账；`s4Attempts=11 / s4Retries=1`、`crossToIntraRatio=27.38% ≤ 60%`。
- **AC2（2026-12-30 裁决选项二，`v1` 真值 + `scripts/agent03-pair.ts`）**：
  - 节点 F1 = **`0.7458`**（`tp=44, fp=24, fn=6`, `P=0.6471, R=0.8800` ≥ `0.70`）；双端已配对 `hard` 边反向冲突 = **`0`**。
  - **18 条双端已配对 `hard` 边（11 TP + 7 FP_both）不按固定规则逐边对照 PPTX 原页独立核验**：**`18/18 = 100.0%`** 具备直接支撑且方向正确（最严苛剔除全部 4 条带边界 nuance 的 `FP_both` 仍为 `14/18 = 77.8% ≥ 75.0%`）。
  - 纵向汇报：`v1 hard` F1=`0.2095`（`11/52/31`, `P=0.1746, R=0.2619`）、`soft` F1=`0.1333`（`4/39/13`）、`allEdges` F1=`0.1818`（`15/91/44`）、诱导子图 `0.4314`、骨干召回章内 `9/24`（`bothPaired=17`）/ 跨章 `2/18`（`bothPaired=16`）；FP 分拆 `45` 未配对 + `0` `gold_soft` + `0` 反向 + `7` 双端已配对；FN 分拆 `9` 不可达 + `22` 可达（`HUB_ROUTER_FANOUT=6`、`DEVICE_OR_STACK_LINEAR_CHAIN=2`、`FOUNDATIONAL_CONCEPT_PREREQ=14`）。
- **AC3 与全量门禁**：
  - 独立实跑 `gate01.integration.test.ts`（3/3）、`gate01-runner.test.ts`（4/4）、`s4-edges.test.ts`（12/12）全绿；
  - 串行 `EXAMGRAPH_PG_TEST=1 ... pnpm verify` 退出码 `0`（`1,256 passed | 15 skipped`，ADR-3 `88/0`，strict 正反例 4/4）、`pnpm schema:check` `32/32`、`pnpm -r build` 退出 `0`、PG `@examgraph/api` `33 passed | 1 skipped`（`151 passed | 4 skipped`）；
  - 开发侧守卫变异 `M1–M4`（`server.ts`）与 `S4_CROSS_MAX_TOKENS` 变红-变绿均已确认拦截，冻结清单 `bundleSha256=aff7e531...` 验收前后 0 失配。

## 三、关键工程决策与问题修复

1. **生产入口接线真实 `S10`/`S11` 与修复 `S4` 默认标签**：`apps/api/src/server.ts` 新增 `createDefaultTtsClientFromEnv`（仅配置 `ARK_API_KEY`/`VOLC_TTS_API_KEY` 时启用火山客户端，未配置则诚实 `skipped_unconfigured`），`createDefaultIngestJobRunner` 接线 `onS10`（`enqueueAudioBatch`）与 `onS11`（按 `public.lectures` 实际数量 `min(12, lectureCount)` 调 `enqueueDiagramBatch`，避免无讲义节点误报 `LECTURE_NOT_READY`），并修复 `s4ReasoningEffort` 默认回退 `'high'` → `DEFAULT_STAGE_THINKING_POLICY.S4`（`'off'`）；同步修复 `scripts/gate01-browser-verify.mjs` 自动加载 `.env.local`、默认输出 `.tmp/workflow/gate01-browser-r4/` 与 `reasoningEffort` 默认标签。
2. **修复 `S4:cross` 8192 截断丢失全部跨章边**：首轮 R4 实跑检出 `S4 跨章推理失败，跳过跨章边：OUTPUT_TRUNCATED`（备份于 `.tmp/workflow/gate01-browser-r4-trunc-bak/`）；离线探针证实 `max_tokens=16384` 时 `finishReason='stop'`、`completion_tokens=3999`、`crossToIntraRatio=0.276`。遂在 `packages/agent/src/stages/s4-edges.ts` 仅对 `S4:cross` 设为 `S4_CROSS_MAX_TOKENS=16384`（章内维持 `8192`，不设 `32768/65536` 全局下限），重跑后 `s4Warnings=[]`、`failedCalls=0`、`crossPredHard=8`、`goldHardCrossHit=2/18`。
3. **Checkpoint 1 结论**：无需触发 `examgraph.md §11.2` L0 全局降级。

## 四、非阻断观察项与规格疑问（详见 `GATE-01-round4.md` §三、§八）

1. （P2）S3 `68` 节点粒度偏细致 `45/63`（`71.4%`）预测 `hard` 边未双端配对；`ch2` 全部 7 节点标题为中文、其余 8 章为英文，影响 `titleJaccard` 配对与展示一致性。
2. （P3）`S10` 中途崩溃重试时 `prev.ttsChars` 仅计增量可能小于 `api.monthly_usage.chars`（`server.ts:478-506`）；`S10`/`S11` 子任务 `asset_ready` 未镜像到父 SSE 流；`S10`/`S11` 共享粗粒度 `inputSha256`；`S4` 丢弃 `22` 条非法边与 `s4Retries=1` 缺分项明细；`S10` 占总耗时 `83.9%`（距 `12 min` 余量 `52.31 s`）；`01-s7-graph-ready.png` 第 2 节点 ID 同行排版细节。
3. 规格疑问（需负责人后续关注）：18 条双端已配对 `hard` 边中 4 条 `FP_both` + 1 条 `TP` 的边界口径与样本规模、`S3` 标题语言统一策略、`OPS-01`/`TRACK-03` 下 `S10` 预生成耗时策略。

## 五、下一步

以 `pnpm workflow:context` 重算候选（预计 `done=65/69`，仅剩 `TRACK-03`、`GATE-03`、`OPS-01`、`OPS-02`，当前唯一可启动候选为 `TRACK-03`）；启动前需负责人确认 `D8` ILP 对照实现方式/依赖口径、`TRACK-03` 8 门课 `§9.4` 报告口径（复用 `QA-02` 实测 vs 全量重跑）及上述非阻断优化是否纳入后续批次。
