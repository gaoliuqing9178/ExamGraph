# 验收报告 · AGENT-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | `AGENT-08` |
| feature_title | S8 生成与校验讲义；同一内容生成批次承接 §5.11 的 S9 客观题生成与校验 |
| 轮次 | round 4（针对 round 3 AC4 `s8-lecture.ts` 降级短段强切与合并修复，全量回归 AC1–AC6） |
| **本期项目进展日期** | **2026-12-23 / T8**（对应 T9 联合终验复跑） |
| 报告生成时间 | 2026-12-23 19:52（CST） |
| 代码基线 | 分支 `dev`；HEAD `c4a64a06d84b05d315be6d176871d8239541b641` + 工作区 35 文件（含 `packages/agent/prompts/s8_v1.md`、`packages/agent/src/stages/s8-lecture.ts`、`packages/agent/src/stages/s8-lecture.test.ts`）；派工单 `BUNDLE_SHA256=9d8b62d1560a659df941320f9ffce5d9c50f0ab19dfbae9cff1f22535094b92c` |
| 验收方 | Independent QA Verifier（全新上下文独立子代理，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 独立重算 `.tmp/workflow/agent08/lectures.json` 全部 50 节点 `sourceCoverage` 均值为 **`0.8937`**（≥ 0.75，与产物自存值零偏差，`schemaErrors: []`、`invalidOutputWarnings: []`），50/50 节点含中文讲解（字母占比均值 `0.5663`）。详见 §六 AC1。 |
| AC2 | **PASS** | 独立用 `parsePptx` 解析 178 页 PPTX 并校验 50 份讲义 237 段：`missingEvidenceSections: 0`、`badSectionRefs: []`；9/9 计算/推导型 `workedExample` 及 29 条其余例题均具备合法原页证据。详见 §六 AC2。 |
| AC3 | **PASS** | 50 份讲义 237 段及 `tldr`/`pitfalls`/`selfCheck`/`memoryHook` 零 Markdown 结构；60 条公式经 `apps/web/src/lib/katex.ts` `renderLatex` 渲染零失败零可疑定界符；`katex.test.ts` 3/3 通过。详见 §六 AC3。 |
| AC4 | **PASS** | 失败/超预算/短源页（D10）均 `degraded: true, schemaOk: true` 且证据可回查；对抗性嘈杂页得 `[401, 788, 146]`（`shortSections: []`、重复标签已去重）；**主金标 50 节点真实 PPTX 全量降级扫描 `totalRealShort: 0`、`totalRealMissingEv: 0`、`n-ecmp` 修复为 `[514, 254, 732]`**；可选字段 `null`/`""`/`"   "` 零 `INVALID_OUTPUT`。（附 1 条非阻断 P2 边缘改进建议：合成恰好 3 块且含短标签的页会走 `<= 3` 分支。）详见 §六 AC4。 |
| AC5 | **PASS** | 独立注入 2 达标 + 2 未达标并故意在重写响应中篡改 `s1`：`llmCalls: 2`，`s1`/`s2` 与原值严格一致，仅 `s3` 更新，`s4` 未返回保持原值，重写 prompt 不把 `s1` 列为目标；持续不达标最多重写一次即标 `degraded`；`s8-lecture.test.ts` 15/15 通过。详见 §六 AC5。 |
| AC6 | **PASS** | `git status`/`git diff` 确认 `packages/agent/src/stages/s9-quiz.ts` 未改动；`s9-quiz.test.ts` 12/12 通过。详见 §六 AC6。 |

## 三、通过 / 失败原因

全部 AC 达成（AC1–AC6 均为 `PASS`）。

### 非阻断透明留痕与边缘改进建议
1. **AC1 报告时间差留痕**：`gold-report.json` 记录 `meanSourceCoverage = 0.8926666666666666`，而 `lectures.json` 独立重算得 `0.8936666666666666`（差异仅来自两节点：`n-distance-vector` `0.8 → 1.0`、`n-vlsm` `0.75 → 0.60`，且 `recomputeMismatches: []`），二者均远高于 `0.75` 阈值。
2. **AC4 边缘改进建议（P2，不阻断本轮）**：
   - 在额外对抗测试 `threeBlockTinyCase`（**恰好 3 个非空块**：`[88 字标题, "R2", 647 字正文]`）中，代码进入 `packages/agent/src/stages/s8-lecture.ts:485-493` 的 `else if (cleanedEntries.length <= 3)` 分支而跳过短段合并逻辑，产出 `lengths: [88, 2, 647]`（`s2: "R2"`）。
   - 经 `check-a08-extra.ts` 全量核验主金标 50 节点：`nodesWithLe3UniqueBlocks: []`（**0/50 节点**落入该分支），派工单指定的对抗性嘈杂页与 50 节点真实 PPTX 降级扫描全部 `shortSections: []`。建议后续小迭代将 `<= 3` 分支中存在 `< 20` 字符且总字数充足（`> 60`）的情况并入合并 + 长度均分拆分逻辑。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3
