# 验收报告 · TRACK-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | TRACK-02 |
| 轮次 | round 2 |
| 本期项目进展日期 | 2026-12-14 / T5 |
| 报告生成时间 | 2026-12-14 21:57 |
| 验收方 | QA-TRACK02-r2 |
| feature_title | 完成主金标课程的 graph.json 与 quiz.json（人工校对），作为全项目评估基准与阈值校准数据 |
| 代码基线 | HEAD `42ff02c` + 工作区未提交的 TRACK-02 候选变更，以工作区当前内容为准 |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 主课 8 章、PPTX/PDF 各 178 页；哈希与 graph.docs 一致；独立逐页比较 178 页，Jaccard 均值 0.9045、包含率 0.9998、低于 0.5 的页为 0；hard∪soft 为 DAG。见 §六 AC1。 |
| AC2 | PASS | Round 3 全体 40 对 κ=0.8901，排除 7 个暴露 pair 后 33 对 κ=0.8690；Round 2 κ=0.95，仲裁随输出保留。见 §六 AC2。 |
| AC3 | FAIL | 50 道 QuizItem 覆盖 50/50 节点、三题型齐备，但 ExamQuestion 只有 30 道不同题；没有至少 50 道映射评测题清单。见 §六 AC3。 |
| AC4 | PASS | 备份小课图谱和题库校验 ok:true，文档为 58 页。见 §六 AC4。 |
| AC5 | FAIL | 原始标注和仲裁档案齐备，59 条边可追溯；但 46 条依赖 Round 1，缺 Round 1 独立声明。Round 2 声明称曾查看 Round 1 A 文件。见 §六 AC5。 |

## 三、通过 / 失败原因

### AC3 失败

- **期望**：清单 AC3 要分别核验 QuizItem 覆盖、ExamQuestion 分摊，并依 §9.2 提供至少 50 道不同题的映射评测样本。
- **实际**：`quiz.json` 有 50 个不同 QuizItem.id，覆盖 50/50 节点，题型 single_choice 26、true_false 17、numeric_fill 7。`graph.json` 有 30 个不同 ExamQuestion.id 和 30 个不同题面（exam-01…exam-30）。未发现独立映射评测样本清单。学习题的一对一 nodeId 不证明真题映射评测样本达 50 道。
- **定位**：`data/presets/tcpip-routing-2026/graph.json` exams；`data/presets/tcpip-routing-2026/quiz.json`；`data/presets/tcpip-routing-2026/annotation/track02-exam-questions-b.csv`；`examgraph.md` §9.2。
- **影响 / 严重级别**：真题→考点 Top-1/Top-3 的规定 50 题分母不足，映射评测无法按规格完成。P0。

### AC5 失败

- **期望**：独立性凭据含声明人、日期和未打开 A 结果的原文；双方原始标注与分歧仲裁可追溯至当前主金标。
- **实际**：Round 1 双方各 49 行，κ=0.053901850362027354、24 分歧；有 25 条仲裁记录但没有 Round 1 独立声明文件。Round 2 声明文件 `data/fixtures/annotation/track02-annotator-b-declaration.md` 写明「在更早的 Round 1 调试阶段，我曾查看过 Round 1 的 `.tmp/track02/annotator-a.json`」。Round 2 声明确认 Round 2 未看 A 的 Round 2 标签，不证明 Round 1 独立。最终 59 条边中 46 条追溯 Round 1，13 条追溯 Round 3；无未追溯边，且 7 个暴露 pair 均未入图。数据追溯通过不能弥补人工独立性凭据缺失。
- **定位**：`data/fixtures/annotation/track02-kappa.json`；`data/fixtures/annotation/track02-round1-arbitration.json`；`data/fixtures/annotation/track02-annotator-b-declaration.md`；缺少 `data/fixtures/annotation/track02-round1-annotator-b-declaration.md`；`data/fixtures/annotation/track02-round3-arbitration.json`；`packages/eval/src/preset.integration.test.ts` 的 traceability 用例。
- **影响 / 严重级别**：图谱主要边集的一轮独立标注无法按模板核实；Round 1 κ 远低于阈值。该主金标用于全项目图谱与阈值评估，P0。

