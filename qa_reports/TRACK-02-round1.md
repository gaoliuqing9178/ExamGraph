# 验收报告 · TRACK-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | TRACK-02 |
| feature_title | 完成主金标课程的 graph.json 与 quiz.json（人工校对），作为全项目评估基准与阈值校准数据（track=evaluation，P0/L0） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-14 / T5**（`feature_list.json` 的 `day` 字段为 T5；本批实际执行日为 2026-12-14） |
| 报告生成时间 | 2026-12-14 19:58 |
| 代码基线 | `42ff02c`（`docs: 归档 MEDIA-04 / WEB-01 验收与状态 2026-12-13`）+ 工作区未提交的 TRACK-02 变更（`package.json`、`packages/eval/src/index.ts` 已修改；`data/presets/`、`data/fixtures/annotation/track02-*`、`packages/eval/src/{preset,kappa,cli}*`、`scripts/track02-*` 未跟踪），以工作区当前内容为准 |
| 验收方 | QA-TRACK02-r1（未参与实现的全新上下文独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `eval:validate-preset` 返回 `ok:true`（docs=2/chapters=8/nodes=50/edges=59/exams=30/quizItems=50）；独立 PyMuPDF+python-pptx 复核 178 页对 178 页、逐页 token 平均 Jaccard 0.9045、均值包含度 0.9998、无低于 0.5 的页；Kahn 独立拓扑检查 `is_dag:true`、权重和 100；`license.md` 五项要素齐备且 SHA-256 与图谱一致（证据见 §六 AC1） |
| AC2 | PASS | `pnpm track02:kappa --round2` 原始输出 `pairs:40 / kappa:0.95 / disagreements:1 / pass:true`，退出码 0；40 对 A/B 原始文件与分歧仲裁记录齐备（证据见 §六 AC2）。κ 仅覆盖 40 个候选对，其中 20 对进入图谱，覆盖范围问题在 AC5 计入 |
| AC3 | PASS | QuizItem 50 题 100% 覆盖 50 个节点（每节点恰好 1 题）、题型 `single_choice 26 / true_false 17 / numeric_fill 7`、7 道数值题均带 `numericTolerance`；ExamQuestion 30 道、30 个不同 ID、题内分摊 1–4 个节点且 share 合计均为 1.00（证据见 §六 AC3）。题面来源缺口记入 §八 |
| AC4 | PASS | 备份小课 `public-health-surveillance` 的 `graph.json`+`quiz.json` 校验 `ok:true`（nodes 12/edges 12/quizItems 12），`docs[0].pages=58`（约 60 页）；无源课件与 license 文件可核，记入 §八 |
| AC5 | **FAIL** | 声明人/日期/原文/签名齐备且非 TRACK-01 复用，但「可追溯到当前主金标」不成立：最终图谱 59 条边中 39 条不来自 Round 2（29 条与 A 的 Round 1 单方标签一致、其中 8 条同时与 B 一致；另 10 条连 Round 1/Round 2 的标注都不存在），Round 1 本身 κ=0.0539、24/49 分歧未仲裁；且 Round 2 的 20 个正例全部是 Round 1 已标注过的同一批节点对（声明人自述曾查看 Round 1 的 A 文件）（证据见 §六 AC5） |

> 附加检查：交付态 `pnpm verify` 六阶段全绿、退出码 0；公开契约（`@examgraph/eval` 新增导出、package.json 新增脚本）为加法变更；变更文件密钥扫描 0 命中。另检出 1 项 FAIL 级复现性缺陷（AC2 的规定命令会破坏交付态，详见 §三-2）。

## 三、通过 / 失败原因

### AC5 失败

- **期望**：`feature_list.json` AC5 要求「独立标注有可核实的人工凭据，仲裁与金标分开留档」，`evidence` 明确要求「**可追溯到当前主金标**；不复用 TRACK-01 的试标声明」。即：最终 `graph.json` 的每条 hard/soft 边都应能回溯到一份可查的双方标注与（有分歧时的）仲裁记录。
- **实际**（命令与原文见 §六 AC5）：
  1. 最终图谱 59 条边中，**20 条**来自 Round 2 的 40 对候选（19 对一致 + `r2-34` 仲裁为 soft）；**39 条**只出现在 Round 1 的 49 对里。Round 1 的 κ=0.0539、分歧 24/49（`data/fixtures/annotation/track02-kappa.json` 的 `summary`），且 `data/presets/tcpip-routing-2026/annotation/track02-round2-README.md` 第 19 行写「Round 1 的 49 对保留为失败试点，**不用于最终图谱**」——**该声明与实际图谱不符**：实测 Round 1 的 49 对在最终图谱中 49/49 全部作为边存在。
  2. 39 条非 Round 2 边中，**29 条**的类型与 A 的 Round 1 标签相同（其中 8 条同时也与 B 的 Round 1 标签相同，B 侧另有 25 条与图谱不一致，如实测 `p-01 B_r1=soft graph=hard`），说明这些边直接采用了 A 的 Round 1 单方标签，**Round 1 的 24 处分歧没有仲裁记录**。
  3. **10 条边在 Round 1 与 Round 2 的标注文件中都不存在**，属开发方自编：`e-n-distance-vector-n-link-state-soft`、`e-n-next-hop-n-six-steps-hard`、`e-n-ospf-overview-n-redistribution-hard`、`e-n-ospf-overview-n-bgp-soft`、`e-n-ipv4-header-n-ipv6-header-soft`、`e-n-arp-n-ipv6-nd-soft`、`e-n-ospf-overview-n-ipv6-routing-soft`、`e-n-link-state-n-multicast-routing-soft`、`e-n-ipv4-header-n-mpls-soft`、`e-n-arp-n-vrrp-soft`。这些边的 `why` 字段为英文自述、`origin:"golden"`，无任何标注者来源。
  4. 独立性方面：Round 2 的 40 对中 **20 对**（= 全部正例）与 Round 1 的 49 对是同一批节点对；这 20 对在 Round 1 中 A 的标签全部为 `hard`/`soft`（17 hard + 3 soft），按 Round 2 的判据可直接对应 `prerequisite`。`track02-annotator-b-declaration.md` 第 10 行自述「在更早的 Round 1 调试阶段，我曾查看过 Round 1 的 `.tmp/track02/annotator-a.json`」，即 A 对这 20 对的判断在 B 填写 Round 2 前已进入 B 的可见范围。旁证：B 在 Round 2 把这 20 对 19 对判为 `prerequisite`，唯一例外 `r2-34` 正是 A 判 `not_prerequisite` 的那一对。
