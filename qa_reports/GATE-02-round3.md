# 验收报告 · GATE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | `GATE-02` |
| feature_title | T9 验今日任务→讲义→练习→完成/自检→重排（§11.2 检查点 2） |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-23 / T9**（T9 复验） |
| 报告生成时间 | 2026-12-23 19:52（CST） |
| 代码基线 | 分支 `dev`；HEAD `c4a64a06d84b05d315be6d176871d8239541b641` + 工作区 35 文件（29 个已修改 tracked + 6 个新增 untracked：`apps/api/src/gate02-batch.integration.test.ts`、`data/reports/gate02-human-walkthrough-2026-12-22.md`、`data/reports/gate02-human-walkthrough-r3-2026-12-23.md`、`qa_reports/AGENT-08-round3.md`、`qa_reports/GATE-02-round1.md`、`qa_reports/GATE-02-round2.md`）；派工单 `BUNDLE_SHA256=9d8b62d1560a659df941320f9ffce5d9c50f0ab19dfbae9cff1f22535094b92c` |
| 验收档位与裁剪条件 | **正常模式**（未采用 `examgraph.md §11.2` 检查点 2 裁剪；`WEB-11` 全验确认、改类型、反向、删除及成环拦截；负责人已批 Option A 最小只读批量接口，保持 `RATE_LIMIT_GENERAL = 60/min` 不变） |
| 验收方 | Independent QA Verifier（全新上下文独立子代理，未参与实现，与 round 1/2 不同会话） |
| 判定 | **FAIL** |

> [!NOTE]
> 本轮独立验收在真实 Postgres（`localhost:15432`）+ 独立高位端口 Fastify（`127.0.0.1:4474`，**默认 `RATE_LIMIT_GENERAL = 60/min`，无任何覆写**）+ Vite（`127.0.0.1:4473`）+ 无头 Chromium（Playwright）栈上使用 `data/presets/tcpip-routing-2026/`（`parsePptx` 实时解析 178 页 `doc_pages` + 原 PDF 作 `renderPdfKey`）与 `.tmp/workflow/agent08/lectures.json` 完成。未读取或采信 `.tmp/workflow/gate02-*` / `.tmp/workflow/s8fix-shots/`，未修改任何源码、预置数据、测试断言或规格；结束前已停止临时服务并清理临时数据库行与对象目录。

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 新人工复走凭据 `data/reports/gate02-human-walkthrough-r3-2026-12-23.md` 经 `qa_template.md §3.5` 审计合规有效，900px 视口中栏滚动裁切已修复，3 节点练习 tab 与 `?selfcheck=1` 均正常；但**在 PDF 渲染中立即关闭证据抽屉仍稳定抛出未捕获 `pageerror: "Worker was terminated"`**（2 个独立脚本先后复现并抓到 `pdf.worker.min.mjs` 线程内 `ensureNotTerminated ← onFailure` 堆栈）。详见 §六 AC1。 |
| AC2 | **PASS** | 在**默认 `RATE_LIMIT_GENERAL = 60/min`** 真实栈下，SPA 连续遍历 **24 节点主线（180 min/天）**四视图（`lecture`/`listen`/`diagram`/`source`）仅发出 40 次 API 请求（计入限流桶 **39** 次，`GET /lectures=1`、`GET /doc-pages=1`），**`rateLimit429Count=0`、`violationsCount=0`**；批量只读接口 `gate02-batch.integration.test.ts`（1/1）及 HTTP 实打、主动 429 错误 UX 与重试（`quiz-error` 时不再显示「当前节点暂无客观随堂题」）、429 媒体不污染缓存、PPTX 证据抽屉蓝框高亮及全媒体缺失兜底「查看原页」（1229 字符）全部通过。详见 §六 AC2。 |
| AC3 | **PASS** | `Plan.vue` 与 `Learn.vue`「标记完成」覆盖 `target=60/80/90` 与 `prevP=0.95` 共 8 组边界 100% 符合 `§4.8`；自检通过（`0.40→0.85`、`0.90→0.90`）、失败（`0.85→0.50` 移出 `done`，独立核验 `api.plan_feedback` 落库 `selfcheck_failed`）、跳过（零写入）；跨路由返回 `/plan` `lastDiff` 横幅与详情行「提前」标签准确；D8 超预算锁定任务（29 分钟 > 净容量 27 分钟）完整保留并输出服务端与 UI 告警。详见 §六 AC3。 |
| AC4 | **PASS** | 正常档（无 `§11.2` 裁剪）实测 `confirm`、`setType`（hard→soft）、`reverse`、`delete` 4 项操作均 `dryRunZeroWrite: true`、30–38 ms 重排、重载持久化与 `buildEffectiveGraph`（59→58 边）一致；成环拒绝显示完整环路径且零写入；`Graph.vue` 章级（8/8）与 ch1 节级（7/7）`.node-title` 均 `clientH=17, scrollH=17, flexShrink="0", clippedCount=0`。详见 §六 AC4。 |

### Checkpoint 汇总（`qa_template.md §4.3`）

1. **通关条件逐条列出（`feature_list.json` `GATE-02.acceptance`）**：
   - `AC1`：连续学完 3 个节点全程无阻断（手动走查；录屏或分步截图）→ **FAIL**
   - `AC2`：非空主线的每个任务都有至少一种实际可用的学习方式（I10）（逐个打开主线节点的讲义、音频或原页，另测媒体缺失时的兜底）→ **PASS**
   - `AC3`：完成和自检驱动掌握度更新与后续重排（自检通过、失败、跳过；对照服务端 `p`、`done`、旧/新计划和今日已开始任务）→ **PASS**
   - `AC4`：边编辑在所选档位真实可用（确认、删除边后重载并核对有效图和重排；正常档另验反向/改类型，记录负责人采用的裁剪条件）→ **PASS**
