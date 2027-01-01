# 验收报告 · TRACK-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | TRACK-02 |
| feature_title | 完成主金标课程的 graph.json 与 quiz.json（人工校对），作为全项目评估基准与阈值校准数据（track=evaluation，P0/L0） |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-14 / T5** |
| 报告生成时间 | 2026-12-14 22:11 |
| 代码基线 | HEAD `42ff02c`（`docs: 归档 MEDIA-04 / WEB-01 验收与状态`）+ 工作区未提交的 TRACK-02 候选变更（`data/presets/`、`data/fixtures/annotation/`、`packages/eval/src/`、`scripts/track02-*`、`package.json`、`docs/handoff.md`、`qa_reports/INDEX.md` 等），以工作区当前内容为准 |
| 验收方 | QA-TRACK02-r3（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `eval:validate-preset` 对主金标返回 `ok:true`（docs=2、chapters=8、nodes=50、edges=59、exams=50、quizItems=50）；PyMuPDF+python-pptx 独立逐页比较 178/178 页，mean_jaccard=0.9045、mean_containment=0.9998、below_0.5=0；独立 Kahn 检查 hard∪soft `is_dag=true`、权重和 100；PPTX/PDF SHA-256 与 `graph.docs` 及 `license.md` 一致；docparse 对 graph 节点/边证据块校验 0 处无效引用（证据见 §六 AC1） |
| AC2 | PASS | `pnpm track02:kappa --round3` 输出 `pairs=40 / kappa=0.8901098901098901 / pass=true / disagreements=2`，排除 7 个暴露 pair 的 33 对独立 κ=0.8690476190476192；`--round2` 输出 `pairs=40 / kappa=0.95 / disagreements=1`；独立从原始 A/B 重算的 p₀/pₑ/κ 与脚本一致。Round 1 的 κ=0.0539 属历史失败试标，按既有口径不作为 AC2 通过证据（证据见 §六 AC2） |
| AC3 | PASS | QuizItem 50 道、50 个不同 ID，覆盖 50/50 节点（每节点恰好 1 题），题型 single_choice 26 / true_false 17 / numeric_fill 7 且 7 道数值题均带容差；ExamQuestion 50 道不同题（`exam-01`…`exam-50`，distinct IDs/texts 均 50），全部 `examId=mock-2026`，题内分摊 share 合计均为 1.00 且 nodeId 均存在；`track02-mapping-eval.json` 50 题逐题含 gold 分摊与来源页，与 graph 逐项 0 差异，50 题均有非空 sourcePages 且在 1–178 内、均落在对应 gold 节点 pageSpan 内；`track02-exam-questions-b.csv` 50 行（证据见 §六 AC3） |
| AC4 | PASS | 备份小课 `data/presets/public-health-surveillance/graph.json` 存在且 `validatePreset` 返回 `ok:true`（docs=1、chapters=1、nodes=12、edges=12、quizItems=12），其 `docs[0].pages=58`（约 60 页）；`docs<2` warning 与备份定位一致（证据见 §六 AC4） |
| AC5 | PASS | 按负责人 2026-12-14 裁决核对：Round 2/3 B 声明含声明人 `人工b`、日期 2026-12-14 与原文，未复用 TRACK-01 声明；Round 1 缺独立声明与 B 曾查看 Round 1 A 文件的结构性缺口已如实记入 `docs/handoff.md:428` 遗留；双方原始标注按 49/40/40 行分轮归档；Round 1 的 25 条仲裁覆盖全部 24 处分歧（另含 p-35），Round 2 分歧 `r2-34=soft`，Round 3 的 15 条仲裁/强度记录与 7 个暴露 pair 排除；当前 59 条 hard/soft 边 46 条追溯 Round 1、13 条追溯 Round 3，untraced=0；被删除/被排除的边均未入图（证据见 §六 AC5） |

> 附加检查：同基线 `pnpm verify` 六阶段全绿、退出码 0；`pnpm schema:check` 32 份 schema 一致、退出码 0；公开契约均为加法变更；ADR-3 边界 86 文件 0 违规；无密钥入库；三条 `track02:kappa` 命令复跑后 κ/标注归档 SHA-256 不变且 `packages/eval` 测试 32 条全过（详见 §七）。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL/BLOCKED 项。按预期与实际对照：

- **AC1**：预期同源 6–8 章、120–180 页 PPTX/PDF、授权与图谱齐备、hard∪soft 为 DAG；实际 8 章、178 页双格式逐页内容等价、CC0 1.0 `license.md` 五项要素与文件哈希一致、50 节点/59 边/权重和 100、hard∪soft DAG 通过、证据块 0 处无效。
- **AC2**：预期标注脚本输出 κ≥0.70；实际 Round 3 全量 κ=0.8901098901098901（40 对、2 分歧、pass=true），排除 7 个受限对后 33 对 κ=0.8690476190476192；Round 2 κ=0.95（40 对、1 分歧）。Round 1 κ=0.0539、pass=false 是已如实留档的历史失败试标，按 Round 2 既有验收口径与负责人对 Round 1 的接受现状裁决，不作为 AC2 的通过证据。
- **AC3**：预期每节点有学习题、公开题 30–50 道标注与 ≥50 道映射评测样本各有清单；实际 QuizItem 50 题覆盖 50/50 节点，ExamQuestion 50 道不同题且逐题分摊合法、`examId` 统一 `mock-2026`，映射评测清单 50 道不同题含 gold/来源页/来源许可声明，团队自编、非来源课件或真题的说明已写入 `license.md` 与 `annotation/README.md`。
- **AC4**：预期第二份小课 graph.json 存在且校验通过；实际 `public-health-surveillance` 校验 `ok:true`、58 页。
- **AC5**：预期按 `qa_template.md` §3.5 查验声明人/日期/原文、双方原始标注与分歧仲裁，并核对负责人裁决的遗留记录；实际 Round 2 声明含「标注前未打开 A 的 Round 2 结果文件」原文，Round 3 声明如实披露提前看到 A 的前 7 条并按裁决将 7 对排除于独立 κ 与入图依据，Round 1 缺声明及 B 曾查看 Round 1 A 文件的结构性缺口已如实记入 `docs/handoff.md` §十一，46 条 Round 1 边与 13 条 Round 3 边均有仲裁/双人标签或逐条仲裁可追溯，且未复用 TRACK-01 试标声明。

## 四、复现步骤

> 环境：Windows 11 / Git Bash / Node v22.20.0 / pnpm 11.1.3 / Python 3.13.9 / PyMuPDF 1.27.2.3 / python-pptx 1.0.2；仓库根 `H:/ExamGraph`。
> 说明：本轮验收只创建了报告 `qa_reports/TRACK-02-round3.md`、临时只读分析脚本 `.tmp/qa-track02-r3/*.mjs`（`ac1-evidence`、`kappa-independent`、`ac3-audit`、`ac3-original30`、`ac3-sourcepages-span`、`ac5-audit`）与日志 `.tmp/qa-track02-r3/*.log`；未修改源码、测试断言、规格、图谱或题库。`pnpm track02:kappa*` 会重写三份 κ JSON 并复制 A/B 归档；本轮实测重跑前后 SHA-256 完全一致。

