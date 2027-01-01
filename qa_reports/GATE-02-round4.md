# 验收报告 · GATE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | `GATE-02` |
| feature_title | T9 验今日任务→讲义→练习→完成/自检→重排（§11.2 检查点 2） |
| 轮次 | round 4 |
| **本期项目进展日期** | **2026-12-23 / T9**（T9 定向复验） |
| 报告生成时间 | 2026-12-23 20:16（CST） |
| 代码基线 | 分支 `dev`；HEAD `c4a64a06d84b05d315be6d176871d8239541b641` + 工作区 38 文件（30 个已修改 tracked + 8 个新增 untracked：`apps/api/src/gate02-batch.integration.test.ts`、`data/reports/gate02-human-walkthrough-2026-12-22.md`、`data/reports/gate02-human-walkthrough-r3-2026-12-23.md`、`qa_reports/AGENT-08-round3.md`、`qa_reports/AGENT-08-round4.md`、`qa_reports/GATE-02-round1.md`、`qa_reports/GATE-02-round2.md`、`qa_reports/GATE-02-round3.md`）；派工单 `BUNDLE_SHA256=b04521ac22f04f9540b88eb370d7c1e6645e3a5a32d8702eba07fb048036b7b4` |
| 验收档位与裁剪条件 | **正常模式**（未采用 `examgraph.md §11.2` 检查点 2 裁剪；`RATE_LIMIT_GENERAL = 60/min` 默认值不变） |
| 验收方 | Independent QA Verifier（全新上下文独立子代理，未参与实现，未读取/采信 `.tmp/workflow/dev-drawer-r4/` 或 `.tmp/workflow/gate02-*`） |
| 判定 | **PASS** |

> [!NOTE]
> 本轮独立验收在真实 Postgres（`localhost:15432`）+ 独立临时高位端口 Fastify（`127.0.0.1:4574`，**默认 `RATE_LIMIT_GENERAL = 60/min`，无任何覆写**）+ Vite（`127.0.0.1:4573`）+ 无头 Chromium（Playwright）栈上使用 `data/presets/tcpip-routing-2026/`（`parsePptx` 实时解析 178 页 `doc_pages` + 原 PDF 作 `renderPdfKey`）与 `.tmp/workflow/agent08/lectures.json` 执行，并另建 3 份独立真实 PDF 课程 `qa_g2r4_multi`（`tcpip` 178p / `linear-algebra/notes.pdf` 116p 3.19MB / `data-structures/exam-papers-p1-6.pdf` 6p 4.85MB）证伪跨 PDF 切换与卸载竞态。结束前已停止全部临时进程、清理临时数据库行与对象目录，且 38 个基线文件零改动（除本报告）。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 人工复走凭据 `data/reports/gate02-human-walkthrough-r3-2026-12-23.md`（SHA-256 与 round 3 一致）经 `qa_template.md §3.5` 审计合规、旧记录 `2026-12-22` 完好保留；真实栈 3 节点连续走通（讲义、证据抽屉、练习 tab、标记完成、DB `p=0.85`/`done` 落库、900px 视口无文字裁切、`?selfcheck=1` 直达展开）；23 档 `10..1000ms`（含 `80ms`）开关压力扫、5/5 必中渲染中关闭、5/5 必中渲染中卸载、12+6 次冷 worker `0..300ms` 卸载与关闭即卸载、3 份真实 PDF 快速切换与慢载卸载全部 `pageErrors: []`、`rejections: []`，round 3 的 `Worker was terminated` 已消除。详见 §六 AC1。 |
| AC2 | **PASS** | 沿用 round 3 同基线实测结论（引用 `qa_reports/GATE-02-round3.md` §六 AC2），并独立复测默认 `60/min` 下 `EvidenceDrawer.vue` 改动未破坏 PPTX 证据定位（`n-internetwork` 第 6 页 `sp2`/`sp9` 蓝框精准叠加、`1440→900` 比例偏移 `0`、`90°` 旋转同步）。详见 §六 回归与汇总。 |
| AC3 | **PASS** | 沿用 round 3 同基线实测结论（引用 `qa_reports/GATE-02-round3.md` §六 AC3）；本轮工作区相对 round 3 新增变更仅含 `EvidenceDrawer.test.ts` 与两份 `qa_reports/*.md`（及 `EvidenceDrawer.vue` 原地修改），且全量 `pnpm verify` 与 `test:e2e`（含 `web09.spec.ts` 等）全绿。详见 §六 汇总核对。 |
| AC4 | **PASS** | 沿用 round 3 同基线实测结论（引用 `qa_reports/GATE-02-round3.md` §六 AC4）；`Graph.vue`/`Aggregate.ts` 未在 round 4 改动，且全量 `test:e2e`（含 `web10.spec.ts`/`web11.spec.ts`）全绿。详见 §六 汇总核对。 |
| 回归：`EvidenceDrawer` & `WEB-15` E2E | **PASS** | 真实栈 `n-internetwork` 第 6 页 `sp2`/`sp9` 蓝框精准对齐、`1440→900` 最大比例差 `0`、`90°` 旋转同步；`EvidenceDrawer.test.ts` `5/5 passed`；全量 `test:e2e` `33 passed (37.1s)` 中 `web15.spec.ts` 两项均通过。详见 §六 回归。 |

