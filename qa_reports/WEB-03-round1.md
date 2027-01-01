# 验收报告 · WEB-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-03 |
| feature_title | 导入进度页：S1–S12 阶段进度、节点实时生长预览、Token/字符用量、失败重试与断线续跑 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-18 / T7** |
| 报告生成时间 | 2026-12-18 17:36 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `a1f4af84ab144300e08dcfe72cafd3629c9fb231` + 工作区待提交变更；`git status --porcelain` 候选工作区 19 行（8 修改、2 删除、9 未跟踪；与派工单所述候选范围一致，验收前后逐行一致）；验收方仅新增本报告与 `qa_reports/WEB-05-round1.md`，未修改任何候选源码/断言/规格 |
| 验收方 | QA-WEB03-WEB05-R1（独立验收子代理，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 Fastify API + Postgres + Vite + Playwright：含 `n1`/`n1_dup` 近重复节点的 job 事件流中，预览由 1→3 增长且同 ID 重复更新不增数量，`done` 后按最终 `CourseGraph` 对齐为 `[n1,n2,n3,n_extra]`（去除 `n1_dup`），清内存重放仍一致（§六 AC1）。 |
| AC2 | PASS | 保留页面的 SSE 断线（代理主动断开）期间写入 seq4/5，自动重连携带 `Last-Event-ID: 3` 恢复阶段 S5、节点 `[n1,n2]`、游标 5 且无重复；关闭页面清空内存后写入 seq7/8，新开页面从 seq 0 重放恢复阶段 S6、节点 `[n1,n2,n3]`、游标 8（§六 AC2）。 |
| AC3 | PASS | 固定用量：checkpoint #2 → 206000（4.12%）；断线重连后 checkpoint #3 → 340000/12000（6.80%/6.00%）；done → 412000/88000（8.24%/44.00%，`aria-valuenow` 8.24/44）；刷新重放数值不变；预算常量与 API-01 默认月额度一致（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`。本轮 WEB-03 全部 AC 与批次附加检查均通过。真实全管线 S12 结算按 AC3 复现要求与 D7 归 QA-01，不在本轮 WEB-03 判定范围；本轮使用真实 API 的 `job_events`/SSE 订阅与固定事件数据验证显示与重连。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED。

- AC1：真实浏览器中按事件逐批采样：seq2 后预览 `["n1"]`，seq3–6 后预览 `["n1","n1_dup","n2"]`（`n1` 标题由旧值更新为「CIDR 与子网划分」，重复 `n1` 不增加节点）；`done` 后调用真实 `GET /api/v1/courses/:id/graph`，UI 节点集合与响应 `graphIds=["n1","n2","n3","n_extra"]` 完全一致且不含 `n1_dup`，`graph-aligned` 文本为「已按最终图谱对齐（4 个节点）」；刷新清空内存后重放已收事件，节点与游标 7 保持一致（§六 AC1 原文输出）。
- AC2：保留页面时，验收代理主动断开 SSE（`dropped=1`），断线期间写入 seq4/5 后客户端自动重连（代理日志 `reconnectReq.lastEventId="3"`，页面日志「已重连（失败 1 次后恢复），Last-Event-ID=3」），预览变为 `[n1,n2]`、当前阶段 S5、游标 5 且无重复；随后重复 seq6 `n2` 不增加节点、游标 6。关闭页面（清空内存）后写入 seq7/8，重新打开页面首连无 `Last-Event-ID`（`initialReq.lastEventId=null`），从 seq 0 全量重放恢复阶段 S6、节点 `[n1,n2,n3]`、游标 8、12 个阶段项（§六 AC2）。
- AC3：checkpoint #2 `{stage:"S5",usage:{prompt:182000,completion:24000}}` 显示 Token `206000`、`4.12%`、bar `aria-valuenow=4.12`、字符 `0`/`0.00%`；断线期间 checkpoint #3 `{stage:"S8",usage:{prompt:300000,completion:40000,chars:12000}}`，重连（`Last-Event-ID=2`）后显示 `340000`/`6.80%`/`12000`/`6.00%`，未重复累加；done `{cost:{tokens:412000,chars:88000}}` 后显示 `412000`/`8.24%`、`88000`/`44.00%`、bar `8.24`/`44`、状态「已完成」、游标 4；刷新重放数值不变且游标 4。前端预算常量 `5_000_000` / `200_000`（`apps/web/src/lib/import-progress.ts:26-27`）与 API-01 默认月额度（`apps/api/src/config.ts:12-13`）一致（§六 AC3 与 §七）。
- 真实 API 契约：`GET /jobs/:jobId/events` 仅重放游标之后事件；客户端 `subscribeJobEvents` 首连不带游标、页内重连自动带 `Last-Event-ID`，刷新后默认从 0 全量重放；IndexedDB 未被用作重放源（未引入 IndexedDB）。`GET /courses/:id/graph` 与 `POST /courses/:id/state` 均为既有 API-01 路径。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 映射主机 `15432`；数据库迁移已应用；本机端口 4273/4274/4280/4281 可用。以下命令逐字可复制执行；独立脚本位于 `.tmp/workflow/qa-web03-web05/`（验收临时目录，未改动候选文件）。脚本会在自身进程内启动真实 Fastify API(4280) + Vite(4273) + QA SSE 代理(4281)，用真实 Postgres(15432) 写入合成课程/图谱/job_events，并用 Playwright Chromium 验收；结束后清理本次创建的 `qa_w03*` 用户与课程并停止子进程。

