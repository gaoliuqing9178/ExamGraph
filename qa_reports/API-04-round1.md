# 验收报告 · API-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | API-04 |
| feature_title | 导出、删除与删除验证：全量 zip 导出；删除课程 24 小时内物理清除；验证接口返回各类资产残留计数 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-24 / T11** |
| 报告生成时间 | 2026-12-24 14:32 |
| 代码基线 | `HEAD e8e0e6759451f600f4640cac36fecb7da3220a51` + 22 个待提交变更（清单 SHA-256 `BUNDLE_SHA256=d0e052e98f5ea15121b34a607866ae2079d9a3784ea1d861b266b5e63d87bbed`，验收方独立重算一致） |
| 验收方 | `qa-media03-api04-r1`（独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 真实 Postgres + SILO 下导出 `200 application/zip`（24 文件，23 项 `manifest.json` 大小与 SHA-256 零失配），PDF/PNG/SVG/MP3 与完整 JSON（含 `quiz` 答案解析、学习事件、计划、反馈、用量）可核对，零他人与零已软删课程数据，见第六节 AC1 |
| AC2 | **FAIL** | 常规 `api.node_audio_assets` / 共享音频 / 账号注销链路实测正常，但检出两处实缺口：① 仅含 `public.audio_assets`（无 `api.audio_blobs` 行）的课程删除硬清后遗留 `audio/<hash>.mp3` 孤立对象，`deletion-verify` 报 `status: "purged", allClear: false, objects: 1`；② `purgeDueDeletions` 未在 `server.ts` 或 `queue.ts` 中注册任何定时/队列调度，进程重启或临时 S3 故障后无法保证 24h 内物理清除，见第三节与第六节 AC2 |
| AC3 | **PASS** | 真实 Postgres + SILO + HTTP SSE 实测：删除前所有者 10 端点全 `200` 且已建连 SSE 正常、他账号全 `404`/零导出；删除后所有者 9 业务端点与 SSE 立即 `404` 且在途 SSE 立即断开无 `POST_DEL` 泄露，他账号前后均全 `404`/零导出，见第六节 AC3 |

## 三、通过 / 失败原因

### AC2 失败（存在物理对象残留漏洞与 24h 清理未调度缺口）

#### 缺陷 1：遗留 `public.audio_assets`（`audio/<hash>.mp3`）硬删后永久孤立，残留计数无法归零
- **期望**：按 `examgraph.md §8.2` 第 4 条与 AC2「所属残留归零」，若课程在 `public.audio_assets` 中持有 `storage_key = 'audio/<hash>.mp3'` 且无其他引用（且无 `api.audio_blobs` 行），执行课程删除与硬删后，SILO 中对应 `audio/<hash>.mp3` 必须被删除，`deletion-verify` 返回 `allClear: true`、`residuals.objects === 0`。
- **实际**：在真实 Postgres + 真实 SILO 上构造仅含 `public.audio_assets(hash='legacy-only-hash-qa', storage_key='audio/legacy-only-hash-qa.mp3')` 的课程，执行 `DELETE /api/v1/courses/:id` + `purgeDueDeletions` 后：
  - `verifyStatus: "purged"`
  - `allClear: false`
  - `objectsResidual: 1`
  - `legacyObjStillExists: true`（SILO 中物理音频文件仍真实存在且永远无人清理）。
- **定位**：
  - `apps/api/src/routes/delete.ts:90-93`：`collectCourseAssets` 显式过滤掉 `audio/` 前缀键（`.filter((key) => !key.startsWith('audio/'))`），寄望于 `gcAudioBlobIfUnreferenced` 清理。
  - `apps/api/src/routes/delete.ts:129-135`：`gcAudioBlobIfUnreferenced` 只查 `api.audio_blobs` 表取 `storage_key`；查无记录时直接 `COMMIT` 返回 `'missing'`，**未尝试删除 `audio/${hash}.mp3`**。
  - `apps/api/src/routes/delete.ts:461`：`countCourseResiduals` 检查的是 ``objectStore.get(`audio/${hash}.mp3`)``，因此稳定检出残留 `objects: 1`、`allClear: false`。
