# AGENTS.md

> 给接手本项目的 AI Agent / 工程师的**工作契约**。
> 读完这一份就能开工。踩坑细节在 [`docs/handoff.md`](docs/handoff.md)，验收报告在 [`qa_reports/`](qa_reports/)。

## 1. 这个项目是什么

**考图急救站（ExamGraph）** —— 考前 24–72 小时的急救学习平台。

用户上传课件（PPTX / PDF）→ 系统抽出知识点与先修关系 → 在每日可用分钟数预算下排出"先学什么、可以暂缓什么" → **并让用户不跳出平台就能学完**：每个知识点自带讲义、AI 语音讲解（逐句高亮）、按需生成的流程图、练习题与自检，形成"排期 → 学 → 测 → 重排"闭环。

验收标准不是"排期算得对"，而是**一个陌生用户能不能真的学完**（规格 §1.4）。

## 2. 权威文档与优先级

| 文件                | 作用                        | 冲突时                 |
| ------------------- | --------------------------- | ---------------------- |
| `examgraph.md`      | **唯一规格来源**（1448 行） | 最高权威               |
| `feature_list.json` | 69 个 feature 的执行清单    | 与规格冲突时以规格为准 |
| `qa_template.md`    | 验收判定细则                | 你的代码会被这样验收   |
| `docs/handoff.md`   | 已踩的坑、环境怪癖          | 经验，非规格           |
| `qa_reports/`       | 已完成 feature 的验收报告   | 事实记录               |

**读规格的方式**：不要通读一遍就开工。做哪个 feature，就精读它 `specRefs` 列的章节 + `feature_list.json` 里它的 `tasks`/`acceptance`。

## 3. 工作协议

### 3.1 一次只做一个 feature

按 `feature_list.json` 的 `day` 顺序推进，同一天内按 `dependsOn` 拓扑顺序。

### 3.2 每个 feature 的完整循环

```text
1. 读规格（该 feature 的 specRefs）+ feature_list.json 条目
2. 写测试（先写，看到它失败）
3. 实现到测试全绿
4. pnpm verify（见 §4）
5. 【强制】派子代理独立验收 —— 见 §3.5
6. 按子代理报告修复 FAIL 项，重跑第 4–5 步直到全 PASS
7. commit（message 前缀 = feature id）+ 写日报
8. 下一个 feature
```

> **第 5 步不可跳过、不可由自己代劳。** 详见 §3.5。

### 3.3 提交规范

```bash
git commit -m "PARSE-03: pptx 形状遍历（文本/表格/组合/图片）"
```

一个 feature 至少一个 commit，可拆多个但都要带同一前缀。

### 3.4 日报格式

```markdown
## 开发日报 · <feature_id> · <YYYY-MM-DD>

**完成**：<一句话>
**验收结果**：<子代理 round N 的判定> · AC1 ✅ / AC2 ❌（原因）/ …
**关键决策**：<规格没写死的选择：选了什么、为什么>
**遗留问题**：<没有就写"无">
**下一步**：<下一个 feature id>
```

**日报里的验收结果是子代理的判定，不是你的自评。** 必须引用 `qa_reports/<FEATURE_ID>-round<N>.md`。
未通过子代理验收的 AC 照实写 —— 带着未过的 AC 进下一个 feature 是最贵的错误。

### 3.5 【强制】子代理独立验收

**每个 feature 写完代码后，必须派子代理做独立验收并编写 QA 报告。你不得自己代劳。**

#### 为什么

`qa_template.md` §3.3 的反作弊条款是给「父 Agent 检查子 Agent 报告」用的，验收方的职责是**让问题在开发前暴露**。

如果你自己写代码、自己写测试、自己写 QA 报告 —— **你既是被测对象又是裁判**。这是结构性缺陷，不是执行不到位：

- 你会不自觉地验证自己已经相信的东西
- 你会跳过自己知道"应该没问题"的步骤
- 你写的报告会自动倾向于证明自己做得对

**验收方的工作是让问题暴露，不是让报告好看**（`qa_template.md` 第五部分）。

#### 怎么做

用 Agent 工具派一个**全新上下文**的子代理（`subagent_type: general-purpose`）。子代理不知道你写了什么、怎么想的 —— 这正是价值所在。

**给子代理的 prompt 必须包含**：

