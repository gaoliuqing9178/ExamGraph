# 验收报告 · AGENT-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-09 |
| feature_title | S11 图表生成：按 diagramQueue 惰性生成、校验失败回填重写一次、elkjs 布局回写、SVG 导出、失败降级为分步列表 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 20:54 |
| 代码基线 | `HEAD=bbe0c23` + 17 个待提交变更文件（本机按路径字典序 `sha256sum` 格式计算 `BUNDLE_SHA256=5ed7f537113e39294bcef2c06b6dc2048f608085a15611a7e34f36a41dbc11e0`，验收前后完全一致；与派工单 `42a08bc1...` 的哈希拼接约定差异见 §八；忽略原有 4 个无关未跟踪文件） |
| 验收方 | `QA-AGENT09-R1`（全新上下文独立子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 主金标 50 节点一次通过 `45/50`（`90%` ≥ `70%`），另有 5 节点经一次定向重写通过（见 §六 AC1） |
| AC2 | **PASS** | 主金标 50 节点降级 `0/50`（`0%` ≤ `15%`），`verified=50`（见 §六 AC2） |
| AC3 | **PASS** | 真实 Fastify + Postgres 集成测试通过：并发 4 次普通请求仅建 1 job/1 生成，重复普通请求 `reused: true` 零新 job，L2 变体依次使用 `seq=1/2` 且第 4 张返回 `422`（总数 `3`），禁用 L2 返回 `422`（见 §六 AC3） |
| AC4 | **FAIL** | 独立 Playwright Chromium 打开 52 份 SVG 并目视截图：`n-dns.svg` 的前向跨层边 `n3→n5` 标签药丸「成功」完全遮挡中间节点 `n4` 的文本 **`DNS`**（重合 `40.0×20.0 px`），且边标签「成功」与「失败」互相重叠 `29.5×5.4 px`（见 §三、§六 AC4） |
| AC5 | **PASS** | 独立脚本核验主金标 50/50 节点均落盘于 `diagrams.json` 与 `svgs/`，`schemaOk=50`、`valOk=50`、`evOk=50`（对真实解析 PPTX 校验）、`layoutOk=50`、`svgOk=50`、节点间重叠 `0`、I9 违例 `0`（见 §六 AC5） |

> 批次附加检查（`EXAMGRAPH_PG_TEST=1 pnpm verify`、`pnpm schema:check` 32/32、ADR-3 边界 88 文件 0 违规、密钥扫描 0 命中、`elkjs@0.12.2` 复用核查、基线零改动）全部通过；因 **AC4 为 FAIL**，按不可协商规则总判定为 **`FAIL`**。

## 三、通过 / 失败原因

### AC4 失败（阻断）

- **期望**（`feature_list.json` `AGENT-09` AC4 / 派工单）：导出的独立 `.svg` 在浏览器中直接打开时，所有文字完整可读，无丢失、截断或遮挡。
- **实际**：在 Playwright Chromium 中打开全部 52 份独立 `.svg`（50 份主金标 `.tmp/workflow/agent09/svgs/n-*.svg` + `_degraded_sample.svg` + 合成 D9 边界图 `_synth_d9_selfloop_zero.svg`），虽无 XML 解析错误、无 `viewBox` 裁切、无节点间重叠，但真实主金标产物 **`n-dns.svg`** 存在明确文字遮挡与重叠（经 DOM `getBBox()` 与人工目视截图双重确认）：
  1. **严重文字遮挡（完全不可读）**：前向跨层边 `n3→n5` 的白底边标签药丸「成功」（`<rect x="615" y="132" width="40" height="20" rx="6" fill="#ffffff" />`）居中覆盖在中间节点 `n4`（`<rect x="587" y="117.3" width="96" height="44" />`，节点文字 `DNS` 位于 `<tspan x="635" y="139">`）之上，重合面积 `40.0×20.0 px`；目视 `n-dns.png` 时 **`DNS` 字样完全不可见**，矩形框内仅显示「成功」药丸。
  2. **边标签互相重叠**：前向跨层边 `n2→n5` 的药丸「成功」（`x=522.5, y=135.65, w=40, h=20`）与 `n3→n4` 的药丸「失败」（`x=533, y=121, w=40, h=20`）重合 `29.5×5.4 px`。
  3. **连线穿透中间节点**：`n2→n5` 直线型三次贝塞尔曲线穿过 `n3`（`hosts file`）与 `n4`（`DNS`），`n3→n5` 穿过 `n4`（`DNS`）。
