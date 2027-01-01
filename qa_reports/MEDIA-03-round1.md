# 验收报告 · MEDIA-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | MEDIA-03 |
| feature_title | TTS 合成管线：分片并行、拼接、句级时间轴对齐、内容哈希全局缓存、字符预算控制 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-24 / T10** |
| 报告生成时间 | 2026-12-24 14:32 |
| 代码基线 | `HEAD e8e0e6759451f600f4640cac36fecb7da3220a51` + 22 个待提交变更（清单 SHA-256 `BUNDLE_SHA256=d0e052e98f5ea15121b34a607866ae2079d9a3784ea1d861b266b5e63d87bbed`，验收方独立重算一致） |
| 验收方 | `qa-media03-api04-r1`（独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 同用户二次生成与跨用户/跨课程同讲义同音色均 `cached: true`、`deltaCalls: 0`、`outboundFetchCount: 0`，计费仅记一次（`usageU1Chars=792`，`usageU2Chars=0`），见第六节 AC1 |
| AC2 | **FAIL** | 缺少 `qa_template.md §3.5` 要求的人工听测 3 段凭据与逐句偏移记录（`data/reports/` 中无对应人工记录文件）；仅机器辅助诊断不构成人工凭据，见第三节与第六节 AC2 |
| AC3 | **PASS** | 真实 Ark 两分片与拼接件 `chunk0=39456ms` + `chunk1=21984ms` = `combined=61440ms`，`frameDiffMs=0`、`ffprobeDiffMs=0`（< 100ms），字节级一致且 `ffmpeg` 解码退出 0，见第六节 AC3 |
| AC4 | **PASS** | 超 12 万字（`195327` 字，6 节点不同长度）经 `enqueueAudioBatch` 按主线顺序 + confusion + 缓存零计费选出 `115155 ≤ 120000` 字，未排入节点在 `POST /plan` 中为 `audioStatus: "none"`，见第六节 AC4 |
| AC5 | **PASS** | 5 分片中第 3 片（index 2）失败耗尽 3 次重试后，任务 `failed`、发 `asset_failed`（无 `asset_ready`）、`GET /audio` 返回 `202 { status: 'failed' }` 无假 `hash/storageKey/segments` 且保留 `scriptText`、临时分片清空、原讲义 `200`、计划 `audioStatus='none'`、同课已缓存节点仍 `200` 可播，见第六节 AC5 |

## 三、通过 / 失败原因

### AC2 失败（缺失人工凭据，按 `qa_template.md §3.2 / §3.5` 判 FAIL）

- **期望**：按 `feature_list.json` 的 `MEDIA-03` AC2 要求「句级时间轴与音频对齐误差 < 300ms」，复现方式为「**人工听 3 段核对**」，证据要求为「**逐句偏移记录**」。依据 `qa_template.md §3.2` 与 `§3.5`，需要人工凭据的 AC 若缺失声明人原文/日期/逐句实听核对记录，**必须判 `FAIL`（不得判 `BLOCKED`，也不得以验收方或机器间接指标替代）**。
- **实际**：
  1. 扫描 `data/reports/` 仅存在 `engine-bench.json`、`gate02-human-walkthrough-2026-12-22.md`、`gate02-human-walkthrough-r3-2026-12-23.md`、`parse-matrix.json`、`parse01`、`web05-human-trial-2026-12-18.md`，**无任何 `MEDIA-03` 人工听测记录文件**（`media03HumanCredentialFiles: []`）。
  2. `.tmp/workflow/media03/` 仅含 1 份讲义样本（`chunk-0.mp3`、`chunk-1.mp3`、`combined.mp3` 与机器生成 `report.json`），不含人工听测人、日期、听测 3 段音频的逐句实听偏移记录或独立性声明。
  3. 验收方作为 AI 子代理不得自行伪造或冒充人工听测结果。
