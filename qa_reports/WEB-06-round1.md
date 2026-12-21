# 验收报告 · WEB-06

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-06 |
| feature_title | 今日任务页：按天任务流、预计分差距条、变动横幅、学习方式徽章、资产就绪指示、开始学习入口 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T8** |
| 报告生成时间 | 2026-12-21 20:11 |
| 代码基线 | dev 分支 `git rev-parse HEAD` = `b7025d4f10e139514785e47a0ba3088ca851d038` + 工作区 25 项候选变更（7 个修改：`apps/web/e2e/mock-api-server.mjs`、`apps/web/src/api/client.test.ts`、`apps/web/src/api/client.ts`、`apps/web/src/router/index.ts`、`apps/web/src/testing/fake-api.ts`、`package.json`、`packages/agent/src/index.ts`；1 个删除：`apps/web/src/views/PlanView.vue`；17 个未跟踪）。逐文件 SHA-256 与 `.tmp/workflow/baseline-web06-agent08.sha256` 一致（24 个文件 0 不匹配，`PlanView.vue` 已删除），整表 SHA-256 `958df48ab37ab8e0a6c5fc8cd37b7c10940e995732b846cbf7af85f4eff30c00`。验收方只写 `.tmp/qa-web06-agent08/` 下临时脚本/日志/截图与本报告，未修改任何候选源码、测试断言或规格。 |
| 验收方 | QA-WEB06-AGENT08-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 不可达场景 `feasible=false` 出现告警条；点击「增加每日时长」写入 `dailyBudget 60→90` 并重算 `after 70→100`，点击「降低目标分」写入 `target 80→60`、`pPost 0.7`、`margin 5` 并重算；两张操作后截图均落盘（§六 AC1）。 |
| AC2 | PASS | 真实浏览器逐卡读取 `data-mode` 与徽章 `data-mode`/文案，对照 `POST /plan` 响应的 `plan.tasks[].modes[0]`，4/4 一致、不一致数 `0`（§六 AC2）。 |
| AC3 | PASS | 真实 Fastify + Postgres + Vite 下点击 n1 卡片「标记完成」，真实 `POST /state` 写入 `done`、`POST /plan` 重算；DOM 在 `128 ms`（横幅 `125 ms`）内更新，旧/新任务 ID 与耗时、锁定项 n2、横幅 `新增 0 项、顺延 0 项、移出 1 项` 与独立 diff 完全一致（§六 AC3）。 |
| AC4 | PASS | `audioStatus=pending/none` 的卡片显示灰点与「音频未就绪」，主按钮「开始学习 →」可用并分别进入 `/c/c_1/learn/n1`、`/c/c_1/learn/n2`，路由参数 `nodeId` 对应一致（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查全过 → `PASS`；任一 AC 为 FAIL → `FAIL`；BLOCKED 不得当成 PASS。本轮 AC1–AC4 与批次附加检查全 PASS。

## 三、通过 / 失败原因

全部 AC 达成。