```bash
cd H:/ExamGraph

# 0) 环境核对
node -v
pnpm -v
docker port examgraph-postgres

# 1) 批次附加检查（完整原文归档见本报告 §七）
(EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-web03-web05/verify.log 2>&1; echo "EXIT=$?" > .tmp/workflow/qa-web03-web05/verify.exit)
cat .tmp/workflow/qa-web03-web05/verify.exit
pnpm schema:check > .tmp/workflow/qa-web03-web05/schema-check.log 2>&1; echo "EXIT=$?" | tee -a .tmp/workflow/qa-web03-web05/schema-check.log

# 2) 验收方独立真实栈脚本：覆盖 WEB-03 AC1–AC3 与 WEB-05 AC1–AC3（本报告只取 WEB-03 三条 CHECK 原文）
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"

# 3) 候选 Playwright e2e（补充核对，不替代上述独立执行；原文见 §七）
cd H:/ExamGraph/apps/web && pnpm exec playwright test > H:/ExamGraph/.tmp/workflow/qa-web03-web05/playwright-e2e.log 2>&1; echo "EXIT=$?" | tee -a H:/ExamGraph/.tmp/workflow/qa-web03-web05/playwright-e2e.log
```

**独立脚本关键实现（脚本路径：`H:/ExamGraph/.tmp/workflow/qa-web03-web05/qa-real.cjs`）**
- 通过真实 API `POST /api/v1/courses` 创建带随机 subject 的课程，向 Postgres `api.course_graphs` 写入期望的最终 `CourseGraph`（含 `n1/n2/n3/n_extra`，由 `GET /api/v1/courses/:id/graph` 校验），向 `public.jobs`/`public.job_events` 逐条写入 §7.2 事件（`stage`/`node_added`/`checkpoint`/`done`，含 `n1_dup` 近重复节点）。
- 浏览器通过 `addInitScript` 写入 localStorage settings 的 subject；QA 传输层将前端 `/api/*` fetch 直连 4281 代理（请求/响应契约不变，仅用于主动断开 SSE 重连）；代理记录每次 SSE 请求的 `Last-Event-ID`，`dropSse()` 终止连接以制造断线期间事件。
- AC1 采样 seq2、seq6、done 对齐、page.reload 重放后的 DOM 节点 ID/标题/游标，并与真实 `GET graph` 的 `graphIds` 对比。
- AC2 分两段：保留页面断线（drop→写 seq4/5→自动重连，校验 `Last-Event-ID: 3`、阶段/节点/游标与无重复）；关闭页面清空内存（写 seq7/8→新开页面全量重放，校验阶段/节点/游标）。
- AC3 分时点校验 Token/字符数、百分比、进度条 `aria-valuenow`；断线期间写入第二条 checkpoint 后验证重连不累加；done 后与刷新重放后再次比对。
- 运行结束清理 `public.users` 中本次 `qa_w*` subject；实测 `cleanup remaining users=0`，端口 4273/4274/4280/4281 无监听残留。