### Checkpoint 汇总（`qa_template.md §4.3`）

1. **通关条件逐条列出（`feature_list.json` `GATE-02.acceptance`）**：
   - `AC1`：连续学完 3 个节点全程无阻断（手动走查；录屏或分步截图）→ **PASS**
   - `AC2`：非空主线的每个任务都有至少一种实际可用的学习方式（I10）（逐个打开主线节点的讲义、音频或原页，另测媒体缺失时的兜底）→ **PASS**（沿用 `GATE-02-round3.md` §六 AC2 并叠加本轮证据抽屉实测）
   - `AC3`：完成和自检驱动掌握度更新与后续重排（自检通过、失败、跳过；对照服务端 `p`、`done`、旧/新计划和今日已开始任务）→ **PASS**（沿用 `GATE-02-round3.md` §六 AC3）
   - `AC4`：边编辑在所选档位真实可用（确认、删除边后重载并核对有效图和重排；正常档另验反向/改类型，记录负责人采用的裁剪条件）→ **PASS**（沿用 `GATE-02-round3.md` §六 AC4）
2. **本周期（T9）全部 feature 判定分布**（来源：`feature_list.json` `day === 'T9'`）：
   - 已归档 `done`：`WEB-07`、`WEB-08`、`WEB-09`、`WEB-10`、`WEB-11`（**5 项**）
   - 本轮送验：`GATE-02`（round 4 **PASS**；清单当前仍为 `todo`，待父 Agent 归档更新）
   - T9 本轮判定分布：**PASS 6 项 / FAIL 0 项 / BLOCKED 0 项**。
3. **降级决策建议与连续 3 轮 FAIL 后当前结论**：
   - `GATE-02` AC1 曾在 round 1–3 连续 3 轮 FAIL（round 1 人工凭据未齐备；round 2 人工凭据含阻塞 + `Worker was terminated` + 900px 裁切；round 3 仅剩 `EvidenceDrawer.vue` 关抽屉强杀 worker 触发 `Worker was terminated`）。本轮 round 4 经独立复现验证，`EvidenceDrawer.vue` 改为关抽屉仅取消渲染与 `ResizeObserver` 定时器、复用已加载 PDF doc/worker、仅在 URL 切换或 `onBeforeUnmount` 等待渲染收敛后销毁 `doc.destroy()`，**round 3 唯一阻断已彻底解除，AC1–AC4 全部达标，无需触发 `examgraph.md §11.2` 检查点 2 裁剪**。
4. **不做的事**：本报告不夹带新需求。

## 三、通过 / 失败原因

全部 AC 达成（AC1 与关联回归经本轮独立实测 `PASS`，AC2–AC4 沿用 round 3 同基线 `PASS` 且批次附加检查全绿）。

**本轮独立核查发现的 3 条非阻断 P3 观察项（不影响 `GATE-02` / `WEB-15` 判定）：**
1. **`renderedPageNumber === null` 时未清空旧 `<canvas>` 像素**（`apps/web/src/components/EvidenceDrawer.vue:434-435`）：当我们在构造异常课程 `qa_g2r4_multi` 初版（仅插入 2 条 `doc_pages` 导致后端返回 `visibleCount=2 < page=5`）时，从 `docC` 第 1 页切至 `docB` 第 5 页，`renderCurrentPdfPage()` 在 `targetPage === null` 提前返回，未清空上一张 PDF 的画布像素与 `cssWidth`/`cssHeight`（正常完整入库 `1..pages` 的文档不会触发；修正测试夹具 `doc_pages` 后 3 份 PDF 均正常渲染）。
2. **`evidenceOptions` 点击切换后按钮顺序重排**（`apps/web/src/components/EvidenceDrawer.vue:135-136`）：`if (props.evidence !== null) add(props.evidence);` 使被点击的证据 pill 经 `emit('selectEvidence')` 更新父级 prop 后跳至列表第 0 位，多文档/多页频繁点击时按钮位置发生漂移。
3. **`ensurePdfLoaded` 并发 A→B→C 销毁顺序理论竞态**（`apps/web/src/components/EvidenceDrawer.vue:380-382`）：若 URL B 发起的 `previousDestroy` 尚未完成时 URL C 立刻进入，`loadedPdfDoc` 已被 B 置空，C 构造的 `previousDestroy` 不会等待 B 的 `doc.destroy()`。实测 3 份真实 PDF `0..400ms` 切换与慢载卸载均 0 错误、0 异常，属防御性加固项。
4. **关于 round 3→round 4 diff 边界审计的诚实说明**：`qa_reports/GATE-02-round3.md` 记录了 29 个 tracked + 6 个 untracked（35 文件）及整包 `BUNDLE_SHA256`，未列出逐文件 hash；本轮工作区为 30 个 tracked（新增 `apps/web/src/components/EvidenceDrawer.test.ts`）+ 8 个 untracked（新增 `qa_reports/AGENT-08-round4.md` 与 `qa_reports/GATE-02-round3.md`），合计 38 文件。无法仅凭 round 3 报告字节级证明其余 29 个 tracked 文件与 round 3 逐字节相同；但经 `git diff` 核查，非抽屉改动均属 round 3 既有范围（Option A 批量接口、`Plan.vue`/`Graph.vue`/`Aggregate.ts`、`s8-lecture.*`、`graph.json` 仅改 `minutes`），且本轮全量 `pnpm verify`、`schema:check`、`web build`、`test:e2e`（33/33）全部通过。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Postgres 16 (localhost:15432)
cd H:\ExamGraph