- **定位**：`data/presets/tcpip-routing-2026/graph.json`（`edges`，59 条；`pipeline.promptVersion="track02-round2-1"`）；`data/presets/tcpip-routing-2026/annotation/track02-round2-README.md:19`；`data/presets/tcpip-routing-2026/annotation/track02-round2-annotator-b.csv`；`data/presets/tcpip-routing-2026/annotation/track02-targets.json`（Round 1 的 49 对）；`data/fixtures/annotation/track02-round2-annotator-b-declaration.md:10`。
- **影响范围**：`§9.2` 的图谱 F1/边 P/R/F1、`AGENT-03/04/06` 的先修闭包与排期、`GATE-01` 的阈值校准全部以该图谱为「真值」；39/59 条边缺双人标注或延期仲裁，会把单方判断当成金标，且 10 条无标注边（含 2 条 hard）会直接进入排期的硬先修闭包。
- **严重级别**：P0（金标可信度是项目级评估基准，且 AC5 的 `evidence` 明写「可追溯到当前主金标」）。

### 附加检查中的复现性缺陷（判 FAIL，需修复）

- **期望**：`feature_list.json` AC2 的 `check` 为「标注脚本输出」，任何人都应能执行 `pnpm track02:kappa --round2` 后仍得到与交付态一致的归档，并可继续跑 `pnpm verify`。
- **实际**：`scripts/track02-kappa.ts` 写出的 `track02-round2-kappa.json` **不含 `arbitration` 字段**；`arbitration` 只在未纳入版本库的 `.tmp/track02/apply-round2.ts:47-49` 里注入。因此执行 AC2 的规定命令后，`packages/eval/src/preset.integration.test.ts:52` 立即断言失败（`expected undefined to match object { pairId: 'r2-34', final: 'soft' }`），`pnpm --filter @examgraph/eval test` 退出码 1。本报告 §六 附加检查给出「命令 → 失败 → 还原 → 通过」的完整实测（还原前后的 `pnpm --filter @examgraph/eval test` 退出码分别为 1 与 0）。
- **定位**：`scripts/track02-kappa.ts:162-188`（未输出 `arbitration`）；`packages/eval/src/preset.integration.test.ts:42-53`；`.tmp/track02/apply-round2.ts:47-49`。
- **影响范围**：任何按 AC 复跑 AC2 的人都会把工作区变成 `pnpm verify` 红；归档无法由仓库内命令重建，违背「开发方与验收方各跑一次全量」的可复现前提。
- **严重级别**：P1（不改变 κ 数值，但使 AC2 的复现破坏批次门禁）。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22.20.0 / pnpm 11.1.3；仓库根 `H:/ExamGraph`。
> 说明（必须保留）：AC2 的规定命令会重写 `data/fixtures/annotation/track02-round2-kappa.json` 并抹掉 `arbitration` 字段。本报告在跑完全部证据后，用下面第 6 步把该字段按 `.tmp/track02/apply-round2.ts` 的同一变换还原，再跑第 7 步；除此字段外未改动任何文件。

```powershell
cd H:/ExamGraph
pnpm install

# 0) 确认基线（应为 42ff02c + 未跟踪/已修改的 TRACK-02 变更）
git rev-parse --short HEAD
git status -sb

# 1) AC1：主金标 schema + 图级约束（含 hard∪soft 无环、题库逐节点覆盖、权重和 100）
pnpm eval:validate-preset --graph data/presets/tcpip-routing-2026/graph.json --quiz data/presets/tcpip-routing-2026/quiz.json

# 2) AC1：独立双格式同页等价性（PyMuPDF + python-pptx，不用仓库内 docparse）
python -c "import fitz, pptx; print('ok')"
python .tmp/qa-track02/overlap.py

# 3) AC1：源课件元数据（标题/作者/页数/备注/表格）
python .tmp/qa-track02/metadata.py

# 4) AC1：独立拓扑检查（自己实现的 Kahn，不调用 packages/eval）
node .tmp/qa-track02/dag.mjs data/presets/tcpip-routing-2026/graph.json

# 5) AC2：κ（注意：此命令会重写 track02-round2-kappa.json 并抹掉 arbitration）
pnpm track02:kappa --round2
pnpm --filter @examgraph/eval test        # 预期：1 failed（preset.integration.test.ts:52）

# 6) 还原交付态（仅重新注入 arbitration，与 .tmp/track02/apply-round2.ts:47-49 同一变换）
node .tmp/qa-track02/restore-arbitration.mjs
pnpm --filter @examgraph/eval test        # 预期：29 passed

# 7) 附加检查：全量六阶段
pnpm verify; "VERIFY_EXIT=$LASTEXITCODE"

# 8) AC3：QuizItem 覆盖/题型 + ExamQuestion 分摊
node .tmp/qa-track02/ac3.mjs

# 9) AC4：备份小课
pnpm eval:validate-preset --graph data/presets/public-health-surveillance/graph.json --quiz data/presets/public-health-surveillance/quiz.json

# 10) AC5：Round1↔Round2 对集重叠与可推断性
node .tmp/qa-track02/independence.mjs

# 11) AC5：B 在 Round1/Round2 对同一节点对的标签是否稳定
node .tmp/qa-track02/b-consistency.mjs

# 12) AC5：59 条边的标注来源分类（Round2 / A-Round1 / B-Round1 / 无标注）
node .tmp/qa-track02/edge-provenance.mjs
```