cd H:\ExamGraph

pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac1
pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac2
pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac3
pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac4
pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac5
pnpm exec tsx .tmp/workflow/qa-gate02-r3/check-a08-extra.ts
pnpm --filter @examgraph/agent test -- s8-lecture.test.ts
pnpm --filter @examgraph/agent test -- s9-quiz.test.ts
pnpm --filter @examgraph/web test -- katex.test.ts
git status --short packages/agent/src/stages/s9-quiz.ts; git diff -- packages/agent/src/stages/s9-quiz.ts
```

**复现稳定性**：每次必现（纯确定性函数）。

**最小复现数据**：`data/presets/tcpip-routing-2026/{graph.json,source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx}` + `.tmp/workflow/agent08/lectures.json` + `.tmp/workflow/qa-gate02-r3/verify-agent08.ts`。

## 五、解决方案

本轮 `AGENT-08` 全部 AC 已通过，无阻断缺陷。若后续处理 §三的 P2 边缘场景，可选优化如下：
- **涉及文件**：`packages/agent/src/stages/s8-lecture.ts:485-493`
- **改动内容**：在 `else if (cleanedEntries.length <= 3)` 前增加判断——若总字符数 `>= 60` 且存在长度 `< 20` 的块，则转入下方的分组 + 合并 + `while (units.length < 3)` 均分拆分流程。
- **回归风险**：低；需保留 D10 短源页（总字符数 `< 60`）的原样切分测试。
- **验收复跑清单**：`s8-lecture.test.ts` 与 AC4（短源页 + `threeBlockTinyCase` + 50 节点全量扫描）。

## 六、证据附录

### AC1（独立重算 `sourceCoverage` 与中文讲解比例）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac1
```

**真实输出**（退出码 `0`）

```text
{
  "ac": "AGENT-08-AC1",
  "lectureCount": 50,
  "graphNodeCount": 50,
  "pagesParsed": 178,
  "meanSourceCoverage": 0.8936666666666666,
  "min": 0.5,
  "median": 1,
  "max": 1,
  "distribution": {
    "lt_0_6": 2,
    "from_0_6_to_0_75": 4,
    "from_0_75_to_0_9": 13,
    "ge_0_9": 31
  },
  "statusCounts": { "verified": 48, "degraded": 2 },
  "recomputeMismatches": [],
  "schemaErrors": [],
  "invalidOutputWarnings": [],
  "cjkSummary": {
    "nodesWithCjk": 50,
    "nodesWithoutCjk": [],
    "lowCjkLt25Pct": [],
    "meanCjkShareOfLetters": 0.5663
  }
}
```

（差异核查：`n-distance-vector` `report=0.8 / lecture=1`；`n-vlsm` `report=0.75 / lecture=0.6`；`gold-report.json` `ac1.meanSourceCoverage=0.8926666666666666`。）

**判定**：`PASS`

---

### AC2（`parsePptx` 独立解析 178 页校验逐段 `evidence` 与计算/推导 `workedExample`）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac2
```

**真实输出**（退出码 `0`）

```text
{
  "ac": "AGENT-08-AC2",
  "parsedPptxPages": 178,
  "totalLectures": 50,
  "totalSections": 237,
  "missingEvidenceSections": 0,
  "badSectionRefs": [],
  "calcDerivationCount": 9,
  "calcDerivationChecks": [
    { "nodeId": "n-distance-vector", "nodeType": "derivation", "present": true, "stepCount": 5, "evidenceCount": 2, "evErrors": [] },
    { "nodeId": "n-link-state", "nodeType": "derivation", "present": true, "stepCount": 5, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-ipv4-header", "nodeType": "calculation", "present": true, "stepCount": 4, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-subnet-mask", "nodeType": "calculation", "present": true, "stepCount": 5, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-vlsm", "nodeType": "calculation", "present": true, "stepCount": 5, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-route-determine", "nodeType": "derivation", "present": true, "stepCount": 5, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-eigrp", "nodeType": "derivation", "present": true, "stepCount": 6, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-ipv6-header", "nodeType": "calculation", "present": true, "stepCount": 5, "evidenceCount": 1, "evErrors": [] },
    { "nodeId": "n-multicast-routing", "nodeType": "derivation", "present": true, "stepCount": 4, "evidenceCount": 1, "evErrors": [] }
  ],
  "calcDerivationFailures": [],
  "otherWorkedExampleCount": 29,
  "otherWorkedExampleFailures": []
}
```

**判定**：`PASS`

---

### AC3（50 份讲义无 Markdown + 60 条公式 KaTeX + `katex.test.ts`）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac3; pnpm --filter @examgraph/web test -- katex.test.ts
```

