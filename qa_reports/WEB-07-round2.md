# 验收报告 · WEB-07

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-07 |
| feature_title | 学习页框架：左中右三栏、五视图切换、按 `modes[0]` 决定默认视图、进度位置恢复 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-22 / T9** |
| 报告生成时间 | 2026-12-22 15:52 |
| 代码基线 | `HEAD` `af0ae2eb9ab02c37465b53086d6d1c3f5919b024` + 24 个待提交变更文件（不含 `qa_reports/`），实测 `BUNDLE_SHA256=9abb564107b4b3789aa354708e5c56f582554eee0ad2c7bcd221d62b0ad73255`（24 文件 LF 清单 `MISMATCHES=0`，与派工单逐字节一致） |
| 验收方 | 独立验收子 Agent（QA-WEB07-R2） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 五个视图（`lecture`/`listen`/`diagram`/`source`/`practice`）共享 `data-node-id`；真实 Fastify 404 `/audio`·`/diagrams`、202 待生成讲义、`degraded` 精简版讲义均展示对应占位或角标且零 `pageerror`（证据见 §六 AC1）。 |
| AC2 | PASS | 有预算（`dailyBudget` 非空）时，真实引擎 `modes[0]`（`listen`/`practice`/`visual`）与初始视图完全一致；旧进度无 `view`（含 `recall`）映射正确；UI 关闭 AI 讲解后仅留「原页/练习」且刷新保持（证据见 §六 AC2）。 |
| AC3 | PASS | 跨会话读回讲义 `scrollY`（偏差 `0px`）、`source` 视图及听讲 `audioMs=15500` 均正确；**round 1 的 `<250ms` 快速导航 `scrollSaveTimer` 串写缺陷已在 `nav-prev` 与 `nav-next` 双向复测中闭环**，新节点未被污染（证据见 §六 AC3）。 |
| AC4 | PASS | 在 `modes[0]='visual'`（默认 `diagram`）的节点手动切换至 `practice`，跳转 `setup` 后 `goBack()` 返回仍停留 `practice`（证据见 §六 AC4）。 |

> 批次附加检查全部通过：round 1 检出的跨会话 `misunderstood` 数据丢失已由 `addMisunderstood` 闭环，默认 `RATE_LIMIT_GENERAL=60/min` 下 8 节点 + 8 次切 tab（`49/60` 计入限流）、10 节点无切 tab（`51/60`）与 8 节点冷加载（`48/60`）均零 HTTP 429；`.scroll-area` `position: relative` 与 `acknowledgePrivacy()` 保留 `aiExplainEnabled` 均已修复。另发现 1 项非阻塞 P2 问题（`navigateNode` 与 `watch` 双重调用 `persistCurrentIfDirty()` 导致 10 节点 + 10 次高频切 tab 压力场景下多发 9 次重复 `POST /state`，在第 61 次计入限流请求 `GET /quiz` 触发 1 次非阻断 429），详见 §三与 §五。

## 三、通过 / 失败原因

全部 AC（AC1–AC4）与批次附加检查达成；round 1 全部缺陷复核如下：

1. **round 1 AC3 缺陷已闭环**：`apps/web/src/views/Learn.vue:154-159,471-487,551-557,582-590` 已在 `handleScroll` 调度前快照 `courseId`/`nodeId`/`view`/`sectionId`/`audioMs`/`scrollTop` 并显式传入 `override`，且在 `loadNode`/`handleSelectView`/`handleSelectSection`/`handleUpdateAudioMs`/`persistCurrentIfDirty`/`watch([courseId, nodeId])`/`onBeforeUnmount` 均调用 `clearScrollSaveTimer()`。真实 Postgres + Chromium 双向实测：`n_algo` 滚至 `320px` 后立即点 `nav-prev` 切至 `n_concept`、以及 `n_calc` 滚至 `410px` 后立即点 `nav-next` 切至 `n_concept`，600ms 后 DB 均仅含源节点正确 `scrollY`，目标节点零串写。
2. **round 1 跨会话 `misunderstood` 丢失已闭环**：`apps/api/src/routes/plans.ts:76,87,271-277` 新增 `addMisunderstood?: string[]` 追加去重，不删除历史行；`apps/web/src/views/Learn.vue:507-511` 改为提交 `addMisunderstood: [nodeId.value]`。真实 Postgres 实测：会话 1 提交 `n_calc` + 预置 `selfcheck_failed: [n_der]` → 全新浏览器上下文会话 2 提交 `n_algo` → DB 同时保留 `n_algo`/`n_calc`（`misunderstood`）与 `n_der`（`selfcheck_failed`）；重复提交去重；`addMisunderstood: []` 不删旧行；`dry-run` 零写入；非法 nodeId 返回 `400` 且 DB 不变；既有 `misunderstood` 替换语义向后兼容。
3. **round 1 默认 `60/min` 限流阻断已缓解达标**：`Learn.vue` 挂载期内复用 `graph`/`state`，`learnStore` 缓存 `planCourseId`/404 `/audio`·`/diagrams`/`docPages`/`quizByNode`，并批量合并 `POST /events`。默认 `RATE_LIMIT_GENERAL=60/min`（无覆盖）实测：8 节点 + 8 次切 tab 计入限流 `49` 次（`0` 次 429）；10 节点无切 tab 计入 `51` 次（`0` 次 429）；8 节点冷 `page.goto` 计入 `48` 次（`0` 次 429，另 16 次未注册路由 404 不经过 `api` 限流 hook）。
4. **round 1 两项非阻塞缺陷已修复**：
   - `apps/web/src/views/Learn.vue:753` `.scroll-area` 已设 `position: relative;`，实测 `#sec-s3` 的 `offsetParent` 为 `.scroll-area`，`offsetTop=612` 与相对偏移 `612` 完全相等，点击大纲跳段后 `headingDeltaFromTop=16` 且 `outline-sec-s3` `data-active="true"`。
   - `apps/web/src/settings.ts:113` `acknowledgePrivacy()` 已保留 `aiExplainEnabled`（实测 `false → true` 隐私确认后 `isAiExplainEnabled()` 仍为 `false`）；`Learn.vue:555` 在 AI 关闭且未交互时提前返回，实测 `scrollY: 0` 与短页 `scrollY: 260` 两种场景离开后 DB 均保留原 `view: 'diagram'`。