- AC1：初始告警文案「当前计划无法达到目标分 预计 70 / 目标 80，可以快速调整参数后重算。」可见，`expected-before/after/target = 40/70/80`、`expected-gap = 距离目标还差 10 分`；两个快捷按钮均可用。点击后请求体、mock 持久化状态与重算响应同步变化，告警消失；截图见 `.tmp/qa-web06-agent08/screenshots/web06-ac1-infeasible.png`、`web06-ac1-after-increase.png`、`web06-ac1-after-lower-target.png`。
- AC2：`plan.tasks` 4 项（n1 listen、n2 practice、n3 visual、n_extra read）与 4 张卡片逐一匹配，`cardDataMode`/`badgeDataMode`/徽章文案（🎧 听、✏️ 练、📊 看图、📖 阅读）全部一致，`mismatches=0`。
- AC3：真实状态入口写入一次完成（`POST /api/v1/courses/c_396a93e7-1bd2-4a7b-b410-246057d09b0f/state` body `{"done":["w6mxx89n2p_n1"]}`）并重算；初始任务 4 项（`w6mxx89n2p_n2:core` 锁定、`n1/n3/n4:core`），新任务 3 项（移除 `w6mxx89n2p_n1:core`），锁定项 `w6mxx89n2p_n2:core` 前后均 `data-locked="true"` 且耗时 `15 分钟` 不变；横幅 `新增 0 项、顺延 0 项、移出 1 项` 与独立 diff 相同，详情列出 `移出：w6mxx89n2p_n1:core（节点一）· 第 1 天 · 15 分钟`；完成提示出现「想花 1 分钟做 2 道题确认真会了吗？」且「先跳过」可关闭。从学习页点完成的路径按 AC 说明留给 GATE-02。
- AC4：n1（pending）、n2/n3（none）均显示 `audio-readiness=音频未就绪`、`.dot.gray-dot`，`start-learning` 未 disabled 且 `href` 为 `/c/c_1/learn/<nodeId>`；真实点击后 URL 与页面 `route-params`（`{"id":"c_1","jobId":null,"nodeId":"n1"/"n2"}`）一致，截图 `.tmp/qa-web06-agent08/screenshots/web06-ac4-audio-not-ready.png`。

## 四、复现步骤

> 环境：Windows 11 + Git Bash；Node v22.20.0；pnpm 11.1.3；Docker Desktop 已启动，`examgraph-postgres` 暴露在 `localhost:15432`；端口 4273/4274/4280 可用。所有命令工作目录 `H:/ExamGraph`，逐字可执行。验收脚本位于 `.tmp/qa-web06-agent08/`（仅临时脚本/日志/截图，不在源码/测试/规格内）。

```bash
cd H:/ExamGraph
pnpm install

# 0) 基线核对与全量检查（附加检查，PG 集成门控）
git status -sb
git rev-parse HEAD
node -e "const fs=require('fs'),crypto=require('crypto');const lines=fs.readFileSync('.tmp/workflow/baseline-web06-agent08.sha256','utf8').split(/\r?\n/).filter(Boolean);let bad=0,checked=0;for(const line of lines){if(line.startsWith('DELETED ')){if(fs.existsSync(line.slice(8)))bad++;continue;}const m=line.match(/^([0-9a-f]{64}) \*(.+)$/);checked++;if(crypto.createHash('sha256').update(fs.readFileSync(m[2])).digest('hex')!==m[1])bad++;}console.log({checked,bad});"
EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-web06-agent08/verify.log 2>&1; echo "VERIFY_EXIT=$?"
pnpm schema:check > .tmp/qa-web06-agent08/schema-check.log 2>&1; echo "SCHEMA_CHECK_EXIT=$?"

# 1) AC1：不可达告警 + 两个快捷入口（独立脚本启动候选 Vite 4273 + mock 4274）
node .tmp/qa-web06-agent08/web06-mock-qa.cjs ac1 > .tmp/qa-web06-agent08/web06-ac1.log 2>&1; echo "AC1_EXIT=$?"

# 2) AC2：徽章与 plan.tasks[].modes[0] 自动比对
node .tmp/qa-web06-agent08/web06-mock-qa.cjs ac2 > .tmp/qa-web06-agent08/web06-ac2.log 2>&1; echo "AC2_EXIT=$?"

# 3) AC3：真实 Fastify API(4280) + Postgres(15432) + Vite(4273) + Chromium 写入完成并重算
node .tmp/qa-web06-agent08/web06-ac3-real.cjs > .tmp/qa-web06-agent08/web06-ac3-real.log 2>&1; echo "AC3_EXIT=$?"

# 4) AC4：音频未就绪提示与开始学习路由
node .tmp/qa-web06-agent08/web06-mock-qa.cjs ac4 > .tmp/qa-web06-agent08/web06-ac4.log 2>&1; echo "AC4_EXIT=$?"

# 5) 候选自带单测与 Playwright e2e（补充核对，不替代独立脚本）
pnpm --filter @examgraph/web exec vitest run src/views/Plan.test.ts src/components/TaskCard.test.ts src/lib/plan.test.ts src/api/client.test.ts > .tmp/qa-web06-agent08/web06-unit.log 2>&1; echo "UNIT_EXIT=$?"
cd H:/ExamGraph/apps/web && pnpm exec playwright test e2e/web06.spec.ts > ../../.tmp/qa-web06-agent08/web06-official-e2e.log 2>&1; echo "E2E_EXIT=$?"
```

