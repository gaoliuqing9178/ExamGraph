# 验收报告 · AGENT-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-04 |
| feature_title | S4 先修依赖推理：先章内后跨章，避免全图上下文爆炸。输出 hard/soft/related 三类边。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T6** |
| 报告生成时间 | 2026-12-15 14:16 |
| 代码基线 | dev HEAD `7208de20e2a68a39c68c8deac899b20da4df37f1` + 当前工作区待提交候选变更（`M package.json`, `M packages/agent/src/index.ts`, `M packages/eval/src/cli.ts`; `?? packages/agent/prompts/s4_v1.md`, `?? packages/agent/src/stages/s4-edges.ts`, `?? packages/agent/src/stages/s4-edges.test.ts`, `?? scripts/agent04-gold.ts`）；验收期间源码、测试断言与规格未改动 |
| 验收方 | QA-R1-A4（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实运行 `pnpm agent04:gold` 后执行 `pnpm eval:f1 --type hard`：tp=26、fp=10、fn=16、P=0.7222、R=0.6190、F1=0.6667 ≥ 0.65；稳定性重跑 F1=0.6897 亦达标（§六 AC1）。 |
| AC2 | PASS | 对 55 条输出边逐条断言：非空 why 缺失 0、evidence 缺失 0、空 blocks 0；91 条 evidence 共 182 个 block 引用均来自 target/source 节点真实证据（§六 AC2）。 |
| AC3 | PASS | 真实 usage 统计：章内 8 次调用 promptTokens 合计 13291，跨章 1 次调用 promptTokens=3866，比值 0.2908735234369122 = 29.09% ≤ 60%（§六 AC3）。 |
| AC4 | PASS | 按无入边且无出边逐节点比对：主金标孤立 ID 集合 `["n-ecmp"]` 与诊断 ID 集合完全相等，孤立率 1/50=2% < 15%；人为孤立节点正例同样精确命中；S4 输出边上的孤立集合同样与诊断一致（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成。AC1 使用候选脚本默认的 gold-input 口径（以主金标 50 个节点及章节目录作为 S4 输入，仅用 S4 输出边替换金标边），在真实 `qwen3.8-flash` 调用下 hard F1=0.6667（≥0.65）；另独立重跑一次得 F1=0.6897（≥0.65），均通过。AC2 校验输出文件中的每条边均有非空 `why` 与至少 1 条带非空 blocks 的证据，且证据确实绑定自 target/source 节点。AC3 由真实调用返回的 `promptTokens` 统计得出，章内推理与跨章推理对比为 29.09%，低于 60%。AC4 用独立计算的度数为 0 节点集合逐节点对照 `diagnoseIsolatedNodes`/`isolatedNodeStats` 输出，并用人为孤立节点作正例，全部一致。

非阻塞观察：真实模型两次运行边数分别为 55/64，hard F1 为 0.6667/0.6897，说明输出存在模型随机性；本轮两次均满足 ≥0.65，但 0.6667 距阈值 0.65 余量仅 0.0167，若后续更换模型或提示词需重新实跑 AC1–AC4。

## 四、复现步骤

环境：Node 22 / pnpm 11 / Windows 11 或 Ubuntu 22.04；真实模型调用需要环境变量 `DASHSCOPE_API_KEY`（进程环境或 `.env.local` 注入，严禁打印或提交值）。以下命令工作目录均为 `H:/ExamGraph`。

