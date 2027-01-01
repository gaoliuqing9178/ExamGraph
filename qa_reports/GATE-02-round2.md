# 验收报告 · GATE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | `GATE-02` |
| feature_title | T9 验今日任务→讲义→练习→完成/自检→重排（§11.2 检查点 2） |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-22 / T9** |
| 报告生成时间 | 2026-12-22 23:12（CST） |
| 代码基线 | 分支 `dev`；HEAD `c4a64a06d84b05d315be6d176871d8239541b641` + 工作区 24 文件（22 个已修改 tracked + 2 个新增 untracked：`data/reports/gate02-human-walkthrough-2026-12-22.md`、`qa_reports/GATE-02-round1.md`）；派工单 `BUNDLE_SHA256=459f3af19ce68dccfc2811c0476f1628bdea28cec0c8411f14154dfe51e2b622`；独立复算 `RECOMPUTED_SHA256=7b6409742736c7686b9385a9e9e1182746c9b3e96c3e9ccbcd7758100b6c2c61`（按排序相对路径 + 内容拼接计算，口径与派工单不同仅作本轮唯一性留痕） |
| 验收档位与裁剪条件 | **正常模式**（未采用 `examgraph.md §11.2` 检查点 2 裁剪；`WEB-11` 全验确认、改类型、反向、删除及成环拦截） |
| 验收方 | Independent QA Verifier（全新上下文独立子代理，未参与实现，与 round 1 不同会话） |
| 判定 | **FAIL** |

> [!NOTE]
> 本轮独立验收在真实 Postgres（`localhost:15432`）+ 独立高位端口 Fastify（`127.0.0.1:4374`，**默认 `RATE_LIMIT_GENERAL = 60/min`，无覆写**）+ Vite（`127.0.0.1:4373`）+ 无头 Chromium（Playwright）栈上使用 `data/presets/tcpip-routing-2026/` 与 `.tmp/workflow/agent08/lectures.json`（`parsePptx` 实时解析 178 页 `doc_pages` + 原 PDF 作 `renderPdfKey`）完成。未读取 `.tmp/workflow/gate02-*` 与 `.tmp/workflow/s8fix-shots/`，未修改任何源码/预置/测试断言/规格；结束前已关闭临时服务并清理临时数据库行与对象目录。

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 人工凭据 `data/reports/gate02-human-walkthrough-2026-12-22.md` 虽具备真实人类声明人（GLQ）、日期（2026/12/22）与三节点耗时（10/9/13 分钟），但**原文明确报告「练习」标签出现未捕获错误、「开始自检」未展开题目、「这是实际操作中最明确的阻塞」且仅完成 1 个节点**（缺修复后复走凭据）；另在当前候选基线独立复现 `n-router`→`n-ipv4-address`→`n-admin-distance` 时，虽 `?selfcheck=1` 与练习面板已正常渲染，但关闭仍在渲染的 PDF 证据抽屉仍触发未捕获 `pageerror: "Worker was terminated"`，且练习页中栏滚动容器存在底部文字裁切。详见 §六 AC1。 |
| AC2 | **FAIL** | 主动触发 429 时的显式错误提示/重试按钮、429 媒体不污染缓存、PDF 证据抽屉蓝框高亮（`rgb(37, 99, 235)`，2 框）及全媒体缺失课程兜底「查看原页」（1229 字符）均已通过；但在**默认 `RATE_LIMIT_GENERAL = 60/min`** 真实栈下，SPA 连续遍历 **24 节点主线（180 min/天）**四视图共发 91 次受限 `/api/v1/` 请求，触发 **31 次 HTTP 429、8/24 I10 违例**（`n-multicast-basics` 至 `n-ipv4-header` 讲义与原页同时报错）；对比 **17 节点主线（120 min/天）**仍发 61 次受限请求，第 17 节点 `n-tcpip-stack` `GET /doc-pages` 触发 **1 次 HTTP 429**。详见 §六 AC2。 |
| AC3 | **PASS** | `Plan.vue` 与 `Learn.vue`「标记完成」覆盖 `target=60/80/90` 与 `prevP=0.95` 共 8 组边界 100% 符合 `§4.8`（API 与 Postgres 双一致）；自检通过（`0.40→0.85`、`0.90→0.90`）、自检失败（`0.85→0.50` 移出 `done` 并落库 `selfcheck_failed`）、跳过（Plan/Learn 两路均零写）全部通过；跨路由返回 `/plan` 的 `lastDiff` 横幅可见且与独立 diff 一致，详情行区分「提前/顺延」，D8 超预算锁定任务（29 分钟 > 净容量 27 分钟）完整保留并告警。详见 §六 AC3。 |
| AC4 | **PASS** | 正常档（无 `§11.2` 裁剪）实测 `confirm`、`setType`（hard→soft）、`reverse`、`delete` 四项操作及成环拒绝均 `dry-run` 零写入、86–95 ms 重排、重载持久化与 `buildEffectiveGraph`（59→58 边）完全一致；`Graph.vue` 章级（8/8）与节级（7/7）`.node-title` 均 `clientHeight=17, scrollHeight=17, flexShrink="0", clippedCount=0`，目视清晰可读。详见 §六 AC4。 |

### Checkpoint 汇总（`qa_template.md §4.3`）

1. **通关条件逐条列出（`feature_list.json` `GATE-02.acceptance`）**：
   - `AC1`：连续学完 3 个节点全程无阻断（手动走查；录屏或分步截图）→ **FAIL**
   - `AC2`：非空主线的每个任务都有至少一种实际可用的学习方式（I10）（逐个打开主线节点的讲义、音频或原页，另测媒体缺失时的兜底）→ **FAIL**
   - `AC3`：完成和自检驱动掌握度更新与后续重排（自检通过、失败、跳过；对照服务端 `p`、`done`、旧/新计划和今日已开始任务）→ **PASS**
   - `AC4`：边编辑在所选档位真实可用（确认、删除边后重载并核对有效图和重排；正常档另验反向/改类型，记录负责人采用的裁剪条件）→ **PASS**