# 1. 批次附加检查（退出码全为 0）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm lint; pnpm typecheck; pnpm test; pnpm check:boundaries; pnpm check:strict; pnpm check:strict --negative
pnpm schema:check; pnpm --filter @examgraph/web build; pnpm --filter @examgraph/web test:e2e
pnpm --filter @examgraph/web test -- EvidenceDrawer.test.ts

# 2. 注入临时验收课程（qa_g2r4_main：178p PPTX 实时解析 + 原 PDF + 50 讲义 + 50 题；qa_g2r4_multi：3 份独立真实 PDF）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-gate02-r4/seed.ts seed

# 3. 另开两终端启动独立高位端口服务（API 严格使用默认 RATE_LIMIT_GENERAL = 60/min）
# 终端 A（API）：
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:QA_API_PORT='4574'
pnpm exec tsx .tmp/workflow/qa-gate02-r4/serve-api.ts
# 终端 B（Web）：
$env:VITE_API_PROXY='http://127.0.0.1:4574'
pnpm --filter @examgraph/web dev --host 127.0.0.1 --port 4573 --strictPort

# 4. 执行 live 验收脚本（不同压测组间重启终端 A 以获得干净的 60/min 默认限流窗口）
node .tmp/workflow/qa-gate02-r4/verify-ac1.mjs
pnpm exec tsx .tmp/workflow/qa-gate02-r4/seed.ts inspect-state
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-bbox-resize.mjs
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-drawer-stress.mjs partA
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-cross-pdf-race.mjs switch
node .tmp/workflow/qa-gate02-r4/verify-cross-pdf-race.mjs unmount part1
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-cross-pdf-race.mjs unmount part2
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-cold-unmount-80ms.mjs 0 6
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-midrender-guaranteed.mjs
# （重启终端 A）
node .tmp/workflow/qa-gate02-r4/verify-cold-unmount-80ms.mjs 6 6
node .tmp/workflow/qa-gate02-r4/verify-cold-unmount-80ms.mjs 0 0 with-close

# 5. 停止终端 A/B 并清理临时数据与对象目录
pnpm exec tsx .tmp/workflow/qa-gate02-r4/seed.ts cleanup
pnpm exec tsx .tmp/workflow/qa-gate02-r4/seed.ts verify-cleanup
```

**复现稳定性**：全部 10 组实测均一次通过（AC1 3 节点 3/3、23 档开关扫 0 错误、必中渲染中关闭 5/5 0 错误、必中渲染中卸载 5/5 0 错误、冷卸载与关闭即卸载 18/18 0 错误、3 份独立 PDF 切换与慢载卸载 0 错误）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,quiz.json,source/TCPIP_Concepts_and_IP_Routing_2026_enUS.{pptx,pdf}}` + `.tmp/workflow/agent08/lectures.json` + `data/fixtures/pptx/linear-algebra/notes.pdf` + `data/fixtures/pptx/data-structures/exam-papers-p1-6.pdf`。

## 五、解决方案

本轮 `GATE-02` 全部 AC 与关联回归已 `PASS`，**无阻断性缺陷需修复**。以下仅针对 §三 记录的 3 条 P3 非阻断观察项给出可选后续加固方案（不阻断本批归档）：

- **改动文件**：`apps/web/src/components/EvidenceDrawer.vue`
- **可选加固内容**：
  1. 在 `renderCurrentPdfPage()` line 434 当 `targetPage === null || info.pdfUrl === null` 时先重置 `cssWidth.value = 0; cssHeight.value = 0;` 并清理 canvas 2D 上下文，避免缺页场景残留上一文档画面；
  2. 在 `evidenceOptions`（lines 126–138）中保持 `props.node?.evidence` 原始稳定顺序，仅当 `props.evidence` 不在列表中时追加，防止点击 pill 后按钮跳位；
  3. 维护模块/组件级 `pendingDestroyPromise`，让 `ensurePdfLoaded()`（line 380）串联等待上一轮销毁完成再发起新 `getDocument()`。
- **回归风险**：低；改动后须复跑 `EvidenceDrawer.test.ts`、`apps/web/e2e/web15.spec.ts`、`verify-cross-pdf-race.mjs` 与 `verify-bbox-resize.mjs`。
- **预计工作量**：0.5 小时（可选后续优化，不阻断 `GATE-02` 提交）。

## 六、证据附录

