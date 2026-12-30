# 验收报告 · DB-P1

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | DB-P1 |
| feature_title | `public.nodes` / `public.edges` 及引用子表课程作用域复合键修复（Codex 裁决 #3 §4） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-30（DB-P1 专项修复批次）** |
| 报告生成时间 | 2026-12-30 13:51 |
| 代码基线 | `HEAD=b5df6ef`（`b5df6ef9f16bad2163bec1a447e67b7946f1d3be`）+ `.tmp/workflow/dbp1/manifest.json` 冻结的 23 个文件（`bundleSha256=4fc790df9a8b1cf5da6e5e0c30ea46dfdc471eb18bc3358dc8deffd1fc6a3c87`）；验收前后 SHA-256 全量校验 `bad=0` |
| 验收方 | `QA-DBP1-R1`（独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `0004_course_scoped_keys.sql`、`packages/db/src/schema.ts`、真实 Postgres 目录与全部 `apps/api/src/{routes,workers}` SQL 均已按 `(course_id, id)` / `(course_id, node_id)` 完成复合主键、复合外键（全部 `ON DELETE CASCADE`）、前导索引与 RLS 隔离；`packages/schema` 无变更（32/32 一致）。详见 §六 AC1（另记录 2 处范围外验证脚本遗留 SQL 供后续清理）。 |
| AC2 | PASS | `packages/db` 三组测试 47/47 通过（`DATABASE_URL` 指向 `localhost:15432`）；独立脚本核验从 `0000..0003` 升级到 `0004` 后 `learning_events` 跨 `2026_12`、`2027_01`、`default` 分区及 5 张子表均准确回填 `course_id`，全部 25 个分区与新建滚动分区 `2028_02` 继承 `course_id NOT NULL`、复合外键与复合索引，12 项跨课伪造外键均以 `23503` 拒绝。详见 §六 AC2。 |
| AC3 | PASS | `apps/api/src/db-p1.integration.test.ts`（仅设 `EXAMGRAPH_TEST_DATABASE_URL`）通过；独立 RLS 核验确认 `examgraph_app` 下双用户共享 `node_id` 零串读、跨课写入 `42501`/跨课节点 `23503` 拒绝且本人写入正常；独立同账号双课程共享 D6 音频核验确认 `POST /plan` 资产快照（`ready` vs `degraded`）、讲义列表、`user_node_state` 与共享音频流互不串读。详见 §六 AC3。 |
| AC4 | PASS | 同账号双课程删一留二实测 `deletion-verify` 全清（`allClear: true`，22 项残留计数全 0，`sharedAudioPreserved: 1`），另一门同 ID 课程音频与 `user_node_state` 100% 完好；全量 `apps/api` Postgres 集成测试 28 passed / 1 skipped（138 passed / 4 skipped，唯一跳过为 Testcontainers）及 `EXAMGRAPH_TC_TEST=1` 的 `qa01.testcontainers.test.ts` 4/4 全绿。详见 §六 AC4。 |

## 三、通过 / 失败原因

全部 AC（AC1–AC4）及批次附加检查均已达成，未发现 `apps/api/src`、`packages/db` 或 `0004_course_scoped_keys.sql` 的阻断性缺陷。

同时如实记录以下**非阻断性遗留观察与范围外缺陷**（不影响本次获批的 DB-P1 判定，但建议在进入多课程基准/QA-02 前单独处理）：

