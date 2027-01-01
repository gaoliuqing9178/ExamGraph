# 验收报告 · GATE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | `GATE-02` |
| feature_title | T9 验今日任务→讲义→练习→完成/自检→重排（§11.2 检查点 2） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-22 / T9** |
| 报告生成时间 | 2026-12-22 20:06（CST） |
| 代码基线 | 分支 `dev`；HEAD `c4a64a06d84b05d315be6d176871d8239541b641` + 未提交 2 文件（`M data/presets/public-health-surveillance/graph.json`、`M data/presets/tcpip-routing-2026/graph.json`；派工单指纹 `BUNDLE_SHA256=b5e8b71c6079602c7ee77f9b3880f11ca033497c03f0b0a00a150dbdb7124e2a`；独立复算 `FILES_SHA256=e8221abd26b3baa96d5a80591443d414ac3b70c1572a15c09180aa8dd912bdb0`、`MANIFEST_SHA256=33163b56026e2fdc5fd3079c8ca3e610903245f30fb3ce487f617796baf0962d`、`DIFF_SHA256=a7bc176c9b6f1d3df0a0de0f8bdcc0572d739997f3adb838954ff36a860639fb`） |
| 验收档位与裁剪条件 | **正常模式**（未采用 `examgraph.md §11.2` 检查点 2 裁剪；`WEB-11` 全验确认、删除、反向、改类型及成环拦截） |
| 验收方 | Independent QA Verifier（全新上下文独立子代理，未参与实现） |
| 判定 | **FAIL** |

> [!NOTE]
> 本次独立验收在真实 Postgres（`localhost:15432`）+ 独立高位端口 Fastify（`127.0.0.1:4374`，默认限流 `60/min`）+ Vite（`127.0.0.1:4373`）+ 无头 Chromium（Playwright）栈上使用 `data/presets/tcpip-routing-2026/` 与 `.tmp/workflow/agent08/lectures.json`（及 `parsePptx` 实时解析 178 页 `doc_pages` + 原 PDF 渲染件）完成。未读取 `.tmp/workflow/gate02-*`，未修改任何源码/预置/断言/规格，结束前已停止服务并清理临时库行与对象文件。

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 自动化 Chromium 连续走查 3 个主线节点（`n-internetwork`→`n-topology`→`n-ipv4-address`）全程无阻断且分步截图齐全，但缺少 `check` 与 `tasks` 要求的**真实人工手动走查签字及人类主观感受记录**；依 `qa_template.md §3.2/§3.5` 禁伪造人工凭据，判 `FAIL`（附带记录节点完成时 `p` 被硬编码为 `0.9`）。详见 §六 AC1。 |
| AC2 | **FAIL** | 数据库层 17/17 主线节点均有讲义（9 `verified` + 8 `degraded`）与非空 `doc_pages`，全媒体缺失兜底课程（0 讲义/0 音频/0 图表）点击「查看原页」可渲染 20 块原文；但在默认限流 `60/min` 下连续打开 17 个主线节点时触发 **107 次 HTTP 429**，节点 #7 讲义静默变「生成中」、**节点 #8–#17（10/17 违例）讲义与原页同时失效且被前端静默吞错**。详见 §六 AC2。 |
| AC3 | **FAIL** | 自检通过（`0.40→0.85`、`0.90→0.90`）、自检失败（`0.85→0.50` 移出 `done`、`selfcheck_failed` 落库、重排入 `sprint`）、两路跳过、今日任务页横幅计数（`新增 1/顺延 2/移出 1`）、D8 超预算锁定任务保留与告警均符合预期；但**「完成任务」违反 §4.8**：`Plan.vue:181` 不更新 `nodeStates`（实测 `null`），`Learn.vue:593` 硬编码 `p: 0.9`（`target=80` 误写 `0.9`、`target=90` 低于 `p′=0.92`、`prevP=0.95` 回退到 `0.9`）。详见 §六 AC3。 |
| AC4 | **PASS** | 正常档（无 §11.2 裁剪）实测确认、改类型（hard→soft）、反向、删除四项已有边操作及成环拒绝均 `dry-run` 零写入、102 ms 内重排、重载后 UI 与 Postgres `state.edits` 及 `buildEffectiveGraph` 有效图（59→58 边）完全一致；**另检出 P1 视觉回归 defect**：`Graph.vue:929-984` 节点卡片标题被 flex 压缩至 `clientHeight=3px`（`heightPx=0.99`）几乎不可见。详见 §六 AC4。 |

### Checkpoint 汇总（`qa_template.md §4.3`）

1. **通关条件逐条列出（`feature_list.json` `GATE-02.acceptance`）**：
   - `AC1`：连续学完 3 个节点全程无阻断（手动走查；录屏或分步截图）→ **FAIL**
   - `AC2`：非空主线的每个任务都有至少一种实际可用的学习方式（I10）（逐个打开主线节点的讲义、音频或原页，另测媒体缺失时的兜底；检查的任务数 >0，违例为 0）→ **FAIL**
   - `AC3`：完成和自检驱动掌握度更新与后续重排（自检通过、失败、跳过；对照服务端 `p`、`done`、旧/新计划和今日已开始任务；`p/done` 符合 §4.8，横幅数字与实际差异一致，已锁定项按 D8 处理）→ **FAIL**
   - `AC4`：边编辑在所选档位真实可用（确认、删除边后重载并核对有效图和重排；正常档另验反向/改类型，记录负责人采用的裁剪条件）→ **PASS**（附 P1 视觉缺陷）
2. **本周期（T9）全部 feature 判定分布**（来源：`feature_list.json` 与 `qa_reports/INDEX.md`）：
   - T9 共 6 项：`WEB-07`（`done` / round 2 PASS）、`WEB-08`（`done` / round 2 PASS）、`WEB-09`（`done` / round 2 PASS）、`WEB-10`（`done` / round 2 PASS）、`WEB-11`（`done` / round 1 PASS）、`GATE-02`（`todo` / **本轮 round 1 FAIL**）。
   - T9 分布：PASS **5** 项 / FAIL **1** 项 / BLOCKED **0** 项（全量 69 项现状：`done=55`、`todo=14`）。
3. **降级决策建议（`examgraph.md §11.2`）**：
   - 检查点 2 原定触发条件为「学习页或依赖画布超期 → 裁剪边反向/改类型」。本轮**边编辑四项动作已全部通过**，故**不建议触发 §11.2 裁剪**。
   - 当前阻塞均属 **L0 核心闭环缺陷与验收凭据缺口**（AC3 §4.8 完成度写入错误、AC2 连续浏览触发 60/min 限流与前端吞错、AC1 缺真实人类走查签字与主观感受），须直接修复后在 **L0/正常档**复验 `GATE-02` round 2。
4. **不做的事**：本报告不夹带新功能需求（如听讲播放器、图表画布等仍归 T10 后续项）。

### 任务核对（`GATE-02.tasks`）

