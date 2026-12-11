# 验收报告 · PARSE-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-10 |
| feature_title | 图片块的 VLM 图注：按 §5.3 四条触发条件选择性调用，单课上限 120 次，产出 caption/keyTerms/type/latex |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-10 / T3** |
| 报告生成时间 | 2026-12-10 14:48 |
| 代码基线 | git worktree `H:/ExamGraph/.worktrees/parse-05-10`，分支 `workspace/PARSE-05-10`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15`；候选代码为**工作区未提交变更**（`packages/docparse/src/vlm.ts`、`packages/docparse/src/vision.ts`、`packages/docparse/src/__tests__/vlm-trigger.test.ts`、`packages/docparse/src/__tests__/vlm-caption.test.ts`、`packages/docparse/src/index.ts` 等，完整清单见 §四 步骤 0） |
| 验收方 | QA-P10-R3（独立验收子代理，未参与实现；本轮全部 AC 独立重新取证，未沿用 round 1 / round 2 结论） |
| 判定 | **BLOCKED** |

## 二、验收结果

**总判定：`BLOCKED`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | check 指定命令 `pnpm --filter @examgraph/docparse test -- vlm-trigger` 8 条通过且四条规则各有一正一反；验收方另写 30 行独立边界探针（阈值精确边界 / ①→④ 优先级 / 非 image / 无 bbox / 反向 bbox / note·title·table·chart·formula 统计口径）`MISMATCH_COUNT=0`、`ALL_MATCH=true`（§六 AC1） |
| AC2 | **PASS** | 200 张均满足触发条件且面积各异（排序可判）的候选图 → 实际调用 **120** 次，调用集合与验收方独立计算的前 120 **完全一致**（`setEqual: true`、`missing: []`、`extra: []`）；不足上限只取合格候选（50/50，0 个不合格被调用）；无候选 0 次调用且页面原样；并列恰在 120/121 边界按 `blockId` 升序；两门课合并调用时按 docId 各取 120（§六 AC2） |
| AC3 | **BLOCKED** | 「本课组」可清点但只有 **6 幅独立解剖图**（SHA-256 去重后仍为 6），「至少 10 幅独立解剖图」的全体组在仓库内不存在；仓库内无 `captionSamples`、无 AC3 统计脚本、生产 vision provider 未接线（`packages/agent/src` 仅 2 个桩文件）；环境虽存在 `DASHSCOPE_API_KEY`，但「使用外部凭证 + 外发课件图片」须用户显式授权，**本轮未发起任何真实 vision 调用**（§三、§六 AC3） |
| AC4 | **PASS** | 在真实生理学样本（13 页 / 7 个 image 块）上注入抛错、超时、空 caption、部分失败四类失败：image 块全部保留且带 bbox 可引用，`caption`/`keyTerms`/`latex` 三个可选字段**连键都不存在**，同页其他块逐块 JSON 完全一致，整页通过 `DocPageSchema`、逐块通过 `DocBlockSchema`（错误列表均为空），输入页未被改写（§六 AC4） |

> 总判定规则：任一 AC 为 FAIL → FAIL；因环境 / 依赖 / 外部服务不可用而无法执行 → BLOCKED（BLOCKED 不得当成 PASS）。AC3 属后者；`feature_list.json` PARSE-10 AC3 的 evidence 明确允许「样本或服务不足时记录阻塞」。

## 三、通过 / 失败原因

### AC3 BLOCKED（阻塞点与已尝试的排除手段）

- **期望**：按 `feature_list.json` PARSE-10 AC3 —— 「对 manifest 标注的全部纯图页去重，再补授权真实解剖图达 10 幅以上；通过真实 vision 调用分别统计本课和全体」，本课组与全体组均至少 80% 有非空 `caption` 和两个 `keyTerms`。
- **实际（阻塞点 1：样本集不足）**：`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx` 实测 13 页、7 个 image 块、6 个 `ppt/media` 文件、按内容 SHA-256 去重后**仍为 6 幅**；验收方独立判定的纯图页（有 image 块且 `textOnPage === 0`）为 `[3,5,7,8,10,12]`，与 manifest 标注**完全一致**，这 6 页引用的 media 去重后为 **6 幅独立图**（`image1.png` 被第 1 页与第 3 页共用）。仓库内**不存在**「至少 10 幅独立授权解剖图」的样本集：manifest 无 `captionSamples` 字段（`hasCaptionSamplesField: false`），`data/` 下**没有任何独立图片文件**（`.png/.jpg/.jpeg/.gif/.svg/.emf/.wmf/.tiff/.bmp/.webp` 命中 0 个）。验收方无权向仓库新增样本（派工单只允许写本报告）。
- **实际（阻塞点 2：无法发起真实 vision 调用）**：生产 vision provider 归 AGENT-02。验收方核实 `packages/agent/src` 只有 `index.ts`（232 字节）与 `index.test.ts`（252 字节）两个桩文件；全仓检索 `ImageCaptionAdapter` / `FormulaVisionAdapter` 只命中接口定义、类型导出与测试替身，**无任何 provider 实现**；`scripts/` 下 20 个脚本中无 `parse10` / `caption` / `vlm` 相关统计脚本。进程环境中 `DASHSCOPE_API_KEY` **存在**（只判断存在性，未读取值），其余 9 个常见 provider 变量均不存在；但把该凭证连同课件图片发往外部端点属「凭证使用 + 数据外发」，派工单明确「须有用户显式授权，否则不得发起」，因此本轮**未发起任何真实 vision 调用**（不是「跑失败」，是「不允许跑」）。
- **已尝试的排除手段**：① 读 `docs/handoff.md` §二（环境与命令）、§五（PARSE-05/PARSE-10 裁决表）、§十一（待裁决冲突）—— §十一 仍写着「生理学有 6 个已标注纯图页，PARSE-10 需要补授权独立图例至至少 10 幅」，裁决表未记录 AC3 的样本来源或 vision 密钥；② 独立清点仓库内全部 11 份 PPTX 的 media 与候选数（见 §六 AC3「仓库内全部 PPTX」），其中只有生理学是解剖图且只有它被 manifest 标注纯图页；③ 递归检索 `data/**` 的独立图片文件，命中 0；④ 列 `scripts/` 与 `packages/agent/src`，确认无 AC3 统计脚本、无 vision provider；⑤ 按派工单与 `qa_template.md` §3.2 判定可达性：属「依赖服务 / 密钥缺失 + 缺前置产物」，判 BLOCKED 而非 FAIL。
- **定位**：`feature_list.json` PARSE-10 AC3 的 `check`（要求补样本）+ `AGENT-02`（生产 vision provider 未接线）+ `data/fixtures/pptx/`（缺 ≥10 幅独立解剖图）。
- **影响范围**：PARSE-10 不能签 PASS；`PARSE-11`（解析回归测试集）与后续「图注质量」相关 feature 依赖真实图注结果。PARSE-05 不受本项阻塞影响。
- **严重级别**：P1（不阻断已有 AC，但阻断 PARSE-10 归档与提交）。
- **补充观察（本课组的可达上限，本轮无真实结果）**：生理学 7 个 image 块**全部**成为候选（`candidateCount: 7`，含第 7 页面积 0.141426 的纯图，命中规则 ③）；按「纯图页去重」口径分母为 6 幅独立图，理论上限 6/6 = 100%，但真实通过率取决于 provider 质量，**本轮无任何 caption/keyTerms 真实质量证据**。
- **升级提示**：AC3 在 round 1 / round 2 / round 3 连续三轮均为 BLOCKED（`qa_reports/INDEX.md` 记录 round 1 BLOCKED、round 2 报告判定 BLOCKED）。虽 `qa_template.md` §4.2 的升级条款字面只针对「连续 3 轮 FAIL」，但同一 AC 连续三轮无法执行已构成事实上的升级条件，建议负责人按 §五 方案 A 或 B 裁决，不要继续无实质变化地重开 round 4。

### AC1 / AC2 / AC4（PASS 要点）

- **AC1**：模块常量与 §5.3 阈值逐项相等（`80 / 0.25 / 0.15 / 6 / 3`，上限 `120`）。验收方 30 行探针覆盖：① 的 `textOnPage` 79/80 与面积 0.25/0.2500001 边界；② 的「有无 title」与面积 0.15/0.1500001 边界；③ 的平均 4 / 6 / 5.95 / 6.05 与「无正文块按平均 0 字」；④ 的页 3 / 页 4；①>②>③>④ 的四组优先级；非 image 块返回 `undefined`；无 bbox 面积 0；反向 bbox 取绝对值；`note` 不计入 `textOnPage`；`title` 计入 `textOnPage`；`table` 计入正文平均但不计入 `textOnPage`。全部与验收方按规格手工推出的期望一致（`MISMATCH_COUNT=0`）。
- **AC2**：`captionImages` 只对入选候选发起调用；200 候选（面积 0.26–0.95 各异、键值 3 组并列）→ 120 次调用、120 条结果、120 个块带 caption、0 个未入选块带 caption，集合与验收方用整数键独立排序的前 120 完全一致；`limit: 10` 生效且取前 10；50 合格 + 30 不合格 → 恰好 50 次且 0 个不合格被调用；无候选 → 0 次调用、`results: []`、输出页与输入页 JSON 完全相同；并列恰在 120/121 边界时按 `blockId` 升序取 `tie-a`、弃 `tie-b`；两门课各 200 候选合并调用 → 每门课各 120 次且各自等于独立计算的前 120。
- **AC4**：四类失败（抛错 / 60 ms 超时 / 空 caption / 奇数页失败 + 偶数页成功）下，7 个 image 块全部保留（`missingBbox: 0`、`nonEmptyText: 0`），`withCaption`/`withKeyTerms`/`withLatex` 在全失败场景均为 0，部分失败场景为 3（仅成功页），`withTypeKey: 0`（`type` 只进结果列表，不写 DocBlock），`pageSchemaErrors` / `blockSchemaErrors` / `structureProblems` 全为空，`inputNotMutated: true`。

### 与 round 2 相比观察到的行为变化（按当前候选基线实测）

1. **120 上限已改为按 docId 分组各自计**（round 2 §八 疑问 3 的建议已被采纳并记入 `docs/handoff.md` §五）：两门课各 200 候选合并调用时实际 240 次、每门课 120 次，且各自等于验收方独立计算的前 120（`perDocMatchesIndependentTop120: true`）。round 2 观察到的「各只分到 60 次」已消失。
2. **`examgraph.md` §5.3 的 ③ 措辞已同步**为「该页正文块平均 < 6 字（页面无正文块时按平均 0 字处理，同样触发）」，与实现一致（round 2 §八 疑问 1 的文档不同步部分已消除）。
3. **测试规模**：`vlm-trigger.test.ts` 仍为恰好 8 条正反用例；`vlm-caption.test.ts` 由 round 2 的 10 条增至 **11 条**（新增「多门课合并调用时按 docId 各自取前 120」）；docparse 单测总数 155 条、14 个文件（round 2 为 154 条）。
4. **规则 ③ 放宽后的副作用仍在**：「只有 title、面积很小、页号 > 3」与「正文块全为空白」两种页面的任意小图都会成为候选（验收方探针第 14、28、29 行已复现）。
5. **文档级「全篇无文本（纯图片课件）→ 强制走 VLM 图注」仍无实现**：`examgraph.md` §5.3「失败与降级」表该行未变，`docs/handoff.md` §十一 仍标注「是否仍需单独实现待确认」。

### 覆盖充分性判断（不只看文件名）

- 强项：AC1 的期望值由验收方按 §5.3 手工推出（30 行，含精确面积边界与四组优先级）；AC2 的期望集合由验收方用整数键独立排序算出（不复用 `selectCaptionCandidates` / `collectCaptionCandidates`），并额外覆盖「并列恰在 120/121 边界」「两门课合并」「limit 选项」；AC4 在**真实样本**上覆盖四类失败路径而非只靠合成页。
- 不足 1：AC3 完全未执行（BLOCKED），「caption 与 keyTerms 的真实质量」本轮仍无任何证据。
- 不足 2：AC1 的 8 条用例只覆盖「有正文块」的情形，「无正文块命中 ③」只在 `vlm-caption.test.ts` 有守卫，`vlm-trigger` 的 8 条正反用例**不覆盖**该分支（`docs/handoff.md` §五 记录为刻意选择）。
- 不足 3：AC2 的 120 上限在真实样本上未被触发（仓库内最大候选数为计网 67），真实上限行为只有合成数据证据。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node v22.20.0 / pnpm 11.1.3 / tsx 4.23.15。以下命令逐条可复制执行；探针脚本一律写在 `$env:TEMP`（`C:\Users\lx8nb\AppData\Local\Temp`），**不写入仓库**。探针脚本原文见本报告「附录 A」（由本轮实际执行的文件原样追加）。

```powershell
# 0) 确认基线与待验收工作区
cd H:/ExamGraph/.worktrees/parse-05-10
git rev-parse HEAD
git status --porcelain

# 1) AC1 —— check 指定命令（8 条正反用例）
pnpm --filter @examgraph/docparse test -- vlm-trigger

# 1b) AC1 —— 同一测试文件的逐条用例名（证明四条规则各有一正一反）
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-trigger --reporter=verbose

# 2) AC1 —— 验收方独立边界探针（30 行：阈值 / 优先级 / 非 image / 无 bbox / 统计口径）
pnpm exec tsx "$env:TEMP\parse10-r3-ac1.ts"

# 3) AC2 —— 验收方独立 200 候选 / 不足上限 / 无候选 / limit / 多文档 / 并列边界 / 重复 id
pnpm exec tsx "$env:TEMP\parse10-r3-ac2.ts"

# 3b) AC2 —— 补充探针：页内重复 blockId 时上限是否仍成立
pnpm exec tsx "$env:TEMP\parse10-r3-ac2b.ts"

# 4) AC3 —— 样本集普查（唯一可执行部分；真实 vision 调用本轮未执行，见 §三）
pnpm exec tsx "$env:TEMP\parse10-r3-ac3-census.ts"

# 5) AC4 —— 真实生理学样本失败注入（抛错 / 超时 / 空 caption / 部分失败 / 全成功对照）
pnpm exec tsx "$env:TEMP\parse10-r3-ac4.ts"

# 6) 批次附加检查（全量，输出重定向到临时文件后阅读）
$env:NO_COLOR='1'; pnpm verify > "$env:TEMP\parse10-r3-verify.log" 2>&1; "VERIFY_EXIT=$LASTEXITCODE"

# 7) 公开契约 / 密钥 / 边界抽查
git status --porcelain -- packages/schema/src apps packages/engine packages/agent packages/media
git diff --numstat -- packages/schema/src packages/docparse/src/index.ts
git diff --numstat --ignore-cr-at-eol -- packages/schema/schemas
pnpm schema:check
```

**复现稳定性**：AC1 / AC2 / AC4 每次必现（纯函数 + 确定性输入；AC4 的超时路径用 `timeoutMs: 60` 的确定性降级）。AC3 的样本集普查每次必现；真实 vision 调用本轮未执行，无法给出稳定性。

**最小复现数据**：`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（AC3 普查与 AC4）；AC1 / AC2 的合成部分为代码内构造的 `DocPage`，无外部数据依赖；AC3 普查另遍历 `data/fixtures/pptx/` 下全部 11 份 PPTX。

## 五、解决方案

**解除 AC3 阻塞（必须先做，否则 PARSE-10 不能归档）**

- **方案 A（推荐）**：补样本 + 接线真实 vision 后开 round 4
  - 改动内容：① 向 `data/fixtures/pptx/` 补一份**授权清晰**的解剖图样本集，使「独立解剖图」≥10 幅（按内容 SHA-256 去重），并在 `manifest.json` 登记（建议新增 `captionSamples` 字段，避免动既有 8 门守卫，round 2 已提出、本轮仍未落地）；② 由 AGENT-02 提供真实 vision provider（或由负责人**显式授权**本环境使用某个 provider 密钥做验收调用）；③ 补 `scripts/parse10-caption-quality.ts`，按「本课 / 全体」两组分别输出分母、实际调用数、非空 caption 数、`keyTerms.length ≥ 2` 数与通过率
  - 涉及文件：`data/fixtures/pptx/<新样本>/`、`data/fixtures/pptx/manifest.json`、`scripts/parse10-caption-quality.ts`（新增）、`packages/agent`（AGENT-02）
  - 回归风险：新增 manifest 字段需同步 `scripts/track01-manifest.test.ts`；真实 vision 调用有成本与速率限制，需按 §5.9 的 `p-limit(4)` 与退避；`captionImages` 目前**串行**调用，120 次 × 20 s 超时上限的最坏耗时需评估
  - 预计工作量：样本 2 小时 + 脚本 1.5 小时（不含 AGENT-02）
  - 验收复跑清单：AC3（全部）、AC2（在 >120 候选的真实样本上复核上限）、AC4（真实 provider 失败注入）
- **方案 B（需负责人裁决）**：把 AC3 拆成「AC3a 规范 / 脚本完备（机器可判）」+「AC3b 真实图注质量（需 provider 与样本）」，本轮只判 AC3a
  - 涉及文件：`feature_list.json`（PARSE-10 acceptance 拆分）
  - 回归风险：与 `qa_template.md` §3.5 的拆分口径一致，但需负责人确认；AC3 已连续三轮 BLOCKED，建议优先裁决本方案以免继续空转
  - 预计工作量：0.5 小时（改清单）+ round 4 复验

**建议（不影响本轮判定）**

- 改动文件：`packages/docparse/src/vlm.ts`（`captionImages` 的入选判定）
- 改动内容：当前用 `${docId}\u0000${page}\u0000${blockId}` 作为入选键，页内出现重复 `blockId` 时同一键会命中多个块，实测可发出 **121 次**调用（§六 AC2 探针 H）。改为按「候选序号」或 `${docId}\u0000${page}\u0000${blockIndex}` 记录入选集合，或在入选后对实际调用计数做硬上限截断
- 回归风险：仅影响 `captionImages` 内部；需复跑 AC2（200 候选 / 并列边界 / 多文档）与 AC4。`parsePptx` 已在 `shapes.ts` 的 `dedupeIds` 保证页内 id 唯一、`parsePdf` 用 `L<行号>`、`parseImage` 只产一个块，因此当前**解析器产物不会触发**该路径，属防御性加固
- 预计工作量：0.5 小时

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm --filter @examgraph/docparse test -- vlm-trigger
```

**真实输出**

```text
$ vitest run "vlm-trigger"

[1m[30m[46m RUN [49m[39m[22m [36mv5.1.2 [39m[90mH:/ExamGraph/.worktrees/parse-05-10/packages/docparse[39m

 [32m✓[39m src/__tests__/vlm-trigger.test.ts [2m([22m[2m8 tests[22m[2m)[22m[32m 4[2mms[22m[39m

[2m Test Files [22m [1m[32m1 passed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[32m8 passed[39m[22m[90m (8)[39m
[2m   Start at [22m 14:52:25
[2m   Duration [22m 411ms[2m (import 60%, transform 20%, worker 15%, tests 4%)[22m
```

**执行命令（逐条用例名）**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-trigger --reporter=verbose
```

**真实输出**

```text
$ vitest run "vlm-trigger" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ① 正：textOnPage < 80 且 imageArea > 0.25 时命中规则 1 1ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ① 反：imageArea 恰为 0.25（不大于）时不命中 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ② 正：标题所在页且 imageArea > 0.15 时命中规则 2 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ② 反：同面积但本页没有 title 块时不命中 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ③ 正：正文块平均 < 6 字时命中规则 3 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ③ 反：正文块平均恰为 6 字（不小于）时不命中 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ④ 正：前 3 页命中规则 4 0ms
 ✓ src/__tests__/vlm-trigger.test.ts > PARSE-10 AC1 —— VLM 触发条件 > ④ 反：第 4 页起不命中 0ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  14:52:27
   Duration  424ms (import 59%, transform 22%, worker 14%, tests 4%)
```

**执行命令（验收方独立边界探针）**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r3-ac1.ts"
```

**真实输出**

```text
常量: {"VLM_CALL_LIMIT":120,"VLM_TEXT_ON_PAGE_MAX":80,"VLM_IMAGE_AREA_RULE1":0.25,"VLM_IMAGE_AREA_RULE2":0.15,"VLM_SHORT_LABEL_AVG":6,"VLM_FIRST_PAGES":3}
行数: 30
OK   | ① 正 textOnPage=79 area=0.26(0.52x0.5) | textOnPage=79 | hasTitle=false | bodyBlocks=1 | bodyAvg=79 | area=0.26 | rule=1 | expected=1 | 
OK   | ① 反 textOnPage=80 area=0.26 | textOnPage=80 | hasTitle=false | bodyBlocks=1 | bodyAvg=80 | area=0.26 | rule=null | expected=null | 
OK   | ① 反 area 恰 0.25(0.5x0.5) | textOnPage=79 | hasTitle=false | bodyBlocks=1 | bodyAvg=79 | area=0.25 | rule=null | expected=null | 
OK   | ① 正 area 0.2500001(0.5000002x0.5) | textOnPage=79 | hasTitle=false | bodyBlocks=1 | bodyAvg=79 | area=0.2500001 | rule=1 | expected=1 | 
OK   | ② 正 有 title area=0.16(0.4x0.4) | textOnPage=102 | hasTitle=true | bodyBlocks=1 | bodyAvg=100 | area=0.16 | rule=2 | expected=2 | 
OK   | ② 反 无 title 同面积 | textOnPage=102 | hasTitle=false | bodyBlocks=1 | bodyAvg=102 | area=0.16 | rule=null | expected=null | 
OK   | ② 反 area 恰 0.15(0.3x0.5) | textOnPage=102 | hasTitle=true | bodyBlocks=1 | bodyAvg=100 | area=0.15 | rule=null | expected=null | 
OK   | ② 正 area 0.1500001(0.3000002x0.5) | textOnPage=102 | hasTitle=true | bodyBlocks=1 | bodyAvg=100 | area=0.1500001 | rule=2 | expected=2 | 
OK   | ③ 正 20 块 x4 字（textOnPage=80 排除 ①） | textOnPage=80 | hasTitle=false | bodyBlocks=20 | bodyAvg=4 | area=0.1 | rule=3 | expected=3 | 
OK   | ③ 反 20 块 x6 字（平均恰 6） | textOnPage=120 | hasTitle=false | bodyBlocks=20 | bodyAvg=6 | area=0.1 | rule=null | expected=null | 
OK   | ③ 正 平均 5.95（19x6 + 1x5） | textOnPage=119 | hasTitle=false | bodyBlocks=20 | bodyAvg=5.95 | area=0.1 | rule=3 | expected=3 | 
OK   | ③ 反 平均 6.05（19x6 + 1x7） | textOnPage=121 | hasTitle=false | bodyBlocks=20 | bodyAvg=6.05 | area=0.1 | rule=null | expected=null | 
OK   | ③ 正 无正文块（纯图页，area=0.14，页 7） | textOnPage=0 | hasTitle=false | bodyBlocks=0 | bodyAvg=0 | area=0.14 | rule=3 | expected=3 | [裁决：无正文块按平均 0 字]
OK   | ③ 正 正文块全为空白（trim 后为空） | textOnPage=3 | hasTitle=false | bodyBlocks=0 | bodyAvg=0 | area=0.14 | rule=3 | expected=3 | [口径观察：空白正文块被当作「无正文块」]
OK   | ③ 正 table 计入正文平均（1x90 字 + 30x1 字表） | textOnPage=90 | hasTitle=false | bodyBlocks=31 | bodyAvg=3.871 | area=0.1 | rule=3 | expected=3 | 
OK   | ① 正 table 不计入 textOnPage（1x50 字 + 30x1 字表，area=0.3） | textOnPage=50 | hasTitle=false | bodyBlocks=31 | bodyAvg=2.5806 | area=0.3 | rule=1 | expected=1 | 
OK   | ④ 正 页 3（正文充足、面积 0.05） | textOnPage=200 | hasTitle=false | bodyBlocks=1 | bodyAvg=200 | area=0.05 | rule=4 | expected=4 | 
OK   | ④ 反 页 4（同上） | textOnPage=200 | hasTitle=false | bodyBlocks=1 | bodyAvg=200 | area=0.05 | rule=null | expected=null | 
OK   | 优先级 ①>②③④（页 1、有 title、area=0.3） | textOnPage=1 | hasTitle=true | bodyBlocks=0 | bodyAvg=0 | area=0.3 | rule=1 | expected=1 | 
OK   | 优先级 ②>③（页 5、title、30x3 字、area=0.2） | textOnPage=92 | hasTitle=true | bodyBlocks=30 | bodyAvg=3 | area=0.2 | rule=2 | expected=2 | 
OK   | 优先级 ③>④（页 2、30x3 字、area=0.05） | textOnPage=90 | hasTitle=false | bodyBlocks=30 | bodyAvg=3 | area=0.05 | rule=3 | expected=3 | 
OK   | 优先级 ②>④（页 1、title、正文充足、area=0.2） | textOnPage=202 | hasTitle=true | bodyBlocks=1 | bodyAvg=200 | area=0.2 | rule=2 | expected=2 | 
OK   | 非 image 块不触发 | textOnPage=200 | hasTitle=false | bodyBlocks=1 | bodyAvg=200 | area=0.05 | rule=null | expected=null | 
OK   | 无 bbox（area=0）页 5 有 title 正文充足 | textOnPage=202 | hasTitle=true | bodyBlocks=1 | bodyAvg=200 | area=0 | rule=null | expected=null | 
OK   | 无 bbox（area=0）页 2 → ④ | textOnPage=200 | hasTitle=false | bodyBlocks=1 | bodyAvg=200 | area=0 | rule=4 | expected=4 | 
OK   | 反向 bbox 取绝对值（0.52x0.5=0.26） | textOnPage=79 | hasTitle=false | bodyBlocks=1 | bodyAvg=79 | area=0.26 | rule=1 | expected=1 | 
OK   | note 不计入 textOnPage（note 500 字 + area=0.3） | textOnPage=0 | hasTitle=false | bodyBlocks=0 | bodyAvg=0 | area=0.3 | rule=1 | expected=1 | 
OK   | title 计入 textOnPage（title 100 字 + area=0.3 → ②） | textOnPage=100 | hasTitle=true | bodyBlocks=0 | bodyAvg=0 | area=0.3 | rule=2 | expected=2 | 
OK   | chart 块不计入正文平均 | textOnPage=0 | hasTitle=false | bodyBlocks=0 | bodyAvg=0 | area=0.1 | rule=3 | expected=3 | [口径观察：handoff 裁决只计 text/table]
OK   | formula 块不计入正文平均 | textOnPage=0 | hasTitle=false | bodyBlocks=0 | bodyAvg=0 | area=0.1 | rule=3 | expected=3 | [口径观察：handoff 裁决只计 text/table]
MISMATCH_COUNT=0
ALL_MATCH=true
```

**判定**：**PASS**（check 指定命令 8 条通过且四条规则各有一正一反；验收方 30 行独立探针 `MISMATCH_COUNT=0`、`ALL_MATCH=true`，阈值、优先级、非 image 块、无 bbox、反向 bbox 与统计口径均与 §5.3 及 `docs/handoff.md` §五 的 2026-12-10 裁决一致）

### AC2

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r3-ac2.ts"
```

**真实输出**

```text

===== A · 200 候选（单课）→ 应只调用前 120 =====
{
  "candidateCount": 200,
  "calls": 120,
  "results": 120,
  "expectedCount": 120,
  "duplicateKeys": 3,
  "setEqual": true,
  "missing": [],
  "extra": [],
  "captionedBlocks": 120,
  "unexpectedCaption": 0,
  "allOk": true,
  "callsInPageOrder": true,
  "firstFiveCalledPages": [
    49,
    51,
    60,
    62,
    64
  ],
  "lastFiveCalledPages": [
    196,
    197,
    198,
    199,
    200
  ],
  "topKeyPages": [
    {
      "page": 191,
      "area": 0.93,
      "key": 1776300
    },
    {
      "page": 189,
      "area": 0.89,
      "key": 1682100
    },
    {
      "page": 174,
      "area": 0.9400000000000001,
      "key": 1635600
    }
  ],
  "bottomSelected": [
    {
      "page": 127,
      "area": 0.35,
      "key": 444500
    },
    {
      "page": 97,
      "area": 0.45,
      "key": 436500
    },
    {
      "page": 49,
      "area": 0.89,
      "key": 436100
    }
  ],
  "firstExcluded": [
    {
      "page": 142,
      "area": 0.3,
      "key": 426000
    },
    {
      "page": 58,
      "area": 0.72,
      "key": 417600
    },
    {
      "page": 82,
      "area": 0.5,
      "key": 410000
    }
  ]
}

===== B · 候选不足上限 =====
{
  "candidateCount": 50,
  "calls": 50,
  "results": 50,
  "calledAllQualifying": true,
  "calledNonQualifying": 0,
  "calledPages": [
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15,
    16,
    17,
    18,
    19,
    20,
    21,
    22,
    23,
    24,
    25,
    26,
    27,
    28,
    29,
    30,
    31,
    32,
    33,
    34,
    35,
    36,
    37,
    38,
    39,
    40,
    41,
    42,
    43,
    44,
    45,
    46,
    47,
    48,
    49,
    50
  ],
  "allOk": true
}

===== C · 无候选 =====
{
  "candidateCount": 0,
  "calls": 0,
  "results": [],
  "pagesUnchanged": true,
  "inputNotMutated": true
}

===== D · limit=10 =====
{
  "candidateCount": 200,
  "calls": 10,
  "setEqual": true,
  "called": [
    "157#img-p157",
    "170#img-p170",
    "172#img-p172",
    "174#img-p174",
    "185#img-p185",
    "187#img-p187",
    "189#img-p189",
    "191#img-p191",
    "198#img-p198",
    "200#img-p200"
  ],
  "expected": [
    "191#img-p191",
    "189#img-p189",
    "174#img-p174",
    "187#img-p187",
    "172#img-p172",
    "200#img-p200",
    "185#img-p185",
    "157#img-p157",
    "170#img-p170",
    "198#img-p198"
  ]
}

===== E · 两门课合并调用（每门课各自 120） =====
{
  "candidateCount": 400,
  "totalCalls": 240,
  "results": 240,
  "perDoc": {
    "doc-a": 120,
    "doc-b": 120
  },
  "perDocMatchesIndependentTop120": true
}

===== F · 并列恰在 120/121 边界（key=0.8 的两块） =====
{
  "candidateCount": 125,
  "duplicateKeys": 1,
  "calls": 120,
  "tieACalled": true,
  "tieBCalled": false,
  "smallCalled": 0,
  "setEqual": true
}

===== G · 页内两块 id 相同（观察：实际调用数是否超过 120） =====
{
  "candidateCount": 240,
  "calls": 120,
  "results": 120,
  "exceedsLimit": false
}
```

**执行命令（补充探针：页内重复 blockId）**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r3-ac2b.ts"
```

**真实输出**

```text
{
  "candidateCount": 121,
  "calls": 121,
  "results": 121,
  "limit": 120,
  "exceedsLimit": true,
  "calledPages": [
    "1#dup",
    "1#dup"
  ]
}
```

**判定**：**PASS**（200 张均满足触发条件且排序可判的候选图 → 实际调用集合与验收方独立计算的前 120 完全一致；不足上限时只取合格候选；无候选 0 次调用且页面原样；并列边界按 `blockId` 升序；两门课合并调用按 docId 各取 120。补充探针 H 显示「页内重复 blockId」时实际调用可达 121 次，超出上限 1 次——该输入无法由现有解析器产物产生，记为非阻塞观察，见 §五 建议与 §八 疑问 2）

### AC3

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r3-ac3-census.ts"
```

**真实输出**

```text
===== manifest 关键字段 =====
{
  "hasCaptionSamplesField": false,
  "formulaSamplesSlugs": [
    "discrete-math"
  ],
  "samplesWithImageOnlyPages": [
    {
      "slug": "physiology",
      "file": "physiology/phyl142l-heart-circulation.pptx",
      "imageOnlyPages": [
        3,
        5,
        7,
        8,
        10,
        12
      ]
    }
  ]
}

===== 生理学样本 =====
{
  "file": "data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx",
  "bytes": 910740,
  "pages": 13,
  "imageBlocks": 7,
  "mediaFiles": 6,
  "distinctMediaSha256": 6,
  "manifestImageOnlyPages": [
    3,
    5,
    7,
    8,
    10,
    12
  ],
  "imageOnlyPagesByVerifier": [
    3,
    5,
    7,
    8,
    10,
    12
  ],
  "imageOnlyPagesMatchManifest": true,
  "distinctImagesReferencedByImageOnlyPages": 6,
  "distinctImagesReferencedByAllImageBlocks": 6,
  "candidateCount": 7,
  "candidateRules": [
    {
      "page": 1,
      "blockId": "sp3",
      "area": 0.276423,
      "rule": 2
    },
    {
      "page": 3,
      "blockId": "sp2",
      "area": 0.363144,
      "rule": 1
    },
    {
      "page": 5,
      "blockId": "sp2",
      "area": 0.594777,
      "rule": 1
    },
    {
      "page": 7,
      "blockId": "sp2",
      "area": 0.141426,
      "rule": 3
    },
    {
      "page": 8,
      "blockId": "sp2",
      "area": 0.421862,
      "rule": 1
    },
    {
      "page": 10,
      "blockId": "sp2",
      "area": 0.398127,
      "rule": 1
    },
    {
      "page": 12,
      "blockId": "sp2",
      "area": 0.396406,
      "rule": 1
    }
  ],
  "pages_detail": [
    {
      "page": 1,
      "textOnPage": 207,
      "hasTitle": true,
      "bodyBlockCount": 3,
      "bodyAvgChars": 62,
      "imageBlocks": [
        {
          "id": "sp3",
          "area": 0.276423,
          "rule": 2,
          "media": "ppt/media/image1.png"
        }
      ],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "image",
        "note"
      ]
    },
    {
      "page": 2,
      "textOnPage": 490,
      "hasTitle": true,
      "bodyBlockCount": 9,
      "bodyAvgChars": 51.333,
      "imageBlocks": [],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "note"
      ]
    },
    {
      "page": 3,
      "textOnPage": 0,
      "hasTitle": false,
      "bodyBlockCount": 0,
      "bodyAvgChars": 0,
      "imageBlocks": [
        {
          "id": "sp2",
          "area": 0.363144,
          "rule": 1,
          "media": "ppt/media/image1.png"
        }
      ],
      "blockKinds": [
        "image",
        "note"
      ]
    },
    {
      "page": 4,
      "textOnPage": 345,
      "hasTitle": true,
      "bodyBlockCount": 7,
      "bodyAvgChars": 46.143,
      "imageBlocks": [],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "note"
      ]
    },
    {
      "page": 5,
      "textOnPage": 0,
      "hasTitle": false,
      "bodyBlockCount": 0,
      "bodyAvgChars": 0,
      "imageBlocks": [
        {
          "id": "sp2",
          "area": 0.594777,
          "rule": 1,
          "media": "ppt/media/image2.png"
        }
      ],
      "blockKinds": [
        "image",
        "note"
      ]
    },
    {
      "page": 6,
      "textOnPage": 407,
      "hasTitle": true,
      "bodyBlockCount": 7,
      "bodyAvgChars": 53.429,
      "imageBlocks": [],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "note"
      ]
    },
    {
      "page": 7,
      "textOnPage": 0,
      "hasTitle": false,
      "bodyBlockCount": 0,
      "bodyAvgChars": 0,
      "imageBlocks": [
        {
          "id": "sp2",
          "area": 0.141426,
          "rule": 3,
          "media": "ppt/media/image3.png"
        }
      ],
      "blockKinds": [
        "image",
        "note"
      ]
    },
    {
      "page": 8,
      "textOnPage": 0,
      "hasTitle": false,
      "bodyBlockCount": 0,
      "bodyAvgChars": 0,
      "imageBlocks": [
        {
          "id": "sp2",
          "area": 0.421862,
          "rule": 1,
          "media": "ppt/media/image4.png"
        }
      ],
      "blockKinds": [
        "image",
        "note"
      ]
    },
    {
      "page": 9,
      "textOnPage": 425,
      "hasTitle": true,
      "bodyBlockCount": 7,
      "bodyAvgChars": 57.571,
      "imageBlocks": [],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "note"
      ]
    },
    {
      "page": 10,
      "textOnPage": 0,
      "hasTitle": false,
      "bodyBlockCount": 0,
      "bodyAvgChars": 0,
      "imageBlocks": [
        {
          "id": "sp2",
          "area": 0.398127,
          "rule": 1,
          "media": "ppt/media/image5.png"
        }
      ],
      "blockKinds": [
        "image",
        "note"
      ]
    },
    {
      "page": 11,
      "textOnPage": 515,
      "hasTitle": true,
      "bodyBlockCount": 9,
      "bodyAvgChars": 54.111,
      "imageBlocks": [],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "note"
      ]
    },
    {
      "page": 12,
      "textOnPage": 0,
      "hasTitle": false,
      "bodyBlockCount": 0,
      "bodyAvgChars": 0,
      "imageBlocks": [
        {
          "id": "sp2",
          "area": 0.396406,
          "rule": 1,
          "media": "ppt/media/image6.png"
        }
      ],
      "blockKinds": [
        "image",
        "note"
      ]
    },
    {
      "page": 13,
      "textOnPage": 540,
      "hasTitle": true,
      "bodyBlockCount": 9,
      "bodyAvgChars": 56.556,
      "imageBlocks": [],
      "blockKinds": [
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "text",
        "note"
      ]
    }
  ]
}

===== 仓库内全部 PPTX =====
[
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\cjk-fonts.pptx",
    "pages": 1,
    "imageBlocks": 0,
    "mediaFiles": 0,
    "distinctMediaSha256": 0,
    "captionCandidates": 0
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\computer-networks\\01-overview.pptx",
    "pages": 144,
    "imageBlocks": 115,
    "mediaFiles": 14,
    "distinctMediaSha256": 14,
    "captionCandidates": 67
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\discrete-math\\10-groups-and-rings.pptx",
    "pages": 75,
    "imageBlocks": 45,
    "mediaFiles": 69,
    "distinctMediaSha256": 69,
    "captionCandidates": 28
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\empty-slide.pptx",
    "pages": 1,
    "imageBlocks": 0,
    "mediaFiles": 0,
    "distinctMediaSha256": 0,
    "captionCandidates": 0
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\microeconomics\\friberg-supply-and-demand.pptx",
    "pages": 12,
    "imageBlocks": 16,
    "mediaFiles": 16,
    "distinctMediaSha256": 16,
    "captionCandidates": 16
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\minimal.pptx",
    "pages": 1,
    "imageBlocks": 0,
    "mediaFiles": 0,
    "distinctMediaSha256": 0,
    "captionCandidates": 0
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\mixed-shapes.pptx",
    "pages": 2,
    "imageBlocks": 1,
    "mediaFiles": 1,
    "distinctMediaSha256": 1,
    "captionCandidates": 1
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\notes-heavy.pptx",
    "pages": 3,
    "imageBlocks": 0,
    "mediaFiles": 0,
    "distinctMediaSha256": 0,
    "captionCandidates": 0
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\out-of-order.pptx",
    "pages": 3,
    "imageBlocks": 0,
    "mediaFiles": 0,
    "distinctMediaSha256": 0,
    "captionCandidates": 0
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\physiology\\phyl142l-heart-circulation.pptx",
    "pages": 13,
    "imageBlocks": 7,
    "mediaFiles": 6,
    "distinctMediaSha256": 6,
    "captionCandidates": 7
  },
  {
    "file": "H:\\ExamGraph\\.worktrees\\parse-05-10\\data\\fixtures\\pptx\\probability\\lecture-1-4-classical-model.pptx",
    "pages": 39,
    "imageBlocks": 93,
    "mediaFiles": 100,
    "distinctMediaSha256": 100,
    "captionCandidates": 47
  }
]
```

**执行命令（样本与 provider 排除手段）**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
# 1) data/ 下是否有独立图片文件（命中 0 个）
#    由 Glob 工具执行：pattern = data/**/*.{png,jpg,jpeg,gif,svg,emf,wmf,tiff,bmp,webp} → No file found
# 2) 仓库内是否存在 ImageCaptionAdapter / FormulaVisionAdapter 的 provider 实现
#    由 Grep 工具执行：pattern = ImageCaptionAdapter|FormulaVisionAdapter → 仅命中接口定义、类型导出与测试替身
# 3) 环境变量存在性（只判断存在性，不读取值）
$names = @('DASHSCOPE_API_KEY','OPENAI_API_KEY','AZURE_OPENAI_API_KEY','ARK_API_KEY','ANTHROPIC_API_KEY','GOOGLE_API_KEY','SILICONFLOW_API_KEY','DEEPSEEK_API_KEY','ZHIPUAI_API_KEY','MOONSHOT_API_KEY'); foreach ($n in $names) { "$n=$([bool](Get-Item "env:$n" -ErrorAction SilentlyContinue))" }
```

**真实输出（环境变量存在性）**

```text
DASHSCOPE_API_KEY=True
OPENAI_API_KEY=False
AZURE_OPENAI_API_KEY=False
ARK_API_KEY=False
ANTHROPIC_API_KEY=False
GOOGLE_API_KEY=False
SILICONFLOW_API_KEY=False
DEEPSEEK_API_KEY=False
ZHIPUAI_API_KEY=False
MOONSHOT_API_KEY=False
--- .env / .env.local 是否存在 ---
.env=False
.env.local=False
```

**真实 vision 调用**：**未执行**（见 §三 阻塞点 2：使用外部凭证 + 外发课件图片须用户显式授权，本轮无授权）

**判定**：**BLOCKED**（本课组可清点但只有 6 幅独立图；「至少 10 幅独立解剖图」的全体组在仓库内不存在；真实 vision 调用未获授权无法执行。`feature_list.json` 的 evidence 明确允许「样本或服务不足时记录阻塞」）

### AC4

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r3-ac4.ts"
```