**真实输出**（退出码均为 `0`）

```text
{
  "ac": "AGENT-08-AC3",
  "totalLectures": 50,
  "totalSections": 237,
  "bodyMarkdownHits": [],
  "otherFieldMarkdownHits": [],
  "formulaTotal": 60,
  "formulaFailures": [],
  "suspiciousDelimiters": []
}
$ vitest run "katex.test.ts"
 RUN  v5.1.2 H:/ExamGraph/apps/web
 ✓ src/lib/katex.test.ts (3 tests) 37ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

**判定**：`PASS`

---

### AC4（失败/超预算/短源页/对抗性嘈杂页/主金标 50 节点全量降级扫描/可选字段 `null`/`""`/`"   "`）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac4; pnpm exec tsx .tmp/workflow/qa-gate02-r3/check-a08-extra.ts
```

**真实输出**（退出码均为 `0`）

```text
{
  "ac": "AGENT-08-AC4",
  "failCase": { "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3, "lengths": [1065, 542, 570], "everySectionHasEvidence": true },
  "budgetCase": { "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3 },
  "shortPageCase": {
    "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3,
    "outline": [
      { "id": "s1", "body": "O", "ev": [{ "docId": "d-short", "page": 1, "blocks": ["sp1"] }] },
      { "id": "s2", "body": "S", "ev": [{ "docId": "d-short", "page": 1, "blocks": ["sp1"] }] },
      { "id": "s3", "body": "PF", "ev": [{ "docId": "d-short", "page": 1, "blocks": ["sp1"] }] }
    ]
  },
  "noisyPageCase": {
    "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3,
    "lengths": [401, 788, 146], "maxLen": 788, "shortSections": [],
    "repeatedLabelRemaining": false, "dupRouterSwitchCount": 1, "invalidRefsCount": 0,
    "titles": ["原文要点 1", "原文要点 2", "第 1 页要点（2）"],
    "bodiesPreview": [
      "s1(401): Router Switch； A； B； C； D； Forwarding table lookup compares ",
      "s2(788): Forwarding table lookup compares destination prefix against ",
      "s3(146): Longest prefix match picks the most specific matching routin"
    ]
  },
  "threeBlockTinyCase": {
    "outlineCount": 3, "lengths": [88, 2, 647],
    "shortSections": [{ "id": "s2", "body": "R2" }]
  },
  "optionalNullEmptyCase": {
    "degraded": false, "status": "verified", "schemaOk": true, "hasInvalidOutputWarning": false,
    "workedExample": null, "memoryHook": null,
    "s1Formula": null, "s1Speech": null, "s2Formula": null, "s2Speech": null
  },
  "realGoldAll50DegradedAudit": {
    "nodeCount": 50, "totalRealSchemaFail": 0, "totalRealMissingEv": 0, "totalRealShort": 0, "maxRealLen": 1200,
    "ecmpDetail": {
      "nodeId": "n-ecmp", "schemaOk": true, "status": "degraded",
      "lengths": [514, 254, 732], "titles": ["第 114 页要点（1）", "原文要点 2", "原文要点 3"],
      "shortSections": [], "missEv": 0, "blockCount": 22, "sourceTextLen": 2924
    },
    "realIssues": []
  }
}

check-a08-extra.ts:
{
  "nodesWithLe3UniqueBlocks": [],
  "ecmpOutline": [
    { "id": "s1", "title": "第 114 页要点（1）", "len": 514, "head": "Multipath routing (ECMP and unequal cost)； Routers keep several paths per destin", "tail": "ata center leaf-spine fabrics: dozens of ECMP paths over BGP", "evCount": 1 },
    { "id": "s2", "title": "原文要点 2", "len": 254, "head": "Three equal-cost paths: ECMP distributes the flows by hash； Flow (5-tuple)； 10. ", "tail": "w always follows the same path: no TCP segment reordering. ；", "evCount": 1 },
    { "id": "s3", "title": "原文要点 3", "len": 732, "head": "R1； Ra； Rb； Rc； Hash； . . . 0； . . . 1； . . . 2； Path； via Ra； via Rb； via Rc； R", "tail": " data centers depend on ECMP over BGP in leaf-spine fabrics.", "evCount": 1 }
  ],
  "fourBlockEdgeOutline": [
    { "id": "s1", "len": 498, "head": "A； B； C； Routing selects the best path toward each" },
    { "id": "s2", "len": 349, "head": "Routing selects the best path toward each destinat" },
    { "id": "s3", "len": 341, "head": "Routing selects the best path toward each destinat" }
  ]
}
```