**复现稳定性**：每次必现。独立 mock 脚本在本轮分别运行（ac1/ac2/ac4）各自退出 0；真实栈 AC3 脚本退出 0（首次运行因验收脚本自身匹配了 4280 直连 URL 而超时，改为匹配浏览器经 Vite 的 4273 URL 后通过，候选代码未改动）；候选 e2e 6 passed。脚本结束自动清理自建用户（`cleanup remaining users=0`）并停止子进程；Playwright 使用 `.tmp/qa-web06-agent08/screenshots/` 保存截图。

**最小复现数据**：脚本内构造的 mock state（`dailyBudget` 60/90 分钟、`progress: {n2:{mode:'read'}}`）与真实栈 4 节点 `CourseGraph`（`w6<tag>_n1..n4`、节点 15 分钟、权重 25/100）及 Postgres `api.course_graphs` / `public.nodes` 行；无需额外夹具文件。

## 五、解决方案

不适用：本轮 AC1–AC4 与批次附加检查全部 PASS，无 FAIL/BLOCKED 修复项。

**验收复跑清单**（后续如有回归改动需重新执行）
- AC1–AC4（`web06-mock-qa.cjs ac1|ac2|ac4`、`web06-ac3-real.cjs`）与截图核对
- `EXAMGRAPH_TEST_DATABASE_URL=postgresql://examgraph:examgraph_dev@localhost:15432/examgraph EXAMGRAPH_PG_TEST=1 pnpm verify`
- `pnpm schema:check`、`cd apps/web && pnpm exec playwright test e2e/web06.spec.ts`

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-web06-agent08/web06-mock-qa.cjs ac1
```

**真实输出**

```text
mock and vite ready
CHECK web06_ac1_infeasible_alert_quick_actions: PASS :: {"initialLoad":{"status":200,"planExpected":{"before":40,"after":70,"target":80,"threshold":80,"feasible":false}},"before":{"alertVisible":true,"alertText":"当前计划无法达到目标分 预计 70 / 目标 80，可以快速调整参数后重算。 增加每日时长 降低目标分","beforeText":"40","afterText":"70","targetText":"80","gapText":"距离目标还差 10 分","increaseEnabled":true,"lowerEnabled":true,"planFile":"H:\\ExamGraph\\.tmp\\qa-web06-agent08\\screenshots\\web06-ac1-infeasible.png"},"beforeShotBytes":71111,"afterIncrease":{"paramChange":"每日预算 60 → 90 分钟","alertVisible":false,"afterText":"100","stateReqBody":{"dailyBudget":[{"date":"2026-12-21","minutes":90}]},"planReqStateBudget":[{"date":"2026-12-21","minutes":90}],"planReqParamsTarget":80,"planExpected":{"before":40,"after":100,"target":80,"threshold":80,"feasible":true},"mockState":[{"date":"2026-12-21","minutes":90}],"shotFile":"H:\\ExamGraph\\.tmp\\qa-web06-agent08\\screenshots\\web06-ac1-after-increase.png","incShotBytes":107563},"afterLowerTarget":{"paramChange":"目标分 80 → 60（p′ 0.85 → 0.7，margin 0 → 5）","alertVisible":false,"targetText":"60","stateReqBody":{"target":60,"params":{"target":60,"pPost":0.7,"margin":5}},"planReqStateTarget":60,"planReqStateParams":{"target":60,"pPost":0.7,"margin":5},"planReqParams":{"target":60,"pPost":0.7,"pFloor":0.15,"margin":5,"softMode":"discount","softDiscount":0.15,"bufferRatio":0.1,"minChunk":15,"splitThreshold":60,"stabilityBoost":1.15,"swapRounds":50,"confusionThreshold":0.62,"diagramBudget":24},"planExpected":{"before":40,"after":70,"target":60,"threshold":65,"feasible":true},"mockState":{"schemaVersion":2,"courseId":"c_1","target":60,"dailyBudget":[{"date":"2026-12-21","minutes":60}],"nodeStates":{},"done":[],"edits":{"edges":{},"addedEdges":[],"nodes":{},"forcedInclude":[],"diagramOverride":{}},"params":{"target":60,"pPost":0.7,"margin":5},"progress":{}},"shotFile":"H:\\ExamGraph\\.tmp\\qa-web06-agent08\\screenshots\\web06-ac1-after-lower-target.png","lowShotBytes":68293},"pageErrors":[]}
```

**判定**：PASS。输出中 `CHECK web06_ac1_infeasible_alert_quick_actions: PASS`，包含初始告警/分数、点击后请求体与持久化状态、重算响应、截图片段路径与字节数；截图文件为 `.tmp/qa-web06-agent08/screenshots/web06-ac1-infeasible.png`、`.tmp/qa-web06-agent08/screenshots/web06-ac1-after-increase.png`、`.tmp/qa-web06-agent08/screenshots/web06-ac1-after-lower-target.png`。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-web06-agent08/web06-mock-qa.cjs ac2
```

