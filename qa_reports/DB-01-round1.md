# 验收报告 · DB-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | DB-01 |
| feature_title | 用 Drizzle 建 §3.8 的 12 张表与索引，跑通迁移。learning_events 按月分区。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-08 / T1** |
| 报告生成时间 | 2026-12-08 13:58 |
| 代码基线 | `4be41a734bfde9a7900b2fdc0bc2ed4153ff9569`（DB-01 改动全部位于**未提交工作区**，见 §七「未越界修改契约」） |
| 验收方 | qa-db-01-round1（独立子代理，全新上下文） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 全新库（drop+create）后一次 `pnpm db:migrate` 无报错，`pnpm db:check` 输出 `表数量与 §3.8 一致  16 / 16`，实际列集合与 §3.8 逐表一致 |
| AC2 | PASS | 插入 course + document + node 后 `DELETE FROM courses`，三表行数 1→0；另测 12 张子表全部归零，父 user 保留 |
| AC3 | PASS | `learning_events` relkind=`p`（分区父表），24 个按月分区 + 1 个 default；实测行按 `at` 落到 `learning_events_2026_12` / `learning_events_2027_03` |
| AC4 | PASS | 第二次插入同一 `hash` 抛 `ERROR: duplicate key value violates unique constraint "audio_assets_hash_pk"`，psql 退出码 1 |

> 附加检查（lint / typecheck / test / boundaries / strict / 契约边界 / 密钥 / ADR-3）全部通过，详见 §七。

## 三、通过 / 失败原因

全部 AC 达成。逐条「期望 vs 实际」如下（PASS 项亦给出对比，便于复核）：

### AC1 · 全新库可一次迁移到最终结构
- **期望**：`dropdb` 后 `pnpm db:migrate && pnpm db:check`，迁移无报错，`db:check` 输出表数量与 §3.8 一致（§3.8 表清单共 16 张）。
- **实际**：`pnpm db:reset`（宿主机无 `dropdb`/`psql`，该脚本为等价实现：DROP+CREATE 库并重放 `docker/init.sql`）→ `pnpm db:migrate` 输出 `已应用迁移数：1` / `迁移完成`（exit 0）→ `pnpm db:check` 输出 `PASS 表数量与 §3.8 一致  16 / 16`、`PASS 无缺失表`、`PASS 无多余表`（exit 0）。
- **补充核实**：直接查 `information_schema.columns` 逐表列出实际列，与 §3.8「关键列」逐条比对，16 张表全部一致（`diagrams` 依 §3.8 备注「同节点多图时加 seq」多一列 `seq`，属规格要求）。重复执行 `pnpm db:migrate` 幂等（仍为 `已应用迁移数：1`，exit 0）。
- **严重级别**：无缺陷。

### AC2 · 级联删除生效
- **期望**：插入 course + document + node，删除 course 后三表对应行数均为 0。
- **实际**：删除前 `courses=1, documents=1, nodes=1`，`DELETE 1` 后三表均为 0。
- **补充核实**（对应 `tasks` 第 3 条「删除 course 时级联清理所有子表」）：额外插入 doc_pages / edges / lectures / diagrams / audio_assets / quiz_items / plans / user_node_state / learning_events / jobs / job_events / diagram_judgments 共 12 张子表各 1 行，删除 course 后 12 张表全部归零；父表 `users` 保留 1 行（course→user 为多对一，不应反向级联）。
- **严重级别**：无缺陷。

### AC3 · learning_events 已分区
- **期望**：`SELECT relname, relkind FROM pg_class WHERE relname LIKE 'learning_events%'` 出现父表与至少一个分区。
- **实际**：父表 `learning_events` 的 `relkind = p`；`relkind = r` 的分区 25 个，其中 24 个符合按月命名（`learning_events_2026_01` … `learning_events_2027_12`）+ 1 个 `learning_events_default`。共 105 行（含索引与序列）。
- **补充核实**：插入 3 条不同 `at` 的事件，用 `tableoid::regclass` 验证路由 —— `2026-12-15` → `learning_events_2026_12`，`2027-03-01` → `learning_events_2027_03`，`2029-06-01`（超出已建分区范围）→ `learning_events_default`。
- **严重级别**：无缺陷。分区覆盖范围的运维风险见 §八。

### AC4 · audio_assets 的 hash 唯一约束存在
- **期望**：重复插入同一 hash，第二次插入抛出唯一约束错误。
- **实际**：第一次插入成功（`INSERT 0 1`，exit 0）；第二次报 `ERROR:  duplicate key value violates unique constraint "audio_assets_hash_pk"` / `DETAIL:  Key (hash)=(qa-dup-hash) already exists.`，psql 退出码 1。约束形态为 `PRIMARY KEY (hash)`（§3.8「hash 全局唯一 → 天然缓存」）。
- **严重级别**：无缺陷。

## 四、复现步骤

环境：Windows 11 + PowerShell 7、Node v22.20.0、pnpm 11.1.3、Docker（`examgraph-postgres` healthy，postgres:16-alpine）。

