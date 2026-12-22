# 验收报告 · WEB-07

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-07 |
| feature_title | 学习页框架：左中右三栏、五视图切换、按 `modes[0]` 决定默认视图、进度位置恢复 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T9** |
| 报告生成时间 | 2026-12-21 23:02 |
| 代码基线 | `HEAD` `af0ae2eb9ab02c37465b53086d6d1c3f5919b024` + 22 个待提交变更文件（`BUNDLE_SHA256=f7b9d47c48bea7c039aef8df591f0b3e1a8bc427e05e76bad63679efbbaae36b`；注：派工单文本中 `packages/schema/src/index.ts` 单行哈希截短为 46 位，实测完整哈希为 `25dbd40b58e8e4351ebd527c0c8575b48823d6e7076f33c88aa669a6e74e13f1`，22 文件 LF 清单 `BUNDLE_SHA256` 与派工单逐字节一致） |
| 验收方 | 独立验收子 Agent（QA-WEB07-R1） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 五视图（`lecture`/`listen`/`diagram`/`source`/`practice`）共享 `data-node-id`；真实 Fastify 404 `/audio`·`/diagrams`、202 待生成讲义、degraded 讲义均优雅展示占位或「精简版」且零 `pageerror`（证据见 §六 AC1）。 |
| AC2 | PASS | 真实引擎 `modes[0]`（`listen`/`practice`/`visual`）及 `recall` 回退、旧进度无 `view` 字段映射、设置页关闭 AI 讲解仅留「原页/练习」且刷新保持均一致（证据见 §六 AC2）。 |
| AC3 | FAIL | 常规等待 >250ms 后跨会话读回讲义 `scrollY`（偏差 `0px`）、`source` 视图及听讲 `audioMs=15500` 均正确，**但滚动节点 A 后 250ms 内点击底栏「上一节点/下一节点」切换至节点 B 时，未取消的 `scrollSaveTimer` 会把节点 A 的 `scrollY=320` 误写入节点 B 的 DB 进度记录**（期望 `0`，实际 `320`，偏差 `320px >= 50px`；证据见 §六 AC3）。 |
| AC4 | PASS | 在 `modes[0]='visual'`（默认 `diagram`）的节点手动切换至 `practice`，点击「修改目标与预算」跳转 `setup` 后浏览器返回，仍停留在 `practice`（证据见 §六 AC4）。 |

> 批次附加检查同时检出 2 项真实 Fastify + Postgres 联调阻塞/高危缺陷（`misunderstood` 跨会话提交会清空前一节点的 `api.plan_feedback` 记录；默认 `RATE_LIMIT_GENERAL=60/min` 在常规多节点浏览下触发 429 阻断学习页加载）及 1 项左栏大纲跳转 `offsetTop` 定位偏移问题，详见 §三与 §七。

## 三、通过 / 失败原因

### AC3 失败（跨节点导航触发 `scrollSaveTimer` 延迟串写）
- **期望**：离开任一节点并重入目标节点时，各节点在 `UserStudyState.progress[nodeId]` 中仅保存自身视图与滚动位置，偏差 `<50px`；未滚动的新节点 `n_calc` 的 `scrollY` 应为 `0`（或保持原值）。
- **实际**：在真实 Fastify + Postgres + Chromium 联调中，打开 `n_vis_68350dd5`（`lecture` 视图）滚动至 `scrollTop=320` 后立即点击底栏 `nav-prev` 切至 `n_calc_68350dd5`（`practice` 视图，未滚动），500ms 后查询 Postgres `api.user_study_state` 得到：
  `{"n_vis_68350dd5":{"mode":"read","view":"lecture","audioMs":0,"scrollY":320,"sectionId":"sec-s1"},"n_calc_68350dd5":{"mode":"practice","view":"practice","audioMs":0,"scrollY":320,"sectionId":"sec-tldr"}}`。
  节点 `n_calc_68350dd5` 被串写入 `scrollY: 320`，偏差 `320px`（超 `<50px` 阈值）。
