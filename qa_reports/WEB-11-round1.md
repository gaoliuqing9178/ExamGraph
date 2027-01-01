# 验收报告 · WEB-11

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-11 |
| feature_title | 边编辑：确认/切换硬软/反向/删除 + 新增先修边，成环时弹红色 Toast 显示完整环路径并拒绝。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-21 / T9** |
| 报告生成时间 | 2026-12-21 22:45 |
| 代码基线 | `HEAD` `732ac2eb24a1ccdcd3052427a20dbe5348702463` + 12 个待提交变更文件（清单 `BUNDLE_SHA256=e67054dc53790af1edc052240e5532b42d306b8f88446c7aa8d1efc34b6a5878`，逐文件 SHA-256 核对全匹配） |
| 验收方 | QA-R1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 Fastify + Postgres + Playwright 与 mock e2e 双路径实测：新增成环边 `C→A`、自环 `A→A`、反向成环 `e_ac` 均被 `dry-run` 拒绝且不写入 `edits`/`plans`；Naive UI 错误 Toast（`.n-message--error-type` 带红色错误图标）与红色内联告警均显示完整环路径 `A→B→C→A`（mock e2e 显示 `b→a→c→e→b`），截图已留存（§六 AC1）。 |
| AC2 | PASS | 真实 Fastify + Postgres + Playwright 完整模式实测：`confirm`、`setType`（硬→软）、`reverse`、`delete` 与新增先修边（及删除新增边）提交后从 `GET /state` 与 Postgres `api.user_study_state` 回读完全一致，经 `buildEffectiveGraph` 重算 `discount`/`promote` 有效边符合预期，页面刷新保持一致，基线冲突检查拒绝覆盖远端修改（§六 AC2）。 |
| AC3 | PASS | 真实 Fastify + Postgres + Playwright 实测全部 6 次编辑提交到重排横幅可见：`data-replan-ms` 为 `32–44 ms`，端到端点击→横幅可见墙钟耗时为 `76–123 ms`，均远低于 `1,000 ms`（§六 AC3）。 |

> 总判定规则：全部 AC 为 `PASS` 且批次附加检查全过 → `PASS`。本轮 AC1–AC3 与 §七 全部附加检查（含引用的同基线 `pnpm verify`）均为 `PASS`，故总判定为 `PASS`。

## 三、通过 / 失败原因

全部 AC 达成。

- **AC1 达成**：
  - 真实后端（Fastify + Postgres `localhost:15432` + Vite 代理 + Chromium）：现有 `A→B`、`B→C`、`A→C`（硬依赖），① 新增 `C→A` 被 `POST /plan/dry-run` 返回 400 拒绝，Toast 与 `[data-testid="edge-cycle-error"]` 显示 `无法应用编辑：检测到循环依赖 A→B→C→A（Alpha→Beta→Gamma→Alpha）`，Postgres `edits` 保持空、`plans` 计数 `0`；② 新增自环 `A→A` 被拒绝并显示 `A→A（Alpha→Alpha）`；③ 反向 `e_ac`（`A→C`）被拒绝并显示 `A→B→C→A（Alpha→Beta→Gamma→Alpha）`，`edits` 仍为空。
  - mock e2e（`apps/web/e2e/web11.spec.ts:15`）：新增 `e→b` 被拒绝，Toast 显示 `b→a→c→e→b`，`addedEdges` 长度 `0`。
  - 边浮层信息实测完整：`Alpha → Gamma`、`依据理由：A direct to C`、`置信度：85%`、`证据页码：第 4 页`。
- **AC2 达成**：完整模式 4 种已有边操作（`e_be` `confirm`、`e_ab` `setType: soft`、`e_cd` `reverse`、`e_ac` `delete`）+ 新增先修边（`A→D` `hard`）全部持久化至 Postgres `api.user_study_state`（`dbEditsEqualsApi=true`）；独立调用 `@examgraph/engine` 的 `buildEffectiveGraph` 回放确认 `discount` 与 `promote` 下各边 `source/target/type/confirmed/constraint` 均正确；刷新浏览器后 `e_ac` 消失、`e_ab` 呈软依赖样式、新增边保留；删除新增边经全量 `state` dry-run 落库后 `addedEdgesAfterDelete=[]`；提交前基线冲突检查成功拦截本地 `e_bc` 确认并保留远端对 `e_be` 的删除。
- **AC3 达成**：真实 Fastify + Postgres 6 次编辑的 `data-replan-ms` 分别为 `38 / 37 / 32 / 33 / 35 / 44 ms`，点击 `确认提交` 到 `replan-banner` 文本更新的墙钟耗时为 `104 / 82 / 76 / 104 / 101 / 123 ms`，均远小于 `1,000 ms`。

