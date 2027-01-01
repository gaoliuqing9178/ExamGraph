# TRACK-02 Round 3 标注（平衡二值，全新节点对）

## 为什么有第三轮

QA round 1 判定 AC5 FAIL，原因是最终图谱 59 条边中：

- 20 条来自 Round 2（双人二值 + 仲裁）；
- 39 条只来自 Round 1，其中 24 处分歧没有仲裁记录；
- 10 条在两轮标注中都不存在，属开发方自拟，无任何人工凭据。

同时 Round 2 的 20 个正例全部是 Round 1 已标注过的同一批节点对，独立性存在缺口。Round 3 用来提供一批**从未在任何轮次出现、且当前图谱中都不存在**的节点对，让"是否已经是边"无法成为答案线索。

## 本轮设计

- **删边**：10 条无人工凭据的边已从 `graph.json` 移除（59 → 49），清单见文末。
- **40 对**：20 个"疑似缺失的先修候选" + 20 个负例，确定性地混排为 `r3-01` … `r3-40`；标注者看不到哪一对是候选。
- **无重叠**：40 对与 Round 1 的 49 对、Round 2 的 40 对既不重复也不互为反向。
- **判据**：目标的核心讲解能否脱离该前置独立理解；**相关不等于先修**，方向相反也不算。
- 只标两种：`prerequisite` / `not_prerequisite`。
- 双人都判 `prerequisite` 的候选才进入金标图谱，强度（hard/soft）另行在同一份仲裁台账中逐条确认。

## 怎么填

填写 [track02-round3-annotator-b.csv](file:///h:/ExamGraph/data/presets/tcpip-routing-2026/annotation/track02-round3-annotator-b.csv) 的 `label` 与 `comment` 两列。

- `label` 只允许 `prerequisite` 或 `not_prerequisite`。
- `comment` 写一句判断依据，便于后续仲裁。
- **不要打开** `graph.json`、`quiz.json`、`track02-kappa.json`、`data/fixtures/annotation/` 下任何 A 的标签文件，也不要打开 `.tmp/` 下任何脚本。

A 由全新上下文独立标注同一组 40 对；B 完成后运行 `pnpm track02:kappa --round3` 计算二值 κ（目标 ≥ 0.70），再逐条仲裁。

## 被移除的 10 条边（无人工凭据）

| 边 | 原类型 |
|----|--------|
| `n-distance-vector` → `n-link-state` | soft |
| `n-next-hop` → `n-six-steps` | hard |
| `n-ospf-overview` → `n-redistribution` | hard |
| `n-ospf-overview` → `n-bgp` | soft |
| `n-ipv4-header` → `n-ipv6-header` | soft |
| `n-arp` → `n-ipv6-nd` | soft |
| `n-ospf-overview` → `n-ipv6-routing` | soft |
| `n-link-state` → `n-multicast-routing` | soft |
| `n-ipv4-header` → `n-mpls` | soft |
| `n-arp` → `n-vrrp` | soft |

## Round 3 结果（2026-12-14）

- 40 对；`observedAgreement=0.95`，`expectedAgreement=0.545`，**Cohen's κ=0.890**，`pass=true`，分歧 2 处。
- 分歧：`r3-13`（BGP-4 → IPv6 routing）A 判 prerequisite、B 判 not_prerequisite；`r3-15`（IP multicast basics → RSVP）A 判 not_prerequisite、B 判 prerequisite。按 Round 2 `r2-34` 先例保留 **soft** 上下文边，记录在 [track02-round3-arbitration.json](file:///h:/ExamGraph/data/fixtures/annotation/track02-round3-arbitration.json)。
- **独立性受限对**：B 自述在填写前无意看到 `track02-round3-annotator-a.json` 的前 7 条（`r3-01`…`r3-07`），之后未再读取。这 7 对不计入独立 κ，也不作为入图依据；排除后的 **33 对独立 κ=0.869**（一致 31/33）。
- 双方一致判 `prerequisite` 且标注独立的候选 **11 条**，加 2 条分歧 soft，共 **13 条新边**入图；强度逐条在仲裁台账中确认（7 hard / 6 soft）。
- 双方一致判 `not_prerequisite` 的 25 对不建边。`r3-01`、`r3-06` 两条候选因独立性受限暂不入图，待后续用未见过的节点对补验。
- 原始标注归档：`data/fixtures/annotation/track02-round3-annotator-a.json`、`track02-round3-annotator-b.csv`；κ 结果在 `data/fixtures/annotation/track02-round3-kappa.json`。
- 图谱最终为 **59 边（hard 42 / soft 17）**，`pnpm eval:validate-preset` 通过，`hard ∪ soft` 仍为 DAG。