```bash
cd H:/ExamGraph
pnpm install

# 0) 基线与环境
git rev-parse HEAD
git status -sb
node -v && pnpm -v && python --version

# 1) AC1：主金标 schema + 图级约束
pnpm eval:validate-preset --graph data/presets/tcpip-routing-2026/graph.json --quiz data/presets/tcpip-routing-2026/quiz.json

# 2) AC1：独立双格式同页等价性（PyMuPDF + python-pptx，不用仓库内 docparse）
python -c 'import fitz,pptx,pathlib,re; root=pathlib.Path("data/presets/tcpip-routing-2026/source"); pdf=fitz.open(root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf"); pres=pptx.Presentation(str(root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx")); tok=lambda s:set(re.findall(r"[\w]+",s.lower())); vals=[]; low=[]; zero=[]
for i,(slide,page) in enumerate(zip(pres.slides,pdf),1):
 parts=[]
 for sh in slide.shapes:
  if getattr(sh,"has_text_frame",False) and sh.text.strip(): parts.append(sh.text)
  if getattr(sh,"has_table",False): parts.extend(cell.text for row in sh.table.rows for cell in row.cells)
 a=tok(" ".join(parts)); b=tok(page.get_text()); j=len(a&b)/len(a|b) if a|b else 1; c=len(a&b)/len(a) if a else 1; vals.append((j,c))
 if j<.5: low.append((i,round(j,4),len(a),len(b)))
 if not a: zero.append(i)
print("pptx_slides",len(pres.slides)); print("pdf_pages",len(pdf)); print("pages_compared",len(vals)); print("mean_jaccard",round(sum(x for x,y in vals)/len(vals),4)); print("mean_containment",round(sum(y for x,y in vals)/len(vals),4)); print("below_0.5",len(low),low[:10]); print("zero_pptx_tokens",len(zero),zero[:10])'

# 3) AC1：独立拓扑检查、权重与源文件元数据/哈希/证据块
node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")),nodes=new Set(g.nodes.map(n=>n.id)),ind=new Map(g.nodes.map(n=>[n.id,0])),adj=new Map(g.nodes.map(n=>[n.id,[]]));for(const e of g.edges)if(e.type!=="related"){adj.get(e.source).push(e.target);ind.set(e.target,ind.get(e.target)+1)}const q=[...ind].filter(([,n])=>n===0).map(([id])=>id);let seen=0;while(q.length){const u=q.pop();seen++;for(const v of adj.get(u)){ind.set(v,ind.get(v)-1);if(ind.get(v)===0)q.push(v)}}console.log("chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"hard",g.edges.filter(e=>e.type==="hard").length,"soft",g.edges.filter(e=>e.type==="soft").length,"related",g.edges.filter(e=>e.type==="related").length);console.log("hard_soft_dag",seen===nodes.size,"topological_nodes",seen,"unknown_endpoints",g.edges.filter(e=>!nodes.has(e.source)||!nodes.has(e.target)).length,"weights_sum",g.nodes.reduce((s,n)=>s+n.weight.value,0))'
python -c 'import hashlib,pathlib,pptx,fitz; root=pathlib.Path("data/presets/tcpip-routing-2026/source"); p=root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx"; f=root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf"; prs=pptx.Presentation(str(p)); pdf=fitz.open(f); print("title",prs.core_properties.title); print("author",prs.core_properties.author); print("pptx_pages",len(prs.slides)); print("pdf_pages",len(pdf)); print("pptx_sha256",hashlib.sha256(p.read_bytes()).hexdigest()); print("pdf_sha256",hashlib.sha256(f.read_bytes()).hexdigest()); print("license_exists",(p.parent.parent/"license.md").exists())'
node .tmp/qa-track02-r3/ac1-evidence.mjs
python -c 'import pathlib,sys;sys.stdout.reconfigure(encoding="utf-8");print(pathlib.Path("data/presets/tcpip-routing-2026/license.md").read_text(encoding="utf-8"),end="")'

# 4) AC2：三轮 κ（Round 1 历史失败轮预期退出码 1）
sha256sum data/fixtures/annotation/track02-kappa.json data/fixtures/annotation/track02-round2-kappa.json data/fixtures/annotation/track02-round3-kappa.json > .tmp/qa-track02-r3/kappa-before.sha256
pnpm track02:kappa; echo "R1_EXIT=$?"
pnpm track02:kappa --round2; echo "R2_EXIT=$?"
pnpm track02:kappa --round3; echo "R3_EXIT=$?"
sha256sum data/fixtures/annotation/track02-kappa.json data/fixtures/annotation/track02-round2-kappa.json data/fixtures/annotation/track02-round3-kappa.json > .tmp/qa-track02-r3/kappa-after.sha256
diff -u .tmp/qa-track02-r3/kappa-before.sha256 .tmp/qa-track02-r3/kappa-after.sha256 && echo "HASHES_IDENTICAL"
node .tmp/qa-track02-r3/kappa-independent.mjs

# 5) AC3：QuizItem / ExamQuestion / 映射评测清单
node .tmp/qa-track02-r3/ac3-audit.mjs
node .tmp/qa-track02-r3/ac3-original30.mjs
rg -n "团队自编|mock-2026|不是来源课件" data/presets/tcpip-routing-2026/license.md data/presets/tcpip-routing-2026/annotation/README.md
node .tmp/qa-track02-r3/ac3-sourcepages-span.mjs

# 6) AC4：备份小课
pnpm eval:validate-preset --graph data/presets/public-health-surveillance/graph.json --quiz data/presets/public-health-surveillance/quiz.json
node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/public-health-surveillance/graph.json","utf8")),q=JSON.parse(fs.readFileSync("data/presets/public-health-surveillance/quiz.json","utf8"));console.log("courseId",g.courseId,"docs",g.docs.length,"pages",g.docs.map(x=>x.pages).join(","),"chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"quizItems",q.length);console.log("graph_exists",fs.existsSync("data/presets/public-health-surveillance/graph.json"));console.log("license_exists",fs.existsSync("data/presets/public-health-surveillance/license.md"));console.log("source_dir_exists",fs.existsSync("data/presets/public-health-surveillance/source"))'

# 7) AC5：声明、遗留记录、原始标注、仲裁与金标可追溯性
bash -c 'cat data/fixtures/annotation/track02-annotator-b-declaration.md; echo; cat data/fixtures/annotation/track02-round3-annotator-b-declaration.md; ls data/fixtures/annotation/track02-round1-annotator-b-declaration.md 2>&1; sed -n "70,77p" data/fixtures/annotation/track01-round1-result.md; grep -n "Round 1 凭据" docs/handoff.md'
node .tmp/qa-track02-r3/ac5-audit.mjs

# 8) 附加检查：集成测试、schema 一致性、全量 verify、密钥扫描
pnpm --filter @examgraph/eval exec vitest run src/preset.integration.test.ts --reporter=verbose
pnpm schema:check
RG_NO_MATCH=1
rg -n --hidden -g '!**/*.pptx' -g '!**/*.pdf' -g '!**/node_modules/**' -g '!**/.git/**' 'sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|DASHSCOPE_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY' data/presets packages/eval/src scripts/track02-kappa.ts scripts/track02-finalize.ts; echo "RG_EXIT=$?"
pnpm verify; echo "VERIFY_EXIT=$?"
```

