# 验收报告 · API-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | API-04 |
| feature_title | 导出、删除与删除验证：全量 zip 导出；删除课程 24 小时内物理清除；验证接口返回各类资产残留计数 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-24 / T11** |
| 报告生成时间 | 2026-12-24 14:44 |
| 代码基线 | `HEAD e8e0e6759451f600f4640cac36fecb7da3220a51` + 22 个待提交变更（排除 `qa_reports/*`，清单 SHA-256 `BUNDLE_SHA256=cb85e30c4f85c581e9f0bf1b6e32fa20c22d74085c91de7382403e80ad485020`，验收方独立重算一致） |
| 验收方 | `qa-api04-r2`（独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 真实 Postgres + SILO 下导出 `200 application/zip`（27 文件、26 项 `manifest.json` 零失配、零多余路径），PDF/`.png`/`.jpeg`/`.image` 回退/SVG/新旧音频 SHA-256 全一致，完整 JSON 与学习历史可核对，零他账号与已软删课程泄露，见第六节 AC1 |
| AC2 | **FAIL** | Round 1 的两项原场景（默认 `public.audio_assets` `audio/<hash>.mp3` 硬清 + `server.ts` 内置周期调度自动清到期 `pending` 与未到期 `failed`）、混合共享引用、常规删课与账号注销均实测通过；但检出遗留 `public.audio_assets` **非默认 `audio/` 键**（仓内 `api03.integration.test.ts` 亦使用 `hash='audio_<id>', storage_key='audio/a.mp3'` 模式）在首次清理于级联硬删后遇临时 S3 故障时，重试清扫永久遗留物理对象且 `deletion-verify` **误报 `allClear: true, objects: 0`**，见第三节与第六节 AC2 |
| AC3 | **PASS** | 真实 Postgres + SILO + HTTP SSE 实测：删除前所有者 11 端点全 `200` 且 SSE 建连正常、他账号 10 鉴权端点 + `DELETE` + SSE 全 `404`/零导出（公开签名 URL 按设计在未删前无需 Bearer）；删除后 `pending` 与 `purged` 两阶段所有者 9 业务端点、签名 URL 与 SSE 均立即 `404` 且在途 SSE 立即断开无 `POST_DEL_LEAK` 泄露，他账号全程全 `404`/零导出，见第六节 AC3 |

## 三、通过 / 失败原因

### Round 1 两项缺陷复验状态（已修复）
- **Round 1 缺陷 1（默认 `audio/<hash>.mp3` 遗留 `public.audio_assets`）**：已修复。真实 Postgres + SILO 实测仅含 `public.audio_assets(hash='qa2-legacy-only-...', storage_key='audio/qa2-legacy-only-....mp3')`（无 `api.audio_blobs`）的课程与账号注销后，SILO 物理对象均已删除，`deletion-verify` 返回 `status: "purged", allClear: true, residuals.objects: 0, residuals.audioRefs: 0`。
- **Round 1 缺陷 2（`purgeDueDeletions` 无生产调度）**：已修复。`apps/api/src/server.ts:150` 已接入 `startDeletionSweepScheduler`（默认 15 分钟，`timer.unref()`，`onClose` 停表）。真实 Postgres + SILO 模拟重启（`deletionSweepIntervalMs: 50`，不手调 `purgeDueDeletions`）实测：到期 `pending` 与未到期 `failed` 墓碑均自动清理至 `allClear: true` 且 SILO 归零，未到期 `pending` 墓碑保持 `pending` 不被误清。
- **Round 1 P3（`kind='image'` 导出扩展名）**：已修复。`slide-photo.PNG` → `.png`，`scan.jpeg` → `.jpeg`，无后缀 `noext-image` → `.image`，SHA-256 全一致。

### AC2 失败（仍存在非默认 `public.audio_assets` 键失败重试永久孤立且误报 `allClear: true`）