- **定位**：
  - `apps/web/src/views/Learn.vue:344-347`：`handleScroll` 的 `250ms` `setTimeout` 回调未在调度时捕获 `courseId`/`nodeId`，而是在回调触发时惰性读取响应式的 `courseId.value`、`nodeId.value`（及 `buildProgressSnapshot()` 内的 `activeView.value`、`activeSectionId.value`、`audioMs.value`）。
  - `apps/web/src/views/Learn.vue:409-413`（`navigateNode`）与 `431-437`（`watch([courseId, nodeId])`）：切换节点前均未调用 `clearTimeout(scrollSaveTimer)`。
- **影响范围**：所有在滚动后 `250ms` 内通过底栏「上一节点/下一节点」或路由切换节点的用户，都会将旧节点的 `scrollY` 污染到新节点进度记录；若切回或重入新节点且页面足够长，将跳转到错误位置。
- **严重级别**：P1（进度位置恢复准确性破坏）。

### 批次附加检查缺陷 1（FAIL）：跨会话提交「我哪里没懂」覆盖删除历史 `api.plan_feedback`
- **期望**：按 `examgraph.md §6.3`，节点 A 提交「我哪里没懂」后，其 `penalty += 0.25` 持久化；在新会话对节点 B 提交「我哪里没懂」后，`api.plan_feedback` 应同时保留节点 A 与节点 B。
- **实际**：会话 1 对 `n_calc_a9dcdb8e` 提交后，`api.plan_feedback` 为 `[{"node_id":"n_calc_a9dcdb8e","kind":"misunderstood"}]`，`penalty` 从 `0` 升至 `0.25`；**新会话 2** 对 `n_algo_a9dcdb8e` 提交后，`api.plan_feedback` 变为 `[{"node_id":"n_algo_a9dcdb8e","kind":"misunderstood"}]`——**`n_calc_a9dcdb8e` 被静默删除**。
- **定位**：
  - `apps/web/src/stores/learn.ts:14,29-37`：`misunderstoodByCourse` 仅存于 Pinia 内存，新会话/刷新后初始化为空对象 `{}`。
  - `apps/web/src/views/Learn.vue:365-370`：直接将内存数组作为 `misunderstood` 传入 `POST /api/v1/courses/:id/plan`。
  - `apps/api/src/routes/plans.ts:14-15,261-265,289`：服务端将传入的 `misunderstood` 视为**全量替换集合**（先 `delete from api.plan_feedback where user_id=$1 and course_id=$2 and kind='misunderstood'`，再插入新数组）。
- **影响范围**：任何刷新页面或新会话后再次点击「我哪里没懂」的用户，均会丢失此前所有节点的「没懂」反馈及对应 `+0.25` penalty，破坏 §6.3 核心反馈回路。
- **严重级别**：P1（跨会话真实 DB 数据丢失）。

### 批次附加检查缺陷 2（FAIL）：默认限流 `60/min` 下正常浏览约 5–6 个节点即触发 HTTP 429 阻断学习页
- **期望**：学生在默认 Fastify 配置（`RATE_LIMIT_GENERAL = 60 / 60s`）下连续切换查看多个节点与视图时不应被阻断。
- **实际**：在默认 `buildServer({ pool, objectStore })` 下执行 `LIVE_AC1`（3 次冷加载 + 7 次 tab 切换）后再访问 `LIVE_AC2` 的第 2 个节点 `n_algo_9bebecdb`（累计 ~6 次冷加载），页面直接显示错误：`请求失败（429）：请求过于频繁，请稍后重试`，`learn-content` 无法渲染。
- **定位**：
  - `apps/web/src/views/Learn.vue:204-276`：每次冷加载（`page.goto`）发出 9 个请求（`GET /state`、`GET /graph`、`POST /plan`、`GET /lectures/:nodeId`、`GET /audio/:nodeId`、`GET /diagrams/:nodeId`、`GET /quiz`、`GET /doc-pages`、`POST /events`），每次切换 tab 另发 2 个请求（`POST /state` + `POST /events`）。
  - `apps/api/src/config.ts:16,33`：`RATE_LIMIT_GENERAL = 60`（每 60 秒）。
- **影响范围**：用户连续查看多个节点、刷新页面或快速切换视图时容易触发 429 并整页加载失败。
- **严重级别**：P1（默认生产配置下真实联调易触发不可用）。