2. **本周期（T9）全部 feature 判定分布**（来源：`feature_list.json`）：
   - `WEB-07` / `WEB-08` / `WEB-09` / `WEB-10` / `WEB-11` 已归档为 `done`；`GATE-02` 为 `todo`（**本轮 round 3 FAIL**）。
   - T9 分布：PASS **5** 项 / FAIL **1** 项 / BLOCKED **0** 项。
3. **降级决策建议（`examgraph.md §11.2`）与连续 3 轮 FAIL 升级提醒（`qa_template.md §4.2`）**：
   - AC2（默认 `60/min` 限流）、AC3（掌握度与重排）、AC4（正常档边编辑与画布标题）已全部 `PASS`，**无需触发 §11.2 画布裁剪**。
   - **`GATE-02` AC1 已连续 3 轮 FAIL**（round 1：旧人工走查未齐备；round 2：旧人工凭据含阻塞 + `Worker was terminated` + 900px 裁切；round 3：**人工凭据已齐备且 900px 裁切已修，仅剩 `EvidenceDrawer.vue` 的 `Worker was terminated` WebWorker 线程异常**）。按 `qa_template.md §4.2` 与 `AGENTS.md §3.5`，建议负责人聚焦裁决/跟进 `EvidenceDrawer.vue` 生命周期修复方案后，仅需定向复验 `GATE-02` AC1（round 4）即可闭环。
4. **不做的事**：本报告不夹带新功能需求。

## 三、通过 / 失败原因

### AC1 失败（在 PDF 渲染中立即关闭证据抽屉仍抛出未捕获 WebWorker 线程异常 `Worker was terminated`）
- **期望**：按派工单 AC1 复现要求，人工复走凭据合规且在真实栈连续操作 3 节点、练习 tab、`?selfcheck=1` 以及**在 PDF 渲染中立即关闭证据抽屉**时，无 `Worker was terminated` 未捕获 `pageerror`，且 900px 视口中栏滚动容器无文字裁切。
- **实际**：
  1. **已通过子项**：
     - **人工复走凭据审计（`data/reports/gate02-human-walkthrough-r3-2026-12-23.md`）**：声明人 `GLQ`（真实人类，非开发/验收 Agent）、日期 `2026-12-23`、3 节点（`Routers and Layer 3 forwarding`、`IPv4 addressing and CIDR`、`Administrative distance`）均已完成并在计划页不再出现、耗时约 5 分钟、主观感受真实明确（指出 3 节点客观题/开放自检题型不一致）；GLQ 亦如实说明未从计划页 Toast 点到「开始自检」（因在学习页完成并返回计划页不触发 `Plan.vue` 的 Toast，符合当前实现）而是通过 `?selfcheck=1` 直接进入确认自动展开练习页；旧记录 `data/reports/gate02-human-walkthrough-2026-12-22.md`（SHA256 `0F9D51A3...`）原样保留未被新文件（SHA256 `A0BC00AB...`）覆盖。
     - **900px 视口中栏滚动裁切**：已修复。`ac1-3c-n-admin-distance-practice-top.png`、`ac1-4-selfcheck-direct.png` 与 `ac3-selfcheck-fail.png` 均完整展示 3 条开放自检与黄色「自检未通过…」横幅（`scrollerClientH: 716, scrollerBottom: 850`）。
     - **3 节点练习 tab 与 `?selfcheck=1`**：3 节点全部正常渲染并完成落库（`doneIncludesAllThree: true`，三节点均 `p=0.85, source="completed"`）；`progress.view='lecture'` 时直跳 `?selfcheck=1` 正确落在 `tab-practice` 并展开自检题。
  2. **失败子项（2 次独立复现证伪）**：
     - 在 `verify-ac1.mjs` 中，`n-admin-distance` 第 0 次打开证据抽屉且 `renderingMidFlight: true` 后立即关闭，产生 **`newPageErrors: ["Worker was terminated"]`**（`totalPageErrors: ["Worker was terminated"]`）。
     - 在专门抓栈脚本 `repro-worker-sweep.mjs` 中，于 `d=80ms` 延迟关抽屉时精确复现并捕获堆栈：
       - `name: "Error"`，`message: "Worker was terminated"`
       - `stack`: `Error: Worker was terminated\n    at ensureNotTerminated (http://127.0.0.1:4473/@fs/H:/ExamGraph/node_modules/.pnpm/pdfjs-dist@5.4.624/node_modules/pdfjs-dist/build/pdf.worker.min.mjs:28:976862)\n    at onFailure (http://127.0.0.1:4473/@fs/H:/ExamGraph/node_modules/.pnpm/pdfjs-dist@5.4.624/node_modules/pdfjs-dist/build/pdf.worker.min.mjs:28:977651)`
       - `UNHANDLED_REJECTIONS: []`（**并非主线程 Promise rejection**）。
- **定位**：
  - `apps/web/src/components/EvidenceDrawer.vue:282,287`（`destroyPdfDoc()` 每次关抽屉均调用 `await prevDoc?.destroy(); await prevTask?.destroy();` 终止 pdf.js WebWorker）
  - `apps/web/src/components/EvidenceDrawer.vue:324-331,346-350,425`（本轮新增的 `isPdfTerminationError` 仅包裹主线程 `task.promise` 与 `renderTask.promise` 的 `try/catch`，无法捕获 WebWorker 线程内部 `onFailure → ensureNotTerminated` 抛出的未捕获 `Error`）
  - `apps/web/src/components/EvidenceDrawer.vue:581-596,599-605`（`observeStage()` 的 `ResizeObserver` 在 80ms 定时触发 `renderCurrentPdfPage()`，与关抽屉触发的 `destroyPdfDoc()` 产生竞态——`repro-worker-sweep.mjs` 恰在 `d=80ms` 命中）
- **影响范围**：用户打开证据抽屉后在 PDF 渲染或 `ResizeObserver` 80ms 重绘窗口内关闭抽屉，会向浏览器抛出未捕获的 `Worker was terminated` 运行时异常。
- **严重级别**：P0（直接违背派工单 AC1 复现要求，阻断 `GATE-02` AC1）。