```powershell
# 0. 环境与基线
cd H:\ExamGraph
git rev-parse HEAD                     # 4be41a734bfde9a7900b2fdc0bc2ed4153ff9569
git status --porcelain                 # DB-01 改动均在未提交工作区
docker compose ps                      # postgres / silo / libreoffice 均 healthy
node -v; pnpm -v                       # v22.20.0 / 11.1.3

# ===== AC1：全新库一次迁移到最终结构 =====
pnpm db:reset                          # 等价于 dropdb（宿主机无 dropdb/psql）
pnpm db:migrate
pnpm db:check
# 可选：幂等性
pnpm db:migrate

# AC1 补充：实际列集合 vs §3.8
$sql = @'
SELECT table_name, string_agg(column_name, ', ' ORDER BY ordinal_position) AS cols
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('users','courses','documents','doc_pages','nodes','edges','lectures','diagrams','audio_assets','quiz_items','plans','user_node_state','learning_events','jobs','job_events','diagram_judgments')
GROUP BY table_name ORDER BY table_name;
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1

# ===== AC2：级联删除（三表，最小验收项）=====
$sql = @'
INSERT INTO users (id, email) VALUES ('qa-u1', 'qa1@example.com');
INSERT INTO courses (id, user_id, name, license, status) VALUES ('qa-c1','qa-u1','QA课程','','ready');
INSERT INTO documents (id, course_id, kind, filename, sha256, pages, storage_key, parse_status) VALUES ('qa-d1','qa-c1','pptx','a.pptx','sha',10,'k','pending');
INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms) VALUES ('qa-n1','qa-c1','ch1','节点','concept',3,20,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb);
SELECT '删除前' AS phase,
       (SELECT count(*) FROM courses   WHERE id='qa-c1') AS courses,
       (SELECT count(*) FROM documents WHERE id='qa-d1') AS documents,
       (SELECT count(*) FROM nodes     WHERE id='qa-n1') AS nodes;
DELETE FROM courses WHERE id = 'qa-c1';
SELECT '删除后' AS phase,
       (SELECT count(*) FROM courses   WHERE id='qa-c1') AS courses,
       (SELECT count(*) FROM documents WHERE id='qa-d1') AS documents,
       (SELECT count(*) FROM nodes     WHERE id='qa-n1') AS nodes;
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1

# AC2 补充：12 张子表全量级联（SQL 见 §六 AC2 第二段，原文可复制）

# ===== AC3：分区（严格按 acceptance 的 check 命令）=====
docker compose exec -T postgres psql -U examgraph -d examgraph -c "SELECT relname, relkind FROM pg_class WHERE relname LIKE 'learning_events%'"

# AC3 补充：行按 at 路由到对应月份分区（SQL 见 §六 AC3 第二段）

# ===== AC4：重复 hash =====
$sql = @'
INSERT INTO users (id, email) VALUES ('qa-u3', 'qa3@example.com');
INSERT INTO courses (id, user_id, name, license, status) VALUES ('qa-c3','qa-u3','QA课程3','','ready');
INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms) VALUES ('qa-n4','qa-c3','ch1','节点','concept',3,20,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb);
INSERT INTO audio_assets (hash, node_id, voice_profile_id, storage_key, duration_ms, segments) VALUES ('qa-dup-hash','qa-n4','vp1','audio/qa-dup-hash.mp3',1000,'[]'::jsonb);
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
docker compose exec -T postgres psql -U examgraph -d examgraph -c "INSERT INTO audio_assets (hash, node_id, voice_profile_id, storage_key, duration_ms, segments) VALUES ('qa-dup-hash','qa-n4','vp1','audio/qa-dup-hash.mp3',1000,'[]'::jsonb)"

# ===== 附加检查 =====
pnpm verify        # = lint + typecheck + test + check:boundaries + check:strict
pnpm build         # packages/db 首次产出 dist/
```

**复现稳定性**：每次必现。AC1–AC4 全部为确定性 DDL/DML 行为，不含随机与时间依赖（`learning_events` 分区边界写死 `+08` 偏移，与容器时区无关）。AC1 的「全新库」前置由 `pnpm db:reset` 保证；AC2/AC3/AC4 使用 `qa-*` 前缀的独立 id，重复执行前需先 `pnpm db:reset`（或删除对应 `qa-*` 行），否则会因主键已存在而报错——这是数据残留，不是缺陷。

**最小复现数据**：无外部夹具，全部为报告内联的 SQL 字面量。

## 五、解决方案

**无 FAIL 项，本轮无需修复。**

以下为「非阻断」的风险缓解建议（不影响本轮判定，供父 Agent 决定是否排期）：

**建议 A（推荐 · 运维债）：为 `learning_events` 增加分区滚动创建**
- 现状：迁移 SQL 里硬编码 2026-01 ~ 2027-12 共 24 个月分区 + `DEFAULT` 分区。超出范围的事件会静默落进 `learning_events_default`，此时该表实际不再是「按月分区」，且 default 分区会阻止后续 `ATTACH PARTITION`（若 default 内已有冲突行）。
- 改动位置：新增运维脚本（建议 `scripts/db-partitions.ts`）+ 在 `scripts/db-migrate.ts` 末尾调用，或作为独立 `pnpm db:partitions`。
- 关键动作：提前 N 个月创建未来分区；`DEFAULT` 分区有数据时，`ATTACH` 前需先 `DELETE`/迁移冲突行。
- 回归风险：低；需复跑 AC3。
- 备注：规格 §3.8 只写「分区表，按月」，未要求滚动创建，故不判 FAIL。

