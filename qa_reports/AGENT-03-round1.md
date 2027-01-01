# 验收报告 · AGENT-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-03 |
| feature_title | S2 按章切分，S3 按章抽取并汇总为全课程 30–80 个知识点及术语表 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-15 / T6**（按实际验收日 + 排期日记录） |
| 报告生成时间 | 2026-12-15 13:35 |
| 代码基线 | dev HEAD `c49f1a2b92b35c9346fdbc0a4ebfb578fee27614` + 当前工作区待提交候选变更（`git status --porcelain` 原文见 `qa_reports/ENGINE-11-round1.md` §七；验收期间源码与测试未改动） |
| 验收方 | QA-R1-EAM（未参与实现、全新上下文的独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实运行 `pnpm agent03:gold`（主金标 178 页 PPTX，11 章），S3 产出 60 个节点，在 30–80 范围内；`pendingChapters=[]`（§六 AC1）。 |
| AC2 | PASS | 按 2026-12-15 负责人裁决的「页幅+标题贪心配对」生成映射后走现有 `pnpm eval:f1`：tp=44、fp=16、fn=6、P=0.7333、R=0.88、F1=0.8000 ≥ 0.70；配对映射哈希两次一致（§六 AC2）。 |
| AC3 | PASS | 主金标 60 节点全部带有效证据（134 条 evidence、690 个 block 引用，无效页/块 0、空 blocks 0）；同号页/无效页/无效块/空 blocks 负例均被过滤或丢弃（§六 AC3）。 |
| AC4 | PASS | `notes-heavy` 源码真值：有备注时 S3 请求 `user` 含备注原文与 `note!sp2` 块头，响应含备注节点；删除备注后 `user` 与响应均缺失该备注；另验删除正文后仅备注节点，正文与备注可分别影响抽取（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成。AC1 真实 LLM 实跑产出 60 节点；AC2 按负责人裁定的配对规则用 TRACK-02 `eval:f1` 得 F1 0.80；AC3 真实与合成负例证据校验全部通过；AC4 通过 mock 最外层 LLMClient 与真实 LLMClient+stub provider 两层取证确认备注/正文均进入 S3 抽取输入且可分别影响结果。

## 四、复现步骤

环境：Node 22 / pnpm 11 / Windows 11 或 Ubuntu 22.04。真实 LLM 实跑需环境变量 `DASHSCOPE_API_KEY`（`.env.local` 或进程环境注入，不得打印值）。

```bash
cd H:/ExamGraph
pnpm install

# AC1：真实运行主金标 S2/S3，产出 .tmp/workflow/agent03/predicted-graph.json
pnpm agent03:gold

# AC2：按负责人裁定的页幅+标题贪心配对，再用 TRACK-02 eval:f1 评估
pnpm agent03:pair
pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent03/predicted-paired.json

# AC3：将主金标预测节点逐项解析回源 PPTX 的页/块引用（完整命令见 §六 AC3 第一条）
pnpm exec tsx -e 'import { readFileSync } from "node:fs"; import { parsePptx } from "./packages/docparse/src/index.ts"; const bytes=new Uint8Array(readFileSync("data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx")); const {pages}=parsePptx(bytes,{docId:"tcpip-2026-pptx"}); const pageMap=new Map(); for(const p of pages) pageMap.set(p.docId+"@"+p.page, new Map(p.blocks.map(b=>[b.id,b]))); const pred=JSON.parse(readFileSync(".tmp/workflow/agent03/predicted-graph.json","utf8")); let nodesWithEvidence=0, evidenceItems=0, blockRefs=0, invalidRefs=0, emptyBlocks=0; const bad=[]; for(const n of pred.nodes){ if(n.evidence.length>0) nodesWithEvidence++; for(const ev of n.evidence){ evidenceItems++; if(!Array.isArray(ev.blocks)||ev.blocks.length===0){emptyBlocks++; bad.push({node:n.id,ev,reason:"empty-blocks"}); continue;} const blocks=pageMap.get(ev.docId+"@"+ev.page); if(!blocks){invalidRefs++; bad.push({node:n.id,ev,reason:"missing-page"}); continue;} for(const bid of ev.blocks){ const b=blocks.get(bid); if(!b){invalidRefs++; bad.push({node:n.id,ev,block:bid,reason:"missing-block"});} else {blockRefs++; if(typeof b.text==="string"&&b.text.trim()===""&&b.kind!=="image"){/*text may be empty for image*/}}} } } console.log(JSON.stringify({parsedPages:pages.length, nodes:pred.nodes.length, nodesWithEvidence, evidenceItems, blockRefs, invalidRefs, emptyBlocks, badRefsSample:bad.slice(0,5)},null,2));'

# AC3：已知文档集上的同号页/无效页/无效块/空 blocks 负例（完整命令见 §六 AC3 第二条）

# AC4：mock 最外层 LLMClient 捕获 request.user，删除备注/正文分别对照（完整命令见 §六 AC4 第一、二条）
```

**复现稳定性**：每次必现（AC3/AC4 的 mock 与固定响应完全确定；AC1 依赖真实 LLM，本次运行产出 60 节点，待补 0）。

**最小复现数据**：`data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`（AC1）、`data/presets/tcpip-routing-2026/graph.json`（AC2）、`packages/docparse/src/testing/fixtures.ts` 的 `notesHeavySpec`（AC4，通过 `buildPptx` 现场生成 PPTX）。

## 五、解决方案