### AC1（1）人工复走凭据与旧记录保留审计（`qa_template.md §3.5`）

**执行命令**

```powershell
Write-Host "SHA256 r3:" (Get-FileHash data/reports/gate02-human-walkthrough-r3-2026-12-23.md -Algorithm SHA256).Hash
Write-Host "SHA256 old:" (Get-FileHash data/reports/gate02-human-walkthrough-2026-12-22.md -Algorithm SHA256).Hash
```

**真实输出**（退出码 `0`）

```text
SHA256 r3: A0BC00AB9FBF3E047E21E49B07F29153A15DFF69B67904B66D1E305131E47809
SHA256 old: 0F9D51A3AB1BC319EE774AE2439A65A0BDD99E80FCF765468D050EDBEC6C1F2F
```

`data/reports/gate02-human-walkthrough-r3-2026-12-23.md` 核验要点（经 `read_file` 原文审计）：
- 声明人：`GLQ`（真实人类，非开发 Agent、非验收 Agent）；日期：`2026-12-23`（T9 复走）
- 原文确认 3 节点（`Routers and Layer 3 forwarding`、`IPv4 addressing and CIDR`、`Administrative distance`）均已完成并在计划页不再出现；练习标签与 PDF 证据抽屉均可正常使用并关闭；完成后计划可重排；大致耗时约 5 分钟；`?selfcheck=1` 直接进入后练习页成功自动展开（如实记录未从计划页 Toast 点到「开始自检」）。
- 旧记录 `data/reports/gate02-human-walkthrough-2026-12-22.md` 完整保留未覆盖（SHA-256 与 round 3 记录完全一致）。

### AC1（2）真实栈连续学完 3 节点 + DB 落库 + 900px 无裁切 + `?selfcheck=1`

**执行命令**

```powershell
node .tmp/workflow/qa-gate02-r4/verify-ac1.mjs *> .tmp/workflow/qa-gate02-r4/ac1.log
$ec = $LASTEXITCODE
Write-Host "verify-ac1 exit=$ec"
Get-Content .tmp/workflow/qa-gate02-r4/ac1.log -Encoding utf8
Write-Host "=== DB INSPECT STATE ==="
pnpm exec tsx .tmp/workflow/qa-gate02-r4/seed.ts inspect-state
```

**真实输出**（退出码 `0`）

```text
verify-ac1 exit=0
{
  "ac": "GATE-02-AC1-LIVE-3NODES",
  "nodeReports": [
    {
      "nodeId": "n-router",
      "activeTabBefore": "tab-listen",
      "lectureTextLen": 1427,
      "coverageBadge": "原文覆盖 80%",
      "lectureErr": null,
      "drawerInfo": { "mode": "精准框选", "dataMode": "bbox", "pageIndicator": "第 13 / 178 页", "cssW": 520, "cssH": 292, "canvasW": 520, "canvasH": 292, "nonBlankPixels": true, "bboxCount": 2 },
      "activeTabAfter": "tab-practice",
      "inlineCards": 0, "selfcheckCards": 0, "openSelfcheckCount": 4, "quizErr": null,
      "viewportH": 900, "scrollerClientH": 716, "scrollerScrollH": 716, "scrollerBottom": 850,
      "openSectionTop": 326, "openSectionBottom": 472, "bottomBarTop": 963, "openVisibleAboveScrollerBottom": true,
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    },
    {
      "nodeId": "n-ipv4-address",
      "activeTabBefore": "tab-listen",
      "lectureTextLen": 2299,
      "coverageBadge": "原文覆盖 100%",
      "lectureErr": null,
      "drawerInfo": { "mode": "精准框选", "dataMode": "bbox", "pageIndicator": "第 55 / 178 页", "cssW": 520, "cssH": 292, "canvasW": 520, "canvasH": 292, "nonBlankPixels": true, "bboxCount": 2 },
      "activeTabAfter": "tab-practice",
      "inlineCards": 1, "selfcheckCards": 0, "openSelfcheckCount": 4, "quizErr": null,
      "viewportH": 900, "scrollerClientH": 716, "scrollerScrollH": 716, "scrollerBottom": 850,
      "openSectionTop": 356, "openSectionBottom": 501, "bottomBarTop": 1060, "openVisibleAboveScrollerBottom": true,
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    },
    {
      "nodeId": "n-admin-distance",
      "activeTabBefore": "tab-lecture",
      "lectureTextLen": 2000,
      "coverageBadge": "原文覆盖 80%",
      "lectureErr": null,
      "drawerInfo": { "mode": "精准框选", "dataMode": "bbox", "pageIndicator": "第 109 / 178 页", "cssW": 520, "cssH": 292, "canvasW": 520, "canvasH": 292, "nonBlankPixels": true, "bboxCount": 2 },
      "activeTabAfter": "tab-practice",
      "inlineCards": 0, "selfcheckCards": 1, "openSelfcheckCount": 4, "quizErr": null,
      "viewportH": 900, "scrollerClientH": 716, "scrollerScrollH": 716, "scrollerBottom": 850,
      "openSectionTop": 588, "openSectionBottom": 734, "bottomBarTop": 959, "openVisibleAboveScrollerBottom": true,
      "newPageErrors": [],
      "newConsoleErrors": [
        "Failed to load resource: the server responded with a status of 404 (Not Found)",
        "Failed to load resource: the server responded with a status of 404 (Not Found)"
      ]
    }
  ],
  "directSelfcheck": { "url": "http://127.0.0.1:4573/c/qa_g2r4_main/learn/n-admin-distance?selfcheck=1", "activeTab": "tab-practice", "hasSelfcheckSection": true, "selfcheckCards": 1, "openSelfcheckCount": 4 },
  "doneIncludesAllThree": true,
  "threeStates": {
    "n-router": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T12:06:38.437Z" },
    "n-ipv4-address": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T12:06:42.104Z" },
    "n-admin-distance": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T12:06:45.654Z" }
  },
  "totalApiCalls": 75,
  "status429Count": 0,
  "pageErrors": [],
  "unhandledRejections": [],
  "consoleErrorsCount": 8
}
=== DB INSPECT STATE ===
{
  "done": ["n-router", "n-ipv4-address", "n-admin-distance"],
  "nodeStates": {
    "n-router": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T12:06:38.437Z" },
    "n-ipv4-address": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T12:06:42.104Z" },
    "n-admin-distance": { "p": 0.85, "source": "completed", "updatedAt": "2026-12-23T12:06:45.654Z" }
  },
  "dbUserNodeState": [
    { "node_id": "n-admin-distance", "p": 0.85, "source": "completed" },
    { "node_id": "n-ipv4-address", "p": 0.85, "source": "completed" },
    { "node_id": "n-router", "p": 0.85, "source": "completed" }
  ]
}
```

