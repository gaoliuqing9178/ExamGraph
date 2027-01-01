# 验收报告 · AGENT-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-09 |
| feature_title | S11 图表生成：按 diagramQueue 惰性生成、校验失败回填重写一次、elkjs 布局回写、SVG 导出、失败降级为分步列表 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 21:04 |
| 代码基线 | `HEAD=bbe0c23d67151d1700e6b89e0dccefa26990360c` + 18 个待提交变更文件（含只读归档 `qa_reports/AGENT-09-round1.md`；本机按路径列表换行拼接计算 `COMBINED_SHA256=405539573294cdff8f7ad61d595a13dcb124c36f4a05f900f529cafc1d2bac8e`，验收前后完全一致；忽略原有 4 个无关未跟踪文件） |
| 验收方 | `QA-AGENT09-R2`（全新上下文独立子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 主金标 50 节点一次通过 `45/50`（`90%` ≥ `70%`），另有 5 节点经一次定向重写通过（见 §六 AC1） |
| AC2 | **PASS** | 主金标 50 节点降级 `0/50`（`0%` ≤ `15%`），`verified=50`（见 §六 AC2） |
| AC3 | **PASS** | 真实 Fastify + Postgres 集成测试 `4/4` 通过：并发 4 次普通请求仅建 1 job/1 生成，重复请求 `reused: true`，L2 变体依次 `seq=1/2` 且第 4 张返回 `422`（总数 `3`），禁用 L2 返回 `422`（见 §六 AC3） |
| AC4 | **FAIL** | round 1 的 `n-dns.svg` 边标签遮挡与互撞已完全修复且 53/53 独立 SVG 零丢字/零标签重叠/零文字裁切/零 XML 错误，但独立 Playwright 曲线穿透审计与人工目视截图检出 **round 2 新增绕行回归**：`n-rip.svg` 中无标签虚线边 `n1→n6` 因同列更宽菱形 `n2` 误触发绕行而从 `n3`（`update 30秒`）左上角穿过（27/201 采样点落入 `n3` 矩形内，0 点触及文字），视觉上伪造 `RIP 是一种基于跳数 → update 30秒 → RIPv1` 的错误拓扑（见 §三、§六 AC4） |
| AC5 | **PASS** | 独立脚本核验主金标 50/50 节点均落盘于 `diagrams.json` 与 `svgs/`，`schemaOk=50`、`valOk=50`、`evOk=50`（对真实解析 PPTX）、`layoutOk=50`、`svgOk=50`、节点间重叠 `0`、重新渲染 `reRenderMismatchesCount=0`、I9 违例 `0`（见 §六 AC5） |

> 批次附加检查（`EXAMGRAPH_PG_TEST=1 pnpm verify` 退出码 `0`、`pnpm schema:check` 32/32 一致、D9 六条规则一致性、ADR-3 边界 88 文件 0 违规、密钥扫描 0 命中、`elkjs@0.12.2` 复用、验收前后 18 文件基线零改动）全部通过；因 **AC4 检出 round 2 绕行回归判 FAIL**，按不可协商规则总判定为 **`FAIL`**。

## 三、通过 / 失败原因

### round 1 阻断项与 P3 项复验结论（已验证修复）