**真实输出**

```text
mock and vite ready
CHECK web06_ac2_badge_matches_modes0: PASS :: {"planTaskCount":4,"domCardCount":4,"mismatches":0,"rows":[{"taskId":"n1:core","nodeId":"n1","planModes0":"listen","cardDataMode":"listen","badgeDataMode":"listen","badgeText":"🎧 听","match":true},{"taskId":"n2:core","nodeId":"n2","planModes0":"practice","cardDataMode":"practice","badgeDataMode":"practice","badgeText":"✏️ 练","match":true},{"taskId":"n3:core","nodeId":"n3","planModes0":"visual","cardDataMode":"visual","badgeDataMode":"visual","badgeText":"📊 看图","match":true},{"taskId":"n_extra:core","nodeId":"n_extra","planModes0":"read","cardDataMode":"read","badgeDataMode":"read","badgeText":"📖 阅读","match":true}],"screenshot":"H:\\ExamGraph\\.tmp\\qa-web06-agent08\\screenshots\\web06-ac2-badges.png","pageErrors":[]}
```

**判定**：PASS。`planTaskCount=4`、`domCardCount=4`、`mismatches=0`，逐卡 `planModes0` 与 `cardDataMode`/`badgeDataMode`/`badgeText` 一致；截图 `.tmp/qa-web06-agent08/screenshots/web06-ac2-badges.png`。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-web06-agent08/web06-ac3-real.cjs
```

**真实输出**

```text
api and vite ready
CHECK web06_ac3_complete_and_replan_real_stack: PASS :: {"courseId":"c_396a93e7-1bd2-4a7b-b410-246057d09b0f","subject":"qa_w6_mxx89n2p","nodeIds":{"n1":"w6mxx89n2p_n1","n2":"w6mxx89n2p_n2","n3":"w6mxx89n2p_n3","n4":"w6mxx89n2p_n4"},"initialPlanStatus":200,"nextPlanStatus":200,"initialTasks":[{"id":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","day":1,"minutes":15,"kind":"core"},{"id":"w6mxx89n2p_n1:core","nodeId":"w6mxx89n2p_n1","day":1,"minutes":15,"kind":"core"},{"id":"w6mxx89n2p_n3:core","nodeId":"w6mxx89n2p_n3","day":1,"minutes":15,"kind":"core"},{"id":"w6mxx89n2p_n4:core","nodeId":"w6mxx89n2p_n4","day":1,"minutes":15,"kind":"core"}],"nextTasks":[{"id":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","day":1,"minutes":15,"kind":"core"},{"id":"w6mxx89n2p_n3:core","nodeId":"w6mxx89n2p_n3","day":1,"minutes":15,"kind":"core"},{"id":"w6mxx89n2p_n4:core","nodeId":"w6mxx89n2p_n4","day":1,"minutes":15,"kind":"core"}],"elapsedUntilBannerMs":125,"elapsedUntilDomMs":128,"stateRequest":{"done":["w6mxx89n2p_n1"]},"planRequestStateDone":["w6mxx89n2p_n1"],"dbDone":["w6mxx89n2p_n1"],"dbNodeRow":[],"initialCards":[{"taskId":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","locked":"true","minutesText":"15 分钟"},{"taskId":"w6mxx89n2p_n1:core","nodeId":"w6mxx89n2p_n1","locked":"false","minutesText":"15 分钟"},{"taskId":"w6mxx89n2p_n3:core","nodeId":"w6mxx89n2p_n3","locked":"false","minutesText":"15 分钟"},{"taskId":"w6mxx89n2p_n4:core","nodeId":"w6mxx89n2p_n4","locked":"false","minutesText":"15 分钟"}],"afterCards":[{"taskId":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","locked":"true","minutesText":"15 分钟"},{"taskId":"w6mxx89n2p_n3:core","nodeId":"w6mxx89n2p_n3","locked":"false","minutesText":"15 分钟"},{"taskId":"w6mxx89n2p_n4:core","nodeId":"w6mxx89n2p_n4","locked":"false","minutesText":"15 分钟"}],"lockedItem":{"before":{"taskId":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","locked":"true","minutesText":"15 分钟"},"after":{"taskId":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","locked":"true","minutesText":"15 分钟"},"task":{"id":"w6mxx89n2p_n2:core","nodeId":"w6mxx89n2p_n2","day":1,"minutes":15,"kind":"core","gain":17.5,"floor":true,"explain":{"gain":17.5,"minutes":15,"prereqs":[],"signals":{"scope":0.25,"exam":0.25,"homework":0.25,"outline":0.25},"confidence":0.8},"modes":["listen","read"],"confusion":0.17,"diagram":"none","lectureStatus":"pending","audioStatus":"pending"}},"banner":{"text":"计划已更新：新增 0 项、顺延 0 项、移出 1 项 移出：w6mxx89n2p_n1:core（节点一）· 第 1 天 · 15 分钟","parsedCounts":{"added":0,"moved":0,"removed":1},"computedDiff":{"added":0,"moved":0,"removed":1}},"detailItems":[{"changeType":"removed","taskId":"w6mxx89n2p_n1:core","text":"移出：w6mxx89n2p_n1:core（节点一）· 第 1 天 · 15 分钟"}],"computedDiffIds":{"added":[],"moved":[],"removed":[{"id":"w6mxx89n2p_n1:core","minutes":15}]},"screenshot":"H:\\ExamGraph\\.tmp\\qa-web06-agent08\\screenshots\\web06-ac3-change-banner.png","shotBytes":92632,"selfcheckBefore":{"visible":true,"text":"想花 1 分钟做 2 道题确认真会了吗？ 节点一 开始自检 先跳过"},"selfcheckHiddenAfterSkip":true,"pageErrors":[]}
cleanup remaining users=0
```

**判定**：PASS。输出中 `CHECK web06_ac3_complete_and_replan_real_stack: PASS`；`initialTasks`/`nextTasks`、`stateRequest`、`planRequestStateDone`、`dbDone`、`lockedItem`、`banner.parsedCounts` 与 `computedDiff`、`detailItems`、`elapsedUntilBannerMs=125`/`elapsedUntilDomMs=128` 均符合 AC；截图 `.tmp/qa-web06-agent08/screenshots/web06-ac3-change-banner.png`。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && node .tmp/qa-web06-agent08/web06-mock-qa.cjs ac4
```