> 说明：以上脚本中 `ac1-evidence.mjs`、`kappa-independent.mjs`、`ac3-sourcepages-span.mjs`、`ac3-audit.mjs`、`ac5-audit.mjs` 均为只读审计脚本，保存于工作区 `.tmp/qa-track02-r3/`；其输出对应本轮独立检查结果，另存同名日志 `.tmp/qa-track02-r3/*.log`。

**复现稳定性**：每次必现（静态确定性数据与计算，无随机、无网络）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,quiz.json,license.md,source/}`、`data/presets/tcpip-routing-2026/annotation/`、`data/fixtures/annotation/track02-*`、`data/presets/public-health-surveillance/{graph.json,quiz.json}`。

## 五、解决方案

**无需修复（全部 AC 达成，且负责人 2026-12-14 对 AC3/AC5 的裁决已落实）。**

- 本轮无 FAIL/BLOCKED，故无代码/数据修复方案。后续流程动作：父 Agent 归档本报告，更新 `qa_reports/INDEX.md` 与 `feature_list.json` 中 TRACK-02 状态，并按 feature 规范提交。
- 非阻塞、可选整理项（不改变本轮判定，见 §八）：修正 `track02-mapping-eval.json` / `track02-exam-round3-additions.json` 中 `authorization` 的 `../../../license.md` 相对路径（从文件所在目录无法解析到实际 `data/presets/tcpip-routing-2026/license.md`），或改为仓库根相对路径；修正 Round 2 README 中「25 对双方标签一致直接采用」的计数措辞（p-35 为一致 hard 但按仲裁沿用 soft）；可选把 `track02-exam-questions-b.csv` 的首列名 `examId` 改为 `questionId` 以免与图谱 `examId: mock-2026` 混淆；可选在 `annotation/README.md` 增加一处到 `docs/handoff.md` §十一 Round 1 遗留裁决的交叉引用。
- **验收复跑清单**：若未来改动仍在 `data/presets/tcpip-routing-2026/` 金标数据、映射清单或 `data/fixtures/annotation/` 归档，需重跑 AC1–AC5 及 `pnpm verify`；仅改动上述可选文档说明时，重跑 `pnpm verify` 即可。

## 六、证据附录

### AC1

**执行命令**

```bash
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
    "exams": 50,
    "quizItems": 50
  },
  "errors": [],
  "warnings": []
}
EXIT=0
```

**执行命令（独立双格式逐页等价性，PyMuPDF + python-pptx）**

```bash
cd H:/ExamGraph && python -c 'import fitz,pptx,pathlib,re; root=pathlib.Path("data/presets/tcpip-routing-2026/source"); pdf=fitz.open(root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf"); pres=pptx.Presentation(str(root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx")); tok=lambda s:set(re.findall(r"[\w]+",s.lower())); vals=[]; low=[]; zero=[]
for i,(slide,page) in enumerate(zip(pres.slides,pdf),1):
 parts=[]
 for sh in slide.shapes:
  if getattr(sh,"has_text_frame",False) and sh.text.strip(): parts.append(sh.text)
  if getattr(sh,"has_table",False): parts.extend(cell.text for row in sh.table.rows for cell in row.cells)
 a=tok(" ".join(parts)); b=tok(page.get_text()); j=len(a&b)/len(a|b) if a|b else 1; c=len(a&b)/len(a) if a else 1; vals.append((j,c))
 if j<.5: low.append((i,round(j,4),len(a),len(b)))
 if not a: zero.append(i)
print("pptx_slides",len(pres.slides)); print("pdf_pages",len(pdf)); print("pages_compared",len(vals)); print("mean_jaccard",round(sum(x for x,y in vals)/len(vals),4)); print("mean_containment",round(sum(y for x,y in vals)/len(vals),4)); print("below_0.5",len(low),low[:10]); print("zero_pptx_tokens",len(zero),zero[:10])'
```

**真实输出**

```text
pptx_slides 178
pdf_pages 178
pages_compared 178
mean_jaccard 0.9045
mean_containment 0.9998
below_0.5 0 []
zero_pptx_tokens 0 []
EXIT=0
```

**执行命令（独立 Kahn 拓扑、权重和、端点）**

```bash
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")),nodes=new Set(g.nodes.map(n=>n.id)),ind=new Map(g.nodes.map(n=>[n.id,0])),adj=new Map(g.nodes.map(n=>[n.id,[]]));for(const e of g.edges)if(e.type!=="related"){adj.get(e.source).push(e.target);ind.set(e.target,ind.get(e.target)+1)}const q=[...ind].filter(([,n])=>n===0).map(([id])=>id);let seen=0;while(q.length){const u=q.pop();seen++;for(const v of adj.get(u)){ind.set(v,ind.get(v)-1);if(ind.get(v)===0)q.push(v)}}console.log("chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"hard",g.edges.filter(e=>e.type==="hard").length,"soft",g.edges.filter(e=>e.type==="soft").length,"related",g.edges.filter(e=>e.type==="related").length);console.log("hard_soft_dag",seen===nodes.size,"topological_nodes",seen,"unknown_endpoints",g.edges.filter(e=>!nodes.has(e.source)||!nodes.has(e.target)).length,"weights_sum",g.nodes.reduce((s,n)=>s+n.weight.value,0))'
```

**真实输出**

```text
chapters 8 nodes 50 edges 59 hard 42 soft 17 related 0
hard_soft_dag true topological_nodes 50 unknown_endpoints 0 weights_sum 100
EXIT=0
```

**执行命令（源文件元数据/哈希与 license 存在性）**

```bash
cd H:/ExamGraph && python -c 'import hashlib,pathlib,pptx,fitz; root=pathlib.Path("data/presets/tcpip-routing-2026/source"); p=root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx"; f=root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf"; prs=pptx.Presentation(str(p)); pdf=fitz.open(f); print("title",prs.core_properties.title); print("author",prs.core_properties.author); print("pptx_pages",len(prs.slides)); print("pdf_pages",len(pdf)); print("pptx_sha256",hashlib.sha256(p.read_bytes()).hexdigest()); print("pdf_sha256",hashlib.sha256(f.read_bytes()).hexdigest()); print("license_exists",(p.parent.parent/"license.md").exists())'
```

**真实输出**

```text
title TCP/IP: Concepts and IP Routing (2026 edition)
author Rodolfo Nützmann
pptx_pages 178
pdf_pages 178
pptx_sha256 f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e
pdf_sha256 7e489d6dfb33352c6efa79ae580e2a01536cba62144cc8d43ba9bd8f095b01a7
license_exists True
EXIT=0
```

**执行命令（`license.md` 原文与图谱 docs/证据块核对）**

```bash
cd H:/ExamGraph && python -c 'import pathlib,sys;sys.stdout.reconfigure(encoding="utf-8");print(pathlib.Path("data/presets/tcpip-routing-2026/license.md").read_text(encoding="utf-8"),end="")'
cd H:/ExamGraph && node -e "const fs=require('fs');(async()=>{const g=JSON.parse(fs.readFileSync('data/presets/tcpip-routing-2026/graph.json','utf8'));for(const d of g.docs)console.log('graph_doc',d.docId,d.kind,'pages='+d.pages,'sha256='+d.sha256);const {parsePptx}=await import('./packages/docparse/dist/index.js');const bytes=fs.readFileSync('data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx');const doc=parsePptx(new Uint8Array(bytes),{docId:'tcpip-2026-pptx'});const pageBlocks=new Map(doc.pages.map(p=>[p.page,new Set(p.blocks.map(b=>b.id))]));let bad=[];for(const e of g.edges){for(const ev of e.evidence){const ids=pageBlocks.get(ev.page);if(!ids){bad.push([e.id,'page',ev.page]);continue;}for(const b of ev.blocks)if(!ids.has(b))bad.push([e.id,ev.page,b]);}}for(const n of g.nodes){for(const ev of n.evidence){const ids=pageBlocks.get(ev.page);if(!ids){bad.push([n.id,'page',ev.page]);continue;}for(const b of ev.blocks)if(!ids.has(b))bad.push([n.id,ev.page,b]);}}console.log('parsed_pptx_pages',doc.pages.length,'invalid_evidence_refs',bad.length,JSON.stringify(bad));})().catch(e=>{console.error(e);process.exit(1)});"
```

**真实输出**

```text
# 许可与来源 · TCP/IP: Concepts and IP Routing（2026 版）

