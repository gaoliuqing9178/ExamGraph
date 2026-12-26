# 验收报告 · WEB-13

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-13 |
| feature_title | 图表画布：渲染 layout 坐标、平移缩放、悬浮 detail、导出、换一张、降级态与诚实性标注 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-26 / T10** |
| 报告生成时间 | 2026-12-26 16:05 |
| 代码基线 | `HEAD e83566ced89a77caa35c515f3ab053c13a00eb8e` + 33 项待提交变更（不含 4 个无关未跟踪文件）；清单 `BUNDLE_SHA256=2fd3c236e4bc3427c2ecfc717ff262ec0829b299e4b4db7ce29ae589794bed03`（验收前后两次核验 `MATCH=true`） |
| 验收方 | `QA-WEB13-R2`（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC / 复验项 | 判定 | 一句话说明 |
|------------|------|-----------|
| AC1 | **PASS** | 真实 `AGENT-09` `n-dns` 节点坐标像素最大误差 `0.012px < 2px`；2 列（`IPv4`/`IPv6`）与 3 列不均衡（`协议 A`/`协议 B`/`协议 C`）`compare` 表（`edges=[]`）列与内容对应且无 SVG 边层（§六 AC1） |
| AC2 | **PASS** | 降级态渲染说明文案「这张图的部分内容未能在原文中找到依据，已退化为文字版」、编号分步列表与「步骤 / 原文依据」两列对比表，fresh 截图 `ac2-degraded.png` 与 SSE `asset_failed(degraded:true)` 均核验通过（§六 AC2） |
| AC3 | **PASS** | 冷启动显示「正在为你生成图解…」及 `生成中` 角标，SSE `asset_ready` 后原地替换为 `flow` 画布，过渡截图 `ac3-loading.png` → `ac3-ready.png` 已 `read_file` 实测（§六 AC3） |
| AC4 | **PASS** | 浏览器兜底导出 PNG `1248×600`（`624×300` 的 `2.0x`）与真实服务端 `n-dns.svg` 导出 PNG `1742×700`（`146994` B）均 `read_file` 目视锐利无模糊（§六 AC4） |
| round 1 缺陷 1（P1 · 背景拖拽平移） | **PASS** | `DiagramView.vue:210` 改为 `closest('.diagram-node')`；学习页内空白拖拽平移实测 `(+80, -50)`、`(+70, +50)` 与 `web13.spec.ts` `(+80, -40)` 生效，按住节点本身位移 `(0, 0)`（§六 round 1 缺陷 1） |
| round 1 缺陷 2（P2 · 跨课程同 `nodeId` 缓存隔离） | **PASS** | `stores/diagram.ts` 全方法以 `${courseId}::${nodeId}` 建键且全仓调用点均传 `courseId`；SPA 从 `/c/c1/learn/n-dns` 切到 `/c/c2/learn/n-dns` 实测发出 `GET /api/v1/courses/c2/diagrams/n-dns` 并渲染「`C2 专属对比表`」（§六 round 1 缺陷 2） |
| 其余交互回归 | **PASS** | 滚轮缩放（`56%→62%`）、`fit` 复原（`56%`）、悬浮 `detail` tooltip、点击高亮相邻边（`n1->n2` 高亮、其余 `5/6` 置暗）、SVG 导出（服务端原字节一致）、L2 换一张 `1/3→2/3→3/3` 禁用及 `422` 错误提示、D9-4 `total=0` 显「锚定不适用」（无 `0/0`）、「查看依据」打开抽屉均实测通过（§六 其余交互回归） |
| P3 观察项单独留痕（不混入 AC1–AC4） | **已留痕** | `DiagramView.vue:193` 已移除 `- geom.minY * nextScale` 双倍偏移；高自环测试图 `n-tallloop` 的 `panY` 由 round 1 的 `49` 降为 `0`，`s2` 距视口底部由 `4.1px` 扩至 `53.1px`（无裁剪），仅因 `vpH = vp.clientHeight - 24` 存在轻微上偏留白（详见 §八） |

> 总判定说明：AC1–AC4、round 1 两项失败缺陷（P1 拖拽平移与 P2 跨课程缓存串图）、其余交互回归及批次附加检查全部 `PASS`；P3 观察项已单独留痕，不混入 AC1–AC4 证据中。

