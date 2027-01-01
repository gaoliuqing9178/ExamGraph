# 开发日报 · WEB-06 · 2026-12-21

## 完成

- 交付 `apps/web/src/views/Plan.vue`（路由 `/c/:id/plan`，替换并删除占位 `PlanView.vue`）、`apps/web/src/components/TaskCard.vue` 与纯函数库 `apps/web/src/lib/plan.ts`：按天任务流与同日学习会话派生（同一天连续 ≥3 个 core 且合计 ≥45 分钟合并，仍保留每项任务的节点入口）；顶部状态栏展示当前期望分 → 完成计划后预计分 / 目标分及预计分差距条；`feasible=false` 时显示告警条与「增加每日时长」「降低目标分」快捷入口；任务卡片含序号、类型标签、保底、标题、耗时、预期提分、稳健度、`modes[0]` 主推荐学习方式徽章、音频就绪灰点、图表与讲义就绪提示、主按钮「开始学习 →」（`/c/:id/learn/:nodeId`）与次要入口「查看原页证据」；标记完成后写入 `done` 并重算，显示「新增/顺延/移出」变动横幅与详情及 1 分钟自检提示（「开始自检」进入 `/c/:id/learn/:nodeId?selfcheck=1`，「先跳过」关闭）。
- 扩展 `apps/web/src/api/client.ts` 增加 `createPlan(courseId, { state, params })`（`POST /api/v1/courses/:id/plan`），扩展 `apps/web/src/testing/fake-api.ts` 与 `apps/web/e2e/mock-api-server.mjs` 的 `POST /plan`、状态合并语义；新增 `apps/web/src/lib/plan.test.ts`、`apps/web/src/components/TaskCard.test.ts`、`apps/web/src/views/Plan.test.ts`、`apps/web/e2e/web06.spec.ts`（AC1–AC4）。

## 独立验收

- 报告：[qa_reports/WEB-06-round1.md](../qa_reports/WEB-06-round1.md)，round 1 总判定 **PASS**，AC1–AC4 全 PASS。
- **AC1**：不可达场景告警条可见；点击「增加每日时长」写入 `dailyBudget 60→90`、点击「降低目标分」写入 `target 80→60, pPost=0.7, margin=5`，均真实持久化并重算，告警消失；操作截图落盘。
- **AC2**：真实浏览器逐卡读取 `data-mode` 与徽章 `data-mode`/文案，对照 `plan.tasks[].modes[0]`，4/4 一致、不一致数 `0`。
- **AC3**：真实 Fastify + Postgres + Vite 下点击完成，真实 `POST /state` 写入 `done`、`POST /plan` 重算；DOM 128 ms（横幅 125 ms）内更新，旧/新任务 ID 与耗时、锁定项 n2 与横幅 `新增 0 项、顺延 0 项、移出 1 项` 与独立 diff 一致；完成提示可跳过。
- **AC4**：`audioStatus=pending/none` 卡片显示灰点与「音频未就绪」，主按钮可用并进入 `/c/:id/learn/:nodeId`，路由参数 `nodeId` 对应。
- **附加检查**：同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（web 103 测试、api 99 测试、agent 129 测试、根 115 测试；边界 88 文件 0 违规、strict 正反例通过），`pnpm schema:check` 32/32 一致，公开契约/密钥/ADR-3 全 PASS，Playwright e2e 15 passed；开发方 6 个守卫变异全部被拦截。

## 关键决策

- **参数推导**：页面加载与每次重算按 API-03 `paramsFromState` 口径从 `UserStudyState` 推导 `PlanParams`（目标分 60/80/90 对应 `pPost` 0.70/0.85/0.92 与 `margin` 5/0/0），调用 `POST /plan` 持久化并读取返回的 Plan。
- **不可达快捷入口**：不新增接口；「增加每日时长」对每条 `dailyBudget` +30 分钟（空预算补今天 30 分钟），「降低目标分」90→80→60 并同步 `pPost/margin`，均先 `POST state` 再 `POST /plan`，页面显示参数变化。
- **变动横幅**：`changes` 字段当前 API 不产出，前端按旧/新 `Plan.tasks` 自行计算新增、顺延（`day`、`minutes` 或 `kind` 变化）与移出，并列出 task id、天数与耗时；锁定标识依据 `state.progress`（排除 `done`）并始终展示 API 返回的锁定任务。
- **学习会话**：按 §4.5 将同日连续 ≥3 个 `core` 且合计 ≥45 分钟的任务合并为展示会话，不改 `Plan` schema，每个任务卡片仍保留独立节点入口。
- **自检入口**：完成后展示轻量提示，路由到学习页 `?selfcheck=1` 供 WEB-07/09 承接；不新增 quiz 路由参数或接口。

## 遗留问题

- 学习页对 `?selfcheck=1` 的实际承接与不判分开放自检由 WEB-07/WEB-09 实现；本批只完成提示、路由与跳过。
- 真实 `learning_events` 触发的隐式锁定任务在 Plan 数据中原样保留，但页面无法从现有 API 读取事件来源，锁定徽章仅按 `state.progress` 标识；如需精确标识待后续 API 暴露。
- 若后续 API 在 Plan 响应中补充 `changes`，前端可切换为该字段并保留当前 diff 逻辑作降级。

## 下一步

本轮 `WEB-06`、`AGENT-08` 已归档，进度 46/69。`pnpm workflow:context` 后续候选为 `GATE-01`（T7，待核 D11；真实端到端仍受 API-02 管线接线缺失限制）、`API-02`（T8，待核 D7/D10）、`WEB-10`（T9）、`MEDIA-02`（T10 L1）、`AGENT-09`（T10 L1，待核 D9）、`WEB-14`（T11）、`API-04`（T11 P1/L1，待核 D6），待负责人确认范围。