（注：`newConsoleErrors` 的 2 条/节点 404 为课程未预生成可选 `audio`/`diagrams` 资源的正常返回。目视核验截图：`ac1-1-n-router-drawer.png`、`ac1-3-n-admin-distance-practice.png`、`ac1-4-selfcheck-direct.png`，均清晰完整、蓝框精准、900px 无文字裁切。）

### AC1（3）23 档 `10..1000ms` 开关压力扫 + 缩放/旋转/切页/卸载 + 必中渲染中关闭/卸载 + 冷卸载

**执行命令 A（23 档 `10..1000ms` 含 `80ms` + 切节点重开同 PDF + 缩放/旋转/切页/SPA 卸载 + 扫后重绘校验）**

```powershell
node .tmp/workflow/qa-gate02-r4/verify-drawer-stress.mjs partA *> .tmp/workflow/qa-gate02-r4/stress-partA.log
$ec = $LASTEXITCODE
Write-Host "stress-partA exit=$ec"
Get-Content .tmp/workflow/qa-gate02-r4/stress-partA.log -Encoding utf8
```

**真实输出 A**（退出码 `0`）

```text
stress-partA exit=0
{
  "partA": {
    "totalCycles": 23,
    "delaysMs": [10, 20, 35, 50, 65, 75, 80, 85, 95, 110, 130, 160, 200, 250, 300, 380, 450, 520, 600, 700, 800, 900, 1000],
    "midRenderingCount": 1,
    "navHref": "/c/c_demo/plan",
    "postSweepCanvas": { "canvasW": 520, "canvasH": 292, "painted": true, "bboxCount": 2 },
    "pageErrors": [],
    "rejections": [],
    "consoleErrorsCount": 14,
    "status429": 0
  }
}
```

（目视核验 `stress-post-sweep-canvas.png`：压测后重新打开 `n-internetwork` 第 6 页，PDF 画布与 `sp2`/`sp9` 蓝框完整清晰。）

**执行命令 B（5/5 必中渲染中关闭 + 5/5 必中渲染中卸载 + 250% 缩放旋转切页即刻卸载）**

```powershell
node .tmp/workflow/qa-gate02-r4/verify-midrender-guaranteed.mjs *> .tmp/workflow/qa-gate02-r4/midrender-guaranteed.log
$ec = $LASTEXITCODE
Write-Host "midrender-guaranteed exit=$ec"
Get-Content .tmp/workflow/qa-gate02-r4/midrender-guaranteed.log -Encoding utf8
```

**真实输出 B**（退出码 `0`）

```text
midrender-guaranteed exit=0
{
  "closeMid": [
    { "i": 0, "extraDelayMs": 0, "caughtRendering": true },
    { "i": 1, "extraDelayMs": 25, "caughtRendering": true },
    { "i": 2, "extraDelayMs": 50, "caughtRendering": true },
    { "i": 3, "extraDelayMs": 75, "caughtRendering": true },
    { "i": 4, "extraDelayMs": 100, "caughtRendering": true }
  ],
  "unmountMid": [
    { "i": 0, "extraDelayMs": 0, "caughtRendering": true },
    { "i": 1, "extraDelayMs": 20, "caughtRendering": true },
    { "i": 2, "extraDelayMs": 40, "caughtRendering": true },
    { "i": 3, "extraDelayMs": 60, "caughtRendering": true },
    { "i": 4, "extraDelayMs": 80, "caughtRendering": true }
  ],
  "status429": 0,
  "pageErrors": [],
  "rejections": []
}
```

