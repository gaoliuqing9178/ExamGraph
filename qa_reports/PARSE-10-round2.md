# 验收报告 · PARSE-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-10 |
| feature_title | 图片块的 VLM 图注：按 §5.3 的四条触发条件选择性调用，单课上限 120 次，产出 caption/keyTerms/type/latex。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-10 / T3** |
| 报告生成时间 | 2026-12-10 22:30 |
| 代码基线 | worktree `H:/ExamGraph/.worktrees/parse-05-10`，分支 `workspace/PARSE-05-10`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15`（dev）+ **未提交工作区变更**（验收开始时 `git status --porcelain` 共 56 项 = 11 项已跟踪改动 + 32 个 `packages/schema/schemas/*.json` 换行符产物 + 13 项未跟踪新增；本轮验收期间候选改动未被验收方改动，仓库内只新增本报告文件） |
| 验收方 | qa-parse-10-round2（独立子代理，全新上下文，未参与实现） |
| 判定 | **BLOCKED**（AC1 / AC2 / AC4 PASS；**AC3 因样本集不足且无法发起真实 vision 调用而 BLOCKED**；§八 记录 4 条需裁决的规格疑问） |

> 权限声明：本轮只读源码、规格、测试与夹具并执行命令；**全部探针脚本写在 `%TEMP%`（未写入仓库）**，仓库内只新增本文件 `qa_reports/PARSE-10-round2.md`。未修改任何源码、测试断言、夹具、schema、规格或 lockfile；未执行 git commit / push / stash / checkout / reset；**未发起任何外部 vision 调用，未读取也未打印任何密钥值**（环境变量只做「是否存在」判断）。
> 说明：执行 `pnpm verify` 时根目录 `scripts/export-json-schema.test.ts` 会把 `packages/schema/schemas/*.json`（32 个）由 CRLF 改写为 LF（`docs/handoff.md` §三 坑 14 已记录，与本批改动无关）。该副作用由测试自身产生，验收方未编辑也未回滚；`pnpm verify` 结束后复核 `git status --porcelain` 无任何 ` D`（删除）条目、`packages/schema/schemas` 仍为 32 个文件。
> 本轮独立性：round 1 的结论与证据**未被沿用**，四条 AC 全部重新取证；探针脚本为验收方自写（与 round 1 的脚本不同，文件名 `parse10-r2-*.ts`）。

## 二、验收结果

**总判定：`BLOCKED`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `pnpm --filter @examgraph/docparse test -- vlm-trigger` → `8 passed`（四条规则各一正一反，逐条用例名见 §六 AC1）；验收方独立 22 行边界探针 `allMatch: true`、`mismatches: []`：四条阈值（`<80` / `>0.25` / `>0.15` / 平均 `<6` / 页号 `≤3`）、①→④ 优先级、非 image 块、无 bbox 全部与 §5.3 一致，并复现了「无正文块按平均 0 字命中 ③」的新口径。 |
| AC2 | PASS | 验收方独立构造 200 张全部命中规则 ①、排序非平凡（195 个不同 `page×area` 键）的候选图 → 实际调用 **120** 次，调用集合与验收方独立计算的「page×area 降序 + blockId 升序」前 120 **完全一致**；并列恰好落在 120/121 边界时按 blockId 升序取 `img-p1`；不足上限只调合格候选（50/50，非候选 0 次）；无候选 0 次且页面原样返回；另在 5 份真实 PPTX 上复核候选数 67/47/16/7/28，均未超 120 且调用集合与独立计算一致。 |
| AC3 | **BLOCKED** | manifest 标注的纯图页实际为 `[3,5,7,8,10,12]`，去重后只有 **6 幅独立图**（SHA-256 去重仍为 6），**达不到「至少 10 幅独立解剖图」**；仓库内无补充样本、无 AC3 脚本、无生产 vision provider（`packages/agent` 只有 `index.ts` / `index.test.ts`）；派工单声明本环境无可用真实 vision provider 密钥且外发课件图片须用户显式授权，**本轮未发起任何真实 vision 调用**（详见 §三）。 |
| AC4 | PASS | 在真实生理学样本上注入四类失败（全部抛错 / 永不返回致超时 / 空 caption / 部分失败）：13 页全部通过 `DocPageSchema`、全部块通过 `DocBlockSchema`，7 个 image 块全部保留且带 bbox，失败块的 `caption`/`keyTerms`/`latex` 三个可选字段**连键都不存在**，同页其他块与输入页均未被改写；成功块写入 caption/keyTerms/latex，模型 `type` 只进结果列表（`typeWrittenToBlock: 0`）。 |

> 总判定规则：任一 AC 为 FAIL → FAIL；因环境/依赖/外部服务不可用而无法执行 → **BLOCKED**（BLOCKED 不得当成 PASS）。AC3 属后者，故总判定 BLOCKED。`feature_list.json` PARSE-10 AC3 的 evidence 明确允许「样本或服务不足时记录阻塞」。

## 三、通过 / 失败原因

### AC3 BLOCKED（阻塞点与已尝试的排除手段）

- **期望**：按 `feature_list.json` PARSE-10 AC3 —— 「对 manifest 标注的全部纯图页去重，再补授权真实解剖图达 10 幅以上；通过真实 vision 调用分别统计本课和全体」，本课组与全体组均至少 80% 有非空 `caption` 和两个 `keyTerms`。
- **实际（阻塞点 1：样本集不足）**：`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx` 实测 13 页、7 个 image 块、6 个 `ppt/media` 文件；按内容 SHA-256 去重后**仍为 6 幅**（`image1.png` 被第 1 页与第 3 页共用）。manifest 标注的 `imageOnlyPages: [3,5,7,8,10,12]` 与验收方独立判定（该页有 image 块且 `textOnPage === 0`）完全一致，这 6 页引用的 media 去重后为 **6 幅独立图**。仓库内**不存在**「至少 10 幅独立授权解剖图」的样本集，验收方无权向仓库新增样本（派工单只允许写本报告）。
- **实际（阻塞点 2：无法发起真实 vision 调用）**：派工单声明本环境没有可用的真实 vision provider 密钥、生产 provider 归 AGENT-02，且「使用任何外部凭证或外发课件图片须有用户显式授权，否则不得发起」。验收方核实：`packages/agent/src` 只有 `index.ts` 与 `index.test.ts`（桩），无任何 vision 实现；`scripts/` 下无 `parse10` / `caption` / `vlm` 相关脚本；`docs/handoff.md` §二「全部可用脚本」表内也没有任何 vision/图注脚本。进程环境中 `DASHSCOPE_API_KEY` **存在**（仅判断存在性，未读取值），但把该凭证连同课件图片发往外部端点属「凭证使用 + 数据外发」，**未获用户显式授权**，因此本轮**未发起任何真实 vision 调用**（不是「跑失败」，是「不允许跑」）。
- **已尝试的排除手段**：① 读 `docs/handoff.md` §二（环境与命令）、§五（PARSE-05/PARSE-10 裁决表）、§十一（待裁决冲突）—— §十一 明确写着「生理学有 6 个已标注纯图页，PARSE-10 需要补授权独立图例至至少 10 幅」，裁决表未记录 AC3 样本来源或 vision 密钥；② 独立清点仓库全部 5 份 PPTX 的 media（计网 14 / 概率 100 / 微经 16 / 生理 6 / 离散 69，按 SHA 去重后数量相同），其中只有生理学是解剖图且只有它被 manifest 标注纯图页；③ 递归遍历 `data/fixtures` 全部文件，确认**没有任何独立图片文件**（`.png/.jpg/.gif/.svg/.emf/.wmf/.tiff` 命中 0 个）；④ 列 `scripts/` 全部 21 项，确认无 AC3 统计脚本；⑤ 列 `packages/agent/src`，确认无 vision provider。
- **定位**：`feature_list.json` PARSE-10 AC3 的 `check`（要求补样本）+ `AGENT-02`（生产 vision provider 未接线）+ `data/fixtures/pptx/`（缺 ≥10 幅独立解剖图）。
- **影响范围**：PARSE-10 不能签 PASS；`PARSE-11`（解析回归测试集）与后续「图注质量」相关 feature 依赖真实图注结果。PARSE-05 不受本项阻塞影响。
- **严重级别**：P1（不阻断已有 AC，但阻断 PARSE-10 归档与提交）。
- **补充观察（本课组的可达上限，本轮无真实结果）**：放宽规则 ③ 后，生理学 7 个 image 块**全部**成为候选（`candidateCount: 7`，含 round 1 漏掉的第 7 页，面积 0.1414、规则 ③）；按「纯图页去重」口径分母为 6 幅独立图，理论上本课组上限 6/6 = 100%，但真实通过率取决于 provider 质量，**本轮无任何 caption/keyTerms 真实质量证据**。

### AC1 / AC2 / AC4（PASS 要点）

- **AC1**：`matchTrigger` 严格按 §5.3 的四个阈值实现，命中按 ①→④ 固定优先级返回规则号；`evaluateTrigger` 对非 image 块返回 `undefined`；`imageAreaOf` 对反向 bbox 取绝对值（`reversedBboxArea: 0.25`）、无 bbox 为 0。验收方用**精确可表示面积**（0.5×0.5=0.25、0.3×0.5=0.15）复核边界：恰等于阈值不命中、略大即命中，与规格「`>` / `<`」一致；`computePageTextStats` 只统计 `kind=text` 的字符数（table/note 不计入 `textOnPage`）、`role=body` 的 text+table 非空块计入正文平均，实测与验收方独立推出的期望完全一致。
- **AC2**：`selectCaptionCandidates` 按 `page × area` 降序、并列 `blockId` 升序取前 120；`captionImages` 只对入选候选发起调用，实际调用集合与验收方独立计算的期望集合完全一致（120/120），未入选的 80 张不调用且无 caption；`options.limit` 生效（200 候选 + `limit: 10` → 10 次）。
- **AC4**：失败 / 超时 / 空 caption 三条路径都只影响自身：image 块保留、`caption`/`keyTerms`/`latex` 省略、整页与逐块均通过 schema、输入页不被改写；部分失败时成功块正常写入、失败块不受影响。

### 与 round 1 相比观察到的行为变化（按当前候选基线实测）

1. **规则 ③ 口径已放宽**：页面**没有 `role=body` 的 text/table 块**时 `bodyAvgChars` 记 0 并命中规则 ③（round 1 时该情形四条规则全不命中）。真实样本可复现：生理学第 7 页（纯图、面积 0.1414、无 title、页号 > 3）现在命中规则 ③，`candidateCount` 由 6 增至 **7**。
2. **放宽的副作用（验收方探针复现）**：任何「无正文块」的页面上的**任意小图**都会成为候选——「只有 title、面积 0.02、页 9」与「正文块全是空白（trim 后为空）、面积 0.02、页 9」均命中规则 ③。
3. **调用量实测未超限**：放宽后 5 份真实 PPTX 的候选数为 67 / 47 / 16 / 7 / 28，均 < 120（见 §六 AC2）。
4. **测试规模**：`vlm-trigger.test.ts` 仍为恰好 8 条正反用例（与 `docs/handoff.md` §五 记载一致）；放宽口径的守卫放在 `vlm-caption.test.ts`，该文件由 round 1 的 9 条增至 **10 条**；docparse 单测总数由 153 增至 154。
5. **规格文本未同步**：`examgraph.md` §5.3 仍写「③ 该页的正文块全部是短标签（平均 < 6 字）」，未写入「无正文块按平均 0 字」的口径；该口径只记在 `docs/handoff.md` §五（未提交改动）。

### 覆盖充分性判断（不只看文件名）

- 强项：AC1 的期望值由验收方按 §5.3 独立推出（22 行，含精确面积边界与优先级）；AC2 的期望集合由验收方独立排序算出（不复用 `selectCaptionCandidates`），并额外覆盖「并列恰在 120/121 边界」与 5 份真实样本；AC4 在真实样本上覆盖四类失败路径而非只靠合成页。
- 不足 1：AC3 完全未执行（BLOCKED），「caption 与 keyTerms 的真实质量」本轮无任何证据。
- 不足 2：AC1 的 8 条用例只覆盖「有正文块」的情形，「无正文块命中 ③」只在 `vlm-caption.test.ts` 有 1 条守卫，`vlm-trigger` 的 8 条正反用例**不覆盖**该分支（这是 `docs/handoff.md` 记录的刻意选择，不是缺陷，但 AC1 的 check 命令本身覆盖不到新口径）。
- 不足 3：AC2 的 120 上限在真实样本上未被触发（最大候选数 67），真实上限行为只有合成数据证据。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node v22.20.0 / pnpm 11.1.3 / tsx v4.23.15。以下命令逐条可复制执行；探针脚本一律写到 `$env:TEMP`（`C:\Users\lx8nb\AppData\Local\Temp`），不写入仓库。**探针脚本原文见本报告「附录 A」**（由本轮实际执行的 `%TEMP%` 文件原样追加）。

```powershell
# 0) 确认基线与待验收工作区
cd H:/ExamGraph/.worktrees/parse-05-10
git rev-parse HEAD
git status --porcelain

# 1) AC1 —— check 指定命令（8 条正反用例）
pnpm --filter @examgraph/docparse test -- vlm-trigger

# 1b) AC1 —— 同一测试文件的逐条用例名（证明四条规则各有一正一反）
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-trigger --reporter=verbose

# 2) AC1 —— 验收方独立边界探针（22 行：阈值 / 优先级 / 非 image / 无 bbox / 新口径）
pnpm exec tsx "$env:TEMP\parse10-r2-ac1.ts"

# 3) AC2 —— 验收方独立 200 候选 / 并列边界 / 不足上限 / 无候选 / limit / 多文档观察
pnpm exec tsx "$env:TEMP\parse10-r2-ac2.ts"

# 4) AC2 —— 真实 5 份 PPTX 的候选数与上限复核
pnpm exec tsx "$env:TEMP\parse10-r2-ac2-real.ts"

# 5) AC2 —— 开发者用例（同一文件内还含 AC4 用例名，AC4 的证据另见步骤 7）
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-caption --reporter=verbose

# 6) AC3 —— 样本集普查（唯一可执行部分；真实 vision 调用本轮未执行，见 §三）
pnpm exec tsx "$env:TEMP\parse10-r2-ac3-census.ts"

# 7) AC4 —— 真实生理学样本失败注入（抛错 / 超时 / 空 caption / 部分失败）
pnpm exec tsx "$env:TEMP\parse10-r2-ac4.ts"

# 8) 批次附加检查（全量，输出重定向到临时文件后阅读）
$env:NO_COLOR='1'; pnpm verify > "$env:TEMP\parse10-r2-verify.log" 2>&1; "VERIFY_EXIT=$LASTEXITCODE"

# 9) 公开契约 / 密钥 / 边界抽查
git status --porcelain -- packages/schema/src apps packages/engine packages/agent packages/media
git diff --stat -- packages/schema/src
git diff -- packages/docparse/src/index.ts package.json packages/docparse/package.json
```

**复现稳定性**：AC1 / AC2 / AC4 每次必现（纯函数 + 确定性输入；AC4 的超时路径用 `timeoutMs: 30/200` 的确定性降级）。AC3 的样本集普查每次必现；真实 vision 调用本轮未执行，无法给出稳定性。

**最小复现数据**：`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（AC3 普查与 AC4）；AC1 / AC2 的合成部分为代码内构造的 `DocPage`，无外部数据依赖；AC2 真实样本部分另用 `computer-networks/01-overview.pptx`、`probability/lecture-1-4-classical-model.pptx`、`microeconomics/friberg-supply-and-demand.pptx`、`discrete-math/10-groups-and-rings.pptx`。

## 五、解决方案

**解除 AC3 阻塞（必须先做，否则 PARSE-10 不能归档）**

- **方案 A（推荐）**：补样本 + 接线真实 vision 后开 round 3
  - 改动内容：① 向 `data/fixtures/pptx/` 补一份**授权清晰**的解剖图样本集，使「独立解剖图」≥10 幅（按内容 SHA 去重），并在 `manifest.json` 登记（建议新增 `captionSamples` 字段，避免动既有 8 门守卫）；② 由 AGENT-02 提供真实 vision provider（或由负责人显式授权本环境使用某个 provider 密钥做验收调用）；③ 补 `scripts/parse10-caption-quality.ts`，按「本课 / 全体」两组分别输出分母、实际调用数、非空 caption 数、`keyTerms.length ≥ 2` 数与通过率
  - 涉及文件：`data/fixtures/pptx/<新样本>/`、`data/fixtures/pptx/manifest.json`、`scripts/parse10-caption-quality.ts`（新增）、`packages/agent`（AGENT-02）
  - 回归风险：新增 manifest 字段需同步 `scripts/track01-manifest.test.ts`；真实 vision 调用有成本与速率限制，需按 §5.9 的 `p-limit(4)` 与退避；`captionImages` 目前**串行**调用，120 次 × 20 s 超时上限的最坏耗时需评估
  - 预计工作量：样本 2 小时 + 脚本 1.5 小时（不含 AGENT-02）
  - 验收复跑清单：AC3（全部）、AC2（在 >120 候选的真实样本上复核上限）、AC4（真实 provider 失败注入）
- **方案 B（需负责人裁决）**：把 AC3 拆成「AC3a 规范/脚本完备（机器可判）」+「AC3b 真实图注质量（需 provider 与样本）」，本轮只判 AC3a
  - 涉及文件：`feature_list.json`（PARSE-10 acceptance 拆分）
  - 回归风险：与 `qa_template.md` §3.5 的拆分口径一致，但需负责人确认
  - 预计工作量：0.5 小时（改清单）+ round 3 复验

**建议（不影响本轮判定）**

- 改动文件：`examgraph.md` §5.3（规则 ③ 与「全篇无文本 → 强制走 VLM 图注」行）、`docs/handoff.md` §十一
- 改动内容：把「无正文块按平均 0 字命中 ③」写进 §5.3 文本，并明确「纯图片课件的文档级强制图注」是否仍需单独实现（放宽 ③ 后纯图页基本都会命中）
- 回归风险：仅文档；若改为按 docId 分组限流（见 §八 疑问 3），需同步 `captionImages` 并复跑 AC2
- 预计工作量：0.5 小时（文档）

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-trigger
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-trigger --reporter=verbose
pnpm exec tsx "$env:TEMP\parse10-r2-ac1.ts"   # 脚本原文见附录 A-1
```

**真实输出（check 指定命令）**

```text
$ vitest run "vlm-trigger"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 4ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  14:31:33
   Duration  399ms (import 59%, transform 21%, worker 14%, tests 5%)
```

**真实输出（逐条用例名，证明四条规则各有一正一反）**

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
   Start at  14:31:35
   Duration  397ms (import 60%, transform 20%, worker 15%, tests 5%)
```

**真实输出（验收方独立边界探针，22 行）**

```text
{
  "rows": [
    "{\"name\":\"① 正 textOnPage=79 area=0.26(0.52x0.5)\",\"stats\":{\"textOnPage\":79,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":79},\"area\":0.26,\"rule\":1,\"expected\":1,\"match\":true}",
    "{\"name\":\"① 反 textOnPage=80 area=0.26\",\"stats\":{\"textOnPage\":80,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":80},\"area\":0.26,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"① 反 area 恰 0.25 (0.5x0.5)\",\"stats\":{\"textOnPage\":79,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":79},\"area\":0.25,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"① 正 area 0.25000005\",\"stats\":{\"textOnPage\":79,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":79},\"area\":0.25000005,\"rule\":1,\"expected\":1,\"match\":true}",
    "{\"name\":\"② 正 title + area 0.15000005\",\"stats\":{\"textOnPage\":202,\"hasTitle\":true,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.15000005,\"rule\":2,\"expected\":2,\"match\":true}",
    "{\"name\":\"② 反 area 恰 0.15 (0.3x0.5)\",\"stats\":{\"textOnPage\":202,\"hasTitle\":true,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.15,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"② 反 无 title + area 0.2\",\"stats\":{\"textOnPage\":200,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.2,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"③ 正 20 块 x 5 字 (textOnPage=100)\",\"stats\":{\"textOnPage\":100,\"hasTitle\":false,\"bodyBlockCount\":20,\"bodyAvgChars\":5},\"area\":0.1,\"rule\":3,\"expected\":3,\"match\":true}",
    "{\"name\":\"③ 反 20 块 x 6 字 (平均恰 6)\",\"stats\":{\"textOnPage\":120,\"hasTitle\":false,\"bodyBlockCount\":20,\"bodyAvgChars\":6},\"area\":0.1,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"③ 正 混合块平均 5.5 (10 块 x 5 + 10 块 x 6)\",\"stats\":{\"textOnPage\":110,\"hasTitle\":false,\"bodyBlockCount\":20,\"bodyAvgChars\":5.5},\"area\":0.1,\"rule\":3,\"expected\":3,\"match\":true}",
    "{\"name\":\"③ 正 无正文块（纯图页，页 7，area 0.14）\",\"stats\":{\"textOnPage\":0,\"hasTitle\":false,\"bodyBlockCount\":0,\"bodyAvgChars\":0},\"area\":0.14,\"rule\":3,\"expected\":3,\"match\":true}",
    "{\"name\":\"③ 正 只有 title 没有正文块（页 9，area 0.02）\",\"stats\":{\"textOnPage\":2,\"hasTitle\":true,\"bodyBlockCount\":0,\"bodyAvgChars\":0},\"area\":0.020000000000000004,\"rule\":3,\"expected\":3,\"match\":true}",
    "{\"name\":\"③ 正 正文块全是空白（trim 后为空）\",\"stats\":{\"textOnPage\":3,\"hasTitle\":false,\"bodyBlockCount\":0,\"bodyAvgChars\":0},\"area\":0.020000000000000004,\"rule\":3,\"expected\":3,\"match\":true}",
    "{\"name\":\"③ 反 正文平均 6.5（table+text 混合计入）\",\"stats\":{\"textOnPage\":12,\"hasTitle\":false,\"bodyBlockCount\":2,\"bodyAvgChars\":6.5},\"area\":0.020000000000000004,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"④ 正 第 3 页\",\"stats\":{\"textOnPage\":200,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.05,\"rule\":4,\"expected\":4,\"match\":true}",
    "{\"name\":\"④ 反 第 4 页\",\"stats\":{\"textOnPage\":200,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.05,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"优先级 ① 压过 ②③④\",\"stats\":{\"textOnPage\":1,\"hasTitle\":true,\"bodyBlockCount\":0,\"bodyAvgChars\":0},\"area\":0.3,\"rule\":1,\"expected\":1,\"match\":true}",
    "{\"name\":\"优先级 ② 压过 ③④\",\"stats\":{\"textOnPage\":201,\"hasTitle\":true,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.2,\"rule\":2,\"expected\":2,\"match\":true}",
    "{\"name\":\"优先级 ③ 压过 ④（40 块 x 4 字，页 2）\",\"stats\":{\"textOnPage\":160,\"hasTitle\":false,\"bodyBlockCount\":40,\"bodyAvgChars\":4},\"area\":0.05,\"rule\":3,\"expected\":3,\"match\":true}",
    "{\"name\":\"优先级 ④ 兜底\",\"stats\":{\"textOnPage\":200,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":200},\"area\":0.05,\"rule\":4,\"expected\":4,\"match\":true}",
    "{\"name\":\"非 image 块（text）不触发\",\"stats\":{\"textOnPage\":10,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":10},\"area\":0.05,\"rule\":null,\"expected\":null,\"match\":true}",
    "{\"name\":\"image 无 bbox（area 0）+ 正文平均 50 + 页 5\",\"stats\":{\"textOnPage\":50,\"hasTitle\":false,\"bodyBlockCount\":1,\"bodyAvgChars\":50},\"area\":0,\"rule\":null,\"expected\":null,\"match\":true}"
  ],
  "allMatch": true,
  "mismatches": [],
  "statsOfMixedPage": {
    "textOnPage": 4,
    "hasTitle": true,
    "bodyBlockCount": 2,
    "bodyAvgChars": 2
  },
  "expectedStats": {
    "textOnPage": 4,
    "hasTitle": true,
    "bodyBlockCount": 2,
    "bodyAvgChars": 2
  },
  "reversedBboxArea": 0.25,
  "matchTriggerDirect": 1
}
```

**判定**：PASS（check 指定命令 8 条通过且四条规则各有一正一反；验收方 22 行独立探针 `allMatch: true`，阈值、优先级、非 image 块、无 bbox 与统计口径均与 §5.3 及 `docs/handoff.md` §五 的 2026-12-10 裁决一致）

### AC2

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r2-ac2.ts"        # 脚本原文见附录 A-2
pnpm exec tsx "$env:TEMP\parse10-r2-ac2-real.ts"   # 脚本原文见附录 A-3
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- vlm-caption --reporter=verbose
```

**真实输出（验收方独立 200 候选 / 并列边界 / 不足上限 / 无候选 / limit / 多文档）**

```text
{
  "A": {
    "limit": 120,
    "candidateCount": 200,
    "allCandidatesAreRule1": true,
    "distinctKeys": 195,
    "calls": 120,
    "resultsRecords": 120,
    "expectedEqualsActual": true,
    "expectedFirst3": [
      "dA:101:img-p101",
      "dA:102:img-p102",
      "dA:103:img-p103"
    ],
    "actualFirst3": [
      "dA:101:img-p101",
      "dA:102:img-p102",
      "dA:103:img-p103"
    ],
    "captionedBlocks": 120,
    "uncaptionedBlocks": 80,
    "callOrderIsDocumentOrder": true,
    "allOk": true,
    "selectedPagesSample": [
      48,
      56,
      59,
      64,
      67,
      69,
      70,
      72,
      75,
      77
    ]
  },
  "B": {
    "candidateCount": 121,
    "calls": 120,
    "calledP1": true,
    "calledP2": false,
    "expectedByIndependentSort": true,
    "note": "p3..p121 的 key 更大（0.9..36.3），p1/p2 并列 0.6 争第 120 名；blockId 升序应选 img-p1"
  },
  "C": {
    "candidateCount": 50,
    "calls": 50,
    "calledNonCandidates": 0,
    "captionedBlocks": 50
  },
  "D": {
    "candidateCount": 0,
    "calls": 0,
    "results": 0,
    "pagesUnchanged": true
  },
  "E": {
    "candidateCount": 200,
    "calls": 10
  },
  "F": {
    "candidateCount": 200,
    "calls": 120,
    "callsFromCourseX": 60,
    "callsFromCourseY": 60,
    "note": "观察项：captionImages 的 120 上限按单次调用（pages 数组）计，不按 docId 分组"
  }
}
```

**真实输出（真实 5 份 PPTX 的候选数与上限复核）**

```text
{
  "limit": 120,
  "rows": [
    {
      "sample": "computer-networks/01-overview.pptx",
      "pages": 144,
      "imageBlocks": 115,
      "candidateCount": 67,
      "candidatesByRule": {
        "rule3": 65,
        "rule2": 2
      },
      "calls": 67,
      "cappedAt120": false,
      "expectedEqualsActual": true,
      "captionedBlocks": 67
    },
    {
      "sample": "probability/lecture-1-4-classical-model.pptx",
      "pages": 39,
      "imageBlocks": 93,
      "candidateCount": 47,
      "candidatesByRule": {
        "rule4": 2,
        "rule3": 44,
        "rule2": 1
      },
      "calls": 47,
      "cappedAt120": false,
      "expectedEqualsActual": true,
      "captionedBlocks": 47
    },
    {
      "sample": "microeconomics/friberg-supply-and-demand.pptx",
      "pages": 12,
      "imageBlocks": 16,
      "candidateCount": 16,
      "candidatesByRule": {
        "rule2": 16
      },
      "calls": 16,
      "cappedAt120": false,
      "expectedEqualsActual": true,
      "captionedBlocks": 16
    },
    {
      "sample": "physiology/phyl142l-heart-circulation.pptx",
      "pages": 13,
      "imageBlocks": 7,
      "candidateCount": 7,
      "candidatesByRule": {
        "rule2": 1,
        "rule1": 5,
        "rule3": 1
      },
      "calls": 7,
      "cappedAt120": false,
      "expectedEqualsActual": true,
      "captionedBlocks": 7
    },
    {
      "sample": "discrete-math/10-groups-and-rings.pptx",
      "pages": 75,
      "imageBlocks": 45,
      "candidateCount": 28,
      "candidatesByRule": {
        "rule1": 9,
        "rule3": 7,
        "rule2": 12
      },
      "calls": 28,
      "cappedAt120": false,
      "expectedEqualsActual": true,
      "captionedBlocks": 28
    }
  ]
}
```

**真实输出（开发者用例；同一文件内还包含 AC4 用例名，AC4 的证据见 §六 AC4，不以本段作为 AC4 证据）**

```text
$ vitest run "vlm-caption" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse

 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 200 张均满足触发条件的候选图只调用排名前 120 的那些 5ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 候选不足上限时只调用合格候选，不触发的不调用 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 没有候选时不调用 vision，页面原样返回 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 页面没有正文块时按平均 0 字命中规则 ③（无 title、面积小、非前 3 页） 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC2 —— 单课 120 次上限与优先级筛选 > 并列时按 blockId 升序取前 limit 个 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > vision 抛错时保留 image 块、caption 省略、整页通过 schema 校验 4ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > 超时时同样降级，不伪造 caption 23ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > caption 为空视为失败，不写入任何字段 0ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > 成功时写入 caption / keyTerms / latex，type 只进结果列表 2ms
 ✓ src/__tests__/vlm-caption.test.ts > PARSE-10 AC4 —— 图注失败与降级 > 不提供 latex 时不写 latex 字段 0ms

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  14:30:37
   Duration  699ms (import 70%, transform 17%, tests 10%, worker 3%)
```

**判定**：PASS（200 张均满足触发条件的候选图 → 实际调用 120 次且集合与验收方独立计算的前 120 完全一致；并列边界按 blockId 升序；不足上限只取合格候选；无候选 0 次且页面原样；真实样本候选数均未超 120 且调用集合与独立计算一致）

### AC3

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r2-ac3-census.ts"   # 脚本原文见附录 A-4
# 真实 vision 调用：未执行（见 §三 阻塞点 2）
```

**真实输出（样本集普查）**

```text
{
  "physiology": {
    "file": "H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx",
    "fileBytes": 910740,
    "pages": 13,
    "imageBlockCount": 7,
    "manifestImageOnlyPages": [
      3,
      5,
      7,
      8,
      10,
      12
    ],
    "actualImageOnlyPages": [
      3,
      5,
      7,
      8,
      10,
      12
    ],
    "mediaFiles": 6,
    "uniqueMediaBySha": 6,
    "media": [
      {
        "path": "ppt/media/image1.png",
        "bytes": 71956,
        "sha": "81dd8bf54c02b3d1"
      },
      {
        "path": "ppt/media/image2.png",
        "bytes": 141620,
        "sha": "c7e8477933cc51f9"
      },
      {
        "path": "ppt/media/image3.png",
        "bytes": 312631,
        "sha": "db333eaffbfd721c"
      },
      {
        "path": "ppt/media/image4.png",
        "bytes": 124164,
        "sha": "ae010f40d4cecd15"
      },
      {
        "path": "ppt/media/image5.png",
        "bytes": 86724,
        "sha": "aa93c978d10bafff"
      },
      {
        "path": "ppt/media/image6.png",
        "bytes": 113316,
        "sha": "a3a34aee5a77a0db"
      }
    ],
    "mediaBySlide": [
      {
        "page": 1,
        "media": [
          "ppt/media/image1.png"
        ]
      },
      {
        "page": 2,
        "media": []
      },
      {
        "page": 3,
        "media": [
          "ppt/media/image1.png"
        ]
      },
      {
        "page": 4,
        "media": []
      },
      {
        "page": 5,
        "media": [
          "ppt/media/image2.png"
        ]
      },
      {
        "page": 6,
        "media": []
      },
      {
        "page": 7,
        "media": [
          "ppt/media/image3.png"
        ]
      },
      {
        "page": 8,
        "media": [
          "ppt/media/image4.png"
        ]
      },
      {
        "page": 9,
        "media": []
      },
      {
        "page": 10,
        "media": [
          "ppt/media/image5.png"
        ]
      },
      {
        "page": 11,
        "media": []
      },
      {
        "page": 12,
        "media": [
          "ppt/media/image6.png"
        ]
      },
      {
        "page": 13,
        "media": []
      }
    ],
    "mediaOnImageOnlyPages": [
      "ppt/media/image1.png",
      "ppt/media/image2.png",
      "ppt/media/image3.png",
      "ppt/media/image4.png",
      "ppt/media/image5.png",
      "ppt/media/image6.png"
    ],
    "uniqueShaOnImageOnlyPages": 6,
    "pageRows": [
      {
        "page": 1,
        "textOnPage": 207,
        "hasTitle": true,
        "bodyBlockCount": 3,
        "bodyAvgChars": 62,
        "imageBlocks": 1,
        "imageOnly": false
      },
      {
        "page": 2,
        "textOnPage": 490,
        "hasTitle": true,
        "bodyBlockCount": 9,
        "bodyAvgChars": 51.333333333333336,
        "imageBlocks": 0,
        "imageOnly": false
      },
      {
        "page": 3,
        "textOnPage": 0,
        "hasTitle": false,
        "bodyBlockCount": 0,
        "bodyAvgChars": 0,
        "imageBlocks": 1,
        "imageOnly": true
      },
      {
        "page": 4,
        "textOnPage": 345,
        "hasTitle": true,
        "bodyBlockCount": 7,
        "bodyAvgChars": 46.142857142857146,
        "imageBlocks": 0,
        "imageOnly": false
      },
      {
        "page": 5,
        "textOnPage": 0,
        "hasTitle": false,
        "bodyBlockCount": 0,
        "bodyAvgChars": 0,
        "imageBlocks": 1,
        "imageOnly": true
      },
      {
        "page": 6,
        "textOnPage": 407,
        "hasTitle": true,
        "bodyBlockCount": 7,
        "bodyAvgChars": 53.42857142857143,
        "imageBlocks": 0,
        "imageOnly": false
      },
      {
        "page": 7,
        "textOnPage": 0,
        "hasTitle": false,
        "bodyBlockCount": 0,
        "bodyAvgChars": 0,
        "imageBlocks": 1,
        "imageOnly": true
      },
      {
        "page": 8,
        "textOnPage": 0,
        "hasTitle": false,
        "bodyBlockCount": 0,
        "bodyAvgChars": 0,
        "imageBlocks": 1,
        "imageOnly": true
      },
      {
        "page": 9,
        "textOnPage": 425,
        "hasTitle": true,
        "bodyBlockCount": 7,
        "bodyAvgChars": 57.57142857142857,
        "imageBlocks": 0,
        "imageOnly": false
      },
      {
        "page": 10,
        "textOnPage": 0,
        "hasTitle": false,
        "bodyBlockCount": 0,
        "bodyAvgChars": 0,
        "imageBlocks": 1,
        "imageOnly": true
      },
      {
        "page": 11,
        "textOnPage": 515,
        "hasTitle": true,
        "bodyBlockCount": 9,
        "bodyAvgChars": 54.111111111111114,
        "imageBlocks": 0,
        "imageOnly": false
      },
      {
        "page": 12,
        "textOnPage": 0,
        "hasTitle": false,
        "bodyBlockCount": 0,
        "bodyAvgChars": 0,
        "imageBlocks": 1,
        "imageOnly": true
      },
      {
        "page": 13,
        "textOnPage": 540,
        "hasTitle": true,
        "bodyBlockCount": 9,
        "bodyAvgChars": 56.55555555555556,
        "imageBlocks": 0,
        "imageOnly": false
      }
    ],
    "captionCandidates": [
      {
        "page": 1,
        "blockId": "sp3",
        "area": 0.2764,
        "rule": 2
      },
      {
        "page": 3,
        "blockId": "sp2",
        "area": 0.3631,
        "rule": 1
      },
      {
        "page": 5,
        "blockId": "sp2",
        "area": 0.5948,
        "rule": 1
      },
      {
        "page": 7,
        "blockId": "sp2",
        "area": 0.1414,
        "rule": 3
      },
      {
        "page": 8,
        "blockId": "sp2",
        "area": 0.4219,
        "rule": 1
      },
      {
        "page": 10,
        "blockId": "sp2",
        "area": 0.3981,
        "rule": 1
      },
      {
        "page": 12,
        "blockId": "sp2",
        "area": 0.3964,
        "rule": 1
      }
    ],
    "candidateCount": 7
  },
  "sampleInventory": [
    {
      "sample": "computer-networks/01-overview.pptx",
      "mediaFiles": 14,
      "uniqueBySha": 14
    },
    {
      "sample": "probability/lecture-1-4-classical-model.pptx",
      "mediaFiles": 100,
      "uniqueBySha": 100
    },
    {
      "sample": "microeconomics/friberg-supply-and-demand.pptx",
      "mediaFiles": 16,
      "uniqueBySha": 16
    },
    {
      "sample": "physiology/phyl142l-heart-circulation.pptx",
      "mediaFiles": 6,
      "uniqueBySha": 6
    },
    {
      "sample": "discrete-math/10-groups-and-rings.pptx",
      "mediaFiles": 69,
      "uniqueBySha": 69
    }
  ],
  "standaloneImageFilesInFixtures": [],
  "scriptsMatchingParse10OrCaption": [],
  "allScripts": [
    "check-boundaries.test.ts",
    "check-boundaries.ts",
    "check-strict.ts",
    "db-check.ts",
    "db-migrate.ts",
    "db-partitions.ts",
    "db-reset.ts",
    "export-json-schema.test.ts",
    "export-json-schema.ts",
    "lib",
    "make-fixtures.ts",
    "parse01-baseline.ts",
    "parse03-metrics.test.ts",
    "parse03-truth.ts",
    "parse05-formula-recall.test.ts",
    "parse05-formula-recall.ts",
    "parse07-real-samples.test.ts",
    "track01-kappa.ts",
    "track01-manifest.test.ts",
    "verify-libreoffice.ts",
    "verify-s3.ts"
  ],
  "agentSrcFiles": [
    "index.test.ts",
    "index.ts"
  ],
  "envPresence": {
    "DASHSCOPE_API_KEY": true,
    "OPENAI_API_KEY": false,
    "ARK_API_KEY": false,
    "GEMINI_API_KEY": false,
    "ANTHROPIC_API_KEY": false,
    "AZURE_OPENAI_API_KEY": false,
    "MOONSHOT_API_KEY": false,
    "ZHIPUAI_API_KEY": false
  },
  "visionCallAttempted": false
}
```

**判定**：**BLOCKED**（本课组可清点但只有 6 幅独立图；「至少 10 幅独立解剖图」的全体组在仓库内不存在；真实 vision 调用未获授权无法执行。`feature_list.json` 的 evidence 明确允许「样本或服务不足时记录阻塞」）

### AC4

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
pnpm exec tsx "$env:TEMP\parse10-r2-ac4.ts"   # 脚本原文见附录 A-5
```

**真实输出（真实生理学样本上的四类失败注入）**

```text
{
  "throwAll": {
    "pages": 13,
    "candidateCount": 7,
    "callsAttempted": 7,
    "statuses": [
      "failed"
    ],
    "pageSchemaErrors": [],
    "blockSchemaErrors": [],
    "imageBlocksRetained": 7,
    "images": [
      {
        "page": 1,
        "id": "sp3",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      },
      {
        "page": 3,
        "id": "sp2",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      },
      {
        "page": 5,
        "id": "sp2",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      },
      {
        "page": 7,
        "id": "sp2",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      },
      {
        "page": 8,
        "id": "sp2",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      },
      {
        "page": 10,
        "id": "sp2",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      },
      {
        "page": 12,
        "id": "sp2",
        "hasBbox": true,
        "caption": null,
        "keyTerms": null,
        "latex": null,
        "hasCaptionKey": false,
        "hasKeyTermsKey": false,
        "hasLatexKey": false
      }
    ],
    "blocksWithCaptionKeyTermsOrLatex": 0,
    "allBlocksUnchanged": true,
    "inputPagesNotMutated": true,
    "sampleMessages": [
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
      }
    ]
  },
  "timeoutAll": {
    "candidateCount": 7,
    "callsAttempted": 7,
    "statuses": [
      "timeout"
    ],
    "pageSchemaErrors": [],
    "blockSchemaErrors": [],
    "imageBlocksRetained": 7,
    "blocksWithCaption": 0
  },
  "emptyCaption": {
    "statuses": [
      "failed"
    ],
    "pageSchemaErrors": [],
    "blockSchemaErrors": [],
    "blocksWithCaptionKeyTermsOrLatex": 0,
    "messages": [
      "vision 返回的 caption 为空"
    ]
  },
  "partial": {
    "candidateCount": 7,
    "statuses": [
      "1:sp3:ok",
      "3:sp2:failed",
      "5:sp2:failed",
      "7:sp2:failed",
      "8:sp2:failed",
      "10:sp2:failed",
      "12:sp2:failed"
    ],
    "pageSchemaErrors": [],
    "blockSchemaErrors": [],
    "imagesWithCaption": [
      {
        "page": 1,
        "id": "sp3",
        "caption": "心脏解剖示意图",
        "keyTerms": [
          "心房",
          "心室"
        ],
        "latex": "x^2"
      }
    ],
    "imagesWithoutCaption": [
      "3:sp2",
      "5:sp2",
      "7:sp2",
      "8:sp2",
      "10:sp2",
      "12:sp2"
    ],
    "typeOnlyInResults": [
      {
        "blockId": "sp3",
        "type": "anatomy"
      }
    ],
    "typeWrittenToBlock": 0
  }
}
```

**判定**：PASS（image 块仍在且可引用（带 bbox）、`caption`/`keyTerms`/`latex` 三个可选字段省略（连键都不存在）、同页其他块完整、整页与逐块均通过 schema；部分失败只影响自身）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS（退出码 0）** | 见下方「`pnpm verify` 全量原文」。执行方式：`$env:NO_COLOR='1'; pnpm verify > "$env:TEMP\parse10-r2-verify.log" 2>&1; "VERIFY_EXIT=$LASTEXITCODE"` → `VERIFY_EXIT=0`，日志 17,297 字节。**说明**：本轮首次以后台方式启动 `pnpm verify`，其 stdout 未能取回（与 round 1 同类情况），因此**不引用该次运行**，以随后前台重定向复跑的完整日志与退出码为准。 |
| 本 feature 的公开契约 | PASS | `git status --porcelain -- packages/schema/src apps packages/engine packages/agent packages/media` → **空输出**（schema 源、apps、engine、agent、media 均无改动）；`git diff --stat -- packages/schema/src` → **空输出**。`caption`/`keyTerms`/`latex` 是既有 `DocBlock` 可选字段（`packages/schema/src/doc.ts`），本批未改 schema；模型返回的 `type` **只进 `captionImages` 的结果列表、不写入 DocBlock**（AC4 探针 `typeWrittenToBlock: 0`），未扩契约。`packages/docparse/src/index.ts` 的 diff **只新增导出**（PARSE-05 与 PARSE-10 两段），无删除、无签名变更。根 `package.json` 仅新增 `parse05:recall` 脚本；无 API 路径变化（`apps/*` 未改动）。 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries` → 「合计：51 个文件，0 处违规（允许范围：0）」（`packages/docparse` 扫描 36 个源文件、命中 0 处）。另对 `packages/docparse/src` 全量检索 `node:|from 'fs'|require\(` → 仅命中注释文本（`vision.ts` 第 4 行说明「不得依赖 node:*」、`testing/pptx-builder.ts` 第 8/11 行说明）与名为 `node` 的函数参数，无任何 Node 内置模块导入。 |
| 无密钥入库 | PASS | 全仓检索（尊重 `.gitignore`）`sk-[A-Za-z0-9]{16,}|Bearer [A-Za-z0-9._-]{20,}|(api[_-]?key|secret|token|password)\s*[:=]\s*['"][^'"]{8,}`（忽略大小写）→ **No matches found**。对 `packages/` 检索 `process\.env|DASHSCOPE|OPENAI_API_KEY|apiKey` → 仅 1 处命中：`packages/db/drizzle.config.ts:19` 的 `process.env['DATABASE_URL']`（既有代码，与本批无关）。 |
| 新增依赖报审 | 需负责人确认（非本轮范围） | `packages/docparse/package.json` 的 diff 仅新增 `"katex": "0.19.1"`（devDependencies），`pnpm-lock.yaml` 同步；`docs/upstream-reuse.md` 与 `docs/handoff.md` §五 记为「2026-12-10 负责人批准」，该声明由开发方写入，验收方无法独立核验。katex 属 PARSE-05 范围，本轮不在验收范围，仅作记录。 |

### `pnpm verify` 全量原文（同基线，前台复跑）

**执行命令**

```powershell
cd H:/ExamGraph/.worktrees/parse-05-10
$env:NO_COLOR='1'; pnpm verify > "$env:TEMP\parse10-r2-verify.log" 2>&1; "VERIFY_EXIT=$LASTEXITCODE"
```

**真实输出**（`$env:TEMP\parse10-r2-verify.log` 全文）

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck: Done
packages/db typecheck: Done
apps/web typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/schema
packages/schema test:  ✓ src/__tests__/negative.test.ts (39 tests) 29ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (42 tests) 38ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  14:25:00
packages/schema test:    Duration  797ms (import 77%, transform 12%, tests 8%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/apps/web
packages/engine test:  ✓ src/index.test.ts (1 test) 3ms
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  14:25:01
packages/engine test:    Duration  1.80s (import 76%, worker 14%, transform 9%, tests 1%)
packages/engine test: Done
packages/media test$ vitest run
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 181ms
packages/docparse test:  ✓ src/__tests__/pdf-title-inference.test.ts (2 tests) 4ms
packages/docparse test:  ✓ src/__tests__/pdf.test.ts (11 tests) 11ms
packages/docparse test:  ✓ src/__tests__/mismatch.test.ts (7 tests) 4ms
packages/docparse test:  ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 6ms
packages/docparse test:  ✓ src/__tests__/image.test.ts (2 tests) 9ms
packages/docparse test:  ✓ src/__tests__/formula-latex-render.test.ts (3 tests) 56ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 140ms
packages/docparse test:  ✓ src/index.test.ts (1 test) 4ms
packages/docparse test:  ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 111ms
packages/docparse test:  ✓ src/__tests__/pptx-formula.test.ts (16 tests) 167ms
packages/docparse test:  ✓ src/__tests__/pptx-reading-order.test.ts (13 tests) 150ms
packages/docparse test:  ✓ src/__tests__/pptx-shapes.test.ts (24 tests) 192ms
packages/docparse test:  ✓ src/__tests__/vlm-caption.test.ts (10 tests) 51ms
packages/docparse test:  Test Files  14 passed (14)
packages/docparse test:       Tests  154 passed (154)
packages/docparse test:    Start at  14:25:01
packages/docparse test:    Duration  3.06s (import 67%, transform 18%, tests 9%, worker 6%)
packages/docparse test: Done
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 9ms
packages/media test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 2ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  14:25:05
packages/media test:    Duration  507ms (import 64%, transform 18%, worker 16%, tests 2%)
packages/media test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1533ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  14:25:01
packages/db test:    Duration  4.95s (import 66%, tests 28%, transform 4%, worker 3%)
packages/db test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 21ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  14:25:03
apps/web test:    Duration  4.89s (environment 82%, import 16%, transform 1%, tests 1%)
apps/web test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/packages/eval
packages/agent test:  ✓ src/index.test.ts (1 test) 2ms
packages/eval test:  ✓ src/index.test.ts (1 test) 2ms
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  14:25:09
packages/agent test:    Duration  471ms (import 66%, worker 16%, transform 15%, tests 3%)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  14:25:09
packages/eval test:    Duration  472ms (import 65%, transform 16%, worker 16%, tests 3%)
packages/agent test: Done
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10/apps/api
apps/api test:  ✓ src/adapters/pdfjs.test.ts (2 tests) 5ms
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
apps/api test:  ✓ src/adapters/pdf-title.test.ts (9 tests) 293ms
apps/api test:  ✓ src/db.test.ts (2 tests) 4ms
apps/api test: {"level":30,"time":1796883912628,"pid":24244,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796883912631,"pid":24244,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.088600000000042,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 612ms
apps/api test:    ✓ GET /health (1)
apps/api test:      ✓ 返回规格 §7.1 约定的 { status, version } 609ms
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  15 passed (15)
apps/api test:    Start at  14:25:10
apps/api test:    Duration  1.89s (import 65%, tests 28%, transform 6%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph/.worktrees/parse-05-10

 ✓ scripts/check-boundaries.test.ts (11 tests) 123ms
stdout | scripts/track01-manifest.test.ts > PARSE-05 formulaSamples > discrete-math：登记的 m:oMath 清点与独立枚举器一致
[PARSE-05] discrete-math: m:oMath 出现 41 / 真值 41

 ✓ scripts/track01-manifest.test.ts (30 tests) 281ms
stdout | scripts/parse05-formula-recall.test.ts > PARSE-05 AC1 —— 真实 OMML 课件 > discrete-math：真值 > 0、解析块全部命中真值、召回率 ≥ 80%
[PARSE-05] discrete-math: 页 75 / m:oMath 出现 41（Fallback 0）/ 真值 41 / 解析 41 / 匹配 41 / 召回 100.0%

 ✓ scripts/parse05-formula-recall.test.ts (1 test) 956ms
   ✓ PARSE-05 AC1 —— 真实 OMML 课件 (1)
     ✓ discrete-math：真值 > 0、解析块全部命中真值、召回率 ≥ 80% 955ms
stdout | scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1
[PARSE-07] samples=4 pages=208 locatedBlocks=1709

 ✓ scripts/parse07-real-samples.test.ts (1 test) 2668ms
   ✓ PARSE-07 AC1 —— 真实 PPTX 全样本 (1)
     ✓ 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 2667ms
stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 2671ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 2670ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 3802ms
   ✓ AC3：JSON Schema 与 Zod 一致 (5)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 824ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 737ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 742ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 769ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 704ms

 Test Files  6 passed (6)
      Tests  54 passed (54)
   Start at  14:25:13
   Duration  4.40s (tests 85%, import 11%, transform 2%, worker 1%)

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
.tmp/strict-bXLWz0/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-bXLWz0/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-bXLWz0/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-bXLWz0/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

> 退出码：`VERIFY_EXIT=0`（执行该命令时打印）。

## 八、规格疑问

- **疑问 1（规则 ③ 放宽后与 `examgraph.md` §5.3 文本不一致，且「纯图片课件强制图注」的文档级路径仍无实现）**
  - 冲突点：`examgraph.md` §5.3 规则 ③ 仍写「该页的正文块全部是短标签（平均 < 6 字）」，未写入「页面没有正文块时按平均 0 字处理」；该口径只记录在 `docs/handoff.md` §五（**本批未提交改动，由开发方写入**），验收方无法独立核验负责人是否确实作出该裁决（与 round 1 对 katex 的同类保留一致）。同时 §5.3「失败与降级」表写「全篇无文本（纯图片课件）→ 强制走 VLM 图注」，当前实现没有文档级强制路径，`docs/handoff.md` §十一 自己也标注「是否仍需单独实现待确认」。
  - 建议：负责人确认该裁决并把口径同步进 §5.3；明确文档级强制图注由哪个 feature 承担或确认可由放宽后的 ③ 覆盖。
  - 需裁决方：项目负责人。

- **疑问 2（AC3 的样本集来源与真实 vision 授权口径仍未定义，与 round 1 相同）**
  - 冲突点：`feature_list.json` PARSE-10 AC3 要求「再补授权真实解剖图达 10 幅以上」并「通过真实 vision 调用」，但仓库内仍只有 6 幅独立解剖图、无补充样本、无统计脚本，生产 provider 归 AGENT-02（`packages/agent` 仍是桩）。本轮因此 BLOCKED。
  - 建议：负责人指定样本来源与授权、明确验收时允许使用的 vision provider/密钥，或批准把 AC3 拆成机器可判 + 需 provider 两段。
  - 需裁决方：项目负责人。

- **疑问 3（120 上限按「单次调用」计，不按 docId 分组）**
  - 观察：`captionImages(pages, …)` 的上限作用于传入的整个 `pages` 数组。验收方把两门课（`courseX` / `courseY` 各 100 张候选）合并成一次调用时，实际调用 120 次且**各只分到 60 次**，低于「每门课 120 次」的配额（见 §六 AC2 场景 F）。当前不违反 AC2（单课调用时永不超过 120），但若未来宿主把多门课 pages 合并调用，会低于规格配额。
  - 建议：确认调用方按单课调用；若不保证，改为按 `docId` 分组限流。
  - 需裁决方：项目负责人。

- **疑问 4（放宽 ③ 后「无正文块」页上的任意小图都会成为候选，成本口径需复核）**
  - 观察：验收方探针复现「只有 title、面积 0.02、页 9」与「正文块全是空白、面积 0.02、页 9」均命中规则 ③。实测 5 份真实 PPTX 候选数为 67 / 47 / 16 / 7 / 28，均未超 120（§六 AC2），`docs/handoff.md` §五 亦提示「放宽后候选与调用量上升，须与 120 上限一起复核」。
  - 建议：负责人确认「无正文块即命中 ③」是否包含「正文块存在但全为空白」与「只有 title 的页」两种情形；若不包含，需在 `computePageTextStats` / `matchTrigger` 收紧并补正反用例（`vlm-trigger.test.ts` 的 8 条目前不覆盖该分支）。
  - 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

PARSE-10 round 2 **BLOCKED**：AC1（check 命令 8 条通过 + 验收方 22 行独立边界探针全中）、AC2（200 候选 → 实际调用集合与独立计算的前 120 完全一致；并列边界按 blockId 升序；不足上限/无候选/真实 5 样本均符合）、AC4（真实生理学样本上抛错、超时、空 caption、部分失败四类注入后整页与逐块均通过 schema、image 块保留且 caption 等字段省略）全部 PASS。
AC3 仍无法执行：仓库内只有 6 幅独立解剖图（达不到 10 幅）、无补充样本与统计脚本、生产 vision provider 未接线，且外发课件图片与外部凭证需用户显式授权，本轮未发起任何真实 vision 调用。
相对 round 1 的变化：规则 ③ 已放宽为「无正文块按平均 0 字」，生理学第 7 页现已成为候选（候选 6 → 7），`vlm-caption.test.ts` 增至 10 条；但 `examgraph.md` §5.3 文本未同步，文档级「纯图片课件强制图注」仍无实现。
同基线 `pnpm verify` 退出码 0（lint / typecheck / 全量测试 / 包边界 51 文件 0 违规 / strict 正反例全过），原文见 §七；公开契约、ADR-3 与密钥检查均通过。
下一步：负责人裁决 §八 四条疑问（尤其 AC3 的样本与 provider 授权）后开 round 3；PARSE-05 不受本项阻塞影响。

## 附录 A · 探针脚本原文

> 以下 5 个脚本即本轮实际执行的文件（原样取自 `%TEMP%`），未写入仓库；复现时把它们放回 `$env:TEMP` 后按 §四 的命令执行。

### A-1 · `%TEMP%\parse10-r2-ac1.ts`（AC1 独立边界探针）

```ts
/**
 * PARSE-10 round 2 · AC1 独立边界探针（验收方自写，不写入仓库）
 * 期望值按 examgraph.md §5.3 的四条触发条件 + docs/handoff.md §五 的 2026-12-10 裁决独立推出。
 */