1. **round 1 阻断项 `n-dns.svg`（P1）已修复**：经 `layoutDiagramSpec` + `renderDiagramSvg` 对 `diagrams.json` 全量 50 份规格重新导出，与 `.tmp/workflow/agent09/svgs/n-*.svg` 字节完全一致（`reRenderMismatchesCount=0`）。Playwright Chromium 扫描全部 50 份真实金标 SVG + `_degraded_sample.svg` + 2 份合成图（共 53 份）：XML 错误 `0`、文字缺失 `0`、`viewBox` 裁切 `0`、节点间重叠 `0`、边标签药丸撞节点 `0`、边标签药丸互撞 `0`、边标签文字溢出 `0`、曲线穿节点文字 `0`。目视 `n-dns.png` 确认 `DNS` 完整清晰可见，两条跨层边「成功」沿下方双通道绕行互不重叠，`name` / `resolution` 按词边界换行。
2. **round 1 P3 项复验**：
   - `n-dhcp-relay.png` / `n-ecmp.png`：菱形换行宽度收紧至 `w * 0.56` 后，`广播`、`优势` 均不再出现单字孤行且不贴边（全量 50 图 `maxDiamondNorm=1.01`，位于 `n-admin-distance.svg` 节点 `n3`，目视完整清晰）。
   - `n-redistribution.png`：`suboptimal` / `path` 按英文单词边界换行，全量 50 图英文断词 `0`。
   - `_synth_d9_selfloop_zero.png`：菱形自环锚点数学核验 `|0.14*w|/(w/2) + |0.36*h|/(h/2) = 0.28 + 0.72 = 1.00`，精确落在菱形斜边上；页脚显示「AI 生成图表 · 锚定不适用（全部标签均为连接词）」，无 `0/0`。
   - `n-link-state.png`：仍含 2 条非 7 类例外词边标签（「随后」「拥有完整拓扑图后」），均通过 `MEDIA-04` C4，维持非阻断 P3 观察。

### AC4 失败（round 2 新引入回归，阻断）

- **期望**：round 2 新增的前向跨层跳跃边绕行逻辑只绕行真正阻挡边路径的中间层级节点，不得在原本无交集的图上误触发绕行并将曲线路由穿过其他节点的矩形框造成错误拓扑误导。
- **实际**：
  1. **`n-rip.svg` 曲线穿透节点 `n3` 矩形框**：无标签虚线边 `n1→n6`（`RIP 是一种基于跳数` → `RIPv1`）被渲染为 `M 106 167 C 106 320, 335 320, 335 250`，穿过节点 `n3`（`update 30秒`，`rect: x=273.5, y=284, w=123, h=44`）左上角：201 点采样中有 **27 个点**落入 `n3` 矩形内（`audit-extra.mjs` 101 点去端点采样命中 **12 个点**），自左边界 `(273.58, 293.86)` 进入、自上边界 `(308.94, 284.07)` 穿出；`n3` 的 `<text>` 包围盒为 `x=295.48, y=297.5, w=80.03, h=17`，故未触及文字（`nRipHitsTextCount=0`）。目视 `n-rip.png` 时，虚线视觉上直接“进入 `update 30秒` 左侧再从顶部穿出指向 `RIPv1`”，极易被考前学生误读为 `RIP 是一种基于跳数 → update 30秒 → RIPv1`。
  2. **确认系 round 2 新增回归**：按 round 1 直接三次贝塞尔公式独立计算，`n-rip` 的 `n1→n6`（`(188,145)→(287,228)`）与 `n1→n3`（`(188,145)→(273.5,306)`）对 `n2`（菱形多边形及外接框）、`n3`、`n6` 交点均为 **`0`**。
  3. **同类误触发波及 `n-subnet-mask.svg`**：全量扫描 50 份金标中触发 `skip-edge` 绕行的 5 条边里，除 `n-dns` 的 `n2→n5`、`n3→n5` 确属 `MID_COL` 外，其余 3 条均属 **`SAME_COL` 误判**：`n-rip` 的 `n1→n3`、`n1→n6`（被同列更宽菱形 `n2` 误判），以及 `n-subnet-mask` 的 `n4→n6`（被同列更宽 `note` 节点 `n5` 误判，当前下方无节点未造成遮挡）。
- **定位**：
  - `packages/media/src/diagram/svg.ts:249-256`：`blocking` 检测条件 `box.x + box.w > sx + 2 && box.x < ex - 2 && byTop < bandBottom && byBottom > bandTop` 未排除与起点或终点**同列**（`tcx` 相近）但宽度更大的兄弟节点。在 `elkjs` `layered` 居中对齐列中，同列更宽的 `diamond`/`note` 左边自然小于同列较窄 `rect` 的 `ex`（如 `n2.x=256 < n6.x=287`），导致误触发绕行。
  - `packages/media/src/diagram/svg.ts:264-270`：一旦触发绕行，`maxBlockBottom` 只取 `bsy`、`bey` 与 `blocking` 列表的最大底边（未包含与 `[min(bsx, bex), max(bsx, bex)]` 水平重叠的其他下方节点如 `n3`）；当 `n1→n6` 分到 `lane=1` 时，`drop = max(167, 250, 172) + 36 + 34 = 320`，恰好落入 `n3`（`y=284..328`）内部。