**执行命令 C（18 次冷 worker `0..300ms` 卸载与关闭即刻卸载）**

```powershell
node .tmp/workflow/qa-gate02-r4/verify-cold-unmount-80ms.mjs 0 6 *> .tmp/workflow/qa-gate02-r4/cold-unmount-b1.log
# （重启 API 获干净 60/min 窗口）
node .tmp/workflow/qa-gate02-r4/verify-cold-unmount-80ms.mjs 6 6 *> .tmp/workflow/qa-gate02-r4/cold-unmount-b2.log
node .tmp/workflow/qa-gate02-r4/verify-cold-unmount-80ms.mjs 0 0 with-close *> .tmp/workflow/qa-gate02-r4/cold-close-unmount.log
```

**真实输出 C**（退出码均为 `0`）

```text
cold-unmount-b1 exit=0
{ "totalTrials": 6, "status429": 0, "results": [
  { "d": 0, "rendering": false, "newErrs": 0 }, { "d": 20, "rendering": false, "newErrs": 0 },
  { "d": 40, "rendering": false, "newErrs": 0 }, { "d": 60, "rendering": false, "newErrs": 0 },
  { "d": 75, "rendering": false, "newErrs": 0 }, { "d": 80, "rendering": false, "newErrs": 0 }
], "pageErrors": [], "rejections": [] }

cold-unmount-b2 exit=0
{ "totalTrials": 6, "status429": 0, "results": [
  { "d": 85, "rendering": false, "newErrs": 0 }, { "d": 100, "rendering": true, "newErrs": 0 },
  { "d": 120, "rendering": false, "newErrs": 0 }, { "d": 150, "rendering": false, "newErrs": 0 },
  { "d": 200, "rendering": false, "newErrs": 0 }, { "d": 300, "rendering": false, "newErrs": 0 }
], "pageErrors": [], "rejections": [] }

cold-close-unmount exit=0
{ "totalTrials": 6, "status429": 0, "results": [
  { "d": 40, "closeThenUnmount": true, "newErrs": 0 }, { "d": 75, "closeThenUnmount": true, "newErrs": 0 },
  { "d": 80, "closeThenUnmount": true, "newErrs": 0 }, { "d": 85, "closeThenUnmount": true, "newErrs": 0 },
  { "d": 110, "closeThenUnmount": true, "newErrs": 0 }, { "d": 150, "closeThenUnmount": true, "newErrs": 0 }
], "pageErrors": [], "rejections": [] }
```

### AC1（4）3 份不同真实 PDF 文档切换与卸载竞态（`qa_g2r4_multi`）

**执行命令**

```powershell
node .tmp/workflow/qa-gate02-r4/verify-cross-pdf-race.mjs switch *> .tmp/workflow/qa-gate02-r4/cross-pdf-switch.log
node .tmp/workflow/qa-gate02-r4/verify-cross-pdf-race.mjs unmount part1 *> .tmp/workflow/qa-gate02-r4/cross-pdf-unmount-p1.log
# （重启 API 获干净 60/min 窗口）
node .tmp/workflow/qa-gate02-r4/verify-cross-pdf-race.mjs unmount part2 *> .tmp/workflow/qa-gate02-r4/cross-pdf-unmount-p2.log
```

**真实输出**（退出码均为 `0`）

```text
cross-pdf-switch exit=0
{
  "phase": "switch",
  "switchDelays": [0, 10, 30, 60, 80, 120, 200, 400, 80, 20],
  "reopenGaps": [0, 5, 15, 40, 80, 120],
  "docCState": { "pageInd": "第 1 / 6 页", "mode": "bbox", "cssW": 520, "bboxCount": 1 },
  "docAState": { "pageInd": "第 13 / 178 页", "mode": "bbox", "cssW": 520, "bboxCount": 1 },
  "docBState": { "pageInd": "第 5 / 116 页", "mode": "bbox", "cssW": 520, "bboxCount": 1 },
  "status429": 0,
  "pageErrors": [],
  "rejections": [],
  "consoleErrorsCount": 2
}

cross-pdf-unmount-p1 exit=0
{ "phase": "unmount", "status429": 0, "pageErrors": [], "rejections": [], "consoleErrorsCount": 2 }

cross-pdf-unmount-p2 exit=0
{ "phase": "unmount", "status429": 0, "pageErrors": [], "rejections": [], "consoleErrorsCount": 2 }
```

（目视核验截图：`multi-docC.png` 为《成都信息工程大学考试试卷》第 `1/6` 页、`multi-docA-final.png` 为 TCP/IP `Routers` 第 `13/178` 页、`multi-docB-final.png` 为线性代数 `n 阶行列式` 第 `5/116` 页，三份不同 PDF 切换后均正确绘制画布与 bbox。）

**判定（AC1）**：`PASS`

---

### 回归：`EvidenceDrawer` 实栈 PPTX 定位 + `1440→900` 缩放 + 单测 + `WEB-15` E2E