#### 缺陷 1：非默认 `audio/` 路径的 `public.audio_assets` 遇首次 GC 失败后重试永久泄漏，且 `deletion-verify` 假阴性
- **期望**：按 `examgraph.md §8.2` 第 4 条、AC2「所属残留归零」以及 `qa_reports/API-04-round1.md` 第五节修复要求（「在 `purgeCourse` 收集 `legacyAudioRes` 的真实 `storage_key` 以防非默认路径命名」），无论 `public.audio_assets.storage_key` 是否等于 `audio/${hash}.mp3`（注意仓库自身测试 `apps/api/src/api03.integration.test.ts:365,472` 也使用 `hash='audio_${ids.a}'` + `storage_key='audio/a.mp3'` 的非默认命名），首次清理若在硬删 DB 后因 S3 临时故障失败，后续重试清扫仍须删除真实物理对象；若对象仍存在，`deletion-verify` 绝不得返回 `allClear: true, residuals.objects: 0`。
- **实际**：在真实 Postgres + 真实 SILO 上构造课程 `cLegCustomR`（`public.audio_assets(hash='qa2-leg-custom-retry-...', storage_key='audio/custom-legacy/qa2-leg-custom-retry-....mp3')`），首次 `purgeDueDeletions` 注入 `S3_TEMP_DOWN`（`sweepLegCR1.failed = 1`），恢复 S3 后执行第二次 `purgeDueDeletions`：
  - `sweepLegCR2`: `{ "coursesPurged": 1, "usersPurged": 0, "failed": 0 }`
  - `status`: `"purged"`
  - `allClear`: **`true`**（假阴性）
  - `objectsResidual`: **`0`**（漏报）
  - `legCRStillInSilo`: **`true`**（SILO 中真实对象仍永久残留）
- **定位**：
  - `apps/api/src/routes/delete.ts:95-97`：`collectCourseAssets` 过滤掉所有 `audio/` 前缀键（`.filter((key) => !key.startsWith('audio/'))`），因此非默认键未写入 `api.course_deletions.scoped_object_keys`。
  - `apps/api/src/routes/delete.ts:206-228`：`purgeCourse` 仅在局部内存变量 `legacyAudioKeysByHash` 中暂存 `legacyRes` 的真实 `storage_key`，未持久化到 `api.course_deletions`；第 220 行先执行 `delete from public.courses where id = $1`（级联删除 `public.audio_assets` 行），第 223 行 `gcAudioBlobIfUnreferenced` 若失败，重试时 `legacyRes` 查得 0 行，仅尝试删 `audio/${hash}.mp3`，真实键永久遗失。
  - `apps/api/src/routes/delete.ts:532` 与 `apps/api/src/routes/delete.ts:843`：`countCourseResiduals` 与账号注销验证仅探测 ``objectStore.get(`audio/${hash}.mp3`)``，未探测遗留真实 `storage_key`，导致对象仍在 SILO 时误报 `objects: 0, allClear: true`。
- **影响范围**：任何 `storage_key` 不等于 `audio/${hash}.mp3` 的 `public.audio_assets` 记录（含 `api03.integration.test.ts` 同构数据）在硬删后一旦遭遇瞬时对象存储删除故障，物理文件永久孤立且验证接口谎报 `allClear: true`，违背 §8.2「删除可验证」。
- **严重级别**：P1（伪造 `allClear: true` 且物理对象永久泄漏，直接违反 round 1 第五节明确给出的修复要求与 §8.2）。

### 非阻塞观察（不影响 AC1/AC3 判定，建议后续顺手修复）

