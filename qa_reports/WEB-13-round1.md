# 验收报告 · WEB-13

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-13 |
| feature_title | 图表画布：渲染 layout 坐标、平移缩放、悬浮 detail、导出、换一张、降级态与诚实性标注 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 22:08 |
| 代码基线 | `HEAD e83566ced89a77caa35c515f3ab053c13a00eb8e` + 14 项待提交变更（不含 4 个无关未跟踪文件）；清单 `BUNDLE_SHA256=2241dcb85f4a9a33eb8949d86b6da25ba93e84eb49d9e48a6cc1160fe45fcdb9`（验收前后核验一致） |
| 验收方 | `QA-WEB13-GATE01-R1`（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC / 核查项 | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | `web13.spec.ts` 通过；真实 `AGENT-09` `n-dns` 坐标像素最大误差 `0.012px < 2px`；2 列及 3 列不均衡 `compare` 表（`edges=[]`）列与内容对应且无 SVG 边层（§六 AC1） |
| AC2 | **PASS** | 降级态渲染说明文案「这张图的部分内容未能在原文中找到依据，已退化为文字版」、分步列表与「步骤 / 原文依据」两列对比表，目视截图 `ac2-degraded.png` 清晰（§六 AC2） |
| AC3 | **PASS** | 冷启动显示「正在为你生成图解…」及 tab「生成中」徽章，SSE `asset_ready` 与 `asset_failed(degraded:true)` 均在原地替换为对应图形或降级态（§六 AC3） |
| AC4 | **PASS** | 浏览器兜底导出 PNG `1248×600`（`624×300` 的 `2.0x`）与真实服务端 `n-dns.svg` 导出 PNG `1742×700`（`146994` B）均目视清晰无模糊（§六 AC4） |
| 额外核查 · `§6.5` / `tasks[1]` 拖拽平移 | **FAIL** | 在真实学习页 `Learn.vue` 内，`DiagramView.vue:210` 的 `closest('[data-node-id]')` 命中祖先 `LearnViewContent.vue:84` 与 `Learn.vue:1384`，导致背景拖拽平移 100% 失效（§六 额外核查-1） |
| 额外核查 · 跨课程缓存隔离 | **FAIL** | `apps/web/src/stores/diagram.ts:15` 仅按 `nodeId` 缓存，SPA 从 `/c/c1/learn/n-dns` 切到 `/c/c2/learn/n-dns` 时零请求且直接串显 `c1` 的图谱（§六 额外核查-2） |

> 总判定说明：AC1–AC4 逐条均已取证达成，但独立核查暴露两项实测可复现缺陷（其中 `§6.5` / `feature_list.json` `WEB-13.tasks[1]` 明确要求的拖拽平移在学习页内完全失效；`stores/diagram.ts` 存在跨课程同 `nodeId` 缓存污染）。按独立证伪职责与 `qa_template.md §3.4`，本轮总判定为 **`FAIL`**。

## 三、通过 / 失败原因

AC1–AC4 均达成，以下两项实测缺陷导致总判定 `FAIL`，另附三项非阻断 P3 观察：

### 1. 失败项 · `§6.5` / `tasks[1]` 拖拽平移 100% 失效
- **期望**：按 `examgraph.md §6.5` 与 `WEB-13.tasks[1]`，用户在图表画布空白处按住拖动时，`diagram-stage` 的 `translate(panX, panY)` 随指针位移实时平移。
- **实际**：真实 Playwright 鼠标拖动 `(718, 566) → (798, 516)` 及合成 `PointerEvent` 拖动后，`transform` 均保持 `matrix(0.556, 0, 0, 0.556, 0, 100)` 零位移。事件探测显示 `pointerdown` 的 `event.target` 为 `.diagram-viewport`，但 `event.target.closest('[data-node-id]')` 返回 **`true`**。
- **定位**：
  - `apps/web/src/components/learn/DiagramView.vue:210`：`if (target?.closest('[data-node-id]') !== null) return;`
  - 祖先 `apps/web/src/components/learn/LearnViewContent.vue:84` 与 `apps/web/src/views/Learn.vue:1384` 均挂载了 `:data-node-id="nodeId"`，导致画布内任意空白位置向上查找均命中祖先 `[data-node-id]`，`handlePointerDown` 每次都在第 210 行提前返回。
