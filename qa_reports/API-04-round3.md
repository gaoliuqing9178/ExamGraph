# 验收报告 · API-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | API-04 |
| feature_title | 导出、删除与删除验证：全量 zip 导出；删除课程 24 小时内物理清除；验证接口返回各类资产残留计数 |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-24 / T11** |
| 报告生成时间 | 2026-12-24 15:28 |
| 代码基线 | `HEAD e8e0e6759451f600f4640cac36fecb7da3220a51` + 22 个待提交变更（排除 `qa_reports/*`，清单 SHA-256 `BUNDLE_SHA256=fd5e3054ea4a36c2299ca9fd1bc3e5fc6aa9bb493daccb67ced21f468dd3f3a8`，验收方独立重算一致） |
| 验收方 | `qa-api04-r3`（独立验收子代理） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 真实 Postgres + SILO 下导出 `200 application/zip`（27 文件、26 项 `manifest.json` 零失配、零多余路径），PDF/`.png`/`.jpeg`/`.image` 回退/SVG/新音频与非默认路径遗留音频 SHA-256 全一致，完整 JSON 与学习历史可核对，零他账号及已软删课程泄露，见第六节 AC1 |
| AC2 | **PASS** | 真实 Postgres + SILO 下 Round 2 P1 缺陷已闭环：非默认 `audio/` 键（`audio/custom-legacy/<run>.mp3`、`hash='audio_n1_<run>'` + `storage_key='audio/a-<run>.mp3'` 并存 `audio_blobs`、账号注销非默认键）均持久化到 `candidate_audio_keys`，首次 GC 故障时验证接口均准确报 `status: "failed", allClear: false, objects: 1/2`（零假阴性），重试清扫后物理对象与 `audio_blobs` 全部归零；正向混合共享引用、内置调度器自动清到期 `pending` 与未到期 `failed` 墓碑（均含非默认 `audio/` 键）、伪造残留篡改防护、幽灵账号 `404` 与账号注销均实测通过；另附 1 项低概率双表双路径合成边界 P2/P3 观察，见第三节与第六节 AC2 |
| AC3 | **PASS** | 真实 Postgres + SILO + HTTP SSE 实测：删除前所有者 11 端点全 `200` 且 SSE 建连正常，他账号 10 鉴权端点 + `DELETE` + SSE 全 `404`/零导出（公开签名 URL 按设计在未删前无需 Bearer）；`DELETE /courses/:id` 与 `DELETE /account` 均立即断开在途 SSE 且无 `POST_DEL_LEAK`/`POST_ACC_DEL_LEAK`；`pending` 与 `purged` 两阶段所有者 9 业务端点、签名 URL 与 SSE 全 `404`，他账号全程全 `404`/零导出，见第六节 AC3 |

## 三、通过 / 失败原因

全部 AC 达成。