- 用主金标课程走一遍完整学习链路：已在真实栈走查 `tcpip-routing-2026`（`qa_gate02_r1_main`），详见 AC1/AC2/AC3/AC4。
- 核对 I10：DB 层 17/17 有讲义+原页，全媒体缺失兜底课程可退回原页 20 块；但默认限流 `60/min` 连续打开 17 个主线节点时后 10 项违例（详见 AC2）。
- 记录单节点学习耗时与主观感受：已记录自动化走查墙钟/UI 耗时（节点 1：`3440 ms / 已用 0 分 03 秒`；节点 2：`1419 ms / 已用 0 分 01 秒`；节点 3：`2797 ms / 已用 0 分 03 秒`）。**真实人类学习耗时与主观感受：未提供**（本轮无真实人类参与，严禁伪造）。
- 按实际档位执行 WEB-11：按正常模式执行全部 4 种已有边操作（确认、改类型、反向、删除）及成环拦截，未采用 §11.2 裁剪。

## 三、通过 / 失败原因

### AC1 失败（缺人工走查签字与主观感受凭据）
- **期望**：按 `feature_list.json` `GATE-02` AC1 `check: "手动走查"`、`tasks`「记录单节点学习耗时与主观感受」及 `qa_template.md §3.2/§3.5`，须提供**非开发/非验收 Agent 真实人类**的手动走查结论、实际单节点耗时与主观感受记录（及分步截图/录屏）。
- **实际**：本轮仅完成无头 Chromium 自动化走查（`n-internetwork` → `n-topology` [精简版 33%] → `n-ipv4-address`，零 `pageerror`，8 张截图均已目视检查无白屏/遮挡），`humanSubjectiveNote` 为 `"NOT PROVIDED — automated Chromium walkthrough only; no human subjective feedback or human sign-off fabricated."`。
- **定位**：验收凭据缺口（无对应人类声明文件）。另发现自动化走查中 `Learn.vue:593` 在完成 3 个节点后将 `p` 全写成 `0.9`（详见 AC3）。
- **影响范围**：无法替代真实陌生用户的可读性、交互流畅度与主观疲劳度判断。
- **严重级别**：P0（阻断 GATE-02 AC1 签收）。

### AC2 失败（默认 `60/min` 限流下连续打开主线节点触发 10/17 I10 违例，且前端静默吞错）
- **期望**：非空主线每个任务在真实默认配置下都能取得至少 1 种可用学习方式（讲义或音频或原页），检查任务数 >0，违例为 `0`。
- **实际**：`mainlineTaskCount = 17`，在默认 `RATE_LIMIT_GENERAL = 60/min` 下逐个通过页面导航打开 17 个主线节点并检查四视图时，共触发 **`rateLimit429Count = 107`**（`consoleErrorsCount = 109`）：
  - 节点 #1–#6：讲义与原页均可用（`i10Pass: true`）；
  - 节点 #7（`n-dns`）：`GET /lectures/n-dns` 429 后被误显示为「讲义生成中」，仅靠 `source`（16 块）勉强通过；
  - **节点 #8–#17（`n-unnumbered`、`n-rsvp`、`n-ipv6-addressing`、`n-ipv6-motivation`、`n-l2-switch`、`n-secondary-address`、`n-multicast-basics`、`n-router`、`n-encapsulation`、`n-tcpip-stack`）**：`GET /lectures/:nodeId` 与 `GET /doc-pages` 同时 429，导致 `usableLecture = false`、`usableAudio = false`、`usableSource = false`（`sourceBlocks = 0`，仅余 `node.summary` 兜底文案），**`violationsCount = 10`**。
  - 对比：DB 层 `DB_I10_CHECK` 显示 17/17 节点均具讲义（9 `verified` + 8 `degraded`）与非空原页（`missingLecture: []`, `missingPage: []`）；单独在无 429 窗口测全媒体缺失课程 `qa_gate02_r1_fallback` 时，兜底跳转「查看原页」成功渲染 20 块（`1229` 字符）。
- **定位**：
  - `apps/api/src/config.ts:16`：`export const RATE_LIMIT_GENERAL = 60;`
  - `apps/web/src/views/Learn.vue:472`：每次切换视图 Tab（`handleSelectView`）立即触发一次 `POST /state`，4 个 Tab 即 4 次计入限流请求，加上切节点时的 `POST /state` + `POST /events` + `GET /lectures` + `GET /doc-pages` + `GET /quiz` ≈ 每节点 9–10 次请求（>7 节点即爆 60/min）。
  - `apps/web/src/views/Learn.vue:394-396`：`.catch(() => ({ status: 'pending' }))` 把 429 静默伪装为「讲义生成中」。
  - `apps/web/src/views/Learn.vue:277-280`：`catch { docPage.value = null; docPageStatus.value = 'missing'; }` 把 429 静默伪装为「暂无原页布局数据」。
- **影响范围**：任何连续快速切换 ≥7 个节点及视图的用户都会看到「讲义生成中 + 暂无原页」假象，实际触发 I10 违例。
- **严重级别**：P0（阻断 GATE-02 AC2 验收）。

### AC3 失败（`Plan.vue` 与 `Learn.vue` 的「标记完成」均违反 §4.8 掌握度更新规则）
- **期望**：按 `examgraph.md §4.8`：「**完成任务**：`p ← max(p, p′)`，`source = completed`，加入 `done`」（其中 `target=60 → p′=0.70`、`target=80 → p′=0.85`、`target=90 → p′=0.92`）。
- **实际**：
  1. **今日任务页 `Plan.vue`「标记完成」（Case A）**：`nodeId='n-internetwork'`，`target=80`（期望 `p′=0.85`、`source='completed'`），实际返回 `inDone: true`，但 **`afterApiNodeState: null`**、**`afterDbNodeState: null`**（`public.user_node_state` 无行，完全未写入掌握度）。
  2. **学习页 `Learn.vue`「标记完成」（Case B）**：硬编码 `p: 0.9`：
     - `target=80, p′=0.85, prevP=0.30` → 期望 `0.85`，实际 **`0.9`**；
     - `target=90, p′=0.92, prevP=0.30` → 期望 `0.92`，实际 **`0.9`**（低于 `p′`）；
     - `target=80, p′=0.85, prevP=0.95` → 期望 `0.95`，实际 **`0.9`**（**倒退** `-0.05`！）。
  3. **附带观察（非主阻塞但影响体验/口径）**：
     - `caseD_selfcheckFail`：从学习页自检失败并自动重排后返回 `/plan` 时，**`changeBannerVisibleWhenReturningToPlan: false`**（`Plan.vue:47` 的 `changeDiff` 仅存在组件本地内存，未跨路由保留旧/新计划对比）。
     - `caseA` 横幅文案把 `n-l2-switch:core` 从第 2 天提前到第 1 天也标为「顺延」（`Plan.vue:383`、`apps/web/src/lib/plan.ts:191-196`）。
- **定位**：
  - `apps/web/src/views/Plan.vue:181`：`const updatedState = await client.saveState(courseId.value, { done: [task.nodeId] });`
  - `apps/api/src/state.ts:119-120`：`mergeState` 仅合并 `done` 并集，不自动更新 `nodeStates`。
  - `apps/web/src/views/Learn.vue:588-598`：硬编码 `p: 0.9, source: 'completed'`，未复用 `@examgraph/engine` 的 `applyMasteryEvent(..., { kind: 'complete', nodeId }, { pPost, at })`。
- **影响范围**：所有通过「今日任务」或「学习页」点击标记完成的节点，导致后续期望分、掌握度颜色档及依赖画布显示全部失准。
- **严重级别**：P0（阻断 GATE-02 AC3 验收）。