- **影响范围**：任意 `elkjs` 同列存在宽度差异的节点且存在跨行前向边（如 `n-rip`、`n-subnet-mask`），以及任一触发 `lane >= 1` 绕行且下方存在未入选 `blocking` 的兄弟节点图表。
- **严重级别**：**P2**（不丢文字、不挡文字，但在真实金标 `n-rip.svg` 上造成 round 2 新增的误导性连线穿过节点框）。

### 其他非阻断观察（P3）

1. **`svg.ts` 中 `minTopY` 计算后未使用**：`packages/media/src/diagram/svg.ts:207, 224, 297, 307` 计算并返回 `minTopY`，但 `renderDiagramSvg`（第 379-384 行）仅消费了 `maxEdgeBottomY`。当前合成 5 平行边测试 `topClipCheck.overlaps=[]`，但若出现更多平行向上避让标签可能逼近 `caption` 区域。
2. **`svg.test.ts` 新增回归测试覆盖盲区**：`packages/media/src/diagram/svg.test.ts:139-148` 的正则仅解析 `<rect>` 与 `<ellipse>`（未覆盖 `<polygon>` 菱形与 `<path>` 便签），且未断言边曲线不穿过非端点节点矩形框，故未能拦截 `n-rip.svg` 回归。
3. **辅助产物时间戳与 `gold-report.json` 字节数陈旧**：`.tmp/workflow/agent09/gold-report.json` 与 `svgs/_degraded_sample.svg` 仍保留 round 1 导出版本（20:46/20:47），故 `gold-report.json` 的 `svgBytes` 与 round 2 重导出的 50 份 `svgs/n-*.svg` 存在差异（如 `n-dns: 5425→5594`、`n-rip: 4853→4804`、`n-subnet-mask: 4941→4912`），不影响 AC1/AC2 LLM 统计但建议重导出时保持文档说明。
4. **保留 round 1 非阻断 P3**：`n-link-state.svg` 含 2 条非 7 类例外词边标签（「随后」「拥有完整拓扑图后」），均通过 `MEDIA-04` C4。

## 四、复现步骤

```powershell
# 环境：Node 22 / pnpm 11 / Windows PowerShell 5.1 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. 复现全量 AC5 核验、重导出一致性检查与 53 份 SVG 的 Playwright DOM/曲线审计及截图
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-r2.mjs"

# 2. 复现 n-rip.svg 曲线穿透 n3 矩形与文字零相交精确数值
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-extra.mjs"

# 3. 直接用浏览器打开以下文件即可肉眼观察 n1->n6 虚线穿过 update 30秒 左上角：
#    H:\ExamGraph\.tmp\workflow\agent09\svgs\n-rip.svg
#    本轮截图：
#    C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\svg-shots\n-rip.png

# 4. 复现本轮全量验证、schema 一致性与集成测试
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/api test -- agent09.integration.test.ts
```

- **复现稳定性**：每次必现（确定性坐标 + 确定性 SVG 输出）。
- **最小复现数据**：`.tmp/workflow/agent09/diagrams.json` 中 `nodeId === "n-rip"`（7 节点 6 边，无需调用 LLM）。

## 五、解决方案