## 三、通过 / 失败原因

全部 AC 与 round 1 缺陷均已达成：

- **round 1 缺陷 1（P1）已修复验证**：round 1 中 `DiagramView.vue:210` 使用 `closest('[data-node-id]')`，命中祖先 `LearnViewContent.vue:84` / `Learn.vue:1384` 的 `:data-node-id="nodeId"`，导致画布空白拖拽零位移（`matrix(0.556, 0, 0, 0.556, 0, 100)` 不变）。round 2 源码已改为 `if (target?.closest('.diagram-node') !== null) return;`，实测：
  - `qa-web13-bugs-repro.mjs` 鼠标拖动 `(718, 566) → (798, 516)` 后 `transform` 由 `matrix(0.556, 0, 0, 0.556, 0, 100)` 变为 `matrix(0.556, 0, 0, 0.556, 80, 50)`（精确匹配 `(+80, -50)`）；合成 `PointerEvent` 拖动 `(+80, +60)` 后变为 `matrix(0.556, 0, 0, 0.556, 160, 110)`；
  - `qa-web13-audit.mjs` 缩放后空白拖动 `(+70, +50)` 后 `transform` 由 `matrix(0.623, 0, 0, 0.623, 0, 100)` 变为 `matrix(0.623, 0, 0, 0.623, 70, 150)`；
  - `apps/web/e2e/web13.spec.ts:260` 同步断言了空白拖拽 `(+80, -40)` 与按住 `.diagram-node[data-node-id="a"]` 拖拽位移 `(0, 0)`，实测通过。
- **round 1 缺陷 2（P2）已修复验证**：round 1 中 `apps/web/src/stores/diagram.ts` 仅按 `nodeId` 建键，导致 SPA 切换 `/c/c1/learn/n-dns` → `/c/c2/learn/n-dns` 时零请求并串显 `c1` 图谱。round 2 中 `stores/diagram.ts:14-56` 已将 `entries` / `specs` / `variantSeq` 统一改为 `diagramKey(courseId, nodeId) = \`${courseId}::${nodeId}\``，全仓检索 `useDiagramStore` / `diagramStore` 确认 `Learn.vue:606, 1109, 1207, 1214, 1293` 全部传入 `courseId`；`stores.test.ts` 新增跨课程隔离单测通过；`qa-web13-bugs-repro.mjs`、`qa-web13-audit.mjs` 与 `web13.spec.ts:260` 均实测发出 `GET /api/v1/courses/c2/diagrams/n-dns` 并渲染 `c2` 专属图表（`leaked: false`）。
- **无阻断或失败项**；非阻断观察项与 `qa-web13-audit.mjs` 中 `EvidenceDrawer.vue:338` mock 缺失 `edits` 的核查说明见 §六 与 §八。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node 22.20.0 / pnpm 11 / Chromium（apps/web/node_modules/@playwright/test）
Set-Location H:\ExamGraph

# 1. 运行 WEB-13 单测与跨课程隔离 store 单测
pnpm --filter @examgraph/web test -- src/components/learn/DiagramView.test.ts src/stores/stores.test.ts

# 2. 运行全量 e2e（含 WEB-13 AC1–AC4 与拖拽/隔离/交互回归，更新 .tmp/workflow/web13-shots/*）
pnpm --filter @examgraph/web test:e2e

# 3. 复验 round 1 两项缺陷（注意：与其它 Vite 进程串行运行以避免依赖优化锁竞争）
node .tmp/workflow/qa-web13-bugs-repro.mjs
# 期望关键输出：
#   afterMouseDrag.transform === "matrix(0.556, 0, 0, 0.556, 80, 50)"
#   afterSyntheticDragSettled === "matrix(0.556, 0, 0, 0.556, 160, 110)"
#   afterNav.title === "C2 专属对比表" 且 reqUrls 含 "GET /api/v1/courses/c2/diagrams/n-dns"

# 4. 复验真实 AGENT-09 n-dns 坐标/交互/SVG与PNG导出/L2变体/D9-4 total=0/compare三列/跨课程隔离
node .tmp/workflow/qa-web13-audit.mjs

