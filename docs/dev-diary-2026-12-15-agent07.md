# 开发日报 · AGENT-07 · 2026-12-15

本轮在负责人「消失一段时间、全部决策由开发 Agent 执行并至少推进 4 个 feature」的授权下推进，第二项交付为 `AGENT-07`（T6，5h，S7 权重融合与估时 + S12 结算）。独立验收由未参与实现、全新上下文的子代理完成 round 1，AC1–AC4 全部 PASS，报告见 [qa_reports/AGENT-07-round1.md](../qa_reports/AGENT-07-round1.md)。代码与报告已按 feature 提交（`a80f13a`）；共享状态、验收索引、交接文档与本日报见随后归档提交。

## 完成

- 交付 `packages/agent/src/stages/s7-weights.ts`：`computeWeightsAndMinutes` 调 ENGINE-07 `fuseWeights`（显式 `referenceYear`）与 `estimateDuration`，消费 S5 `confidenceAdjustments`（含 `mergeGroups` 到主节点映射与因子乘积 clamp），支持练习估时重算；无练习估时时汇总 `PRACTICE_ESTIMATE_UNAVAILABLE` 告警并回退阅读。
- 交付 `packages/agent/src/stages/s7-assemble.ts`：`assembleCourseGraph` 组装节点、调用权重计算、经 `CourseGraphSchema.parse` 校验并保留 `pipeline` 元信息；`runS7Pipeline` 收集上游/页面诊断告警、执行 S5 `validateGraph` 并回退未发布节点、驱动 S6 `alignSignals`，在任一模型调用触发 `TOKEN_BUDGET_EXCEEDED` 后立即停止底层模型调用（`concurrency: 1`）、丢弃不完整 S6 结果并以大纲兜底发布；无节点或全部节点待补时失败且不发布图。
- 交付 `packages/agent/src/stages/s12-settle.ts`：`settleJobS12` 按阶段汇总用量账本（`cacheHit` 排除 Token/字符但计命中次数，重试全部计入），仅清理 `tmp/jobs/<jobId>/` 前缀临时对象并防 jobId 路径穿越，清理完成后发唯一最终 `done` 事件，返回清理结果与用量对账。
- 公开导出经 `packages/agent/src/index.ts` 追加；新增单测 `s7-weights.test.ts`（6）、`s7-assemble.test.ts`（7）、`s12-settle.test.ts`（3），共 16 条。

## 独立验收

round 1 总判定 PASS，AC1–AC4 全 PASS：

- **AC1**：独立黑盒经 `assembleCourseGraph` 产出 3 节点/2 边/1 题/1 范围/1 作业图谱，`CourseGraphSchema.parse`/`safeParse` 通过（`schemaVersion=2`），权重和 `99.99999999999997`，`pipeline` 元信息一致，空证据节点被 ZodError 拒绝。
- **AC2**：首调即耗尽（底层仅 1 次调用）与第 1 题成功后第 2 题耗尽（底层仅 2 次调用）均停止后续模型调用、丢弃不完整 S6 信号并以大纲兜底发布通过 schema 的图谱，带 `TOKEN_BUDGET_EXCEEDED` 告警；无节点与全待补均 `status=failed`、`published=false`、无 graph。
- **AC3**：本任务 `tmp/jobs/job-qa-7/` 下 3 个临时对象被删除，`courses/...` 正式产物及 `job-qa-7-extra`/`job-qa-70`/`job-other`/无斜杠同名 key 保留；清理完成后发 `done`，重复结算幂等，删除失败不发 `done`。
- **AC4**：14 行含 5 次重试与 3 次缓存命中的账本独立求和 Token `prompt=14900/completion=4020/total=18920`、字符 `2510`、重试 `5`、缓存命中 `3`，各阶段明细一致，`done.cost={tokens:18920,chars:2510}`。
- **附加检查**：独立 `pnpm verify` 退出码 0（lint、typecheck、全量 test、边界 88 文件 0 违规、strict 正反例；DB/API 集成测试按既有环境门控跳过）；`pnpm schema:check` 32/32 一致；构建产物 dist 冒烟通过；无密钥命中；验收全程未改源码/测试/规格。

开发方本地共执行 17 个守卫变异，17/17 被测试拦截。

## 关键决策

- **S7 与 ENGINE-07 对齐**：权重/分钟全由 ENGINE-07 计算，不重复实现；`referenceYear` 显式传入避免时间依赖；S5 回退系数经 `confidenceAdjustments` 与 `mergeGroups` 乘到主节点。
- **预算熔断**：S6 以串行并发运行，首个 `TOKEN_BUDGET_EXCEEDED` 后不再发起底层调用；未闭合 S6 结果整体丢弃而非部分发布，确保返回图符合「大纲兜底」口径。
- **D7 局部裁决**：S7 只发布图谱，S12 是唯一最终 `done` 事件时点（先清理临时对象再发 done）；与现有 `queue.ts` 以 S12 checkpoint 标记 done 的接线一致。
- **非阻塞观察**：`runS7Pipeline` 省略 `scopeConfirmed` 时默认 `scope.length > 0`，与 ENGINE-07 默认 `false` 不一致，API-01/后续调用方须显式传参；带权入参节点经 S5 回退再经 S7 会被重算 base confidence，预置/金标图谱不再经 S7 重算。

## 遗留问题

无阻塞项。上述两项非阻塞观察已记入 handoff，供 API-01 调用与后续预置图谱组装时留意。

## 下一步

AGENT-07 已完成归档；`API-01`（T6，8h，课程创建、文档上传、任务启动、SSE 事件流、断线重放、限流与配额）依赖已全部满足，继续按负责人授权范围推进。