import {
  computePageTextStats,
  evaluateTrigger,
  imageAreaOf,
  matchTrigger,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

type Block = {
  id: string;
  kind: 'text' | 'table' | 'image' | 'note';
  text: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  order: number;
  role?: 'title' | 'body' | 'note';
};

function text(id: string, t: string, role: 'title' | 'body' = 'body'): Block {
  return { id, kind: 'text', text: t, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role };
}
function table(id: string, t: string): Block {
  return { id, kind: 'table', text: t, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role: 'body' };
}
function note(id: string, t: string): Block {
  return { id, kind: 'note', text: t, order: -1, role: 'note' };
}
function img(id: string, x1: number, y1: number): Block {
  return { id, kind: 'image', text: '', bbox: { x0: 0, y0: 0, x1, y1 }, order: 1 };
}
function imgNoBbox(id: string): Block {
  return { id, kind: 'image', text: '', order: 1 };
}
function page(no: number, blocks: Block[]) {
  return { docId: 'probe', page: no, kind: 'pptx' as const, width: 960, height: 540, hasTextLayer: true, blocks };
}

const rows: unknown[] = [];
function probe(name: string, p: ReturnType<typeof page>, blockId: string, expected: number | null) {
  const b = p.blocks.find((x) => x.id === blockId)!;
  const stats = computePageTextStats(p as never);
  const rule = evaluateTrigger(p as never, b as never) ?? null;
  rows.push({
    name,
    stats,
    area: imageAreaOf(b as never),
    rule,
    expected,
    match: rule === expected,
  });
}

// ---------- 规则 ①：textOnPage < 80 且 imageArea > 0.25 ----------
probe('① 正 textOnPage=79 area=0.26(0.52x0.5)', page(5, [text('t', '字'.repeat(79)), img('i', 0.52, 0.5)]), 'i', 1);
probe('① 反 textOnPage=80 area=0.26', page(5, [text('t', '字'.repeat(80)), img('i', 0.52, 0.5)]), 'i', null);
probe('① 反 area 恰 0.25 (0.5x0.5)', page(5, [text('t', '字'.repeat(79)), img('i', 0.5, 0.5)]), 'i', null);
probe('① 正 area 0.25000005', page(5, [text('t', '字'.repeat(79)), img('i', 0.5000001, 0.5)]), 'i', 1);

// ---------- 规则 ②：title 所在页且 imageArea > 0.15 ----------
probe('② 正 title + area 0.15000005', page(5, [text('ti', '标题', 'title'), text('b', '字'.repeat(200)), img('i', 0.3000001, 0.5)]), 'i', 2);
probe('② 反 area 恰 0.15 (0.3x0.5)', page(5, [text('ti', '标题', 'title'), text('b', '字'.repeat(200)), img('i', 0.3, 0.5)]), 'i', null);
probe('② 反 无 title + area 0.2', page(5, [text('b', '字'.repeat(200)), img('i', 0.4, 0.5)]), 'i', null);

// ---------- 规则 ③：正文块平均 < 6 字（含「无正文块按平均 0 字」的裁决） ----------
probe(
  '③ 正 20 块 x 5 字 (textOnPage=100)',
  page(5, [...Array.from({ length: 20 }, (_, i) => text(`b${i}`, '字'.repeat(5))), img('i', 0.2, 0.5)]),
  'i',
  3,
);
probe(
  '③ 反 20 块 x 6 字 (平均恰 6)',
  page(5, [...Array.from({ length: 20 }, (_, i) => text(`b${i}`, '字'.repeat(6))), img('i', 0.2, 0.5)]),
  'i',
  null,
);
probe(
  '③ 正 混合块平均 5.5 (10 块 x 5 + 10 块 x 6)',
  page(5, [...Array.from({ length: 10 }, (_, i) => text(`a${i}`, '字'.repeat(5))), ...Array.from({ length: 10 }, (_, i) => text(`c${i}`, '字'.repeat(6))), img('i', 0.2, 0.5)]),
  'i',
  3,
);
probe('③ 正 无正文块（纯图页，页 7，area 0.14）', page(7, [img('i', 0.28, 0.5)]), 'i', 3);
probe('③ 正 只有 title 没有正文块（页 9，area 0.02）', page(9, [text('ti', '标题', 'title'), img('i', 0.1, 0.2)]), 'i', 3);
probe('③ 正 正文块全是空白（trim 后为空）', page(9, [text('b', '   '), img('i', 0.1, 0.2)]), 'i', 3);
probe('③ 反 正文平均 6.5（table+text 混合计入）', page(9, [table('tb', '表'), text('b', '字'.repeat(12)), img('i', 0.1, 0.2)]), 'i', null);

// ---------- 规则 ④：前 3 页 ----------
probe('④ 正 第 3 页', page(3, [text('b', '字'.repeat(200)), img('i', 0.1, 0.5)]), 'i', 4);
probe('④ 反 第 4 页', page(4, [text('b', '字'.repeat(200)), img('i', 0.1, 0.5)]), 'i', null);

// ---------- 优先级 ①→④ ----------
probe('优先级 ① 压过 ②③④', page(2, [text('ti', '标', 'title'), img('i', 0.6, 0.5)]), 'i', 1);
probe('优先级 ② 压过 ③④', page(2, [text('ti', '标', 'title'), text('b', '字'.repeat(200)), img('i', 0.4, 0.5)]), 'i', 2);
probe(
  '优先级 ③ 压过 ④（40 块 x 4 字，页 2）',
  page(2, [...Array.from({ length: 40 }, (_, i) => text(`b${i}`, '字'.repeat(4))), img('i', 0.1, 0.5)]),
  'i',
  3,
);
probe('优先级 ④ 兜底', page(2, [text('b', '字'.repeat(200)), img('i', 0.1, 0.5)]), 'i', 4);

// ---------- 非 image 块 / 无 bbox ----------
probe('非 image 块（text）不触发', page(2, [text('b', '字'.repeat(10)), img('i', 0.6, 0.5)]), 'b', null);
probe('image 无 bbox（area 0）+ 正文平均 50 + 页 5', page(5, [text('b', '字'.repeat(50)), imgNoBbox('i')]), 'i', null);

// ---------- 统计口径 ----------
const statsPage = page(5, [
  text('ti', '标题', 'title'),
  text('b', '正文'),
  table('tb', '表格'),
  note('n', '备注'.repeat(100)),
  img('i', 0.1, 0.2),
]);
const stats = computePageTextStats(statsPage as never);
const reversed = imageAreaOf({ id: 'r', kind: 'image', text: '', bbox: { x0: 0.5, y0: 0.5, x1: 0, y1: 0 }, order: 0 } as never);

console.log(
  JSON.stringify(
    {
      rows: rows.map((r) => JSON.stringify(r)),
      allMatch: rows.every((r) => (r as { match: boolean }).match),
      mismatches: rows.filter((r) => !(r as { match: boolean }).match).map((r) => (r as { name: string }).name),
      statsOfMixedPage: stats,
      expectedStats: { textOnPage: 2 + 2, hasTitle: true, bodyBlockCount: 2, bodyAvgChars: 2 },
      reversedBboxArea: reversed,
      matchTriggerDirect: matchTrigger({ textOnPage: 79, hasTitle: false, bodyBlockCount: 1, bodyAvgChars: 79 }, 5, 0.26),
    },
    null,
    2,
  ),
);

```

### A-2 · `%TEMP%\parse10-r2-ac2.ts`（AC2 独立 200 候选 / 并列 / 不足上限 / 无候选 / limit / 多文档）

```ts
/**
 * PARSE-10 round 2 · AC2 独立探针（验收方自写，不写入仓库）
 * 期望集合由验收方按「page × area 降序、并列 blockId 升序」独立计算，不复用 selectCaptionCandidates。
 */
import {
  VLM_CALL_LIMIT,
  captionImages,
  collectCaptionCandidates,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

type Block = {
  id: string;
  kind: 'text' | 'image';
  text: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  order: number;
  role?: 'title' | 'body';
};

function text(id: string, t: string, role: 'title' | 'body' = 'body'): Block {
  return { id, kind: 'text', text: t, bbox: { x0: 0, y0: 0, x1: 0.5, y1: 0.1 }, order: 0, role };
}
/** 面积恰为 area 的矩形（x1=area, y1=1，避免 sqrt 浮点伪影） */
function img(id: string, area: number): Block {
  return { id, kind: 'image', text: '', bbox: { x0: 0, y0: 0, x1: area, y1: 1 }, order: 1 };
}
function page(docId: string, no: number, blocks: Block[]) {
  return { docId, page: no, kind: 'pptx' as const, width: 960, height: 540, hasTextLayer: true, blocks };
}

interface Rec {
  docId: string;
  page: number;
  blockId: string;
  key: number;
}
function expectedTop(pages: ReturnType<typeof page>[], limit: number): string[] {
  const all: Rec[] = [];
  for (const p of pages) {
    for (const b of p.blocks) {
      if (b.kind !== 'image' || b.bbox === undefined) continue;
      const area = (b.bbox.x1 - b.bbox.x0) * (b.bbox.y1 - b.bbox.y0);
      all.push({ docId: p.docId, page: p.page, blockId: b.id, key: p.page * area });
    }
  }
  return [...all]
    .sort((a, b) => (b.key !== a.key ? b.key - a.key : a.blockId < b.blockId ? -1 : a.blockId > b.blockId ? 1 : 0))
    .slice(0, limit)
    .map((r) => `${r.docId}:${r.page}:${r.blockId}`)
    .sort();
}

function recorder() {
  const calls: { docId: string; page: number; blockId: string }[] = [];
  return {
    calls,
    adapter: {
      caption: async (req: { docId: string; page: number; blockId: string }) => {
        calls.push({ docId: req.docId, page: req.page, blockId: req.blockId });
        return { caption: `图注 ${req.blockId}`, keyTerms: ['术语一', '术语二'], type: 'diagram' };
      },
    },
  };
}

async function main() {
  const out: Record<string, unknown> = {};

  // ---------- A：200 张全部命中规则 ①，key 互不相同且与页号不同序 ----------
  const areasA = Array.from({ length: 200 }, (_, i) => 0.26 + ((i * 37) % 60) / 100);
  const pagesA = areasA.map((area, i) => page('dA', i + 1, [text('sp1', '字'.repeat(10)), img(`img-p${i + 1}`, area)]));
  const recA = recorder();
  const resA = await captionImages(pagesA as never, recA.adapter as never);
  const expectedA = expectedTop(pagesA, VLM_CALL_LIMIT);
  const actualA = recA.calls.map((c) => `${c.docId}:${c.page}:${c.blockId}`).sort();
  const captionedA = resA.pages.flatMap((p) => p.blocks.filter((b) => b.caption !== undefined).map((b) => `${p.docId}:${p.page}:${b.id}`));
  const keysA = areasA.map((area, i) => (i + 1) * area);
  out.A = {
    limit: VLM_CALL_LIMIT,
    candidateCount: resA.candidateCount,
    allCandidatesAreRule1: collectCaptionCandidates(pagesA as never).every((c) => c.rule === 1),
    distinctKeys: new Set(keysA).size,
    calls: recA.calls.length,
    resultsRecords: resA.results.length,
    expectedEqualsActual: JSON.stringify(expectedA) === JSON.stringify(actualA),
    expectedFirst3: expectedA.slice(0, 3),
    actualFirst3: actualA.slice(0, 3),
    captionedBlocks: captionedA.length,
    uncaptionedBlocks: 200 - captionedA.length,
    callOrderIsDocumentOrder: recA.calls.every((c, i) => i === 0 || c.page >= (recA.calls[i - 1]?.page ?? 0)),
    allOk: resA.results.every((r) => r.status === 'ok'),
    selectedPagesSample: [...new Set(recA.calls.map((c) => c.page))].slice(0, 10),
  };

  // ---------- B：并列落在 120/121 边界，按 blockId 升序 ----------
  const pagesB = Array.from({ length: 121 }, (_, i) => {
    const no = i + 1;
    const area = no === 1 ? 0.6 : 0.3; // p1: 1*0.6=0.6，p2: 2*0.3=0.6 → 并列
    return page('dB', no, [text('sp1', '字'.repeat(10)), img(`img-p${no}`, area)]);
  });
  const recB = recorder();
  const resB = await captionImages(pagesB as never, recB.adapter as never);
  out.B = {
    candidateCount: resB.candidateCount,
    calls: recB.calls.length,
    calledP1: recB.calls.some((c) => c.page === 1),
    calledP2: recB.calls.some((c) => c.page === 2),
    expectedByIndependentSort: expectedTop(pagesB, VLM_CALL_LIMIT).includes('dB:1:img-p1'),
    note: 'p3..p121 的 key 更大（0.9..36.3），p1/p2 并列 0.6 争第 120 名；blockId 升序应选 img-p1',
  };

  // ---------- C：不足上限（50 候选 + 30 非候选） ----------
  const pagesC = [
    ...Array.from({ length: 50 }, (_, i) => page('dC', i + 1, [text('sp1', '字'.repeat(10)), img(`img-p${i + 1}`, 0.3)])),
    ...Array.from({ length: 30 }, (_, i) => page('dC', 51 + i, [text('sp1', '字'.repeat(60)), img(`img-q${i + 1}`, 0.1)])),
  ];
  const recC = recorder();
  const resC = await captionImages(pagesC as never, recC.adapter as never);
  out.C = {
    candidateCount: resC.candidateCount,
    calls: recC.calls.length,
    calledNonCandidates: recC.calls.filter((c) => c.blockId.startsWith('img-q')).length,
    captionedBlocks: resC.pages.flatMap((p) => p.blocks.filter((b) => b.caption !== undefined)).length,
  };

  // ---------- D：无候选 ----------
  const pagesD = Array.from({ length: 5 }, (_, i) => page('dD', 4 + i, [text('sp1', '字'.repeat(60)), img(`img-n${i + 1}`, 0.1)]));
  const recD = recorder();
  const resD = await captionImages(pagesD as never, recD.adapter as never);
  out.D = {
    candidateCount: resD.candidateCount,
    calls: recD.calls.length,
    results: resD.results.length,
    pagesUnchanged: JSON.stringify(resD.pages) === JSON.stringify(pagesD),
  };

  // ---------- E：limit 选项 ----------
  const recE = recorder();
  const resE = await captionImages(pagesA as never, recE.adapter as never, { limit: 10 });
  out.E = { candidateCount: resE.candidateCount, calls: recE.calls.length };

  // ---------- F：两门课混在一次调用里（观察：上限按调用计而非按 docId 计） ----------
  const pagesF = [
    ...Array.from({ length: 100 }, (_, i) => page('courseX', i + 1, [text('sp1', '字'.repeat(10)), img(`x-${i + 1}`, 0.3)])),
    ...Array.from({ length: 100 }, (_, i) => page('courseY', i + 1, [text('sp1', '字'.repeat(10)), img(`y-${i + 1}`, 0.3)])),
  ];
  const recF = recorder();
  const resF = await captionImages(pagesF as never, recF.adapter as never);
  out.F = {
    candidateCount: resF.candidateCount,
    calls: recF.calls.length,
    callsFromCourseX: recF.calls.filter((c) => c.docId === 'courseX').length,
    callsFromCourseY: recF.calls.filter((c) => c.docId === 'courseY').length,
    note: '观察项：captionImages 的 120 上限按单次调用（pages 数组）计，不按 docId 分组',
  };

  console.log(JSON.stringify(out, null, 2));
}
void main();

```

### A-3 · `%TEMP%\parse10-r2-ac2-real.ts`（AC2 真实样本上限复核）

```ts
/**
 * PARSE-10 round 2 · AC2 真实样本上限复核（验收方自写，不写入仓库）
 * 统计各真实 PPTX 样本在放宽规则 ③ 后的候选数；超过 120 时验证实际调用集合 = 独立计算的排名前 120。
 */
import { readFileSync } from 'node:fs';

import { parsePptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js';
import {
  VLM_CALL_LIMIT,
  captionImages,
  collectCaptionCandidates,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

const ROOT = 'H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx';
const samples = [
  'computer-networks/01-overview.pptx',
  'probability/lecture-1-4-classical-model.pptx',
  'microeconomics/friberg-supply-and-demand.pptx',
  'physiology/phyl142l-heart-circulation.pptx',
  'discrete-math/10-groups-and-rings.pptx',
];

function expectedTop(
  cands: ReturnType<typeof collectCaptionCandidates>,
  limit: number,
): string[] {
  return [...cands]
    .sort((a, b) => {
      const ka = a.page * a.area;
      const kb = b.page * b.area;
      if (ka !== kb) return kb - ka;
      return a.blockId < b.blockId ? -1 : a.blockId > b.blockId ? 1 : 0;
    })
    .slice(0, limit)
    .map((c) => `${c.page}:${c.blockId}`)
    .sort();
}

async function main() {
  const rows: unknown[] = [];
  for (const rel of samples) {
    const parsed = parsePptx(new Uint8Array(readFileSync(`${ROOT}/${rel}`)), { docId: rel });
    const cands = collectCaptionCandidates(parsed.pages);
    const byRule: Record<string, number> = {};
    for (const c of cands) byRule[`rule${c.rule}`] = (byRule[`rule${c.rule}`] ?? 0) + 1;
    const imageBlocks = parsed.pages.flatMap((p) => p.blocks.filter((b) => b.kind === 'image')).length;

    const calls: string[] = [];
    const adapter = {
      caption: async (req: { page: number; blockId: string }) => {
        calls.push(`${req.page}:${req.blockId}`);
        return { caption: `图注 ${req.blockId}`, keyTerms: ['术语一', '术语二'], type: 'diagram' };
      },
    };
    const res = await captionImages(parsed.pages, adapter as never);
    const expected = expectedTop(cands, VLM_CALL_LIMIT);
    rows.push({
      sample: rel,
      pages: parsed.pages.length,
      imageBlocks,
      candidateCount: res.candidateCount,
      candidatesByRule: byRule,
      calls: calls.length,
      cappedAt120: res.candidateCount > VLM_CALL_LIMIT,
      expectedEqualsActual: JSON.stringify(expected) === JSON.stringify([...calls].sort()),
      captionedBlocks: res.pages.flatMap((p) => p.blocks.filter((b) => b.caption !== undefined)).length,
    });
  }
  console.log(JSON.stringify({ limit: VLM_CALL_LIMIT, rows }, null, 2));
}
void main();

```

### A-4 · `%TEMP%\parse10-r2-ac3-census.ts`（AC3 样本集普查）

```ts
/**
 * PARSE-10 round 2 · AC3 样本集普查（验收方自写，不写入仓库）
 * 只做本地清点：不发起任何外部 vision 调用、不读取任何密钥值。
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { parsePptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js';
import { unzipPptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/pptx/unzip.js';
import {
  collectCaptionCandidates,
  computePageTextStats,
} from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';

const ROOT = 'H:/ExamGraph/.worktrees/parse-05-10';
const PHYS = `${ROOT}/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`;

function sha(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 16);
}

/** 每个 slide 引用的 media（按 p:pic 的 a:blip r:embed → slide rels） */
function slideMedia(pkg: ReturnType<typeof unzipPptx>, slidePath: string): string[] {
  const xml = pkg.text(slidePath);
  if (xml === undefined) return [];
  const relsPath = slidePath.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels');
  const relsXml = pkg.text(relsPath) ?? '';
  const relMap = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/>/g)) {
    relMap.set(m[1]!, m[2]!);
  }
  const out: string[] = [];
  for (const m of xml.matchAll(/<p:pic>[\s\S]*?<a:blip[^>]*r:embed="([^"]+)"[\s\S]*?<\/p:pic>/g)) {
    const target = relMap.get(m[1]!);
    if (target === undefined) continue;
    out.push(('ppt/slides/' + target).replace(/ppt\/slides\/\.\.\//, 'ppt/'));
  }
  return out;
}

const bytes = new Uint8Array(readFileSync(PHYS));
const parsed = parsePptx(bytes, { docId: 'physiology' });
const pkg = unzipPptx(bytes);

const pageRows = parsed.pages.map((p) => {
  const s = computePageTextStats(p);
  const images = p.blocks.filter((b) => b.kind === 'image');
  return {
    page: p.page,
    textOnPage: s.textOnPage,
    hasTitle: s.hasTitle,
    bodyBlockCount: s.bodyBlockCount,
    bodyAvgChars: s.bodyAvgChars,
    imageBlocks: images.length,
    imageOnly: images.length > 0 && s.textOnPage === 0,
  };
});

const mediaAll = pkg.paths
  .filter((p) => p.startsWith('ppt/media/'))
  .map((p) => {
    const data = pkg.bytes(p)!;
    return { path: p, bytes: data.length, sha: sha(data) };
  });

const mediaBySlide = parsed.order.slides.map((s) => ({
  page: s.position,
  media: slideMedia(pkg, s.path),
}));

const imageOnlyPages = pageRows.filter((r) => r.imageOnly).map((r) => r.page);
const mediaOnImageOnlyPages = mediaBySlide
  .filter((m) => imageOnlyPages.includes(m.page))
  .flatMap((m) => m.media);
const uniqueShaOnImageOnlyPages = new Set(
  mediaOnImageOnlyPages.map((path) => mediaAll.find((m) => m.path === path)?.sha ?? path),
);

const candidates = collectCaptionCandidates(parsed.pages);

// ---- 仓库内其它样本的图片清点（判断是否存在 ≥10 幅独立解剖图） ----
const pptxSamples = [
  'computer-networks/01-overview.pptx',
  'probability/lecture-1-4-classical-model.pptx',
  'microeconomics/friberg-supply-and-demand.pptx',
  'physiology/phyl142l-heart-circulation.pptx',
  'discrete-math/10-groups-and-rings.pptx',
];
const sampleInventory = pptxSamples.map((rel) => {
  const file = `${ROOT}/data/fixtures/pptx/${rel}`;
  const b = new Uint8Array(readFileSync(file));
  const p = unzipPptx(b);
  const media = p.paths.filter((x) => x.startsWith('ppt/media/'));
  const shas = new Set(media.map((x) => sha(p.bytes(x)!)));
  return { sample: rel, mediaFiles: media.length, uniqueBySha: shas.size };
});

// ---- 仓库内独立图片文件（.png/.jpg/...） ----
function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}
const fixtureFiles = walk(`${ROOT}/data/fixtures`);
const standaloneImages = fixtureFiles.filter((f) => /\.(png|jpe?g|gif|svg|emf|wmf|tiff?)$/i.test(f));

// ---- 是否存在 AC3 专用脚本 / 生产 vision provider ----
const scripts = readdirSync(`${ROOT}/scripts`);
const agentSrc = existsSync(`${ROOT}/packages/agent/src`) ? readdirSync(`${ROOT}/packages/agent/src`) : [];

// ---- 环境变量：只报「是否存在」，不打印值 ----
const envNames = [
  'DASHSCOPE_API_KEY',
  'OPENAI_API_KEY',
  'ARK_API_KEY',
  'GEMINI_API_KEY',
  'ANTHROPIC_API_KEY',
  'AZURE_OPENAI_API_KEY',
  'MOONSHOT_API_KEY',
  'ZHIPUAI_API_KEY',
];
const envPresence = Object.fromEntries(envNames.map((n) => [n, process.env[n] !== undefined && process.env[n] !== '']));

console.log(
  JSON.stringify(
    {
      physiology: {
        file: PHYS,
        fileBytes: statSync(PHYS).size,
        pages: parsed.pages.length,
        imageBlockCount: parsed.pages.flatMap((p) => p.blocks.filter((b) => b.kind === 'image')).length,
        manifestImageOnlyPages: [3, 5, 7, 8, 10, 12],
        actualImageOnlyPages: imageOnlyPages,
        mediaFiles: mediaAll.length,
        uniqueMediaBySha: new Set(mediaAll.map((m) => m.sha)).size,
        media: mediaAll,
        mediaBySlide,
        mediaOnImageOnlyPages,
        uniqueShaOnImageOnlyPages: uniqueShaOnImageOnlyPages.size,
        pageRows,
        captionCandidates: candidates.map((c) => ({
          page: c.page,
          blockId: c.blockId,
          area: Number(c.area.toFixed(4)),
          rule: c.rule,
        })),
        candidateCount: candidates.length,
      },
      sampleInventory,
      standaloneImageFilesInFixtures: standaloneImages,
      scriptsMatchingParse10OrCaption: scripts.filter((s) => /parse10|caption|vlm/i.test(s)),
      allScripts: scripts,
      agentSrcFiles: agentSrc,
      envPresence,
      visionCallAttempted: false,
    },
    null,
    2,
  ),
);

```

### A-5 · `%TEMP%\parse10-r2-ac4.ts`（AC4 真实样本失败注入）

```ts
/**
 * PARSE-10 round 2 · AC4 真实样本失败降级探针（验收方自写，不写入仓库）
 * 在真实生理学样本上注入失败 / 超时 / 空 caption / 部分失败，校验产出仍通过 DocPage / DocBlock schema。
 */
import { readFileSync } from 'node:fs';

import { parsePptx } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/index.js';
import { captionImages } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/docparse/src/vlm.js';
import { DocBlockSchema, DocPageSchema } from 'H:/ExamGraph/.worktrees/parse-05-10/packages/schema/src/index.js';

const FILE = 'H:/ExamGraph/.worktrees/parse-05-10/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx';

function snap(pages: ReturnType<typeof parsePptx>['pages']) {
  return pages.map((p) =>
    p.blocks.map((b) => ({ id: b.id, kind: b.kind, text: b.text, order: b.order, role: b.role, bbox: b.bbox })),
  );
}

function validate(pages: ReturnType<typeof parsePptx>['pages']) {
  const pageErrors: { page: number; message: string }[] = [];
  const blockErrors: { page: number; id: string; message: string }[] = [];
  for (const p of pages) {
    try {
      DocPageSchema.parse(p);
    } catch (e) {
      pageErrors.push({ page: p.page, message: String(e).slice(0, 200) });
    }
    for (const b of p.blocks) {
      try {
        DocBlockSchema.parse(b);
      } catch (e) {
        blockErrors.push({ page: p.page, id: b.id, message: String(e).slice(0, 200) });
      }
    }
  }
  return { pageErrors, blockErrors };
}

function imageReport(pages: ReturnType<typeof parsePptx>['pages']) {
  return pages.flatMap((p) =>
    p.blocks
      .filter((b) => b.kind === 'image')
      .map((b) => ({
        page: p.page,
        id: b.id,
        hasBbox: b.bbox !== undefined,
        caption: b.caption ?? null,
        keyTerms: b.keyTerms ?? null,
        latex: b.latex ?? null,
        hasCaptionKey: Object.prototype.hasOwnProperty.call(b, 'caption'),
        hasKeyTermsKey: Object.prototype.hasOwnProperty.call(b, 'keyTerms'),
        hasLatexKey: Object.prototype.hasOwnProperty.call(b, 'latex'),
      })),
  );
}

async function main() {
  const bytes = new Uint8Array(readFileSync(FILE));
  const out: Record<string, unknown> = {};

  // ---------- 场景 1：全部抛错 ----------
  {
    const parsed = parsePptx(bytes, { docId: 'physiology' });
    const before = snap(parsed.pages);
    const res = await captionImages(
      parsed.pages,
      { caption: async () => { throw new Error('provider 503'); } } as never,
      { timeoutMs: 200 },
    );
    const v = validate(res.pages);
    const images = imageReport(res.pages);
    out.throwAll = {
      pages: res.pages.length,
      candidateCount: res.candidateCount,
      callsAttempted: res.results.length,
      statuses: [...new Set(res.results.map((r) => r.status))],
      pageSchemaErrors: v.pageErrors,
      blockSchemaErrors: v.blockErrors,
      imageBlocksRetained: images.length,
      images,
      blocksWithCaptionKeyTermsOrLatex: res.pages
        .flatMap((p) => p.blocks)
        .filter((b) => b.caption !== undefined || b.keyTerms !== undefined || b.latex !== undefined).length,
      allBlocksUnchanged: JSON.stringify(before) === JSON.stringify(snap(res.pages)),
      inputPagesNotMutated: parsed.pages.every((p) =>
        p.blocks.every((b) => b.caption === undefined && b.keyTerms === undefined && b.latex === undefined),
      ),
      sampleMessages: res.results.slice(0, 2).map((r) => ({ page: r.page, blockId: r.blockId, status: r.status, message: r.message })),
    };
  }

  // ---------- 场景 2：永不返回（超时） ----------
  {
    const parsed = parsePptx(bytes, { docId: 'physiology' });
    const res = await captionImages(
      parsed.pages,
      { caption: () => new Promise<never>(() => {}) } as never,
      { timeoutMs: 30 },
    );
    const v = validate(res.pages);
    out.timeoutAll = {
      candidateCount: res.candidateCount,
      callsAttempted: res.results.length,
      statuses: [...new Set(res.results.map((r) => r.status))],
      pageSchemaErrors: v.pageErrors,
      blockSchemaErrors: v.blockErrors,
      imageBlocksRetained: imageReport(res.pages).length,
      blocksWithCaption: res.pages.flatMap((p) => p.blocks.filter((b) => b.caption !== undefined)).length,
    };
  }

  // ---------- 场景 3：空 caption ----------
  {
    const parsed = parsePptx(bytes, { docId: 'physiology' });
    const res = await captionImages(
      parsed.pages,
      { caption: async () => ({ caption: '   ', keyTerms: ['a', 'b'], type: 'diagram' }) } as never,
    );
    const v = validate(res.pages);
    out.emptyCaption = {
      statuses: [...new Set(res.results.map((r) => r.status))],
      pageSchemaErrors: v.pageErrors,
      blockSchemaErrors: v.blockErrors,
      blocksWithCaptionKeyTermsOrLatex: res.pages
        .flatMap((p) => p.blocks)
        .filter((b) => b.caption !== undefined || b.keyTerms !== undefined || b.latex !== undefined).length,
      messages: [...new Set(res.results.map((r) => r.message))],
    };
  }

  // ---------- 场景 4：部分失败（第 1 页成功，其余失败） ----------
  {
    const parsed = parsePptx(bytes, { docId: 'physiology' });
    const res = await captionImages(
      parsed.pages,
      {
        caption: async (req: { page: number; blockId: string }) => {
          if (req.page !== 1) throw new Error('provider 503');
          return { caption: '心脏解剖示意图', keyTerms: ['心房', '心室'], type: 'anatomy', latex: 'x^2' };
        },
      } as never,
    );
    const v = validate(res.pages);
    const images = imageReport(res.pages);
    out.partial = {
      candidateCount: res.candidateCount,
      statuses: res.results.map((r) => `${r.page}:${r.blockId}:${r.status}`),
      pageSchemaErrors: v.pageErrors,
      blockSchemaErrors: v.blockErrors,
      imagesWithCaption: images.filter((i) => i.caption !== null).map((i) => ({ page: i.page, id: i.id, caption: i.caption, keyTerms: i.keyTerms, latex: i.latex })),
      imagesWithoutCaption: images.filter((i) => i.caption === null).map((i) => `${i.page}:${i.id}`),
      typeOnlyInResults: res.results.filter((r) => r.status === 'ok').map((r) => ({ blockId: r.blockId, type: r.type })),
      typeWrittenToBlock: res.pages.flatMap((p) => p.blocks).filter((b) => Object.prototype.hasOwnProperty.call(b, 'type')).length,
    };
  }

  console.log(JSON.stringify(out, null, 2));
}
void main();

```