### Round 2 缺陷与观察项复验结果（均已修复）
- **Round 2 缺陷 1（AC2 P1：非默认 `public.audio_assets` `audio/` 键首次 GC 故障后重试永久遗留且误报 `allClear: true`）**：已修复。`packages/db/drizzle/0003_media03_api04.sql` 为 `api.course_deletions` 与 `api.user_deletions` 新增 `candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb`（含 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`）；`apps/api/src/routes/delete.ts` 将 `public.audio_assets` 的全部 `audio/` 真实键以 `{ hash, storageKey }` 持久化至墓碑（不混入 `scoped_object_keys`），并在 `purgeCourse` / `purgeUser` / `gcAudioBlobIfUnreferenced` / `countCourseResiduals` / `/api/v1/account/deletion-verify` 全链路消费。真实 Postgres + SILO 实测 `legacyCustomKeyRetry`、`api03PatternWithBlobRetry`、`legacyAccountDeletionRetry`、`schedulerAutoSweep` 及 `tamperPurgedGuard` 均无假阴性且重试清扫后物理对象归零。
- **Round 2 观察 1（`tts.ts` 发布事务竞态回滚孤儿对象）**：已修复。`apps/api/src/workers/tts.ts:536-629` 在持有 `audio_gc:<hash>` 锁后立即复核课程未软删与 `job` 行存在且未取消，并在 `objectStore.put` 后若事务回滚且 `audio_blobs` 无该 hash 时清理新写入对象。独立探针 `probe-tts-race.ts` 验证双窗口均输出 `audioKeys: [], chunkKeys: [], audioBlobsCount: 0`。
- **Round 2 观察 2（`enqueueAudioBatch` 忽略 `bindCachedAudio` 返回值）**：已修复。`apps/api/src/workers/tts.ts:942-953` 已检查 `if (bound)` 并在并发被 GC 时回退 `executeAudioJob`。
- **Round 2 观察 3（`startDeletionSweepScheduler` 停表不等待在途扫描）**：已修复。`apps/api/src/routes/delete.ts:446-455` 返回 `async () => { stopped = true; clearInterval(timer); if (inFlight !== null) await inFlight; }`，`apps/api/src/server.ts:163` `await stopDeletionSweep()`。
- **Round 2 观察 4（`api04.integration.test.ts:809` 未测未到期 `failed` 墓碑）**：已修复，用例体已同时插入未到期 `failed` 墓碑并由内置调度器清扫至 `allClear: true`。

### 非阻塞观察（不影响 AC1/AC2/AC3 判定）
1. **P2/P3 双表双路径反向混合共享边界（`apps/api/src/routes/delete.ts:193-198`、`probe-ac2.ts` `mixedSharedReverseCustom`）**：人工用 SQL 同时构造两门课共享同一 `hash` 但指向两个不同物理对象时——课程 MR1 仅含 `public.audio_assets(hash=H, storage_key='audio/custom-mixr/<run>.mp3')`，课程 MR2 仅含 `api.node_audio_assets(hash=H)` + `api.audio_blobs(hash=H, storage_key='audio/H.mp3')`。先删 MR1 时因 `refs === 1` 保留两份对象（`mr1Verify.allClear: true, sharedAudioPreserved: 1`）；再删 MR2 时因 MR2 墓碑不含 MR1 的 `candidate_audio_keys`，`gcAudioBlobIfUnreferenced` 仅删除 `audio/H.mp3` 与 `api.audio_blobs`，遗留 `audio/custom-mixr/<run>.mp3`（`mr2Verify.allClear: true, objects: 0`，但重查 `mr1VerifyRecheck` 诚实报出 `status: "purged", allClear: false, objects: 1`，无假阴性）。生产路径 `tts.ts:127` 仅写 `audio/<hash>.mp3` 且不写 `public.audio_assets`，单表共享（`public.audio_assets.hash` 为 PK）亦不可能触发；若后续要覆盖该合成边界，可在 `gcAudioBlobIfUnreferenced` 于 `refs === 0` 时顺带合并查询 `api.course_deletions` / `api.user_deletions` 中含同一 `hash` 的 `candidate_audio_keys`。
2. **P3 `0003_media03_api04.sql` 裸 SQL 重放不幂等（`packages/db/drizzle/0003_media03_api04.sql:65-100`）**：`drizzle migrate()` 重复执行幂等通过（`drizzleReMigrateOk: true`），且 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS candidate_audio_keys` 单跑通过；但直接对已迁移库重放整份 SQL 会报 `policy "audio_blobs_owner_read" for table "audio_blobs" already exists`（仅 `courses_not_deleted` 带 `DROP POLICY IF EXISTS`）。
3. **P3 `tts.ts` 回滚兜底删对象在 `ROLLBACK` 释放锁之后（`apps/api/src/workers/tts.ts:614-627`）**：极端并发下若两 worker 合成同一 `hash` 且前者回滚后、`pool.query` 查 `audio_blobs` 前后者恰好 `put` 完但尚未提交行，存在理论 TOCTOU 删对象窗口；可通过在释放锁前（或用会话级锁）完成存在性检查与删除消除。
4. **环境清理披露**：本轮严格按精确键列表清理自建 SILO 对象（`CLEANED_QA3_AC1_KEYS=9`、`CLEANED_QA3_AC2_KEYS=15`、`CLEANED_QA3_AC3_KEYS=4`），未执行清空 bucket 操作；收尾检查 `check-leftovers.ts` 确认 `leftoverDbs: []`、`qa3Keys: []`（另注 `totalBucketKeys: 0` 系 round 2 已披露的历史清空状态）。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node v22.20.0 / pnpm 11 / Docker Postgres(localhost:15432) / SILO(localhost:9000)
Set-Location H:\ExamGraph
git rev-parse HEAD
git status -sb