**真实输出**

```text
===== 基线 =====
{
  "pages": 13,
  "imageBlocks": 7,
  "pageSchemaErrors": [],
  "blockSchemaErrors": []
}

===== 场景 1 · vision 抛错 =====
{
  "candidateCount": 7,
  "results": [
    {
      "page": 1,
      "blockId": "sp3",
      "status": "failed",
      "message": "provider 503"
    },
    {
      "page": 3,
      "blockId": "sp2",
      "status": "failed",
      "message": "provider 503"
    },
    {
      "page": 5,
      "blockId": "sp2",
      "status": "failed",
      "message": "provider 503"
    },
    {
      "page": 7,
      "blockId": "sp2",
      "status": "failed",
      "message": "provider 503"
    },
    {
      "page": 8,
      "blockId": "sp2",
      "status": "failed",
      "message": "provider 503"
    },
    {
      "page": 10,
      "blockId": "sp2",
      "status": "failed",
      "message": "provider 503"
    },
    {
      "page": 12,
      "blockId": "sp2",
      "status": "failed",
      "message": "provider 503"
    }
  ],
  "imageFields": {
    "imageBlocks": 7,
    "withCaption": 0,
    "withKeyTerms": 0,
    "withLatex": 0,
    "missingBbox": 0,
    "nonEmptyText": 0,
    "withTypeKey": 0
  },
  "pageSchemaErrors": [],
  "blockSchemaErrors": [],
  "structureProblems": [],
  "inputNotMutated": true
}

===== 场景 2 · vision 超时 =====
{
  "statuses": [
    "timeout",
    "timeout",
    "timeout",
    "timeout",
    "timeout",
    "timeout",
    "timeout"
  ],
  "messages": [
    "vision 调用超过 60 ms 未返回",
    "vision 调用超过 60 ms 未返回",
    "vision 调用超过 60 ms 未返回",
    "vision 调用超过 60 ms 未返回",
    "vision 调用超过 60 ms 未返回",
    "vision 调用超过 60 ms 未返回",
    "vision 调用超过 60 ms 未返回"
  ],
  "imageFields": {
    "imageBlocks": 7,
    "withCaption": 0,
    "withKeyTerms": 0,
    "withLatex": 0,
    "missingBbox": 0,
    "nonEmptyText": 0,
    "withTypeKey": 0
  },
  "pageSchemaErrors": [],
  "blockSchemaErrors": [],
  "structureProblems": [],
  "inputNotMutated": true
}

===== 场景 3 · caption 为空 =====
{
  "statuses": [
    "failed",
    "failed",
    "failed",
    "failed",
    "failed",
    "failed",
    "failed"
  ],
  "messages": [
    "vision 返回的 caption 为空",
    "vision 返回的 caption 为空",
    "vision 返回的 caption 为空",
    "vision 返回的 caption 为空",
    "vision 返回的 caption 为空",
    "vision 返回的 caption 为空",
    "vision 返回的 caption 为空"
  ],
  "imageFields": {
    "imageBlocks": 7,
    "withCaption": 0,
    "withKeyTerms": 0,
    "withLatex": 0,
    "missingBbox": 0,
    "nonEmptyText": 0,
    "withTypeKey": 0
  },
  "pageSchemaErrors": [],
  "blockSchemaErrors": [],
  "structureProblems": []
}

===== 场景 4 · 部分失败 =====
{
  "results": [
    {
      "page": 1,
      "blockId": "sp3",
      "status": "failed"
    },
    {
      "page": 3,
      "blockId": "sp2",
      "status": "failed"
    },
    {
      "page": 5,
      "blockId": "sp2",
      "status": "failed"
    },
    {
      "page": 7,
      "blockId": "sp2",
      "status": "failed"
    },
    {
      "page": 8,
      "blockId": "sp2",
      "status": "ok"
    },
    {
      "page": 10,
      "blockId": "sp2",
      "status": "ok"
    },
    {
      "page": 12,
      "blockId": "sp2",
      "status": "ok"
    }
  ],
  "captionedPages": [
    8,
    10,
    12
  ],
  "imageFields": {
    "imageBlocks": 7,
    "withCaption": 3,
    "withKeyTerms": 3,
    "withLatex": 3,
    "missingBbox": 0,
    "nonEmptyText": 0,
    "withTypeKey": 0
  },
  "pageSchemaErrors": [],
  "blockSchemaErrors": [],
  "structureProblems": [],
  "inputNotMutated": true
}

===== 场景 5 · 全部成功（对照） =====
{
  "statuses": [
    "ok",
    "ok",
    "ok",
    "ok",
    "ok",
    "ok",
    "ok"
  ],
  "resultTypes": [
    "anatomy",
    "anatomy",
    "anatomy",
    "anatomy",
    "anatomy",
    "anatomy",
    "anatomy"
  ],
  "imageFields": {
    "imageBlocks": 7,
    "withCaption": 7,
    "withKeyTerms": 7,
    "withLatex": 7,
    "missingBbox": 0,
    "nonEmptyText": 0,
    "withTypeKey": 0
  },
  "pageSchemaErrors": [],
  "blockSchemaErrors": [],
  "structureProblems": []
}
```

