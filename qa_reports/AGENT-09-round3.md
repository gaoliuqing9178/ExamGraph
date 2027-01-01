# 验收报告 · AGENT-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-09 |
| feature_title | S11 图表生成：按 diagramQueue 惰性生成、校验失败回填重写一次、elkjs 布局回写、SVG 导出、失败降级为分步列表 |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 21:33 |
| 代码基线 | `HEAD=bbe0c23d67151d1700e6b89e0dccefa26990360c` + 19 个待提交变更文件（含只读归档 `qa_reports/AGENT-09-round1.md`、`qa_reports/AGENT-09-round2.md`；本机按固定路径顺序换行拼接 SHA-256 计算 `COMBINED_SHA256=047a1bff1ad9c00c4806a6e3788fa05b794086ccfe7cf7ea52c21418d4f435f1`，验收前后完全一致；忽略原有 4 个无关未跟踪文件） |
| 验收方 | `QA-AGENT09-R3`（全新上下文独立子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 主金标 50 节点一次通过 `45/50`（`90%` ≥ `70%`），另有 5 节点经一次定向重写通过（见 §六 AC1） |
| AC2 | **PASS** | 主金标 50 节点降级 `0/50`（`0%` ≤ `15%`），`verified=50`（见 §六 AC2） |
| AC3 | **PASS** | 真实 Fastify + Postgres 集成测试 `4/4` 通过：并发 4 次普通请求仅建 1 job / 1 次生成 / 1 行，重复普通请求 `reused: true` 零新 job，L2 变体依次使用 `seq=1/2` 且第 4 张返回 `422`（总数 `3`），禁用 L2 返回 `422`（见 §六 AC3） |
| AC4 | **PASS** | 独立 Playwright Chromium 扫描全部 50 份真实金标 SVG + `_degraded_sample.svg` + 合成 D9 菱形自环/`total=0` 图（52 份）：XML 错误 `0`、文字缺失 `0`、`viewBox` 裁切 `0`、节点间重叠 `0`、边标签撞节点/互撞/溢出 `0`、边标签撞页眉页脚 `0`、201 点曲线穿非端点节点框 `0`；`diagrams.json` 全量重渲染与磁盘 `.svg`、`gold-report.json` `svgBytes` 均 `0` 差异；前两轮 `n-dns.svg`、`n-rip.svg`、`n-subnet-mask.svg` 问题全部根治且目视清晰（另登记合成极端拓扑的 P2/P3 启发式路由限制，见 §三、§六 AC4） |
| AC5 | **PASS** | 独立脚本核验主金标 50/50 节点均落盘于 `diagrams.json` 与 `svgs/`，`schemaOk=50`、`valOk=50`、`evOk=50`（对真实解析 PPTX）、`layoutOk=50`、`svgOk=50`、节点间重叠 `0`、`reRenderMismatchesCount=0`、`reportByteDiffsCount=0`、I9 违例 `0`（见 §六 AC5） |

> 批次附加检查（`EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` 退出码 `0`、`pnpm schema:check` 32/32 一致、D9 六条规则一致性、公开契约与 `elkjs@0.12.2` 复用、密钥扫描 0 命中、ADR-3 包边界 88 文件 0 违规、验收前后 19 个候选文件零改动）全部通过；AC1–AC5 全为 `PASS`，总判定为 **`PASS`**。

## 三、通过 / 失败原因

全部 AC 达成；前两轮全部阻断缺陷与要求核查的回归项均已验证根治：

### 1. round 1 / round 2 缺陷闭环复验