- **课程**：TCP/IP: Concepts and IP Routing（2026 edition，US English）
- **作者**：Rodolfo Nützmann
- **来源页面**：<https://ronutz.com/en/materials/tcpip-concepts-and-ip-routing/>
- **文件直链**：<https://ronutz.com/materials/tcpip-concepts-and-ip-routing/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx>
- **许可**：**CC0 1.0 Universal**（公有领域奉献）—— <https://creativecommons.org/publicdomain/zero/1.0/>
- **许可声明原文（来源页面，逐字）**："Offered under CC0 1.0 Universal. You can copy, modify, translate, distribute and teach with this course, commercially or not, without asking permission."
- **署名与非背书**：作者表示署名「appreciated, never required」；本包仍保留作者与来源。ExamGraph 与作者无关联，本包入库不代表作者背书。
- **AI 条款核查（2026-12-14）**：来源页面与 CC0 1.0 许可未含禁止生成式 AI 摄取、训练或再分发的条款；本包仅作为 ExamGraph 预置课程与离线评估金标使用。
- **文件**：`source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`
- **字节数 / SHA-256**：803,767 字节；`f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e`（与来源页面公布值一致）
- **规模**：178 页幻灯片；178 页演讲者备注；0 隐藏页；92 个表格；0 张位图（图示为原生可编辑形状）
- **改动**：未改动源 PPTX。ExamGraph 仅新增本许可说明、图谱/题库金标、讲义抽样与评估元数据；PDF 由同一 PPTX 经 LibreOffice 导出，用于验证解析等价性。
- **题库与映射评测样本**：`quiz.json` 的 50 道学习题与 `graph.json` 的 50 道公开模拟题（`examId: mock-2026`，`exam-01`…`exam-50`）均为团队自编模拟题，依据本课 CC0 1.0 内容编写，不是来源课件或闭卷真题；逐题 gold 考点分摊与来源页清单见 `annotation/track02-mapping-eval.json`。
- **入库日期**：2026-12-14
- **用途**：TRACK-02 主金标课程（§9.1），供图谱、题库、映射与讲义质量评估使用。
EXIT=0