### AC4 附带 P1 视觉缺陷（不阻断功能断言，须在后续修复）
- **现象**：在依赖画布（`ac4-01-ch1-initial.png` 至 `ac4-06-cycle-rejected.png`）中，**所有节点卡片的标题文字均被裁切几乎不可见**，实测 `.node-title` `text="Internetwork heterogeneity"`、`heightPx: 0.99`、`clientHeight: 3`、`scrollHeight: 16`、`fontSize: "13px"`、`flexShrink: "1"`、`overflow: "hidden"`（父卡片 `cardClientHeight: 64`）。
- **定位**：`apps/web/src/views/Graph.vue:929-984`（固定卡片高度 `68px` 的 flex column 内，`.node-title` 未设置 `flex-shrink: 0`）。另记：`ac4` 中 `e-n-router-n-encapsulation-hard` 与 `e-n-router-n-distance-vector-hard` 中点重合，鼠标点中了后者（见 `ac4.log`）。
- **严重级别**：P1（严重影响画布可读性，建议随本轮修复一并处理并复验 `WEB-10`）。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Docker Desktop（postgres:16-alpine 在 localhost:15432）
cd H:\ExamGraph

# 1. 运行批次附加检查（需提前 docker compose up -d）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm lint; pnpm typecheck; pnpm test; pnpm check:boundaries; pnpm check:strict; pnpm check:strict --negative
pnpm schema:check
pnpm engine11:sensitivity
pnpm --filter @examgraph/eval test

# 2. 注入主金标预置课程（50 节点/59 边/50 讲义/50 题/178 页 doc_pages + 原 PDF）及 3 节点媒体全缺失兜底课程
pnpm exec tsx .tmp/workflow/qa-gate02-r1/seed.ts seed

# 3. 另开两个终端启动独立高位端口服务（避免占用 4273/4274）
# 终端 A（API，默认 60/min 限流）：
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:QA_API_PORT='4374'
pnpm exec tsx .tmp/workflow/qa-gate02-r1/serve-api.ts
# 终端 B（Web）：
$env:VITE_API_PROXY='http://127.0.0.1:4374'
pnpm --filter @examgraph/web dev --host 127.0.0.1 --port 4373 --strictPort

# 4. 逐项执行独立 QA 脚本（每次间重启终端 A 以获得干净的 60/min 窗口）
pnpm exec tsx .tmp/workflow/qa-gate02-r1/seed.ts reset; node .tmp/workflow/qa-gate02-r1/verify-ac1.mjs
# （重启终端 A）
pnpm exec tsx .tmp/workflow/qa-gate02-r1/seed.ts reset; node .tmp/workflow/qa-gate02-r1/verify-ac2.mjs
# （重启终端 A）
node .tmp/workflow/qa-gate02-r1/verify-ac2-fallback.mjs
pnpm exec tsx .tmp/workflow/qa-gate02-r1/check-ac2-db.ts
# （重启终端 A）
node .tmp/workflow/qa-gate02-r1/verify-ac3.mjs part1
# （重启终端 A）
node .tmp/workflow/qa-gate02-r1/verify-ac3.mjs part2
# （重启终端 A）
node .tmp/workflow/qa-gate02-r1/verify-ac3-caseF.mjs
# （重启终端 A）
node .tmp/workflow/qa-gate02-r1/verify-ac4.mjs
pnpm exec tsx .tmp/workflow/qa-gate02-r1/check-ac4-effective.ts
node .tmp/workflow/qa-gate02-r1/check-ac4-dom.mjs

# 5. 清理测试数据与临时对象
pnpm exec tsx .tmp/workflow/qa-gate02-r1/seed.ts cleanup
pnpm exec tsx .tmp/workflow/qa-gate02-r1/verify-cleanup.ts
Remove-Item -Recurse -Force .tmp/workflow/qa-gate02-r1/objects -ErrorAction SilentlyContinue
```

**复现稳定性**：AC2 429 违例、AC3 完成度违反 §4.8（`Plan.vue` null / `Learn.vue` 0.9）、AC4 节点标题裁切均为 **每次必现**（AC2 在连续 17 节点浏览测试中稳定复现 2/2 次；第 1 次因 `fbGraph.json` 返回 429 抛出 TypeError，加状态判断后稳定产出 `violationsCount: 10`）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,quiz.json,source/TCPIP_Concepts_and_IP_Routing_2026_enUS.{pptx,pdf}}` + `.tmp/workflow/agent08/lectures.json`。

## 五、解决方案

**修复方案 A（推荐）**

1. **修复 AC3（§4.8 完成度更新）**
   - 改动文件：`apps/web/src/views/Plan.vue`（line 175–186）、`apps/web/src/views/Learn.vue`（line 581–600）
   - 改动内容：统一复用 `@examgraph/engine` 既有 `applyMasteryEvent`（与 `Learn.vue` 的随堂/自检口径一致）：
     ```ts
     import { applyMasteryEvent } from '@examgraph/engine';
     // Plan.vue markComplete(task) 与 Learn.vue handleMarkComplete() 共用：
     const params = paramsFromState(currentState);
     const prevNodeState = currentState.nodeStates[task.nodeId] ?? {
       p: params.pFloor,
       source: 'default' as const,
       updatedAt: nowIso,
     };
     const outcome = applyMasteryEvent(
       {
         nodeStates: { ...currentState.nodeStates, [task.nodeId]: prevNodeState },
         done: currentState.done,
       },
       { kind: 'complete', nodeId: task.nodeId },
       { pPost: params.pPost, at: nowIso },
     );
     const updatedState = await client.saveState(courseId.value, {
       done: outcome.done,
       nodeStates: { [task.nodeId]: outcome.nodeStates[task.nodeId]! },
     });
     ```
   - 同时可按需把 `diffPlans` 最近一次旧/新计划差异写入 `usePlanStore()`，以便从 `Learn.vue` 自检失败重排返回 `/plan` 时也能显示变动横幅；将 `Plan.vue:383` 的「顺延」按 `next.day < previous.day` 区分「提前 / 顺延 / 调整」。
   - 回归风险：补单测覆盖 `Plan.vue` 与 `Learn.vue` 在 `target=60/80/90` 与 `prevP=0.95` 四组用例，并确认 `done` 写入不覆盖其他节点状态。
   - 预计工作量：1–1.5 小时。

2. **修复 AC2（限流请求风暴与 429 静默吞错）**
   - 改动文件：`apps/web/src/views/Learn.vue`（lines 277–280、394–396、467–474、609–615）、可选 `apps/web/src/stores/lecture.ts` 与 `stores/learn.ts`
   - 改动内容：
     - 对 `handleSelectView` 的 `POST /state` 增加 800ms–1s 防抖（或在切节点/离开页面前合并写一次），并缓存 `docPage` 与 `lecture`（已就绪者不再重拉）；
     - 区分 HTTP `429` 与 `202 pending` / `404 missing`：在 `api/client.ts` 的 `getLecture`/`getDocPage` 中暴露错误码或 `status`，`Learn.vue` 遇到 `429` 时显示明确「请求过于频繁，请稍后重试（带重试按钮）」横幅，**不得**吞错伪装成「讲义生成中」或「暂无原页布局数据」；
     - 核查是否需要按节点细化 `/audio`·`/diagrams` 404 缓存（此前 `WEB-07` 已提示）。
   - 回归风险：需验证 `WEB-07` 的 `<250ms` 快速切节点防串写与离开页面 `persistCurrentIfDirty` 仍及时落盘。
   - 预计工作量：2 小时。