1. **目标**：独立验收 `<FEATURE_ID>`，判定每条 AC 是 PASS / FAIL / BLOCKED
2. **必读文件**：`qa_template.md`（尤其第三部分判定细则）、`feature_list.json` 中该 feature 的 `acceptance`、规格对应章节
3. **权限边界**：
   - ✅ 可以：读任何文件、跑任何命令、写 `qa_reports/<FEATURE_ID>-round<N>.md`
   - ❌ **禁止**：修改源码、修改测试断言（`qa_template.md` §3.3 —— 子 Agent 改了即判报告无效）
4. **硬要求**：每条 AC 必须**亲自执行** `check` 里的命令并**原文粘贴输出**；禁止概括；禁止同一段输出复用到多个 AC
5. **返回内容**：报告路径 + 每条 AC 的判定 + FAIL 项的复现步骤与解决方案

#### 可直接复用的 prompt 模板

把 `<...>` 替换成实际值后传给 Agent 工具。**不要**在 prompt 里透露你的实现思路或你希望它得出什么结论 —— 那会污染它的独立性。

```text
你是 ExamGraph 项目的独立验收方。工作目录 H:\ExamGraph。

## 任务
独立验收 feature `<FEATURE_ID>`（第 <N> 轮），逐条判定 acceptance，写验收报告。

## 必读（先读再动手）
1. `qa_template.md` —— 尤其第三部分「判定细则」（PASS 充分条件 / FAIL vs BLOCKED / 反作弊条款）
2. `feature_list.json` —— 找到 id 为 `<FEATURE_ID>` 的条目，读它的 `acceptance` 与 `specRefs`
3. `examgraph.md` —— 精读 `specRefs` 列出的章节（这是唯一规格来源，冲突时以它为准）
4. `AGENTS.md` —— §4 必跑命令、§5 硬约束

## 权限边界（硬性）
- ✅ 可以：读任何文件、执行任何命令、写 `qa_reports/<FEATURE_ID>-round<N>.md`
- ❌ 禁止：修改任何源码、修改任何测试断言、修改规格文件
  （qa_template.md §3.3：子 Agent 修改源码或断言，该报告直接判无效）
- ❌ 禁止：为了让 AC 通过而调整命令、调整判定标准、给 PASS 找台阶

## 硬要求
- 每条 AC 必须**亲自执行** `check` 里描述的验证方式，**原文粘贴**命令输出
- 禁止概括（"测试全部通过"不合格，必须有 `Test Files ... passed` 行）
- 禁止同一段输出复用到多个 AC 下
- 复现步骤必须是可直接复制执行的完整命令序列
- 五个必填字段（进展日期 / 验收结果 / 原因 / 复现步骤 / 解决方案）任一都不能为空
- 判定不确定时判 FAIL，并在「规格疑问」写清不确定点

## 交付
1. 写 `qa_reports/<FEATURE_ID>-round<N>.md`，格式按 qa_template.md
2. 返回：报告路径 + 每条 AC 的判定 + FAIL 项的复现步骤与解决方案

你的工作目标是**让问题暴露**，不是让报告好看。一份全是 PASS 但没有一行原始输出的报告等于没验收。
```

#### 子代理报告的判定标准（你要核对）

打回重做的情形（`qa_template.md` §3.3）：

- 输出是概括而非原文（如"测试全部通过"但无 `Test Files ... passed` 行）
- 同一段输出被复用到多个 AC 下
- 复现步骤里出现"运行相关测试"这类无法执行的描述
- 判定 PASS 但证据附录里对应 AC 无命令无输出
- 五个必填字段（进展日期 / 验收结果 / 原因 / 复现步骤 / 解决方案）任一为空
- **子代理修改了源码或测试断言**

#### 收到报告后

- **FAIL**：按报告的「通过/失败原因 + 复现步骤 + 解决方案」修复（**不要自己重写**，重写会丢信息），修复后**开 round+1 重新派子代理**，不得自己判定"这次应该行了"
- **BLOCKED**：先解阻塞（补环境、补依赖 feature），解完再开新一轮，不得跳过
- **同一条 AC 连续 3 轮 FAIL**：升级处理 —— 重新审视该 AC 本身是否可达成，或该 feature 是否应拆小；不得无脑打回
- **PASS**：归档报告到 `qa_reports/`，才允许 commit

#### 归档

```text
qa_reports/
├─ <FEATURE_ID>-round<1..n>.md      # 每次验收一份，只增不改
└─ INDEX.md                          # 汇总表
```

#### 已交付 feature 的补救