# 5. 复验 SSE asset_failed(degraded=true)、422 变体报错与 P3 高自环 minY<0 留白
node .tmp/workflow/qa-web13-extra.mjs

# 6. 复验 P3 高自环截图及 qa-web13-audit.mjs 中 EvidenceDrawer pageerror 堆栈归因
node .tmp/workflow/qa-web13-r2-probe.mjs

# 7. 运行批次附加检查
pnpm schema:check
$env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm verify
pnpm --filter @examgraph/web build
pnpm --filter @examgraph/api build
node .tmp/workflow/qa-web13-r2-secret-scan.mjs
```

- **复现稳定性**：每次必现（确定性 UI 与状态逻辑；注意并行启动多个 Vite dev server 可能偶发 `Error: Vite not ready` 导致冷启动超时，串行运行稳定通过）。
- **最小复现数据**：`.tmp/workflow/agent09/diagrams.json`（`n-dns`）、`.tmp/workflow/agent09/svgs/n-dns.svg` 及 `.tmp/workflow/qa-web13-{audit,bugs-repro,extra,r2-probe}.mjs`。

## 五、解决方案

本轮 `WEB-13` 已满足全部 AC 与 round 1 两项缺陷复验要求，**无需额外阻断性修复，可直接归档**。以下为非阻断后续建议（不影响本轮判定）：

1. **P3-1 居中微调（可选）**：`apps/web/src/components/learn/DiagramView.vue:193` 已消除 `- geom.minY * nextScale` 双倍下移；若希望视口上下留白完全对称，可将 `panY.value = Math.max(0, Math.round((vpH - geom.height * nextScale) / 2));` 改为使用 `vp.clientHeight`（或在两侧各加 `12px` 边距：`Math.max(12, Math.round((vp.clientHeight - geom.height * nextScale) / 2))`）。预计 10 分钟，回归仅需重看高自环截图与 `fit` 断言。
2. **P3-2 L1 `variantsEnabled` 透传（可选）**：`Learn.vue` 目前未向 `DiagramView` 传递 `:variants-enabled`，始终默认 `true`；若后续需在 `ENABLE_DIAGRAM_VARIANTS=0` 环境隐藏「换一张」按钮，需向前端暴露能力标志。预计 0.5–1 小时。
3. **跨组件观察（`EvidenceDrawer.vue:338`，非 WEB-13 范围）**：`syncTuningInputs` 直接访问 `props.state?.edits.nodes[node.id]`；生产接口返回完整 `UserStudyState`（含 `edits`），仅当外部测试 mock 省略 `edits` 时抛 `TypeError`。如需防御，可另立小改动改为 `props.state?.edits?.nodes[node.id]` 并补单测。

## 六、证据附录

> 每条 AC、每项 round 1 缺陷与交互回归均附独立命令与原文输出，未在不同条目间复用同一输出块。

### AC1

**执行命令**

```powershell
node .tmp/workflow/qa-web13-audit.mjs
```

**真实输出（`dnsGeomCheck` 与 `compare3Col` 原文）**

```text
  "dnsGeomCheck": {
    "transform": "matrix(0.556, 0, 0, 0.556, 0, 100)",
    "scale": 0.556,
    "maxErr": 0.012,
    "errs": {
      "n1": 0,
      "n2": 0,
      "n3": 0.012,
      "n4": 0.003,
      "n5": 0.003
    }
  },
  "compare3Col": {
    "ths": [
      "协议 A",
      "协议 B",
      "协议 C"
    ],
    "rows": [
      [
        "A-项1A说明1",
        "B-项1",
        "C-项1"
      ],
      [
        "A-项2",
        "",
        ""
      ],
      [
        "A-项3",
        "",
        ""
      ]
    ]
  },