### 非阻塞缺陷 / 观察
1. **左栏大纲跳转与滚动高亮 `offsetTop` 基准错位**：`apps/web/src/views/Learn.vue:598-602` 的 `.scroll-area` 未设置 `position: relative`（实测 `getComputedStyle(scroller).position === 'static'`），导致 `#sec-s3` 的 `offsetParent` 为外层 `DIV.n-layout-content n-layout n-layout--static-positioned`；实测 `sec3OffsetTop: 699`，而相对 `.scroll-area` 的真实偏移为 `612`（偏差 `+87px`），直接影响 `Learn.vue:327`（点击大纲跳段）与 `339`（滚动联动高亮）。
2. **`acknowledgePrivacy()` 未保留 `aiExplainEnabled`**：`apps/web/src/settings.ts:104-115` 重新构造 `settings` 对象时未展开 `prev?.aiExplainEnabled`，重新确认隐私告知会把已关闭的 AI 讲解开关重置为默认开启（静态代码审查发现）。
3. **「我哪里没懂」标签与补充文本未发送后端**：`apps/web/src/components/learn/LearnAuxPanel.vue:31` 触发 `submitMisunderstood(reason)`，但 `apps/web/src/views/Learn.vue:360` 忽略该参数并清空输入（按当前 D4 口径仅传 `misunderstood` 节点 ID 数组，属于契约限制，建议界面文案避免误导用户认为备注已保存）。
4. **`Learn.vue` 跨节点共享旧 `scrollY` 之外，切回 AI 关闭状态时自动覆盖原 `view`**：若用户原进度为 `diagram`，在关闭 AI 讲解后打开节点显示 `source` 并切走，`watch` 会将 `source` 持久化覆盖掉原先保存的 `diagram`（静态代码审查观察）。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22 / pnpm / Postgres 运行于 localhost:15432
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'

# 1. 复现默认限流 429（构建真实 Fastify，默认 rateLimits）与 AC1–AC4 联调
#    注：.tmp/workflow/qa-web07-live.ts 当前已临时将 rateLimits.general 调至 1000 以便跑完后续用例；
#    将第 151 行 rateLimits 移除即可稳定复现 429。
pnpm exec tsx .tmp/workflow/qa-web07-live.ts

# 2. 复现 AC3 跨节点 scrollSaveTimer 串写、AC4 真实 modes[0] 差异切换、大纲 offsetTop 与 AI 开关
pnpm exec tsx .tmp/workflow/qa-web07-live2.ts