graph_doc tcpip-2026-pptx pptx pages=178 sha256=f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e
graph_doc tcpip-2026-pdf pdf pages=178 sha256=7e489d6dfb33352c6efa79ae580e2a01536cba62144cc8d43ba9bd8f095b01a7
parsed_pptx_pages 178 invalid_evidence_refs 0 []
EXIT=0
```

**判定**：**PASS**。8 章（6–8 范围内）、178 页（120–180 范围内）、双格式各 1 份且逐页内容等价、`license.md` 五项要素齐备且文件哈希与 `graph.docs` 一致、hard∪soft 无环且权重和 100、图谱全部节点/边证据块可解析命中。

### AC2

**执行命令（Round 3 κ）**

```bash
cd H:/ExamGraph && pnpm track02:kappa --round3; echo "R3_EXIT=$?"
```

**真实输出**

```text
$ tsx scripts/track02-kappa.ts "--round3"
{
  "pairs": 40,
  "observedAgreement": 0.95,
  "expectedAgreement": 0.545,
  "kappa": 0.8901098901098901,
  "pass": true,
  "disagreements": 2,
  "output": "data\\fixtures\\annotation\\track02-round3-kappa.json"
}
R3_EXIT=0
```

**执行命令（Round 2 κ）**

```bash
cd H:/ExamGraph && pnpm track02:kappa --round2; echo "R2_EXIT=$?"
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
R2_EXIT=0
```

**执行命令（Round 1 历史轮；脚本因 `pass:false` 按设计退出 1）**

```bash
cd H:/ExamGraph && pnpm track02:kappa; echo "R1_EXIT=$?"
```

**真实输出**

```text
$ tsx scripts/track02-kappa.ts
{
  "pairs": 49,
  "observedAgreement": 0.5102040816326531,
  "expectedAgreement": 0.4822990420658059,
  "kappa": 0.053901850362027354,
  "pass": false,
  "disagreements": 24,
  "output": "data\\fixtures\\annotation\\track02-kappa.json"
}
[ELIFECYCLE] Command failed with exit code 1.
R1_EXIT=1
```

**执行命令（独立按原始 A/B 重算 κ，不调用仓库 kappa.ts；并核对重跑后归档哈希稳定）**

```bash
cd H:/ExamGraph && node .tmp/qa-track02-r3/kappa-independent.mjs
cd H:/ExamGraph && diff -u .tmp/qa-track02-r3/kappa-before.sha256 .tmp/qa-track02-r3/kappa-after.sha256 && echo "HASHES_IDENTICAL"
```

**真实输出**

```text
r1 {"n":49,"po":0.5102040816326531,"pe":0.4822990420658059,"k":0.053901850362027354}
r2 {"n":40,"po":0.975,"pe":0.5,"k":0.95}
r3 {"n":40,"po":0.95,"pe":0.545,"k":0.8901098901098901}
r3_clean {"n":33,"po":0.9393939393939394,"pe":0.5371900826446281,"k":0.8690476190476192}
HASHES_IDENTICAL
```

（注：`kappa-independent.mjs` 从 `data/fixtures/annotation/track02*-annotator-{a.json,b.csv}` 自算混淆矩阵与 Cohen κ，输出上面四行；`sha256sum` 前/后清单见 `.tmp/qa-track02-r3/kappa-before.sha256` 与 `kappa-after.sha256`，三份 κ JSON 哈希分别为 `8b3733d4…`、`11e614cb…`、`97ca9914…`，A/B 归档与预设源 CSV 哈希前后不变。）

**判定**：**PASS**。Round 3 全量 40 对 κ=0.8901098901098901、排除 7 个暴露 pair 后 33 对独立 κ=0.8690476190476192，均 ≥0.70；Round 2 κ=0.95、1 处分歧（`r2-34` 已仲裁为 soft）；分歧项计数分别为 2 与 1。Round 1 κ=0.0539、24 分歧、pass=false 为历史失败试标，已如实留档，不作为本 AC 通过依据。

### AC3

**执行命令（QuizItem 覆盖 / ExamQuestion 分摊 / 映射评测清单 / 来源页与许可说明）**

```bash
cd H:/ExamGraph && node .tmp/qa-track02-r3/ac3-audit.mjs
```

**真实输出**

```text
QuizItem_count 50 distinct_ids 50
QuizItem_node_denominator 50 covered 50 uncovered []
QuizItem_nodes_with_not_1_item []
QuizItem_qtypes {"single_choice":26,"true_false":17,"numeric_fill":7} numeric_fill_with_tolerance true
ExamQuestion_count 50 distinct_ids 50 distinct_texts 50
ExamQuestion_ids exam-01,exam-02,exam-03,exam-04,exam-05,exam-06,exam-07,exam-08,exam-09,exam-10,exam-11,exam-12,exam-13,exam-14,exam-15,exam-16,exam-17,exam-18,exam-19,exam-20,exam-21,exam-22,exam-23,exam-24,exam-25,exam-26,exam-27,exam-28,exam-29,exam-30,exam-31,exam-32,exam-33,exam-34,exam-35,exam-36,exam-37,exam-38,exam-39,exam-40,exam-41,exam-42,exam-43,exam-44,exam-45,exam-46,exam-47,exam-48,exam-49,exam-50
ExamQuestion_examIds ["mock-2026"]
ExamQuestion_allocation_share_errors 0
ExamQuestion_unknown_nodeIds 0
ExamQuestion_per_item_alloc_counts exam-01:2 exam-02:1 exam-03:2 exam-04:2 exam-05:1 exam-06:2 exam-07:1 exam-08:1 exam-09:1 exam-10:2 exam-11:1 exam-12:2 exam-13:2 exam-14:2 exam-15:2 exam-16:1 exam-17:2 exam-18:4 exam-19:2 exam-20:2 exam-21:2 exam-22:2 exam-23:2 exam-24:2 exam-25:2 exam-26:2 exam-27:1 exam-28:2 exam-29:1 exam-30:2 exam-31:1 exam-32:2 exam-33:1 exam-34:1 exam-35:1 exam-36:2 exam-37:1 exam-38:1 exam-39:1 exam-40:1 exam-41:2 exam-42:1 exam-43:2 exam-44:1 exam-45:1 exam-46:2 exam-47:2 exam-48:2 exam-49:1 exam-50:2
MappingManifest_questionCount 50 distinctQuestionCount 50 entries 50
MappingManifest_distinct_ids 50 distinct_texts 50
MappingManifest_vs_graph_mismatches 0 missing_sourcePages 0 sourcePages_out_of_range 0
MappingManifest_provenance team-authored mock questions derived from the CC0 1.0 course content; not source slides or a closed-book exam
MappingManifest_authorization course CC0 1.0 Universal + team-original questions; see ../../../license.md
ExamQuestionsB_csv_rows 50 header examId,questionNo,text,nodeIds,confidence,comment
EXIT=0
```

**执行命令（50 题来源页均在对应 gold 节点 pageSpan 内 / 许可与标注说明）**

```bash
cd H:/ExamGraph && node -e "const fs=require('fs');const g=JSON.parse(fs.readFileSync('data/presets/tcpip-routing-2026/graph.json','utf8'));const me=JSON.parse(fs.readFileSync('data/presets/tcpip-routing-2026/annotation/track02-mapping-eval.json','utf8'));const nodes=new Map(g.nodes.map(n=>[n.id,n]));const outside=[];const unsorted=[];for(const x of me.questions){const allowed=new Set();for(const a of x.gold){const n=nodes.get(a.nodeId);for(let p=n.pageSpan.from;p<=n.pageSpan.to;p++)allowed.add(p);}const bad=x.sourcePages.filter(p=>!allowed.has(p));if(bad.length)outside.push([x.id,bad]);if(!x.sourcePages.every((p,i,a)=>i===0||p>a[i-1]))unsorted.push(x.id);}console.log('sourcePages_outside_gold_node_pageSpans',JSON.stringify(outside));console.log('unsorted_or_duplicate_sourcePages',JSON.stringify(unsorted));"
cd H:/ExamGraph && rg -n "团队自编|mock-2026|不是来源课件" data/presets/tcpip-routing-2026/license.md data/presets/tcpip-routing-2026/annotation/README.md
```

**真实输出**

```text
sourcePages_outside_gold_node_pageSpans []
unsorted_or_duplicate_sourcePages []
data/presets/tcpip-routing-2026/license.md:15:- **题库与映射评测样本**：`quiz.json` 的 50 道学习题与 `graph.json` 的 50 道公开模拟题（`examId: mock-2026`，`exam-01`…`exam-50`）均为团队自编模拟题，依据本课 CC0 1.0 内容编写，不是来源课件或闭卷真题；逐题 gold 考点分摊与来源页清单见 `annotation/track02-mapping-eval.json`。
data/presets/tcpip-routing-2026/annotation/README.md:40:- 依据负责人 2026-12-14 裁决与 TRACK-02 round 2 复验报告，在原有 30 道基础上追加 20 道团队自编模拟题（`exam-31`…`exam-50`），公开模拟题与映射评测样本合计 **50 道不同题**。
data/presets/tcpip-routing-2026/annotation/README.md:41:- 50 道题均为团队自编模拟题，依据本课 CC0 1.0 内容编写，不是来源课件或闭卷真题；`examId` 统一为 `mock-2026`，来源与许可声明见 [license.md](../license.md)。
EXIT=0
```

**执行命令（30 道原题的 B 原始标注/仲裁与图谱节点分摊核对）**

```bash
cd H:/ExamGraph && node .tmp/qa-track02-r3/ac3-original30.mjs
```

**真实输出**

```text
exam_arbitration {"questions":30,"agreed":12,"arbitrated":18,"decisions":18}
arbitrated_covered 18 mismatches []
EXIT=0
```

**执行命令（抽样核对来源页确为课件原文主题，新增题来源页示例）**

```bash
cd H:/ExamGraph && python -c '
import sys,fitz
sys.stdout.reconfigure(encoding="utf-8")
pdf=fitz.open("data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf")
for p in [93,115,142,147,154,159,167,173]:
    t=" ".join(pdf[p-1].get_text().split())
    print(f"p{p}: {t[:150]}")