**复现稳定性**：每次必现。验收方连续多次运行脚本，WEB-03 AC1–AC3 断言均通过；最终一次运行全部 6 项 CHECK 为 PASS、退出码 0。

**最小复现数据**：
- 最终图谱节点：`n1`（ch1，CIDR 与子网划分）、`n2`（ch2，路由表）、`n3`（ch3，拥塞控制）、`n_extra`（ch3，节点四）；事件预览含 `n1`（旧标题→新标题，同一 ID 两次出现）、`n1_dup`（与 n1 标题相同近重复）、`n2`；S5 去重结果由最终图谱体现为不含 `n1_dup`。
- AC3 固定用量：checkpoint #2 `{prompt:182000,completion:24000}`；checkpoint #3 `{prompt:300000,completion:40000,chars:12000}`；done `{tokens:412000,chars:88000}`。
- 环境变量：`EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph`、`EXAMGRAPH_PG_TEST=1`（仅用于批次 verify）。

## 五、解决方案

不适用：本轮 WEB-03 AC1–AC3 与批次附加检查全部 PASS，无 FAIL/BLOCKED 修复项（验收方未修改任何候选文件）。

**验收复跑清单**（后续改动 `apps/web/src/views/ImportProgress.vue`、`apps/web/src/lib/import-progress.ts`、`apps/web/src/api/client.ts`、`apps/web/src/api/sse.ts`、`apps/web/src/router/index.ts` 后需重跑）
- WEB-03 AC1、AC2、AC3（`node .tmp/workflow/qa-web03-web05/qa-real.cjs`）；
- 全量 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:check`；
- Playwright `e2e/web03-web05.spec.ts`（及依赖的 `web01.spec.ts` SSE 用例）。

## 六、证据附录

> 以下命令均为验收方在本轮亲自执行；输出为终端原文（`qa-real.cjs` 的原始 CHECK 行），未改写。完整日志：`.tmp/workflow/qa-web03-web05/qa-real.log`（本轮 6 项 CHECK 全部 PASS，命令退出码 `EXIT=0`）。

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"
```

**真实输出**（该次运行中与 AC1 对应的原始行）

```text
CHECK web03_ac1_preview_growth_and_final_align: PASS :: {"courseId":"c_cae92db6-3421-421c-a4b9-114c8f956b18","jobId":"j_qa_w03a_mxssgdgz_ac1","afterSeq2":{"ids":["n1"],"title":"CIDR 旧标题n1","cursor":"2"},"afterSeq6":{"ids":["n1","n1_dup","n2"],"n1Title":"CIDR 与子网划分","cursor":"6","stageStates":["S1:completed","S2:completed","S3:running","S4:pending","S5:pending","S6:pending","S7:pending","S8:pending","S9:pending","S10:pending","S11:pending","S12:pending"]},"graphIds":["n1","n2","n3","n_extra"],"afterDone":{"ids":["n1","n2","n3","n_extra"],"alignedText":"已按最终图谱对齐（4 个节点）","cursor":"7","status":"已完成"},"afterReplay":{"ids":["n1","n2","n3","n_extra"],"alignedText":"已按最终图谱对齐（4 个节点）","cursor":"7","status":"已完成"},"pageErrors":[]}
```