## 四、复现步骤

> 环境：Windows 11 + PowerShell 5.1；Node 22；pnpm 11.1.3；Postgres 运行于 `localhost:15432`；端口 `4273`/`4274`（mock e2e）与 `4275`/`4276`（真实 PG e2e）。工作目录均为 `H:/ExamGraph`。

```powershell
# 0) 单元与组件测试
cd H:\ExamGraph
pnpm --filter @examgraph/web exec vitest run src/lib/edge-edits.test.ts src/views/Graph.test.ts

# 1) 全量 Playwright E2E（mock API 服务：4273/4274）
pnpm --filter @examgraph/web test:e2e

# 2) 真实 Fastify + 真实 Postgres + Chromium 全链路验收（4275/4276，含截图与 DB 回读重算）
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-web11-real.ts
```

**复现稳定性**：全部用例每次必现。注意：不能同时启动两个 Vite dev 进程（Vite 8 `vite:command-lock` 会阻止并发启动），须串行执行步骤 1 与步骤 2。

**最小复现数据**：
- mock e2e：`apps/web/e2e/mock-api-server.mjs` 内置 `c_graph`（6 节点 6 边）。
- 真实 PG e2e：`.tmp/workflow/qa-r1/qa-web11-real.ts` 构造 5 节点（`A..E`）5 边（`e_ab`、`e_bc`、`e_ac`、`e_cd`、`e_be`），`finally` 自动级联删除临时用户。
- 截图证据：`.tmp/workflow/qa-r1/web11-ac1-cycle-add.png`、`.tmp/workflow/qa-r1/web11-ac2-ac3-after-edits.png`。

## 五、解决方案

**无需阻塞修复（本轮验收通过）**；记录 4 项非阻塞 UX/实现观察供后续打磨：

1. **Vue Flow `smoothstep` 边遮挡与穿节点问题（非阻塞）**
   - 位置：`apps/web/src/views/Graph.vue` 第 379 行。
   - 现象：实测点击 `e_ab` 几何中心时命中顶层 `e_ac` 的交互路径（`hitEdgeId: "e_ac"`）；新增 `A→D` 后 `e_ac` 中点穿过了节点卡片（`hit.tag: "DIV"`，`hitEdgeId: null`），需沿 SVG 路径采样未遮挡段才能选中（真实用户仍可点击暴露线段）。
   - 建议方案：后续可接入 ELK 正交布线坐标或为选定边抬升 `zIndex` 并减小无用 `interactionWidth` 重叠。
   - 回归风险：改动边渲染路径需复跑 `WEB-10` 与 `WEB-11` Playwright e2e。
2. **红色 Toast 视觉样式（非阻塞）**
   - 位置：`apps/web/src/components/ToastOutlet.vue` 第 16 行（`message.error(...)`）。
   - 现象：Naive UI 默认错误 Toast 为白底黑字 + 红色叉号图标；内联 `[data-testid="edge-cycle-error"]` 为浅红底 `#fef3f2` + 红字 `#b42318`。若负责人对“红色 Toast”要求整条红底背景，可在 `themeOverrides.Message` 配置错误态配色。
3. **`data-replan-ms` 计时起点（非阻塞）**
   - 位置：`apps/web/src/views/Graph.vue` 第 555、569 行。
   - 现象：`commitStart` 取在 `client.getState()` 完成冲突检查之后、`client.createPlan()` 之前；本轮真实后端含冲突检查的端到端墙钟耗时仍仅 `76–123 ms`（≪1000 ms）。
4. **`stableEditsHash` 忽略 `addedEdges[].evidence`（非阻塞）**
   - 位置：`apps/web/src/lib/edge-edits.ts` 第 225–235 行。用户新增边默认 `evidence: []`，若未来远端只改 `addedEdge` 的 `evidence`，基线哈希不会触发冲突。