```

**目视核验（`read_file` 实际打开截图）**：
- `.tmp/workflow/web13-shots/ac1-compare.png`（本轮 `2026-12-26 16:02:34` 生成）：标题「`IPv4 vs IPv6 对比`」，徽章 `compare` / `已校验`，表头 `IPv4` / `IPv6`，内容 `32 位地址` / `128 位地址`，无 SVG 边层，图下标注「本图由 AI 基于课件第 20 页生成，已校验 2/2 个标签可对应原文」+「查看依据」。
- `.tmp/workflow/qa-web13-shots/real-dns.png`：真实 `AGENT-09` `n-dns` 5 个节点（`name resolution`、`local cache`、`hosts file`、`DNS`、`获得 IP 地址`）与 6 条边（含两条底部虚线绕行边「成功」）布局清晰、零重叠，页脚「本图由 AI 基于课件第 103 页生成，已校验 5/5 个标签可对应原文」+「查看依据」。
- `.tmp/workflow/qa-web13-shots/compare-3col.png`：3 列表头 `协议 A` / `协议 B` / `协议 C`，第 2/3 行右侧为空单元格，无 SVG 边层。

**判定**：**PASS**

### AC2

**执行命令**

```powershell
node .tmp/workflow/qa-web13-extra.mjs
Get-Item .tmp/workflow/web13-shots/ac2-degraded.png | Select-Object Name, Length, LastWriteTime
```

**真实输出（`sawDegradedBanner` 与截图元数据）**

```text
  "sawDegradedBanner": "这张图的部分内容未能在原文中找到依据，已退化为文字版。C2 锚定失败已降级",

Name             Length LastWriteTime        
----             ------ -------------        
ac2-degraded.png  89253 12/26/2026 4:02:34 PM
```

**目视核验（`read_file` 实际打开 `.tmp/workflow/web13-shots/ac2-degraded.png`）**：
- `图表` tab 显示 `精简版` 角标；标题行「`链路状态降级`」带 `compare` 与 `精简降级版` 徽章；
- 琥珀色说明框显示「这张图的部分内容未能在原文中找到依据，已退化为文字版。」与具体原因「校验未通过（C2 锚定率不足），已降级为步骤与原文依据对比表。」；
- 下方渲染编号分步列表（`1 读取目的地址 / 提取目的 IP`、`2 最长前缀匹配 / 匹配最长掩码`）及两列对比表（表头 `步骤` / `原文依据`，行 1 `第 12 页 b1`，行 2 `第 13 页 b2`）；
- 页脚显示「本图由 AI 基于课件第 12 页生成 · 部分内容未能在原文中找到依据，已退化为文字版」+「查看依据」。

**判定**：**PASS**

### AC3

**执行命令**

```powershell
# 运行全量 e2e 后核对 WEB-13 AC3 过渡截图文件与用例状态（日志：.tmp/workflow/qa-web13-r2-e2e.log）
Select-String -Path .tmp/workflow/qa-web13-r2-e2e.log -Pattern 'web13\.spec\.ts:155' -Encoding utf8 | ForEach-Object { $_.Line }
Get-Item .tmp/workflow/web13-shots/ac3-loading.png, .tmp/workflow/web13-shots/ac3-ready.png | Select-Object Name, Length, LastWriteTime
```

**真实输出**

```text
  ok 32 e2e\web13.spec.ts:155:1 › WEB-13 AC1–AC4：坐标误差<2px、compare表格、degraded截图、SSE冷加载原地替换与>=2x PNG导出 (2.4s)

Name            Length LastWriteTime        
----            ------ -------------        
ac3-loading.png  58797 12/26/2026 4:02:33 PM
ac3-ready.png    73717 12/26/2026 4:02:33 PM
```

**目视核验（`read_file` 实际打开 `ac3-loading.png` 与 `ac3-ready.png`）**：
- `ac3-loading.png`：`图表` tab 带 `生成中` 角标，画布区域展示旋转 spinner、「正在为你生成图解…」及「完成后将在此处自动替换，你也可以先阅读讲义或查看原页。」；
- `ac3-ready.png`：SSE `asset_ready` 完成后在同一容器原地替换为「`路由表查找流程`」（`flow` / `已校验` / `78%` / 圆形「读取目的地址」→ 菱形「最长前缀匹配」→ 药丸「是」→ 矩形「转发分组」），页脚「本图由 AI 基于课件第 12–14 页生成，已校验 2/2 个标签可对应原文」+「查看依据」。

**判定**：**PASS**

### AC4

**执行命令**

```powershell
Get-Content .tmp/workflow/web13-shots/png-dims.json
Get-Item .tmp/workflow/web13-shots/ac4-exported.png, .tmp/workflow/qa-web13-shots/real-dns-export.png | Select-Object Name, Length, LastWriteTime
node -e "const r=require('./.tmp/workflow/qa-web13-shots/results.json'); console.log(JSON.stringify(r.serverSvgExport, null, 2));"
```

**真实输出**

```text
{
  "pngW": 1248,
  "pngH": 600
}