- **影响范围**：所有在 `/c/:id/learn/:nodeId` 学习页内打开非 `compare` 图表的用户均无法拖拽平移（放大后超出视口的内容无法拖动查看）；`apps/web/e2e/web13.spec.ts` 未覆盖拖拽交互，故此前未被捕获。
- **严重级别**：**P1**（`§6.5` 核心交互完全不可用）。

### 2. 失败项 · `stores/diagram.ts` 跨课程同 `nodeId` 缓存串图
- **期望**：与 `apps/web/src/stores/learn.ts:9-11` 的 `courseId::nodeId` 隔离一致，在 SPA 内从课程 `c1` 的 `n-dns` 切换至课程 `c2` 的同 ID 节点 `n-dns` 时，应请求 `GET /api/v1/courses/c2/diagrams/n-dns` 并渲染 `c2` 的图表（`C2 专属对比表`）。
- **实际**：SPA 导航至 `/c/c2/learn/n-dns` 后，网络请求列表完全没有 `GET /api/v1/courses/c2/diagrams/n-dns`（`reqUrls` 仅含 `c2/state`、`c2/graph`、`c2/lectures`、`c2/doc-pages`、`c2/audio/n-dns`），页面仍直接渲染 `c1` 的图表标题「`主机名解析流程`」。
- **定位**：
  - `apps/web/src/stores/diagram.ts:15-31`：`entries`、`specs`、`variantSeq` 均仅以 `nodeId` 为键。
  - `apps/web/src/views/Learn.vue:606`、`1109`、`1206`、`1212`、`1349`：`diagramStore.getEntry(targetNodeId)`、`setEntry(targetNodeId, ...)`、`fetchDiagramSvg` 均未传入 `courseId`。
- **影响范围**：用户在同一浏览器会话切换多门课程且节点 ID 存在重名（如常见 `n1`、`n-arp` 或两门同源上传课）时，会静默展示另一门课程的图表与 SVG 导出内容，属数据准确性与跨课程隔离缺陷。
- **严重级别**：**P2**（跨课程串数据）。

### 3. 非阻断观察（P3，建议同轮顺手评估）
- **P3-1 · `fitToViewport` 在 `minY < 0`（自环图）时双倍下移**：`DiagramView.vue:578` 已将节点 `top` 偏移 `-geometry.minY`，但 `DiagramView.vue:193` 的 `panY = Math.max(0, Math.round((vpH - geom.height * nextScale) / 2 - geom.minY * nextScale))` 再次减去 `geom.minY * nextScale`。高自环测试图 `n-tallloop` 实测 `s1Top=331`/`s2Bottom=582` 相对 `vpTop=232`/`vpBottom=586` 明显偏下（底部仅余 `4.1px`，顶部留白 `99px`）。
- **P3-2 · `variantsEnabled` 未从服务端/配置透传**：`Learn.vue` 未向 `DiagramView` 传 `:variants-enabled`，始终默认为 `true`；若 L0/L1 环境设置 `ENABLE_DIAGRAM_VARIANTS=0`，按钮仍可见并仅在点击后报 `422`。
- **P3-3 · `web13.spec.ts` 回归盲区**：未覆盖拖拽平移、滚轮缩放、`fit`、悬浮 `detail`、点击高亮、SVG 导出、L2 换一张 `3/3` 禁用及 D9-4 `total=0`「锚定不适用」，建议修复时补齐断言。
- **P3-4 · 审计脚本说明**：`real-dns-export.png` 页脚显示 `4/5` 系硬盘已有 `.tmp/workflow/agent09/svgs/n-dns.svg` 原内容，与 `qa-web13-audit.mjs` mock 响应头写的 `5/5` 不同，不属产品缺陷。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node 22 / pnpm 11 / Chromium（apps/web/node_modules/@playwright/test）
Set-Location H:\ExamGraph