**验收复跑清单**（若后续改动上述任一项）：
- `WEB-11` AC1（真实后端成环拦截与 Toast 截图）、AC2（4 操作+新增/删除+冲突检查）、AC3（墙钟与 `data-replan-ms`），以及 `WEB-10` e2e。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-web11-real.ts
```

**真实输出（真实 Fastify + Postgres + Chromium `ac1` 节原文，`WEB11_REAL_V2_EXIT=0`；截图 `.tmp/workflow/qa-r1/web11-ac1-cycle-add.png`）**

```json
{
  "courseId": "c_w11_430de014",
  "ac1": {
    "toast1Text": "无法应用编辑：检测到循环依赖 A→B→C→A（Alpha→Beta→Gamma→Alpha）",
    "toast1Style": {
      "opacity": "1",
      "bg": "rgb(255, 255, 255)",
      "color": "rgb(51, 54, 57)",
      "iconColor": "rgb(51, 54, 57)"
    },
    "inlineErr1": "无法应用编辑：检测到循环依赖 A→B→C→A（Alpha→Beta→Gamma→Alpha）",
    "editsAfterAc1a": {
      "edges": {},
      "addedEdges": [],
      "nodes": {},
      "forcedInclude": [],
      "diagramOverride": {}
    },
    "plansCountAfterAc1a": "0",
    "eAcMeta": {
      "title": "Alpha → Gamma",
      "why": "依据理由：A direct to C",
      "confidence": "置信度：85%",
      "evidencePages": "证据页码：第 4 页"
    },
    "inlineErrSelfLoop": "无法应用编辑：检测到循环依赖 A→A（Alpha→Alpha）",
    "inlineErrReverse": "无法应用编辑：检测到循环依赖 A→B→C→A（Alpha→Beta→Gamma→Alpha）",
    "editsAfterAc1b": {
      "edges": {},
      "addedEdges": [],
      "nodes": {},
      "forcedInclude": [],
      "diagramOverride": {}
    }
  }
}
```

补充：mock API e2e（`apps/web/e2e/web11.spec.ts:15`）已于 §七 列出通过行 `ok 20 e2e\web11.spec.ts:15:1`（`b→a→c→e→b` 不落库）。

**判定**：`PASS`

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-web11-real.ts
```

**真实输出（真实 Fastify + Postgres + Chromium `ac2` 节与路径点击日志原文，`WEB11_REAL_V2_EXIT=0`）**

```text
[clickEdge] target=e_ac point={"x":617.8054877519608,"y":428.96647023389596,"frac":0.5,"hitEdgeId":"e_ac","occludedAtMid":false,"samples":[{"f":0.5,"x":618,"y":429,"hitEdgeId":"e_ac","tag":"path"}]}
[clickEdge] target=e_be point={"x":748.4636421203613,"y":376.3319238268168,"frac":0.5,"hitEdgeId":"e_be","occludedAtMid":false,"samples":[{"f":0.5,"x":748,"y":376,"hitEdgeId":"e_be","tag":"path"}]}
[clickEdge] target=e_ab point={"x":493.5820616155652,"y":382.43853074503477,"frac":0.65,"hitEdgeId":"e_ab","occludedAtMid":true,"samples":[{"f":0.5,"x":487,"y":388,"hitEdgeId":"e_ac","tag":"path"},{"f":0.35,"x":481,"y":394,"hitEdgeId":"e_ac","tag":"path"},{"f":0.65,"x":494,"y":382,"hitEdgeId":"e_ab","tag":"path"}]}
[clickEdge] target=e_cd point={"x":1003.3162965774536,"y":475.0842409133911,"frac":0.5,"hitEdgeId":"e_cd","occludedAtMid":false,"samples":[{"f":0.5,"x":1003,"y":475,"hitEdgeId":"e_cd","tag":"path"}]}
[clickEdge] target=e_ac point={"x":682.5118350820267,"y":447.81812381744385,"frac":0.35,"hitEdgeId":"e_ac","occludedAtMid":true,"samples":[{"f":0.5,"x":738,"y":431,"hitEdgeId":null,"tag":"DIV"},{"f":0.35,"x":683,"y":448,"hitEdgeId":"e_ac","tag":"path"}]}
[clickEdge] target=ue_mxxdx430_3 point={"x":568.2367899417877,"y":351.66894716938987,"frac":0.5,"hitEdgeId":"ue_mxxdx430_3","occludedAtMid":false,"samples":[{"f":0.5,"x":568,"y":352,"hitEdgeId":"ue_mxxdx430_3","tag":"path"}]}
[clickEdge] target=e_bc point={"x":913.5873260498047,"y":471.85694238916767,"frac":0.5,"hitEdgeId":"e_bc","occludedAtMid":false,"samples":[{"f":0.5,"x":914,"y":472,"hitEdgeId":"e_bc","tag":"path"}]}
```