'
```

**真实输出**

```text
p93: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition ARP in 2026: gratuitous ARP, cache, security and IPv6 UPDATED Gratuitous ARP • A hos
p115: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition Route redistribution (1 of 3): two routing domains RIP domain EIGRP domain R1 R2 R3 
p142: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition IP broadcast handling: the DHCP problem Cli no address (0.0.0.0) 172.16.20.0/24 R1 E
p147: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition Why IPv6: from 'IPng' (1995) to RFC 8200 (2017) UPDATED Year Milestone 1992 to 1994 
p154: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition IPv6 routing IGP / EGP IPv6 Notes RIP RIPng, RFC 2080 UDP 521, ff02::9; same limitat
p159: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition Multicast: one sender, many receivers Unicast • 1 → 1 • N copies for N receivers Bro
p167: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition RSVP: resource reservation (and what is left of it) LEGACY Tx sender R1 R2 merge R3 
p173: TCP/IP: Concepts and IP Routing | Rodolfo Nützmann | 2026 Edition VRRP: default gateway redundancy UPDATED The problem • Hosts have one default gatewa
EXIT=0
```

**判定**：**PASS**。QuizItem 与 ExamQuestion 两类 ID、数量与分母分列且均齐备：学习题 50 题 100% 覆盖 50 个节点（每节点恰好 1 题）、三种题型齐备且数值题均带容差；公开模拟题/映射评测样本为 50 道不同 ExamQuestion（`exam-01`…`exam-50`，`examId=mock-2026`），逐题 gold 分摊 sum=1、nodeId 合法，`track02-mapping-eval.json` 50 道不同题与 graph 逐题一致、均含来源页与许可来源说明，来源页均落在对应节点页码范围内；原始题目标注 CSV 50 行与图谱一致（30 道原题的 18 条仲裁/12 条一致均与图谱节点分摊相符，20 道新增题按裁决记录为团队自编 gold）。学习题 50 道不受公开题 30–50 上限限制。

### AC4

**执行命令**

```bash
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

**执行命令（备份小课页数与文件存在性）**

```bash
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/public-health-surveillance/graph.json","utf8")),q=JSON.parse(fs.readFileSync("data/presets/public-health-surveillance/quiz.json","utf8"));console.log("courseId",g.courseId,"docs",g.docs.length,"pages",g.docs.map(x=>x.pages).join(","),"chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"quizItems",q.length);console.log("graph_exists",fs.existsSync("data/presets/public-health-surveillance/graph.json"));console.log("license_exists",fs.existsSync("data/presets/public-health-surveillance/license.md"));console.log("source_dir_exists",fs.existsSync("data/presets/public-health-surveillance/source"))'
```

**真实输出**

```text
courseId public-health-surveillance docs 1 pages 58 chapters 1 nodes 12 edges 12 quizItems 12
graph_exists true
license_exists false
source_dir_exists false
```

**判定**：**PASS**。第二份 `graph.json` 路径 `data/presets/public-health-surveillance/graph.json` 存在，`validatePreset` 返回 `ok:true`，`docs[0].pages=58` 约 60 页；`docs<2` warning 与备份小课定位相符。无源课件/`license.md` 是已有非阻塞可复核性缺口（见 §八）。

### AC5

**执行命令（声明原文、Round 1 声明缺失、TRACK-01 声明不混用、遗留记录、规范空白表单）**

```bash
cd H:/ExamGraph && { echo "=== round2 declaration ==="; cat data/fixtures/annotation/track02-annotator-b-declaration.md; echo; echo "=== round3 declaration ==="; cat data/fixtures/annotation/track02-round3-annotator-b-declaration.md; echo; echo "=== round1 declaration file check ==="; ls data/fixtures/annotation/track02-round1-annotator-b-declaration.md 2>&1; echo "=== TRACK-01 declaration (not reused) ==="; sed -n '70,77p' data/fixtures/annotation/track01-round1-result.md; echo "=== handoff legacy record ==="; grep -n "Round 1 凭据" docs/handoff.md; echo "=== annotation guide result location ==="; sed -n '121,127p' docs/annotation-guide.md; }
```

**真实输出**

```text
=== round2 declaration ===
# TRACK-02 Round 2 标注者 B 独立声明

- 声明人：人工b
- 日期：2026-12-14

我声明：在填写 Round 2 的 40 对标注前，未打开标注者 A 的 Round 2 结果文件 `.tmp/track02/annotator-a-round2.json` 或 `data/fixtures/annotation/track02-round2-annotator-a.json`，也未打开 `graph.json`、`quiz.json`、`track02-kappa.json`。

本轮 40 项 `label` / `comment` 均依据 Round 2 标注说明、目标对照材料和节点内容独立判断，未使用 A 的 Round 2 标签，也未用 A 的标签覆盖 B 的标注。

补充说明：在更早的 Round 1 调试阶段，我曾查看过 Round 1 的 `.tmp/track02/annotator-a.json`。该文件不属于本轮 Round 2 A 结果。Round 2 填写前，我没有查看 Round 2 A 文件或本声明第一段列出的其他文件。

签名：人工b

=== round3 declaration ===
# TRACK-02 Round 3 标注者 B 独立声明

- 声明人：人工b
- 日期：2026-12-14

我声明：Round 3 的 40 对标注依据 track02-round3-targets.json 中的节点摘要与
source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf 中目标页与前置页原文独立判断，
label 与 comment 均为本人填写，未用任何 A 的标签覆盖 B 的标注。

补充说明：填写前我无意看到 data/fixtures/annotation/track02-round3-annotator-a.json
的前 7 条（r3-01…r3-07），此后未再读取该文件；除这 7 条外，未查看 A 的其余标签。

签名：人工b
=== round1 declaration file check ===
ls: cannot access 'data/fixtures/annotation/track02-round1-annotator-b-declaration.md': No such file or directory
=== TRACK-01 declaration (not reused) ===
- **声明人**：项目负责人（即本轮标注者 B）
- **声明来源**：2026-12-08 的开发对话中由负责人本人发出的原话（开发 Agent 原文抄录，未改写）
- **声明原文**：

> 我（负责人）在完成 TRACK-01 round 1 的 20 行标注前，未打开`data/fixtures/annotation/track01-annotator-a.json` ，也未与标注者 A 讨论具体标签。声明日期：2026-12-08。
=== handoff legacy record ===
428:2. **AC5 Round 1 凭据**：特批接受现状（类比 TRACK-01 round 2 的 AC5 凭据强度「接受现状」）。保留 46 条追溯到 Round 1 的边与既有仲裁记录；Round 1 缺独立声明、B 曾有条件查看过 Round 1 A 文件这一结构性缺口记为遗留，不再声称 Round 1 为完全独立双人标注。Round 3 提前暴露的 7 对继续排除于独立 κ 与入图依据之外。
=== annotation guide result location ===
## 附录 B · 结果存档位置

标注结果、κ 计算与分歧仲裁**不在本规范内**——规范必须保持可复用的空白表单：

- `data/fixtures/annotation/track01-round1-result.md` —— 标注者 B 的填表结果 + κ + 分歧仲裁 + 独立性凭据
- `data/fixtures/annotation/track01-annotator-a.json` / `track01-annotator-b.json` —— 机器可读标签
- 复现命令：`pnpm track01:kappa`（会校验两份标注 20 行一一对应，κ < 0.70 时退出码非 0）
EXIT=0
```

**执行命令（原始标注行数、仲裁覆盖、边级来源追溯、禁止/暴露/删除边检查、轮次去重）**

```bash
cd H:/ExamGraph && node .tmp/qa-track02-r3/ac5-audit.mjs
```

**真实输出**