INFRA-01 / INFRA-02 / SCHEMA-01 三个 feature 的 QA 报告由开发 Agent 自己编写，**未经独立验收**。后续接手时应：

1. 重新派子代理对这三个 feature 做独立验收
2. 验收时以 `qa_reports/` 里的既有报告作为**待验证的声明**，不是已确认的事实
3. 补写 `qa_reports/INDEX.md`

## 4. 提交前必跑

```bash
pnpm verify
```

等价于：`lint` + `typecheck` + `test` + `check:boundaries` + `check:strict`。

**改了 Zod schema 还要跑**：

```bash
pnpm schema:export && pnpm schema:check
```

> `pnpm verify` 里的 `test` 阶段包含 JSON Schema 一致性用例，schema 漂移会被它抓到；
> 但 `schema:export` 不会自动跑，需要你手动重新生成 `packages/schema/schemas/*.json`。

### 全部可用脚本

| 命令                                  | 用途                              |
| ------------------------------------- | --------------------------------- |
| `pnpm verify`                         | 提交前一键全量检查                |
| `pnpm lint`                           | ESLint                            |
| `pnpm typecheck`                      | TS strict（含 8 个 workspace）    |
| `pnpm test`                           | 全量单测（9 个 workspace）        |
| `pnpm build`                          | `pnpm -r build`，按拓扑顺序       |
| `pnpm check:boundaries`               | 包边界（ADR-3）                   |
| `pnpm check:strict`                   | 严格模式正/反向验证               |
| `pnpm schema:export` / `schema:check` | JSON Schema 生成 / 一致性         |
| `pnpm fixtures:build`                 | 重新生成合成 PPTX 夹具            |
| `pnpm verify:libreoffice`             | PPTX→PDF + 视觉字形验证（需容器） |
| `pnpm verify:s3`                      | S3 SDK 读写验证（需容器）         |
| `pnpm bench:engine`                   | 引擎基准（引擎未实现时如实跳过）  |
| `pnpm db:generate`                    | 由 `packages/db/src/schema.ts` 生成迁移 SQL |
| `pnpm db:migrate`                     | 应用迁移（需 Postgres）           |
| `pnpm db:check`                       | 校验库结构与 §3.8 一致（只读）    |
| `pnpm db:reset`                       | DROP + CREATE 库并重放 init.sql（⚠️ 会删库） |

## 5. 硬约束（违反会被打回）

1. **技术栈锁定**：Vue 3 + TS strict + Node 22 LTS + Fastify + Postgres 16 + Drizzle + pg-boss + Vitest + Playwright。不换框架，不引规格外的运行时依赖。
2. **包边界**：`packages/{schema,engine,docparse}/src/` 只准用 Web 标准 API（`fetch`、`ReadableStream`、`WebCrypto`、`TextDecoder`）与 `fflate`。**禁止 `node:*`**。IO 走注入的 `Storage` 接口。
   - 由 `pnpm check:boundaries` 机器检查，**含测试文件**（`src/testing/` 也在扫描范围内）。
3. **Schema 是唯一事实来源**：`packages/schema` 的 Zod 定义就是前后端契约。改 `CourseGraph`/`Plan`/`Lecture`/`DiagramSpec` 的公开字段属**破坏性变更**，必须先问。
4. **引擎确定性**：`packages/engine` 必须纯函数——无 IO、无时间依赖、无随机（随机只能用显式传入种子的 PRNG）。同一输入必须同输出。
5. **不许自作主张加功能**。规格没写的不做，想做的先提。
6. **密钥不入库**。一律环境变量，本地 `.env.local`（已 gitignore）。
7. **不许改断言让测试变绿**。测试红了就修实现；判断断言本身写错时，在日报里说明并等确认。
8. **【强制】验收必须由子代理执行**。写完代码后必须派全新上下文的子代理做独立验收并编写 QA 报告。
   - **你不得自己写 QA 报告，不得自己判定自己写的代码 PASS。**
   - 不得用"我已经跑过测试了"代替子代理验收 —— 那是自查，不是验收。
   - 违反此条，该 feature 视为未完成，不允许 commit。
   - 协议细节见 §3.5。

## 6. 什么必须停下来问

1. 规格自相矛盾，或某条 acceptance 技术上不可达
2. 需要修改已定的 schema 契约 / API 路径 / 包导出
3. 需要引入规格没列的技术依赖
4. 同一问题卡住超过 2 小时且试过 3 种不同思路
5. 发现规格遗漏了必要实现细节，且不同选择会导致完全不同的接口形状

