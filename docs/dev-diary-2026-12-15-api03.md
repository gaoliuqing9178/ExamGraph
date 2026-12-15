# 开发日报 · API-03 · 2026-12-15

本轮在负责人「消失一段时间、全部决策由开发 Agent 执行并至少推进 4 个 feature」的授权下推进，第四项交付为 `API-03`（T8，5h，计划接口：写用户状态、计算含二次判定的 Plan、dry-run 预览、计划落库与历史保留）。独立验收由未参与实现、全新上下文的子代理完成 round 1，AC1–AC4 全部 PASS，报告见 [qa_reports/API-03-round1.md](../qa_reports/API-03-round1.md)。代码、迁移、测试与验收报告已按 feature 提交（`4ee5daa`）；共享状态、验收索引、交接文档与本日报见随后归档提交。

## 完成

- 交付 `apps/api/src/routes/plans.ts`：`POST /api/v1/courses/:id/plan` 计算并落库 Plan（含二次判定、资产快照、显式/隐式任务锁定、反馈持久化、计划历史保留最近 20 份）；`POST /api/v1/courses/:id/plan/dry-run` 叠加编辑预览且无持久化副作用；成环返回 400 `{reason:'cycle',cycle}`；计划路由经 API-01 的 Bearer 认证、限流与 `withUserContext` RLS 事务。
- 交付迁移 `packages/db/drizzle/0002_api03.sql`：新增 `api.plan_feedback` 当前有效反馈表与 owner+课程归属 RLS 策略，授权 `examgraph_app`；公开 16 张表与 `packages/schema` 字段/导出不变。
- `apps/api/src/server.ts` 注册计划路由；新增集成验收测试 `apps/api/src/api03.integration.test.ts`（6 条：AC1–AC4、锁定/已完成排除、校验/权限/无图课程/跨设备状态与默认参数）。
- 复用 API-01 已接通的 `api.course_graphs`、`api.user_study_state`、`public.user_node_state`、`public.learning_events`、`public.diagram_judgments`、`public.plans`、`public.lectures`、`public.audio_assets`，接入 ENGINE-10 `designPlan`、ENGINE-02 `previewUserEdits` 与 ENGINE-03/04 `planSchedule`。

## 独立验收

round 1 总判定 PASS，AC1–AC4 全 PASS：

- **AC1**：历史计划/状态/判定/反馈/jobs/job_events/learning_events 已存在时，dry-run 三种请求（改边、显式状态+参数+反馈、成环）均符合预期（成功返回 200 + `dryRun=true`，成环 400 `INVALID_PAYLOAD` + `details.reason='cycle'` + 闭合环 `nA→nB→nA`）；改边预览 tasks=6 且 Plan 哈希与已存不同（确为重新计算）；预览前后 plans、user_study_state、user_node_state、diagram_judgments、plan_feedback、jobs、job_events、learning_events、lectures、audio_assets 10 类存储快照哈希完全一致（整体 SHA-256 `56099872e89af34a8de7b2d77a6e638ec3d693006b9af03ca0a7b37c71c24c74`），plans 仍为 1 条且 payload 哈希不变。
- **AC2**：固定图谱、状态、参数、显式 `lockedTasks`、反馈与资产快照后，连续 3 次 + 全新服务实例第 4 次请求的完整 Plan 响应 body 均为 4131 字节、原始字节完全一致，规范 JSON SHA-256 均为 `fe56f61c040b1f07ba6f1bc23ee72fb54cf6487eed45bd34bb010157e41413c7`；4 条落库 payload 哈希均等于该哈希，`engine_version` 均为 `@examgraph/engine@0.1.0`；锁定任务与 lecture/audio 状态保留，反馈 penalty 各 0.25。
- **AC3**：学习顺序 `[n1,n3,n5,n4,n2]`、判定 none/none/optional/required/required；非制图节点 n1、n3 已入主线，拆分节点 n2 的 core(day3,36min)+practice(day4,54min) 跨日；期望队列与实测 `diagramQueue` 均为 `[n5,n4,n2]`，唯一且 n2 仅入队一次，非制图节点未入队。
- **AC4**：同用户课程 B 先建 3 版、课程 A 连续 25 个不同版本；A 保留恰好 20 份且按 `created_at desc, id desc` 对应源请求索引 24..5，请求 0..4 已清理；B 的 3 份 payload 哈希与请求倒序一致，用户总计划数 23。
- **附加检查**：独立 `EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（apps/api 17 文件 94 测试含 API-03 集成 6 条、根 14 文件 115 测试、边界 88 文件 0 违规、strict 正反例通过）；`pnpm schema:check` 32/32 一致；`pnpm db:migrate` 幂等（已应用 3 迁移）；`packages/schema` 无改动；无密钥入库；验收全程未改源码/测试/规格。

开发方本地共执行 31 个守卫变异，31/31 被测试拦截。

## 关键决策

- **状态与计算**：`POST /plan` 必填完整 `state` 与 `params`（严格对象）；单事务写回完整状态并同步 `user_node_state`，再计算有效图（含环检测）→ 排期 → 资产快照 → `designPlan`；响应为经 `PlanSchema` 校验的 `Plan`。
- **锁定**：显式 `lockedTasks` 校验节点/任务 id 后原样交给引擎保留（含既有 `lectureStatus`/`audioStatus`）；省略时由当日 UTC `learning_events` 与 `state.progress` 减去 `state.done` 得到已开始节点，从最近计划和本次基础排期任务中派生并重新排期；`state.done` 节点不被锁定。
- **反馈**：`selfcheckFailed`/`misunderstood` 持久化到 `api.plan_feedback`；请求数组替换该类集合（`[]` 清空、省略保留），节点 id 必须属于图谱；ENGINE-10 每类每节点贡献 0.25 penalty；dry-run 中的反馈仅预览不落库。
- **资产快照**：`lectures.status` 映射为 `ready/degraded/pending`；`audio_assets` 存在映射 `ready`；未生成资产由 `designPlan` 按 `modes` 填充；锁定任务保留已有状态。
- **计划历史**：`public.plans` 记录 `params`、完整 `Plan` payload 与固定 `engine_version='@examgraph/engine@0.1.0'`，`created_at` 使用 `clock_timestamp()`；每 `(user_id, course_id)` 按 `created_at desc, id desc` 仅保留最近 20 份，不影响其他课程/用户。
- **dry-run 无副作用**：支持 `edit` 叠加与可选 `state/params/lockedTasks/feedback/today`；未传 `state` 时读取服务端已存状态（否则默认状态），未传 `params` 时由 `state.params` 与 `target` 推导默认参数（60→`pPost=0.7,margin=5`；80→`0.85,0`；90→`0.92,0`）；返回 `{...Plan, dryRun:true}`，不写 plans/state/user_node_state/diagram_judgments/plan_feedback/jobs/job_events。
- **非阻塞观察**：无（QA 报告未列阻塞或非阻塞问题）。

## 遗留问题

无阻塞项。API-03 的对外口径已记入 handoff §十一；公开 16 表与 schema 包保持原契约。

## 下一步

本轮四项交付（`AGENT-06`、`AGENT-07`、`API-01`、`API-03`）均已独立验收 PASS 并归档。后续候选按 `pnpm workflow:context` 为 `WEB-02`、`WEB-04`、`AGENT-08`、`API-04`（依赖已完成，尚待负责人确认范围）。