- **影响范围**：任何通过既有 `public.audio_assets` 契约写入音频（无 `api.audio_blobs` 行）的课程在删除或注销账号后，音频文件永久残留于对象存储，违反 §8.2「删除可验证 / 期望全为 0」。
- **严重级别**：P1（违背删除彻底性与 `allClear: true` 契约）。

#### 缺陷 2：`purgeDueDeletions` 无任何生产调度入口，24 小时硬删与失败重试无保障
- **期望**：AC2「删除后立即撤销访问，24 小时内清理所属资产」，`examgraph.md §8.2` 第 4 条「行级记录立即软删、对象存储文件异步清理、24 h 内硬删」。
- **实际**：全仓检索 `purgeDueDeletions` 仅出现在定义处 `apps/api/src/routes/delete.ts:297` 与测试 `apps/api/src/api04.integration.test.ts`。`apps/api/src/server.ts` 与 `apps/api/src/queue.ts` **均未注册任何周期扫描任务或 `pg-boss` 延迟/定时任务**。目前仅在请求 handler 内以进程内存 `setImmediate` 执行一次清理：一旦进程在删除后重启/崩溃，或首次对象存储瞬时故障落为 `status='failed'`，墓碑将无限期停留于 `pending`/`failed`，不会在 24 小时内自动重试清除。
- **定位**：`apps/api/src/routes/delete.ts:297,538,684`、`apps/api/src/server.ts:245-258`、`apps/api/src/queue.ts:1-111`。
- **影响范围**：生产重启或 S3 临时故障场景下，物理清理 SLA（24h）无法兑现，用户资产长期残留。
- **严重级别**：P1（违背 §8.2 / AC2 的 24h 硬删保障）。

### 非阻塞观察（不影响 AC1/AC3 判定）

1. **P3 图片原件导出扩展名（`apps/api/src/routes/export.ts:311`）**：上传 `kind='image'` 的 PNG 原件导出路径为 `courses/<id>/files/<docId>.image` 而非原始 `.png`（字节与 SHA-256 完全一致，原文件名保存在 `documents.json` 中，可后续按 `doc.filename` 保留安全扩展名）。
2. **P3 导出不含派生渲染件**：`render/*.pdf` 与 `page/*.webp` 未打包进 zip（符合 AC1「全量 JSON 和原件」口径，已打包原始上传课件、音频 MP3、图表 SVG 与全量 JSON）。
3. **P3 `delete.ts` 与 `tts.ts` 跨模块并发锁窗口**：参见 `qa_reports/MEDIA-03-round1.md` §三非阻塞观察第 1 条（`executeAudioJob` / `bindCachedAudio` 写 `audio_blobs` 与 `node_audio_assets` 分属两事务，与 `gcAudioBlobIfUnreferenced` 存在极窄竞态）。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node v22.20.0 / pnpm 11 / Docker Postgres(localhost:15432) / SILO(localhost:9000)
Set-Location H:\ExamGraph
git rev-parse HEAD
git status -sb

# 1. 复现 AC1 / AC2（含 legacy public.audio_assets 残留 bug）/ AC3（使用真实 Postgres + 真实 SILO，结束自动清库与清测试对象）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-api04-ac1.ts
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-api04-ac2.ts
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-api04-ac3.ts

# 2. 核验 purgeDueDeletions 未接入任何生产调度
git grep -n "purgeDueDeletions" -- apps/ packages/ scripts/

