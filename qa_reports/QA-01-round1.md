# 验收报告 · QA-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | QA-01 |
| feature_title | Playwright 完整学习链路 E2E：§1.4 的 DoD 一条用例端到端覆盖，含刷新恢复与换设备恢复（含 Testcontainers S1–S12 与故障注入） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-26 / T11**（独立验收执行于 2026-12-27 00:05–00:12，UTC 2026-12-26 16:05–16:12） |
| 报告生成时间 | 2026-12-27 00:12 |
| 代码基线 | `HEAD dceecf7bfe802f7ff6c3e42c76163c4b27d90990` + 冻结清单 `.tmp/workflow/qa01-freeze/manifest.json`（43 文件 = 23 未变 + 20 项 QA-01 变更，`bundleSha256=0772b7ef9b4a5d436c4d62dcbd83fc4755f95aa6bc4c1081a7ba741b0e0bcac8`；`apps/api/src/server.ts` 已按裁决变更，`apps/api/src/workers/ingest.ts` 未变） |
| 验收方 | `QA-QA01-R1`（全新上下文独立验收子代理） |
| 判定 | **PASS**（附 P1 观察项 1 条与 P2 观察/改进项 5 条，详见第三、五、八节） |

> 依据书面裁决：`.tmp/workflow/codex-ruling-1.md` §4 与 `.tmp/workflow/codex-ruling-2.md` §裁决一/二/三。  
> **GATE-01 基线失效声明**：因 `apps/api/src/server.ts` 已变更（`13108c2a94394a0230c5467460eece02a073f07287e161b2ea6eecc42ea6305a`），GATE-01 Round 3 证据仅对应旧 bundle；后续 GATE-01 复验必须重新冻结并独立重跑（`codex-ruling-1.md` §4）。  
> **无关未跟踪文件排除**：`VERIFICATION.txt`、`docs/ROLLBACK-handoff-resolved.sh`、`docs/handoff-resolved.diff`、`docs/handoff-resolved.md`、`data/fixtures/annotation/track02-round4-*`、`docs/gate01-threshold-and-latency-review-2026-12-26.md`、`qa_reports/GATE-01-round{2,3}.md` 不属本批范围，本轮未改动。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `pnpm test:e2e` 在 `chromium`（19.9s）与 `webkit`（22.0s）双引擎实跑全过（`2 passed (48.3s)`，exit 0），未使用 `mock-api-server.mjs`；裁决二要求的 `signed-url.audio.test.ts`（2/2）、`ListenView.test.ts`（7/7）与 `ci-runtime.test.ts`（4/4）均通过，`.github/workflows/ci.yml` 已接入 `e2e` job（证据见第六节 AC1）。 |
| AC2 | PASS | 外部替身模式双引擎全程分别为 `19218 ms`（Chromium）与 `20689 ms`（WebKit），远低于 20 分钟；真实 DeepSeek 路径（零替身，既有产物核验）`firstLectureReadyMs=318736 ms`（5 分 18.74 秒 ≤ 12 分钟硬底线），`tokensReconciledExact=true`（781,713 tokens）。两模式已严格分开标明；但 `scripts/qa01-real-12min.ts:308` 将 §1.3 `< 6 分钟` 误用 `firstLectureReadyMs` 计算，实际 `totalDoneMs=423150 ms`（7 分 03.15 秒 > 6 分钟），且默认 runner 未接 `S10/S11`（证据见第六节 AC2）。 |
| AC3 | PASS | `$env:QA01_INJECT_FAIL='1'; pnpm test:e2e -- --project=chromium` 退出码 1，精准定位 `e2e/full-learning-journey.spec.ts:209:73`，产出有效 `trace.zip`（3,920,868 B、153 条目、含 4 个 `.trace`/3 个 `.network`/47 个资源与 screencast 帧）、真实渲染截图 `test-failed-1.png`（101,921 B，PNG 魔数有效且人工目视确认为完整学习页）与 `error-context.md`（18,388 B）（证据见第六节 AC3）。 |
| AC4 | PASS | `$env:EXAMGRAPH_TC_TEST='1'; pnpm --filter @examgraph/api exec vitest run src/qa01.testcontainers.test.ts` 在隔离 `postgres:16-alpine` 容器内 4/4 通过（65.01s，exit 0），覆盖 178 页真实 PPTX S1–S12 正常路径（D7 生命周期、12 个 `stageHashes`、`S5!==S7`、Token/TTS 账目精确一致、`tmp/jobs/<jobId>/` 清理、I9/I10）与 3 类故障注入（模型超时、额度熔断、LibreOffice 不可用）（证据见第六节 AC4；断言强化与 `public.nodes` 主键 P1 观察项见第三/五/八节）。 |

## 三、通过 / 失败原因

全部 AC（AC1–AC4）及批次附加检查达成硬性要求，总判定 `PASS`。以下按严重级别如实记录本次独立证伪审计发现的观察项与薄弱点（均不构成本轮 AC FAIL，须在后续批次立项处理或跟进）：

### P1 观察项 · `public.nodes` 全局主键跨课程/跨租户撞键（依 `codex-ruling-2.md` §裁决二留痕）
- **定位**：
  - `packages/db/src/schema.ts:147-164`：`public.nodes` 主键为全局 `primaryKey({ columns: [t.id] })`，而非 `(course_id, id)`；同类全局主键还包括 `public.edges`（`packages/db/src/schema.ts:166-190`）。
  - `packages/agent/src/stages/s3-nodes.ts:358-367`：`assignNodeId()` 生成课程内局部确定的 `n-<slugified-title>`。
  - `apps/api/src/workers/ingest.ts:1043-1048`：S7 直接执行 `insert into public.nodes(...)`，无课程前缀或复合键。
