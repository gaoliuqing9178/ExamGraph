# 验收报告 · WEB-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-04 |
| feature_title | 考前设置页：目标分三档、考试日期、每日分钟数、可选粘贴范围文本 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-13 / T7** |
| 报告生成时间 | 2026-12-18 15:23 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `6e53a588d4b107107d6e46757aabbac05dad5a39` + 派工单列出的未提交候选工作区变更；`git status --porcelain` 共 36 行（23 修改、2 删除、11 未跟踪），验收前后一致，验收方未修改任何候选文件 |
| 验收方 | 独立验收子代理（QA-WEB02-WEB04） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实浏览器在真实 API 课程设置页输入 20 与 29 分钟均显示「每日预算不得少于 30 分钟（FR-07）」且保存按钮禁用、无 state 写请求；输入 30 分钟错误消失且按钮启用，边界符合 ≥30（§六 AC1）。 |
| AC2 | PASS | 依次切换 60/80/90 三档，渲染的 p′ 与 margin 原文分别为 (0.70,5)、(0.85,0)、(0.92,0)，`target-pair` 文本分别为 `(0.70,5)`、`(0.85,0)`、`(0.92,0)`（§六 AC2）。 |
| AC3 | PASS | 选择 90、考试日期 2026-12-23、范围文本、预算 2026-12-22/45 分钟后保存：`POST /api/v1/courses/:id/state` 体携带 `examDate`/`scopeText` 等全部字段，真实 DB `api.user_study_state` 行已持久化；`page.reload()` 后目标分、p′/margin、考试日期、范围文本、预算日期与分钟数全部保持（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED。

- AC1：真实浏览器输入 20：`budget-error` 可见文本「每日预算不得少于 30 分钟（FR-07）」，`save-settings` disabled=true；输入 29 同样拒绝；输入 30 时错误消失、disabled=false；期间对 `/state` 的 POST 数为 0（§六 AC1 原文输出）。候选定向单测另测 20/30/29（§七）。
- AC2：三档实测输出 `60 -> p′ 0.70 / margin 5 / (0.70,5)`、`80 -> 0.85 / 0 / (0.85,0)`、`90 -> 0.92 / 0 / (0.92,0)`，与 `examgraph.md` §4.1 及 AC 要求一致（§六 AC2）。
- AC3：保存请求原文 `{"target":90,"dailyBudget":[{"date":"2026-12-22","minutes":45}],"examDate":"2026-12-23","scopeText":"第 1–4 章；重点 CIDR 子网划分"}`，DB `api.user_study_state.state` 读回含同值；刷新页面后 `target-90` checked、`p-post=0.92`、`margin=0`、`exam-date=2026-12-23`、`scope-text=第 1–4 章；重点 CIDR 子网划分`、`budget-date=2026-12-22`、`budget-minutes=45`，`pageErrors=[]`（§六 AC3）。`examDate`/`scopeText` 为 `UserStudyState` 新增可选字段，D4 增量写入/读回按 `docs/handoff.md` 2026-12-18 裁决实现。

## 四、复现步骤

> 环境：Windows 11 + Git Bash、Node v22.20.0、pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 映射主机 `15432`；迁移已应用。独立验收脚本位于验收机临时目录（非仓库文件），未向候选工作区新增/修改任何文件。以下命令逐字可复制执行。

```bash
cd H:/ExamGraph

# 0) 环境核对与依赖（Postgres 15432）
docker port examgraph-postgres
pnpm install

# 1) 批次附加检查：全量 verify（开启 Postgres 集成门控）与 Zod 导出（完整原文归档于 qa_reports/WEB-02-round1.md §七）
EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify
pnpm schema:export
pnpm schema:check

# 2) 候选 Playwright e2e（含 WEB-04 AC1–AC3；完整输出归档于 qa_reports/WEB-02-round1.md §七）
pnpm --filter @examgraph/web exec playwright test e2e/web02-web04.spec.ts

# 3) 独立真实栈验收：真实 Fastify API(4280)+真实 Postgres(15432) + Vite(4273 代理 4280)
pnpm --filter @examgraph/schema build   # 本地被忽略的 dist 缓存旧，需含 ExamDateSchema 导出

# 终端 A（Git Bash）：
cd /tmp && env -u S3_ENDPOINT -u S3_ACCESS_KEY_ID -u S3_SECRET_ACCESS_KEY -u S3_BUCKET -u MINIO_BUCKET \
  DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph \
  PORT=4280 HOST=127.0.0.1 LOG_LEVEL=warn \
  H:/ExamGraph/node_modules/.bin/tsx H:/ExamGraph/apps/api/src/server.ts

# 终端 B（Git Bash）：
cd H:/ExamGraph/apps/web && VITE_API_PROXY=http://127.0.0.1:4280 \
  ./node_modules/.bin/vite --host 127.0.0.1 --port 4273 --strictPort

# 终端 C：独立真实浏览器脚本（创建真实课程后进入 /c/:id/setup，覆盖 WEB-04 AC1–AC3）
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"

# 4) 候选定向单测（补充核对，不替代独立执行）
pnpm --filter @examgraph/web exec vitest run src/views/Setup.test.ts
pnpm --filter @examgraph/api exec vitest run src/state.test.ts

# 5) 清理本次 QA 数据
docker exec examgraph-postgres psql -U examgraph -d examgraph -c "delete from public.users where id like 'qa_web02_r1_%';"
rm -rf /tmp/.tmp/api-objects
```