### AC2、AC3、AC4 通过说明与非阻断附注
- AC2：默认 `RATE_LIMIT_GENERAL = 60/min` 下 24 节点主线 4 视图遍历仅消耗 39 次受限请求（`0 × 429`、`0` 违例），批量只读接口、429 错误 UX 与重试、429 不污染媒体缓存、PPTX 证据蓝框高亮、全媒体缺失兜底全部通过。
  - **附注（P3，非阻断）**：`GET /api/v1/courses/:id/doc-pages?docId=...&pages=1,,2` 因 `apps/api/src/routes/courses.ts:366` 过滤空 token 返回 `200 { pages: [1, 2] }` 而非 400（不影响安全与正常批量调用）；`ac2-429-quiz-error.png` 显示 `quiz-error` 时「当前节点暂无客观随堂题」已正确隐藏，仅保留空标题 `随堂练习（usage = inline）`；全媒体缺失兜底课程（无计划无资产）打开后默认初始 tab 为 `tab-listen`（讲义徽章显示「生成中」），手动切换至讲义 tab 可见「查看原页」按钮并正常读取 1229 字符。
  - **附注（人工凭据文本差异，非阻断）**：`data/reports/gate02-human-walkthrough-r3-2026-12-23.md` 元信息行仍写「49/50 中文讲义」，而 `AGENT-08` round 4 AC1 实测 `.tmp/workflow/agent08/lectures.json` 为 50/50 含中文；声明人原文未提及该数字，不影响凭据真实性。
- AC3：`Plan.vue`/`Learn.vue` 8 组完成度边界、自检三态、跨路由 `lastDiff`、Postgres `api.plan_feedback`（`selfcheck_failed`）及 D8 超预算锁定全部达成。
- AC4：正常档 4 项边编辑动作、`dryRunZeroWrite`、30–38 ms 重排、重载持久化、`buildEffectiveGraph`（59→58 边）、成环拒绝及章/节标题零裁切全部达成。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Postgres 16 (localhost:15432)
cd H:\ExamGraph

# 1. 批次附加检查
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm lint; pnpm typecheck; pnpm test; pnpm check:boundaries; pnpm check:strict; pnpm check:strict --negative
pnpm schema:check; pnpm --filter @examgraph/web build; pnpm --filter @examgraph/eval test; pnpm engine11:sensitivity; pnpm --filter @examgraph/web test:e2e

# 2. 注入临时验收课程（qa_g2r3_main / qa_g2r3_fb / qa_g2r3_owner / qa_g2r3_other）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-gate02-r3/seed.ts seed
pnpm exec tsx .tmp/workflow/qa-gate02-r3/fix-fb-node.ts

# 3. 另开两终端启动独立高位端口服务（API 严格使用默认 RATE_LIMIT_GENERAL = 60/min）
# 终端 A（API）：
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:QA_API_PORT='4474'
pnpm exec tsx .tmp/workflow/qa-gate02-r3/serve-api.ts
# 终端 B（Web）：
$env:VITE_API_PROXY='http://127.0.0.1:4474'
pnpm --filter @examgraph/web dev --host 127.0.0.1 --port 4473 --strictPort

# 4. 逐项执行（每次重测限流窗口前重启终端 A）
node .tmp/workflow/qa-gate02-r3/verify-batch-http.mjs
# （重启终端 A）
pnpm exec tsx .tmp/workflow/qa-gate02-r3/seed.ts reset; node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs mainline
# （重启终端 A）
pnpm exec tsx .tmp/workflow/qa-gate02-r3/seed.ts reset; node .tmp/workflow/qa-gate02-r3/verify-ac1.mjs
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs active429
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs cache429
# （重启终端 A）
node .tmp/workflow/qa-gate02-r3/repro-worker-sweep.mjs
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs fallback
# （重启终端 A）
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs part1
# （重启终端 A）
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs part2
# （重启终端 A）
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs part3
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs caseF
node .tmp/workflow/qa-gate02-r3/verify-ac4.mjs
pnpm exec tsx .tmp/workflow/qa-gate02-r3/check-ac4-effective.ts

# 5. 停止终端 A/B 并清理临时数据
pnpm exec tsx .tmp/workflow/qa-gate02-r3/seed.ts cleanup
pnpm exec tsx .tmp/workflow/qa-gate02-r3/seed.ts verify-cleanup
```

**复现稳定性**：AC1 `Worker was terminated` 在本轮两个独立脚本中均必现（`verify-ac1.mjs` 第 3 节点 1/1；`repro-worker-sweep.mjs` 在 `d=80ms` 命中 1/1）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,quiz.json,source/TCPIP_Concepts_and_IP_Routing_2026_enUS.{pptx,pdf}}` + `.tmp/workflow/agent08/lectures.json` + `.tmp/workflow/qa-gate02-r3/repro-worker-sweep.mjs`。

## 五、解决方案

**修复方案 A（推荐：抽屉关闭不再强杀 pdf.js WebWorker，消除 `ResizeObserver` 竞态）**
- 改动文件：`apps/web/src/components/EvidenceDrawer.vue`（lines 265–291, 333–358, 581–605, 625–636）
- 改动内容：
  1. **关抽屉时不再销毁 worker / `loadedPdfDoc`**：在 `watch(() => props.open, ...)` 的 `!isOpen` 分支仅取消 `activeRenderTask`、递增 `activeRenderSeq`、清理 `resizeTimer`（**不要**调用 `prevDoc.destroy()` / `prevTask.destroy()`）；仅在 `url` 真正切换或 `onBeforeUnmount` 时销毁旧文档与加载任务；
  2. **清理 `ResizeObserver` 定时器与防重入**：在 `destroyPdfDoc()` 与 `!isOpen` 分支开头立即 `if (resizeTimer !== null) { clearTimeout(resizeTimer); resizeTimer = null; }` 并 `activeRenderSeq += 1`；在 `ensurePdfLoaded(url)` 增加单飞复用（记录 `inFlightLoadingTask`/`inFlightPdfUrl`），避免 80ms `ResizeObserver` 与初始打开重复拉取及互相销毁；
  3. **卸载期安全销毁**：`onBeforeUnmount` 销毁时先 `await activeRenderTask.promise.catch(() => {})` 再调用 `prevDoc?.destroy()`（优先仅 `doc.destroy()`，避免重复调 `prevTask.destroy()` 触发 worker `onFailure`）。