Name                Length LastWriteTime        
----                ------ -------------        
ac4-exported.png     98346 12/26/2026 4:02:34 PM
real-dns-export.png 146994 12/26/2026 4:00:16 PM

{
  "svgFilename": "n-dns-v0.svg",
  "svgBytes": 5463,
  "svgMatchesServer": true,
  "pngFilename": "n-dns-v0-2x.png",
  "pngW": 1742,
  "pngH": 700,
  "pngBytes": 146994
}
```

**目视核验（`read_file` 实际打开两张导出 PNG）**：
- `.tmp/workflow/web13-shots/ac4-exported.png`（`1248×600`，`624×300` 的 `2.0x`）：白底清晰，标题「路由表查找流程」、副标题、圆/菱形/矩形边框、中文「读取目的地址 / 最长前缀匹配 / 是 / 转发分组」与页脚均锐利无模糊、无锯齿。
- `.tmp/workflow/qa-web13-shots/real-dns-export.png`（`1742×700`，真实服务端 `n-dns.svg` 的 `2x`）：中英文标签（`name resolution`、`local cache`、`hosts file`、`DNS`、`获得 IP 地址`）、两条底部虚线绕行边与药丸标签（「失败」「成功」）均清晰锐利无模糊。（页脚显示 `4/5` 系硬盘既有 `.tmp/workflow/agent09/svgs/n-dns.svg` 原始文本，与 round 1 说明一致。）

**判定**：**PASS**

### round 1 缺陷 1（P1 · 学习页内背景拖拽平移）

**执行命令**

```powershell
node .tmp/workflow/qa-web13-bugs-repro.mjs
Select-String -Path apps/web/src/components/learn/DiagramView.vue -Pattern 'closest\(' -Encoding utf8 | ForEach-Object { "$($_.LineNumber): $($_.Line.Trim())" }
```

**真实输出（`dragDiag` / `afterMouseDrag` / `afterSyntheticDrag*` 原文与源码行）**

```text
  "dragDiag": {
    "before": "matrix(0.556, 0, 0, 0.556, 0, 100)",
    "vpRect": {
      "x": 463,
      "y": 232.21875,
      "w": 510,
      "h": 354
    },
    "hitStart": {
      "tag": "DIV",
      "cls": "diagram-viewport"
    },
    "hitMid": {
      "tag": "DIV",
      "cls": "diagram-viewport"
    }
  },
  "afterMouseDrag": {
    "transform": "matrix(0.556, 0, 0, 0.556, 80, 50)",
    "events": [
      { "t": "move", "x": 718, "y": 566.21875 },
      { "t": "down", "x": 718, "y": 566.21875, "tgt": "diagram-viewport dragging", "closestNode": true, "pointerId": 1 },
      { "t": "move", "x": 734, "y": 556.21875 },
      { "t": "move", "x": 750, "y": 546.21875 },
      { "t": "move", "x": 766, "y": 536.21875 },
      { "t": "move", "x": 782, "y": 526.21875 },
      { "t": "move", "x": 798, "y": 516.21875 },
      { "t": "up" }
    ]
  },
  "afterSyntheticDrag": {
    "before": "matrix(0.556, 0, 0, 0.556, 80, 50)",
    "after": "matrix(0.556, 0, 0, 0.556, 80, 50)"
  },
  "afterSyntheticDragSettled": "matrix(0.556, 0, 0, 0.556, 160, 110)",