2. **本周期（T9）全部 feature 判定分布**（来源：`feature_list.json`）：
   - T9 共 6 项：`WEB-07`（`done`）、`WEB-08`（`done`）、`WEB-09`（`done`）、`WEB-10`（`done`）、`WEB-11`（`done`）、`GATE-02`（`todo` / **本轮 round 2 FAIL**）。
   - T9 分布：PASS **5** 项 / FAIL **1** 项 / BLOCKED **0** 项（全量 69 项现状：`done=55`、`todo=14`）。
3. **降级决策建议（`examgraph.md §11.2`）**：
   - 边编辑 4 项动作与画布标题修复已全部 `PASS`，**不触发 §11.2 画布裁剪**。
   - 阻塞集中在 `AC2`（默认 `60/min` 下连续遍历主线节点仍超额触发 429）与 `AC1`（人工凭据报告了练习/自检阻塞且缺修复后人工复走确认、PDF 抽屉销毁 worker 抛未捕获异常）。建议保持 **L0/正常档**，修复后复验 `GATE-02` round 3。
4. **不做的事**：本报告不夹带新功能需求。

## 三、通过 / 失败原因

### AC1 失败（人工凭据原文报告阻塞且未做修复后复走 + 现场仍复现 `Worker was terminated`）
- **期望**：按 `feature_list.json` `GATE-02` AC1 与 `qa_template.md §3.5`，人工走查凭据须真实、前后一致、确认全程无阻断并完成 3 个节点；同时真实栈复现 GLQ 提到的 3 节点（`n-router`、`n-ipv4-address`、`n-admin-distance`）、`?selfcheck=1` 与练习 tab 不得出现未捕获 `pageerror`。
- **实际**：
  1. **人工凭据审阅（`data/reports/gate02-human-walkthrough-2026-12-22.md`）**：
     - 要素核对：声明人 `GLQ`（真实人类，非开发/验收 Agent）、日期 `2026/12/22`（T9）、三节点耗时（约 10 分钟 / 9 分钟 / 13 分钟）。
     - **致命矛盾与未解除阻塞**：文首虽写「全程无阻断」，但声明人原文明确写道：
       - 「学习页有“练习”标签，但点击时出现未捕获错误，练习内容没有正常展示；“开始练习”入口也不总是明显或可用。因此这次没能完整体验答题流程。完成任务后出现的“开始自检”提示是另一个入口，但按钮操作也没有实际展开题目。」
       - 「3. 修复练习标签及自检按钮的点击行为。 这是实际操作中最明确的阻塞。」
       - 「此次只完成了 Administrative distance 一项，没有把其他任务标完。」
     - 该凭据未在当前候选代码（`preferPractice` 优先级修复后）重新复走签认。按 `qa_template.md §3.2/§3.5`，不得忽视人类报告的阻塞或伪造修复后人工复走结论。
  2. **当前候选代码真实栈复现结果**：
     - 三节点练习 tab 均已正常渲染 `practice-panel`（`n-router`：0 inline / 0 selfcheck / 3 open；`n-ipv4-address`：1 inline / 0 selfcheck / 3 open；`n-admin-distance`：0 inline / 1 selfcheck / 3 open）；
     - `n-admin-distance` 已有 `progress.view='lecture'` 时，从 Plan Toast 点击「开始自检」跳转 `?selfcheck=1` 可正确覆盖已存进度，落到 `tab-practice` 并展开 `q-028-admin-distance`（`planSelfcheckJump.activeTab = "tab-practice"`，`savedPlusSelfcheckDirect.activeTab = "tab-practice"`），`afterAdminDistanceState.p = 0.85`；
     - **但仍捕获真实未捕获异常**：在 `n-admin-distance` 环节出现 `newPageErrors: ["Worker was terminated"]`（`totalPageErrors: ["Worker was terminated"]`）；
     - **附带视觉缺陷（P2）**：`ac1-04b-n-admin-distance-practice.png`、`ac1-06-selfcheck-jump.png` 与 `ac3-selfcheck-fail.png` 中学习页中栏滚动容器底部将「开放自检」首行文字与「自检未通过，掌握度调整至 0.50…」横幅**从字形中部水平裁切**，下方留有空白。
- **定位**：
  - 人工凭据文件：`data/reports/gate02-human-walkthrough-2026-12-22.md:11,38-39,42,48`
  - PDF worker 未捕获异常：`apps/web/src/components/EvidenceDrawer.vue:265-291,333-342,589,631`（在 `ac1-02b-n-router-drawer.png` 抽屉仍显示「正在渲染 PDF 页面…」时关闭抽屉，调用 `destroyPdfDoc()` → `prevTask?.destroy()` 终止 worker，在途 `task.promise` 抛出未捕获 `Worker was terminated`）
- **影响范围**：人工 AC1 闭环签收不完整；用户快速开关 PDF 证据抽屉时会触发控制台未捕获异常；练习与自检提示在 900px 视口出现半行裁切。
- **严重级别**：P0（阻断 `GATE-02` AC1）。

### AC2 失败（默认 `60/min` 限流下 SPA 遍历主线仍超额触发 HTTP 429，24 节点主线 8/24 I10 违例）
- **期望**：在负责人裁决维持的 `RATE_LIMIT_GENERAL = 60/min` 默认配置下，通过 SPA 连续打开主线全部唯一节点并切换四视图（`lecture`/`listen`/`diagram`/`source`），每项至少有 1 种可用学习方式，**违例为 `0`**，不应撞上限流使后段节点同时丢失讲义与原页。
- **实际**：
  - **24 节点主线（`budgetMinutes: [180, 180, 180]`，53 秒内完成）**：共记录 `totalApiRequests = 95`（其中 3 个 `/src/api/*` + 1 个免限流签名 `/api/v1/files/*`，**实际计入 `general` 限流桶 91 次**）：
    - `GET /lectures/:nid`：24 次
    - `GET /doc-pages`：25 次
    - `POST /state`：28 次（`navigateNode` 每次切节点无条件 `persistCurrentIfDirty` + 超过 900ms 防抖再发）
    - `GET /quiz`：3 次（推荐模式为 `practice` 的节点触发）
    - `POST /events`：3 次；`GET /state`：2；`GET /graph`：2；`POST /plan`：1；`GET /audio`：1；`GET /diagrams`：1；`GET /pdf-info`：1
    - 结果：**`rateLimit429Count = 31`**，**节点 #17–#24（8/24 = 33.3%）`lectureError: true` 且 `sourceErr: true`，`violationsCount = 8`**（`n-multicast-basics`、`n-subnet-mask`、`n-router`、`n-igmp-mld`、`n-encapsulation`、`n-vrrp`、`n-tcpip-stack`、`n-ipv4-header`）。
  - **17 节点主线对比（`budgetMinutes: [120, 120, 120]`，31 秒内完成，与 round 1 任务数一致）**：**计入限流桶 61 次**（`GET /lectures`: 17、`GET /doc-pages`: 18、`POST /state`: 17、`POST /events`: 1、其余 8）→ **`rateLimit429Count = 1`**（第 17 节点 `n-tcpip-stack` 的 `GET /doc-pages` 返回 429，`sourceErr: true`，仅因第 60 次刚好是 `lecture` 才侥幸 `violationsCount: 0`）。
  - **已修复项（确认有效）**：429 时不再伪装「生成中 / 暂无原页布局数据」，`lecture-error`、`source-error`、`quiz-error` 均显式报错并附重试按钮；`listen` 与 `diagram` 429 文案显式提示失败且**不污染** `audioMissingCourses`/`diagramMissingCourses` 缓存（`refetchedAudioAfter429Cleared: true`、`refetchedDiagramAfter429Cleared: true`）；PDF 证据抽屉蓝框高亮准确；全媒体缺失兜底课程点击「查看原页」可读 1229 字符。
