# 验收报告 · DB-P2

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | DB-P2 |
| feature_title | 幂等修复迁移 `0005_deletion_audio_keys_repair.sql`（清单外前置修复，来源：Codex 裁决 #4 §1） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-30 / QA-02 前置修复阶段** |
| 报告生成时间 | 2026-12-30 14:24 |
| 代码基线 | `HEAD=6cec5fcae8f12daf07ae92f8b8889f9f7693d203` + 未提交 3 个目标文件（SHA-256 已核对一致：`0005_deletion_audio_keys_repair.sql`=`b1ca66d5f58c6ad0f9cfb9934036e94908729f73a2a8cb6d15d27ab141ba0b20`、`_journal.json`=`a697129f2126d1c79e78b05bc377ab195ab87a74b19567e75f99335133ab2caa`、`deletion-audio-keys-repair.test.ts`=`366c4af8d62cc6998c1ee8820ded16df89f38158fea969f7075ce67c7ed7fcd7`） |
| 验收方 | `QA-DBP2-R1`（独立验收子 Agent） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `0005_deletion_audio_keys_repair.sql` 幂等补齐两表 `candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb`，`0003_media03_api04.sql` 零改动，`_journal.json` idx=5 连续且 `when` 单调递增（见 §六 AC1） |
| AC2 | PASS | `DATABASE_URL=...15432` 下 `@examgraph/db` 全量 4 文件 49 用例全过（含 `deletion-audio-keys-repair.test.ts` 2/2）；另在真实 Postgres 事务回滚探针中验证两表均可直接写入 `candidate_audio_keys`（见 §六 AC2） |
| AC3 | PASS | `DATABASE_URL=...15432` 下 `pnpm db:migrate` 连续两次退出码均为 0、迁移数保持 6 条；`psql` 核查两表列定义精确匹配 `jsonb NOT NULL DEFAULT '[]'::jsonb` 且存量行无 NULL、RLS 与授权未受破坏（见 §六 AC3） |
| AC4 | PASS | `EXAMGRAPH_PG_TEST=1` + `EXAMGRAPH_TEST_DATABASE_URL=...15432` 下（未设 `DATABASE_URL`）`apps/api` `src/api04.integration.test.ts` 1 文件 7 用例全过（见 §六 AC4） |

## 三、通过 / 失败原因

全部 AC 达成，附加检查全过。

**非阻断观察（供父 Agent 知悉，不构成 FAIL）：**
1. **单测注释与断言细度**：`packages/db/src/__tests__/deletion-audio-keys-repair.test.ts` 第 7 行注释称“验证 `api.course_deletions` 与 `api.user_deletions` 可直接写入 `candidate_audio_keys`”，但第 150–154 行实际仅对 `api.course_deletions` 执行了带 `candidate_audio_keys` 的 `INSERT`（对 `api.user_deletions` 仅做了元数据核查与存量行默认 `[]` 的 `SELECT`）。本轮验收已通过真实 Postgres 事务回滚探针额外验证了 `api.user_deletions` 直接 `INSERT` 成功（见 §六 AC2）。另该测试使用 `toContain('[]')` 校验默认值，略宽于精确 `'[]'::jsonb`，且首条用例（`LEGACY_DB`）未断言 `drizzle.__drizzle_migrations` 计数（次条 `FRESH_DB` 断言为 `6`）。
2. **开发库基线状态**：本轮执行 `pnpm db:migrate` 前，开发库 `examgraph` 已存在迁移记录 id=6（hash=`b1ca66d5f58c6ad0f9cfb9934036e94908729f73a2a8cb6d15d27ab141ba0b20`，`created_at=1798625000000`），因此 AC3 两次 `pnpm db:migrate` 验证的是幂等重跑路径；从缺列旧 `0003` 升级补列路径由 AC2 的 `LEGACY_DB` 集成测试覆盖。同时，迁移表 id=4 hash 为 `40dbb9a665a94b3e8ea0d108aa344d298496a49cae3ed82a09074b8d6ac45e2a`，与当前 `0003_media03_api04.sql` SHA-256 `e23d526cd315edf3d95e838efefb809ca6015483028e57a18676042a71d29405` 不同，实证该持久化库存在历史 `0003` 漂移。
3. **环境端口差异**：未显式传入 `DATABASE_URL` 时，`pnpm db:migrate` 默认连接 `localhost:5432/examgraph` 并报 `ECONNREFUSED`（见 §六 AC3）；本机 Postgres 容器映射端口为 `15432`，显式指定后正常通过。
4. **范围边界声明**：本判定仅针对 `DB-P2` 前置修复，不代表 `QA-02`（含 `QA-02 AC4` 真实端到端删除流程）已完成或通过。