**建议 B：迁移 SQL 的手工段落缺乏再生成保障**
- 现状：`packages/db/drizzle/0000_numerous_madame_web.sql` 末尾 216–245 行的分区 DDL 是**手工补写**的（文件内注释已声明）。`pnpm db:generate`（drizzle-kit）不建模分区，无法复现这段；若有人删除 `packages/db/drizzle/` 后重新 generate，分区 DDL 会丢失。
- 缓解：现有 `packages/db/src/__tests__/migration.test.ts` 的 AC3 用例断言 `relkind === 'p'` 且存在 `learning_events_2026_12`，分区丢失会红——已有守卫，无需额外改动。建议在 `docs/handoff.md` 记一笔「0000 迁移含手工 DDL，勿删目录重生成」。
- 回归风险：无（仅文档）。

**建议 C：`pnpm check:strict` 的反向验证未接入 `verify`**
- 现状：`scripts/check-strict.ts` 支持 `--negative`（往 `packages/engine/src` 植入隐式 any 等探针，断言 tsc 必须报错），但根 `package.json` 的 `verify` 只跑正向。AGENTS.md §4 把它描述为「严格模式正/反向验证」。
- 归属：**INFRA-01 遗留，非 DB-01 引入**（`git diff package.json` 未改动该行）。
- 建议：`verify` 改为 `... && pnpm check:strict && pnpm check:strict --negative`（注意该命令会临时写入并删除 `packages/engine/src/__strict_probe__.ts`）。
- 本轮未执行 `--negative`：验收方不得写入源码树。

## 六、证据附录

### AC1

**执行命令 1**

```powershell
cd H:\ExamGraph; pnpm db:reset
```

**真实输出**

```text
$ tsx scripts/db-reset.ts
== 重置数据库 examgraph ==
  已 DROP + CREATE examgraph
  init.sql: CREATE EXTENSION IF NOT EXISTS pgcrypto
  init.sql: ALTER DATABASE "examgraph" SET timezone TO 'Asia/Shanghai'
重置完成
```

**执行命令 2**

```powershell
cd H:\ExamGraph; pnpm db:migrate
```

**真实输出**

```text
$ tsx scripts/db-migrate.ts
== 迁移（目标 localhost:5432/examgraph）==
迁移目录：H:\ExamGraph\packages\db\drizzle
已应用迁移数：1
迁移完成
```

**执行命令 3**

```powershell
cd H:\ExamGraph; pnpm db:check
```

**真实输出**

```text
$ tsx scripts/db-check.ts
== 数据库结构检查（目标 localhost:5432/examgraph）==

--- 1. 表清单（AC1）---
  实际表：audio_assets, courses, diagram_judgments, diagrams, doc_pages, documents, edges, job_events, jobs, learning_events, lectures, nodes, plans, quiz_items, user_node_state, users
  PASS  表数量与 §3.8 一致  16 / 16
  PASS  无缺失表
  PASS  无多余表

--- 2. learning_events 分区（AC3）---
  PASS  learning_events 是分区父表  relkind=p
  PASS  至少有一个分区  分区数 25
  PASS  存在按月命名的分区  按月分区 24 个

--- 3. 外键级联（AC2）---
  PASS  所有外键都是 ON DELETE CASCADE  外键 72 个，非级联 0 个

--- 4. audio_assets.hash 唯一约束（AC4）---
  PASS  hash 上存在主键或唯一约束  audio_assets_hash_pk: PRIMARY KEY (hash)

--- 5. 迁移记账 ---
  PASS  已应用迁移  1 个

全部通过
```

（exit code = 0）

**执行命令 4（幂等性复核）**

```powershell
cd H:\ExamGraph; pnpm db:migrate
```

**真实输出**

```text
$ tsx scripts/db-migrate.ts
== 迁移（目标 localhost:5432/examgraph）==
迁移目录：H:\ExamGraph\packages\db\drizzle
已应用迁移数：1
迁移完成
```

**执行命令 5（独立于仓库脚本，直接查实际列集合）**

```powershell
$sql = @'
SELECT table_name, string_agg(column_name, ', ' ORDER BY ordinal_position) AS cols
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('users','courses','documents','doc_pages','nodes','edges','lectures','diagrams','audio_assets','quiz_items','plans','user_node_state','learning_events','jobs','job_events','diagram_judgments')
GROUP BY table_name
ORDER BY table_name;
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
```

**真实输出**