# 3. 批次全量检查与构建见 qa_reports/MEDIA-03-round1.md §七
```

**复现稳定性**：每次必现（`legacyAudioOnlyProbe` 稳定返回 `allClear: false, objectsResidual: 1, legacyObjStillExists: true`；`purgeDueDeletions` 检索稳定无生产调用点）。

**最小复现数据**：
- `.tmp/workflow/qa-media03-api04/probe-api04-ac{1,2,3}.ts`
- `apps/api/src/routes/delete.ts`、`apps/api/src/server.ts`、`apps/api/src/queue.ts`

## 五、解决方案

**修复方案 A（推荐）**
1. **修复遗留 `public.audio_assets` 物理对象孤立问题**
   - 改动文件：`apps/api/src/routes/delete.ts`
   - 改动内容：在 `gcAudioBlobIfUnreferenced`（lines 129-135）当 `api.audio_blobs` 无记录时，仍需检查并删除候选键 `audio/${hash}.mp3`（或在 `collectCourseAssets` / `course_deletions` 中记录 legacy `audio/` 键并交由引用计数归零时按实际 `storage_key` 删除）：
     ```ts
     const blobRes = await client.query<{ storage_key: string }>(
       'select storage_key from api.audio_blobs where hash = $1',
       [hash],
     );
     const storageKey = blobRes.rows[0]?.storage_key ?? `audio/${hash}.mp3`;
     await objectStore.delete(storageKey);
     if (blobRes.rows[0] !== undefined) {
       await client.query('delete from api.audio_blobs where hash = $1', [hash]);
     }
     await client.query('COMMIT');
     return 'deleted';
     ```
     （注意：`objectStore.delete` 对不存在的 key 应幂等；同时在 `purgeCourse` 收集 `legacyAudioRes` 的真实 `storage_key` 以防非默认路径命名，例如存入 `candidate_audio_keys` 或 `scoped_object_keys` 外独立按引用计数删除。且不要在引用计数 `refs > 0` 时删除共享 `audio/` 键。）
   - 回归测试：在 `apps/api/src/api04.integration.test.ts` 中新增「仅写入 `public.audio_assets` + `audio/<hash>.mp3`（无 `api.audio_blobs`）的课程删除后对象归零且 `allClear: true`」与「两门课通过 `public.audio_assets` 共享同 hash 删一留二」用例，并对守卫做变异测试。
2. **接入 `purgeDueDeletions` 周期调度（保证 24h 硬删与失败自动重试）**
   - 改动文件：`apps/api/src/server.ts` 或 `apps/api/src/queue.ts`（推荐同时提供 `pg-boss` schedule / worker 注册函数，并在 `server.ts` 提供可选周期扫描 timer，在 `onClose` 清理 handle，避免单测残留句柄）。
   - 关键点：默认每 15–60 分钟调用 `purgeDueDeletions(pool, objectStore, now, { includePending: false })`；或在启动后自动补扫到期及 `status='failed'` 墓碑。确保在 `server.ts` `onClose` 时 `clearInterval`。
3. **可选优化**：`apps/api/src/routes/export.ts:311` 对 `kind='image'` 根据 `doc.filename` 的安全后缀（如 `.png`/`.jpg`/`.webp`）命名，回退 `.image`。
- **回归风险**：修改 `gcAudioBlobIfUnreferenced` 时需严守「仅 `refs === 0` 才删物理文件」；引入 timer 需确认 Fastify 关闭时无泄漏导致 Vitest 挂起。
- 预计工作量：2–3 小时。

**验收复跑清单**（修复后需重新执行的 AC）
- `API-04` AC2（含 legacy `public.audio_assets` 孤立回归、共享 `public.audio_assets` 删一留二、模拟重启/失败后自动调度 `purgeDueDeletions` 收敛至 `allClear: true`）以及回归 AC1、AC3。

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-api04-ac1.ts
```

**真实输出**

