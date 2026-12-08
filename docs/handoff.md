# ExamGraph 开发交接文档（Handoff）

> 最后更新：2026-12-08 / T1 结束时
> 面向：接手继续开发的 Agent 或工程师
>
> **先读 [`../AGENTS.md`](../AGENTS.md)** —— 那是工作契约（怎么干活、硬约束、必跑命令）。
> 本文只记录**踩过的坑与环境怪癖**，是经验不是规格。

## 一、当前状态

| feature | 状态 | commit |
|---|---|---|
| INFRA-01 | ✅ done | `2991a97` + `28fffb9` |
| INFRA-02 | ✅ done | `0ebb49e` |
| SCHEMA-01 | ✅ done | 本次提交 |
| DB-01 | ⬜ todo | — |

三个已完成 feature 的 AC 全部 PASS，验收报告在 `qa_reports/`。

## 二、环境与命令

```bash
# 依赖（首次或 lockfile 变更后）
pnpm install

# 本地依赖服务（postgres + SILO + LibreOffice）
docker compose up -d
docker compose ps          # 应看到 3 个 healthy

# 全量检查（提交前必跑）
pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict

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

### ⚠️ Q1 · `Plan.sprint` 的类型（优先确认）

§4.1 写 `sprint: string[]`，但同节 `PlanTask` 有完整结构。当前按字面实现为 `string[]`（节点 id 列表），另导出 `SprintTaskSchema` 备用。

**若 sprint 应为 `PlanTask[]`，属破坏性变更。** DB-01 的 `plans.payload` 会直接存这个结构，越早定越好。

### Q2 · AC2 的验收方式需补充

`feature_list.json` 未说明如何判定「错误路径正确」。当前用 `ZodError.issues[].path` 断言到具体字段。

## 七、DB-01 的起点（下一步）

`feature_list.json` 的 DB-01 要求：

- 16 张表（§3.8）：users / courses / documents / doc_pages / nodes / edges / lectures / diagrams / audio_assets / quiz_items / plans / user_node_state / learning_events / jobs / job_events / diagram_judgments
- `learning_events` 按 `at` 做 range 分区（按月）
- 删 course 级联清理所有子表
- `audio_assets.hash` 唯一约束
- 产物：`packages/db/src/schema.ts`、`packages/db/drizzle/*.sql`、`apps/api/src/db.ts`

**已就绪的前置**：

- `docker compose up -d` 后 postgres 在 `localhost:5432`，凭据见 `.env.example`
- `packages/schema` 的 31 个 Zod schema 可直接用作 JSONB 列的类型来源
- 宿主机**没有** `psql`/`dropdb`/`aws` CLI，验证脚本要走 Node 客户端（`pg`）

**注意**：`feature_list.json` 的 DB-01 artifacts 提到 `packages/db`，但 INFRA-01 只建了 8 个工作区（不含 `packages/db`）。新增工作区需同步 `pnpm-workspace.yaml`（`packages/*` 通配已覆盖）与 `tsconfig.base.json` 的 paths。

## 八、目录速查

```
apps/web/            Vue 3 SPA（Vite）
apps/api/            Fastify 服务入口（当前只有 GET /health）
packages/schema/     31 个 Zod schema + schemas/*.json（唯一事实来源）
packages/engine/     纯函数引擎（占位，待 ENGINE-*）
packages/docparse/   PPTX/PDF 解析（占位）+ src/testing/ 合成夹具构建器
packages/{agent,media,eval}/  占位
scripts/             check-boundaries / check-strict / make-fixtures /
                     verify-libreoffice / verify-s3 / export-json-schema
docker/              Dockerfile.libreoffice / init.sql / lo-healthcheck.sh
data/fixtures/pptx/  6 个合成 PPTX 夹具（TRACK-01 真实样本到位前的替代）
qa_reports/          验收报告
```

## 九、合成夹具（TRACK-01 未到位）

`packages/docparse/src/testing/pptx-builder.ts` 是**纯函数**，只依赖 fflate，输出字节确定（固定 mtime）。

6 个夹具覆盖：minimal / out-of-order（slide10 在 slide2 前）/ mixed-shapes / notes-heavy / empty-slide / cjk-fonts。

真实样本应放 `data/fixtures/pptx/`，由负责人提供。**测试要能容忍该目录为空（skip 而非 fail）**。

## 十、测试现状

| 范围 | 条数 |
|---|---|
| packages/schema | 72 |
| packages/docparse | 34 |
| apps/api | 2 |
| apps/web | 1 |
| packages/{engine,docparse,agent,media,eval} 占位 | 各 1 |
| 根（scripts/，含 AC3 变异测试） | 20 |

所有守卫都做过**变异测试**（把 bug 塞回去确认测试会红），不是只会报绿的摆设。