**判定**：`PASS`

---

### AC5（定向重写仅改不达标段，达标段 diff 为空，最多重写 1 次）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r3/verify-agent08.ts ac5; pnpm --filter @examgraph/agent test -- s8-lecture.test.ts
```

**真实输出**（退出码均为 `0`）

```text
ac5=0
{
  "ac": "AGENT-08-AC5",
  "caseA": {
    "llmCalls": 2, "reportedLlmCalls": 2,
    "status": "verified", "sourceCoverage": 0.75,
    "rewrittenSectionIds": ["s3"],
    "s1UnchangedIgnoringTamper": true,
    "s2Unchanged": true,
    "s3Updated": true,
    "s4UnchangedBecauseOmitted": true,
    "rewritePromptMentionsS3": true,
    "rewritePromptMentionsS4": true,
    "rewritePromptListsS1AsTarget": false
  },
  "caseB": {
    "llmCalls": 2, "reportedLlmCalls": 2,
    "status": "degraded", "degraded": true, "sourceCoverage": 0.5,
    "warnings": ["S8: sourceCoverage=0.5000 低于 0.6，讲义标记 degraded"]
  }
}
$ vitest run "s8-lecture.test.ts"
 RUN  v5.1.2 H:/ExamGraph/packages/agent
 ✓ src/stages/s8-lecture.test.ts (15 tests) 38ms
 Test Files  1 passed (1)
      Tests  15 passed (15)
```

**判定**：`PASS`

---

### AC6（S9 题库准入与盲答隔离回归、`s9-quiz.ts` 未改动）

**执行命令**

```powershell
cd H:\ExamGraph; git status --short packages/agent/src/stages/s9-quiz.ts; git diff -- packages/agent/src/stages/s9-quiz.ts; pnpm --filter @examgraph/agent test -- s9-quiz.test.ts
```

**真实输出**（退出码 `0`）

```text
（git status / git diff 均为空输出，s9-quiz.ts 未改动）
$ vitest run "s9-quiz.test.ts"
 RUN  v5.1.2 H:/ExamGraph/packages/agent
 ✓ src/stages/s9-quiz.test.ts (12 tests) 30ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

**判定**：`PASS`

## 七、批次附加检查

同基线全量检查（`pnpm lint` / `typecheck` / `test` / `check:boundaries` / `check:strict` / `check:strict --negative` / `schema:check` / `web build` / `eval test` / `engine11:sensitivity` / `web test:e2e` / 公开契约 / ADR-3 / 无密钥入库）完整输出与退出码已归档于 [`qa_reports/GATE-02-round3.md` §七](GATE-02-round3.md#七批次附加检查共同基线全量存档)，全部 `PASS`。

## 八、规格疑问（可选）

无。

## 九、结论摘要

`AGENT-08` round 4 总判定为 **`PASS`**（AC1–AC6 全 `PASS`）。round 3 阻断项 AC4 已彻底修复：对抗性嘈杂页（含 `A`/`B`/`C`/`D` 单字表头、重复标签与 2340 字符尾块）输出 `[401, 788, 146]` 且重复标签去重，主金标 50 节点真实 PPTX 全量降级扫描 `totalRealShort=0`、`totalRealMissingEv=0`、`n-ecmp` 从 `[514, 307, 2, 649]` 修复为 `[514, 254, 732]`；其余 AC1–AC3、AC5–AC6 及共同基线全量检查均通过。仅附 1 条非阻断 P2 建议（恰好 3 块且含短标签的合成页可后续并入合并流程）。