**独立脚本关键实现（完整文件已在上述临时路径落盘）**
- `qa-web0204-real.cjs`：用新建课程 `c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2` 进入 `/c/:id/setup`；在真实浏览器中依次填 20/29/30、切换 60/80/90 并读取 `p-post`/`margin`/`target-pair` 文本；填 90/2026-12-23/范围文本/2026-12-22/45 后点击保存，监听 `POST /api/v1/courses/:id/state` 请求体，用 `pg.Client` 直连 `localhost:15432` 读取 `api.user_study_state`，随后 `page.reload()` 校验表单保持。
- 脚本位置：`C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs`；完整日志：`/tmp/qa-web-real-browser.log`；全量检查日志：`/tmp/qa-web-verify.log`、`/tmp/qa-web-schemacheck.log`、`/tmp/qa-web-e2e.log`。

**复现稳定性**：每次必现。首次运行独立脚本时，验收脚本自身对 `target-pair` 的 `textContent` 未做空白规范化导致 AC2 误报（浏览器模板输出为 ` (0.70,5) ` 等，规范化后为 `(0.70,5)`）；仅修正验收临时脚本的 trim 后复跑，全部检查 PASS；未修改候选仓库任何文件或断言（候选 e2e 使用 `toHaveText` 规范化断言，同样通过）。脚本每次使用唯一随机 subject/course 并在收尾清理；清理后 `qa_web02_r1_%` 用户 0 行。

**最小复现数据**：
- 真实课程由脚本内先通过 `/new` 上传 `data/fixtures/pptx/computer-networks/01-overview.pptx`、`data/fixtures/pptx/empty-slide.pptx`、`data/fixtures/pptx/linear-algebra/notes.pdf` 创建（同为 WEB-02 AC1 流程）。
- 设置输入：目标分 60/80/90；每日分钟 20、29、30、45；考试日期 `2026-12-23`；范围文本 `第 1–4 章；重点 CIDR 子网划分`；预算日期 `2026-12-22`。
- 环境变量：`EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph`、`EXAMGRAPH_PG_TEST=1`。

## 五、解决方案

不适用：本轮 WEB-04 AC1–AC3 与批次附加检查全部 PASS，无 FAIL/BLOCKED 修复项。

**验收复跑清单**（后续改动 `apps/web/src/views/Setup.vue`、`apps/web/src/api/client.ts`、`apps/api/src/routes/courses.ts`、`apps/api/src/state.ts` 或 `packages/schema/src/user.ts` 后需重跑）
- WEB-04 AC1、AC2、AC3；
- `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:export && pnpm schema:check`；
- Playwright `e2e/web02-web04.spec.ts`、独立真实栈脚本及 `apps/api/src/state.test.ts`。

## 六、证据附录

> 以下命令均为本轮验收方亲自执行；输出为终端原文，未改写。完整日志路径见 §四。

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出**（该次运行中与 AC1 对应的原始行）

```text
CHECK web04_ac1_budget_below_30_rejected: PASS :: {"err20":"每日预算不得少于 30 分钟（FR-07）","err29":"每日预算不得少于 30 分钟（FR-07）","err30Visible":false,"disabled20":true,"disabled29":true,"disabled30":false,"statePosts":0}
```

**判定**：PASS（20 与 29 分钟错误提示含「30 分钟」且保存按钮禁用、无写请求；30 分钟错误消失且按钮启用）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出**（该次运行中与 AC2 对应的原始行）

```text
CHECK web04_ac2_target_presets: PASS :: {"60":{"pPost":"0.70","margin":"5","pair":"(0.70,5)"},"80":{"pPost":"0.85","margin":"0","pair":"(0.85,0)"},"90":{"pPost":"0.92","margin":"0","pair":"(0.92,0)"}}
```