**判定**：**PASS**（image 块仍在且可引用（`missingBbox: 0`）、`caption`/`keyTerms`/`latex` 三个可选字段省略（连键都不存在，`withCaption: 0`）、同页其他块完整（`structureProblems: []`）、整页与逐块均通过 schema（`pageSchemaErrors: []` / `blockSchemaErrors: []`）；部分失败只影响自身）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（`VERIFY_EXIT=0`） | 下方「`pnpm verify` 全量原文」；lint / typecheck（9 个 workspace 项目）/ 全量测试（schema 81、engine 1、docparse 155、db 44、media 1、web 1、eval 1、agent 1、api 15、根 54）/ 包边界 51 文件 0 违规 / strict 正反例全过 |
| 本 feature 的公开契约 | **PASS** | 下方「公开契约抽查」：`packages/schema/src`、`apps`、`packages/engine`、`packages/agent`、`packages/media` 无改动；`packages/docparse/src/index.ts` 仅新增（`43 0`，0 删除）；`packages/schema/schemas/*.json` 忽略 CR 后无差异；`pnpm schema:check` 32 个 schema 全部一致 |
| 无密钥入库 | **PASS** | 下方「候选文件凭据扫描」：候选改动 / 新增文件中无 `process.env`、`apiKey`、`API_KEY`、`Bearer`、`sk-…`、`secret`；唯一命中是 `packages/docparse/src/testing/omml-truth.ts` 的正则变量名 `OMATH_TOKEN`（非凭据）；仓库内无 `.env` / `.env.local` |
| ADR-3 包边界 | **PASS** | `pnpm check:boundaries` 合计 51 个文件、0 处违规；`vlm.ts` / `vision.ts` 无 `node:`、`require(`、`process.`（仅注释提到 `node:*`） |