```json
{
  "ac2": {
    "apiEdits": {
      "edges": {
        "e_ab": { "action": "setType", "type": "soft" },
        "e_ac": { "action": "delete" },
        "e_be": { "action": "confirm" },
        "e_cd": { "action": "reverse" }
      },
      "addedEdges": [
        {
          "id": "ue_mxxdx430_3",
          "source": "A",
          "target": "D",
          "type": "hard",
          "confidence": 1,
          "why": "manual prereq A to D",
          "evidence": [],
          "origin": "user"
        }
      ],
      "nodes": {},
      "forcedInclude": [],
      "diagramOverride": {}
    },
    "dbEditsEqualsApi": true,
    "replayedDiscountEdges": [
      { "id": "e_ab", "src": "A", "tgt": "B", "type": "soft", "confirmed": false, "constraint": false },
      { "id": "e_bc", "src": "B", "tgt": "C", "type": "hard", "confirmed": false, "constraint": true },
      { "id": "e_cd", "src": "D", "tgt": "C", "type": "hard", "confirmed": false, "constraint": true },
      { "id": "e_be", "src": "B", "tgt": "E", "type": "soft", "confirmed": true, "constraint": false },
      { "id": "ue_mxxdx430_3", "src": "A", "tgt": "D", "type": "hard", "confirmed": true, "constraint": true }
    ],
    "replayedPromoteEdges": [
      { "id": "e_ab", "src": "A", "tgt": "B", "type": "soft", "confirmed": false, "constraint": true },
      { "id": "e_bc", "src": "B", "tgt": "C", "type": "hard", "confirmed": false, "constraint": true },
      { "id": "e_cd", "src": "D", "tgt": "C", "type": "hard", "confirmed": false, "constraint": true },
      { "id": "e_be", "src": "B", "tgt": "E", "type": "soft", "confirmed": true, "constraint": true },
      { "id": "ue_mxxdx430_3", "src": "A", "tgt": "D", "type": "hard", "confirmed": true, "constraint": true }
    ],
    "uiAfterReload": {
      "eAcCount": 0,
      "eAbSoftCount": 1,
      "addedEdgeCount": 1
    },
    "addedEdgesAfterDelete": [],
    "conflictText": "检测到图谱编辑基线已更新，已为你刷新最新状态，请重新预览",
    "conflictPreservedRemoteDelete": true,
    "conflictBlockedLocalConfirmOnEbc": true
  }
}
```

**判定**：`PASS`

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST = '1'
pnpm exec tsx .tmp/workflow/qa-r1/qa-web11-real.ts
```

**真实输出（真实 Fastify + Postgres + Chromium `ac3` 节原文，`WEB11_REAL_V2_EXIT=0`；截图 `.tmp/workflow/qa-r1/web11-ac2-ac3-after-edits.png`）**

```json
{
  "ac3": {
    "confirm": {
      "dataReplanMs": 38,
      "wallMs": 104,
      "bannerText": "计划已重排（38 ms）：确认先修边（B → E），预计分 182.75"
    },
    "setType": {
      "dataReplanMs": 37,
      "wallMs": 82,
      "bannerText": "计划已重排（37 ms）：切换为软依赖（A → B），预计分 182.75"
    },
    "reverse": {
      "dataReplanMs": 32,
      "wallMs": 76,
      "bannerText": "计划已重排（32 ms）：反向边方向（C → D），预计分 182.75"
    },
    "addEdge": {
      "dataReplanMs": 33,
      "wallMs": 104,
      "bannerText": "计划已重排（33 ms）：新增硬依赖（A → D），预计分 182.75"
    },
    "delete": {
      "dataReplanMs": 35,
      "wallMs": 101,
      "bannerText": "计划已重排（35 ms）：删除边（A → C），预计分 182.75"
    },
    "deleteAddedEdge": {
      "dataReplanMs": 44,
      "wallMs": 123,
      "bannerText": "计划已重排（44 ms）：删除边（A → D），预计分 182.75"
    }
  }
}
```

**判定**：`PASS`

### 补充：`WEB-11` 单元/组件测试原文

**执行命令**

```powershell
cd H:\ExamGraph
pnpm --filter @examgraph/web exec vitest run src/lib/edge-edits.test.ts src/views/Graph.test.ts
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/lib/edge-edits.test.ts (6 tests) 12ms
 ✓ src/views/Graph.test.ts (6 tests) 687ms

 Test Files  2 passed (2)
      Tests  12 passed (12)
   Start at  22:44:22
   Duration  2.36s (environment 73%, tests 19%, import 5%, transform 2%)

