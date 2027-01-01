# 验收报告 · AGENT-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | `AGENT-08` |
| feature_title | S8 生成与校验讲义；同一内容生成批次承接 §5.11 的 S9 客观题生成与校验 |
| 轮次 | round 3（因本批修改 `s8-lecture.ts`、`s8_v1.md`、`s8-lecture.test.ts` 全量回归 AC1–AC6） |
| **本期项目进展日期** | **2026-12-22 / T8**（对应联合验收日 T9） |
| 报告生成时间 | 2026-12-22 23:12（CST） |
| 代码基线 | 分支 `dev`；HEAD `c4a64a06d84b05d315be6d176871d8239541b641` + 工作区 24 文件（`packages/agent/prompts/s8_v1.md`、`packages/agent/src/stages/s8-lecture.ts`、`packages/agent/src/stages/s8-lecture.test.ts` 等）；派工单 `BUNDLE_SHA256=459f3af19ce68dccfc2811c0476f1628bdea28cec0c8411f14154dfe51e2b622` |
| 验收方 | Independent QA Verifier（全新上下文独立子代理，未参与实现） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 独立重算 `.tmp/workflow/agent08/lectures.json` 全部 50 节点 `sourceCoverage` 均值为 **`0.8937`**（≥ 0.75，与产物自存值零偏差，`schemaErrors: []`），50/50 节点含中文讲解（字母占比均值 `0.57`），无 `INVALID_OUTPUT` 告警。详见 §六 AC1。 |
| AC2 | **PASS** | 独立用 `parsePptx` 解析主金标 178 页 PPTX 后逐节点逐段校验：50 份讲义 237 段 `missingEvidenceSections: 0`、`badSectionRefs: []`；9/9 计算/推导型 `workedExample` 及 29 条其余例题均具合法原页证据。详见 §六 AC2。 |
| AC3 | **PASS** | 全部 50 份讲义 237 段及 `title`/`tldr`/`pitfalls`/`selfCheck` 零 Markdown 结构；60 条公式 KaTeX 渲染零失败零可疑定界符；`katex.test.ts` 3/3 通过；独立验证 `sanitizeFormula` 对 `\text{\mu s}`、`\text{\mu}`、CLI `\\n`/真实 `\n` 及 `$...$`/`$$...$$` 清洗符合预期。详见 §六 AC3。 |
| AC4 | **FAIL** | 模型不可用、超预算、短源页、重复图示标签去重及可选字段 `null`/`""`/`"   "` 接受（零 `INVALID_OUTPUT`）均通过；**但在「无单字碎块段落、单段长度上限均衡」检查中被证伪**：含单字表头与尾部大段的嘈杂页产出 **`lengths: [19, 1, 1, 1189, 65, 53]`（含单字段 `"C"`, `"D"`）**，且在**主金标 50 节点真实 PPTX 降级实测中 `n-ecmp` 产出 `lengths: [514, 307, 2, 649]`（含 2 字符孤立碎段 `s3: "R2"`）**。详见 §六 AC4。 |
| AC5 | **PASS** | 独立注入 2 达标 + 2 未达标并故意篡改 `s1` 的重写响应：`llmCalls: 2`，仅重写 `s3`/`s4`，`s1`/`s2` 与原对象严格一致；持续不达标时最多重写一次即标 `degraded`。详见 §六 AC5。 |
| AC6 | **PASS** | `git status`/`git diff` 证实 `s9-quiz.ts` 未改动；`s9-quiz.test.ts` 12/12 通过，覆盖四例准入、盲答隔离、数值容差、主线每节点 ≥1 题及不判分开放自检单列。详见 §六 AC6。 |

## 三、通过 / 失败原因

### AC4 失败（`buildDegradedOutlineUnits` 仍产出单字/双字符碎段且段长极不均衡）
- **期望**：按派工单 AC4 复现要求及 `examgraph.md §5.7 / §3.4`，降级大纲须满足 `status = 'degraded'`、`LectureSchema` 合法、逐段证据可回查、去重重复图示标签、**无单字碎块段落、单段长度上限均衡**。
- **实际**：
  1. **对抗性嘈杂页**（含重复图示标签 `Router Router Router Switch Switch`、重复块 `Router Switch`、单字表头 `A`/`B`/`C`/`D`、尾部 2340 字符长块 `sp7`）：
     - `outlineCount: 6`，`lengths: [19, 1, 1, 1189, 65, 53]`；
     - **`singleCharSections: ["C", "D"]`**（与 `1189` 字符段并存，严重碎块化且极不均衡）。
  2. **主金标 50 节点真实 PPTX 全量降级扫描（`failClient`）**：
     - `n-ecmp`（第 114 页，含 `sp6: "R2"` 紧邻尾部 `note!sp3` 649 字符）产出 `lengths: [514, 307, 2, 649]`；
     - **`s3` 为孤立 2 字符段 `"R2"`**（`totalRealSingleChar: 1`）。