```bash
cd H:/ExamGraph
pnpm install

# AC1：真实 S4 推理产出预测边与报告（默认 gold-input 口径）
pnpm agent04:gold

# AC1：用同一版主金标评估 hard 边 F1
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard

# AC2：逐条断言 why 非空且 evidence 至少 1 条、blocks 非空、证据来源于 target/source 节点
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; const pred=JSON.parse(readFileSync(".tmp/workflow/agent04/gold-input-predicted.json","utf8")); const gold=JSON.parse(readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")); const nodeById=new Map(gold.nodes.map(n=>[n.id,n])); const badWhy=[],badEvidence=[],badBlocks=[],badBind=[]; let evidenceItems=0,blockRefs=0; for(const e of pred.edges){ if(typeof e.why!=="string"||e.why.trim()==="") badWhy.push(e.id); if(!Array.isArray(e.evidence)||e.evidence.length===0){ badEvidence.push(e.id); continue;} for(const ev of e.evidence){ evidenceItems++; if(!Array.isArray(ev.blocks)||ev.blocks.length===0) badBlocks.push(e.id); blockRefs+=ev.blocks.length; } const tEq=JSON.stringify(e.evidence)===JSON.stringify(nodeById.get(e.target)?.evidence); const sEq=JSON.stringify(e.evidence)===JSON.stringify(nodeById.get(e.source)?.evidence); if(!tEq&&!sEq) badBind.push(e.id); } const typeCounts={}; for(const e of pred.edges) typeCounts[e.type]=(typeCounts[e.type]??0)+1; console.log(JSON.stringify({edges:pred.edges.length,typeCounts,missingWhy:badWhy.length,missingEvidence:badEvidence.length,emptyEvidenceBlocks:badBlocks.length,evidenceItems,blockRefs,evidenceNotFromTargetOrSource:badBind.length,badWhySample:badWhy.slice(0,3),badEvidenceSample:badEvidence.slice(0,3)},null,2)); if(badWhy.length||badEvidence.length||badBlocks.length) process.exit(1);'

# AC3：读取真实调用的 usage 统计计算跨章/章内 token 比
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; const r=JSON.parse(readFileSync(".tmp/workflow/agent04/report.json","utf8")); const s=r.goldInput.stats; const ratio=s.crossPromptTokens/s.intraPromptTokens; const chapterTokenSum=s.chapters.reduce((a,c)=>a+c.promptTokens,0); console.log(JSON.stringify({model:r.model,promptVersion:r.goldInput.promptVersion,intraPromptTokens:s.intraPromptTokens,crossPromptTokens:s.crossPromptTokens,intraCalls:s.intraCalls,crossCalls:s.crossCalls,ratio,crossPercentOfIntra:(ratio*100).toFixed(4)+"%",limit:"60%",ok:ratio<=0.6,chapterTokenSumMatchesIntra:chapterTokenSum===s.intraPromptTokens,chapterPromptTokens:s.chapters.map(c=>c.promptTokens),crossCoreNodeIdsCount:s.crossCoreNodeIds.length,warnings:r.goldInput.warnings},null,2)); if(!(ratio<=0.6)) process.exit(1);'

# AC4：独立计算无入边无出边节点集合并与诊断清单逐节点比对，含人为孤立节点正例
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; import { diagnoseIsolatedNodes, isolatedNodeStats } from "./packages/agent/src/index.ts"; const gold=JSON.parse(readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")); const pred=JSON.parse(readFileSync(".tmp/workflow/agent04/gold-input-predicted.json","utf8")); const degreeZero=(nodes,edges)=>{const inS=new Set(),outS=new Set(); for(const e of edges){outS.add(e.source);inS.add(e.target)} return nodes.filter(n=>!inS.has(n.id)&&!outS.has(n.id)).map(n=>n.id).sort()}; const goldZero=degreeZero(gold.nodes,gold.edges); const goldDiag=diagnoseIsolatedNodes(gold.nodes,gold.edges); const goldDiagIds=goldDiag.map(d=>d.nodeId).sort(); const goldStats=isolatedNodeStats(gold.nodes,gold.edges); const predZero=degreeZero(gold.nodes,pred.edges); const predDiag=diagnoseIsolatedNodes(gold.nodes,pred.edges); const predStats=isolatedNodeStats(gold.nodes,pred.edges); const artNodes=[{id:"a",title:"A",chapterId:"ch1"},{id:"b",title:"B",chapterId:"ch1"},{id:"iso",title:"Iso",chapterId:"ch1"}]; const artDiag=diagnoseIsolatedNodes(artNodes,[{source:"a",target:"b"}]); console.log(JSON.stringify({gold:{totalNodes:gold.nodes.length,degreeZeroIds:goldZero,diagnosticIds:goldDiagIds,setsEqual:JSON.stringify(goldZero)===JSON.stringify(goldDiagIds),isolatedCount:goldStats.isolatedCount,rate:goldStats.rate,under15Percent:goldStats.rate<0.15,allDiagnosticsComplete:goldDiag.every(d=>d.code==="ISOLATED_NODE"&&d.reason.trim().length>0&&d.inDegree===0&&d.outDegree===0)},s4OutputOnGoldNodes:{totalNodes:gold.nodes.length,degreeZeroIds:predZero,diagnosticIds:predDiag.map(d=>d.nodeId).sort(),setsEqual:JSON.stringify(predZero)===JSON.stringify(predDiag.map(d=>d.nodeId).sort()),isolatedCount:predStats.isolatedCount,rate:predStats.rate},artificialPositive:{expected:["iso"],actual:artDiag.map(d=>d.nodeId),ok:JSON.stringify(artDiag.map(d=>d.nodeId))===JSON.stringify(["iso"]),diagnostic:artDiag[0]}},null,2)); if(!(JSON.stringify(goldZero)===JSON.stringify(goldDiagIds))||!(goldStats.rate<0.15)||!(JSON.stringify(artDiag.map(d=>d.nodeId))===JSON.stringify(["iso"]))) process.exit(1);'

# 批次附加检查
pnpm verify
pnpm schema:check
```

**复现稳定性**：AC2/AC3/AC4 对给定输入产物为确定性断言；AC1 依赖真实 LLM，本轮两次真实运行（间隔重跑）均通过：run1 hard F1=0.6667，run2 hard F1=0.6897；两次的边数与个别孤立节点不同，属模型输出随机性，判定结论一致为 PASS。

**最小复现数据**：`data/presets/tcpip-routing-2026/graph.json`（主金标 50 节点、59 边、8 章）。

## 五、解决方案

本轮无失败项，无需修复。维持当前实现。若后续调整 S4 提示词、模型、`S4_CROSS_CHAPTER_TOP_K` 或阈值，应重跑 AC1–AC4（重点观察真实 LLM 下 hard F1 相对 0.65 的余量）。

## 六、证据附录

### AC1

**执行命令 1（真实 S4 运行，工作目录 H:/ExamGraph）**

```bash
mkdir -p .tmp/workflow/qa-r1 && pnpm agent04:gold > .tmp/workflow/qa-r1/agent04-gold.log 2>&1; code=$?; echo "AGENT04_GOLD_EXIT=$code"; cat .tmp/workflow/qa-r1/agent04-gold.log
```

**真实输出 1**

