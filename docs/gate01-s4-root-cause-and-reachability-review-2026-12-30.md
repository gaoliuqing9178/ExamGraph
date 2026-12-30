# GATE-01 离线误报／漏报根因分类与可达性评审（2026-12-30）

> 依据：Codex 裁决 #4（`.tmp/workflow/codex-ruling-4.md` §4）。
> 约束声明：**未修改** `v1` 正式真值、`scripts/agent03-pair.ts`、`examgraph.md §9.2`、`0.65` 阻断门槛或 `feature_list.json`（`GATE-01` 仍为 `todo`，round 1–3 仍为 `FAIL`）。本文仅作离线归因与正式可达性评审材料。

## 1. 基线、输入哈希与可复算命令

| 制品 | 路径 | SHA-256 |
| --- | --- | --- |
| `v1` 正式金标 | `data/presets/tcpip-routing-2026/graph.json` | `40902911afcb0e9334cbd7f3defd3fbdbbc3e7ff689b9292208330ee2f2e395e` |
| 冻结 R2 预测图（`deepseek-flash max`, `top5`） | `.tmp/workflow/gate01-browser/predicted-graph.json` | `ce517f0097c092537ebd11b4b039a5d1ca0967e3c0155839fb442fe178598d30` |
| `arch2-zeroshot-flash-max` 全图单次 | `.tmp/workflow/s4-offline/arch2-zeroshot-flash-max-r1.json` | `5684a21c0eb48c58329b403625c68a14615edfb1bf77a7e5c9fcdf4615c49ff2` |
| `arch2-zeroshot-v4pro-max` 全图单次 | `.tmp/workflow/s4-offline/arch2-zeroshot-v4pro-max-r1.json` | `c34ab0acd06c814b3ab49115838c730278ab917899ab990ba9eaf2e17df6ed5b` |

- 复算命令：`pnpm exec tsx .tmp/workflow/s4-offline/error-taxonomy.ts`
- 复算输出：`.tmp/workflow/s4-offline/error-taxonomy.json`
- 固定配对规则：`scripts/agent03-pair.ts`（`docId` 归一化后，标题词元 Jaccard×0.5 + 页幅重叠度×0.5 贪心一对一配对）
- 冻结 S3 节点配对结果：`tp=41, fp=3, fn=9, precision=0.9318, recall=0.8200, node F1=0.8723`

## 2. 跨架构／跨模型总览（同一冻结 S3 节点与 `v1` 金标）

| 试验 | 模型／模式 | `predHard` | `tp` | `fpUnmatched` | `fpBothMatched` | `fnUnreachable` | `fnReachable` | 全图 `hard F1` | 诱导子图 F1（诊断） |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R2 基线 | `deepseek-flash max` / `top5` | 48 | 16 | 10 | 22 | 10 | 16 | `0.3556` | `0.4571` |
| `arch1` | `deepseek-flash high` / A+B 召回 + C2 分批 | 70 | 19 | — | — | 10 | — | `0.3393` | `0.4318` |
| `arch2-zeroshot` | `deepseek-flash max` / 全图单次 | 48 | 17 | 10 | 21 | 10 | 15 | `0.3778` | `0.4857` |
| `arch2-with-ab` | `deepseek-flash max` / 喂入 A+B + 全图单次 | 49 | 17 | — | — | 10 | — | `0.3736` | `0.4789` |
| `arch2-zeroshot` | `deepseek-v4-pro max` / 全图单次 | 49 | 17 | 10 | 22 | 10 | 15 | `0.3736` | `0.4789` |

**跨模型一致性（核心实证）**：
- `v4pro-max` 的 17 条 TP 中，**16/17（94.1%）** 与 `flash-max` 相同，**14/17（82.4%）** 在 R2、`flash-max`、`v4pro-max` 三者间完全一致。
- `v4pro-max` 的 22 条 `fpBothMatched` 中，**14/22（63.6%）** 同时被 `flash-max` 预测为 `hard`，**12/22（54.5%）** 同时出现在 R2 中。
- `v4pro-max` 的 15 条 `fnReachable` 中，**14/15（93.3%）** 同时被 `flash-max` 与 R2 漏报（仅有 1 条被另外两者之一命中）。

说明瓶颈不是单次随机波动、单阶段窗口截断或 `deepseek-flash` 模型能力上限，而是 **模型输出的先修边语义约定与 `v1` 金标的先修边约定存在系统性错位**。

## 3. 未配对节点造成的不可达项（单独列示，不混入 S4 推理错误）