**执行命令 1（实栈 `n-internetwork` 第 6 页 PPTX 蓝框 + `1440→900` + `90°` 旋转）**

```powershell
node .tmp/workflow/qa-gate02-r4/verify-bbox-resize.mjs *> .tmp/workflow/qa-gate02-r4/bbox-resize.log
$e1 = $LASTEXITCODE
Write-Host "verify-bbox-resize exit=$e1"
Get-Content .tmp/workflow/qa-gate02-r4/bbox-resize.log -Encoding utf8
```

**真实输出 1**（退出码 `0`）

```text
verify-bbox-resize exit=0
{
  "at1440": {
    "viewportW": 1440, "cssW": 520, "cssH": 292, "rotation": "0", "mode": "bbox", "pageInd": "第 6 / 178 页",
    "rects": [
      { "blockId": "sp2", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)", "x0": 0.0375, "y0": 0.0427, "x1": 0.96, "y1": 0.1493 },
      { "blockId": "sp9", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)", "x0": 0.0525, "y0": 0.3013, "x1": 0.27, "y1": 0.3387 }
    ]
  },
  "at900": {
    "viewportW": 900, "cssW": 784, "cssH": 441, "rotation": "0", "mode": "bbox", "pageInd": "第 6 / 178 页",
    "rects": [
      { "blockId": "sp2", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)", "x0": 0.0375, "y0": 0.0427, "x1": 0.96, "y1": 0.1493 },
      { "blockId": "sp9", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)", "x0": 0.0525, "y0": 0.3013, "x1": 0.27, "y1": 0.3387 }
    ]
  },
  "maxRatioDelta1440to900": 0,
  "atRot90": {
    "viewportW": 900, "cssW": 784, "cssH": 1394, "rotation": "90", "mode": "bbox", "pageInd": "第 6 / 178 页",
    "rects": [
      { "blockId": "sp2", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)", "x0": 0.8507, "y0": 0.0375, "x1": 0.9573, "y1": 0.96 },
      { "blockId": "sp9", "stroke": "rgb(37, 99, 235)", "fill": "rgba(37, 99, 235, 0.18)", "x0": 0.6613, "y0": 0.0525, "x1": 0.6987, "y1": 0.27 }
    ]
  },
  "pageErrors": [],
  "rejections": []
}
```

（目视核验截图：`reg-bbox-1440.png`、`reg-bbox-900.png`、`reg-bbox-rot90.png`，蓝框均精准包覆 `Heterogeneity: the reason internetworks exist` 与 `Campus: 1G Ethernet`。）

**执行命令 2（`EvidenceDrawer.test.ts` 与全量 `test:e2e` 中的 `web15.spec.ts`）**

```powershell
pnpm --filter @examgraph/web test -- EvidenceDrawer.test.ts *> .tmp/workflow/qa-gate02-r4/evidence-drawer-unit.log
Get-Content .tmp/workflow/qa-gate02-r4/web-e2e.log -Encoding utf8 | Select-String -Pattern 'web15|passed|failed|skipped'
```

**真实输出 2**（退出码均为 `0`）

```text
evidence-drawer-unit exit=0
 ✓ src/components/EvidenceDrawer.test.ts (5 tests) 85ms
 Test Files  1 passed (1)
      Tests  5 passed (5)
   Duration  924ms (environment 72%, import 13%, tests 11%, transform 3%)

  ok 32 e2e\web15.spec.ts:7:1 › WEB-15 AC1/AC2：PDF.js 渲染与透明 SVG bbox 叠加在 1440→900 缩放与旋转后精确对齐，备注不画框 (1.1s)
  ok 33 e2e\web15.spec.ts:72:1 › WEB-15 AC3/AC4：失配/扫描/无渲染件三种降级各显可用证据，调参 1 秒内刷新计划 (1.1s)
  33 passed (37.1s)
```

**判定（回归）**：`PASS`

---

### 汇总核对（AC2–AC4）

- `AC2`（默认 `60/min` 限流 24 节点主线 4 视图遍历、批量接口 RLS、主动 429 与重试、429 不污染媒体缓存、全媒体缺失兜底）：**沿用 round 3 同基线实测结论**，详见 `qa_reports/GATE-02-round3.md` §六 AC2（本轮另实测 `EvidenceDrawer` PPTX 蓝框定位与 `1440→900` 缩放未回归）。
- `AC3`（`Plan.vue`/`Learn.vue` 8 组完成度边界、自检三态、DB `plan_feedback`、跨路由 `lastDiff`、D8 超预算锁定）：**沿用 round 3 同基线实测结论**，详见 `qa_reports/GATE-02-round3.md` §六 AC3（本轮 `pnpm verify` 与 `web09.spec.ts` 全绿）。
- `AC4`（正常档 4 项边编辑、`dryRunZeroWrite`、成环拦截、`buildEffectiveGraph`、章/节标题零裁切）：**沿用 round 3 同基线实测结论**，详见 `qa_reports/GATE-02-round3.md` §六 AC4（本轮 `web10.spec.ts`/`web11.spec.ts` 全绿）。
- 边界说明见 §三 第 4 条。