**判定**：PASS（预览按 ID 去重并可增长；done 后 UI 节点集合与真实 `GET /courses/:id/graph` 的 `graphIds` 一致且去除近重复节点；刷新重放仍一致）

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"
```

**真实输出**（该次运行中与 AC2 对应的原始行）

```text
CHECK web03_ac2_reconnect_and_refresh_recovery: PASS :: {"courseId":"c_b4170fe1-602d-4801-8288-645950f536b0","jobId":"j_qa_w03b_mxssgdgz_ac2","dropped":1,"initialReq":{"at":1797586276095,"kind":"request","lastEventId":null,"url":"/api/v1/jobs/j_qa_w03b_mxssgdgz_ac2/events"},"reconnectReq":{"at":1797586277151,"kind":"request","lastEventId":"3","url":"/api/v1/jobs/j_qa_w03b_mxssgdgz_ac2/events"},"beforeDrop":{"ids":["n1"],"cursor":"3","currentStage":"S4","stageDetail":"当前阶段：S4 · 60%  · 先修依赖推理"},"afterInPageReconnect":{"ids":["n1","n2"],"cursor":"5","currentStage":"S5","logText":"连接已建立事件 stage #1：{\"stage\":\"S2\",\"status\":\"running\",\"message\":\"章节切分\",\"progress\":0.2}事件 node_added #2：{\"node\":{\"id\":\"n1\",\"title\":\"节点一\",\"chapterId\":\"ch1\"}}事件 stage #3：{\"stage\":\"S4\",\"status\":\"running\",\"message\":\"先修依赖推理\",\"progress\":0.6}连接中断，准备重连（已失败 1 次）已重连（失败 1 次后恢复），Last-Event-ID=3事件 node_added #4：{\"node\":{\"id\":\"n2\",\"title\":\"节点二\",\"chapterId\":\"ch2\"}}事件 stage #5：{\"stage\":\"S5\",\"status\":\"running\",\"message\":\"确定性校验\",\"progress\":0.75}"},"afterDuplicate":{"ids":["n1","n2"],"cursor":"6"},"afterClearedMemory":{"ids":["n1","n2","n3"],"cursor":"8","currentStage":"S6","stageItemCount":12,"pageErrors":[]},"pageErrors":[]}
```

**判定**：PASS（保留页面时断线期间事件经 `Last-Event-ID=3` 自动重连补回、阶段/节点/游标恢复且无重复；清空页面内存后新页面从 seq 0 重放恢复阶段 S6、节点 `[n1,n2,n3]` 与游标 8）

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/workflow/qa-web03-web05/qa-real.cjs 2>&1 | tee .tmp/workflow/qa-web03-web05/qa-real.log; echo "EXIT=${PIPESTATUS[0]}"
```

**真实输出**（该次运行中与 AC3 对应的原始行）

```text
CHECK web03_ac3_usage_checkpoint_done_reconnect: PASS :: {"courseId":"c_3710d597-9598-44ff-b17c-1f0c2d17eb0a","jobId":"j_qa_w03c_mxssgdgz_ac3","dropped":1,"reconnectReq":{"at":1797586278929,"kind":"request","lastEventId":"2","url":"/api/v1/jobs/j_qa_w03c_mxssgdgz_ac3/events"},"atCheckpoint1":{"tokens":"206000","tokenPercent":"4.12%","tokenBar":"4.12","chars":"0","charPercent":"0.00%","charBar":"0","cursor":"2"},"atCheckpoint2Reconnect":{"tokens":"340000","tokenPercent":"6.80%","tokenBar":"6.8","chars":"12000","charPercent":"6.00%","charBar":"6","cursor":"3","logText":"连接已建立事件 stage #1：{\"stage\":\"S5\",\"status\":\"running\",\"progress\":0.5}事件 checkpoint #2：{\"stage\":\"S5\",\"usage\":{\"prompt\":182000,\"completion\":24000},\"payload\":{\"ok\":true}}连接中断，准备重连（已失败 1 次）已重连（失败 1 次后恢复），Last-Event-ID=2事件 checkpoint #3：{\"stage\":\"S8\",\"usage\":{\"chars\":12000,\"prompt\":300000,\"completion\":40000},\"payload\":{\"ok\":true}}"},"atDone":{"tokens":"412000","tokenPercent":"8.24%","tokenBar":"8.24","chars":"88000","charPercent":"44.00%","charBar":"44","cursor":"4","status":"已完成"},"afterReplay":{"tokens":"412000","tokenPercent":"8.24%","chars":"88000","charPercent":"44.00%","cursor":"4"},"pageErrors":[]}
```

**判定**：PASS（checkpoint/done 各时点显示与事件数据一致；断线期间第二条 checkpoint 经 `Last-Event-ID=2` 重连恢复且不累加；刷新重放后数值不变）