## 四、复现步骤

环境：Windows PowerShell 5.1 / Node 22 / pnpm 11 / Docker 容器 `examgraph-postgres`（宿主机端口 `15432`）。

```powershell
# 0. 进入仓库根并核对基线与目标文件哈希
cd H:\ExamGraph
git rev-parse HEAD
git status -sb
git diff packages/db/drizzle/0003_media03_api04.sql
Get-FileHash -Algorithm SHA256 packages/db/drizzle/0005_deletion_audio_keys_repair.sql, packages/db/drizzle/meta/_journal.json, packages/db/src/__tests__/deletion-audio-keys-repair.test.ts | ForEach-Object { "$($_.Hash.ToLower())  $($_.Path)" }

# 1. AC1：校验 _journal.json idx 连续与 when 单调递增，并核对 0003/0005 SHA-256
node -e "const fs=require('fs'),c=require('crypto');const j=JSON.parse(fs.readFileSync('packages/db/drizzle/meta/_journal.json','utf8'));let ok=true;for(let i=0;i<j.entries.length;i++){const e=j.entries[i];if(e.idx!==i)ok=false;if(i>0&&!(e.when>j.entries[i-1].when))ok=false;console.log(e.idx,e.when,e.tag);}console.log('monotonic_and_contiguous:',ok);const h=p=>c.createHash('sha256').update(fs.readFileSync(p)).digest('hex');console.log('0003_sha256:',h('packages/db/drizzle/0003_media03_api04.sql'));console.log('0005_sha256:',h('packages/db/drizzle/0005_deletion_audio_keys_repair.sql'));"

# 2. AC2：在真实 Postgres 上运行 @examgraph/db 全量测试，并用事务回滚探针验证两表直接写入
$env:DATABASE_URL="postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"
pnpm --filter @examgraph/db exec vitest run

$sql = @"
BEGIN;
INSERT INTO api.course_deletions(course_id, user_id, purge_after, status, candidate_audio_keys)
  VALUES ('__qa_probe_c__', '__qa_probe_u__', now() + interval '1 hour', 'pending', '[{"hash":"h1","storageKey":"audio/h1.mp3"}]'::jsonb);
INSERT INTO api.user_deletions(user_id, purge_after, status, candidate_audio_keys)
  VALUES ('__qa_probe_u__', now() + interval '1 hour', 'pending', '[{"hash":"h1","storageKey":"audio/h1.mp3"}]'::jsonb);
SELECT 'course_ok' AS probe, candidate_audio_keys FROM api.course_deletions WHERE course_id='__qa_probe_c__';
SELECT 'user_ok' AS probe, candidate_audio_keys FROM api.user_deletions WHERE user_id='__qa_probe_u__';
ROLLBACK;
SELECT 'course_rows' AS tbl, count(*)::int AS n FROM api.course_deletions
UNION ALL
SELECT 'user_rows' AS tbl, count(*)::int AS n FROM api.user_deletions;
"@
$sql | docker exec -i examgraph-postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1

# 3. AC3：开发库连续执行两次 db:migrate 并核查迁移表与列定义
$env:DATABASE_URL="postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"
pnpm db:migrate
pnpm db:migrate
docker exec examgraph-postgres psql -U examgraph -d examgraph -c "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id;" -c "SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'api' AND table_name IN ('course_deletions', 'user_deletions') AND column_name = 'candidate_audio_keys' ORDER BY table_name;" -c "SELECT count(*)::int AS total_course, count(candidate_audio_keys)::int AS nonnull_course FROM api.course_deletions;" -c "SELECT count(*)::int AS total_user, count(candidate_audio_keys)::int AS nonnull_user FROM api.user_deletions;"

# 4. AC4：新会话（不设置 DATABASE_URL）运行 apps/api API-04 集成测试
$env:EXAMGRAPH_PG_TEST="1"
$env:EXAMGRAPH_TEST_DATABASE_URL="postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"
pnpm --filter @examgraph/api exec vitest run src/api04.integration.test.ts

# 5. 附加检查
pnpm verify
```