1. **P2/P3 `tts.ts` 发布事务先写 `audio/<hash>.mp3` 再校验软删/RLS，竞态回滚会遗留孤立对象（`apps/api/src/workers/tts.ts:536-589`）**：单事务 `audio_gc:<hash>` 锁已消除原 `audio_blobs` 与 `node_audio_assets` 拆事务竞态，但经独立探针 `probe-tts-gc-race.ts` 精确注入（在 `isCourseDeleted` 第 529 行返回 `false` 后、第 547 行 `objectStore.put` 前插入 `api.course_deletions`）：第 544 行仅检查 `cancelledCheck.rows[0]?.status === 'cancelled'` 未在锁内复核课程未删除/job 行仍存在，第 547 行先写入 `audio/<hash>.mp3`，第 562 行插入 `api.node_audio_assets` 被 `courses_not_deleted` RLS 拒绝后回滚 `api.audio_blobs`，但未删除刚写入的 `audio/<hash>.mp3`（实测 `audioKeysCount: 1, audioBlobsCount: 0, nodeAudioRefs: [{ status: 'pending', hash: null }]`）。建议在 `audio_gc:<hash>` 锁内复核 `isCourseDeleted` 且 `cancelledCheck.rowCount === 1`，并在事务 `catch` 回滚时若 `audio_blobs` 不存在则尝试 `objectStore.delete(storageKey)`。
2. **P3 `enqueueAudioBatch` 忽略 `bindCachedAudio` 返回值（`apps/api/src/workers/tts.ts:911-922`）**：单节点 `POST` 路径在 `bindCachedAudio` 返回 `false`（并发被 GC）时会回退 `executeAudioJob`，但 `enqueueAudioBatch` 未检查返回值直接记为 `cachedNodeIds`。
3. **P3 `startDeletionSweepScheduler` 关闭时不等待在途扫描（`apps/api/src/routes/delete.ts:401-405`）**：`stopDeletionSweep()` 仅置 `stopped=true` 与 `clearInterval`，`app.close()` 时若恰好有一轮 `purgeDueDeletions` 在途，可能与连接池关闭竞争产生未期望日志。
4. **P3 `api04.integration.test.ts:809` 用例标题与实现不完全一致**：标题写「自动清理到期 pending 与 failed 墓碑」，但用例体内仅构造了 `pending` 墓碑，未构造 `failed` 墓碑（本轮验收方独立探针 `probe-ac2.ts` 已补测 `failed` 墓碑并证实调度器确实会重试）。
5. **验收环境操作披露**：执行结束清理 `.tmp/workflow/qa-api04-r2/cleanup-check.ts` 时，脚本未按前缀过滤而清空了本地 Docker SILO `examgraph` bucket 内的全部对象，连带清除了此前 `parse08-evidence*` / `qa-parse08-*` 历史测试对象（共 80 余键，列表见执行日志；未触碰仓库文件或任何 Postgres 业务库，`LEFTOVER_QA2_DBS=[]`）。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node v22.20.0 / pnpm 11 / Docker Postgres(localhost:15432) / SILO(localhost:9000)
Set-Location H:\ExamGraph
git rev-parse HEAD
git status -sb

# 1. 复现 AC1（真实 Postgres + SILO 全量导出、扩展名、哈希与隔离）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-ac1.ts

# 2. 复现 AC2（包含 legacyCustomKeyRetry 失败重试遗留物理对象且误报 allClear: true 的缺陷）
pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-ac2.ts

# 3. 复现 AC3（真实 Postgres + SILO + HTTP SSE 隔离与实时断开）
pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-ac3.ts