# 3. 复现 AC1–AC4 的 mock e2e 用例（独立运行，避免与上述 4275/4276 Vite 进程并发）
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC1"
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC2"
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC3"
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC4"
```

**复现稳定性**：
- AC3 跨节点 `scrollSaveTimer` 串写：每次必现（滚动后 `<250ms` 内点击 `nav-prev` 立即复现）。
- `misunderstood` 跨会话删除旧节点：每次必现（会话 1 提交 `n_calc`，新会话 2 提交 `n_algo` 后 `api.plan_feedback` 仅剩 `n_algo`）。
- 默认限流 429：每次必现（60s 内连续访问 ~6 个节点 + 7 次 tab 切换即触发）。
- `.scroll-area` `offsetTop` 偏差：每次必现（`sec3OffsetTop=699` vs 相对值 `612`）。

**最小复现数据**：`.tmp/workflow/qa-web07-live.ts` 与 `.tmp/workflow/qa-web07-live2.ts` 内置临时 seeded 课程（结束时自动清理 `public.users` 级联数据）。

## 五、解决方案

**修复方案 A（推荐）**
1. **修复 AC3 跨节点 `scrollSaveTimer` 串写**
   - 改动文件：`apps/web/src/views/Learn.vue`
   - 改动内容：在 `handleScroll` 调度前快照 `targetCourseId`/`targetNodeId`/`snapshot`；并在 `navigateNode`、`watch([courseId, nodeId])`、`handleSelectView` 中立即清理 `scrollSaveTimer`。
   - 关键代码：
     ```ts
     function clearScrollSaveTimer(): void {
       if (scrollSaveTimer !== null) {
         clearTimeout(scrollSaveTimer);
         scrollSaveTimer = null;
       }
     }
     function handleScroll(): void {
       const scroller = scrollContainer.value;
       if (scroller === null) return;
       const scrollTop = Math.round(scroller.scrollTop);
       const snapCourse = courseId.value;
       const snapNode = nodeId.value;
       const snapView = activeView.value;
       const snapSection = activeSectionId.value;
       const snapAudioMs = audioMs.value;
       // ...高亮逻辑...
       clearScrollSaveTimer();
       scrollSaveTimer = setTimeout(() => {
         scrollSaveTimer = null;
         void persistProgress(snapCourse, snapNode, {
           view: snapView,
           mode: viewToMode(snapView),
           sectionId: snapSection,
           scrollY: scrollTop,
           audioMs: snapAudioMs,
         });
       }, 250);
     }
     ```
     在 `navigateNode` 调用 `clearScrollSaveTimer(); await persistProgress();`；在 `watch([courseId, nodeId])` 首行调用 `clearScrollSaveTimer();`（先存旧节点再切新节点）。
   - 回归风险：需确认 `onBeforeUnmount` 与 `navigateNode` 仍能落盘最后一次滚动值（因为二者均显式调用 `persistProgress()`，不会丢失）。
   - 预计工作量：0.5 小时。

2. **修复 `misunderstood` 跨会话清空旧反馈**
   - 改动文件：`apps/web/src/stores/learn.ts`、`apps/web/src/views/Learn.vue`（或 `apps/api/src/routes/plans.ts`）
   - 改动内容：优先方案为服务端/状态同步——二选一（需负责人确认是否扩公开契约）：
     - 选项 2a（不改 API 路径）：在前端 `stores/learn.ts` 用 `localStorage` 按 `(subject, courseId)` 持久化 `misunderstoodByCourse`，并在每次提交后写回；跨设备仍需服务端读回；
     - 选项 2b（推荐长期方案，涉及 API 契约需先按 `AGENTS.md §6` 报审）：新增 `addMisunderstood` 增量接口或从 `GET /courses/:id/plan` / `plan.design.judgments`（`factors.penalty` 或单独字段）读回已有反馈集合。
   - 回归风险：使用选项 2a 时若换设备/清缓存仍会触发全量替换；因此建议先报审并评估选项 2b（或在 `POST /plan` 新增增量语义字段）。
   - 预计工作量：1–2 小时。

3. **缓解默认 `RATE_LIMIT_GENERAL=60/min` 触发 429**
   - 改动文件：`apps/web/src/views/Learn.vue`、`apps/api/src/config.ts`（调整阈值需先报审）
   - 改动内容：在 `Learn.vue` 复用缓存（如 `graph`/`state`/`plan` 与课程级 `missing` 标记，避免切节点重复请求 404 的 `/audio`·`/diagrams` 以及无变更时重复 `POST /plan`），并对 `POST /events` 做轻量批量合并；同时评估 `RATE_LIMIT_GENERAL` 是否足以覆盖正常学习节奏。
   - 回归风险：缓存需按 `courseId` 隔离，防止跨课程污染。
   - 预计工作量：2 小时。

4. **顺带修复（非阻塞）**
   - `apps/web/src/views/Learn.vue:598`：`.scroll-area` 增加 `position: relative;`（修复大纲 `offsetTop` 基准错位）。
   - `apps/web/src/settings.ts:106`：`acknowledgePrivacy` 保留 `...(prev?.aiExplainEnabled === undefined ? {} : { aiExplainEnabled: prev.aiExplainEnabled })`。

**验收复跑清单**（修复后需重新执行的 AC）
- `WEB-07` AC3（含「滚动后 250ms 内切换节点」回归测试）
- `WEB-07` AC1、AC2、AC4（确认清理 timer 与请求缓存未影响视图切换与恢复）
- 批次附加检查：真实 Fastify + Postgres + Chromium 下验证跨会话 `misunderstood` 叠加不丢行、默认 `RATE_LIMIT_GENERAL` 下连续浏览 ≥8 个节点不触发 429、左栏大纲跳转 `headingDeltaFromTop ≈ 16px`

## 六、证据附录

> 每条 AC 独立执行并原文粘贴输出，不共用同一段输出。

### AC1

**执行命令**

```powershell
# (a) Playwright AC1 独立用例
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC1"