$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:S3_ENDPOINT = 'http://localhost:9000'
$env:S3_ACCESS_KEY_ID = 'examgraph_dev'
$env:S3_SECRET_ACCESS_KEY = 'examgraph_dev_secret'
$env:MINIO_BUCKET = 'examgraph'

# 1. AC1 导出、哈希、扩展名回退与隔离
pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-ac1.ts

# 2. AC2 软删撤销、非默认 legacy 键失败重试/无假阴性、共享引用、内置调度器、账号注销与篡改防护
pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-ac2.ts

# 3. AC3 删除前后及在途 SSE（含课程删除与账号注销）隔离
pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-ac3.ts

# 4. tts.ts 软删双竞态窗口回滚清理探针
pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-tts-race.ts

# 5. 0003 迁移列校验与幂等性探针
pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-migration.ts

# 6. 零残留检查（只读）
pnpm exec tsx .tmp/workflow/qa-api04-r3/check-leftovers.ts
```

**复现稳定性**：每次必现（全部探针退出码 `0`）。

**最小复现数据**：
- `.tmp/workflow/qa-api04-r3/probe-ac{1,2,3}.ts`、`.tmp/workflow/qa-api04-r3/probe-tts-race.ts`、`.tmp/workflow/qa-api04-r3/probe-migration.ts`、`.tmp/workflow/qa-api04-r3/check-leftovers.ts`
- `apps/api/src/routes/delete.ts`、`apps/api/src/routes/export.ts`、`apps/api/src/workers/tts.ts`、`packages/db/drizzle/0003_media03_api04.sql`

## 五、解决方案

本轮 `API-04` 全部 AC 已通过，无需阻断性修复。后续若排期处理第三节非阻塞观察项：
- **改动文件**：`apps/api/src/routes/delete.ts:193-198`（观察 1）、`packages/db/drizzle/0003_media03_api04.sql:65-100`（观察 2）、`apps/api/src/workers/tts.ts:614-627`（观察 3）。
- **建议改动**：
  1. 观察 1：在 `gcAudioBlobIfUnreferenced` 确认 `refs === 0` 时，补充查询 `api.course_deletions` / `api.user_deletions` 的 `candidate_audio_keys` 中匹配同一 `hash` 的遗留键并纳入删除集合。
  2. 观察 2：为 `0003` 中其余 4 条 `CREATE POLICY` 补上 `DROP POLICY IF EXISTS`（如 `0003` 已随本批提交，则在新迁移中保持幂等，不回改历史迁移）。
  3. 观察 3：在 `tts.ts` `catch` 中改用独立锁或延迟至释放前执行存在性确认与新对象删除。
- **回归风险**：修改 `gcAudioBlobIfUnreferenced` 须保留「`refs > 0` 时绝不删除任何共享键」不变量；改动后须复跑 `api04.integration.test.ts` 与 `media03.integration.test.ts`。
- **预计工作量**：0.5–1 小时（非阻塞）。

**验收复跑清单**
- 当前无需复跑 `API-04`；若后续按上述观察项修改 `delete.ts` 或 `tts.ts`，复跑 `API-04` AC2 与 `tts.ts` 竞态探针。

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; $env:S3_ENDPOINT = 'http://localhost:9000'; $env:S3_ACCESS_KEY_ID = 'examgraph_dev'; $env:S3_SECRET_ACCESS_KEY = 'examgraph_dev_secret'; $env:MINIO_BUCKET = 'examgraph'; pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-ac1.ts | Tee-Object -FilePath .tmp/workflow/qa-api04-r3/probe-ac1-v2.out
```