```text
raw_rows {"round1":[49,49],"round2":[40,40],"round3":[40,40]}
round1_declaration_exists false
round2_declaration_exists true
round3_declaration_exists true
kappa_summary {"round1":{"kappa":0.053901850362027354,"disagreements":24,"pass":false},"round2":{"kappa":0.95,"disagreements":1,"pass":true,"arbitration":"r2-34=soft"},"round3":{"kappa":0.8901098901098901,"disagreements":2,"pass":true,"clean":{"n":33,"observedAgreement":0.9393939393939394,"expectedAgreement":0.5371900826446281,"kappa":0.8690476190476192},"exposed":["r3-01","r3-02","r3-03","r3-04","r3-05","r3-06","r3-07"]}}
round1_disagreements 24 arbitration_entries 25 disagreements_missing_arbitration []
round1_arbitration_final_counts {"hard":15,"soft":7,"drop":3}
graph_edges 59 hard_soft 59 round1_traced 46 round3_traced 13 untraced []
forbidden_edges_present []
exposed_pairs_in_graph [] applied_false ["r3-01","r3-06"]
removed_10_edges_still_present []
round3_overlaps_earlier 0
round2_overlaps_round1 21
EXIT=0
```

**执行命令（Round 1 仲裁逐条与图谱、Round 3 仲裁与图谱一致性）**

```bash
cd H:/ExamGraph && node -e "const fs=require('fs');const g=JSON.parse(fs.readFileSync('data/presets/tcpip-routing-2026/graph.json','utf8'));const arb1=JSON.parse(fs.readFileSync('data/fixtures/annotation/track02-round1-arbitration.json','utf8'));const arb3=JSON.parse(fs.readFileSync('data/fixtures/annotation/track02-round3-arbitration.json','utf8'));const edgeMap=new Map(g.edges.map(e=>[e.source+'->'+e.target,e.type]));let m1=[];for(const x of arb1.entries){const typ=edgeMap.get(x.prereqNodeId+'->'+x.targetNodeId);if(x.final==='drop'){if(typ!==undefined)m1.push([x.pairId,'drop but graph '+typ]);}else if(typ!==x.final)m1.push([x.pairId,'arb='+x.final,'graph='+typ]);}console.log('round1_arb_vs_graph_mismatch',JSON.stringify(m1));let m3=[];for(const x of arb3.entries){if(x.applied===false)continue;const typ=edgeMap.get(x.prereqNodeId+'->'+x.targetNodeId);if(typ!==x.strength)m3.push([x.pairId,'arb='+x.strength,'graph='+typ]);}console.log('round3_applied_arb_vs_graph_mismatch',JSON.stringify(m3));console.log('round3_arb_applied_false',JSON.stringify(arb3.entries.filter(e=>e.applied===false).map(e=>e.pairId)));console.log('arbitration_files_exist',JSON.stringify(['track02-round1-arbitration.json','track02-round2-arbitration.json','track02-round3-arbitration.json','track02-exam-arbitration.json'].map(f=>f+':'+fs.existsSync('data/fixtures/annotation/'+f))));"
```

**真实输出**

```text
round1_arb_vs_graph_mismatch []
round3_applied_arb_vs_graph_mismatch []
round3_arb_applied_false ["r3-01","r3-06"]
arbitration_files_exist ["track02-round1-arbitration.json:true","track02-round2-arbitration.json:true","track02-round3-arbitration.json:true","track02-exam-arbitration.json:true"]
EXIT=0
```

**判定**：**PASS**（按负责人 2026-12-14 裁决口径）。分项核实：
1. 人工凭据：Round 2 声明含声明人 `人工b`、日期 `2026-12-14`、未打开 A 的 Round 2 结果文件路径的原文与签名；Round 3 声明含声明人/日期/原文与签名，并如实披露填写前看到 A 的前 7 条、随后排除该 7 对；与 TRACK-01 的声明人（项目负责人）/日期（2026-12-08）/原文不同，未复用。Round 1 缺独立声明一事未被掩盖，已按裁决记入 `docs/handoff.md:428` 遗留（并明确「不再声称 Round 1 为完全独立双人标注」）。
2. 原始标注与仲裁留档：三轮 A/B 原始行数 49/40/40，`data/fixtures/annotation/` 与 `data/presets/.../annotation/` 分别归档；规范 `docs/annotation-guide.md` 仍为空白表单且结果存档位置指向外部文件；Round 1 的 25 条仲裁覆盖全部 24 处分歧并另含 p-35，Round 2 的 `r2-34=soft`、Round 3 的 15 条强度/分歧仲裁均独立成档（不在图谱内）。
3. 可追溯当前主金标：59 条 hard/soft 边中 46 条追溯 Round 1、13 条追溯 Round 3，untraced=0；Round 1 仲裁 final 与图谱、Round 3 applied 仲裁 strength 与图谱均 0 不一致；3 条 `drop`、2 个暴露候选 `r3-01/r3-06`（applied=false）、10 条旧无标注边均不在图谱；Round 3 的 40 对与 Round 1/2 重叠数为 0。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（同基线独立执行） | PASS | 原始完整日志 `.tmp/qa-track02-r3/verify.log`，末尾 `VERIFY_EXIT=0`；lint、typecheck、test、边界、strict 正反例串联退出 0。关键原文见下方代码块与 §六 各 AC 独立测试。 |
| `pnpm schema:check`（Zod 导出） | PASS | 原始日志 `.tmp/qa-track02-r3/schema-check.log`，含 `全部 32 个 schema 一致` 与 `SCHEMA_CHECK_EXIT=0`；本轮未修改 `packages/schema`。 |
| 本 feature 公开契约 | PASS | `git diff --name-only` 仅 `docs/handoff.md`、`package.json`、`packages/eval/src/index.ts`、`qa_reports/INDEX.md`；`packages/schema`/`apps/api`/`packages/engine`/`packages/docparse` 无 diff；`@examgraph/eval` 新增导出 `validatePreset/scoreGraph/isPresetInput` 及 4 个类型（加法），`package.json` 新增 `track02:kappa`、`track02:finalize`、`eval:validate-preset`、`eval:f1` 四脚本；未改 `CourseGraph`/`Plan`/`Lecture`/`DiagramSpec` 字段和 API 路径。原始输出见下方。 |
| ADR-3 包边界 | PASS | `verify.log` 边界检查原文：`[packages/schema] 扫描 13 个源文件，命中 0 处`、`[packages/engine] 扫描 30 个源文件，命中 0 处`、`[packages/docparse] 扫描 43 个源文件，命中 0 处`、`合计：86 个文件，0 处违规（允许范围：0）`。 |
| 无密钥入库 | PASS | 命令 `rg -n --hidden -g '!**/*.pptx' -g '!**/*.pdf' -g '!**/node_modules/**' -g '!**/.git/**' 'sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|DASHSCOPE_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY' data/presets packages/eval/src scripts/track02-kappa.ts scripts/track02-finalize.ts`，输出 `SECRET_SCAN_NO_MATCHES`（rg 退出码 1 = 无匹配）。 |
| κ 复现/幂等 | PASS | 实测执行 `pnpm track02:kappa`（R1 退出 1，历史失败轮 pass=false）、`--round2`（退出 0）、`--round3`（退出 0）；重跑前后 3 份 κ JSON 与 A/B 归档 SHA-256 一致（`HASHES_IDENTICAL`）；重跑后 `pnpm --filter @examgraph/eval test` 输出 `Test Files 6 passed (6) / Tests 32 passed (32)` 退出 0，`pnpm verify` 退出 0。 |
| 新增 20 题/映射清单可复算 | PASS | `ac3-audit.mjs` 从 `graph.json` 与 `track02-mapping-eval.json` 逐题比对：50 题 ID/题面/gold 分摊 0 差异、50 个不同 ID、50 个不同题面、sourcePages 缺失 0、越界 0；`preset.integration.test.ts` 对应测试通过。 |
| 变更副作用记录（透明性） | 需知悉 | `pnpm track02:kappa*` 重写了三份 κ JSON 与 A/B 归档，但内容 SHA-256 与运行前完全一致（未改变候选基线）；`pnpm verify` 仅生成并清理临时 strict 探针。验收期间未修改源码、测试断言、规格、图谱、题库、许可或标注归档；仅新增本报告及 `.tmp/qa-track02-r3/` 下临时只读脚本/日志。 |