3. **修复 AC4 附带 P1 缺陷（画布节点标题裁切）**
   - 改动文件：`apps/web/src/views/Graph.vue`（lines 760–764、929–984）与 `apps/web/src/components/graph/Aggregate.ts`（`nodeVisualSize`）
   - 改动内容：给 `.node-title` 增加 `flex-shrink: 0; min-height: 16px;`，并适当增大节点卡片最小高度（如 `minHeight: 80px`，同步调整 `nodeVisualSize` 高度给 ELK 留出间距），确保标题在 `1440×900` 下完整可读；可选为重叠边增加悬停高亮或 `offset`。
   - 回归风险：调整 `nodeVisualSize` 后须重跑 `WEB-10` 50/80 节点可见性与点击高亮回归。
   - 预计工作量：0.5–1 小时。

4. **补齐 AC1 人工凭据**
   - 由真实人类（非开发 Agent、非验收 Agent）在修复后的页面亲自连续学完 3 个节点，记录真实单节点耗时与主观感受，写入独立文件（如 `data/reports/gate02-human-walkthrough-2026-12-22.md`），含声明人、日期与过程截图/感受原文。

**验收复跑清单**
- `GATE-02`：AC1（人工签字 + 截图）、AC2（17 节点默认限流连续遍历零违例 + 全媒体缺失兜底）、AC3（`Plan.vue` 与 `Learn.vue` 完成度四组边界 + 自检三态 + D8 锁定）、AC4（确认/改类型/反向/删除 + 成环 + 标题可见性截图）。
- 关联回归：`WEB-06`、`WEB-07`、`WEB-08`、`WEB-10`（若修改 `nodeVisualSize`）。

## 六、证据附录

### AC1（自动化 Chromium 走查候选证据 + 人工凭据缺失）

**执行命令**

```powershell
cd H:\ExamGraph
try { $h = Invoke-RestMethod -Uri 'http://127.0.0.1:4374/health' -TimeoutSec 5; Write-Host "API_HEALTH=$($h | ConvertTo-Json -Compress)" } catch { Write-Error $_; exit 1 }; pnpm exec tsx .tmp/workflow/qa-gate02-r1/seed.ts reset; node .tmp/workflow/qa-gate02-r1/verify-ac1.mjs *> .tmp/workflow/qa-gate02-r1/ac1.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r1/ac1.log -Encoding utf8; exit $ec
```

**真实输出**（退出码 `0`）

```text
API_HEALTH={"status":"ok","version":"0.1.0"}
[reset] done
{"phase":"init","courseId":"qa_gate02_r1_main","taskCount":17,"expected":{"before":15.000000000000007,"after":37.295,"target":80,"threshold":80,"feasible":true},"first5Nodes":[{"id":"n-internetwork:core","nodeId":"n-internetwork","day":1,"minutes":15,"modes":["listen","read"],"lectureStatus":"ready","audioStatus":"pending"},{"id":"n-topology:core","nodeId":"n-topology","day":1,"minutes":15,"modes":["listen","read"],"lectureStatus":"degraded","audioStatus":"pending"},{"id":"n-ipv4-address:core","nodeId":"n-ipv4-address","day":1,"minutes":23,"modes":["listen","practice","read"],"lectureStatus":"ready","audioStatus":"pending"},{"id":"n-admin-distance:core","nodeId":"n-admin-distance","day":1,"minutes":15,"modes":["listen","read"],"lectureStatus":"ready","audioStatus":"pending"},{"id":"n-autonomous-system:core","nodeId":"n-autonomous-system","day":1,"minutes":15,"modes":["listen","read"],"lectureStatus":"ready","audioStatus":"pending"}]}
{
  "ac": "AC1",
  "visitedNodes": [
    "n-internetwork",
    "n-topology",
    "n-ipv4-address"
  ],
  "steps": [
    {
      "step": 1,
      "nodeId": "n-internetwork",
      "initialView": "listen",
      "lectureTextLen": 3779,
      "isDegradedBanner": false,
      "sourceBlockCount": 20,
      "hasQuizCards": 0,
      "hasOpenSelfcheck": 1,
      "elapsedUiText": "已用 0 分 03 秒",
      "wallMs": 3440
    },
    {
      "step": 2,
      "nodeId": "n-topology",
      "initialView": "listen",
      "lectureTextLen": 1717,
      "isDegradedBanner": true,
      "sourceBlockCount": 30,
      "hasQuizCards": 1,
      "hasOpenSelfcheck": 1,
      "elapsedUiText": "已用 0 分 01 秒",
      "wallMs": 1419
    },
    {
      "step": 3,
      "nodeId": "n-ipv4-address",
      "initialView": "listen",
      "lectureTextLen": 3685,
      "isDegradedBanner": false,
      "sourceBlockCount": 17,
      "hasQuizCards": 1,
      "hasOpenSelfcheck": 1,
      "elapsedUiText": "已用 0 分 03 秒",
      "wallMs": 2797
    }
  ],
  "finalDone": [
    "n-internetwork",
    "n-topology",
    "n-ipv4-address"
  ],
  "finalNodeStates": {
    "n-internetwork": {
      "p": 0.9,
      "source": "completed",
      "updatedAt": "2026-12-22T11:55:45.232Z"
    },
    "n-topology": {
      "p": 0.9,
      "source": "completed",
      "updatedAt": "2026-12-22T11:55:46.716Z"
    },
    "n-ipv4-address": {
      "p": 0.9,
      "source": "completed",
      "updatedAt": "2026-12-22T11:55:49.581Z"
    }
  },
  "latestPlan": {
    "id": "p_ec68c6bf-1349-4552-99e1-7aff586f0ebf",
    "expected": {
      "after": 41.714999999999996,
      "before": 19.87500000000001,
      "target": 80,
      "feasible": true,
      "threshold": 80
    },
    "tasks_len": 17
  },
  "learningEventsCount": 15,
  "consoleErrors": [
    "Failed to load resource: the server responded with a status of 404 (Not Found)",
    "Failed to load resource: the server responded with a status of 404 (Not Found)"
  ],
  "pageErrors": [],
  "badResponses": [
    {
      "status": 404,
      "url": "http://127.0.0.1:4373/api/v1/courses/qa_gate02_r1_main/audio/n-internetwork"
    },
    {
      "status": 404,
      "url": "http://127.0.0.1:4373/api/v1/courses/qa_gate02_r1_main/diagrams/n-internetwork"
    }
  ],
  "humanSubjectiveNote": "NOT PROVIDED — automated Chromium walkthrough only; no human subjective feedback or human sign-off fabricated."
}
```