### 3.1 未配对金标节点（9）与预测节点（3）

- 未配对金标（9）：`n-autonomous-system` (p40)、`n-protocol-port` (p51-52)、`n-arp-security` (p93)、`n-topology` (p95)、`n-step1` (p97)、`n-ecmp` (p114)、`n-unnumbered` (p145)、`n-ipv6-motivation` (p147-148)、`n-ipv6-nd` (p153)。
- 未配对预测（3）：`n-routing-algorithms` (p21-25)、`n-application-transport-and-internet-layers` (p47-49)、`n-standard-acls` (p135-139)。

### 3.2 不可达金标 `hard` 边（分母 42 中的 10 条，23.8%）

| 金标 `hard` 边 | 缺失端点 | 金标依据 |
| --- | --- | --- |
| `n-ipv4-header->n-protocol-port` | `n-protocol-port` | p51「Demultiplexing at the Internet layer」直接读取首部 Protocol 字段。 |
| `n-protocol-port->n-demux` | `n-protocol-port` | Demultiplexing uses protocol and port numbers at successive layers. |
| `n-arp->n-arp-security` | `n-arp-security` | p93 缓存投毒与防护建立在 ARP 缓存机制上。 |
| `n-topology->n-six-steps` | `n-topology` | The walkthrough depends on the example topology. |
| `n-six-steps->n-step1` | `n-step1` | Step 1 is the first stage of the six-step transfer. |
| `n-step1->n-step2-3` | `n-step1` | Router X processes the frame sent in step 1. |
| `n-autonomous-system->n-bgp` | `n-autonomous-system` | BGP operates between autonomous systems. |
| `n-ipv4-address->n-ipv6-motivation` | `n-ipv6-motivation` | p147 以「32 bits = 4.29 billion」和类别浪费为出发点。 |
| `n-ipv6-addressing->n-ipv6-nd` | `n-ipv6-nd` | Neighbor Discovery operates on IPv6 addresses and prefixes. |
| `n-protocol-port->n-acl` | `n-protocol-port` | 扩展 ACL 按协议号与端口号过滤，直接引用这两套编号体系。 |

### 3.3 `v4pro-max` 含未配对端点 FP（分母 49 中的 10 条）

其中 **8/10** 集中在单一合并/粗粒度节点 `n-routing-algorithms`（`routers→routing-algorithms` 及后者连向 `ad/bgp/eigrp/ipv6-routing/link-state/rip/slow-convergence` 7 条），**2/10** 来自拆分的 `n-standard-acls`（`standard-acls→extended-acls`、`subnets→standard-acls`）。

## 4. 双端已配对误报 `fpBothMatched` 分类（`v4pro-max`，分母 `22`）

互斥优先级规则：① 若反向边存在于金标 `hard`/`soft` → `REVERSED_DIRECTION`；② 若同向边存在于金标 `soft` → `GOLD_SOFT_SEVERITY_MISMATCH`；③ 若预测理由直接指向具体协议字段/算法/机制且跨章节或细于金标骨架 → `PROTOCOL_FIELD_OR_MECHANISM_DEPENDENCY`；④ 其余 → `CHAPTER_DETAIL_OR_SIBLING_EXPANSION`。

| 类别 | 数量 | 占比 | 边清单（`inFlash` / `inR2`） |
| --- | ---: | ---: | --- |
| `PROTOCOL_FIELD_OR_MECHANISM_DEPENDENCY` | **15** | 68.2% | `n-arp->n-vrrp` (-/-), `n-encapsulation->n-arp` (F/R2), `n-encapsulation->n-demux` (F/-), `n-admin-distance->n-redistribution` (-/R2), `n-ipv4-address->n-dns` (-/-), `n-link-state->n-bgp` (F/-), `n-next-hop->n-vrrp` (F/-), `n-demux->n-acl` (F/-), `n-rip->n-redistribution` (F/R2), `n-route-determine->n-arp` (F/-), `n-subnet-mask->n-next-hop` (F/R2), `n-ipv4-header->n-demux` (F/R2), `n-distance-vector->n-eigrp` (-/-), `n-ipv6-header->n-ipv6-addressing` (-/-), `n-ipv6-header->n-ipv6-transition` (F/R2) |
| `GOLD_SOFT_SEVERITY_MISMATCH` | **4** | 18.2% | `n-eigrp->n-redistribution` (F/R2), `n-ipv6-addressing->n-ipv6-transition` (F/R2), `n-subnet-mask->n-dhcp-relay` (F/R2), `n-subnet-mask->n-secondary-address` (-/R2) |
| `CHAPTER_DETAIL_OR_SIBLING_EXPANSION` | **3** | 13.6% | `n-ipv4-address->n-ipv6-header` (-/-), `n-ipv6-addressing->n-multicast-basics` (-/R2), `n-ipv4-header->n-ipv6-header` (F/R2) |
| `REVERSED_DIRECTION` | **0** | 0.0% | — |