### `pnpm verify` 全量原文（同基线，前台复跑）

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
$env:NO_COLOR='1'; pnpm verify > "$env:TEMP\parse10-r3-verify.log" 2>&1; "VERIFY_EXIT=$LASTEXITCODE"
```

**真实输出**（`VERIFY_EXIT=0`）

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/schema
packages/schema test:  ✓ src/__tests__/negative.test.ts (39 tests) 28ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (42 tests) 38ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  14:47:34
packages/schema test:    Duration  821ms (import 77%, transform 12%, tests 8%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/apps/web
packages/engine test:  ✓ src/index.test.ts (1 test) 4ms
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  14:47:36
packages/engine test:    Duration  1.63s (import 75%, worker 13%, transform 10%, tests 1%)
packages/engine test: Done
packages/media test$ vitest run
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 198ms
packages/docparse test:  ✓ src/__tests__/pdf.test.ts (11 tests) 12ms
packages/docparse test:  ✓ src/__tests__/pdf-title-inference.test.ts (2 tests) 4ms
packages/docparse test:  ✓ src/__tests__/mismatch.test.ts (7 tests) 5ms
packages/docparse test:  ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 5ms
packages/docparse test:  ✓ src/__tests__/image.test.ts (2 tests) 4ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 140ms
packages/docparse test:  ✓ src/__tests__/formula-latex-render.test.ts (3 tests) 53ms
packages/docparse test:  ✓ src/__tests__/pptx-formula.test.ts (16 tests) 162ms
packages/docparse test:  ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 114ms
packages/docparse test:  ✓ src/index.test.ts (1 test) 3ms
packages/docparse test:  ✓ src/__tests__/pptx-reading-order.test.ts (13 tests) 161ms
packages/docparse test:  ✓ src/__tests__/pptx-shapes.test.ts (24 tests) 205ms
packages/docparse test:  ✓ src/__tests__/vlm-caption.test.ts (11 tests) 42ms
packages/docparse test:  Test Files  14 passed (14)
packages/docparse test:       Tests  155 passed (155)
packages/docparse test:    Start at  14:47:36
packages/docparse test:    Duration  2.81s (import 67%, transform 18%, tests 9%, worker 6%)
packages/docparse test: Done
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 10ms
packages/media test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 2ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  14:47:39
packages/media test:    Duration  457ms (import 66%, transform 16%, worker 16%, tests 3%)
packages/media test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1498ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  14:47:35
packages/db test:    Duration  4.76s (import 66%, tests 28%, transform 3%, worker 2%)
packages/db test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 20ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  14:47:37
apps/web test:    Duration  5.32s (environment 79%, import 19%, transform 1%)
apps/web test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/agent
packages/eval test:  ✓ src/index.test.ts (1 test) 2ms
packages/agent test:  ✓ src/index.test.ts (1 test) 2ms
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  14:47:43
packages/eval test:    Duration  455ms (import 66%, transform 17%, worker 15%, tests 3%)
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  14:47:43
packages/agent test:    Duration  456ms (import 65%, worker 16%, transform 16%, tests 3%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/apps/api
apps/api test:  ✓ src/adapters/pdfjs.test.ts (2 tests) 4ms
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: source=linear-algebra/notes.pdf page=1 expected=[{"id":"L3","text":"第一章：行列式"}] actual=[{"id":"L3","text":"第一章：行列式"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in jurisprudence/philosophy-of-law.pdf
apps/api test: source=jurisprudence/philosophy-of-law.pdf page=1 expected=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}] actual=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in modern-history/outline-notes.pdf
apps/api test: source=modern-history/outline-notes.pdf page=1 expected=[{"id":"L1","text":"中国近代史纲要知识点"}] actual=[{"id":"L1","text":"中国近代史纲要知识点"}]
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: source=independent-generated-pdf/Linear Algebra page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Linear Algebra"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: source=independent-generated-pdf/Data Structures page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Data Structures"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: source=independent-generated-pdf/Modern History page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Modern History"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: source=independent-generated-pdf/Philosophy of Law page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Philosophy of Law"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: source=independent-generated-pdf/Microeconomics page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Microeconomics"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: source=independent-generated-pdf/short-body page=1 expectedTitleBlockIds=none actualTitleBlockIds=none hasTextLayer=true OCRcalls=0
apps/api test:  ✓ src/adapters/pdf-title.test.ts (9 tests) 282ms
apps/api test:  ✓ src/db.test.ts (2 tests) 4ms
apps/api test: {"level":30,"time":1796885267033,"pid":73328,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796885267036,"pid":73328,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.1779999999998836,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 607ms
apps/api test:    ✓ GET /health (1)
apps/api test:      ✓ 返回规格 §7.1 约定的 { status, version } 604ms
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  15 passed (15)
apps/api test:    Start at  14:47:45
apps/api test:    Duration  1.92s (import 65%, tests 26%, transform 6%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10

 ✓ scripts/check-boundaries.test.ts (11 tests) 132ms
stdout | scripts/track01-manifest.test.ts > PARSE-05 formulaSamples > discrete-math：登记的 m:oMath 清点与独立枚举器一致
[PARSE-05] discrete-math: m:oMath 出现 41 / 真值 41

 ✓ scripts/track01-manifest.test.ts (30 tests) 292ms
stdout | scripts/parse05-formula-recall.test.ts > PARSE-05 AC1 —— 真实 OMML 课件 > discrete-math：真值 > 0、解析块全部命中真值、召回率 ≥ 80%
[PARSE-05] discrete-math: 页 75 / m:oMath 出现 41（Fallback 0）/ 真值 41 / 解析 41 / 匹配 41 / 召回 100.0%

 ✓ scripts/parse05-formula-recall.test.ts (1 test) 968ms
   ✓ PARSE-05 AC1 —— 真实 OMML 课件 (1)
     ✓ discrete-math：真值 > 0、解析块全部命中真值、召回率 ≥ 80% 967ms
stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 2935ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 2934ms
stdout | scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1
[PARSE-07] samples=4 pages=208 locatedBlocks=1709

 ✓ scripts/parse07-real-samples.test.ts (1 test) 2974ms
   ✓ PARSE-07 AC1 —— 真实 PPTX 全样本 (1)
     ✓ 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 2973ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 3959ms
   ✓ AC3：JSON Schema 与 Zod 一致 (5)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 864ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 757ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 788ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 744ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 781ms

 Test Files  6 passed (6)
      Tests  54 passed (54)
   Start at  14:47:47
   Duration  4.55s (tests 85%, import 11%, transform 2%, worker 1%)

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
.tmp/strict-hCowpa/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-hCowpa/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-hCowpa/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-hCowpa/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

### 公开契约抽查

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
git status --porcelain -- packages/schema/src apps packages/engine packages/agent packages/media
"--- schema/src numstat ---"; git diff --numstat -- packages/schema/src
"--- docparse index.ts numstat ---"; git diff --numstat -- packages/docparse/src/index.ts
"--- schemas 忽略 CR 的 numstat（stderr 换行符警告已丢弃）---"; git diff --numstat --ignore-cr-at-eol -- packages/schema/schemas 2>$null
"--- vlm/vision 是否使用 node:* ---"; Select-String -Path packages/docparse/src/vlm.ts,packages/docparse/src/vision.ts -Pattern 'node:|require\(|process\.'
```