**真实输出**

```text
mock and vite ready
CHECK web06_ac4_audio_not_ready_and_learn_route: PASS :: {"n1":{"nodeId":"n1","cardCount":1,"audioStatusAttr":"pending","readinessAttr":"pending","readinessText":"音频未就绪","dotClass":"dot gray-dot","startText":"开始学习 →","startHref":"/c/c_1/learn/n1","startEnabled":true,"startDisabledAttr":null,"diagramBadgeCount":0},"n2":{"nodeId":"n2","cardCount":1,"audioStatusAttr":"none","readinessAttr":"none","readinessText":"音频未就绪","dotClass":"dot gray-dot","startText":"开始学习 →","startHref":"/c/c_1/learn/n2","startEnabled":true,"startDisabledAttr":null,"diagramBadgeCount":1},"n3":{"nodeId":"n3","cardCount":1,"audioStatusAttr":"none","readinessAttr":"none","readinessText":"音频未就绪","dotClass":"dot gray-dot","startText":"开始学习 →","startHref":"/c/c_1/learn/n3","startEnabled":true,"startDisabledAttr":null,"diagramBadgeCount":1},"screenshot":"H:\\ExamGraph\\.tmp\\qa-web06-agent08\\screenshots\\web06-ac4-audio-not-ready.png","shotBytes":13900,"routeAfterClickN1":{"url":"http://127.0.0.1:4273/c/c_1/learn/n1","pathname":"/c/c_1/learn/n1","routeParams":"{\"id\":\"c_1\",\"jobId\":null,\"nodeId\":\"n1\"}"},"routeAfterClickN2":{"url":"http://127.0.0.1:4273/c/c_1/learn/n2","pathname":"/c/c_1/learn/n2","routeParams":"{\"id\":\"c_1\",\"jobId\":null,\"nodeId\":\"n2\"}"},"pageErrors":[]}
```