# (b) 真实 Fastify + Postgres + Chromium 核对五视图共享 nodeId、404 音频/图表占位、202 待生成讲义、degraded 讲义
#     取自 .tmp/workflow/qa-web07-live.log 中的 LIVE_AC1 行
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-web07-live.ts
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

  ok 1 e2e\web07.spec.ts:7:1 › WEB-07 AC1：五个视图共享同一 nodeId，降级图表与未就绪音频展示占位且可继续学习 (745ms)

  1 passed (3.3s)
```

```text
LIVE_AC1 {"n1":"n_calc_a9dcdb8e","tabResults":{"lecture":"lecture:n_calc_a9dcdb8e","listen":"listen:n_calc_a9dcdb8e","diagram":"diagram:n_calc_a9dcdb8e","source":"source:n_calc_a9dcdb8e","practice":"practice:n_calc_a9dcdb8e"},"listenPlaceholder":"音频尚未就绪（可继续阅读讲义或练习）。","diagramPlaceholder":"当前节点暂无图表（可继续阅读讲义、原页或练习）。","sourceText":"课件原页 · 第 1 页（d_qa07_a9dcdb8e）b1第 1 页：CIDR 使用前缀长度划分网络号与主机号。b2第 1 页：最长前缀匹配（LPM）决定数据包下一跳。b3第 1 页：/31 与 /32 边界需单独核对。","pendingBadge":"讲义生成中","pendingPlaceholder":"讲义生成中，可先切换至「原页」或「练习」继续学习。查看原页开始练习","degradedBadge":"讲义精简版","pageErrors":[],"consoleErrors":["Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)","Failed to load resource: the server responded with a status of 404 (Not Found)"]}
```

（注：6 条 console 404 对应尚未上线的 `/audio/:nodeId` 与 `/diagrams/:nodeId` 端点，3 个访问节点 × 2 端点 = 6，`pageErrors` 为空数组。）

**判定**：`PASS`

### AC2

**执行命令**

```powershell
# (a) Playwright AC2 独立用例
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC2"

# (b) 单测校验 recall 与优先级映射
pnpm --filter @examgraph/web exec vitest run src/lib/learn.test.ts

# (c) 真实 Fastify + Postgres + Chromium 核对真实引擎 modes[0]、AI 讲解开关（无 initScript 覆盖）与旧进度无 view 回退
#     取自 qa-web07-live.log（BASE_JUDGMENTS / LIVE_AC2）与 qa-web07-live2.log（SETTINGS_AI_OFF_REAL / LEGACY_MODE_FALLBACK）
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

  1 passed (3.8s)
```

```text
 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/lib/learn.test.ts (5 tests) 4ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  23:00:00
   Duration  749ms (environment 96%, import 2%, transform 1%, tests 1%, worker 1%)
```

```text
BASE_JUDGMENTS [{"nodeId":"n_concept_a9dcdb8e","modes":["listen","read"],"confusion":0.345,"penalty":0},{"nodeId":"n_calc_a9dcdb8e","modes":["practice","read"],"confusion":0.615,"penalty":0},{"nodeId":"n_algo_a9dcdb8e","modes":["visual","practice","read"],"confusion":0.675,"penalty":0},{"nodeId":"n_der_a9dcdb8e","modes":["practice","visual","read"],"confusion":0.76,"penalty":0}]
LIVE_AC2 {"initialByNode":{"n_concept_a9dcdb8e":"listen","n_calc_a9dcdb8e":"practice","n_algo_a9dcdb8e":"diagram","n_der_a9dcdb8e":"practice"},"offTabs":["原页","练习"],"offView":"practice","recallView":"lecture"}
SETTINGS_AI_OFF_REAL {"savedTxt":"已关闭 AI 讲解（学习页仅保留原页与练习）","tabsVisOff":["原页","练习"],"viewVisOff":"source","viewVisOffReload":"source","viewCalcOff":"practice"}
LEGACY_MODE_FALLBACK {"read":"lecture","listen":"listen","visual":"diagram","practice":"practice","recall":"lecture"}
```

**判定**：`PASS`

### AC3

**执行命令**

```powershell
# (a) Playwright AC3 独立用例（mock API，等待 200-450ms 后 reload）
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC3"

