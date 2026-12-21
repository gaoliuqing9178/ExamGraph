# 开发日报 · AGENT-08 · 2026-12-21

## 完成

- 交付 `packages/agent/src/coverage.ts`：原页材料收集（仅接受 `pageSpan` 与合法 evidence 页、过滤其他文档/空块）、术语抽取与段覆盖率（J = 命中术语 / 段内术语，J≥0.3 有依据；无术语分母按 0 视为未锚定）、整篇 `sourceCoverage`、合法证据白名单与回填、可朗读纯文本 Markdown 清洗与检测。
- 交付 `packages/agent/src/stages/s8-lecture.ts` 与 `packages/agent/prompts/s8_v1.md`：S8 讲义生成（reasoning 模型）、纯代码清洗与覆盖率校验、`sourceCoverage<0.6` 仅对未锚定段定向重写一次（达标段逐字段保持不变）、仍不达标标 `status='degraded'`、模型不可用/超预算/`budgetExhausted` 降级为含原页证据的 3–6 段原文大纲、计算/推导型 `workedExample` 缺失时定向补全一次、批量 `runS8Batch` 与 `buildDegradedLecture`。
- 交付 `packages/agent/src/stages/s9-quiz.ts`、`packages/agent/prompts/s9_generate_v1.md`、`packages/agent/prompts/s9_verify_v1.md`：S9 题库准入（人工题 `human_verified`、参数化模板 `template_generated`、AI 通道 A 出题 + 通道 B 隐藏答案/解析/容差盲答一致才入库 `ai_dual_verified`）、CIDR 可用主机数与二进制转十进制模板、`numeric_fill` 默认绝对容差 `max(0.01, |answerKey|×0.01)`、证据合法性校验、L0 缺题降级为单列 `openSelfChecks`（`scoring='unscored'`）、批量 `runS9Batch`。
- 新增 `scripts/agent08-gold.ts`（`pnpm agent08:gold`，支持 `--s9-only`）与三个测试文件 `coverage.test.ts`、`s8-lecture.test.ts`、`s9-quiz.test.ts`；从 `packages/agent/src/index.ts` 导出新模块，无共享 schema/数据库/API 改动，无新增依赖。

## 独立验收

- 报告：[qa_reports/AGENT-08-round1.md](../qa_reports/AGENT-08-round1.md)（round 1 总判定 **FAIL**）、[qa_reports/AGENT-08-round2.md](../qa_reports/AGENT-08-round2.md)（round 2 总判定 **PASS**，AC1–AC6 全 PASS）。
- **round 1**：AC1–AC5 与附加检查全 PASS；AC6 FAIL——普通上传课程 `concept` 节点原页文本 `The exam is on 2026/12/21 and the score weight is 1/2.` 被裸正则 `/\/(\d{1,2})\b/u` 误判为 IPv4 `/12` 前缀，产出非来源语义的 `template_generated` 题并短路 AI/L0。
- **修复**：按报告方案 A，将 CIDR 匹配改为点分四段 IPv4 地址后跟前缀，或 `IPv4|CIDR|prefix|subnet|子网|前缀|掩码` 邻近 `/N` 且 `/` 前非数字的语境模式；参数化模板仅对 `calculation|derivation` 节点生效，未命中时继续走 AI 双通道或 L0 开放自检；新增日期/分数/关键词邻近回归用例与正例（`172.16.0.0/12` 推导节点仍命中模板）。
- **round 2**：AC1 真实 `qwen3.8-flash` 主金标 50 节点独立重算 `meanSourceCoverage=0.8357 ≥ 0.75`（分布 7/7/7/29，`schemaInvalid=0`、`reportedMismatch=0`）；AC2 251 段缺失合法 evidence 0，9 个计算/推导型正常讲义 `workedExample` 证据合法，幽灵证据过滤回填；AC3 Markdown 清除且数学/术语/标点保留，金标 251 段 0 Markdown；AC4 模型不可用/超预算/`budgetExhausted` 均降级原文大纲可回查，短源页按 D10 补足 3 段；AC5 定向重写仅列未达标 id、达标段零 diff、仍不达标仅 2 次调用；AC6 四例、verify 无答案/解析、批量 4 节点各 1 题、L0 三路径、usage 三态、默认容差及日期分数误触发回归 `templateFalsePositiveFree=true` 全部通过；真实 S9 样本 `n-encapsulation` 已走 AI 双通道、`n-distance-vector` 仍命中 `/12` 模板。
- **附加检查**：共同基线 `EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1 pnpm verify` 退出 0（agent 16 文件 129 测试、web 103、api 99、根 115；边界 88 文件 0 违规、strict 正反例通过），`pnpm schema:check` 32/32 一致，公开契约仅新增 `coverage/s8-lecture/s9-quiz` 导出、`agent08:gold` 脚本与 3 个 prompt，密钥扫描 0 命中；开发方 round 1 12 个守卫变异 + round 2 修复 2 个变异全部被拦截。

## 关键决策

- **D10 降级形状**：负责人 2026-12-21 确认「全部同意，按建议执行」：不修改共享 `Lecture` schema 硬基数；`degraded` 原文大纲也须通过 `LectureSchema`；短源页按句/分句/词切分补足 3 段、每段引用真实源块；无术语段分母按 0 视为未锚定；手动编辑保存留给后续 WEB 批次。
- **S8 校验与重写**：`sourceCoverage` 始终由纯代码计算；模型证据按源页白名单过滤，缺失时按段术语回填真实源块；未锚定段定向重写一次后仍 <0.6 才标 `degraded`；模型失败/超预算降级原文大纲；计算/推导型 `workedExample` 缺失时以独立 `:worked-example` 调用补全一次。
- **S9 模板守卫**：参数化模板只服务 `calculation`/`derivation` 节点，且 CIDR 必须命中明确 IPv4/前缀语境，避免日期与分数误生成可信模板题；未命中继续 AI 双通道或 L0 开放自检。
- **S9 双通道盲验**：通道 B 仅接收题干、选项（若有）与原页块，不传 `answerKey`、`explanation`、`numericTolerance`；答案一致才入库；数值题入库前补齐默认绝对容差并过 `QuizItemValidatedSchema`；L0 开放自检与可判分题单列。
- **真实模型评估**：`pnpm agent08:gold` 使用 DashScope 兼容端点 `qwen3.8-flash`，`DASHSCOPE_API_KEY` 仅从环境变量读取、不打印不入库；真实运行均值在多轮为 0.8153 / 0.8357 / 0.8393，均 ≥0.75。

## 遗留问题

- 真实模型输出有随机性，AC1 均值相对 0.75 阈值余量约 0.065–0.089；后续调整 S8 提示词、模型或覆盖率门槛须重跑 AC1–AC4。
- S8/S9 的数据库与 API 管线接线、S9 真实题量产生后更新练习估时的调用时点由 API-02/编排批次承接（本批未改共享 schema 或 DB）。
- 手动编辑讲义保存（D10 其余部分）留给对应 WEB 批次；S9 模板仅限计算/推导型节点，概念节点由 AI 双通道或 L0 开放自检兜底。

## 下一步

本轮 `WEB-06`、`AGENT-08` 已归档，进度 46/69。`pnpm workflow:context` 后续候选为 `GATE-01`（T7，待核 D11；真实端到端仍受 API-02 管线接线缺失限制）、`API-02`（T8，待核 D7/D10）、`WEB-10`（T9）、`MEDIA-02`（T10 L1）、`AGENT-09`（T10 L1，待核 D9）、`WEB-14`（T11）、`API-04`（T11 P1/L1，待核 D6），待负责人确认范围。