- **复现条件与影响**：不同用户或不同课程上传同一份 PPTX（无论并发或顺序执行），S7 会撞 `nodes_id_pk`，属于真实的多租户数据完整性缺陷。
- **测试隔离说明**：`apps/api/src/qa01.testcontainers.test.ts:213-218` 的 `afterEach` 删除用户仅属测试隔离措施，**不是产品修复**；`QA-01` 按裁决二未改动 `packages/db`，须另开 schema/迁移批次修复并一并审计 `edges` 等确定性 ID。

### P2 观察项 1 · `scripts/qa01-real-12min.ts` 中 `spec13Within6MinRef` 指标口径有误
- **定位**：`scripts/qa01-real-12min.ts:308`：
  `spec13Within6MinRef: firstLectureReadyMs !== null && firstLectureReadyMs <= SIX_MIN_MS`
- **期望**：按 `examgraph.md §1.3`（第 93 行），`< 6 分钟（待实测）` 指标名为「完整导入（200 张 PPTX）」，应按 `totalDoneMs <= 360000` 记录；首篇讲义另对应 `§1.3`「首屏讲义可用：图谱就绪后 15 s 内」。
- **实际**：`summary.json` 显示 `spec13Within6MinRef: true`，但实际 `totalDoneMs = 423150 ms`（7 分 03.15 秒，**超过 6 分钟**）。而 `firstLectureReadyMs = 318736 ms`（5 分 18.74 秒）满足 AC2 硬底线（≤ 12 分钟），且距 S7 图谱就绪 `308386 ms` 仅 `10350 ms`（10.35 s ≤ 15 s）。

### P2 观察项 2 · 生产默认 `createDefaultIngestJobRunner` 未接线 `S10`/`S11`
- **定位**：`apps/api/src/server.ts:424-436` 未向 `runCourseIngestJob` 传入 `onS10` / `onS11`。
- **实际**：真实 12 分钟运行日志 `sse-events.log` 与 `summary.json` 中 `s10Status = "skipped_unconfigured"`、`s11Status = "skipped_unconfigured"`、`monthlyChars = 0`、`diagramCount = 0`（`lectureCount = 5`、`quizCount = 9`）。E2E（`e2e/qa01-api-server.ts:187-216`）与 Testcontainers 正常路径（`apps/api/src/qa01.testcontainers.test.ts:250-285`）均显式传入了 `onS10`/`onS11` 以完成全阶段验证。同时真实路径 `S4` 产生告警 `"S4 跨章输入 token 为章内输入的 73.5%，超过 60% 上限"`（属 GATE-01 关注范畴，未改阈值）。

### P2 观察项 3 · `qa01.testcontainers.test.ts` 局部断言强度与 `renderDocument` 接线边界
- `apps/api/src/qa01.testcontainers.test.ts:339-355`：I9 `for (const reqNodeId of requiredNodeIds)` 循环前缺少 `expect(requiredNodeIds.length).toBeGreaterThan(0)` 守卫（若某次图谱判定 0 个 `required` 节点会空转通过）。
- `apps/api/src/qa01.testcontainers.test.ts:179-185`：`assertI10` 中原页兜底 SQL 仅检查同课程存在任意 `public.doc_pages` 行，未校验该节点自身 `evidence` 对应页码存在；且故障注入 1–3 未传 `onS10`/`onS11`。
- `apps/api/src/qa01.testcontainers.test.ts:414-415`：额度熔断用例使用 `w.includes('降级') || w.includes('TOKEN_BUDGET_EXCEEDED')` 析取判断，且未校验 `monthly.tokens` 的上界仅允单次在途超额。
- `apps/api/src/qa01.testcontainers.test.ts:443-474` 与 `apps/api/src/workers/ingest.ts`：经全文检索，`renderDocument` 在生产代码 `apps/api/src/` 中尚未被 `ingest.ts` 调用（`ingest.ts:720,737` 直接置 `layoutMismatch: false`）。因此故障注入 3 验证的是 `renderDocument` 独立调用降级 + `runCourseIngestJob` 在无渲染产物下仍能完成 S1–S12。

### P2 观察项 4 · `e2e/full-learning-journey.spec.ts` 局部断言可收紧
- 第 218–222 行：点击播放后检查 `error === null` 与 `listen-media-error` 计数为 0，未显式等待 `currentTime > 0` 或校验 `<audio src>` 以 `/api/v1/audio-files/` 开头。
- 第 279 行：断言 `pAfter > pBefore`（本轮实测双引擎均为 `0.25 → 0.85`），未显式断言黄/绿区间阈值或 UI 颜色标签。
- 第 284 行：重排后跳转 `/plan` 仅断言 `expected-bar` 可见，未校验重排前后任务数/完成状态变化；第 299 行 `ctx2` 仅核对 `/setup` 的 `scope-text`（`done` 与 `pAfter` 恢复已在 `ctx3` 与 API `/state` 核对）。
- 第 258 行：自检题 `if ((await selfcheckSection.count()) > 0)` 为条件执行分支。

### P2 观察项 5 · 裁决二变异检查独立性说明
- `codex-ruling-2.md` §裁决一第 5 条要求开发方实跑 6 类签名音频变异检查留证。本独立验收方严格遵守只读权限（严禁改源码/测试），**未在验收过程中向源码注入变异**；已直接审阅 `signed-url.ts`、`tts.ts`、`server.ts`、`ListenView.vue`、`client.ts` 实现并独立实跑回归测试（`signed-url.audio.test.ts` 2/2、`ListenView.test.ts` 7/7、真实 WebKit E2E）。若负责人要求验收报告归档变异运行日志，需在后续补核开发侧变异证据或授权沙盒复跑。