- **补充机器诊断（仅定位参考，不替代人工凭据）**：
  - 对 `.tmp/workflow/media03/combined.mp3` 运行 `ffmpeg -af silencedetect` 见多数句间切换落在静音区间；分片接缝 `39.456s` 处存在 `39.317s–39.543s`（`0.226s`）静音，报告标注 `outline-2-s2` 结束 `39200ms`、`outline-2-s3` 起始 `39456ms`。
  - `probe-media03-ac2-diag.ts` 对重复词、中文标点、400ms 停顿及缺词边界拒绝伪造（`TTS_INVALID_TIMESTAMPS`）校验正常。
- **定位**：交付物缺失 `data/reports/media03-human-listening-<YYYY-MM-DD>.md`（人工听测凭据文件）；相关真实合成产物目录 `.tmp/workflow/media03/`（仅 1 段 61.44s 讲义，未覆盖 3 段独立样本）。
- **影响范围**：无法确认真实合成音频的听感句级对齐误差（尤其跨分片接缝与含 400ms `<break>`、重复词、formula 口语段）是否全部 < 300ms。
- **严重级别**：P1（AC2 未满足 `qa_template.md §3.5` 验收条件，阻断归档）。

### 非阻塞代码观察（不影响 AC1/AC3/AC4/AC5 判定，建议后续修补）

1. **P2 并发竞态（`apps/api/src/workers/tts.ts:456-507` 与 `322,1271`）**：
   - `executeAudioJob` 在 `audio_gc:<hash>` advisory lock 外调用 `objectStore.put(storageKey, ...)`（line 456），在事务 A 提交写入 `api.audio_blobs` 后释放锁（line 484），再到事务 B 写入 `api.node_audio_assets`（line 497）。若他课删除的 `gcAudioBlobIfUnreferenced` 恰好在事务 A 与事务 B 间执行，会看到引用计数为 0 而删掉物理音频与 `api.audio_blobs`，导致事务 B 外键违例。
   - `POST /api/v1/courses/:id/audio/:nodeId` 调用 `findGlobalAudioBlob`（line 1271）在锁外完成，随后 `bindCachedAudio`（line 322）才取锁插引用，存在同类极窄窗口竞态。
2. **P3 未使用配置项与未接线批量入口**：
   - `apps/api/src/server.ts:230` 将 `maxTtsCharsPerCourse` 传入 `registerAudioRoutes`，但 `registerAudioRoutes`（`apps/api/src/workers/tts.ts:912-1313`）从未读取 `deps.maxTtsCharsPerCourse`。实测 `probe-media03-ac4.ts` 中 `POST /audio/n-main-3-toobig` 将累计字符推至 `145211 > 120000`（受月额度限制，符合 §5.8「可点击生成（将占用配额）」文案，但建议移除死字段或补充说明）。
   - `enqueueAudioBatch` 目前仅在 `apps/api/src/media03.integration.test.ts` 中调用，尚未接入 S10 后台队列 worker 或 HTTP 触发入口（待 `GATE-01` / S1–S12 接线批次收口）。
3. **P3 哈希拼接分隔符（`packages/media/src/synthesize.ts:552`）**：实现为 `sha256(voiceProfileId + '\n' + scriptText)`，相比 §5.8 正文描述的 `sha256(voiceProfileId + 口播稿)` 多了 `\n` 防碰撞分隔符，工程上更安全，可在规格文档同步注明。
4. **P3 LAME Info 帧剥离后的 `ffprobe` 差异**：在自制 `ffmpeg` 3 分片测试中，原始分片带 LAME Info/Xing 帧时 `ffprobe` 显示裁剪后时长 `1300+2700+1900=5900ms`，剥离 Info 帧保留原始 MPEG 帧后总时长为 `6096ms`（每片含约 65ms 编码填充），`frameDiffMs=0`、`extractVsProbeDiffMs=0`，但对比原始带 Info 分片 `ffprobe` 合计差 `196ms`。真实火山方舟 Ark 产出（无 LAME Info 裁剪差）两项误差均为 `0ms`。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node v22.20.0 / pnpm 11 / Docker Postgres(localhost:15432) / SILO(localhost:9000) / ffprobe / ffmpeg
Set-Location H:\ExamGraph
git rev-parse HEAD
git status -sb