**不要**因为"这个可以晚点再问"就自己拍板。接口形状定错，后面所有 feature 都要返工。

## 7. 目录结构

```text
apps/web/                Vue 3 SPA（Vite）
apps/api/                Fastify 服务（当前只有 GET /health）+ src/db.ts
packages/schema/         31 个 Zod schema + schemas/*.json —— 唯一事实来源
packages/db/             §3.8 的 16 张表（Drizzle）+ drizzle/ 迁移 SQL
packages/engine/         纯函数规划引擎（占位，待 ENGINE-*）
packages/docparse/       PPTX/PDF 解析（占位）+ src/testing/ 合成夹具构建器
packages/agent/          确定性工作流编排（占位，待 AGENT-*）
packages/media/          TTS / DiagramSpec 校验与布局 / SVG（占位，待 MEDIA-*）
packages/eval/           评估 CLI（占位）
scripts/                 机器检查与验证脚本
docker/                  Dockerfile.libreoffice / init.sql / lo-healthcheck.sh
data/fixtures/pptx/      6 个合成 PPTX 夹具
data/samples/            sample.pptx（LibreOffice 验收用）
qa_reports/              验收报告
docs/                    handoff.md（踩坑记录）
```

## 8. 本地环境

```bash
pnpm install
docker compose up -d      # postgres + SILO + LibreOffice
docker compose ps         # 应看到 3 个 healthy
```

- 凭据见 `.env.example`（本地开发默认值，**不是**真实凭据）
- **先自查再假设**：本机可能没有 `psql` / `dropdb` / `aws` CLI（开发时确认过没有）。
  DB 验证脚本一律走 Node 客户端（`pg`）—— 这样不依赖宿主机装了什么，换机器也能跑。
- 对象存储用 **SILO**（`docker.io/pgsty/silo`），不是 MinIO —— MinIO 官方镜像已从 Docker Hub 与 dl.min.io 下线

## 9. 已裁决的设计决策（不要重新讨论）

| 议题                        | 裁决                                                     |
| --------------------------- | -------------------------------------------------------- |
| 对象存储                    | SILO 替代 MinIO（保留 S3 API 与 `MINIO_*` 环境变量契约） |
| `weight.shares`             | 不强制归一化，只限制每项 ∈ [0,1]                         |
| `DiagramNode.label ≤ 18 字` | 不在 schema 层，交给 §5.10 校验器                        |
| `PlanParams`                | 13 项全部必填（`PLAN_PARAM_DEFAULTS` 供调用方填充）      |
| 备注页测试断言              | 从夹具源码自动提取期望字符，不手抄                       |
| `Plan.sprint`               | 保持 `string[]`（节点 id 列表），`SprintTaskSchema` 备用；DB-01 的 `plans.payload` 按此落库 |
| §3.8 表的列范围            | 严格只建规格列出的「关键列」，不补 schema 里的额外字段（nodes 无 summary/pageSpan、quiz_items 无 usage/explanation） |
| `diagrams` 主键             | `(node_id, seq)`，依据 §3.8 备注「同节点多图时加 seq」   |
| `learning_events` 主键      | `(id, at)` —— Postgres 强制分区键必须进主键              |

## 10. 待确认的规格疑问

当前无。`Plan.sprint` 已裁决（见 §9）；SCHEMA-01 遗留的 Q2（「错误路径正确」的判定方式）仍按
`ZodError.issues[].path` 断言，若要改判定方式再提。

## 11. 测试文化

- **先写测试，看到它失败，再实现。**
- **守卫必须做变异测试**：把 bug 塞回去，确认测试会红。一个从没红过的守卫等于没有守卫。
- 提交前跑全量测试，确认没有回归。

**注意边界**：以上是**开发自查**，不等于验收。验收必须由子代理独立执行（§3.5 / §5 约束 8）。你自己的测试全绿，只是"可以送去验收"的前提，不是"验收通过"。

当前测试分布：

| 范围                                    | 条数 |
| --------------------------------------- | ---- |
| packages/schema                         | 72   |
| packages/db（38 静态契约 + 5 集成）     | 43   |
| packages/docparse                       | 34   |
| 根 scripts/（含 AC3 变异测试）          | 20   |
| apps/api                                | 4    |
| apps/web                                | 1    |
| packages/{engine,agent,media,eval} 占位 | 各 1 |

`packages/db` 的 5 条集成用例需要 Postgres；连不上时 skip（不是 fail）。