### 裁决三要求的四项说明汇总
1. **冻结文件与哈希**：20 项 QA-01 变更文件中包含裁决三批准的 5 个生产文件（哈希见第七节表）及对应测试/E2E/CI/锁文件；43/43 项与 `qa01-freeze/manifest.json` 完全一致，`bundleSha256=0772b7ef9b4a5d436c4d62dcbd83fc4755f95aa6bc4c1081a7ba741b0e0bcac8`。
2. **为何这 5 个文件是 AC1 必需**：WebKit 拒绝 `fetchAuthenticatedBlob()` + `URL.createObjectURL()` 播放 MP3（`MEDIA_ERR_SRC_NOT_SUPPORTED`），直接阻断双引擎 E2E 通过；按裁决一方案 A 新增短期 HMAC 签名直链（同时覆盖 `stream` 与 `chunk`）并在 `server.ts` 注入 `signedUrlSecret`、`ListenView.vue` 优先使用签名 URL 并保留 blob 回退，`packages/schema`/`packages/db`/`packages/engine`/`packages/docparse` 均未改动。
3. **签名路径与回退路径测试/变异证据**：已独立实跑 `signed-url.audio.test.ts`（2/2）、`ListenView.test.ts`（7/7）及双引擎 `pnpm test:e2e`（WebKit 真浏览器播控通过）；未执行只读禁止的源码变异操作（见 P2 观察项 5）。
4. **数据库主键 P1 观察项**：已单列于本节首条，说明复现条件、约束、`afterEach` 仅作测试隔离及待另批处理。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Docker 29.10.2
# 前提：本地测试 Postgres 监听 localhost:15432（库 examgraph，用户 examgraph，凭据见本地环境变量）
cd H:/ExamGraph

# 0. 安装一致性（离线冻结锁文件）
pnpm install --frozen-lockfile --offline

# 1. AC1：双引擎 E2E + 签名音频回归 + CI 兼容测试
$env:DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm test:e2e

$env:EXAMGRAPH_PG_TEST = '1'
pnpm --filter @examgraph/api exec vitest run src/signed-url.audio.test.ts
pnpm --filter @examgraph/web exec vitest run src/components/learn/ListenView.test.ts
pnpm exec vitest run scripts/ci-runtime.test.ts

# 2. AC2：核验双引擎替身计时（test-results/qa01/timings-{chromium,webkit}.json）
#    与真实路径实测（.tmp/workflow/qa01-real-12min/summary.json、sse-events.log、exam-text.txt）
#    注意：重跑真实路径会调用线上 DeepSeek API 并消耗 Token：
#    pnpm exec tsx scripts/qa01-real-12min.ts

# 3. AC3：故意破坏一步以产生 trace.zip 与截图（勿覆盖 .tmp/workflow/qa01-ac3-trace/）
$env:QA01_INJECT_FAIL = '1'
pnpm test:e2e -- --project=chromium

# 4. AC4：Testcontainers 隔离 Postgres 下的 S1–S12 与 3 类故障注入
$env:EXAMGRAPH_TC_TEST = '1'
pnpm --filter @examgraph/api exec vitest run src/qa01.testcontainers.test.ts

# 5. 附加检查：全量 verify、schema 校验与全包构建
Remove-Item Env:QA01_INJECT_FAIL -ErrorAction SilentlyContinue
pnpm verify
pnpm schema:check
pnpm -r build
```

**复现稳定性**：本轮执行 1 次全部确定性通过（AC3 确定性退出 1 并生成完整 trace/screenshot）。

**最小复现数据**：
- `data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`（803,767 B，SHA-256 `f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e`）
- `data/presets/tcpip-routing-2026/graph.json#exams[0..4]`（真题文本 SHA-256 `d6da8d8752216a67cd99279b34c776fcd121f800355f81215aa77292bb31fd50`）

## 五、解决方案

本批 AC1–AC4 均判定 `PASS`，无需为 `QA-01` 本批打回修复；针对第三节识别的 P1 与 P2 观察项，建议在后续独立批次执行以下可落地整改：

**后续方案 A · 修复 `public.nodes` / `public.edges` 全局主键碰撞（P1，单独立项）**
- 改动文件：`packages/db/src/schema.ts`、`packages/db/drizzle/` 新迁移脚本、`apps/api/src/workers/ingest.ts`、涉及 `node_id` 外键的 `public.lectures` / `public.diagrams` / `public.audio_assets` / `public.quiz_items` 及关联查询。
- 改动内容：将 `nodes`/`edges` 主键改为 `(course_id, id)` 复合主键（或生成带 `courseId` 前缀/随机域的全局唯一 ID），并同步审计 `lectures`、`diagrams`、`audio_assets`、`edges` 等所有确定性 ID 写入点。
- 回归风险：属 schema 破坏性变更（按 `AGENTS.md §6` 必须先获负责人批准），须配套数据迁移与全量 PG 集成测试。
- 预计工作量：4–8 小时；复跑清单：全部 `@examgraph/db` / `@examgraph/api` PG 集成测试与 `QA-01 AC4`（移除 `afterEach` 依赖后增加双课程同 PPTX 并发/顺序用例）。