# 1. 复现 AC2 缺失人工凭据与对齐诊断
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac2-diag.ts

# 2. 复现 AC1 / AC3 / AC4 / AC5（各自独立库，结束后自动 DROP）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac1.ts
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac3.ts
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac4.ts
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac5.ts

# 3. 复现全量门禁与构建（勿设全局 DATABASE_URL）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/media build
pnpm --filter @examgraph/api build
```

**复现稳定性**：每次必现（`AC2` 缺人工凭据稳定复现；`AC1/AC3/AC4/AC5` 与 `pnpm verify` 均稳定通过）。

**最小复现数据**：
- `data/reports/`（无 `MEDIA-03` 人工听测记录）
- `.tmp/workflow/media03/{chunk-0.mp3,chunk-1.mp3,combined.mp3,report.json}`
- `.tmp/workflow/qa-media03-api04/probe-media03-ac{1,2-diag,3,4,5}.ts`

## 五、解决方案

**修复方案 A（推荐，解决 AC2）**
- 新增人工听测记录文件：`data/reports/media03-human-listening-<YYYY-MM-DD>.md`（不修改源码与测试断言）。
- 具体动作：
  1. 使用 `scripts/media03-tts.ts`（或扩展样本列表，不打印 `ARK_API_KEY`）生成至少 **3 段**不同真实讲义音频（建议涵盖：纯文本中文标点+重复词段、跨 2+ 分片接缝段、含 400ms `<break>` 或公式口语段），保留各自 mp3 与 `report.json` 路径及哈希。
  2. 由**非开发 Agent、非验收 Agent 的真人听测者**逐段逐句实听，记录每句「`sentenceId` / 音频实听起始 ms / 报告 `startMs` / 误差 ms（需全部 `|delta| < 300ms`）/ 备注」、听测日期与声明人署名（建议附 `data/reports/` 独立声明格式，参照 `web05-human-trial-2026-12-18.md`）。
  3. 若实听发现跨分片接缝或句末标点误差 ≥ 300ms，则定位 `packages/media/src/synthesize.ts` 的 `alignChunkWordBoundaries`（尤其 `chunk-1` 起始偏移与 `maxLookahead`）及 `packages/media/src/tts/volcengine.ts` 的 `buildVolcenginePrompt` 修正后再重新合成复听。
- 顺带建议（非 AC2 阻断，可合并到后续修复提交）：
  - 在 `apps/api/src/workers/tts.ts` 中将 `api.audio_blobs` 插入与 `api.node_audio_assets` 绑定合并至同一 `audio_gc:<hash>` 事务锁内，并对 `bindCachedAudio` 加「blob 缺失则回退重合成」保护，消除与 `API-04` GC 的极窄竞态；
  - 清理或注释 `AudioRouteDeps.maxTtsCharsPerCourse` 未使用字段。
- 回归风险：仅补人工记录时零代码回归；若修改 `tts.ts` 事务锁需重跑 `media03.integration.test.ts` 与 `api04.integration.test.ts`。
- 预计工作量：人工听测 30 分钟；若同步修锁竞态另需 1 小时。

**验收复跑清单**（修复后需重新执行的 AC）
- `MEDIA-03` AC2（核验 3 段人工逐句偏移记录全部 `< 300ms`）；若改了 `tts.ts` 则一并复跑 AC1、AC4、AC5 与 `API-04` AC2。

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac1.ts
```

**真实输出**

```text
{
  "chunkCount": 3,
  "scriptCharCount": 396,
  "expectedHash": "675b476be7a27db9479375762f45d2bfd9d3bf3c8fa24da9457a4aa8aff74903",
  "outboundFetchCount": 0,
  "run1": {
    "status": "done",
    "adapterCalls": 3,
    "cachedEvent": false
  },
  "run2": {
    "cachedFlag": true,
    "status": "done",
    "deltaCalls": 0,
    "cachedEvent": true
  },
  "run3_crossUser": {
    "cachedFlag": true,
    "status": "done",
    "deltaCalls": 0,
    "cachedEvent": true,
    "nodeId": "n-qa-2",
    "sameHash": true
  },
  "run4_otherVoice": {
    "cachedFlag": false,
    "status": "done",
    "deltaCalls": 3,
    "newHashDifferent": true
  },
  "usageU1Chars": 792,
  "usageU2Chars": 0
}
```