- 回归风险：低；需检查切课程/切文档时正确释放旧 PDF 内存，并跑通 `WEB-15` E2E 及 `repro-worker-sweep.mjs`（0 `pageerror`）。
- 预计工作量：0.5–1 小时。

**验收复跑清单**
- `GATE-02` round 4：AC1（3 节点 + 连续 20 次 `0..1000ms` 延迟快速开关 PDF 证据抽屉零 `pageerror` / 零 `Worker was terminated`，沿用未受影响的人工复走凭据 `data/reports/gate02-human-walkthrough-r3-2026-12-23.md`）。
- 关联回归：`WEB-15` E2E（`apps/web/e2e/web15.spec.ts`）。

## 六、证据附录

### AC1（人工凭据审计 + 3 节点 live 复现 + `repro-worker-sweep.mjs` 抓栈）

**人工凭据审计（`data/reports/gate02-human-walkthrough-r3-2026-12-23.md`）**

```text
SHA256(r3)  = A0BC00AB9FBF3E047E21E49B07F29153A15DFF69B67904B66D1E305131E47809
SHA256(old) = 0F9D51A3AB1BC319EE774AE2439A65A0BDD99E80FCF765468D050EDBEC6C1F2F (preserved=True)
- 声明人：GLQ（真实人类，非开发 Agent、非验收 Agent）
- 日期：2026-12-23
- 原文摘录：
  > 节点完成状态： 三个节点均已完成，计划页中均不再出现。
  > 是否全程无阻断： 练习标签和 PDF 证据抽屉均能正常使用，抽屉也都能关闭。完成后计划可以重排。但未能验证从计划页 Toast 点击“开始自检”，因为返回计划页后没有看到该提示；我通过 ?selfcheck=1 直接进入验证，练习页成功自动展开。
  > 大致耗时： 约 5 分钟。
  > 简短感受： 三个节点的练习内容都能正常呈现，但题型不一致。Routers and Layer 3 forwarding 和 Administrative distance 没有客观随堂题，主要是开放自检；IPv4 addressing and CIDR 有一道客观题。PDF 原文证据抽屉的打开、关闭流程正常。
```

**执行命令 1（3 节点 + 快速开关 PDF 抽屉 + `?selfcheck=1`）**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-gate02-r3/seed.ts reset; node .tmp/workflow/qa-gate02-r3/verify-ac1.mjs *> .tmp/workflow/qa-gate02-r3/ac1.log; $e1=$LASTEXITCODE; Write-Output "ac1=$e1"; Get-Content .tmp/workflow/qa-gate02-r3/ac1.log -Encoding utf8
```

**真实输出 1**（退出码 `0`）

```text
[reset] done { budgetMin: 180 }
ac1=0
{
  "ac": "GATE-02-AC1-TECH-REPRO",
  "planTaskCount": 3,
  "nodeReports": [
    {
      "nodeId": "n-router",
      "activeTabBefore": "tab-listen",
      "lectureTextLen": 1458,
      "coverageBadge": "原文覆盖 80%",
      "lectureErr": null,
      "drawerInfo": { "mode": "仅原文块", "pageIndicator": "第 13 / 178 页", "renderingMidFlight": false },
      "rapidCloseCycles": 3,
      "activeTabAfter": "tab-practice",
      "inlineCards": 0,
      "selfcheckCards": 0,
      "openSelfcheckCount": 4,
      "quizErr": null,
      "scrollMetrics": { "viewportH": 900, "scrollerClientH": 716, "scrollerScrollH": 716, "scrollerBottom": 850, "centerBottom": 943, "bottomBarTop": 963, "openSectionTop": 326, "openSectionBottom": 472, "scrollerOverflowsVertically": false },
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    },
    {
      "nodeId": "n-ipv4-address",
      "activeTabBefore": "tab-listen",
      "lectureTextLen": 2334,
      "coverageBadge": "原文覆盖 100%",
      "lectureErr": null,
      "drawerInfo": { "mode": "精准框选", "pageIndicator": "第 55 / 178 页", "renderingMidFlight": true },
      "rapidCloseCycles": 3,
      "activeTabAfter": "tab-practice",
      "inlineCards": 1,
      "selfcheckCards": 0,
      "openSelfcheckCount": 4,
      "quizErr": null,
      "scrollMetrics": { "viewportH": 900, "scrollerClientH": 716, "scrollerScrollH": 716, "scrollerBottom": 850, "centerBottom": 1040, "bottomBarTop": 1060, "openSectionTop": 356, "openSectionBottom": 501, "scrollerOverflowsVertically": false },
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    },
    {
      "nodeId": "n-admin-distance",
      "activeTabBefore": "tab-listen",
      "lectureTextLen": 2040,
      "coverageBadge": "原文覆盖 80%",
      "lectureErr": null,
      "drawerInfo": { "mode": "精准框选", "pageIndicator": "第 109 / 178 页", "renderingMidFlight": true },
      "rapidCloseCycles": 3,
      "activeTabAfter": "tab-practice",
      "inlineCards": 0,
      "selfcheckCards": 1,
      "openSelfcheckCount": 4,
      "quizErr": null,
      "scrollMetrics": { "viewportH": 900, "scrollerClientH": 716, "scrollerScrollH": 716, "scrollerBottom": 850, "centerBottom": 939, "bottomBarTop": 959, "openSectionTop": 588, "openSectionBottom": 734, "scrollerOverflowsVertically": false },
      "newPageErrors": [
        "Worker was terminated"
      ],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    }
  ],
  "directSelfcheck": {
    "url": "http://127.0.0.1:4473/c/qa_g2r3_main/learn/n-admin-distance?selfcheck=1",
    "activeTab": "tab-practice",
    "hasSelfcheckSection": true,
    "selfcheckCards": 1
  },
  "doneIncludesAllThree": true,
  "threeNodeStates": {
    "n-router": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T11:38:02.857Z" },
    "n-ipv4-address": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T11:38:06.141Z" },
    "n-admin-distance": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T11:38:09.372Z" }
  },
  "totalApiCalls": 51,
  "status429Count": 0,
  "totalPageErrors": [
    "Worker was terminated"
  ],
  "totalConsoleErrorsCount": 8
}
```

**执行命令 2（捕获 `Worker was terminated` 精确堆栈）**

```powershell
cd H:\ExamGraph; node .tmp/workflow/qa-gate02-r3/repro-worker-sweep.mjs
```

**真实输出 2**（退出码 `0`）

```text
HIT at d=80ms! errs=1
PAGEERRORS: [
  {
    "name": "Error",
    "message": "Worker was terminated",
    "stack": "Error: Worker was terminated\n    at ensureNotTerminated (http://127.0.0.1:4473/@fs/H:/ExamGraph/node_modules/.pnpm/pdfjs-dist@5.4.624/node_modules/pdfjs-dist/build/pdf.worker.min.mjs:28:976862)\n    at onFailure (http://127.0.0.1:4473/@fs/H:/ExamGraph/node_modules/.pnpm/pdfjs-dist@5.4.624/node_modules/pdfjs-dist/build/pdf.worker.min.mjs:28:977651)"
  }
]
UNHANDLED_REJECTIONS: []
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r3/ac1-1-n-router-lecture.png`：中文讲义完整渲染，`原文覆盖 80%`，`术语表 (3)`，右栏证据/真题/术语表/反馈齐全。
- `.tmp/workflow/qa-gate02-r3/ac1-1c-n-router-practice-top.png`：提示暂无客观随堂题，3 条开放自检完整无裁切。
- `.tmp/workflow/qa-gate02-r3/ac1-2b-n-ipv4-address-drawer-open.png`、`ac1-3b-n-admin-distance-drawer-open.png`：均显示 `正在渲染 PDF 页面…`（`精准框选`），关闭即触发 worker 竞态。
- `.tmp/workflow/qa-gate02-r3/ac1-2c-n-ipv4-address-practice-top.png`：显示数值填空随堂题（`模板生成`）及 3 条完整可见开放自检。
- `.tmp/workflow/qa-gate02-r3/ac1-3c-n-admin-distance-practice-top.png`、`ac1-4-selfcheck-direct.png`：显示 `What does a lower administrative distance mean?`（`AI 双通道核验`），底部 3 条开放自检**完全可见，无半行裁切**。

**判定**：`FAIL`

---

### AC2（默认 `60/min` 限流 24 节点主线 + 批量接口 RLS/校验 + 主动 429 + 缓存不污染 + 全媒体缺失兜底）

**执行命令 1（默认 `60/min` 24 节点主线 4 视图遍历）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs mainline *> .tmp/workflow/qa-gate02-r3/ac2-mainline.log; $ec=$LASTEXITCODE; Write-Output "ac2-mainline exit=$ec"; Get-Content .tmp/workflow/qa-gate02-r3/ac2-mainline.log -Encoding utf8
```