1. **round 1 P1 · `n-dns.svg` 跨层边标签遮挡 `DNS` 与互撞（已根治）**：目视 `n-dns.png` 确认 `DNS` 完整清晰，两条前向跨层边 `n2→n5`、`n3→n5`（「成功」）确属 `MID_COL` 绕行并在下方双通道分开，无重叠、无遮挡、`name` / `resolution` 按词换行。
2. **round 2 P2 · `n-rip.svg` 虚线 `n1→n6` 误触发绕行穿透 `n3` 矩形框（已根治）**：`packages/media/src/diagram/svg.ts:250-262` 新增 `sameCol = (b, cx) => Math.abs(b.x + b.w / 2 - cx) <= 2` 排除同列更宽兄弟节点后，`detourClassification` 显示 `n-rip` 的 `n1→n3` 与 `n1→n6` 均不再触发绕行（`r3Hits: []`）；目视 `n-rip.png` 确认三条边均直接平滑连接至 `最大支持15跳`、`RIPv1`（虚线）、`update 30秒`，201 点曲线穿框数 `0`。
3. **round 2 同类误触发 · `n-subnet-mask.svg` `n4→n6`（已根治）**：`detourClassification` 显示 `n4→n6` 已排除同列 `note` 节点 `n5`（`r3Hits: []`）；目视 `n-subnet-mask.png` 清晰直连。
4. **round 2 `maxBottomInHorizontalSpan` 与死代码 `minTopY`（已修复）**：`svg.ts:190-207` 新增 `maxBottomInHorizontalSpan` 并由前向绕行（line 264-279）与反向回边（line 286-303）共用，覆盖 `[min(leftX, rightX) - 10, max(leftX, rightX) + 10]` 内全部非端点节点；round 2 指出的未使用 `minTopY` 死代码已在 `svg.ts` 中彻底移除。
5. **round 2 `svg.test.ts` 覆盖盲区与产物一致性（已修复）**：`packages/media/src/diagram/svg.test.ts:183-288` 已补充 `n-rip` 同构回归用例，支持 `<rect>`/`<ellipse>`/`<polygon>`/`<path>` 四形状解析并采样三次贝塞尔曲线验证不穿框、不误绕行；`.tmp/workflow/agent09/gold-report.json` 的 `svgBytes` 与 50 份磁盘 `svgs/n-*.svg` 字节数及 `diagrams.json` 重渲染（含沿用已存 `layout` 和清空后重跑 `layoutDiagramSpec`）均 **`0` 差异**。
6. **D9 菱形自环与 `total=0` 及降级样本（已验证）**：目视 `_synth_d9_selfloop_zero.png` 确认菱形自环弧锚点落在斜边、页脚显示「AI 生成图表 · 锚定不适用（全部标签均为连接词）」、无 `0/0`；`_degraded_sample.png` 确认两列「步骤 / 原文依据」与降级页脚完整清晰；`buildDegradedDiagram` 对真实 `n-link-state` 实测 `kind='compare'`, `status='degraded'`, `edgesLen=0`, `hasFallbackBlock=false`, `hasReasonInCaption=true`, `svgValid=true`。

### 2. 非阻断观察（合成极端压力测试检出的 P2/P3 启发式路由限制与既有保留项）

以下 4 项几何限制均在**人工构造的极端合成图**上复现，**主金标 50 份真实 SVG 命中 `0/50`**，均不丢文字、不产生 XML 错误、`viewBox` 裁切或标签重叠，不阻断 `AGENT-09` AC4，建议登记供后续优化（详见 §五、§八）：

1. **P2 · 极端跨层绕行时目标正下方兄弟节点被曲线穿过（`real_elk_c5`）**：经真实 `elkjs` 布局的合成 5 节点图（`n1→n2→n4`、`n1→n3(长菱形)→n5`、跨层边 `n1→n4`），因 `n5`（`终下`）位于目标 `n4`（`终上`）正下方且前向绕行固定从 `(bex, bey)` 底部垂直接入，曲线穿过 `n5`（8/201 点入矩形，0 点触文字；且有 23/201 点擦过 `n3` 菱形外接矩形角但目视位于菱形斜边下方）。详见 `real_elk_c5.png`。定位：`packages/media/src/diagram/svg.ts:264-279`。
2. **P3 · `resolveLabelRect` 向上避让未钳制 `headerHeight`（`_synth_top_labels`）**：当同一节点对 `(a, b)` 存在 **7 条平行带标签边**时（主金标 50 张图中最大平行边数为 **`1`**），`offsets = [0, -24, 24, -48, 48, -72, ...]`（`svg.ts:174`）使第 6/7 枚药丸上移侵入 `caption` 文本「resolveLabelRect」。详见 `_synth_top_labels.png`。
3. **P3 · `sameCol` 中心对齐假设与 `elkjs` 多连通分量左对齐差异**：`svg.ts:253` 用 `Math.abs(b.x + b.w / 2 - cx) <= 2` 判定同列；经检查主金标 `n-ipv6-routing.svg`，`elkjs` 将同列节点 `n6`（`x:256, w:96`）与 `n7`（`x:256, w:116`）**左对齐**而非居中对齐（`n4/n6` 横向重叠处中心差达 `50.5px`），`_synth_samecol_drift_3px.png` 亦复现偏移 3px 时仍会触发绕行并穿过 `n3`（28/201 点、11 点触文字）。主金标 `n-ipv6-routing` 无跨列跳跃边故 `0` 问题（见 `n-ipv6-routing.png`）。
4. **P3 · 极端三次贝塞尔控制点高度与起点正下方兄弟节点（硬编码坐标合成图）**：`_synth_tall_blocker.png`（硬编码 `n2.h=240`，超出现实 `estimateNodeBox` 最大 `rect` 高 `84` / `diamond` 高 `121`）显示当 `maxSpanBottom >> max(bsy, bey)` 时，三次贝塞尔峰值 `0.25*bsy + 0.75*drop` 仍会高于 `maxSpanBottom` 而擦入高节点下部（43/201 点）；`_synth_samecol_below.png`（硬编码 `n4` 在 `n1` 正下方；同一拓扑交真实 `elkjs` 布局时 `byHit={}`）显示向下出边会穿过起点正下方节点（13/201 点）。
5. **P3 · 沿用 round 1/2 保留观察**：`n-link-state.svg` 仍含 2 条非 7 类例外词边标签（「随后」「拥有完整拓扑图后」），均通过 `MEDIA-04` C4；`n-admin-distance.svg` 菱形节点 `n3` 为全量 50 图最高 `normDist=1.01`（`n-admin-distance.png` 目视清晰无贴边裁切）。