# 1. 运行 WEB-13 单测与既有 e2e
pnpm --filter @examgraph/web test -- src/components/learn/DiagramView.test.ts
pnpm --filter @examgraph/web test:e2e

# 2. 复现拖拽平移失效与跨课程缓存串图（需无其他 Vite 占锁）
node .tmp/workflow/qa-web13-bugs-repro.mjs
# 期望关键输出：
#   afterMouseDrag.events[1].closestNode === true
#   afterMouseDrag.transform === dragDiag.before (未平移)
#   afterNav.path === "/c/c2/learn/n-dns" 但 afterNav.title === "主机名解析流程" 且 reqUrls 缺失 c2/diagrams/n-dns

# 3. 复现真实 AGENT-09 n-dns 坐标/交互/SVG与PNG导出/L2变体/D9-4 total=0/compare 三列
node .tmp/workflow/qa-web13-audit.mjs

# 4. 复现 SSE asset_failed(degraded=true)、422 变体报错与高自环 minY<0 下移偏移
node .tmp/workflow/qa-web13-extra.mjs
```

- **复现稳定性**：每次必现（确定性 UI 与状态逻辑）。
- **最小复现数据**：`.tmp/workflow/agent09/diagrams.json`（`n-dns`）、`.tmp/workflow/agent09/svgs/n-dns.svg` 及 `.tmp/workflow/qa-web13-{audit,bugs-repro,extra}.mjs`。

## 五、解决方案

**修复方案 A（推荐，最小手术式改动）**
1. **修复拖拽平移（P1）**
   - 改动文件：`apps/web/src/components/learn/DiagramView.vue`
   - 改动内容：将第 210 行从 `closest('[data-node-id]')` 改为仅匹配本画布节点元素 `.diagram-node`：
     ```ts
     function handlePointerDown(event: PointerEvent): void {
       if (!hasLayout.value) return;
       const target = event.target as HTMLElement | null;
       if (target?.closest('.diagram-node') !== null) return;
       isDragging.value = true;
       ...
     }
     ```
2. **修复跨课程缓存串图（P2）**
   - 改动文件：`apps/web/src/stores/diagram.ts`、`apps/web/src/views/Learn.vue`
   - 改动内容：仿照 `apps/web/src/stores/learn.ts:9-11`，将 `useDiagramStore` 的 `entries`/`specs`/`variantSeq` 键改为 `${courseId}::${nodeId}`（可保留旧签名或同步更新所有调用点：`Learn.vue:606, 1109, 1206, 1212, 1349` 与 `fetchDiagramSvg`）。
     ```ts
     function diagramKey(courseId: string, nodeId: string): string {
       return `${courseId}::${nodeId}`;
     }
     ```
3. **顺手修复 P3-1（可选）**：`DiagramView.vue:193` 改为 `panY.value = Math.max(0, Math.round((vpH - geom.height * nextScale) / 2));`（因节点 `top` 与 SVG `viewBox` 已归一化到 `0..geom.height`）。
4. **补充守卫测试与变异测试**：在 `apps/web/e2e/web13.spec.ts` 新增拖拽平移断言（验证 `transform` 平移量与指针位移匹配）、跨课程同 `nodeId` 切换断言（验证请求 `c2/diagrams/n-dns`）、悬浮 `detail`、点击高亮、SVG 导出、L2 换一张 `3/3` 禁用与 D9-4 `total=0`「锚定不适用」。
- **回归风险**：修改 `useDiagramStore` 键格式需同步检索仓内全部 `useDiagramStore` / `diagramStore` 调用点（确保无漏改）；`DiagramView.vue:210` 仅影响背景拖拽判定，点击 `.diagram-node` 仍不触发拖拽。
- **预计工作量**：1–2 小时。
- **验收复跑清单**：`WEB-13` AC1–AC4 + 拖拽平移 + 跨课程缓存隔离 + `pnpm verify` + `pnpm --filter @examgraph/web test:e2e`。

## 六、证据附录

### AC1

**执行命令 1（单测）**

```powershell
pnpm --filter @examgraph/web test -- src/components/learn/DiagramView.test.ts
```

**真实输出 1**

```text
$ vitest run "src/components/learn/DiagramView.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/components/learn/DiagramView.test.ts (6 tests) 69ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  21:58:12
   Duration  911ms (environment 76%, import 12%, tests 9%, transform 2%, worker 1%)