**判定**：PASS。输出中 `CHECK web06_ac4_audio_not_ready_and_learn_route: PASS`；`n1` 为 `pending`、`n2`/`n3` 为 `none`，`dotClass="dot gray-dot"`、`readinessText="音频未就绪"`、`startEnabled=true`、`startHref=/c/c_1/learn/<nodeId>`；点击后 `pathname` 与 `routeParams` 的 `nodeId` 一致。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS（退出码 0） | 完整输出见本节 §7.1；日志 `.tmp/qa-web06-agent08/verify.log`，退出码文件 `.tmp/qa-web06-agent08/verify.exit`（`VERIFY_EXIT=0`）。关卡：lint、typecheck（含 web/api 等全部 workspace）、test（schema 85、docparse 192、engine 207、media 35、db 38 passed/6 skipped、agent 127、web 103、eval 32、api 99、根 115）、`check:boundaries`（88 文件 0 违规）、`check:strict` 正向与反例全 PASS。 |
| `pnpm schema:check` | PASS（32/32 一致） | 完整输出见 §7.2；本轮未改 Zod（`packages/schema` 无候选改动），仍按 `AGENTS.md` §4 执行导出校验，退出码 0。 |
| 本 feature 的公开契约 | PASS | `packages/schema`、`apps/api` 候选无改动；web 新增 `ApiClient.createPlan(courseId, {state, params})`（`apps/web/src/api/client.ts`）并切换 `PlanView → Plan.vue`（`apps/web/src/router/index.ts`），路由路径未变；详见 §7.3。 |
| 无密钥入库 | PASS | 密钥扫描 0 命中（§7.3 `SECRET_SCAN_EXIT=1` 表示 grep 无匹配），`git status` 无 `.env`，`.env.local` 由 `.gitignore` 忽略；`DASHSCOPE_API_KEY` 未出现在候选源码/日志。 |
| ADR-3 包边界 | PASS | `check:boundaries` 输出：`[packages/schema] 13 文件 0 处`、`[packages/engine] 32 文件 0 处`、`[packages/docparse] 43 文件 0 处`、`合计：88 个文件，0 处违规`（§7.1）。 |
| 候选自带测试/基线复核 | PASS | 单测 4 文件 34 passed（§7.4）；官方 Playwright `web06.spec.ts` 6 passed（§7.4）；基线重算 `checked:24,bad:0` 且 `PlanView.vue` 已删除（§7.4）。 |