- **定位**：
  - `apps/web/src/views/Learn.vue:866-871`（`navigateNode` 每次切节点无条件调 `persistCurrentIfDirty` → `POST /state`，未判断当前节点进度是否真实变更）
  - `apps/web/src/views/Learn.vue:536-545,587-589,483-509`（切换至 `source` 逐节点单发 `GET /doc-pages`，`loadLectureFor` 逐节点单发 `GET /lectures/:nid`，单节点 3 请求 × 20+ 节点在 1 分钟内必然突破 `RATE_LIMIT_GENERAL = 60`）
  - `apps/web/src/components/learn/LearnViewContent.vue:92-99,130-132,194-200`（附带观察：`listen`/`diagram` 错误态缺少重试按钮；`quiz-error` 显示时下方仍渲染「当前节点暂无客观随堂题」）
- **影响范围**：任何在 1 分钟内连续浏览 ≥17 个主线节点并切视图的用户都会撞上 429，24 节点主线后 1/3 节点讲义与原页双双加载失败。
- **严重级别**：P0（阻断 `GATE-02` AC2）。

### AC3、AC4 通过说明
- AC3 全部边界（`Plan.vue` 与 `Learn.vue` 完成度四组边界、自检三态、跨路由 `lastDiff` 横幅、「提前/顺延」详情文言、D8 超预算锁定任务）达成。
- AC4 正常档 4 种边编辑动作、成环拒绝、重载持久化、`buildEffectiveGraph` 与 `Graph.vue` 章/节卡片 `.node-title` 完整可见全部达成。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Docker postgres:16-alpine (localhost:15432)
cd H:\ExamGraph

# 1. 批次附加检查（需提前启动 Docker postgres:15432）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm lint; pnpm typecheck; pnpm test; pnpm check:boundaries; pnpm check:strict; pnpm check:strict --negative
pnpm schema:check; pnpm --filter @examgraph/web build; pnpm --filter @examgraph/eval test; pnpm engine11:sensitivity; pnpm --filter @examgraph/web test:e2e

# 2. 注入主金标预置课程（50 节点/59 边/50 讲义/50 题/178 页 doc_pages + 原 PDF）及全媒体缺失兜底课程
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts seed

# 3. 另开两终端启动独立高位端口服务（API 无 rateLimits 覆写，默认 60/min）
# 终端 A（API）：
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:QA_API_PORT='4374'
pnpm exec tsx .tmp/workflow/qa-gate02-r2/serve-api.ts
# 终端 B（Web）：
$env:VITE_API_PROXY='http://127.0.0.1:4374'
pnpm --filter @examgraph/web dev --host 127.0.0.1 --port 4373 --strictPort

# 4. 逐项独立复现（每次重测限流窗口前重启终端 A）
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts reset; node .tmp/workflow/qa-gate02-r2/verify-ac1.mjs
# （重启终端 A）
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts reset; node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs mainline
# （重启终端 A）
node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs cache429
node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs fallback
node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs active429
# （重启终端 A）
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts reset; $env:QA_BUDGET_MIN='120'; node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs mainline
# （重启终端 A）
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs part1
# （重启终端 A）
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs part2
# （重启终端 A）
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs part3; node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs caseF
# （重启终端 A）
node .tmp/workflow/qa-gate02-r2/verify-ac4.mjs; pnpm exec tsx .tmp/workflow/qa-gate02-r2/check-ac4-effective.ts

# 5. 停止服务并清理临时数据
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts cleanup
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts verify-cleanup
```

**复现稳定性**：AC2 在 24 节点主线（180 min/天）稳定必现 `31 × 429`、`8/24` 违例；在 17 节点主线（120 min/天）稳定触碰第 61 次请求返回 `429`。AC1 的 `Worker was terminated` 在抽屉仍显示「正在渲染 PDF 页面…」时关闭抽屉复现（本轮 1/1 出现）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,quiz.json,source/TCPIP_Concepts_and_IP_Routing_2026_enUS.{pptx,pdf}}` + `.tmp/workflow/agent08/lectures.json` + `data/reports/gate02-human-walkthrough-2026-12-22.md`。

## 五、解决方案

**修复方案 A（推荐，不改变 `RATE_LIMIT_GENERAL = 60/min` 裁决）**