```

**执行命令 2（真实 `AGENT-09` `n-dns` 坐标误差与 3 列不均衡 `compare` 表格，摘自 `qa-web13-audit.mjs`）**

```powershell
node .tmp/workflow/qa-web13-audit.mjs
```

**真实输出 2（`dnsGeomCheck`、`compare3Col` 与 `selfLoopAndZeroAnchor`）**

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
  "selfLoopAndZeroAnchor": {
    "transform": "matrix(0.931, 0, 0, 0.931, 0, 104)",
    "stageHeight": 177.82098388671875,
    "vpHeight": 354,
    "clipped": false,
    "nodeRel": {
      "s1": { "relX": 40, "relY": 51, "expectedX": 40, "expectedY": 20, "insideViewport": true },
      "s2": { "relX": 260, "relY": 67, "expectedX": 260, "expectedY": 36, "insideViewport": true }
    },
    "attr": "本图由 AI 基于课件第 5 页生成，锚定不适用 查看依据 "
  }
```

**目视核验（`read_file` 实际打开截图）**：
- `.tmp/workflow/web13-shots/ac1-compare.png`：2 列表头 `IPv4` / `IPv6`，内容 `32 位地址` / `128 位地址`，无 SVG 边层，图下标注「已校验 2/2 个标签可对应原文」+「查看依据」。
- `.tmp/workflow/qa-web13-shots/real-dns.png`：真实 `AGENT-09` `n-dns` 5 个节点与 6 条边（含两条底部虚线绕行边「成功」）布局准确清晰、零重叠。
- `.tmp/workflow/qa-web13-shots/compare-3col.png`：3 列表头 `协议 A` / `协议 B` / `协议 C`，第 2/3 行空单元格展示正常。
- `.tmp/workflow/qa-web13-shots/self-loop-zero-anchor.png`：菱形自环「超时」可见且页脚显示「锚定不适用」，无 `0/0`。

**判定**：**PASS**

### AC2

**执行命令**

```powershell
pnpm --filter @examgraph/web test:e2e
# 对应产物：.tmp/workflow/web13-shots/ac2-degraded.png
node .tmp/workflow/qa-web13-extra.mjs
```

**真实输出**

```text
  ok 32 e2e\web13.spec.ts:155:1 › WEB-13 AC1–AC4：坐标误差<2px、compare表格、degraded截图、SSE冷加载原地替换与>=2x PNG导出 (2.4s)
  38 passed (44.8s)
```

**目视核验（`read_file` 实际打开 `.tmp/workflow/web13-shots/ac2-degraded.png`）**：
- `图表` tab 显示 `精简版` 角标；标题行显示 `compare` 与 `精简降级版` 徽章；
- 琥珀色提示框显示「这张图的部分内容未能在原文中找到依据，已退化为文字版。」及具体降级原因「校验未通过（C2 锚定率不足），已降级为步骤与原文依据对比表。」；
- 下方顺序渲染 `<ol>` 编号分步列表（`1 读取目的地址` / `2 最长前缀匹配`）及两列对比表（表头 `步骤` / `原文依据`）；
- 图下页脚显示「本图由 AI 基于课件第 12 页生成 · 部分内容未能在原文中找到依据，已退化为文字版」+「查看依据」。

**判定**：**PASS**

### AC3

**执行命令**