```text
    table_name     |                                           cols                                            
-------------------+-------------------------------------------------------------------------------------------
 audio_assets      | hash, node_id, voice_profile_id, storage_key, duration_ms, segments
 courses           | id, user_id, name, license, status, created_at
 diagram_judgments | course_id, node_id, confusion, factors, required
 diagrams          | node_id, seq, content_hash, spec, svg_key, status
 doc_pages         | doc_id, page, layout
 documents         | id, course_id, kind, filename, sha256, pages, storage_key, parse_status
 edges             | id, course_id, source, target, type, confidence, why, evidence, origin
 job_events        | job_id, seq, type, payload
 jobs              | id, kind, course_id, status, progress, checkpoint, error
 learning_events   | id, user_id, node_id, mode, action, seconds, at
 lectures          | node_id, content_hash, payload, source_coverage, status, updated_at
 nodes             | id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms
 plans             | id, course_id, user_id, params, payload, engine_version, created_at
 quiz_items        | id, course_id, node_id, qtype, stem, options, answer_key, trust_tier
 user_node_state   | user_id, node_id, p, source, updated_at
 users             | id, email, created_at, deleted_at
(16 rows)
```

**判定**：PASS（16/16 表，列集合与 §3.8 一致，迁移一次完成且幂等）

---

### AC2

**执行命令 1（acceptance 的 check：course + document + node 三表）**

```powershell
$sql = @'
INSERT INTO users (id, email) VALUES ('qa-u1', 'qa1@example.com');
INSERT INTO courses (id, user_id, name, license, status) VALUES ('qa-c1','qa-u1','QA课程','','ready');
INSERT INTO documents (id, course_id, kind, filename, sha256, pages, storage_key, parse_status) VALUES ('qa-d1','qa-c1','pptx','a.pptx','sha',10,'k','pending');
INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms) VALUES ('qa-n1','qa-c1','ch1','节点','concept',3,20,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb);
SELECT '删除前' AS phase,
       (SELECT count(*) FROM courses   WHERE id='qa-c1') AS courses,
       (SELECT count(*) FROM documents WHERE id='qa-d1') AS documents,
       (SELECT count(*) FROM nodes     WHERE id='qa-n1') AS nodes;
DELETE FROM courses WHERE id = 'qa-c1';
SELECT '删除后' AS phase,
       (SELECT count(*) FROM courses   WHERE id='qa-c1') AS courses,
       (SELECT count(*) FROM documents WHERE id='qa-d1') AS documents,
       (SELECT count(*) FROM nodes     WHERE id='qa-n1') AS nodes;
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
```

**真实输出**

```text
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
 phase  | courses | documents | nodes 
--------+---------+-----------+-------
 删除前 |       1 |         1 |     1
(1 row)

DELETE 1
 phase  | courses | documents | nodes 
--------+---------+-----------+-------
 删除后 |       0 |         0 |     0
(1 row)
```

**执行命令 2（tasks 第 3 条：course 级联清理所有子表，12 张子表全量）**