# 4. 复现 tts.ts 发布事务竞态回滚遗留孤立对象
pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-tts-gc-race.ts
```

**复现稳定性**：每次必现（`legacyCustomKeyRetry` 稳定输出 `allClear: true, objectsResidual: 0, legCRStillInSilo: true`；`probe-tts-gc-race.ts` 稳定输出 `audioKeysCount: 1, audioBlobsCount: 0`）。

**最小复现数据**：
- `.tmp/workflow/qa-api04-r2/probe-ac{1,2,3}.ts`、`.tmp/workflow/qa-api04-r2/probe-tts-gc-race.ts`
- `apps/api/src/routes/delete.ts`（lines 95-97, 206-228, 532, 843）
- `apps/api/src/workers/tts.ts`（lines 536-589）

## 五、解决方案

**修复方案 A（推荐）**
1. **持久化非默认 legacy `audio/` 键并在验证接口纳入计数**
   - 改动文件：`apps/api/src/routes/delete.ts`（及如新增列则同步 `packages/db/drizzle/0003_media03_api04.sql`；若不改 DDL，可在 `api.course_deletions` / `api.user_deletions` 新增 `candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb`，或记录为 `extra_audio_keys` — 注意 `0003` 尚未提交，补列风险低）。
   - 改动内容：
     - 在 `collectCourseAssets` 中额外收集 `legacyAudioKeys`（`public.audio_assets` 中所有 `storage_key !== 'audio/' + hash + '.mp3'` 的真实键，按 `{ hash, key }` 或独立数组持久化到 `api.course_deletions` 与 `api.user_deletions`，**切勿**直接并入 `scoped_object_keys` 以防误删共享引用）；
     - 在 `purgeCourse` 中先将 `legacyAudioKeys` 并入墓碑表持久化，再执行 `delete from public.courses`；
     - 在 `gcAudioBlobIfUnreferenced` 重试时从墓碑读取对应 `hash` 的 `extraStorageKeys` 一并删除（仅 `refs === 0` 时）；
     - 在 `countCourseResiduals`（第 532 行）与 `/api/v1/account/deletion-verify`（第 843 行）中，对 `refs === 0` 的 `hash` 同时探测 `audio/${hash}.mp3` 与所有持久化下来的非默认 `storage_key`，杜绝假阴性 `allClear: true`。
   - 回归测试：在 `apps/api/src/api04.integration.test.ts` 新增「非默认 `audio/custom/<hash>.mp3`（及 `hash='audio_n1', storage_key='audio/a.mp3'`）在首次 GC 失败后经重试清扫归零且首次未清前 `allClear === false, objects === 1`」用例，并在 `api04.integration.test.ts:809` 补入真实 `failed` 墓碑验证；做变异测试确认撤掉持久化后用例变红。
2. **顺手修复 `tts.ts` 竞态孤儿对象（非阻塞推荐）**
   - 改动文件：`apps/api/src/workers/tts.ts:536-589`
   - 改动内容：在 `publishClient` 持有 `audio_gc:<hash>` 锁后立即校验 `job` 行存在且非 `cancelled`，同时复核课程未软删（无 `course_deletions`/`user_deletions`）；且将 `objectStore.put` 失败或事务回滚时的孤儿清理兜底（仅当事务未提交且锁内 `audio_blobs` 无该 hash 时 `objectStore.delete(storageKey)`）补上。
3. **回归风险**：修改 `purgeCourse` / `gcAudioBlobIfUnreferenced` 需严守「`refs > 0` 时绝不删除任何共享 `audio/` 键」；若修改 `0003_media03_api04.sql` 需确认 `packages/db` 迁移测试与 RLS 全部重跑通过。
- 预计工作量：1–2 小时。

**验收复跑清单**（修复后需重新执行的 AC）
- `API-04` AC2（重点复验 `legacyCustomKeyRetry`、`hash !== key` 遗留音频、调度器同时清理到期 `pending` 与未到期 `failed` 墓碑，以及 `tts.ts` 竞态探针），并回归 AC1、AC3。

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-ac1.ts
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
  "manifestUserId": "qa2-exp-a",
  "manifestCourseIds": [
    "c_622b1421-70da-467f-aa3e-1213f76ffec3"
  ],
  "entryCount": 27,
  "manifestFileCount": 26,
  "manifestMismatches": [],
  "extraPaths": [],
  "leakedUserB": false,
  "leakedSoftDeleted": false,
  "pdfHashMatch": true,
  "pngPath": "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_d5b05b22-5784-4675-9fba-e2844321e69f.png",
  "pngHashMatch": true,
  "jpegPath": "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_4eb2bb55-1565-4a08-b91e-7bdf4498309b.jpeg",
  "jpegHashMatch": true,
  "bmpFallbackPath": "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_340c8626-1563-4263-928d-b597f606a876.image",
  "bmpFallbackHashMatch": true,
  "pngUploadAccepted": true,
  "jpegUploadAccepted": true,
  "samplePaths": [
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/audio.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/audio/5e5f2c536e08b480510a8bcda85426410233b2a04c49fce38e227fbc0c58d9fa.mp3",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/audio/qa2-exp-leg-1798094553287.mp3",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/course.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/diagram-judgments.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/diagrams.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/diagrams/n-a1-0.svg",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/doc-pages.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/documents.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/edges.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_340c8626-1563-4263-928d-b597f606a876.image",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_4eb2bb55-1565-4a08-b91e-7bdf4498309b.jpeg",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_92cd2449-e0a2-4f4c-a598-87d59d7ba74d.pdf",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/files/d_d5b05b22-5784-4675-9fba-e2844321e69f.png",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/graph.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/job-events.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/jobs.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/learning-events.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/lectures.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/node-states.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/nodes.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/plan-feedback.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/plans.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/quiz.json",
    "courses/c_622b1421-70da-467f-aa3e-1213f76ffec3/state.json",
    "manifest.json",
    "usage.json"
  ],
  "svgHashMatch": true,
  "readyAudioPresent": true,
  "legacyAudioHashMatch": true,
  "quizAnswerExplanationTolerance": true,
  "stateMatches": true,
  "plansCount": 1,
  "feedbackCount": 1,
  "eventsCount": 1,
  "nodeStatesCount": 1,
  "usageCharsPositive": true,
  "edgeCount": 1
}
```