**修复方案 A（推荐）**
- 改动文件：`packages/media/src/diagram/svg.ts`、`packages/media/src/diagram/svg.test.ts`（修复后从 `diagrams.json` 重新导出 `.tmp/workflow/agent09/svgs/n-*.svg`）。
- 改动内容：
  1. 在 `renderEdge`（`packages/media/src/diagram/svg.ts:249-256`）判定前向边是否被阻挡时，排除与起点或终点同列的兄弟节点（并优先依据直连曲线是否真正相交判定）：
     ```ts
     const sameCol = (b: LayoutBox, cx: number): boolean =>
       Math.abs(b.x + b.w / 2 - cx) <= 2;
     for (const [id, box] of Object.entries(boxes)) {
       if (id === edge.from || id === edge.to) continue;
       if (sameCol(box, fcx) || sameCol(box, tcx)) continue;
       const byTop = box.y + offsetY;
       const byBottom = byTop + box.h;
       if (box.x + box.w > sx + 2 && box.x < ex - 2 && byTop < bandBottom && byBottom > bandTop) {
         blocking.push(box);
       }
     }
     ```
  2. 在 `blocking.length > 0` 计算绕行深度 `drop` 时（第 264-270 行），`maxBlockBottom` 不仅取 `blocking`，而应取水平范围 `[min(bsx, bex), max(bsx, bex)]` 内**所有非端点节点**的最大底边（避免 `lane >= 1` 的绕行曲线下沉撞入未列入 `blocking` 的同列下方节点，例如未来存在真正跨层跳过节点时下方也有其他节点）。
  3. 在 `packages/media/src/diagram/svg.test.ts` 补一条 `n-rip` 同构回归测试（含同列更宽菱形 `n2` + 窄矩形 `n6` + 下方 `n3`），同时扩展节点包围盒解析支持 `<polygon>`/`<path>`，并采样三次贝塞尔曲线断言所有非自环边在 `(0.05, 0.95)` 内不穿过任何非端点节点框。
  4. （顺手可选）在 `renderDiagramSvg` 消费 `minTopY`（当 `minTopY < headerHeight` 时整体下移 `topGraphOffset` 或抬高顶部留白），避免极多平行向上避让边标签贴近 `caption`。
- **回归风险**：修改仅影响 SVG 曲线绕行判定与测试，不改 `layout.ts`、`s11-diagram.ts`、`routes/diagrams.ts` 或 schema；重导出后需对全部 50 份金标 SVG（重点含 `n-dns`、`n-rip`、`n-subnet-mask`）复核零回归。
- **预计工作量**：0.5–1 小时。
- **验收复跑清单**：`AGENT-09` AC4（全量 50 金标 SVG + 合成图 Playwright 扫描及 `n-dns.png`/`n-rip.png`/`n-subnet-mask.png` 目视），并复跑同基线 `EXAMGRAPH_PG_TEST=1 pnpm verify`。AC1/AC2/AC3/AC5 如仅重渲染既有 `diagrams.json` 且不改动 `s11-diagram.ts`/`diagrams.ts`，可按同规则快速复核一致性。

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
console.log('=== AC1 ===');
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
  reportFirstPassRate: gr.firstPassRate,
  usage: gr.usage
}, null, 2));
"
```

**真实输出**

```text
=== AC1 ===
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
  "reportFirstPassRate": 0.9,
  "usage": {
    "course": 219071,
    "job": 219071,
    "step": 0,
    "warning": false,
    "blocked": false
  }
}
```

**备注**：核对了既有真实 LLM 实跑产物 `.tmp/workflow/agent09/gold-report.json`（`qwen3.8-flash`），本轮未重新消耗线上 API。

**判定**：`PASS`（`45/50 = 90% ≥ 70%`）

### AC2

**执行命令**

```powershell
node -e "
const fs = require('fs');
const gr = JSON.parse(fs.readFileSync('.tmp/workflow/agent09/gold-report.json','utf8'));
const ds = JSON.parse(fs.readFileSync('.tmp/workflow/agent09/diagrams.json','utf8'));
const degradedSpecs = ds.filter(d => d.spec.status === 'degraded');
const degradedDetails = gr.details.filter(d => d.degraded === true || d.status === 'degraded');
console.log('=== AC2 ===');
console.log(JSON.stringify({
  totalSpecs: ds.length,
  degradedSpecsCount: degradedSpecs.length,
  degradedDetailsCount: degradedDetails.length,
  degradedRatePct: Number((degradedSpecs.length / ds.length * 100).toFixed(2)),
  thresholdPct: 15,
  pass: degradedSpecs.length / ds.length <= 0.15,
  verifiedSpecsCount: ds.filter(d => d.spec.status === 'verified').length,
  reportDegradedCount: gr.degradedCount,
  reportDegradedRate: gr.degradedRate
}, null, 2));
"
```

**真实输出**

```text
=== AC2 ===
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

