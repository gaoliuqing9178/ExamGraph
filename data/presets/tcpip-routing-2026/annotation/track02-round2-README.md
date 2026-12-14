# TRACK-02 Round 2 标注（平衡二值）

Round 1 的 49 对全为正例，hard/soft 边界模糊，κ=0.054，未能通过。Round 2 改为：

- **20 个正例 + 20 个负例**，确定性地混排；标注者看不到正负。
- 只标两种：`prerequisite` / `not_prerequisite`。
- 判据：目标的核心讲解是否能脱离该前置独立理解；**相关不等于先修**，方向相反也不算。
- 填写 [track02-round2-annotator-b.csv](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-round2-annotator-b.csv) 的 `label` 与 `comment` 两列。
- **不要打开** `graph.json`、`quiz.json`、`track02-kappa.json`、Round 2 的 A 标签或 `.tmp` 下任何 A 文件。

A 由全新上下文独立标注同一组 40 对；B 完成后运行 `pnpm track02:kappa --round2` 计算二值 κ（目标 ≥ 0.70），再逐条仲裁。

## Round 2 结果（2026-12-14）

- 40 对；`observedAgreement=0.975`，`expectedAgreement=0.5`，**Cohen's κ=0.95**，`pass=true`。
- 唯一分歧 `r2-34`（DHCP relay ← Subnets）：A 判 `not_prerequisite`，B 判 `prerequisite`。
- 仲裁：保留 **soft** 上下文边，不列为 hard 先修；A/B 原始标签不改，记录在 [track02-round2-arbitration.json](file:///h:/ExamGraph/data/fixtures/annotation/track02-round2-arbitration.json)。
- 原始标注归档：`data/fixtures/annotation/track02-round2-annotator-a.json`、`track02-round2-annotator-b.csv`；κ 结果在 `data/fixtures/annotation/track02-round2-kappa.json`。
- 20 个正例全部有 hard/soft 边，20 个负例全部无对应边。

## 与最终图谱的关系（2026-12-14 修订）

- **Round 1 的 49 对是金标边的主要来源**，不是"不用于最终图谱"：其中 25 对双方标签一致直接采用，24 处分歧已逐条仲裁并归档在 [track02-round1-arbitration.json](file:///h:/ExamGraph/data/fixtures/annotation/track02-round1-arbitration.json)（15 条判 hard、6 条判 soft、3 条删除）。
- Round 2 的 40 对**全部是 Round 1 已标注过的同一批节点对**，因此本轮 κ 只能作为复测证据；边存在性与强度以 Round 1 双人标签 + 仲裁为准，Round 2 用于核对二值判断的稳定性，不作为唯一依据。
- 原先 10 条两轮都无标注的边已从 `graph.json` 移除（清单见 [Round 3 说明](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-round3-README.md)）。
- 为补上"未见过的节点对"这一独立性缺口，另做 Round 3：40 对全部是当时图谱中不存在的节点对，只有双方都判 `prerequisite` 的候选才入图。