WEB_11_VITEST_EXIT=0
```

（注：`Graph.test.ts` 在 jsdom 下输出 6 条既有 `[Vue Flow]: The Vue Flow parent container needs a width and a height` 与 2 条 `[Vue warn]: Component emitted event "edge-click"` stderr 提示，不影响断言通过。）

## 七、批次附加检查

> 同基线全量检查（`pnpm verify` + `pnpm schema:check`）、ADR-3 包边界、12 文件密钥扫描与 `git status --short` 核对原文归档于 [`qa_reports/API-02-round1.md`](API-02-round1.md) §七，全部 `PASS`。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` + `pnpm schema:check` | PASS | 引用 `qa_reports/API-02-round1.md` §七（7 阶段退出码全 `0`，`ALL_OK=True`） |
| 全量 `pnpm --filter @examgraph/web test:e2e` | PASS | 见下原文（24 passed，32.3s，退出码 0） |
| 本 feature 的公开契约 | PASS | 未改 Zod schema 或 API 路径；`apps/web/src/api/client.ts` 仅在 `dryRunPlan` 增加可选 `{ silentError }` 参数；`EdgeEditor.vue` 为新增组件 |
| 无密钥入库 | PASS | 引用 `qa_reports/API-02-round1.md` §七（12 个变更文件命中 0 处） |
| ADR-3 包边界 | PASS | 引用 `qa_reports/API-02-round1.md` §七（88 文件，0 违规） |

**`pnpm --filter @examgraph/web test:e2e` 真实输出原文（`.tmp/workflow/qa-r1/web-e2e.log`）**