**后续方案 B · 修正 `scripts/qa01-real-12min.ts` 中 `spec13Within6MinRef` 口径（P2）**
- 改动文件：`scripts/qa01-real-12min.ts:308`
- 改动内容：改为分别输出 `spec13FullImportWithin6MinRef: totalDoneMs !== null && totalDoneMs <= SIX_MIN_MS` 与 `spec13FirstLectureAfterGraphWithin15sRef: graphReadyMs !== null && firstLectureReadyMs !== null && firstLectureReadyMs - graphReadyMs <= 15_000`，消除将 `firstLectureReadyMs` 误标为完整导入参考线的歧义。
- 回归风险：仅影响脚本汇总 JSON 字段；预计工作量：0.2 小时；复跑清单：核对脚本输出 JSON 或单测。

**后续方案 C · 默认生产 runner 接线 `S10`/`S11` 与 `S1 renderDocument` 及强化测试断言（P2）**
- 改动文件：`apps/api/src/server.ts`（`createDefaultIngestJobRunner`）、`apps/api/src/workers/ingest.ts`、`apps/api/src/qa01.testcontainers.test.ts`、`e2e/full-learning-journey.spec.ts`。
- 改动内容：在 `server.ts` 配置 TTS/图表客户端时接入 `onS10`/`onS11`；将 `renderDocument` 接入 S1 降级分支；在 `qa01.testcontainers.test.ts` 增加 `expect(requiredNodeIds.length).toBeGreaterThan(0)`、逐节点 `evidence` 页码校验、显式 `TOKEN_BUDGET_EXCEEDED` 断言与上界检查；在 E2E 增加 `audio.src` 签名 URL 前缀及 `pAfter >= 0.4` / 重排前后任务差异断言。
- 回归风险：修改 `server.ts`/`ingest.ts` 会使既有 `GATE-01` 基线失效，需重新冻结；预计工作量：4 小时；复跑清单：`QA-01 AC1/AC2/AC4` 与 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令**
```powershell
cd H:/ExamGraph
$env:DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm test:e2e

$env:EXAMGRAPH_PG_TEST = '1'
pnpm --filter @examgraph/api exec vitest run src/signed-url.audio.test.ts
pnpm --filter @examgraph/web exec vitest run src/components/learn/ListenView.test.ts
pnpm exec vitest run scripts/ci-runtime.test.ts
```

**真实输出（`pnpm test:e2e`）**
```text
$ pnpm --filter @examgraph/web exec playwright test -c ../../playwright.config.ts
[WebServer] $ vite "--host" "127.0.0.1" "--port" "4399" "--strictPort"

Running 2 tests using 1 worker

  ok 1 [chromium] › ..\..\e2e\full-learning-journey.spec.ts:31:1 › QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复） (19.9s)
  ok 2 [webkit] › ..\..\e2e\full-learning-journey.spec.ts:31:1 › QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复） (22.0s)

  2 passed (48.3s)
EXIT_E2E=0
```

**真实输出（签名音频与 CI 回归测试）**
```text
=== signed-url.audio.test.ts ===

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/signed-url.audio.test.ts (2 tests) 307ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  00:06:37
   Duration  1.26s (import 62%, tests 27%, transform 11%)

EXIT_SIGNED_AUDIO=0
=== ListenView.test.ts ===

 RUN  v5.1.2 H:/ExamGraph/apps/web

 ✓ src/components/learn/ListenView.test.ts (7 tests) 90ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  00:06:39
   Duration  953ms (environment 70%, import 13%, tests 11%, transform 5%)

EXIT_LISTEN_VIEW=0
=== ci-runtime.test.ts ===

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/ci-runtime.test.ts (4 tests) 4ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  00:06:41
   Duration  311ms (import 91%, transform 5%, worker 2%, tests 2%)

EXIT_CI_RUNTIME=0
```

**代码核查摘录**：
- `e2e/qa01-api-server.ts` / `e2e/qa01-external-stubs.ts` / `playwright.config.ts` / `e2e/full-learning-journey.spec.ts`：扫描 `mock-api-server` 命中 0 处；后端走真实 `buildServer` + `Pool(DATABASE_URL)` + Drizzle 迁移 + `runCourseIngestJob` + `PgLedger` + SSE + `enqueueAudioBatch` + `enqueueDiagramBatch` + `generateQuizForNode`；替身仅位于外部 LLM/TTS 边界。
- `apps/api/src/signed-url.ts:59,140`：PDF 令牌要求 `kind === undefined`，音频令牌要求 `kind === 'audio'`，互斥隔离；不含 `storageKey`。
- `apps/api/src/workers/tts.ts:1250-1379`：已鉴权 `GET /api/v1/courses/:id/audio/:nodeId/play-url` 下发 `{ url, expiresAt }`；公开 `GET /api/v1/audio-files/:token` 校验签名与过期、`isCourseDeleted`、`course_deletions`、`user_deletions`、`sendAudioWithRange(..., remainingTtl)`（206/416/头与 TTL 缓存上限）；保留 Bearer `/stream` 与 `/chunks/:index`。
- `apps/api/src/server.ts:255`：仅向 `registerAudioRoutes` 注入 `signedUrlSecret`。
- `apps/web/src/components/learn/ListenView.vue:239-262`：`stream` 与 `chunk` 均优先调用 `getAudioPlayUrl`，失败/缺失时回退 `fetchAuthenticatedBlob`。
- `.github/workflows/ci.yml:68-107`：`e2e` job 在 `push` 到 `[main, master, dev]` 触发，含 `postgres:16-alpine`、`playwright install --with-deps chromium webkit`、`pnpm test:e2e` 与 artifact 上传。

**判定**：`PASS`

---

### AC2

**执行命令（替身模式核对：取自本轮 `pnpm test:e2e` 新产出的 `test-results/qa01/`）**
```powershell
cd H:/ExamGraph
Get-Content test-results/qa01/timings-chromium.json -Encoding utf8
Get-Content test-results/qa01/timings-webkit.json -Encoding utf8
# 并解析 test-results/qa01/sse-chromium.log 与 sse-webkit.log（Node 校验事件计数与先后顺序）
```