```powershell
$sql = @'
INSERT INTO users (id, email) VALUES ('qa-u2', 'qa2@example.com');
INSERT INTO courses (id, user_id, name, license, status) VALUES ('qa-c2','qa-u2','QA课程2','','ready');
INSERT INTO documents (id, course_id, kind, filename, sha256, pages, storage_key, parse_status) VALUES ('qa-d2','qa-c2','pptx','a.pptx','sha',10,'k','pending');
INSERT INTO doc_pages (doc_id, page, layout) VALUES ('qa-d2', 1, '{}'::jsonb);
INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms) VALUES ('qa-n2','qa-c2','ch1','节点','concept',3,20,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb),('qa-n3','qa-c2','ch1','节点3','concept',2,15,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb);
INSERT INTO edges (id, course_id, source, target, type, confidence, why, evidence, origin) VALUES ('qa-e1','qa-c2','qa-n2','qa-n3','hard',0.9,'前置','[]'::jsonb,'llm');
INSERT INTO lectures (node_id, content_hash, payload, source_coverage, status) VALUES ('qa-n2','lh','{}'::jsonb,0.5,'draft');
INSERT INTO diagrams (node_id, seq, content_hash, spec, svg_key, status) VALUES ('qa-n2',0,'dh','{}'::jsonb,'k','verified');
INSERT INTO audio_assets (hash, node_id, voice_profile_id, storage_key, duration_ms, segments) VALUES ('qa-ah','qa-n2','vp1','k',1000,'[]'::jsonb);
INSERT INTO quiz_items (id, course_id, node_id, qtype, stem, options, answer_key, trust_tier) VALUES ('qa-q1','qa-c2','qa-n2','true_false','判断',NULL,'true','human_verified');
INSERT INTO plans (id, course_id, user_id, params, payload, engine_version) VALUES ('qa-p1','qa-c2','qa-u2','{}'::jsonb,'{}'::jsonb,'0.1.0');
INSERT INTO user_node_state (user_id, node_id, p, source) VALUES ('qa-u2','qa-n2',0.5,'default');
INSERT INTO learning_events (user_id, node_id, mode, action, seconds, at) VALUES ('qa-u2','qa-n2','read','view',10,'2026-12-15T10:00:00+08:00');
INSERT INTO jobs (id, kind, course_id, status, progress) VALUES ('qa-j1','parse','qa-c2','active',0);
INSERT INTO job_events (job_id, seq, type, payload) VALUES ('qa-j1',1,'started','{}'::jsonb);
INSERT INTO diagram_judgments (course_id, node_id, confusion, factors, required) VALUES ('qa-c2','qa-n2',0.7,'{}'::jsonb,true);
SELECT '删除前' AS phase,
 (SELECT count(*) FROM doc_pages WHERE doc_id='qa-d2') AS doc_pages,
 (SELECT count(*) FROM edges WHERE course_id='qa-c2') AS edges,
 (SELECT count(*) FROM lectures WHERE node_id='qa-n2') AS lectures,
 (SELECT count(*) FROM diagrams WHERE node_id='qa-n2') AS diagrams,
 (SELECT count(*) FROM audio_assets WHERE hash='qa-ah') AS audio,
 (SELECT count(*) FROM quiz_items WHERE course_id='qa-c2') AS quiz,
 (SELECT count(*) FROM plans WHERE id='qa-p1') AS plans,
 (SELECT count(*) FROM user_node_state WHERE node_id='qa-n2') AS uns,
 (SELECT count(*) FROM learning_events WHERE node_id='qa-n2') AS events,
 (SELECT count(*) FROM jobs WHERE id='qa-j1') AS jobs,
 (SELECT count(*) FROM job_events WHERE job_id='qa-j1') AS job_events,
 (SELECT count(*) FROM diagram_judgments WHERE course_id='qa-c2') AS judgments;
DELETE FROM courses WHERE id='qa-c2';
SELECT '删除后' AS phase,
 (SELECT count(*) FROM doc_pages WHERE doc_id='qa-d2') AS doc_pages,
 (SELECT count(*) FROM edges WHERE course_id='qa-c2') AS edges,
 (SELECT count(*) FROM lectures WHERE node_id='qa-n2') AS lectures,
 (SELECT count(*) FROM diagrams WHERE node_id='qa-n2') AS diagrams,
 (SELECT count(*) FROM audio_assets WHERE hash='qa-ah') AS audio,
 (SELECT count(*) FROM quiz_items WHERE course_id='qa-c2') AS quiz,
 (SELECT count(*) FROM plans WHERE id='qa-p1') AS plans,
 (SELECT count(*) FROM user_node_state WHERE node_id='qa-n2') AS uns,
 (SELECT count(*) FROM learning_events WHERE node_id='qa-n2') AS events,
 (SELECT count(*) FROM jobs WHERE id='qa-j1') AS jobs,
 (SELECT count(*) FROM job_events WHERE job_id='qa-j1') AS job_events,
 (SELECT count(*) FROM diagram_judgments WHERE course_id='qa-c2') AS judgments;
SELECT '父用户应保留' AS note, count(*) AS users FROM users WHERE id='qa-u2';
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
```

**真实输出**

```text
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 2
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
 phase  | doc_pages | edges | lectures | diagrams | audio | quiz | plans | uns | events | jobs | job_events | judgments 
--------+-----------+-------+----------+----------+-------+------+-------+-----+--------+------+------------+-----------
 删除前 |         1 |     1 |        1 |        1 |     1 |    1 |     1 |   1 |      1 |    1 |          1 |         1
(1 row)

DELETE 1
 phase  | doc_pages | edges | lectures | diagrams | audio | quiz | plans | uns | events | jobs | job_events | judgments 
--------+-----------+-------+----------+----------+-------+------+-------+-----+--------+------+------------+-----------
 删除后 |         0 |     0 |        0 |        0 |     0 |    0 |     0 |   0 |      0 |    0 |          0 |         0
(1 row)

     note     | users 
--------------+-------
 父用户应保留 |     1
(1 row)
```

**判定**：PASS（三表归零；12 张子表全量归零；父 user 未被误删）

---

### AC3

**执行命令 1（严格按 acceptance 的 `check` 原文）**

```powershell
docker compose exec -T postgres psql -U examgraph -d examgraph -c "SELECT relname, relkind FROM pg_class WHERE relname LIKE 'learning_events%'"
```

**真实输出**