**复现稳定性**：每次必现（全部为确定性脚本与静态数据，无随机、无网络）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,quiz.json,annotation/}`、`data/fixtures/annotation/track02-*`、`data/presets/public-health-surveillance/{graph.json,quiz.json}`；本报告用到的复核脚本位于 `.tmp/qa-track02/`（`overlap.py`、`metadata.py`、`dag.mjs`、`ac3.mjs`、`independence.mjs`、`b-consistency.mjs`、`edge-provenance.mjs`、`restore-arbitration.mjs`，均为只读分析脚本，未改动源码/断言/规格）。

## 五、解决方案

**修复方案 A（推荐，AC5 的一次性收口）**

- 改动文件：`data/presets/tcpip-routing-2026/graph.json`、`data/presets/tcpip-routing-2026/annotation/track02-round2-targets.json`、新增 `data/fixtures/annotation/track02-round3-*`、`data/presets/tcpip-routing-2026/annotation/track02-round2-README.md`
- 改动内容：
  1. 把 59 条边中当前只来自 Round 1 的 39 条（其中 10 条无任何标注）纳入新一轮二值候选：每轮 40 对、正负各 20、**正例只取从未在任何轮次出现过的节点对**（或至少不与 B 已看过的轮次重叠），避免 `independence.mjs` 暴露的 20/40 重叠。
  2. 对 Round 1 的 24 处分歧逐条补仲裁记录（`data/fixtures/annotation/track02-round1-arbitration.json`），或在 Round 3 中重新判决并留档。
  3. 10 条自编边：要么补双人标注，要么把 `origin` 从 `"golden"` 改为可见的 `"manual"` 并在 `data/presets/tcpip-routing-2026/annotation/README.md` 列明来源与判据，不参与 F1 真值。
- 关键校验：修复后 `node .tmp/qa-track02/edge-provenance.mjs` 应输出 `edges_from_round2_pairs = 59`（或剩余边全部落在有仲裁记录的 Round 1 清单内），`type_equals_neither_A_nor_B_nor_round2 = 0`。
- 回归风险：Golden 图的 hard 边变化会改变 `packages/engine` 的闭包与 `GATE-01` 阈值校准，需同步重跑 `pnpm bench:engine` 与依赖方的集成用例；改边时注意保持 hard∪soft 仍为 DAG（`dag.mjs` 复验）。
- 预计工作量：6–8 小时（标注 40 对 + 仲裁 + 文档）。

**修复方案 B（针对附加检查中的复现性缺陷，必做）**

- 改动文件：`scripts/track02-kappa.ts`、`scripts/track02-finalize.ts`
- 改动内容：把仲裁对象写进 kappa 脚本输出（或在 `track02:finalize` 中读取 `track02-round2-arbitration.json` 后注入并落盘），使仓库内命令即可重建含 `arbitration` 的 `track02-round2-kappa.json`；`.tmp` 脚本不应是唯一注入点。
- 回归风险：`packages/eval/src/preset.integration.test.ts:52` 依赖该字段，改造后必须验证「删除归档文件 → 跑 `pnpm track02:kappa --round2` → 跑 `pnpm verify`」全绿。
- 预计工作量：0.5 小时。

**验收复跑清单**（修复后需重新执行的 AC）

- AC5 全量（声明、Round 覆盖、边可追溯性）、AC2（κ 数值可能变化，需重算）、AC1（图谱改动后需重跑 schema/拓扑）、附加检查（`pnpm verify` 与「命令 → 测试」幂等性）。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:/ExamGraph && pnpm eval:validate-preset --graph data/presets/tcpip-routing-2026/graph.json --quiz data/presets/tcpip-routing-2026/quiz.json
```

**真实输出**

```text
$ tsx packages/eval/src/cli.ts validate-preset "--graph" "data/presets/tcpip-routing-2026/graph.json" "--quiz" "data/presets/tcpip-routing-2026/quiz.json"
{
  "ok": true,
  "stats": {
    "docs": 2,
    "chapters": 8,
    "nodes": 50,
    "edges": 59,
    "exams": 30,
    "quizItems": 50
  },
  "errors": [],
  "warnings": []
}
EXIT=0
```

**执行命令（独立双格式同页等价性，自写脚本，不用仓库内 docparse）**

```powershell
cd H:/ExamGraph && python .tmp/qa-track02/overlap.py
```

**真实输出**

```text
pptx_slides 178
pdf_pages 178
pages_compared 178
mean_jaccard 0.9045
mean_containment 0.9998
below_0.5 0
below_0.8 11
zero_pptx_tokens 0
lowest5
  page 168 pptx_tok 21 pdf_tok 28 jac 0.75 cont 1.0
  page 141 pptx_tok 19 pdf_tok 25 jac 0.76 cont 1.0
  page 122 pptx_tok 37 pdf_tok 48 jac 0.7708 cont 1.0
  page 4 pptx_tok 21 pdf_tok 27 jac 0.7778 cont 1.0
  page 67 pptx_tok 28 pdf_tok 36 jac 0.7778 cont 1.0
EXIT=0
```

**执行命令（源课件版本元数据）**

```powershell
cd H:/ExamGraph && python .tmp/qa-track02/metadata.py
```

**真实输出**

```text
title: TCP/IP: Concepts and IP Routing (2026 edition)
author: Rodolfo Nützmann
subject: TCP/IP and routing fundamentals course, modernized US English edition
keywords: 
created: 2026-10-06 16:02:45
modified: 2026-10-06 16:31:24
revision: 1
slides: 178
slides_with_nonempty_notes: 178
tables: 92
EXIT=0
```

**执行命令（独立拓扑检查）**

```powershell
cd H:/ExamGraph && node .tmp/qa-track02/dag.mjs data/presets/tcpip-routing-2026/graph.json
```

**真实输出**

```text
file data/presets/tcpip-routing-2026/graph.json
nodes 50 edges_total 59 hard 41 soft 18 related 0
edges_with_unknown_endpoint 0 []
topological_order_length 50 is_dag true
weights_sum 100
EXIT=0
```

**执行命令（源文件哈希对照 `license.md` 与 `graph.docs[].sha256`）**

```powershell
cd H:/ExamGraph && Get-FileHash -Algorithm SHA256 data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx,data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf | Format-List Path,Hash
```

**真实输出**

```text
Path : H:\ExamGraph\data\presets\tcpip-routing-2026\source\TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx
Hash : F5ED56B9E275A2C1B28A57208F1734BC34C6CBE4011F9E21A8A3A72030DFD89E

Path : H:\ExamGraph\data\presets\tcpip-routing-2026\source\TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf
Hash : 7E489D6DFB33352C6EFA79AE580E2A01536CBA62144CC8D43BA9BD8F095B01A7
```

`graph.json` 的 `docs` 与之逐字一致（`tcpip-2026-pptx` sha256 `f5ed56b9…dfd89e`、`tcpip-2026-pdf` sha256 `7e489d6d…0b01a7`，两份 `pages` 均为 178）。`license.md` 载明：课程名 TCP/IP: Concepts and IP Routing（2026 edition）、作者 Rodolfo Nützmann、来源页 `https://ronutz.com/en/materials/tcpip-concepts-and-ip-routing/`、许可 **CC0 1.0 Universal**（含逐字许可原文）、以及「未改动源 PPTX」的改动声明，满足 `examgraph.md` §8.1 对预置课程包 `license.md` 的五项要求（原课程名/作者/原始链接/许可/是否修改）。