**真实输出（外部替身模式 `mode: "external-stub"`）**
```text
{
  "mode": "external-stub",
  "browser": "chromium",
  "courseId": "c_168a202d-a823-453e-bf9d-c3c8e342410f",
  "jobId": "j_4abaa4b3-4ddf-4f52-a489-821cd274c3d4",
  "pptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
  "firstNodeId": "n-tcp-ip-concepts-and-ip-routing-1-8",
  "pBefore": 0.25,
  "pAfter": 0.85,
  "uploadAcceptedMs": 2349,
  "graphReadyMs": 6064,
  "bannerVisibleMs": 6238,
  "firstLectureReadyMs": 6117,
  "totalDoneMs": 14211,
  "learningCompleteMs": 17711,
  "recoveryCompleteMs": 19218,
  "ciWithin20Min": true,
  "stubWithin12Min": true
}
{
  "mode": "external-stub",
  "browser": "webkit",
  "courseId": "c_6f19b691-17a0-4c5f-a398-ba0fe134d4ff",
  "jobId": "j_53b1bd58-8c19-4249-b2d5-60a749453914",
  "pptxSha256": "f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e",
  "firstNodeId": "n-tcp-ip-concepts-and-ip-routing-1-8",
  "pBefore": 0.25,
  "pAfter": 0.85,
  "uploadAcceptedMs": 2211,
  "graphReadyMs": 5660,
  "bannerVisibleMs": 5783,
  "firstLectureReadyMs": 5767,
  "totalDoneMs": 12384,
  "learningCompleteMs": 18461,
  "recoveryCompleteMs": 20689,
  "ciWithin20Min": true,
  "stubWithin12Min": true
}
=== chromium SSE counts: { stage: 12, checkpoint: 12, node_added: 24, asset_ready: 24, done: 1 }
[+6064ms] checkpoint S7 degraded=false
[+6117ms] asset_ready lecture nodeId=n-tcp-ip-concepts-and-ip-routing-1-8
[+14079ms] checkpoint S12 degraded=false
[+14079ms] done {"edges":21,"nodes":24,"steps":12,"lectures":24,"s10Status":"completed","s11Status":"completed","diagramCount":24,"sampledChapterIds":["ch1","ch2","ch3"],"diagnosticQuizCount":9}
=== webkit SSE counts: { stage: 12, checkpoint: 12, node_added: 24, asset_ready: 24, done: 1 }
[+5660ms] checkpoint S7 degraded=false
[+5767ms] asset_ready lecture nodeId=n-tcp-ip-concepts-and-ip-routing-1-8
[+11992ms] checkpoint S12 degraded=false
[+11992ms] done {"edges":21,"nodes":24,"steps":12,"lectures":24,"s10Status":"completed","s11Status":"completed","diagramCount":24,"sampledChapterIds":["ch1","ch2","ch3"],"diagnosticQuizCount":9}
```
注：用时含 3 道随堂练习（`pBefore=0.25 → pAfter=0.85`）、标记完成、重排跳转 `/plan`、重启浏览器上下文（`ctx2`）以及无本地缓存空白第二设备（`ctx3`）核对服务端 `/plan`、`/setup` 与 `/state`（`e2e/full-learning-journey.spec.ts:230-326`）。

**执行命令（真实模型路径 `mode: "real-provider"` 独立复算核验：读取既有 `.tmp/workflow/qa01-real-12min/`，未重跑线上 API）**
```powershell
cd H:/ExamGraph
Get-Content .tmp/workflow/qa01-real-12min/summary.json -Encoding utf8
# 并以 Node 独立重算 PPTX SHA-256、真题文本 SHA-256 及解析 sse-events.log 全部关键事件时间戳
```