210: if (target?.closest('.diagram-node') !== null) return;
```

> 注：事件日志中的 `closestNode: true` 系 `qa-web13-bugs-repro.mjs` 旧监听仍检测 `closest('[data-node-id]')`（证实祖先确有 `data-node-id`）；此时 `tgt` 已立即变为 `diagram-viewport dragging`，且 `transform` 精确平移 `(+80, -50)` 与 `(+80, +60)`；`web13.spec.ts:260` 额外验证了按住 `.diagram-node` 本身拖拽位移为 `(0, 0)`。

**判定**：**PASS**

### round 1 缺陷 2（P2 · `stores/diagram.ts` 跨课程同 `nodeId` 缓存隔离）

**执行命令**

```powershell
pnpm --filter @examgraph/web test -- src/components/learn/DiagramView.test.ts src/stores/stores.test.ts
node -e "const r=require('./.tmp/workflow/qa-web13-shots/results.json'); console.log(JSON.stringify(r.crossCourseCacheLeak, null, 2));"
# 以及 qa-web13-bugs-repro.mjs 中的 beforeNav / afterNav 与全仓 diagramStore 调用点检索
```

**真实输出**

```text
$ vitest run "src/components/learn/DiagramView.test.ts" "src/stores/stores.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/stores/stores.test.ts (7 tests) 14ms
 ✓ src/components/learn/DiagramView.test.ts (6 tests) 104ms

 Test Files  2 passed (2)
      Tests  13 passed (13)
   Start at  16:00:35
   Duration  12.34s (environment 97%, import 2%, transform 1%)

{
  "c1Title": "主机名解析流程 (变体 3)",
  "c2TitleAfterSpaNav": "C2 专属对比表（非 C1 n-dns）",
  "expectedC2Title": "C2 专属对比表（非 C1 n-dns）",
  "leaked": false
}

  "beforeNav": {
    "path": "/c/c1/learn/n-dns",
    "title": "主机名解析流程"
  },
  "afterNav": {
    "path": "/c/c2/learn/n-dns",
    "title": "C2 专属对比表",
    "reqUrls": [
      "POST /api/v1/courses/c1/state",
      "POST /api/v1/courses/c1/events",
      "GET /api/v1/courses/c2/state",
      "GET /api/v1/courses/c2/graph",
      "GET /api/v1/courses/c2/lectures",
      "GET /api/v1/courses/c2/doc-pages",
      "GET /api/v1/courses/c2/audio/n-dns",
      "GET /api/v1/courses/c2/diagrams/n-dns"
    ]
  },
```

全仓检索 `useDiagramStore|diagramStore` 确认无漏传 `courseId`：`apps/web/src/views/Learn.vue:606`（`getEntry(targetCourseId, targetNodeId)`）、`1109`（`setEntry(targetCourseId, targetNodeId, ...)`）、`1207`（`getEntry(targetCourseId, nextId)`）、`1214`（`setEntry(targetCourseId, nextId, ...)`）、`1293`（`getEntry(cId, nId)`）。

**判定**：**PASS**

### 其余交互回归

**执行命令**

```powershell
node -e "const r=require('./.tmp/workflow/qa-web13-shots/results.json'); console.log(JSON.stringify({ panZoomFit: r.panZoomFit, hoverAndClick: r.hoverAndClick, evidenceDrawer: r.evidenceDrawer, variantFlow: r.variantFlow, selfLoopAttr: r.selfLoopAndZeroAnchor.attr }, null, 2));"
Select-String -Path .tmp/workflow/qa-web13-r2-e2e.log -Pattern 'web13\.spec\.ts:260' -Encoding utf8 | ForEach-Object { $_.Line }
node .tmp/workflow/qa-web13-r2-probe.mjs
```

**真实输出**

```text
{
  "panZoomFit": {
    "zoomBefore": "56%",
    "zoomAfterWheel": "62%",
    "zoomAfterFit": "56%",
    "transformBeforeDrag": "matrix(0.623, 0, 0, 0.623, 0, 100)",
    "transformAfterDrag": "matrix(0.623, 0, 0, 0.623, 70, 150)",
    "transformAfterFit": "matrix(0.556, 0, 0, 0.556, 0, 100)"
  },
  "hoverAndClick": {
    "nodeId": "n1",
    "tooltipVisible": true,
    "tooltipText": "name resolution应用发起请求，需要获取 IP 地址",
    "edgeHighlight": {
      "hi": [
        "n1->n2"
      ],
      "expected": [
        "n1->n2"
      ],
      "dimmed": 5,
      "total": 6
    }
  },
  "evidenceDrawer": {
    "drawerVisible": true,
    "drawerAltVisible": true
  },
  "variantFlow": {
    "v1Text": "换一张（1/3）",
    "v2Text": "换一张（2/3）",
    "v2Title": "主机名解析流程 (变体 2)",
    "v3Text": "换一张（3/3）",
    "v3Disabled": true,
    "postCalls": [
      {
        "variant": true
      },
      {
        "variant": true
      }
    ]
  },
  "selfLoopAttr": "本图由 AI 基于课件第 5 页生成，锚定不适用 查看依据 "
}

  ok 33 e2e\web13.spec.ts:260:1 › WEB-13 交互回归：背景拖拽平移、缩放fit、悬浮detail、高亮边、SVG导出、L2变体上限、D9-4不适用与跨课程隔离 (1.3s)

  "variantErrText": "请求失败（422）：配额或档位限制模拟 422",