- **定位**：
  - `packages/agent/src/stages/s8-lecture.ts:510-515`：
    ```ts
    const shouldFlush =
      current.length > 0 &&
      groups.length < targetCount - 1 &&
      ((currentChars >= targetChars && currentChars >= 40) ||
        (pageChanged && currentChars >= 120) ||
        remainingEntries <= remainingSlots - 1);
    ```
    当尾部存在大块导致 `remainingEntries <= remainingSlots - 1` 触发时，即使 `current` 仅含 1–2 个字符（如 `"C"`、`"D"`、`"R2"`），也会被强行冲刷为独立段落；且 `s8-lecture.ts:537-565` 只处理 `units.length < 3` 的拆分，缺少将过短分组（如 `< 20` 字符）合并回相邻段落的后处理。
- **影响范围**：任何在尾部包含大段正文或讲者备注、前面紧邻短标签/表头的 PPTX 页面，在模型不可用或超预算降级时均会生成无阅读价值的 1–2 字符孤立段落。
- **严重级别**：P1（直接违背本轮 AC4 修复承诺与降级可读性要求）。

### AC1 备注（非失败项，透明留痕）
- `gold-report.json`（文件时间 `21:32:52`）记录 `meanSourceCoverage = 0.8926666666666666`，而 `lectures.json`（文件时间 `21:35:38`）中两节点已更新（`n-distance-vector`: `0.8 → 1.0`，`n-vlsm`: `0.75 → 0.60`），因此独立重算 `lectures.json` 得 `0.8936666666666666`（与 `lectures.json` 自身存储值 `recomputeMismatches: []`），两者均远高于 `0.75` 阈值。

## 四、复现步骤

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac1
pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac2
pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac3
pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac4
pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac5
pnpm --filter @examgraph/agent test -- s8-lecture.test.ts
pnpm --filter @examgraph/agent test -- s9-quiz.test.ts
pnpm --filter @examgraph/web test -- katex.test.ts
git status --short packages/agent/src/stages/s9-quiz.ts; git diff -- packages/agent/src/stages/s9-quiz.ts
```

**复现稳定性**：每次必现（纯确定性函数）。

**最小复现数据**：`.tmp/workflow/qa-gate02-r2/verify-agent08.ts` 内 `noisyPageCase` 及真实金标 `data/presets/tcpip-routing-2026/` 的 `n-ecmp`（第 114 页）。

## 五、解决方案

**修复方案 A（推荐）**
- 改动文件：`packages/agent/src/stages/s8-lecture.ts`（lines 494–566）
- 改动内容：
  1. 在 `shouldFlush` 条件中去掉无下限的 `remainingEntries <= remainingSlots - 1` 强切，改为**先按 `targetChars` 均衡切分**，不足 3 段时再依赖 lines 537–560 按长度拆分最长段（`splitUnitText`）；
  2. 增加过短段合并步骤：对分组列表中长度 `< 20` 字符（且总组数 `> 3`）的分组，合并进字数较少的相邻分组（同步合并 `evidence` 并按页重排），确保只要总文本足够就不产出 1–2 字符孤立碎段；
  3. 同步在 `s8-lecture.test.ts` 中新增回归用例：覆盖「短标签后紧跟尾部大段（模拟 `n-ecmp`）」，断言所有段 `body.trim().length > 20`（或总文本过短除外）且长度均衡。
- 回归风险：低；需保证短源页仍能通过 `LectureSchema`（`outline.length ∈ [3, 6]`）且逐段 `evidence` 合法可回查。
- 预计工作量：0.5–1 小时。

**验收复跑清单**
- `AGENT-08` round 4：AC4（嘈杂页 + 50 节点真实 PPTX 降级全量扫描无 1–2 字符碎段 + 可选字段 null/"" 回归），以及关联测试 `s8-lecture.test.ts`。

## 六、证据附录

### AC1（独立重算 `sourceCoverage` 与中文讲解比例）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac1
```

**真实输出**（退出码 `0`）