## 12. 合成夹具与真实样本（TRACK-01 样本已到位）

`packages/docparse/src/testing/pptx-builder.ts` 是**纯函数**，只依赖 fflate，输出字节确定（固定 mtime）。

6 个夹具：`minimal` / `out-of-order`（slide10 在 slide2 前）/ `mixed-shapes` / `notes-heavy` / `empty-slide` / `cjk-fonts`。

**真实样本（TRACK-01）**：`data/fixtures/pptx/<slug>/` 下 8 门课各一份课件 + `license.md`，
清单在 `data/fixtures/pptx/manifest.json`；守卫 `scripts/track01-manifest.test.ts`（27 条）会校验文件存在、
字节数一致、≤5 MB、OCR 降级样本唯一。**改动样本或 manifest 时必须同步**。

**测试要能容忍真实样本目录为空 —— 缺样本时 skip 而非 fail。** 合成夹具继续用于确定性单测。

## 13. 常见陷阱速查

完整清单见 `docs/handoff.md` §3。最容易再踩的三个：

1. **管道吞退出码**：`cmd | tail` 后 `$?` 取的是 `tail` 的。用 `${PIPESTATUS[0]}`。
2. **LibreOffice 豆腐块：文本层检测无效**。`pdftotext` 能提取中文但渲染全是方框。必须用渲染位图 + 相邻重复行比例判断（正常 6.4% / 豆腐块 24.4% / 阈值 15%）。
3. **Git Bash 路径转换**：`docker compose exec ... /usr/local/bin/x` 会被转成 Windows 路径。`export MSYS_NO_PATHCONV=1`。

## 14. 当前进度

| feature                             | 状态          |
| ----------------------------------- | ------------- |
| INFRA-01 pnpm workspaces 八工作区   | ✅ done       |
| INFRA-02 docker compose 三依赖      | ✅ done       |
| SCHEMA-01 §3 全部 Zod + JSON Schema | ✅ done       |
| DB-01 §3.8 的 16 张表 Drizzle 迁移  | ✅ done（子代理 round 1 全 PASS） |
| TRACK-01 8 门样本 + 授权 + 标注规范 | ✅ done（子代理 round 2 全 PASS） |

### DB-01 已交付

- `packages/db/src/schema.ts`（16 张表）+ `packages/db/drizzle/0000_*.sql`（**含手工补的分区 DDL，勿删目录重生成**）
- `apps/api/src/db.ts`：`createDb()` 工厂，import 无副作用
- `pnpm db:reset` / `db:migrate` / `db:check` / `db:generate`
- 验收报告：`qa_reports/DB-01-round1.md`

**遗留（需排期，不属 DB-01）**：`learning_events` 分区只覆盖 2026-01 ~ 2027-12 + default，需滚动建分区；
`pnpm check:strict` 的 `--negative` 未接入 `verify`；INFRA-01 / INFRA-02 / SCHEMA-01 的 QA 报告未经独立验收。

### TRACK-01 已交付

- `data/fixtures/pptx/<slug>/`：8 门课各一份 ≤5 MB 样本 + `license.md`；清单与预期特征在 `manifest.json`
- `docs/annotation-guide.md`：hard/soft/related 判定边界 + 双人标注流程 + κ 阈值（**保持空白表单**，结果不在规范内）
- `data/fixtures/annotation/`：双人标注结果、κ = 0.8980、负责人独立性声明
- `pnpm track01:kappa`（κ 复算，< 0.70 时退出码非 0）+ `scripts/track01-manifest.test.ts`（27 条守卫）
- 验收报告：`qa_reports/TRACK-01-round1.md`（FAIL）→ `qa_reports/TRACK-01-round2.md`（AC1–AC5 全 PASS）

**遗留（需排期，不属 TRACK-01）**：

1. AC5 的结构性缺陷：A 的结果在 B 完成标注前已存在于同一工作区，规范 §8 第 1 条无法由工具强制（改进方向见 `data/fixtures/annotation/track01-round1-result.md` §4）
2. §9.4 形态偏离：2 门 PPTX + 6 门 PDF，其中微观经济 / 生理学是 1904 / 1897 年英文公有领域专著（已由负责人裁决「接受并记入偏差」）
3. §9.1 主金标仍缺配套 PDF 份（计网只有 144 页 PPTX 的第 1 章）—— 归 TRACK-02

下一个 feature 按 `feature_list.json` 的 `day` 顺序 + `dependsOn` 拓扑推进。