**复现稳定性**：每次必现（本轮 AC1–AC4 与 `pnpm verify` 均一次通过；AC3 需显式提供 15432 端口 `DATABASE_URL`）。

**最小复现数据**：`packages/db/drizzle/0005_deletion_audio_keys_repair.sql`、`packages/db/drizzle/meta/_journal.json`、`packages/db/src/__tests__/deletion-audio-keys-repair.test.ts` 与运行中的 `examgraph-postgres` 容器。

## 五、解决方案

本轮无阻塞性缺陷，可按 Codex 裁决 #4 §1 将上述 3 个目标文件作为 `DB-P2` 独立前置 commit 提交，并随后继续推进 `QA-02` 的真实删除流程复验（AC4）。

**可选加固建议（非阻断，如后续触碰该测试文件可顺手收紧）：**
- 涉及文件：`packages/db/src/__tests__/deletion-audio-keys-repair.test.ts`
- 改动内容：在 `LEGACY_DB` 用例中补一条对 `api.user_deletions` 携带 `candidate_audio_keys` 的直接 `INSERT` 断言（与第 7 行注释严格对齐）；将 `expect(col.column_default).toContain('[]')` 收紧为精确匹配 `'[]'::jsonb`；在 `LEGACY_DB` 用例中补查 `drizzle.__drizzle_migrations` 计数为 `6`。
- 回归风险：低（仅增强测试断言强度，不改迁移 SQL 与运行行为）。
- 若改动测试文件，需复跑的 AC：AC2（并确认 `pnpm verify` 仍通过）。

## 六、证据附录

### AC1

**执行命令**

```powershell
git diff packages/db/drizzle/0003_media03_api04.sql
git diff packages/db/drizzle/meta/_journal.json
node -e "const fs=require('fs'),c=require('crypto');const j=JSON.parse(fs.readFileSync('packages/db/drizzle/meta/_journal.json','utf8'));let ok=true;for(let i=0;i<j.entries.length;i++){const e=j.entries[i];if(e.idx!==i)ok=false;if(i>0&&!(e.when>j.entries[i-1].when))ok=false;console.log(e.idx,e.when,e.tag);}console.log('monotonic_and_contiguous:',ok);const h=p=>c.createHash('sha256').update(fs.readFileSync(p)).digest('hex');console.log('0003_sha256:',h('packages/db/drizzle/0003_media03_api04.sql'));console.log('0005_sha256:',h('packages/db/drizzle/0005_deletion_audio_keys_repair.sql'));"
```

**真实输出**

`git diff packages/db/drizzle/0003_media03_api04.sql` 输出为空（无差异，exit code 0）。

`git diff packages/db/drizzle/meta/_journal.json` 输出：

```text
diff --git a/packages/db/drizzle/meta/_journal.json b/packages/db/drizzle/meta/_journal.json
index cbc5355..f669ad6 100644
--- a/packages/db/drizzle/meta/_journal.json
+++ b/packages/db/drizzle/meta/_journal.json
@@ -36,6 +36,13 @@
       "when": 1798620000000,
       "tag": "0004_course_scoped_keys",
       "breakpoints": true
+    },
+    {
+      "idx": 5,
+      "version": "7",
+      "when": 1798625000000,
+      "tag": "0005_deletion_audio_keys_repair",
+      "breakpoints": true
     }
   ]
 }
```

`node -e ...` 输出：

```text
0 1796708712326 0000_numerous_madame_web
1 1797321600000 0001_api01
2 1797408000000 0002_api03
3 1798099200000 0003_media03_api04
4 1798620000000 0004_course_scoped_keys
5 1798625000000 0005_deletion_audio_keys_repair
monotonic_and_contiguous: true
0003_sha256: e23d526cd315edf3d95e838efefb809ca6015483028e57a18676042a71d29405
0005_sha256: b1ca66d5f58c6ad0f9cfb9934036e94908729f73a2a8cb6d15d27ab141ba0b20
```

另已直接读取 `packages/db/drizzle/0005_deletion_audio_keys_repair.sql` 原文（共 10 行）：