```text
               relname               | relkind 
-------------------------------------+---------
 learning_events                     | p
 learning_events_2026_01             | r
 learning_events_2026_01_node_id_idx | i
 learning_events_2026_01_pkey        | i
 learning_events_2026_01_user_id_idx | i
 learning_events_2026_02             | r
 learning_events_2026_02_node_id_idx | i
 learning_events_2026_02_pkey        | i
 learning_events_2026_02_user_id_idx | i
 learning_events_2026_03             | r
 learning_events_2026_03_node_id_idx | i
 learning_events_2026_03_pkey        | i
 learning_events_2026_03_user_id_idx | i
 learning_events_2026_04             | r
 learning_events_2026_04_node_id_idx | i
 learning_events_2026_04_pkey        | i
 learning_events_2026_04_user_id_idx | i
 learning_events_2026_05             | r
 learning_events_2026_05_node_id_idx | i
 learning_events_2026_05_pkey        | i
 learning_events_2026_05_user_id_idx | i
 learning_events_2026_06             | r
 learning_events_2026_06_node_id_idx | i
 learning_events_2026_06_pkey        | i
 learning_events_2026_06_user_id_idx | i
 learning_events_2026_07             | r
 learning_events_2026_07_node_id_idx | i
 learning_events_2026_07_pkey        | i
 learning_events_2026_07_user_id_idx | i
 learning_events_2026_08             | r
 learning_events_2026_08_node_id_idx | i
 learning_events_2026_08_pkey        | i
 learning_events_2026_08_user_id_idx | i
 learning_events_2026_09             | r
 learning_events_2026_09_node_id_idx | i
 learning_events_2026_09_pkey        | i
 learning_events_2026_09_user_id_idx | i
 learning_events_2026_10             | r
 learning_events_2026_10_node_id_idx | i
 learning_events_2026_10_pkey        | i
 learning_events_2026_10_user_id_idx | i
 learning_events_2026_11             | r
 learning_events_2026_11_node_id_idx | i
 learning_events_2026_11_pkey        | i
 learning_events_2026_11_user_id_idx | i
 learning_events_2026_12             | r
 learning_events_2026_12_node_id_idx | i
 learning_events_2026_12_pkey        | i
 learning_events_2026_12_user_id_idx | i
 learning_events_2027_01             | r
 learning_events_2027_01_node_id_idx | i
 learning_events_2027_01_pkey        | i
 learning_events_2027_01_user_id_idx | i
 learning_events_2027_02             | r
 learning_events_2027_02_node_id_idx | i
 learning_events_2027_02_pkey        | i
 learning_events_2027_02_user_id_idx | i
 learning_events_2027_03             | r
 learning_events_2027_03_node_id_idx | i
 learning_events_2027_03_pkey        | i
 learning_events_2027_03_user_id_idx | i
 learning_events_2027_04             | r
 learning_events_2027_04_node_id_idx | i
 learning_events_2027_04_pkey        | i
 learning_events_2027_04_user_id_idx | i
 learning_events_2027_05             | r
 learning_events_2027_05_node_id_idx | i
 learning_events_2027_05_pkey        | i
 learning_events_2027_05_user_id_idx | i
 learning_events_2027_06             | r
 learning_events_2027_06_node_id_idx | i
 learning_events_2027_06_pkey        | i
 learning_events_2027_06_user_id_idx | i
 learning_events_2027_07             | r
 learning_events_2027_07_node_id_idx | i
 learning_events_2027_07_pkey        | i
 learning_events_2027_07_user_id_idx | i
 learning_events_2027_08             | r
 learning_events_2027_08_node_id_idx | i
 learning_events_2027_08_pkey        | i
 learning_events_2027_08_user_id_idx | i
 learning_events_2027_09             | r
 learning_events_2027_09_node_id_idx | i
 learning_events_2027_09_pkey        | i
 learning_events_2027_09_user_id_idx | i
 learning_events_2027_10             | r
 learning_events_2027_10_node_id_idx | i
 learning_events_2027_10_pkey        | i
 learning_events_2027_10_user_id_idx | i
 learning_events_2027_11             | r
 learning_events_2027_11_node_id_idx | i
 learning_events_2027_11_pkey        | i
 learning_events_2027_11_user_id_idx | i
 learning_events_2027_12             | r
 learning_events_2027_12_node_id_idx | i
 learning_events_2027_12_pkey        | i
 learning_events_2027_12_user_id_idx | i
 learning_events_default             | r
 learning_events_default_node_id_idx | i
 learning_events_default_pkey        | i
 learning_events_default_user_id_idx | i
 learning_events_id_at_pk            | I
 learning_events_id_seq              | S
 learning_events_node_id_idx         | I
 learning_events_user_id_idx         | I
(105 rows)
```

**执行命令 2（行按 `at` 路由到对应月份分区）**

```powershell
$sql = @'
INSERT INTO users (id, email) VALUES ('qa-u4', 'qa4@example.com');
INSERT INTO courses (id, user_id, name, license, status) VALUES ('qa-c4','qa-u4','QA课程4','','ready');
INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms) VALUES ('qa-n5','qa-c4','ch1','节点','concept',3,20,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb);
INSERT INTO learning_events (user_id, node_id, mode, action, seconds, at) VALUES
  ('qa-u4','qa-n5','read','view',1,'2026-12-15T10:00:00+08:00'),
  ('qa-u4','qa-n5','read','view',2,'2027-03-01T00:00:00+08:00'),
  ('qa-u4','qa-n5','read','view',3,'2029-06-01T00:00:00+08:00');
SELECT at, tableoid::regclass::text AS landed_partition
FROM learning_events WHERE node_id='qa-n5' ORDER BY at;
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
```

**真实输出**

```text
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 3
           at           |    landed_partition     
------------------------+-------------------------
 2026-12-15 10:00:00+08 | learning_events_2026_12
 2027-03-01 00:00:00+08 | learning_events_2027_03
 2029-06-01 00:00:00+08 | learning_events_default
(3 rows)
```

**判定**：PASS（父表 relkind=`p`，24 个按月分区 + 1 default，行路由正确）

---

### AC4

**执行命令**