```text
AGENT04_GOLD_EXIT=0
$ tsx scripts/agent04-gold.ts
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3843 outChars=991
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=5276 outChars=1181
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=7387 outChars=3063
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4037 outChars=1273
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3421 outChars=1333
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2027 outChars=749
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4805 outChars=1182
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=4431 outChars=638
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=9384 outChars=4353
{
  "provider": "dash",
  "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
  "model": "qwen3.8-flash",
  "goldPath": "H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json",
  "predictedPath": "H:\\ExamGraph\\.tmp\\workflow\\agent03\\predicted-graph.json",
  "goldInput": {
    "promptVersion": "s4_v1",
    "elapsedMs": 22530,
    "edgeChecks": {
      "edgeCount": 55,
      "typeCounts": {
        "soft": 17,
        "hard": 36,
        "related": 2
      },
      "missingWhy": 0,
      "missingEvidence": 0,
      "emptyEvidenceBlocks": 0
    },
    "stats": {
      "intraPromptTokens": 13291,
      "crossPromptTokens": 3866,
      "totalPromptTokens": 17157,
      "crossToIntraRatio": 0.2908735234369122,
      "intraCalls": 8,
      "crossCalls": 1,
      "crossCoreNodeIds": [
        "n-router",
        "n-distance-vector",
        "n-link-state",
        "n-encapsulation",
        "n-internetwork",
        "n-subnet-mask",
        "n-ipv4-address",
        "n-tcpip-stack",
        "n-ipv4-header",
        "n-protocol-port",
        "n-arp",
        "n-route-determine",
        "n-next-hop",
        "n-proxy-arp",
        "n-arp-security",
        "n-six-steps",
        "n-step1",
        "n-step2-3",
        "n-step4-6",
        "n-topology",
        "n-ospf-overview",
        "n-eigrp",
        "n-rip",
        "n-bgp",
        "n-ospf-neighbor",
        "n-acl",
        "n-dhcp-relay",
        "n-secondary-address",
        "n-unnumbered",
        "n-ipv6-header",
        "n-ipv6-addressing",
        "n-ipv6-motivation",
        "n-ipv6-nd",
        "n-ipv6-routing",
        "n-multicast-routing",
        "n-multicast-basics",
        "n-mpls",
        "n-igmp-mld",
        "n-vrrp"
      ],
      "duplicateEdgesMerged": 0,
      "invalidEdgesDropped": 4,
      "chapters": [
        {
          "chapterId": "ch1-general-routing",
          "ok": true,
          "promptTokens": 1717,
          "edgeCount": 10
        },
        {
          "chapterId": "ch2-tcpip-addressing",
          "ok": true,
          "promptTokens": 1742,
          "edgeCount": 6
        },
        {
          "chapterId": "ch3-ip-behavior",
          "ok": true,
          "promptTokens": 1634,
          "edgeCount": 5
        },
        {
          "chapterId": "ch4-routed-example",
          "ok": true,
          "promptTokens": 1633,
          "edgeCount": 5
        },
        {
          "chapterId": "ch5-routing-protocols",
          "ok": true,
          "promptTokens": 1771,
          "edgeCount": 6
        },
        {
          "chapterId": "ch6-access-extra",
          "ok": true,
          "promptTokens": 1478,
          "edgeCount": 2
        },
        {
          "chapterId": "ch7-ipv6",
          "ok": true,
          "promptTokens": 1661,
          "edgeCount": 7
        },
        {
          "chapterId": "ch8-multicast-mpls",
          "ok": true,
          "promptTokens": 1655,
          "edgeCount": 3
        }
      ]
    },
    "crossTokenRatioOk": true,
    "warnings": [],
    "isolated": {
      "diagnosticIds": [
        "n-rsvp",
        "n-vrrp"
      ],
      "independentIds": [
        "n-rsvp",
        "n-vrrp"
      ],
      "matchesDegreeZeroSet": true,
      "isolatedCount": 2,
      "totalNodes": 50,
      "isolatedRate": 0.04,
      "diagnostics": [
        {
          "code": "ISOLATED_NODE",
          "nodeId": "n-rsvp",
          "title": "RSVP",
          "chapterId": "ch8-multicast-mpls",
          "inDegree": 0,
          "outDegree": 0,
          "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
        },
        {
          "code": "ISOLATED_NODE",
          "nodeId": "n-vrrp",
          "title": "VRRP",
          "chapterId": "ch8-multicast-mpls",
          "inDegree": 0,
          "outDegree": 0,
          "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
        }
      ]
    },
    "metrics": {
      "nodes": {
        "tp": 50,
        "fp": 0,
        "fn": 0,
        "precision": 1,
        "recall": 1,
        "f1": 1
      },
      "hard": {
        "tp": 26,
        "fp": 10,
        "fn": 16,
        "precision": 0.7222222222222222,
        "recall": 0.6190476190476191,
        "f1": 0.6666666666666666
      },
      "soft": {
        "tp": 2,
        "fp": 15,
        "fn": 15,
        "precision": 0.11764705882352941,
        "recall": 0.11764705882352941,
        "f1": 0.11764705882352941
      },
      "allEdges": {
        "tp": 28,
        "fp": 25,
        "fn": 31,
        "precision": 0.5283018867924528,
        "recall": 0.4745762711864407,
        "f1": 0.5
      }
    }
  },
  "s3Input": null,
  "s3SkippedReason": "默认仅评估 gold-input（传 --with-s3 追加 S3 预测节点评估）",
  "goldIsolated": {
    "totalNodes": 50,
    "isolatedCount": 1,
    "isolatedIds": [
      "n-ecmp"
    ],
    "isolatedRate": 0.02,
    "under15Percent": true,
    "diagnosticIds": [
      "n-ecmp"
    ],
    "diagnosticMatchesIsolatedSet": true,
    "diagnostics": [
      {
        "code": "ISOLATED_NODE",
        "nodeId": "n-ecmp",
        "title": "Multipath routing",
        "chapterId": "ch5-routing-protocols",
        "inDegree": 0,
        "outDegree": 0,
        "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
      }
    ]
  },
  "artificialIsolatedPositive": {
    "expected": [
      "artificial-isolated"
    ],
    "actual": [
      "artificial-isolated"
    ],
    "ok": true,
    "diagnostics": [
      {
        "code": "ISOLATED_NODE",
        "nodeId": "artificial-isolated",
        "title": "Isolated",
        "chapterId": "ch1",
        "inDegree": 0,
        "outDegree": 0,
        "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
      }
    ]
  },
  "checks": {
    "goldInputHardF1Ok": true,
    "goldInputEdgeWhyEvidenceOk": true,
    "goldInputCrossTokenRatioOk": true,
    "goldInputIsolatedDiagnosticsOk": true,
    "goldIsolatedDiagnosticsMatch": true,
    "goldIsolatedRateUnder15": true,
    "artificialIsolatedPositiveOk": true
  },
  "allChecksPass": true,
  "paths": {
    "report": "H:\\ExamGraph\\.tmp\\workflow\\agent04\\report.json",
    "goldInputPredicted": "H:\\ExamGraph\\.tmp\\workflow\\agent04\\gold-input-predicted.json",
    "s3InputPredicted": null
  },
  "evalCommands": {
    "goldInput": "pnpm eval:f1 --gold H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json --predicted H:\\ExamGraph\\.tmp\\workflow\\agent04\\gold-input-predicted.json --type hard",
    "s3Input": null
  }
}
```