**判定**：`PASS`（二次调用与跨用户/跨课程复用均为 `deltaCalls=0`、`outboundFetchCount=0`、`cachedEvent=true`，计费仅在未命中时发生：`396 * 2 = 792`、用户 B `0`）

### AC2

**执行命令**

```powershell
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac2-diag.ts
```

**真实输出**

```text
{
  "dataReportsFiles": [
    "engine-bench.json",
    "gate02-human-walkthrough-2026-12-22.md",
    "gate02-human-walkthrough-r3-2026-12-23.md",
    "parse-matrix.json",
    "parse01",
    "web05-human-trial-2026-12-18.md"
  ],
  "media03HumanCredentialFiles": [],
  "humanListeningCredentialPresent": false,
  "alignedRepeatedWordsWith400msBreak": [
    {
      "sentenceId": "s1",
      "startMs": 1000,
      "endMs": 1720,
      "text": "路由表查找路由表。"
    },
    {
      "sentenceId": "s2",
      "startMs": 2120,
      "endMs": 2840,
      "text": "路由表查找下一跳！"
    }
  ],
  "missingBoundariesThrows": true,
  "partialMissingSentenceThrows": true,
  "alignedWith2SkippedChars": [
    {
      "sentenceId": "s1",
      "startMs": 0,
      "endMs": 720,
      "text": "路由表查找路由表。"
    },
    {
      "sentenceId": "s2",
      "startMs": 1120,
      "endMs": 1840,
      "text": "路由表查找下一跳！"
    }
  ]
}
```

补充音频静音探测命令与真实输出（**非人工听测凭据**）：

```powershell
ffmpeg -v error -i h:/ExamGraph/.tmp/workflow/media03/combined.mp3 -f null - 2>&1; "FFMPEG_DECODE_EXIT=$LASTEXITCODE"; ffmpeg -hide_banner -i h:/ExamGraph/.tmp/workflow/media03/combined.mp3 -af silencedetect=noise=-35dB:d=0.1 -f null - 2>&1 | Select-String "silence_start: 3[789]|silence_end: 3[89]|silence_start: 40|silence_end: 40"
```

```text
[silencedetect @ 00000200f0dd5680] silence_start: 37.231167
[silencedetect @ 00000200f0dd5680] silence_start: 39.316958
[silencedetect @ 00000200f0dd5680] silence_end: 39.543208 | silence_duration: 0.22625
```

**判定**：`FAIL`（缺少 3 段人工实听核对记录与声明人原文；机器诊断不可替代人工凭据）

### AC3

**执行命令**

```powershell
pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac3.ts
```

**真实输出**

```text
{
  "realMedia03": {
    "chunk0": {
      "bytes": 315648,
      "frameCount": 1644,
      "frameMs": 39456,
      "ffprobeMs": 39456
    },
    "chunk1": {
      "bytes": 175872,
      "frameCount": 916,
      "frameMs": 21984,
      "ffprobeMs": 21984
    },
    "combined": {
      "bytes": 491520,
      "reConcatBytes": 491520,
      "exactByteMatch": true,
      "frameMs": 61440,
      "ffprobeMs": 61440
    },
    "frameDiffMs": 0,
    "ffprobeDiffMs": 0,
    "under100ms": true
  },
  "ffmpeg3ChunkWithTags": {
    "chunkBytes": [
      11327,
      22463,
      16127
    ],
    "chunkFrameMs": [
      1368,
      2760,
      1968
    ],
    "chunkFfprobeMs": [
      1300,
      2700,
      1900
    ],
    "combinedBytes": 48768,
    "combinedFrameMs": 6096,
    "combinedFfprobeMs": 6096,
    "sumChunkFfprobeMs": 5900,
    "frameDiffMs": 0,
    "ffprobeDiffMs": 196,
    "extractVsProbeDiffMs": 0,
    "under100ms": false,
    "first3BytesHex": "fff384"
  }
}
```