## 七、批次附加检查（共同基线全量存档）

| 检查项 | 结果 | 证据（日志位于 `.tmp/workflow/qa-gate02-r4/`） |
|--------|------|-----------------------------------------------|
| `pnpm lint` | **PASS** (`exit=0`) | `lint.log`（无错误） |
| `pnpm typecheck` | **PASS** (`exit=0`) | `typecheck.log`（全部 workspace `Done`） |
| `pnpm test` (`EXAMGRAPH_PG_TEST=1`, `:15432`) | **PASS** (`exit=0`) | `test.log`：125 passed \| 1 skipped (126) files；1129 passed \| 6 skipped (1135) tests（下附明细） |
| `pnpm check:boundaries` | **PASS** (`exit=0`) | `check-boundaries.log`：`合计：88 个文件，0 处违规（允许范围：0）` |
| `pnpm check:strict` | **PASS** (`exit=0`) | `check-strict.log`：`PASS  根 tsconfig 无错误` |
| `pnpm check:strict --negative` | **PASS** (`exit=0`) | `check-strict-neg.log`：TS7006/TS18047/TS2532/TS2375 全部 `PASS` |
| `pnpm schema:check` | **PASS** (`exit=0`) | `schema-check.log`：`全部 32 个 schema 一致` |
| `pnpm --filter @examgraph/web build` | **PASS** (`exit=0`) | `web-build.log`：`✓ built in 806ms` |
| `pnpm --filter @examgraph/web test:e2e` | **PASS** (`exit=0`) | `web-e2e.log`：`33 passed (37.1s)`（含 `web15.spec.ts` ok 32/33） |
| 公开契约 | **PASS** | `packages/*/src/index.ts` diff 为空；`courses.ts` 扩展 `GET /api/v1/courses/:id/doc-pages?pages=` 保留单页兼容；`lectures.ts` 新增 `GET /api/v1/courses/:id/lectures`；`data/presets/{tcpip-routing-2026,public-health-surveillance}/graph.json` 经校验仅修改 `"minutes"` 字段；无未获批 schema/API/导出变更。 |
| 无密钥入库 | **PASS** | 扫描全部 38 个待提交/新增文件（`sk-`/`AKIA`/`ghp_`/`PRIVATE KEY`/`API_KEY`/`SECRET_KEY`/`ACCESS_TOKEN`/`PASSWORD`）：`SECRET_SCAN: SCANNED=38 HITS=3`，逐条复核 3 处命中均为边 ID 子串（`-n-subnet-mask-n-route-determine-hard`、`-n-subnet-mask-n-dhcp-relay-soft`、`-n-subnet-mask-n-secondary-address-soft`），真实密钥 **0** 处。 |
| 测试断言完整性 | **PASS** | 检视全部 `*.test.ts` 与 `mock-api-server.mjs` `git diff` 删除行：无弱化或删除断言，仅增补测试用例（`EvidenceDrawer.test.ts` 新增 2 例，使 `apps/web` 由 164 增至 166）。 |
| 工作区无越界改动 | **PASS** | 临时服务已停止（`LISTEN_4573_4574=NONE`），数据库与对象目录清理完毕（`{"users":0,"courses":0,"quizPayloads":0,"courseGraphs":0,"studyState":0}`），验收结束仅新增本报告 `qa_reports/GATE-02-round4.md`。 |

`pnpm test` 逐包汇总原文（去 ANSI）：

```text
packages/schema test:  Test Files  2 passed (2) / Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5) / Tests  44 passed (44)
packages/db test:  Test Files  1 passed | 1 skipped (2) / Tests  38 passed | 6 skipped (44)
packages/docparse test:  Test Files  17 passed (17) / Tests  192 passed (192)
packages/engine test:  Test Files  14 passed (14) / Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16) / Tests  134 passed (134)
apps/web test:  Test Files  28 passed (28) / Tests  166 passed (166)
packages/eval test:  Test Files  6 passed (6) / Tests  32 passed (32)
apps/api test:  Test Files  22 passed (22) / Tests  116 passed (116)
root scripts/: Test Files  14 passed (14) / Tests  115 passed (115)
```

> 注：`packages/db` 的 `migration.test.ts`（6 条）默认连接 `:5432` 而非 `:15432`，故跳过。

## 八、规格疑问（可选）

无规格冲突。

## 九、结论摘要

`GATE-02` round 4 总判定为 **`PASS`**（AC1 及关联回归本轮实测 `PASS`，AC2–AC4 沿用 round 3 同基线 `PASS`）。round 3 唯一的 `Worker was terminated` 阻断在 23 档 `10..1000ms` 快速开关、5/5 必中渲染中关闭、5/5 必中渲染中卸载、18 次冷卸载与关闭即卸载、3 份真实 PDF 快速切换与慢载卸载中均已归零，PPTX 蓝框 `1440→900` 比例偏移 `0`，全量 `pnpm verify`、`schema:check`、`web build` 与 33/33 E2E 全绿。可归档本报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 并按 feature 提交。