**分步截图（已逐张 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r1/ac1-01-plan.png`：3 天共 17 张任务卡，`当前期望分 15.0 → 完成计划后预计分 37.3 / 目标分 80`、`距离目标还差 42.7 分`，无白屏/报错。
- `.tmp/workflow/qa-gate02-r1/ac1-02-node1-lecture.png`：`Internetwork heterogeneity` 讲义 `原文覆盖 100%`、左栏大纲/右栏证据/关联真题/术语表完整渲染。
- `.tmp/workflow/qa-gate02-r1/ac1-02b-node1-drawer.png`：PDF 证据抽屉正常渲染第 6/178 页并高亮蓝色 bbox 框 `sp2` 与 `sp9`，右侧原文块列表同步高亮。
- `.tmp/workflow/qa-gate02-r1/ac1-03-node2-lecture.png`：`Routed internetwork topology` 正常显示 `讲义 精简版` tab 角标、`精简版 · 原文覆盖 33%` 与黄色「以原页为准」横幅，顶部显示「已标记完成」。
- `.tmp/workflow/qa-gate02-r1/ac1-03b-node2-practice.png`：显示随堂单选卡（`AI 双通道核验`）与 3 条开放自检（`不判分 · L0 口头自查`）。
- `.tmp/workflow/qa-gate02-r1/ac1-04-node3-lecture.png`：`IPv4 addressing and CIDR` 讲义 `原文覆盖 100%`，正常渲染。
- `.tmp/workflow/qa-gate02-r1/ac1-04b-node3-practice.png`：显示数值填空随堂卡（`模板生成`）与 3 条开放自检。
- `.tmp/workflow/qa-gate02-r1/ac1-05-plan-after.png`：返回今日任务后预计分更新为 `19.9 → 41.7 / 80`，显示黄色警告「时间极紧，保底考点已占去超过 60% 预算」，已完成 3 节点不再出现。

**判定**：`FAIL`（自动化候选证据齐全；缺真实人类手动走查签字与人类主观感受记录，严禁伪造）。

---

### AC2（17 节点 I10 实测 + 全媒体缺失兜底 + DB 核对）

**执行命令（主线 17 节点连续浏览）**

```powershell
cd H:\ExamGraph
try { $h = Invoke-RestMethod -Uri 'http://127.0.0.1:4374/health' -TimeoutSec 5; Write-Host "API_HEALTH=$($h | ConvertTo-Json -Compress)" } catch { Write-Error $_; exit 1 }; pnpm exec tsx .tmp/workflow/qa-gate02-r1/seed.ts reset; node .tmp/workflow/qa-gate02-r1/verify-ac2.mjs *> .tmp/workflow/qa-gate02-r1/ac2.log; $ec=$LASTEXITCODE; Get-Content .tmp/workflow/qa-gate02-r1/ac2.log -Encoding utf8; exit $ec
```

**真实输出（完整日志 `.tmp/workflow/qa-gate02-r1/ac2.log`，下为汇总脚本原文输出及 `violations` 原文片段）**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/workflow/qa-gate02-r1/check-ac2-db.ts
```

```text
AC2_SUMMARY: {
  "mainlineTaskCount": 17,
  "uniqueMainlineNodes": 17,
  "checkedCount": 17,
  "violationsCount": 10,
  "rateLimit429Count": 107,
  "other4xxCount": 2,
  "nodes1to8": [
    {
      "index": 1,
      "nodeId": "n-internetwork",
      "usableLecture": true,
      "isDegraded": false,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 20,
      "i10Pass": true
    },
    {
      "index": 2,
      "nodeId": "n-topology",
      "usableLecture": true,
      "isDegraded": true,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 30,
      "i10Pass": true
    },
    {
      "index": 3,
      "nodeId": "n-ipv4-address",
      "usableLecture": true,
      "isDegraded": false,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 17,
      "i10Pass": true
    },
    {
      "index": 4,
      "nodeId": "n-admin-distance",
      "usableLecture": true,
      "isDegraded": false,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 34,
      "i10Pass": true
    },
    {
      "index": 5,
      "nodeId": "n-autonomous-system",
      "usableLecture": true,
      "isDegraded": false,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 14,
      "i10Pass": true
    },
    {
      "index": 6,
      "nodeId": "n-dhcp-relay",
      "usableLecture": true,
      "isDegraded": true,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 14,
      "i10Pass": true
    },
    {
      "index": 7,
      "nodeId": "n-dns",
      "usableLecture": false,
      "isDegraded": false,
      "usableAudio": false,
      "usableSource": true,
      "sourceBlocks": 16,
      "i10Pass": true
    },
    {
      "index": 8,
      "nodeId": "n-unnumbered",
      "usableLecture": false,
      "isDegraded": false,
      "usableAudio": false,
      "usableSource": false,
      "sourceBlocks": 0,
      "i10Pass": false
    }
  ]
}
DB_I10_CHECK: {
  "totalUnique": 17,
  "lecturesFound": 17,
  "lecturesByStatus": {
    "degraded": 8,
    "verified": 9
  },
  "pagesWithBlocks": 17,
  "missingLecture": [],
  "missingPage": []
}
```

`ac2.log` 末尾 HTTP 响应统计原文（节选）：

```text
  "other4xxCount": 2,
  "other4xxSample": [
    {
      "status": 404,
      "url": "http://127.0.0.1:4373/api/v1/courses/qa_gate02_r1_main/audio/n-internetwork"
    },
    {
      "status": 404,
      "url": "http://127.0.0.1:4373/api/v1/courses/qa_gate02_r1_main/diagrams/n-internetwork"
    }
  ],
  "consoleErrorsCount": 109,
  "pageErrors": [],
  "fbStateStatus": 429,
  "fbGraphStatus": 429
```

（完整 `violations` 列表为节点 #8–#17：`n-unnumbered`、`n-rsvp`、`n-ipv6-addressing`、`n-ipv6-motivation`、`n-l2-switch`、`n-secondary-address`、`n-multicast-basics`、`n-router`、`n-encapsulation`、`n-tcpip-stack`，全部因 HTTP 429 致 `usableLecture=false` 且 `sourceBlocks=0`，原文存于 `.tmp/workflow/qa-gate02-r1/ac2.log`。）

**执行命令（独立窗口验证全媒体缺失兜底课程 `qa_gate02_r1_fallback`）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r1/verify-ac2-fallback.mjs *> .tmp/workflow/qa-gate02-r1/ac2-fallback.log; Get-Content .tmp/workflow/qa-gate02-r1/ac2-fallback.log -Encoding utf8
```

**真实输出**（退出码 `0`）

```text
API_HEALTH={"status":"ok","version":"0.1.0"}
{
  "courseId": "qa_gate02_r1_fallback",
  "nodeId": "fb_n-internetwork",
  "lecturePlaceholderText": "讲义生成中，可先切换至「原页」或「练习」继续学习。\n\n查看原页\n开始练习",
  "listenPlaceholderText": "音频尚未就绪（可继续阅读讲义或练习）。",
  "diagramPlaceholderText": "当前节点暂无图表（可继续阅读讲义、原页或练习）。",
  "sourceBlocks": 20,
  "sourceTextLen": 1229,
  "fallbackUsable": true,
  "pageErrors": []
}
```

**截图（已 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r1/ac2-verified-lecture.png`、`ac2-degraded-lecture.png`、`ac2-listen-missing-fallback.png`（音频未就绪仍展示讲义原文 §8.3）、`ac2-source-page.png`（原页 20 块可读）、`ac2-full-missing-lecture-fallback.png`（讲义占位含「查看原页」「开始练习」）、`ac2-full-missing-source-fallback.png`（点击「查看原页」后正常显示 `qa_fb_pptx` 第 6 页块列表）。