本轮无失败项，无需修复。维持当前实现；后续若调整 S3 证据白名单、S2 章节约束、配对规则或提示词版本，应重新实跑 AC1–AC4（含主金标 F1 与 notes-heavy 对照）。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm agent03:gold > .tmp/workflow/qa-r1/agent03-gold.log 2>&1; code=$?; echo "AGENT03_GOLD_EXIT=$code"; cat .tmp/workflow/qa-r1/agent03-gold.log
```

**真实输出**

```text
AGENT03_GOLD_EXIT=0
$ tsx scripts/agent03-gold.ts
[provider] tier=fast model=qwen3.8-flash elapsedMs=5048 outChars=1479
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12046 outChars=4844
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14693 outChars=6416
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=21205 outChars=11801
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=14180 outChars=6477
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=17069 outChars=9068
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=10238 outChars=4244
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=12328 outChars=4872
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=21316 outChars=11053
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=18465 outChars=9042
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=19596 outChars=8486
[provider] tier=reasoning model=qwen3.8-flash elapsedMs=32738 outChars=12213
{
  "provider": "dash",
  "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
  "models": {
    "fast": "qwen3.8-flash",
    "reasoning": "qwen3.8-flash"
  },
  "pages": 178,
  "s2": {
    "degraded": false,
    "chapters": [
      {
        "id": "ch1",
        "title": "TCP/IP: Concepts and IP Routing",
        "order": 0,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 1,
        "pageTo": 3
      },
      {
        "id": "ch2",
        "title": "General routing concepts",
        "order": 1,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 4,
        "pageTo": 41
      },
      {
        "id": "ch3",
        "title": "TCP/IP",
        "order": 2,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 42,
        "pageTo": 66
      },
      {
        "id": "ch4",
        "title": "Internet Protocol behavior",
        "order": 3,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 67,
        "pageTo": 93
      },
      {
        "id": "ch5",
        "title": "IP in a routed internetwork: a complete example",
        "order": 4,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 94,
        "pageTo": 104
      },
      {
        "id": "ch6",
        "title": "IP routing protocols",
        "order": 5,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 105,
        "pageTo": 134
      },
      {
        "id": "ch7",
        "title": "Controlling IP access",
        "order": 6,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 135,
        "pageTo": 140
      },
      {
        "id": "ch8",
        "title": "Additional IP routing topics",
        "order": 7,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 141,
        "pageTo": 145
      },
      {
        "id": "ch9",
        "title": "IPv6: from 'IPng' to the dominant protocol",
        "order": 8,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 146,
        "pageTo": 157
      },
      {
        "id": "ch10",
        "title": "IP multicast",
        "order": 9,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 158,
        "pageTo": 167
      },
      {
        "id": "ch11",
        "title": "MPLS and VRRP",
        "order": 10,
        "docId": "tcpip-2026-pptx",
        "pageFrom": 168,
        "pageTo": 178
      }
    ],
    "warnings": [],
    "elapsedMs": 5054.4
  },
  "s3": {
    "nodeCount": 60,
    "nodeCountOk": true,
    "termsCount": 179,
    "chapters": [
      {
        "chapterId": "ch1",
        "status": "ok",
        "attempts": 1,
        "nodes": 3
      },
      {
        "chapterId": "ch2",
        "status": "ok",
        "attempts": 1,
        "nodes": 6
      },
      {
        "chapterId": "ch3",
        "status": "ok",
        "attempts": 1,
        "nodes": 6
      },
      {
        "chapterId": "ch4",
        "status": "ok",
        "attempts": 1,
        "nodes": 6
      },
      {
        "chapterId": "ch5",
        "status": "ok",
        "attempts": 1,
        "nodes": 7
      },
      {
        "chapterId": "ch6",
        "status": "ok",
        "attempts": 1,
        "nodes": 7
      },
      {
        "chapterId": "ch7",
        "status": "ok",
        "attempts": 1,
        "nodes": 3
      },
      {
        "chapterId": "ch8",
        "status": "ok",
        "attempts": 1,
        "nodes": 4
      },
      {
        "chapterId": "ch9",
        "status": "ok",
        "attempts": 1,
        "nodes": 6
      },
      {
        "chapterId": "ch10",
        "status": "ok",
        "attempts": 1,
        "nodes": 7
      },
      {
        "chapterId": "ch11",
        "status": "ok",
        "attempts": 1,
        "nodes": 5
      }
    ],
    "pendingChapters": [],
    "warnings": [],
    "elapsedMs": 71856.2
  },
  "usage": {
    "course": 237883,
    "job": 237883,
    "step": 0,
    "warning": false,
    "blocked": false
  },
  "predictedPath": "H:\\ExamGraph\\.tmp\\workflow\\agent03\\predicted-graph.json",
  "nextCommand": "pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent03/predicted-graph.json"
}
```

**判定**：PASS。真实主金标课程 S2 得到 11 章（未降级），S3 产出 `nodeCount=60`（满足 30–80），`pendingChapters=[]`，所有章节实例均 `status=ok, attempts=1`。

### AC2

**执行命令（配对 + TRACK-02 F1）**

```bash
cd H:/ExamGraph && pnpm agent03:pair | tee .tmp/workflow/qa-r1/agent03-pair.log; echo "PAIR_EXIT=${PIPESTATUS[0]}"
cd H:/ExamGraph && pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent03/predicted-paired.json | tee .tmp/workflow/qa-r1/agent03-f1.log; echo "F1_EXIT=${PIPESTATUS[0]}"
```

**真实输出（配对）**

```text
{
  "metrics": {
    "tp": 44,
    "fp": 16,
    "fn": 6,
    "precision": 0.7333,
    "recall": 0.88,
    "f1": 0.8
  },
  "pairCount": 44,
  "unmatchedPredicted": 16,
  "unmatchedGold": 6,
  "mappingPath": "H:\\ExamGraph\\.tmp\\workflow\\agent03\\node-pairing.json",
  "pairedPredictedPath": "H:\\ExamGraph\\.tmp\\workflow\\agent03\\predicted-paired.json",
  "evalCommand": "pnpm eval:f1 --gold H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json --predicted H:\\ExamGraph\\.tmp\\workflow\\agent03\\predicted-paired.json"
}
PAIR_EXIT=0
```

**真实输出（TRACK-02 `eval:f1`）**

```text
{
  "nodes": {
    "tp": 44,
    "fp": 16,
    "fn": 6,
    "precision": 0.7333333333333333,
    "recall": 0.88,
    "f1": 0.8
  },
  "hard": {
    "tp": 0,
    "fp": 0,
    "fn": 42,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "soft": {
    "tp": 0,
    "fp": 0,
    "fn": 17,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "allEdges": {
    "tp": 0,
    "fp": 0,
    "fn": 59,
    "precision": 0,
    "recall": 0,
    "f1": 0
  }
}
F1_EXIT=0
```

**配对规则与可复现性（映射写入 `.tmp/workflow/agent03/node-pairing.json`）**

**执行命令**

```bash
cd H:/ExamGraph && { h1=$(sha256sum .tmp/workflow/agent03/node-pairing.json | cut -d' ' -f1); pnpm agent03:pair > /dev/null; h2=$(sha256sum .tmp/workflow/agent03/node-pairing.json | cut -d' ' -f1); echo "pairing_hash_run1=$h1"; echo "pairing_hash_run2=$h2"; node -e "const m=require('./.tmp/workflow/agent03/node-pairing.json'); console.log(JSON.stringify({rule:m.rule,goldPath:m.goldPath,predictedPath:m.predictedPath,metrics:m.metrics,pairCount:m.pairCount,samplePairs:m.pairs.slice(0,3),unmatchedGold:m.unmatchedGold.map(n=>n.id)},null,2))"; } > .tmp/workflow/qa-r1/agent03-pair-rule.log 2>&1; cat .tmp/workflow/qa-r1/agent03-pair-rule.log
```

**真实输出**

```text
$ tsx scripts/agent03-pair.ts
pairing_hash_run1=af6d87e8b3e527202a576351381fb71abe5d9a343e34bf9cedcd0290d77bd50f
pairing_hash_run2=af6d87e8b3e527202a576351381fb71abe5d9a343e34bf9cedcd0290d77bd50f
{
  "rule": {
    "candidate": "同 docId 且 pageSpan 有交叠（闭区间）",
    "score": "0.5 * 标题归一化词元 Jaccard + 0.5 * 页幅重叠度（交集页数 / 较短页幅页数）",
    "assignment": "按 score 降序贪心一对一；平局依次按 Jaccard、重叠度、predictedId、goldId 升序",
    "titleTokens": "NFKC、小写、非字母数字切分、丢弃长度 <= 1 的词元",
    "pairedEvaluation": "已配对节点改用 gold id；未配对节点使用 pair-unmatched-<n> 与标题前缀，避免 eval 的标题匹配产生规则外命中"
  },
  "goldPath": "H:\\ExamGraph\\data\\presets\\tcpip-routing-2026\\graph.json",
  "predictedPath": "H:\\ExamGraph\\.tmp\\workflow\\agent03\\predicted-graph.json",
  "metrics": {
    "tp": 44,
    "fp": 16,
    "fn": 6,
    "precision": 0.7333333333333333,
    "recall": 0.88,
    "f1": 0.8
  },
  "pairCount": 44,
  "samplePairs": [
    {
      "predictedId": "n-addressing-and-encapsulation",
      "predictedTitle": "Addressing and Encapsulation",
      "predictedPageSpan": {
        "docId": "tcpip-2026-pptx",
        "from": 17,
        "to": 20
      },
      "goldId": "n-encapsulation",
      "goldTitle": "Encapsulation and addressing",
      "goldPageSpan": {
        "docId": "tcpip-2026-pptx",
        "from": 18,
        "to": 20
      },
      "titleJaccard": 1,
      "overlapRatio": 1,
      "score": 1
    },
    {
      "predictedId": "n-next-hop-gateway-lookup",
      "predictedTitle": "Next-Hop Gateway Lookup",
      "predictedPageSpan": {
        "docId": "tcpip-2026-pptx",
        "from": 73,
        "to": 75
      },
      "goldId": "n-next-hop",
      "goldTitle": "Next-hop gateway lookup",
      "goldPageSpan": {
        "docId": "tcpip-2026-pptx",
        "from": 72,
        "to": 75
      },
      "titleJaccard": 1,
      "overlapRatio": 1,
      "score": 1
    },
    {
      "predictedId": "n-proxy-arp",
      "predictedTitle": "Proxy ARP",
      "predictedPageSpan": {
        "docId": "tcpip-2026-pptx",
        "from": 89,
        "to": 92
      },
      "goldId": "n-proxy-arp",
      "goldTitle": "Proxy ARP",
      "goldPageSpan": {
        "docId": "tcpip-2026-pptx",
        "from": 89,
        "to": 92
      },
      "titleJaccard": 1,
      "overlapRatio": 1,
      "score": 1
    }
  ],
  "unmatchedGold": [
    "n-internetwork",
    "n-autonomous-system",
    "n-demux",
    "n-gratuitous-arp",
    "n-eigrp",
    "n-ipv6-transition"
  ]
}
```

**补充对照：未配对直接使用预测 id/标题时 TRACK-02 `eval:f1`**

**执行命令**

```bash
cd H:/ExamGraph && pnpm eval:f1 --gold data/presets/tcpip-routing-2026/graph.json --predicted .tmp/workflow/agent03/predicted-graph.json | tee .tmp/workflow/qa-r1/agent03-f1-raw.log; echo "F1_RAW_EXIT=${PIPESTATUS[0]}"
```

**真实输出**

```text
{
  "nodes": {
    "tp": 2,
    "fp": 58,
    "fn": 48,
    "precision": 0.03333333333333333,
    "recall": 0.04,
    "f1": 0.03636363636363636
  },
  "hard": {
    "tp": 0,
    "fp": 0,
    "fn": 42,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "soft": {
    "tp": 0,
    "fp": 0,
    "fn": 17,
    "precision": 0,
    "recall": 0,
    "f1": 0
  },
  "allEdges": {
    "tp": 0,
    "fp": 0,
    "fn": 59,
    "precision": 0,
    "recall": 0,
    "f1": 0
  }
}
F1_RAW_EXIT=0
```

**判定**：PASS。采用负责人 2026-12-15 裁决的 `页幅+标题贪心配对`（同 docId 且 pageSpan 有交叠，0.5×归一化词元 Jaccard + 0.5×页幅重叠度，降序贪心一对一，平局按 Jaccard/重叠度/predictedId/goldId），同一版金标 `tcpip-routing-2026/graph.json`（sha256 `7021e4e4b11a756c7ff3297b99b1d8d35f4437d59e34e50e4abbbe299458ca57`）下 `pnpm eval:f1` 输出 `nodes.f1=0.8`，tp=44、fp=16、fn=6、P=0.7333333333333333、R=0.88，≥ 0.70；`node-pairing.json` 两次运行哈希均为 `af6d87e8b3e527202a576351381fb71abe5d9a343e34bf9cedcd0290d77bd50f`。未配对节点在评估输入中被改为 `pair-unmatched-<n>` 且标题加前缀，`eval:f1` 的 tp=44 与配对对数 44 一致。

### AC3

**执行命令（主金标真实节点逐项解析 docId/page/blockId）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { readFileSync } from "node:fs"; import { parsePptx } from "./packages/docparse/src/index.ts"; const bytes=new Uint8Array(readFileSync("data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx")); const {pages}=parsePptx(bytes,{docId:"tcpip-2026-pptx"}); const pageMap=new Map(); for(const p of pages) pageMap.set(p.docId+"@"+p.page, new Map(p.blocks.map(b=>[b.id,b]))); const pred=JSON.parse(readFileSync(".tmp/workflow/agent03/predicted-graph.json","utf8")); let nodesWithEvidence=0, evidenceItems=0, blockRefs=0, invalidRefs=0, emptyBlocks=0; const bad=[]; for(const n of pred.nodes){ if(n.evidence.length>0) nodesWithEvidence++; for(const ev of n.evidence){ evidenceItems++; if(!Array.isArray(ev.blocks)||ev.blocks.length===0){emptyBlocks++; bad.push({node:n.id,ev,reason:"empty-blocks"}); continue;} const blocks=pageMap.get(ev.docId+"@"+ev.page); if(!blocks){invalidRefs++; bad.push({node:n.id,ev,reason:"missing-page"}); continue;} for(const bid of ev.blocks){ const b=blocks.get(bid); if(!b){invalidRefs++; bad.push({node:n.id,ev,block:bid,reason:"missing-block"});} else {blockRefs++; if(typeof b.text==="string"&&b.text.trim()===""&&b.kind!=="image"){/*text may be empty for image*/}}} } } console.log(JSON.stringify({parsedPages:pages.length, nodes:pred.nodes.length, nodesWithEvidence, evidenceItems, blockRefs, invalidRefs, emptyBlocks, badRefsSample:bad.slice(0,5)},null,2));' | tee .tmp/workflow/qa-r1/agent03-ac3-gold-refs.log
```

**真实输出**

```text
{
  "parsedPages": 178,
  "nodes": 60,
  "nodesWithEvidence": 60,
  "evidenceItems": 134,
  "blockRefs": 690,
  "invalidRefs": 0,
  "emptyBlocks": 0,
  "badRefsSample": []
}
```

**执行命令（已知文档集：同号页、无效页、无效块、空 blocks 负例）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { LLMClient, MemoryLedger, extractNodes } from "./packages/agent/src/index.ts"; (async () => { const tb=(id,role,order,text)=>({id,kind:"text",role,order,text}); const pages=[ {docId:"dA",page:1,kind:"pptx",width:1280,height:720,hasTextLayer:true,blocks:[tb("sp2","title",0,"标题"),tb("sp3","body",1,"正文")]}, {docId:"dA",page:2,kind:"pptx",width:1280,height:720,hasTextLayer:true,blocks:[tb("sp2","title",0,"第二页"),tb("sp5","body",1,"内容")]}, {docId:"dB",page:1,kind:"pptx",width:1280,height:720,hasTextLayer:true,blocks:[tb("sp9","body",0,"另一文档同号页")]} ]; const raw=(o={})=>({title:"知识点",summary:"总结",nodeType:"concept",difficulty:2,pageSpan:{from:1,to:1},terms:[],evidence:[{page:1,blocks:["sp3"]}],...o}); const nodes=[ raw({title:"Valid one",pageSpan:{from:1,to:2},evidence:[{page:1,blocks:["sp3","sp3"]}]}), raw({title:"Other doc page",evidence:[{page:1,blocks:["sp9"]}]}), raw({title:"Empty blocks",evidence:[{page:1,blocks:[]}]}), raw({title:"Bad page",evidence:[{page:9,blocks:["sp3"]}]}), raw({title:"Bad block",evidence:[{page:1,blocks:["nope"]}]}), raw({title:"Valid two",pageSpan:{from:1,to:9},evidence:[{page:2,blocks:["sp5"]}]}), raw({title:"Mixed evidence",pageSpan:{from:1,to:2},evidence:[{page:1,blocks:["sp3","ghost"]},{page:2,blocks:[]}]}) ]; const routes={fast:{primary:{provider:"stub",model:"m"},fallback:{provider:"stub",model:"m"}},reasoning:{primary:{provider:"stub",model:"m"},fallback:{provider:"stub",model:"m"}},verify:{primary:{provider:"stub",model:"m"},fallback:{provider:"stub",model:"m"}},vision:{primary:{provider:"stub",model:"m"},fallback:{provider:"stub",model:"m"}}}; const provider=async()=>({text:JSON.stringify({nodes}),usage:{promptTokens:1,completionTokens:1}}); const client=new LLMClient(routes,{stub:provider},new MemoryLedger()); const chapter={id:"ch1",title:"章",order:0,docId:"dA",pageFrom:1,pageTo:2}; const result=await extractNodes({pages,chapters:[chapter]},client,{courseId:"c",jobId:"j-ac3"}); const pageMap=new Map(); for(const p of pages) pageMap.set(p.docId+"@"+p.page,new Set(p.blocks.map(b=>b.id))); let evidenceItems=0,blockRefs=0,invalidRefs=0,emptyBlocks=0; for(const n of result.nodes){ for(const ev of n.evidence){ evidenceItems++; if(!ev.blocks||ev.blocks.length===0){emptyBlocks++; continue;} const allowed=pageMap.get(ev.docId+"@"+ev.page); if(!allowed){invalidRefs++; continue;} for(const b of ev.blocks){ if(!allowed.has(b)) invalidRefs++; else blockRefs++; } } } console.log(JSON.stringify({rawInputNodes:nodes.map(n=>n.title),outputNodes:result.nodes.map(n=>({title:n.title,pageSpan:n.pageSpan,evidence:n.evidence})),droppedTitles:nodes.map(n=>n.title).filter(t=>!result.nodes.some(o=>o.title===t)),warnings:result.warnings,evidenceItems,blockRefs,invalidRefs,emptyBlocks,chapterStatus:result.chapters},null,2)); })();' | tee .tmp/workflow/qa-r1/agent03-ac3-negative.log
```

**真实输出**

```text
{
  "rawInputNodes": [
    "Valid one",
    "Other doc page",
    "Empty blocks",
    "Bad page",
    "Bad block",
    "Valid two",
    "Mixed evidence"
  ],
  "outputNodes": [
    {
      "title": "Valid one",
      "pageSpan": {
        "docId": "dA",
        "from": 1,
        "to": 2
      },
      "evidence": [
        {
          "docId": "dA",
          "page": 1,
          "blocks": [
            "sp3"
          ]
        }
      ]
    },
    {
      "title": "Valid two",
      "pageSpan": {
        "docId": "dA",
        "from": 2,
        "to": 2
      },
      "evidence": [
        {
          "docId": "dA",
          "page": 2,
          "blocks": [
            "sp5"
          ]
        }
      ]
    },
    {
      "title": "Mixed evidence",
      "pageSpan": {
        "docId": "dA",
        "from": 1,
        "to": 2
      },
      "evidence": [
        {
          "docId": "dA",
          "page": 1,
          "blocks": [
            "sp3"
          ]
        }
      ]
    }
  ],
  "droppedTitles": [
    "Other doc page",
    "Empty blocks",
    "Bad page",
    "Bad block"
  ],
  "warnings": [
    "S3 第 ch1 章丢弃 4 个无有效证据的节点"
  ],
  "evidenceItems": 3,
  "blockRefs": 3,
  "invalidRefs": 0,
  "emptyBlocks": 0,
  "chapterStatus": [
    {
      "chapterId": "ch1",
      "status": "ok",
      "attempts": 1,
      "nodes": [
        {
          "id": "n-valid-one",
          "chapterId": "ch1",
          "title": "Valid one",
          "summary": "总结",
          "nodeType": "concept",
          "difficulty": 2,
          "pageSpan": {
            "docId": "dA",
            "from": 1,
            "to": 2
          },
          "terms": [],
          "evidence": [
            {
              "docId": "dA",
              "page": 1,
              "blocks": [
                "sp3"
              ]
            }
          ]
        },
        {
          "id": "n-valid-two",
          "chapterId": "ch1",
          "title": "Valid two",
          "summary": "总结",
          "nodeType": "concept",
          "difficulty": 2,
          "pageSpan": {
            "docId": "dA",
            "from": 2,
            "to": 2
          },
          "terms": [],
          "evidence": [
            {
              "docId": "dA",
              "page": 2,
              "blocks": [
                "sp5"
              ]
            }
          ]
        },
        {
          "id": "n-mixed-evidence",
          "chapterId": "ch1",
          "title": "Mixed evidence",
          "summary": "总结",
          "nodeType": "concept",
          "difficulty": 2,
          "pageSpan": {
            "docId": "dA",
            "from": 1,
            "to": 2
          },
          "terms": [],
          "evidence": [
            {
              "docId": "dA",
              "page": 1,
              "blocks": [
                "sp3"
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

**判定**：PASS。主金标 60/60 节点带证据，134 条 evidence、690 个 block 引用全部可解析，`invalidRefs=0`、`emptyBlocks=0`；负例中 7 个输入节点仅保留 3 个有有效证据节点（输出证据 3 条、3 个块引用，`invalidRefs=0`、`emptyBlocks=0`），同号页异文档（dB 第 1 页 `sp9`）、空 blocks、无效页 9、无效块 `nope` 均被过滤，混合证据只保留有效 `sp3`，4 个无有效证据节点被丢弃并告警。按 AC3 范围，S5 校正与待补另验未在本 AC 内作判定。

### AC4

**执行命令（mock 最外层 LLMClient，捕获 request.user）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { buildPptx } from "./packages/docparse/src/testing/pptx-builder.ts"; import { notesHeavySpec } from "./packages/docparse/src/testing/fixtures.ts"; import { parsePptx } from "./packages/docparse/src/index.ts"; import { extractNodes } from "./packages/agent/src/index.ts"; (async () => { const { pages } = parsePptx(buildPptx(notesHeavySpec), { docId: "d1" }); const noteText = notesHeavySpec.slides[0].notes; const noteBlock = pages[0].blocks.find((b) => b.kind === "note"); const noteId = noteBlock.id; const bodyText = "发送窗口与接收窗口"; const requests = []; const mockClient = { async request(scope, req) { requests.push({ scope, user: req.user, tier: req.tier, systemHasS3: req.system.includes("S3") }); const hasNote = req.user.includes(noteText) && req.user.includes("[doc=d1 page=1 block=" + noteId + " kind=note role=note]"); const hasBody = req.user.includes(bodyText); const node = hasNote ? { title: "Sliding window bytes", summary: "teacher note: " + noteText, nodeType: "concept", difficulty: 2, pageSpan: { from: 1, to: 1 }, terms: [], evidence: [{ page: 1, blocks: ["sp3", noteId] }] } : { title: "Sliding window body only", summary: "body-only: " + bodyText, nodeType: "concept", difficulty: 2, pageSpan: { from: 1, to: 1 }, terms: [], evidence: [{ page: 1, blocks: ["sp3"] }] }; return { data: { nodes: [node] }, model: "mock-llm", usage: { promptTokens: 1, completionTokens: 1 }, latencyMs: 0 }; } }; const chapters = [{ id: "ch1", title: "窗口", order: 0, docId: "d1", pageFrom: 1, pageTo: 3 }]; const withNotes = await extractNodes({ pages, chapters }, mockClient, { courseId: "c", jobId: "j1" }); const withoutPages = pages.map((p) => ({ ...p, blocks: p.blocks.filter((b) => b.kind !== "note") })); const withoutNotes = await extractNodes({ pages: withoutPages, chapters }, mockClient, { courseId: "c", jobId: "j2" }); const summarize = (u) => ({ hasNoteText: u.includes(noteText), hasNoteBlockHeader: u.includes("[doc=d1 page=1 block=" + noteId + " kind=note role=note]"), hasBodyText: u.includes(bodyText) }); console.log(JSON.stringify({ truth: { notesSourceText: noteText, parsedNoteBlockId: noteId, parsedNoteText: noteBlock.text }, request1: { ...summarize(requests[0].user), tier: requests[0].tier, scopeStepKey: requests[0].scope.stepKey, systemHasS3: requests[0].systemHasS3 }, resultWithNotes: { nodes: withNotes.nodes.map((n) => ({ title: n.title, summary: n.summary, evidence: n.evidence })) }, request2: { ...summarize(requests[1].user), tier: requests[1].tier, scopeStepKey: requests[1].scope.stepKey }, resultWithoutNotes: { nodes: withoutNotes.nodes.map((n) => ({ title: n.title, summary: n.summary, evidence: n.evidence })) } }, null, 2)); })();' | tee .tmp/workflow/qa-r1/agent03-ac4-mock-client.log
```

**真实输出**

```text
{
  "truth": {
    "notesSourceText": "注意窗口大小的单位是字节，不是报文段个数。",
    "parsedNoteBlockId": "note!sp2",
    "parsedNoteText": "注意窗口大小的单位是字节，不是报文段个数。"
  },
  "request1": {
    "hasNoteText": true,
    "hasNoteBlockHeader": true,
    "hasBodyText": true,
    "tier": "reasoning",
    "scopeStepKey": "S3:ch1",
    "systemHasS3": true
  },
  "resultWithNotes": {
    "nodes": [
      {
        "title": "Sliding window bytes",
        "summary": "teacher note: 注意窗口大小的单位是字节，不是报文段个数。",
        "evidence": [
          {
            "docId": "d1",
            "page": 1,
            "blocks": [
              "sp3",
              "note!sp2"
            ]
          }
        ]
      }
    ]
  },
  "request2": {
    "hasNoteText": false,
    "hasNoteBlockHeader": false,
    "hasBodyText": true,
    "tier": "reasoning",
    "scopeStepKey": "S3:ch1"
  },
  "resultWithoutNotes": {
    "nodes": [
      {
        "title": "Sliding window body only",
        "summary": "body-only: 发送窗口与接收窗口",
        "evidence": [
          {
            "docId": "d1",
            "page": 1,
            "blocks": [
              "sp3"
            ]
          }
        ]
      }
    ]
  }
}
```

**执行命令（真实 LLMClient + stub provider，另验删除正文）**

```bash
cd H:/ExamGraph && pnpm exec tsx -e 'import { buildPptx } from "./packages/docparse/src/testing/pptx-builder.ts"; import { notesHeavySpec } from "./packages/docparse/src/testing/fixtures.ts"; import { parsePptx } from "./packages/docparse/src/index.ts"; import { LLMClient, MemoryLedger, extractNodes } from "./packages/agent/src/index.ts"; (async () => { const { pages } = parsePptx(buildPptx(notesHeavySpec), { docId: "d1" }); const noteText = notesHeavySpec.slides[0].notes; const first = pages[0]; const noteBlock = first.blocks.find((b) => b.kind === "note"); const noteId = noteBlock.id; const bodyText = "发送窗口与接收窗口"; const routes = { fast: { primary: { provider: "stub", model: "stub-m" }, fallback: { provider: "stub", model: "stub-m" } }, reasoning: { primary: { provider: "stub", model: "stub-m" }, fallback: { provider: "stub", model: "stub-m" } }, verify: { primary: { provider: "stub", model: "stub-m" }, fallback: { provider: "stub", model: "stub-m" } }, vision: { primary: { provider: "stub", model: "stub-m" }, fallback: { provider: "stub", model: "stub-m" } } }; const captured = []; const provider = async (req) => { captured.push(req.user); const hasNote = req.user.includes(noteText) && req.user.includes("block=" + noteId); const hasBody = req.user.includes(bodyText); const node = hasNote && hasBody ? { title: "Sliding window bytes", summary: "teacher note: " + noteText, nodeType: "concept", difficulty: 2, pageSpan: { from: 1, to: 1 }, terms: [], evidence: [{ page: 1, blocks: ["sp3", noteId] }] } : hasNote ? { title: "Teacher note only", summary: "note-only: " + noteText, nodeType: "concept", difficulty: 2, pageSpan: { from: 1, to: 1 }, terms: [], evidence: [{ page: 1, blocks: [noteId] }] } : { title: "Sliding window body only", summary: "body-only: " + bodyText, nodeType: "concept", difficulty: 2, pageSpan: { from: 1, to: 1 }, terms: [], evidence: [{ page: 1, blocks: ["sp3"] }] }; return { text: JSON.stringify({ nodes: [node] }), usage: { promptTokens: 10, completionTokens: 10 } }; }; const ledger = new MemoryLedger(); const client = new LLMClient(routes, { stub: provider }, ledger); const chapters = [{ id: "ch1", title: "窗口", order: 0, docId: "d1", pageFrom: 1, pageTo: 3 }]; const a = await extractNodes({ pages, chapters }, client, { courseId: "c", jobId: "j-with-notes" }); const aUser = captured[0]; const pagesNoNotes = pages.map((p) => ({ ...p, blocks: p.blocks.filter((b) => b.kind !== "note") })); const b = await extractNodes({ pages: pagesNoNotes, chapters }, client, { courseId: "c", jobId: "j-no-notes" }); const bUser = captured[1]; const pagesNoBody = pages.map((p, idx) => idx === 0 ? { ...p, blocks: p.blocks.filter((x) => x.kind === "note" || x.role === "title") } : p); const c = await extractNodes({ pages: pagesNoBody, chapters }, client, { courseId: "c", jobId: "j-no-body" }); const cUser = captured[2]; console.log(JSON.stringify({ truth: { notesSourceText: noteText, parsedNoteBlockId: noteId, parsedNoteText: noteBlock.text }, withNotes: { capturedUserHasNoteText: aUser.includes(noteText), capturedUserHasNoteBlockHeader: aUser.includes("[doc=d1 page=1 block=" + noteId + " kind=note role=note]"), capturedUserHasBody: aUser.includes(bodyText), nodeTitle: a.nodes[0]?.title, nodeSummary: a.nodes[0]?.summary, evidence: a.nodes[0]?.evidence }, withoutNotes: { capturedUserHasNoteText: bUser.includes(noteText), capturedUserHasNoteBlockHeader: bUser.includes("block=" + noteId), capturedUserHasBody: bUser.includes(bodyText), nodeTitle: b.nodes[0]?.title, nodeSummary: b.nodes[0]?.summary, evidence: b.nodes[0]?.evidence }, withoutBody: { capturedUserHasNoteText: cUser.includes(noteText), capturedUserHasNoteBlockHeader: cUser.includes("block=" + noteId), capturedUserHasBody: cUser.includes(bodyText), nodeTitle: c.nodes[0]?.title, nodeSummary: c.nodes[0]?.summary, evidence: c.nodes[0]?.evidence } }, null, 2)); })();' | tee .tmp/workflow/qa-r1/agent03-ac4-notes.log
```

**真实输出**

```text
{
  "truth": {
    "notesSourceText": "注意窗口大小的单位是字节，不是报文段个数。",
    "parsedNoteBlockId": "note!sp2",
    "parsedNoteText": "注意窗口大小的单位是字节，不是报文段个数。"
  },
  "withNotes": {
    "capturedUserHasNoteText": true,
    "capturedUserHasNoteBlockHeader": true,
    "capturedUserHasBody": true,
    "nodeTitle": "Sliding window bytes",
    "nodeSummary": "teacher note: 注意窗口大小的单位是字节，不是报文段个数。",
    "evidence": [
      {
        "docId": "d1",
        "page": 1,
        "blocks": [
          "sp3",
          "note!sp2"
        ]
      }
    ]
  },
  "withoutNotes": {
    "capturedUserHasNoteText": false,
    "capturedUserHasNoteBlockHeader": false,
    "capturedUserHasBody": true,
    "nodeTitle": "Sliding window body only",
    "nodeSummary": "body-only: 发送窗口与接收窗口",
    "evidence": [
      {
        "docId": "d1",
        "page": 1,
        "blocks": [
          "sp3"
        ]
      }
    ]
  },
  "withoutBody": {
    "capturedUserHasNoteText": true,
    "capturedUserHasNoteBlockHeader": true,
    "capturedUserHasBody": false,
    "nodeTitle": "Teacher note only",
    "nodeSummary": "note-only: 注意窗口大小的单位是字节，不是报文段个数。",
    "evidence": [
      {
        "docId": "d1",
        "page": 1,
        "blocks": [
          "note!sp2"
        ]
      }
    ]
  }
}
```

**判定**：PASS。真值来自 `notesHeavySpec.slides[0].notes`：`注意窗口大小的单位是字节，不是报文段个数。`，解析后的备注块为 `note!sp2` 且文本一致。有备注时 `request.user` 同时含备注原文、`[doc=d1 page=1 block=note!sp2 kind=note role=note]` 与正文 `发送窗口与接收窗口`，固定响应产出含备注摘要与 `sp3+note!sp2` 证据的节点；删除备注后 `request.user` 不含备注原文与备注块头，固定响应产出仅正文节点（证据仅 `sp3`）；删除正文后 `request.user` 仅保留备注，固定响应产出仅备注节点（证据仅 `note!sp2`）。两次响应的节点差异不依赖随机模型。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 同基线完整原文、退出码 0 与六阶段结果归档于 `qa_reports/ENGINE-11-round1.md` §七「完整 pnpm verify 输出」（本报告不再重复粘贴同一输出）。本 feature 所在 `packages/agent`、`packages/eval` 测试均通过（agent 33、eval 32）。 |
| 本 feature 的公开契约 | PASS | `git diff --name-only -- packages/schema apps/api` 无输出；`packages/agent/src/index.ts` 新增导出 `stages/common.js`、`stages/s2-skeleton.js`、`stages/s3-nodes.js`；提示词 `prompts/s2_v1.md`、`prompts/s3_v1.md` 存在；`packages/agent/package.json` 仅新增 workspace 依赖 `@examgraph/docparse: workspace:*`，无新增外部依赖、无 Node 下限变更；`check:boundaries` 0 违规。 |
| 无密钥入库 | PASS | `.env.local` 命中 `.gitignore:11:.env.local`；对全部已修改/新增文件扫描密钥字面量命中 0，完整原文见 `qa_reports/ENGINE-11-round1.md` §七「无密钥入库」。本 feature 脚本仅从环境读取 `DASHSCOPE_API_KEY` 且不打印值。 |

**公开契约检查原文**

```bash
cd H:/ExamGraph && { git diff --name-only -- packages/schema apps/api; echo "AGENT_SCHEMA_AND_API_DIFF_END"; grep -nE "stages/" packages/agent/src/index.ts; ls -1 packages/agent/prompts; echo "--- package.json diff ---"; git diff -- packages/agent/package.json | grep -E "^[+]" ; } > .tmp/workflow/qa-r1/agent03-contract.log 2>&1; cat .tmp/workflow/qa-r1/agent03-contract.log
```

```text
AGENT_SCHEMA_AND_API_DIFF_END
8:export * from './stages/common.js';
9:export * from './stages/s2-skeleton.js';
10:export * from './stages/s3-nodes.js';
s2_v1.md
s3_v1.md
--- package.json diff ---
warning: in the working copy of 'packages/agent/package.json', LF will be replaced by CRLF the next time Git touches it
+++ b/packages/agent/package.json
+    "@examgraph/docparse": "workspace:*",
```

**Schema 导出一致性**：同基线 `pnpm schema:check` 32/32 一致（完整原文见 `qa_reports/ENGINE-11-round1.md` §七）。

## 八、规格疑问（可选）

无阻塞规格疑问。AC2 按 2026-12-15 负责人裁决采用页幅+标题贪心配对，配对规则与映射（`.tmp/workflow/agent03/node-pairing.json`）已记录且哈希可复现；未改动 TRACK-02 评估代码。

## 九、结论摘要（不超过 5 行）

AGENT-03 全部 AC PASS：主金标真实实跑 60 节点（30–80）且 11 章全部成功；按负责人配对规则用 `pnpm eval:f1` 得 F1=0.80（tp 44 / fp 16 / fn 6）；60 节点 690 个真实 block 引用 0 无效，同号页与无效块负例全部过滤；notes-heavy 真值下备注与正文均进入 S3 请求并可分别影响固定响应。同基线 `pnpm verify` 退出码 0，无阻塞项。