**判定**：`PASS`（`0/50 = 0% ≤ 15%`）

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test -- agent09.integration.test.ts; "API_INT_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
$ vitest run "agent09.integration.test.ts"

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/agent09.integration.test.ts (4 tests) 2149ms
   ✓ AGENT-09 diagram API & batch integration (4)
     ✓ GET 202/200/SVG、跨账号 404 与 AC3 普通并发复用 + L2 变体上限 3 张 1312ms
     ✓ enqueueDiagramBatch 按 diagramQueue 预生成 top-12 并满足 I9（0 遗漏） 570ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  21:00:46
   Duration  3.32s (tests 67%, import 27%, transform 6%)

API_INT_EXIT=0
```

**补充源码核验**：已逐行阅读 `apps/api/src/agent09.integration.test.ts` 与 `apps/api/src/routes/diagrams.ts`，确认使用真实 `pg_advisory_xact_lock` + Postgres + Fastify，覆盖 4 并发普通请求只建 1 job/1 生成/1 行、同哈希重复请求 `reused: true`、讲义哈希变更重生成 `seq=0`、L2 `{ variant: true }` 生成 `seq=1/2` 且第 4 张 422（总数 3）、禁用 L2 返回 422、月度配额耗尽 422 `TOKEN_BUDGET_EXCEEDED`。

**判定**：`PASS`

### AC4

**执行命令**

```powershell
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-r2.mjs" 2>&1 | Out-File -FilePath "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-r2-output.json" -Encoding utf8; "AUDIT_EXIT=$LASTEXITCODE"; Get-Content "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-r2-output.json" -Encoding utf8
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-extra.mjs"
node -e "/* check all gold edges triggering skip-edge detour */"
node -e "/* verify round-1 straight cubic vs round-2 n-rip path geometry */"
```

**真实输出（`audit-r2.mjs` 节选 `reExportConsistency`、`synthD9SelfLoop`、`playwrightAudit`）**

```text
AUDIT_EXIT=0
  "reExportConsistency": {
    "reRenderMismatchesCount": 0,
    "reRenderMismatches": [],
    "reportSvgByteDiffsCount": 50,
    "degradedMatchesDisk": false
  },
  "synthD9SelfLoop": {
    "anchor": {
      "hits": 0,
      "total": 0,
      "rate": 1
    },
    "svgHasNotApplicable": true,
    "svgHasZeroZero": false
  },
  "playwrightAudit": {
    "totalAudited": 53,
    "filesWithIssues": 2,
    "auditFindings": [
      {
        "file": "n-rip.svg",
        "issues": [
          {
            "kind": "PATH_CROSSES_NODE",
            "nodeId": "n3",
            "nodeText": "update 30秒",
            "pt": {
              "x": 275.6,
              "y": 293.6
            },
            "nodeBox": {
              "x": 273.5,
              "y": 284,
              "w": 123,
              "h": 44
            },
            "d": "M 106 167 C 106 320, 335 320, 335 250"
          }
        ]
      },
      {
        "file": "_degraded_sample.svg",
        "issues": [
          {
            "kind": "MISSING_TEXT",
            "expected": "Link-state routing"
          },
          ...
        ]
      }
    ],
    "filesWithP3Notes": 0,
    "p3Notes": [],
    "shotsDir": "C:\\Users\\lx8nb\\.gemini\\antigravity\\brain\\da840813-30f9-46ab-8dde-2c13c07fd302\\scratch\\svg-shots",
    "shots": [
      "n-link-state.png",
      "n-dns.png",
      "n-rip.png",
      "n-ecmp.png",
      "n-redistribution.png",
      "n-dhcp-relay.png",
      "_degraded_sample.png",
      "_synth_d9_selfloop_zero.png",
      "_synth_adversarial.png"
    ]
  }