1. **修复 AC2（把每节点请求数从 ~3 次压到 ≤1 次）**
   - 改动文件：`apps/web/src/views/Learn.vue`（lines 536–545, 587–589, 760–766, 866–871）、可选 `apps/web/src/stores/learn.ts` 与 `apps/api/src/routes/courses.ts` / `lectures.ts`
   - 改动内容：
     - 在 `Learn.vue` 为进度变更维护 `dirtyProgressNodes: Set<string>`；`navigateNode` 的 `persistCurrentIfDirty` 仅在用户真实切换视图/滚动/音频播放后才发 `POST /state`，或在离开课程/`pagehide` 时批量合并提交（直接消灭 **17–28 次/分钟**的 `POST /state`）；
     - 课程级一次性预取或按需批量读取（如在进入学习页前或首次切入时通过单个可选接口获取课程内全部讲义索引 / 常用页，或在 `Learn.vue` 增加本地 `docPage` 批量缓存）——仅消除冗余 `POST /state` 后 24 节点主线可从 91 次降至 ~63 次，叠加批量读取讲义/原页可降至 **< 20 次/分钟**，彻底远离 `60/min` 阈值；
     - 顺手优化：`LearnViewContent.vue` 在 `quizError !== ''` 时隐藏「当前节点暂无客观随堂题」占位；给 `listen`/`diagram` 错误态补充重试按钮。
   - 回归风险：须验证 `WEB-07` 切节点/重入恢复滚动位置与视图持久化不丢。
   - 预计工作量：2–3 小时。

2. **修复 AC1 发现的 `Worker was terminated` 与练习页裁切，并补齐修复后人工复走凭据**
   - 改动文件：`apps/web/src/components/EvidenceDrawer.vue`（lines 265–291, 333–342, 589, 631）、`apps/web/src/views/Learn.vue`（中栏滚动容器 CSS 高度）
   - 改动内容：
     - 在 `EvidenceDrawer.vue` 的 `ensurePdfLoaded` / `renderCurrentPdfPage` 中捕获 `prevTask.destroy()` 引发的 worker 取消/终止异常（判断 `loadedPdfUrl !== url` 或 `error.message.includes('Worker was terminated')` / `RenderingCancelledException` 时静默忽略），确保快速关闭抽屉零 `pageerror`；
     - 修正 `Learn.vue` 中栏 `.learn-scroll-container` 的 Flex/height 布局，使底部边界与左右栏及底栏对齐，不再从字形中部裁切；
     - 修复 AC1/AC2 后，由真实人类（GLQ 或另一位非开发/非验收人类）在最新候选代码上**重新完整走完 3 个节点（含切换练习 tab、点击「开始自检」完成答题并标记全部 3 个节点完成）**，出具新的走查声明文件（保留旧文件不覆盖）。
   - 回归风险：重跑 `WEB-08`、`WEB-09`、`WEB-15` E2E。
   - 预计工作量：1 小时（不含人工复走）。

**验收复跑清单**
- `GATE-02` round 3：AC1（修复后人工走查新凭据 + 3 节点与 PDF 抽屉零 `pageerror`）、AC2（24 节点与 17 节点主线默认 `60/min` 零 429 零违例 + 429 错误 UX + 缓存不污染 + 兜底）。
- 关联回归：`WEB-07`、`WEB-08`、`WEB-09`、`WEB-15`。

## 六、证据附录

### AC1（人工凭据审计 + 真实栈三节点与 `?selfcheck=1` 复现）

**人工凭据审计（`data/reports/gate02-human-walkthrough-2026-12-22.md`）**

```text
- 声明人：GLQ（真实人类，非开发 Agent、非验收 Agent）
- 日期：2026/12/22（对应进度日 T9）
- 走查节点：n-router（约 10 分钟）、n-ipv4-address（约 9 分钟）、n-admin-distance（约 13 分钟）
- 关键原文摘录（与文首“全程无阻断”矛盾）：
  > 学习页有“练习”标签，但点击时出现未捕获错误，练习内容没有正常展示；“开始练习”入口也不总是明显或可用。因此这次没能完整体验答题流程。完成任务后出现的“开始自检”提示是另一个入口，但按钮操作也没有实际展开题目。
  > 此次只完成了 Administrative distance 一项，没有把其他任务标完。
  > 3. 修复练习标签及自检按钮的点击行为。 这是实际操作中最明确的阻塞。
```