**真实输出（真实模型路径 `deepseek:deepseek-flash`, `effort=high`, `S4_CROSS_MODE=top5`）**
```text
pptxBytes: 803767 pptxSha: f5ed56b9e275a2c1b28a57208f1734bc34c6cbe4011f9e21a8a3a72030dfd89e
examSha_computed: d6da8d8752216a67cd99279b34c776fcd121f800355f81215aa77292bb31fd50 examFile_matches: true
sse_total_lines: 352
sse_event_counts: { stage: 12, checkpoint: 12, node_added: 46, asset_ready: 5, done: 1 }
#1 [+3605ms] stage {"stage":"S1"}
#2 [+4110ms] checkpoint step=S1 degraded=false prompt=0 completion=0
#4 [+9643ms] checkpoint step=S2 degraded=false prompt=3008 completion=1539
#52 [+73860ms] checkpoint step=S3 degraded=false prompt=288226 completion=62003
#54 [+305904ms] checkpoint step=S4 degraded=false prompt=323010 completion=143820
#56 [+306038ms] checkpoint step=S5 degraded=false prompt=323010 completion=143820
#58 [+308170ms] checkpoint step=S6 degraded=false prompt=358269 completion=144463
#60 [+308386ms] checkpoint step=S7 degraded=false prompt=358269 completion=144463
#61 [+308386ms] stage {"stage":"S8"}
#62 [+318736ms] asset_ready kind=lecture nodeId=n-bridges-and-layer-2-switches url=/api/v1/courses/c_e903ceb0-1525-46cf-9893-0bce05083eb3/lectures/n-bridges-and-layer-2-switches
#63 [+337617ms] asset_ready kind=lecture nodeId=n-slow-convergence-and-distance-vector-fixes url=/api/v1/courses/c_e903ceb0-1525-46cf-9893-0bce05083eb3/lectures/n-slow-convergence-and-distance-vector-fixes
#64 [+354604ms] asset_ready kind=lecture nodeId=n-addressing-and-encapsulation url=/api/v1/courses/c_e903ceb0-1525-46cf-9893-0bce05083eb3/lectures/n-addressing-and-encapsulation
#65 [+369131ms] asset_ready kind=lecture nodeId=n-link-state-routing-and-autonomous-systems url=/api/v1/courses/c_e903ceb0-1525-46cf-9893-0bce05083eb3/lectures/n-link-state-routing-and-autonomous-systems
#66 [+388649ms] asset_ready kind=lecture nodeId=n-static-and-dynamic-routing url=/api/v1/courses/c_e903ceb0-1525-46cf-9893-0bce05083eb3/lectures/n-static-and-dynamic-routing
#67 [+388649ms] checkpoint step=S8 degraded=false prompt=440065 completion=166515
#69 [+423095ms] checkpoint step=S9 degraded=false prompt=608020 completion=173693
#71 [+423095ms] checkpoint step=S10 degraded=false prompt=608020 completion=173693
#73 [+423095ms] checkpoint step=S11 degraded=false prompt=608020 completion=173693
#75 [+423150ms] checkpoint step=S12 degraded=false prompt=608020 completion=173693
#76 [+423150ms] done {"courseId":"c_e903ceb0-1525-46cf-9893-0bce05083eb3","cost":{"chars":0,"tokens":781713},"stats":{"edges":91,"nodes":46,"steps":12,"lectures":5,"s10Status":"skipped_unconfigured","s11Status":"skipped_unconfigured","diagramCount":0,"sampledChapterIds":["ch1","ch2","ch3"],"diagnosticQuizCount":9}}
```
汇总对账（`summary.json`）：
- `uploadAcceptedMs = 1699`，`graphReadyMs = 308386`（5 分 08.39 秒），`firstLectureReadyMs = 318736`（5 分 18.74 秒，**≤ 12 分钟**；图谱就绪后 10.35 秒 ≤ §1.3 的 15 秒），`firstLectureHttpStatus = 200`，`totalDoneMs = 423150`（7 分 03.15 秒，**> §1.3 完整导入参考线 6 分钟**；脚本 `spec13Within6MinRef` 误用 `firstLectureReadyMs` 计算为 `true`，见 P2 观察项 1）。
- `608020 + 173693 = 781713`；`doneCostTokens = ledgerTokens = monthlyTokens = 781713`，`tokensReconciledExact = true`；`doneCostChars = monthlyChars = 0`（默认 runner 未接 `S10/S11`，见 P2 观察项 2）。
- `S4` 告警原文：`"S4 跨章输入 token 为章内输入的 73.5%，超过 60% 上限"`。

**判定**：`PASS`

---

### AC3

**执行命令**
```powershell
cd H:/ExamGraph
$env:DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:QA01_INJECT_FAIL = '1'
pnpm test:e2e -- --project=chromium
```

**真实输出（stdout/stderr + 产物校验）**
```text
Running 1 test using 1 worker

  x  1 [chromium] › ..\..\e2e\full-learning-journey.spec.ts:31:1 › QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复） (20.7s)


  1) [chromium] › ..\..\e2e\full-learning-journey.spec.ts:31:1 › QA-01 §1.4 完整学习链路（上传 ≥60 页真实 PPTX + 真题 → 计划 → 讲义/听讲/图表/3题练习 → 完成与重排 → 刷新与第二设备恢复） 

    Error: expect(locator).toBeVisible() failed

    Locator: getByTestId('qa01-deliberate-missing-element')
    Expected: visible
    Timeout: 3000ms
    Error: element(s) not found

    Call log:
      - Expect "toBeVisible" getByTestId('qa01-deliberate-missing-element') with timeout 3000ms
      - waiting for getByTestId('qa01-deliberate-missing-element')

      207 |     // AC3 故意破坏一步以证明失败时产出 trace 与截图
      208 |     if (process.env['QA01_INJECT_FAIL'] === '1') {
    > 209 |       await expect(page.getByTestId('qa01-deliberate-missing-element')).toBeVisible({ timeout: 3000 });
          |                                                                         ^

    attachment #1: screenshot (image/png)
    ..\..\test-results\qa01\full-learning-journey-QA-0-11818-表-3题练习-→-完成与重排-→-刷新与第二设备恢复）-chromium\test-failed-1.png

    Error Context: ..\..\test-results\qa01\full-learning-journey-QA-0-11818-表-3题练习-→-完成与重排-→-刷新与第二设备恢复）-chromium\error-context.md

    attachment #3: trace (application/zip)
    ..\..\test-results\qa01\full-learning-journey-QA-0-11818-表-3题练习-→-完成与重排-→-刷新与第二设备恢复）-chromium\trace.zip

  1 failed
EXIT_AC3=1
DIR=H:\ExamGraph\test-results\qa01\full-learning-journey-QA-0-11818-表-3题练习-→-完成与重排-→-刷新与第二设备恢复）-chromium
TRACE_BYTES=3920868
PNG_BYTES=101921
CTX_BYTES=18388
PNG_MAGIC=89-50-4E-47-0D-0A-1A-0A
ZIP_ENTRY_COUNT=153
TRACE_FILES=4 NETWORK_FILES=3 RESOURCE_FILES=47 SCREENSHOT_RESOURCES=0
```
另核验 `trace.zip` 内含 `test.trace`（37,901 B）、`1-trace.trace`（1,240,882 B）、`1-trace.network`（1,061,548 B）、`2-trace.trace`（4,884 B）、`attachments/e6e509c3...`（101,921 B 截图）、`attachments/32f1cae1...`（18,388 B error-context）及多张 `screencast/*.jpeg` 连续帧；已直接打开 `test-failed-1.png` 目视确认清晰呈现完整学习页（标题 `TCP/IP: Concepts and IP Routing (1-8)`、五视图标签、听讲播控 `00:00 / 00:22`、字幕列表、右栏证据/真题/术语表），可直接定位失败现场。既有 `.tmp/workflow/qa01-ac3-trace/` 与 `.tmp/workflow/qa01-e2e-pass/` 均未被覆盖。