**补充契约核对命令与真实输出**

```bash
cd H:/ExamGraph && grep -n "MONTHLY_TOKEN_QUOTA\|MONTHLY_CHAR_QUOTA" apps/web/src/lib/import-progress.ts; grep -n "DEFAULT_MONTHLY" apps/api/src/config.ts
```

```text
26:export const MONTHLY_TOKEN_QUOTA = 5_000_000;
27:export const MONTHLY_CHAR_QUOTA = 200_000;
12:export const DEFAULT_MONTHLY_TOKEN_QUOTA = 5_000_000;
13:export const DEFAULT_MONTHLY_TTS_CHAR_QUOTA = 200_000;
45:    monthlyTokens: envInt(env['MONTHLY_TOKEN_QUOTA'], DEFAULT_MONTHLY_TOKEN_QUOTA),
46:    monthlyChars: envInt(env['MONTHLY_TTS_CHAR_QUOTA'], DEFAULT_MONTHLY_TTS_CHAR_QUOTA),
```

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（含 PG 集成门控） | PASS | 退出码 0（`verify.exit` 内容 `EXIT=0`）；lint / typecheck / test / check:boundaries / check:strict 正向 / check:strict --negative 全部通过；完整原文见下方。 |
| `pnpm schema:check` | PASS | 退出码 0；全部 32 个 schema 一致；完整原文见下方。 |
| 候选 Playwright e2e（补充） | PASS | 9 passed (14.7s)，EXIT=0；完整原文见下方。 |
| 本 feature 的公开契约 | PASS | 对照获批范围：候选变更仅在 `apps/web/`、`apps/web/package.json`、`pnpm-lock.yaml`（无 `packages/schema`、`apps/api`、规格或导出变更）；路由 `/c/:id/import/:jobId` 符合 §6.1；API 客户端仅调用既有 API-01 契约 `GET /courses/:id/graph`、`GET /jobs/:jobId/events`（SSE）、`POST /courses/:id/state`、`GET/POST /courses/:id/quiz`、`POST /grade`；`@examgraph/engine` 为仓内既有 workspace 依赖（lockfile 仅新增 workspace link），未引入规格外依赖。 |
| 无密钥入库 | PASS | `secret-scan-diff` 与 `secret-scan-untracked` 输出均为 `NO_SECRET_MATCHES`；`.env.local` 由 `.gitignore:11` 忽略（原文见下）。 |
| ADR-3 包边界 | PASS | `pnpm verify` 中 `check-boundaries`：`packages/schema` 13 文件、`packages/engine` 32 文件、`packages/docparse` 43 文件，合计 88 文件 0 处违规。 |

**全量检查执行命令与退出码**

```bash
cd H:/ExamGraph && (EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/workflow/qa-web03-web05/verify.log 2>&1; echo "EXIT=$?" > .tmp/workflow/qa-web03-web05/verify.exit)
cat .tmp/workflow/qa-web03-web05/verify.exit
```

```text
EXIT=0
```