## 四、复现步骤

环境：Windows 11、Node.js v22.20.0、pnpm 11.1.3；仓库根目录 `H:/ExamGraph`。下列命令仅读源码/规格及数据，例外为 `pnpm track02:kappa*`，它们会重新生成各轮归档 JSON；已验证生成前后 SHA-256 相同。全量验证原始输出保存于 `.tmp/qa-track02-r2/verify.log`。不需安装依赖即可运行以下命令。

```powershell
cd H:/ExamGraph
pnpm eval:validate-preset --graph data/presets/tcpip-routing-2026/graph.json --quiz data/presets/tcpip-routing-2026/quiz.json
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
node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")),nodes=new Set(g.nodes.map(n=>n.id)),ind=new Map(g.nodes.map(n=>[n.id,0])),adj=new Map(g.nodes.map(n=>[n.id,[]]));for(const e of g.edges)if(e.type!=="related"){adj.get(e.source).push(e.target);ind.set(e.target,ind.get(e.target)+1)}const q=[...ind].filter(([,n])=>n===0).map(([id])=>id);let seen=0;while(q.length){const u=q.pop();seen++;for(const v of adj.get(u)){ind.set(v,ind.get(v)-1);if(ind.get(v)===0)q.push(v)}}console.log("chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"hard",g.edges.filter(e=>e.type==="hard").length,"soft",g.edges.filter(e=>e.type==="soft").length,"related",g.edges.filter(e=>e.type==="related").length);console.log("hard_soft_dag",seen===nodes.size,"topological_nodes",seen,"unknown_endpoints",g.edges.filter(e=>!nodes.has(e.source)||!nodes.has(e.target)).length)'
python -c 'import hashlib,pathlib,pptx,fitz; root=pathlib.Path("data/presets/tcpip-routing-2026/source"); p=root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx"; f=root/"TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf"; prs=pptx.Presentation(str(p)); pdf=fitz.open(f); print("title",prs.core_properties.title); print("author",prs.core_properties.author); print("pptx_pages",len(prs.slides)); print("pdf_pages",len(pdf)); print("pptx_sha256",hashlib.sha256(p.read_bytes()).hexdigest()); print("pdf_sha256",hashlib.sha256(f.read_bytes()).hexdigest()); print("license_exists",(p.parent.parent/"license.md").exists())'
python -c 'import pathlib,sys;sys.stdout.reconfigure(encoding="utf-8");print(pathlib.Path("data/presets/tcpip-routing-2026/license.md").read_text(encoding="utf-8"),end="")'
```

**复现稳定性**：确定性文件与计算，逐页内容统计及图遍历每次相同。临时 Python 代码仅通过 `python -c` 传入，未创建分析脚本。

## 五、解决方案

**修复方案 A（AC3，推荐）**
- 改动文件：`data/presets/tcpip-routing-2026/graph.json`、映射评测题清单（当前缺失，可放在 `data/presets/tcpip-routing-2026/annotation/`）、相关 license/source 说明。
- 改动内容：补足至少 20 道有许可且有标注真值的不同映射评测题，使映射评测总数达到至少 50；为每题保存 source/authorization、gold node allocation 及可复算的映射结果。不要把 QuizItem 逐节点绑定冒充 ExamQuestion 评测样本。
- 回归风险：新增映射题需验证节点 ID、share 求和、题目唯一性及许可来源；改动 schema 字段前需负责人裁决。
- 修复后复跑：AC1/AC3、`pnpm eval:validate-preset`、`pnpm eval:f1` 及 `pnpm verify`。

**修复方案 B（AC5，推荐）**
- 改动文件：`data/fixtures/annotation/` 下 Round 1 声明和可能需要替换/追加的 Round 1 独立双人标注文件；`data/fixtures/annotation/track02-round1-arbitration.json`。
- 改动内容：不得补写历史声明冒充同期独立性凭据。由负责人判定 Round 1 这 46 条图谱边是否必须重新独立标注；若要保留其为金标，应以一组不泄露标签的全新双人盲标和逐条仲裁替换/确认相应来源。继续将 Round 3 暴露的 7 对排除于 κ 和金标入边依据之外。
- 回归风险：边及 hard/soft 类型改变可能影响 ENGINE-11、AGENT-03/04/06、阈值校准和拓扑，需逐一检查 DAG、证据及依赖方。
- 修复后复跑：AC2、AC5、AC1、`pnpm verify`；变更配套题数时复跑 AC3。