**判定**：`PASS`（清单、全量 JSON、原件哈希、学习历史、`kind='image'` 后缀 `.png`/`.jpeg`/`.image` 回退、新旧音频与零他账号/已软删泄露均核对通过）

### AC2

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-ac2.ts
```

**真实输出**

```text
Warning: Indexing all PDF objects
Warning: Indexing all PDF objects
Warning: Indexing all PDF objects
{
  "ttsCallsForSharedAudio": 1,
  "siloBeforeA": [
    "c_e7d2b37b-692d-4b9e-b3c9-b6b6020b2de1/diagrams/qa2-n-a-0.svg",
    "c_e7d2b37b-692d-4b9e-b3c9-b6b6020b2de1/source/d_f961a383-a7ba-487a-a097-adb99807aa2a.pdf"
  ],
  "delACode": 204,
  "revokeMs": 29,
  "revokeChecks": {
    "graph": 404,
    "signedUrl": 404,
    "audio": 404,
    "audioStream": 404,
    "lecture": 404,
    "dupDelete": 404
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
    "status": "purged",
    "allClear": true,
    "sharedAudioPreserved": 1,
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
    }
  },
  "sharedAfterAInSilo": true,
  "userBStreamAfterADeleted": 200,
  "legacyOnlyAudio": {
    "sweepLeg": {
      "coursesPurged": 1,
      "usersPurged": 0,
      "failed": 0
    },
    "status": "purged",
    "allClear": true,
    "objectsResidual": 0,
    "audioRefsResidual": 0,
    "legStillInSilo": false
  },
  "legacyCustomKeyNormal": {
    "status": "purged",
    "allClear": true,
    "objectsResidual": 0,
    "legCStillInSilo": false
  },
  "legacyCustomKeyRetry": {
    "sweepLegCR1": {
      "coursesPurged": 0,
      "usersPurged": 0,
      "failed": 1
    },
    "sweepLegCR2": {
      "coursesPurged": 1,
      "usersPurged": 0,
      "failed": 0
    },
    "status": "purged",
    "allClear": true,
    "objectsResidual": 0,
    "legCRStillInSilo": true
  },
  "mixedShared": {
    "mixPreservedAfter1": {
      "inSilo": true,
      "blobRows": 1,
      "c2StreamStatus": 200
    },
    "mixAfter2": {
      "inSilo": false,
      "blobRows": 0,
      "verify2": {
        "courseId": "c_12e7f89f-9eaa-4735-b0dc-0e7a3e05a545",
        "status": "purged",
        "requestedAt": "2026-12-24T06:00:00.000Z",
        "purgeAfter": "2026-12-25T06:00:00.000Z",
        "purgedAt": "2026-12-25T07:00:00.000Z",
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
        "sharedAudioPreserved": 0
      }
    }
  },
  "legacyAccountDeletion": {
    "delAccLegCode": 204,
    "sweepAccLeg": {
      "coursesPurged": 0,
      "usersPurged": 1,
      "failed": 0
    },
    "status": "purged",
    "allClear": true,
    "objectsResidual": 0,
    "accLegStillInSilo": false
  },
  "schedulerAutoSweep": {
    "sfFirst": {
      "coursesPurged": 1,
      "usersPurged": 0,
      "failed": 1
    },
    "sfStatusBeforeRestart": "failed",
    "schedVerifyDue": {
      "courseId": "c_0da9bbd3-eb27-4126-a7c0-10fb3e8a206b",
      "status": "purged",
      "requestedAt": "2026-12-24T06:00:00.000Z",
      "purgeAfter": "2026-12-25T06:00:00.000Z",
      "purgedAt": "2026-12-25T07:00:00.000Z",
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
      "sharedAudioPreserved": 0
    },
    "schedDueSiloLeft": [],
    "schedVerifyFail": {
      "courseId": "c_ad2cee27-c161-487d-9508-091e5d3bf538",
      "status": "purged",
      "requestedAt": "2026-12-24T06:00:00.000Z",
      "purgeAfter": "2026-12-26T03:00:00.000Z",
      "purgedAt": "2026-12-25T07:00:00.000Z",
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
      "sharedAudioPreserved": 0
    },
    "schedFailObjStillInSilo": false,
    "schedFutureStatus": "pending"
  },
  "ghostVerify": {
    "ghostVerifyCode": 404,
    "ghostUserRows": "0"
  },
  "accountDeletion": {
    "delUserBCode": 204,
    "userBListAfterDel": 401,
    "userBExportAfterDel": 401,
    "userBVerifyPending": {
      "userId": "qa2-d-b",
      "status": "pending",
      "requestedAt": "2026-12-24T06:00:00.000Z",
      "purgeAfter": "2026-12-25T06:00:00.000Z",
      "allClear": false,
      "residuals": {
        "users": 1,
        "courses": 1,
        "plans": 0,
        "userNodeState": 0,
        "learningEvents": 0,
        "userStudyState": 0,
        "monthlyUsage": 0,
        "planFeedback": 0,
        "unreferencedAudioBlobs": 0,
        "objects": 1
      },
      "sharedAudioPreserved": 1
    },
    "sweepB": {
      "coursesPurged": 0,
      "usersPurged": 1,
      "failed": 0
    },
    "userBVerifyPurged": {
      "userId": "qa2-d-b",
      "status": "purged",
      "requestedAt": "2026-12-24T06:00:00.000Z",
      "purgeAfter": "2026-12-25T06:00:00.000Z",
      "purgedAt": "2026-12-25T07:00:00.000Z",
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
    "siloAfterB": []
  }
}
```

**判定**：`FAIL`（Round 1 两项原缺陷、混合共享引用与账号注销均已验证通过，但 `legacyCustomKeyRetry` 实证非默认 `audio/` 路径在首次 GC 失败后重试永久遗留物理对象且 `deletion-verify` 误报 `allClear: true, objectsResidual: 0`）

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-api04-r2/probe-ac3.ts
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
    "signedUrl": 200,
    "lectures": 200,
    "lecture": 200,
    "audio": 200,
    "audioStream": 200,
    "quiz": 200,
    "deletionVerify": 200,
    "exportHasCourse": 20,
    "listHasCourse": 1
  },
  "beforeOther": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "signedUrl": 200,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 404,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "otherDeleteAttempt": 404,
  "otherSseBefore": 404,
  "liveSseOpenedStatus": 200,
  "liveSseFirstChunkNonEmpty": true,
  "delCode": 204,
  "liveSseAfter": {
    "closed": true,
    "leakedPostDel": false
  },
  "afterOwnerPending": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "signedUrl": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 200,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "afterOtherPending": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "signedUrl": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 404,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "afterOwnerSsePending": 404,
  "afterOtherSsePending": 404,
  "afterOwnerPurged": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "signedUrl": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 200,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "afterOtherPurged": {
    "graph": 404,
    "state": 404,
    "docPages": 404,
    "pageBitmap": 404,
    "signedUrl": 404,
    "lectures": 404,
    "lecture": 404,
    "audio": 404,
    "audioStream": 404,
    "quiz": 404,
    "deletionVerify": 404,
    "exportHasCourse": 0,
    "listHasCourse": 0
  },
  "afterOwnerSsePurged": 404
}
```