```powershell
$sql = @'
INSERT INTO users (id, email) VALUES ('qa-u3', 'qa3@example.com');
INSERT INTO courses (id, user_id, name, license, status) VALUES ('qa-c3','qa-u3','QA课程3','','ready');
INSERT INTO nodes (id, course_id, chapter_id, title, node_type, difficulty, minutes, weight, evidence, terms) VALUES ('qa-n4','qa-c3','ch1','节点','concept',3,20,'{}'::jsonb,'[]'::jsonb,'[]'::jsonb);
INSERT INTO audio_assets (hash, node_id, voice_profile_id, storage_key, duration_ms, segments) VALUES ('qa-dup-hash','qa-n4','vp1','audio/qa-dup-hash.mp3',1000,'[]'::jsonb);
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
docker compose exec -T postgres psql -U examgraph -d examgraph -c "INSERT INTO audio_assets (hash, node_id, voice_profile_id, storage_key, duration_ms, segments) VALUES ('qa-dup-hash','qa-n4','vp1','audio/qa-dup-hash.mp3',1000,'[]'::jsonb)"
```

**真实输出**

```text
INSERT 0 1
INSERT 0 1
INSERT 0 1
INSERT 0 1
===FIRST_EXIT=0===
ERROR:  duplicate key value violates unique constraint "audio_assets_hash_pk"
DETAIL:  Key (hash)=(qa-dup-hash) already exists.
===SECOND_EXIT=1===
```

**判定**：PASS（第二次插入抛唯一约束错误 `audio_assets_hash_pk`，退出码 1）

---

### 补充证据 · 外键计数口径（`db:check` 报「外键 72 个」的来源核实）

**执行命令**

```powershell
$sql = @'
SELECT c.relispartition AS is_partition, count(*) AS fk_count
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
WHERE con.contype='f' AND con.connamespace='public'::regnamespace
GROUP BY c.relispartition ORDER BY c.relispartition;
SELECT count(*) AS base_table_fks
FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
WHERE con.contype='f' AND con.connamespace='public'::regnamespace AND c.relispartition = false;
'@
$sql | docker compose exec -T postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
```

**真实输出**

```text
 is_partition | fk_count 
--------------+----------
 f            |       22
 t            |       50
(2 rows)

 base_table_fks 
----------------
             22
(2 rows)
```

**说明**：22 个基表外键（与迁移 SQL 的 22 条 `ALTER TABLE ... FOREIGN KEY` 及 `schema-contract.test.ts` 的 `EXPECTED_FOREIGN_KEYS` 22 项一致）+ 50 个分区继承外键（25 个分区 × 2）= 72。`db:check` 的「非级联 0 个」结论成立，无异常。

## 七、附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm lint` | 通过 | `eslint .` 无输出，exit 0 |
| `pnpm typecheck` | 通过 | 9 个 workspace 全部 `Done`，含新增 `packages/db typecheck: Done`，exit 0 |
| `pnpm test` 全量 | 通过 | 178 条：schema 72 / db 43 / docparse 34 / api 4 / 根 scripts 20 / engine 1 / media 1 / web 1 / agent 1 / eval 1，全部 `Test Files ... passed`，exit 0 |
| `pnpm check:boundaries` | 通过 | `合计：20 个文件，0 处违规（允许范围：0）` |
| `pnpm check:strict` | 通过（仅正向） | `PASS  根 tsconfig 无错误`；`--negative` 未接入 `verify`，见 §五建议 C |
| `pnpm verify` 一键 | 通过 | 串联 lint→typecheck→test→boundaries→strict，`===VERIFY_EXIT=0===` |
| `pnpm build` | 通过 | 9 个 workspace 全部 build 成功，`packages/db` 产出 `dist/index.js` + `dist/index.d.ts`（78.50 KB），exit 0 |
| 未越界修改契约 | 通过 | `git diff --stat` 仅 5 个文件：`apps/api/package.json`(+1 依赖)、`package.json`(+4 脚本 +4 devDeps)、`pnpm-lock.yaml`、`tsconfig.base.json`(+1 path)、`vitest.shared.ts`(+1 alias)。**`packages/schema` 零改动**，无 API 路径改动，无既有包导出改动 |
| 无密钥入库 | 通过（含提示） | 全仓 `*.ts` 扫描 `password/secret/api_key/token` 赋值模式 → `No matches found`。命中连接串的仅 3 处本地开发默认值（`scripts/lib/db.ts:12`、`packages/db/drizzle.config.ts:20`、`packages/db/src/__tests__/migration.test.ts:27`），值与已入库的 `.env.example` 完全一致且该文件自述「不是真实凭据」；与 INFRA-02 既有的 `scripts/verify-s3.ts:30-31` 写法一致。`.env.local` 不存在且被 `.gitignore:11` 忽略 |
| ADR-3 包边界 | 通过 | `packages/db/src` 内仅 `__tests__/migration.test.ts:13` 使用 `node:url`；ADR-3（AGENTS.md §5.2）限制范围为 `packages/{schema,engine,docparse}`，`packages/db` 不在其中（它是 Node 侧包，依赖 `drizzle-orm/node-postgres` 与 `pg`），不构成违规 |
| 验收方未改动仓库 | 通过 | 全部命令执行完毕后 `git status --porcelain` 与基线逐字一致；`packages/schema/schemas/` 仍为 31 个 JSON（`Evidence.json` 存在——`export-json-schema.test.ts` 的反向用例会临时删除后还原，已核实还原成功）；`dist/` 为 gitignored 构建产物 |