```text
{
  "ac": "AGENT-08-AC1",
  "lectureCount": 50,
  "graphNodeCount": 50,
  "pagesParsed": 178,
  "meanSourceCoverageLib": 0.8936666666666666,
  "meanSourceCoverageStandalone": 0.8936666666666666,
  "goldReportClaimedMean": 0.8926666666666666,
  "min": 0.5,
  "median": 1,
  "max": 1,
  "distribution": {
    "lt_0_6": 2,
    "from_0_6_to_0_75": 4,
    "from_0_75_to_0_9": 13,
    "ge_0_9": 31
  },
  "statusCounts": {
    "verified": 48,
    "degraded": 2,
    "draft": 0
  },
  "recomputeMismatches": [],
  "schemaErrors": [],
  "goldReportSchemaFailures": [],
  "invalidOutputWarnings": [],
  "cjkSummary": {
    "nodesWithCjk": 50,
    "nodesWithoutCjk": [],
    "nodesWithLowCjkShareLt25Pct": [],
    "meanCjkShareOfLetters": 0.57
  }
}
```

（差异核查命令：`n-distance-vector report= 0.8 lecture= 1`；`n-vlsm report= 0.75 lecture= 0.6`；`lecture mean= 0.8936666666666666`。）

**判定**：`PASS`

---

### AC2（`parsePptx` 独立解析 178 页校验逐段 `evidence` 与计算/推导 `workedExample`）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac2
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

### AC3（50 份讲义无 Markdown + 60 条公式 KaTeX + `sanitizeFormula` 回归 + `katex.test.ts`）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac3; pnpm --filter @examgraph/web test -- katex.test.ts
```

**真实输出**（退出码均为 `0`）

```text
{
  "ac": "AGENT-08-AC3",
  "totalLectures": 50,
  "totalSections": 237,
  "bodyMarkdownHits": [],
  "otherFieldMarkdownHits": [],
  "formulaResults": {
    "total": 60,
    "failures": [],
    "suspiciousDelimiters": [],
    "samples": [
      "n-ipv4-header:s1 => Header\\ Length = IHL \\times 4\\ bytes",
      "n-ipv4-address:s3 => Usable\\ hosts = 2^{(32-n)} - 2",
      "n-arp:s3 => \\text{Target MAC} = 00\\text{-}00\\text{-}00\\text{-}00\\text{-}00\\text{-}00",
      "n-eigrp:s2 => metric = 256 \\times ( \\frac{10^7}{\\text{min\\_bw}} + \\frac{\\sum \\text{delay}}{10} )",
      "n-ecmp:s2 => \\text{Path} = \\text{Hash}(\\text{Src IP}, \\text{Dst IP}, \\text{Src Port}, \\text{Dst Port}, \\text{Proto}) \\pmod N"
    ]
  },
  "sanitizeFormulaChecks": [
    { "id": "s1", "formula": "30 \\text{μs}", "katexOk": true },
    { "id": "s2", "formula": null, "katexOk": null },
    { "id": "s3", "formula": "2^6 - 2 = 62", "katexOk": true },
    { "id": "s4", "formula": "\\text{Size} = 2^{32-p}", "katexOk": true },
    { "id": "s5", "formula": "\\text{μ}", "katexOk": true },
    { "id": "s6", "formula": null, "katexOk": null }
  ]
}
$ vitest run "katex.test.ts"
 RUN  v5.1.2 H:/ExamGraph/apps/web
 ✓ src/lib/katex.test.ts (3 tests) 25ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

**判定**：`PASS`

---