**真实输出 1**（退出码 `0`）

```text
ac2-mainline exit=0
{
  "ac": "GATE-02-AC2-MAINLINE",
  "budgetMin": 180,
  "elapsedMs": 34123,
  "mainlineTaskCount": 24,
  "uniqueMainlineNodes": 24,
  "checkedCount": 24,
  "violationsCount": 0,
  "violations": [],
  "totalApiRequests": 40,
  "rateLimitedRequests": 39,
  "rateLimit429Count": 0,
  "countsByStatus": { "200": 36, "204": 2, "404": 2 },
  "countsByEndpoint": {
    "GET /api/v1/courses/:id/state": 2,
    "GET /api/v1/courses/:id/graph": 2,
    "POST /api/v1/courses/:id/plan": 2,
    "GET /api/v1/courses/:id/lectures": 1,
    "GET /api/v1/courses/:id/doc-pages": 1,
    "GET /api/v1/courses/:id/audio/:nid": 1,
    "GET /api/v1/courses/:id/diagrams/:nid": 1,
    "GET /api/v1/courses/:id/documents/tcpip-2026-pptx/pdf-info": 1,
    "POST /api/v1/courses/:id/state": 23,
    "GET /api/v1/files/:token": 1,
    "GET /api/v1/courses/:id/quiz": 3,
    "POST /api/v1/courses/:id/events": 2
  },
  "drawerCheck": {
    "mode": "精准框选",
    "pageInd": "第 6 / 178 页",
    "bboxCount": 2,
    "bboxSample": [
      { "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)" },
      { "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)" }
    ]
  },
  "pageErrors": []
}
```

**执行命令 2（批量只读接口集成测试 + HTTP 实打 RLS/非法参数/单页兼容）**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; $env:EXAMGRAPH_PG_TEST = '1'; pnpm --filter @examgraph/api test -- gate02-batch.integration.test.ts
node .tmp/workflow/qa-gate02-r3/verify-batch-http.mjs
```

**真实输出 2**（退出码均为 `0`）

```text
 ✓ src/gate02-batch.integration.test.ts (1 test) 1850ms
   ✓ GATE-02 AC2 批量只读讲义与原页接口 (1)
     ✓ 批量返回本课讲义与指定多页 doc-pages，兼容单页且严格 RLS 隔离 1792ms
 Test Files  1 passed (1)
      Tests  1 passed (1)

