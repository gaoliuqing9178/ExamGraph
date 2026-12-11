# 验收报告 · PARSE-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-10 |
| feature_title | 图片块的 VLM 图注：按 §5.3 的四条触发条件选择性调用，单课上限 120 次，产出 caption/keyTerms/type/latex |
| 轮次 | round 4 |
| **本期项目进展日期** | **2026-12-11 / T3** |
| 报告生成时间 | 2026-12-11 19:31 |
| 代码基线 | 独立 worktree `H:/ExamGraph/.worktrees/parse-05-10`，分支 `workspace/PARSE-05-10`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15` ＋ 当前未提交工作区变更（含 `packages/docparse/src/vlm.ts`、`packages/docparse/src/vision.ts`、`packages/docparse/src/index.ts`、`packages/docparse/src/__tests__/vlm-trigger.test.ts`、`packages/docparse/src/__tests__/vlm-caption.test.ts`、`data/fixtures/pptx/manifest.json`、`data/fixtures/pptx/anatomy-supplement/*`、`scripts/parse10-caption-quality.ts`、`scripts/parse10-samples.test.ts`、`package.json` 等；`packages/schema/schemas/*.json` 仅 CRLF→LF 行尾差异，`git diff --ignore-cr-at-eol` 内容零差异） |
| 验收方 | `qa-parse10-r4`（独立验收子代理，未参与实现；全部 AC 与附加检查均在本基线上独立重新取证） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | `pnpm --filter @examgraph/docparse test -- vlm-trigger` 8 条正反用例全过；独立 30 行边界与优先级探针 `TOTAL=30 MISMATCH=0 ALL_MATCH=true`（§六 AC1） |
| AC2 | **PASS** | 独立探针验证 200 候选严格取排序前 120（`setEqual: true`）、不足上限 50/50（0 个不合格被调用）、无候选 0 次且页面原样、`limit=10/0`、多 `docId` 分组各 120、120/121 并列按 `blockId` 升序，以及 round 3 遗留的页内重复 `blockId` 场景 H1/H2 均严格 ≤ 120（§六 AC2） |
| AC3 | **PASS** | 独立校验生理学去重 6 幅 + Servier Medical Art（CC BY 4.0）补充 6 幅 PNG（魔数、IHDR 尺寸、字节数、SHA-256、`license.md`）合计 12 幅互异独立图（`ALL_AC3_SAMPLE_CHECKS_OK=true`）；经授权调用 DashScope `qwen3-vl-plus` 实测：本课组 6/6 = **100.0%**、全体组 12/12 = **100.0%** 达标（人工核对解剖语义准确率分别为 5/6 = 83.3%、11/12 = 91.7%，均 ≥ 80%）（§六 AC3） |
| AC4 | **PASS** | 在真实生理学 PPTX（13 页 / 7 个 image 块）上注入抛错、50ms 超时、空/纯空白 caption、部分失败与全成功对照，image 块 100% 保留且含 bbox，失败块不含 `caption`/`keyTerms`/`latex`/`type` 键，同页非图块零差异，逐页逐块通过 `DocPageSchema`/`DocBlockSchema`（§六 AC4） |

> 全部 4 项 AC 均为 `PASS`，且批次附加检查（`pnpm verify`、`pnpm schema:check`、公开契约、密钥卫生、ADR-3 边界）全项通过 → 总判定 **`PASS`**。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL、无 BLOCKED。逐项核验要点与 round 3 遗留项闭环如下：

1. **AC1（触发条件与边界）**：`packages/docparse/src/vlm.ts` 导出常量与 `examgraph.md` §5.3 完全一致（`VLM_TEXT_ON_PAGE_MAX=80`、`VLM_IMAGE_AREA_RULE1=0.25`、`VLM_IMAGE_AREA_RULE2=0.15`、`VLM_SHORT_LABEL_AVG=6`、`VLM_FIRST_PAGES=3`、`VLM_CALL_LIMIT=120`）。`vlm-trigger.test.ts` 四条规则各有一正一反共 8 条全部通过；验收方 30 行独立探针覆盖精确边界（79/80、0.25/0.2500001、0.15/0.1500001、5.95/6/6.05、页 3/4）、①>②>③>④ 优先级、规则 ③ 裁决口径（无 `role=body` 非空块及全空白正文块按平均 0 字触发，`table` 计入正文平均但不计入 `textOnPage`，`chart`/`formula` 不计入正文平均）、非 `image` 块、无 `bbox`、反向 `bbox` 与 `note`/`title` 统计口径，`MISMATCH=0`。
2. **AC2（120 上限与 round 3 遗留项 H 闭环）**：`captionImages` 已按 `docId` 分组独立计配额，并将入选定位键改为 `(pageIndex, blockIndex)`（`packages/docparse/src/vlm.ts:214-216,309-334`）。独立探针实测：
   - 200 张面积各异的候选图调用 120 次，集合与独立整数键排序前 120 完全相等（`missing: []`、`extra: []`、`unexpectedCaptions: 0`）；
   - 50 合格 + 30 不合格仅调用 50 次（0 个不合格）；无候选 0 次且页面原样、输入未变；`limit=10` 精确取前 10，`limit=0` 调用 0 次；两门课各 200 候选合计 240 次、每课各 120 次；并列在 120/121 边界按 `blockId` 升序；
   - **round 3 探针 H 复验闭环**：页内重复 `blockId` 位于 120/121 边界（H1：121 候选）与单页 150 个相同 `blockId`（H2：150 候选）均严格调用 **120** 次（`exceedsLimit: false`），H1 仅标注第一个重复块（`[true, false]`）。`vlm-caption.test.ts` 亦已固化对应回归守卫（增至 12 条）。
3. **AC3（round 3 阻塞解除与真实 vision 实测）**：
   - **样本与授权齐备**：独立脚本核验生理学 PPTX 纯图页为 `[3,5,7,8,10,12]`（与 `manifest.json` 完全一致），经 SHA-256 去重得 6 幅独立 PNG；`data/fixtures/pptx/anatomy-supplement/` 补充 6 幅 Servier Medical Art（CC BY 4.0）PNG（`brain/kidney/lungs/liver/stomach/neuron`），逐幅校验 PNG 魔数 `89504e470d0a1a0a`、IHDR 宽高、文件字节数（均 ≤ 5 MB）、SHA-256 与 `manifest.json` 和 `anatomy-supplement/license.md` 逐项一致；合并去重共 **12 幅互异独立解剖图**（≥ 10，无重叠），且全部触发 VLM（生理学 p7 命中规则 ③，其余 11 幅命中规则 ①）。
   - **真实 vision 调用实测达标**：使用负责人授权的 `DASHSCOPE_API_KEY` 与 DashScope 兼容端点 `https://dashscope.aliyuncs.com/compatible-mode/v1`、在役模型 `qwen3-vl-plus` 执行 `pnpm parse10:caption`（实际发起 12 次调用，全部通过 `DocPageSchema.parse`）：
     - 本课组（生理学纯图页去重）：**6 / 6 = 100.0%**（门槛 ≥ 80%）；
     - 全体样本集（12 幅独立解剖图）：**12 / 12 = 100.0%**（门槛 ≥ 80%）。
   - **语义准确度补充核查（非阻塞观察）**：验收方将 12 条真实输出逐一对照 `physiology` 备注与 Servier 原始图名，其中 11/12 语义精准（补充 6 幅 6/6 全准；生理学 p3/p7/p8/p10/p12 精准识别心脏外貌、主动脉行程、冠脉、心腔血流与传导系统），仅 `physiology#p5`（心室横切面，备注为 `Transverse section through the ventricles`）在无上下文单图输入下被模型误识为小肠横切面（仍产出非空 caption 与 3 个术语）。即便按严格解剖语义口径计，本课组 5/6 = **83.3%**、全体组 11/12 = **91.7%**，双双 ≥ 80%。
4. **AC4（失败降级与契约守卫）**：在真实生理学 PPTX（13 页 / 7 个 image 块）上注入抛错、50 ms 超时、空白 caption、奇数页失败/偶数页成功四类失败场景，外加全成功对照（含可选 `latex`）：所有场景下 7 个 image 块全部保留且含 `bbox`，失败块连 `caption`/`keyTerms`/`latex`/`type` 键均不存在；成功块写入 `caption`/`keyTerms`（及非空 `latex`）但绝不写入 `type`（`type` 仅进 `results`）；同页文本/备注块零差异、输入对象未变，逐页逐块 100% 通过 `DocPageSchema` / `DocBlockSchema`。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 5.1 / Node v22.20.0 / pnpm 11.1.3 / tsx 4.23.15。所有验收方独立探针脚本均写在仓库外的 `$env:TEMP`，不修改仓库任何文件；探针脚本源码见附录 A。

```powershell
# 0) 确认基线与工作区状态
Set-Location H:\ExamGraph\.worktrees\parse-05-10
git rev-parse HEAD
git status --short

# 1) AC1 —— check 指定命令与逐条用例名
$env:NO_COLOR='1'
pnpm --filter @examgraph/docparse test -- vlm-trigger
pnpm --filter @examgraph/docparse test -- vlm-trigger --reporter=verbose

# 1b) AC1 —— 独立边界与优先级探针（脚本见附录 A.1）
pnpm exec tsx "$env:TEMP\parse10-r4-ac1.ts"

# 2) AC2 —— 独立 200 候选 / 不足上限 / 无候选 / limit / 多 docId / 并列 / 页内重复 blockId 探针（脚本见附录 A.2）
pnpm exec tsx "$env:TEMP\parse10-r4-ac2.ts"

# 3) AC3 —— 样本与授权守卫单测 + 独立 PNG/SHA-256/license 核验探针（脚本见附录 A.3）
pnpm exec vitest run scripts/parse10-samples.test.ts --reporter=verbose
pnpm exec tsx "$env:TEMP\parse10-r4-ac3-samples.ts"

# 3b) AC3 —— 缺密钥快速失败检查（子会话临时清除环境变量，不打印任何密钥值）
powershell -NoProfile -Command "Set-Location H:\ExamGraph\.worktrees\parse-05-10; Remove-Item Env:DASHSCOPE_API_KEY -ErrorAction SilentlyContinue; pnpm parse10:caption"

# 3c) AC3 —— 真实 DashScope vision 调用统计（需本机环境变量已配置 DASHSCOPE_API_KEY）
$env:NO_COLOR='1'
pnpm parse10:caption

# 4) AC4 —— 真实生理学样本失败注入探针（脚本见附录 A.4）
pnpm exec tsx "$env:TEMP\parse10-r4-ac4.ts"

# 5) 批次附加检查：全量验证、JSON Schema 一致性与公开契约/密钥审计
$env:NO_COLOR='1'
pnpm verify > "$env:TEMP\parse10-r4-verify.log" 2>&1
"EXIT_VERIFY=$LASTEXITCODE"
pnpm schema:check
git status --porcelain -- packages/schema/src apps packages/engine packages/agent packages/media
git diff --numstat --ignore-cr-at-eol -- packages/schema/schemas
```

**复现稳定性**：
- AC1 / AC2 / AC3 样本校验 / AC4 / `pnpm verify` / `pnpm schema:check`：纯确定性，每次必现。
- AC3 真实 vision 调用（`pnpm parse10:caption`）：依赖外网连通 DashScope API（`qwen3-vl-plus`，`temperature: 0.1`），实测单次 12 图串行耗时约 30 s；具体措辞会随模型采样略有变化，但结构化 JSON 产出率稳定达标。

**最小复现数据**：`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`、`data/fixtures/pptx/anatomy-supplement/{brain,kidney,lungs,liver,stomach,neuron}.png`、`data/fixtures/pptx/manifest.json`；AC1/AC2 合成页由探针内构造。

## 五、解决方案

本轮 `PARSE-10` 全部 AC 与批次附加检查均已 **PASS**，无需阻塞性修复；可直接由父 Agent 归档本报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 状态并按 feature 提交。

**后续演进建议（不阻塞本 feature 归档，留给 AGENT-02 / 后续迭代）**：
- **改动文件**：`packages/docparse/src/vlm.ts`（可选扩展 `ImageCaptionRequest.context?`）与未来 `packages/agent`（AGENT-02 生产 vision adapter）
- **改动内容**：
  1. 在 `AGENT-02` 接线生产 vision provider 时，考虑把同页 `title`/`note` 文本或课程学科作为可选上下文传给模型，减少无标签解剖切面图（如本轮 `physiology#p5` 心室横切面被误判为肠壁横切面）的语义漂移；
  2. `captionImages` 当前为串行循环调用（12 图实测 30 s），满额 120 图时串行耗时可能达 4–5 分钟；在 `AGENT-02` / 生产管线落地 §5.9 的 `p-limit(4)` 并发调度或给 `captionImages` 增加可选并发度参数；
  3. 同步关注 `scripts/parse10-caption-quality.ts` 中 `recordByKey` 按数组下标 `allEntries[i] ↔ captioned.results[i]` 映射的前提（当前 12 页各 1 图且均触发，映射无误；若后续扩展为多图页或含不触发页，建议在 `ImageCaptionRecord` 中增加 `docId` 后按 `(docId, page, blockId)` 关联）。
- **回归风险**：若扩展 `ImageCaptionRequest` / `ImageCaptionRecord` 公开类型，须保持可选字段向后兼容并复跑 `vlm-caption.test.ts` 与 `pnpm verify`。
- **需复跑的 AC**：本轮无需复跑；若未来在 `AGENT-02` 改动 `vlm.ts`，届时复跑 AC2 / AC3 / AC4。

## 六、证据附录

### AC1

**执行命令（check 指定命令及逐条用例名）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
$env:NO_COLOR='1'
pnpm --filter @examgraph/docparse test -- vlm-trigger
"EXIT_1=$LASTEXITCODE"
pnpm --filter @examgraph/docparse test -- vlm-trigger --reporter=verbose
"EXIT_2=$LASTEXITCODE"
```

**真实输出**

```text
$ vitest run "vlm-trigger"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 4ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  19:27:19
   Duration  226ms (import 47%, transform 22%, worker 20%, tests 11%, environment 1%)

EXIT_1=0
$ vitest run "vlm-trigger" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ① 正：textOnPage < 80 且 imageArea > 0.25 时命中规则 1 2ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ① 反：imageArea 恰为 0.25（不大于）时不命中 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ② 正：标题所在页且 imageArea > 0.15 时命中规则 2 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ② 反：同面积但本页没有 title 块时不命中 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ③ 正：正文块平均 < 6 字时命中规则 3 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ③ 反：正文块平均恰为 6 字（不小于）时不命中 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ④ 正：前 3 页命中规则 4 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ④ 反：第 4 页起不命中 0ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  19:27:20
   Duration  206ms (import 48%, transform 23%, worker 17%, tests 12%)

EXIT_2=0
```

**执行命令（独立 30 行边界与优先级探针）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r4-ac1.ts"
"EXIT_AC1_PROBE=$LASTEXITCODE"
```

**真实输出**

```text
CONSTANTS: {"VLM_CALL_LIMIT":120,"VLM_TEXT_ON_PAGE_MAX":80,"VLM_IMAGE_AREA_RULE1":0.25,"VLM_IMAGE_AREA_RULE2":0.15,"VLM_SHORT_LABEL_AVG":6,"VLM_FIRST_PAGES":3}
OK   | R1+ textOnPage=79 area=0.26 | text=79 title=false bodyCnt=1 bodyAvg=79 area=0.26 | actual=1 expected=1
OK   | R1- textOnPage=80 area=0.26 | text=80 title=false bodyCnt=1 bodyAvg=80 area=0.26 | actual=null expected=null
OK   | R1- textOnPage=79 area=0.25 exact | text=79 title=false bodyCnt=1 bodyAvg=79 area=0.25 | actual=null expected=null
OK   | R1+ textOnPage=79 area=0.2500001 | text=79 title=false bodyCnt=1 bodyAvg=79 area=0.2500001 | actual=1 expected=1
OK   | R2+ hasTitle area=0.16 | text=101 title=true bodyCnt=1 bodyAvg=100 area=0.16 | actual=2 expected=2
OK   | R2- noTitle area=0.16 | text=100 title=false bodyCnt=1 bodyAvg=100 area=0.16 | actual=null expected=null
OK   | R2- hasTitle area=0.15 exact | text=101 title=true bodyCnt=1 bodyAvg=100 area=0.15 | actual=null expected=null
OK   | R2+ hasTitle area=0.1500001 | text=101 title=true bodyCnt=1 bodyAvg=100 area=0.1500001 | actual=2 expected=2
OK   | R3+ 20x4 avg=4 text=80 | text=80 title=false bodyCnt=20 bodyAvg=4 area=0.1 | actual=3 expected=3
OK   | R3- 20x6 avg=6 exact | text=120 title=false bodyCnt=20 bodyAvg=6 area=0.1 | actual=null expected=null
OK   | R3+ avg=5.95 (19x6+1x5) | text=119 title=false bodyCnt=20 bodyAvg=5.95 area=0.1 | actual=3 expected=3
OK   | R3- avg=6.05 (19x6+1x7) | text=121 title=false bodyCnt=20 bodyAvg=6.05 area=0.1 | actual=null expected=null
OK   | R3+ pure-image page (no body, area=0.14, p7) | text=0 title=false bodyCnt=0 bodyAvg=0 area=0.14 | actual=3 expected=3
OK   | R3+ whitespace-only body treated as 0 body | text=7 title=false bodyCnt=0 bodyAvg=0 area=0.04 | actual=3 expected=3
OK   | R3+ table counts in bodyAvg | text=90 title=false bodyCnt=31 bodyAvg=3.871 area=0.1 | actual=3 expected=3
OK   | R1+ table does NOT count in textOnPage | text=50 title=false bodyCnt=31 bodyAvg=2.5806 area=0.3 | actual=1 expected=1
OK   | R3+ chart does NOT count in bodyAvg | text=0 title=false bodyCnt=0 bodyAvg=0 area=0.04 | actual=3 expected=3
OK   | R3+ formula does NOT count in bodyAvg | text=0 title=false bodyCnt=0 bodyAvg=0 area=0.04 | actual=3 expected=3
OK   | R4+ page=3 | text=200 title=false bodyCnt=1 bodyAvg=200 area=0.01 | actual=4 expected=4
OK   | R4- page=4 | text=200 title=false bodyCnt=1 bodyAvg=200 area=0.01 | actual=null expected=null
OK   | Priority 1>2,3,4 | text=1 title=true bodyCnt=0 bodyAvg=0 area=0.3 | actual=1 expected=1
OK   | Priority 2>3 | text=91 title=true bodyCnt=30 bodyAvg=3 area=0.2 | actual=2 expected=2
OK   | Priority 3>4 | text=90 title=false bodyCnt=30 bodyAvg=3 area=0.01 | actual=3 expected=3
OK   | Priority 2>4 | text=201 title=true bodyCnt=1 bodyAvg=200 area=0.2 | actual=2 expected=2
OK   | Non-image block -> undefined | text=10 title=false bodyCnt=1 bodyAvg=10 area=0.05 | actual=null expected=null
OK   | No bbox (area=0) p5 title+body -> undefined | text=201 title=true bodyCnt=1 bodyAvg=200 area=0 | actual=null expected=null
OK   | No bbox (area=0) p2 -> R4 | text=200 title=false bodyCnt=1 bodyAvg=200 area=0 | actual=4 expected=4
OK   | Reversed bbox abs area=0.26 -> R1 | text=79 title=false bodyCnt=1 bodyAvg=79 area=0.26 | actual=1 expected=1
OK   | Note excluded from textOnPage -> R1 | text=0 title=false bodyCnt=0 bodyAvg=0 area=0.3 | actual=1 expected=1
OK   | Title included in textOnPage (100 chars) -> R2 | text=100 title=true bodyCnt=0 bodyAvg=0 area=0.3 | actual=2 expected=2
TOTAL=30 MISMATCH=0 ALL_MATCH=true
EXIT_AC1_PROBE=0
```

**判定**：**PASS**

---

### AC2

**执行命令（独立 200 候选、上限、多 docId、并列边界及页内重复 blockId 探针）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r4-ac2.ts"
"EXIT_AC2_PROBE=$LASTEXITCODE"
```

**真实输出**

```text
CASE_A_200_CANDIDATES: {"candidateCount":200,"calls":120,"results":120,"setEqual":true,"missing":[],"extra":[],"captionedBlocks":120,"unexpectedCaptions":0}
CASE_B_UNDER_LIMIT: {"candidateCount":50,"calls":50,"nonQualifyingCalled":0,"allOk":true}
CASE_C_ZERO_CANDIDATES: {"candidateCount":0,"calls":0,"results":0,"pagesUnchanged":true,"inputUnmutated":true}
CASE_D_LIMIT_OVERRIDE: {"limit10Calls":10,"limit10SetEqual":true,"limit0Calls":0,"limit0Results":0}
CASE_E_MULTI_DOCID: {"candidateCount":400,"totalCalls":240,"doc1Calls":120,"doc2Calls":120,"doc1MatchesTop120":true,"doc2MatchesTop120":true}
CASE_F_TIE_BOUNDARY: {"calls":120,"tieACalled":true,"tieBCalled":false,"loCalled":false}
CASE_H1_DUP_BLOCKID_120_121: {"candidateCount":121,"calls":120,"results":120,"exceedsLimit":false,"page1CaptionedFlags":[true,false]}
CASE_H2_150_SAME_ID_ON_ONE_PAGE: {"candidateCount":150,"calls":120,"results":120,"captionedBlocks":120,"exceedsLimit":false}
ALL_AC2_CHECKS_OK=true
EXIT_AC2_PROBE=0
```

**判定**：**PASS**（round 3 探针 H 的页内重复 `blockId` 超限问题已彻底修复，H1/H2 均严格 ≤ 120）

---

### AC3

**执行命令（独立样本、PNG 魔数、分辨率、SHA-256 去重与 license.md 校验）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r4-ac3-samples.ts"
"EXIT_AC3_SAMPLES=$LASTEXITCODE"
```

**真实输出**

```text
PHYSIOLOGY_CHECK: {
  "manifestImageOnlyPages": [
    3,
    5,
    7,
    8,
    10,
    12
  ],
  "verifierImageOnlyPages": [
    3,
    5,
    7,
    8,
    10,
    12
  ],
  "pagesMatch": true,
  "distinctPhysImages": 6,
  "physImages": [
    {
      "pageNo": 3,
      "mediaPath": "ppt/media/image1.png",
      "bytes": 71956,
      "pngMagicOk": true,
      "width": 389,
      "height": 510,
      "rule": 1,
      "sha256": "81dd8bf54c02b3d160de0db89a7e52de44238265d158225f7b95e524634c7622"
    },
    {
      "pageNo": 5,
      "mediaPath": "ppt/media/image2.png",
      "bytes": 141620,
      "pngMagicOk": true,
      "width": 852,
      "height": 682,
      "rule": 1,
      "sha256": "c7e8477933cc51f90e26d221287b484c76688a8987deb5dc8c3e6b186251fe37"
    },
    {
      "pageNo": 7,
      "mediaPath": "ppt/media/image3.png",
      "bytes": 312631,
      "pngMagicOk": true,
      "width": 816,
      "height": 2747,
      "rule": 3,
      "sha256": "db333eaffbfd721cfcfe776720748c049cfb3768f7db6e222a3ed438dd55939b"
    },
    {
      "pageNo": 8,
      "mediaPath": "ppt/media/image4.png",
      "bytes": 124164,
      "pngMagicOk": true,
      "width": 490,
      "height": 553,
      "rule": 1,
      "sha256": "ae010f40d4cecd1524f4f517218f8109d55207471e5135808d6772abc9f7df45"
    },
    {
      "pageNo": 10,
      "mediaPath": "ppt/media/image5.png",
      "bytes": 86724,
      "pngMagicOk": true,
      "width": 434,
      "height": 519,
      "rule": 1,
      "sha256": "aa93c978d10bafffee9e1fd42448f292ff7b6b3f7b0f4e6939fc6d01eb4ae043"
    },
    {
      "pageNo": 12,
      "mediaPath": "ppt/media/image6.png",
      "bytes": 113316,
      "pngMagicOk": true,
      "width": 383,
      "height": 460,
      "rule": 1,
      "sha256": "a3a34aee5a77a0db32cb6c7927ea3f17839a40ab9b8864ff6b3f45e31df5480a"
    }
  ]
}
SUPPLEMENT_CHECK: {
  "count": 6,
  "suppErrors": 0,
  "licenseHasServierAndCCBY4": true,
  "suppImages": [
    {
      "slug": "anatomy-brain",
      "file": "anatomy-supplement/brain.png",
      "bytes": 45807,
      "width": 431,
      "height": 286,
      "pngMagicOk": true,
      "shaMatch": true,
      "inLicenseMd": true,
      "rule": 1,
      "ok": true
    },
    {
      "slug": "anatomy-kidney",
      "file": "anatomy-supplement/kidney.png",
      "bytes": 56134,
      "width": 256,
      "height": 389,
      "pngMagicOk": true,
      "shaMatch": true,
      "inLicenseMd": true,
      "rule": 1,
      "ok": true
    },
    {
      "slug": "anatomy-lungs",
      "file": "anatomy-supplement/lungs.png",
      "bytes": 109177,
      "width": 578,
      "height": 616,
      "pngMagicOk": true,
      "shaMatch": true,
      "inLicenseMd": true,
      "rule": 1,
      "ok": true
    },
    {
      "slug": "anatomy-liver",
      "file": "anatomy-supplement/liver.png",
      "bytes": 30682,
      "width": 544,
      "height": 423,
      "pngMagicOk": true,
      "shaMatch": true,
      "inLicenseMd": true,
      "rule": 1,
      "ok": true
    },
    {
      "slug": "anatomy-stomach",
      "file": "anatomy-supplement/stomach.png",
      "bytes": 50087,
      "width": 307,
      "height": 274,
      "pngMagicOk": true,
      "shaMatch": true,
      "inLicenseMd": true,
      "rule": 1,
      "ok": true
    },
    {
      "slug": "anatomy-neuron",
      "file": "anatomy-supplement/neuron.png",
      "bytes": 1006044,
      "width": 2657,
      "height": 5005,
      "pngMagicOk": true,
      "shaMatch": true,
      "inLicenseMd": true,
      "rule": 1,
      "ok": true
    }
  ]
}
MERGED_DEDUP: {"physDistinct":6,"suppCount":6,"mergedDistinct":12,"meetsMin10":true,"noOverlapBetweenPhysAndSupp":true}
ALL_AC3_SAMPLE_CHECKS_OK=true
EXIT_AC3_SAMPLES=0
```

**执行命令（样本守卫测试）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
$env:NO_COLOR='1'
pnpm exec vitest run scripts/parse10-samples.test.ts --reporter=verbose
"EXIT_SAMPLES_TEST=$LASTEXITCODE"
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10

 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > manifest.captionSamples 至少补 4 幅，且 slug 唯一 2ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > anatomy-brain：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致 2ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > anatomy-kidney：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致 1ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > anatomy-lungs：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致 1ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > anatomy-liver：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致 1ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > anatomy-stomach：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致 1ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > anatomy-neuron：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致 1ms
 ✓ scripts/parse10-samples.test.ts > PARSE-10 AC3 独立解剖图样本集 > 生理学原样本去重解剖图 + 补充样本合计 ≥ 10 幅互异独立图 28ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  19:28:45
   Duration  351ms (import 55%, tests 21%, transform 20%, worker 4%)

EXIT_SAMPLES_TEST=0
```

**执行命令（真实 DashScope vision 调用统计）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
$env:NO_COLOR='1'
pnpm parse10:caption > "$env:TEMP\parse10-r4-ac3-vision.log" 2>&1
"EXIT_AC3_VISION=$LASTEXITCODE"
Get-Content "$env:TEMP\parse10-r4-ac3-vision.log" -Encoding UTF8
```

**真实输出**

```text
EXIT_AC3_VISION=0
$ tsx scripts/parse10-caption-quality.ts
== PARSE-10 AC3 真实 vision 图注质量验证 ==
  provider=dashscope-compatible model=qwen3-vl-plus baseUrl=https://dashscope.aliyuncs.com/compatible-mode/v1 本课去重=6 补充独立图=6 全体独立图=12

== 逐图结果 ==
  PASS  [physiology] physiology#p3 sha256=81dd8bf54c02b3d1 source="physiology/phyl142l-heart-circulation.pptx (page 3, ppt/media/image1.png)" status=ok type=anatomy keyTerms(4)=["右心室","左心房","冠状动脉","主动脉"] caption="人类心脏前视图，显示右心房、右心室、左心房、左心室及主要大血管（上腔静脉、肺动脉干、主动脉），表面可见冠状动脉分支供血。"
  PASS  [physiology] physiology#p5 sha256=c7e8477933cc51f9 source="physiology/phyl142l-heart-circulation.pptx (page 5, ppt/media/image2.png)" status=ok type=anatomy keyTerms(3)=["环形皱襞","肠绒毛","黏膜下层血管"] caption="横切面示意图显示小肠（回肠）的典型结构：黏膜层具环形皱襞与绒毛，黏膜下层含血管（红/蓝表示动静脉），外覆浆膜；体现其高效吸收营养物质的解剖基础。"
  PASS  [physiology] physiology#p7 sha256=db333eaffbfd721c source="physiology/phyl142l-heart-circulation.pptx (page 7, ppt/media/image3.png)" status=ok type=anatomy keyTerms(3)=["主动脉","脊柱","降主动脉"] caption="人体侧面观示意图，显示主动脉沿脊柱左侧下行，起自左心室，经主动脉弓发出头臂干、左颈总动脉和左锁骨下动脉，延续为降主动脉并穿过膈肌进入腹腔；图中同时清晰标注了颈椎、胸椎、腰椎及骶骨组成的脊柱结构。"
  PASS  [physiology] physiology#p8 sha256=ae010f40d4cecd15 source="physiology/phyl142l-heart-circulation.pptx (page 8, ppt/media/image4.png)" status=ok type=anatomy keyTerms(3)=["主动脉","冠状动脉","上腔静脉"] caption="人类心脏解剖示意图，显示主动脉（橙色）、肺动脉（蓝色）、上腔静脉与下腔静脉（浅蓝），以及心外膜冠状动脉分支（红/蓝血管网），体现体循环与肺循环的血液供应路径。"
  PASS  [physiology] physiology#p10 sha256=aa93c978d10bafff source="physiology/phyl142l-heart-circulation.pptx (page 10, ppt/media/image5.png)" status=ok type=anatomy keyTerms(4)=["三尖瓣","二尖瓣","右心室","左心室"] caption="示意图展示心脏内部血流方向：右心房接收体循环静脉血（蓝色箭头），经三尖瓣流入右心室，再泵入肺动脉；左心房接收肺循环氧合血（红色箭头），经二尖瓣流入左心室，最终泵入主动脉。"
  PASS  [physiology] physiology#p12 sha256=a3a34aee5a77a0db source="physiology/phyl142l-heart-circulation.pptx (page 12, ppt/media/image6.png)" status=ok type=anatomy keyTerms(4)=["左心室","二尖瓣","浦肯野纤维","房室结"] caption="人类心脏横切面示意图，显示左心房、左心室、右心房、右心室、房室瓣（二尖瓣与三尖瓣）、主动脉与肺动脉起始部，以及心内传导系统（如浦肯野纤维）的分布。"
  PASS  [supplement] anatomy-brain sha256=752d8d49c5e21fd8 source="anatomy-supplement/brain.png (servier-medical-art, CC BY 4.0)" status=ok type=anatomy keyTerms(3)=["大脑皮层","中央沟","额叶"] caption="人类大脑外侧面示意图，清晰显示额叶、顶叶、颞叶及枕叶的沟回结构，反映大脑皮层的褶皱化特征以增加表面积与神经元密度"
  PASS  [supplement] anatomy-kidney sha256=c6be1fdfddb42c27 source="anatomy-supplement/kidney.png (servier-medical-art, CC BY 4.0)" status=ok type=anatomy keyTerms(3)=["肾锥体","肾盂","肾皮质"] caption="人类肾脏的冠状切面示意图，显示皮质（浅粉色）、髓质（深粉色）及肾锥体（白色扇形结构），中央为肾盂（橙黄色），体现尿液生成与汇集的解剖基础。"
  PASS  [supplement] anatomy-lungs sha256=c168caf58aa2028d source="anatomy-supplement/lungs.png (servier-medical-art, CC BY 4.0)" status=ok type=anatomy keyTerms(3)=["气管","主支气管","支气管树"] caption="气管分叉为左、右主支气管，进入肺门后逐级分支形成支气管树，构成气体传导通路"
  PASS  [supplement] anatomy-liver sha256=9d4801437975ec71 source="anatomy-supplement/liver.png (servier-medical-art, CC BY 4.0)" status=ok type=anatomy keyTerms(3)=["肝脏","右叶","左叶"] caption="人体肝脏的解剖示意图，显示其典型的右叶、左叶及方叶结构，是体内最大的实质性器官，承担代谢、解毒、胆汁合成与储存等关键生理功能"
  PASS  [supplement] anatomy-stomach sha256=bb93ca38de8c6068 source="anatomy-supplement/stomach.png (servier-medical-art, CC BY 4.0)" status=ok type=anatomy keyTerms(4)=["胃","贲门","幽门","胃黏膜皱襞"] caption="胃的解剖结构示意图，显示其J形轮廓、贲门、幽门及内壁皱襞（胃黏膜皱襞），体现其作为食物储存与初步消化器官的功能"
  PASS  [supplement] anatomy-neuron sha256=4e33cf7e3486e246 source="anatomy-supplement/neuron.png (servier-medical-art, CC BY 4.0)" status=ok type=anatomy keyTerms(4)=["神经元","髓鞘","树突","轴突"] caption="典型多极神经元结构示意图，显示细胞体（含细胞核、尼氏体与高尔基体）、树突、轴突、髓鞘及轴突终末分支。"

== 汇总统计 ==
  [本课组（生理学纯图页去重）] 通过 6 / 6 = 100.0%（门槛 ≥ 80%）
  [全体样本集（≥10 幅独立解剖图）] 通过 12 / 12 = 100.0%（门槛 ≥ 80%）
  实际调用数=12（预期 12）
全部通过
```

**判定**：**PASS**

---

### AC4

**执行命令（真实生理学 PPTX 失败注入与全成功对照探针）**

```powershell
Set-Location H:\ExamGraph\.worktrees\parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r4-ac4.ts"
"EXIT_AC4_PROBE=$LASTEXITCODE"
```

**真实输出**

```text
THROW_ERROR: {"pages":13,"candidateCount":7,"results":7,"statusCounts":{"failed":7},"imageCount":7,"missingBbox":0,"withCaption":0,"withKeyTerms":0,"withLatex":0,"withTypeKey":0,"resultTypesPresent":0,"nonImageDiff":0,"inputUnmutated":true,"pageErrors":[],"blockErrors":[]}
TIMEOUT_50MS: {"pages":13,"candidateCount":7,"results":7,"statusCounts":{"timeout":7},"imageCount":7,"missingBbox":0,"withCaption":0,"withKeyTerms":0,"withLatex":0,"withTypeKey":0,"resultTypesPresent":0,"nonImageDiff":0,"inputUnmutated":true,"pageErrors":[],"blockErrors":[]}
EMPTY_CAPTION: {"pages":13,"candidateCount":7,"results":7,"statusCounts":{"failed":7},"imageCount":7,"missingBbox":0,"withCaption":0,"withKeyTerms":0,"withLatex":0,"withTypeKey":0,"resultTypesPresent":0,"nonImageDiff":0,"inputUnmutated":true,"pageErrors":[],"blockErrors":[]}
PARTIAL_FAIL_ODD_PAGES: {"pages":13,"candidateCount":7,"results":7,"statusCounts":{"failed":4,"ok":3},"imageCount":7,"missingBbox":0,"withCaption":3,"withKeyTerms":3,"withLatex":0,"withTypeKey":0,"resultTypesPresent":3,"nonImageDiff":0,"inputUnmutated":true,"pageErrors":[],"blockErrors":[]}
ALL_SUCCESS_CONTROL: {"pages":13,"candidateCount":7,"results":7,"statusCounts":{"ok":7},"imageCount":7,"missingBbox":0,"withCaption":7,"withKeyTerms":7,"withLatex":1,"withTypeKey":0,"resultTypesPresent":7,"nonImageDiff":0,"inputUnmutated":true,"pageErrors":[],"blockErrors":[]}
ALL_AC4_CHECKS_OK=true
EXIT_AC4_PROBE=0
```

**判定**：**PASS**

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | `EXIT_VERIFY=0`：`eslint .` 0 错误；根 + 9 个工作区 `typecheck` 全部 Done；9 个工作区 + 根 7 个测试文件共 **34 文件 / 363 条测试** 全部通过（含 `packages/docparse` 14 文件 156 条、`scripts/parse10-samples.test.ts` 8 条、`scripts/track01-manifest.test.ts` 30 条、`scripts/export-json-schema.test.ts` 10 条）；ADR-3 边界扫描 51 个源文件 **0 处违规**；`check:strict` 正例 PASS，4 项反例（TS7006/TS18047/TS2532/TS2375）全部命中（原文见下方） |
| `pnpm schema:check` | **PASS** | `EXIT_SCHEMA_CHECK=0`：全部 32 个 JSON Schema 与 Zod 即时输出一致（原文见下方） |
| 本 feature 的公开契约 | **PASS** | `packages/schema/src`、`apps/*`、`packages/{engine,agent,media}` 零变更；`packages/schema/schemas` 在 `git diff --ignore-cr-at-eol` 下内容零差异；`packages/docparse/src/index.ts` 仅新增 PARSE-05/PARSE-10 导出；`packages/docparse/package.json` 未新增运行时依赖（仅 devDependencies 增 `katex` 属 PARSE-05） |
| 无密钥入库与缺密钥保护 | **PASS** | 正则扫描 PARSE-10 全部新增/修改文件 `SECRET_SCAN_HITS=0`；无 `.env.local` 文件（`HAS_ENV_LOCAL=False`）；清空 `DASHSCOPE_API_KEY` 后运行 `pnpm parse10:caption` 立即报 `缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）` 并以 `EXIT_NO_KEY=1` 退出；验收全程零打印/泄露真实密钥值 |
| 验收方只读边界 | **PASS** | 除本报告 `qa_reports/PARSE-10-round4.md` 外，验收方未修改仓库内任何文件 |

### 附加检查原文记录

**1) `pnpm verify`（关键阶段原文，退出码 0）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck: Done
packages/engine typecheck: Done
packages/media typecheck: Done
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck: Done
$ pnpm -r test && vitest run
packages/schema test: Test Files  2 passed (2) | Tests  81 passed (81)
packages/engine test: Test Files  1 passed (1) | Tests  1 passed (1)
packages/docparse test: Test Files  14 passed (14) | Tests  156 passed (156)
  ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 6ms
  ✓ src/__tests__/vlm-caption.test.ts (12 tests) 66ms
packages/media test: Test Files  1 passed (1) | Tests  1 passed (1)
apps/web test: Test Files  1 passed (1) | Tests  1 passed (1)
packages/db test: Test Files  2 passed (2) | Tests  44 passed (44)
packages/agent test: Test Files  1 passed (1) | Tests  1 passed (1)
packages/eval test: Test Files  1 passed (1) | Tests  1 passed (1)
apps/api test: Test Files  4 passed (4) | Tests  15 passed (15)

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10
 ✓ scripts/check-boundaries.test.ts (11 tests) 47ms
 ✓ scripts/parse10-samples.test.ts (8 tests) 47ms
 ✓ scripts/track01-manifest.test.ts (30 tests) 359ms
 ✓ scripts/parse05-formula-recall.test.ts (1 test) 1243ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 2705ms
 ✓ scripts/parse07-real-samples.test.ts (1 test) 3705ms
 ✓ scripts/parse03-metrics.test.ts (1 test) 3709ms
 Test Files  7 passed (7)
      Tests  62 passed (62)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 36 个源文件，命中 0 处

合计：51 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-FgQP2r/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-FgQP2r/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-FgQP2r/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-FgQP2r/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXIT_VERIFY=0
```

**2) `pnpm schema:check` 原文**

```text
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
EXIT_SCHEMA_CHECK=0
```

**3) 缺 `DASHSCOPE_API_KEY` 快速失败与密钥扫描原文**

```text
$ tsx scripts/parse10-caption-quality.ts
缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）
[ELIFECYCLE] Command failed with exit code 1.
EXIT_NO_KEY=1
```

```text
=== 1. packages/schema/src & apps & engine/agent/media status ===
=== 2. packages/schema/schemas content diff (ignore CR at EOL) ===
（仅 Git LF→CRLF 提示，无任何文件内容差异行）
=== 4. Secret scan in PARSE-10 added/modified files ===
SECRET_SCAN_HITS=0
```

## 八、规格疑问与非阻塞观察（可选）

- **观察 1（单图无上下文下的解剖切面误识）**：在 AC3 真实 vision 调用中，生理学第 5 页（`ppt/media/image2.png`，备注明确为 `Transverse section through the ventricles`）在无页面/课程上下文条件下被 `qwen3-vl-plus` 识为小肠横切面；虽然本课组与全体组无论按格式指标（100% / 100%）还是按语义准确率（83.3% / 91.7%）均高于 80% 门槛，但建议在 `AGENT-02` 接线生产 vision provider 时向提示词注入同页备注或课程学科元数据。
- **观察 2（`captionImages` 串行耗时与 §5.9 并发）**：当前 `captionImages` 串行调用 adapter，12 图耗时 ~30 s；当单课触及 120 图上限时预计耗时数分钟。生产管线可在 `AGENT-02` 结合 §5.9 的 `p-limit(4)` 落地并发控制。

## 九、结论摘要

`PARSE-10`（round 4）**总判定 `PASS`**。AC1（4 条规则正反用例 + 30 行边界/优先级探针）、AC2（200 候选 120 上限、多 `docId` 分组、并列边界及 round 3 遗留的页内重复 `blockId` 加固）、AC3（12 幅经独立核验的互异授权解剖图 + DashScope `qwen3-vl-plus` 实测本课 6/6=100.0%、全体 12/12=100.0%）、AC4（真实生理学样本 4 类失败降级与 schema 校验）及全部批次附加检查（`pnpm verify` 363 测试全绿、`pnpm schema:check` 32 份一致、ADR-3 零违规、密钥零泄露）均全部通过。可交由父 Agent 归档并按 feature 提交。

---

## 附录 A · 独立验收探针脚本（保存于 `$env:TEMP`，不入库）

### A.1 `$env:TEMP\parse10-r4-ac1.ts`

```ts
import type { DocBlock, DocPage } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.ts';
import {
  VLM_CALL_LIMIT,
  VLM_FIRST_PAGES,
  VLM_IMAGE_AREA_RULE1,
  VLM_IMAGE_AREA_RULE2,
  VLM_SHORT_LABEL_AVG,
  VLM_TEXT_ON_PAGE_MAX,
  computePageTextStats,
  evaluateTrigger,
  imageAreaOf,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.ts';

function txt(id: string, text: string, role: 'title' | 'body' | 'note' = 'body', kind: DocBlock['kind'] = 'text'): DocBlock {
  return { id, kind, text, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: role === 'note' ? -1 : 0, role };
}
function img(id: string, w: number, h: number, opts?: { noBbox?: boolean; reversed?: boolean }): DocBlock {
  if (opts?.noBbox) return { id, kind: 'image', text: '', order: 1 };
  const bbox = opts?.reversed ? { x0: w, y0: h, x1: 0, y1: 0 } : { x0: 0, y0: 0, x1: w, y1: h };
  return { id, kind: 'image', text: '', bbox, order: 1 };
}
function pg(page: number, blocks: DocBlock[]): DocPage {
  return { docId: 'd1', page, kind: 'pptx', width: 960, height: 540, hasTextLayer: true, blocks };
}

console.log('CONSTANTS:', JSON.stringify({
  VLM_CALL_LIMIT,
  VLM_TEXT_ON_PAGE_MAX,
  VLM_IMAGE_AREA_RULE1,
  VLM_IMAGE_AREA_RULE2,
  VLM_SHORT_LABEL_AVG,
  VLM_FIRST_PAGES,
}));

const cases: Array<{ name: string; page: DocPage; targetIdx: number; expected: number | undefined }> = [
  { name: 'R1+ textOnPage=79 area=0.26', page: pg(5, [txt('t1', 'a'.repeat(79)), img('i1', 0.52, 0.5)]), targetIdx: 1, expected: 1 },
  { name: 'R1- textOnPage=80 area=0.26', page: pg(5, [txt('t1', 'a'.repeat(80)), img('i1', 0.52, 0.5)]), targetIdx: 1, expected: undefined },
  { name: 'R1- textOnPage=79 area=0.25 exact', page: pg(5, [txt('t1', 'a'.repeat(79)), img('i1', 0.5, 0.5)]), targetIdx: 1, expected: undefined },
  { name: 'R1+ textOnPage=79 area=0.2500001', page: pg(5, [txt('t1', 'a'.repeat(79)), img('i1', 0.5000002, 0.5)]), targetIdx: 1, expected: 1 },
  { name: 'R2+ hasTitle area=0.16', page: pg(5, [txt('t0', 'T', 'title'), txt('t1', 'a'.repeat(100)), img('i1', 0.4, 0.4)]), targetIdx: 2, expected: 2 },
  { name: 'R2- noTitle area=0.16', page: pg(5, [txt('t1', 'a'.repeat(100)), img('i1', 0.4, 0.4)]), targetIdx: 1, expected: undefined },
  { name: 'R2- hasTitle area=0.15 exact', page: pg(5, [txt('t0', 'T', 'title'), txt('t1', 'a'.repeat(100)), img('i1', 0.3, 0.5)]), targetIdx: 2, expected: undefined },
  { name: 'R2+ hasTitle area=0.1500001', page: pg(5, [txt('t0', 'T', 'title'), txt('t1', 'a'.repeat(100)), img('i1', 0.3000002, 0.5)]), targetIdx: 2, expected: 2 },
  { name: 'R3+ 20x4 avg=4 text=80', page: pg(5, [...Array.from({ length: 20 }, (_, i) => txt(`b${i}`, 'a'.repeat(4))), img('i1', 0.2, 0.5)]), targetIdx: 20, expected: 3 },
  { name: 'R3- 20x6 avg=6 exact', page: pg(5, [...Array.from({ length: 20 }, (_, i) => txt(`b${i}`, 'a'.repeat(6))), img('i1', 0.2, 0.5)]), targetIdx: 20, expected: undefined },
  { name: 'R3+ avg=5.95 (19x6+1x5)', page: pg(5, [...Array.from({ length: 19 }, (_, i) => txt(`b${i}`, 'a'.repeat(6))), txt('b19', 'a'.repeat(5)), img('i1', 0.2, 0.5)]), targetIdx: 20, expected: 3 },
  { name: 'R3- avg=6.05 (19x6+1x7)', page: pg(5, [...Array.from({ length: 19 }, (_, i) => txt(`b${i}`, 'a'.repeat(6))), txt('b19', 'a'.repeat(7)), img('i1', 0.2, 0.5)]), targetIdx: 20, expected: undefined },
  { name: 'R3+ pure-image page (no body, area=0.14, p7)', page: pg(7, [img('i1', 0.35, 0.4)]), targetIdx: 0, expected: 3 },
  { name: 'R3+ whitespace-only body treated as 0 body', page: pg(7, [txt('b0', '   \t\n  ', 'body'), img('i1', 0.2, 0.2)]), targetIdx: 1, expected: 3 },
  { name: 'R3+ table counts in bodyAvg', page: pg(5, [txt('b0', 'a'.repeat(90)), ...Array.from({ length: 30 }, (_, i) => txt(`tb${i}`, 'x', 'body', 'table')), img('i1', 0.2, 0.5)]), targetIdx: 31, expected: 3 },
  { name: 'R1+ table does NOT count in textOnPage', page: pg(5, [txt('b0', 'a'.repeat(50)), ...Array.from({ length: 30 }, (_, i) => txt(`tb${i}`, 'x', 'body', 'table')), img('i1', 0.6, 0.5)]), targetIdx: 31, expected: 1 },
  { name: 'R3+ chart does NOT count in bodyAvg', page: pg(5, [txt('c0', 'a'.repeat(100), 'body', 'chart'), img('i1', 0.2, 0.2)]), targetIdx: 1, expected: 3 },
  { name: 'R3+ formula does NOT count in bodyAvg', page: pg(5, [txt('f0', 'a'.repeat(100), 'body', 'formula'), img('i1', 0.2, 0.2)]), targetIdx: 1, expected: 3 },
  { name: 'R4+ page=3', page: pg(3, [txt('b0', 'a'.repeat(200)), img('i1', 0.1, 0.1)]), targetIdx: 1, expected: 4 },
  { name: 'R4- page=4', page: pg(4, [txt('b0', 'a'.repeat(200)), img('i1', 0.1, 0.1)]), targetIdx: 1, expected: undefined },
  { name: 'Priority 1>2,3,4', page: pg(1, [txt('t0', 'T', 'title'), img('i1', 0.6, 0.5)]), targetIdx: 1, expected: 1 },
  { name: 'Priority 2>3', page: pg(5, [txt('t0', 'T', 'title'), ...Array.from({ length: 30 }, (_, i) => txt(`b${i}`, 'abc')), img('i1', 0.4, 0.5)]), targetIdx: 31, expected: 2 },
  { name: 'Priority 3>4', page: pg(2, [...Array.from({ length: 30 }, (_, i) => txt(`b${i}`, 'abc')), img('i1', 0.1, 0.1)]), targetIdx: 30, expected: 3 },
  { name: 'Priority 2>4', page: pg(1, [txt('t0', 'T', 'title'), txt('b0', 'a'.repeat(200)), img('i1', 0.4, 0.5)]), targetIdx: 2, expected: 2 },
  { name: 'Non-image block -> undefined', page: pg(1, [txt('b0', 'a'.repeat(10)), img('i1', 0.6, 0.6)]), targetIdx: 0, expected: undefined },
  { name: 'No bbox (area=0) p5 title+body -> undefined', page: pg(5, [txt('t0', 'T', 'title'), txt('b0', 'a'.repeat(200)), img('i1', 0, 0, { noBbox: true })]), targetIdx: 2, expected: undefined },
  { name: 'No bbox (area=0) p2 -> R4', page: pg(2, [txt('b0', 'a'.repeat(200)), img('i1', 0, 0, { noBbox: true })]), targetIdx: 1, expected: 4 },
  { name: 'Reversed bbox abs area=0.26 -> R1', page: pg(5, [txt('b0', 'a'.repeat(79)), img('i1', 0.52, 0.5, { reversed: true })]), targetIdx: 1, expected: 1 },
  { name: 'Note excluded from textOnPage -> R1', page: pg(5, [txt('n0', 'a'.repeat(500), 'note', 'note'), img('i1', 0.6, 0.5)]), targetIdx: 1, expected: 1 },
  { name: 'Title included in textOnPage (100 chars) -> R2', page: pg(5, [txt('t0', 'a'.repeat(100), 'title'), img('i1', 0.6, 0.5)]), targetIdx: 1, expected: 2 },
];

let mismatch = 0;
for (const c of cases) {
  const target = c.page.blocks[c.targetIdx]!;
  const stats = computePageTextStats(c.page);
  const area = Number(imageAreaOf(target).toFixed(7));
  const actual = evaluateTrigger(c.page, target);
  const ok = actual === c.expected;
  if (!ok) mismatch += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} | ${c.name} | text=${stats.textOnPage} title=${stats.hasTitle} bodyCnt=${stats.bodyBlockCount} bodyAvg=${Number(stats.bodyAvgChars.toFixed(4))} area=${area} | actual=${actual ?? 'null'} expected=${c.expected ?? 'null'}`);
}
console.log(`TOTAL=${cases.length} MISMATCH=${mismatch} ALL_MATCH=${mismatch === 0}`);
process.exitCode = mismatch === 0 ? 0 : 1;
```

### A.2 `$env:TEMP\parse10-r4-ac2.ts`

```ts
import type { DocBlock, DocPage } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.ts';
import { VLM_CALL_LIMIT, captionImages } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.ts';
import type { ImageCaptionAdapter, ImageCaptionRequest } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.ts';

function img(id: string, area: number): DocBlock {
  return { id, kind: 'image', text: '', bbox: { x0: 0, y0: 0, x1: area, y1: 1 }, order: 1 };
}
function body(id: string, chars: number): DocBlock {
  return { id, kind: 'text', text: 'x'.repeat(chars), bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role: 'body' };
}
function pg(page: number, blocks: DocBlock[], docId = 'course-1'): DocPage {
  return { docId, page, kind: 'pptx', width: 960, height: 540, hasTextLayer: false, blocks };
}
function makeAdapter() {
  const calls: ImageCaptionRequest[] = [];
  const adapter: ImageCaptionAdapter = {
    async caption(req) {
      calls.push(req);
      return { caption: `cap:${req.docId}#p${req.page}#${req.blockId}`, keyTerms: ['t1', 't2'], type: 'diagram' };
    },
  };
  return { adapter, calls };
}

async function run() {
  const itemsA = Array.from({ length: 200 }, (_, i) => {
    const page = i + 1;
    const areaPct = 26 + ((i * 37 + 13) % 70);
    const area = areaPct / 100;
    const id = `img-p${String(page).padStart(3, '0')}`;
    return { page, areaPct, area, id, intKey: page * areaPct };
  });
  const pagesA = itemsA.map((x) => pg(x.page, [img(x.id, x.area)], 'course-a'));
  const expectedA = [...itemsA]
    .sort((a, b) => b.intKey - a.intKey || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, VLM_CALL_LIMIT)
    .map((x) => `${x.page}#${x.id}`);
  const expSetA = new Set(expectedA);
  const { adapter: adA, calls: callsA } = makeAdapter();
  const resA = await captionImages(pagesA, adA);
  const actualSetA = new Set(callsA.map((c) => `${c.page}#${c.blockId}`));
  const missingA = expectedA.filter((k) => !actualSetA.has(k));
  const extraA = [...actualSetA].filter((k) => !expSetA.has(k));
  const captionedA = resA.pages.flatMap((p) => p.blocks).filter((b) => b.caption !== undefined).length;
  const unexpectedCapA = resA.pages.filter((p) => {
    const b = p.blocks[0]!;
    const inExp = expSetA.has(`${p.page}#${b.id}`);
    return inExp ? b.caption === undefined : b.caption !== undefined;
  }).length;
  console.log('CASE_A_200_CANDIDATES:', JSON.stringify({
    candidateCount: resA.candidateCount, calls: callsA.length, results: resA.results.length,
    setEqual: missingA.length === 0 && extraA.length === 0 && actualSetA.size === 120,
    missing: missingA, extra: extraA, captionedBlocks: captionedA, unexpectedCaptions: unexpectedCapA,
  }));

  const pagesB: DocPage[] = [
    ...Array.from({ length: 50 }, (_, i) => pg(i + 1, [img(`ok-${i + 1}`, 0.4)], 'course-b')),
    ...Array.from({ length: 30 }, (_, i) => pg(i + 51, [body('b0', 200), img(`no-${i + 51}`, 0.1)], 'course-b')),
  ];
  const { adapter: adB, calls: callsB } = makeAdapter();
  const resB = await captionImages(pagesB, adB);
  console.log('CASE_B_UNDER_LIMIT:', JSON.stringify({
    candidateCount: resB.candidateCount, calls: callsB.length,
    nonQualifyingCalled: callsB.filter((c) => c.blockId.startsWith('no-')).length,
    allOk: resB.results.every((r) => r.status === 'ok'),
  }));

  const pagesC = [pg(4, [body('b0', 200), img('no-1', 0.1)], 'course-c'), pg(5, [body('b0', 200), img('no-2', 0.1)], 'course-c')];
  const snapC = JSON.stringify(pagesC);
  const { adapter: adC, calls: callsC } = makeAdapter();
  const resC = await captionImages(pagesC, adC);
  console.log('CASE_C_ZERO_CANDIDATES:', JSON.stringify({
    candidateCount: resC.candidateCount, calls: callsC.length, results: resC.results.length,
    pagesUnchanged: JSON.stringify(resC.pages) === snapC, inputUnmutated: JSON.stringify(pagesC) === snapC,
  }));

  const { adapter: adD10, calls: callsD10 } = makeAdapter();
  await captionImages(pagesA, adD10, { limit: 10 });
  const expTop10 = new Set(expectedA.slice(0, 10));
  const actTop10 = new Set(callsD10.map((c) => `${c.page}#${c.blockId}`));
  const { adapter: adD0, calls: callsD0 } = makeAdapter();
  const resD0 = await captionImages(pagesA, adD0, { limit: 0 });
  console.log('CASE_D_LIMIT_OVERRIDE:', JSON.stringify({
    limit10Calls: callsD10.length,
    limit10SetEqual: callsD10.length === 10 && [...actTop10].every((k) => expTop10.has(k)),
    limit0Calls: callsD0.length, limit0Results: resD0.results.length,
  }));

  const pagesE = [
    ...itemsA.map((x) => pg(x.page, [img(x.id, x.area)], 'doc-1')),
    ...itemsA.map((x) => pg(x.page, [img(x.id, x.area)], 'doc-2')),
  ];
  const { adapter: adE, calls: callsE } = makeAdapter();
  const resE = await captionImages(pagesE, adE);
  const doc1Set = new Set(callsE.filter((c) => c.docId === 'doc-1').map((c) => `${c.page}#${c.blockId}`));
  const doc2Set = new Set(callsE.filter((c) => c.docId === 'doc-2').map((c) => `${c.page}#${c.blockId}`));
  console.log('CASE_E_MULTI_DOCID:', JSON.stringify({
    candidateCount: resE.candidateCount, totalCalls: callsE.length,
    doc1Calls: doc1Set.size, doc2Calls: doc2Set.size,
    doc1MatchesTop120: doc1Set.size === 120 && expectedA.every((k) => doc1Set.has(k)),
    doc2MatchesTop120: doc2Set.size === 120 && expectedA.every((k) => doc2Set.has(k)),
  }));

  const pagesF: DocPage[] = [
    ...Array.from({ length: 119 }, (_, i) => pg(i + 20, [img(`hi-${i}`, 0.9)], 'doc-f')),
    pg(1, [img('tie-b', 0.8), img('tie-a', 0.8)], 'doc-f'),
    pg(1, [img('lo-1', 0.3)], 'doc-f'),
  ];
  const { adapter: adF, calls: callsF } = makeAdapter();
  await captionImages(pagesF, adF);
  console.log('CASE_F_TIE_BOUNDARY:', JSON.stringify({
    calls: callsF.length,
    tieACalled: callsF.some((c) => c.blockId === 'tie-a'),
    tieBCalled: callsF.some((c) => c.blockId === 'tie-b'),
    loCalled: callsF.some((c) => c.blockId === 'lo-1'),
  }));

  const pagesH1: DocPage[] = [
    pg(1, [img('dup', 0.3), img('dup', 0.3)], 'doc-h1'),
    ...Array.from({ length: 119 }, (_, i) => pg(i + 2, [img(`p${i + 2}`, 0.3)], 'doc-h1')),
  ];
  const { adapter: adH1, calls: callsH1 } = makeAdapter();
  const resH1 = await captionImages(pagesH1, adH1);
  const p1CapsH1 = resH1.pages[0]!.blocks.map((b) => b.caption !== undefined);
  console.log('CASE_H1_DUP_BLOCKID_120_121:', JSON.stringify({
    candidateCount: resH1.candidateCount, calls: callsH1.length, results: resH1.results.length,
    exceedsLimit: callsH1.length > VLM_CALL_LIMIT, page1CaptionedFlags: p1CapsH1,
  }));

  const pagesH2: DocPage[] = [pg(1, Array.from({ length: 150 }, () => img('same-id', 0.5)), 'doc-h2')];
  const { adapter: adH2, calls: callsH2 } = makeAdapter();
  const resH2 = await captionImages(pagesH2, adH2);
  const captionedH2 = resH2.pages[0]!.blocks.filter((b) => b.caption !== undefined).length;
  console.log('CASE_H2_150_SAME_ID_ON_ONE_PAGE:', JSON.stringify({
    candidateCount: resH2.candidateCount, calls: callsH2.length, results: resH2.results.length,
    captionedBlocks: captionedH2, exceedsLimit: callsH2.length > VLM_CALL_LIMIT,
  }));

  const ok =
    missingA.length === 0 && extraA.length === 0 && actualSetA.size === 120 && unexpectedCapA === 0 &&
    callsB.length === 50 && callsB.filter((c) => c.blockId.startsWith('no-')).length === 0 &&
    callsC.length === 0 && JSON.stringify(resC.pages) === snapC &&
    callsD10.length === 10 && callsD0.length === 0 &&
    callsE.length === 240 && doc1Set.size === 120 && doc2Set.size === 120 &&
    callsF.length === 120 && callsF.some((c) => c.blockId === 'tie-a') && !callsF.some((c) => c.blockId === 'tie-b') &&
    callsH1.length === 120 && resH1.results.length === 120 && p1CapsH1[0] === true && p1CapsH1[1] === false &&
    callsH2.length === 120 && captionedH2 === 120;
  console.log(`ALL_AC2_CHECKS_OK=${ok}`);
  process.exitCode = ok ? 0 : 1;
}
void run();
```

### A.3 `$env:TEMP\parse10-r4-ac3-samples.ts`

```ts
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { computePageTextStats, evaluateTrigger, parseImage, parsePptx, readSlideOrder, unzipPptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.ts';

const FIXTURES = 'H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx';
const manifest = JSON.parse(readFileSync(join(FIXTURES, 'manifest.json'), 'utf8'));
const PNG_MAGIC = '89504e470d0a1a0a';
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

const phys = manifest.samples.find((s: any) => s.slug === 'physiology');
const physBytes = new Uint8Array(readFileSync(join(FIXTURES, phys.file)));
const pkg = unzipPptx(physBytes);
const order = readSlideOrder(pkg);
const parsed = parsePptx(physBytes, { docId: 'physiology' });

const verifierImageOnlyPages: number[] = [];
for (const p of parsed.pages) {
  const stats = computePageTextStats(p);
  const hasImg = p.blocks.some((b) => b.kind === 'image');
  if (hasImg && stats.textOnPage === 0) verifierImageOnlyPages.push(p.page);
}

const physImages: any[] = [];
const physDigests = new Set<string>();
for (const pageNo of phys.imageOnlyPages) {
  const slide = order.slides[pageNo - 1]!;
  const docPage = parsed.pages[pageNo - 1]!;
  const imgBlock = docPage.blocks.find((b) => b.kind === 'image')!;
  const rule = evaluateTrigger(docPage, imgBlock);
  const xml = pkg.text(slide.path)!;
  const rId = /r:embed="([^"]+)"/.exec(xml)![1]!;
  const relsPath = posix.join(posix.dirname(slide.path), '_rels', `${posix.basename(slide.path)}.rels`);
  const relsXml = pkg.text(relsPath)!;
  const target = new RegExp(`Id="${rId}"[^>]*Target="([^"]+)"`).exec(relsXml)?.[1] ?? new RegExp(`Target="([^"]+)"[^>]*Id="${rId}"`).exec(relsXml)?.[1];
  const mediaPath = posix.normalize(posix.join(posix.dirname(slide.path), target!));
  const mBytes = pkg.bytes(mediaPath)!;
  const digest = sha(mBytes);
  const buf = Buffer.from(mBytes);
  const magic = buf.subarray(0, 8).toString('hex');
  const w = magic === PNG_MAGIC ? buf.readUInt32BE(16) : -1;
  const h = magic === PNG_MAGIC ? buf.readUInt32BE(20) : -1;
  physDigests.add(digest);
  physImages.push({ pageNo, mediaPath, bytes: mBytes.byteLength, pngMagicOk: magic === PNG_MAGIC, width: w, height: h, rule, sha256: digest });
}

const licenseText = readFileSync(join(FIXTURES, 'anatomy-supplement/license.md'), 'utf8');
const suppImages: any[] = [];
const allDigests = new Set<string>(physDigests);
let suppErrors = 0;
for (const s of manifest.captionSamples ?? []) {
  const fp = join(FIXTURES, s.file);
  const lp = join(FIXTURES, s.licenseFile);
  const buf = readFileSync(fp);
  const magic = buf.subarray(0, 8).toString('hex');
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const digest = sha(buf);
  const sz = statSync(fp).size;
  const dp = parseImage({ docId: s.slug, width: w, height: h, imageId: s.slug });
  const rule = evaluateTrigger(dp, dp.blocks[0]!);
  const inLicenseMd = licenseText.includes(digest) && licenseText.includes(s.pngUrl) && licenseText.includes(s.sourceUrl);
  const ok =
    existsSync(fp) && existsSync(lp) &&
    magic === PNG_MAGIC && w === s.width && h === s.height &&
    sz === s.bytes && sz <= 5 * 1024 * 1024 &&
    digest === s.sha256.toLowerCase() &&
    s.license === 'CC BY 4.0' && inLicenseMd && rule !== undefined;
  if (!ok) suppErrors += 1;
  allDigests.add(digest);
  suppImages.push({ slug: s.slug, file: s.file, bytes: sz, width: w, height: h, pngMagicOk: magic === PNG_MAGIC, shaMatch: digest === s.sha256.toLowerCase(), inLicenseMd, rule, ok });
}

console.log('PHYSIOLOGY_CHECK:', JSON.stringify({
  manifestImageOnlyPages: phys.imageOnlyPages, verifierImageOnlyPages,
  pagesMatch: JSON.stringify(phys.imageOnlyPages) === JSON.stringify(verifierImageOnlyPages),
  distinctPhysImages: physDigests.size, physImages,
}, null, 2));
console.log('SUPPLEMENT_CHECK:', JSON.stringify({
  count: suppImages.length, suppErrors,
  licenseHasServierAndCCBY4: licenseText.includes('Servier Medical Art') && licenseText.includes('CC BY 4.0'),
  suppImages,
}, null, 2));
console.log('MERGED_DEDUP:', JSON.stringify({
  physDistinct: physDigests.size, suppCount: suppImages.length,
  mergedDistinct: allDigests.size, meetsMin10: allDigests.size >= 10,
  noOverlapBetweenPhysAndSupp: allDigests.size === physDigests.size + suppImages.length,
}));
const allOk =
  JSON.stringify(phys.imageOnlyPages) === JSON.stringify(verifierImageOnlyPages) &&
  physDigests.size === 6 && suppErrors === 0 &&
  allDigests.size >= 10 && allDigests.size === physDigests.size + suppImages.length;
console.log(`ALL_AC3_SAMPLE_CHECKS_OK=${allOk}`);
process.exitCode = allOk ? 0 : 1;
```

### A.4 `$env:TEMP\parse10-r4-ac4.ts`

```ts
import { readFileSync } from 'node:fs';
import { DocBlockSchema, DocPageSchema } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.ts';
import { captionImages, parsePptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.ts';
import type { ImageCaptionAdapter } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.ts';

async function checkScenario(name: string, pages: ReturnType<typeof parsePptx>['pages'], adapter: ImageCaptionAdapter, timeoutMs?: number) {
  const inputSnap = JSON.stringify(pages);
  const res = await captionImages(pages, adapter, timeoutMs === undefined ? {} : { timeoutMs });
  const pageErrors: string[] = [];
  const blockErrors: string[] = [];
  let imageCount = 0, missingBbox = 0, withCaption = 0, withKeyTerms = 0, withLatex = 0, withTypeKey = 0, nonImageDiff = 0;

  res.pages.forEach((p, pi) => {
    const pp = DocPageSchema.safeParse(p);
    if (!pp.success) pageErrors.push(`p${p.page}: ${pp.error.message}`);
    const origPage = pages[pi]!;
    p.blocks.forEach((b, bi) => {
      const bp = DocBlockSchema.safeParse(b);
      if (!bp.success) blockErrors.push(`p${p.page}#${b.id}: ${bp.error.message}`);
      const ob = origPage.blocks[bi]!;
      if (b.kind === 'image') {
        imageCount += 1;
        if (b.bbox === undefined) missingBbox += 1;
        if ('caption' in b) withCaption += 1;
        if ('keyTerms' in b) withKeyTerms += 1;
        if ('latex' in b) withLatex += 1;
        if ('type' in (b as Record<string, unknown>)) withTypeKey += 1;
      } else if (JSON.stringify(b) !== JSON.stringify(ob)) {
        nonImageDiff += 1;
      }
    });
  });

  const statusCounts: Record<string, number> = {};
  for (const r of res.results) statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;

  console.log(`${name}:`, JSON.stringify({
    pages: res.pages.length, candidateCount: res.candidateCount, results: res.results.length,
    statusCounts, imageCount, missingBbox, withCaption, withKeyTerms, withLatex, withTypeKey,
    resultTypesPresent: res.results.filter((r) => typeof r.type === 'string').length,
    nonImageDiff, inputUnmutated: JSON.stringify(pages) === inputSnap, pageErrors, blockErrors,
  }));
  return { pageErrors, blockErrors, missingBbox, withTypeKey, nonImageDiff, inputUnmutated: JSON.stringify(pages) === inputSnap, withCaption, withKeyTerms, withLatex, statusCounts };
}

async function run() {
  const bytes = new Uint8Array(readFileSync('data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx'));
  const { pages } = parsePptx(bytes, { docId: 'physiology' });

  const s1 = await checkScenario('THROW_ERROR', pages, { caption: async () => { throw new Error('upstream 503'); } });
  const s2 = await checkScenario('TIMEOUT_50MS', pages, { caption: () => new Promise<never>(() => {}) }, 50);
  const s3 = await checkScenario('EMPTY_CAPTION', pages, { caption: async () => ({ caption: '   \n ', keyTerms: ['a', 'b'], type: 'anatomy', latex: 'x=1' }) });
  const s4 = await checkScenario('PARTIAL_FAIL_ODD_PAGES', pages, {
    caption: async (req) => {
      if (req.page % 2 === 1) throw new Error(`fail p${req.page}`);
      return { caption: `Heart diagram p${req.page}`, keyTerms: ['atrium', 'ventricle'], type: 'anatomy' };
    },
  });
  const s5 = await checkScenario('ALL_SUCCESS_CONTROL', pages, {
    caption: async (req) => ({
      caption: `Heart diagram p${req.page}`, keyTerms: ['aorta', 'ventricle'], type: 'anatomy',
      latex: req.page === 3 ? 'CO = HR \\times SV' : undefined,
    }),
  });

  const ok =
    [s1, s2, s3, s4, s5].every((s) =>
      s.pageErrors.length === 0 && s.blockErrors.length === 0 && s.missingBbox === 0 &&
      s.withTypeKey === 0 && s.nonImageDiff === 0 && s.inputUnmutated
    ) &&
    s1.withCaption === 0 && s1.withKeyTerms === 0 && s1.withLatex === 0 && s1.statusCounts['failed'] === 7 &&
    s2.withCaption === 0 && s2.withKeyTerms === 0 && s2.withLatex === 0 && s2.statusCounts['timeout'] === 7 &&
    s3.withCaption === 0 && s3.withKeyTerms === 0 && s3.withLatex === 0 && s3.statusCounts['failed'] === 7 &&
    s4.withCaption === 3 && s4.withKeyTerms === 3 && s4.statusCounts['failed'] === 4 && s4.statusCounts['ok'] === 3 &&
    s5.withCaption === 7 && s5.withKeyTerms === 7 && s5.withLatex === 1 && s5.statusCounts['ok'] === 7;
  console.log(`ALL_AC4_CHECKS_OK=${ok}`);
  process.exitCode = ok ? 0 : 1;
}
void run();
```