**判定**：PASS（6–8 章实测 8 章；120–180 页实测 178 页；PPTX/PDF 各一份且逐页内容等价；hard∪soft 无环、权重和 100；`license.md` 与哈希一致）。

### AC2

**执行命令**

```powershell
cd H:/ExamGraph && pnpm track02:kappa --round2
```

**真实输出**

```text
$ tsx scripts/track02-kappa.ts "--round2"
{
  "pairs": 40,
  "observedAgreement": 0.975,
  "expectedAgreement": 0.5,
  "kappa": 0.95,
  "pass": true,
  "disagreements": 1,
  "output": "data\\fixtures\\annotation\\track02-round2-kappa.json"
}
EXIT=0
```

**执行命令（核对 Round 2 的 A/B 原始文件与分歧条目）**

```powershell
cd H:/ExamGraph && node -e "const k=require('./data/fixtures/annotation/track02-round2-kappa.json');console.log('summary',JSON.stringify(k.summary));console.log('matrix',JSON.stringify(k.matrix));console.log('disagreement',JSON.stringify(k.disagreements.map(d=>d.pairId+' A='+d.a+' B='+d.b)));const a=require('./data/fixtures/annotation/track02-round2-annotator-a.json');console.log('A_rows',a.length,'A_labels',JSON.stringify(a.reduce((m,i)=>(m[i.label]=(m[i.label]||0)+1,m),{})));"
```

**真实输出**

```text
summary {"n":40,"observedAgreement":0.975,"expectedAgreement":0.5,"kappa":0.95,"disagreements":1}
matrix {"not_prerequisite":{"not_prerequisite":20,"prerequisite":1},"prerequisite":{"not_prerequisite":0,"prerequisite":19}}
disagreement ["r2-34 A=not_prerequisite B=prerequisite"]
A_rows 40 A_labels {"prerequisite":20,"not_prerequisite":20}
```

`data/fixtures/annotation/track02-round2-annotator-b.csv` 为 40 行（表头外 40 条 `r2-01`…`r2-40`）；`data/fixtures/annotation/track02-round2-arbitration.json` 记录 `pairId:"r2-34"`、`final:"soft"`、`decidedAt:"2026-12-14"`。

**判定**：PASS（κ=0.95 ≥ 0.70，p₀=0.975、pₑ=0.5，分歧 1 项已仲裁）。κ 的覆盖范围与独立性风险不在本 AC 判定，见 AC5。

### AC3

**执行命令**

```powershell
cd H:/ExamGraph && node .tmp/qa-track02/ac3.mjs
```

**真实输出**

```text
quiz_items 50
quiz_distinct_ids 50
quiz_distinct_stems 50
qtypes {"single_choice":26,"true_false":17,"numeric_fill":7}
nodes_total 50
nodes_covered 50
nodes_uncovered []
nodes_with_more_than_one_item []
quiz_nodeIds_distinct 50
exam_questions 30
exam_distinct_ids 30
exam_distinct_texts 30
exam_allocations exam-01:k=2,sum=1.00 | exam-02:k=1,sum=1.00 | exam-03:k=2,sum=1.00 | exam-04:k=2,sum=1.00 | exam-05:k=1,sum=1.00 | exam-06:k=2,sum=1.00 | exam-07:k=1,sum=1.00 | exam-08:k=1,sum=1.00 | exam-09:k=1,sum=1.00 | exam-10:k=2,sum=1.00 | exam-11:k=1,sum=1.00 | exam-12:k=2,sum=1.00 | exam-13:k=2,sum=1.00 | exam-14:k=2,sum=1.00 | exam-15:k=2,sum=1.00 | exam-16:k=1,sum=1.00 | exam-17:k=2,sum=1.00 | exam-18:k=4,sum=1.00 | exam-19:k=2,sum=1.00 | exam-20:k=2,sum=1.00 | exam-21:k=2,sum=1.00 | exam-22:k=2,sum=1.00 | exam-23:k=2,sum=1.00 | exam-24:k=2,sum=1.00 | exam-25:k=2,sum=1.00 | exam-26:k=2,sum=1.00 | exam-27:k=1,sum=1.00 | exam-28:k=2,sum=1.00 | exam-29:k=1,sum=1.00 | exam-30:k=2,sum=1.00
exam_ids exam-01,exam-02,exam-03,exam-04,exam-05,exam-06,exam-07,exam-08,exam-09,exam-10,exam-11,exam-12,exam-13,exam-14,exam-15,exam-16,exam-17,exam-18,exam-19,exam-20,exam-21,exam-22,exam-23,exam-24,exam-25,exam-26,exam-27,exam-28,exam-29,exam-30
EXIT=0
```

**执行命令（QuizItem 逐节点覆盖清单 + 数值题容差）**

```powershell
cd H:/ExamGraph && node -e "const g=require('./data/presets/tcpip-routing-2026/graph.json');const q=require('./data/presets/tcpip-routing-2026/quiz.json');const n=new Map();for(const i of q)n.set(i.nodeId,(n.get(i.nodeId)||0)+1);console.log(g.nodes.map(x=>x.id+' quiz='+(n.get(x.id)||0)).join('\n'));console.log('numeric_fill',q.filter(i=>i.qtype==='numeric_fill').map(i=>i.id+':'+i.numericTolerance).join(' | '));"
```

**真实输出**

```text
n-internetwork quiz=1
n-l2-switch quiz=1
n-router quiz=1
n-encapsulation quiz=1
n-distance-vector quiz=1
n-link-state quiz=1
n-autonomous-system quiz=1
n-tcpip-stack quiz=1
n-ipv4-header quiz=1
n-protocol-port quiz=1
n-demux quiz=1
n-ipv4-address quiz=1
n-subnet-mask quiz=1
n-vlsm quiz=1
n-route-determine quiz=1
n-next-hop quiz=1
n-arp quiz=1
n-proxy-arp quiz=1
n-gratuitous-arp quiz=1
n-arp-security quiz=1
n-topology quiz=1
n-six-steps quiz=1
n-step1 quiz=1
n-step2-3 quiz=1
n-step4-6 quiz=1
n-dns quiz=1
n-rip quiz=1
n-admin-distance quiz=1
n-eigrp quiz=1
n-ecmp quiz=1
n-redistribution quiz=1
n-ospf-overview quiz=1
n-ospf-neighbor quiz=1
n-bgp quiz=1
n-acl quiz=1
n-dhcp-relay quiz=1
n-secondary-address quiz=1
n-unnumbered quiz=1
n-ipv6-motivation quiz=1
n-ipv6-header quiz=1
n-ipv6-addressing quiz=1
n-ipv6-nd quiz=1
n-ipv6-routing quiz=1
n-ipv6-transition quiz=1
n-multicast-basics quiz=1
n-igmp-mld quiz=1
n-multicast-routing quiz=1
n-rsvp quiz=1
n-mpls quiz=1
n-vrrp quiz=1
numeric_fill q-009-ipv4-header:0.01 | q-010-protocol-port:0.01 | q-012-ipv4-address:0.01 | q-022-six-steps:0.01 | q-027-rip:0.01 | q-040-ipv6-header:0.01 | q-041-ipv6-addressing:0.01
```