**判定**：`FAIL`（默认限流下连续打开 17 个主线节点触发 107 次 HTTP 429，10/17 违例且前端静默吞错）。

---

### AC3（完成、自检三态、横幅差异、D8 锁定）

**执行命令（part1：Case A 今日任务页完成+跳过、Case B 学习页完成三组边界、Case C 自检通过两组）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r1/verify-ac3.mjs part1 | Out-File -FilePath .tmp/workflow/qa-gate02-r1/ac3-part1.log -Encoding utf8; Get-Content .tmp/workflow/qa-gate02-r1/ac3-part1.log -Encoding utf8
```

**真实输出**（退出码 `0`）

```text
API_HEALTH={"status":"ok","version":"0.1.0"}
{
  "ac": "AC3",
  "mode": "part1",
  "caseA_planCompleteAndSkip": {
    "nodeId": "n-internetwork",
    "target": 80,
    "expectedPPost": 0.85,
    "beforeNodeState": null,
    "afterApiNodeState": null,
    "afterDbNodeState": null,
    "inDone": true,
    "bannerText": "计划已更新：新增 1 项、顺延 2 项、移出 1 项",
    "independentDiff": {
      "added": 1,
      "moved": 2,
      "removed": 1,
      "addedIds": [
        "n-ipv4-header:core"
      ],
      "removedIds": [
        "n-internetwork:core"
      ],
      "movedIds": [
        "n-l2-switch:core",
        "n-secondary-address:core"
      ]
    },
    "promptVisible": true,
    "promptGoneAfterSkip": true,
    "feedbackAfterSkip": [],
    "conformsToSpec48": false
  },
  "caseB_learnCompleteMastery": [
    {
      "label": "target80_prevP0.30",
      "expectedP": 0.85,
      "actualNodeState": {
        "p": 0.9,
        "source": "completed",
        "updatedAt": "2026-12-22T12:00:22.756Z"
      },
      "inDone": true,
      "matchesSpec48": false
    },
    {
      "label": "target90_prevP0.30",
      "expectedP": 0.92,
      "actualNodeState": {
        "p": 0.9,
        "source": "completed",
        "updatedAt": "2026-12-22T12:00:23.673Z"
      },
      "inDone": true,
      "matchesSpec48": false
    },
    {
      "label": "target80_prevP0.95",
      "expectedP": 0.95,
      "actualNodeState": {
        "p": 0.9,
        "source": "completed",
        "updatedAt": "2026-12-22T12:00:24.589Z"
      },
      "inDone": true,
      "matchesSpec48": false
    }
  ],
  "caseC_selfcheckPass": [
    {
      "label": "pass_from_0.40",
      "itemId": "q-026-dns",
      "gradePayloadKeys": [
        [
          "answer",
          "itemId"
        ]
      ],
      "summaryText": "自检通过，掌握度已提升至 0.85。",
      "expectedP": 0.85,
      "actualNodeState": {
        "p": 0.85,
        "source": "completed",
        "updatedAt": "2026-12-22T12:00:25.637Z"
      },
      "inDone": true,
      "matchesSpec48": true
    },
    {
      "label": "pass_from_0.90",
      "itemId": "q-026-dns",
      "gradePayloadKeys": [
        [
          "answer",
          "itemId"
        ]
      ],
      "summaryText": "自检通过，掌握度已提升至 0.90。",
      "expectedP": 0.9,
      "actualNodeState": {
        "p": 0.9,
        "source": "completed",
        "updatedAt": "2026-12-22T12:00:26.771Z"
      },
      "inDone": true,
      "matchesSpec48": true
    }
  ]
}
```

**执行命令（part2：Case D 自检失败、Case E 学习页跳过自检）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r1/verify-ac3.mjs part2 | Out-File -FilePath .tmp/workflow/qa-gate02-r1/ac3-part2.log -Encoding utf8; Get-Content .tmp/workflow/qa-gate02-r1/ac3-part2.log -Encoding utf8
```

**真实输出（节选 Case D/E；Case F 初次用 `minutes:10` 触发 DailyBudgetSchema `too_small` 后改用合规 `30` 分钟重跑）**

```text
  "caseD_selfcheckFail": {
    "nodeId": "n-dns",
    "beforeInDone": true,
    "beforeInTasks": false,
    "summaryText": "自检未通过，掌握度调整至 0.50，已移出已完成并触发重排。",
    "expectedP": 0.5,
    "actualNodeState": {
      "p": 0.5,
      "source": "completed",
      "updatedAt": "2026-12-22T12:01:52.670Z"
    },
    "afterInDone": false,
    "planFeedbackRows": [
      {
        "node_id": "n-dns",
        "kind": "selfcheck_failed"
      }
    ],
    "afterInTasks": false,
    "afterInSprint": true,
    "afterInDefer": false,
    "judgmentPenalty": null,
    "diffFromOldPlan": {
      "added": 1,
      "moved": 0,
      "removed": 1,
      "addedIds": [
        "n-protocol-port:core"
      ],
      "removedIds": [
        "n-multicast-basics:core"
      ],
      "movedIds": []
    },
    "changeBannerVisibleWhenReturningToPlan": false,
    "matchesSpec48": true
  },
  "caseE_learnSelfcheckSkip": {
    "msg": "已跳过本节点自检，掌握度与计划不变。",
    "pAfter": 0.65,
    "inDoneAfter": true,
    "feedbackRows": [],
    "gradeCallsAfterSkip": 0,
    "planCallsAfterSkip": 0
  },
```

**执行命令（Case F：D8 今日已开始任务 42 分钟 > 净容量 27 分钟超预算锁定）**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r1/verify-ac3-caseF.mjs | Out-File -FilePath .tmp/workflow/qa-gate02-r1/ac3-caseF.log -Encoding utf8; Get-Content .tmp/workflow/qa-gate02-r1/ac3-caseF.log -Encoding utf8
```

**真实输出**（退出码 `0`）

```text
API_HEALTH={"status":"ok","version":"0.1.0"}
{
  "ac": "AC3-CaseF",
  "selectedLongTask": {
    "id": "n-six-steps:core",
    "nodeId": "n-six-steps",
    "day": 1,
    "minutes": 42,
    "kind": "core"
  },
  "uiDataLockedBeforeShrink": "true",
  "shrunkBudget": [
    {
      "date": "2026-12-22",
      "minutes": 30
    }
  ],
  "shrunkNetCapacity": 27,
  "shrunkPlanStatus": 200,
  "preservedTaskAfterShrink": {
    "id": "n-six-steps:core",
    "nodeId": "n-six-steps",
    "day": 1,
    "minutes": 42,
    "kind": "core"
  },
  "exactPreserved": true,
  "totalTasksAfterShrink": 1,
  "serverWarnings": [
    "已锁定任务超过当日容量，已保留且该日不再新增任务"
  ],
  "uiWarnings": [
    "已锁定任务超过当日容量，已保留且该日不再新增任务"
  ]
}
```

**截图（已 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r1/ac3-caseA-plan-complete-banner.png`：横幅精确显示 `新增 1 项、顺延 2 项、移出 1 项`，右下角 Toast `想花 1 分钟做 2 道题确认真会了吗？` 含 `[开始自检]`/`[先跳过]`（另可见 `第 2 天 → 第 1 天` 被文言称为「顺延」）。
- `.tmp/workflow/qa-gate02-r1/ac3-caseC-selfcheck-pass.png` / `ac3-caseD-selfcheck-fail.png`：正确/错误判定与解析完整呈现（底端汇总条在 900px 视口需轻微滚动）。
- `.tmp/workflow/qa-gate02-r1/ac3-caseF-locked-badge.png` / `ac3-caseF-locked-overbudget.png`：`已锁定` 徽章与「已锁定任务超过当日容量，已保留且该日不再新增任务」告警清晰可见。

