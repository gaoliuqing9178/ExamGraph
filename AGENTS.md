# AGENTS.md

> 给接手本项目的 AI Agent / 工程师的**总地图与工作契约**。
> 本文件只保留不可违背的规则并指路；进度、脚本、踩坑、决策、样本与开源选型细节均在各自权威文档中维护。

## 1. 这个项目是什么

**考图急救站（ExamGraph）** —— 考前 24–72 小时的急救学习平台。用户上传课件（PPTX / PDF / 独立图片）→ 服务端抽取知识点与先修关系 → 在每日预算下排期并做难懂度二次判定 → 在平台内直接用讲义、AI 语音（逐句高亮）、按需图表、练习与自检完成“排期 → 学 → 测 → 重排”闭环。

验收标准不是“排期算得对”，而是**一个陌生用户能不能在平台内真的学完**（[`examgraph.md` §1.4](examgraph.md#14-完整跑通的定义definition-of-done)）。

## 2. 文档地图与阅读指路

### 2.1 项目文档与权威优先级

| 文档 | 角色与内容 | 冲突时 / 使用约定 |
| --- | --- | --- |
| [`examgraph.md`](examgraph.md) | **唯一产品与工程规格（v2.0）** | **最高权威**；按需精读当前 feature 的 `specRefs`，不要通读后凭记忆开工 |
| [`feature_list.json`](feature_list.json) | 69 个 feature 的执行清单（`status` / `day` / `dependsOn` / `tasks` / `acceptance`） | 与规格冲突时以 `examgraph.md` 为准；保留原紧凑格式，勿用 Prettier 重排 |
| [`qa_template.md`](qa_template.md) | 独立验收派工单模板、报告硬格式、§3 判定细则（反作弊与人工凭据口径） | 派发和审核子代理验收报告的唯一标准 |
| [`qa_reports/INDEX.md`](qa_reports/INDEX.md) | 历史验收轮次汇总表与说明；具体报告在 `qa_reports/<ID>-round<N>.md` | **只增不改**的事实记录，不覆盖历史判定 |
| [`docs/handoff.md`](docs/handoff.md) | **接手现状总册**：当前进度、完整脚本与环境、12 条踩坑、已裁决设计决策、测试现状、目录速查、样本与待决冲突（D4–D11） | 经验与现状汇总，非最高规格 |
| [`docs/upstream-reuse.md`](docs/upstream-reuse.md) | 10 项开源候选的选型结论、固定版本、许可义务、本地对照与接入边界 | 新增依赖、移植代码或新增容器前必读并单独报审 |
| [`docs/annotation-guide.md`](docs/annotation-guide.md) | 先修边（`hard`/`soft`/`related`）双人标注规范（TRACK-01 交付） | **必须保持空白表单**；标注结果与独立性凭据在 `data/fixtures/annotation/` |
| [`docs/kickoff_prompt.md`](docs/kickoff_prompt.md) | 新开开发会话的启动提示词模板（含日报示例） | 供负责人开新会话使用 |
| [`docs/dev-diary-2026-12-09.md`](docs/dev-diary-2026-12-09.md) | 历史开发日报归档 | 仅作历史记录 |
| [`data/fixtures/pptx/manifest.json`](data/fixtures/pptx/manifest.json) | 8 门真实课程样本清单、授权与偏差说明（另含 `parse03-truth.json`） | 改动样本须同步更新并过 `track01-manifest.test.ts` |

### 2.2 按场景读什么

| 场景 | 按顺序读 |
| --- | --- |
| 刚接手 / 拟定下一批范围 | [`docs/handoff.md` §一](docs/handoff.md#一当前状态) → [`qa_reports/INDEX.md`](qa_reports/INDEX.md) → [`feature_list.json`](feature_list.json) |
| 实现某个 feature | `feature_list.json` 对应条目 → `examgraph.md` 对应 `specRefs` → [`docs/handoff.md` §三/§五/§十一](docs/handoff.md#三必须知道的坑都踩过别再踩) → [`docs/upstream-reuse.md`](docs/upstream-reuse.md)（如涉及上游复用） |
| 搭建本地环境 / 查脚本 / 运维 DB 分区 | [`docs/handoff.md` §二](docs/handoff.md#二环境与命令)、[§三](docs/handoff.md#三必须知道的坑都踩过别再踩)、[§七](docs/handoff.md#七db-01-与月分区运维) |
| 写解析或标注相关测试 | [`docs/handoff.md` §九](docs/handoff.md#九合成夹具与真实样本)、[`data/fixtures/pptx/manifest.json`](data/fixtures/pptx/manifest.json)、[`docs/annotation-guide.md`](docs/annotation-guide.md) |
| 送交独立验收 / 核对报告 | [`qa_template.md`](qa_template.md) 第一、二、三部分（派工单 / 硬格式 / 反作弊） |
| 引入三方包 / 移植源码 / 新增容器 | [`docs/upstream-reuse.md`](docs/upstream-reuse.md) + 本文 §6 停下来报审 |

## 3. 工作协议

### 3.1 每轮先审范围再开工

按 `feature_list.json` 的 `day`、`dependsOn`、工作量与可共验性，向项目负责人提出本轮 feature 列表、数量、顺序、选择理由与预期交付。**负责人确认后才开始实现**；增减或替换范围须重新确认。

### 3.2 开发、测试与送验闭环

1. 精读获批项的 `specRefs`、`tasks`、`acceptance`、依赖契约与相关裁决（[`docs/handoff.md` §五/§十一](docs/handoff.md#五已裁决的设计决策不要重新讨论)）。
2. 按依赖顺序实现：**先写测试看到失败，再实现至全绿；守卫用例须做变异测试**（把 bug 放回确认会红）。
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
- **历史补救**：`INFRA-01`、`INFRA-02` 已于 2026-12-10 完成独立验收 round 2 并全项 PASS（round 1 分别为 lint 被仓内 worktree 阻断、Docker daemon 不可用而 BLOCKED），详见 [`qa_reports/INDEX.md`](qa_reports/INDEX.md)；`SCHEMA-01` 已于 round 2 完成独立验收并 PASS。

## 4. 提交前必跑

```bash
pnpm verify
```

依次执行 `lint`、`typecheck`、`test`、`check:boundaries`、`check:strict`、`check:strict --negative`。改动 Zod schema 时还必须执行：

```bash
pnpm schema:export && pnpm schema:check
```

完整根脚本清单、本地 Docker 启动（Postgres + SILO + LibreOffice）与 DB 月分区运维命令见 [`docs/handoff.md` §二](docs/handoff.md#二环境与命令) 与 [§七](docs/handoff.md#七db-01-与月分区运维)。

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

已裁决设计决策见 [`docs/handoff.md` §五](docs/handoff.md#五已裁决的设计决策不要重新讨论)；尚未裁决的跨项冲突（**D4–D11**）见 [`docs/handoff.md` §十一](docs/handoff.md#仍需负责人裁决)。

## 7. 当前进度速览（2026-12-11）

- **已完成**：**24 / 69**（`feature_list.json` 中 24 项 `done`：`SCHEMA-01`、`DB-01`、`TRACK-01`、`INFRA-01/02`、`PARSE-01..11`（解析线全部收口）、`ENGINE-01/02/03/04/05/07/08/09`；45 项 `todo`）。本轮 ENGINE-03/04/07/05 round 1 共 15 条 AC 独立验收全 PASS。
- **设计同步**：`docs/upstream-reuse.md` 的 10 项开源选型边界与 D1/D2/PARSE-05/06/07/10 裁决已同步至 `examgraph.md` 与 `feature_list.json`；ENGINE-02 和本轮 D8 装箱、锁定、缺数据估时及 I5 诊断裁决见 `docs/handoff.md` §十一。
- **下一步候选**：引擎主线 `ENGINE-10`（已由 `ENGINE-04/08` 解阻，推进前需裁决 D4/D9 相关口径）→ `ENGINE-06` 性能门禁；`ENGINE-11` 仍依赖 `TRACK-02`。并行候选为 `AGENT-01/02`、`WEB-01`、`MEDIA-01/04`、`TRACK-02`。
- **实时详情**：逐项状态、commit、637 条测试分布（引擎 184 条）、目录结构与遗留清单统一查 [`docs/handoff.md`](docs/handoff.md)、[`feature_list.json`](feature_list.json) 与 [`qa_reports/INDEX.md`](qa_reports/INDEX.md)。