```text
Warning: Indexing all PDF objects
Warning: Indexing all PDF objects
{
  "statusCode": 200,
  "contentType": "application/zip",
  "cacheControl": "private, no-store",
  "contentDisposition": "attachment; filename=\"examgraph-export-2026-12-24.zip\"",
  "manifestUserId": "qa-exp-a",
  "manifestCourseIds": [
    "c_5f06fc0e-7efd-4171-8672-1a40ec606a03"
  ],
  "entryCount": 24,
  "manifestFileCount": 23,
  "manifestMismatches": [],
  "containsUserBCourse": false,
  "containsSoftDeletedCourse": false,
  "pdfHashMatch": true,
  "imgEntryPath": "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/files/d_a19325b1-e46d-47ac-8302-6fe7eb20b9a0.image",
  "imgHashMatch": true,
  "svgHashMatch": true,
  "audioPresent": true,
  "quizIncludesAnswerAndExplanation": true,
  "feedbackCount": 1,
  "eventsCount": 1,
  "plansCount": 1,
  "usageCharsPositive": true,
  "stateTarget": 90,
  "samplePaths": [
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/audio.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/audio/40e495bbfd6130d136b91c9670d7535cca157651be3100a4d2810ecaf68cea9b.mp3",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/course.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/diagram-judgments.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/diagrams.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/diagrams/n-ea-1-0.svg",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/doc-pages.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/documents.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/edges.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/files/d_91f331c0-b214-4a80-a80e-7de1fcfc7afe.pdf",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/files/d_a19325b1-e46d-47ac-8302-6fe7eb20b9a0.image",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/graph.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/job-events.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/jobs.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/learning-events.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/lectures.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/node-states.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/nodes.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/plan-feedback.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/plans.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/quiz.json",
    "courses/c_5f06fc0e-7efd-4171-8672-1a40ec606a03/state.json",
    "manifest.json",
    "usage.json"
  ]
}
```

**判定**：`PASS`（清单、全量 JSON、原件哈希、学习历史与隔离均核对通过）