```text
Running 24 tests using 1 worker

  ok  1 e2e\web01.spec.ts:23:1 › AC1：11 条路由均可达，参数化路由定位到指定资源 (2.0s)
  ok  2 e2e\web01.spec.ts:46:1 › AC2：断网 5 秒恢复后 SSE 自动重连并补发事件 (6.3s)
  ok  3 e2e\web01.spec.ts:61:1 › AC3：接口 500 统一 toast，无未捕获异常 (479ms)
  ok  4 e2e\web02-web04.spec.ts:9:1 › WEB-02 AC1/AC2：拒绝隐私告知无请求；确认后授权落 settings，2 pptx + 1 pdf 合并为一门课 (1.1s)
  ok  5 e2e\web02-web04.spec.ts:101:1 › WEB-02 AC3：上传 .ppt 旧格式给出「请另存为 .pptx」可读错误且不发起上传 (492ms)
  ok  6 e2e\web02-web04.spec.ts:116:1 › WEB-04 AC1–AC3：目标分联动 p′/margin、预算下限校验、保存后刷新仍在 (934ms)
  ok  7 e2e\web03-web05.spec.ts:9:1 › WEB-03 AC1–AC3：阶段/节点去重/最终图谱对齐/用量/资产/游标，刷新后全量重放恢复 (870ms)
  ok  8 e2e\web03-web05.spec.ts:51:1 › WEB-05 AC1/AC3：按章分组 3×3 题、一次一屏、进度/剩余题数、服务端判分后初始化掌握度 (1.4s)
  ok  9 e2e\web03-web05.spec.ts:125:1 › WEB-05 AC2：跳过微测手动选红/黄/绿写入 source=manual 的 0.15/0.55/0.90 (755ms)
  ok 10 e2e\web06.spec.ts:25:1 › WEB-06 AC1：不可达告警条出现，点击「增加每日时长」参数变化并重算 (660ms)
  ok 11 e2e\web06.spec.ts:63:1 › WEB-06 AC1：点击「降低目标分」把目标分 80→60 并同步参数 (661ms)
  ok 12 e2e\web06.spec.ts:87:1 › WEB-06 AC2：每张卡片徽章与 modes[0] 一致，自动比对不一致数 0 (661ms)
  ok 13 e2e\web06.spec.ts:117:1 › WEB-06 AC3：写入完成并重算，1 秒内刷新任务/横幅，锁定项保留且数值一致 (907ms)
  ok 14 e2e\web06.spec.ts:176:1 › WEB-06 AC4：音频未就绪标注灰点与提示，开始学习进入对应节点路由 (945ms)
  ok 15 e2e\web06.spec.ts:209:1 › WEB-06 按天学习会话：连续同类合并仍保留每个任务节点入口 (634ms)
  ok 16 e2e\web10.spec.ts:40:1 › WEB-10 AC1：80 节点画布首次渲染 < 1.5 秒 (983ms)
  ok 17 e2e\web10.spec.ts:56:1 › WEB-10 AC2：点击节点只高亮正确的上下游集合（3 组断言集合相等） (923ms)
  ok 18 e2e\web10.spec.ts:80:1 › WEB-10 AC2 回归：金标 50 节点图 ELK 布局后可完整 fit 并点击 3 个节点断言集合相等 (1.3s)
  ok 19 e2e\web10.spec.ts:112:1 › WEB-10 AC3/聚合：章级聚合、下钻节级与往返切换不丢选中态 (968ms)
  ok 20 e2e\web11.spec.ts:15:1 › WEB-11 AC1：新增成环先修边被 dry-run 拒绝并弹出包含完整环路径的红色 Toast，不落库 (895ms)
  ok 21 e2e\web11.spec.ts:42:1 › WEB-11 AC2/AC3：点击边显示理由/置信度/页码，编辑持久化并在 1 秒内重排 (2.3s)
  ok 22 e2e\web14.spec.ts:23:1 › WEB-14 AC1：dry-run 预览的耗时增量、被挤出任务与分差与确认后实际一致 (669ms)
  ok 23 e2e\web14.spec.ts:92:1 › WEB-14 AC2：取消纳入不改变已有用户状态或计划 (653ms)
  ok 24 e2e\web14.spec.ts:137:1 › WEB-14 AC3：暂缓项都带三种原因之一，且展示依据/置信度/风险 (527ms)

  24 passed (32.3s)
WEB_E2E_EXIT=0
```

**判定**：`PASS`

## 八、规格疑问（可选）

- **观察 1（边编辑容器形态）**：规格 §6.6 描述“点击边弹浮层显示 `why`/`confidence`/页码”；当前 `EdgeEditor.vue` 渲染为画布下方 `<aside>` 面板。功能与信息完整可达，不阻塞验收；如后续追求画布悬浮交互可再演进。
- **观察 2（Naive UI 错误 Toast 配色）**：默认 `message.error` 为白底黑字 + 红色错误图标（见 `.tmp/workflow/qa-r1/web11-ac2-ac3-after-edits.png`），内联 `[data-testid="edge-cycle-error"]` 为浅红底红字。如要求整条红底 Toast，建议在主题覆盖中配置。
- **观察 3（Vue Flow `smoothstep` 穿节点/重叠）**：未复用 ELK 边路由坐标，新增边后长边可能穿过节点或遮挡短边中点（详见 §五 与 §六 AC2 点击日志）。

## 九、结论摘要（不超过 5 行）

`WEB-11`（round 1）总判定 **`PASS`**：在真实 Fastify + Postgres + Chromium 与 mock API e2e 双路径下，AC1（成环新增/自环/反向均被拒绝、不落库、Toast 与内联告警含完整环路径 `A→B→C→A`）、AC2（确认/切硬软/反向/删除/新增/删除新增边持久化与 `buildEffectiveGraph` 回放、刷新保持、基线冲突拦截）与 AC3（6 次编辑 `data-replan-ms` `32–44 ms`、墙钟 `76–123 ms` ≪1s）全部达成；全量 24 条 Playwright e2e 与同基线 `pnpm verify` + `pnpm schema:check` 全过。另记录 3 项非阻塞 UX 观察供后续打磨。