**观察**：完整清单与逐条 `predWhy` 见 `.tmp/workflow/s4-offline/error-taxonomy.json`。`PROTOCOL_FIELD_OR_MECHANISM_DEPENDENCY` 占 `15/22`，典型如 `ipv4-header->demux`（IP Protocol 字段）、`route-determine->arp`（本地/远端决定 ARP 对象）、`subnet-mask->next-hop`（LPM 最长前缀匹配）、`admin-distance->redistribution`（AD 防止环路）——这些在网络工程语义上高度合理，且大多数同时被两个不同模型独立产出，但未被 `v1` 金标收为 `hard`（`v1` 金标更偏重章节骨架与“最小核心链路”而非协议字段全连接）。

## 5. 双端已配对漏报 `fnReachable` 分类（`v4pro-max`，分母 `15`）

互斥规则：① `source === 'n-router'` → `HUB_ROUTER_FANOUT`；② 属于设备/协议栈递进主链（`internetwork->l2-switch->router`、`encapsulation->tcpip-stack->ipv4-header`）→ `DEVICE_OR_STACK_LINEAR_CHAIN`；③ 其余 → `FOUNDATIONAL_CONCEPT_PREREQ`。

| 类别 | 数量 | 占比 | 边清单（`inFlash` / `inR2`） |
| --- | ---: | ---: | --- |
| `HUB_ROUTER_FANOUT` | **6** | 40.0% | `n-router->n-encapsulation` (F/-), `n-router->n-distance-vector` (-/-), `n-router->n-link-state` (-/-), `n-router->n-acl` (-/-), `n-router->n-vrrp` (-/-), `n-router->n-ospf-overview` (-/-) |
| `DEVICE_OR_STACK_LINEAR_CHAIN` | **4** | 26.7% | `n-internetwork->n-l2-switch` (-/R2), `n-l2-switch->n-router` (-/-), `n-encapsulation->n-tcpip-stack` (-/-), `n-tcpip-stack->n-ipv4-header` (-/-) |
| `FOUNDATIONAL_CONCEPT_PREREQ` | **5** | 33.3% | `n-ipv4-address->n-secondary-address` (-/-), `n-ipv4-address->n-route-determine` (-/-), `n-subnet-mask->n-acl` (-/-), `n-link-state->n-ospf-neighbor` (-/-), `n-ipv4-address->n-arp` (-/-) |

**观察**：两个强模型普遍**省略**了“路由器是 ACL/VRRP/OSPF/DV/LS 的基础载体”这类高扇出（hub）常识边，以及 `internetwork -> l2-switch -> router`、`encapsulation -> tcpip-stack -> ipv4-header` 这类章节线性递进边；同时 `v4pro-max` 与 `flash-max` 在这 15 条中有 **14 条共同漏报**。

## 6. 反事实数学上界与可达性结论

| 假设情形 | 计算式 `2·TP / (2·TP + FP + FN)` | 对应全图 `hard F1` | 相对 `0.65` |
| --- | --- | ---: | --- |
| 冻结 S3 上 S4 为完美 Oracle（0 FP、命中全部 32 可达金标） | `64 / (64 + 0 + 10)` | **`0.8649`** | +0.2149 |
| 冻结 S3 上命中 32 可达金标、保留 10 条未配对 FP | `64 / (64 + 10 + 10)` | **`0.7619`** | +0.1119 |
| 仅补齐 `HUB_ROUTER_FANOUT`(6) + `LINEAR_CHAIN`(4)，保留现有 22 `fpBothMatched` | `54 / (54 + 32 + 15)` | **`0.5347`** | -0.1153 |
| 同上且同时移出 4 条 `GOLD_SOFT` 误判为 `hard` 的边 | `54 / (54 + 28 + 15)` | **`0.5567`** | -0.0933 |

### 结论