### 非阻塞缺陷 / 风险观察

1. **P2：`navigateNode` 与 `watch([courseId, nodeId])` 重复发送 `POST /state`（压力下触发 1 次非阻断 429）**
   - **定位**：`apps/web/src/views/Learn.vue:561`（`navigateNode`）调用 `await persistCurrentIfDirty(...)` 后执行 `router.push`，随后 `Learn.vue:585`（`watch([courseId, nodeId])`）再次对同一旧节点调用 `void persistCurrentIfDirty(prevCourse, prevNode)`。
   - **实测证据**：
     - 8 节点 + 8 次切 tab（`R2_RATE_LIMIT_8NODES_8TABS`）：`postStateCount=22`（理论仅需 `7 + 8 = 15`，多出 `7` 次重复写入）。
     - 10 节点无切 tab（`R2_RATE_LIMIT_10NODES_NOTABS`）：`postStateCount=18`（理论仅需 `9`，多出 `9` 次重复写入）。
     - 10 节点 + 10 次切 tab（`R2_RATE_LIMIT_SPA`，`2.89s` 内）：`totalApiCalls=63`（其中 `2` 次未注册 `/audio`·`/diagrams` 404 不计入限流，`61` 次计入限流），`postStateCount=28`（多出 `9` 次），导致第 61 次请求 `GET /quiz?nodeId=n_rate_10` 命中 **HTTP 429**；由于 `Learn.vue:384` `.catch(() => [])`，页面未出现 `learn-error`（`sawError: false`），但节点 10 的练习列表被静默降级为空数组 `[]`。
   - **影响**：若去除每跳重复的 `POST /state`，`R2_RATE_LIMIT_SPA` 计入限流请求数可从 `61` 降至 `52`（低于 `60/min` 阈值）。同时，当 `POST /state` 二次请求与新节点首屏操作并发时，存在旧响应 `state.value = updated`（`Learn.vue:197-199`）短暂覆盖前端快照的风险。
2. **观察：`dailyBudget: []`（未先经 `/setup` 配预算直接进 `/learn`）时 `POST /plan` 返回空 `judgments`**
   - 独立诊断脚本 `qa-web07-r2-diag.ts` 实测：`dailyBudget: []` 时 `POST /plan` 返回 `200`，`tasks: []`、`design.judgments: []`，此时无历史进度节点均回退至 `lecture`。属引擎/前置流程语义，不构成 WEB-07 缺陷。
3. **观察：课程级 404 缓存与未注册路由限流（供 WEB-12/13 留意）**
   - `apps/web/src/stores/learn.ts:26-27` 与 `Learn.vue:409,418` 在任一节点 `/audio` 或 `/diagrams` 返回 `404` 时将整门课标为 `missing`。当前阶段因端点尚未上线符合已获批口径，但在 WEB-12/13 上线部分节点有图/音频时须改为按 `nodeId` 缓存，否则首节点缺资产会连带屏蔽后续节点的真实资产。
   - 另外，`apps/api/src/server.ts:164-175` 中 `/audio`、`/diagrams` 尚未注册在 `api` 插件内，其 404 当前不计入 `RATE_LIMIT_GENERAL`；WEB-12/13 注册后将计入限流，届时更需先消除上述重复 `POST /state`。