# (b) 真实 Fastify + Postgres + Chromium 跨浏览器上下文读回 lecture/source/listen（qa-web07-live.log LIVE_AC3）
# (c) 证伪用例：滚动 n_vis 至 320px 后立即点击 nav-prev 切至 n_calc（qa-web07-live2.log FAST_NAV_SCROLL_TIMER）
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

  ok 1 e2e\web07.spec.ts:47:1 › WEB-07 AC3：重入恢复讲义滚动位置、原页视图与听讲 audioMs (2.0s)

  1 passed (4.7s)
```

```text
LIVE_AC3 {"savedScroll":260,"outlineCheck":{"scrollerPos":"static","sec3OffsetTop":699,"sec3RectRel":612,"offsetParent":"DIV.n-layout-content n-layout n-layout--static-positioned","scrollHeight":1696,"clientHeight":500},"dbLecture":{"mode":"read","view":"lecture","audioMs":0,"scrollY":260,"sectionId":"sec-s1"},"restoredLectureView":"lecture","restoredScroll":260,"scrollDelta":0,"dbSource":{"mode":"read","view":"source","audioMs":0,"scrollY":0,"sectionId":"sec-s1"},"restoredSourceView":"source","dbListen":{"mode":"listen","view":"listen","audioMs":15500,"scrollY":0,"sectionId":"sec-s1"},"restoredListenView":"listen","restoredAudioMs":"15500"}
```

```text
FAST_NAV_SCROLL_TIMER {"nVis":"n_vis_68350dd5","nCalc":"n_calc_68350dd5","dbProgressAfterFastNav":{"n_vis_68350dd5":{"mode":"read","view":"lecture","audioMs":0,"scrollY":320,"sectionId":"sec-s1"},"n_calc_68350dd5":{"mode":"practice","view":"practice","audioMs":0,"scrollY":320,"sectionId":"sec-tldr"}}}
```

（差异说明：常规等待 >250ms 后离开并跨会话重入均通过；但在 250ms 防抖窗口内点击 `nav-prev` 切换节点时，未滚动的 `n_calc_68350dd5` 被串写入 `scrollY: 320`，与期望 `0` 偏差 `320px >= 50px`。）

**判定**：`FAIL`

### AC4

**执行命令**

```powershell
# (a) Playwright AC4 独立用例
pnpm --filter @examgraph/web exec playwright test e2e/web07.spec.ts -g "WEB-07 AC4"

# (b) 组件单测
pnpm --filter @examgraph/web exec vitest run src/views/Learn.test.ts

# (c) 真实 Fastify + Postgres + Chromium：在 modes[0]='visual'（默认 diagram）的 n_vis 上切换至 practice，
#     跳转 setup 后 goBack 返回，核对仍停留 practice（qa-web07-live2.log AC4_REAL_DIFF）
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

  ok 1 e2e\web07.spec.ts:83:1 › WEB-07 AC4：会话内手动切换视图后返回再进入仍停留用户选择，且“我哪里没懂”触发反馈 (694ms)

  1 passed (3.3s)
```

```text
 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/views/Learn.test.ts (4 tests) 142ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  23:00:02
   Duration  1.02s (environment 65%, tests 16%, import 14%, transform 5%)