**真实输出**

```text
--- 1) 契约目录改动（应为空）---
--- 2) packages/schema/src numstat（应为空）---
--- 3) packages/docparse/src/index.ts numstat（应只有新增）---
warning: in the working copy of 'packages/docparse/src/index.ts', LF will be replaced by CRLF the next time Git touches it
43	0	packages/docparse/src/index.ts
--- 4) packages/schema/schemas 忽略 CR 的 numstat（stderr 换行符警告已丢弃；应为空）---
--- 5) vlm.ts / vision.ts 是否使用 node:* / require / process ---

packages\docparse\src\vision.ts:4: * 只用 Web 标准（setTimeout + AbortController），docparse 不得依赖 node:*（ADR-3）。
```

### JSON Schema 一致性

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm schema:check
```

**真实输出**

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
```

### 候选文件凭据扫描

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
Select-String -Path packages/docparse/src/vlm.ts,packages/docparse/src/vision.ts,packages/docparse/src/index.ts,packages/docparse/src/pptx/formula.ts,packages/docparse/src/testing/omml-truth.ts,packages/docparse/src/__tests__/vlm-trigger.test.ts,packages/docparse/src/__tests__/vlm-caption.test.ts,scripts/parse05-formula-recall.ts,scripts/parse05-formula-recall.test.ts,data/fixtures/pptx/manifest.json,package.json,packages/docparse/package.json -Pattern 'process\.env|apiKey|api_key|API_KEY|Bearer|sk-[A-Za-z0-9]{8,}|secret|token'
```

**真实输出**

```text

packages\docparse\src\testing\omml-truth.ts:32:const OMATH_TOKEN = /<m:oMath(?:\s[^>]*?)?(\/?)>|<\/m:oMath>/g;
packages\docparse\src\testing\omml-truth.ts:79:  OMATH_TOKEN.lastIndex = 0;
packages\docparse\src\testing\omml-truth.ts:80:  let token: RegExpExecArray | null;
packages\docparse\src\testing\omml-truth.ts:81:  while ((token = OMATH_TOKEN.exec(xml)) !== null) {
packages\docparse\src\testing\omml-truth.ts:82:    if (token[0].startsWith('</')) {
packages\docparse\src\testing\omml-truth.ts:86:      const text = linearText(xml.slice(open.start, token.index));
packages\docparse\src\testing\omml-truth.ts:92:    const inFallback = inRanges(ranges, token.index);
packages\docparse\src\testing\omml-truth.ts:95:    if (token[1] !== '/') stack.push({ start: token.index, inFallback })
;
```

## 八、规格疑问

- **疑问 1（AC3 的样本集来源与真实 vision 授权口径仍未定义；本 AC 已连续三轮 BLOCKED，建议升级）**
  - 冲突点：`feature_list.json` PARSE-10 AC3 要求「再补授权真实解剖图达 10 幅以上」并「通过真实 vision 调用」，但仓库内仍只有 6 幅独立解剖图、无补充样本、无 `captionSamples`、无统计脚本，生产 provider 归 AGENT-02（`packages/agent` 仍是桩）。round 1 / round 2 / round 3 均因此 BLOCKED。
  - 建议：负责人指定样本来源与授权、明确验收时允许使用的 vision provider / 密钥，或批准把 AC3 拆成机器可判 + 需 provider 两段（§五 方案 B）。
  - 需裁决方：项目负责人。

- **疑问 2（「单课最多 120 次」在页内重复 blockId 时可被突破，实测 121 次）**
  - 观察：`captionImages` 以 `${docId}\u0000${page}\u0000${blockId}` 作为入选键，页内两块 id 相同时同一键命中两个块；构造 119 个高键候选 + 页 1 上两块同 id 同面积的图（键恰在 120/121 边界）时，实际调用 **121 次**（§六 AC2 探针 H）。当前解析器产物不会产生页内重复 id（`shapes.ts` 的 `dedupeIds`、`parsePdf` 的 `L<行号>`、`parseImage` 的单块），因此不影响本轮 AC2 判定。
  - 建议：确认是否接受该边界；若不接受，按 §五 建议改为按候选序号 / 块序号记录入选集合。
  - 需裁决方：项目负责人。

- **疑问 3（规则 ③ 的「正文块」口径仍有三处未定义：空白正文块、chart 块、formula 块）**
  - 观察：① 正文块存在但 trim 后全为空时，实现按「无正文块」处理（平均 0 字）并命中 ③；② `kind=chart` 与 `kind=formula` 的 `role=body` 块**不计入**正文平均，`docs/handoff.md` §五 的裁决写的是「`role=body` 的 text/table 块」，与实现一致但与 §5.3「该页正文块平均 < 6 字」的宽口径不同。验收方探针第 14、28、29 行已复现。
  - 建议：负责人确认这三处是否即为期望口径；若「空白正文块」不应等同于「无正文块」，需在 `computePageTextStats` 收紧并补正反用例。
  - 需裁决方：项目负责人。

- **疑问 4（§5.3「全篇无文本（纯图片课件）→ 强制走 VLM 图注」的文档级路径仍无实现）**
  - 冲突点：`examgraph.md` §5.3「失败与降级」表仍写该行；`docs/handoff.md` §十一 自己也标注「放宽 ③ 后纯图页基本都会命中，是否仍需单独实现待确认」。当前实现只有块级触发条件，没有文档级强制路径。
  - 建议：负责人明确文档级强制图注由哪个 feature 承担，或确认可由放宽后的 ③ 覆盖。
  - 需裁决方：项目负责人。

- **疑问 5（口径裁决由开发方写入 `docs/handoff.md`，验收方无法独立核验）**
  - 观察：「上限按 docId 分组各自计 120」「规则 ③ 无正文块按平均 0 字」「`type` 只进结果列表」三条均记录在 `docs/handoff.md` §五（**本批未提交改动，由开发方写入**），标注为「2026-12-10 负责人裁决」。验收方按派工单「以当前候选基线的实际行为与项目文档记录的裁决为准」判定，但无法独立核验负责人是否确实作出这些裁决（与 round 1 / round 2 的同类保留一致）。
  - 建议：负责人以可核验的方式确认这些裁决（例如在 `qa_reports/INDEX.md` 或独立裁决记录中留痕）。
  - 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

PARSE-10 round 3 **BLOCKED**：AC1（check 命令 8 条通过 + 验收方 30 行独立边界探针 `MISMATCH_COUNT=0`）、AC2（200 候选 → 实际调用集合与独立计算的前 120 完全一致；不足上限 / 无候选 / 并列边界 / 两门课合并均符合）、AC4（真实生理学样本上抛错、超时、空 caption、部分失败四类注入后整页与逐块均通过 schema、image 块保留且 caption 等字段省略）全部 PASS。
AC3 仍无法执行：仓库内只有 6 幅独立解剖图（达不到 10 幅）、无 `captionSamples` 与统计脚本、生产 vision provider 未接线，且外发课件图片与外部凭证需用户显式授权，本轮未发起任何真实 vision 调用；该 AC 已连续三轮 BLOCKED，建议负责人升级裁决。
相对 round 2 的变化：120 上限已改为按 docId 分组各自计（两门课合并调用实测各 120 次），`examgraph.md` §5.3 的 ③ 措辞已同步，`vlm-caption.test.ts` 增至 11 条、docparse 单测 155 条。
新增非阻塞观察：页内重复 `blockId` 时实际调用可达 121 次（超上限 1 次，解析器产物不会触发）；规则 ③ 对空白正文块 / chart / formula 块的口径仍待确认。
同基线 `pnpm verify` 退出码 0（lint / typecheck / 全量测试 / 包边界 51 文件 0 违规 / strict 正反例全过），`pnpm schema:check` 32 个 schema 一致，公开契约、ADR-3 与密钥检查均通过，原文见 §七。

## 附录 A · 探针脚本原文

> 以下 5 个脚本即本轮实际执行的文件（原样取自 `%TEMP%`），未写入仓库；复现时把它们放回 `$env:TEMP` 后按 §四 的命令执行。

### A-1 · `%TEMP%\parse10-r3-ac1.ts`（AC1 独立边界探针）

```ts
/**
 * PARSE-10 round 3 · AC1 独立边界探针（验收方自写，不写入仓库）
 *
 * 期望值逐条按 examgraph.md §5.3 的四条触发条件手工推出：
 *   ① textOnPage < 80 且 imageArea > 0.25
 *   ② 该页存在 title 块且 imageArea > 0.15
 *   ③ 该页正文块平均 < 6 字（无正文块按平均 0 字，docs/handoff.md §五 2026-12-10 裁决）
 *   ④ page <= 3
 *   命中按 ①→④ 固定优先级返回规则号；都不满足返回 undefined
 */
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
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

type BBox = { x0: number; y0: number; x1: number; y1: number };
type Block = {
  id: string;
  kind: 'text' | 'table' | 'image' | 'formula' | 'chart' | 'note';
  text: string;
  bbox?: BBox;
  order: number;
  role?: 'title' | 'body' | 'note';
};
type Page = {
  docId: string;
  page: number;
  kind: 'pptx';
  width: number;
  height: number;
  hasTextLayer: boolean;
  blocks: Block[];
};

const text = (id: string, t: string, role: 'title' | 'body' = 'body'): Block => ({
  id,
  kind: 'text',
  text: t,
  bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 },
  order: 0,
  role,
});
const table = (id: string, t: string): Block => ({
  id,
  kind: 'table',
  text: t,
  bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 },
  order: 0,
  role: 'body',
});
const chart = (id: string, t: string): Block => ({
  id,
  kind: 'chart',
  text: t,
  bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 },
  order: 0,
  role: 'body',
});
const formula = (id: string, t: string): Block => ({
  id,
  kind: 'formula',
  text: t,
  bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 },
  order: 0,
  role: 'body',
});
const note = (id: string, t: string): Block => ({ id, kind: 'note', text: t, order: -1, role: 'note' });
const img = (id: string, x1: number, y1: number): Block => ({
  id,
  kind: 'image',
  text: '',
  bbox: { x0: 0, y0: 0, x1, y1 },
  order: 1,
});
const imgRev = (id: string, x1: number, y1: number): Block => ({
  id,
  kind: 'image',
  text: '',
  bbox: { x0: x1, y0: y1, x1: 0, y1: 0 },
  order: 1,
});
const imgNoBbox = (id: string): Block => ({ id, kind: 'image', text: '', order: 1 });
const page = (no: number, blocks: Block[]): Page => ({
  docId: 'probe',
  page: no,
  kind: 'pptx',
  width: 960,
  height: 540,
  hasTextLayer: true,
  blocks,
});
const body = (chars: number, id = 'b'): Block => text(id, '字'.repeat(chars), 'body');

interface Row {
  name: string;
  textOnPage: number;
  hasTitle: boolean;
  bodyBlockCount: number;
  bodyAvgChars: number;
  area: number;
  rule: number | null;
  expected: number | null;
  match: boolean;
  flag?: string;
}

const rows: Row[] = [];
function probe(name: string, p: Page, blockId: string, expected: number | null, flag?: string): void {
  const b = p.blocks.find((x) => x.id === blockId);
  if (b === undefined) throw new Error(`块 ${blockId} 不存在`);
  const stats = computePageTextStats(p as never);
  const rule = evaluateTrigger(p as never, b as never) ?? null;
  rows.push({
    name,
    textOnPage: stats.textOnPage,
    hasTitle: stats.hasTitle,
    bodyBlockCount: stats.bodyBlockCount,
    bodyAvgChars: Number(stats.bodyAvgChars.toFixed(4)),
    area: Number(imageAreaOf(b as never).toFixed(10)),
    rule,
    expected,
    match: rule === expected,
    ...(flag === undefined ? {} : { flag }),
  });
}