- **定位**：
  - `packages/media/src/diagram/svg.ts:153-163`：`renderEdge` 对所有 `tcx >= fcx` 的前向边一律生成水平近似曲线 `midX = (sx + ex) / 2` 并把标签硬编码放在 `(midX, (sy + ey) / 2 - 12)`，**未检测跨越多个 `elkjs` 层级时路径与标签是否撞上中间节点或其他边标签**；
  - `packages/media/src/diagram/svg.ts:269-272`：SVG 图层固定顺序为 `edgePathsSvg` → `nodesSvg` → `edgeLabelsSvg`，导致撞上的不透明 `#ffffff` 边标签药丸盖在节点文字最上层，彻底遮蔽节点文本。
- **影响范围**：任意包含前向跨层跳跃边（skip-edge，例如条件分支提前跳至终点、错误处理直连收尾节点）且带 `edge.label` 的 `flow` / `tree` / `state` / `sequence` 图表均会复现。主金标 50 张图中 `n-dns.svg` 必现。
- **严重级别**：**P1**（真实金标导出图中核心节点 `DNS` 完全被遮挡，直接违反 AC4「不丢文字 / 无遮挡」）。

### 非阻断观察（P3 视觉与工程打磨，建议顺带处理或建后续单）

1. **P3 · 菱形长中文标签边缘贴边与孤字折行**：`n-dhcp-relay.svg`（节点 `n2`「路由器默认不转发此类广播」，`normDist=1.065`）与 `n-ecmp.svg`（节点 `n3`「这种机制带来两大主要优势」，`normDist=1.07`）两行折行时首行略触菱形斜边，次行出现单字孤行（「播」/「势」）。目视仍完整可读、无丢失。定位：`packages/media/src/diagram/svg.ts:105`（`w * 0.68`）与 `packages/media/src/diagram/layout.ts:45-46`。
2. **P3 · 菱形节点自环弧端点悬空**：合成图 `_synth_d9_selfloop_zero.svg` 中 `diamond` 节点 `b` 的自环弧起点/终点取 `fromBox.x + w * 0.3/0.7` 与包围盒 `topY`，未落在菱形斜边上。定位：`packages/media/src/diagram/svg.ts:141-148`。
3. **P3 · 英文单词字符级硬断行**：`n-dns.png` 中 `name resolut` / `ion`、`n-redistribution.png` 中 `suboptimal p` / `ath` 因 `wrapText` 按字符折行而非按空格边界折行，视觉欠佳但无丢字。定位：`packages/media/src/diagram/svg.ts:38-64`。
4. **P3 · 非例外词边标签**：主金标 `n-link-state.svg` 含两条非 7 类连接词的边标签（「随后」「拥有完整拓扑图后」），虽均通过 `MEDIA-04` C4（在讲义正文中出现），但未严格遵从 `packages/agent/prompts/s11_v1.md` 第 3 条「若填写，只能用上述 7 个例外词」。

## 四、复现步骤

```powershell
# 环境：Node 22 / pnpm 11 / Windows PowerShell 5.1 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 复现 AC4 的 Playwright DOM 包围盒/重叠检测与截图
#    脚本位置：C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\audit-overlaps.mjs
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\audit-overlaps.mjs"

# 2. 直接用任意浏览器打开以下文件即可肉眼复现 DNS 节点被「成功」完全遮挡：
#    H:\ExamGraph\.tmp\workflow\agent09\svgs\n-dns.svg
#    本轮截图：
#    C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\svg-shots\n-dns.png

# 3. 复现本轮全量验证与 DB 集成测试
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm verify
pnpm schema:check
```