{
  "unauthLectures": 401,
  "ownerLectures": { "status": 200, "count": 50, "sortedAsc": true, "generatedAtCount": 50, "sampleGeneratedAt": "Wed, 23 Dec 2026 11:33:33 GMT" },
  "singleLectureHeaderMatch": { "status": 200, "lastModified": "Wed, 23 Dec 2026 11:33:33 GMT", "matchesBatch": true },
  "otherLectures": 404,
  "missingCourseLectures": 404,
  "emptyLecturesCourse": { "status": 200, "body": { "lectures": [], "generatedAtByNode": {} } },
  "batchPages": { "status": 200, "returnedPages": [6, 13, 55] },
  "singlePageCompat": { "status": 200, "page": 6, "blocksCount": 20 },
  "otherDocPages": 404,
  "crossCourseDocId": 404,
  "invalidCases": {
    "missingBoth": 400, "bothPassed": 400, "zero": 400, "neg": 400, "abc": 400, "commaOnly": 400,
    "emptyTokenBetween": { "status": 200, "pages": [1, 2] },
    "over200": 400
  }
}
```

**执行命令 3（主动 429 + 重试 + `cache429` + 全媒体缺失兜底）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs active429
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs cache429
node .tmp/workflow/qa-gate02-r3/verify-ac2.mjs fallback
```

**真实输出 3**（退出码均为 `0`）

```text
{
  "ac": "GATE-02-AC2-ACTIVE429",
  "lecErr": { "visible": true, "text": "讲义加载失败：请求过于频繁（HTTP 429），无法加载讲义，请稍后重试。\n\n重试加载讲义\n查看原页\n开始练习", "hasRetry": true, "disguisedPending": false },
  "srcErr": { "visible": true, "text": "原页加载失败：请求过于频繁（HTTP 429），无法加载原页，请稍后重试。\n\n重试加载原页", "hasRetry": true, "disguisedMissing": false },
  "quizErr": { "visible": true, "text": "练习加载失败：请求过于频繁（HTTP 429），无法加载练习，请稍后重试。\n\n重试加载练习", "hasRetry": true, "showsNoObjectivePlaceholder": false },
  "recovered": { "lectureRecovered": true, "sourceRecovered": true, "quizRecovered": true }
}
{
  "ac": "GATE-02-AC2-CACHE429",
  "listenOn429": "音频加载失败（可能触发限流），可稍后重试或继续阅读讲义。",
  "diagramOn429": "图表加载失败（可能触发限流），可稍后重试或继续阅读讲义。",
  "audioCalls": 2, "diagramCalls": 2,
  "audioByNode": { "n-internetwork": 1, "n-l2-switch": 1 },
  "diagramByNode": { "n-internetwork": 1, "n-l2-switch": 1 },
  "refetchedAfter429Cleared": true,
  "node3SkippedAfter404": true
}
{
  "ac": "GATE-02-AC2-FALLBACK",
  "initialTab": "tab-listen",
  "hasPlaceholder": true,
  "hasError": false,
  "placeholderText": "讲义生成中，可先切换至「原页」或「练习」继续学习。\n\n查看原页\n开始练习",
  "sourceLen": 1229,
  "fallbackUsable": true,
  "pageErrors": []
}
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r3/ac2-node1-source.png`、`ac2-node-last-source.png`：第 1 与第 24 节点原页块列表均清晰正常渲染，无 429。
- `.tmp/workflow/qa-gate02-r3/ac2-evidence-drawer-bbox.png`：第 6/178 页渲染清晰，`sp2` 与 `sp9` 蓝框精确对齐并同步高亮右侧原文块。
- `.tmp/workflow/qa-gate02-r3/ac2-429-lecture-error.png`、`ac2-429-quiz-error.png`：显式红色报错与重试按钮清晰可见；`quiz-error` 下方不再显示「当前节点暂无客观随堂题」。
- `.tmp/workflow/qa-gate02-r3/ac2-fallback-lecture.png`、`ac2-fallback-source.png`：兜底课程点击「查看原页」成功展示 `qa_fb_pptx` 第 6 页块列表。

**判定**：`PASS`

---

### AC3（`Plan.vue`/`Learn.vue` 完成度 8 组边界 + 自检三态 + DB 落库 + 跨路由 `lastDiff` + D8 超预算锁定）

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs part1
# （重启 API 获干净限流窗）
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs part2
# （重启 API 获干净限流窗）
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs part3
node .tmp/workflow/qa-gate02-r3/verify-ac3.mjs caseF
pnpm exec tsx .tmp/workflow/qa-gate02-r3/check-ac3-db.ts   # 在独立 POST /plan { addSelfcheckFailed: ['n-dns'] } 后校验
```

**真实输出**（退出码均为 `0`）

```text
part1:
- plan_target60_default: n-ipv4-address expectedP=0.7 actual={p:0.7,source:"completed"} inDone=true matchesSpec48=true banner="计划已更新：新增 3 项、顺延 2 项、移出 4 项" independentDiff={added:3,moved:2,removed:4,movedLabels:["提前"]} detailsHasMovedLabels=true promptVisible=true
- plan_target80_default: n-ipv4-address expectedP=0.85 actual={p:0.85,source:"completed"} inDone=true matchesSpec48=true banner="计划已更新：新增 3 项、顺延 2 项、移出 4 项" independentDiff={added:3,moved:2,removed:4,movedLabels:["提前"]} detailsHasMovedLabels=true promptVisible=true
- plan_target90_default: n-ipv4-address expectedP=0.92 actual={p:0.92,source:"completed"} inDone=true matchesSpec48=true banner="计划已更新：新增 3 项、顺延 2 项、移出 4 项" independentDiff={added:3,moved:2,removed:4,movedLabels:["提前"]} detailsHasMovedLabels=true promptVisible=true
- plan_target80_prevP0.95: n-l2-switch expectedP=0.95 actual={p:0.95,source:"completed"} inDone=true matchesSpec48=true banner="计划已更新：新增 3 项、顺延 1 项、移出 3 项" independentDiff={added:3,moved:1,removed:3,movedLabels:["提前"]} detailsHasMovedLabels=true promptVisible=true

part2:
- learn_target60_prev0.30: expectedP=0.7 actual={p:0.7,source:"completed"} inDone=true matchesSpec48=true
- learn_target80_prev0.30: expectedP=0.85 actual={p:0.85,source:"completed"} inDone=true matchesSpec48=true
- learn_target90_prev0.30: expectedP=0.92 actual={p:0.92,source:"completed"} inDone=true matchesSpec48=true
- learn_target80_prev0.95: expectedP=0.95 actual={p:0.95,source:"completed"} inDone=true matchesSpec48=true