**执行命令 2（AC1 check：eval f1 --type hard，工作目录 H:/ExamGraph）**

```bash
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent04/gold-input-predicted.json --type hard; echo "EVAL_EXIT=$?"
```

**真实输出 2**

```text
$ tsx packages/eval/src/cli.ts f1 "--gold" "data/presets/tcpip-routing-2026/graph.json" "--predicted" ".tmp/workflow/agent04/gold-input-predicted.json" "--type" "hard"
{
  "type": "hard",
  "tp": 26,
  "fp": 10,
  "fn": 16,
  "precision": 0.7222222222222222,
  "recall": 0.6190476190476191,
  "f1": 0.6666666666666666
}
EVAL_EXIT=0
```

**复现稳定性重跑（独立第二次真实调用）**

执行命令：

```bash
cp .tmp/workflow/agent04/gold-input-predicted.json .tmp/workflow/qa-r1/run1-predicted.json && cp .tmp/workflow/agent04/report.json .tmp/workflow/qa-r1/run1-report.json && pnpm agent04:gold > .tmp/workflow/qa-r1/agent04-gold-run2.log 2>&1; code=$?; echo "RUN2_GOLD_EXIT=$code"; cat .tmp/workflow/qa-r1/agent04-gold-run2.log
```

真实输出：