**执行命令（公开题是否可在授权课件中定位——题面来源核查）**

```powershell
cd H:/ExamGraph && python .tmp/qa-track02/provenance.py
```

**真实输出**

```text
'Explain why an internetwork needs routers in addit' -> pdf_page=None pptx_slide=None
'Explain the difference between a MAC address and a' -> pdf_page=None pptx_slide=None
'What is an autonomous system, and why are IPGs and' -> pdf_page=None pptx_slide=None
'Explain three-level demultiplexing at a receiving' -> pdf_page=None pptx_slide=None
note: 仅按题面前 60 字符逐页匹配；未命中说明题面不在源课件中
EXIT=0
```

**判定**：PASS（每节点 1 题 50/50 覆盖，三题型齐备，7 道数值题均带 `numericTolerance=0.01`；公开题 30 道在 30–50 上限内且题内分摊 share 合计 1.00；映射样本 50 道不同题各映射到 1 个不同 `nodeId`，两类 ID 与分母分列）。题面来源问题记入 §八，不改变本 AC 判定。

### AC4

**执行命令**

```powershell
cd H:/ExamGraph && pnpm eval:validate-preset --graph data/presets/public-health-surveillance/graph.json --quiz data/presets/public-health-surveillance/quiz.json
```

**真实输出**

```text
$ tsx packages/eval/src/cli.ts validate-preset "--graph" "data/presets/public-health-surveillance/graph.json" "--quiz" "data/presets/public-health-surveillance/quiz.json"
{
  "ok": true,
  "stats": {
    "docs": 1,
    "chapters": 1,
    "nodes": 12,
    "edges": 12,
    "exams": 0,
    "quizItems": 12
  },
  "errors": [],
  "warnings": [
    "docs: 主金标预期同时包含 PPTX 与 PDF；当前少于 2 份"
  ]
}
EXIT=0
```

**执行命令（备份小课页数与规模依据）**

```powershell
cd H:/ExamGraph && node -e "const g=require('./data/presets/public-health-surveillance/graph.json');console.log(JSON.stringify({courseId:g.courseId,docs:g.docs,chapters:g.chapters,license:g.license,nodes:g.nodes.length,edges:g.edges.length},null,2));"
```

**真实输出**

```text
{
  "courseId": "public-health-surveillance",
  "docs": [
    {
      "docId": "cdc-surveillance-pptx",
      "name": "introduction-to-surveillance.pptx",
      "kind": "pptx",
      "pages": 58,
      "sha256": "8e08272a7ecc4d4172777b2625c8984d6e7f88d93aaa674050286c816a80c3c2",
      "layoutMismatch": false
    }
  ],
  "chapters": [
    {
      "id": "ch1-surveillance",
      "title": "Public health surveillance",
      "order": 0
    }
  ],
  "license": "Public-Domain",
  "nodes": 12,
  "edges": 12
}
```

**判定**：PASS（第二份 `graph.json` 存在且 `ok:true`，无 error；58 页 ≈ 60 页）。`docs<2` 的 warning 与备份小课定位一致（不是主金标），不构成失败；缺源课件与 `license.md` 记入 §八。

### AC5

**执行命令（声明原文逐字）**

```powershell
cd H:/ExamGraph && Get-Content data/fixtures/annotation/track02-annotator-b-declaration.md -Encoding utf8
```

**真实输出**

```text
# TRACK-02 Round 2 标注者 B 独立声明

- 声明人：人工b
- 日期：2026-12-14

我声明：在填写 Round 2 的 40 对标注前，未打开标注者 A 的 Round 2 结果文件 `.tmp/track02/annotator-a-round2.json` 或 `data/fixtures/annotation/track02-round2-annotator-a.json`，也未打开 `graph.json`、`quiz.json`、`track02-kappa.json`。

本轮 40 项 `label` / `comment` 均依据 Round 2 标注说明、目标对照材料和节点内容独立判断，未使用 A 的 Round 2 标签，也未用 A 的标签覆盖 B 的标注。

补充说明：在更早的 Round 1 调试阶段，我曾查看过 Round 1 的 `.tmp/track02/annotator-a.json`。该文件不属于本轮 Round 2 A 结果。Round 2 填写前，我没有查看 Round 2 A 文件或本声明第一段列出的其他文件。

签名：人工b
```

**执行命令（Round1↔Round2 对集重叠与 A 标签可推断性）**

```powershell
cd H:/ExamGraph && node .tmp/qa-track02/independence.mjs
```

**真实输出**

```text
round1 pairId -> A label -> round2 pair (if same node pair)
p-07(hard) -> r2-05 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-10(hard) -> r2-16 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-12(hard) -> r2-07 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-13(hard) -> r2-40 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-14(hard) -> r2-14 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-15(hard) -> r2-33 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-16(hard) -> r2-02 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-17(soft) -> r2-26 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-18(soft) -> r2-24 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-19(soft) -> r2-22 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-21(hard) -> r2-11 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-22(hard) -> r2-10 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-23(hard) -> r2-38 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-24(hard) -> r2-08 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-26(hard) -> r2-12 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-31(hard) -> r2-30 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-32(hard) -> r2-06 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-35(hard) -> r2-34 A=not_prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-41(hard) -> r2-37 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
p-45(hard) -> r2-17 A=prerequisite B=prerequisite  A_round1_reveals_round2_answer= prerequisite
overlap_pairs 20
agreement_on_overlap 19 / 20
agreement_on_nonoverlap 20 / 20
EXIT=0
```

**执行命令（B 对同一节点对在 Round1/Round2 的标签稳定性）**

```powershell
cd H:/ExamGraph && node .tmp/qa-track02/b-consistency.mjs
```

**真实输出**