**执行命令（独立复现 GLQ 3 节点 + `?selfcheck=1`）**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts reset; node .tmp/workflow/qa-gate02-r2/verify-ac1.mjs *> .tmp/workflow/qa-gate02-r2/ac1.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r2/ac1.log -Encoding utf8; exit $ec
```

**真实输出**（退出码 `0`）

```text
[reset] done
{
  "ac": "GATE-02-AC1-TECH-REPRO",
  "planTaskCount": 10,
  "day1Tasks": [
    {
      "id": "n-admin-distance:core",
      "nodeId": "n-admin-distance",
      "minutes": 15
    }
  ],
  "nodeReports": [
    {
      "nodeId": "n-router",
      "activeTabBefore": "tab-lecture",
      "lectureTextLen": 1458,
      "coverageBadge": "原文覆盖 80%",
      "lectureErr": null,
      "drawerInfo": {
        "mode": "精准框选",
        "bboxCount": 0,
        "pageIndicator": "第 13 / 178 页"
      },
      "activeTabAfter": "tab-practice",
      "hasPracticePanel": true,
      "inlineCards": 0,
      "selfcheckCards": 0,
      "openSelfcheckCount": 3,
      "quizErr": null,
      "practicePlaceholder": "当前节点暂无客观随堂题，可先用下方开放自检自查或前往课程诊断微测。\n\n前往诊断微测",
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    },
    {
      "nodeId": "n-ipv4-address",
      "activeTabBefore": "tab-listen",
      "lectureTextLen": 1288,
      "coverageBadge": null,
      "lectureErr": null,
      "drawerInfo": {
        "mode": "精准框选",
        "bboxCount": 2,
        "pageIndicator": "第 55 / 178 页"
      },
      "activeTabAfter": "tab-practice",
      "hasPracticePanel": true,
      "inlineCards": 1,
      "selfcheckCards": 0,
      "openSelfcheckCount": 3,
      "quizErr": null,
      "practicePlaceholder": null,
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    },
    {
      "nodeId": "n-admin-distance",
      "activeTabBefore": "tab-lecture",
      "lectureTextLen": 2040,
      "coverageBadge": "原文覆盖 80%",
      "lectureErr": null,
      "drawerInfo": {
        "mode": "精准框选",
        "bboxCount": 2,
        "pageIndicator": "第 109 / 178 页"
      },
      "activeTabAfter": "tab-practice",
      "hasPracticePanel": true,
      "inlineCards": 0,
      "selfcheckCards": 1,
      "openSelfcheckCount": 3,
      "quizErr": null,
      "practicePlaceholder": "当前节点暂无客观随堂题，可先用下方开放自检自查或前往课程诊断微测。\n\n前往诊断微测",
      "newPageErrors": [
        "Worker was terminated"
      ],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    }
  ],
  "planSelfcheckJump": {
    "url": "http://127.0.0.1:4373/c/qa_g2r2_main/learn/n-admin-distance?selfcheck=1",
    "activeTab": "tab-practice",
    "hasSelfcheckSection": true,
    "selfcheckCards": 1,
    "openSelfcheckCount": 3
  },
  "savedPlusSelfcheckDirect": {
    "url": "http://127.0.0.1:4373/c/qa_g2r2_main/learn/n-admin-distance?selfcheck=1",
    "activeTab": "tab-practice",
    "selfcheckCards": 1
  },
  "afterAdminDistanceState": {
    "p": 0.85,
    "source": "completed",
    "updatedAt": "2026-12-22T14:58:13.550Z"
  },
  "totalApiCalls": 91,
  "status429Count": 0,
  "totalPageErrors": [
    "Worker was terminated"
  ],
  "totalConsoleErrors": [
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)"
  ]
}
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r2/ac1-02-n-router-initial.png`：中文讲义完整渲染，`原文覆盖 80%`，右栏证据区/关联真题/术语表/「我哪里没懂」齐全。
- `.tmp/workflow/qa-gate02-r2/ac1-02b-n-router-drawer.png`：第 13/178 页证据抽屉处于「正在渲染 PDF 页面…」，右侧 `sp2`/`sp4` 蓝色高亮。
- `.tmp/workflow/qa-gate02-r2/ac1-03b-n-ipv4-address-practice.png`：显示数值填空随堂卡（`模板生成`）及 3 条完整可见的开放自检。
- `.tmp/workflow/qa-gate02-r2/ac1-04-n-admin-distance-initial.png`：中文讲义正常渲染，左侧大纲高亮「什么是 Administrative distance」。
- `.tmp/workflow/qa-gate02-r2/ac1-04b-n-admin-distance-practice.png`：显示 `What does a lower administrative distance mean?`（`AI 双通道核验`），**底部「开放自检（不判分 · L0 口头自查）」下方文本行被水平裁切截断**。
- `.tmp/workflow/qa-gate02-r2/ac1-05-plan-selfcheck-toast.png`：计划页更新横幅 `移出：n-admin-distance:core`，右下角 Toast 显示 `想花 1 分钟做 2 道题确认真会了吗？[开始自检][先跳过]`。
- `.tmp/workflow/qa-gate02-r2/ac1-06-selfcheck-jump.png`：点击「开始自检」后成功进入练习 tab 并展开 `n-admin-distance` 自检题（同 `ac1-04b` 存在底部文本半行裁切）。

**判定**：`FAIL`

---

### AC2（默认 `60/min` 限流主线 24 节点 & 17 节点遍历 + 主动 429 + 缓存不污染 + 全媒体缺失兜底）

**执行命令（主测：180 min/天 = 24 唯一主线节点）**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts reset; node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs mainline *> .tmp/workflow/qa-gate02-r2/ac2-mainline.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r2/ac2-mainline.log -Encoding utf8; exit $ec
```

**真实输出（退出码 `0`，节选顶部汇总与全部 8 条 violations）**

```text
[reset] done
{
  "ac": "GATE-02-AC2-MAINLINE",
  "mainlineTaskCount": 24,
  "uniqueMainlineNodes": 24,
  "checkedCount": 24,
  "violationsCount": 8,
  "violations": [
    { "index": 17, "nodeId": "n-multicast-basics", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 18, "nodeId": "n-subnet-mask", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 19, "nodeId": "n-router", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 20, "nodeId": "n-igmp-mld", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 21, "nodeId": "n-encapsulation", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 22, "nodeId": "n-vrrp", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 23, "nodeId": "n-tcpip-stack", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false },
    { "index": 24, "nodeId": "n-ipv4-header", "lectureReady": false, "lectureError": true, "lecturePending": false, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": false }
  ],
  "totalApiRequests": 95,
  "countsByStatus": { "200": 61, "204": 1, "404": 2, "429": 31 },
  "countsByEndpoint": {
    "GET /src/api/client.ts": 1,
    "GET /src/api/errors.ts": 1,
    "GET /src/api/sse.ts": 1,
    "GET /api/v1/courses/:id/state": 2,
    "GET /api/v1/courses/:id/graph": 2,
    "POST /api/v1/courses/:id/plan": 1,
    "GET /api/v1/courses/:id/audio/:nid": 1,
    "GET /api/v1/courses/:id/diagrams/:nid": 1,
    "GET /api/v1/courses/:id/lectures/:nid": 24,
    "GET /api/v1/courses/:id/doc-pages": 25,
    "GET /api/v1/courses/:id/documents/tcpip-2026-pptx/pdf-info": 1,
    "GET /api/v1/files/eyJjb3Vyc2VJZCI6InFhX2cycjJfbWFpbiIsImRvY0lkIjoidGNwaXAtMjAyNi1wcHR4IiwiZXhwIjoxNzk3OTUxODI3LCJ2YXJpYW50IjoicmVuZGVyIn0.4lbqstwdwOgitnUBA4qhMTSRayG3NRNmxmkFyKlUBMo": 1,
    "POST /api/v1/courses/:id/state": 28,
    "POST /api/v1/courses/:id/events": 3,
    "GET /api/v1/courses/:id/quiz": 3
  },
  "rateLimit429Count": 31
}
```

（完整 JSON 存 `.tmp/workflow/qa-gate02-r2/ac2-mainline.log`。）

**执行命令（对比：120 min/天 = 17 唯一主线节点）**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/workflow/qa-gate02-r2/seed.ts reset; $env:QA_BUDGET_MIN='120'; node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs mainline *> .tmp/workflow/qa-gate02-r2/ac2-mainline-120.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r2/ac2-mainline-120.log -Encoding utf8; exit $ec
```

**真实输出**（退出码 `0`，节选汇总与节点 #17）

```text
  "mainlineTaskCount": 17,
  "uniqueMainlineNodes": 17,
  "checkedCount": 17,
  "violationsCount": 0,
  "totalApiRequests": 65,
  "countsByStatus": { "200": 61, "204": 1, "404": 2, "429": 1 },
  "rateLimit429Count": 1,
  "drawerEvidenceCheck": {
    "nodeId": "n-internetwork",
    "mode": "精准框选",
    "pageIndicator": "第 6 / 178 页",
    "bboxCount": 2,
    "bboxSample": [
      { "cls": "bbox-rect", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)" },
      { "cls": "bbox-rect", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)" }
    ]
  },
  ... #17: { "index": 17, "nodeId": "n-tcpip-stack", "lectureReady": true, "sourceErr": true, "sourceMissing": false, "sourceLen": 45, "i10Pass": true }