part3 (scNode=n-dns, scItemId=q-026-dns, qtype=single_choice):
- passFromLow: summary="自检通过，掌握度已提升至 0.85。", p=0.85, inDone=false
- passFromHigh: summary="自检通过，掌握度已提升至 0.90。", p=0.9, inDone=true
- failFromHigh: summary="自检未通过，掌握度调整至 0.50，已移出已完成并触发重排。", p=0.5, inDone=false, crossRouteBannerVisible=true
  crossRouteBannerText="计划已更新：新增 4 项、顺延 0 项、移出 1 项\n新增：n-ipv6-header:core（IPv6 header and extension headers）· 第 2 天 · 29 分钟 · +1.8 分\n新增：n-ipv4-header:core（IPv4 datagram header）· 第 3 天 · 27 分钟 · +1.8 分\n新增：n-protocol-port:core（Protocol numbers and port numbers）· 第 3 天 · 15 分钟 · +1.4 分\n新增：n-demux:core（Three-level demultiplexing）· 第 3 天 · 17 分钟 · +1.4 分\n移出：n-subnet-mask:core（Subnets and subnet masks）· 第 3 天 · 42 分钟"
- skipInLearn: skipMsg="已跳过本节点自检，掌握度与计划不变。", p=0.65, inDone=true, gradeCalls=0, planCalls=0

caseF:
{
  "longTask": { "id": "n-ipv6-header:core", "nodeId": "n-ipv6-header", "minutes": 29 },
  "shrinkBudgetMinutes": 30, "shrinkNetCapacity": 27, "shrunkStatus": 200,
  "exactPreserved": true, "totalTasksAfterShrink": 1,
  "serverWarnings": ["已锁定任务超过当日容量，已保留且该日不再新增任务"],
  "uiWarnings": ["已锁定任务超过当日容量，已保留且该日不再新增任务"]
}

api.plan_feedback DB check:
plan status: 200
{ "feedbackRows": [{ "node_id": "n-dns", "kind": "selfcheck_failed" }] }
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r3/ac3-plan-complete-banner.png`：横幅精确显示 `新增 3 项、顺延 2 项、移出 4 项`，详情行正确标注「提前」，右下角 Toast 完整。
- `.tmp/workflow/qa-gate02-r3/ac3-selfcheck-fail.png`：黄色「自检未通过，掌握度调整至 0.50…」与 3 条开放自检均完整无裁切。
- `.tmp/workflow/qa-gate02-r3/ac3-plan-cross-route-lastdiff.png`：跨路由返回 `/plan` 后 `lastDiff` 横幅完整可见。
- `.tmp/workflow/qa-gate02-r3/ac3-caseF-overbudget-locked.png`：黄色告警与 `IPv6 header and extension headers`（`已锁定`，29 分钟）清晰可见。

**判定**：`PASS`

---

### AC4（正常档 4 种边编辑 + 成环拦截 + 有效图 + 章/节 `.node-title` 检查）

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r3/verify-ac4.mjs *> .tmp/workflow/qa-gate02-r3/ac4.log; pnpm exec tsx .tmp/workflow/qa-gate02-r3/check-ac4-effective.ts *> .tmp/workflow/qa-gate02-r3/ac4-eff.log
```

**真实输出**（两命令退出码均为 `0`）

```text
{
  "ac": "GATE-02-AC4",
  "mode": "normal (no §11.2 trimming)",
  "chapterTitleSummary": { "total": 8, "minClientHeight": 17, "minScrollHeight": 17, "flexShrinkValues": ["0"], "clippedCount": 0 },
  "nodeTitleSummary": { "total": 7, "minClientHeight": 17, "minScrollHeight": 17, "flexShrinkValues": ["0"], "clippedCount": 0 },
  "actions": [
    { "action": "confirm", "edgeId": "e-n-internetwork-n-l2-switch-hard", "dryRunCalls": 1, "dryRunZeroWrite": true, "banner": "计划已重排（33 ms）：确认先修边（n-internetwork → n-l2-switch），预计分 16.37", "persistedEdit": { "action": "confirm" } },
    { "action": "setType", "edgeId": "e-n-l2-switch-n-router-hard", "dryRunCalls": 1, "dryRunZeroWrite": true, "banner": "计划已重排（38 ms）：切换为软依赖（n-l2-switch → n-router），预计分 16.37", "persistedEdit": { "action": "setType", "type": "soft" } },
    { "action": "reverse", "edgeId": "e-n-router-n-distance-vector-hard", "dryRunCalls": 1, "dryRunZeroWrite": true, "banner": "计划已重排（37 ms）：反向边方向（n-router → n-distance-vector），预计分 16.37", "persistedEdit": { "action": "reverse" } },
    { "action": "delete", "edgeId": "e-n-router-n-link-state-hard", "dryRunCalls": 1, "dryRunZeroWrite": true, "banner": "计划已重排（30 ms）：删除边（n-router → n-link-state），预计分 16.37", "persistedEdit": { "action": "delete" } }
  ],
  "persistedAfterReloadMatches": true,
  "cycleReject": {
    "attempted": "n-l2-switch -> n-internetwork",
    "alertText": "无法应用编辑：检测到循环依赖 n-internetwork→n-l2-switch→n-internetwork（Internetwork heterogeneity→Bridges and Layer 2 switches→Internetwork heterogeneity）",
    "hasCycleKeyword": true,
    "zeroPlansWritten": true
  },
  "pageErrors": []
}
{
  "rawEdgeCount": 59,
  "effectiveEdgeCount": 58,
  "deletedAbsent": true,
  "reversedCheck": [{ "id": "e-n-router-n-distance-vector-hard", "orig": "n-router->n-distance-vector", "next": "n-distance-vector->n-router", "flipped": true }],
  "typeChangedCheck": [{ "id": "e-n-l2-switch-n-router-hard", "expected": "soft", "actual": "soft", "ok": true }],
  "confirmedPresent": true,
  "cycleErrors": null
}
```