**`pnpm verify` 原始输出（节选，完整日志 `.tmp/qa-track02-r3/verify.log`）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/media typecheck: Done
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck: Done
$ pnpm -r test && vitest run
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/media test:  Test Files  2 passed (2)
packages/media test:       Tests  21 passed (21)
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  22 passed (22)
apps/api test:  Test Files  7 passed | 1 skipped (8)
apps/api test:       Tests  44 passed | 7 skipped (51)
 Test Files  12 passed (12)
      Tests  109 passed (109)
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 30 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：86 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
VERIFY_EXIT=0
```

**公开契约原始输出（`.tmp/qa-track02-r3/contract.log` 节选）**

```text
--- tracked changed files ---
docs/handoff.md
package.json
packages/eval/src/index.ts
qa_reports/INDEX.md
--- schema/api tracked diffs ---
--- eval scripts ---
track02:kappa=true track02:finalize=true eval:validate-preset=true eval:f1=true
--- eval index exports ---
/**
 * @examgraph/eval —— 评估 CLI：P/R/F1、预置课程校验。
 */
export const EVAL_PACKAGE = '@examgraph/eval' as const;

export {
  validatePreset,
  scoreGraph,
  isPresetInput,
  type GraphMetric,
  type GraphScore,
  type PresetStats,
  type PresetValidationResult,
} from './preset.js';
```

**`pnpm schema:check` 原始输出（节选，完整日志 `.tmp/qa-track02-r3/schema-check.log`）**

```text
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
...
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 32 个 schema 一致
SCHEMA_CHECK_EXIT=0
EXIT=0
```

**`packages/eval` 集成测试原始输出（`.tmp/qa-track02-r3/ac-integration-verbose.log`）**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/eval

 ✓ src/preset.integration.test.ts > finalized presets > 主金标 graph + quiz 通过 validatePreset 15ms
 ✓ src/preset.integration.test.ts > finalized presets > 备份小课 graph + quiz 通过 validatePreset 1ms
 ✓ src/preset.integration.test.ts > finalized presets > 公开模拟题与映射评测样本为 50 道不同题且与图谱 gold 分摊一致 5ms
 ✓ src/preset.integration.test.ts > finalized presets > Round 2 二值 κ ≥ 0.70 且唯一分歧已仲裁 1ms
 ✓ src/preset.integration.test.ts > finalized presets > Round 3 二值 κ ≥ 0.70（排除受限对后仍达标），且 2 处分歧按 soft 仲裁 1ms
 ✓ src/preset.integration.test.ts > finalized presets > 金标每条 hard/soft 边都能追溯到双人标注或仲裁记录 2ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  22:10:57
   Duration  259ms (import 59%, tests 21%, transform 16%, worker 4%)

EXIT=0
```

## 八、规格疑问

本轮无导致验收结论的规格冲突；以下为非阻塞观察，供后续文档整理，不影响 AC1–AC5 判定：

1. **遗留记录位置**：负责人裁决要求的 Round 1 结构性缺口已在 `docs/handoff.md:428` 如实入档，但 `data/presets/tcpip-routing-2026/annotation/README.md` 尚未交叉引用该遗留；建议后续补一行链接，避免只看标注目录的人误以为 Round 1 为完全独立双人标注。
2. **许可路径字符串**：`track02-mapping-eval.json` 与 `track02-exam-round3-additions.json` 的 `authorization` 写 `see ../../../license.md`；从这两个文件所在目录解析不到实际 `data/presets/tcpip-routing-2026/license.md`（从 mapping-eval 目录 `../../../` 指向 `data/`，从 exam-round3-additions 目录指向仓库根）。实际许可文件齐全且内容完整，建议 mapping-eval 改为 `../license.md`、exam-round3-additions 改为 `../../presets/tcpip-routing-2026/license.md`（或统一写仓库根相对路径）。
3. **Round 2 README 计数措辞**：`track02-round2-README.md:23` 写「其中 25 对双方标签一致直接采用，24 处分歧…仲裁」；实测 25 条一致对中 `p-35`（hard/hard）按 Round 2 `r2-34` 先例被仲裁为 soft，仲裁文件 `scope.note` 已说明，故措辞宜改为「24 对一致直接采用，另 25 条仲裁（含 p-35）」。不影响可追溯性。
4. **原始题目标注 CSV 列名**：`track02-exam-questions-b.csv` 首列表头为 `examId`，但值实际为题目 ID（`exam-01`…`exam-50`）；图谱与映射清单均正确使用 `id` + `examId: mock-2026`。建议后续把该列改名为 `questionId`，以免与决策 #3 的来源标识字段混淆。
5. **Round 3 声明与模板字面句**：Round 3 声明未包含 `qa_template.md` §3.5 的字面句「标注前未打开 <A结果文件路径>」，而是如实披露提前看到前 7 条并说明其余未看；负责人裁决已明确将 7 对排除于独立 κ 与入图依据之外，故按裁决判 PASS，但这是人工凭据口径上的已知残余风险。建议后续在标注说明中固定该披露与排除模板。
6. **AC4 备份小课**：`public-health-surveillance` 仍只有 `graph.json` + `quiz.json`，无 `source/` 与 `license.md`（58 页与 sha256 无法用仓库内文件复核）；AC4 判据只要求第二份 graph.json 存在且校验通过，故 PASS，与前两轮口径一致。

## 九、结论摘要

TRACK-02 round 3 复验 **PASS**：主金标 8 章、178 页双格式逐页等价、CC0 许可与哈希一致、hard∪soft 为 DAG；Round 3 全量 κ=0.8901、排除 7 个暴露对后 33 对独立 κ=0.8690，Round 2 κ=0.95；QuizItem 50/50 节点覆盖，ExamQuestion 与映射评测样本各 50 道不同题（`examId: mock-2026`，逐题 gold 分摊/来源页/许可声明齐备）；备份小课 58 页校验通过；Round 1 缺独立声明与 B 曾查看 Round 1 A 文件的结构性缺口已按负责人裁决如实记入 handoff 遗留，59 条边 46+13 全部可追溯且 7 个暴露 pair 未入图。同基线 `pnpm verify` 六阶段退出 0、32 份 schema 一致、公开契约加法变更、无密钥、κ 命令幂等复算通过。下一步：归档本报告并更新 INDEX/feature_list 后提交。
