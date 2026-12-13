# 验收报告 · WEB-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-01 |
| feature_title | Vue 3 SPA 骨架：路由表、Pinia store 分层、API 客户端（含 SSE 封装）、登录态与错误边界 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-13 / T7** |
| 报告生成时间 | 2026-12-13 23:09 |
| 代码基线 | `git rev-parse HEAD` = `b738b27b1160e151ec81fb233ab03bbdf9019406`；`git status --porcelain` 原文见 §六·代码基线 |
| 验收方 | 独立验收子代理（QA-MEDIA04-WEB01） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 11 条路由逐条用不同有效参数进入，`data-route` 与 `location.pathname` 全部匹配、参数化路由 `route-params` 精确定位到指定资源，控制台错误 0；证据见 §六 AC1 |
| AC2 | PASS | 断网 5 秒恢复后自动重连，重连请求携带 `Last-Event-ID: 1`，补发 `事件 stage #2`，日志出现“已重连（失败 4 次后恢复），Last-Event-ID=1”；证据见 §六 AC2 |
| AC3 | PASS | mock `/health` 500 后出现统一 toast「请求失败（500）」，`pageerror`=0、应用侧 console error=0；唯一一行 `Failed to load resource ... 500` 为浏览器网络日志，非应用未捕获异常（见 §六 AC3 单独说明）；证据见 §六 AC3 |

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED。

补充说明（不构成 FAIL，供负责人知悉）：
- 参数化路由的资源定位当前通过 `RoutePanel` 把 `route.params` 回显到 `data-testid="route-params"` 证明；各页面自身的数据加载实现属于后续 feature，不在 WEB-01 骨架范围。
- AC2 断网期间浏览器控制台会出现 `Failed to load resource: net::ERR_INTERNET_DISCONNECTED`（3 行），属断网场景下的浏览器网络日志，不是应用异常；事件补发与重连逻辑本身按预期工作。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Playwright Chromium（已安装于用户缓存）
cd H:\ExamGraph

# 1) 启动 mock API（§7.2 SSE 假服务，端口 5174）与 Vite dev（端口 5173）
node apps/web/e2e/mock-api-server.mjs
# 另开一个终端：
cd H:\ExamGraph\apps\web
pnpm dev --host 127.0.0.1 --port 5173 --strictPort

# 2) 回到仓库根，运行独立浏览器验收脚本（完整内容见 §六 AC1）
cd H:\ExamGraph
node .tmp/qa-web01/run.mjs ac1
node .tmp/qa-web01/run.mjs ac2
node .tmp/qa-web01/run.mjs ac3

# 3) 补充：运行仓库自带 Playwright 套件（会复用已启动服务）
cd H:\ExamGraph\apps\web
pnpm exec playwright test
```

**复现稳定性**：AC1/AC2/AC3 均每次必现；官方套件 `3 passed`。

**最小复现数据**：`apps/web/e2e/mock-api-server.mjs`（mock `/health` 与 `/api/v1/jobs/:jobId/events`），脚本内构造的路由参数与 500 mock。

## 五、解决方案

无（本轮全部 AC PASS，无需修复）。

**验收复跑清单**（后续改动 `apps/web/src/{router,api,stores}` 或 `App.vue`/`main.ts`/`vite.config.ts` 后需重跑）
- AC1、AC2、AC3；
- 若改动 `apps/web/package.json` 依赖，另核对 `docs/upstream-reuse.md` 的批准记录并重跑全量 `pnpm verify`。

## 六、证据附录

### 代码基线（原文）

```text
$ git rev-parse HEAD
b738b27b1160e151ec81fb233ab03bbdf9019406

$ git status --porcelain
 M apps/web/package.json
 M apps/web/src/App.vue
 M apps/web/src/main.ts
 M apps/web/src/views/HomeView.vue
 M apps/web/vite.config.ts
 M docs/handoff.md
 M docs/upstream-reuse.md
 M eslint.config.js
 M packages/media/src/index.ts
 M pnpm-lock.yaml