**关键截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r3/ac4-01-chapter-view.png`、`ac4-02-ch1-nodes.png`：8 章卡片与 ch1 7 张节级卡片标题均清晰可读、无纵向压缩。
- `.tmp/workflow/qa-gate02-r3/ac4-03-after-confirm.png`、`ac4-04-after-reverse.png`、`ac4-05-after-delete.png`、`ac4-06-cycle-rejected.png`：`已确认` 徽章、拓扑重排（`Distance-vector routing` 移至 `Routers` 上游）、删除与新增成环表单均正常呈现（成环红色 `edge-cycle-error` 告警位于表单底部折叠线下，DOM 校验确认含完整环路径）。

**判定**：`PASS`

## 七、批次附加检查（共同基线全量存档）

| 检查项 | 结果 | 证据（日志位于 `.tmp/workflow/qa-gate02-r3/`） |
|--------|------|-----------------------------------------------|
| `pnpm lint` | **PASS** (`exit=0`) | `lint.log`（无错误） |
| `pnpm typecheck` | **PASS** (`exit=0`) | `typecheck.log`（全部 workspace `Done`） |
| `pnpm test` (`EXAMGRAPH_PG_TEST=1`, `:15432`) | **PASS** (`exit=0`) | `test.log`：125 passed + 1 skipped (126) files；1127 passed + 6 skipped (1133) tests（下附明细） |
| `pnpm check:boundaries` | **PASS** (`exit=0`) | `check-boundaries.log`：扫描 88 个文件，0 处违规 |
| `pnpm check:strict` | **PASS** (`exit=0`) | `check-strict.log`：`PASS  根 tsconfig 无错误` |
| `pnpm check:strict --negative` | **PASS** (`exit=0`) | `check-strict-neg.log`：4 类反例（TS7006/TS18047/TS2532/TS2375）全部 `PASS` |
| `pnpm schema:check` | **PASS** (`exit=0`) | `schema-check.log`：`全部 32 个 schema 一致` |
| `pnpm --filter @examgraph/web build` | **PASS** (`exit=0`) | `web-build.log`：`✓ built in 6.85s` |
| `pnpm --filter @examgraph/eval test` | **PASS** (`exit=0`) | `eval-test.log`：`Test Files 6 passed (6) / Tests 32 passed (32)` |
| `pnpm engine11:sensitivity` | **PASS** (`exit=0`) | `engine11-sensitivity.log`：`稳健必学 7 / 边界摇摆 6 / 稳健暂缓 37`（`30.643 ms`） |
| `pnpm --filter @examgraph/web test:e2e` | **PASS** (`exit=0`) | `web-e2e.log`：`33 passed (37.6s)` |
| 公开契约 | **PASS** | 新增 2 处负责人已批 Option A 只读批量路由：`GET /api/v1/courses/:id/lectures` 与 `GET /api/v1/courses/:id/doc-pages?docId=...&pages=...`（保留单页 `?page=` 向后兼容），未改共享 Zod schema、包导出或其他公开 API 路径；预置 `graph.json` diff 经校验仅修改 `minutes`（符合 `ENGINE-07` 对齐裁决）。 |
| ADR-3 边界 | **PASS** | `check-boundaries.log` 扫描 `packages/{schema,engine,docparse}` 共 88 文件 0 违规。 |
| 无密钥入库 | **PASS** | 对 `git diff --name-only` 与 untracked 共 35 个文件做密钥正则扫描（`sk-` / `AKIA` / `*_API_KEY` / `ghp_` / `PRIVATE KEY`）：`SCANNED=35 HITS=0`。 |

`pnpm test` 逐包汇总原文（去 ANSI）：

```text
packages/schema test:  Test Files  2 passed (2) / Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5) / Tests  44 passed (44)
packages/db test:  Test Files  1 passed | 1 skipped (2) / Tests  38 passed | 6 skipped (44)
packages/docparse test:  Test Files  17 passed (17) / Tests  192 passed (192)
packages/engine test:  Test Files  14 passed (14) / Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16) / Tests  134 passed (134)
apps/web test:  Test Files  28 passed (28) / Tests  164 passed (164)
packages/eval test:  Test Files  6 passed (6) / Tests  32 passed (32)
apps/api test:  Test Files  22 passed (22) / Tests  116 passed (116)
root scripts/: Test Files  14 passed (14) / Tests  115 passed (115)
```

> 注：`packages/db` 的 `migration.test.ts`（6 条）读取 `DATABASE_URL`（默认 `:5432`）而非 `EXAMGRAPH_TEST_DATABASE_URL`（`:15432`），在本机跳过（其余全量 PG 集成测试已在 `:15432` 通过）。

## 八、规格疑问（可选）

- 疑问：无规格冲突；仅提醒 `GATE-02` AC1 已连续 3 轮（round 1/2/3）判 `FAIL`，其中 round 2 与 round 3 共同未解除的技术阻断仅剩 `EvidenceDrawer.vue` 关抽屉销毁 WebWorker 引发的线程内 `Worker was terminated`。
- 建议：按 `qa_template.md §4.2` 由负责人拍板是否按 §五方案 A 修改抽屉生命周期后定向复验 AC1 round 4。

## 九、结论摘要

`GATE-02` round 3 总判定为 **`FAIL`**（AC2/AC3/AC4 `PASS`，AC1 `FAIL`）。默认 `RATE_LIMIT_GENERAL = 60/min` 下 24 节点主线 4 视图遍历已降至 39 次受限请求、0 × 429、0 违例，新人工复走凭据审计合格，900px 视口裁切亦已修复；唯一阻断项是 PDF 渲染中关闭证据抽屉时 `EvidenceDrawer.vue:282,287` 强杀 worker 仍触发 WebWorker 线程内未捕获 `Error: Worker was terminated`（主线程 `try/catch` 无法拦截）。请按 §五方案 A 修复后仅复验 AC1（round 4）。