## 四、复现步骤

```powershell
# 环境：Node 22.20.0 / pnpm 11 / Windows PowerShell 5.1 / Postgres 16 (localhost:15432)
Set-Location H:\ExamGraph

# 1. AC1 / AC2 独立统计复核
node -e "const fs=require('fs'),gr=JSON.parse(fs.readFileSync('.tmp/workflow/agent09/gold-report.json','utf8')),fp=gr.details.filter(d=>d.firstPass&&d.llmCalls===1);console.log({total:gr.details.length,firstPass:fp.length,rate:fp.length/gr.details.length})"
node -e "const fs=require('fs'),ds=JSON.parse(fs.readFileSync('.tmp/workflow/agent09/diagrams.json','utf8')),deg=ds.filter(d=>d.spec.status==='degraded');console.log({total:ds.length,degraded:deg.length,rate:deg.length/ds.length})"

# 2. AC3 真实 Postgres + Fastify 集成测试
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- agent09.integration.test.ts

# 3. AC4 / AC5 全量 Playwright Chromium SVG 扫描（50 金标 + _degraded_sample + 5 合成图）与重渲染一致性
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\audit-r3.mjs"

# 4. 真实 elkjs 极端拓扑压力测试、n-ipv6-routing 列对齐与 D9-6 降级核验
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\stress-r3.mjs"

# 5. 额外截图（real_elk_c5 / n-admin-distance / n-ipv6-routing）
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\shots-extra-r3.mjs"

# 6. 全量门禁、Schema 一致性与专项单测
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/media test -- src/diagram/layout.test.ts src/diagram/svg.test.ts
pnpm --filter @examgraph/agent test -- src/stages/s11-diagram.test.ts
```