```

**执行命令（429 媒体不污染缓存 / 全媒体缺失兜底 / 主动 429 显式错误）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs cache429 *> .tmp/workflow/qa-gate02-r2/ac2-cache429.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r2/ac2-cache429.log -Encoding utf8
node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs fallback *> .tmp/workflow/qa-gate02-r2/ac2-fallback.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r2/ac2-fallback.log -Encoding utf8
node .tmp/workflow/qa-gate02-r2/verify-ac2.mjs active429 *> .tmp/workflow/qa-gate02-r2/ac2-active429-clean.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r2/ac2-active429-clean.log -Encoding utf8
```

**真实输出**（退出码均为 `0`）

```text
{
  "ac": "GATE-02-AC2-MEDIA-429-NO-CACHE-POLLUTION",
  "listenOn429": "音频加载失败（可能触发限流），可稍后重试或继续阅读讲义。",
  "diagramOn429": "图表加载失败（可能触发限流），可稍后重试或继续阅读讲义。",
  "refetchedAudioAfter429Cleared": true,
  "refetchedDiagramAfter429Cleared": true,
  "node3AudioCalls": 0,
  "node3DiagramCalls": 0
}
{
  "ac": "GATE-02-AC2-FALLBACK",
  "initialTab": "tab-lecture",
  "hasPlaceholder": true,
  "hasError": false,
  "lecturePlaceholder": "讲义生成中，可先切换至「原页」或「练习」继续学习。\n\n查看原页\n开始练习",
  "sourceTextLen": 1229,
  "fallbackUsable": true,
  "pageErrors": []
}
{
  "ac": "GATE-02-AC2-ACTIVE429",
  "burst": { "count": 50, "hit429": true },
  "lecture": { "lectureErrText": "讲义加载失败：请求过于频繁（HTTP 429），无法加载讲义，请稍后重试。\n\n重试加载讲义\n查看原页\n开始练习", "lectureHasRetry": true, "lectureDisguisedPending": false },
  "source": { "sourceErrText": "原页加载失败：请求过于频繁（HTTP 429），无法加载原页，请稍后重试。\n\n重试加载原页", "sourceHasRetry": true, "sourceDisguisedMissing": false },
  "quiz": { "quizErrText": "练习加载失败：请求过于频繁（HTTP 429），无法加载练习，请稍后重试。\n\n重试加载练习", "quizHasRetry": true },
  "cold429": { "loadError": "请求失败（429）：请求过于频繁，请稍后重试" },
  "pageErrors": [],
  "consoleErrorsCount": 8
}
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r2/ac2-evidence-drawer-bbox.png`：PDF 第 6/178 页清晰渲染，蓝框高亮 `sp2` 与 `sp9`，右侧原文块同步高亮。
- `.tmp/workflow/qa-gate02-r2/ac2-node1-source.png`：原页 `sp2`/`sp11` 等块列表清晰展示。
- `.tmp/workflow/qa-gate02-r2/ac2-node-last-source.png`：第 24 节点顶部弹 `请求失败（429）`，讲义 Tab 显示 `加载失败`，主区显示红框 `原页加载失败：请求过于频繁（HTTP 429）` + `重试加载原页`。
- `.tmp/workflow/qa-gate02-r2/ac2-429-lecture-error.png`、`ac2-429-quiz-error.png`：显式错误与重试按钮清晰可见（另见 `quiz-error` 下方仍残留「当前节点暂无客观随堂题」提示）。
- `.tmp/workflow/qa-gate02-r2/ac2-fallback-lecture.png`、`ac2-fallback-source.png`：全媒体缺失兜底课程点击「查看原页」成功显示 `qa_fb_pptx` 第 6 页块列表。

**判定**：`FAIL`

---

### AC3（`Plan.vue`/`Learn.vue` 完成度 8 组边界 + 自检三态 + 跨路由 `lastDiff` + D8 超预算锁定）

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs part1 *> .tmp/workflow/qa-gate02-r2/ac3-part1.log; Get-Content .tmp/workflow/qa-gate02-r2/ac3-part1.log -Encoding utf8
# （重启 API 获干净限流窗）
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs part2 *> .tmp/workflow/qa-gate02-r2/ac3-part2.log; Get-Content .tmp/workflow/qa-gate02-r2/ac3-part2.log -Encoding utf8
# （重启 API 获干净限流窗）
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs part3 *> .tmp/workflow/qa-gate02-r2/ac3-part3.log; Get-Content .tmp/workflow/qa-gate02-r2/ac3-part3.log -Encoding utf8
node .tmp/workflow/qa-gate02-r2/verify-ac3.mjs caseF *> .tmp/workflow/qa-gate02-r2/ac3-caseF.log; Get-Content .tmp/workflow/qa-gate02-r2/ac3-caseF.log -Encoding utf8
```

**真实输出（退出码均为 `0`，完整日志存 `.tmp/workflow/qa-gate02-r2/ac3-*.log`）**

```text
GATE-02-AC3-PART1-PLAN-COMPLETE:
- plan_target60_prevDefault: expectedP=0.7, actual={p:0.7,source:"completed"}, db={p:0.7,source:"completed"}, inDone=true, matchesSpec48=true
  bannerHeading: "计划已更新：新增 3 项、顺延 4 项、移出 4 项"
  detailLines: 提前 (第2天→第1天, 第3天→第2天) / 顺延 (第1天→第2天) 均与 independentDiff 一致
- plan_target80_prevDefault: expectedP=0.85, actual={p:0.85,source:"completed"}, db={p:0.85,source:"completed"}, inDone=true, promptVisible=true, promptGoneAfterSkip=true, matchesSpec48=true
- plan_target90_prevDefault: expectedP=0.92, actual={p:0.92,source:"completed"}, db={p:0.92,source:"completed"}, inDone=true, matchesSpec48=true
- plan_target80_prevP0.95: expectedP=0.95, actual={p:0.95,source:"completed"}, db={p:0.95,source:"completed"}, inDone=true, matchesSpec48=true

