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
5. 逐条自查 acceptance
6. commit（message 前缀 = feature id）+ 写日报
7. 下一个 feature
```

### 3.3 提交规范

```bash
git commit -m "PARSE-03: pptx 形状遍历（文本/表格/组合/图片）"
```

一个 feature 至少一个 commit，可拆多个但都要带同一前缀。

### 3.4 日报格式

```markdown
## 开发日报 · <feature_id> · <YYYY-MM-DD>

**完成**：<一句话>
**验收自检**：AC1 ✅ / AC2 ⚠️（原因）/ …
**关键决策**：<规格没写死的选择：选了什么、为什么>
**遗留问题**：<没有就写"无">
**下一步**：<下一个 feature id>
```

**自己有 AC 没过就照实写。** 带着未过的 AC 进下一个 feature 是最贵的错误。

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

## 5. 硬约束（违反会被打回）

1. **技术栈锁定**：Vue 3 + TS strict + Node 22 LTS + Fastify + Postgres 16 + Drizzle + pg-boss + Vitest + Playwright。不换框架，不引规格外的运行时依赖。
2. **包边界**：`packages/{schema,engine,docparse}/src/` 只准用 Web 标准 API（`fetch`、`ReadableStream`、`WebCrypto`、`TextDecoder`）与 `fflate`。**禁止 `node:*`**。IO 走注入的 `Storage` 接口。
   - 由 `pnpm check:boundaries` 机器检查，**含测试文件**（`src/testing/` 也在扫描范围内）。
3. **Schema 是唯一事实来源**：`packages/schema` 的 Zod 定义就是前后端契约。改 `CourseGraph`/`Plan`/`Lecture`/`DiagramSpec` 的公开字段属**破坏性变更**，必须先问。
4. **引擎确定性**：`packages/engine` 必须纯函数——无 IO、无时间依赖、无随机（随机只能用显式传入种子的 PRNG）。同一输入必须同输出。
5. **不许自作主张加功能**。规格没写的不做，想做的先提。
6. **密钥不入库**。一律环境变量，本地 `.env.local`（已 gitignore）。
7. **不许改断言让测试变绿**。测试红了就修实现；判断断言本身写错时，在日报里说明并等确认。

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
apps/api/                Fastify 服务（当前只有 GET /health）
packages/schema/         31 个 Zod schema + schemas/*.json —— 唯一事实来源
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

## 10. 待确认的规格疑问

### ⚠️ `Plan.sprint` 的类型（DB-01 之前必须定）

§4.1 写 `sprint: string[]`，但同节 `PlanTask` 有完整结构。当前按字面实现为节点 id 列表，另导出 `SprintTaskSchema` 备用。

**若应为 `PlanTask[]` 属破坏性变更**，而 DB-01 的 `plans.payload` 会直接存它。

## 11. 测试文化

- **先写测试，看到它失败，再实现。**
- **守卫必须做变异测试**：把 bug 塞回去，确认测试会红。一个从没红过的守卫等于没有守卫。
- 提交前跑全量测试，确认没有回归。

当前测试分布：

| 范围                                    | 条数 |
| --------------------------------------- | ---- |
| packages/schema                         | 72   |
| packages/docparse                       | 34   |
| 根 scripts/（含 AC3 变异测试）          | 20   |
| apps/api                                | 2    |
| apps/web                                | 1    |
| packages/{engine,agent,media,eval} 占位 | 各 1 |

## 12. 合成夹具（TRACK-01 真实样本未到位）

`packages/docparse/src/testing/pptx-builder.ts` 是**纯函数**，只依赖 fflate，输出字节确定（固定 mtime）。

6 个夹具：`minimal` / `out-of-order`（slide10 在 slide2 前）/ `mixed-shapes` / `notes-heavy` / `empty-slide` / `cjk-fonts`。

真实样本应放 `data/fixtures/pptx/`（由负责人提供）。**测试要能容忍该目录为空 —— 缺样本时 skip 而非 fail。**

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
| DB-01 12+ 张表 Drizzle 迁移         | ⬜ **下一个** |

### DB-01 的起点

`feature_list.json` 要求：

- 16 张表（§3.8）：users / courses / documents / doc_pages / nodes / edges / lectures / diagrams / audio_assets / quiz_items / plans / user_node_state / learning_events / jobs / job_events / diagram_judgments
- `learning_events` 按 `at` 做 range 分区（按月）
- 删 course 级联清理所有子表
- `audio_assets.hash` 唯一约束
- 产物：`packages/db/src/schema.ts`、`packages/db/drizzle/*.sql`、`apps/api/src/db.ts`

**注意**：`packages/db` 工作区**尚未创建**（INFRA-01 只建了 8 个）。新增工作区需同步 `tsconfig.base.json` 的 `paths`（`pnpm-workspace.yaml` 的 `packages/*` 通配已覆盖）。

AC4「重复插入同一 hash 抛唯一约束错误」—— 验证脚本用 `pg` 客户端，不依赖宿主机是否装了 `psql`。