### 7.1 `pnpm verify` 完整输出

```bash
cd H:/ExamGraph && EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph' EXAMGRAPH_PG_TEST=1 pnpm verify > .tmp/qa-web06-agent08/verify.log 2>&1; echo "VERIFY_EXIT=$?"
```

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  20:00:59
packages/schema test:    Duration  338ms (import 56%, tests 27%, transform 14%, worker 3%)
packages/schema test: Done
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/media test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  20:01:00
packages/media test:    Duration  1.01s (import 76%, tests 11%, worker 7%, transform 6%)
packages/media test: Done
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  20:01:00
packages/db test:    Duration  1.37s (import 95%, worker 3%, transform 2%, tests 1%)
packages/db test: Done
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  20:01:00
packages/docparse test:    Duration  1.46s (tests 44%, import 43%, transform 9%, worker 5%)
packages/docparse test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  20:01:00
packages/engine test:    Duration  42.42s (tests 94%, import 4%, transform 1%, worker 1%)
packages/engine test: Done
apps/web test$ vitest run
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
apps/web test:  Test Files  17 passed (17)
apps/web test:       Tests  103 passed (103)
apps/web test:    Start at  20:01:43
apps/web test:    Duration  2.87s (environment 87%, import 7%, tests 5%, transform 1%)
apps/web test: Done
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  127 passed (127)
packages/agent test:    Start at  20:01:43
packages/agent test:    Duration  3.96s (import 57%, tests 33%, transform 7%, worker 3%)
packages/agent test: Done
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  20:01:43
packages/eval test:    Duration  4.56s (tests 76%, import 19%, transform 3%, worker 2%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797854509748,"pid":37504,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797854509752,"pid":37504,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.584799999999859,"msg":"request completed"}
apps/api test:  Test Files  18 passed (18)
apps/api test:       Tests  99 passed (99)
apps/api test:    Start at  20:01:48
apps/api test:    Duration  8.62s (tests 71%, import 26%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  20:01:57
   Duration  7.79s (tests 91%, import 7%, transform 2%)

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
.tmp/strict-Pe3FZe/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-Pe3FZe/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-Pe3FZe/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-Pe3FZe/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

（命令退出码：`VERIFY_EXIT=0`）

### 7.2 `pnpm schema:check` 输出

```bash
cd H:/ExamGraph && pnpm schema:check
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
```

### 7.3 公开契约、边界与密钥扫描输出

```bash
cd H:/ExamGraph && git status --porcelain -- packages/schema apps/api && grep -rnE "(sk-[A-Za-z0-9]{16,}|DASHSCOPE_API_KEY[[:space:]]*=[[:space:]]*['\"]?[A-Za-z0-9])" apps/web packages/agent scripts/agent08-gold.ts package.json; echo "SECRET_SCAN_EXIT=$?"
```

```text
=== candidate schema/API diff ===
EXIT_STATUS_DIFF=0
=== changed package.json exports/deps diff ===
warning: in the working copy of 'package.json', LF will be replaced by CRLF the next time Git touches it
diff --git a/package.json b/package.json
index c57b3f8..6f873a1 100644
--- a/package.json
+++ b/package.json
@@ -44,7 +44,8 @@
     "agent04:gold": "tsx scripts/agent04-gold.ts",
     "agent06:gold": "tsx scripts/agent06-gold.ts",
     "media01:tts": "tsx scripts/media01-tts.ts",
-    "agent03:pair": "tsx scripts/agent03-pair.ts"
+    "agent03:pair": "tsx scripts/agent03-pair.ts",
+    "agent08:gold": "tsx scripts/agent08-gold.ts"
   },
   "devDependencies": {
     "@aws-sdk/client-s3": "3.1186.0",
diff --git a/packages/agent/src/index.ts b/packages/agent/src/index.ts
index 1e3f44f..12aac9e 100644
--- a/packages/agent/src/index.ts
+++ b/packages/agent/src/index.ts
@@ -6,6 +6,7 @@ export * from './llm/provider.js';
 export * from './step.js';
 export * from './orchestrator.js';
 export * from './stages/common.js';
+export * from './coverage.js';
 export * from './stages/s2-skeleton.js';
 export * from './stages/s3-nodes.js';
 export * from './stages/s4-edges.js';
@@ -14,4 +15,6 @@ export * from './stages/s5-validate.js';
 export * from './stages/s6-signals.js';
 export * from './stages/s7-weights.js';
 export * from './stages/s7-assemble.js';
+export * from './stages/s8-lecture.js';
+export * from './stages/s9-quiz.js';
 export * from './stages/s12-settle.js';
=== secret scan ===
SECRET_SCAN_EXIT=1
=== env files tracked/untracked ===
no env files in status
=== .env.local ignored? ===
.gitignore:11:.env.local	.env.local
```

### 7.4 候选单测、官方 e2e 与基线复核

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/web exec vitest run src/views/Plan.test.ts src/components/TaskCard.test.ts src/lib/plan.test.ts src/api/client.test.ts
cd H:/ExamGraph/apps/web && pnpm exec playwright test e2e/web06.spec.ts
```

```text

 RUN  v5.1.2 H:/ExamGraph/apps/web


 Test Files  4 passed (4)
      Tests  34 passed (34)
   Start at  20:05:07
   Duration  1.37s (environment 81%, tests 8%, import 8%, transform 1%, worker 1%)

```

```text
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"

Running 6 tests using 1 worker

  ✓  1 e2e\web06.spec.ts:25:1 › WEB-06 AC1：不可达告警条出现，点击「增加每日时长」参数变化并重算 (580ms)
  ✓  2 e2e\web06.spec.ts:63:1 › WEB-06 AC1：点击「降低目标分」把目标分 80→60 并同步参数 (506ms)
  ✓  3 e2e\web06.spec.ts:87:1 › WEB-06 AC2：每张卡片徽章与 modes[0] 一致，自动比对不一致数 0 (465ms)
  ✓  4 e2e\web06.spec.ts:117:1 › WEB-06 AC3：写入完成并重算，1 秒内刷新任务/横幅，锁定项保留且数值一致 (611ms)
  ✓  5 e2e\web06.spec.ts:176:1 › WEB-06 AC4：音频未就绪标注灰点与提示，开始学习进入对应节点路由 (704ms)
  ✓  6 e2e\web06.spec.ts:209:1 › WEB-06 按天学习会话：连续同类合并仍保留每个任务节点入口 (431ms)

  6 passed (6.0s)
```

```text
OK(deleted): apps/web/src/views/PlanView.vue
{"checked":24,"bad":0}
```

## 八、规格疑问

无。AC3 明确「从学习页点完成由 GATE-02 验」；本轮按 AC 的 T8 实际状态/计划入口验证，未越权要求 GATE-02 范围。

## 九、结论摘要（不超过 5 行）

WEB-06 round 1 判定 PASS：AC1–AC4 全部通过独立浏览器/真实栈证据（截图、参数变化、0 不一致、128 ms 内更新、路由与 nodeId 对应）。批次附加检查全过：共同基线 `pnpm verify` 退出 0（含 PG 集成与边界/strict 正反例）、`schema:check` 32/32 一致、无密钥入库、公开契约与 ADR-3 边界无违规。候选自带单测 34 passed、e2e 6 passed 与本轮验收一致。无阻塞或影响其他 feature 的问题。
