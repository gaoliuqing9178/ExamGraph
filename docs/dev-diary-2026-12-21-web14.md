# 开发日报 · WEB-14 · 2026-12-21

## 完成

- 交付 `apps/web/src/views/TierList.vue`（路由 `/c/:id/list`，替换并删除占位 `ListView.vue`）、纯函数 `apps/web/src/lib/tiers.ts` 及测试：三个 Tab「主线（含保底）」「最后冲刺」「建议暂缓」与条目排序展示；每条显示依据（信号占比/前置项或摘要）、置信度与风险提示；主线展示保底徽章；暂缓项按 `Plan.defer` 显示三种原因标签（提分性价比低/先修链较长/依据信号不足）。
- 扩展 `apps/web/src/api/client.ts` 增加 `dryRunPlan`（`POST /courses/:id/plan/dry-run`）与对应契约测试，扩展 fake API 与 mock API 的 dry-run 及三档模拟数据；一键纳入先调 dry-run，模态框展示耗时增量、新增任务合计、被挤出任务及扣分、目标分差与预计分变化；确认后写 `edits.forcedInclude` 并重新 `POST /plan` 刷新，结果面板展示实际值供与预览比对；取消仅关闭模态框，不写状态也不重算。
- 新增 `apps/web/src/views/TierList.test.ts`、`apps/web/e2e/web14.spec.ts`，补充 mock API 三档与 forcedInclude 模拟排期。

## 独立验收

- 报告：[qa_reports/WEB-14-round1.md](../qa_reports/WEB-14-round1.md)，round 1 总判定 **PASS**，AC1–AC3 全 PASS。
- **AC1**：新种子与预置 `forcedInclude:['n1']` 两场景，dry-run 预览与确认实际均为 `+5 分钟 / 路由表（-5 分）/ 分差 10 分 / 分变化 0 分`；确认后持久化 `forcedInclude` 分别为 `['n3']` 与 `['n1','n3']`，结果面板数值与预览逐项一致。
- **AC2**：预置 `forcedInclude:['n1']`，打开预览后取消期间仅 1 次 `POST /plan/dry-run`、0 次 `/plan` 或 `/state` 写请求；取消前后 state 深比较一致、主档条目不变、无结果面板。
- **AC3**：3 条暂缓项分别带 `low_ratio`/`long_chain`/`low_signal` 与对应标签，依据/置信度/风险均非空，缺失数 0。
- **附加检查**：共同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（web 117 测试、api 99、agent 129、根 115；边界 88 文件 0 违规、strict 正反例通过），`pnpm schema:check` 32/32 一致，Playwright e2e 22 passed；开发方守卫变异 5 个全部被拦截。

## 关键决策

- **复用现有契约**：不新增 API 或 schema；页面加载走 `GET state` + `GET graph` 后 `POST plan`，dry-run 使用 API-03 既有 `{ edit: { forcedInclude }, state, params }`，确认写 state 再重算。
- **预览/实际共用计算**：`summarizeInclusion(before, after, nodeId)` 统一计算总耗时净增量、新增任务合计、被挤出任务及扣分、目标分差与预计分变化，预览模态框与结果面板读取同一组字段，避免两套口径漂移。
- **三档来源**：主线取 `Plan.tasks`（保留 task 顺序与保底标记），最后冲刺取 `Plan.sprint`，建议暂缓取 `Plan.defer`；暂缓原因严格映射 `DeferReason` 三枚举并在条目上以 `data-reason` 暴露，便于机器断言缺失数为 0。
- **取消零副作用**：取消仅清空本地待确认对象，不调用 `saveState`/`createPlan`；mock/真实接口的 dry-run 本身不写存储，确保取消后既有 `forcedInclude`、计划与队列不变。

## 遗留问题

- 条目排序当前沿用引擎返回顺序（主线任务顺序/冲刺与暂缓列表顺序），未额外增加交互式排序控件；若后续产品需要自定义排序需另行明确规格。
- 真实 API 的 `Plan` 仍不返回 `changes` 或冲刺项解释卡，最后冲刺项的依据展示为节点摘要/权重信号，置信度取节点权重置信度；如后续 API 补充解释字段可替换。
- 页面只轮询/重算一次，未实现后台自动刷新；与 WEB-06 一致，由用户操作或刷新触发。

## 下一步

本轮 `MEDIA-02`、`WEB-14`、`WEB-10` 已归档，进度 49/69。`pnpm workflow:context` 后续候选为 `GATE-01`、`API-02`、`WEB-11`、`MEDIA-03`、`AGENT-09`、`API-04`，待负责人确认范围。