**工作区变化说明**：验收仅写本报告和 `.tmp/qa-track02-r2/verify.log`。已运行的 `pnpm track02:kappa`、`--round2`、`--round3` 按派工要求重建 `data/fixtures/annotation/track02[-roundN]-kappa.json`；重复运行后 κ JSON SHA-256 稳定，A/B 源 CSV 与归档 CSV 完全相同。未修改源码、测试断言或规格。

## 六、证据附录

### AC1

**执行命令**

```text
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
```

**执行命令**

```text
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
```

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")),nodes=new Set(g.nodes.map(n=>n.id)),ind=new Map(g.nodes.map(n=>[n.id,0])),adj=new Map(g.nodes.map(n=>[n.id,[]]));for(const e of g.edges)if(e.type!=="related"){adj.get(e.source).push(e.target);ind.set(e.target,ind.get(e.target)+1)}const q=[...ind].filter(([,n])=>n===0).map(([id])=>id);let seen=0;while(q.length){const u=q.pop();seen++;for(const v of adj.get(u)){ind.set(v,ind.get(v)-1);if(ind.get(v)===0)q.push(v)}}console.log("chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"hard",g.edges.filter(e=>e.type==="hard").length,"soft",g.edges.filter(e=>e.type==="soft").length,"related",g.edges.filter(e=>e.type==="related").length);console.log("hard_soft_dag",seen===nodes.size,"topological_nodes",seen,"unknown_endpoints",g.edges.filter(e=>!nodes.has(e.source)||!nodes.has(e.target)).length)'
```

**真实输出**

```text
chapters 8 nodes 50 edges 59 hard 42 soft 17 related 0
hard_soft_dag true topological_nodes 50 unknown_endpoints 0
```

**执行命令**

```text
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
```

**执行命令**

```text
cd H:/ExamGraph && python -c 'import pathlib,sys;sys.stdout.reconfigure(encoding="utf-8");print(pathlib.Path("data/presets/tcpip-routing-2026/license.md").read_text(encoding="utf-8"),end="")'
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
- **入库日期**：2026-12-14
- **用途**：TRACK-02 主金标课程（§9.1），供图谱、题库、映射与讲义质量评估使用。
```

**判定**：PASS。8 章、178 页双格式、内容/证据等价、授权字段齐全，schema 和 hard∪soft DAG 均通过。独立 TRACK-01 小样本未被当作主金标证据。

### AC2

**执行命令**

```text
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
```

**执行命令**

```text
cd H:/ExamGraph && pnpm track02:kappa --round3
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
```

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),read=p=>JSON.parse(fs.readFileSync(p,"utf8"));for(const r of [2,3]){const x=read(`data/fixtures/annotation/track02-round${r}-kappa.json`);console.log("round",r,"summary",JSON.stringify(x.summary),"clean",JSON.stringify(x.independence?.clean??null),"arbitration",JSON.stringify(x.arbitration??null))}'
```

**真实输出**

```text
round 2 summary {"n":40,"observedAgreement":0.975,"expectedAgreement":0.5,"kappa":0.95,"disagreements":1} clean null arbitration {"courseId":"tcpip-routing-2026","round":2,"pairId":"r2-34","target":"DHCP relay","prereq":"Subnets and subnet masks","a":"not_prerequisite","b":"prerequisite","final":"soft","rationale":"A: the relay mechanism uses broadcast, helper address and giaddr, without mask AND. B: the subnet boundary is needed as context. Final: keep a soft contextual edge, not a hard prerequisite.","decidedAt":"2026-12-14"}
round 3 summary {"n":40,"observedAgreement":0.95,"expectedAgreement":0.545,"kappa":0.8901098901098901,"disagreements":2} clean {"n":33,"observedAgreement":0.9393939393939394,"expectedAgreement":0.5371900826446281,"kappa":0.8690476190476192} arbitration {"courseId":"tcpip-routing-2026","round":3,"kind":"round3-dispute-and-strength-arbitration","scope":{"pairs":40,"agreed":38,"disagreements":2,"agreedPrerequisite":13,"entries":15},"exposedPairIds":["r3-01","r3-02","r3-03","r3-04","r3-05","r3-06","r3-07"],"entries":15}
```