```powershell
# 冷启动 loading -> SSE asset_ready 截图核验（.tmp/workflow/web13-shots/ac3-loading.png -> ac3-ready.png）
Get-Item .tmp/workflow/web13-shots/ac3-loading.png, .tmp/workflow/web13-shots/ac3-ready.png | Select-Object Name, Length, LastWriteTime
# 独立核验 SSE asset_failed(degraded=true) 原地替换
node .tmp/workflow/qa-web13-extra.mjs
```

**真实输出**

```text
Name            Length LastWriteTime
----            ------ -------------
ac3-loading.png  58797 12/25/2026 9:54:16 PM
ac3-ready.png    73717 12/25/2026 9:54:17 PM

EXTRA_EXIT=0
{
  "errorsAfterDrawer": [],
  "sawLoading": true,
  "sawDegradedBanner": "这张图的部分内容未能在原文中找到依据，已退化为文字版。C2 锚定失败已降级",
  "variantErrText": "请求失败（422）：配额或档位限制模拟 422",
  "tallLoopCheck": {
    "transform": "matrix(0.785, 0, 0, 0.785, 38, 49)",
    "vpTop": 232,
    "vpBottom": 586,
    "s1Top": 331,
    "s1Bottom": 425,
    "s2Top": 488,
    "s2Bottom": 582,
    "s2ClippedBottom": false,
    "overflowPx": -4.1
  },
  "pageErrors": []
}
```

**目视核验（`read_file` 实际打开 `ac3-loading.png` 与 `ac3-ready.png`）**：
- `ac3-loading.png`：`图表` tab 带 `生成中` 角标，画布区域展示旋转 spinner、「正在为你生成图解…」及「完成后将在此处自动替换，你也可以先阅读讲义或查看原页。」；
- `ac3-ready.png`：SSE 完成后原地替换为 `路由表查找流程` 画布（`flow` / `已校验` / `78%` / 圆形「读取目的地址」→ 菱形「最长前缀匹配」→「是」→ 矩形「转发分组」），页脚「已校验 2/2 个标签可对应原文」+「查看依据」。

**判定**：**PASS**

### AC4

**执行命令**

```powershell
Get-Content .tmp/workflow/web13-shots/png-dims.json
# 以及真实服务端 n-dns.svg 导出结果（.tmp/workflow/qa-web13-shots/results.json -> serverSvgExport）
node -e "const r=require('./.tmp/workflow/qa-web13-shots/results.json'); console.log(JSON.stringify(r.serverSvgExport, null, 2));"
```

**真实输出**