```

> 另注：`qa-web13-audit.mjs` 中捕获到 1 条 `pageerror: "Cannot read properties of undefined (reading 'nodes')"`（round 1 日志亦有同条），经 `qa-web13-r2-probe.mjs` 复现定位栈为 `EvidenceDrawer.vue:338`（`syncTuningInputs` 读取 `props.state?.edits.nodes[node.id]`），系 `qa-web13-audit.mjs` mock `/state` 未提供 `edits` 字段所致；在提供完整 `edits` 的 `qa-web13-extra.mjs` 中 `errorsAfterDrawer: []`、`pageErrors: []`。目视核验 `.tmp/workflow/qa-web13-shots/self-loop-zero-anchor.png` 显示菱形自环「超时」完整且页脚显示「锚定不适用」（无 `0/0`）。

**判定**：**PASS**

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | 日志：`.tmp/workflow/qa-web13-r2-verify.log`，关键原文见下方 |
| `pnpm schema:check` | **PASS**（`SCHEMA_EXIT=0`） | `全部 32 个 schema 一致` |
| `pnpm --filter @examgraph/web build` | **PASS**（`WEB_BUILD_EXIT=0`） | `✓ built in 8.13s`（日志：`.tmp/workflow/qa-web13-r2-web-build.log`） |
| `pnpm --filter @examgraph/api build` | **PASS**（`API_BUILD_EXIT=0`） | `ESM ⚡️ Build success in 84ms` / `DTS ⚡️ Build success in 12303ms`（日志：`.tmp/workflow/qa-web13-r2-api-build.log`） |
| `pnpm --filter @examgraph/web test:e2e` | **PASS**（`E2E_EXIT=0`） | `39 passed (48.5s)`（日志：`.tmp/workflow/qa-web13-r2-e2e.log`） |
| 公开契约与依赖边界 | **PASS** | `git diff --name-only -- packages/schema packages/engine packages/docparse packages/media packages/eval packages/db package.json pnpm-lock.yaml apps/api/src/routes` 输出为空；`Select-String` 扫描 `apps/web/package.json`、`package.json`、`pnpm-lock.yaml` 对 `@openmaic/geometry|SlideCanvas|openmaic` 零命中 |
| ADR-3 包边界 | **PASS** | `合计：88 个文件，0 处违规（允许范围：0）` |
| 密钥扫描 | **PASS** | `node .tmp/workflow/qa-web13-r2-secret-scan.mjs` → `{"scannedFiles":33,"secretHits":0,"hitFiles":[]}` |
| 基线 SHA-256 零漂移复核 | **PASS** | 验收前与验收后均输出 `COUNT=33`、`BUNDLE_SHA256=2fd3c236e4bc3427c2ecfc717ff262ec0829b299e4b4db7ce29ae589794bed03`、`MATCH=true` |

**`pnpm verify` 关键阶段原文（摘自 `.tmp/workflow/qa-web13-r2-verify.log`，`VERIFY_EXIT=0`）**

```text
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck$ tsc --noEmit -p tsconfig.json
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/media test:  Test Files  8 passed (8)
packages/media test:       Tests  66 passed (66)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/agent test:  Test Files  17 passed (17)
packages/agent test:       Tests  145 passed (145)
apps/web test:  Test Files  32 passed (32)
apps/web test:       Tests  200 passed (200)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
apps/api test:  Test Files  26 passed (26)
packages/api test:       Tests  135 passed (135)
 Test Files  14 passed (14)
      Tests  115 passed (115)
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