**判定**：`PASS`（真实 Ark 分片 `39456 + 21984 = 61440ms`，帧时长误差 `0ms < 100ms`、`ffprobe` 误差 `0ms < 100ms`；ffmpeg 含标签 3 片剥离后帧时长误差亦为 `0ms`、`extractVsProbeDiffMs=0`）

### AC4

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac4.ts
```

**真实输出**

```text
{
  "defaultBudget": 120000,
  "nodeCharCounts": {
    "n-main-0": 50048,
    "n-main-1": 45048,
    "n-main-2-cached": 35056,
    "n-main-3-toobig": 30056,
    "n-extra-hi": 20059,
    "n-extra-lo": 15060
  },
  "totalCourseChars": 195327,
  "batchOutcome": {
    "jobId": "j_0823aceb-f6f5-4156-a61d-7dc04e7cf5fd",
    "courseId": "c-bud-120k",
    "selectedNodeIds": [
      "n-main-0",
      "n-main-1",
      "n-main-2-cached",
      "n-extra-hi"
    ],
    "skippedNodeIds": [
      "n-main-3-toobig",
      "n-extra-lo"
    ],
    "cachedNodeIds": [
      "n-main-2-cached"
    ],
    "failedNodeIds": [],
    "billedChars": 115155,
    "budgetChars": 120000
  },
  "usageBeforePost": 115155,
  "withinDefault120k": true,
  "dbStatuses": [
    {
      "node_id": "n-extra-hi",
      "status": "ready",
      "error_code": null
    },
    {
      "node_id": "n-extra-lo",
      "status": "none",
      "error_code": "TTS_BUDGET_EXCEEDED"
    },
    {
      "node_id": "n-main-0",
      "status": "ready",
      "error_code": null
    },
    {
      "node_id": "n-main-1",
      "status": "ready",
      "error_code": null
    },
    {
      "node_id": "n-main-2-cached",
      "status": "ready",
      "error_code": null
    },
    {
      "node_id": "n-main-3-toobig",
      "status": "none",
      "error_code": "TTS_BUDGET_EXCEEDED"
    }
  ],
  "planAudioStatuses": {
    "n-extra-hi": "ready",
    "n-extra-lo": "none",
    "n-main-0": "ready",
    "n-main-1": "ready",
    "n-main-2-cached": "ready",
    "n-main-3-toobig": "none"
  },
  "postRoutePerCourseBudgetProbe": {
    "statusCode": 202,
    "jobStatus": "done",
    "usageAfterPost": 145211,
    "exceeded120kOnPost": true
  }
}
```

**判定**：`PASS`（默认 `120000` 预算下主线 `0→1→2(cached)` 优先，超限跳过 `n-main-3-toobig`，非主线按 confusion 高→低纳入 `n-extra-hi`、跳过 `n-extra-lo`，累计实耗 `115155 ≤ 120000`，未排入节点在 `/plan` 均为 `audioStatus: "none"`；按需 `POST /audio` 占用月额度不受预生成上限阻拦，与 §5.8 文案一致）

### AC5

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-api04/probe-media03-ac5.ts
```

**真实输出**

```text
{
  "failChunkCount": 5,
  "chunkAttempts": {
    "0": 1,
    "1": 1,
    "2": 3
  },
  "okJobStatus": "done",
  "failJobStatus": "failed",
  "failJobEvents": [
    {
      "type": "asset_failed",
      "payload": {
        "kind": "audio",
        "nodeId": "n-fail3",
        "reason": "TTS_ALL_PROVIDERS_FAILED"
      }
    }
  ],
  "audioBlobsBefore": 1,
  "audioBlobsAfter": 1,
  "tempChunksLeft": [],
  "failedAudioGet": {
    "statusCode": 202,
    "status": "failed",
    "reason": "TTS_ALL_PROVIDERS_FAILED",
    "hasHash": false,
    "hasStorageKey": false,
    "hasSegments": false,
    "scriptTextLength": 600
  },
  "failedAudioStreamCode": 404,
  "lectureGetCode": 200,
  "okSiblingStreamCode": 200,
  "planTasks": [
    {
      "nodeId": "n-fail3",
      "audioStatus": "none",
      "lectureStatus": "ready"
    },
    {
      "nodeId": "n-ok",
      "audioStatus": "ready",
      "lectureStatus": "ready"
    }
  ]
}
```