?? apps/web/e2e/
?? apps/web/playwright.config.ts
?? apps/web/src/api/
?? apps/web/src/components/
?? apps/web/src/router/
?? apps/web/src/stores/
?? apps/web/src/theme.ts
?? apps/web/src/views/EvalView.vue
?? apps/web/src/views/GraphView.vue
?? apps/web/src/views/ImportView.vue
?? apps/web/src/views/LearnView.vue
?? apps/web/src/views/ListView.vue
?? apps/web/src/views/NewCourseView.vue
?? apps/web/src/views/PlanView.vue
?? apps/web/src/views/QuizView.vue
?? apps/web/src/views/SettingsView.vue
?? apps/web/src/views/SetupView.vue
?? packages/media/src/diagram/
```

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
node apps/web/e2e/mock-api-server.mjs          # 终端 A（后台）
cd H:\ExamGraph\apps\web; pnpm dev --host 127.0.0.1 --port 5173 --strictPort   # 终端 B（后台）
cd H:\ExamGraph
node .tmp/qa-web01/run.mjs ac1
```

独立脚本 `.tmp/qa-web01/run.mjs` 关键实现（完整文件已落盘）：

```js
import { createRequire } from 'node:module';
const require = createRequire('H:/ExamGraph/apps/web/package.json');
const { chromium } = require('@playwright/test');
const BASE = 'http://127.0.0.1:5173';
const routes = [
  { path: '/', name: 'home' },
  { path: '/new', name: 'new-course' },
  { path: '/c/qa_course_42/import/job_qa99', name: 'import', params: { id: 'qa_course_42', jobId: 'job_qa99' } },
  { path: '/c/qa_course_43/setup', name: 'setup', params: { id: 'qa_course_43' } },
  { path: '/c/qa_course_44/quiz', name: 'quiz', params: { id: 'qa_course_44' } },
  { path: '/c/qa_course_45/plan', name: 'plan', params: { id: 'qa_course_45' } },
  { path: '/c/qa_course_46/learn/node_qa7', name: 'learn', params: { id: 'qa_course_46', nodeId: 'node_qa7' } },
  { path: '/c/qa_course_47/graph', name: 'graph', params: { id: 'qa_course_47' } },
  { path: '/c/qa_course_48/list', name: 'list', params: { id: 'qa_course_48' } },
  { path: '/c/qa_course_49/settings', name: 'settings', params: { id: 'qa_course_49' } },
  { path: '/eval', name: 'eval' },
];
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const consoleErrors = []; const pageErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => pageErrors.push(e.message));
const out = [];
for (const item of routes) {
  await page.goto(BASE + item.path, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="route-view"]', { timeout: 15000 });
  const dataRoute = await page.getAttribute('[data-testid="route-view"]', 'data-route');
  const pathname = new URL(page.url()).pathname;
  const paramsEl = await page.$('[data-testid="route-params"]');
  const params = paramsEl === null ? null : JSON.parse((await paramsEl.textContent()) ?? '{}');
  const paramsOk = item.params === undefined ? true : Object.entries(item.params).every(([k, v]) => params !== null && params[k] === v);
  out.push({ path: item.path, expected: item.name, dataRoute, pathname, params, mountedOk: dataRoute === item.name && pathname === item.path, paramsOk });
}
console.log(JSON.stringify({ routes: out, consoleErrorCount: consoleErrors.length, pageErrorCount: pageErrors.length, consoleErrors, pageErrors }, null, 2));
await browser.close();
```

**真实输出**（原文）

```text
########## WEB-01 AC1：11 条路由可达 + 参数定位 ##########
{
  "routes": [
    { "path": "/", "expected": "home", "dataRoute": "home", "pathname": "/", "params": null, "mountedOk": true, "paramsOk": true },
    { "path": "/new", "expected": "new-course", "dataRoute": "new-course", "pathname": "/new", "params": { "id": null, "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_42/import/job_qa99", "expected": "import", "dataRoute": "import", "pathname": "/c/qa_course_42/import/job_qa99", "params": { "id": "qa_course_42", "jobId": "job_qa99", "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_43/setup", "expected": "setup", "dataRoute": "setup", "pathname": "/c/qa_course_43/setup", "params": { "id": "qa_course_43", "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_44/quiz", "expected": "quiz", "dataRoute": "quiz", "pathname": "/c/qa_course_44/quiz", "params": { "id": "qa_course_44", "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_45/plan", "expected": "plan", "dataRoute": "plan", "pathname": "/c/qa_course_45/plan", "params": { "id": "qa_course_45", "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_46/learn/node_qa7", "expected": "learn", "dataRoute": "learn", "pathname": "/c/qa_course_46/learn/node_qa7", "params": { "id": "qa_course_46", "jobId": null, "nodeId": "node_qa7" }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_47/graph", "expected": "graph", "dataRoute": "graph", "pathname": "/c/qa_course_47/graph", "params": { "id": "qa_course_47", "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_48/list", "expected": "list", "dataRoute": "list", "pathname": "/c/qa_course_48/list", "params": { "id": "qa_course_48", "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/c/qa_course_49/settings", "expected": "settings", "dataRoute": "settings", "pathname": "/c/qa_course_49/settings", "params": { "id": "qa_course_49", "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true },
    { "path": "/eval", "expected": "eval", "dataRoute": "eval", "pathname": "/eval", "params": { "id": null, "jobId": null, "nodeId": null }, "mountedOk": true, "paramsOk": true }
  ],
  "consoleErrorCount": 0,
  "pageErrorCount": 0,
  "consoleErrors": [],
  "pageErrors": []
}
EXIT=0
```

