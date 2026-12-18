# 开发日报 · WEB-04 · 2026-12-18

## 完成

- 交付 `apps/web/src/views/Setup.vue` 与路由替换（删除占位 `SetupView.vue`，保留 `route-view`/`route-params` 兼容 WEB-01）：目标分 60/80/90 单选并联动展示 p′ 与 margin；考试日期、范围文本框（含示例）；每日预算按日期填写，`< 30` 分钟校验错误且禁用保存；保存经 API-01 `GET/POST /api/v1/courses/:id/state` 读写，刷新后保持。
- 落实 D4 裁决：`packages/schema/src/user.ts` 增加可选 `examDate`（`YYYY-MM-DD` 真实日历日期）与 `scopeText`，同步 `packages/schema/src/index.ts` 导出与 `packages/schema/schemas/UserStudyState.json`；更新 `examgraph.md` §3.7。
- 更新 `apps/api/src/routes/courses.ts` 并将 state 补丁/合并抽到 `apps/api/src/state.ts`：`examDate`/`scopeText` 省略保留旧值、传 `null` 清除；非法日期 400 `INVALID_PAYLOAD`；补充 `apps/api/src/state.test.ts` 与 API-01 集成测试覆盖；API/队列集成测试支持 `EXAMGRAPH_TEST_DATABASE_URL` 覆盖连接串。
- 新增测试：`apps/web/src/views/Setup.test.ts`、`apps/api/src/state.test.ts`、schema 正反例与 API-01 状态集成断言；扩展 e2e `apps/web/e2e/web02-web04.spec.ts` 覆盖 WEB-04 AC1–AC3。

## 独立验收

- 报告：[qa_reports/WEB-04-round1.md](../qa_reports/WEB-04-round1.md)，round 1 总判定 **PASS**，AC1–AC3 全 PASS。
- **AC1**：真实浏览器输入 20 与 29 分钟均显示「每日预算不得少于 30 分钟（FR-07）」且保存按钮禁用、`/state` 写请求 0；输入 30 分钟错误消失且按钮启用。
- **AC2**：切换 60/80/90 三档，分别显示 `(0.70,5)`、`(0.85,0)`、`(0.92,0)`。
- **AC3**：保存请求体 `{"target":90,"dailyBudget":[{"date":"2026-12-22","minutes":45}],"examDate":"2026-12-23","scopeText":"第 1–4 章；重点 CIDR 子网划分"}`，真实 Postgres `api.user_study_state` 行已持久化；`page.reload()` 后目标分 90、p′ 0.92、margin 0、考试日期、范围文本、预算日期与 45 分钟全部保持，`pageErrors=[]`。
- **附加检查**：同批同基线全量检查、32 份 JSON Schema 一致、公开契约/密钥/ADR-3 检查原文引用 `qa_reports/WEB-02-round1.md` §七；定向 `apps/api/src/state.test.ts` 5 passed 原文见本报告 §七；开发方在候选基线全量 `pnpm verify`（含 PG 集成）退出 0，Playwright e2e 6 passed。

## 关键决策

- **D4（WEB-04 部分）**：按负责人 2026-12-18 裁决，`UserStudyState` 新增可选 `examDate`/`scopeText`，复用 API-01 state 增量读写；补丁 `null` 表示清除，省略保留；`examDate` 拒绝非 `YYYY-MM-DD` 与非真实日历日期；未改动既有字段。
- **金额/预算口径**：每日预算仅保存已填分钟数的日期行，空白行忽略；非整数、缺日期、重复日期与 `< 30` 均校验拦截并给出中文提示；保存时按日期升序写入。
- **目标分预设**：60→`p′ 0.70 / margin 5`，80→`0.85 / 0`，90→`0.92 / 0`，与 §4.1 一致；同时写入 `state.target`。
- **恢复读取**：页面挂载调用 `GET /state` 回填；保存后以服务端返回的完整状态回填表单，保证刷新/跨设备一致。
- **测试连接串**：API/队列集成测试可用 `EXAMGRAPH_TEST_DATABASE_URL` 覆盖 `.env.example`（避免修改全局 `DATABASE_URL` 影响既有单测前提）；Postgres 本机可映射 15432 避开 Windows 排除端口范围。

## 遗留问题

- 无阻塞项。D4 其余部分（五视图持久化、反馈事件、范围更新触发等）仍按 `docs/handoff.md` §十一待裁决表留待对应 WEB/API 批次。

## 下一步

本轮 `WEB-02`、`WEB-04` 均已归档。`pnpm workflow:context` 后续候选为 `WEB-03`（T7，待核 D7）、`WEB-05`（T7）、`AGENT-08`（T8，待核 D8/D10）、`API-04`（T11，待核 D6），待负责人确认范围。