### AC2

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-api04-ac2.ts
```

**真实输出**

```text
Warning: Indexing all PDF objects
Warning: Indexing all PDF objects
{
  "ttsCallsForSharedAudio": 1,
  "siloBeforeA": [
    "c_1ee79aba-b47b-4244-98fa-10b3b1f1d490/diagrams/n-da-0.svg",
    "c_1ee79aba-b47b-4244-98fa-10b3b1f1d490/page/d_29b1aef9-da64-4f36-b512-c218ff580c22/1.webp",
    "c_1ee79aba-b47b-4244-98fa-10b3b1f1d490/render/d_29b1aef9-da64-4f36-b512-c218ff580c22.pdf",
    "c_1ee79aba-b47b-4244-98fa-10b3b1f1d490/source/d_29b1aef9-da64-4f36-b512-c218ff580c22.pdf"
  ],
  "preDeleteStatus": "active",
  "deleteACode": 204,
  "revokeElapsedMs": 103,
  "revokeChecks": {
    "graph": 404,
    "signedUrl": 404,
    "audio": 404,
    "audioStream": 404,
    "lecture": 404,
    "coursesListHasA": false
  },
  "pendingVerifyA": {
    "status": "pending",
    "allClear": false,
    "sharedAudioPreserved": 1
  },
  "sweepA": {
    "coursesPurged": 1,
    "usersPurged": 0,
    "failed": 0
  },
  "siloAfterA": [],
  "purgedVerifyA": {
    "courseId": "c_1ee79aba-b47b-4244-98fa-10b3b1f1d490",
    "status": "purged",
    "requestedAt": "2026-12-24T06:26:33.016Z",
    "purgeAfter": "2026-12-25T06:26:33.016Z",
    "purgedAt": "2026-12-25T07:26:33.180Z",
    "allClear": true,
    "residuals": {
      "courses": 0,
      "documents": 0,
      "docPages": 0,
      "nodes": 0,
      "edges": 0,
      "lectures": 0,
      "diagrams": 0,
      "audioRefs": 0,
      "unreferencedAudioBlobs": 0,
      "quizItems": 0,
      "plans": 0,
      "userNodeState": 0,
      "learningEvents": 0,
      "jobs": 0,
      "jobEvents": 0,
      "diagramJudgments": 0,
      "courseGraphs": 0,
      "userStudyState": 0,
      "quizPayloads": 0,
      "documentMeta": 0,
      "planFeedback": 0,
      "objects": 0
    },
    "sharedAudioPreserved": 1
  },
  "sharedStillInSilo": true,
  "userBStreamAfterADeleted": 200,
  "deleteBAccountCode": 204,
  "userBNormalRouteAfterDel": 401,
  "sweepB": {
    "coursesPurged": 0,
    "usersPurged": 1,
    "failed": 0
  },
  "verifyB": {
    "userId": "qa-d-b",
    "status": "purged",
    "requestedAt": "2026-12-24T06:26:33.281Z",
    "purgeAfter": "2026-12-25T06:26:33.281Z",
    "purgedAt": "2026-12-25T07:26:33.374Z",
    "allClear": true,
    "residuals": {
      "users": 0,
      "courses": 0,
      "plans": 0,
      "userNodeState": 0,
      "learningEvents": 0,
      "userStudyState": 0,
      "monthlyUsage": 0,
      "planFeedback": 0,
      "unreferencedAudioBlobs": 0,
      "objects": 0
    },
    "sharedAudioPreserved": 0
  },
  "sharedAfterBInSilo": false,
  "blobAfterB": 0,
  "legacyAudioOnlyProbe": {
    "verifyStatus": "purged",
    "allClear": false,
    "objectsResidual": 1,
    "legacyObjStillExists": true
  }
}
```

补充检索命令与真实输出（证实 `purgeDueDeletions` 未接入生产调度）：

```powershell
git grep -n "purgeDueDeletions\|enqueueAudioBatch\|maxTtsCharsPerCourse\|MAX_TTS_CHARS_PER_COURSE\|deletion-verify\|/export\|/account" -- apps/ packages/ scripts/
```

```text
apps/api/src/config.ts:14:export const DEFAULT_MAX_TTS_CHARS_PER_COURSE = 120_000;
apps/api/src/config.ts:51:/** 单课程 TTS 合成字符预算（§5.8 默认 12 万字，可通过 MAX_TTS_CHARS_PER_COURSE 覆盖）。 */
apps/api/src/config.ts:52:export function maxTtsCharsPerCourseFromEnv(env: NodeJS.ProcessEnv = process.env): number {
apps/api/src/config.ts:53:  return envInt(env['MAX_TTS_CHARS_PER_COURSE'], DEFAULT_MAX_TTS_CHARS_PER_COURSE);
apps/api/src/server.ts:28:  maxTtsCharsPerCourseFromEnv,
apps/api/src/server.ts:36:import { registerExportRoutes } from './routes/export.js';
apps/api/src/server.ts:68:  maxTtsCharsPerCourse?: number;
apps/api/src/server.ts:132:  const maxTtsCharsPerCourse = options.maxTtsCharsPerCourse ?? maxTtsCharsPerCourseFromEnv();
apps/api/src/server.ts:230:      maxTtsCharsPerCourse,
packages/media/src/index.ts:77:  DEFAULT_MAX_TTS_CHARS_PER_COURSE,
scripts/check-boundaries.ts:24:    name: 'static import/export',
```

**判定**：`FAIL`（常规新表链路与共享音频 D6 正常，但 `legacyAudioOnlyProbe` 实证 `public.audio_assets` 物理音频残留且 `allClear: false`，同时 `purgeDueDeletions` 无生产调度保证 24h 硬删）

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-api04-ac3.ts
```

**真实输出**

```text
Warning: Indexing all PDF objects
{
  "beforeOwner": {
    "graph": 200,
    "state": 200,
    "docPages": 200,
    "pageBitmap": 200,
    "lectures": 200,
    "lecture": 200,
    "audio": 200,
    "audioStream": 200,
    "quiz": 200,
    "deletionVerify": 200,
    "exportHasCourse": 1,
    "listHasCourse": 1
  },
  "beforeOther": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 404,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "otherSseBefore": 404,
  "liveSseOpenedStatus": 200,
  "liveSseFirstChunkNonEmpty": true,
  "delCode": 204,
  "liveSseAfter": {
    "closed": true,
    "leakedPostDel": false
  },
  "afterOwner": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 200,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "afterOther": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 404,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "afterOwnerSse": 404,
  "afterOtherSse": 404
}
```

**判定**：`PASS`（删除前后所有者与他账号完全隔离，在途 SSE 即刻断开且无后续事件泄露）

## 七、批次附加检查

同批共同基线的全量检查原文归档于 [MEDIA-03-round1.md](file:///H:/ExamGraph/qa_reports/MEDIA-03-round1.md) 第七节，结果摘要如下：

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线核对 `BUNDLE_SHA256` | PASS | 见 `qa_reports/MEDIA-03-round1.md` 第七节（`d0e052e98f5ea15121b34a607866ae2079d9a3784ea1d861b266b5e63d87bbed` 一致） |
| `pnpm verify` | PASS | 见 `qa_reports/MEDIA-03-round1.md` 第七节（`VERIFY_EXIT=0`，`SUM_PASSED=1148 SUM_SKIPPED=6`，含 `api04.integration.test.ts` 3/3） |
| `pnpm schema:check` 与构建 | PASS | 见 `qa_reports/MEDIA-03-round1.md` 第七节（32/32 一致，`@examgraph/media` 与 `@examgraph/api` 构建退出 0） |
| `packages/db` 迁移测试与 RLS | PASS | 见 `qa_reports/MEDIA-03-round1.md` 第七节（44/44 通过、`0003` 幂等与 `examgraph_app NOBYPASSRLS`） |
| 公开契约与依赖 | PASS | `apps/api/package.json` 复用锁文件既有 `fflate@0.8.4` 并登记 `docs/upstream-reuse.md`，无新增外部包、无 `packages/schema` 变更 |
| ADR-3 与无密钥入库 | PASS | 见 `qa_reports/MEDIA-03-round1.md` 第七节（88 文件 0 违规；22 候选文件密钥命中 0） |

## 八、规格疑问（可选）

- 疑问：`examgraph.md §7.1` 未规定账号注销验证路由与课程删除验证路由的具体路径，也未说明已注销账号持有 `Bearer <subject>` 凭据调用 `GET /api/v1/account/deletion-verify` 的失效期。当前实现（`apps/api/src/auth.ts:59-65`）允许已注销 `subject` 永久查询 `deletion-verify` 且不重建用户行（其余路由立即 `401`），若未来接入 JWT/第三方 IdP，需确认 `allowDeletedUser` 的 token 过期窗口与防滥用策略。
- 疑问：`api.course_deletions` 与 `api.user_deletions` 墓碑行在硬删后保留 `requested_at / purged_at / user_id` 以支持重复核验；建议在 `docs/privacy.md` 明确墓碑元数据保留周期。
- 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

`API-04` round 1 判定 **`FAIL`**：AC1（真实 SILO 全量 zip 导出、哈希校验与隔离）与 AC3（删除前后及在途 SSE 账号隔离）均 `PASS`，批次门禁全绿；**AC2 判定 `FAIL`**——实测仅含 `public.audio_assets`（`audio/<hash>.mp3`、无 `api.audio_blobs`）的课程硬删后 SILO 仍残留物理对象且 `deletion-verify` 返回 `allClear: false, objects: 1`，同时 `purgeDueDeletions` 未接入任何生产定时/队列调度无法保证 24h 硬删与故障重试。修复并补守卫测试后开启 round 2 复验。本次验收未修改任何源码、测试断言或规格。
