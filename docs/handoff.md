# ExamGraph 开发交接文档（Handoff）

> 最后更新：2026-12-09 / [开源复用选型与实测](upstream-reuse.md)；已裁决和待裁决的规格问题见[第十一节](#十一规格与清单的冲突)
> 面向：接手继续开发的 Agent 或工程师
>
> **先读 [`../AGENTS.md`](../AGENTS.md)** —— 那是工作契约（怎么干活、硬约束、必跑命令）。
> 本文记录环境经验、已采用的解释及待裁决事项。产品契约以 `examgraph.md` 为准。

## 一、当前状态

| feature | 状态 | commit |
|---|---|---|
| INFRA-01 | 已实现，开发自查，独立验收待补 | `2991a97` + `28fffb9` |
| INFRA-02 | 已实现，开发自查，独立验收待补 | `0ebb49e` |
| SCHEMA-01 | ✅ done（仍待独立复核） | `738719f` |
| DB-01 | ✅ done（子代理 round 1 全 PASS） | `982d301` |
| TRACK-01 | ✅ done（子代理 round 2 全 PASS） | `d9f4521` |
| PARSE-01 | ✅ done（round 3 负责人特批归档） | `0db4982` |
| PARSE-02 | ✅ done（子代理 round 2 全 PASS） | `f6716ff` |
| PARSE-03 | ✅ done（子代理 round 2 全 PASS） | `c6efb51` |
| PARSE-04 | ✅ done（round 2 PASS，round 4 负责人特批归档） | `4801a73` |

已完成 feature 的验收报告在 `qa_reports/`（TRACK-01 经历了 round 1 FAIL → round 2 全 PASS）。
INFRA-01/02 在索引中没有归档报告，SCHEMA-01 有自评报告，三项均待独立复核。DB-01 是首个独立验收的 feature。PARSE-02 的两轮已验证读出页尺寸，形状坐标留在 PARSE-03；轮次和措辞修订的基线区分见验收索引。TRACK-01 round 2 之后在 `52c71c8` 更换了两门样本，现行 manifest 记录的是维护后的 4 PPTX/4 PDF。D2 的 PARSE-01/04 按负责人特批归档：独立实测通过，但 PARSE-01 round 3 报告草稿证据不完整、PARSE-04 round 4 报告未落盘，历史轮次保留在索引。

## 二、环境与命令

```bash
# 依赖（首次或 lockfile 变更后）
pnpm install

# 本地依赖服务（postgres + SILO + LibreOffice）
docker compose up -d
docker compose ps          # 应看到 3 个 healthy

# 每批 feature 交付前的全量检查，含严格模式正向检查及四个反例
pnpm verify

# 合成 PPTX 夹具（改动 pptx-builder 后必须重跑）
pnpm fixtures:build

# JSON Schema（改了 Zod 后必须重跑，否则 schema:check 会红）
pnpm schema:export && pnpm schema:check
```

## 三、必须知道的坑（都踩过，别再踩）

### 1. Windows + Git Bash 的路径转换

`docker compose exec libreoffice /usr/local/bin/xxx` 会被 MSYS 转成 Windows 路径导致失败。
**解决**：`export MSYS_NO_PATHCONV=1`（已在相关脚本里规避）。

### 2. 管道会吞掉退出码

`pnpm typecheck | tail -5` 后 `$?` 取的是 `tail` 的退出码，失败也会显示 0。
**解决**：用 `${PIPESTATUS[0]}`，或先重定向到文件再取 `$?`。

### 3. BuildKit 不走 daemon 代理

`docker build` 的 RUN 层用 host 网络，宿主直连被墙；**不传** `http_proxy` 反而能走容器网络成功 apt。
`docker-compose.yml` 里 libreoffice 已设 `network: default`，**不要**再加 build args 代理。

### 4. LibreOffice 豆腐块：文本层检测无效

**这是最重要的一个坑。** 容器内 CJK 字体全删后，`pdftotext` **仍能提取出完整中文**，但渲染出来全是空心方框。

- ❌ 用 `pdftotext | grep 中文` 判断 → 假绿灯
- ✅ 用渲染灰度位图 + **相邻重复行比例**判断（正常 6.4%，豆腐块 24.4%，阈值 15%）

实现见 `docker/lo-healthcheck.sh` 与 `scripts/verify-libreoffice.ts`。改这两个文件时务必保留破坏测试。

### 5. PGM 是 P5 二进制格式

`pdftoppm -gray` 输出二进制 PGM，用 awk 按空格切分会把所有字节误判为深色。**必须用 perl 按字节读**。

### 6. prettier 会误改规格文件

`examgraph.md` / `feature_list.json` / `qa_template.md` / `docs/` 已在 `.prettierignore` 里。
**不要**把它们加回格式化范围——`feature_list.json` 曾被重排（1596 增 268 删），已恢复。

### 7. fflate 的 ZIP 时间戳范围

`zipSync` 的 `mtime` 必须是 1980–2099，`new Date(0)`（1970）会抛 `date not in range`。
用 `new Date(Date.UTC(1980, 0, 1))`。

### 8. pnpm 严格模式：根脚本解析不到子包依赖

根 `package.json` 的脚本若 import 子包的依赖（如 `zod`），必须把该依赖也加到**根** devDependencies。

### 9. vitest 子进程里没有 pnpm

测试里要跑脚本时，用 `process.execPath` + `node_modules/tsx/dist/cli.mjs`，别用 `execFileSync('pnpm', ...)`。

### 10. `.github/modernize/` 是外部工具目录

含 telemetry 脚本，**未被 git 跟踪，不是本项目交付物**。已在 eslint/prettier 的 ignores 里，不要动它。

### 11. 0000 迁移里的分区 DDL 是手工补写的

drizzle-kit 不建模分区，`learning_events` 的 `PARTITION BY RANGE ("at")` 与 24 个月份分区 + default 分区
是**手工加进 `packages/db/drizzle/0000_*.sql`** 的。

- ❌ 不要删掉 `packages/db/drizzle/` 重新 `pnpm db:generate` —— 分区会丢，且 snapshot 不会告诉你
- ✅ 改 `learning_events` 结构时照常 `pnpm db:generate`，它只产出增量迁移（已验证无漂移：`No schema changes`）
- 守卫：`packages/db/src/__tests__/migration.test.ts` 断言父表 `relkind = 'p'` 且存在 `learning_events_2026_12`

### 12. drizzle 把 pg 错误包了一层

`db.execute()` 抛的是 `DrizzleQueryError`，原始 SQLSTATE 在 `err.cause.code`（不是 `err.code`）。
断言唯一约束冲突要写 `rejects.toMatchObject({ cause: { code: '23505' } })`。

## 四、架构约束（违反会被打回）

1. **技术栈锁定**：Vue 3 + TS strict + Node 22 + Fastify + Postgres 16 + Drizzle + pg-boss + Vitest + Playwright。
2. **包边界**：`packages/{schema,engine,docparse}` 的 `src/` 只准用 Web 标准 API + `fflate`，禁止 `node:*`。
   由 `pnpm check:boundaries` 机器检查，**含测试文件**（`src/testing/` 也在扫描范围内）。
3. **Schema 是唯一事实来源**：改 `CourseGraph`/`Plan`/`Lecture`/`DiagramSpec` 的公开字段属破坏性变更，须先问。
4. **引擎确定性**：`packages/engine` 必须纯函数，无 IO、无时间、无随机（随机只能用显式种子的 PRNG）。
5. **不改断言让测试变绿**。断言本身写错时，在日报里说明并等确认。
6. **密钥不入库**：一律环境变量，本地 `.env.local`（已 gitignore）。

## 五、已裁决的设计决策（不要重新讨论）

| 议题 | 裁决 | 出处 |
|---|---|---|
| 对象存储 | 用 **SILO**（`docker.io/pgsty/silo`）替代 MinIO | MinIO 官方镜像已从 Docker Hub 与 dl.min.io 下线（manifest 401 / 410 Gone） |
| `weight.shares` | 不强制归一化，只限范围 | 负责人裁决 |
| `DiagramNode.label ≤ 18` | 不在 schema 层，交给 §5.10 校验器 | 负责人裁决 |
| `PlanParams` | 13 项全部必填 | 负责人裁决 |
| 备注页测试断言 | 改为从夹具源码自动提取期望字符 | 负责人认可 |

## 六、规格疑问（待确认，影响后续接口形状）

### ✅ Q1 · `Plan.sprint` 的类型（已裁决）

**负责人裁决：保持 `string[]`（节点 id 列表）**，`SprintTaskSchema` 继续备用。DB-01 的 `plans.payload`
按此落库（jsonb，类型来自 `Plan`）。若日后要改成 `PlanTask[]`，属破坏性变更，须重新走 schema 变更流程。

### Q2 · SCHEMA-01 AC2 的错误路径

清单已写明通过 `ZodError.issues[].path` 逐项断言 `docId` 与 `nodes`。2026-12-08 核对中发现的跨 feature 问题集中在[第十一节](#十一规格与清单的冲突)。

## 七、DB-01 与月分区运维

已交付（子代理 round 1 全 PASS，报告 `qa_reports/DB-01-round1.md`）：

- `packages/db/src/schema.ts`：§3.8 的 16 张表，列**严格按规格列出的关键列**（负责人裁决，不补 schema 里的额外字段）
- `packages/db/drizzle/0000_*.sql`：drizzle-kit 生成 + 手工补的分区 DDL（见 §3 坑 11）
- `apps/api/src/db.ts`：`createDb()` 工厂，import 无副作用
- 根脚本：`pnpm db:reset`（无 dropdb 时的等价实现）/ `pnpm db:migrate` / `pnpm db:check` / `pnpm db:generate`
- 原交付的 38 条静态契约 + 5 条集成检查，维护后增补一条跨闰月、并发回填的回归用例。Postgres 不可达时集成用例 skip。

### 滚动创建 `learning_events` 月分区

- `pnpm db:migrate` 应用迁移后自动补齐从 2026-01 到当前月之后三个月的所有月份。边界与初始迁移相同，取北京时间每月 1 日 00:00，左闭右开。`pnpm db:check` 只读检查覆盖范围。
- **持续运行的部署需要定时触发。** 在装有本仓库脚本依赖（含 `tsx`）的运维机上，按部署调整 `deploy/cron.d/examgraph-partitions` 中的仓库路径、运行用户和 `PATH`，配置 `DATABASE_URL`，将文件安装到 `/etc/cron.d/`。示例每天 03:17（调度器当地时间）执行 `pnpm db:partitions`。托管调度器或 Windows 任务计划程序可在仓库根运行同一命令。使用能建表、挂接分区并迁移行的数据库角色，监控非零退出码。
- `pnpm db:partitions 2028-01` 可单独预建或回填某月。每个月独立提交。持锁期间父表和 DEFAULT 的读写会等待，耗时取决于积压量。只迁出该月的行，保留 `id` 和 `at`，随后执行 `ATTACH PARTITION`。窗口外的事件仍可写入 DEFAULT。等锁超过 5 秒或挂接失败时，本月事务回滚，重跑会跳过已经挂接的月份。有积压时在低峰运行。
- `learning_events` 主键仍是 `(id, at)`。`id` 由 bigserial 序列分配。

INFRA-01 的严格模式反向探针已接入 `verify`，在独立临时目录编译。INFRA-01 / INFRA-02 / SCHEMA-01 既有报告的独立验收仍待补（`AGENTS.md` §3.5）。

## 八、目录速查

```
apps/web/            Vue 3 SPA（Vite）
apps/api/            Fastify 服务入口（当前只有 GET /health）+ src/db.ts
packages/schema/     31 个 Zod schema + schemas/*.json（唯一事实来源）
packages/db/         §3.8 的 16 张表（Drizzle）+ drizzle/ 迁移
packages/engine/     纯函数引擎（占位，待 ENGINE-*）
packages/docparse/   PPTX 解包与可见页序已交付，形状/PDF 解析待开发；含合成夹具构建器
packages/{agent,media,eval}/  占位
scripts/             check-boundaries / check-strict / make-fixtures /
                     verify-libreoffice / verify-s3 / export-json-schema /
                     db-migrate / db-check / db-partitions / db-reset
docker/              Dockerfile.libreoffice / init.sql / lo-healthcheck.sh
data/fixtures/pptx/  6 个合成 PPTX 夹具 + TRACK-01 的 8 门真实样本（每门一个子目录）
qa_reports/          验收报告
```

## 九、合成夹具与真实样本

`packages/docparse/src/testing/pptx-builder.ts` 是**纯函数**，只依赖 fflate，输出字节确定（固定 mtime）。

6 个夹具覆盖：minimal / out-of-order（slide10 在 slide2 前）/ mixed-shapes / notes-heavy / empty-slide / cjk-fonts。

**真实样本已到位（TRACK-01）**：`data/fixtures/pptx/<slug>/` 下 8 门课各一份课件 + `license.md`，
清单与预期特征在 `data/fixtures/pptx/manifest.json`（守卫：`scripts/track01-manifest.test.ts`）。
8 门课现有 4 份 PPTX 和 4 份 PDF。微观经济学 12 页，16 幅图取自 Richard Friberg 的供需章节。第 9 页比较短缺与过剩，第 12 页比较不同供给斜率下的均衡变化。[微观经济学样本说明](../data/fixtures/pptx/microeconomics/license.md)

生理学使用夏威夷大学 PHYL 142L 复习范围和 Servier 图版编成的心血管节选。第 3、5、7、8、10、12 页可用于纯图 VLM 图注评测。逐页来源、改编说明和许可见[生理学样本说明](../data/fixtures/pptx/physiology/license.md)。其余样本的偏差以 manifest 的 `specDeviation` 为准，线代双人标注继续使用原笔记的第二章。

后续选样线索：Pat Morin 的教材源文件可用于核对算法与示意图，Jim Hefferon 的教学页提供线代 Beamer 幻灯片。近代史的《中国近代史》扫描本已有国家图书馆书目号 `023031404024731`，本次未能从文件页核实扫描内容与授权，暂列候选。现行 OCR 样本仍在数据结构目录。[Open Data Structures](https://opendatastructures.org/) · [Linear Algebra 教学页](https://hefferon.net/linearalgebra/teaching.html) · [线代材料许可](https://hefferon.net/source.html) · [近代史扫描件目录](https://commons.wikimedia.org/wiki/File:NLC511-023031404024731-33035_中國近代史.pdf)

合成夹具用于确定性单测。

**测试要能容忍真实样本目录为空（skip 而非 fail）**。

## 十、测试现状

| 范围 | 条数 |
|---|---|
| packages/schema | 77 |
| packages/db | 44（38 静态契约 + 6 集成） |
| packages/docparse | 75（含 PARSE-03/04） |
| apps/api | 4 |
| apps/web | 1 |
| packages/{engine,agent,media,eval} 占位 | 各 1 |
| 根（scripts/，含 AC3 变异测试与真实样本指标） | 49 |

上述数量取自既有交付记录。本次 D2 交付依负责人特批归档；独立验收方已运行 PARSE-01 round 3 与 PARSE-04 round 4 的检查，特批接受两项报告材料缺项，详情见 `qa_reports/INDEX.md`。

## 十一、规格与清单的冲突

2026-12-08 以 `f6716ff` 为起点，对照 69 个 feature 的依赖、任务、验收与产物，覆盖规格 §1–11、已发布 Zod/JSON Schema、16 张业务表、实际样本和归档裁决。执行时查 `feature_list.json` 的对应 ID，涉及公开接口的未决问题查本节。既有报告只说明当时基线；新增的验收描述留到相应开发批次取证。[产品规格](../examgraph.md) · [执行清单](../feature_list.json) · [历史报告索引](../qa_reports/INDEX.md)

### 当前解析批次

| 问题 | 开发与验收采用的口径 | 依据 |
|---|---|---|
| D1 · PARSE-04 AC2 备注顺序，负责人已确认 | 单个备注块留在 `DocPage.blocks`，`kind` 和 `role` 同为 `note`，专用 `order=-1`。正文从 0 连续编号，朗读过滤备注，证据可按页和块 ID 找回原文。**契约已落地**：备注/正文两分支 union，`DocBlock.json` 与 `DocPage.json` 内联块以 `anyOf` 表达（备注 `order.const=-1`，正文 `minimum:0`）；D2-1 同步将 `bbox` 改为可选，备注解析省略该字段，消费方须将缺失视为不可画框。旧数据有非负备注时须在读取边界规范化。PARSE-04 round 3 曾因未执行真实 manifest PPTX 逐页对照而 FAIL；round 4 独立实测 AC1–AC3 通过，负责人特批接受报告未落盘并归档结论，详见报告索引。 | [§3.2、§5.3](../examgraph.md#32-课件抽象docpage-与-docblock) · [Zod](../packages/schema/src/doc.ts) · [导出](../packages/schema/schemas/DocBlock.json) |
| PARSE-01 AC1 统计口径，负责人已确认（2026-12-09） | 5% 偏差门槛按**每份 PDF 的整份汇总**计算：`abs(整份实际文本块数 - 整份基线非空文本行数) / 整份基线非空文本行数 < 0.05`。逐页对照是定位差异与报告证据，不对单页单设 5% 门槛；分母须非零。三份文本 PDF 当前汇总偏差为 2.50%、2.28%、4.32%，逐页偏差仍须如实记录。 | `feature_list.json` PARSE-01 AC1 · 2026-12-09 负责人裁决 |
| PARSE-01 AC3 真实标题，负责人已确认（2026-12-09） | 保留原有大标题规则，但面积不足 5% 的真实标题也应识别。增加字号明显突出和页首居中章节标记两条紧凑标题规则；真值优先取三份实际 PDF 首页，补独立夹具及无标题对照。线代标题低于页内 P90，不能只降低面积门槛。PARSE-01 round 3 独立实测 AC1–AC4 通过；负责人特批接受报告草稿的证据缺项并归档结论，草稿未伪装为完整报告，详见报告索引。 | [§5.2](../examgraph.md#52-解析层三路课件统一为-docpage) · [round 2](../qa_reports/PARSE-01-round2.md) |
| PARSE-04 AC3 备注进入抽取 | T2 在 docparse 用确定性函数拼接正文、备注、页号与块 ID。以 `notes-heavy` 源数据验证保真，单独检查无备注页。T6 的 AGENT-03 运行**实际 S3 入口**，在 LLMClient 边界捕获 `request.user`，对比删除备注前后。这样能发现解析侧正确但调用方忘记传备注的回归。跨包新增公开导出仍走 §6。 | [§5.4](../examgraph.md#54-全阶段表s1s12) · [夹具真值](../packages/docparse/src/testing/fixtures.ts) |
| PARSE-03 AC4 空页 | 可见空页保留原页位置，`blocks: []`。有 `p:pic` 的纯图页应有真实 `image` 块，即使图注失败仍可引用。唯一性只在页内检查。PARSE-06 按 y 分桶、桶内 x，连续 order 只检查可阅读块。 | [empty-slide 与 mixed-shapes](../packages/docparse/src/testing/fixtures.ts) |
| PARSE-06 桶内排序，负责人已确认（2026-12-10） | 按 §3.2 规则 4 字面「桶内按 x 升序」，y 中心只在 x 并列时兜底。round 1 曾实现为「同桶先 y 后 x」，与字面相反，round 2 前已纠正；补「同桶不同视觉行按 x」与「y 重叠 59% / 61% 合并边界」两条守卫。恰好 60% 受归一化浮点误差影响，测试取两侧值。 | [§3.2](../examgraph.md#32-课件抽象docpage-与-docblock) · [round 1](../qa_reports/PARSE-06-round1.md) · [round 2](../qa_reports/PARSE-06-round2.md) |
| PARSE-06 视觉行合并与桶顺序 | 「合并为同一桶」实现为并查集分组：组内按 x，组间按组内首个块的位置排序，因此合并组可跨原桶号。round 2 验收方建议记录该口径，已写入 [AGENTS.md §9](../AGENTS.md#9-已裁决的设计决策不要重新讨论)。 | [round 2 §八](../qa_reports/PARSE-06-round2.md) |
| PARSE-07 task 4 接线归属 | `CourseGraph.docs[].layoutMismatch` 的写入不在 PARSE-07 交付：本项只交付纯函数判定与解析产物归一化；实际转换尺寸的对照与字段置位由 PARSE-08 的「对实际转换出的 PPTX/PDF 尺寸复用 PARSE-07 判定，记录每文档失配」承担。两轮验收均按 AC 判 PASS。 | [PARSE-08 tasks](../feature_list.json) · [round 2 §八](../qa_reports/PARSE-07-round2.md) |
| 专项样本与跨格式集成 | 当前 4 份 PPTX、4 份 PDF。扫描 PDF 取 `ocrDegradationSample`（数据结构），线代 PDF 无法验证 OMML。生理学有 6 个已标注纯图页，PARSE-10 需要补授权独立图例至至少 10 幅。按原格式分列真值，补充或转换的样本标清来源；8 门矩阵仍逐课实跑。200 张 PPTX 上分别验精确率、召回率 ≥98%，块总数相近不足以证明原文抽对。 | [样本与偏差](../data/fixtures/pptx/manifest.json) · [§9.2–9.4](../examgraph.md#92-离线核心指标) |

### D2 裁决（2026-12-09，负责人逐项确认）

| 项目 | 裁决 | 影响的 feature / 后续动作 |
|---|---|---|
| D2-1 备注 bbox | `DocBlock.bbox` 改为可选；备注块**省略 bbox**，消费方把缺失视为“不可画框”，禁止高亮 | schema、备注解析、JSON Schema 与开发测试已更新；PARSE-04 round 4 AC1–AC3 独立实测通过，负责人特批接受报告未落盘并归档结论，详见报告索引 |
| D2-2 扫描页识别 | 上传时**显式标记**“扫描件”；未标记但非空文本行为 0 时仍自动进 OCR 降级并告警 | PARSE-01 解析支持扫描页提示、零文本自动兜底并调用注入的 OCR adapter；API-01 定上传标记字段。生产 OCR 服务另行排定。 |
| D2-3 逐页诊断 | `DocPage.diagnostics?: DocDiagnostic[]`，code 至少含 `partial / ocr_degraded / render_failed / ratio_mismatch` | schema 与 JSON Schema 已更新；PARSE-09/11、WEB-15 消费，旧数据兼容 |
| D2-4 私有 PDF 读取 | API 签发 **5 分钟签名 URL**，前端 pdf.js 直读；扫描页再取服务端位图 | WEB-15、API-*；存储凭据不出服务端 |
| D2-5 独立图片上传 | 开放为 `DocKind='image'` 文档：单图 → 一个 `image` 块的 DocPage，走 VLM 图注 | FR-01、DocKind schema、JSON Schema 与解析入口已扩展；上传与存储留 API/WEB，图注留 PARSE-10 |
| D2-6 隐藏页与页号 | `DocPage.page` = 可见页序 1..N；隐藏页不产出；PARSE-08 输出“可见页→渲染页”映射，证据定位按映射 | PARSE-02/08、WEB-15；映射不入 DocPage |

### PARSE-12 提案（2026-12-09，未立项）

负责人已确认存储与上限，但决定**暂不写入 `feature_list.json`**，仅在此记录：

- **目标**：对“由形状/连接线构成的关系图页”生成页级 `caption + keyTerms`，不抽边、不改现有块。
- **触发**：`p:cxnSp` ≥ 6；或文本块 ≥ 5 且平均文本长度 < 8 字；或无文本层且图片/组合 ≥ 2。触发集合必须可复现。
- **存储**：`DocPage.pageSummary?: { caption: string; keyTerms: string[] }`，不影响 `blocks`、`order` 与证据 bbox。
- **上限**：不设单课上限，所有触发页都调用。
- **依赖**：PARSE-08（渲染）、PARSE-09（诊断）、PARSE-10（vision 适配）；建议 day T4。
- **立项时待补**：触发规则正反例、真实关系图页抽检、失败降级、现有 blocks/页序不变四条 AC。

本批归档按 2026-12-09 负责人特批执行。SCHEMA-01 round 2 报告完整并独立 PASS；PARSE-04 round 4 独立实测 AC1–AC3 通过，但报告未落盘；PARSE-01 round 3 独立实测 AC1–AC4 通过，但草稿缺少自包含复现步骤及部分原始输出。未补跑测试或伪造验收报告，特批结论和历史轮次见 `qa_reports/INDEX.md`。PARSE-01 round 3 与 PARSE-04 round 4 的独立 `pnpm verify`、`pnpm schema:check` 均退出码为 0；两轮各有 6 条 DB 集成测试跳过。

### 本轮其他负责人裁决

- **D2 的空页证据分支（AGENT-05）**。起始页为空或不能佐证时，只在同文档、该节点的页幅内找真实块。成功则降置信度并告警，整段无据则标待补并从交付图谱排除。S5 增加同页幅有据、全无依据、他文档同号页三种对照。[§5.6](../examgraph.md#56-确定性校验与剪环s5)
- **D3 的答前投影（API-01、WEB-05/09）**。`GET /courses/:id/quiz` 保留现有路径和 `usage/chapter`，返回的每项省略 `answerKey`、`explanation`、`numericTolerance`，前端可按 `nodeId` 筛选。后者包含显式及默认容差，防止通过默认公式还原答案绝对值。完整题留在服务端，提交 `{itemId, answer}` 后由 `/grade` 返回判分与解析。[§7.1](../examgraph.md#71-接口清单)
- **D3 的数值容差（ENGINE-09、AGENT-08、TRACK-02）**。显式绝对容差优先。缺省时在入库前填 `max(0.01, |标准答案| × 0.01)`，随后运行现有强化校验。标准答案为 0 时取 0.01，为 −200 时取 2；比较包含等号。[§5.11](../examgraph.md#511-题库分级与双通道校验s9) · [现有题型校验](../packages/schema/src/quiz.ts)

- **PPTX 抽取准确率（PARSE-03）**。在 200 张真实可见幻灯片上分别验精确率、召回率，两项均 ≥98%。每份课件另验计数偏差 <10%，人工计数为零的对照要求实际也为零。
- **解析失败页率（PARSE-11、TRACK-03）**。每个应处理的可见源页计一次。partial 单列，能交付该页有效内容则可用，无法交付才进入失败分子。正常空白页按成功计，CI 与可行性矩阵用同一分母。[§9.4](../examgraph.md#94-多课程可行性矩阵大部分课程能不能用)

### 已同步的跨模块口径

| 范围 | 交付时的分工与边界 |
|---|---|
| INFRA / SCHEMA / DB | 本地 SILO 提供 S3 接口，中文字形取位图证据。ADR-3 检查三个可移植包，含 fs/path。JSON Schema 用 Zod v4 即时导出比对，不可表示的跨字段语义留给运行时。D1 的类型/常量组合能用 JSON Schema 表达，须用正反例验证独立块和页内块。图表在 18 节点/30 边处仍合法。§3.8 列 16 张表，已裁决的两个复合主键写回规格。 |
| PARSE-05/07–11、AGENT-02 | 公式和图片先经注入的 vision 调用，T6 再验生产路由；真实图注质量仍需实跑。失配函数先用已知尺寸，真实转换在 PARSE-08。渲染失败只显示文本，比例失配显示整页和块列表，扫描页提示整页定位。PARSE-11 交付 8 行数据，TRACK-03 验 `/eval` 实际消费。 |
| ENGINE-01–11 | 零净预算保留 Done，范围外信号先乘 0.1 再归一化。微测 1/1 的计算值是 1.6/3，0.53 只用于显示。学习会话从原子任务派生，`Plan.sprint` 保留节点 ID。ENGINE-06 排在实际二次判定之后；固定种子验证输入与结果，性能单独计时。 |
| AGENT / API / WEB | §5.4 阶段表统一为 S1 解析、S2 切章、S3 抽取、S4 推边、S5 校验、S6 对齐、S7 权重、S8 讲义、S9 题库、S10 TTS、S11 图表、S12 结算。S5 检查 `hard ∪ soft` 的 DAG。S8 段级命中阈值 0.3，整篇覆盖率低于 0.6 才定向重写。S9 在 AGENT-08 有生产及盲验归属；T7 诊断用已有授权题，判分归服务端。API-01 提前承接 state、取题、判分及事件，API-03 承接计划与预览。 |
| WEB / MEDIA | §6.1 的 11 条路由含 `:jobId` 和 `:nodeId`。五个 tab 的加载、降级与实际音频/图表生成分阶段取证。TTS 失败仍能进入学习，音频分片最终失败走节点级降级。图表和音频路由分别由 AGENT-09、MEDIA-03 衔接。主线预生成属 L1，任意节点变体和多音色属 L2。 |
| TRACK / QA / GATE / OPS | TRACK-02 补同课 6–8 章、120–180 页的 PPTX/PDF 与解析等价性。公开题分摊、学习题、≥50 题的映射评估分开计数。T7 验真实图谱和微测，T9 验完成/自检/重排；默认档完整 DoD、逐课 12 分钟门槛、ILP、人工评估和删除另有归属。替身可证明流程，实测时延、质量和人工结果须有各自证据。 |

此次只调整已有 ID 的文档分工。PARSE-06 的阅读顺序列 T3，PARSE-11 的回归矩阵列 T4，ENGINE-06 的双基准列 T5。默认完整模式包含视觉转写/图注质量；压缩档可将模型增强延至 L1。最终 OPS 与 L1 完整门禁相连。原清单的 442 小时是原估算；S9、跨设备持久化、隐私及人工评估的补项尚未重估工时。TRACK-01 已归档的范围仍是样本和标注规范。

### 仍需负责人裁决

下列编号指向具体的接口或产品取舍。建议供负责人选择，当前 schema、数据库、对外路由均沿用已有版本。相关 feature 提案中应引用对应编号。

| 编号与最早受影响项 | 原文冲突及待决选择 | 建议和需要留存的证据 |
|---|---|---|
| D2 · PARSE-01/04/08/09、WEB-15 | §5.3 要逐页 partial 和渲染失败提示，旧 `DocPage` 契约未定义诊断。FR-03 要扫描 OCR，§5.2 的图片伪页未纳入上传 `DocKind`。空页证据回退已单独裁决。 | 已确认扫描件标记、零文本 OCR 兜底、逐页诊断、5 分钟私有 PDF 签名 URL、单图文档和可见页映射；逐项动作见上方 D2 决议表。 |
| D4 · ENGINE-08/10、API-01/03、WEB-04/07/08/11 | §3.7 用 `LearnMode` 存实际视图，包含 recall 却没有原页；没懂、自检失败和听到 90% 的反馈缺少可重放事件。设置页有考试日期/范围原文，state 无对应字段。每条边只能存一个 action，连续反向和改类型的组合未定义。 | 确认五视图的持久化与旧进度映射、反馈动作/去重/有效期、今日已开始任务 ID、范围更新触发和编辑叠加语义。确定 state 读回、增量合并及 dry-run 输入/环路径的表示。客户端反馈不能靠现有 `view` 动作猜测，判定按 `factors.penalty` 核对。[用户与事件契约](../packages/schema/src/user.ts) |
| D5 · DB-01 下游、AGENT-07、API-01/03 | §3.8 只建关键列的裁决已生效。仅从现有表还原不了 `CourseGraph` 的章节、summary/pageSpan、输入信号，题目的 usage/explanation，用户编辑与跨设备进度。§7 要登录、课程列表和恢复，但未给身份来源、列表及状态读取契约。 | 确认经授权的完整载荷事实源，以及与关系索引的一致性。建议用 `plans.payload.design` 回放该次判定，`diagram_judgments` 用作当前索引。确定会话、列表和恢复读取方式，明确既有根 `/health` 与 `/api/v1` 身份要求的边界。用第二台设备从服务端读回作证。 |
| D6 · MEDIA-03、API-04、WEB-16 | §5.8 全局音频哈希与 §8.2 私有删除需同时成立。`audio_assets.hash` 唯一，只关联一个 `node_id` 且随之级联删除。课程又无软删字段，§7.1 未列删除验证与账号注销路径。 | 建议区分哈希内容与私有节点引用，最后一项引用解除才清理物理音频。确认软删状态、所有者验证凭据、注销和硬删期限。两门课复用同一音频时，删除其中一门仍应能播放另一门的音频。[DB 表定义](../packages/db/src/schema.ts) |
| D7 · AGENT-01/07、API-02、WEB-03/12 | §5.4 分批交付，§7.2 的 `done` 与 checkpoint 缺后续资产/用量恢复约定。讲义 GET 只写 `Lecture`，原清单写未就绪 202。图谱就绪后 15 秒要有首屏，此时用户可能还没有正式主线。首段音频需提前可播，§5.8 又描述整段拼接后通知。 | 确认图谱发布、S12、job 的完成时点，刷新时如何恢复完整快照或重放；确定无主线时首批对象、待就绪响应、分片授权读取。区分已提交 checkpoint 的去重与供应商已扣费但尚未本地提交的窗口，后者需真实幂等支持。 |
| D8 · ENGINE-02–08、AGENT-07、TRACK-03 | §4.5 既把 S 全列主线，又把装不下的已选节点退到最多 8 个冲刺位。预算缩水可能低于锁定时长；自检失败需留计划但可能无预算。预算提高能令低收益的强制闭包变得可行，I5 未保证此时收益差在 1% 内。§4.7 称 S8 后按题量重估，但题量可能到 S9 才有。 | 建议主线按能实际装箱且前置满足的节点，定义碎片/受阻后继、冲刺溢出及无最后入选节点的归宿。确认锁定优先级、I5 的 1% 基数与适用域、掌握阈值、`pPost≤pFloor`、无年份/空分布以及无题估时。ILP 使用与贪心相同的有效边、净预算、Done 与强制集合，另列 OPT=0。§5.6 对同向重边同时写最高 confidence 与 `hard>soft>related`，两者意见相反时要确定优先级。 |
| D9 · ENGINE-10、MEDIA-04、AGENT-09 | §3.5 要 `compare.edges=[]`，§5.10 C3 要无孤立节点；负责人本轮明确将对比表豁免问题保留待定。sequence 缺时间顺序来源。全为连接词时，C2 的分母为 0。§4.10 的全低分不制图、§4.11 的 optional/手动优先和 §11.2 的 L1 预生成需确定同时生效的范围。 | 建议 compare 验列分组与空边、其余按 kind 验拓扑。明确全例外标签、无边课程 `relationLoad`、force_on 数超过预算的排序、force_off 和 optional 的触发条件。确定降级表格/步骤、标签 N/M 及生成出处如何由当前 `DiagramSpec` 提供给前端。 |
| D10 · AGENT-08、API-02、WEB-08 | §3.4 对 `Lecture` 强制 3–6 段、2–4 个误区、3 个自问；§5.7 完全失败时仍要用有限原文生成有证据的大纲，并允许手动编辑。段术语集合为空时命中比的分母为 0，§7.1 只有获取和重写。 | 确认短材料的降级结构、无术语段的判定和编辑保存方式。推荐优先展示可回查的真实内容；如需按 degraded 放宽基数，先定兼容契约，再改共享类型。[讲义 schema](../packages/schema/src/lecture.ts) |
| D11 · GATE、TRACK-02/03、OPS | §9.4 未覆盖中间区间，例如 15 节点、0 失败页、全部有讲义。触发低覆盖提示的课程是否计入 6/8 也未说明。§1.3 要 T4 前校准，§11.1 列 T6。§9.3 的招募/实验排期早于完整媒体可用。 | 推荐明确「可用／需提示／不可用」的互斥决策顺序与计数，保留 8/8 首讲义时限；明确 T4 可测项、T6 管线项及人工试验实际日期。L0 降级演示、L1 完整 DoD、L2 可选能力分别留证。既有单章计网样本不能证明完整主金标，正式预置课需按 §8.1 核实许可及署名。 |

开工前对照当项 `specRefs`、生产方与消费方、现行 schema/导出和实际夹具。若 `check` 依赖未来功能，在本项验证自己能产出的数据，把真实入口的取证交给消费方并补上依赖。必须修改已定接口时，先按 AGENTS.md §6 取得裁决，再同步规格、清单和实现批次。历史 QA 报告保留原措辞和当时证据。

## 十二、开源复用交接（2026-12-09）

复用选型、固定源码版本、许可、实测结果和分批接入位置集中在[开源选型记录](upstream-reuse.md)。本轮实际运行了 `pptxtojson@3.0.2` 的 Node 22 隔离探针；四份真实 PPTX 均解析到末页。原始 `mixed-shapes` 会中断整课，隐藏页仍被返回，有正文的形状也可能标为 `shape`。对比组坐标引入平移与缩放后，两组子形状的页内坐标与 OOXML 真值一致。请保留原件和 PARSE-02 的 `SlideRef.path`，按页复用计算。上述结果不代表 FR-02 的 98% 指标已经测过。

WEB-15 的包级候选 `@tato30/vue-pdf@2.3.1` 确有 `#overlay`，但当前 Node 22.12 下限低于其 PDF.js 依赖要求的 22.13。MEDIA-01 可以借鉴 speakAI 的 Azure 事件接线，MEDIA-03/WEB-12 要自己处理中文句级毫秒、分片偏移与本地倍速。OCR 首选对照 Docling Rust 在本地输出的 PDF provenance，Marker 的代码许可与模型条款须分开处理。本次只对 PPTX 做了实跑，其他候选依据源码和发布包清单。

建议负责人单独审核下一批 PARSE-03 → PARSE-04（2 项），分别交付带来源 ID 的可见页块和可引用的老师备注。生产依赖、OCR 容器、厂商调用与公开契约变更按各自批次确认。D2 的扫描诊断/私有 PDF 读取、D6 的共享音频删除、D7 的资产就绪事件和 D9 的对比表规则仍按第十一节处理。