**`pnpm verify` 真实输出原文**（`.tmp/workflow/qa-web03-web05/verify.log`）

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/schema test:    Start at  17:24:35
packages/schema test:    Duration  415ms (import 66%, tests 17%, transform 15%, worker 2%)
packages/schema test: Done
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/media test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  17:24:35
packages/media test:    Duration  1.20s (import 70%, transform 17%, tests 7%, worker 5%)
packages/media test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  17:24:35
packages/db test:    Duration  1.72s (import 95%, transform 2%, worker 1%, tests 1%)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  17:24:35
packages/docparse test:    Duration  1.74s (import 48%, tests 35%, transform 12%, worker 5%)
packages/db test: Done
packages/docparse test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  17:24:35
packages/engine test:    Duration  47.38s (tests 93%, import 4%, transform 2%, worker 1%)
packages/engine test: Done
apps/web test$ vitest run
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/agent test:  Test Files  13 passed (13)
packages/agent test:       Tests  101 passed (101)
packages/agent test:    Start at  17:25:23
packages/agent test:    Duration  4.31s (import 56%, tests 28%, transform 14%, worker 1%)
packages/agent test: Done
apps/web test:  Test Files  14 passed (14)
apps/web test:       Tests  84 passed (84)
apps/web test:    Start at  17:25:24
apps/web test:    Duration  4.09s (environment 89%, import 7%, tests 3%, transform 1%)
apps/web test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  17:25:23
packages/eval test:    Duration  5.25s (tests 64%, import 28%, transform 7%, worker 1%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797585931708,"pid":72324,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797585931712,"pid":72324,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.0446999999999207,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  17:25:29
apps/api test:    Duration  9.45s (tests 65%, import 30%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  17:25:39
   Duration  8.49s (tests 83%, transform 11%, import 6%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-yvqayd/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-yvqayd/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-yvqayd/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-yvqayd/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**`pnpm schema:check` 执行命令与真实输出原文**

```bash
cd H:/ExamGraph && pnpm schema:check > .tmp/workflow/qa-web03-web05/schema-check.log 2>&1; echo "EXIT=$?" | tee -a .tmp/workflow/qa-web03-web05/schema-check.log
```

```text
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
  PASS  Chapter                一致
  PASS  KnowledgeNode          一致
  PASS  KnowledgeEdge          一致
  PASS  ExamQuestion           一致
  PASS  ScopeSignal            一致
  PASS  HomeworkItem           一致
  PASS  CourseGraph            一致
  PASS  LectureSection         一致
  PASS  Lecture                一致
  PASS  DiagramNode            一致
  PASS  DiagramEdge            一致
  PASS  DiagramSpec            一致
  PASS  AudioSegment           一致
  PASS  AudioAsset             一致
  PASS  VoiceProfile           一致
  PASS  EdgeEdit               一致
  PASS  UserEdits              一致
  PASS  UserStudyState         一致
  PASS  LearningEvent          一致
  PASS  PlanParams             一致
  PASS  ExplainCard            一致
  PASS  PlanTask               一致
  PASS  ConfusionFactors       一致
  PASS  PlanDesign             一致
  PASS  Plan                   一致
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 32 个 schema 一致
EXIT=0
```

**候选 Playwright e2e 执行命令与真实输出原文**（补充，不替代独立执行）

```bash
cd H:/ExamGraph/apps/web && pnpm exec playwright test > H:/ExamGraph/.tmp/workflow/qa-web03-web05/playwright-e2e.log 2>&1; echo "EXIT=$?" | tee -a H:/ExamGraph/.tmp/workflow/qa-web03-web05/playwright-e2e.log
```

```text
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"

Running 9 tests using 1 worker

  ✓  1 e2e\web01.spec.ts:23:1 › AC1：11 条路由均可达，参数化路由定位到指定资源 (1.3s)
  ✓  2 e2e\web01.spec.ts:46:1 › AC2：断网 5 秒恢复后 SSE 自动重连并补发事件 (6.2s)
  ✓  3 e2e\web01.spec.ts:61:1 › AC3：接口 500 统一 toast，无未捕获异常 (396ms)
  ✓  4 e2e\web02-web04.spec.ts:9:1 › WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课 (929ms)
  ✓  5 e2e\web02-web04.spec.ts:101:1 › WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传 (396ms)
  ✓  6 e2e\web02-web04.spec.ts:116:1 › WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在 (813ms)
  ✓  7 e2e\web03-web05.spec.ts:9:1 › WEB-03 AC1–AC3：阶段/节点去重/最终图谱对齐/用量/资产/游标，刷新后全量重放恢复 (652ms)
  ✓  8 e2e\web03-web05.spec.ts:51:1 › WEB-05 AC1/AC3：按章分组 3×3 题、一次一屏、进度/剩余题数、服务端判分后初始化掌握度 (1.1s)
  ✓  9 e2e\web03-web05.spec.ts:125:1 › WEB-05 AC2：跳过微测手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90 (523ms)

  9 passed (14.7s)
EXIT=0
```

**公开契约 / 无密钥 / 环境核对命令与真实输出原文**

```bash
cd H:/ExamGraph && git status --porcelain
cd H:/ExamGraph && git diff --name-only; git ls-files --others --exclude-standard
cd H:/ExamGraph && git diff -- apps/web pnpm-lock.yaml 2>/dev/null | grep -nEi "sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|(api[_-]?key|password|secret)\s*[:=]\s*['\"][A-Za-z0-9_./+=-]{12,}" || echo "NO_SECRET_MATCHES"
cd H:/ExamGraph && grep -rnEi "sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|(api[_-]?key|password|secret)\s*[:=]\s*['\"][A-Za-z0-9_./+=-]{12,}" apps/web/e2e/web03-web05.spec.ts apps/web/src/lib/import-progress.ts apps/web/src/lib/import-progress.test.ts apps/web/src/lib/quiz.ts apps/web/src/lib/quiz.test.ts apps/web/src/views/ImportProgress.vue apps/web/src/views/ImportProgress.test.ts apps/web/src/views/Quiz.vue apps/web/src/views/Quiz.test.ts || echo "NO_SECRET_MATCHES"
cd H:/ExamGraph && git check-ignore -v .env.local
```

```text
# git status --porcelain（19 行；验收前后一致）
 M apps/web/e2e/mock-api-server.mjs
 M apps/web/package.json
 M apps/web/src/api/client.test.ts
 M apps/web/src/api/client.ts
 M apps/web/src/router/index.ts
 M apps/web/src/testing/fake-api.ts
 D apps/web/src/views/ImportView.vue
 D apps/web/src/views/QuizView.vue
 M apps/web/vite.config.ts
 M pnpm-lock.yaml
?? apps/web/e2e/web03-web05.spec.ts
?? apps/web/src/lib/import-progress.test.ts
?? apps/web/src/lib/import-progress.ts
?? apps/web/src/lib/quiz.test.ts
?? apps/web/src/lib/quiz.ts
?? apps/web/src/views/ImportProgress.test.ts
?? apps/web/src/views/ImportProgress.vue
?? apps/web/src/views/Quiz.test.ts
?? apps/web/src/views/Quiz.vue
```

```text
# 变更/未跟踪文件列表
apps/web/e2e/mock-api-server.mjs
apps/web/package.json
apps/web/src/api/client.test.ts
apps/web/src/api/client.ts
apps/web/src/router/index.ts
apps/web/src/testing/fake-api.ts
apps/web/src/views/ImportView.vue
apps/web/src/views/QuizView.vue
apps/web/vite.config.ts
pnpm-lock.yaml
apps/web/e2e/web03-web05.spec.ts
apps/web/src/lib/import-progress.test.ts
apps/web/src/lib/import-progress.ts
apps/web/src/lib/quiz.test.ts
apps/web/src/lib/quiz.ts
apps/web/src/views/ImportProgress.test.ts
apps/web/src/views/ImportProgress.vue
apps/web/src/views/Quiz.test.ts
apps/web/src/views/Quiz.vue
```

```text
NO_SECRET_MATCHES
NO_SECRET_MATCHES
.gitignore:11:.env.local	.env.local
```

## 八、规格疑问

- 无新增阻塞性规格疑问。D7 已裁定：S7 发布图谱、S12 为唯一最终 `done`，真实全管线结算/额度接口由后续管线批次（QA-01）承接；本轮 WEB-03 AC3 按 `check` 用真实 API + 固定 checkpoint/done 事件验证展示、重连与重放，预算百分比使用与 API-01 默认月额度一致的常量（`apps/web/src/lib/import-progress.ts:26-27`、`apps/api/src/config.ts:12-13`），待后续额度接口接入时替换。

## 九、结论摘要（不超过 5 行）

WEB-03 round 1 判定 PASS：AC1–AC3 均由独立真实栈（Fastify API + Postgres + Vite + Playwright）逐项验证通过，包含近重复节点预览去重与最终图谱对齐、清内存刷新与保留页面断线两种恢复、checkpoint/done 固定用量与重连重放。批次附加检查 `pnpm verify`、`pnpm schema:check`、候选 e2e 全绿，公开契约/无密钥/ADR-3 均通过。未发现影响 WEB-05 的失败或阻塞；WEB-05 自身 AC1 见 `qa_reports/WEB-05-round1.md`（缺人工计时记录判 FAIL）。