1. **验证脚本遗留无 `course_id` 过滤（范围外，非生产 API/worker，已实测复现）**
   - 位置 A：[scripts/qa01-real-12min.ts](file:///H:/ExamGraph/scripts/qa01-real-12min.ts#L258)
     ```sql
     (select count(*)::text from public.lectures where node_id in (select id from public.nodes where course_id = $2)) as lectures
     ```
     缺少 `course_id = $2`。实测两门课程共享 `node_id='n1'` 时，期望 `1`，实际返回 `2`（见 §六 AC3 同账号证伪日志）。
   - 位置 B：[scripts/gate01-browser-verify.mjs](file:///H:/ExamGraph/scripts/gate01-browser-verify.mjs#L272-L274)
     ```sql
     select count(*)::int as n from public.user_node_state uns join public.nodes n on n.id = uns.node_id where n.course_id = $1
     ```
     缺少 `and n.course_id = uns.course_id`。实测两门课程共享 `node_id='n1'` 时，期望 `1`，实际返回 `2`。
   - 影响：仅影响这两支脚本在多课程同 `node_id` 并存时的计数断言，不影响线上路由/worker/RLS。
2. **`public.quiz_items` / `api.quiz_payloads` 仍以单列 `id` 为全局主键（设计现状）**
   - 实测在 `c-x` 与 `c-y` 中插入相同 `id='q-dup'` 会触发 `23505 quiz_items_id_pk`。
   - 正常流水线中 `packages/agent/src/stages/s9-quiz.ts` 为生成题拼接 `q-${courseId}-${node.id}-...`、`e2e/qa01-api-server.ts` 使用 `randomUUID()`，不会撞键；但若未来调用方传入跨课同 ID 的 `manualItems`，[apps/api/src/workers/ingest.ts](file:///H:/ExamGraph/apps/api/src/workers/ingest.ts#L589) 的 `on conflict (id) do nothing` 会静默跳过第二门课题目（建议后续注意或补充前置校验）。
3. **`api.plan_feedback` 未建指向 `public.nodes(course_id, id)` 的复合外键**
   - 其主键为 `(user_id, course_id, node_id, kind)` 且 `course_id` 具备 `ON DELETE CASCADE`，无跨课程撞键/串读风险；仅在课内图谱重发删除单个节点时不会级联清理旧反馈行（由 [apps/api/src/routes/plans.ts](file:///H:/ExamGraph/apps/api/src/routes/plans.ts#L254-L256) `resolveFeedback` 按 `graphIds` 过滤缓解）。
4. **`public.audio_assets` 保留 `PK (hash)` 与 D6 双层模型的边界说明**
   - 按 `examgraph.md` §3.8 AC4 与 `0004` 注释，`public.audio_assets` 保持 `PK (hash)`（实测重复 `hash` 触发 `23505 audio_assets_hash_pk`），`public.learning_events` 保持 `PK (id, at)`。跨课程相同音频内容通过 D6 `api.audio_blobs` + `api.node_audio_assets` 共享并受 `gcAudioBlobIfUnreferenced` 保护。
5. **`quiz_items` 与 `diagram_judgments` 的 RLS `WITH CHECK` 粒度说明**
   - 二者 RLS 策略校验 `courses.id = course_id AND c.user_id = api.current_user_id()`，未在 RLS 内二次 JOIN `nodes`；但复合外键 `quiz_items_course_id_node_id_nodes_fk` / `diagram_judgments_course_id_node_id_nodes_fk` 已在数据库约束层强制拒绝跨课节点引用（实测 `examgraph_app` 下向自有课程插入他人节点 `quiz_items` 报 `23503`）。
6. **保留了若干历史单列冗余索引**
   - `edges_source_idx`、`edges_target_idx`、`audio_assets_node_id_idx`、`quiz_items_node_id_idx`、`user_node_state_node_id_idx`、`learning_events_node_id_idx`、`diagram_judgments_node_id_idx` 与新复合索引并存，无正确性问题，仅略增写入开销。
7. **`doc_pages` / `job_events` 核查结果**
   - `public.doc_pages` 主键 `(doc_id, page)`、`public.job_events` 主键 `(job_id, seq)`；上游 `doc_id`（`d_${randomUUID()}`）与 `job_id`（`j_${randomUUID()}`）均全局 UUID 且随 `documents`/`jobs` 级联删除，不受节点复合键影响，无跨课串键风险。

## 四、复现步骤

```powershell
# 环境：Node v22.20.0 / pnpm 11.1.3 / Docker 29.10.2 / Windows PowerShell 5.1
# 本地 Postgres：postgresql://examgraph:examgraph_dev@localhost:15432/examgraph
Set-Location H:\ExamGraph

# 1. 基线哈希与契约差异检查（23 个冻结文件，packages/schema 应无变更）
git rev-parse --short HEAD
git status -sb
git diff packages/schema

# 2. AC1 + AC2：运行 packages/db 全部测试（含 0000..0003 → 0004 真实升级回填）
$env:DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/db test

# 3. AC2 深度目录核验：运行独立 Postgres 升级/分区继承/滚动建分区/12 项 23503/RLS 审计脚本
pnpm exec tsx .tmp/workflow/dbp1-qa/inspect-pg.mjs

# 4. AC3：仅设 EXAMGRAPH_TEST_DATABASE_URL（勿设 DATABASE_URL），运行 DB-P1 API 集成测试
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test -- src/db-p1.integration.test.ts

# 5. AC3/AC4 补充证伪：同账号双课程同 ID + D6 共享音频 + plan 资产快照 + 遗留脚本探针
pnpm exec tsx .tmp/workflow/dbp1-qa/same-user-falsify.ts

# 6. AC4：全量 apps/api Postgres 集成测试与 Testcontainers S1–S12 回归
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api test

Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
$env:EXAMGRAPH_TC_TEST='1'
pnpm --filter @examgraph/api test -- src/qa01.testcontainers.test.ts

# 7. 批次附加检查
Remove-Item Env:DATABASE_URL,Env:EXAMGRAPH_PG_TEST,Env:EXAMGRAPH_TC_TEST,Env:EXAMGRAPH_TEST_DATABASE_URL -ErrorAction SilentlyContinue
pnpm verify
pnpm schema:check
pnpm -r build
```

**复现稳定性**：全部命令在 2026-12-30 本次环境均一次稳定通过（`EXIT_CODE=0`），数据库审计脚本与证伪脚本每次均创建并销毁独立临时库（`examgraph_dbp1_qa_audit` / `examgraph_dbp1_qa_falsify`）。

**最小复现数据**：
- 升级与约束：`packages/db/drizzle/0000..0004` + `.tmp/workflow/dbp1-qa/inspect-pg.mjs`
- 同账号双课与遗留脚本探针：`.tmp/workflow/dbp1-qa/same-user-falsify.ts`

## 五、解决方案

DB-P1 本批次已达成验收目标，无需打回重做。针对 §三 记录的范围外遗留观察，给出后续可执行清理方案（独立小批次，不改动本次已冻结基线）：

**后续改进方案 A（推荐：清理两处验证脚本 SQL，避免多课程下误计数）**
- 改动文件：
  1. `scripts/qa01-real-12min.ts`（第 258 行）：将
     ```sql
     (select count(*)::text from public.lectures where node_id in (select id from public.nodes where course_id = $2)) as lectures
     ```
     改为：
     ```sql
     (select count(*)::text from public.lectures where course_id = $2) as lectures
     ```
  2. `scripts/gate01-browser-verify.mjs`（第 272–274 行）：将
     ```sql
     join public.nodes n on n.id = uns.node_id
     ```
     改为：
     ```sql
     join public.nodes n on n.course_id = uns.course_id and n.id = uns.node_id
     ```
- 回归风险：低（仅涉及验证/基准脚本统计查询）。
- 预计工作量：10 分钟。
- 复跑清单：重跑 `.tmp/workflow/dbp1-qa/same-user-falsify.ts` 探针确认两项计数均由 `2` 变为 `1`，并执行 `pnpm verify`。

**后续改进方案 B（规格文档与可选健壮性同步）**
- 涉及文件：`examgraph.md` §3.8（需负责人确认是否同步复合主键与新增 `course_id` 列说明）；可选在后续清理批次中评估移除冗余单列索引，以及在 `seedDiagnosticQuiz` 处理 `manualItems` 时检查跨课 ID 冲突（或改为 `quiz_items` 课程作用域复合键，需单独评估公开契约）。
- 回归风险：改 `examgraph.md` 属文档同步；移除冗余索引前需确认无单独按 `node_id` 跨课扫描查询。
- 预计工作量：30 分钟（仅文档同步）；如改 `quiz_items` 需另行立项报审。

## 六、证据附录

### AC1

**执行命令**

```powershell
git rev-parse --short HEAD; git diff --stat; git diff packages/schema
Select-String -Path 'apps/api/src/**/*.ts','apps/api/src/*.ts' -Pattern '\b(on\s+conflict|join\s+public\.|join\s+api\.)\b' | Where-Object { $_.Path -notmatch '\.test\.ts$' } | ForEach-Object { "$($_.Path.Replace('H:\ExamGraph\','')):$($_.LineNumber): $($_.Line.Trim())" }
# 及真实 Postgres 目录核查（节选自 .tmp/workflow/dbp1-qa/pg-audit.log，由 inspect-pg.mjs 输出）
```

**真实输出（基线与 `packages/schema` 无变更）**

```text
b5df6ef
 apps/api/src/agent09.integration.test.ts          |  12 +-
 apps/api/src/api01.integration.test.ts            |  12 +-
 apps/api/src/api02.integration.test.ts            |   4 +-
 apps/api/src/api03.integration.test.ts            |  26 ++---
 apps/api/src/api04.integration.test.ts            |  24 ++--
 apps/api/src/gate02-batch.integration.test.ts     |   6 +-
 apps/api/src/media03.integration.test.ts          |   6 +-
 apps/api/src/qa01.testcontainers.test.ts          |  10 +-
 apps/api/src/routes/courses.ts                    |  14 +--
 apps/api/src/routes/delete.ts                     |  14 +--
 apps/api/src/routes/diagrams.ts                   |  51 +++++----
 apps/api/src/routes/export.ts                     |  10 +-
 apps/api/src/routes/lectures.ts                   |  18 +--
 apps/api/src/routes/plans.ts                      |  14 +--
 apps/api/src/workers/ingest.ts                    |  16 ++-
 apps/api/src/workers/tts.ts                       |  24 ++--
 packages/db/drizzle/meta/_journal.json            |   7 ++
 packages/db/src/__tests__/migration.test.ts       |  46 ++++----
 packages/db/src/__tests__/schema-contract.test.ts | 125 ++++++++++++---------
 packages/db/src/schema.ts                         | 131 +++++++++++++++-------
 20 files changed, 331 insertions(+), 239 deletions(-)
（git diff packages/schema 输出为空）
```

**真实输出（`apps/api/src` 全部 `JOIN` 与 `ON CONFLICT` 关键行）**

```text
apps\api\src\routes\courses.ts:633: on conflict (user_id,course_id,node_id)
apps\api\src\routes\delete.ts:123: join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id
apps\api\src\routes\delete.ts:134: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\routes\delete.ts:535: 'select count(*)::text as n from public.lectures l join public.nodes n on n.course_id = l.course_id and n.id = l.node_id where n.course_id = $1',
apps\api\src\routes\delete.ts:539: 'select count(*)::text as n from public.diagrams dg join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id where n.course_id = $1',
apps\api\src\routes\delete.ts:544: 'select count(*)::text as n from public.audio_assets a join public.nodes n on n.course_id = a.course_id and n.id = a.node_id where n.course_id = $1',
apps\api\src\routes\delete.ts:550: 'select count(*)::text as n from public.user_node_state s join public.nodes n on n.course_id = s.course_id and n.id = s.node_id where n.course_id = $1',
apps\api\src\routes\delete.ts:554: 'select count(*)::text as n from public.learning_events e join public.nodes n on n.course_id = e.course_id and n.id = e.node_id where n.course_id = $1',
apps\api\src\routes\diagrams.ts:426: on conflict (course_id, node_id, seq) do update
apps\api\src\routes\export.ts:140: join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
apps\api\src\routes\export.ts:155: join public.nodes n on n.course_id = dg.course_id and n.id = dg.node_id
apps\api\src\routes\export.ts:191: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\routes\export.ts:241: join public.nodes n on n.course_id = s.course_id and n.id = s.node_id
apps\api\src\routes\export.ts:256: join public.nodes n on n.course_id = e.course_id and n.id = e.node_id
apps\api\src\routes\lectures.ts:392: on conflict (course_id, node_id) do update
apps\api\src\routes\lectures.ts:794: join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
apps\api\src\routes\plans.ts:336: join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
apps\api\src\routes\plans.ts:348: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\routes\plans.ts:446: join public.nodes n on n.course_id = e.course_id and n.id = e.node_id
apps\api\src\routes\plans.ts:590: on conflict (user_id, course_id, node_id)
apps\api\src\workers\ingest.ts:424: on conflict (course_id, node_id) do update
apps\api\src\workers\tts.ts:303: join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
apps\api\src\workers\tts.ts:441: on conflict (course_id, node_id) do update
apps\api\src\workers\tts.ts:658: on conflict (course_id, node_id) do update
apps\api\src\workers\tts.ts:728: on conflict (course_id, node_id) do update
apps\api\src\workers\tts.ts:830: join public.nodes n on n.course_id = l.course_id and n.id = l.node_id
apps\api\src\workers\tts.ts:924: on conflict (course_id, node_id) do update
apps\api\src\workers\tts.ts:959: on conflict (course_id, node_id) do update
apps\api\src\workers\tts.ts:1166: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\workers\tts.ts:1237: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\workers\tts.ts:1286: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\workers\tts.ts:1362: join public.nodes n on n.course_id = a.course_id and n.id = a.node_id
apps\api\src\workers\tts.ts:1469: on conflict (course_id, node_id) do update
```

**真实输出（真实 Postgres `pg_constraint` / `pg_indexes` / `pg_policies` 核查，来自 `.tmp/workflow/dbp1-qa/pg-audit.log`）**

```text
=== CONSTRAINTS (non-partition tables) ===
api.node_audio_assets | f | node_audio_assets_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
api.node_audio_assets | p | node_audio_assets_course_id_node_id_pk | PRIMARY KEY (course_id, node_id)
api.plan_feedback | p | plan_feedback_pkey | PRIMARY KEY (user_id, course_id, node_id, kind)
api.quiz_payloads | f | quiz_payloads_id_fkey | FOREIGN KEY (id) REFERENCES quiz_items(id) ON DELETE CASCADE
api.quiz_payloads | p | quiz_payloads_pkey | PRIMARY KEY (id)
public.audio_assets | f | audio_assets_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.audio_assets | p | audio_assets_hash_pk | PRIMARY KEY (hash)
public.diagram_judgments | f | diagram_judgments_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.diagram_judgments | p | diagram_judgments_course_id_node_id_pk | PRIMARY KEY (course_id, node_id)
public.diagrams | f | diagrams_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.diagrams | p | diagrams_course_id_node_id_seq_pk | PRIMARY KEY (course_id, node_id, seq)
public.edges | f | edges_course_id_source_nodes_fk | FOREIGN KEY (course_id, source) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.edges | f | edges_course_id_target_nodes_fk | FOREIGN KEY (course_id, target) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.edges | p | edges_course_id_id_pk | PRIMARY KEY (course_id, id)
public.learning_events | f | learning_events_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.learning_events | p | learning_events_id_at_pk | PRIMARY KEY (id, at)
public.lectures | f | lectures_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.lectures | p | lectures_course_id_node_id_pk | PRIMARY KEY (course_id, node_id)
public.nodes | p | nodes_course_id_id_pk | PRIMARY KEY (course_id, id)
public.quiz_items | f | quiz_items_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.quiz_items | p | quiz_items_id_pk | PRIMARY KEY (id)
public.user_node_state | f | user_node_state_course_id_node_id_nodes_fk | FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE
public.user_node_state | p | user_node_state_user_id_course_id_node_id_pk | PRIMARY KEY (user_id, course_id, node_id)

=== INDEXES (target composite indexes) ===
api.node_audio_assets | node_audio_assets_course_id_node_id_pk | CREATE UNIQUE INDEX node_audio_assets_course_id_node_id_pk ON api.node_audio_assets USING btree (course_id, node_id)
public.audio_assets | audio_assets_course_id_node_id_idx | CREATE INDEX audio_assets_course_id_node_id_idx ON public.audio_assets USING btree (course_id, node_id)
public.diagram_judgments | diagram_judgments_course_id_node_id_pk | CREATE UNIQUE INDEX diagram_judgments_course_id_node_id_pk ON public.diagram_judgments USING btree (course_id, node_id)
public.diagrams | diagrams_course_id_node_id_seq_pk | CREATE UNIQUE INDEX diagrams_course_id_node_id_seq_pk ON public.diagrams USING btree (course_id, node_id, seq)
public.edges | edges_course_id_id_pk | CREATE UNIQUE INDEX edges_course_id_id_pk ON public.edges USING btree (course_id, id)
public.edges | edges_course_id_source_idx | CREATE INDEX edges_course_id_source_idx ON public.edges USING btree (course_id, source)
public.edges | edges_course_id_target_idx | CREATE INDEX edges_course_id_target_idx ON public.edges USING btree (course_id, target)
public.learning_events | learning_events_course_id_node_id_idx | CREATE INDEX learning_events_course_id_node_id_idx ON ONLY public.learning_events USING btree (course_id, node_id)
public.lectures | lectures_course_id_node_id_pk | CREATE UNIQUE INDEX lectures_course_id_node_id_pk ON public.lectures USING btree (course_id, node_id)
public.nodes | nodes_course_id_id_pk | CREATE UNIQUE INDEX nodes_course_id_id_pk ON public.nodes USING btree (course_id, id)
public.quiz_items | quiz_items_course_id_node_id_idx | CREATE INDEX quiz_items_course_id_node_id_idx ON public.quiz_items USING btree (course_id, node_id)
public.user_node_state | user_node_state_course_id_node_id_idx | CREATE INDEX user_node_state_course_id_node_id_idx ON public.user_node_state USING btree (course_id, node_id)

=== RLS POLICIES (key excerpt) ===
api.audio_blobs | audio_blobs_owner_read | PERMISSIVE | SELECT
  USING: ((EXISTS ( SELECT 1 FROM (api.node_audio_assets r JOIN courses c ON ((c.id = r.course_id))) WHERE ((r.hash = audio_blobs.hash) AND (r.status = 'ready'::text) AND (c.user_id = api.current_user_id())))) OR (EXISTS ( SELECT 1 FROM ((audio_assets a JOIN nodes n ON (((n.course_id = a.course_id) AND (n.id = a.node_id)))) JOIN courses c ON ((c.id = n.course_id))) WHERE ((a.hash = audio_blobs.hash) AND (c.user_id = api.current_user_id())))))
public.lectures | lectures_owner | PERMISSIVE | ALL
  USING: (EXISTS ( SELECT 1 FROM courses c WHERE ((c.id = lectures.course_id) AND (c.user_id = api.current_user_id()))))
  WITH CHECK: (EXISTS ( SELECT 1 FROM (nodes n JOIN courses c ON ((c.id = n.course_id))) WHERE ((n.course_id = lectures.course_id) AND (n.id = lectures.node_id) AND (c.user_id = api.current_user_id()))))
public.learning_events | learning_events_owner | PERMISSIVE | ALL
  USING: ((user_id = api.current_user_id()) AND (EXISTS ( SELECT 1 FROM courses c WHERE ((c.id = learning_events.course_id) AND (c.user_id = api.current_user_id())))))
  WITH CHECK: ((user_id = api.current_user_id()) AND (EXISTS ( SELECT 1 FROM (nodes n JOIN courses c ON ((c.id = n.course_id))) WHERE ((n.course_id = learning_events.course_id) AND (n.id = learning_events.node_id) AND (c.user_id = api.current_user_id())))))
```

（完整 442 行目录转储保存在 `.tmp/workflow/dbp1-qa/pg-audit.log`；另 `public.nodes.id`、`public.edges.id`、`lectures/diagrams/audio_assets/user_node_state/learning_events.course_id` 均为 `nullable=NO`。）

**判定**：PASS（`apps/api/src` 与 `packages/db` 全部符合；范围外 2 支验证脚本遗留 SQL 已记入 §三 与 §五）。

### AC2

**执行命令**

```powershell
$env:DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/db test
pnpm exec tsx .tmp/workflow/dbp1-qa/inspect-pg.mjs
```

**真实输出（`packages/db` 测试）**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/db

 ✓ src/__tests__/schema-contract.test.ts (38 tests) 13ms
stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行

stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
月份分区已就绪

 ✓ src/__tests__/migration.test.ts (6 tests) 2303ms
 ✓ src/__tests__/course-scoped-keys.test.ts (3 tests) 2320ms

 Test Files  3 passed (3)
      Tests  47 passed (47)
   Start at  13:47:31
   Duration  3.02s (tests 76%, import 23%)

EXIT_CODE=0
```

**真实输出（独立升级回填、全部分区继承与 12 项跨课 `23503` 验证，节选自 `.tmp/workflow/dbp1-qa/pg-audit.log`）**

```text
=== BACKFILL VERIFICATION ===
learning_events: [{"part":"learning_events_2026_12","user_id":"u-old-1","course_id":"c-old-1","node_id":"n-old-1"},{"part":"learning_events_2027_01","user_id":"u-old-1","course_id":"c-old-1","node_id":"n-old-1"},{"part":"learning_events_default","user_id":"u-old-2","course_id":"c-old-2","node_id":"n-old-2"}]
public.lectures: [{"course_id":"c-old-1","node_id":"n-old-1"},{"course_id":"c-old-2","node_id":"n-old-2"}]
public.diagrams: [{"course_id":"c-old-1","node_id":"n-old-1"},{"course_id":"c-old-2","node_id":"n-old-2"}]
public.audio_assets: [{"course_id":"c-old-1","node_id":"n-old-1"},{"course_id":"c-old-2","node_id":"n-old-2"}]
public.user_node_state: [{"course_id":"c-old-1","node_id":"n-old-1"},{"course_id":"c-old-2","node_id":"n-old-2"}]
api.node_audio_assets: [{"course_id":"c-old-1","node_id":"n-old-1"},{"course_id":"c-old-2","node_id":"n-old-2"}]

=== LEARNING_EVENTS PARTITION INHERITANCE ===
totalPartitions=25 course_id_NOT_NULL=25 composite_FK_inherited_validated=25 composite_idx=25
sample partitions constraints: [
  { "relname": "learning_events_2026_12", "conname": "learning_events_course_id_node_id_nodes_fk", "def": "FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE", "convalidated": true, "conparentid": 388359 },
  { "relname": "learning_events_default", "conname": "learning_events_course_id_node_id_nodes_fk", "def": "FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE", "convalidated": true, "conparentid": 388359 }
]

=== ROLLING PARTITION TEST (2028-02) ===
learning_events_2028_02 已挂接，从 DEFAULT 迁回 0 行
2028_02 constraints: [
  { "conname": "learning_events_course_id_node_id_nodes_fk", "contype": "f", "conparentid": 388359, "convalidated": true, "def": "FOREIGN KEY (course_id, node_id) REFERENCES nodes(course_id, id) ON DELETE CASCADE" }
]
2028_02 indexes: [
  { "indexname": "learning_events_2028_02_course_id_node_id_idx", "indexdef": "CREATE INDEX learning_events_2028_02_course_id_node_id_idx ON public.learning_events_2028_02 USING btree (course_id, node_id)" }
]

=== CROSS-COURSE FK REJECTION (23503) ===
PASS edges.source: code=23503 constraint=edges_course_id_source_nodes_fk
PASS edges.target: code=23503 constraint=edges_course_id_target_nodes_fk
PASS lectures: code=23503 constraint=lectures_course_id_node_id_nodes_fk
PASS diagrams: code=23503 constraint=diagrams_course_id_node_id_nodes_fk
PASS audio_assets: code=23503 constraint=audio_assets_course_id_node_id_nodes_fk
PASS quiz_items: code=23503 constraint=quiz_items_course_id_node_id_nodes_fk
PASS user_node_state: code=23503 constraint=user_node_state_course_id_node_id_nodes_fk
PASS learning_events(2026_12): code=23503 constraint=learning_events_course_id_node_id_nodes_fk
PASS learning_events(default): code=23503 constraint=learning_events_course_id_node_id_nodes_fk
PASS learning_events(2028_02): code=23503 constraint=learning_events_course_id_node_id_nodes_fk
PASS diagram_judgments: code=23503 constraint=diagram_judgments_course_id_node_id_nodes_fk
PASS api.node_audio_assets: code=23503 constraint=node_audio_assets_course_id_node_id_nodes_fk
```

**判定**：PASS

### AC3

**执行命令**

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test -- src/db-p1.integration.test.ts
pnpm exec tsx .tmp/workflow/dbp1-qa/same-user-falsify.ts
# 及 .tmp/workflow/dbp1-qa/pg-audit.log 的 RLS ISOLATION 实测段
```

**真实输出（`db-p1.integration.test.ts`）**

```text
 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/db-p1.integration.test.ts (1 test) 2285ms
   ✓ DB-P1 API 跨课程同 ID 隔离（集成，需 Postgres） (1)
     ✓ 两门课程共用相同 nodeId/edgeId 时各路由互不串读，删除其一不影响另一门 589ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  13:47:36
   Duration  3.57s (tests 67%, import 29%, transform 4%)

EXIT_CODE=0
```

**真实输出（`examgraph_app` RLS 隔离、D6 `audio_blobs` 隔离及 `audio_assets PK(hash)` / `quiz_items PK(id)` 核验）**

```text
=== RLS ISOLATION & BLOB ACCESS TESTS ===
PASS audio_assets PK(hash): code=23505 constraint=audio_assets_hash_pk
quiz_items same id cross-course: code=23505 constraint=quiz_items_id_pk
RLS SELECT u-x lectures: [{"course_id":"c-x","node_id":"n-same"}]
RLS SELECT u-x diagrams: [{"course_id":"c-x","node_id":"n-same"}]
RLS SELECT u-x audio_assets: [{"course_id":"c-x","node_id":"n-same","hash":"leg-x"}]
RLS SELECT u-x user_node_state: [{"course_id":"c-x","node_id":"n-same"}]
RLS SELECT u-x learning_events: [{"course_id":"c-x","node_id":"n-same"}]
RLS SELECT u-x node_audio_assets: [{"course_id":"c-x","node_id":"n-same","hash":"blob-x"}]
RLS SELECT u-x audio_blobs: [{"hash":"blob-x"},{"hash":"leg-x"}]
PASS RLS INSERT lectures c-y: code=42501
PASS RLS INSERT diagrams c-y: code=42501
PASS RLS INSERT audio_assets c-y: code=42501
PASS RLS INSERT user_node_state c-y: code=42501
PASS RLS INSERT learning_events c-y: code=42501
PASS RLS INSERT node_audio_assets c-y: code=42501
PASS RLS+FK lectures own course + foreign node: code=42501
PASS RLS+FK quiz_items own course + foreign node: code=23503
RLS INSERT u-x own learning_events: [{"id":"10","part":"learning_events_2026_12"}]
PASS RLS learning_events own user + foreign course + shared node_id: code=42501
```

**真实输出（同账号双课程共享 `n1`/`n2`/`e1` 与 D6 共享音频，来自 `.tmp/workflow/dbp1-qa/same-user-falsify-6.log`）**

```text
PLAN C1 n1: {"id":"n1:core","nodeId":"n1","day":1,"minutes":27.857142857142854,"kind":"core","gain":32.49999999999999,"floor":false,"explain":{"gain":32.49999999999999,"minutes":27.857142857142854,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.9},"modes":["listen","read"],"confusion":0.41500000000000004,"diagram":"none","lectureStatus":"ready","audioStatus":"ready"}
PLAN C2 n1: {"id":"n1:core","nodeId":"n1","day":1,"minutes":27.857142857142854,"kind":"core","gain":32.49999999999999,"floor":false,"explain":{"gain":32.49999999999999,"minutes":27.857142857142854,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.9},"modes":["listen","read"],"confusion":0.41500000000000004,"diagram":"none","lectureStatus":"degraded","audioStatus":"ready"}
PLAN C1 tasks count: 2 C2 tasks count: 2
USER_NODE_STATE same user: [{"course_id":"c_1e07a19d-6d65-418b-be19-73bd26713d6d","node_id":"n1","p":0.2},{"course_id":"c_83cf6d1a-cc23-4ba6-b825-6b4ec10891f7","node_id":"n1","p":0.2}]
LECTURES C1 count: 1 contains C2? false
LECTURES C2 count: 1 contains C1? false
AUDIO C1 status: 200 matches: true
AUDIO C2 status: 200 matches: true
PROBE scripts/qa01-real-12min.ts lectures count (expect 1, actual): 2
PROBE scripts/gate01-browser-verify.mjs user_node_state count (expect 1, actual): 2
EXIT_CODE=0
```

**判定**：PASS

### AC4

**执行命令**

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue; $env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api test
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue; $env:EXAMGRAPH_TC_TEST='1'; pnpm --filter @examgraph/api test -- src/qa01.testcontainers.test.ts
```

**真实输出（同账号删一留二与 `deletion-verify` 全清，来自 `.tmp/workflow/dbp1-qa/same-user-falsify-6.log`）**

```text
DELETE C1 status: 204
SWEEP: {"coursesPurged":1,"usersPurged":0,"failed":0}
DELETION-VERIFY C1: {"courseId":"c_1e07a19d-6d65-418b-be19-73bd26713d6d","status":"purged","requestedAt":"2026-12-30T05:50:13.796Z","purgeAfter":"2026-12-31T05:50:13.796Z","purgedAt":"2026-12-31T06:50:13.831Z","allClear":true,"residuals":{"courses":0,"documents":0,"docPages":0,"nodes":0,"edges":0,"lectures":0,"diagrams":0,"audioRefs":0,"unreferencedAudioBlobs":0,"quizItems":0,"plans":0,"userNodeState":0,"learningEvents":0,"jobs":0,"jobEvents":0,"diagramJudgments":0,"courseGraphs":0,"userStudyState":0,"quizPayloads":0,"documentMeta":0,"planFeedback":0,"objects":0},"sharedAudioPreserved":1}
AUDIO C2 after deleting C1: 200 matches: true
USER_NODE_STATE after deleting C1: [{"course_id":"c_83cf6d1a-cc23-4ba6-b825-6b4ec10891f7","node_id":"n1","p":0.2}]
```

**真实输出（全量 `apps/api` Postgres 集成测试，节选自 `.tmp/workflow/dbp1-qa/api-pg-tests.log`）**

```text
 ✓ src/gate01.integration.test.ts (3 tests) 1160ms
 ✓ src/api02.integration.test.ts (5 tests) 1542ms
 ✓ src/agent09.integration.test.ts (4 tests) 2314ms
 ✓ src/workers/vision.test.ts (2 tests) 3472ms
 ✓ src/queue.test.ts (7 tests) 4171ms
 ✓ src/api03.integration.test.ts (8 tests) 3389ms
 ✓ src/db-p1.integration.test.ts (1 test) 5091ms
 ✓ src/media03.integration.test.ts (5 tests) 5078ms
 ✓ src/api04.integration.test.ts (7 tests) 5134ms
 ✓ src/api01.integration.test.ts (11 tests) 7578ms

 Test Files  28 passed | 1 skipped (29)
      Tests  138 passed | 4 skipped (142)
   Start at  13:47:49
   Duration  9.45s (tests 63%, import 34%, transform 2%, worker 1%)

EXIT_CODE=0
```

**真实输出（Testcontainers S1–S12，来自 `.tmp/workflow/dbp1-qa/api-tc-test.log`）**

```text
 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/qa01.testcontainers.test.ts (4 tests) 63913ms
   ✓ QA-01 AC4 Testcontainers S1–S12 integration & fault injection (4)
     ✓ 正常路径：178 页真实 PPTX 走完 S1–S12，对账精确、临时对象已清、I9/I10 非空成立 6885ms
     ✓ 故障注入 1（模型超时）：S8 抛出 TimeoutError 后自动降级为 degraded 讲义，I10 仍成立 39357ms
     ✓ 故障注入 2（额度/Token 熔断）：极低 monthlyTokenLimit 触发 TOKEN_BUDGET_EXCEEDED，受控降级且不超界 4009ms
     ✓ 故障注入 3（LibreOffice 不可用）：renderDocument 返回 failed 且保留已解析原页、不阻断 S1–S12 7964ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  13:48:20
   Duration  65.20s (tests 98%, import 2%)

EXIT_CODE=0
```

**判定**：PASS

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | `EXIT_CODE=0`；日志 `.tmp/workflow/dbp1-qa/pnpm-verify.log`。`$ eslint .` 通过；`$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck`（9/10 projects）通过；`pnpm -r test && vitest run`：`schema` 2/2 (85), `media` 8/8 (66), `db` 1 passed \| 2 skipped (38 passed \| 9 skipped, 未设 `DATABASE_URL` 默认跳过集成项，已于 AC2 全量实测 47/47), `docparse` 17/17 (192), `engine` 14/14 (207), `agent` 17/17 (149), `web` 32/32 (201), `eval` 6/6 (32), `api` 17 passed \| 12 skipped (83 passed \| 59 skipped, 已于 AC4 全量实测 28 passed/138 passed + TC 4/4), root scripts 14/14 (115)；`check:boundaries` 扫描 88 文件 0 违规；`check:strict` 根 tsconfig 无错误；`check:strict --negative` 4/4 探针（TS7006/TS18047/TS2532/TS2375）全部拦截。 |
| `pnpm schema:check` | PASS | `EXIT_CODE=0`；`全部 32 个 schema 一致`（日志 `.tmp/workflow/dbp1-qa/schema-check.log`）。 |
| `pnpm -r build` | PASS | `EXIT_CODE=0`；9 of 10 workspace projects（含 `schema/db/docparse/engine/media/agent/eval/web/api`）全部 ESM + DTS / Vite 构建成功（日志 `.tmp/workflow/dbp1-qa/build.log`）。 |
| 公开契约 & ADR-3 | PASS | `git diff packages/schema` 为空；`check:boundaries` 88 个文件 0 违规；HTTP API 返回的节点/边 ID 未改动。 |
| 无密钥入库 | PASS | 对 `0004_course_scoped_keys.sql`、`schema.ts`、`apps/api/src/routes/*.ts`（改动文件）与 `workers/{ingest,tts}.ts` 执行正则扫描，仅命中配置参数/变量名 `signedUrlSecret`，0 硬编码密钥。 |
| 冻结基线未篡改 | PASS | 验收结束重新计算 `.tmp/workflow/dbp1/manifest.json` 23 个文件 SHA-256：`bad=0`，`bundleSha256=4fc790df9a8b1cf5da6e5e0c30ea46dfdc471eb18bc3358dc8deffd1fc6a3c87`（`match=True`）；`git status -sb` 仅保留既有 4 个无关未跟踪文件与冻结文件，未修改源码/测试/规格，未执行 `git add`/`commit`/`reset`。 |

## 八、规格疑问（可选）

- 疑问：`examgraph.md` §3.8（第 503–525 行）表定义仍写着旧的单列主键（如 `nodes(id)`、`edges(id)`、`lectures(node_id)`、`diagrams([node_id, seq])`、`user_node_state([user_id, node_id])`），且未列出 `lectures`/`diagrams`/`audio_assets`/`user_node_state`/`learning_events` 新增的 `course_id` 列；本批次依 `.tmp/workflow/codex-ruling-3.md` §4 实现课程作用域复合键。
- 建议：维持 `public.audio_assets` 的 `PK (hash)` 与 `public.learning_events` 的 `PK (id, at)` 备注不变，将 `nodes`/`edges`/`lectures`/`diagrams`/`user_node_state` 主键与新增 `course_id` 列同步写入 `examgraph.md` §3.8（并注记 D6/DB-P1 裁决来源）。
- 需裁决方：项目负责人（涉及权威规格文件 `examgraph.md` 变更）。

## 九、结论摘要（不超过 5 行）

DB-P1 round 1 独立验收判定为 **PASS**：AC1–AC4 与 `pnpm verify` / `pnpm schema:check` / `pnpm -r build` 全部通过，冻结基线 23 文件哈希验收前后一致（`bad=0`），`packages/schema` 无变更。迁移回填、25 个现有及新建 `2028_02` 分区继承、12 项跨课 `23503` 外键拒绝、RLS 隔离、同账号双课程 D6 共享音频保护与 `deletion-verify` 全清均获真实 Postgres 与 Testcontainers 实证。另发现 2 处范围外验证脚本（`scripts/qa01-real-12min.ts:258`、`scripts/gate01-browser-verify.mjs:272-274`）缺少 `course_id` 条件导致同 ID 多课计数虚高（实测期望 1 得 2），建议在后续多课程基准运行前另开小修并同步评估 `examgraph.md` §3.8 文档更新及 `quiz_items` 手工题跨课同 ID 冲突。
