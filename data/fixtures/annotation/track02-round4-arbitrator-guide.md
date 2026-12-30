# TRACK-02 Round 4 仲裁人与负责人操作指南

> **⚠️ 严禁提前打开**：本文件包含历史 `r3-01` 冲突与既往规则差异。**独立真人标注者 A 与 B 均已完成并锁定各自 CSV 与签署声明、计算并记录文件 SHA-256 之前，严禁向 A/B 展示本文件或以下任何旧材料**：
> - `data/presets/tcpip-routing-2026/graph.json`
> - `data/fixtures/annotation/track02-round3-arbitration.json`
> - `.tmp/workflow/track02-r4-supplement/`
> - `qa_reports/GATE-01-round1.md`、`qa_reports/GATE-01-round2.md`
> - `docs/gate01-threshold-and-latency-review-2026-12-26.md`

## 1. 标准执行顺序

1. 分别向**两位不同真人**（非开发 Agent、非验收方）仅发放：
   - `data/fixtures/annotation/track02-round4-blind-packet.md`
   - 各自对应的空白 CSV（`track02-round4-annotator-a-blank.csv` / `track02-round4-annotator-b-blank.csv`，另存为 `track02-round4-annotator-a.csv` / `track02-round4-annotator-b.csv`）
   - 各自对应的独立声明模板（`track02-round4-annotator-a-declaration-template.md` / `track02-round4-annotator-b-declaration-template.md`，另存并亲笔/实名签署）
2. 两人独立提交并锁定 CSV + 签名声明后，计算并记录两份 CSV、`blind-packet.md` 及两份声明的 SHA-256。
3. **仲裁前先计算一致性**：二值 `exists` 一致率、`direction` 一致率、`type` 四分类/三分类一致率（4 对样本量小，仅报原始一致数与比例，不作高置信 κ 推断）。
4. 仅在完成步骤 2–3 后，仲裁人与负责人方可对照本指南处理 `r4-01` 与 `r3-01` 的历史冲突及既往分歧先例，填入 `track02-round4-arbitration-blank.json` 的副本 `track02-round4-arbitration.json`。
5. **v1 真值保护**：未经负责人书面确认前，`data/presets/tcpip-routing-2026/graph.json`（SHA-256 `40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e`）保持原样不动。若负责人决定升版，须另存新版本文件并记录新旧哈希与受影响基准重算结果。

## 2. `r4-01` 与此前 `r3-01` 的裁决冲突核对（必须显式闭环）

| 字段 | 既有 `r3-01`（`track02-round3-arbitration.json`） | 本轮实测核查事实 |
| --- | --- | --- |
| 节点对 | `n-admin-distance` → `n-redistribution` | 与 `r4-01` 相同 |
| 旧标签 | `a=prerequisite, b=prerequisite, final=prerequisite, strength=hard` | 独立性受限：B 自述提交前无意看到 A 前 7 条（`r3-01..r3-07`） |
| 是否入图 | **`applied: false`**（未进入 v1 `graph.json`） | 因此 v1 仍无此边 |
| 引用页码 | **`evidencePage: 115`** | **页码核查有误**：对真实 PPTX 用 `parsePptx` 检索 Slides `115–117` 中 `AD` / `administrative distance` / `170` / `120`，Slide `115` 与 `116` 命中 **0 块**；全部 3 处命中均在 **Slide `117`**（`sp235!r5c2` 表格 `D EX (AD 170)`、`sp38` 正文 `Defenses: ... AD (external 170 > RIP 120)`、`note!sp3` 备注） |
| 旧理由摘要 | 「重分发注入路由与本地路由的优选直接比较行政距离，目标页以 AD 解释次优路径与路由回灌」 | 仲裁人须独立核对：Slide `115–116`（单向重分发与 seed metric）与 Slide `117`（双向回灌防御之一使用 AD `170 > 120`）中，AD 究竟属于目标「核心讲解出发点（`hard`）」还是「其中一条防御机制的有益上下文（`soft`）」 |

**仲裁必填项**（写入 `track02-round4-arbitration.json` 的 `priorConflictReview`）：
- `resolution`：须明确选用以下之一并写清理由：`supersede_r3_01_as_hard` / `supersede_r3_01_as_soft` / `supersede_r3_01_as_related_or_none` / `defer_pending_rubric_unification`。
- 明确勘误 `r3-01` 原引用的 `evidencePage: 115`（真实 AD 依据块位于 Slide `117`），不得保留错误页码。

## 3. 既往仲裁先例差异提醒（`tieBreakRuleChosen` 必填）

核查现有 `data/fixtures/annotation/` 可见两类不同先例，仲裁前必须明确选定并记录 `tieBreakRuleChosen`：

1. **Round 1（`track02-round1-arbitration.json`，`hard/soft` 强度分歧）**：A=`hard`、B=`soft` 时多例沿用既有图谱 `graphTypeBefore: hard`（如 `p-01..p-03`）；但本轮 4 对均不在 v1 `graph.json` 中，无 `graphTypeBefore` 可沿用。
2. **Round 2 / Round 3（`r2-34`、`r3-13`、`r3-15`，二值 `prerequisite` vs `not_prerequisite` 分歧）**：一方认为构成先修、另一方认为不构成时，统一保留 `soft` 上下文边、不升 `hard`。
3. **本轮若出现 `hard` vs `soft` 分歧（双方均认 `exists=true`）**：不得静默套用 `r2-34` 或 `r3-01`；请仲裁人在 `tieBreakRuleChosen` 明确写明按「保守降 `soft`」「回归 `docs/annotation-guide.md §3` 典型题检验（若典型题必须调用 AD 则 `hard`，否则 `soft`）」还是「由领域仲裁人逐条依据原文裁定」。

## 4. 既往 AI 盲评材料边界

`.tmp/workflow/track02-r4-supplement/` 中的 `annotator-a.json`、`annotator-b.json`、`arbitration.json` 与 `graph-v2-candidate.json`（SHA-256 `331ba42a3ccbebbdd6a8ff6082d62b43b19cc5212bcb848f83f4ecee6282c3b9`）均由 **AI 子代理盲评**生成，按 `qa_template.md §3.5` **不构成独立人工凭据**。仲裁人只能在两位真人锁定提交后将其作为诊断对照参考，不得直接复用为人工标签或据此跳过人工核验。

## 5. 逐条核对清单（完成后交负责人确认）

- [ ] A/B 为两位不同真人，且均非开发 Agent / 验收子代理
- [ ] A/B 声明原件均含姓名/代号、日期及「标注前未打开对方结果文件与旧标注/诊断」原文
- [ ] 4 对的 `exists`、`direction`、`type`、`evidencePage`、`evidenceBlockIds`、`slideQuote`、`rationale` 无空项
- [ ] 所有 `evidenceBlockIds` 均能在真实 PPTX `parsePptx` 抽取结果中精确查回
- [ ] `r4-01` 已显式处理与 `r3-01`（`applied=false`, 旧页码 `115` 实为 `117`）的冲突
- [ ] 若出现分歧，已写明 `tieBreakRuleChosen`
- [ ] 未改动 `data/presets/tcpip-routing-2026/graph.json`（SHA-256 仍为 `40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e`）