**判定**：`PASS`（第 3 片耗尽 3 次重试后未发布假 `ready`，发 `asset_failed`，保留口播稿与原讲义，临时分片清空，计划 `audioStatus='none'`，既有缓存节点不受影响）

## 七、批次附加检查

本节归档本批（`MEDIA-03` + `API-04`）共同基线的全量检查原文，`qa_reports/API-04-round1.md` 第七节引用本小节。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 基线核对 `BUNDLE_SHA256` | PASS | `HEAD=e8e0e6759451f600f4640cac36fecb7da3220a51`，待提交变更 `COUNT=22`，按 `sha256  path\n` 排序计算 `M_C_shasum=d0e052e98f5ea15121b34a607866ae2079d9a3784ea1d861b266b5e63d87bbed`（与派工单完全一致） |
| `pnpm verify` | PASS | `VERIFY_EXIT=0`（日志 `.tmp/workflow/qa-media03-api04/verify.log`），以下附解析汇总原文 |
| `pnpm schema:check` | PASS | `SCHEMA_EXIT=0`，`全部 32 个 schema 一致` |
| `@examgraph/media` / `@examgraph/api` build | PASS | `MEDIA_BUILD_EXIT=0`，`API_BUILD_EXIT=0` |
| `packages/db` 集成迁移测试 | PASS | `DATABASE_URL=... pnpm --filter @examgraph/db test`：`Test Files 2 passed (2)`、`Tests 44 passed (44)`；另独立 `probe-db-migration.ts` 实测 `0003` 幂等迁移与 RLS |
| 公开契约与依赖审查 | PASS | `packages/schema` 零改动；`public.*` 16 张表零结构改动（新增表全在 `api.*`）；`apps/api/package.json` 仅新增 `@examgraph/media: workspace:*` 与既有锁文件 `fflate@0.8.4`（已登记 `docs/upstream-reuse.md`）；`pnpm-lock.yaml` 仅增加 importers 引用、无新增外部包 |
| ADR-3 包边界 | PASS | `packages/{schema,engine,docparse}` 共 `88 个文件，0 处违规`（`packages/media/src/synthesize.ts` 亦仅使用 Web 标准 API，无 `node:*`） |
| 无密钥入库 | PASS | 扫描 22 个变更/新增文件高置信密钥正则：`SCANNED_FILES=22 SECRET_HITS=0`；`.env.local` 含 `ARK_API_KEY`（`HAS_ARK_API_KEY=true`），未打印密钥值 |

**`pnpm verify` 各阶段汇总原文（提取自 `.tmp/workflow/qa-media03-api04/verify.log`，退出码 `VERIFY_EXIT=0`）**：

```text
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
packages/schema typecheck: Done
packages/media typecheck: Done
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/web typecheck: Done
apps/api typecheck: Done
$ pnpm -r test && vitest run
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/media test:  ✓ src/synthesize.test.ts (11 tests) 55ms
packages/media test:  Test Files  6 passed (6)
packages/media test:       Tests  55 passed (55)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16)
packages/agent test:       Tests  134 passed (134)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
apps/web test:  Test Files  28 passed (28)
apps/web test:       Tests  166 passed (166)
apps/api test:  ✓ src/media03.integration.test.ts (5 tests) 4024ms
apps/api test:  ✓ src/api04.integration.test.ts (3 tests) 4076ms
apps/api test:  Test Files  24 passed (24)
apps/api test:       Tests  124 passed (124)
 Test Files  14 passed (14)
      Tests  115 passed (115)
$ tsx scripts/check-boundaries.ts
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 32 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
SUM_PASSED=1148 SUM_SKIPPED=6
```