```sql
-- 0005_deletion_audio_keys_repair（Codex 裁决 #4 §1）：
-- 幂等补齐旧版 `0003_media03_api04.sql` 升级而来的持久化数据库中可能缺失的
-- `candidate_audio_keys` 列（api.course_deletions / api.user_deletions）。
-- 对已经包含该列的新库无任何副作用；存量墓碑行默认回填 `'[]'::jsonb`。

ALTER TABLE api.course_deletions
  ADD COLUMN IF NOT EXISTS candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE api.user_deletions
  ADD COLUMN IF NOT EXISTS candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
```

迁移惯例核对：`git log -n 6 --stat -- packages/db/drizzle` 显示 `0001`–`0004` 均仅提交 `.sql` 与 `meta/_journal.json`（无后续 `snapshot.json`），`0005` 与仓库既有惯例一致。

**判定**：`PASS`

### AC2

**执行命令**

```powershell
$env:DATABASE_URL="postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"; pnpm --filter @examgraph/db exec vitest run; Write-Host "EXIT_CODE=$LASTEXITCODE"
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/db

 ✓ src/__tests__/schema-contract.test.ts (38 tests) 13ms
stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行

stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
月份分区已就绪

 ✓ src/__tests__/course-scoped-keys.test.ts (3 tests) 6468ms
 ✓ src/__tests__/migration.test.ts (6 tests) 6469ms
 ✓ src/__tests__/deletion-audio-keys-repair.test.ts (2 tests) 6531ms
   ✓ 0005 candidate_audio_keys 修复迁移（集成，需 Postgres） (2)
     ✓ 从旧 0003 缺列状态升级可补齐两表列并保留存量墓碑行 2328ms
     ✓ 全新库顺序执行 0000..0005 且重复执行幂等无副作用 2375ms

 Test Files  4 passed (4)
      Tests  49 passed (49)
   Start at  14:20:53
   Duration  7.25s (tests 91%, import 9%)

EXIT_CODE=0
```

补充真实 Postgres 双表写入回滚探针命令：

```powershell
$sql = @"
BEGIN;
INSERT INTO api.course_deletions(course_id, user_id, purge_after, status, candidate_audio_keys)
  VALUES ('__qa_probe_c__', '__qa_probe_u__', now() + interval '1 hour', 'pending', '[{"hash":"h1","storageKey":"audio/h1.mp3"}]'::jsonb);
INSERT INTO api.user_deletions(user_id, purge_after, status, candidate_audio_keys)
  VALUES ('__qa_probe_u__', now() + interval '1 hour', 'pending', '[{"hash":"h1","storageKey":"audio/h1.mp3"}]'::jsonb);
SELECT 'course_ok' AS probe, candidate_audio_keys FROM api.course_deletions WHERE course_id='__qa_probe_c__';
SELECT 'user_ok' AS probe, candidate_audio_keys FROM api.user_deletions WHERE user_id='__qa_probe_u__';
ROLLBACK;
SELECT 'course_rows' AS tbl, count(*)::int AS n FROM api.course_deletions
UNION ALL
SELECT 'user_rows' AS tbl, count(*)::int AS n FROM api.user_deletions;
"@
$sql | docker exec -i examgraph-postgres psql -U examgraph -d examgraph -v ON_ERROR_STOP=1
Write-Host "PROBE_EXIT=$LASTEXITCODE"
```

补充探针真实输出：

```text
BEGIN
INSERT 0 1
INSERT 0 1
   probe   |              candidate_audio_keys              
-----------+------------------------------------------------
 course_ok | [{"hash": "h1", "storageKey": "audio/h1.mp3"}]
(1 row)

  probe  |              candidate_audio_keys              
---------+------------------------------------------------
 user_ok | [{"hash": "h1", "storageKey": "audio/h1.mp3"}]
(1 row)

ROLLBACK
     tbl     | n 
-------------+---
 course_rows | 1
 user_rows   | 8
(2 rows)

PROBE_EXIT=0
```

**判定**：`PASS`

### AC3

**执行命令**

```powershell
$env:DATABASE_URL="postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"; pnpm db:migrate; Write-Host "EXIT_CODE_1=$LASTEXITCODE"; pnpm db:migrate; Write-Host "EXIT_CODE_2=$LASTEXITCODE"; docker exec examgraph-postgres psql -U examgraph -d examgraph -c "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id;" -c "SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'api' AND table_name IN ('course_deletions', 'user_deletions') AND column_name = 'candidate_audio_keys' ORDER BY table_name;"
```