4. **观察**：`apps/web/src/api/client.ts:123-127` 中 `PlanDryRunRequest` 尚未导出可选 `addMisunderstood?: string[]`（后端路由已支持）；`LearnAuxPanel.vue:99` 已诚实标注“补充说明（当前版本仅记录节点级反馈，备注暂不入库）”，改善了 round 1 的文案误导问题。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22 / pnpm / Postgres 运行于 localhost:15432
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'

# 1. 基线全量检查与 Schema 校验
pnpm schema:check
$env:EXAMGRAPH_PG_TEST = '1'
pnpm verify

# 2. 前端 mock e2e（全量及逐 AC，避免与真实联调 4275/4276 Vite 并发）
pnpm --filter @examgraph/web test:e2e
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC1"
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC2"
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC3"
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC4"

# 3. 真实 Fastify（默认 RATE_LIMIT_GENERAL=60/min）+ Postgres + Chromium 独立联调
pnpm exec tsx .tmp/workflow/qa-web07-r2-live.ts
pnpm exec tsx .tmp/workflow/qa-web07-r2-ac2-and-rate.ts

# 4. Schema 向后兼容、acknowledgePrivacy 与 empty dailyBudget 诊断
pnpm exec tsx .tmp/workflow/qa-web07-r2-schema-compat.ts
pnpm exec tsx .tmp/workflow/qa-web07-r2-diag.ts
pnpm exec tsx -e "const store=new Map(); globalThis.window={localStorage:{getItem:(k)=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:(k)=>store.delete(k),clear:()=>store.clear()}}; import('./apps/web/src/settings.ts').then(m=>{m.setAiExplainEnabled(false); const before=m.readSettings(); const after=m.acknowledgePrivacy(new Date('2026-12-22T00:00:00.000Z')); console.log('ACK_PRIVACY_BEFORE',JSON.stringify(before)); console.log('ACK_PRIVACY_AFTER',JSON.stringify(after)); console.log('AI_ENABLED_AFTER',m.isAiExplainEnabled());})"
```

**复现稳定性**：
- 全部 AC 及 round 1 缺陷闭环项：每次必现通过。
- `R2_RATE_LIMIT_SPA`（10 节点 + 10 次切 tab 触发 1×429）：每次必现（因 `navigateNode` + `watch` 固定多发 9 次 `POST /state`，合计 61 次计入限流 > 60）。

**最小复现数据**：`.tmp/workflow/qa-web07-r2-live.ts` 与 `.tmp/workflow/qa-web07-r2-ac2-and-rate.ts` 内置临时 seeded 课程（结束时自动清理 `public.users` 级联行），以及 `apps/web/e2e/web07.spec.ts` 使用的 mock `c_learn` 课程。

## 五、解决方案

> WEB-07 本轮已满足 `PASS` 条件；以下为针对 §三 非阻塞 P2 缺陷与后续风险的可执行改进方案（建议在 WEB-12/13 接入前顺手收口）：

**改进方案 A（推荐：消除重复 `POST /state`）**
- 改动文件：`apps/web/src/views/Learn.vue`
- 改动内容：在 `navigateNode` 完成 `await persistCurrentIfDirty(courseId.value, nodeId.value)` 与 `await flushPendingEvents()` 后记录 `lastNavigatedFrom = `${courseId.value}::${nodeId.value}``，在 `watch([courseId, nodeId])` 中若 `prevKey === lastNavigatedFrom` 则清空标记并跳过第二次 `persistCurrentIfDirty`/`flushPendingEvents`（仅在浏览器前进/后退等非 `navigateNode` 跳转时执行保存）；同时将 `persistProgress` 中的 `state.value = updated` 改为按 `nodeId` 合并避免乱序响应覆盖新节点进度。
- 关键代码：
  ```ts
  let persistedBeforeRouteKey: string | null = null;

  async function navigateNode(targetId: string | null): Promise<void> {
    if (targetId === null) return;
    persistedBeforeRouteKey = `${courseId.value}::${nodeId.value}`;
    await persistCurrentIfDirty(courseId.value, nodeId.value);
    await flushPendingEvents();
    await router.push(`/c/${encodeURIComponent(courseId.value)}/learn/${encodeURIComponent(targetId)}`);
  }

  watch([courseId, nodeId], ([nextCourse, nextNode], [prevCourse, prevNode]) => {
    clearScrollSaveTimer();
    const prevKey = prevCourse !== undefined && prevNode !== undefined ? `${prevCourse}::${prevNode}` : null;
    if (prevKey !== null && prevKey === persistedBeforeRouteKey) {
      persistedBeforeRouteKey = null;
    } else if (prevCourse !== undefined && prevNode !== undefined && (prevCourse !== nextCourse || prevNode !== nextNode)) {
      void persistCurrentIfDirty(prevCourse, prevNode);
      void flushPendingEvents();
    }
    elapsedSeconds.value = 0;
    void loadNode(nextCourse, nextNode);
  });
  ```
- 回归风险：需验证用户直接点浏览器后退/前进（未走 `navigateNode`）及离开 `Learn.vue`（`onBeforeUnmount`）时仍能完整写回旧节点进度；若 `router.push` 被守卫拦截未切换路由，须在 `catch`/导航失败分支清空 `persistedBeforeRouteKey`。
- 预计工作量：0.5 小时。
- 后续配套（WEB-12/13 阶段）：将 `stores/learn.ts` 的 `audioMissingCourses`/`diagramMissingCourses` 粒度收窄为按 `nodeId`（仅在端点就绪且需区分单节点缺资产时切换），并在 `client.ts` 的 `PlanDryRunRequest` 补齐可选 `addMisunderstood?: string[]`。

**若后续采纳改进方案 A 的复跑清单**
- `WEB-07` AC3（含 `nav-prev`/`nav-next` `<250ms` 快速切换与浏览器前进/后退）
- `R2_RATE_LIMIT_SPA`（预期 `postStateCount` 由 `28` 降至 `19`，`countedNon404` 由 `61` 降至 `52`，`count429=0`）

## 六、证据附录

> 每条 AC 独立执行并原文粘贴输出，不共用同一段输出。

### AC1

**执行命令**

```powershell
# (a) Playwright AC1 独立用例
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC1"