另执行 `pnpm track02:kappa`，真实输出如下：

```text
Exit code 1
$ tsx scripts/track02-kappa.ts
{
  "pairs": 49,
  "observedAgreement": 0.5102040816326531,
  "expectedAgreement": 0.4822990420658059,
  "kappa": 0.053901850362027354,
  "pass": false,
  "disagreements": 24,
  "output": "data\\\\fixtures\\\\annotation\\\\track02-kappa.json"
}
[ELIFECYCLE] Command failed with exit code 1
```

该轮本身未达阈值。AC2 按本轮交付的 Round 3 候选标注判断，Round 3 总 κ 和排除暴露对后的 κ 都通过。Round 3 仲裁单独留档于 `data/fixtures/annotation/track02-round3-arbitration.json`，kappa 输出也内含该仲裁（含 `exposedPairIds`、entries 与 13 条实际入图决定）；Round 2 输出含 `r2-34` 仲裁。

**复现性 / 幂等性命令**

```text
cd H:/ExamGraph && pnpm track02:kappa --round2
cd H:/ExamGraph && pnpm track02:kappa --round3
cd H:/ExamGraph && pnpm verify
```

三条命令的原始 stdout/stderr 逐字保存在 `.tmp/qa-track02-r2/verify.log`（全量 `pnpm verify`）和上方 κ 输出。`pnpm verify` 输出末尾追加 `VERIFY_EXIT=0`。复跑后验 SHA-256 原文：

```text
data/fixtures/annotation/track02-kappa.json sha256=8b3733d45bfb410724c9c6b2b1966a6c22129bb18b6b20defb8cf65e5f787285 n=49 kappa=0.053901850362027354 disagreements=24 arbitration=none independent_n=n/a independent_kappa=n/a
data/fixtures/annotation/track02-round2-kappa.json sha256=11e614cb451400e559550e45b54b33190a411bf1a404af1c8b2791f6ffff8f56 n=40 kappa=0.95 disagreements=1 arbitration=r2-34 independent_n=n/a independent_kappa=n/a
data/fixtures/annotation/track02-round3-kappa.json sha256=97ca9914a6197bdc0562a3ffaf6e8621b206fe0697c6f5eeb82fc619671fb890 n=40 kappa=0.8901098901098901 disagreements=2 arbitration=round3-dispute-and-strength-arbitration independent_n=33 independent_kappa=0.8690476190476192 exposed=7 entries=15 applied=13
```

**判定**：PASS。Round 3 全量 κ=0.8901098901098901、排除提前暴露的 7 对后 κ=0.8690476190476192；均 ≥0.70。Round 2 κ=0.95，r2-34 仲裁为 soft。重跑三轮命令后 JSON 哈希稳定。Round 1 的 κ 失败是历史试标结果，不计作 AC2 通过证据。