```

```text
AC4_REAL_DIFF {"nVis":"n_vis_68350dd5","initialVis":"diagram","leftRoute":"setup","afterReturnView":"practice","outlineJump":{"scrollTop":559,"headingDeltaFromTop":7,"sec3OffsetTop":653}}
```

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm schema:check` | PASS | 退出码 `0`；32 个 schema 全部一致（含 `UserStudyState`），见下方原文。 |
| `pnpm verify`（含真实 Postgres） | PASS | 退出码 `0`；lint、typecheck、10 组 test（含 `apps/api` 20/20、110 passed；注 `packages/db` `migration.test.ts` 6 skipped 为默认环境门控）、`check:boundaries`（88 文件 0 违规）、`check:strict`、`check:strict --negative`（4 探针全中）全部通过；完整日志 `.tmp/workflow/qa-web07-verify.log`。 |
| `pnpm --filter @examgraph/web test:e2e` | PASS | 退出码 `0`；`28 passed (32.1s)`，完整日志 `.tmp/workflow/qa-web07-e2e.log`。 |
| 真实 Fastify + Postgres + Chromium 附加路径 | **FAIL** | 三栏拖拽调宽（`220px/260px → 297px/323px`）、底栏完成/下一节点/计时、`penalty` `0→0.25` 与延迟讲义滚动恢复均通过；但**跨会话提交 `misunderstood` 会删光前一节点 `api.plan_feedback` 行**，且**默认 `RATE_LIMIT_GENERAL=60/min` 下约 6 次冷加载即触发 HTTP 429 阻断页面**，另 `.scroll-area` `position: static` 导致 `offsetTop` 错位 `+87px`。 |
| 公开契约（`NodeProgress.view` 向后兼容） | PASS | `LearnViewSchema` 接受 5 种视图，旧数据无 `view`（`read`/`listen`/`recall`）正常 parse，非法值被拒，见 `.tmp/workflow/qa-web07-schema-compat.ts` 输出。 |
| 无密钥入库 | PASS | 扫描 22 个变更文件，`SECRET_HITS_COUNT=0`。 |
| ADR-3 包边界 | PASS | `packages/schema` 13、`packages/engine` 32、`packages/docparse` 43，合计 88 文件 0 处违规。 |
| 未改动源码/测试/规格 | PASS | 验收前后 `git status --short` 均为同一批 11 个修改 + 7 个未跟踪路径，见下方原文。 |

### 附加检查原文输出摘要

**1. `pnpm schema:check`（exit 0，完整日志 `.tmp/workflow/qa-web07-schema-check.log`）**
```text
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==
...
  PASS  UserStudyState         一致
...
全部 32 个 schema 一致
```

**2. `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`（exit 0，完整日志 `.tmp/workflow/qa-web07-verify.log`）**
```text
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck   (全部 9 个 workspace Done)
packages/schema test:  Test Files  2 passed (2)   / Tests  85 passed (85)
packages/media test:   Test Files  5 passed (5)   / Tests  44 passed (44)
packages/docparse test: Test Files 17 passed (17) / Tests 192 passed (192)
packages/db test:      Test Files  1 passed | 1 skipped (2) / Tests 38 passed | 6 skipped (44)
packages/engine test:  Test Files 14 passed (14)  / Tests 207 passed (207)
packages/agent test:   Test Files 16 passed (16)  / Tests 129 passed (129)
apps/web test:         Test Files 24 passed (24)  / Tests 135 passed (135)
packages/eval test:    Test Files  6 passed (6)   / Tests  32 passed (32)
apps/api test:         Test Files 20 passed (20)  / Tests 110 passed (110)
root vitest:           Test Files 14 passed (14)  / Tests 115 passed (115)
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

**3. `pnpm --filter @examgraph/web test:e2e`（exit 0，完整日志 `.tmp/workflow/qa-web07-e2e.log`）**
```text
Running 28 tests using 1 worker
...
  ok 16 e2e\web07.spec.ts:7:1 › WEB-07 AC1：五个视图共享同一 nodeId，降级图表与未就绪音频展示占位且可继续学习 (703ms)
  ok 17 e2e\web07.spec.ts:21:1 › WEB-07 AC2：无历史进度按 modes[0] 打开视图，关闭 AI 讲解后仅留原页与练习 (1.2s)
  ok 18 e2e\web07.spec.ts:47:1 › WEB-07 AC3：重入恢复讲义滚动位置、原页视图与听讲 audioMs (2.0s)
  ok 19 e2e\web07.spec.ts:83:1 › WEB-07 AC4：会话内手动切换视图后返回再进入仍停留用户选择，且“我哪里没懂”触发反馈 (630ms)
...
  28 passed (32.1s)