# (b) 真实 Fastify + Postgres + Chromium 核对五视图共享 nodeId、404 音频/图表占位、202 待生成讲义、degraded 讲义
#     取自 .tmp/workflow/qa-web07-r2-live.log 中的 R2_AC1 行
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web07-r2-live.ts
```

**真实输出**

```text
node.exe : [WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ([WebServer] $ v... "--strictPort":String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 

Running 1 test using 1 worker

  ok 1 e2e\web07.spec.ts:7:1 › WEB-07 AC1：五个视图共享同一 nodeId，降级图表与未就绪音频展示占位且可继续学习 (696ms)

  1 passed (2.8s)
```

```text
R2_AC1 {"nCalc":"n_calc_79c2e1","tabResults":{"lecture":"lecture:n_calc_79c2e1","listen":"listen:n_calc_79c2e1","diagram":"diagram:n_calc_79c2e1","source":"source:n_calc_79c2e1","practice":"practice:n_calc_79c2e1"},"listenPlaceholder":"音频尚未就绪（可继续阅读讲义或练习）。","diagramPlaceholder":"当前节点暂无图表（可继续阅读讲义、原页或练习）。","sourceText":"课件原页 · 第 1 页（d_r2_ac1_79c2e1）b1第 1 页：CIDR 使用前缀长度划分网络号与主机号。b2第 1 页：最长前缀匹配（LPM）决定数据包下一跳。b3第 1 页：/31 与 /32 边界需单独核对。","pendingBadge":"讲义生成中","pendingPlaceholder":"讲义生成中，可先切换至「原页」或「练习」继续学习。查看原页开始练习","degradedBadge":"讲义精简版","pageErrors":[],"consoleErrorsCount":6,"consoleErrors":["Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)"]}
```

（说明：6 条 console 404 对应 `page.goto` 冷加载 3 个节点 × 尚未注册的 `/audio` 与 `/diagrams` 端点，`pageErrors` 为空。）

**判定**：`PASS`

### AC2

**执行命令**

```powershell
# (a) Playwright AC2 独立用例
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC2"

# (b) 单测校验 modes 映射、recall 回退与优先级决策
pnpm --filter @examgraph/web exec vitest run src/lib/learn.test.ts

# (c) 真实 Fastify + Postgres + Chromium：
#     - 有 dailyBudget 时新会话空进度按真实引擎 modes[0] 打开（.tmp/workflow/qa-web07-r2-ac2-and-rate.log R2_AC2_WITH_BUDGET）
#     - 旧进度无 view 回退（含 recall）与 UI 设置页关闭 AI 讲解（.tmp/workflow/qa-web07-r2-live.log R2_AC2）
#     - 边界诊断：dailyBudget=[] 时 POST /plan 返回空 judgments（.tmp/workflow/qa-web07-r2-diag.ts）
```

**真实输出**

```text
node.exe : [WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ([WebServer] $ v... "--strictPort":String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 

Running 1 test using 1 worker

  ok 1 e2e\web07.spec.ts:21:1 › WEB-07 AC2：无历史进度按 modes[0] 打开视图，关闭 AI 讲解后仅留原页与练习 (1.1s)

  1 passed (3.1s)
```

```text
 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/lib/learn.test.ts (5 tests) 4ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  15:49:38
   Duration  715ms (environment 96%, import 2%, transform 1%, worker 1%, tests 1%)
```

```text
R2_AC2_WITH_BUDGET {"judgments":[{"nodeId":"n_concept_b086c0","modes":["listen","read"],"confusion":0.345},{"nodeId":"n_calc_b086c0","modes":["practice","read"],"confusion":0.615},{"nodeId":"n_algo_b086c0","modes":["visual","practice","read"],"confusion":0.675},{"nodeId":"n_der_b086c0","modes":["practice","visual","read"],"confusion":0.76}],"initialByNode":{"n_concept_b086c0":"listen","n_calc_b086c0":"practice","n_algo_b086c0":"diagram","n_der_b086c0":"practice"}}
R2_AC2 {"judgments":[{"nodeId":"n_concept_1d4370","modes":["listen","read"],"confusion":0.345,"penalty":0},{"nodeId":"n_calc_1d4370","modes":["practice","read"],"confusion":0.615,"penalty":0},{"nodeId":"n_algo_1d4370","modes":["visual","practice","read"],"confusion":0.675,"penalty":0},{"nodeId":"n_der_1d4370","modes":["practice","visual","read"],"confusion":0.76,"penalty":0}],"initialByNode":{"n_concept_1d4370":"lecture","n_calc_1d4370":"lecture","n_algo_1d4370":"lecture","n_der_1d4370":"lecture"},"legacyRestored":{"n_concept_1d4370":"lecture","n_calc_1d4370":"listen","n_algo_1d4370":"diagram","n_der_1d4370":"lecture"},"savedTxt":"已关闭 AI 讲解（学习页仅保留原页与练习）","tabsOff":["原页","练习"],"viewAlgoOff":"source","viewAlgoOffReload":"source"}
EMPTY_BUDGET_STATUS 200
EMPTY_BUDGET_TASKS 0 JUDGMENTS []
```

（说明：`R2_AC2` 初次脚本因误删 `api.user_study_state` 导致 `dailyBudget: []`，经 `qa-web07-r2-diag.ts` 确认空预算下 `POST /plan` 返回空 `judgments`；在 `R2_AC2_WITH_BUDGET` 补齐 `dailyBudget` 后四节点均按真实 `modes[0]` 精确打开，且 `legacyRestored` 与 AI 讲解关闭均符合预期。）

**判定**：`PASS`

### AC3

**执行命令**

```powershell
# (a) Playwright AC3 独立用例（含滚动后 250ms 内立即 nav-next 回归）
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC3"

# (b) 真实 Fastify + Postgres + Chromium 跨浏览器上下文读回 lecture/source/listen
#     及双向快速导航（nav-prev / nav-next < 250ms）防串写核验
#     取自 .tmp/workflow/qa-web07-r2-live.log 中的 R2_AC3_RESTORE 与 R2_AC3_FAST_NAV 行
```

**真实输出**

```text
node.exe : [WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ([WebServer] $ v... "--strictPort":String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 

Running 1 test using 1 worker

  ok 1 e2e\web07.spec.ts:47:1 › WEB-07 AC3：重入恢复讲义滚动位置、原页视图与听讲 audioMs (2.5s)

  1 passed (4.5s)
```

```text
R2_AC3_RESTORE {"outlineCheck":{"scrollerPos":"relative","sec3OffsetParentTag":"DIV","sec3OffsetParentIsScroller":true,"sec3OffsetParentClass":"scroll-area","sec3OffsetTop":612,"sec3RelRect":612,"scrollHeight":1696,"clientHeight":500},"outlineJump":{"scrollTop":596,"headingDeltaFromTop":16,"btnActive":"true"},"savedScroll":260,"restoredLectureView":"lecture","restoredScroll":260,"scrollDelta":0,"dbLecture":{"mode":"read","view":"lecture","audioMs":0,"scrollY":260,"sectionId":"sec-s1"},"restoredSourceView":"source","dbSource":{"mode":"read","view":"source","audioMs":0,"scrollY":0,"sectionId":"sec-s1"},"restoredListenView":"listen","restoredAudioMs":"15500","dbListen":{"mode":"listen","view":"listen","audioMs":15500,"scrollY":0,"sectionId":"sec-s1"}}
R2_AC3_FAST_NAV {"nAlgo":"n_algo_d9724c","nCalc":"n_calc_d9724c","scrollTopSetPrev":320,"landedAfterPrev":"n_concept_d9724c","dbAfterFastPrev":{"n_algo_d9724c":{"mode":"read","view":"lecture","audioMs":0,"scrollY":320,"sectionId":"sec-s1"}},"landedAfterNext":"n_concept_d9724c","dbAfterFastNext":{"n_calc_d9724c":{"mode":"read","view":"lecture","audioMs":0,"scrollY":410,"sectionId":"sec-s2"}}}
```

**判定**：`PASS`

### AC4

**执行命令**

```powershell
# (a) Playwright AC4 独立用例
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC4"

# (b) 组件单测（含 AC3/AC4 与缓存/设置回归）
pnpm --filter @examgraph/web exec vitest run src/views/Learn.test.ts

# (c) 真实 Fastify + Postgres + Chromium：modes[0]='visual'（默认 diagram）手动切至 practice，
#     跳转 setup 后 goBack 返回仍停留 practice（取自 R2_AC4_AND_FEEDBACK 前缀字段）
```

**真实输出**

```text
node.exe : [WebServer] $ vite "--host" "127.0.0.1" "--port" "4273" "--strictPort"
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ([WebServer] $ v... "--strictPort":String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 

Running 1 test using 1 worker

  ok 1 e2e\web07.spec.ts:97:1 › WEB-07 AC4：会话内手动切换视图后返回再进入仍停留用户选择，且“我哪里没懂”触发反馈 (646ms)

  1 passed (2.7s)
```

```text
 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/views/Learn.test.ts (6 tests) 169ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  15:49:40
   Duration  1.08s (environment 65%, tests 18%, import 13%, transform 4%)
```

```text
R2_AC4_AND_FEEDBACK {"seedStatus":200,"ac4Initial":"diagram","ac4AfterReturn":"practice","gridBefore":"220px 6px 540px 6px 260px","gridAfter":"280px 6px 480px 6px 260px",...}
```

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm schema:check` | PASS | 退出码 `0`；32 个 schema 全部一致（含 `UserStudyState`），见下方原文。 |
| `pnpm verify`（含真实 Postgres） | PASS | 退出码 `0`；lint、9 个 workspace typecheck、10 组 test（含 `apps/api` 20/20、111 passed 与 `apps/web` 24/24、137 passed；注 `packages/db` `migration.test.ts` 6 skipped 为默认环境门控）、`check:boundaries`（88 文件 0 违规）、`check:strict`、`check:strict --negative`（4 探针全中）全部通过；完整日志 `.tmp/workflow/qa-web07-r2-verify.log`。 |
| `pnpm --filter @examgraph/web test:e2e` | PASS | 退出码 `0`；`28 passed (31.4s)`，完整日志 `.tmp/workflow/qa-web07-r2-e2e.log`。 |
| 真实 Fastify + Postgres + Chromium 附加核验 | PASS（附 1 项非阻塞 P2） | AC3 双向快速导航防串写通过；跨会话 `addMisunderstood` 叠加去重/`selfcheck_failed` 保留/`dry-run` 零写入/非法 nodeId `400`/`misunderstood` 替换兼容全部通过；默认 `60/min` 限流下 8 节点 + 8 次切 tab、10 节点无切 tab、8 节点冷加载均 `count429=0`（注：10 节点 + 10 次切 tab 压力场景因双重 `POST /state` 触发 1 次非阻断 `GET /quiz` 429，见 §三）；左栏大纲 `.scroll-area` `position: relative` 精确对齐；`acknowledgePrivacy()` 保留 `aiExplainEnabled=false` 与 AI 关闭被动查看不覆盖原 `diagram`（含 `scrollY=0` 与 `260`）均通过。 |
| 公开契约 | PASS | `NodeProgress.view` 可选向后兼容（旧数据无 `view` 可解析、非法值拒绝）；`addMisunderstood` 向后兼容且既有 `misunderstood` 替换语义不变。 |
| 无密钥入库 | PASS | 扫描 24 个待提交变更文件，`SECRET_HITS_COUNT=0`。 |
| ADR-3 包边界 | PASS | `packages/schema` 13、`packages/engine` 32、`packages/docparse` 43，合计 88 文件 0 处违规。 |
| 未改动源码/测试/规格/`round1`/`INDEX.md` | PASS | 验收前后 `git status --short` 完全一致（仅新增本报告 `qa_reports/WEB-07-round2.md`）。 |

### 附加检查原文输出

**1. `pnpm schema:check`（exit 0，`.tmp/workflow/qa-web07-r2-schema-check.log`）**
```text
SCHEMA_CHECK_EXIT=0
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==
  PASS  UserStudyState         一致
全部 32 个 schema 一致
```

**2. `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`（exit 0，`.tmp/workflow/qa-web07-r2-verify.log`）**
```text
VERIFY_EXIT=0
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
packages/schema typecheck: Done
packages/media typecheck: Done
packages/docparse typecheck: Done
packages/engine typecheck: Done
packages/db typecheck: Done
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck: Done
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5)
packages/media test:       Tests  44 passed (44)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
apps/web test:  Test Files  24 passed (24)
apps/web test:       Tests  137 passed (137)
apps/api test:  Test Files  20 passed (20)
apps/api test:       Tests  111 passed (111)
 Test Files  14 passed (14)
      Tests  115 passed (115)
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 32 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

**3. `pnpm --filter @examgraph/web test:e2e`（exit 0，`.tmp/workflow/qa-web07-r2-e2e.log`）**
```text
E2E_EXIT=0
Running 28 tests using 1 worker
  ok 16 e2e\web07.spec.ts:7:1 › WEB-07 AC1：五个视图共享同一 nodeId，降级图表与未就绪音频展示占位且可继续学习 (656ms)
  ok 17 e2e\web07.spec.ts:21:1 › WEB-07 AC2：无历史进度按 modes[0] 打开视图，关闭 AI 讲解后仅留原页与练习 (1.1s)
  ok 18 e2e\web07.spec.ts:47:1 › WEB-07 AC3：重入恢复讲义滚动位置、原页视图与听讲 audioMs (2.5s)
  ok 19 e2e\web07.spec.ts:97:1 › WEB-07 AC4：会话内手动切换视图后返回再进入仍停留用户选择，且“我哪里没懂”触发反馈 (598ms)
  28 passed (31.4s)
```

**4. `addMisunderstood` 跨会话反馈、默认 `60/min` 限流与 AI 关闭被动查看（`.tmp/workflow/qa-web07-r2-live.log` + `.tmp/workflow/qa-web07-r2-ac2-and-rate.log`）**
```text
R2_AC4_AND_FEEDBACK {"seedStatus":200,"ac4Initial":"diagram","ac4AfterReturn":"practice","gridBefore":"220px 6px 540px 6px 260px","gridAfter":"280px 6px 480px 6px 260px","nCalcPenaltyBefore":0,"nAlgoPenaltyBefore":0,"okMsg1":"已记录反馈，下次二次判定难懂度 +0.25","fbAfterS1":[{"node_id":"n_calc_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}],"fbAfterS2":[{"node_id":"n_algo_1408a5","kind":"misunderstood"},{"node_id":"n_calc_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}],"fbAfterS2Dup":[{"node_id":"n_algo_1408a5","kind":"misunderstood"},{"node_id":"n_calc_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}],"elapsedText":"已用 0 分 01 秒","doneDb":["n_calc_1408a5"],"eventsCount":"4","penaltiesAfterAdd":{"nCalc":0.25,"nAlgo":0.25,"nDer":0.25},"fbAfterEmptyAdd":[{"node_id":"n_algo_1408a5","kind":"misunderstood"},{"node_id":"n_calc_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}],"dryRunStatus":200,"dryRunFlag":true,"dryConceptPenalty":0.25,"fbAfterDryRun":[{"node_id":"n_algo_1408a5","kind":"misunderstood"},{"node_id":"n_calc_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}],"badStatus":400,"fbAfterBad":[{"node_id":"n_algo_1408a5","kind":"misunderstood"},{"node_id":"n_calc_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}],"replaceStatus":200,"fbAfterReplace":[{"node_id":"n_concept_1408a5","kind":"misunderstood"},{"node_id":"n_der_1408a5","kind":"selfcheck_failed"}]}
R2_RATE_LIMIT_8NODES_8TABS {"totalApiCalls":51,"countedNon404":49,"postStateCount":22,"count429":0,"toastError":""}
R2_RATE_LIMIT_10NODES_NOTABS {"totalApiCalls":53,"countedNon404":51,"postStateCount":18,"count429":0}
R2_RATE_LIMIT_COLD {"totalApiCalls":64,"count429":0,"first429AtNode":null,"sawError":false,"statuses429":[]}
R2_RATE_LIMIT_SPA {"visitedCount":10,"elapsedMs":2893,"totalApiCalls":63,"count429":1,"statuses429":["GET /api/v1/courses/c_r2_rate_a3659d/quiz"],"sawError":false,"byRoute":{"GET /api/v1/courses/:c/state [200]":1,"GET /api/v1/courses/:c/graph [200]":1,"POST /api/v1/courses/:c/plan [200]":1,"GET /api/v1/courses/:c/audio/:node [404]":1,"GET /api/v1/courses/:c/diagrams/:node [404]":1,"GET /api/v1/courses/:c/doc-pages?docId=d_r2_rate_a3659d&page=1 [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_1_a3659d [200]":1,"GET /api/v1/courses/:c/lectures/:node [200]":10,"POST /api/v1/courses/:c/state [200]":28,"POST /api/v1/courses/:c/events [204]":9,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_2_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_3_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_4_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_5_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_6_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_7_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_8_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_9_a3659d [200]":1,"GET /api/v1/courses/:c/quiz?nodeId=n_rate_10_a3659d [429]":1}}
R2_AI_OFF_PASSIVE {"nAlgoViewShown":"source","dbAfterPassive0":{"mode":"visual","view":"diagram","audioMs":0,"scrollY":0,"sectionId":"sec-tldr"},"nCalcViewShown":"source","nCalcSourceMetrics":{"scrollTop":0,"scrollHeight":500,"clientHeight":500},"dbAfterPassive260":{"mode":"visual","view":"diagram","audioMs":0,"scrollY":260,"sectionId":"sec-s1"}}
```

**5. Schema 向后兼容、`acknowledgePrivacy()`、密钥扫描与 `git status --short`**
```text
LearnViewSchema options: ["lecture","listen","diagram","source","practice"]
Legacy no view: {"mode":"read","scrollY":120}
Legacy listen+audioMs: {"mode":"listen","audioMs":4500}
Legacy recall: {"mode":"recall"}
New source+view: {"mode":"read","view":"source","sectionId":"sec-s1","scrollY":200,"audioMs":0}
Invalid view rejected: true [
  'Invalid option: expected one of "lecture"|"listen"|"diagram"|"source"|"practice"'
]
UserStudyState mixed legacy+new progress OK: {"n1":{"mode":"read","scrollY":50},"n2":{"mode":"read","view":"source"}}
ACK_PRIVACY_BEFORE {"subject":"web_e4c0ddf39a6b4c32963bb48d5fb3d9aa","privacyAck":false,"aiExplainEnabled":false}
ACK_PRIVACY_AFTER {"subject":"web_e4c0ddf39a6b4c32963bb48d5fb3d9aa","privacyAck":true,"privacyAckAt":"2026-12-22T00:00:00.000Z","privacyAckSubject":"web_e4c0ddf39a6b4c32963bb48d5fb3d9aa","privacyAckVersion":"v1","aiExplainEnabled":false}
AI_ENABLED_AFTER false
MISMATCHES=0
BUNDLE_SHA256_NL=9abb564107b4b3789aa354708e5c56f582554eee0ad2c7bcd221d62b0ad73255
SECRET_HITS_COUNT=0
```
```text
 M apps/api/src/api03.integration.test.ts
 M apps/api/src/routes/plans.ts
 M apps/web/e2e/mock-api-server.mjs
 M apps/web/src/api/client.ts
 M apps/web/src/settings.ts
 M apps/web/src/stores/index.ts
 M apps/web/src/testing/fake-api.ts
 M apps/web/src/views/LearnView.vue
 M apps/web/src/views/SettingsView.vue
 M examgraph.md
 M packages/schema/schemas/UserStudyState.json
 M packages/schema/src/index.ts
 M packages/schema/src/user.ts
 M qa_reports/INDEX.md
?? apps/web/e2e/web07.spec.ts
?? apps/web/src/components/learn/
?? apps/web/src/lib/learn.test.ts
?? apps/web/src/lib/learn.ts
?? apps/web/src/stores/learn.ts
?? apps/web/src/views/Learn.test.ts
?? apps/web/src/views/Learn.vue
?? qa_reports/WEB-07-round1.md
```

## 八、规格疑问（可选）

- 无新增规格冲突；round 1 提出的 `misunderstood` 跨会话语义已按负责人裁决采纳方案 A（`addMisunderstood?: string[]`）并闭环。仅建议在 WEB-12/13 上线 `/audio` 与 `/diagrams` 前将 `audioMissingCourses`/`diagramMissingCourses` 改为节点级缓存，并确认是否同步清理 `Learn.vue` 每次导航重复的 `POST /state`。

## 九、结论摘要（不超过 5 行）

WEB-07 round 2 总判定为 **`PASS`**：AC1–AC4 全部通过，`schema:check`（32/32）、`pnpm verify`（含真实 Postgres，`apps/api` 111/111、`apps/web` 137/137、88 文件 0 违规）及 28 条 mock e2e 均全绿。round 1 检出的 3 项 P1 缺陷（双向 `<250ms` 快速导航 `scrollSaveTimer` 串写、跨会话 `addMisunderstood` 追加去重不丢旧行、默认 `60/min` 限流下 8 节点 + 8 次切 tab 零 429）与 2 项非阻塞缺陷（`.scroll-area` `position: relative`、`acknowledgePrivacy()` 保留 `aiExplainEnabled`）均已在真实栈独立复测闭环。非阻塞 P2 观察：`navigateNode` 与 `watch` 双重调用 `persistCurrentIfDirty()` 会每跳多发 1 次重复 `POST /state`，在 10 节点 + 10 次切 tab 压力下触发 1 次非阻断 `GET /quiz` 429（去重后可从 61 降至 52/min），建议按 §五 改进方案 A 顺手收口，并在 WEB-12/13 前将 404 媒体缓存改为节点级。