### AC3

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")),q=JSON.parse(fs.readFileSync("data/presets/tcpip-routing-2026/quiz.json","utf8")),coverage=new Map();for(const x of q)coverage.set(x.nodeId,(coverage.get(x.nodeId)||0)+1);const types={};for(const x of q)types[x.qtype]=(types[x.qtype]||0)+1;const bad=g.exams.filter(x=>Math.abs(x.allocations.reduce((s,a)=>s+a.share,0)-1)>1e-9);console.log("QuizItem_count",q.length,"distinct_ids",new Set(q.map(x=>x.id)).size);console.log("QuizItem_node_denominator",g.nodes.length,"covered",coverage.size,"uncovered",JSON.stringify(g.nodes.filter(n=>!coverage.has(n.id)).map(n=>n.id)));console.log("QuizItem_qtypes",JSON.stringify(types));console.log("QuizItem_ids",q.map(x=>x.id).join(","));console.log("ExamQuestion_count",g.exams.length,"distinct_ids",new Set(g.exams.map(x=>x.id)).size,"distinct_texts",new Set(g.exams.map(x=>x.text)).size);console.log("ExamQuestion_ids",g.exams.map(x=>x.id).join(","));console.log("share_sum_errors",bad.length,"per_question_allocations",g.exams.map(x=>x.id+":"+x.allocations.length+"/"+x.allocations.reduce((s,a)=>s+a.share,0).toFixed(2)).join(" | "))'
```

**真实输出**

```text
QuizItem_count 50 distinct_ids 50
QuizItem_node_denominator 50 covered 50 uncovered []
QuizItem_qtypes {"single_choice":26,"true_false":17,"numeric_fill":7}
QuizItem_ids q-001-internetwork,q-002-l2-switch,q-003-router,q-004-encapsulation,q-005-distance-vector,q-006-link-state,q-007-autonomous-system,q-008-tcpip-stack,q-009-ipv4-header,q-010-protocol-port,q-011-demux,q-012-ipv4-address,q-013-subnet-mask,q-014-vlsm,q-015-route-determine,q-016-next-hop,q-017-arp,q-018-proxy-arp,q-019-gratuitous-arp,q-020-arp-security,q-021-topology,q-022-six-steps,q-023-step1,q-024-step2-3,q-025-step4-6,q-026-dns,q-027-rip,q-028-admin-distance,q-029-eigrp,q-030-ecmp,q-031-redistribution,q-032-ospf-overview,q-033-ospf-neighbor,q-034-bgp,q-035-acl,q-036-dhcp-relay,q-037-secondary-address,q-038-unnumbered,q-039-ipv6-motivation,q-040-ipv6-header,q-041-ipv6-addressing,q-042-ipv6-nd,q-043-ipv6-routing,q-044-ipv6-transition,q-045-multicast-basics,q-046-igmp-mld,q-047-multicast-routing,q-048-rsvp,q-049-mpls,q-050-vrrp
ExamQuestion_count 30 distinct_ids 30 distinct_texts 30
ExamQuestion_ids exam-01,exam-02,exam-03,exam-04,exam-05,exam-06,exam-07,exam-08,exam-09,exam-10,exam-11,exam-12,exam-13,exam-14,exam-15,exam-16,exam-17,exam-18,exam-19,exam-20,exam-21,exam-22,exam-23,exam-24,exam-25,exam-26,exam-27,exam-28,exam-29,exam-30
share_sum_errors 0 per_question_allocations exam-01:2/1.00 | exam-02:1/1.00 | exam-03:2/1.00 | exam-04:2/1.00 | exam-05:1/1.00 | exam-06:2/1.00 | exam-07:1/1.00 | exam-08:1/1.00 | exam-09:1/1.00 | exam-10:2/1.00 | exam-11:1/1.00 | exam-12:2/1.00 | exam-13:2/1.00 | exam-14:2/1.00 | exam-15:2/1.00 | exam-16:1/1.00 | exam-17:2/1.00 | exam-18:4/1.00 | exam-19:2/1.00 | exam-20:2/1.00 | exam-21:2/1.00 | exam-22:2/1.00 | exam-23:2/1.00 | exam-24:2/1.00 | exam-25:2/1.00 | exam-26:2/1.00 | exam-27:1/1.00 | exam-28:2/1.00 | exam-29:1/1.00 | exam-30:2/1.00
```

**执行命令**

```text
cd H:/ExamGraph && rg --files data/presets/tcpip-routing-2026 data/fixtures/annotation | rg -i 'map|eval|sample'
```

**真实输出**

```text
<无标准输出；rg 返回 1，没有符合路径。>
```

**判定**：FAIL。QuizItem 覆盖和 ExamQuestion 的 30 题分摊有效，但映射评测清单要求至少 50 道不同题，当前公开/真值题只有 30 道，学习题不能代替 §9.2 真题映射评测。

### AC4

**执行命令**

```text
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
```

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),g=JSON.parse(fs.readFileSync("data/presets/public-health-surveillance/graph.json","utf8")),q=JSON.parse(fs.readFileSync("data/presets/public-health-surveillance/quiz.json","utf8"));console.log("courseId",g.courseId,"docs",g.docs.length,"pages",g.docs.map(x=>x.pages).join(","),"chapters",g.chapters.length,"nodes",g.nodes.length,"edges",g.edges.length,"quizItems",q.length);console.log("graph_exists",fs.existsSync("data/presets/public-health-surveillance/graph.json"));console.log("license_exists",fs.existsSync("data/presets/public-health-surveillance/license.md"));console.log("source_dir_exists",fs.existsSync("data/presets/public-health-surveillance/source"))'
```