**真实输出**（退出码 `AC1_V2_EXIT=0`）

```text
Warning: Indexing all PDF objects
Warning: Indexing all PDF objects
{
  "statusCode": 200,
  "contentType": "application/zip",
  "cacheControl": "private, no-store",
  "contentDisposition": "attachment; filename=\"examgraph-export-2026-12-24.zip\"",
  "manifestUserId": "qa3-exp-a-qa3ac1_1798097295207",
  "manifestCourseIds": [
    "c_bf379568-f033-4293-aeaf-f020ed814b74"
  ],
  "entryCount": 27,
  "manifestFileCount": 26,
  "manifestMismatches": [],
  "extraPaths": [],
  "leakedUserB": false,
  "leakedSoftDeleted": false,
  "pdfHashMatch": true,
  "pngUploadStatus": 202,
  "pngPath": "courses/c_bf379568-f033-4293-aeaf-f020ed814b74/files/d_83d73dee-6b43-47c0-8068-578326336369.png",
  "pngHashMatch": true,
  "jpegUploadStatus": 202,
  "jpegPath": "courses/c_bf379568-f033-4293-aeaf-f020ed814b74/files/d_4763d657-5781-45c5-8218-536379bf20d9.jpeg",
  "jpegHashMatch": true,
  "noextUploadStatus": 415,
  "noextPath": "courses/c_bf379568-f033-4293-aeaf-f020ed814b74/files/d_noext_qa3ac1_1798097295207.image",
  "noextHashMatch": true,
  "svgHashMatch": true,
  "readyAudioHashMatch": true,
  "legacyCustomAudioHashMatch": true,
  "quizPayloadCheck": true,
  "stateCheck": true,
  "edgeCount": 1,
  "plansCount": 1,
  "feedbackCount": 1,
  "nodeStatesCount": 1,
  "eventsCount": 1,
  "usageCharsPositive": true
}
CLEANED_QA3_AC1_KEYS=9
```

**判定**：`PASS`（清单、全量 JSON、原件哈希、`kind='image'` `.png`/`.jpeg`/`.image` 回退、SVG、新旧及非默认路径遗留音频、学习历史均匹配，零他账号及已软删课程泄露；`noextUploadStatus: 415` 系上传门禁按预期拒绝伪造 magic bytes，`.image` 回退经直写 DB+SILO 验证导出路径与 SHA-256 一致）