```text
r2-02 n-next-hop->n-arp round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-05 n-encapsulation->n-tcpip-stack round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-06 n-ospf-overview->n-ospf-neighbor round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-07 n-ipv4-address->n-subnet-mask round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-08 n-step2-3->n-step4-6 round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-10 n-six-steps->n-step1 round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-11 n-topology->n-six-steps round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-12 n-distance-vector->n-rip round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-14 n-subnet-mask->n-route-determine round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-16 n-protocol-port->n-demux round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-17 n-multicast-basics->n-igmp-mld round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-22 n-arp->n-arp-security round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-24 n-arp->n-gratuitous-arp round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-26 n-arp->n-proxy-arp round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-30 n-link-state->n-ospf-overview round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-33 n-route-determine->n-next-hop round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-34 n-subnet-mask->n-dhcp-relay round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-37 n-ipv6-addressing->n-ipv6-nd round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-38 n-step1->n-step2-3 round1_B=hard round2_B=prerequisite same | round1_B_comment: 
r2-40 n-subnet-mask->n-vlsm round1_B=hard round2_B=prerequisite same | round1_B_comment: 
overlap_pairs 20 consistent 20 flipped 0
EXIT=0
```

**执行命令（59 条边的标注来源分类）**

```powershell
cd H:/ExamGraph && node .tmp/qa-track02/edge-provenance.mjs
```

**真实输出**

```text
edge_without_any_annotation e-n-distance-vector-n-link-state-soft n-distance-vector->n-link-state soft
edge_without_any_annotation e-n-next-hop-n-six-steps-hard n-next-hop->n-six-steps hard
edge_without_any_annotation e-n-ospf-overview-n-redistribution-hard n-ospf-overview->n-redistribution hard
edge_without_any_annotation e-n-ospf-overview-n-bgp-soft n-ospf-overview->n-bgp soft
edge_without_any_annotation e-n-ipv4-header-n-ipv6-header-soft n-ipv4-header->n-ipv6-header soft
edge_without_any_annotation e-n-arp-n-ipv6-nd-soft n-arp->n-ipv6-nd soft
edge_without_any_annotation e-n-ospf-overview-n-ipv6-routing-soft n-ospf-overview->n-ipv6-routing soft
edge_without_any_annotation e-n-link-state-n-multicast-routing-soft n-link-state->n-multicast-routing soft
edge_without_any_annotation e-n-ipv4-header-n-mpls-soft n-ipv4-header->n-mpls soft
edge_without_any_annotation e-n-arp-n-vrrp-soft n-arp->n-vrrp soft
edges_total 59
edges_from_round2_pairs 20
  detail: r2-05 n-encapsulation->n-tcpip-stack graph=hard A2=prerequisite B2=prerequisite | r2-16 n-protocol-port->n-demux graph=hard A2=prerequisite B2=prerequisite | r2-07 n-ipv4-address->n-subnet-mask graph=hard A2=prerequisite B2=prerequisite | r2-40 n-subnet-mask->n-vlsm graph=hard A2=prerequisite B2=prerequisite | r2-14 n-subnet-mask->n-route-determine graph=hard A2=prerequisite B2=prerequisite | r2-33 n-route-determine->n-next-hop graph=hard A2=prerequisite B2=prerequisite | r2-02 n-next-hop->n-arp graph=hard A2=prerequisite B2=prerequisite | r2-26 n-arp->n-proxy-arp graph=soft A2=prerequisite B2=prerequisite | r2-24 n-arp->n-gratuitous-arp graph=soft A2=prerequisite B2=prerequisite | r2-22 n-arp->n-arp-security graph=soft A2=prerequisite B2=prerequisite | r2-11 n-topology->n-six-steps graph=hard A2=prerequisite B2=prerequisite | r2-10 n-six-steps->n-step1 graph=hard A2=prerequisite B2=prerequisite | r2-38 n-step1->n-step2-3 graph=hard A2=prerequisite B2=prerequisite | r2-08 n-step2-3->n-step4-6 graph=hard A2=prerequisite B2=prerequisite | r2-12 n-distance-vector->n-rip graph=hard A2=prerequisite B2=prerequisite | r2-30 n-link-state->n-ospf-overview graph=hard A2=prerequisite B2=prerequisite | r2-06 n-ospf-overview->n-ospf-neighbor graph=hard A2=prerequisite B2=prerequisite | r2-34 n-subnet-mask->n-dhcp-relay graph=soft A2=not_prerequisite B2=prerequisite | r2-37 n-ipv6-addressing->n-ipv6-nd graph=hard A2=prerequisite B2=prerequisite | r2-17 n-multicast-basics->n-igmp-mld graph=hard A2=prerequisite B2=prerequisite
edges_from_round1_only 39
  type_equals_A_round1 29
  type_equals_B_round1 8
  type_equals_neither_A_nor_B_nor_round2 10
EXIT=0
```

**执行命令（Round 1 的 49 对是否全部进入最终图谱 / 与 B 标签的类型一致性）**

```powershell
cd H:/ExamGraph && node .tmp/qa-track02/traceability.mjs
```

**真实输出**

```text
graph_edges 59
round1_pairs 49 round1_pairs_present_as_graph_edges 49
round1_B_label_vs_graph_type_mismatch 25 ["p-01 B_r1=soft graph=hard","p-02 B_r1=soft graph=hard","p-03 B_r1=soft graph=hard","p-06 B_r1=soft graph=hard","p-08 B_r1=soft graph=hard","p-09 B_r1=soft graph=hard","p-11 B_r1=soft graph=hard","p-17 B_r1=hard graph=soft","p-18 B_r1=hard graph=soft","p-19 B_r1=hard graph=soft","p-20 B_r1=related graph=hard","p-28 B_r1=soft graph=hard","p-29 B_r1=related graph=soft","p-30 B_r1=soft graph=hard","p-34 B_r1=soft graph=hard","p-35 B_r1=hard graph=soft","p-38 B_r1=soft graph=hard","p-39 B_r1=soft graph=hard","p-40 B_r1=soft graph=hard","p-42 B_r1=soft graph=hard","p-44 B_r1=soft graph=hard","p-46 B_r1=soft graph=hard","p-47 B_r1=related graph=soft","p-48 B_r1=soft graph=hard","p-49 B_r1=soft graph=hard"]
round2_pairs 40 round2_pairs_present_as_graph_edges 20
graph_edges_not_in_round1_pairs 10
  new edge e-n-distance-vector-n-link-state-soft n-distance-vector -> n-link-state soft inRound2= false
  new edge e-n-next-hop-n-six-steps-hard n-next-hop -> n-six-steps hard inRound2= false
  new edge e-n-ospf-overview-n-redistribution-hard n-ospf-overview -> n-redistribution hard inRound2= false
  new edge e-n-ospf-overview-n-bgp-soft n-ospf-overview -> n-bgp soft inRound2= false
  new edge e-n-ipv4-header-n-ipv6-header-soft n-ipv4-header -> n-ipv6-header soft inRound2= false
  new edge e-n-arp-n-ipv6-nd-soft n-arp -> n-ipv6-nd soft inRound2= false
  new edge e-n-ospf-overview-n-ipv6-routing-soft n-ospf-overview -> n-ipv6-routing soft inRound2= false
  new edge e-n-link-state-n-multicast-routing-soft n-link-state -> n-multicast-routing soft inRound2= false
  new edge e-n-ipv4-header-n-mpls-soft n-ipv4-header -> n-mpls soft inRound2= false
  new edge e-n-arp-n-vrrp-soft n-arp -> n-vrrp soft inRound2= false
EXIT=0
```