**真实输出**

```text
courseId public-health-surveillance docs 1 pages 58 chapters 1 nodes 12 edges 12 quizItems 12
graph_exists true
license_exists false
source_dir_exists false
```

**判定**：PASS（按 AC4 criterion，第二份 graph.json 存在且 validatePreset 成功；58 页约 60 页）。备份源文件与许可未随库提供，属于非本 AC 结论的可复核性缺口。

### AC5

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),base="data/fixtures/annotation/";for(const f of ["track02-round1-annotator-b-declaration.md","track02-annotator-b-declaration.md","track02-round3-annotator-b-declaration.md"]){console.log("FILE",f,"exists",fs.existsSync(base+f));if(fs.existsSync(base+f))process.stdout.write(fs.readFileSync(base+f,"utf8"))}'
```

**真实输出**

```text
FILE track02-round1-annotator-b-declaration.md exists false
FILE track02-annotator-b-declaration.md exists true
# TRACK-02 Round 2 标注者 B 独立声明

- 声明人：人工b
- 日期：2026-12-14

我声明：在填写 Round 2 的 40 对标注前，未打开标注者 A 的 Round 2 结果文件 `.tmp/track02/annotator-a-round2.json` 或 `data/fixtures/annotation/track02-round2-annotator-a.json`，也未打开 `graph.json`、`quiz.json`、`track02-kappa.json`。

本轮 40 项 `label` / `comment` 均依据 Round 2 标注说明、目标对照材料和节点内容独立判断，未使用 A 的 Round 2 标签，也未用 A 的标签覆盖 B 的标注。

补充说明：在更早的 Round 1 调试阶段，我曾查看过 Round 1 的 `.tmp/track02/annotator-a.json`。该文件不属于本轮 Round 2 A 结果。Round 2 填写前，我没有查看 Round 2 A 文件或本声明第一段列出的其他文件。

签名：人工b
FILE track02-round3-annotator-b-declaration.md exists true
# TRACK-02 Round 3 标注者 B 独立声明

- 声明人：人工b
- 日期：2026-12-14

我声明：Round 3 的 40 对标注依据 track02-round3-targets.json 中的节点摘要与
source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf 中目标页与前置页原文独立判断，
label 与 comment 均为本人填写，未用任何 A 的标签覆盖 B 的标注。

补充说明：填写前我无意看到 data/fixtures/annotation/track02-round3-annotator-a.json
的前 7 条（r3-01…r3-07），此后未再读取该文件；除这 7 条外，未查看 A 的其余标签。