> 注：`packages/db test` 跳过 6 条系未设置全局 `DATABASE_URL`（按派工单仅设 `EXAMGRAPH_TEST_DATABASE_URL`，与 round 1 一致）；`apps/web test` 从 round 1 的 `198` 增至 `200`；`apps/api test` 从 `133` 增至 `135`。

## 八、P3 观察项单独留痕（不混入 AC1–AC4 证据）

### P3-1 · `fitToViewport` 在 `minY < 0`（高自环图）的居中与留白表现

- **代码核查**：`apps/web/src/components/learn/DiagramView.vue:193` 当前为：
  ```ts
  panY.value = Math.max(0, Math.round((vpH - geom.height * nextScale) / 2));
  ```
  已移除 round 1 的 `- geom.minY * nextScale` 双倍偏移。
- **执行命令**：
  ```powershell
  node .tmp/workflow/qa-web13-extra.mjs
  node .tmp/workflow/qa-web13-r2-probe.mjs
  ```
- **真实输出（原文）**：
  ```text
  # qa-web13-extra.mjs -> tallLoopCheck
  "tallLoopCheck": {
    "transform": "matrix(0.785, 0, 0, 0.785, 38, 0)",
    "vpTop": 232,
    "vpBottom": 586,
    "s1Top": 282,
    "s1Bottom": 376,
    "s2Top": 439,
    "s2Bottom": 533,
    "s2ClippedBottom": false,
    "overflowPx": -53.1
  }

  # qa-web13-r2-probe.mjs -> metrics
  "metrics": {
    "transform": "matrix(0.785, 0, 0, 0.785, 38, 0)",
    "vp": { "top": 232, "bottom": 586, "height": 354 },
    "stage": { "top": 233, "bottom": 561, "height": 328 },
    "s1": { "top": 282, "bottom": 376 },
    "s2": { "top": 439, "bottom": 533 },
    "loopTop": 256,
    "topGapFromVpToStage": 1,
    "bottomGapFromStageToVp": 24.9,
    "topGapFromVpToLoop": 23.8,
    "bottomGapFromS2ToVp": 53.1
  }
  ```
- **round 1 → round 2 对比**：`panY` 由 `49` 变为 `0`；`s1Top` 由 `331` 上移至 `282`；`s2Bottom` 由 `582` 上移至 `533`（`overflowPx` 由 `-4.1` 改善至 `-53.1`，零裁剪）；`s1` 顶部自环药丸「超时」距视口上沿 `23.8px`、`s2` 底部距视口下沿 `53.1px`。
- **目视核验（`read_file` 实际打开 `.tmp/workflow/qa-web13-r2-shots/tall-loop-r2.png`）**：自环弧线与药丸标签「超时」、「开始」「结束」两节点与「成功」边均完整可见无裁剪，仅舞台顶部距视口上沿 `1px`、底部留白 `24.9px`（因为计算 `panY` 时用了扣除 `24px` 边距的 `vpH = vp.clientHeight - 24` 而未加回居中偏移 `+12px`），属于轻微视觉偏上，不构成阻断。

### P3-2 · 既有非阻断观察（延续 round 1）
- `Learn.vue` 未向 `DiagramView` 传递 `:variants-enabled`，始终默认 `true`；若在 L0/L1 环境设置 `ENABLE_DIAGRAM_VARIANTS=0`，按钮仍可见并在点击后返回 `422`（无规格冲突，属后续能力标志透传优化项）。

## 九、结论摘要

`WEB-13` round 2 总判定为 **`PASS`**：AC1–AC4 全部达标且 fresh 截图均目视锐利准确；round 1 的两项缺陷——学习页内背景拖拽平移失效（P1）与 `stores/diagram.ts` 跨课程同 `nodeId` 缓存串图（P2）——均经独立脚本与 `web13.spec.ts` 复验彻底修复；其余交互回归及批次门禁（`pnpm verify` `VERIFY_EXIT=0`、`schema:check` 32/32、双端 `build`、`test:e2e` 39/39、ADR-3 88/0、密钥 33 文件 0 命中、基线 `BUNDLE_SHA256` 前后一致）全部通过。P3-1 高自环 `minY < 0` 双倍偏移已消除并单独留痕。下一步可由父 Agent 归档本报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json`，并按计划单独开展 `GATE-01` 复测。