**执行命令（最终图谱是否使用 Round 2 标注）**

```powershell
cd H:/ExamGraph && node -e "const g=require('./data/presets/tcpip-routing-2026/graph.json');console.log('pipeline',JSON.stringify(g.pipeline));console.log('r2-34',JSON.stringify(g.edges.find(e=>e.id==='e-n-subnet-mask-n-dhcp-relay-soft')));console.log('hard',g.edges.filter(e=>e.type==='hard').length,'soft',g.edges.filter(e=>e.type==='soft').length);"
```

**真实输出**

```text
pipeline {"promptVersion":"track02-round2-1","models":{},"generatedAt":"2026-12-14"}
r2-34 {"id":"e-n-subnet-mask-n-dhcp-relay-soft","source":"n-subnet-mask","target":"n-dhcp-relay","type":"soft","confidence":0.7,"why":"Arbitration r2-34: DHCP relay needs the subnet boundary as context, but its core mechanism (broadcast, helper address, giaddr) does not perform mask AND. Keep a soft contextual edge, not a hard prerequisite.","evidence":[{"docId":"tcpip-2026-pptx","page":142,"blocks":["sp2","sp25"]}],"origin":"golden"}
hard 41 soft 18
```

**执行命令（10 条无标注边的 `origin`/`confidence`/`why` 核查）**

```powershell
cd H:/ExamGraph && node -e "const g=require('./data/presets/tcpip-routing-2026/graph.json');const ids=['e-n-distance-vector-n-link-state-soft','e-n-next-hop-n-six-steps-hard','e-n-ospf-overview-n-redistribution-hard','e-n-ospf-overview-n-bgp-soft','e-n-ipv4-header-n-ipv6-header-soft','e-n-arp-n-ipv6-nd-soft','e-n-ospf-overview-n-ipv6-routing-soft','e-n-link-state-n-multicast-routing-soft','e-n-ipv4-header-n-mpls-soft','e-n-arp-n-vrrp-soft'];for(const id of ids){const e=g.edges.find(x=>x.id===id);console.log(id,'origin='+e.origin,'conf='+e.confidence,'why='+e.why.slice(0,60));}"
```

**真实输出**

```text
e-n-distance-vector-n-link-state-soft origin=golden conf=0.8 why=Comparing both algorithms clarifies why link-state converges
e-n-next-hop-n-six-steps-hard origin=golden conf=0.95 why=Each step uses next-hop lookup and address resolution.
e-n-ospf-overview-n-redistribution-hard origin=golden conf=0.95 why=The example also uses OSPF as a separate routing domain.
e-n-ospf-overview-n-bgp-soft origin=golden conf=0.8 why=IGP and EGP are contrasted as interior and exterior routing.
e-n-ipv4-header-n-ipv6-header-soft origin=golden conf=0.8 why=Comparing IPv4 and IPv6 headers highlights the simplificatio
e-n-arp-n-ipv6-nd-soft origin=golden conf=0.8 why=ND is the IPv6 counterpart of ARP.
e-n-ospf-overview-n-ipv6-routing-soft origin=golden conf=0.8 why=OSPFv3 mirrors the IPv4 OSPF concepts.
e-n-link-state-n-multicast-routing-soft origin=golden conf=0.8 why=RPF and topology awareness resemble link-state concepts.
e-n-ipv4-header-n-mpls-soft origin=golden conf=0.8 why=MPLS labels sit between the link header and the IP header.
e-n-arp-n-vrrp-soft origin=golden conf=0.8 why=The virtual router answers ARP for the virtual IP address.
```