签名：人工b
```

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),read=p=>JSON.parse(fs.readFileSync(p,"utf8")),base="data/fixtures/annotation/";for(const [s,label] of [["","round1"],["-round2","round2"],["-round3","round3"]]){const a=read(base+"track02"+s+"-annotator-a.json"),lines=fs.readFileSync(base+"track02"+s+"-annotator-b.csv","utf8").trim().split(/\\r?\\n/),b=lines.slice(1).map(x=>x.match(/^"?([^",]+)/)?.[1]??"");console.log(label,"A_rows",a.length,"B_rows",b.length,"pairIds_match",a.length===b.length&&a.every(x=>b.includes(x.pairId)))}const r1=read(base+"track02-kappa.json"),a1=read(base+"track02-round1-arbitration.json"),r2=read(base+"track02-round2-kappa.json"),r3=read(base+"track02-round3-kappa.json"),a3=read(base+"track02-round3-arbitration.json");console.log("round1_kappa",r1.summary.kappa,"round1_disagreements",r1.summary.disagreements,"round1_arbitration_entries",a1.entries.length,"round1_declaration_exists",fs.existsSync(base+"track02-round1-annotator-b-declaration.md"));console.log("round2_kappa",r2.summary.kappa,"round2_arbitration",r2.arbitration?.pairId+"="+r2.arbitration?.final);console.log("round3_kappa",r3.summary.kappa,"round3_clean_n",r3.independence.clean.n,"round3_clean_kappa",r3.independence.clean.kappa,"exposed",a3.exposedPairIds.join(","),"applied_entries",a3.entries.filter(x=>x.applied!==false&&x.strength).length)'
```

**真实输出**

```text
round1 A_rows 49 B_rows 49 pairIds_match true
round2 A_rows 40 B_rows 40 pairIds_match true
round3 A_rows 40 B_rows 40 pairIds_match true
round1_kappa 0.053901850362027354 round1_disagreements 24 round1_arbitration_entries 25 round1_declaration_exists false
round2_kappa 0.95 round2_arbitration r2-34=soft
round3_kappa 0.8901098901098901 round3_clean_n 33 round3_clean_kappa 0.8690476190476192 exposed r3-01,r3-02,r3-03,r3-04,r3-05,r3-06,r3-07 applied_entries 13
```

**执行命令**

```text
cd H:/ExamGraph && node -e 'const fs=require("node:fs"),read=p=>JSON.parse(fs.readFileSync(p,"utf8")),base="data/fixtures/annotation/",p="data/presets/tcpip-routing-2026/",g=read(p+"graph.json"),r1=read(base+"track02-kappa.json"),arb1=read(base+"track02-round1-arbitration.json"),r3=read(base+"track02-round3-kappa.json"),arb3=read(base+"track02-round3-arbitration.json"),titles=new Map(g.nodes.map(n=>[n.id,n.title])),key=(a,z)=>a+"->"+z,edgeKey=e=>key(titles.get(e.source),titles.get(e.target)),a1=new Map(arb1.entries.map(x=>[key(titles.get(x.prereqNodeId),titles.get(x.targetNodeId)),x])),pairs1=new Map(r1.pairs.map(x=>[key(x.prereqTitle,x.targetTitle),x])),pairs3=new Map(r3.pairs.map(x=>[key(x.prereqTitle,x.targetTitle),x])),a3=new Map(arb3.entries.map(x=>[x.pairId,x]));let round1=0,round3=0,exposed=[],untraced=[];for(const e of g.edges){if(e.type==="related")continue;const k=edgeKey(e),ar=a1.get(k),p1=pairs1.get(k);if(ar){if(ar.final===e.type)round1++;else untraced.push(e.id);continue}if(p1&&p1.aLabel===p1.label&&p1.label===e.type){round1++;continue}const p3=pairs3.get(k),ar3=p3&&a3.get(p3.pairId);if(ar3?.applied===false){exposed.push(p3.pairId);continue}if(ar3?.strength===e.type){round3++;continue}untraced.push(e.id)}console.log("graph_edges",g.edges.length,"hard_soft",g.edges.filter(e=>e.type!=="related").length,"round1_traced",round1,"round3_traced",round3,"exposed_edges",JSON.stringify(exposed),"untraced",JSON.stringify(untraced))'
```

**真实输出**

```text
graph_edges 59 hard_soft 59 round1_traced 46 round3_traced 13 exposed_edges [] untraced []
```