```text
RUN2_GOLD_EXIT=0
$ tsx scripts/agent04-gold.ts
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2982 outChars=657
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=5029 outChars=2346
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=5711 outChars=1201
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3607 outChars=1166
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=2029 outChars=731
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3290 outChars=1409
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3779 outChars=850
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=3606 outChars=643
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=15958 outChars=8015
{
  "provider": "dash",
  "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
  "model": "qwen3.8-flash",
  "goldPath": "H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json",
  "predictedPath": "H:\\ExamGraph\\.tmp\\workflow\\agent03\\predicted-graph.json",
  "goldInput": {
    "promptVersion": "s4_v1",
    "elapsedMs": 27321.2,
    "edgeChecks": {
      "edgeCount": 64,
      "typeCounts": {
        "soft": 17,
        "hard": 45,
        "related": 2
      },
      "missingWhy": 0,
      "missingEvidence": 0,
      "emptyEvidenceBlocks": 0
    },
    "stats": {
      "intraPromptTokens": 13291,
      "crossPromptTokens": 3866,
      "totalPromptTokens": 17157,
      "crossToIntraRatio": 0.2908735234369122,
      "intraCalls": 8,
      "crossCalls": 1,
      "crossCoreNodeIds": [
        "n-router",
        "n-distance-vector",
        "n-link-state",
        "n-encapsulation",
        "n-internetwork",
        "n-subnet-mask",
        "n-ipv4-address",
        "n-tcpip-stack",
        "n-ipv4-header",
        "n-protocol-port",
        "n-arp",
        "n-route-determine",
        "n-next-hop",
        "n-proxy-arp",
        "n-arp-security",
        "n-six-steps",
        "n-step1",
        "n-step2-3",
        "n-step4-6",
        "n-topology",
        "n-ospf-overview",
        "n-eigrp",
        "n-rip",
        "n-bgp",
        "n-ospf-neighbor",
        "n-acl",
        "n-dhcp-relay",
        "n-secondary-address",
        "n-unnumbered",
        "n-ipv6-header",
        "n-ipv6-addressing",
        "n-ipv6-motivation",
        "n-ipv6-nd",
        "n-ipv6-routing",
        "n-multicast-routing",
        "n-multicast-basics",
        "n-mpls",
        "n-igmp-mld",
        "n-vrrp"
      ],
      "duplicateEdgesMerged": 0,
      "invalidEdgesDropped": 4,
      "chapters": [
        {
          "chapterId": "ch1-general-routing",
          "ok": true,
          "promptTokens": 1717,
          "edgeCount": 8
        },
        {
          "chapterId": "ch2-tcpip-addressing",
          "ok": true,
          "promptTokens": 1742,
          "edgeCount": 6
        },
        {
          "chapterId": "ch3-ip-behavior",
          "ok": true,
          "promptTokens": 1634,
          "edgeCount": 5
        },
        {
          "chapterId": "ch4-routed-example",
          "ok": true,
          "promptTokens": 1633,
          "edgeCount": 5
        },
        {
          "chapterId": "ch5-routing-protocols",
          "ok": true,
          "promptTokens": 1771,
          "edgeCount": 6
        },
        {
          "chapterId": "ch6-access-extra",
          "ok": true,
          "promptTokens": 1478,
          "edgeCount": 2
        },
        {
          "chapterId": "ch7-ipv6",
          "ok": true,
          "promptTokens": 1661,
          "edgeCount": 5
        },
        {
          "chapterId": "ch8-multicast-mpls",
          "ok": true,
          "promptTokens": 1655,
          "edgeCount": 3
        }
      ]
    },
    "crossTokenRatioOk": true,
    "warnings": [],
    "isolated": {
      "diagnosticIds": [
        "n-rsvp"
      ],
      "independentIds": [
        "n-rsvp"
      ],
      "matchesDegreeZeroSet": true,
      "isolatedCount": 1,
      "totalNodes": 50,
      "isolatedRate": 0.02,
      "diagnostics": [
        {
          "code": "ISOLATED_NODE",
          "nodeId": "n-rsvp",
          "title": "RSVP",
          "chapterId": "ch8-multicast-mpls",
          "inDegree": 0,
          "outDegree": 0,
          "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
        }
      ]
    },
    "metrics": {
      "nodes": {
        "tp": 50,
        "fp": 0,
        "fn": 0,
        "precision": 1,
        "recall": 1,
        "f1": 1
      },
      "hard": {
        "tp": 30,
        "fp": 15,
        "fn": 12,
        "precision": 0.6666666666666666,
        "recall": 0.7142857142857143,
        "f1": 0.689655172413793
      },
      "soft": {
        "tp": 2,
        "fp": 15,
        "fn": 15,
        "precision": 0.11764705882352941,
        "recall": 0.11764705882352941,
        "f1": 0.11764705882352941
      },
      "allEdges": {
        "tp": 32,
        "fp": 30,
        "fn": 27,
        "precision": 0.5161290322580645,
        "recall": 0.5423728813559322,
        "f1": 0.5289256198347108
      }
    }
  },
  "s3Input": null,
  "s3SkippedReason": "默认仅评估 gold-input（传 --with-s3 追加 S3 预测节点评估）",
  "goldIsolated": {
    "totalNodes": 50,
    "isolatedCount": 1,
    "isolatedIds": [
      "n-ecmp"
    ],
    "isolatedRate": 0.02,
    "under15Percent": true,
    "diagnosticIds": [
      "n-ecmp"
    ],
    "diagnosticMatchesIsolatedSet": true,
    "diagnostics": [
      {
        "code": "ISOLATED_NODE",
        "nodeId": "n-ecmp",
        "title": "Multipath routing",
        "chapterId": "ch5-routing-protocols",
        "inDegree": 0,
        "outDegree": 0,
        "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
      }
    ]
  },
  "artificialIsolatedPositive": {
    "expected": [
      "artificial-isolated"
    ],
    "actual": [
      "artificial-isolated"
    ],
    "ok": true,
    "diagnostics": [
      {
        "code": "ISOLATED_NODE",
        "nodeId": "artificial-isolated",
        "title": "Isolated",
        "chapterId": "ch1",
        "inDegree": 0,
        "outDegree": 0,
        "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
      }
    ]
  },
  "checks": {
    "goldInputHardF1Ok": true,
    "goldInputEdgeWhyEvidenceOk": true,
    "goldInputCrossTokenRatioOk": true,
    "goldInputIsolatedDiagnosticsOk": true,
    "goldIsolatedDiagnosticsMatch": true,
    "goldIsolatedRateUnder15": true,
    "artificialIsolatedPositiveOk": true
  },
  "allChecksPass": true,
  "paths": {
    "report": "H:\\ExamGraph\\.tmp\\workflow\\agent04\\report.json",
    "goldInputPredicted": "H:\\ExamGraph\\.tmp\\workflow\\agent04\\gold-input-predicted.json",
    "s3InputPredicted": null
  },
  "evalCommands": {
    "goldInput": "pnpm eval:f1 --gold H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json --predicted H:\\ExamGraph\\.tmp\\workflow\\agent04\\gold-input-predicted.json --type hard",
    "s3Input": null
  }
}
```

**判定**：PASS（run1 主结果 hard F1 = 0.6666666666666666 ≥ 0.65；run2 复跑 hard F1 = 0.689655172413793 ≥ 0.65）

### AC2

**执行命令**