- **复现稳定性**：每次必现（确定性坐标 + 确定性 SVG 输出）。
- **最小复现数据**：`.tmp/workflow/agent09/svgs/n-dns.svg`（仅 5 节点 6 边，对应 `.tmp/workflow/agent09/diagrams.json` 中 `nodeId === "n-dns"`）。

## 五、解决方案

**修复方案 A（推荐）**
- 改动文件：`packages/media/src/diagram/svg.ts`（并视情况在 `packages/media/src/diagram/svg.test.ts` 新增跨层跳跃边回归用例）。
- 改动内容：
  1. 在 `renderEdge` 处理 `tcx >= fcx` 的前向边时，检查 `fromBox` 与 `toBox` 之间是否存在任何中间节点 `n` 满足 `n.x + n.w > sx`、`n.x < ex` 且垂直范围与 `[min(sy, ey), max(sy, ey)]` 相交（即 skip-edge，如 `n2→n5`、`n3→n5`）。
  2. 对前向跨层跳跃边改用上方或下方拱形曲线绕行（类似第 164-175 行已有 `tcx < fcx` 反向回边的绕行逻辑）：
     ```ts
     const blocking = allNodes.filter(
       (nb) =>
         nb.id !== edge.from &&
         nb.id !== edge.to &&
         nb.x + nb.w > sx &&
         nb.x < ex &&
         nb.y < Math.max(sy, ey) + 8 &&
         nb.y + nb.h > Math.min(sy, ey) - 8,
     );
     if (blocking.length > 0) {
       const goBelow = edgeIndex % 2 === 0;
       const lane = 28 + (edgeIndex % 3) * 24;
       if (goBelow) {
         const drop = Math.max(sy, ey, ...blocking.map((b) => b.y + offsetY + b.h)) + lane;
         const bsx = fromBox.x + fromBox.w / 2;
         const bsy = fromBox.y + offsetY + fromBox.h;
         const bex = toBox.x + toBox.w / 2;
         const bey = toBox.y + offsetY + toBox.h;
         d = `M ${bsx} ${bsy} C ${bsx} ${drop}, ${bex} ${drop}, ${bex} ${bey}`;
         labelX = (bsx + bex) / 2;
         labelY = drop - 10;
         maxBottomY = Math.max(maxBottomY, drop + 18);
       } else {
         const rise = Math.min(sy, ey, ...blocking.map((b) => b.y + offsetY)) - lane;
         // 同步抬高 topGraphOffset 或预留顶部空间，确保 rise - 12 >= headerHeight
       }
     }
     ```
     （更稳妥的做法是统一走下方多通道拱形绕行，或先统一计算所需 `extraTop` 再渲染 `edges`，避免拱顶侵入 `caption` 区域；且 `labelX/labelY` 在写入前做一次与所有 `nodeBoxes` 及已放置 `labelRects` 的简单碰撞避让。）
  3. 同步更新 `n-dns.svg`（重跑 `svg` 导出或重跑 `scripts/agent09-gold.ts`），并在 `svg.test.ts` 新增断言：构造 4 节点以上含 `n2→n5`、`n3→n5` 带标签跳跃边的 `flow` 图，断言所有边标签药丸包围盒与全部节点包围盒、以及其他边标签药丸包围盒交集为空。
  4. （可选 P3 顺手修）`diamond` 换行宽度收紧至 `w * 0.56` 或放大菱形宽高系数，避免 12 字中文贴边；`wrapText` 优先在空格处断行；菱形自环弧锚点落在斜边上。
