# 开发日报 · AGENT-05 · 2026-12-15

本轮获批范围为 `AGENT-05`（T6，7h，S5 确定性校验与剪环），负责人 2026-12-15 确认并裁决 D8 同向重边优先级（置信度优先，平手 `hard > soft > related`）。独立验收由未参与实现、全新上下文的子代理完成 round 1，AC1–AC5 全部 PASS，证据经反作弊核对通过。开发方与验收方各自执行的 `pnpm verify` 均退出 0，`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规。代码、测试与独立验收报告已按 feature 提交（`eab9264`）；共享状态、验收索引、交接文档与本日报见随后的归档提交。

## 完成

- 交付 `packages/agent/src/validate/scc.ts`：纯函数 Kahn 拓扑排序（含 `remaining` 余环节点）、`hasDirectedCycle`、确定性 Tarjan 强连通分量 `tarjanScc`，以及按调用方优先级迭代剪环的 `cutCyclesToDag`；只对约束边成环，非约束边原样保留，同输入同输出且不修改入参。
- 交付 `packages/agent/src/stages/s5-validate.ts`：
  - 证据合法性过滤：按 `docId/page/blocks` 映射真实支撑块，剔除无效引用并统计；无有效证据时先查 `pageSpan.from` 首页首块，再只在同文档 `pageSpan` 内按页序/块序寻找真实块回退绑定；回退成功对带 `weight` 节点降低 `weight.confidence`（×0.8，clamp 与 6 位取整）并写 `confidenceAdjustments`/告警；整个页幅无依据则进入 `pendingNodes`/`pendingNodeIds`、告警待补且不发布，关联边随之丢弃。
  - 近重复合并：同章标题 NFKC/去空白/小写归一后 Levenshtein ≤2 且相似度 ≥0.88，或同文档页码闭区间 IoU 严格 >0.7；并查集分组、保留先出现主节点、并集证据/术语/页幅/权重（取组内最低 confidence），记录 `mergeGroups` 并重映射边端点。
  - 自环与同向重边清理：删除自环与端点未发布边；同向重边按负责人 D8 裁决置信度优先、平手 `hard > soft > related`，再按 `why` 长度降序/字典序/边 id 决胜；反向边与反向 related 不误删；边证据同样过滤无效引用。
  - Tarjan SCC 最小代价剪环：只在 `hard ∪ soft` 子图检测；排序键为 soft 先于 hard → 同类型 confidence 升序 → 跨章且逆页码优先 → 边 id 升序；被剪边保留原 id/端点/置信度/证据/来源，类型降为 `related`，`why` 逐字追加「（因形成循环依赖已自动降级，请人工核对）」，记录 `cycleCuts` 并逐边告警，迭代至无环。
- 新增提示/公开导出：`packages/agent/src/index.ts` 导出 `scc` 与 `s5-validate`；新增单测 2 文件 30 条（含 20 组 AC1 环样本、Tarjan 直测、AC2–AC5 专项、D8/自环/重映射/幂等/空输入等）。19 个变异全部拦截（覆盖合并标题/IoU 条件与边界、边重映射、自环、D8 优先级、回退首块扫描、跨文档借用、降权、待补发布、空文本块、soft/hard 优先级、置信度/逆页决胜、降级文案/ID、related 进入剪环、迭代剪环、Tarjan on-stack 等）。

## 独立验收

round 1 总判定 PASS，AC1–AC5 全 PASS，报告见 [qa_reports/AGENT-05-round1.md](../qa_reports/AGENT-05-round1.md)。

- **AC1**：独立构造 20 组含人造环与 related 边样本（3–7 节点，含额外环/弦边），仅以 `hard ∪ soft` 做独立 Kahn，20/20 组无环、全部节点覆盖、related 原 ID/端点/why 可回查、每组有剪环告警（`AC1_ALL_20_PASS=true`）。
- **AC2**：4 节点 SCC 中 soft 边 `soft-c-d` 置信度 0.99、三条 hard 边 0.4/0.5/0.6，仍仅剪 `soft-c-d`，hard 均保留，剪后无环。
- **AC3**：2 次剪环使 related 由 2 增至 4（增量 = 剪边数）；降级边保留原字段，`why` 逐字追加固定文案，告警含边 ID 与「循环依赖」。
- **AC4**：同章同标题不重叠合并为 1（`SAME_CHAPTER_SIMILAR_TITLE`）；同章不同标题同文档 IoU=0.875 合并为 1（`PAGE_SPAN_IOU`）；均不命中保留 2 节点；IoU=0.7 边界不合并；门槛列明为距离 ≤2、相似度 ≥0.88、IoU 严格 >0.7。
- **AC5**：起始页空但页幅内有支撑块时绑定正确块 `support-3`、置信度 0.8→0.64 并告警；整段无据节点 `n-noev` 待补未发布且关联边丢弃；他文档同页同块 ID 不借用，输出不含他文档内容/ID。
- **任务级与附加检查**：自环/同向重边按 D8 通过；确定性/入参不变/重跑幂等通过；首块回退、部分无效证据、跨章逆页码、边证据过滤、Tarjan/Kahn/剪环直接调用均通过；`pnpm verify` 退出 0（agent 72 测试全过，含新增 30 条），`pnpm schema:check` 32/32 一致，`packages/schema` 无改动，无密钥入库，ADR-3 0 违规，新文件无 `node:*`/IO/时间/随机/LLM 依赖。

## 关键决策

- **D8 负责人裁决**：同向重边保留顺序为 `confidence` 更高者优先；置信度相同再按 `hard > soft > related`；仍相同按 `why` 长度降序、`why` 字典序、边 id 升序确定性决胜（已写入 handoff §十一）。
- **编辑距离门槛**：§5.6 未给出数值，实现导出 `S5_TITLE_MAX_EDIT_DISTANCE=2`、`S5_TITLE_MIN_SIMILARITY=0.88`，同章标题经 NFKC/去空白/小写归一后需同时满足距离 ≤2 与相似度 ≥0.88；页码 IoU 使用闭区间、严格 >0.7。
- **回退置信度与 S3 兼容**：`S5Node.weight` 可选；带 `weight` 节点回退时将 `weight.confidence ×0.8`（clamp [0,1]），无 `weight` 的 S3 节点通过 `confidenceAdjustments` 记录系数 0.8 与回退证据，供下游 S7 消费。
- **剪环优先级与降级**：soft 先于 hard；同类型置信度低者先行；再以跨章且逆页码优先（同文档按 `pageSpan.from`，跨文档按章节/文档顺序兜底）；迭代重算 SCC 直至无环；被剪边保留原 ID/字段并降为 related、追加固定文案、逐边告警。
- **证据校验边界**：有效块要求同文档同页存在且具备非空文本/图注/术语/LaTeX/读法；回退搜索严格限制在同一文档的 `pageSpan.from..to`，不跨文档借用；空 `blocks` 不视为真实证据；未修改 schema、API 或公开导出既有契约。

## 遗留问题

- 无阻塞项。非阻塞观察：S3 节点不带 `weight`/`minutes`，回退降权以 `confidenceAdjustments` 承载；下游 S7（AGENT-07）装配权重时需消费该调整系数，确保「降低 weight.confidence」在全链路落地。若后续调整标题门槛、回退系数、D8 优先级或跨章判定口径，需重跑 AC1–AC5 与任务级核对。

## 下一步

独立验收报告已审核归档，完成状态、交接文档与验收索引已同步。当前 `pnpm workflow:context` 唯一候选为 `AGENT-06`（T6，8h，S6 多信号对齐），其依赖 `AGENT-05`、`AGENT-02` 已满足；按 `AGENTS.md` §3.1 需先向负责人提出范围并确认后再开始。