```

> 说明：`_degraded_sample.svg` 的 `MISSING_TEXT` 系本轮审计脚本将其与 `n-link-state` 新生成降级对象比对所致（磁盘文件是 round 1 构造的「链路状态协议降级示例」）；直接目视 `_degraded_sample.png` 与读取原文确认全部两列文本、原因与页脚完整无丢失。

**真实输出（`audit-extra.mjs`）**

```text
{
  "nRipMeasure": {
    "rect": {
      "x": 273.5,
      "y": 284,
      "w": 123,
      "h": 44
    },
    "text": {
      "x": 295.484375,
      "y": 297.5,
      "w": 80.0283203125,
      "h": 17
    },
    "pathD": "M 106 167 C 106 320, 335 320, 335 250"
  },
  "nRipHitsTextCount": 0,
  "nRipHitsRectCount": 27,
  "topClipCheck": {
    "directTexts": [
      { "text": "顶部避让边界测试", "y": 10, "bottom": 32 },
      { "text": "检测 resolveLabelRect 向上避让是否会侵入 caption 区域。", "y": 33, "bottom": 49 },
      { "text": "AI 生成图表 · 锚定不适用（全部标签均为连接词）", "y": 222, "bottom": 237 }
    ],
    "labels": [
      { "text": "超时", "y": 113, "bottom": 133 },
      { "text": "失败", "y": 89, "bottom": 109 },
      { "text": "是", "y": 137, "bottom": 157 },
      { "text": "否", "y": 65, "bottom": 85 },
      { "text": "结束", "y": 113, "bottom": 133 }
    ],
    "overlaps": []
  },
  "goldCount": 50,
  "maxDiamondInfo": {
    "file": "n-admin-distance.svg",
    "id": "n3",
    "text": "第二步在掩码长度相同时",
    "norm": 1.01
  },
  "maxEllipseInfo": {
    "file": "n-mpls.svg",
    "id": "n1",
    "text": "实现快速转发",
    "norm": 0.81
  },
  "edgeLabelOverlapsTight": [],
  "allPathHitsAnyRect": [
    {
      "file": "n-rip.svg",
      "pathIdx": 4,
      "nodeId": "n3",
      "nodeText": "update 30秒",
      "hitCount": 12
    }
  ]
}
```

**真实输出（全量绕行触发点与 round 1 对照）**

```text
n-subnet-mask n4->n6  n5(SAME_COL)
n-dns n2->n5 成功 n3(MID_COL), n4(MID_COL)
n-dns n3->n5 成功 n4(MID_COL)
n-rip n1->n3  n2(SAME_COL)
n-rip n1->n6  n2(SAME_COL)

# round 1 straight cubic for n-rip n1->n6 and n1->n3:
{ hitN2Polygon: 0, hitN2Bbox: 0, hitN3Rect: 0 }
{ pts13HitN2Polygon: 0, pts13HitN6Rect: 0 }

# n-rip n1->n6 round 2 curve inside n3 (200 steps):
insideCount: 27 first: { t: 0.66, x: 273.58403200000004, y: 293.86176800000004 } last: { t: 0.79, x: 308.944838, y: 284.070337 } maxYInside: 293.86176800000004
```

**目视截图核验**（均通过 `read_file` 直接读取 PNG 核查）：
- `n-dns.png`：通过，`DNS` 完整无遮挡，两条「成功」绕行不互撞，`name` / `resolution` 不拆词。
- `n-rip.png`：**检出缺陷**，虚线 `n1→n6` 自 `update 30秒` 左侧进入、从顶部穿出指向 `RIPv1`，视觉拓扑误导。
- `n-dhcp-relay.png` / `n-ecmp.png` / `n-admin-distance.png` / `n-redistribution.png` / `n-link-state.png` / `n-subnet-mask.png` / `_degraded_sample.png` / `_synth_d9_selfloop_zero.png` / `_synth_adversarial.png`：文字均完整可读、无丢字或标签遮挡（`n-subnet-mask.png` 虽被 `SAME_COL` 误触发绕行，因下方无其他节点暂未穿框）。

**判定**：`FAIL`

### AC5

**执行命令**

```powershell
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\da840813-30f9-46ab-8dde-2c13c07fd302\scratch\audit-r2.mjs"
```

**真实输出（`ac5Summary` 节选）**

```text
  "ac5Summary": {
    "graphNodeCount": 50,
    "diagramCount": 50,
    "missingFromDiagrams": [],
    "missingFromReport": [],
    "schemaOk": 50,
    "valOk": 50,
    "evOk": 50,
    "layoutOk": 50,
    "svgOk": 50,
    "nodeOverlapCount": 0,
    "kindDist": {
      "flow": 40,
      "tree": 2,
      "state": 2,
      "compare": 6
    },
    "nonExceptionEdgeLabels": [
      {
        "nodeId": "n-link-state",
        "from": "n1",
        "to": "n2",
        "label": "随后"
      },
      {
        "nodeId": "n-link-state",
        "from": "n2",
        "to": "n3",
        "label": "拥有完整拓扑图后"
      }
    ],
    "ac5IssuesCount": 0,
    "ac5Issues": []
  },