**产物核对**（`feature_list.json` 的 `artifacts`）：

| 声明产物 | 实际 |
|---|---|
| `packages/db/src/schema.ts` | 存在，384 行，导出 16 张 `pgTable` + 12 个 `pgEnum` |
| `packages/db/drizzle/*.sql` | 存在，`0000_numerous_madame_web.sql`（245 行，含手工补写的分区 DDL）+ `meta/0000_snapshot.json` + `meta/_journal.json` |
| `apps/api/src/db.ts` | 存在，`createDb()` 仅在显式调用时建连接（无 import 副作用），缺失 `DATABASE_URL` 时抛错 |

## 八、规格疑问

1. **`learning_events` 的主键与 §3.8 字面不符（技术必然，非实现选择）**
   - §3.8 写「主键 `id` (bigserial)」，实现为 `PRIMARY KEY (id, at)`。
   - 原因：Postgres 要求分区表上的 PRIMARY KEY / UNIQUE 约束必须包含全部分区键列，`at` 不进主键则 `CREATE TABLE ... PARTITION BY RANGE (at)` 直接失败。`schema.ts:310-312` 与 `schema-contract.test.ts:201-205` 均已注明。
   - 副作用：`id` 的唯一性由 bigserial 序列保证但**未被约束强制**（不同 `at` 的两行可携带相同 `id`，概率极低）。若后续有「按 id 单点查事件」的需求，需注意。
   - 需裁决方：父 Agent / 项目负责人（确认接受该偏差，或在规格中补注）。

2. **分区覆盖范围写死 2026-01 ~ 2027-12，且存在 DEFAULT 分区**
   - §3.8 只写「分区表，按月」，未定义覆盖范围与超界行为。实现选择：24 个月分区 + `DEFAULT` 兜底（避免写入直接失败）。
   - 风险：DEFAULT 分区一旦有数据，未来 `ATTACH PARTITION` 同范围分区会被 Postgres 拒绝；且 2028 年起的事件实际不再「按月分区」。
   - 建议：见 §五建议 A。需裁决方：父 Agent（是否在 DB-01 内解决，还是留给运维 feature）。

3. **`Plan.sprint` 的类型仍未裁决（AGENTS.md §10 遗留），而 `plans.payload` 已按字面落库**
   - `plans.payload` 的 `$type<Plan>()` 直接引用 `packages/schema` 的 `Plan`；若 `sprint` 从 `string[]` 改判为 `PlanTask[]`，`plans.payload` 的 JSONB 内容语义会变（列类型 `jsonb` 本身无需迁移，但已写入的行需回填）。
   - 当前无数据落库，暂无实际影响；但应在 DB-01 之后、任何写入 `plans` 的 feature 之前裁决。
   - 需裁决方：项目负责人。

4. **`diagrams` 主键为 `(node_id, seq)` 而非 §3.8 表头写的 `node_id`**
   - 依据是 §3.8 该行备注「同节点多图时加 seq」。实现取「主键带上 seq，单图 seq = 0」，并在 `schema-contract.test.ts:44-45` 钉死。
   - 若规格本意是「仅在多图时才引入 seq、单图时主键仍为 node_id」，则当前实现会让单图场景也必须显式给 seq（有 `default(0)`，影响很小）。
   - 需裁决方：父 Agent（倾向：接受现状）。

5. **`pnpm check:strict` 的反向验证未接入 `verify`（INFRA-01 遗留）**
   - AGENTS.md §4 描述为「严格模式正/反向验证」，实际 `verify` 只跑正向。`git diff package.json` 显示 DB-01 未触碰该行，属既有偏差。
   - 本轮未执行 `--negative`（会向 `packages/engine/src` 写入临时探针文件，验收方不得写源码树）。
   - 需裁决方：父 Agent（是否补进 `verify`）。

## 九、结论摘要

DB-01 round 1 **PASS**（AC1–AC4 全部通过，附加检查全过）：全新库一次迁移出 §3.8 的 16 张表且列集合逐表一致；删 course 后 12 张子表全量归零而父 user 保留；`learning_events` 为分区父表（24 个月分区 + default，行按 `at` 正确路由）；重复 hash 抛 `audio_assets_hash_pk` 唯一约束错误。`pnpm verify` 与 `pnpm build` 均 exit 0，全量 178 条单测通过，未触碰 `packages/schema` 契约。

**可以进入下一阶段**。遗留 5 条规格疑问（§八），其中两条需父 Agent 裁决：`learning_events` 主键含 `at` 的偏差是否接受、分区滚动创建是否在 DB-01 内解决（当前写死到 2027-12）。`Plan.sprint` 类型（AGENTS.md §10）应在任何写入 `plans` 的 feature 之前定案。父 Agent 需补建 `qa_reports/INDEX.md`（当前不存在）。