// ---------- 规则 ① ----------
probe('① 正 textOnPage=79 area=0.26(0.52x0.5)', page(5, [body(79, 't'), img('i', 0.52, 0.5)]), 'i', 1);
probe('① 反 textOnPage=80 area=0.26', page(5, [body(80, 't'), img('i', 0.52, 0.5)]), 'i', null);
probe('① 反 area 恰 0.25(0.5x0.5)', page(5, [body(79, 't'), img('i', 0.5, 0.5)]), 'i', null);
probe('① 正 area 0.2500001(0.5000002x0.5)', page(5, [body(79, 't'), img('i', 0.5000002, 0.5)]), 'i', 1);

// ---------- 规则 ② ----------
probe('② 正 有 title area=0.16(0.4x0.4)', page(5, [text('ti', '标题', 'title'), body(100, 't'), img('i', 0.4, 0.4)]), 'i', 2);
probe('② 反 无 title 同面积', page(5, [body(102, 't'), img('i', 0.4, 0.4)]), 'i', null);
probe('② 反 area 恰 0.15(0.3x0.5)', page(5, [text('ti', '标题', 'title'), body(100, 't'), img('i', 0.3, 0.5)]), 'i', null);
probe('② 正 area 0.1500001(0.3000002x0.5)', page(5, [text('ti', '标题', 'title'), body(100, 't'), img('i', 0.3000002, 0.5)]), 'i', 2);

// ---------- 规则 ③ ----------
probe(
  '③ 正 20 块 x4 字（textOnPage=80 排除 ①）',
  page(5, [...Array.from({ length: 20 }, (_, i) => body(4, `b${i}`)), img('i', 0.4, 0.25)]),
  'i',
  3,
);
probe(
  '③ 反 20 块 x6 字（平均恰 6）',
  page(5, [...Array.from({ length: 20 }, (_, i) => body(6, `b${i}`)), img('i', 0.4, 0.25)]),
  'i',
  null,
);
probe(
  '③ 正 平均 5.95（19x6 + 1x5）',
  page(5, [...Array.from({ length: 19 }, (_, i) => body(6, `b${i}`)), body(5, 'b19'), img('i', 0.4, 0.25)]),
  'i',
  3,
);
probe(
  '③ 反 平均 6.05（19x6 + 1x7）',
  page(5, [...Array.from({ length: 19 }, (_, i) => body(6, `b${i}`)), body(7, 'b19'), img('i', 0.4, 0.25)]),
  'i',
  null,
);
probe('③ 正 无正文块（纯图页，area=0.14，页 7）', page(7, [img('i', 0.4, 0.35)]), 'i', 3, '裁决：无正文块按平均 0 字');
probe(
  '③ 正 正文块全为空白（trim 后为空）',
  page(7, [text('b1', '   ', 'body'), text('b2', '', 'body'), img('i', 0.4, 0.35)]),
  'i',
  3,
  '口径观察：空白正文块被当作「无正文块」',
);
probe(
  '③ 正 table 计入正文平均（1x90 字 + 30x1 字表）',
  page(5, [body(90, 't'), ...Array.from({ length: 30 }, (_, i) => table(`tb${i}`, '甲')), img('i', 0.4, 0.25)]),
  'i',
  3,
);
probe(
  '① 正 table 不计入 textOnPage（1x50 字 + 30x1 字表，area=0.3）',
  page(5, [body(50, 't'), ...Array.from({ length: 30 }, (_, i) => table(`tb${i}`, '甲')), img('i', 1, 0.3)]),
  'i',
  1,
);

// ---------- 规则 ④ ----------
probe('④ 正 页 3（正文充足、面积 0.05）', page(3, [body(200, 't'), img('i', 0.25, 0.2)]), 'i', 4);
probe('④ 反 页 4（同上）', page(4, [body(200, 't'), img('i', 0.25, 0.2)]), 'i', null);

// ---------- 优先级 ----------
probe('优先级 ①>②③④（页 1、有 title、area=0.3）', page(1, [text('ti', 'T', 'title'), img('i', 1, 0.3)]), 'i', 1);
probe(
  '优先级 ②>③（页 5、title、30x3 字、area=0.2）',
  page(5, [text('ti', '标题', 'title'), ...Array.from({ length: 30 }, (_, i) => body(3, `b${i}`)), img('i', 0.5, 0.4)]),
  'i',
  2,
);
probe(
  '优先级 ③>④（页 2、30x3 字、area=0.05）',
  page(2, [...Array.from({ length: 30 }, (_, i) => body(3, `b${i}`)), img('i', 0.25, 0.2)]),
  'i',
  3,
);
probe('优先级 ②>④（页 1、title、正文充足、area=0.2）', page(1, [text('ti', '标题', 'title'), body(200, 't'), img('i', 0.5, 0.4)]), 'i', 2);

// ---------- 统计口径 ----------
probe('非 image 块不触发', page(5, [body(200, 't'), img('i', 0.25, 0.2)]), 't', null);
probe('无 bbox（area=0）页 5 有 title 正文充足', page(5, [text('ti', '标题', 'title'), body(200, 't'), imgNoBbox('i')]), 'i', null);
probe('无 bbox（area=0）页 2 → ④', page(2, [body(200, 't'), imgNoBbox('i')]), 'i', 4);
probe('反向 bbox 取绝对值（0.52x0.5=0.26）', page(5, [body(79, 't'), imgRev('i', 0.52, 0.5)]), 'i', 1);
probe('note 不计入 textOnPage（note 500 字 + area=0.3）', page(5, [note('n', '字'.repeat(500)), img('i', 1, 0.3)]), 'i', 1);
probe('title 计入 textOnPage（title 100 字 + area=0.3 → ②）', page(5, [text('ti', '字'.repeat(100), 'title'), img('i', 1, 0.3)]), 'i', 2);
probe('chart 块不计入正文平均', page(5, [chart('c', '类别A 系列B'), img('i', 0.4, 0.25)]), 'i', 3, '口径观察：handoff 裁决只计 text/table');
probe('formula 块不计入正文平均', page(5, [formula('f', 'E=mc2'), img('i', 0.4, 0.25)]), 'i', 3, '口径观察：handoff 裁决只计 text/table');

// ---------- 输出 ----------
console.log('常量: ' + JSON.stringify({
  VLM_CALL_LIMIT,
  VLM_TEXT_ON_PAGE_MAX,
  VLM_IMAGE_AREA_RULE1,
  VLM_IMAGE_AREA_RULE2,
  VLM_SHORT_LABEL_AVG,
  VLM_FIRST_PAGES,
}));
console.log('行数: ' + rows.length);
for (const r of rows) {
  console.log(
    [
      r.match ? 'OK  ' : 'MISS',
      r.name,
      `textOnPage=${r.textOnPage}`,
      `hasTitle=${r.hasTitle}`,
      `bodyBlocks=${r.bodyBlockCount}`,
      `bodyAvg=${r.bodyAvgChars}`,
      `area=${r.area}`,
      `rule=${r.rule}`,
      `expected=${r.expected}`,
      r.flag === undefined ? '' : `[${r.flag}]`,
    ].join(' | '),
  );
}
const mismatches = rows.filter((r) => !r.match);
console.log('MISMATCH_COUNT=' + mismatches.length);
console.log('ALL_MATCH=' + (mismatches.length === 0));
```

### A-2 · `%TEMP%\parse10-r3-ac2.ts`（AC2 独立 200 候选 / 不足上限 / 无候选 / limit / 多文档 / 并列边界 / 重复 id）

```ts
/**
 * PARSE-10 round 3 · AC2 独立探针（验收方自写，不写入仓库）
 *
 * 期望集合由验收方用整数键 key = round(page × area × 10000) 独立排序算出，
 * 不调用被测的 selectCaptionCandidates / collectCaptionCandidates。
 * 排序口径：examgraph.md §5.3「页序 × 面积」降序；并列按 blockId 升序
 * （docs/handoff.md §五 2026-12-10 裁决：上限按 docId 分组各自计 120）。
 */