```

**4. `NodeProgress.view` 向后兼容校验（exit 0）**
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
```

**5. 真实 Fastify + Postgres + Chromium 附加输出（`LIVE_AC4_AND_EXTRAS` / `LIVE_SCROLL_RACE` / 默认限流 429）**
```text
LIVE_AC4_AND_EXTRAS {"beforeView":"practice","leftRoute":"setup","afterReturnView":"practice","gridBefore":"220px 6px minmax(0px, 1fr) 6px 260px","gridAfter":"297px 6px minmax(0px, 1fr) 6px 323px","okMsg":"已记录反馈，下次二次判定难懂度 +0.25","fbAfterN1":[{"node_id":"n_calc_a9dcdb8e","kind":"misunderstood"}],"n1PenaltyBefore":0,"n1PenaltyAfter":0.25,"penaltyDelta":0.25,"elapsedText":"已用 0 分 00 秒","nextNodeId":"n_algo_a9dcdb8e","doneDb":["n_calc_a9dcdb8e"],"eventsCount":32,"fbAfterN3NewSession":[{"node_id":"n_algo_a9dcdb8e","kind":"misunderstood"}],"pageErrors":[]}
LIVE_SCROLL_RACE {"raceScrollTop":260,"dbAfterRace":{"mode":"read","view":"lecture","audioMs":0,"scrollY":260,"sectionId":"sec-s1"}}
```
默认限流实测（移除测试脚本的 `rateLimits` 覆盖后）：
```text
AC2_DEBUG_BODY n_algo_9bebecdb ... 请求失败（429）：请求过于频繁，请稍后重试
AC2_DEBUG_ERRS {"pageErrors":[],"consoleErrors":[...,"Failed to load resource: the server responded with a status of 429 (Too Many Requests)"]}
```

**6. `SECRET_SCAN` 与 `git status --short`**
```text
SECRET_HITS_COUNT=0
```
```text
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
?? apps/web/e2e/web07.spec.ts
?? apps/web/src/components/learn/
?? apps/web/src/lib/learn.test.ts
?? apps/web/src/lib/learn.ts
?? apps/web/src/stores/learn.ts
?? apps/web/src/views/Learn.test.ts
?? apps/web/src/views/Learn.vue
```

## 八、规格疑问（可选）

- 疑问：`examgraph.md §6.3` 描述「我哪里没懂」包含输入框 + 3 个预设标签，但当前 D4 口径复用 `POST /api/v1/courses/:id/plan` 的 `misunderstood: string[]`（仅节点 ID，且是**全量替换集合**而非增量追加），前端也无 GET 接口回填已存 `api.plan_feedback`。
- 建议：项目负责人裁决是否允许 (a) 在 `apps/api` 新增读回或增量提交 `misunderstood` 的契约（并明确 tag/note 是否丢弃或入库），以及 (b) 是否放宽默认 `RATE_LIMIT_GENERAL = 60/min` 或要求前端做课程级缓存。
- 需裁决方：项目负责人（参考 `docs/handoff.md §五/§十一`）。

## 九、结论摘要（不超过 5 行）

WEB-07 round 1 总判定为 **`FAIL`**：AC1/AC2/AC4 通过，`pnpm verify`、`schema:check` 与 28 条 mock e2e 均全绿，但真实 Fastify + Postgres + Chromium 联调检出 3 项可稳定复现的 P1 缺陷：（1）**AC3 FAIL**：滚动后 250ms 内切换节点会导致 `scrollSaveTimer` 把旧节点 `scrollY` 串写进新节点 DB 进度；（2）**跨会话 `misunderstood` 数据丢失**：内存集合提交触发服务端全量替换，删掉此前节点的 `api.plan_feedback` 记录；（3）**默认 60/min 限流阻断**：每次冷加载发出 9 个请求，浏览约 6 个节点即触发 HTTP 429。另有非阻塞缺陷：`.scroll-area` 缺少 `position: relative` 导致大纲 `offsetTop` 偏移 `+87px`，以及 `acknowledgePrivacy()` 未保留 `aiExplainEnabled`。请开发方按 §五 修复后开 round 2 复验。