```bash
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; const pred=JSON.parse(readFileSync(".tmp/workflow/agent04/gold-input-predicted.json","utf8")); const gold=JSON.parse(readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")); const nodeById=new Map(gold.nodes.map(n=>[n.id,n])); const badWhy=[],badEvidence=[],badBlocks=[],badBind=[]; let evidenceItems=0,blockRefs=0; for(const e of pred.edges){ if(typeof e.why!=="string"||e.why.trim()==="") badWhy.push(e.id); if(!Array.isArray(e.evidence)||e.evidence.length===0){ badEvidence.push(e.id); continue;} for(const ev of e.evidence){ evidenceItems++; if(!Array.isArray(ev.blocks)||ev.blocks.length===0) badBlocks.push(e.id); blockRefs+=ev.blocks.length; } const tEq=JSON.stringify(e.evidence)===JSON.stringify(nodeById.get(e.target)?.evidence); const sEq=JSON.stringify(e.evidence)===JSON.stringify(nodeById.get(e.source)?.evidence); if(!tEq&&!sEq) badBind.push(e.id); } const typeCounts={}; for(const e of pred.edges) typeCounts[e.type]=(typeCounts[e.type]??0)+1; console.log(JSON.stringify({edges:pred.edges.length,typeCounts,missingWhy:badWhy.length,missingEvidence:badEvidence.length,emptyEvidenceBlocks:badBlocks.length,evidenceItems,blockRefs,evidenceNotFromTargetOrSource:badBind.length,badWhySample:badWhy.slice(0,3),badEvidenceSample:badEvidence.slice(0,3)},null,2)); if(badWhy.length||badEvidence.length||badBlocks.length) process.exit(1);'; echo "AC2_EXIT=$?"
```

**真实输出**

```text
{
  "edges": 55,
  "typeCounts": {
    "soft": 17,
    "hard": 36,
    "related": 2
  },
  "missingWhy": 0,
  "missingEvidence": 0,
  "emptyEvidenceBlocks": 0,
  "evidenceItems": 91,
  "blockRefs": 182,
  "evidenceNotFromTargetOrSource": 0,
  "badWhySample": [],
  "badEvidenceSample": []
}
AC2_EXIT=0
```

**判定**：PASS（缺失 why 数为 0，缺失 evidence 数为 0；所有 55 条边均有非空 why 与至少 1 条带 blocks 的真实证据）

### AC3

**执行命令**

```bash
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; const r=JSON.parse(readFileSync(".tmp/workflow/agent04/report.json","utf8")); const s=r.goldInput.stats; const ratio=s.crossPromptTokens/s.intraPromptTokens; const chapterTokenSum=s.chapters.reduce((a,c)=>a+c.promptTokens,0); console.log(JSON.stringify({model:r.model,promptVersion:r.goldInput.promptVersion,intraPromptTokens:s.intraPromptTokens,crossPromptTokens:s.crossPromptTokens,intraCalls:s.intraCalls,crossCalls:s.crossCalls,ratio,crossPercentOfIntra:(ratio*100).toFixed(4)+"%",limit:"60%",ok:ratio<=0.6,chapterTokenSumMatchesIntra:chapterTokenSum===s.intraPromptTokens,chapterPromptTokens:s.chapters.map(c=>c.promptTokens),crossCoreNodeIdsCount:s.crossCoreNodeIds.length,warnings:r.goldInput.warnings},null,2)); if(!(ratio<=0.6)) process.exit(1);'; echo "AC3_EXIT=$?"
```

**真实输出**

```text
{
  "model": "qwen3.8-flash",
  "promptVersion": "s4_v1",
  "intraPromptTokens": 13291,
  "crossPromptTokens": 3866,
  "intraCalls": 8,
  "crossCalls": 1,
  "ratio": 0.2908735234369122,
  "crossPercentOfIntra": "29.0874%",
  "limit": "60%",
  "ok": true,
  "chapterTokenSumMatchesIntra": true,
  "chapterPromptTokens": [1717, 1742, 1634, 1633, 1771, 1478, 1661, 1655],
  "crossCoreNodeIdsCount": 39,
  "warnings": []
}
AC3_EXIT=0
```

**判定**：PASS（跨章 promptTokens 3866 / 章内 promptTokens 13291 = 0.2908735234369122 ≤ 0.6）

### AC4

**执行命令**

```bash
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; import { diagnoseIsolatedNodes, isolatedNodeStats } from "./packages/agent/src/index.ts"; const gold=JSON.parse(readFileSync("data/presets/tcpip-routing-2026/graph.json","utf8")); const pred=JSON.parse(readFileSync(".tmp/workflow/agent04/gold-input-predicted.json","utf8")); const degreeZero=(nodes,edges)=>{const inS=new Set(),outS=new Set(); for(const e of edges){outS.add(e.source);inS.add(e.target)} return nodes.filter(n=>!inS.has(n.id)&&!outS.has(n.id)).map(n=>n.id).sort()}; const goldZero=degreeZero(gold.nodes,gold.edges); const goldDiag=diagnoseIsolatedNodes(gold.nodes,gold.edges); const goldDiagIds=goldDiag.map(d=>d.nodeId).sort(); const goldStats=isolatedNodeStats(gold.nodes,gold.edges); const predZero=degreeZero(gold.nodes,pred.edges); const predDiag=diagnoseIsolatedNodes(gold.nodes,pred.edges); const predStats=isolatedNodeStats(gold.nodes,pred.edges); const artNodes=[{id:"a",title:"A",chapterId:"ch1"},{id:"b",title:"B",chapterId:"ch1"},{id:"iso",title:"Iso",chapterId:"ch1"}]; const artDiag=diagnoseIsolatedNodes(artNodes,[{source:"a",target:"b"}]); console.log(JSON.stringify({gold:{totalNodes:gold.nodes.length,degreeZeroIds:goldZero,diagnosticIds:goldDiagIds,setsEqual:JSON.stringify(goldZero)===JSON.stringify(goldDiagIds),isolatedCount:goldStats.isolatedCount,rate:goldStats.rate,under15Percent:goldStats.rate<0.15,allDiagnosticsComplete:goldDiag.every(d=>d.code==="ISOLATED_NODE"&&d.reason.trim().length>0&&d.inDegree===0&&d.outDegree===0)},s4OutputOnGoldNodes:{totalNodes:gold.nodes.length,degreeZeroIds:predZero,diagnosticIds:predDiag.map(d=>d.nodeId).sort(),setsEqual:JSON.stringify(predZero)===JSON.stringify(predDiag.map(d=>d.nodeId).sort()),isolatedCount:predStats.isolatedCount,rate:predStats.rate},artificialPositive:{expected:["iso"],actual:artDiag.map(d=>d.nodeId),ok:JSON.stringify(artDiag.map(d=>d.nodeId))===JSON.stringify(["iso"]),diagnostic:artDiag[0]}},null,2)); if(!(JSON.stringify(goldZero)===JSON.stringify(goldDiagIds))||!(goldStats.rate<0.15)||!(JSON.stringify(artDiag.map(d=>d.nodeId))===JSON.stringify(["iso"]))) process.exit(1);'; echo "AC4_EXIT=$?"
```