GATE-02-AC3-PART2-LEARN-COMPLETE:
- learn_target60_prev0.30: expectedP=0.7, actual={p:0.7,source:"completed"}, db={p:0.7,source:"completed"}, inDone=true, matchesSpec48=true
- learn_target80_prev0.30: expectedP=0.85, actual={p:0.85,source:"completed"}, db={p:0.85,source:"completed"}, inDone=true, matchesSpec48=true
- learn_target90_prev0.30: expectedP=0.92, actual={p:0.92,source:"completed"}, db={p:0.92,source:"completed"}, inDone=true, matchesSpec48=true
- learn_target80_prev0.95: expectedP=0.95, actual={p:0.95,source:"completed"}, db={p:0.95,source:"completed"}, inDone=true, matchesSpec48=true

GATE-02-AC3-PART3-SELFCHECK:
- pass_from_0.4: "自检通过，掌握度已提升至 0.85。", actual={p:0.85,source:"completed"}, inDone=true, ok=true
- pass_from_0.9: "自检通过，掌握度已提升至 0.90。", actual={p:0.9,source:"completed"}, inDone=true, ok=true
- fail_from_0_85: "自检未通过，掌握度调整至 0.50，已移出已完成并触发重排。", actual={p:0.5,source:"completed"}, inDoneAfter=false, feedbackRows=[{"node_id":"n-dns","kind":"selfcheck_failed"}], crossRouteBannerVisible=true,
  crossRouteBannerText="计划已更新：新增 2 项、顺延 1 项、移出 1 项\n新增：n-ipv6-header:core（IPv6 header and extension headers）· 第 2 天 · 29 分钟 · +1.8 分\n新增：n-protocol-port:core（Protocol numbers and port numbers）· 第 3 天 · 15 分钟 · +1.4 分\n顺延：n-multicast-basics:core（IP multicast basics）· 第 2 天 21 分钟 → 第 3 天 21 分钟\n移出：n-subnet-mask:core（Subnets and subnet masks）· 第 3 天 · 42 分钟"
- skip_in_learn: msg="已跳过本节点自检，掌握度与计划不变。", pAfter=0.65, inDoneAfter=true, feedbackRows=[], gradeCallsAfterSkip=0, planCallsAfterSkip=0

GATE-02-AC3-CASEF-D8-LOCKED:
- longTask: { "id": "n-ipv6-header:core", "nodeId": "n-ipv6-header", "minutes": 29 }, lockedAttrBefore="true"
- shrinkBudgetMinutes=30, shrinkNetCapacity=27, shrunkPlanStatus=200, exactPreserved=true, totalTasksAfterShrink=1
- serverWarnings: ["已锁定任务超过当日容量，已保留且该日不再新增任务"]
- uiWarnings: ["已锁定任务超过当日容量，已保留且该日不再新增任务"]
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r2/ac3-plan-complete-banner.png`：横幅精确显示 `新增 2 项、顺延 3 项、移出 2 项`，详情行准确区分「提前」与「顺延」，右下角 Toast 完整可见。
- `.tmp/workflow/qa-gate02-r2/ac3-selfcheck-fail.png`：自检未通过提示与解析正常渲染（底部黄色汇总条在 900px 视口被中栏滚动容器水平裁切半行）。
- `.tmp/workflow/qa-gate02-r2/ac3-plan-cross-route-lastdiff.png`：从学习页自检失败返回 `/plan` 后 `lastDiff` 横幅完整呈现，与 `independentDiff` 100% 一致。
- `.tmp/workflow/qa-gate02-r2/ac3-caseF-overbudget-locked.png`：黄色告警与 `IPv6 header and extension headers`（`已锁定`，29 分钟）清晰可见。

**判定**：`PASS`

---

### AC4（正常档 4 种边编辑 + 成环拦截 + 有效图 + 章/节标题可见性）

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r2/verify-ac4.mjs *> .tmp/workflow/qa-gate02-r2/ac4.log; Get-Content .tmp/workflow/qa-gate02-r2/ac4.log -Encoding utf8
pnpm exec tsx .tmp/workflow/qa-gate02-r2/check-ac4-effective.ts *> .tmp/workflow/qa-gate02-r2/ac4-eff.log; Get-Content .tmp/workflow/qa-gate02-r2/ac4-eff.log -Encoding utf8
```

**真实输出**（两命令退出码均为 `0`）

```text
{
  "ac": "GATE-02-AC4",
  "mode": "normal (no §11.2 trimming)",
  "ch1Id": "ch1-general-routing",
  "chapterTitleSummary": { "total": 8, "minClientHeight": 17, "minRectHeight": 13.86, "clippedCount": 0 },
  "nodeTitleSummary": { "total": 7, "minClientHeight": 17, "minRectHeight": 18.06, "clippedCount": 0 },
  "actions": [
    { "action": "confirm", "edgeId": "e-n-internetwork-n-l2-switch-hard", "dryRunZeroWrite": true, "plansBefore": 1, "plansAfter": 2, "banner": "计划已重排（95 ms）：确认先修边（n-internetwork → n-l2-switch），预计分 46.85", "persistedEdit": { "action": "confirm" } },
    { "action": "setType", "edgeId": "e-n-l2-switch-n-router-hard", "typeBefore": "硬依赖", "dryRunZeroWrite": true, "banner": "计划已重排（92 ms）：切换为软依赖（n-l2-switch → n-router），预计分 48.21", "persistedEdit": { "action": "setType", "type": "soft" } },
    { "action": "reverse", "edgeId": "e-n-router-n-distance-vector-hard", "dryRunZeroWrite": true, "banner": "计划已重排（86 ms）：反向边方向（n-router → n-distance-vector），预计分 45.94", "persistedEdit": { "action": "reverse" } },
    { "action": "delete", "edgeId": "e-n-router-n-link-state-hard", "dryRunZeroWrite": true, "banner": "计划已重排（91 ms）：删除边（n-router → n-link-state），预计分 45.94", "persistedEdit": { "action": "delete" } }
  ],
  "cycleReject": {
    "attempted": "n-l2-switch -> n-internetwork",
    "cycleAlertText": "无法应用编辑：检测到循环依赖 n-internetwork→n-l2-switch→n-internetwork（Internetwork heterogeneity→Bridges and Layer 2 switches→Internetwork heterogeneity）",
    "zeroPlansWritten": true,
    "zeroEditsWritten": true
  },
  "persistedAfterReloadMatches": true,
  "pageErrors": []
}
{
  "rawEdgeCount": 59,
  "effectiveEdgeCount": 58,
  "deletedAbsentInEffective": true,
  "reversedFlipped": [{ "id": "e-n-router-n-distance-vector-hard", "orig": "n-router->n-distance-vector", "next": "n-distance-vector->n-router", "flipped": true }],
  "typeChangedMatches": [{ "id": "e-n-l2-switch-n-router-hard", "expectedType": "soft", "actualType": "soft", "ok": true }],
  "confirmedPresent": true
}
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r2/ac4-01-chapter-view.png`：8 章聚合卡片标题全部清晰可见，无纵向压缩。
- `.tmp/workflow/qa-gate02-r2/ac4-02-ch1-nodes-initial.png`：ch1 全部 7 张节级卡片标题清晰完整可读（长英文仅水平省略）。
- `.tmp/workflow/qa-gate02-r2/ac4-03-after-confirm.png`、`ac4-04-after-reverse.png`、`ac4-05-after-delete.png`、`ac4-06-cycle-rejected.png`：确认徽章、拓扑重排（`Distance-vector` 移至 `Routers` 上游）、删除与成环红字告警/Toast 均清晰准确。