**判定**：`PASS`（删除前、`pending`、`purged` 全阶段所有者与他账号完全隔离，在途 SSE 即刻关闭无泄露）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线核对 `BUNDLE_SHA256` | PASS | 独立重算 22 个非 `qa_reports/*` 文件 SHA-256 清单，`COUNT=22`、`BUNDLE_SHA256=cb85e30c4f85c581e9f0bf1b6e32fa20c22d74085c91de7382403e80ad485020` 与派工单一致 |
| `pnpm verify` | PASS | `VERIFY_EXIT=0`（日志 `.tmp/workflow/qa-api04-r2/verify.log`）：`eslint .` 通过；`tsc --noEmit` 与全部 9 包 `typecheck` Done；全仓测试 `1151 passed, 6 skipped, 0 failed`（schema 85、media 55 含 `synthesize.test.ts` 11、docparse 192、db 38+6skip、engine 207、agent 134、web 166、eval 32、api 127 含 `media03.integration.test.ts` 5 与 `api04.integration.test.ts` 6、root scripts 115）；`check-boundaries` 88 文件 0 违规；`check-strict` 正反例全 PASS |
| `packages/db` 迁移与 RLS | PASS | 单独传 `DATABASE_URL` 跑 `pnpm --filter @examgraph/db test`：`Test Files 2 passed (2)`, `Tests 44 passed (44)`（含 `0003_media03_api04.sql` 与闰月分区回填） |
| `pnpm schema:check` 与构建 | PASS | `SCHEMA_EXIT=0`（全部 32 个 schema 一致）；`MEDIA_BUILD_EXIT=0`（`dist/index.js` 60.49 KB）；`API_BUILD_EXIT=0`（`dist/server.js` 164.77 KB）。日志存 `.tmp/workflow/qa-api04-r2/{schema-check,build-media,build-api}.log` |
| `tts.ts` 单事务锁回归与竞态探针 | WARN（P3 非阻塞） | `media03.integration.test.ts` (5/5) 与 `synthesize.test.ts` (11/11) 均 PASS；`probe-tts-gc-race.ts` 实测软删恰好落在 `isCourseDeleted` 与 `objectStore.put` 之间时输出 `{"audioKeysCount":1,"audioBlobsCount":0,"nodeAudioRefs":[{"node_id":"n-r","status":"pending","hash":null}],"jobStatus":"running","courseDeletionStatus":"pending"}`，详见第三节非阻塞观察 1 |
| 公开契约与依赖 | PASS | `apps/api/package.json` 复用锁文件既有 `fflate@0.8.4` 并已登记 `docs/upstream-reuse.md`，无新增外部依赖包、无 `packages/schema` 字段变更 |
| ADR-3 与无密钥入库 | PASS | `check-boundaries` 88 文件 0 违规；22 个候选文件正则密钥扫描 `SECRET_SCAN_FILES=22 HITS=0` |