### AC4（失败/超预算/短源页/嘈杂页/50 节点真实 PPTX 降级 + 可选字段 `null`/`""`）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac4
```

**真实输出**（退出码 `0`）

```text
{
  "ac": "AGENT-08-AC4",
  "failCase": { "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3, "everySectionHasEvidence": true },
  "budgetCase": { "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3 },
  "shortPageCase": {
    "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 3,
    "outline": [
      { "id": "s1", "title": "原文要点 1", "body": "O", "ev": [{ "docId": "d-short", "page": 1, "blocks": ["sp1"] }] },
      { "id": "s2", "title": "原文要点 2", "body": "S", "ev": [{ "docId": "d-short", "page": 1, "blocks": ["sp1"] }] },
      { "id": "s3", "title": "原文要点 3", "body": "PF", "ev": [{ "docId": "d-short", "page": 1, "blocks": ["sp1"] }] }
    ]
  },
  "noisyPageCase": {
    "degraded": true, "status": "degraded", "schemaOk": true, "outlineCount": 6,
    "lengths": [19, 1, 1, 1189, 65, 53],
    "maxLen": 1189,
    "singleCharSections": ["C", "D"],
    "repeatedLabelRemaining": false,
    "duplicateRouterSwitchCount": 1,
    "invalidRefsCount": 0,
    "sectionTitles": ["第 1 页要点（1）", "第 1 页要点（2）", "第 1 页要点（3）", "第 1 页要点（4）", "第 1 页要点（5）", "第 1 页要点（6）"]
  },
  "optionalNullEmptyCase": {
    "degraded": false, "status": "verified", "schemaOk": true,
    "workedExample": null, "memoryHook": null,
    "s1Formula": null, "s1Speech": null, "s2Formula": null, "s2Speech": null
  },
  "realGoldAll50DegradedAudit": {
    "nodeCount": 50,
    "totalRealSchemaFail": 0,
    "totalRealMissingEv": 0,
    "totalRealSingleChar": 1,
    "maxRealLen": 1200,
    "realDegradedIssues": [
      {
        "nodeId": "n-ecmp",
        "schemaOk": true,
        "lengths": [514, 307, 2, 649],
        "singles": [{ "id": "s3", "body": "R2" }],
        "missEv": 0
      }
    ]
  }
}
```

**判定**：`FAIL`

---

### AC5（定向重写仅改未达标段，达标段 diff 为空，最多重写 1 次）

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec tsx .tmp/workflow/qa-gate02-r2/verify-agent08.ts ac5; pnpm --filter @examgraph/agent test -- s8-lecture.test.ts
```

**真实输出**（退出码均为 `0`）

```text
{
  "ac": "AGENT-08-AC5",
  "caseA_verifiedAfterRewrite": {
    "status": "verified",
    "sourceCoverage": 0.75,
    "rewrittenSectionIds": ["s3", "s4"],
    "requestedRewriteIds": ["s3", "s4"],
    "s1UnchangedIgnoringTamper": true,
    "s2Unchanged": true,
    "s3Updated": true
  },
  "caseB_stillBelowThresholdStopsAtOneRewrite": {
    "status": "degraded",
    "degraded": true,
    "sourceCoverage": 0.5,
    "warnings": ["S8: sourceCoverage=0.5000 低于 0.6，讲义标记 degraded"]
  }
}
（独立复核 llmCalls 字段：{"llmCalls":2,"actualCalls":2,"status":"verified","cov":0.75,"stats":{"mode":"llm","rewrittenSectionIds":["s3","s4"],"evidenceFilledCount":0}}）
$ vitest run "s8-lecture.test.ts"
 RUN  v5.1.2 H:/ExamGraph/packages/agent
 ✓ src/stages/s8-lecture.test.ts (14 tests) 29ms
 Test Files  1 passed (1)
      Tests  14 passed (14)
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
 ✓ src/stages/s9-quiz.test.ts (12 tests) 19ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

**判定**：`PASS`

## 七、批次附加检查

同基线全量检查（`pnpm lint` / `typecheck` / `test` / `check:boundaries` / `check:strict` / `check:strict --negative` / `schema:check` / `web build` / `eval test` / `engine11:sensitivity` / `web test:e2e` / 公开契约 / ADR-3 / 无密钥入库）完整输出与退出码已归档于 [`qa_reports/GATE-02-round2.md` §七](GATE-02-round2.md#七批次附加检查共同基线全量存档)，全部 `PASS`。

## 八、规格疑问（可选）

无。

## 九、结论摘要

`AGENT-08` round 3 总判定为 **`FAIL`**（AC1/AC2/AC3/AC5/AC6 `PASS`，AC4 `FAIL`）。主金标 50 份讲义覆盖率独立重算均值 `0.8937`（50/50 含中文）、237 段证据与 60 条 KaTeX 公式零缺陷、`sanitizeFormula` 清洗及可选字段 `null`/`""` 兼容性均已通过；唯独 `s8-lecture.ts:515` 的 `remainingEntries <= remainingSlots - 1` 强切导致含单字表头的嘈杂页产出 `"C"`/`"D"` 单字段（`[19, 1, 1, 1189, 65, 53]`），且真实金标 `n-ecmp` 降级大纲产出 2 字符孤立段 `"R2"`（`[514, 307, 2, 649]`）。请按 §五修复并补测后送验 round 4。