（注：首轮不带 `DATABASE_URL` 运行 `pnpm db:migrate` 时，默认连向 `localhost:5432/examgraph` 并返回 `ECONNREFUSED`、`EXIT_CODE_1=1` / `EXIT_CODE_2=1`；以下为显式指向 `localhost:15432/examgraph` 的完整真实输出，以及列空值/RLS/授权核查输出。）

**真实输出**

```text
$ tsx scripts/db-migrate.ts
== 迁移（目标 localhost:15432/examgraph）==
迁移目录：H:\ExamGraph\packages\db\drizzle
月份分区已就绪
已应用迁移数：6
迁移完成
EXIT_CODE_1=0
$ tsx scripts/db-migrate.ts
== 迁移（目标 localhost:15432/examgraph）==
迁移目录：H:\ExamGraph\packages\db\drizzle
月份分区已就绪
已应用迁移数：6
迁移完成
EXIT_CODE_2=0
```

```text
 id |                               hash                               |  created_at   
----+------------------------------------------------------------------+---------------
  1 | 3533240bbb899bf304ec44c38ba27c6fb34ffdafb1ef6189502ea635fc738d8d | 1796708712326
  2 | 5cbe9b550e30a04275426052881a26f8b2e3bfa44e002b5d31ad0aed5bd7ecbc | 1797321600000
  3 | 009048d403a6c71e6d55f64c1cfd009ddac96db89e93d0379e5718233ea7de22 | 1797408000000
  4 | 40dbb9a665a94b3e8ea0d108aa344d298496a49cae3ed82a09074b8d6ac45e2a | 1798099200000
  5 | ab506c4d3186681cd4993ac77a0e9745ce639cf28bfe93baec13c38a39ce7439 | 1798620000000
  6 | b1ca66d5f58c6ad0f9cfb9934036e94908729f73a2a8cb6d15d27ab141ba0b20 | 1798625000000
(6 rows)

    table_name    |     column_name      | data_type | is_nullable | column_default 
------------------+----------------------+-----------+-------------+----------------
 course_deletions | candidate_audio_keys | jsonb     | NO          | '[]'::jsonb
 user_deletions   | candidate_audio_keys | jsonb     | NO          | '[]'::jsonb
(2 rows)
```

存量行空值、RLS 与授权核查（`docker exec examgraph-postgres psql -U examgraph -d examgraph ...`）真实输出：

```text
  typ  | total | nulls 
-------+-------+-------
 jsonb |     1 |     0
(1 row)

  typ  | total | nulls 
-------+-------+-------
 jsonb |     8 |     0
(1 row)

       policyname       | cmd | permissive 
------------------------+-----+------------
 course_deletions_owner | ALL | PERMISSIVE
 user_deletions_owner   | ALL | PERMISSIVE
(2 rows)

    grantee    |    table_name    |            privs            
---------------+------------------+-----------------------------
 examgraph_app | course_deletions | DELETE,INSERT,SELECT,UPDATE
 examgraph_app | user_deletions   | DELETE,INSERT,SELECT,UPDATE
(2 rows)
```

**判定**：`PASS`

### AC4

**执行命令**

```powershell
$env:EXAMGRAPH_PG_TEST="1"; $env:EXAMGRAPH_TEST_DATABASE_URL="postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"; pnpm --filter @examgraph/api exec vitest run src/api04.integration.test.ts; Write-Host "EXIT_CODE=$LASTEXITCODE"
```

（执行环境中未设置 `DATABASE_URL`。）

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/apps/api

stderr | src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC1 + AC2 + AC3: 导出原件字节一致且隔离；删除即撤销（含签名 URL/SSE）；共享音频删一留二；注销全清
Warning: Indexing all PDF objects

stderr | src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC1 + AC2 + AC3: 导出原件字节一致且隔离；删除即撤销（含签名 URL/SSE）；共享音频删一留二；注销全清
Warning: Indexing all PDF objects

stderr | src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC2 补: 失败清理可通过 purgeDueDeletions 重试归零，并清理孤立非共享音频
Warning: Indexing all PDF objects

 ✓ src/api04.integration.test.ts (7 tests) 3419ms
   ✓ API-04 导出、删除、共享音频保护与账号注销集成测试 (7)
     ✓ AC1 + AC2 + AC3: 导出原件字节一致且隔离；删除即撤销（含签名 URL/SSE）；共享音频删一留二；注销全清 784ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  14:21:05
   Duration  4.47s (tests 79%, import 18%, transform 3%)