**判定**：`PASS`

---

### AC4

**执行命令**
```powershell
cd H:/ExamGraph
$env:EXAMGRAPH_TC_TEST = '1'
pnpm --filter @examgraph/api exec vitest run src/qa01.testcontainers.test.ts
```

**真实输出**
```text
 RUN  v5.1.2 H:/ExamGraph/apps/api

 ✓ src/qa01.testcontainers.test.ts (4 tests) 63754ms
   ✓ QA-01 AC4 Testcontainers S1–S12 integration & fault injection (4)
     ✓ 正常路径：178 页真实 PPTX 走完 S1–S12，对账精确、临时对象已清、I9/I10 非空成立 7293ms
     ✓ 故障注入 1（模型超时）：S8 抛出 TimeoutError 后自动降级为 degraded 讲义，I10 仍成立 39502ms
     ✓ 故障注入 2（额度/Token 熔断）：极低 monthlyTokenLimit 触发 TOKEN_BUDGET_EXCEEDED，受控降级且不超界 3721ms
     ✓ 故障注入 3（LibreOffice 不可用）：renderDocument 返回 failed 且保留已解析原页、不阻断 S1–S12 7590ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  00:07:04
   Duration  65.01s (tests 98%, import 1%)

EXIT_TC=0
```
代码核验确认 4 条用例覆盖：S7 后父任务保持 `running` / S12 后唯一 `done` 事件、12 键 `stageHashes` 且 `S5.inputSha256 !== S7.inputSha256`、`api.monthly_usage` 的 Token 与 TTS 字符数精确对账、`tmp/jobs/<jobId>/` 清理且保留原件、I9/I10 检查，以及模型超时、Token 额度熔断（500）、LibreOffice 不可用 3 类注入。断言强度薄弱点与 `renderDocument` 未接入 `ingest.ts` 的现状已在第三节如实记录；`public.nodes` 全局主键问题已按裁决二单列为 P1 观察项。

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 独立实跑退出码 `0`（详见下方原文摘录）；`eslint .`、`tsc --noEmit` + 全工作区 typecheck、全包 test、`check:boundaries`（88 文件 0 违规）、`check:strict`、`check:strict --negative`（4/4 探针命中）全过。跳过项如实披露：`packages/db` `migration.test.ts`（6 skipped）与 `apps/api` 11 个集成测试文件（58 skipped，因默认 `pnpm verify` 未设 `EXAMGRAPH_PG_TEST=1` / `EXAMGRAPH_TC_TEST=1` 且 `:5432` 未可达；其中 `signed-url.audio.test.ts` 与 `qa01.testcontainers.test.ts` 已在 AC1/AC4 独立全跑）。 |
| `pnpm schema:check` | PASS | `全部 32 个 schema 一致`，`EXIT_SCHEMA_CHECK=0`。 |
| `pnpm -r build` | PASS | `Scope: 9 of 10 workspace projects`，全部构建完成（含 `apps/web` 与 `apps/api`），`EXIT_BUILD=0`。 |
| 依赖审批与冻结锁文件 | PASS | `docs/upstream-reuse.md:64` 已记录 `testcontainers@11.11.0` 与 `@testcontainers/postgresql@11.11.0`（MIT，兼容 Node `>=22.12.0 <23.0.0`）；`package.json` 确认 `root deps: []`，二者仅位于 root `devDependencies`（`pnpm-lock.yaml:17-19,47-49`），子包均无引用；`pnpm-workspace.yaml:4-9` 中 `cpu-features: false`、`protobufjs: false`、`ssh2: false`；`pnpm install --frozen-lockfile --offline` 返回 `Already up to date`，`EXIT_LOCKFILE=0`。 |
| 未扩围包与公开契约 | PASS | `git status -sb packages/schema packages/db packages/engine packages/docparse` 均无任何改动；`AudioAsset` 等公开 schema 未改；`server.ts` 变更仅含 `top5` 基线清理后的 `createDefaultIngestJobRunner` 与 `signedUrlSecret` 1 行注入（`git diff` 核验）；`ingest.ts` 相对 `qa01-baseline` 未改动。 |
| 密钥扫描 | PASS | 扫描 20 个 QA-01 变更文件，硬编码密钥/私钥命中 0 处；`mock-api-server` 命中 0 处；未打印 `.env.local` 任何密钥或凭据。 |
| 冻结包完整性（前/后） | PASS | 验收前与验收后各核对 1 次：43/43 文件字节数与 SHA-256 全部一致，相对 `qa01-baseline` 分类（23 `unchanged` + 1 `modified` + 19 `added`）错配 0 处，**前后 `bundleSha256` 均为 `0772b7ef9b4a5d436c4d62dcbd83fc4755f95aa6bc4c1081a7ba741b0e0bcac8`**（按 `path:sha256` 以 `\n` 连接求 SHA-256 精确匹配）。 |