**真实输出**

```text
{
  "gold": {
    "totalNodes": 50,
    "degreeZeroIds": [
      "n-ecmp"
    ],
    "diagnosticIds": [
      "n-ecmp"
    ],
    "setsEqual": true,
    "isolatedCount": 1,
    "rate": 0.02,
    "under15Percent": true,
    "allDiagnosticsComplete": true
  },
  "s4OutputOnGoldNodes": {
    "totalNodes": 50,
    "degreeZeroIds": [
      "n-rsvp",
      "n-vrrp"
    ],
    "diagnosticIds": [
      "n-rsvp",
      "n-vrrp"
    ],
    "setsEqual": true,
    "isolatedCount": 2,
    "rate": 0.04
  },
  "artificialPositive": {
    "expected": [
      "iso"
    ],
    "actual": [
      "iso"
    ],
    "ok": true,
    "diagnostic": {
      "code": "ISOLATED_NODE",
      "nodeId": "iso",
      "title": "Iso",
      "chapterId": "ch1",
      "inDegree": 0,
      "outDegree": 0,
      "reason": "无入边也无出边：S4 未识别到该节点的先修或被先修关系，请人工核对该节点是否为独立知识点或存在漏抽依赖。"
    }
  }
}
AC4_EXIT=0
```

**判定**：PASS（主金标孤立节点集合与诊断 ID 集合均为 `["n-ecmp"]`，孤立率 0.02 < 0.15；人为孤立节点正例 `["iso"]` 精确命中且诊断含 code/nodeId/title/chapterId/inDegree/outDegree/reason）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 退出码 0；lint、typecheck、全量 test、check:boundaries、check:strict 正反例全部通过（原文见下方） |
| 本 feature 的公开契约 | PASS | schema 未改动（`git diff -- packages/schema` 为空）；`pnpm schema:check` 32/32 一致；agent 包导出 S4 符号；eval CLI 新增可选 `--type hard\|soft\|allEdges` 且无 `--type` 时保持原输出、退出码 0 |
| 无密钥入库 | PASS | 改动文件与 diff 中无密钥模式命中；`.env.local` 已 gitignore 且不在 git status 中；未打印密钥值 |
| ADR-3 包边界 | PASS | `check:boundaries` 扫描 `packages/{schema,engine,docparse}` 88 文件 0 违规；`s4-edges.ts` 无 `node:*` 导入（`packages/agent` 不在 ADR-3 受限包内，测试与 scripts 的 Node API 不违规） |

**`pnpm verify` 执行命令**

```bash
mkdir -p .tmp/workflow/qa-r1 && (pnpm verify > .tmp/workflow/qa-r1/verify.log 2>&1; echo $? > .tmp/workflow/qa-r1/verify.exit) </dev/null
```

**退出码与完整输出**

```text
$ cat .tmp/workflow/qa-r1/verify.exit
0
$ cat .tmp/workflow/qa-r1/verify.log
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  14:12:13
packages/schema test:    Duration  292ms (import 59%, tests 24%, transform 14%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  14:12:14
packages/docparse test:    Duration  1.19s (tests 50%, import 39%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  14:12:14
packages/db test:    Duration  1.25s (import 95%, worker 2%, transform 2%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  4 passed (4)
packages/media test:       Tests  35 passed (35)
packages/media test:    Start at  14:12:15
packages/media test:    Duration  370ms (import 68%, tests 19%, transform 10%, worker 4%)
packages/media test: Done
apps/web test:  Test Files  5 passed (5)
apps/web test:       Tests  30 passed (30)
apps/web test:    Start at  14:12:14
apps/web test:    Duration  1.89s (environment 86%, import 9%, tests 3%, transform 2%)
apps/web test: Done
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Start at  14:12:14
packages/engine test:    Duration  40.70s (tests 95%, import 3%, transform 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Start at  14:12:55
packages/eval test:    Duration  2.90s (tests 78%, import 17%, transform 3%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  7 passed (7)
packages/agent test:       Tests  42 passed (42)
packages/agent test:    Start at  14:12:55
packages/agent test:    Duration  3.45s (tests 70%, import 25%, transform 4%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797315179298,"pid":63724,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797315179301,"pid":63724,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.5430999999999813,"msg":"request completed"}
apps/api test:  Test Files  7 passed | 1 skipped (8)
apps/api test:       Tests  44 passed | 7 skipped (51)
apps/api test:    Start at  14:12:58
apps/api test:    Duration  2.37s (tests 66%, import 30%, transform 3%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  14:13:01
   Duration  7.02s (tests 91%, import 7%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-zaHJAt/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-zaHJAt/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-zaHJAt/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-zaHJAt/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**契约与边界检查原文**

```text
$ pnpm schema:check
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
  PASS  Chapter                一致
  PASS  KnowledgeNode          一致
  PASS  KnowledgeEdge          一致
  PASS  ExamQuestion           一致
  PASS  ScopeSignal            一致
  PASS  HomeworkItem           一致
  PASS  CourseGraph            一致
  PASS  LectureSection         一致
  PASS  Lecture                一致
  PASS  DiagramNode            一致
  PASS  DiagramEdge            一致
  PASS  DiagramSpec            一致
  PASS  AudioSegment           一致
  PASS  AudioAsset             一致
  PASS  VoiceProfile           一致
  PASS  EdgeEdit               一致
  PASS  UserEdits              一致
  PASS  UserStudyState         一致
  PASS  LearningEvent          一致
  PASS  PlanParams             一致
  PASS  ExplainCard            一致
  PASS  PlanTask               一致
  PASS  ConfusionFactors       一致
  PASS  PlanDesign             一致
  PASS  Plan                   一致
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致
全部 32 个 schema 一致
SCHEMA_CHECK_EXIT=0