- **复现稳定性**：每次必现（确定性坐标、确定性 SVG 输出、确定性集成测试）。
- **最小复现数据**：`.tmp/workflow/agent09/diagrams.json`（50 节点）、`.tmp/workflow/agent09/svgs/*.svg`（51 份独立 SVG）及上述 3 个 scratch 审计脚本（位于 `C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\`）。

## 五、解决方案

本轮 `AGENT-09` 已通过全部 AC，**无需阻断修复即可归档**。针对 §三 第 2 节登记的合成极端拓扑 P2/P3 启发式限制，建议在后续独立打磨任务中按方案 A 处理：

**后续优化方案 A（非阻断，推荐）**
- 改动文件：`packages/media/src/diagram/layout.ts`、`packages/media/src/diagram/svg.ts`、`packages/media/src/diagram/svg.test.ts`。
- 改动内容：
  1. 改用 `elkjs` 原生输出的 `edge.sections`（`startPoint` / `bendPoints` / `endPoint`）绘制正交折线/圆角折线路径（彻底消除 `sameCol` 中心对齐假设、跳过层垂直接入穿目标下方节点、起点下方穿节点及三次贝塞尔峰值低于 `maxSpanBottom` 四类启发式问题）。
  2. 若短期保留三次贝塞尔实现，最小补丁为：① `resolveLabelRect` 跳过 `candidate.y < headerHeight` 的候选位置（防止 ≥6 平行边侵入 `caption`）；② 前向绕行 `drop` 按 `Math.max(maxSpanBottom + 36, (4 * (maxSpanBottom + 16) - Math.max(bsy, bey)) / 3)` 计算以保证 `t=0.5` 曲线峰值位于阻挡底边以下；③ `sameCol` 兼容左对齐判断（`Math.abs(b.x - fromBox.x) <= 2` 或直接改查 `elkjs` layer 索引）。
  3. 在 `svg.test.ts` 中增补 `real_elk_c5`（跳过菱形且目标正下方存在兄弟节点）与 7 平行边防撞 `caption` 用例。
- 回归风险：改用 `elkjs` `sections` 会变更全部现有导出 SVG 的曲线坐标，需在变更后同步重导出金标 SVG 并核对 `n-dns`、`n-rip`、`n-subnet-mask`、`n-link-state`；若改公开字段（如向 `DiagramLayout` 加 `edges`），须先按 `AGENTS.md §6` 报审（仅服务端内部使用不改 schema）。
- 预计工作量：2–4 小时。
- 建议复跑清单：变更后复跑 `AGENT-09` AC4（全量 Playwright 扫描）与 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令**

```powershell
node -e "
const fs = require('fs');
const gr = JSON.parse(fs.readFileSync('.tmp/workflow/agent09/gold-report.json','utf8'));
const firstPass = gr.details.filter(d => d.firstPass === true && d.llmCalls === 1);
const rewrites = gr.details.filter(d => d.firstPass === false && d.usedRewrite === true && d.degraded === false);
console.log(JSON.stringify({
  courseId: gr.courseId, model: gr.model, total: gr.details.length,
  firstPassCount: firstPass.length,
  firstPassRatePct: Number((firstPass.length / gr.details.length * 100).toFixed(2)),
  thresholdPct: 70, pass: firstPass.length / gr.details.length >= 0.7,
  rewritePassedCount: rewrites.length, rewriteNodes: rewrites.map(r => r.nodeId),
  reportFirstPassCount: gr.firstPassCount, reportFirstPassRate: gr.firstPassRate, usage: gr.usage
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

**备注**：核对既有真实 LLM 实跑产物 `.tmp/workflow/agent09/gold-report.json`（`qwen3.8-flash`，时间戳 `2026-12-25 21:06:11`），本轮未重新消耗线上 API。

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
console.log(JSON.stringify({
  totalSpecs: ds.length, degradedSpecsCount: degradedSpecs.length,
  degradedDetailsCount: degradedDetails.length,
  degradedRatePct: Number((degradedSpecs.length / ds.length * 100).toFixed(2)),
  thresholdPct: 15, pass: degradedSpecs.length / ds.length <= 0.15,
  verifiedSpecsCount: ds.filter(d => d.spec.status === 'verified').length,
  reportDegradedCount: gr.degradedCount, reportDegradedRate: gr.degradedRate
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

 ✓ src/agent09.integration.test.ts (4 tests) 1746ms
   ✓ AGENT-09 diagram API & batch integration (4)
     ✓ GET 202/200/SVG、跨账号 404 与 AC3 普通并发复用 + L2 变体上限 3 张 1092ms
     ✓ enqueueDiagramBatch 按 diagramQueue 预生成 top-12 并满足 I9（0 遗漏） 451ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  21:12:28
   Duration  2.68s (tests 68%, import 27%, transform 5%)

API_INT_EXIT=0
```

**备注**：已逐行核对 `apps/api/src/agent09.integration.test.ts` 与 `apps/api/src/routes/diagrams.ts`，确认使用真实 Postgres `pg_advisory_xact_lock` + Fastify 覆盖：4 并发普通 `POST` 仅建 1 job / 1 次生成 / 1 行记录；重复同哈希普通 `POST` 返回 `reused: true, seq: 0` 且 job 数与生成次数不变；L2 `{ variant: true }` 生成 `seq=1`、`seq=2` 且第 4 张返回 `422`（库内总数 `3`）；讲义 `contentHash` 更新后普通请求重新生成 `seq=0`；禁用 L2 返回 `422`；月配额耗尽返回 `422 TOKEN_BUDGET_EXCEEDED`。

**判定**：`PASS`

### AC4

**执行命令**

```powershell
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\audit-r3.mjs" 2>&1 | Out-File -FilePath "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\audit-r3-output.txt" -Encoding utf8; "AUDIT_EXIT=$LASTEXITCODE"; Get-Content "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\audit-r3-output.txt" -Encoding utf8
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\stress-r3.mjs"
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\shots-extra-r3.mjs"
```

**真实输出（`audit-r3.mjs` 中 `reExportConsistency`、`detourClassification`、`playwrightAudit` 节选）**

```text
AUDIT_EXIT=0
  "reExportConsistency": {
    "reRenderMismatchesCount": 0,
    "reRenderMismatches": [],
    "reportByteDiffsCount": 0,
    "reportByteDiffs": []
  },
  "detourClassification": [
    {
      "nodeId": "n-link-state",
      "edge": "n3->n1",
      "label": "失败",
      "kind": "BACK_EDGE"
    },
    {
      "nodeId": "n-subnet-mask",
      "edge": "n4->n6",
      "label": "",
      "oldHits": [
        "n5(SAME_COL)"
      ],
      "r3Hits": []
    },
    {
      "nodeId": "n-dns",
      "edge": "n2->n5",
      "label": "成功",
      "oldHits": [
        "n3(MID_COL)",
        "n4(MID_COL)"
      ],
      "r3Hits": [
        "n3(MID_COL)",
        "n4(MID_COL)"
      ]
    },
    {
      "nodeId": "n-dns",
      "edge": "n3->n5",
      "label": "成功",
      "oldHits": [
        "n4(MID_COL)"
      ],
      "r3Hits": [
        "n4(MID_COL)"
      ]
    },
    {
      "nodeId": "n-rip",
      "edge": "n1->n3",
      "label": "",
      "oldHits": [
        "n2(SAME_COL)"
      ],
      "r3Hits": []
    },
    {
      "nodeId": "n-rip",
      "edge": "n1->n6",
      "label": "",
      "oldHits": [
        "n2(SAME_COL)"
      ],
      "r3Hits": []
    }
  ],
  "playwrightAudit": {
    "totalAudited": 56,
    "goldCount": 50,
    "diskOtherCount": 1,
    "synthCount": 5,
    "goldWithIssues": [],
    "diskOtherWithIssues": [],
    "synthWithIssues": [
      {
        "file": "_synth_samecol_below.svg",
        "group": "synthetic",
        "issues": [
          {
            "kind": "PATH_CROSSES_NODE",
            "fromId": "n1",
            "toId": "n3",
            "nodeId": "n4",
            "nodeText": "下方节点",
            "pointsInside": 13,
            "textHits": 0,
            "first": { "t": 0.17, "x": 99.1, "y": 213.6 },
            "last": { "t": 0.23, "x": 119.3, "y": 228.3 },
            "d": "M 72 156 C 72 292, 424 292, 424 156"
          }
        ],
        "warnings": []
      },
      {
        "file": "_synth_samecol_drift_3px.svg",
        "group": "synthetic",
        "issues": [
          {
            "kind": "PATH_CROSSES_NODE",
            "fromId": "n1",
            "toId": "n4",
            "nodeId": "n3",
            "nodeText": "目标下方节点",
            "pointsInside": 28,
            "textHits": 11,
            "first": { "t": 0.775, "x": 303.5, "y": 398.5 },
            "last": { "t": 0.91, "x": 330.2, "y": 358.3 },
            "d": "M 84 239 C 84 470, 336 470, 336 322"
          }
        ],
        "warnings": []
      },
      {
        "file": "_synth_tall_blocker.svg",
        "group": "synthetic",
        "issues": [
          {
            "kind": "PATH_CROSSES_NODE",
            "fromId": "n1",
            "toId": "n3",
            "nodeId": "n2",
            "nodeText": "中间高节点",
            "pointsInside": 43,
            "textHits": 0,
            "first": { "t": 0.395, "x": 201.7, "y": 322.3 },
            "last": { "t": 0.605, "x": 318.3, "y": 322.3 },
            "d": "M 72 156 C 72 388, 448 388, 448 156"
          }
        ],
        "warnings": []
      },
      {
        "file": "_synth_top_labels.svg",
        "group": "synthetic",
        "issues": [
          {
            "kind": "EDGE_LABEL_OVERLAPS_HEADER_OR_FOOTER",
            "label": "a->b",
            "text": "检测 resolveLabelRect 向上避让时是否侵入 "
          }
        ],
        "warnings": []
      }
    ],
    "allWarnings": [],
    "maxDiamondNorm": {
      "file": "n-admin-distance.svg",
      "id": "n3",
      "text": "第二步在掩码长度相同时",
      "norm": 1.01
    },
    "maxEllipseNorm": {
      "file": "n-mpls.svg",
      "id": "n1",
      "text": "实现快速转发",
      "norm": 0.9
    },
    "shotsDir": "C:\\Users\\lx8nb\\.gemini\\antigravity\\brain\\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\\scratch\\svg-shots",
    "shotsTaken": [
      "_degraded_sample.png",
      "n-dns.png",
      "n-link-state.png",
      "n-rip.png",
      "n-subnet-mask.png",
      "_synth_d9_selfloop_zero.png",
      "_synth_samecol_below.png",
      "_synth_samecol_drift_3px.png",
      "_synth_tall_blocker.png",
      "_synth_top_labels.png"
    ]
  }
```

**真实输出（`stress-r3.mjs`）**

```text
GOLD_SAME_COL_DRIFT: {"maxNonZeroSameColGap":50.5,"nearMisses":[{"nodeId":"n-l2-switch","a":"n2","b":"n3","gap":17},...,"nodeId":"n-ipv6-routing","a":"n4","b":"n6","gap":50.5,...]}
DEGRADED_SAMPLE_INFO: {"bytes":3728,"hasXmlns":true,"hasSteps":true,"hasEvidenceCol":true,"hasDegradedFooter":true}
real-elk-skip-with-below-sibling {"boxes":[...],"byHit":{}}
real-elk-wide-diamond-branch-plus-skip {"boxes":[...],"byHit":{}}
real-elk-skip-over-2-rows {"boxes":[...],"byHit":{}}
real-elk-same-col-source-to-target {"boxes":[...],"byHit":{}}
real-elk-two-col-skip-with-below-target {"boxes":[{"id":"n1","x":24,"y":198.5,"cx":72,"w":96,"h":44},{"id":"n2","x":264.5,"y":107,"cx":312.5,"w":96,"h":44},{"id":"n3","x":188,"y":185,"cx":312.5,"w":249,"h":93},{"id":"n4","x":505,"y":99.7,"cx":553,"w":96,"h":44},{"id":"n5","x":505,"y":209.5,"cx":553,"w":96,"h":44}],"byHit":{"n1->n4 crosses n3":23,"n1->n4 crosses n5":8}}
FRESH_DEGRADED_CHECK: {"kind":"compare","status":"degraded","groups":[{"id":"step","label":"步骤"},{"id":"evidence","label":"原文依据"}],"edgesLen":0,"firstIds":["step-01","ev-01","step-02","ev-02"],"hasFallbackBlock":false,"hasReasonInCaption":true,"svgValid":true}
```

**真实输出（`shots-extra-r3.mjs`）**

```text
SHOTS_OK
```

**目视截图核验**（全部 13 张 PNG 均经 `read_file` 直接读取肉眼检查）：
- `n-rip.png`：通过，`RIP 是一种基于跳数` 三条边直接平滑连接至 `最大支持15跳`、`RIPv1`（虚线）、`update 30秒`，无绕行穿透回归。
- `n-subnet-mask.png`：通过，`AND` 直接连接至便签与 `实际计算规则`，清晰无重叠。
- `n-dns.png`：通过，`DNS` 完全清晰无遮挡，两条跨层边「成功」沿下方双通道分开互不碰撞，`name` / `resolution` 按词换行。
- `n-link-state.png`：通过，3 节点循环回边「失败」清晰位于下方（保留非阻断 P3：两条非例外词边标签）。
- `_degraded_sample.png`：通过，两列「步骤 / 原文依据」与降级原因、页脚全部完整可读。
- `_synth_d9_selfloop_zero.png`：通过，菱形自环锚点贴合斜边，页脚「AI 生成图表 · 锚定不适用（全部标签均为连接词）」无 `0/0`。
- `n-admin-distance.png`：通过，3 个菱形（含 `maxDiamondNorm=1.01` 的 `n3`）文字完整清晰无贴边裁切。
- `n-ipv6-routing.png`：通过，两个独立连通分量布局整洁、无穿框或遮挡。
- 极端合成对抗图（非阻断参考，详见 §三 第 2 节）：`real_elk_c5.png`（确认虚线绕行位于 `n3` 菱形斜边下方并经 `n5` 后方垂直连入 `n4`，文字无丢失）、`_synth_top_labels.png`（7 平行边顶枚药丸遮盖 caption 局部）、`_synth_samecol_below.png`、`_synth_samecol_drift_3px.png`、`_synth_tall_blocker.png`。

**判定**：`PASS`

### AC5

**执行命令**

```powershell
pnpm exec tsx "C:\Users\lx8nb\.gemini\antigravity\brain\3a16c653-77c8-4fae-a1fc-c4e413e3c5e1\scratch\audit-r3.mjs"
```

**真实输出（`ac5Summary` 节选）**

```text
  "ac5Summary": {
    "graphNodeCount": 50,
    "diagramCount": 50,
    "missingFromDiagrams": [],
    "extraInDiagrams": [],
    "missingFromReport": [],
    "schemaOk": 50,
    "valOk": 50,
    "evOk": 50,
    "layoutOk": 50,
    "svgOk": 50,
    "nodeOverlapCount": 0,
    "i9Violations": 0,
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

**备注**：逐节点核验 50 个 `graph.json` 节点全部存在于 `diagrams.json` 与 `gold-report.json`，Zod `DiagramSpecSchema` 50/50 通过、`validateDiagramSpec` C1–C4 50/50 通过、对真实解析 `TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx` 的页块证据 50/50 存在、布局有限正尺寸且节点间零重叠、独立 SVG 合法齐全，I9 违例数 `0`。

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 EXAMGRAPH_TEST_DATABASE_URL=... pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | 完整日志：`.tmp/workflow/qa-agent09-r3-verify.log`。关键输出汇总：`eslint .` 0 错；`tsc --noEmit -p tsconfig.json && pnpm -r typecheck` 9 工作区 0 错；`@examgraph/schema` `Test Files 2 passed (2) / Tests 85 passed (85)`；`@examgraph/media` `Test Files 8 passed (8) / Tests 66 passed (66)`；`@examgraph/db` `Test Files 1 passed \| 1 skipped (2) / Tests 38 passed \| 6 skipped (44)`；`@examgraph/docparse` `Test Files 17 passed (17) / Tests 192 passed (192)`；`@examgraph/engine` `Test Files 14 passed (14) / Tests 207 passed (207)`；`@examgraph/agent` `Test Files 17 passed (17) / Tests 145 passed (145)`；`@examgraph/web` `Test Files 31 passed (31) / Tests 192 passed (192)`；`@examgraph/eval` `Test Files 6 passed (6) / Tests 32 passed (32)`；`@examgraph/api` `Test Files 25 passed (25) / Tests 132 passed (132)`；根测试 `Test Files 14 passed (14) / Tests 115 passed (115)`；`check:boundaries` `合计：88 个文件，0 处违规（允许范围：0）`；`check:strict` `PASS 根 tsconfig 无错误`；`check:strict --negative` 4 探针（`TS7006`/`TS18047`/`TS2532`/`TS2375`）全 `PASS`。 |
| `pnpm schema:check` | **PASS**（`SCHEMA_EXIT=0`） | 完整日志：`.tmp/workflow/qa-agent09-r3-schema.log`；原文：`全部 32 个 schema 一致`。 |
| 专项单测复跑 | **PASS** | `@examgraph/media` `layout.test.ts` + `svg.test.ts`：`Test Files 2 passed (2) / Tests 11 passed (11)`（`MEDIA_EXIT=0`）；`@examgraph/agent` `s11-diagram.test.ts`：`Test Files 1 passed (1) / Tests 11 passed (11)`（`AGENT_EXIT=0`）。 |
| D9 六条规则一致性 | **PASS** | ① `state` 可含环与自环锚点贴合斜边（`_synth_d9_selfloop_zero.png`）；② `sequence` `timeOrder` 缺记 `unresolved`、不全记 `violation`；③ `compare` 仅验 `group` 与 `edges=[]` 并豁免孤立点；④ 全例外 `total=0` 返 `hits=0,total=0,rate=1` 且 SVG 显「锚定不适用（全部标签均为连接词）」；⑤ 有 `plan` 时严格只取 `plan.design.diagramQueue`；⑥ `degraded` 复用 `compare`（`步骤`/`原文依据`、`edges=[]`、`status='degraded'`、`step-01`/`ev-01`、`hasFallbackBlock=false`、`caption` 含原因）。 |
| 公开契约与依赖复用 | **PASS** | `git diff --stat` 仅涉及 7 个已追踪文件（`50 insertions(+), 1 deletion(-)`），未改 `packages/schema` 公开字段；`docs/upstream-reuse.md`、`packages/media/package.json`、`pnpm-lock.yaml` 复用已有 `elkjs@0.12.2`（`EPL-2.0 OR GPL-3.0-or-later`，零新增包版本）。 |
| 密钥扫描 | **PASS** | 正则扫描 17 个代码/提示词/测试/文档变更文件（排除只读 `round1`/`round2` 报告）：`scannedFiles: 17, secretHits: 0`。 |
| ADR-3 包边界 | **PASS** | `pnpm check:boundaries` 扫描 `schema`(13)/`engine`(32)/`docparse`(43) 共 88 个源文件，0 处违规。 |
| 验收方零改动基线 | **PASS** | 验收前后 19 个候选文件 `COMBINED_SHA256=047a1bff1ad9c00c4806a6e3788fa05b794086ccfe7cf7ea52c21418d4f435f1` 完全一致，仅新增本报告 `qa_reports/AGENT-09-round3.md`（见写入后终端二次核对输出）。 |

## 八、规格疑问（可选）

> 沿用 round 1/2 所列 5 条非阻断规格疑问（本轮均未改动），另增第 6 条工程说明：

1. **「预取 2 个」与 `lecture === null` 边界**：`examgraph.md §5.10` 与 `feature_list.json` task 1 写「按学习顺序惰性生成 + 预取 2 个」，当前 `GET` 未自动预取 `diagramQueue` 后 2 项（需确认是否归入 `WEB-13` 客户端触发）；`enqueueDiagramBatch` 遇 `lecture === null` 时仅 emit `asset_failed(degraded=false)`，未落库 `degraded` 行。
2. **金标无 `sequence` 样本**：`tcpip-routing-2026` 50 节点中 `sequence=0`，D9-2 `timeOrder` 仅经单测覆盖，未经真实金标 LLM 输出实测。
3. **Token 估算与账本写入**：金标 `gold-report.json` 记录 `usage.job = 219071`（均值约 `4,381 token/图`，高于 `§5.10` 估算 `2,500 token/图`）；`routes/diagrams.ts` 仅做月配额预检，完成后未写回 `api.monthly_usage`（待全管线 S12 结算接入）。
4. **`bundleSha256` 约定差异**：本机按固定顺序换行拼接 19 个文件 SHA-256 得 `047a1bff1ad9c00c4806a6e3788fa05b794086ccfe7cf7ea52c21418d4f435f1`，用于本轮验收前后零改动比对。
5. **`p-fallback` 兜底块 ID**：`s11-diagram.ts:213` 在 `node.evidence`、`lecture.outline[].evidence` 与 `source.blocks` 全空时会回填占位块 `'p-fallback'`；正常数据与金标（0 次命中）不会触发。
6. **`elkjs` 边路由 `sections` 复用建议**：当前 `layout.ts` 仅写回节点坐标 `spec.layout.nodes`，`svg.ts` 采用启发式三次贝塞尔绕行（故存在 §三 第 2 节合成极端拓扑穿框与左对齐偏移边界）。后续如遇复杂跨层拓扑，可评估在服务端渲染内部消费 `elkjs` `edge.sections` 路由点而不改动对外 `DiagramSpec` schema。

## 九、结论摘要

`AGENT-09` round 3 总判定为 **`PASS`**：AC1（`45/50 = 90%`）、AC2（`0/50 = 0%`）、AC3（真实 Postgres 并发复用与 L2 变体上限 `3`）、AC4（50/50 真实金标 SVG + `_degraded_sample.svg` + 合成 D9 菱形自环/`total=0` 图 Playwright 扫描与目视全 `0` 违例，重渲染及 `gold-report.json` `svgBytes` 均 `0` 差异）、AC5（50/50 Schema/C1–C4/真实 PPTX 证据/I9 `0` 违例）与全部批次门禁（`pnpm verify` 退出码 `0`、`schema:check` 32/32、密钥 `0`、ADR-3 `0`）均通过。前两轮 `n-dns.svg`、`n-rip.svg`、`n-subnet-mask.svg` 及死代码 `minTopY` 均已根治；合成极端压力测试检出的 4 项启发式路由边界（金标 `0/50` 命中、零丢字）已登记为非阻断 P2/P3 供后续改用 `elkjs` `sections` 优化。