```text
{
  "pngW": 1248,
  "pngH": 600
}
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

**目视核验（`read_file` 实际打开两张导出的 PNG）**：
- `.tmp/workflow/web13-shots/ac4-exported.png`（`1248×600`，浏览器兜底 SVG `624×300` 的整 `2.0x`）：标题、副标题、圆/菱形/矩形边框、中文字体「读取目的地址 / 最长前缀匹配 / 是 / 转发分组」与页脚均锐利清晰，白底无锯齿无模糊。
- `.tmp/workflow/qa-web13-shots/real-dns-export.png`（`1742×700`，真实服务端 `n-dns.svg` 的 `2x`）：中文与英文（`name resolution`、`local cache`、`hosts file`、`DNS`、`获得 IP 地址`）、虚线绕行边与药丸标签（「失败」「成功」）均锐利清晰无模糊。

**判定**：**PASS**

### 额外核查 · 交互与缺陷证据（`qa-web13-audit.mjs` + `qa-web13-bugs-repro.mjs`）

**执行命令**

```powershell
node .tmp/workflow/qa-web13-bugs-repro.mjs
```

**真实输出（完整原样）**

```text
REPRO_EXIT=0
{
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
    "transform": "matrix(0.556, 0, 0, 0.556, 0, 100)",
    "events": [
      { "t": "move", "x": 718, "y": 566.21875 },
      { "t": "down", "x": 718, "y": 566.21875, "tgt": "diagram-viewport", "closestNode": true, "pointerId": 1 },
      { "t": "move", "x": 734, "y": 556.21875 },
      { "t": "move", "x": 750, "y": 546.21875 },
      { "t": "move", "x": 766, "y": 536.21875 },
      { "t": "move", "x": 782, "y": 526.21875 },
      { "t": "move", "x": 798, "y": 516.21875 },
      { "t": "up" }
    ]
  },
  "afterSyntheticDrag": {
    "before": "matrix(0.556, 0, 0, 0.556, 0, 100)",
    "after": "matrix(0.556, 0, 0, 0.556, 0, 100)"
  },
  "afterSyntheticDragSettled": "matrix(0.556, 0, 0, 0.556, 0, 100)",
  "beforeNav": {
    "path": "/c/c1/learn/n-dns",
    "title": "主机名解析流程"
  },
  "afterNav": {
    "path": "/c/c2/learn/n-dns",
    "title": "主机名解析流程",
    "reqUrls": [
      "POST /api/v1/courses/c1/state",
      "POST /api/v1/courses/c1/events",
      "GET /api/v1/courses/c2/state",
      "GET /api/v1/courses/c2/graph",
      "GET /api/v1/courses/c2/lectures",
      "GET /api/v1/courses/c2/doc-pages",
      "GET /api/v1/courses/c2/audio/n-dns"
    ]
  },
  "pageErrors": []
}
```

**其余已验证通过的交互项（摘自 `.tmp/workflow/qa-web13-shots/results.json`）**：

```text
  "panZoomFit": {
    "zoomBefore": "56%",
    "zoomAfterWheel": "62%",
    "zoomAfterFit": "56%",
    "transformBeforeDrag": "matrix(0.623, 0, 0, 0.623, 0, 100)",
    "transformAfterDrag": "matrix(0.623, 0, 0, 0.623, 0, 100)",
    "transformAfterFit": "matrix(0.556, 0, 0, 0.556, 0, 100)"
  },
  "hoverAndClick": {
    "nodeId": "n1",
    "tooltipVisible": true,
    "tooltipText": "name resolution应用发起请求，需要获取 IP 地址",
    "edgeHighlight": { "hi": ["n1->n2"], "expected": ["n1->n2"], "dimmed": 5, "total": 6 }
  },
  "evidenceDrawer": { "drawerVisible": true, "drawerAltVisible": true },
  "variantFlow": {
    "v1Text": "换一张（1/3）",
    "v2Text": "换一张（2/3）",
    "v2Title": "主机名解析流程 (变体 2)",
    "v3Text": "换一张（3/3）",
    "v3Disabled": true,
    "postCalls": [{ "variant": true }, { "variant": true }]
  }
```

**判定**：拖拽平移 **`FAIL`**；跨课程缓存隔离 **`FAIL`**；滚轮缩放/`fit`/悬浮 `detail`/点击高亮相邻边/SVG 导出/L2 换一张上限 3 张/`422` 错误提示/D9-4 `total=0`「锚定不适用」/「查看依据」打开抽屉均实测正常。

## 七、批次附加检查（共同基线原文归档）

> 本节归档 `WEB-13` 与 `GATE-01` 共同候选基线（`HEAD e83566ced89a77caa35c515f3ab053c13a00eb8e` + 14 项待提交变更，`BUNDLE_SHA256=2241dcb85f4a9a33eb8949d86b6da25ba93e84eb49d9e48a6cc1160fe45fcdb9`）的完整附加检查原文；`qa_reports/GATE-01-round1.md` 第七节引用本节。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | 日志：`.tmp/workflow/qa-r1-verify.log`，关键原文见下方 |
| `pnpm schema:check` | **PASS**（`SCHEMA_EXIT=0`） | 日志：`.tmp/workflow/qa-r1-schema.log`；`全部 32 个 schema 一致` |
| `pnpm --filter @examgraph/web build` | **PASS**（`WEB_BUILD_EXIT=0`） | `✓ built in 866ms`（日志：`.tmp/workflow/qa-r1-web-build.log`） |
| `pnpm --filter @examgraph/api build` | **PASS**（`API_BUILD_EXIT=0`） | `ESM ⚡️ Build success in 28ms` / `DTS ⚡️ Build success in 2296ms`（日志：`.tmp/workflow/qa-r1-api-build.log`） |
| `pnpm --filter @examgraph/web test:e2e` | **PASS**（`E2E_EXIT=0`） | `38 passed (44.8s)`（日志：`.tmp/workflow/qa-r1-e2e.log`） |
| 公开契约与依赖边界 | **PASS** | `git diff --name-only -- packages/schema packages/engine packages/docparse packages/agent packages/media packages/eval packages/db package.json pnpm-lock.yaml apps/api/src/routes apps/api/src/server.ts` 输出为空（无共享 schema/API 路径/包导出改动）；未引入 `@openmaic/geometry` 或 React `SlideCanvas` |
| ADR-3 包边界 | **PASS** | `合计：88 个文件，0 处违规（允许范围：0）` |
| 密钥扫描 | **PASS** | 扫描 14 个候选变更文件：`scannedFiles=14 secretHits=0`（未回显任何密钥） |

**`pnpm verify` 关键阶段原文（摘自 `.tmp/workflow/qa-r1-verify.log`，`VERIFY_EXIT=0`）**

```text
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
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
apps/web test:       Tests  198 passed (198)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
apps/api test:  Test Files  26 passed (26)
apps/api test:       Tests  133 passed (133)
 Test Files  14 passed (14)
      Tests  115 passed (115)
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