**`pnpm verify` 关键原文输出**
```text
packages/schema test:  Test Files  2 passed (2) | Tests  85 passed (85)
packages/media test:  Test Files  8 passed (8) | Tests  66 passed (66)
packages/db test:  ↓ src/__tests__/migration.test.ts (6 tests | 6 skipped)
packages/db test:  Test Files  1 passed | 1 skipped (2) | Tests  38 passed | 6 skipped (44)
packages/docparse test:  Test Files  17 passed (17) | Tests  192 passed (192)
packages/engine test:  Test Files  14 passed (14) | Tests  207 passed (207)
packages/agent test:  Test Files  17 passed (17) | Tests  149 passed (149)
apps/web test:  Test Files  32 passed (32) | Tests  201 passed (201)
packages/eval test:  Test Files  6 passed (6) | Tests  32 passed (32)
apps/api test:  ↓ src/queue.test.ts (7 tests | 7 skipped)
apps/api test:  ↓ src/gate01.integration.test.ts (3 tests | 3 skipped)
apps/api test:  ✓ src/signed-url.audio.test.ts (2 tests | 1 skipped) 6ms
apps/api test:  ↓ src/agent09.integration.test.ts (4 tests | 4 skipped)
apps/api test:  ↓ src/api02.integration.test.ts (5 tests | 5 skipped)
apps/api test:  ↓ src/api01.integration.test.ts (11 tests | 11 skipped)
apps/api test:  ↓ src/api03.integration.test.ts (8 tests | 8 skipped)
apps/api test:  ↓ src/api04.integration.test.ts (7 tests | 7 skipped)
apps/api test:  ↓ src/gate02-batch.integration.test.ts (1 test | 1 skipped)
apps/api test:  ↓ src/media03.integration.test.ts (5 tests | 5 skipped)
apps/api test:  ↓ src/web15.integration.test.ts (2 tests | 2 skipped)
apps/api test:  ↓ src/qa01.testcontainers.test.ts (4 tests | 4 skipped)
apps/api test:  Test Files  17 passed | 11 skipped (28)
apps/api test:       Tests  83 passed | 58 skipped (141)
root vitest:  Test Files  14 passed (14) | Tests  115 passed (115)
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 32 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
EXIT_VERIFY=0
```

**冻结清单中的 5 个音频修复生产文件 SHA-256（裁决三）**：
- `apps/api/src/signed-url.ts`：`6f453717510f0603c671695727cb3ff1c63bbac86c997b5dfa3fcf6b94c8dcdf`（5,225 B）
- `apps/api/src/workers/tts.ts`：`3db2c8612eab61a9cbbb5a4c4badf4763a0681d933243888d9158156760b8424`（55,506 B）
- `apps/api/src/server.ts`：`13108c2a94394a0230c5467460eece02a073f07287e161b2ea6eecc42ea6305a`（17,209 B）
- `apps/web/src/components/learn/ListenView.vue`：`1f2229d029c9c6656e6ffd886f32ef137d5a007f83984a6c946110456d3a3b88`（26,589 B）
- `apps/web/src/api/client.ts`：`a35878a3f53c0ac6e6b176526dc7ddd22d569019121ee3f893dee46a5dc16e91`（30,402 B）

**验收后冻结一致性核验原文**：
```text
POST_CHECK files_all_match: true count: 43
POST_CHECK expected_bundleSha256: 0772b7ef9b4a5d436c4d62dcbd83fc4755f95aa6bc4c1081a7ba741b0e0bcac8
POST_CHECK actual_bundleSha256:   0772b7ef9b4a5d436c4d62dcbd83fc4755f95aa6bc4c1081a7ba741b0e0bcac8
POST_CHECK bundle_exact_match: true
```

## 八、规格疑问（可选）

- 疑问 1：`examgraph.md §10.2` 第 5 项将 `e2e` job 描述为 `Playwright 完整链路 + Lighthouse（首屏 LCP < 2.5 s）+ axe 无障碍扫描`，但 `feature_list.json` `QA-01` AC1–AC4 未包含 Lighthouse 与 axe 门禁，`.github/workflows/ci.yml` 的 `e2e` job 目前仅运行 Playwright。
- 建议：明确 Lighthouse 与 axe 是否归入后续独立任务（或补充 QA-01 后续项），避免发布前口径不一致。
- 需裁决方：项目负责人。
- 疑问 2：`examgraph.md §1.3`「完整导入（200 张 PPTX）< 6 分钟（待实测）」与实测 `178` 页真实路径 `totalDoneMs = 423150 ms`（7 分 03.15 秒）存在差距，而 `§1.4` 首篇讲义可用（5 分 18.74 秒）远低于 12 分钟底线；同时 `§10.1` 的 `S1–S12` 在默认生产 runner 中尚未接线 `S10/S11` 与 `S1 renderDocument`。
- 建议：以实测校准 `§1.3` 参考假设或拆批优化 S3/S4 耗时并接线 `S10/S11/renderDocument`。
- 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

`QA-01`（round 1）独立验收总判定为 **`PASS`**（AC1–AC4 全过，批次附加检查全过，`qa01-freeze` 全部 43 文件与 `bundleSha256=0772b7ef9b4a5d436c4d62dcbd83fc4755f95aa6bc4c1081a7ba741b0e0bcac8` 验收前后完全一致）。  
本轮已留痕 P1 观察项 `public.nodes` 全局主键撞键风险（依裁决二另批修复）以及 5 项 P2 观察项：`spec13Within6MinRef` 误用首讲义时间（真实 `totalDoneMs=423150ms > 6min`）、默认 runner 跳过 `S10/S11`、`renderDocument` 未接入 `ingest.ts`、局部测试断言强度可收紧及只读验收未注入源码变异。  
因 `apps/api/src/server.ts` 已变更，GATE-01 Round 3 证据仅对应旧 bundle，后续 GATE-01 复验须重新冻结并独立重跑。