- **回归风险**：前向跳跃边绕行会增加部分图的画布高度，需同时检查 `maxBottomY`、`legend`、`footer` 间距与 `viewBox` 高度计算不裁切。
- **预计工作量**：1–2 小时。
- **验收复跑清单**：`AGENT-09` AC4（全量 SVG Playwright 重叠/遮挡扫描 + 重新打开 `n-dns.svg` 及含跳跃边新样本截图目视），以及同基线 `pnpm verify`；若修改 `svg.ts` 触发重新导出金标 SVG，另复核 AC1/AC2/AC5 统计一致性（如仅重渲染 `diagrams.json` 既有 `spec` 则 AC1/AC2 不变）。

## 六、证据附录

### AC1

**执行命令**

```powershell
node -e "
const fs = require('fs');
const gr = JSON.parse(fs.readFileSync('.tmp/workflow/agent09/gold-report.json','utf8'));
const total = gr.details.length;
const firstPass = gr.details.filter(d => d.firstPass === true && d.llmCalls === 1);
const rewrites = gr.details.filter(d => d.firstPass === false && d.usedRewrite === true && d.degraded === false);
console.log(JSON.stringify({
  courseId: gr.courseId,
  model: gr.model,
  total,
  firstPassCount: firstPass.length,
  firstPassRatePct: Number((firstPass.length / total * 100).toFixed(2)),
  thresholdPct: 70,
  pass: firstPass.length / total >= 0.7,
  rewritePassedCount: rewrites.length,
  rewriteNodes: rewrites.map(r => r.nodeId),
  reportFirstPassCount: gr.firstPassCount,
  reportFirstPassRate: gr.firstPassRate
}, null, 2));
"
```

**真实输出**

```text
{
  "courseId": "tcpip-routing-2026",
  "model": "qwen3.8-flash",
  "total": 50,
  "firstPassCount": 45,
  "firstPassRatePct": 90,
  "thresholdPct": 70,
  "pass": true,
  "rewritePassedCount": 5,
  "rewriteNodes": [
    "n-route-determine",
    "n-next-hop",
    "n-step1",
    "n-admin-distance",
    "n-acl"
  ],
  "reportFirstPassCount": 45,
  "reportFirstPassRate": 0.9
}
```

**备注**：本次验收核对了既有真实实跑产物 `.tmp/workflow/agent09/gold-report.json` 与 `scripts/agent09-gold.ts`（无 mock、无硬编码、调用真实 `qwen3.8-flash` 与 `runS11Batch`），未重新消耗线上 API 重跑 50 节点 LLM。

**判定**：`PASS`（`45/50 = 90.00% ≥ 70%`）

### AC2

**执行命令**

```powershell
node -e "
const fs = require('fs');
const gr = JSON.parse(fs.readFileSync('.tmp/workflow/agent09/gold-report.json','utf8'));
const ds = JSON.parse(fs.readFileSync('.tmp/workflow/agent09/diagrams.json','utf8'));
const total = ds.length;
const degradedSpecs = ds.filter(d => d.spec.status === 'degraded');
const degradedDetails = gr.details.filter(d => d.degraded === true || d.status === 'degraded');
console.log(JSON.stringify({
  totalSpecs: total,
  degradedSpecsCount: degradedSpecs.length,
  degradedDetailsCount: degradedDetails.length,
  degradedRatePct: Number((degradedSpecs.length / total * 100).toFixed(2)),
  thresholdPct: 15,
  pass: degradedSpecs.length / total <= 0.15,
  verifiedSpecsCount: ds.filter(d => d.spec.status === 'verified').length,
  reportDegradedCount: gr.degradedCount,
  reportDegradedRate: gr.degradedRate
}, null, 2));
"
```

**真实输出**

```text
{
  "totalSpecs": 50,
  "degradedSpecsCount": 0,
  "degradedDetailsCount": 0,
  "degradedRatePct": 0,
  "thresholdPct": 15,
  "pass": true,
  "verifiedSpecsCount": 50,
  "reportDegradedCount": 0,
  "reportDegradedRate": 0
}
```