**判定**：PASS（60/80/90 三档分别显示 `(0.70,5)`、`(0.85,0)`、`(0.92,0)`，`p-post` 与 `margin` 节点文本一致）

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node "C:/Users/lx8nb/AppData/Local/Temp/qa-web0204-real.cjs"
```

**真实输出**（该次运行中与 AC3 对应的原始行）

```text
CHECK web04_ac3_saved_and_reloaded: PASS :: {"savedText":"设置已保存","statePosts":[{"url":"http://127.0.0.1:4273/api/v1/courses/c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2/state","body":"{\"target\":90,\"dailyBudget\":[{\"date\":\"2026-12-22\",\"minutes\":45}],\"examDate\":\"2026-12-23\",\"scopeText\":\"第 1–4 章；重点 CIDR 子网划分\"}"}],"afterReload":{"target90Checked":true,"pPost":"0.92","margin":"0","examDate":"2026-12-23","scopeText":"第 1–4 章；重点 CIDR 子网划分","budgetDate":"2026-12-22","budgetMinutes":"45"},"dbState":{"done":[],"edits":{"edges":{},"nodes":{},"addedEdges":[],"forcedInclude":[],"diagramOverride":{}},"params":{},"target":90,"courseId":"c_d621e92b-da9f-4630-b3f5-e44bd5b68aa2","examDate":"2026-12-23","progress":{},"scopeText":"第 1–4 章；重点 CIDR 子网划分","nodeStates":{},"dailyBudget":[{"date":"2026-12-22","minutes":45}],"schemaVersion":2},"pageErrors":[]}
```

**判定**：PASS（保存请求携带全部设置并落库；刷新后目标分、p′/margin、考试日期、范围文本、预算日期与分钟数保持，页面无错误）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（共同基线 + Postgres 集成） | PASS（退出码 0） | 同批同基线全量检查原文归档于 `qa_reports/WEB-02-round1.md` §七「全量 verify 原文」：lint/typecheck/test/check:boundaries/check:strict/--negative 全过，apps/api 18 文件 99 测试通过（含 PG 门控） |
| Zod 导出与一致性 | PASS | 同基线 `pnpm schema:export`（32 份、导出后文件 SHA-256 不变）与 `pnpm schema:check`（32/32 一致、退出 0）原文见 `qa_reports/WEB-02-round1.md` §七「schema 导出与检查原文」；本 feature 依赖的 `UserStudyState.examDate/scopeText` 可选字段与 JSON Schema 一致 |
| 本 feature 公开契约 | PASS | `Setup.vue` 仅调用既有 `GET /api/v1/courses/:id/state` 与 `POST /api/v1/courses/:id/state`（API 路径见 `qa_reports/WEB-02-round1.md` §七 grep 原文）；`POST` 补丁体 `{target, dailyBudget, examDate, scopeText}` 被 `StatePatchSchema`（`examDate?: ExamDateSchema.nullable().optional()`、`scopeText?: ScopeTextSchema.nullable().optional()`）接受，刷新读回 DB `api.user_study_state.state` 结果见 §六 AC3；未改既有公开字段或 API 路径 |
| 无密钥入库 | PASS | 同批 37 个变更/新增路径扫描输出 `NO_SECRET_MATCHES_IN_CHANGED_FILES (37 paths)`；仅 `.env.example` 被跟踪；命令与输出见 `qa_reports/WEB-02-round1.md` §七「密钥扫描原文」 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries` 88 文件 0 违规，原文见 `qa_reports/WEB-02-round1.md` §七「全量 verify 原文」 |
| 候选测试补充核对（非替代独立证据） | PASS | 候选 e2e 3 passed（含 WEB-04 AC1–AC3 用例）见 `qa_reports/WEB-02-round1.md` §七；定向 `apps/api/src/state.test.ts` 5 passed，原文见下；逐 AC 独立行为证据见 §六 |

**定向 API state 单测原文（补充）**

```text
$ pnpm --filter @examgraph/api exec vitest run src/state.test.ts
 RUN  v5.1.2 H:/ExamGraph/apps/api


 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  15:17:25
   Duration  287ms (import 67%, transform 19%, tests 10%, worker 4%)
```

（候选 `Setup.test.ts` 等定向 Web 单测 3 文件 17 passed 的原文见 `qa_reports/WEB-02-round1.md` §七「定向 Web 单测原文」。）

## 八、规格疑问（可选）

无。WEB-04 的 AC1–AC3 与 `examgraph.md` §3.7、§4.1、§6.1、§7.1 及 `docs/handoff.md` 2026-12-18 负责人 D4 裁决（`examDate`/`scopeText` 可选字段复用 state 增量读写）一致；本轮未发现需修改规格或验收项的问题。

## 九、结论摘要（不超过 5 行）

WEB-04 round 1 总判定 **PASS**：AC1–AC3 全部 PASS，同基线全量检查与 32 份 JSON Schema 一致等附加检查全过（原文归档于 `qa_reports/WEB-02-round1.md` §七）。独立真实栈证据确认每日预算 <30 分钟被拒绝并禁用保存、三档目标分正确显示 `(0.70,5)`/`(0.85,0)`/`(0.92,0)`、保存后经真实 DB 持久化并刷新保持。未发现影响 WEB-02 或其他 feature 的缺陷；建议父 Agent 按模板 §4.1 归档并更新 INDEX 与 feature_list。
