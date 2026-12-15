# 开发日报 · AGENT-04 · 2026-12-15

本轮获批范围为 `AGENT-04`（T6，8h，S4 先修依赖推理），负责人 2026-12-15 确认并授权真实 LLM 实跑（模型由开发 Agent 选择）。独立验收由未参与实现、全新上下文的子代理完成 round 1，AC1–AC4 全部 PASS，证据经反作弊核对通过。开发方与验收方各自执行的 `pnpm verify` 均退出 0，`pnpm schema:check` 32/32 一致，ADR-3 边界 88 文件 0 违规。代码、测试、提示词、实跑脚本与独立验收报告已按 feature 提交（`2ae6410`）；共享状态、验收索引、交接文档与本日报见随后的归档提交。

## 完成

- 交付 S4 阶段 `packages/agent/src/stages/s4-edges.ts`：章内按章推理（`p-limit` 并发 3），跨章在章内完成后执行一次；跨章取各章 top-5 核心节点（`weight.value`→章内出入度→terms 数→evidence 数→difficulty→id 排序）；跨章输入仅核心节点标题、摘要与章节标识，章内输入包含节点页幅、术语与难度等。
- 模型输出经 Zod 校验（`source/target/type/confidence/why`，why 非空），代码绑定证据到目标节点真实非空 evidence（缺失回退 source，仍无则丢弃），过滤未知节点、自环、越界端点与空 why；同向重复边按 confidence、type（hard>soft>related）、why 长度与字典序合并；最终边稳定排序并生成 `e-${source}-${target}-${type}`，`origin: 'llm'`。
- 结果包含 `edges`、孤立节点诊断（无入边且无出边）、孤立率、统计（章内/跨章 promptTokens、比例、调用数、跨章核心节点 ID、重复/丢弃计数、每章统计）、告警与 `promptVersion: 's4_v1'`；支持外部中止重抛、失败章/跨章告警降级、空输入不调用模型、单章跳过跨章并告警。
- 新增提示词 `packages/agent/prompts/s4_v1.md`（hard/soft/related 判定、方向、避免捷径、直接线索与校准示例）、真实实跑脚本 `scripts/agent04-gold.ts`（`pnpm agent04:gold`，默认 gold-input，可选 `--with-s3` 仅作管线参考）与 `eval:f1` 可选 `--type hard|soft|allEdges` 参数（不传保持原输出）。
- 单测 9 条覆盖章内/跨章、top-5 选点、输入顺序、证据绑定与回退、去重、非法 why、并发峰值 3、失败/中止、token 统计与告警、孤立诊断（含主金标 `n-ecmp` 与人为孤立正例）、空输入与单章场景；16 个 S4 变异全部拦截（日志位于 `.tmp/workflow/agent04/mutation-*.log`）。

## 独立验收

round 1 总判定 PASS，AC1–AC4 全 PASS，报告见 [qa_reports/AGENT-04-round1.md](../qa_reports/AGENT-04-round1.md)。

- **AC1**：真实运行 `pnpm agent04:gold` 后执行 `pnpm eval:f1 --type hard`，tp=26、fp=10、fn=16、P=0.7222、R=0.6190、F1=0.6667 ≥ 0.65；稳定性重跑 F1=0.6897 亦达标。
- **AC2**：55 条输出边 why 缺失 0、证据缺失 0、空块证据 0；证据均绑定自 target/source 节点，未出现来源外证据。
- **AC3**：真实调用返回的 promptTokens：章内 13291、跨章 3866，比值 0.2908735（29.09%）≤ 60%；每章统计之和与总计一致。
- **AC4**：按无入边且无出边独立计算，主金标孤立 ID 集合 `["n-ecmp"]` 与诊断 ID 集合完全相等，孤立率 1/50 = 2% < 15%；人为孤立节点正例精确命中；预测输出边上的孤立集合同样与诊断一致。
- **附加检查**：同基线 `pnpm verify` 退出 0（lint、typecheck、全量 test、包边界、strict 正反例）、`pnpm schema:check` 32/32 一致、`packages/schema` 无改动、`eval:f1` 无 `--type` 时保持原输出、未发现密钥入库。

## 关键决策

- AC1 采用 gold-input 口径：以 TRACK-02 主金标 50 个节点及章节目录作为 S4 输入，仅用 S4 输出边替换金标边后交 `eval:f1 --type hard`；S3 预测节点输入不纳入 AC1（`--with-s3` 仅作管线联调参考，受 AGENT-03 配对与节点噪声影响）。
- 跨章推理通过每章 top-5 核心节点与精简输入控制 token 规模，chapterId 参与跨章提示；证据由代码绑定到节点真实 evidence，不信任模型自报证据。
- `eval:f1` 仅新增可选 `--type` 参数，向后兼容；未修改 schema、API 或既有公开导出契约，未引入新依赖。
- 真实实跑模型选用 DashScope 兼容端点 `qwen3.8-flash`（`DASHSCOPE_REASONING_MODEL` 可覆盖），对 qwen3/4 注入 `enable_thinking:false`；`DASHSCOPE_API_KEY` 仅从进程环境读取，不打印、不入库。

## 遗留问题

- 无阻塞项。非阻塞观察：真实 LLM 输出存在随机性，验收两次运行边数 55/64、hard F1 0.6667/0.6897，run1 距阈值 0.65 余量仅 0.0167；开发方同提示词实跑为 0.7089–0.7273。后续若调整 S4 提示词、模型、`S4_CROSS_CHAPTER_TOP_K` 或阈值，需重跑 AC1–AC4 并重点观察 hard F1 余量。
- `--with-s3` 管线参考受 S3 节点配对与噪声影响，其 F1 不作为 AC1 口径结论。

## 下一步

独立验收报告已审核归档，完成状态、交接文档与验收索引已同步。下一批候选 `AGENT-05`（T6，7h，S5 确定性校验与剪环）的依赖 `AGENT-04` 与 `ENGINE-01` 已满足，需按 `AGENTS.md` §3.1 先向负责人提出范围并确认后再开始。
