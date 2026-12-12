# AGENTS.md · ExamGraph 工作契约

## 1. 目标

考图急救站服务于考前 24–72 小时。用户上传 PPTX、PDF 或图片，在站内完成「排期 → 学习 → 自检 → 重排」。验收看陌生用户能否真正学完，[规格 §1.4](examgraph.md#14-完整跑通的定义definition-of-done) 为准。

## 2. 按阶段取上下文

已加载本文就不重读。仓库根执行 `git status -sb`，保留已有改动。PowerShell 读文档显式用 `-Encoding utf8`。命令用法与故障处理见[工作流说明](docs/workflow-optimization.md)。

- **提案**：`pnpm workflow:context` 只列进行中、阻塞、送验项和依赖已完成的候选。核对 [handoff §一](docs/handoff.md#一当前状态) 的近期限制、[§十一](docs/handoff.md#仍需负责人裁决) 及相关 [QA 索引行](qa_reports/INDEX.md)。依赖满足不是批准；历史授权仅限当时批次。
- **选定 ID**：`pnpm workflow:context --features 'AGENT-01,AGENT-02'`（示例）读完整条目、依赖状态、规格行号和验收要求；同命令加 `--spec` 只读去重后的规格原文。按需补读清单 `meta/conventions`、生产方及消费方公开契约、handoff §三/五/十一相关段落。不要默认载入完整清单、规格、历史日报或全部 QA。
- **权威顺序**：[examgraph.md](examgraph.md) 是唯一产品与工程规格；[feature_list.json](feature_list.json) 管任务、状态及 AC，保留紧凑格式，禁用 Prettier 重排。handoff 记录经验、裁决和历史快照；生成物只是定位辅助。缺引用或有冲突，回原文按 §6 处理。
- **专项**：环境/脚本/DB 分区查 handoff §二/三/七。解析和标注查 §九、[样本清单](data/fixtures/pptx/manifest.json) 和[标注规范](docs/annotation-guide.md)；规范保持空白，结果及独立声明单存 `data/fixtures/annotation/`。改样本同步 manifest 并过 `track01-manifest.test.ts`。新增依赖、移植或容器先读 [upstream-reuse](docs/upstream-reuse.md) 并单独报审。

## 3. 工作协议

### 3.1 每轮先审范围再开工

按 `feature_list.json` 的 `day`、`dependsOn`、工作量与可共验性，向项目负责人提出本轮 feature 列表、数量、顺序、选择理由与预期交付。**负责人确认后才开始实现**；增减或替换范围须重新确认。

### 3.2 开发、测试与送验闭环

1. 精读获批项的 `specRefs`、`tasks`、`acceptance`、依赖契约与相关裁决（[`docs/handoff.md` §五/§十一](docs/handoff.md#五已裁决的设计决策不要重新讨论)）。
2. 按依赖顺序实现：**先写测试看到失败，再实现至全绿；守卫用例须做变异测试**（把 bug 放回确认会红）。迭代期可用 `pnpm verify:scope --features 'AGENT-01,AGENT-02'` 局部预检，`--dry-run` 仅看计划。
3. 整批完成后在同一候选代码基线上运行 `pnpm verify`（改 Zod 须同步跑 `pnpm schema:export && pnpm schema:check`）。
4. **整批送验一次**：按 §3.5 派全新上下文的子代理独立跑测试、逐 feature 逐 AC 出具报告。
5. 修复 `FAIL`、解除 `BLOCKED` 后重跑全量检查，再派全新子代理复验受影响 feature（含依赖方），追加 `round+1` 报告。
6. 全部 `PASS` 后归档报告、更新 [`qa_reports/INDEX.md`](qa_reports/INDEX.md) 与 `feature_list.json` 状态，按 feature 提交并写日报。

### 3.3 提交规范

整批验收通过后**按 feature 提交**，每项至少一个 commit，同一前缀：

```bash
git commit -m "PARSE-03: pptx 形状遍历（文本/表格/组合/图片）"
```

### 3.4 日报规范

交付后按本轮 ID 逐项写开发日报（格式模板见 [`docs/kickoff_prompt.md` §4.3](docs/kickoff_prompt.md#43-日报格式每次交付后发给我)），引用对应 `qa_reports/<FEATURE_ID>-round<N>.md`，如实写清判定结果、关键决策、遗留问题与下一步，以子代理结论为准。

### 3.5 【强制】子代理独立验收

- **派工方式**：本批全部可送验时，派**未参与实现、全新上下文**的子代理，严格使用 [`qa_template.md`](qa_template.md) 第一部分派工单模板，列出获批范围、各自轮次与共同代码基线。**不得透露实现思路或期望结论**。
- **权限边界**：子代理只读源码、跑命令、写 `qa_reports/<FEATURE_ID>-round<N>.md`；**禁止修改源码、测试断言或规格**（违规报告直接无效）。
- **报告审核（打回重做条件）**：严格按 [`qa_template.md` 第三部分 §3.3](qa_template.md#33-反作弊条款父-agent-检查子-agent-报告时逐条核对)核对——概括代替原文输出、同一输出复用多个 AC、不可执行的复现步骤、PASS 无证据、五项必填字段任一为空、或子代理改动源码/断言，均直接打回。
- **收到报告后**：
  - `FAIL`：按报告原文原因/复现/方案修复（勿自行重写丢信息），修复后开 `round+1` 重新派全新子代理复验；**不得自判“这次应该行了”**。
  - `BLOCKED`：先解阻塞，再开新一轮，不得跳过。
  - **同一 AC 连续 3 轮 FAIL**：升级处理，重审该 AC 可达性或拆分 feature。
  - `PASS`：只增不改归档到 `qa_reports/` 并追加 `qa_reports/INDEX.md`；本批全过才可提交。
- 开发方和验收方分别执行全量检查。同批同基线仅验收方的**附加检查**原文可在一份报告归档、其余引用路径与小节；逐 AC 证据不得共用。人工凭据、Gate 与汇总按模板 §3.5、第四部分执行。

## 4. 提交前必跑

`pnpm verify`：lint → typecheck → test → check:boundaries → check:strict → check:strict --negative。改 Zod 另跑 `pnpm schema:export && pnpm schema:check`。局部检查不替代全量或独立 QA。长日志分角色保存到 `.tmp/workflow/`，保留退出码；对话仅列关键结果、跳过项、失败原文与路径，正式报告按模板留全证据。

## 5. 硬约束（违反会被打回）

1. **技术栈锁定**：Vue 3 + TS strict + Node 22 LTS + Fastify + Postgres 16 + Drizzle + pg-boss + Vitest + Playwright。不换框架；引入规格外依赖、上游代码或调整 Node 下限须先按 [`docs/upstream-reuse.md`](docs/upstream-reuse.md) 与 §6 报审。
2. **包边界（ADR-3）**：`packages/{schema,engine,docparse}/src/`（含 `src/testing/` 与测试文件）只准用 Web 标准 API 与 `fflate`，**禁止 `node:*`**，IO 走注入接口；由 `pnpm check:boundaries` 机器检查。
3. **Schema 是唯一事实来源**：`packages/schema` 的 Zod 定义即前后端契约。改 `CourseGraph` / `Plan` / `Lecture` / `DiagramSpec` 公开字段属破坏性变更，必须先问。
4. **引擎确定性**：`packages/engine` 必须纯函数——无 IO、无时间依赖、无无种子随机，同输入必同输出。
5. **不自作主张加功能**：规格未写的不做，想做的先提。
6. **密钥不入库**：一律环境变量，本地用 `.env.local`（已 gitignore）。
7. **不改断言让测试变绿**：测试红了修实现；若怀疑断言写错，在日报说明并等确认。
8. **【强制】独立子代理验收**：开发方不得自写 QA 报告或自判 PASS，违反此条视为未完成、禁止 commit（见 §3.5）。

## 6. 什么必须停下来问

遇到以下任一情况必须停下确认，**不要**自行拍板：

1. 规格自相矛盾，或某条 `acceptance` 技术上不可达
2. 需要修改已定的 schema 契约、API 路径、包导出或项目 Node 版本下限
3. 需要引入规格未列的运行时依赖、外部容器或移植上游源码
4. 同一问题卡住超过 2 小时且已试过 3 种不同思路
5. 发现规格遗漏必要细节，且不同选择会导致不同接口形状

## 7. 进度与交接

实时状态按清单逐项统计，轮次和特批以 [QA 索引](qa_reports/INDEX.md) 为准。决策、未决冲突及历史验证数据查 [handoff](docs/handoff.md) §五/十一/十，不在此复制计数或推断通过。新会话用[启动词](docs/kickoff_prompt.md)。