```

**判定**：`PASS`（50/50 节点全部满足 Zod、`validateDiagramSpec` C1–C4、真实 PPTX 块存在性、有限正尺寸无节点重叠与合法独立 SVG，I9 违例数 `0`）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | 完整日志：`.tmp/workflow/qa-agent09-r2-verify.log`。各阶段原文汇总：`eslint .` 0 错；`tsc --noEmit -p tsconfig.json && pnpm -r typecheck` 9 工作区 0 错；`@examgraph/schema` `Test Files 2 passed (2) / Tests 85 passed (85)`；`@examgraph/media` `Test Files 8 passed (8) / Tests 65 passed (65)`；`@examgraph/db` `Test Files 1 passed \| 1 skipped (2) / Tests 38 passed \| 6 skipped (44)`；`@examgraph/docparse` `Test Files 17 passed (17) / Tests 192 passed (192)`；`@examgraph/engine` `Test Files 14 passed (14) / Tests 207 passed (207)`；`@examgraph/agent` `Test Files 17 passed (17) / Tests 145 passed (145)`；`@examgraph/web` `Test Files 31 passed (31) / Tests 192 passed (192)`；`@examgraph/eval` `Test Files 6 passed (6) / Tests 32 passed (32)`；`@examgraph/api` `Test Files 25 passed (25) / Tests 132 passed (132)`；根测试 `Test Files 14 passed (14) / Tests 115 passed (115)`；`check:boundaries` `合计：88 个文件，0 处违规（允许范围：0）`；`check:strict` `PASS 根 tsconfig 无错误`；`check:strict --negative` 4 探针（`TS7006`/`TS18047`/`TS2532`/`TS2375`）全 `PASS`。 |
| `pnpm schema:check` | **PASS**（`SCHEMA_EXIT=0`） | `全部 32 个 schema 一致`。 |
| 专项单测复跑 | **PASS** | `@examgraph/media` `layout.test.ts` + `svg.test.ts`：`Test Files 2 passed (2) / Tests 10 passed (10)`（`MEDIA_EXIT=0`）；`@examgraph/agent` `s11-diagram.test.ts`：`Test Files 1 passed (1) / Tests 11 passed (11)`（`AGENT_EXIT=0`）。 |
| D9 六条规则一致性 | **PASS** | 核查 `packages/media/src/diagram/validate.ts`、`packages/agent/src/stages/s11-diagram.ts`、`apps/api/src/routes/diagrams.ts` 及 `packages/media/src/diagram/svg.ts`：① `state` 放行环且自环正常锚点渲染；② `sequence` `timeOrder` 缺记 `unresolved`、不全记 `violation`；③ `compare` 仅验 `group` 与 `edges=[]` 并豁免孤立点；④ 全例外 `total=0` 返 `hits=0,total=0,rate=1` 且 SVG 与合成图 `_synth_d9_selfloop_zero.png` 均显「锚定不适用」；⑤ `selectPriorityDiagramNodes` 有 `plan` 时严格只取 `plan.design.diagramQueue`；⑥ `degraded` 复用 `compare`（`步骤`/`原文依据`、`edges=[]`、`status='degraded'`、`step-01`/`ev-01`、真实 `evidence`）。 |
| 产物路径与依赖复用 | **PASS** | `packages/agent/src/stages/s11-diagram.ts`、`packages/media/src/diagram/{layout,svg}.ts`、`apps/api/src/routes/diagrams.ts`、`apps/api/src/server.ts` 导出齐全；`docs/upstream-reuse.md` 与 `packages/media/package.json` 复用已有 `elkjs@0.12.2`。 |
| 密钥扫描 | **PASS** | 正则扫描全部 17 个代码/提示词/测试变更文件（排除 `qa_reports/AGENT-09-round1.md`）：`SECRET_HITS=0`。 |
| ADR-3 包边界 | **PASS** | `pnpm check:boundaries` 扫描 `schema`(13)/`engine`(32)/`docparse`(43) 共 88 个源文件，0 违规。 |
| 验收方零改动基线 | **PASS** | 验收前后 18 个候选文件 `COMBINED_SHA256=405539573294cdff8f7ad61d595a13dcb124c36f4a05f900f529cafc1d2bac8e` 与 `git status -sb` 核验一致，仅新增本报告 `qa_reports/AGENT-09-round2.md`（将在写入后于终端二次核对确认）。 |

## 八、规格疑问（可选）

> 沿用 round 1 所列 5 条非阻断规格疑问（本轮均未修改）：

1. **「预取 2 个」与 `lecture === null` 边界**：`examgraph.md §5.10` 与 `feature_list.json` task 1 写「按学习顺序惰性生成 + 预取 2 个」，当前 `GET` 未自动预取 `diagramQueue` 后 2 项（需确认是否归入 `WEB-13` 客户端触发）；`enqueueDiagramBatch` 遇 `lecture === null` 时仅 emit `asset_failed(degraded=false)`，未落库 `degraded` 行。
2. **金标无 `sequence` 样本**：`tcpip-routing-2026` 50 节点中 `sequence=0`，D9-2 `timeOrder` 仅经单测覆盖，未经真实金标 LLM 输出实测。
3. **Token 估算与账本写入**：金标 `gold-report.json` 记录 `usage.job = 219071`（均值约 `4,381 token/图`，高于 `§5.10` 估算 `2,500 token/图`）；`routes/diagrams.ts` 仅做月配额预检，完成后未写回 `api.monthly_usage`（待全管线 S12 结算接入）。
4. **`bundleSha256` 约定差异**：本机按固定顺序换行拼接 18 文件 SHA-256 得 `405539573294cdff8f7ad61d595a13dcb124c36f4a05f900f529cafc1d2bac8e`，仅供本轮验收前后零改动比对。
5. **`p-fallback` 兜底块 ID**：`s11-diagram.ts:213` 在 `node.evidence`、`lecture.outline[].evidence` 与 `source.blocks` 全空时会回填 `'p-fallback'`；正常数据与金标（0 次命中）不触发。

## 九、结论摘要

`AGENT-09` round 2 总判定为 **`FAIL`**：AC1（`45/50=90%`）、AC2（`0/50=0%`）、AC3（真实 Postgres 并发复用与 L2 变体 ≤3）、AC5（50/50 全量 Schema/C1–C4/真实 PPTX/I9 0 违例）与全部批次门禁均通过，round 1 的 `n-dns.svg` 文字遮挡与 4 项 P3 也已修复；但独立曲线与目视审计检出 **round 2 新增 P2 回归**：`svg.ts` 的 `blocking` 检测未排除同列更宽兄弟节点，且 `maxBlockBottom` 未涵盖同区间下方节点，导致 `n-rip.svg` 的 `n1→n6` 虚线从 `n3`（`update 30秒`）左上角穿过（27/201 点入框、0 点触文字），伪造错误拓扑。请按 §五 最小修复、补充含同列菱形与曲线穿框断言的回归单测、重导出金标 SVG 后开 **round 3** 复验。