**判定**：`PASS`

## 七、批次附加检查（共同基线全量存档）

| 检查项 | 结果 | 证据（日志位于 `.tmp/workflow/qa-gate02-r2/`） |
|--------|------|-----------------------------------------------|
| `pnpm lint` | **PASS** (`exit=0`) | `lint.log`（无错误） |
| `pnpm typecheck` | **PASS** (`exit=0`) | `typecheck.log`（全部 workspace `Done`） |
| `pnpm test` (`EXAMGRAPH_PG_TEST=1`, `:15432`) | **PASS** (`exit=0`) | `test.log`：124 passed + 1 skipped (125) files；1124 passed + 6 skipped (1130) tests（下附明细） |
| `pnpm check:boundaries` | **PASS** (`exit=0`) | `check-boundaries.log`：扫描 88 个文件，0 处违规 |
| `pnpm check:strict` | **PASS** (`exit=0`) | `check-strict.log`：`PASS  根 tsconfig 无错误` |
| `pnpm check:strict --negative` | **PASS** (`exit=0`) | `check-strict-neg.log`：4 类反例全部 `PASS` |
| `pnpm schema:check` | **PASS** (`exit=0`) | `schema-check.log`：`全部 32 个 schema 一致` |
| `pnpm --filter @examgraph/web build` | **PASS** (`exit=0`) | `web-build.log`：`✓ built in 813ms` |
| `pnpm --filter @examgraph/eval test` | **PASS** (`exit=0`) | `eval-test.log`：`Test Files 6 passed (6) / Tests 32 passed (32)` |
| `pnpm engine11:sensitivity` | **PASS** (`exit=0`) | `engine11-sensitivity.log`：`稳健必学 7 / 边界摇摆 6 / 稳健暂缓 37`（34.311 ms） |
| `pnpm --filter @examgraph/web test:e2e` | **PASS** (`exit=0`) | `web-e2e.log`：`33 passed (36.5s)` |
| 公开契约 / ADR-3 / 无密钥入库 | **PASS** | `git diff` 未改公开 schema/API 路径/包导出；`check-boundaries` 0 违规；密钥正则扫描零命中 |

`pnpm test` 逐包汇总原文（去 ANSI）：

```text
packages/schema test:  Test Files  2 passed (2) / Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5) / Tests  44 passed (44)
packages/db test:  Test Files  1 passed | 1 skipped (2) / Tests  38 passed | 6 skipped (44)
packages/docparse test:  Test Files  17 passed (17) / Tests  192 passed (192)
packages/engine test:  Test Files  14 passed (14) / Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16) / Tests  133 passed (133)
apps/web test:  Test Files  28 passed (28) / Tests  163 passed (163)
packages/eval test:  Test Files  6 passed (6) / Tests  32 passed (32)
apps/api test:  Test Files  21 passed (21) / Tests  115 passed (115)
root scripts/: Test Files  14 passed (14) / Tests  115 passed (115)
```

> 注：`packages/db` 的 `migration.test.ts`（6 条）读取 `DATABASE_URL`（默认 `:5432`）而非 `EXAMGRAPH_TEST_DATABASE_URL`（`:15432`），故在本机跳过。

## 八、规格疑问（可选）

- 疑问：本轮 `GATE-02` AC1 人工走查凭据 `data/reports/gate02-human-walkthrough-2026-12-22.md` 文首写「全程无阻断」，但正文明确记录练习 tab 出现未捕获错误、「开始自检」未展开题目、只完成 1 个节点，且疑似采集于 `preferPractice` 修复前。
- 建议：请在修复 AC2 与 `EvidenceDrawer.vue` 的 `Worker was terminated` 后，由真实人类重新完整走完 3 个节点并提交新的签字凭据（注明对应基线或时间），避免新旧报告口径混淆。
- 需裁决方：项目负责人。

## 九、结论摘要

`GATE-02` round 2 总判定为 **`FAIL`**（AC1 `FAIL`、AC2 `FAIL`、AC3 `PASS`、AC4 `PASS`）；批次附加检查 11/11 全绿。`AC3`（§4.8 完成度四组边界、跨路由 `lastDiff`、D8 锁定）与 `AC4`（正常档 4 种边编辑、成环拦截、画布章/节标题可见性）已完全修复通过。但默认 `60/min` 限流下 SPA 遍历 24 节点主线仍触发 31 次 429 与 8/24 I10 违例（17 节点主线亦在第 61 次请求触发 1 次 429），且 AC1 人工凭据报告了练习/自检阻塞并缺修复后复走凭据、现场仍复现 `EvidenceDrawer` `Worker was terminated`。请按 §五修复后提交 `GATE-02` round 3 复验。