**判定**：`FAIL`（`Plan.vue:181` 写入 `nodeStates=null`、`Learn.vue:593` 硬编码 `p=0.9`，均违反 §4.8）。

---

### AC4（正常档 4 种边编辑动作 + 成环拦截 + 有效图与 DOM 核对）

**执行命令**

```powershell
cd H:\ExamGraph
node .tmp/workflow/qa-gate02-r1/verify-ac4.mjs | Out-File -FilePath .tmp/workflow/qa-gate02-r1/ac4.log -Encoding utf8; Get-Content .tmp/workflow/qa-gate02-r1/ac4.log -Encoding utf8
pnpm exec tsx .tmp/workflow/qa-gate02-r1/check-ac4-effective.ts
node .tmp/workflow/qa-gate02-r1/check-ac4-dom.mjs
```

**真实输出**（三命令退出码均为 `0`）

```text
API_HEALTH={"status":"ok","version":"0.1.0"}
{
  "ac": "AC4",
  "mode": "normal (no §11.2 trimming)",
  "initialPlan": {
    "taskCount": 17,
    "expected": {
      "before": 15.000000000000007,
      "after": 37.295,
      "target": 80,
      "threshold": 80,
      "feasible": true
    }
  },
  "ch1Id": "ch1-general-routing",
  "actions": [
    {
      "action": "confirm",
      "edgeId": "e-n-internetwork-n-l2-switch-hard",
      "clickInfo": { "x": 528.568478924055, "y": 258.3106533263908, "frac": 0.5, "hitEdge": true, "opened": true, "titleNow": "Internetwork heterogeneity → Bridges and Layer 2 switches" },
      "dryRunZeroWrite": true,
      "replanMs": 70,
      "banner": "计划已重排（70 ms）：确认先修边（n-internetwork → n-l2-switch），预计分 37.3",
      "persistedEdit": { "action": "confirm" },
      "plansCountAfter": 2,
      "confirmBadgeAfterReload": true
    },
    {
      "action": "setType",
      "edgeId": "e-n-l2-switch-n-router-hard",
      "beforeTypeLabel": "硬依赖",
      "clickInfo": { "x": 820.7877245962809, "y": 258.3106533263908, "frac": 0.5, "hitEdge": true, "opened": true, "titleNow": "Bridges and Layer 2 switches → Routers and Layer 3 forwarding" },
      "dryRunZeroWrite": true,
      "replanMs": 100,
      "banner": "计划已重排（100 ms）：切换为软依赖（n-l2-switch → n-router），预计分 37.75",
      "persistedEdit": { "type": "soft", "action": "setType" },
      "plansCountAfter": 3,
      "latestPlanAfter": { "id": "p_df545702-7f02-407b-8cf9-5e0e904ee7ab", "expected": { "after": 37.749999999999986, "before": 15.000000000000007, "target": 80, "feasible": true, "threshold": 80 }, "tasks_len": 18 },
      "afterTypeLabelReload": "软依赖"
    },
    {
      "action": "reverse",
      "edgeId": "e-n-router-n-autonomous-system-hard",
      "beforeTitle": "Routers and Layer 3 forwarding → Autonomous systems",
      "clickInfo": { "x": 1114.2194612554304, "y": 309.1155317175853, "frac": 0.5, "hitEdge": true, "opened": true, "titleNow": "Routers and Layer 3 forwarding → Autonomous systems" },
      "dryRunZeroWrite": true,
      "replanMs": 102,
      "banner": "计划已重排（102 ms）：反向边方向（n-router → n-autonomous-system），预计分 37.75",
      "persistedEdit": { "action": "reverse" },
      "plansCountAfter": 4,
      "afterTitleRevReload": "Autonomous systems → Routers and Layer 3 forwarding"
    },
    {
      "action": "delete",
      "edgeId": "e-n-router-n-encapsulation-hard",
      "clickInfo": { "x": 1114.2194612554304, "y": 370.3785226775108, "frac": 0.5, "hitEdge": false, "opened": true, "titleNow": "Routers and Layer 3 forwarding → Distance-vector routing" },
      "dryRunZeroWrite": true,
      "replanMs": 102,
      "banner": "计划已重排（102 ms）：删除边（n-router → n-distance-vector），预计分 37.75",
      "persistedEdit": null,
      "plansCountAfter": 5,
      "deletedEdgeCountAfterReload": 1
    }
  ],
  "cycleRejection": {
    "attempted": "n-l2-switch -> n-internetwork",
    "inlineAlertText": "无法应用编辑：检测到循环依赖 n-internetwork→n-l2-switch→n-internetwork（Internetwork heterogeneity→Bridges and Layer 2 switches→Internetwork heterogeneity）",
    "draftPreviewCount": 0,
    "editsUnchanged": true,
    "plansCountUnchanged": true
  }
}
```

`check-ac4-effective.ts` 原文输出：

```text
{
  "originalEdgeCount": 59,
  "effectiveEdgeCount": 58,
  "edits": {
    "e-n-l2-switch-n-router-hard": {
      "action": "setType",
      "type": "soft"
    },
    "e-n-internetwork-n-l2-switch-hard": {
      "action": "confirm"
    },
    "e-n-router-n-distance-vector-hard": {
      "action": "delete"
    },
    "e-n-router-n-autonomous-system-hard": {
      "action": "reverse"
    }
  },
  "checkedEdges": [
    {
      "id": "e-n-internetwork-n-l2-switch-hard",
      "original": { "source": "n-internetwork", "target": "n-l2-switch", "type": "hard" },
      "effective": { "source": "n-internetwork", "target": "n-l2-switch", "type": "hard", "confirmed": true }
    },
    {
      "id": "e-n-l2-switch-n-router-hard",
      "original": { "source": "n-l2-switch", "target": "n-router", "type": "hard" },
      "effective": { "source": "n-l2-switch", "target": "n-router", "type": "soft", "confirmed": false }
    },
    {
      "id": "e-n-router-n-autonomous-system-hard",
      "original": { "source": "n-router", "target": "n-autonomous-system", "type": "soft" },
      "effective": { "source": "n-autonomous-system", "target": "n-router", "type": "soft", "confirmed": false }
    },
    {
      "id": "e-n-router-n-distance-vector-hard",
      "original": { "source": "n-router", "target": "n-distance-vector", "type": "hard" },
      "effective": null
    }
  ]
}
```

`check-ac4-dom.mjs` 原文输出：

```text
{
  "delEdgeDomCount": 0,
  "encEdgeDomCount": 1,
  "revEdgeDomCount": 1,
  "titleMetrics": {
    "text": "Internetwork heterogeneity",
    "heightPx": 0.99,
    "scrollHeight": 16,
    "clientHeight": 3,
    "fontSize": "13px",
    "flexShrink": "1",
    "overflow": "hidden",
    "cardHeightPx": 24.01,
    "cardClientHeight": 64,
    "cardScrollHeight": 64
  }
}
```