**`pnpm schema:check` 与构建命令真实输出**：

```text
全部 32 个 schema 一致
CLI Building entry: src/index.js -> ESM dist\index.js 60.49 KB / DTS dist\index.d.ts 13.18 KB (packages/media build)
CLI Building entry: src/queue.ts, src/server.ts, src/workers/vision.ts -> ESM Build success / DTS Build success (apps/api build)
SCHEMA_EXIT=0 MEDIA_BUILD_EXIT=0 API_BUILD_EXIT=0
```

**`packages/db` 独立迁移测试与 `0003` RLS 幂等校验真实输出**：

```text
 ✓ src/__tests__/schema-contract.test.ts (38 tests) 10ms
 ✓ src/__tests__/migration.test.ts (6 tests) 2340ms
 Test Files  2 passed (2)
      Tests  44 passed (44)
   Duration  3.01s (tests 73%, import 25%, transform 1%)
```

```text
{
  "migrationIdempotent": true,
  "publicTableCountInclPartitions": 41,
  "publicTablesWithoutRls": [],
  "apiTableNames": [
    "audio_blobs",
    "course_deletions",
    "course_graphs",
    "document_meta",
    "monthly_usage",
    "node_audio_assets",
    "plan_feedback",
    "quiz_payloads",
    "user_deletions",
    "user_study_state"
  ],
  "apiTablesWithoutRls": [],
  "relevantPolicies": [
    { "schemaname": "api", "tablename": "audio_blobs", "policyname": "audio_blobs_owner_read", "permissive": "PERMISSIVE" },
    { "schemaname": "api", "tablename": "course_deletions", "policyname": "course_deletions_owner", "permissive": "PERMISSIVE" },
    { "schemaname": "api", "tablename": "node_audio_assets", "policyname": "node_audio_assets_owner", "permissive": "PERMISSIVE" },
    { "schemaname": "api", "tablename": "user_deletions", "policyname": "user_deletions_owner", "permissive": "PERMISSIVE" },
    { "schemaname": "public", "tablename": "courses", "policyname": "courses_not_deleted", "permissive": "RESTRICTIVE" }
  ],
  "examgraphAppRole": [ { "rolname": "examgraph_app", "rolbypassrls": false } ],
  "anonAudioBlobsVisibleToAppRole": 0
}
```

## 八、规格疑问（可选）

- 疑问 1：`MEDIA-03` AC2 属「人工听测 3 段核对」类人工凭据 AC，但 `feature_list.json` 未像 `qa_template.md §3.5` 建议那样拆分为机器可判的对齐单测 AC 与人工听测凭据 AC。建议后续明确或拆分，避免机器通过项与人工凭据耦合。
- 疑问 2：`apps/api/src/server.ts:230` 传入了 `maxTtsCharsPerCourse` 到 `registerAudioRoutes` 但未消费；按 `examgraph.md §5.8`，预生成受 `MAX_TTS_CHARS_PER_COURSE` 约束、按需点击生成占用用户配额。需确认 `enqueueAudioBatch` 的触发入口与是否应在 `POST /courses/:id/audio/:nodeId` 做单课上限提示。
- 需裁决方：项目负责人（既有裁决见 `docs/handoff.md` §十一）。

## 九、结论摘要（不超过 5 行）

`MEDIA-03` round 1 判定 **`FAIL`**：AC1/AC3/AC4/AC5 与全部批次门禁（`pnpm verify` 退出 0、1148 通过 / 6 跳过、`schema:check` 32/32、`media`/`api` 构建、`db` 44/44、ADR-3 88/0、密钥扫描 0 命中）均通过；**AC2 因缺失 3 段人工听测逐句偏移记录文件与声明人原文而判 `FAIL`**（按 `qa_template.md §3.5`）。另记录 `tts.ts` 与 `audio_gc` 的极窄事务锁竞态及 `maxTtsCharsPerCourse` 死字段为非阻断观察。下一步请安排真人完成 3 段真实合成音频逐句实听核对并存档 `data/reports/`，随后开启 round 2 复验。本次验收未修改任何源码、测试断言或规格。