### AC2

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; $env:S3_ENDPOINT = 'http://localhost:9000'; $env:S3_ACCESS_KEY_ID = 'examgraph_dev'; $env:S3_SECRET_ACCESS_KEY = 'examgraph_dev_secret'; $env:MINIO_BUCKET = 'examgraph'; pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-ac2.ts | Tee-Object -FilePath .tmp/workflow/qa-api04-r3/probe-ac2.out
```

**真实输出**（退出码 `AC2_EXIT=0`）

```text
Warning: Indexing all PDF objects
Warning: Indexing all PDF objects
{
  "ttsCallsForSharedAudio": 1,
  "siloBeforeA": [
    "c_717345c4-5f48-431a-9254-2da5160ad832/diagrams/n-a-0.svg",
    "c_717345c4-5f48-431a-9254-2da5160ad832/source/d_4b5ed7cf-34e6-4015-9373-128fb6b54035.pdf"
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
    "courseId": "c_717345c4-5f48-431a-9254-2da5160ad832",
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
    "sharedAudioPreserved": 1
  },
  "sharedAfterAInSilo": true,
  "userBStreamAfterADeleted": 200,
  "legacyOnlyDefault": {
    "sweepLegDef": {
      "coursesPurged": 1,
      "usersPurged": 0,
      "failed": 0
    },
    "status": "purged",
    "allClear": true,
    "objects": 0,
    "stillInSilo": false
  },
  "legacyCustomKeyRetry": {
    "tombstoneKeysPersisted": [
      {
        "hash": "qa3-lcr-qa3ac2_1798095201462",
        "storageKey": "audio/custom-legacy/qa3ac2_1798095201462.mp3"
      }
    ],
    "sweep1": {
      "coursesPurged": 0,
      "usersPurged": 0,
      "failed": 1
    },
    "verifyAfterFail": {
      "status": "failed",
      "allClear": false,
      "objects": 1
    },
    "stillInSiloAfterFail": true,
    "sweep2": {
      "coursesPurged": 1,
      "usersPurged": 0,
      "failed": 0
    },
    "verifyAfterRetry": {
      "status": "purged",
      "allClear": true,
      "objects": 0
    },
    "stillInSiloAfterRetry": false
  },
  "api03PatternWithBlobRetry": {
    "sweep1": {
      "coursesPurged": 0,
      "usersPurged": 0,
      "failed": 1
    },
    "verifyAfterFail": {
      "status": "failed",
      "allClear": false,
      "objects": 2,
      "unreferencedAudioBlobs": 1
    },
    "sweep2": {
      "coursesPurged": 1,
      "usersPurged": 0,
      "failed": 0
    },
    "verifyAfterRetry": {
      "status": "purged",
      "allClear": true,
      "objects": 0,
      "unreferencedAudioBlobs": 0
    },
    "customLeft": false,
    "blobLeft": false
  },
  "legacyAccountDeletionRetry": {
    "delCode": 204,
    "coursesAfterDel": 401,
    "sweep1": {
      "coursesPurged": 0,
      "usersPurged": 0,
      "failed": 2
    },
    "verifyAfterFail": {
      "status": "failed",
      "allClear": false,
      "objects": 1
    },
    "sweep2": {
      "coursesPurged": 0,
      "usersPurged": 1,
      "failed": 0
    },
    "verifyAfterRetry": {
      "status": "purged",
      "allClear": true,
      "objects": 0
    },
    "stillInSilo": false
  },
  "mixedSharedForward": {
    "mixPreservedAfter1": {
      "inSilo": true,
      "blobRows": 1,
      "c2StreamStatus": 200
    },
    "mixAfter2": {
      "inSilo": false,
      "blobRows": 0,
      "verify2": {
        "courseId": "c_74649f7f-9b93-45a3-853f-7c8824a5f3d0",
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
  "mixedSharedReverseCustom": {
    "mr1AfterDel": {
      "customKeyInSilo": true,
      "blobKeyInSilo": true,
      "mr1Verify": {
        "courseId": "c_08005025-6480-4499-9e2d-cafcdf8fec4e",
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
        "sharedAudioPreserved": 1
      }
    },
    "mr2AfterDel": {
      "customKeyInSilo": true,
      "blobKeyInSilo": false,
      "blobRows": 0,
      "mr2Verify": {
        "courseId": "c_da940efc-75b5-4a2c-bc5e-5eab89712b32",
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
      "mr1VerifyRecheck": {
        "courseId": "c_08005025-6480-4499-9e2d-cafcdf8fec4e",
        "status": "purged",
        "requestedAt": "2026-12-24T06:00:00.000Z",
        "purgeAfter": "2026-12-25T06:00:00.000Z",
        "purgedAt": "2026-12-25T07:00:00.000Z",
        "allClear": false,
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
          "objects": 1
        },
        "sharedAudioPreserved": 0
      }
    }
  },
  "schedulerAutoSweep": {
    "dueStatus": "purged",
    "dueAllClear": true,
    "dueObjLeft": false,
    "failStatus": "purged",
    "failAllClear": true,
    "failObjLeft": false,
    "futureStatus": "pending"
  },
  "tamperPurgedGuard": {
    "status": "purged",
    "allClear": false,
    "objects": 1
  },
  "ghostVerify": {
    "ghostVerifyCode": 404,
    "ghostUserRows": "0"
  },
  "accountDeletionB": {
    "delUserBCode": 204,
    "userBListAfterDel": 401,
    "userBExportAfterDel": 401,
    "userBVerifyPending": {
      "userId": "qa3-d-b-qa3ac2_1798095201462",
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
      "userId": "qa3-d-b-qa3ac2_1798095201462",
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
CLEANED_QA3_AC2_KEYS=15
```

**判定**：`PASS`（Round 2 缺陷及全部核心 AC2 场景均实测通过；`mixedSharedReverseCustom` 人工双表双路径边界已如实记录于第三节非阻塞观察 1）

### AC3

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL = 'postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; $env:S3_ENDPOINT = 'http://localhost:9000'; $env:S3_ACCESS_KEY_ID = 'examgraph_dev'; $env:S3_SECRET_ACCESS_KEY = 'examgraph_dev_secret'; $env:MINIO_BUCKET = 'examgraph'; pnpm exec tsx .tmp/workflow/qa-api04-r3/probe-ac3.ts | Tee-Object -FilePath .tmp/workflow/qa-api04-r3/probe-ac3.out
```

**真实输出**（退出码 `AC3_EXIT=0`）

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
    "exportHasCourse": 19,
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
  "afterOwnerSsePurged": 404,
  "accountDeleteSse": {
    "openedStatus": 200,
    "firstChunkNonEmpty": true,
    "delAccCode": 204,
    "accSseAfter": {
      "closed": true,
      "leakedPostDel": false
    }
  }
}
CLEANED_QA3_AC3_KEYS=4
```

**判定**：`PASS`（删除前、`pending`、`purged` 全阶段及课程删除/账号注销双场景下均与他账号完全隔离，在途 SSE 立即断开零泄露）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线核对 `BUNDLE_SHA256` | PASS | 独立重算 22 个非 `qa_reports/*` 文件 SHA-256 清单，`COUNT=22`、`BUNDLE_SHA256=fd5e3054ea4a36c2299ca9fd1bc3e5fc6aa9bb493daccb67ced21f468dd3f3a8` 与派工单一致 |
| `pnpm verify` | PASS | `VERIFY_EXIT=0`（未设全局 `DATABASE_URL`，仅传 `EXAMGRAPH_TEST_DATABASE_URL` + `EXAMGRAPH_PG_TEST=1`；日志 `.tmp/workflow/qa-api04-r3/verify.log`）：`eslint .` 通过；`tsc --noEmit` 与全部 9 包 `typecheck` Done；全仓测试 `1152 passed, 6 skipped, 0 failed`（schema 85、media 55 含 `synthesize.test.ts` 11、db 38+6skip、docparse 192、engine 207、agent 134、web 166、eval 32、api 128 含 `media03.integration.test.ts` 5 与 `api04.integration.test.ts` 7、root scripts 115）；`check-boundaries` 88 文件 0 违规；`check-strict` 正反例全 PASS |
| `packages/db` 迁移与 RLS + `0003` 列校验 | PASS | 单独传 `DATABASE_URL` 跑 `pnpm --filter @examgraph/db test`（`DB_TEST_EXIT=0`）：`Test Files 2 passed (2)`, `Tests 44 passed (44)`。`probe-migration.ts`（`MIGRATION_EXIT=0`）验证 `api.course_deletions.candidate_audio_keys` 与 `api.user_deletions.candidate_audio_keys` 均为 `jsonb` 默认 `'[]'::jsonb`，`drizzleReMigrateOk: true`，`colsAfterAlterAddIfNotExists` 两表补列成功（裸 SQL 重放报错记录于观察 2） |
| `pnpm schema:check` 与构建 | PASS | `SCHEMA_EXIT=0`（全部 32 个 schema 一致）；`MEDIA_BUILD_EXIT=0`（`dist\index.js` 60.49 KB、`dist\index.d.ts` 13.18 KB）；`API_BUILD_EXIT=0`（`dist\server.js` 169.01 KB、`dist\queue.js` 3.32 KB、`dist\workers\vision.js` 1.93 KB）。日志存 `.tmp/workflow/qa-api04-r3/{schema-check,build-media,build-api}.log` |
| `tts.ts` 软删竞态回滚探针 | PASS | `TTS_RACE_EXIT=0`（`.tmp/workflow/qa-api04-r3/probe-tts-race.out`）：`probe1LockRecheck`（软删落在 `isCourseDeleted` 与锁内复核之间）`{"injected":true,"audioPutCalls":0,"audioKeys":[],"chunkKeys":[],"audioBlobsCount":0}`；`probe2PostPutRollbackCleanup`（软删落在 `objectStore.put` 期间迫使 RLS 回滚）`{"injected":true,"audioPutCalls":1,"audioDeleteCalls":1,"audioKeys":[],"chunkKeys":[],"audioBlobsCount":0}` |
| 公开契约与依赖 | PASS | `apps/api/package.json` 仅增 `@examgraph/media: workspace:*` 与复用锁文件既有 `fflate: 0.8.4`（已登记 `docs/upstream-reuse.md`），`pnpm-lock.yaml` 无外部新包，无 `packages/schema` 字段变更 |
| ADR-3 与无密钥入库 | PASS | `check-boundaries` 合计 88 文件 0 违规；22 个候选文件正则扫描 `SECRET_SCAN_FILES=22 HITS=0` |
| 本轮测试环境清理 | PASS | `check-leftovers.ts`（`LEFTOVERS_EXIT=0`）输出 `{"leftoverDbs":[],"totalBucketKeys":0,"qa3Keys":[]}` |

## 八、规格疑问（可选）

- 沿用 round 1/2：`examgraph.md §7.1` 未明确 `GET /api/v1/account/deletion-verify` 对已注销 `subject` 的 token 失效窗口以及墓碑表保留周期，建议在 `docs/privacy.md` 明确。
- 沿用 round 2：无 Bearer 签名文件 URL（`/api/v1/files/:token`）按设计在课程活跃期允许持有效 token 者访问（`beforeOther.signedUrl: 200`），删除后立即 `404`；若后续要求强绑定登录态需另行裁决。
- 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

`API-04` round 3 判定 **`PASS`**：AC1（真实 SILO 全量导出、`kind='image'` `.png`/`.jpeg`/`.image` 回退、非默认遗留音频哈希与隔离）、AC2（Round 2 P1 非默认 `audio/` 键失败重试与无假阴性守卫、`api03` 同构键并存 `audio_blobs`、账号注销非默认键重试、混合共享、内置周期调度自动清到期 `pending` 与未到期 `failed` 墓碑及篡改防护）与 AC3（删除前后及课程/账号双场景实时 SSE 断开隔离）全部实测通过；`BUNDLE_SHA256` 一致、`pnpm verify`（1152 passed, 6 skipped）、`db` 全量 44/44、`schema:check`（32/32）、`@examgraph/media`/`@examgraph/api` 构建与 `tts.ts` 软删双竞态窗口回滚探针全绿。另有 3 项非阻塞 P2/P3 观察（双表双路径反向混合共享合成边界、裸 SQL 重放 `0003` 缺 `DROP POLICY IF EXISTS`、回滚删对象锁外 TOCTOU 窗口）供后续排期参考。本次验收未修改任何源码、测试断言、规格或既有报告，自建 `qa3-*` 对象与临时库已清理归零。