（注：`actions[3]` 的 `clickInfo.hitEdge=false` 系两条边中点重合，实际删除了 `e-n-router-n-distance-vector-hard`，`check-ac4-dom.mjs` 已证实其在重载后 DOM 为 `0`、`effective: null`。）

**截图（已 `read_file` 目视核验）**
- `.tmp/workflow/qa-gate02-r1/ac4-01-ch1-initial.png`、`ac4-02-confirm.png`、`ac4-03-toggle-type.png`、`ac4-04-reverse.png`、`ac4-05-delete-reloaded.png`（`#3` 已与原节点断开）、`ac4-06-cycle-rejected.png`（可见边编辑表单；内联告警在 900px 视口下沿需滚动）。**目视发现 P1 缺陷**：所有节点卡片中间标题文本均被裁切不可见。

**判定**：`PASS`（正常档 4 种边操作与成环拦截全部达成，P1 节点标题裁切回归已单列）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify`（分阶段保留日志与退出码） | **PASS**（附注 `packages/db` 6 条因未设 `DATABASE_URL` skip） | `LINT_EXIT=0`、`TYPECHECK_EXIT=0`、`TEST_EXIT=0`、`BOUNDARIES_EXIT=0`、`STRICT_EXIT=0`、`STRICT_NEG_EXIT=0`（日志位于 `.tmp/workflow/qa-gate02-r1/verify-*.log`）。测试汇总原文见下方。 |
| `pnpm schema:check` | **PASS** | `SCHEMA_CHECK_EXIT=0`：`全部 32 个 schema 一致`。 |
| `pnpm engine11:sensitivity` | **PASS** | `ENGINE11_EXIT=0`：`courseId: "tcpip-routing-2026"`, `nodes: 50`, `iterations: 40`, `seed: 654584188`, `elapsedMs: 53.318`, `counts: { "稳健必学": 7, "边界摇摆": 6, "稳健暂缓": 37 }`, `sum: 50`, `ok: true`。 |
| `pnpm --filter @examgraph/eval test` | **PASS** | `EVAL_TEST_EXIT=0`：`Test Files 6 passed (6) / Tests 32 passed (32) / Duration 3.44s`。 |
| 公开契约与预设改动范围 | **PASS** | `git diff --name-only` 仅 `data/presets/public-health-surveillance/graph.json`（12 节点 `minutes` 15–24、`lt15=0`）与 `data/presets/tcpip-routing-2026/graph.json`（50 节点 `minutes` 15–61、`lt15=0`），`git diff` 过滤非 `"minutes"` 行输出为空；`packages/schema` / `apps/api` / `packages/engine` / `packages/docparse` 均 0 改动。 |
| ADR-3 包边界 | **PASS** | `合计：88 个文件，0 处违规（允许范围：0）`（`schema` 13、`engine` 32、`docparse` 43）。 |
| 无密钥入库 | **PASS** | `git grep -nE 'sk-[A-Za-z0-9]{20,}|ARK_API_KEY=.{16,}|DASHSCOPE_API_KEY=.{16,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY' -- ':!*.lock' ':!pnpm-lock.yaml'` 仅命中历史 `qa_reports/*.md` 中的扫描命令字符串，业务源码与配置 0 真实密钥；`.env.local` 未跟踪。 |
| 环境清理 | **PASS** | 已终止全部临时服务（`4373`/`4374` 无监听），`CLEANUP_VERIFY: {"users":0,"courses":0,"plans":0,"docs":0}`，临时 `objects/` 已删除，`git status -sb` 仅含派工时 2 份 `M` 文件（另加本报告）。 |

`verify-test.log` 各工作区汇总原文：

```text
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/media test:  Test Files  5 passed (5)
packages/media test:       Tests  44 passed (44)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  129 passed (129)
apps/web test:  Test Files  28 passed (28)
apps/web test:       Tests  155 passed (155)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
apps/api test:  Test Files  21 passed (21)
apps/api test:       Tests  115 passed (115)
 Test Files  14 passed (14)
      Tests  115 passed (115)
```

`verify-strict-neg.log` 原文：

```text
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

## 八、规格疑问（可选）

1. **`expected.feasible` 口径与 §6.2 告警入口**：`packages/engine/src/tiers.ts:182` 计算 `feasible: expected(new Set(model.ids)) >= params.target + params.margin`（以全图 50 节点全学为基准）。在 `3 天 × 120 分钟` 预算下，主金标 `after=37.3 / target=80`（`距离目标还差 42.7 分`）仍返回 `feasible: true`，因此 `Plan.vue` 不显示「增加每日时长 / 降低目标分」快捷入口。建议负责人确认：§6.2 的 `feasible === false` 究竟指「理论不可达」还是「当前预算下不可达」。
2. **AC1 人工凭据拆分口径**：`GATE-02` AC1 的 `check` 为「手动走查」、task 3 要求「记录单节点学习耗时与主观感受」。建议负责人参照 `TRACK-01` / `qa_template.md §3.5` 明确：在 round 2 中是拆为「机器无阻断走查 + 独立人工体验声明」，还是由真实人类直接重跑签字。
3. **AC3 跨页面重排变动横幅**：`Plan.vue:47` 的 `changeDiff` 仅在当前页操作时生成，从 `Learn.vue` 自检失败触发重排后跳回 `/plan` 不显示横幅；另 `Plan.vue:383` 将任务从第 2 天提前至第 1 天也标为「顺延」。建议明确 AC3 的横幅核对范围与文言区分。
4. **AC2 连续浏览与 `RATE_LIMIT_GENERAL = 60/min`**：当前 `Learn.vue` 每次切 Tab 即发 `POST /state`，且 `lecture`/`doc-pages`/`quiz` 逐节点请求，快速浏览 >7 节点即超 `60/min`。建议明确是仅靠前端防抖/缓存+显式 429 重试提示解决，还是调整 `POST /state` 等读/写端点限流配额。

## 九、结论摘要

**`GATE-02` round 1 总判定：`FAIL`**（AC1 `FAIL`、AC2 `FAIL`、AC3 `FAIL`、AC4 `PASS` 附 P1 视觉缺陷）。
阻断项：① `Plan.vue:181`（写入 `nodeStates=null`）与 `Learn.vue:593`（硬编码 `p=0.9`）违反 §4.8 完成度更新规则；② 默认 `60/min` 限流下连续打开 17 个主线节点触发 107 次 429、导致 10/17 I10 违例且前端静默吞错；③ AC1 缺真实人类手动走查签字与主观感受记录。
附带检出 `Graph.vue:929-984` 节点标题被 flex 压缩至 `clientHeight=3px` 的 P1 回归，以及 4 条待负责人裁决的规格疑问。
批次附加检查全绿（32/32 schema 一致、ADR-3 0 违规、无密钥入库、`eval`/`engine11` 均通过）；临时服务与数据库数据已全部清理。
下一步：按 §五修复 AC2/AC3 及 `Graph.vue` 标题裁切，并补齐 AC1 真实人工走查记录后派全新子代理复验 `GATE-02` round 2。