> 注：`packages/db test` 跳过 6 条系未传全局 `DATABASE_URL`（仅按派工单设置 `EXAMGRAPH_TEST_DATABASE_URL`，与既有 `AGENT-09-round3.md` §七一致）；`apps/api test` 含 `gate01.integration.test.ts` 与全部 PG 集成测试，共 `26 passed (26) / 133 passed (133)`。

**`pnpm schema:check` 与密钥扫描原文**

```text
SCHEMA_EXIT=0
全部 32 个 schema 一致
scannedFiles=14 secretHits=0
```

## 八、规格疑问（可选）

- 疑问：`feature_list.json` `WEB-13.acceptance` 的 AC1–AC4 未显式列写「拖拽平移可用」与「跨课程同 `nodeId` 缓存隔离」，但 `examgraph.md §6.5` 与 `WEB-13.tasks[1]` 明确要求拖拽平移，且派工单要求独立核查 `tasks` 交互项。本报告据此保留 AC1–AC4 = `PASS` 并将总判定判为 `FAIL`（在 §二 表中单列两项失败核查项）。
- 建议：修复 `DiagramView.vue:210`、`stores/diagram.ts` 与 `Learn.vue` 调用点后，补齐 `web13.spec.ts` 对拖拽平移、跨课程缓存隔离及其余交互项的 e2e 断言，再开 `round 2` 复验。
- 需裁决方：无规格冲突（属明确实现缺陷）；仅提醒若后续希望在 `L1` 关闭 `ENABLE_DIAGRAM_VARIANTS=0` 时隐藏「换一张」按钮，需向前端暴露能力标志。

## 九、结论摘要

`WEB-13` round 1 总判定为 **`FAIL`**：AC1–AC4 与全量批次门禁（`pnpm verify`、`schema:check` 32/32、双端 `build`、`test:e2e` 38/38、ADR-3 88/0、密钥 0 命中）均通过，且导出 PNG（2x 兜底与真实服务端 `n-dns.svg`）均清晰锐利。但独立核查实测暴露两项必现缺陷：① `DiagramView.vue:210` 的 `closest('[data-node-id]')` 命中祖先 `LearnViewContent.vue:84`/`Learn.vue:1384`，导致背景拖拽平移 100% 失效（P1）；② `stores/diagram.ts:15` 仅按 `nodeId` 建键，导致 SPA 跨课程切换同 `nodeId` 时零请求串显旧课程图表（P2）。另登记 `fitToViewport` `minY < 0` 双倍下移（P3）。修复并补齐 `web13.spec.ts` 断言后请开 round 2 复验。
