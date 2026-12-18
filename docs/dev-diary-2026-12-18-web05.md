# 开发日报 · WEB-05 · 2026-12-18

## 完成

- 交付 `apps/web/src/views/Quiz.vue`（路由 `/c/:id/quiz`，删除占位 `QuizView.vue`）与 `apps/web/src/lib/quiz.ts`：按章分组一次一屏展示微测题，进度条与剩余题数、运行计时器；题量支持单选、判断、数值填空；提交时经 `POST /api/v1/grade` 逐题发送 `{itemId, answer}` 由服务端判分并展示正确性与解析；完成后聚合各节点结果、硬先修边，调用 `@examgraph/engine` 的 `initializeFromQuiz` 生成掌握度并经 `POST /api/v1/courses/:id/state` 写入。
- 跳过路径：可展开手动初始化面板，按章选择红/黄/绿并一键设色，写入 `p=0.15/0.55/0.90`、`source='manual'`；空题课程自动打开手动初始化。
- 客户端 `getQuiz(courseId, { usage: 'diagnostic' })` 接收答前投影（不含 `answerKey`/`explanation`/`numericTolerance`）；`apps/web/package.json` 与 Vite 别名接入仓内既有 `@examgraph/engine` 工作区包（无新增外部依赖）。
- 新增 `apps/web/src/lib/quiz.test.ts`、`apps/web/src/views/Quiz.test.ts` 及 `apps/web/e2e/web03-web05.spec.ts` 的 WEB-05 AC1–AC3 用例；扩展 `apps/web/e2e/mock-api-server.mjs` 的 graph/quiz/grade 端点。

## 独立验收

- 报告：[qa_reports/WEB-05-round1.md](../qa_reports/WEB-05-round1.md)、[qa_reports/WEB-05-round2.md](../qa_reports/WEB-05-round2.md)，负责人特批归档。
- **round 1**：总判定 **FAIL**——AC1 因缺少 `feature_list.json` 要求的「代表性真人试做时间的人工计时记录」FAIL（三章 3/3/3 题、一次一屏、进度/剩余/计时、9 次 `/grade`、ENGINE-08 写库均通过）；AC2、AC3 与附加检查 PASS。
- **round 2**：总判定 **FAIL**——AC1 机器部分仍通过；人工记录 `data/reports/web05-human-trial-2026-12-18.md` 当时各章耗时 `43s+1m1s+1m1s=2m45s` 与总耗时/UI `3m45s` 相差 60 秒，记录自相矛盾；AC2、AC3 与附加检查仍 PASS。
- **负责人裁决**：声明人 GLQ 将各章耗时更正为 `ch1=1m23s, ch2=1m10s, ch3=1m12s`（合计 3m45s，与总耗时 `3m45s`、UI 读数 `3:45` 一致）并人工核验记录；负责人 2026-12-18 授权 WEB-05 AC1 直接判 PASS 并归档，保留 round 1/2 FAIL 报告与历史判定（详见 `qa_reports/INDEX.md`）。
- **AC2**：跳过微测手动选 ch1 红/ch2 黄/ch3 绿，无 `/grade` 调用；真实 Postgres `public.user_node_state` 与 `api.user_study_state` 为 `n1/n2/n3/n4 = 0.15/0.55/0.90/0.90`、`source='manual'`（硬先修边 n2→n3 对 manual 不封顶）。
- **AC3**：首次加载、`GET /quiz?usage=diagnostic`、真实 SSE、客户端源码/预置检索均无 `answerKey`/`explanation`/`numericTolerance` 或 `EXPL_` sentinel；q3 显式容差 0.5 与 q5 默认容差（key=-200→2）经 `/grade` 边界判分正确，响应仅 `correct`/`explanation`，判分后 UI 显示正确性与解析。
- **附加检查**：同基线 `pnpm verify`（含 PG 集成）退出 0、`pnpm schema:check` 32/32 一致、边界 88 文件 0 违规、Playwright e2e 9 passed、公开契约/无密钥 PASS；开发方 20 个守卫变异全部被拦截。

## 关键决策

- **答前投影**：只调用现有 `GET /api/v1/courses/:id/quiz?usage=diagnostic`，客户端类型仅声明答前字段，判分只走 `POST /api/v1/grade`。
- **初始化 p**：提交完成后按章聚合正确率，结合图谱硬边调用 ENGINE-08 `initializeFromQuiz` 生成节点 p（无结果的节点走默认值）；手动路径直接构造 `source='manual'` 节点状态，不经过引擎封顶。
- **计时器**：仅记录运行中已用时并展示于页面/完成摘要，作为人工试做计时辅助；人工计时凭据由非开发声明人单独存档于 `data/reports/web05-human-trial-2026-12-18.md`。
- **工作区依赖**：使用仓内 `@examgraph/engine` 工作区包并配置 Vite 别名，未引入外部运行时依赖。

## 遗留问题

- 现有预置课程 quiz diagnostic 题量为 `{7,3}` 与 `{4}`，不满足「每章 2–3 题」；该约束由 S9/AGENT-08 出题生产或 WEB-05 展示筛选哪一侧保证待后续明确。
- 未来 S9 若在 `checkpoint.payload` 写入完整 `QuizItem`，需生产方投影去除 `answerKey`/`explanation`/`numericTolerance` 并在该批次复验 WEB-05 AC3。
- 客户端从 `@examgraph/engine` 桶入口导入会加载公开判分/默认容差公式（无具体题目答案/容差数值）；如需收敛代码体积可后续评估子路径导出（涉及包导出需负责人裁决）。
- 人工计时记录中环境未注明本地 e2e mock API（4274 内存 state）；负责人已人工核验并特批归档。

## 下一步

本轮 `WEB-03`、`WEB-05` 已归档，进度 44/69。`pnpm workflow:context` 后续候选为 `GATE-01`（T7，待核 D11）、`AGENT-08`（T8，待核 D8/D10）、`WEB-06`（T8）、`API-04`（T11，待核 D6），待负责人确认范围。