补充执行仓库自带套件（同一基线、复用已启动服务）：

```text
$ cd H:\ExamGraph\apps\web && pnpm exec playwright test

Running 3 tests using 1 worker

  ✓  1 e2e\web01.spec.ts:23:1 › AC1：11 条路由均可达，参数化路由定位到指定资源 (1.3s)
  ✓  2 e2e\web01.spec.ts:46:1 › AC2：断网 5 秒恢复后 SSE 自动重连并补发事件 (6.3s)
  ✓  3 e2e\web01.spec.ts:61:1 › AC3：接口 500 统一 toast，无未捕获异常 (398ms)

  3 passed (9.0s)
EXIT=0
```

**判定**：PASS。§6.1 的 11 条路由全部可达，`data-route`、`pathname` 与参数化资源 ID（id/jobId/nodeId）逐条匹配，控制台错误与页面异常均为 0。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/qa-web01/run.mjs ac2
```

脚本在 `/c/c_1/import/job_1` 记录初始事件后 `context.setOffline(true)` 5 秒、再 `setOffline(false)`，并监听 `/api/v1/jobs/*/events` 请求头。

**真实输出**（原文）

```text
########## WEB-01 AC2：断网 5 秒恢复后 SSE 自动重连 ##########
{
  "beforeOffline": "连接已建立事件 stage #1：{\"stage\":\"S3\",\"progress\":0.5}",
  "afterReconnect": "连接已建立事件 stage #1：{\"stage\":\"S3\",\"progress\":0.5}连接中断，准备重连（已失败 1 次）连接中断，准备重连（已失败 2 次）连接中断，准备重连（已失败 3 次）连接中断，准备重连（已失败 4 次）已重连（失败 4 次后恢复），Last-Event-ID=1事件 stage #2：{\"stage\":\"S3\",\"progress\":0.5}",
  "status": "已连接",
  "requests": [
    { "url": "http://127.0.0.1:5173/api/v1/jobs/job_1/events", "lastEventId": null },
    { "url": "http://127.0.0.1:5173/api/v1/jobs/job_1/events", "lastEventId": "1" },
    { "url": "http://127.0.0.1:5173/api/v1/jobs/job_1/events", "lastEventId": "1" },
    { "url": "http://127.0.0.1:5173/api/v1/jobs/job_1/events", "lastEventId": "1" },
    { "url": "http://127.0.0.1:5173/api/v1/jobs/job_1/events", "lastEventId": "1" }
  ],
  "consoleErrors": [
    "Failed to load resource: net::ERR_INTERNET_DISCONNECTED",
    "Failed to load resource: net::ERR_INTERNET_DISCONNECTED",
    "Failed to load resource: net::ERR_INTERNET_DISCONNECTED"
  ]
}
EXIT=0
```

**判定**：PASS。断网恢复后日志出现“已重连……Last-Event-ID=1”并补发 `事件 stage #2`；重连请求头实际携带 `lastEventId: "1"`，证明按 §7.2 用 `Last-Event-ID` 续传。`ERR_INTERNET_DISCONNECTED` 是断网期间浏览器对失败请求的网络日志，不是应用未捕获异常。

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/qa-web01/run.mjs ac3
# 脚本内：page.route('**/health', route => route.fulfill({ status: 500, contentType: 'text/plain', body: 'boom' }))
# 打开 '/', 等待 body 出现「请求失败（500）」
```

**真实输出**（原文）

```text
########## WEB-01 AC3：mock 500 统一 toast，无未捕获 promise ##########
{
  "toastFound": true,
  "consoleErrorCount": 1,
  "pageErrorCount": 0,
  "pageErrors": [],
  "resourceLoadLines": [
    "Failed to load resource: the server responded with a status of 500 (Internal Server Error)"
  ],
  "appConsoleErrors": [],
  "allConsoleErrors": [
    "Failed to load resource: the server responded with a status of 500 (Internal Server Error)"
  ]
}
EXIT=0
```

**关于 `Failed to load resource ... 500` 的单独说明（按派工要求）**：该行由 Chromium 在收到非 2xx 响应时自动写入控制台，属于浏览器网络层日志，不是 JavaScript 未捕获异常，也不是应用 `console.error`。证据：`pageErrorCount: 0`、`appConsoleErrors: []`（剔除该前缀后为空），且 `toastFound: true` 证明 `ApiError` 已被统一错误出口转成 toast；`App.vue` 对启动探活调用做了 `.catch(() => undefined)`。

**判定**：PASS。接口 500 被统一 toast 呈现（「请求失败（500）」），无未捕获 promise / 未捕获异常；唯一控制台 error 为浏览器资源加载日志，已单独说明且不计为应用未捕获异常。

## 七、批次附加检查

> 本报告负责归档本批共同基线 `pnpm verify` 的完整原文；MEDIA-04 报告 §七 引用本小节。

**执行命令**

```powershell
cd H:\ExamGraph
pnpm verify *> .tmp/workflow/verify2.log
# 退出码写入 .tmp/workflow/verify2.log 末尾与报告
```

**真实输出（关键阶段原文，完整 588 行日志见 `H:\ExamGraph\.tmp\workflow\verify2.log`）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
...
packages/schema typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck: Done

$ pnpm -r test && vitest run
packages/schema test:  Test Files  2 passed (2)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/docparse test:  Test Files  17 passed (17)
packages/media test:  Test Files  2 passed (2)
apps/web test:  Test Files  5 passed (5)
packages/engine test:  Test Files  13 passed (13)
packages/agent test:  Test Files  4 passed (4)
packages/eval test:  Test Files  3 passed (3)
apps/api test:  Test Files  7 passed | 1 skipped (8)
 Test Files  12 passed (12)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 30 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：86 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

```text
VERIFY_EXIT=0
```

**批次附加检查表**

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（lint/typecheck/test/boundaries/strict 正反例） | PASS（退出码 0） | 上方原文，完整日志 `.tmp/workflow/verify2.log`，末行 `VERIFY_EXIT=0` |
| 本 feature 的公开契约 | PASS | §6.1 的 11 条路由与 `apps/web/src/router/index.ts` 的 `routes` 一一对应（名称/路径均匹配）；§7.1 的 `/health` 与 §7.2 的 `/jobs/:jobId/events` + `Last-Event-ID` 由 AC1/AC2 实测；未改 `packages/schema` 契约（`git diff -- packages/schema` 为空） |
| 无密钥入库 | PASS | 对 42 个改动/新增源文件扫描 `sk-*`、`AKIA*`、`PRIVATE KEY`、`api_key/secret/password/access_token=` 高置信模式，输出 `SECRET_SCAN_HITS=0 (scanned 42 files)` |
| ADR-3 包边界 | PASS | `pnpm check:boundaries` 输出 `合计：86 个文件，0 处违规（允许范围：0）` |
| `apps/web` 新增规格外运行时依赖 | PASS | `apps/web/package.json` dependencies 仅 `@examgraph/schema`（workspace）、`naive-ui@2.45.3`、`pinia@4.1.0`、`vue@3.5.47`、`vue-router@5.6.1`；`naive-ui@2.45.3` 与 devDependency `@playwright/test@1.66.0` 已记录于 `docs/upstream-reuse.md` §「WEB-01 依赖（2026-12-13 负责人批准）」；pinia/vue/router 属 WEB-01 任务明列的 Pinia + Vue 3 技术栈 |
| Zod 导出 | 不适用 | 未改 `packages/schema`，按 AGENTS.md §4 无需 `schema:export` |

## 八、规格疑问（可选）

无。

## 九、结论摘要（不超过 5 行）

WEB-01 round 1 全部 AC（AC1–AC3）独立浏览器验收 PASS：11 条路由全部可达且参数化路由定位到指定资源（0 控制台错误）；断网 5 秒后 SSE 自动重连并携带 `Last-Event-ID: 1` 补发后续事件；mock 500 被统一 toast，无未捕获 promise/异常（唯一控制台 error 为浏览器资源加载日志，非应用异常）。共同基线 `pnpm verify` 退出码 0，ADR-3 边界 0 违规、无密钥命中，新增依赖均在已批准清单内。本轮无阻塞点，可归档。