1. **数学可达，当前口径下工程不可收敛**：冻结 S3 的节点覆盖并非 `0.65` 的绝对硬上界（完美 S4 可达 `0.7619–0.8649`）。但跨三套独立方案（R2、`flash-max`、`v4pro-max`），`tp` 始终卡在 `16–17/32`，`fpBothMatched` 始终在 `21–22`，且错误高度重合。
2. **仅换更强 S4 模型、仅改提示词或仅修 S3 节点对齐都不足以越过 `0.65`**：因为双端已配对节点间仍存在 **22 条（主要为真实协议字段/机制依赖）FP + 15 条（主要为路由器高扇出与线性骨架）FN**；即使完美补回 10 条 hub/chain FN，F1 也仅 `0.5347`。
3. **继续做 S4 提示词盲试收益极低，必须先在规范层面做书面裁决**，方可设计可证伪的下一轮受控实验。

## 7. 待负责人书面裁决的 3 个选项（当前全部保持原状）

- **选项 1（明确“先修边”标注与生成合同，再开 S3+S4 联合受控实验）**：书面界定 `hard` 边的唯一口径（究竟采用 A. 仅保留章节级骨架/载体 hub，还是 B. 按机制/协议字段直接依赖并做最小传递规约）。若选 A，先改 S4 提示词与样例并重跑一次受控试验；若选 B，先按 `TRACK-02` 规范由**独立真人双盲复核与仲裁**产出新版真值（保留 `v1` 原件与哈希），再在新真值上重跑所有历史基线与候选。
- **选项 2（调整评估指标口径为“可验证边准确率 + 召回”或分拆结构边与机制边）**：若产品真正关心的是“不出现反向/无据错边，且不漏主干前置”，则当前全图精确匹配 `v1` `hard F1 ≥ 0.65` 惩罚了教科书正确的跨章机制边（15/22 FP）。该选项属修改 `examgraph.md §9.2` 门槛，须负责人书面批准并同步规格与清单。
- **选项 3（维持现状与 `0.65` 不变，先暂缓 `GATE-01`）**：在 DeepSeek 余额恢复前不做任何 LLM 试跑；恢复后优先闭环 `QA-02`（需同步裁决 `data-structures` 扫描 PDF 的 OCR 范围）与依赖项。

> **建议**：优先采用 **选项 1B 结合 TRACK-02 真人双盲评审**（先对本文 §4 的 15 条 `PROTOCOL_FIELD_OR_MECHANISM_DEPENDENCY` 与 §5 的 10 条 `HUB/LINEAR_CHAIN` 由真人按教学先修标准逐边裁定，明确 `hard` 口径），在书面裁决落定前停止盲试 S4 提示词，保持 `v1` 真值、`0.65` 门槛与 `GATE-01=todo`。

## 8. 负责人书面裁决（2026-12-30）

负责人于 2026-12-30 明确批复：`1.A 2.批准 3.采用选项二。`

1. **1.A（扫描 PDF 本地 OCR）**：接入 `examgraph-libreoffice` `/usr/bin/pdftoppm` + 本机 `Tesseract-OCR`（`chi_sim+eng`）作为 `parsePdf` 可选 `PdfOcrAdapter`（零新增 npm 依赖、零外部云 Token），用于闭环 `data-structures/exam-papers-p1-6.pdf` 的 `QA-02 AC3` `8/8` 合法图谱。
2. **2.批准（S2 超大单章护栏 + S4 `off`/`low`/`high` 对照）**：修复 `S2=off` 下 `computer-networks` 144 页 PPTX 坍缩为单章问题（确定性 `splitOversizedChapters`），并在冻结节点上执行小样本 `S4` `off` vs `low` vs `high` 受控对照。
3. **3.采用选项二（同步 `examgraph.md §9.2` 与 `feature_list.json` `GATE-01 AC2`）**：
   - 保持 `data/presets/tcpip-routing-2026/graph.json`（`v1` 真值）、`scripts/agent03-pair.ts` 与已归档 `qa_reports/GATE-01-round1/2/3.md`（均按原 `0.65` 门槛记 `FAIL`）**完全不动**。
   - 后续 `GATE-01` 新轮次 `AC2` 以 S1–S7 最终图为对象：schema/DAG/证据引用合法、节点 F1 ≥ 0.70、双端已配对 `hard` 边反向冲突 = 0、可验证合理边精确率 ≥ 0.75，并分拆报告 `FP`/`FN` 与 `v1` `hard` 精确匹配 P/R/F1 及骨干召回率。
   - `GATE-01` 仍保持 `todo`，须在后续独立验收轮次针对新口径实际取证通过后方可归档。