## 八、规格疑问（可选）

- 沿用 round 1 疑问：`examgraph.md §7.1` 未明确 `GET /api/v1/account/deletion-verify` 对已注销 `subject` 的 token 失效窗口，以及 `api.course_deletions` / `api.user_deletions` 墓碑保留周期；建议在 `docs/privacy.md` 明确。
- 新增说明：无 Bearer 的签名文件 URL（`/api/v1/files/:token`）按设计在课程活跃期允许持有效 token 者访问（`beforeOther.signedUrl: 200`），删除后立即 `404`；若产品后续要求强绑定当前登录态再评估是否调整。
- 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

`API-04` round 2 判定 **`FAIL`**：AC1（真实 SILO 全量导出、`kind='image'` 后缀 `.png`/`.jpeg`/`.image` 与隔离）与 AC3（删除前后及在途 SSE 隔离）均 `PASS`，`pnpm verify`（1151 passed, 6 skipped）、`db` 全量 44/44、构建与 `schema:check` 全绿；Round 1 两项原场景均已验证修复。**AC2 判定 `FAIL`**——实测非默认 `audio/` 键的 `public.audio_assets` 记录（同构于仓内 `api03.integration.test.ts`）在首次清理遇 S3 故障后重试永久遗留物理对象且 `deletion-verify` 误报 `allClear: true, objects: 0`（另附 `tts.ts` 竞态回滚孤立对象 P3 观察）。修复后开 round 3 复验；本次验收未修改任何源码、测试断言、规格或既有报告。