EXIT_CODE=0
```

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 总退出码 `VERIFY_EXIT=0`（共 703 行，日志末 120 行见下：`apps/api` `17 passed \| 12 skipped (29)` / `83 passed \| 59 skipped (142)`，根测试 `14 passed (14)` / `115 passed (115)`，`check:boundaries` 88 文件 0 违规，`check:strict` 正反例全 PASS）；另单独执行了各静态检查阶段确认退出码：`LINT_EXIT=0`、`TYPECHECK_EXIT=0`、`BOUNDARIES_EXIT=0`、`STRICT_EXIT=0`、`STRICT_NEG_EXIT=0` |
| SHA-256 与基线核对 | PASS | `HEAD=6cec5fcae8f12daf07ae92f8b8889f9f7693d203`；三文件哈希均与派工单完全一致：`b1ca66d5f58c6ad0f9cfb9934036e94908729f73a2a8cb6d15d27ab141ba0b20`、`a697129f2126d1c79e78b05bc377ab195ab87a74b19567e75f99335133ab2caa`、`366c4af8d62cc6998c1ee8820ded16df89f38158fea969f7075ce67c7ed7fcd7` |
| 未触碰 `packages/schema` / 公开契约 | PASS | `git diff packages/schema` 输出为空；`0005` 仅修改 `api.course_deletions` 与 `api.user_deletions` 补列，未触碰 `public.*` 16 张契约表 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries`：`packages/schema` 13 文件 0 违规、`packages/engine` 32 文件 0 违规、`packages/docparse` 43 文件 0 违规，合计 88 文件 0 处违规（`BOUNDARIES_EXIT=0`） |
| 无密钥入库 | PASS | 对 3 个目标文件正则扫描仅命中 `deletion-audio-keys-repair.test.ts:27` 本地开发库默认回退地址 `'postgresql://examgraph:examgraph_dev@localhost:5432/examgraph';`（与仓库既有 `course-scoped-keys.test.ts` / `migration.test.ts` 惯例相同），无真实密钥或凭据 |
| 五项必填字段完整 | PASS | 本期项目进展日期、验收结果、通过/失败原因、复现步骤、解决方案均已完整填写 |

**静态检查各阶段实测输出（原文）：**

```text
$ eslint .
LINT_EXIT=0
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
TYPECHECK_EXIT=0
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
BOUNDARIES_EXIT=0
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
STRICT_EXIT=0
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-Vwwvhn/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-Vwwvhn/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-Vwwvhn/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-Vwwvhn/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
STRICT_NEG_EXIT=0
```

**`pnpm verify` 实测末尾输出（因 `Select-Object -Last 120` 仅保留后 120 / 703 行，完整日志见验收会话 `task-31.log`）：**

```text
apps/api test:  ✓ src/workers/vision.test.ts (2 tests) 2848ms
apps/api test:    ✓ AC6 vision real PPTX provider available=true 1821ms
apps/api test:    ✓ AC6 vision real PPTX provider available=false 1026ms
apps/api test:  Test Files  17 passed | 12 skipped (29)
apps/api test:       Tests  83 passed | 59 skipped (142)
apps/api test:    Start at  14:22:58
apps/api test:    Duration  3.60s (import 79%, tests 15%, transform 5%, worker 1%)
apps/api test: Done

 Test Files  14 passed (14)
      Tests  115 passed (115)
   Start at  14:23:02
   Duration  8.29s (tests 92%, import 6%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-lxPQAw/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-lxPQAw/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-lxPQAw/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-lxPQAw/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
VERIFY_EXIT=0
TOTAL_LINES=703
```

## 八、规格疑问（可选）

无。

## 九、结论摘要（不超过 5 行）

`DB-P2`（round 1）总判定 **`PASS`**：AC1–AC4 全部通过，批次附加检查（`pnpm verify`、各阶段退出码、三文件 SHA-256、`packages/schema` 零改动、ADR-3 包边界 0 违规、无真实密钥）全部通过。已确认 `0003_media03_api04.sql` 未被修改，历史库漂移由幂等 `0005` 补齐且双表均验证可直接写入 `candidate_audio_keys`。遗留非阻断项为 `deletion-audio-keys-repair.test.ts` 第 7 行注释略宽于单测直接 `INSERT` 覆盖面。可作为独立前置 commit 合并后继续推进 `QA-02`。