import {
  VLM_CALL_LIMIT,
  captionImages,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';
import type {
  ImageCaptionAdapter,
  ImageCaptionRequest,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

type BBox = { x0: number; y0: number; x1: number; y1: number };
type Block = {
  id: string;
  kind: 'text' | 'table' | 'image';
  text: string;
  bbox?: BBox;
  order: number;
  role?: 'title' | 'body';
};
type Page = {
  docId: string;
  page: number;
  kind: 'pptx';
  width: number;
  height: number;
  hasTextLayer: boolean;
  blocks: Block[];
};

const text = (id: string, t: string, role: 'title' | 'body' = 'body'): Block => ({
  id,
  kind: 'text',
  text: t,
  bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 },
  order: 0,
  role,
});
const img = (id: string, area: number, order = 1): Block => ({
  id,
  kind: 'image',
  text: '',
  bbox: { x0: 0, y0: 0, x1: 1, y1: area },
  order,
});
const page = (docId: string, no: number, blocks: Block[]): Page => ({
  docId,
  page: no,
  kind: 'pptx',
  width: 960,
  height: 540,
  hasTextLayer: true,
  blocks,
});

function recorder(): { adapter: ImageCaptionAdapter; calls: ImageCaptionRequest[] } {
  const calls: ImageCaptionRequest[] = [];
  return {
    calls,
    adapter: {
      caption: async (request) => {
        calls.push(request);
        return { caption: `图注-${request.blockId}`, keyTerms: ['术语一', '术语二'], type: 'diagram' };
      },
    },
  };
}

interface Cand {
  docId: string;
  page: number;
  blockId: string;
  area: number;
}

/** 验收方独立排序：整数键降序，并列 blockId 升序 */
function expectedTop(cands: Cand[], limit: number): { top: Cand[]; duplicateKeys: number } {
  const withKey = cands.map((c) => ({ c, key: Math.round(c.page * c.area * 10000) }));
  const seen = new Map<number, number>();
  for (const w of withKey) seen.set(w.key, (seen.get(w.key) ?? 0) + 1);
  const duplicateKeys = [...seen.values()].filter((n) => n > 1).length;
  const sorted = [...withKey].sort(
    (a, b) => b.key - a.key || (a.c.blockId < b.c.blockId ? -1 : a.c.blockId > b.c.blockId ? 1 : 0),
  );
  return { top: sorted.slice(0, limit).map((w) => w.c), duplicateKeys };
}

function keyOf(c: { page: number; blockId: string; docId: string }): string {
  return `${c.docId}#${c.page}#${c.blockId}`;
}

function report(name: string, payload: Record<string, unknown>): void {
  console.log(`\n===== ${name} =====`);
  console.log(JSON.stringify(payload, null, 2));
}

async function main(): Promise<void> {
  // ---------- 场景 A：200 张均满足触发条件、面积各异、排序可判 ----------
  {
    const docId = 'course-x';
    const areas = Array.from({ length: 200 }, (_, i) => 0.26 + (((i + 1) * 37) % 70) / 100);
    const pages = areas.map((a, i) => page(docId, i + 1, [img(`img-p${i + 1}`, a)]));
    const cands: Cand[] = areas.map((a, i) => ({ docId, page: i + 1, blockId: `img-p${i + 1}`, area: a }));
    const { top, duplicateKeys } = expectedTop(cands, VLM_CALL_LIMIT);
    const expectedSet = new Set(top.map(keyOf));

    const { adapter, calls } = recorder();
    const { pages: out, results, candidateCount } = await captionImages(pages, adapter);

    const calledSet = new Set(calls.map((c) => keyOf(c)));
    const missing = [...expectedSet].filter((k) => !calledSet.has(k));
    const extra = [...calledSet].filter((k) => !expectedSet.has(k));
    let captioned = 0;
    let unexpectedCaption = 0;
    for (const p of out) {
      for (const b of p.blocks) {
        const has = Object.prototype.hasOwnProperty.call(b, 'caption');
        if (has) captioned += 1;
        if (has && !expectedSet.has(keyOf({ docId: p.docId, page: p.page, blockId: b.id }))) {
          unexpectedCaption += 1;
        }
      }
    }
    const allSorted = expectedTop(cands, cands.length).top;
    report('A · 200 候选（单课）→ 应只调用前 120', {
      candidateCount,
      calls: calls.length,
      results: results.length,
      expectedCount: expectedSet.size,
      duplicateKeys,
      setEqual: missing.length === 0 && extra.length === 0,
      missing,
      extra,
      captionedBlocks: captioned,
      unexpectedCaption,
      allOk: results.every((r) => r.status === 'ok'),
      callsInPageOrder: calls.every((c, i) => i === 0 || c.page >= (calls[i - 1]?.page ?? 0)),
      firstFiveCalledPages: calls.slice(0, 5).map((c) => c.page),
      lastFiveCalledPages: calls.slice(-5).map((c) => c.page),
      topKeyPages: top.slice(0, 3).map((c) => ({
        page: c.page,
        area: c.area,
        key: Math.round(c.page * c.area * 10000),
      })),
      bottomSelected: top.slice(-3).map((c) => ({
        page: c.page,
        area: c.area,
        key: Math.round(c.page * c.area * 10000),
      })),
      firstExcluded: allSorted
        .filter((c) => !expectedSet.has(keyOf(c)))
        .slice(0, 3)
        .map((c) => ({ page: c.page, area: c.area, key: Math.round(c.page * c.area * 10000) })),
    });
  }

  // ---------- 场景 B：候选不足上限（50 合格 + 30 不合格） ----------
  {
    const docId = 'course-y';
    const pages: Page[] = [];
    for (let i = 1; i <= 50; i += 1) pages.push(page(docId, i, [img(`ok-${i}`, 0.3)]));
    for (let i = 51; i <= 80; i += 1) {
      pages.push(page(docId, i, [text('t', '字'.repeat(200), 'body'), img(`ng-${i}`, 0.05)]));
    }
    const { adapter, calls } = recorder();
    const { results, candidateCount } = await captionImages(pages, adapter);

    report('B · 候选不足上限', {
      candidateCount,
      calls: calls.length,
      results: results.length,
      calledAllQualifying: calls.every((c) => c.blockId.startsWith('ok-')),
      calledNonQualifying: calls.filter((c) => c.blockId.startsWith('ng-')).length,
      calledPages: calls.map((c) => c.page),
      allOk: results.every((r) => r.status === 'ok'),
    });
  }

  // ---------- 场景 C：无候选 ----------
  {
    const docId = 'course-z';
    const pages = Array.from({ length: 10 }, (_, i) =>
      page(docId, i + 4, [text('t', '字'.repeat(200), 'body'), img(`ng-${i + 4}`, 0.05)]),
    );
    const before = JSON.stringify(pages);
    const { adapter, calls } = recorder();
    const { pages: out, results, candidateCount } = await captionImages(pages, adapter);

    report('C · 无候选', {
      candidateCount,
      calls: calls.length,
      results,
      pagesUnchanged: JSON.stringify(out) === before,
      inputNotMutated: JSON.stringify(pages) === before,
    });
  }

  // ---------- 场景 D：limit 选项 ----------
  {
    const docId = 'course-x';
    const areas = Array.from({ length: 200 }, (_, i) => 0.26 + (((i + 1) * 37) % 70) / 100);
    const pages = areas.map((a, i) => page(docId, i + 1, [img(`img-p${i + 1}`, a)]));
    const cands: Cand[] = areas.map((a, i) => ({ docId, page: i + 1, blockId: `img-p${i + 1}`, area: a }));
    const { top } = expectedTop(cands, 10);
    const expectedSet = new Set(top.map(keyOf));
    const { adapter, calls } = recorder();
    const { candidateCount } = await captionImages(pages, adapter, { limit: 10 });

    report('D · limit=10', {
      candidateCount,
      calls: calls.length,
      setEqual: calls.length === 10 && calls.every((c) => expectedSet.has(keyOf(c))),
      called: calls.map((c) => `${c.page}#${c.blockId}`),
      expected: top.map((c) => `${c.page}#${c.blockId}`),
    });
  }

  // ---------- 场景 E：多门课合并（按 docId 各自 120） ----------
  {
    const areas = Array.from({ length: 200 }, (_, i) => 0.26 + (((i + 1) * 37) % 70) / 100);
    const pages: Page[] = [];
    const cands: Cand[] = [];
    for (const docId of ['doc-a', 'doc-b']) {
      areas.forEach((a, i) => {
        pages.push(page(docId, i + 1, [img(`img-${docId}-p${i + 1}`, a)]));
        cands.push({ docId, page: i + 1, blockId: `img-${docId}-p${i + 1}`, area: a });
      });
    }
    const { adapter, calls } = recorder();
    const { results, candidateCount } = await captionImages(pages, adapter);

    const perDoc: Record<string, number> = {};
    for (const c of calls) perDoc[c.docId] = (perDoc[c.docId] ?? 0) + 1;
    const expectedSets = new Map<string, Set<string>>();
    for (const docId of ['doc-a', 'doc-b']) {
      const { top } = expectedTop(
        cands.filter((c) => c.docId === docId),
        VLM_CALL_LIMIT,
      );
      expectedSets.set(docId, new Set(top.map(keyOf)));
    }
    const perDocEqual = ['doc-a', 'doc-b'].every((docId) => {
      const actual = new Set(calls.filter((c) => c.docId === docId).map(keyOf));
      const exp = expectedSets.get(docId) ?? new Set<string>();
      return actual.size === exp.size && [...exp].every((k) => actual.has(k));
    });

    report('E · 两门课合并调用（每门课各自 120）', {
      candidateCount,
      totalCalls: calls.length,
      results: results.length,
      perDoc,
      perDocMatchesIndependentTop120: perDocEqual,
    });
  }

  // ---------- 场景 F：并列恰在 120/121 边界 ----------
  {
    const docId = 'course-tie';
    const pages: Page[] = [];
    const cands: Cand[] = [];
    for (let p = 1; p <= 119; p += 1) {
      pages.push(page(docId, p, [img(`big-p${p}`, 0.9)]));
      cands.push({ docId, page: p, blockId: `big-p${p}`, area: 0.9 });
    }
    // 页 1 追加 area=0.8（key=0.8），页 2 追加 area=0.4（key=0.8）→ 并列
    pages[0]!.blocks.push(img('tie-a', 0.8, 2));
    cands.push({ docId, page: 1, blockId: 'tie-a', area: 0.8 });
    pages[1]!.blocks.push(img('tie-b', 0.4, 2));
    cands.push({ docId, page: 2, blockId: 'tie-b', area: 0.4 });
    for (let p = 120; p <= 123; p += 1) {
      pages.push(page(docId, p, [img(`small-p${p}`, 0.001)]));
      cands.push({ docId, page: p, blockId: `small-p${p}`, area: 0.001 });
    }

    const { top, duplicateKeys } = expectedTop(cands, VLM_CALL_LIMIT);
    const expectedSet = new Set(top.map(keyOf));
    const { adapter, calls } = recorder();
    const { candidateCount } = await captionImages(pages, adapter);
    const calledSet = new Set(calls.map(keyOf));

    report('F · 并列恰在 120/121 边界（key=0.8 的两块）', {
      candidateCount,
      duplicateKeys,
      calls: calls.length,
      tieACalled: calledSet.has(keyOf({ docId, page: 1, blockId: 'tie-a' })),
      tieBCalled: calledSet.has(keyOf({ docId, page: 2, blockId: 'tie-b' })),
      smallCalled: calls.filter((c) => c.blockId.startsWith('small-')).length,
      setEqual: calledSet.size === expectedSet.size && [...expectedSet].every((k) => calledSet.has(k)),
    });
  }

  // ---------- 场景 G：页内重复 blockId（上限是否仍成立） ----------
  {
    const docId = 'course-dup';
    const pages = Array.from({ length: 120 }, (_, i) =>
      page(docId, i + 1, [img('sp1', 0.3, 0), img('sp1', 0.3, 1)]),
    );
    const { adapter, calls } = recorder();
    const { candidateCount, results } = await captionImages(pages, adapter);

    report('G · 页内两块 id 相同（观察：实际调用数是否超过 120）', {
      candidateCount,
      calls: calls.length,
      results: results.length,
      exceedsLimit: calls.length > VLM_CALL_LIMIT,
    });
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
```

### A-3 · `%TEMP%\parse10-r3-ac2b.ts`（AC2 补充探针：页内重复 blockId）

```ts
/**
 * PARSE-10 round 3 · AC2 补充探针 H（验收方自写，不写入仓库）
 *
 * 目的：证伪「单课最多 120 次」在「页内两块 id 相同」时是否仍成立。
 * 构造：119 个高键候选 + 页 1 上两块 id 相同的图（键相同，排在 120/121 边界）。
 */
import { VLM_CALL_LIMIT, captionImages } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';
import type {
  ImageCaptionAdapter,
  ImageCaptionRequest,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

type Block = {
  id: string;
  kind: 'text' | 'image';
  text: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  order: number;
  role?: 'title' | 'body';
};
type Page = {
  docId: string;
  page: number;
  kind: 'pptx';
  width: number;
  height: number;
  hasTextLayer: boolean;
  blocks: Block[];
};

const img = (id: string, area: number, order: number): Block => ({
  id,
  kind: 'image',
  text: '',
  bbox: { x0: 0, y0: 0, x1: 1, y1: area },
  order,
});
const page = (docId: string, no: number, blocks: Block[]): Page => ({
  docId,
  page: no,
  kind: 'pptx',
  width: 960,
  height: 540,
  hasTextLayer: true,
  blocks,
});

async function main(): Promise<void> {
  const docId = 'course-dup2';
  const pages: Page[] = [];
  for (let p = 1; p <= 119; p += 1) pages.push(page(docId, p, [img(`big-p${p}`, 0.9, 0)]));
  // 页 1 追加两块 id 相同的图，area=0.8 → key=0.8，恰在 120/121 边界
  pages[0]!.blocks.push(img('dup', 0.8, 1), img('dup', 0.8, 2));

  const calls: ImageCaptionRequest[] = [];
  const adapter: ImageCaptionAdapter = {
    caption: async (request) => {
      calls.push(request);
      return { caption: `图注-${request.blockId}`, keyTerms: ['a', 'b'], type: 'diagram' };
    },
  };

  const { candidateCount, results } = await captionImages(pages, adapter);
  console.log(
    JSON.stringify(
      {
        candidateCount,
        calls: calls.length,
        results: results.length,
        limit: VLM_CALL_LIMIT,
        exceedsLimit: calls.length > VLM_CALL_LIMIT,
        calledPages: calls.map((c) => `${c.page}#${c.blockId}`).filter((k) => k.includes('dup')),
      },
      null,
      2,
    ),
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
```

### A-4 · `%TEMP%\parse10-r3-ac3-census.ts`（AC3 样本集普查）

```ts
/**
 * PARSE-10 round 3 · AC3 样本集普查（验收方自写，不写入仓库）
 *
 * 只做「可清点」的部分：真实样本、纯图页、独立图去重、候选数。
 * 不发起任何真实 vision 调用（无授权、无生产 provider）。
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { parsePptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/parse.js';
import { unzipPptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/unzip.js';
import {
  collectCaptionCandidates,
  computePageTextStats,
  evaluateTrigger,
  imageAreaOf,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

const ROOT = 'H:/ExamGraph/.worktrees/parse-05-10';
const FIXTURES = `${ROOT}/data/fixtures/pptx`;

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function listPptx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...listPptx(full));
    else if (entry.toLowerCase().endsWith('.pptx')) out.push(full);
  }
  return out.sort();
}

function resolveTarget(slidePath: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const dir = slidePath.slice(0, slidePath.lastIndexOf('/'));
  const parts = `${dir}/${target}`.split('/');
  const stack: string[] = [];
  for (const p of parts) {
    if (p === '' || p === '.') continue;
    if (p === '..') stack.pop();
    else stack.push(p);
  }
  return stack.join('/');
}

function mapSlideImages(
  pkg: ReturnType<typeof unzipPptx>,
  slidePath: string,
): Map<string, string> {
  const out = new Map<string, string>();
  const xml = pkg.text(slidePath);
  if (xml === undefined) return out;
  const relsPath = slidePath.replace(/([^/]+)$/, '_rels/$1.rels');
  const relsXml = pkg.text(relsPath) ?? '';
  const relMap = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const tag = m[0];
    const id = /Id="([^"]+)"/.exec(tag)?.[1];
    const target = /Target="([^"]+)"/.exec(tag)?.[1];
    if (id !== undefined && target !== undefined) relMap.set(id, target);
  }
  for (const m of xml.matchAll(/<p:pic\b[\s\S]*?<\/p:pic>/g)) {
    const chunk = m[0];
    const shapeId = /<p:cNvPr\b[^>]*\bid="(\d+)"/.exec(chunk)?.[1];
    const embed = /<a:blip\b[^>]*r:embed="([^"]+)"/.exec(chunk)?.[1];
    if (shapeId === undefined || embed === undefined) continue;
    const target = relMap.get(embed);
    if (target === undefined) continue;
    out.set(`sp${shapeId}`, resolveTarget(slidePath, target));
  }
  return out;
}

const manifest = JSON.parse(readFileSync(`${FIXTURES}/manifest.json`, 'utf8')) as {
  samples: Array<Record<string, unknown>>;
  formulaSamples?: Array<Record<string, unknown>>;
  captionSamples?: unknown;
};

console.log('===== manifest 关键字段 =====');
console.log(
  JSON.stringify(
    {
      hasCaptionSamplesField: Object.prototype.hasOwnProperty.call(manifest, 'captionSamples'),
      formulaSamplesSlugs: (manifest.formulaSamples ?? []).map((s) => s['slug']),
      samplesWithImageOnlyPages: manifest.samples
        .filter((s) => s['imageOnlyPages'] !== undefined)
        .map((s) => ({ slug: s['slug'], file: s['file'], imageOnlyPages: s['imageOnlyPages'] })),
    },
    null,
    2,
  ),
);

// ---------- 生理学样本明细 ----------
const physioPath = `${FIXTURES}/physiology/phyl142l-heart-circulation.pptx`;
const physioBytes = new Uint8Array(readFileSync(physioPath));
const physioPkg = unzipPptx(physioBytes);
const physio = parsePptx(physioBytes, { docId: 'physiology' });

const slideByPosition = new Map<number, string>();
for (const s of physio.order.slides) slideByPosition.set(s.position, s.path);

const pageRows: unknown[] = [];
const imageOnlyPagesByMe: number[] = [];
const blockToMedia = new Map<string, string>();
for (const page of physio.pages) {
  const stats = computePageTextStats(page);
  const slidePath = slideByPosition.get(page.page);
  const mediaMap = slidePath === undefined ? new Map<string, string>() : mapSlideImages(physioPkg, slidePath);
  const images = page.blocks.filter((b) => b.kind === 'image');
  if (images.length > 0 && stats.textOnPage === 0) imageOnlyPagesByMe.push(page.page);
  for (const b of images) {
    const media = mediaMap.get(b.id);
    if (media !== undefined) blockToMedia.set(`${page.page}#${b.id}`, media);
  }
  pageRows.push({
    page: page.page,
    textOnPage: stats.textOnPage,
    hasTitle: stats.hasTitle,
    bodyBlockCount: stats.bodyBlockCount,
    bodyAvgChars: Number(stats.bodyAvgChars.toFixed(3)),
    imageBlocks: images.map((b) => ({
      id: b.id,
      area: Number(imageAreaOf(b).toFixed(6)),
      rule: evaluateTrigger(page, b) ?? null,
      media: mediaMap.get(b.id) ?? null,
    })),
    blockKinds: page.blocks.map((b) => b.kind),
  });
}

const mediaFiles = physioPkg.paths.filter((p) => p.startsWith('ppt/media/'));
const mediaSha = new Map<string, string>();
for (const p of mediaFiles) {
  const bytes = physioPkg.bytes(p);
  if (bytes !== undefined) mediaSha.set(p, sha256(bytes));
}
const distinctMediaSha = new Set(mediaSha.values());

const imageOnlySet = new Set(imageOnlyPagesByMe);
const referencedByImageOnly = new Map<string, string[]>();
for (const [key, media] of blockToMedia) {
  const pageNo = Number(key.split('#')[0]);
  if (!imageOnlySet.has(pageNo)) continue;
  const sha = mediaSha.get(media);
  if (sha === undefined) continue;
  const list = referencedByImageOnly.get(sha) ?? [];
  list.push(key);
  referencedByImageOnly.set(sha, list);
}

const allReferencedSha = new Set<string>();
for (const media of blockToMedia.values()) {
  const sha = mediaSha.get(media);
  if (sha !== undefined) allReferencedSha.add(sha);
}

const candidates = collectCaptionCandidates(physio.pages);

console.log('\n===== 生理学样本 =====');
console.log(
  JSON.stringify(
    {
      file: 'data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx',
      bytes: physioBytes.length,
      pages: physio.pages.length,
      imageBlocks: physio.pages.reduce((n, p) => n + p.blocks.filter((b) => b.kind === 'image').length, 0),
      mediaFiles: mediaFiles.length,
      distinctMediaSha256: distinctMediaSha.size,
      manifestImageOnlyPages: manifest.samples.find((s) => s['slug'] === 'physiology')?.['imageOnlyPages'],
      imageOnlyPagesByVerifier: imageOnlyPagesByMe,
      imageOnlyPagesMatchManifest:
        JSON.stringify(imageOnlyPagesByMe) ===
        JSON.stringify(manifest.samples.find((s) => s['slug'] === 'physiology')?.['imageOnlyPages']),
      distinctImagesReferencedByImageOnlyPages: referencedByImageOnly.size,
      distinctImagesReferencedByAllImageBlocks: allReferencedSha.size,
      candidateCount: candidates.length,
      candidateRules: candidates.map((c) => ({ page: c.page, blockId: c.blockId, area: Number(c.area.toFixed(6)), rule: c.rule })),
      pages_detail: pageRows,
    },
    null,
    2,
  ),
);

// ---------- 仓库内全部 PPTX 的图片清点 ----------
const pptxFiles = listPptx(FIXTURES);
const census: unknown[] = [];
for (const file of pptxFiles) {
  const bytes = new Uint8Array(readFileSync(file));
  const pkg = unzipPptx(bytes);
  const parsed = parsePptx(bytes, { docId: 'census' });
  const media = pkg.paths.filter((p) => p.startsWith('ppt/media/'));
  const shas = new Set<string>();
  for (const p of media) {
    const b = pkg.bytes(p);
    if (b !== undefined) shas.add(sha256(b));
  }
  census.push({
    file: file.replace(`${ROOT}/`, ''),
    pages: parsed.pages.length,
    imageBlocks: parsed.pages.reduce((n, p) => n + p.blocks.filter((b) => b.kind === 'image').length, 0),
    mediaFiles: media.length,
    distinctMediaSha256: shas.size,
    captionCandidates: collectCaptionCandidates(parsed.pages).length,
  });
}
console.log('\n===== 仓库内全部 PPTX =====');
console.log(JSON.stringify(census, null, 2));
```

### A-5 · `%TEMP%\parse10-r3-ac4.ts`（AC4 真实样本失败注入）

```ts
/**
 * PARSE-10 round 3 · AC4 失败注入探针（验收方自写，不写入仓库）
 *
 * 在真实生理学样本上注入四类失败（抛错 / 超时 / 空 caption / 部分失败），
 * 校验：image 块仍在且可引用、caption 等可选字段省略、同页其他块完整、
 * 整页与逐块均通过 DocPage / DocBlock schema、输入页不被改写。
 */
import { readFileSync } from 'node:fs';

import {
  DocBlockSchema,
  DocPageSchema,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.js';
import { parsePptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/parse.js';
import { captionImages } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';
import type {
  ImageCaptionAdapter,
  ImageCaptionRequest,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

const FILE =
  'H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx';

type AnyBlock = Record<string, unknown> & { id: string; kind: string };
type AnyPage = { docId: string; page: number; blocks: AnyBlock[] };

function schemaCheck(pages: AnyPage[]): { pageErrors: string[]; blockErrors: string[] } {
  const pageErrors: string[] = [];
  const blockErrors: string[] = [];
  for (const p of pages) {
    const r = DocPageSchema.safeParse(p);
    if (!r.success) pageErrors.push(`page ${p.page}: ${r.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`);
    for (const b of p.blocks) {
      const br = DocBlockSchema.safeParse(b);
      if (!br.success) blockErrors.push(`page ${p.page} block ${b.id}: ${br.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`);
    }
  }
  return { pageErrors, blockErrors };
}

function structureDiff(input: AnyPage[], out: AnyPage[]): string[] {
  const problems: string[] = [];
  if (input.length !== out.length) problems.push(`页数不同：${input.length} vs ${out.length}`);
  for (let i = 0; i < input.length; i += 1) {
    const a = input[i]!;
    const b = out[i]!;
    if (a.page !== b.page) problems.push(`页号不同：${a.page} vs ${b.page}`);
    if (a.blocks.length !== b.blocks.length) {
      problems.push(`页 ${a.page} 块数不同：${a.blocks.length} vs ${b.blocks.length}`);
      continue;
    }
    for (let j = 0; j < a.blocks.length; j += 1) {
      const ba = a.blocks[j]!;
      const bb = b.blocks[j]!;
      if (ba.id !== bb.id) problems.push(`页 ${a.page} 第 ${j} 块 id 不同：${ba.id} vs ${bb.id}`);
      if (ba.kind !== bb.kind) problems.push(`页 ${a.page} 块 ${ba.id} kind 不同：${ba.kind} vs ${bb.kind}`);
      if (ba.kind !== 'image' && JSON.stringify(ba) !== JSON.stringify(bb)) {
        problems.push(`页 ${a.page} 非 image 块 ${ba.id} 被改动`);
      }
    }
  }
  return problems;
}

function imageFieldReport(pages: AnyPage[]): {
  imageBlocks: number;
  withCaption: number;
  withKeyTerms: number;
  withLatex: number;
  missingBbox: number;
  nonEmptyText: number;
  withTypeKey: number;
} {
  let imageBlocks = 0;
  let withCaption = 0;
  let withKeyTerms = 0;
  let withLatex = 0;
  let missingBbox = 0;
  let nonEmptyText = 0;
  let withTypeKey = 0;
  for (const p of pages) {
    for (const b of p.blocks) {
      if (b.kind !== 'image') continue;
      imageBlocks += 1;
      if (Object.prototype.hasOwnProperty.call(b, 'caption')) withCaption += 1;
      if (Object.prototype.hasOwnProperty.call(b, 'keyTerms')) withKeyTerms += 1;
      if (Object.prototype.hasOwnProperty.call(b, 'latex')) withLatex += 1;
      if (Object.prototype.hasOwnProperty.call(b, 'type')) withTypeKey += 1;
      if (b['bbox'] === undefined) missingBbox += 1;
      if (typeof b['text'] === 'string' && b['text'] !== '') nonEmptyText += 1;
    }
  }
  return { imageBlocks, withCaption, withKeyTerms, withLatex, missingBbox, nonEmptyText, withTypeKey };
}

async function main(): Promise<void> {
  const bytes = new Uint8Array(readFileSync(FILE));
  const parsed = parsePptx(bytes, { docId: 'physiology' });
  const pages = parsed.pages as unknown as AnyPage[];
  const baseline = JSON.stringify(pages);

  console.log('===== 基线 =====');
  const baseSchema = schemaCheck(pages);
  console.log(
    JSON.stringify(
      {
        pages: pages.length,
        imageBlocks: imageFieldReport(pages).imageBlocks,
        pageSchemaErrors: baseSchema.pageErrors,
        blockSchemaErrors: baseSchema.blockErrors,
      },
      null,
      2,
    ),
  );

  // ---------- 场景 1：provider 抛错 ----------
  {
    const throwing: ImageCaptionAdapter = {
      caption: async () => {
        throw new Error('provider 503');
      },
    };
    const { pages: out, results, candidateCount } = await captionImages(pages as never, throwing);
    const outPages = out as unknown as AnyPage[];
    const sc = schemaCheck(outPages);
    console.log('\n===== 场景 1 · vision 抛错 =====');
    console.log(
      JSON.stringify(
        {
          candidateCount,
          results: results.map((r) => ({ page: r.page, blockId: r.blockId, status: r.status, message: r.message })),
          imageFields: imageFieldReport(outPages),
          pageSchemaErrors: sc.pageErrors,
          blockSchemaErrors: sc.blockErrors,
          structureProblems: structureDiff(pages, outPages),
          inputNotMutated: JSON.stringify(pages) === baseline,
        },
        null,
        2,
      ),
    );
  }

  // ---------- 场景 2：永不返回（超时） ----------
  {
    const hanging: ImageCaptionAdapter = { caption: () => new Promise<never>(() => {}) };
    const { pages: out, results } = await captionImages(pages as never, hanging, { timeoutMs: 60 });
    const outPages = out as unknown as AnyPage[];
    const sc = schemaCheck(outPages);
    console.log('\n===== 场景 2 · vision 超时 =====');
    console.log(
      JSON.stringify(
        {
          statuses: results.map((r) => r.status),
          messages: results.map((r) => r.message),
          imageFields: imageFieldReport(outPages),
          pageSchemaErrors: sc.pageErrors,
          blockSchemaErrors: sc.blockErrors,
          structureProblems: structureDiff(pages, outPages),
          inputNotMutated: JSON.stringify(pages) === baseline,
        },
        null,
        2,
      ),
    );
  }

  // ---------- 场景 3：空 caption ----------
  {
    const empty: ImageCaptionAdapter = {
      caption: async () => ({ caption: '   ', keyTerms: ['a', 'b'], type: 'diagram' }),
    };
    const { pages: out, results } = await captionImages(pages as never, empty);
    const outPages = out as unknown as AnyPage[];
    const sc = schemaCheck(outPages);
    console.log('\n===== 场景 3 · caption 为空 =====');
    console.log(
      JSON.stringify(
        {
          statuses: results.map((r) => r.status),
          messages: results.map((r) => r.message),
          imageFields: imageFieldReport(outPages),
          pageSchemaErrors: sc.pageErrors,
          blockSchemaErrors: sc.blockErrors,
          structureProblems: structureDiff(pages, outPages),
        },
        null,
        2,
      ),
    );
  }

  // ---------- 场景 4：部分失败（奇数页抛错，偶数页成功） ----------
  {
    const partial: ImageCaptionAdapter = {
      caption: async (request: ImageCaptionRequest) => {
        if (request.page % 2 === 1) throw new Error(`page ${request.page} provider 500`);
        return {
          caption: `图注 p${request.page}-${request.blockId}`,
          keyTerms: ['心脏', '循环'],
          type: 'anatomy',
          latex: 'x^2',
        };
      },
    };
    const { pages: out, results } = await captionImages(pages as never, partial);
    const outPages = out as unknown as AnyPage[];
    const sc = schemaCheck(outPages);
    const captionedPages = outPages
      .filter((p) => p.blocks.some((b) => b.kind === 'image' && Object.prototype.hasOwnProperty.call(b, 'caption')))
      .map((p) => p.page);
    console.log('\n===== 场景 4 · 部分失败 =====');
    console.log(
      JSON.stringify(
        {
          results: results.map((r) => ({ page: r.page, blockId: r.blockId, status: r.status })),
          captionedPages,
          imageFields: imageFieldReport(outPages),
          pageSchemaErrors: sc.pageErrors,
          blockSchemaErrors: sc.blockErrors,
          structureProblems: structureDiff(pages, outPages),
          inputNotMutated: JSON.stringify(pages) === baseline,
        },
        null,
        2,
      ),
    );
  }

  // ---------- 场景 5：全部成功（对照） ----------
  {
    const ok: ImageCaptionAdapter = {
      caption: async (request: ImageCaptionRequest) => ({
        caption: `图注 p${request.page}-${request.blockId}`,
        keyTerms: ['心脏', '循环'],
        type: 'anatomy',
        latex: 'x^2',
      }),
    };
    const { pages: out, results } = await captionImages(pages as never, ok);
    const outPages = out as unknown as AnyPage[];
    const sc = schemaCheck(outPages);
    console.log('\n===== 场景 5 · 全部成功（对照） =====');
    console.log(
      JSON.stringify(
        {
          statuses: results.map((r) => r.status),
          resultTypes: results.map((r) => r.type),
          imageFields: imageFieldReport(outPages),
          pageSchemaErrors: sc.pageErrors,
          blockSchemaErrors: sc.blockErrors,
          structureProblems: structureDiff(pages, outPages),
        },
        null,
        2,
      ),
    );
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
```