**判定**：FAIL。分项结论：
1. 声明凭据（声明人 `人工b`、日期 2026-12-14、含「未打开 A 的 Round 2 结果文件」路径、签名 `人工b`）齐备，且与 TRACK-01 的声明不是同一份（TRACK-01 声明在 `data/fixtures/annotation/track01-round1-result.md` §4.1，声明人为「项目负责人」）——这一项成立。按 `qa_template.md` §3.5，不得用 mtime/目录结构推断独立性，因此不对「人工b 是否本人」下否定结论，仅记录：凭据为文本文档，无法机器核验身份。
2. 「可追溯到当前主金标」不成立：59 条边中 39 条只来自 Round 1（29 条类型等于 A 的 Round 1 单方标签，其中 8 条同时等于 B 的，B 侧另有 25 条与图谱不一致），而 Round 1 的 24/49 分歧没有任何仲裁记录；另有 10 条边在 Round 1/Round 2 标注文件中都不存在。
3. `track02-round2-README.md:19` 的「Round 1 的 49 对…不用于最终图谱」与实际图谱不符（49/49 全部作为边存在）。
4. Round 2 独立性存在结构性缺口：20/40 对（= 全部正例）是 Round 1 已标注过的同一批节点对，A 在这些对上的 Round 1 标签全部为 hard/soft，可直接推出 Round 2 的正确答案，而声明人自述曾查看该 Round 1 A 文件。该缺口使 κ=0.95 无法完全归因于本轮独立判断（旁证：B 在 Round 2 对这 20 对 19 对判 prerequisite，唯一例外正是 A 判 not_prerequisite 的 r2-34）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（交付态） | PASS | 同基线独立执行六阶段全绿，原始日志 `.tmp/qa-track02/verify-final.log`：`packages/eval test: Test Files 6 passed (6) / Tests 29 passed (29)`、根 `Test Files 12 passed (12) / Tests 109 passed (109)`、`合计：86 个文件，0 处违规（允许范围：0）`、严格模式正例 `PASS 根 tsconfig 无错误` 与 4 条反例探针全 `PASS`，末尾 `VERIFY_EXIT=0` |
| AC2 规定命令的幂等性（复现性） | **FAIL** | 执行 `pnpm track02:kappa --round2` 后 `pnpm --filter @examgraph/eval test` 退出码 1（`AssertionError: expected undefined to match object { pairId: 'r2-34', final: 'soft' }`，`preset.integration.test.ts:52`）；按 `.tmp/track02/apply-round2.ts:47-49` 同一变换还原 `arbitration` 后退出码 0（`Test Files 6 passed (6) / Tests 29 passed (29)`）。日志：`.tmp/qa-track02/step-a-kappa.log`、`step-a-eval-test.log`、`step-b-restore.log`、`step-b-eval-test.log` |
| 本 feature 的公开契约 | PASS | `@examgraph/eval` 新增导出 `validatePreset/scoreGraph/isPresetInput` 及 4 个类型（`packages/eval/src/index.ts`），为**加法**变更，未改 `CourseGraph`/`Plan`/`Lecture`/`DiagramSpec`；`package.json` 新增 `track02:kappa`、`track02:finalize`、`eval:validate-preset`、`eval:f1` 四个脚本，无依赖项变更 |
| 无密钥入库 | PASS | `Grep` 正则 `(sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|DASHSCOPE_API_KEY|api[_-]?key\s*[:=]\s*['"][^'"]{8,})` 扫 `data/presets`：`No matches found`；扫 `packages/eval/src`：`No matches found` |
| 录制说明（透明性） | 需知悉 | AC2 的规定命令在验收中重写了 `data/fixtures/annotation/track02-round2-kappa.json`（20534 字节、无 `arbitration`）。为保证后续复核者拿到与交付态一致的基线，本验收方用 `.tmp/qa-track02/restore-arbitration.mjs` 按 `.tmp/track02/apply-round2.ts:47-49` 的同一变换把 `arbitration` 重新注入（现文件 21020 字节、顶层键含 `arbitration`）。除该字段外未改动任何文件；源码、测试断言、规格、图谱与题库均未改动 |

## 八、规格疑问

1. **30 道「公开题」的来源口径**
   - 疑问：`examgraph.md` §9.1 要求「30–50 道**公开模拟题**的考点分摊」，§9.2 的映射指标写「**真题**→考点 Top-1/Top-3 命中；抽检 ≥ 50 题」。实测 30 道题在授权课件 `TCPIP_Concepts_and_IP_Routing_2026_enUS.{pptx,pdf}` 中均无出处（`provenance.py` 四条抽样全部 `None`；源 PDF 无试题页），而 `graph.json` 把 `examId` 标为 `final-2026`、`year:2026`，`license.md` 未提及试题来源。
   - 建议：由负责人裁定 30 道题是否属 §8.1 允许的「团队自编模拟题」；若是，请在 `license.md` 与 `data/presets/tcpip-routing-2026/annotation/README.md` 显式标注「题库为团队自编，非课件/真题」，并把 `examId` 从 `final-2026` 改为不暗示来源的标识，避免 `GATE-01` 把它当真值来源误用。
   - 需裁决方：项目负责人。既有裁决查 `docs/handoff.md`。

2. **AC3 的「≥ 50 道映射评测样本」用 QuizItem 是否成立**
   - 疑问：AC3 的 `check` 写「§9.2 映射评测至少 50 道不同题」，而 §9.2 的字面口径是「真题→考点」。本包实测满足 50 道的是学习题库 `QuizItem`（50 题、每题的 `nodeId` 唯一），真正的 ExamQuestion 只有 30 道。两处口径不同。
   - 建议：明确「映射评测样本」是否允许使用 `QuizItem`（学习题本身即带唯一 `nodeId`，可作映射真值）；若允许，把 AC3 的措辞从 §9.2 引用改为直接写明「QuizItem ≥ 50 道不同题且每题的 nodeId 唯一」。
   - 需裁决方：项目负责人。

3. **AC4 备份小课缺源课件与许可文件**
   - 疑问：AC4 判据仅为「第二份 `graph.json` 存在且校验通过」，实测通过；但 `data/presets/public-health-surveillance/` 只有 `graph.json` 与 `quiz.json`，`docs[0].pages=58` 与 `sha256=8e0827…c3c2` 无法用仓库内文件核验，也没有该课的 `license.md`（仅 `graph.license="Public-Domain"`）。若后续要拿它做「防过拟合」复核，仍需源课件。
   - 建议：补 `source/` 与 `license.md`，或在 `feature_list.json` 的 AC4 中明确「备份小课不要求随仓库附源课件」。
   - 需裁决方：项目负责人。

4. **AC5 对「同一批节点对跨轮次重叠」的独立性口径**
   - 疑问：`qa_template.md` §3.5 要求声明「标注前未打开 A 结果文件」，但未规定「B 在更早轮次看过 A 对**同一批节点对**的标签」时如何处理。本包 Round 2 的全部 20 个正例都属这种情形。
   - 建议：在 §3.5 增补一条——新一轮的候选对若与旧轮次重叠，且旧轮次中 A 的标签可由 B 阅见，则该轮 κ 不得计入重叠对；或要求重叠对数量为 0。
   - 需裁决方：项目负责人。

## 九、结论摘要

AC1/AC2/AC3/AC4 四条 AC 均以原文输出通过：主金标 8 章 178 页、双格式逐页内容等价（Jaccard 0.9045）、hard∪soft 无环、κ=0.95（40 对、1 分歧）、50 题覆盖 50 节点、30 道公开题+50 道映射样本、备份小课 58 页校验通过。**AC5 判 FAIL**：最终图谱 59 条边中仅 20 条来自 Round 2，39 条来自已宣布废弃的 Round 1（24/49 分歧未仲裁，含 10 条完全无标注的边），与 `track02-round2-README.md:19` 的「Round 1 不用于最终图谱」自相矛盾；Round 2 的 20 个正例又全部是声明人已见过 A 标签的旧节点对，独立性无法成立。另检出 P1 复现性缺陷：`pnpm track02:kappa --round2` 会抹掉 `arbitration` 字段并让 `pnpm verify` 变红（交付态本身 `VERIFY_EXIT=0`）。下一步：按 §五 方案 A 补齐边级标注与仲裁、按方案 B 让 kappa 归档可由仓库内命令重建，再开 round 2 复验 AC1/AC2/AC5 与附加检查。