$ pnpm exec tsx -e 'import * as agent from "./packages/agent/src/index.ts"; const names=Object.keys(agent).filter(k=>/S4|extractEdges|Isolated|CROSS/.test(k)).sort(); console.log(JSON.stringify({exportedS4Symbols:names,count:names.length,hasExtractEdges:typeof agent.extractEdges==="function",hasDiagnose:typeof agent.diagnoseIsolatedNodes==="function",hasStats:typeof agent.isolatedNodeStats==="function"},null,2));'; echo "EXPORT_EXIT=$?"
{
  "exportedS4Symbols": [
    "S4ModelEdgeSchema",
    "S4OutputSchema",
    "S4_CROSS_CHAPTER_TOP_K",
    "S4_CROSS_TOKEN_RATIO_LIMIT",
    "S4_DEFAULT_CONCURRENCY",
    "S4_PROMPT_VERSION",
    "diagnoseIsolatedNodes",
    "extractEdges"
  ],
  "count": 8,
  "hasExtractEdges": true,
  "hasDiagnose": true,
  "hasStats": true
}
EXPORT_EXIT=0

$ git diff --numstat -- packages/schema; echo "SCHEMA_DIFF_NUMSTAT_EMPTY=$( [ -z "$(git diff -- packages/schema)" ] && echo yes || echo no )"
SCHEMA_DIFF_NUMSTAT_EMPTY=yes

$ git diff -- package.json packages/agent/src/index.ts packages/eval/src/cli.ts | grep -nE 'sk-[A-Za-z0-9]|API_KEY[[:space:]]*=|SECRET[[:space:]]*=' || echo "NO_SECRET_IN_TRACKED_DIFF"; for f in packages/agent/prompts/s4_v1.md packages/agent/src/stages/s4-edges.test.ts packages/agent/src/stages/s4-edges.ts scripts/agent04-gold.ts; do grep -nE 'sk-[A-Za-z0-9]|API_KEY[[:space:]]*=|SECRET[[:space:]]*=' "$f" || echo "NO_SECRET $f"; done; git check-ignore -v .env.local
warning: in the working copy of 'package.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/src/index.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/eval/src/cli.ts', LF will be replaced by CRLF the next time Git touches it
NO_SECRET_IN_TRACKED_DIFF
NO_SECRET packages/agent/prompts/s4_v1.md
NO_SECRET packages/agent/src/stages/s4-edges.test.ts
NO_SECRET packages/agent/src/stages/s4-edges.ts
NO_SECRET scripts/agent04-gold.ts
.gitignore:11:.env.local	.env.local
IGNORE_EXIT=0

$ grep -nE "from ['\"]node:|import ['\"]node:|require\(['\"]node:" packages/agent/src/stages/s4-edges.ts || echo "NO_NODE_STDLIB_IMPORT_IN_S4_SRC"; echo "GREP_EXIT=$?"
NO_NODE_STDLIB_IMPORT_IN_S4_SRC
GREP_EXIT=0

$ pnpm --filter @examgraph/agent test -- s4-edges 2>&1; echo "S4_TEST_EXIT=$?"
$ vitest run "--" "s4-edges"

 RUN  v5.1.2 H:/ExamGraph/packages/agent


 Test Files  7 passed (7)
      Tests  42 passed (42)
   Start at  14:14:22
   Duration  3.34s (tests 74%, import 21%, transform 4%, worker 1%)

S4_TEST_EXIT=0
```

## 八、规格疑问

无。AC1 本轮按候选脚本默认 gold-input 口径验证（以主金标节点作为 S4 输入，仅替换边后交给 `pnpm eval:f1 --type hard`）；与 `examgraph.md §5.4` 及 `feature_list.json` 的 AC1 描述不冲突。

## 九、结论摘要（不超过 5 行）

AGENT-04 round 1 总判定 PASS：AC1 真实运行 hard F1=0.6667（重跑 0.6897）≥0.65；AC2 55 条边缺 why/证据均为 0；AC3 跨章/章内 promptTokens 比 29.09% ≤ 60%；AC4 主金标孤立集合与诊断一致且孤立率 2% < 15%。共同基线 `pnpm verify` 退出码 0，32 份 schema 一致，ADR-3 边界 0 违规，无密钥入库。无失败项或阻塞点，可由父 Agent 归档并进入提交流程。