**判定**：`PASS`（`0/50 = 0.00% ≤ 15%`）

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test -- agent09.integration.test.ts
```

**真实输出**

```text
$ vitest run "agent09.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/agent09.integration.test.ts (4 tests) 1729ms
   ✓ AGENT-09 diagram API & batch integration (4)
     ✓ GET 202/200/SVG、跨账号 404 与 AC3 普通并发复用 + L2 变体上限 3 张 1056ms
     ✓ enqueueDiagramBatch 按 diagramQueue 预生成 top-12 并满足 I9（0 遗漏） 458ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:53:42
   Duration  2.65s (tests 68%, import 27%, transform 4%)
```

（该用例通过 `pg_advisory_xact_lock` + 真实 Postgres 断言：4 次并发普通 `POST` 仅生成 1 job / 1 次 `counter.calls` / 1 行记录；重复普通 `POST` 返回 `reused: true, seq: 0` 且 job 数与 `counter.calls` 仍为 1；L2 `{ variant: true }` 生成 `seq=1`、`seq=2`，第 4 张返回 `422` 且库内总数 `3`；讲义更新 `contentHash` 后普通请求重生成 `seq=0`；`diagramVariantsEnabled: false` 时 `variant: true` 返回 `422`；月度额度耗尽返回 `422 TOKEN_BUDGET_EXCEEDED`。）

**判定**：`PASS`

### AC4

**执行命令**

```powershell
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\audit-svgs-playwright.mjs"
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\audit-overlaps.mjs"
```

**真实输出（`audit-svgs-playwright.mjs`）**

```text
{
  "totalAudited": 52,
  "filesWithIssues": 2,
  "findings": [
    {
      "file": "n-dhcp-relay.svg",
      "issues": [
        {
          "kind": "TEXT_OUTSIDE_DIAMOND",
          "id": "n2",
          "text": "路由器默认不转发此类广播",
          "normDist": 1.065,
          "tb": { "x": 303.5, "y": 142.5, "w": 144, "h": 35 },
          "sb": { "x": 265, "y": 117.5, "w": 222, "h": 85 }
        }
      ]
    },
    {
      "file": "n-ecmp.svg",
      "issues": [
        {
          "kind": "TEXT_OUTSIDE_DIAMOND",
          "id": "n3",
          "text": "这种机制带来两大主要优势",
          "normDist": 1.07,
          "tb": { "x": 526.5, "y": 152.5, "w": 145, "h": 35 },
          "sb": { "x": 488, "y": 127.3, "w": 222, "h": 85 }
        }
      ]
    }
  ],
  "outDir": "C:\\Users\\lx8nb\\.gemini\\antigravity\\brain\\5de4b84e-b401-47f0-84ac-a70fb6560fb5\\scratch\\svg-shots",
  "shots": [
    "_degraded_sample.png",
    "_synth_d9_selfloop_zero.png",
    "n-arp-security.png",
    "n-dhcp-relay.png",
    "n-dns.png",
    "n-ecmp.png",
    "n-eigrp.png",
    "n-ipv6-nd.png",
    "n-link-state.png",
    "n-mpls.png",
    "n-protocol-port.png",
    "n-redistribution.png",
    "n-subnet-mask.png",
    "n-vlsm.png",
    "n-vrrp.png"
  ]
}
```

**真实输出（`audit-overlaps.mjs`）**

```text
{
  "totalAudited": 52,
  "filesWithOverlapIssues": 1,
  "findings": [
    {
      "file": "n-dns.svg",
      "issues": [
        {
          "kind": "EDGE_LABEL_OVERLAPS_NODE",
          "edgeLabel": "成功",
          "nodeId": "n4",
          "nodeText": "DNS",
          "overlap": "40.0x20.0"
        },
        {
          "kind": "EDGE_LABELS_OVERLAP",
          "a": "成功",
          "b": "失败",
          "overlap": "29.5x5.4"
        }
      ]
    }
  ],
  "newlyShot": [
    "n-dns.png"
  ]
}
```

**目视截图核验**（均通过 `read_file` 直接读取 PNG 核查）：
- 阻断问题截图：`C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\svg-shots\n-dns.png` —— 节点 `n4`（矩形框位于 `hosts file` 右侧）内的 **`DNS` 文本完全被「成功」白底药丸遮挡**，且左侧「成功」与「失败」两枚药丸局部重叠，两条虚线跨层边穿透 `hosts file` 与 `n4`。
- 其余已目视抽检截图（均无丢字或遮挡）：`_degraded_sample.png`、`_synth_d9_selfloop_zero.png`（确认「锚定不适用（全部标签均为连接词）」正常渲染）、`n-link-state.png`（3 节点循环回边清晰）、`n-vlsm.png`、`n-eigrp.png`、`n-subnet-mask.png`、`n-mpls.png`、`n-protocol-port.png`、`n-vrrp.png`、`n-arp-security.png`、`n-ipv6-nd.png`、`n-redistribution.png`、`n-dhcp-relay.png`（轻微贴边与孤字「播」）、`n-ecmp.png`（轻微贴边与孤字「势」）。

**判定**：`FAIL`

### AC5

**执行命令**

```powershell
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\5de4b84e-b401-47f0-84ac-a70fb6560fb5\scratch\verify-gold.mjs"
```

**真实输出**

```text
{
  "graphNodeCount": 50,
  "diagramCount": 50,
  "missingNodes": [],
  "missingInReport": [],
  "schemaOk": 50,
  "valOk": 50,
  "evOk": 50,
  "layoutOk": 50,
  "svgOk": 50,
  "overlapCount": 0,
  "kindDist": {
    "flow": 40,
    "tree": 2,
    "state": 2,
    "compare": 6
  },
  "recKindDist": {
    "flow": 39,
    "tree": 3,
    "state": 3,
    "compare": 5
  },
  "stateCycleCount": 1,
  "stateSelfLoopCount": 0,
  "diamondCount": 44,
  "circleCount": 12,
  "longLabelCount": 80,
  "sampleLongLabels": [
    ...
  ],
  "edgeLabelCount": 30,
  "sampleEdgeLabels": [
    ...
  ],
  "minAnchorRate": 0.8,
  "belowOneAnchors": [
    {
      "nodeId": "n-dns",
      "hits": 4,
      "total": 5,
      "rate": 0.8
    }
  ],
  "issuesCount": 0,
  "issues": []
}
```

（说明：逐节点验证了 `graph.json` 50 节点全覆盖、Zod `DiagramSpecSchema` 50/50 通过、`validateDiagramSpec` C1–C4 50/50 通过、`evidence` 对真实解析 `TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx` 的页块存在性 50/50 通过、`layout` 有限正尺寸且节点间零重叠、SVG 含 `xmlns` 且拼接 `tspan` 后包含全部标题/caption/节点/边标签/页脚；I9 违例数为 `0`。）

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | 完整日志：`.tmp/workflow/qa-agent09-r1-verify.log`。核心汇总：`@examgraph/schema` `2 passed / 85 passed`；`@examgraph/media` `8 passed / 64 passed`；`@examgraph/db` `1 passed \| 1 skipped / 38 passed \| 6 skipped (44)`；`@examgraph/docparse` `17 passed / 192 passed`；`@examgraph/engine` `14 passed / 207 passed`；`@examgraph/agent` `17 passed / 145 passed`；`@examgraph/web` `31 passed / 192 passed`；`@examgraph/eval` `6 passed / 32 passed`；`@examgraph/api` `25 passed / 132 passed`；根测试 `14 passed / 115 passed`；`lint` 0 错、`typecheck` 9 工作区 0 错、`check:boundaries` 88 文件 0 违规、`check:strict` 与 `--negative` 4 探针全过。 |
| `pnpm schema:check` | **PASS**（`SCHEMA_EXIT=0`） | `全部 32 个 schema 一致`（未修改 `packages/schema` 公开契约）。 |
| D9 六条规则一致性 | **PASS** | ① `state` 循环：`validate.ts:250-255` 放行 `state` 环，`layout.ts:183` 过滤自环给 elkjs，金标 `n-link-state` 含 3 节点环；② `sequence` `timeOrder`：`validate.ts:257-285` 缺失记 `unresolved`、不完整记 `violation`，`s11-diagram.ts:456` 透传；③ `compare`：`validate.ts:204-232,246-249` 仅验 `group` 与 `edges=[]` 并豁免孤立点；④ 全例外 `total=0`：`validate.ts:191` 返回 `hits=0, total=0, rate=1`，`svg.ts:89` 显示「锚定不适用（全部标签均为连接词）」，`routes/diagrams.ts:853-854` 返回锚定计数头，`_synth_d9_selfloop_zero.png` 实图核验；⑤ 预算/不自动制图：`routes/diagrams.ts:267-300` 有 `plan` 时严格只取 `plan.design.diagramQueue`；⑥ `degraded` 复用：`s11-diagram.ts:224-289` 输出 `kind='compare'`、两列 `步骤`/`原文依据`、`edges=[]`、`status='degraded'`、`step-01`/`ev-01` 稳定 ID、`caption` 含原因、`evidence` 真实（实测金标 `n-link-state` 构造降级图 `schemaOk=true, edgesLen=0, hasFallbackBlock=false, evCount=5`）。 |
| 产物路径与导出 / 依赖复用 | **PASS** | `packages/agent/src/stages/s11-diagram.ts`、`packages/media/src/diagram/{layout,svg}.ts`、`apps/api/src/routes/diagrams.ts`、`apps/api/src/server.ts` 均到位并导出；`pnpm-lock.yaml` 仅复用已有 `elkjs@0.12.2`（`EPL-2.0 OR GPL-3.0-or-later`，无运行时传递依赖）并记录于 `docs/upstream-reuse.md`。 |
| 密钥扫描 | **PASS** | 对 17 个变更文件中全部代码/提示词/测试正则扫描 `sk-`/`AKIA`/`Bearer` 硬编码凭据，**0 命中**。 |
| ADR-3 包边界 | **PASS** | `pnpm check:boundaries` 扫描 `schema`(13)/`engine`(32)/`docparse`(43) 共 88 个文件，0 处违规。 |
| 验收方零改动基线 | **PASS** | 验收前后 `git status -sb` / `git diff --stat` 与 17 文件 `BUNDLE_SHA256=5ed7f537113e39294bcef2c06b6dc2048f608085a15611a7e34f36a41dbc11e0` 完全一致，仅新增本报告 `qa_reports/AGENT-09-round1.md`。 |

补充单测单独结果（供参考）：
- `pnpm --filter @examgraph/media test -- src/diagram/layout.test.ts src/diagram/svg.test.ts`：`Test Files 2 passed (2) / Tests 9 passed (9)`；
- `pnpm --filter @examgraph/agent test -- src/stages/s11-diagram.test.ts`：`Test Files 1 passed (1) / Tests 11 passed (11)`。

补充跨层边与降级实测脚本输出（`inspect-details.mjs`）：

```text
{
  "pFallback": 0,
  "kindDiff": [
    { "nodeId": "n-ospf-overview", "rec": "state", "actual": "flow" },
    { "nodeId": "n-multicast-routing", "rec": "tree", "actual": "compare" }
  ],
  "rewrites": [
    { "nodeId": "n-route-determine", "kind": "compare", "llmCalls": 2, "degraded": false },
    { "nodeId": "n-next-hop", "kind": "flow", "llmCalls": 2, "degraded": false },
    { "nodeId": "n-step1", "kind": "compare", "llmCalls": 2, "degraded": false },
    { "nodeId": "n-admin-distance", "kind": "flow", "llmCalls": 2, "degraded": false },
    { "nodeId": "n-acl", "kind": "flow", "llmCalls": 2, "degraded": false }
  ],
  "nonExceptionEdgeLabels": [
    { "nodeId": "n-link-state", "from": "n1", "to": "n2", "label": "随后" },
    { "nodeId": "n-link-state", "from": "n2", "to": "n3", "label": "拥有完整拓扑图后" }
  ],
  "skipEdges": [
    { "nodeId": "n-dns", "edge": "n2->n5", "label": "成功", "crossesNode": "n3(hosts file)" },
    { "nodeId": "n-dns", "edge": "n2->n5", "label": "成功", "crossesNode": "n4(DNS)" },
    { "nodeId": "n-dns", "edge": "n3->n5", "label": "成功", "crossesNode": "n4(DNS)" }
  ],
  "degTest": {
    "schemaOk": true,
    "kind": "compare",
    "status": "degraded",
    "groups": [{ "id": "step", "label": "步骤" }, { "id": "evidence", "label": "原文依据" }],
    "edgesLen": 0,
    "firstIds": ["step-01", "ev-01", "step-02", "ev-02"],
    "hasFallbackBlock": false,
    "evCount": 5,
    "svgHasDegraded": true
  }
}
```

## 八、规格疑问（可选）

1. **「预取 2 个」与 `lecture === null` 边界**：`examgraph.md §5.10` 与 `feature_list.json` task 1 写「按学习顺序惰性生成 + 预取 2 个」，当前 `apps/api/src/routes/diagrams.ts` 提供 `enqueueDiagramBatch`（默认 `top-12`）与单节点 `GET/POST`，但 `GET` 未自动预取 `diagramQueue` 后 2 项（需确认是否归入 `WEB-13` 客户端触发）；此外 `enqueueDiagramBatch` 遇 `lecture === null` 时仅 emit `asset_failed(degraded=false)`，未落库 `degraded` 行。
2. **金标无 `sequence` 样本**：`tcpip-routing-2026` 50 节点按 `chooseDiagramKind` 判定为 `flow:39 / tree:3 / state:3 / compare:5`，`sequence=0`，故 D9-2 `timeOrder` 规则仅在单测中验证，未经真实金标 LLM 输出实测。
3. **Token 估算与账本写入**：金标 `gold-report.json` 记录 `usage.job = 219071`（均值约 `4,381 token/图`，高于 `§5.10` 估算的 `2,500 token/图`）；`routes/diagrams.ts` 仅做月配额预检（`422`），完成后未写回 `api.monthly_usage`（与现有 `routes/lectures.ts` 一致，待全管线 S12 结算接入）。
4. **`bundleSha256` 差异说明**：派工单所列 `42a08bc1...` 与本机按 `sha256sum` 格式计算的 `5ed7f537...` 差异应源于文件拼接/换行符约定不同（本轮未修改任何候选文件，17 文件验收前后指纹一致）。
5. **`p-fallback` 兜底块 ID**：`s11-diagram.ts:213` 在 `node.evidence`、`lecture.outline[].evidence` 与 `source.blocks` 全空时会回填占位块 `'p-fallback'`；正常数据与金标（0 次命中）不会触发。

## 九、结论摘要

`AGENT-09` round 1 总判定为 **`FAIL`**：AC1（`45/50=90%`）、AC2（`0/50=0%`）、AC3（真实 Postgres 并发复用与 L2 变体 ≤3）、AC5（50/50 全量 Schema/C1–C4/真实 PPTX 证据/I9 0 违例）及全部批次门禁均通过，但 **AC4** 经 Playwright Chromium 打开 52 份独立 SVG 并目视截图证实真实金标 `n-dns.svg` 的跨层边标签「成功」完全遮挡节点 `n4` 文本 `DNS`（`40.0×20.0 px`），且「成功」/「失败」药丸重叠 `29.5×5.4 px`。请开发方在 `packages/media/src/diagram/svg.ts` 中为前向跨层跳跃边增加绕行与标签避让、补回归单测并重导出金标 SVG 后，开 **round 2** 派新子代理复验。