**判定**：FAIL。原始标注和仲裁记录覆盖图谱来源，但 Round 1 没有独立声明，且 Round 2 B 自述曾查看 Round 1 A 结果。Round 3 的排除受限对 κ 不能证明 Round 1 独立。按 qa_template.md §3.5，CSV、κ 和边级可追溯性不能替代人工声明。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 在工作区复跑；原始完整输出 `.tmp/qa-track02-r2/verify.log`，含 `VERIFY_EXIT=0`。该命令串联 lint、根/workspace typecheck、workspace/根测试、边界检查、strict 正反例，各阶段均完成退出码 0。关键原文：eval `Test Files 6 passed (6) / Tests 31 passed (31)`；根 `Test Files 12 passed (12) / Tests 109 passed (109)`；API `7 passed | 1 skipped`、`44 passed | 7 skipped`；边界 `86 个文件，0 处违规`；strict 探针四项均 `PASS`。 |
| JSON Schema 导出一致性 | PASS | 命令 `cd H:/ExamGraph && pnpm schema:check`；完整原始输出 `.tmp/qa-track02-r2/schema-check.log`，末尾 `SCHEMA_CHECK_EXIT=0`，并含 `全部 32 个 schema 一致`。 |
| Track-02 公开契约与依赖 | PASS | `packages/eval/src/index.ts` 对 eval 增加 additive exports `validatePreset`、`scoreGraph`、`isPresetInput` 和 4 个类型；`package.json` 增加 κ/finalize/validate/F1 scripts；`packages/eval/package.json` export map 与依赖未变。未改 `CourseGraph`、`Plan`、`Lecture`、`DiagramSpec` 字段及 API 路径。 |
| ADR-3 边界 | PASS | 同 `verify.log`，schema/engine/docparse 共扫描 86 文件、0 违规。Track-02 新逻辑位于 `packages/eval`/scripts，不在 ADR-3 受限包。 |
| 无密钥入库 | PASS | `rg -n --hidden -g '!**/*.pptx' -g '!**/*.pdf' 'sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|DASHSCOPE_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY' data/presets packages/eval/src scripts/track02-kappa.ts scripts/track02-finalize.ts` 输出 `SECRET_SCAN_NO_MATCHES`。 |
| κ 复现/幂等 | PASS（脚本稳定） | `pnpm track02:kappa`、`pnpm track02:kappa --round2`、`pnpm track02:kappa --round3` 均亲自执行；round 1 返回 κ 0.0539、pass false、退出码 1，符合该轮低一致性结果；round 2 κ 0.95、仲裁 r2-34=soft；round 3 κ 0.8901、33 对独立 κ 0.8690。多次运行后输出 JSON 哈希一致，Round 2 仲裁仍存在。注意 Round 1 无独立声明导致 AC5 FAIL，不能仅凭脚本复现判通过。 |
| 变更副作用记录 | 需知悉 | `pnpm track02:kappa*` 重建了三份 kappa JSON；重跑后 SHA-256 稳定，A/B CSV 原始内容与源文件相同。`pnpm verify` 仅生成临时严格探针并已清理。未改源码、断言或规格。初始/末尾 `git status -sb` 除本报告和 `.tmp/qa-track02-r2/verify.log` 外未见新增 QA 变更；实现侧候选保持原状。 |

## 八、规格疑问

- 疑问：`feature_list.json` TRACK-02 AC3 的「§9.2 映射评测至少 50 道不同题」需明确样本是公开模拟题、已授权真题还是也允许学习 QuizItem。当前 §9.2 指「真题→考点」，AC3 又单独要求公开题标注与映射评测，50 个 QuizItem 不能在现有分离口径下证明映射评测已达标。
- 建议：负责人明确评测样本来源/交叉使用规则；若允许学习 QuizItem 作映射评测，应明确这类一对一节点标签是否可用于 Top-1/Top-3 评测，否则补足至少 20 道公开授权且有独立真值的不同评测题。
- 需裁决方：项目负责人。

## 九、结论摘要

AC1/AC2/AC4 PASS；AC3、AC5 FAIL，总判定 FAIL。主课 8 章、178 页双格式、schema 与 hard∪soft DAG 合格；Round 3 κ=0.8901，排除 7 个提前暴露对后 κ=0.8690；备份图谱 58 页通过校验。失败项为映射评测题只有 30 道而非至少 50 道、Round 1 主要边集缺独立标注声明（且 Round 2 声明记录曾查看 Round 1 A）。全量 verify 与 32-schema 一致性均通过。下一轮需补映射样本并重新建立可核实的独立双人标注来源后复验。
