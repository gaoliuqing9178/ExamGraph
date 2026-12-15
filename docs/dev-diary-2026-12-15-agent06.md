# 开发日报 · AGENT-06 · 2026-12-15

本轮在负责人「消失一段时间、全部决策由开发 Agent 执行并至少推进 4 个 feature」的授权下推进，首个交付为 `AGENT-06`（T6，8h，S6 多信号对齐：真题/范围/作业 → `ExamQuestion` / `ScopeSignal` / `HomeworkItem`）。独立验收由未参与实现、全新上下文的子代理完成 round 1，AC1–AC4 全部 PASS，报告见 [qa_reports/AGENT-06-round1.md](../qa_reports/AGENT-06-round1.md)。代码与报告已按 feature 提交（`b7b6045`）；共享状态、验收索引、交接文档与本日报见随后归档提交。

## 完成

- 交付 `packages/agent/src/stages/s6-signals.ts`：
  - 真题：`splitExamQuestions` 确定性切分题干（编号/无编号/多行/分值/题型），`s6_exam_v1.md` 调 reasoning 模型输出 1–3 个节点分摊；`normalizeExamAllocations` 过滤未知节点与非正 share、合并重复、按 share 降序截断，并以最大余数法按 1e-6 精度归一，保证 share 和恒为 1；模型失败/空分摊按标题与术语词面兜底，仍无匹配则丢弃并告警。
  - 范围：`s6_scope_v1.md` 调 reasoning 模型区分 `in`/`key`；模型输出后由确定性否定守卫按分句排除「不考/不要求/不在范围/除…外/not tested/excluded」等明确否定项；模型失败时按同一规则词面兜底并区分 `in`/`key`。
  - 作业：按行切分条目，使用确定性标题/术语匹配（最多 3 节点），不调用模型；未匹配项跳过。
  - 三类信号全无时直接跳过并标 `degraded=true`、`signalSummary.overallConfidence='low'`，不调用模型；有信号时按加权平均置信度给出 low/medium/high。
  - 输入输出统计 `stats`（各路径计数、llmCalls、maxShareDeviation），支持并发限制、逐题重试与中止信号传播。
- 新增提示词 `packages/agent/prompts/s6_exam_v1.md`、`s6_scope_v1.md`，公开导出经 `packages/agent/src/index.ts` 追加；新增 `pnpm agent06:gold` 真实评测脚本（`scripts/agent06-gold.ts`），AC1 随机 50 题生成 + AC2 金标 50 题 Top-1/Top-3 命中率并写 `.tmp/workflow/agent06/` 产物。
- 新增单测 `packages/agent/src/stages/s6-signals.test.ts`（13 条），覆盖切分、share 归一、AC1 随机 50 题、AC2 输入/输出结构、AC3 三类信号、AC4 肯定/否定、模型失败兜底、中止传播与确定性。

## 独立验收

round 1 总判定 PASS，AC1–AC4 全 PASS：

- **AC1**：独立黑盒随机 50 题（含重复/未知节点、2–6 条原始分摊）经 `alignSignals` 产出 50 题，50/50 为多节点题、无超过 3 节点，share 和最大偏差 `1.1102230246251565e-16` < `1e-9`。
- **AC2**：真实 reasoning 模型 `qwen3.8-flash` 对 TRACK-02 主金标 50 题评测：`top3HitCount=50`、`top3HitRate=1` ≥ `0.65`（`top1HitRate=0.98`、0 兜底、0 非法 nodeId、`allChecksPass=true`）；独立重算 `predicted-exams.json` 结果一致。
- **AC3**：仅课件时无模型调用、`skipped=true`、`degraded=true`、`overallConfidence=low` 且三类产物均为 0；仅范围产出 1 条 `ScopeSignal`；仅作业产出 2 条 `HomeworkItem` 且无模型调用。
- **AC4**：同一段范围文本含肯定重点 A（Routing and forwarding）与明确不考 B（ARP spoofing），模型故意误报 A/B/幽灵节点时 `matches` 仅保留 A、`scopeNegatedExcludedCount=1`；模型失败词面兜底路径同样仅保留 A、B 未进入肯定匹配。
- **附加检查**：独立 `pnpm verify` 退出码 0（lint、typecheck、全量 test、边界 88 文件 0 违规、strict 正反例；Docker 不可用导致既有 DB/API 集成测试按环境门控跳过）；`pnpm schema:check` 32/32 一致；构建产物 dist 冒烟导出齐全且可读取新提示词；密钥扫描 0 命中；未改 schema/API/既有导出。

开发方本地共执行 12 个守卫变异（share 原始值、未知节点过滤、最多 3 节点、否定守卫、否定分句判定、跳过标志、置信度阈值、词面兜底、作业匹配、范围 key 标记、空分摊重试、最大余数分配），12/12 被测试拦截。

## 关键决策

- **题干与分值**：切分器覆盖编号/无编号/多行；分值从括号、“N 分/N points/分值”提取并从题干移除，缺省 1；题型按判断/选择/计算关键词识别，缺省 `short_answer`。
- **share 恒为 1**：归一化在过滤/去重/截断后进行；使用最大余数法（1e-6 精度）确保多节点 share 和偏差 ≤ 1e-15 量级；单节点固定 share=1。
- **否定守卫**：范围对齐不依赖模型遵守否定约束——对每个节点检查分句否定（中文/英文固定模式），命中即从肯定匹配排除并计数/告警。
- **跳过口径**：无任何有效样本（含输入了文本但所有题/段均无匹配）同样跳过并标降级；仅课件时模型调用数为 0。
- **非阻塞观察**：§5.4 的 S6 模型角色写 `fast + reasoning`；实现实际真题分摊/范围对齐用 reasoning，题干切分、作业和否定守卫为确定性代码，不影响 AC。真实 LLM 单次运行 Top-3 相对 0.65 阈值余量 0.35。

## 遗留问题

无阻塞项。非阻塞观察：真实模型存在随机性，后续调整 S6 提示词或模型需重跑 `pnpm agent06:gold` AC1–AC2；若需严格按 §5.4「fast 题干切分」使用 fast 模型，可后续在保持 AC 的前提下引入 fast 路径。

## 下一步

AGENT-06 已完成归档；`pnpm workflow:context` 当前候选为 `AGENT-07`（T6，5h，S7 权重融合与估时 + S12 结算），依赖 `AGENT-06`、`ENGINE-07` 已满足，继续按负责人授权范围推进。
