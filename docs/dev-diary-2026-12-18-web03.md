# 开发日报 · WEB-03 · 2026-12-18

## 完成

- 交付 `apps/web/src/views/ImportProgress.vue`（路由 `/c/:id/import/:jobId`，删除占位 `ImportView.vue`）与纯函数 reducer `apps/web/src/lib/import-progress.ts`：S1–S12 阶段时间轴与当前阶段高亮、`node_added` 按 ID 去重渐进预览、`asset_ready`/`asset_failed` 资产点亮、`warning` 去重、Token/字符用量与预算百分比、失败态重试按钮、`done` 后对齐最终图谱。
- 按 D7 裁决复用 API-01 契约：刷新或清空页面内存时不带 `Last-Event-ID` 从 seq 0 全量重放；页内断线重连由 `subscribeJobEvents` 自动携带游标续跑；收到 `done` 调用 `GET /api/v1/courses/:id/graph` 将预览替换为最终 S5 去重图谱；Token 取最新 checkpoint `usage.prompt+completion` 并以 `done.cost.tokens` 为准，字符取 `done.cost.chars`（可选 `usage.chars`）；预算百分比按默认月额度 `5_000_000` Token / `200_000` 字符计算；失败重试从 seq 0 重新订阅并清错；未使用 IndexedDB 充当重放源。
- 扩展 `apps/web/src/api/client.ts` 及测试（`getGraph`/`getQuiz`/`grade`）与 `apps/web/src/testing/fake-api.ts`；更新路由与 e2e mock 服务，新增 `apps/web/src/lib/import-progress.test.ts`、`apps/web/src/views/ImportProgress.test.ts` 及 `apps/web/e2e/web03-web05.spec.ts`（覆盖 WEB-03 AC1–AC3）。

## 独立验收

- 报告：[qa_reports/WEB-03-round1.md](../qa_reports/WEB-03-round1.md)，round 1 总判定 **PASS**，AC1–AC3 全 PASS。
- **AC1**：真实 Fastify API + Postgres + Vite + Playwright 中，含 `n1`/`n1_dup` 近重复节点的 job 事件流预览 `[n1]` → `[n1,n1_dup,n2]`，同 ID 更新不增数量；`done` 后按真实 `GET /courses/:id/graph` 对齐为 `[n1,n2,n3,n_extra]`（去除 `n1_dup`），清内存刷新重放一致。
- **AC2**：保留页面时主动断开 SSE，断线期间 seq4/5 经 `Last-Event-ID: 3` 自动重连恢复阶段 S5、节点 `[n1,n2]`、游标 5 且无重复；关闭页面清内存后写入 seq7/8，新页面从 seq 0 重放恢复阶段 S6、节点 `[n1,n2,n3]`、游标 8。
- **AC3**：checkpoint #2 显示 Token 206000 / 4.12%；断线重连后 checkpoint #3 显示 340000 / 12000（6.80% / 6.00%），不重复累加；done 后 412000 / 88000（8.24% / 44.00%），刷新重放数值不变。真实全管线 S12 结算按 D7/QA-01 范围未纳入。
- **附加检查**：同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（web 84 测试、api 99 测试、根 115 测试、边界 88 文件 0 违规），`pnpm schema:check` 32/32 一致，Playwright e2e 9 passed，公开契约/无密钥/ADR-3 全 PASS；开发方 20 个守卫变异全部被拦截。

## 关键决策

- **D7（WEB-03 部分）**：按负责人 2026-12-18 裁决落地，不新增服务端接口；刷新默认全量重放、页内重连增量续跑，`done` 后对齐最终图谱，用量以 checkpoint/done 事件为准，预算百分比使用与 API-01 默认月额度一致的常量；后续额度接口接入时替换常量。
- **预览与最终图谱对齐**：预览阶段先按 `node_added` 的节点 ID 去重累积，`done` 后以最终 `CourseGraph` 节点集合覆盖，保证近重复节点不残留。
- **失败态**：阶段 `failed` 或 SSE 关闭/重试耗尽时展示失败面板与重试，重试从 seq 0 重新订阅并清空旧状态。
- **兼容性**：保留 WEB-01 的 `route-view`、`route-params`、`sse-status`、`sse-log` 等 DOM 约定，未破坏既有 e2e。

## 遗留问题

- 真实全管线 S12 用量结算、月度额度接口归 QA-01/后续管线批次；当前预算百分比常量与 API-01 默认值一致。
- 共享文件 `apps/web/src/lib/quiz.ts` 与 `Quiz.vue` 属同批 WEB-05；本提交包含共享 API 客户端扩展。

## 下一步

本轮 `WEB-03`、`WEB-05` 已归档，进度 44/69。`pnpm workflow:context` 后续候选为 `GATE-01`（T7，待核 D11）、`AGENT-08`（T8，待核 D8/D10）、`WEB-06`（T8）、`API-04`（T11，待核 D6），待负责人确认范围。
