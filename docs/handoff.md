# ExamGraph 开发交接文档（Handoff）

> 最后更新：2026-12-08 / TRACK-01 验收通过后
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
| DB-01 | ✅ done（子代理 round 1 全 PASS） | 本次提交 |
| TRACK-01 | ✅ done（子代理 round 2 全 PASS） | `d9f4521` |

已完成 feature 的验收报告在 `qa_reports/`（TRACK-01 经历了 round 1 FAIL → round 2 全 PASS）。
INFRA-01 / INFRA-02 / SCHEMA-01 的报告由开发 Agent 自写，**未经独立验收**（AGENTS.md §3.5）；DB-01 是第一个走完独立验收的 feature。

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

### Q2 · AC2 的验收方式需补充

`feature_list.json` 未说明如何判定「错误路径正确」。当前用 `ZodError.issues[].path` 断言到具体字段。

## 七、DB-01 已落地（下一个 feature 按 `feature_list.json` 的 day / dependsOn 顺序）

已交付（子代理 round 1 全 PASS，报告 `qa_reports/DB-01-round1.md`）：

- `packages/db/src/schema.ts`：§3.8 的 16 张表，列**严格按规格列出的关键列**（负责人裁决，不补 schema 里的额外字段）
- `packages/db/drizzle/0000_*.sql`：drizzle-kit 生成 + 手工补的分区 DDL（见 §3 坑 11）
- `apps/api/src/db.ts`：`createDb()` 工厂，import 无副作用
- 根脚本：`pnpm db:reset`（无 dropdb 时的等价实现）/ `pnpm db:migrate` / `pnpm db:check` / `pnpm db:generate`
- 测试：`packages/db` 43 条（38 条静态契约 + 5 条集成；Postgres 不可达时集成用例 skip）

**DB-01 遗留（不属于本 feature，需排期）**：

1. 分区只覆盖 2026-01 ~ 2027-12 + default；2028 年起事件不再按月分区，需滚动建分区（default 里有数据时 `ATTACH PARTITION` 会被拒）
2. `learning_events` 主键是 `(id, at)`（Postgres 强制分区键进主键），`id` 的唯一性靠 bigserial 序列而非约束
3. `pnpm check:strict` 只跑正向，`--negative` 未接入 `verify`（INFRA-01 遗留）
4. INFRA-01 / INFRA-02 / SCHEMA-01 三个 feature 的 QA 报告未经独立验收（AGENTS.md §3.5）

## 八、目录速查

```
apps/web/            Vue 3 SPA（Vite）
apps/api/            Fastify 服务入口（当前只有 GET /health）+ src/db.ts
packages/schema/     31 个 Zod schema + schemas/*.json（唯一事实来源）
packages/db/         §3.8 的 16 张表（Drizzle）+ drizzle/ 迁移
packages/engine/     纯函数引擎（占位，待 ENGINE-*）
packages/docparse/   PPTX/PDF 解析（占位）+ src/testing/ 合成夹具构建器
packages/{agent,media,eval}/  占位
scripts/             check-boundaries / check-strict / make-fixtures /
                     verify-libreoffice / verify-s3 / export-json-schema /
                     db-migrate / db-check / db-reset
docker/              Dockerfile.libreoffice / init.sql / lo-healthcheck.sh
data/fixtures/pptx/  6 个合成 PPTX 夹具 + TRACK-01 的 8 门真实样本（每门一个子目录）
qa_reports/          验收报告
```

## 九、合成夹具与真实样本

`packages/docparse/src/testing/pptx-builder.ts` 是**纯函数**，只依赖 fflate，输出字节确定（固定 mtime）。

6 个夹具覆盖：minimal / out-of-order（slide10 在 slide2 前）/ mixed-shapes / notes-heavy / empty-slide / cjk-fonts。

**真实样本已到位（TRACK-01）**：`data/fixtures/pptx/<slug>/` 下 8 门课各一份课件 + `license.md`，
清单与预期特征在 `data/fixtures/pptx/manifest.json`（守卫：`scripts/track01-manifest.test.ts`）。
合成夹具仍然保留——真实样本不可控（许可、版本），合成夹具用于确定性单测。

**测试要能容忍真实样本目录为空（skip 而非 fail）**。

## 十、测试现状

| 范围 | 条数 |
|---|---|
| packages/schema | 72 |
| packages/db | 43（38 静态契约 + 5 集成） |
| packages/docparse | 34 |
| apps/api | 4 |
| apps/web | 1 |
| packages/{engine,docparse,agent,media,eval} 占位 | 各 1 |
| 根（scripts/，含 AC3 变异测试） | 20 + 27（track01-manifest 守卫） |

所有守卫都做过**变异测试**（把 bug 塞回去确认测试会红），不是只会报绿的摆设。
