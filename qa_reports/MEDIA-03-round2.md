# 验收报告 · MEDIA-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | MEDIA-03 |
| feature_title | TTS 合成管线：分片并行、拼接、句级时间轴对齐、内容哈希全局缓存、字符预算控制 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 17:39 |
| 代码基线 | `HEAD e8e0e6759451f600f4640cac36fecb7da3220a51` + 22 个待提交变更（清单 SHA-256 `BUNDLE_SHA256=fd5e3054ea4a36c2299ca9fd1bc3e5fc6aa9bb493daccb67ced21f468dd3f3a8`，验收方独立重算一致）+ 新增人工听测记录 `data/reports/media03-human-listening-2026-12-25.md`（SHA-256 `c6e2e236d0b9608a018d3de5a33ec09fdacd5be4c5849040dcd062223a2d6b19`，验收方独立重算一致） |
| 验收方 | `qa-media03-r2`（独立验收子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 同用户二次生成与跨用户/跨课程同讲义同音色均 `cachedFlag: true`、`deltaCalls: 0`、`outboundFetchCount: 0`，计费 `u1: 408, u2: 0`；并发回收 `bindCachedAudio` 锁内失效回退重合成（`evictedOnce: true, deltaCalls: 3, u3: 408`）亦通过，见第六节 AC1 |
| AC2 | **FAIL** | `data/reports/media03-human-listening-2026-12-25.md` 具备真实人工核验要素（声明人 `GLQ`、日期 `2026-12-25`、3 段真实音频及 41 句文本一致），但声明原文与表头均写明「句级起始时间 / `实听 startMs`」，而 **41/41 行实际记录并比对的均为句末结束时间 `endMs`**（`0/41` 匹配 `报告 startMs`），缺乏人工实听 `startMs` 偏移记录；客观 PCM 波形诊断仅作参考不可替代人工凭据，见第三节与第六节 AC2 |
| AC3 | **PASS** | `.tmp/workflow/media03/sample-{1-routing,2-cidr-formula,3-tcp-handshake}/` 全部 3 段真实多片产物均 `frameDiffMs: 0`、`exactFrameDiffMs: 0`、`ffprobeDiffMs: 0`（`< 100ms`），`exactByteMatch: true` 且 6 分片与 3 拼接件 `ffmpeg` 解码全通过，见第六节 AC3 |
| AC4 | **PASS** | 6 节点不同长度合计 `200303 > 120000` 字经 `enqueueAudioBatch` 按主线顺序 + confusion 降序 + 缓存零计费选出 `n-m0, n-m1, n-m2-cached, n-x-hi`（实耗 `114144 <= 120000`），未排入 `n-m3-over, n-x-lo` 在 DB 为 `status='none'`、`POST /plan` 中均为 `audioStatus: "none"`，见第六节 AC4 |
| AC5 | **PASS** | 3 分片中第 3 片（index 2）失败耗尽 3 次重试后，任务 `failed`、发 `asset_failed`（无 `asset_ready`）、`audioBlobsBefore: 1 === audioBlobsAfter: 1`、临时分片清空、计费仅含成功节点、`GET /audio` 返回 `202 { status: "failed" }` 无假 `hash/storageKey/segments` 且保留 `scriptText`（540 字）、音频流 `404`、原讲义 `200`、同课缓存节点 `200` 可播、`/plan` 映射 `audioStatus: "none"` 与 `lectureStatus: "ready"`，见第六节 AC5 |

## 三、通过 / 失败原因

### AC2 失败（人工凭据声明/表头与实测数值口径不一致，且缺少人工 `startMs` 偏移记录）

- **期望**：按 `feature_list.json` `MEDIA-03` AC2（「句级时间轴与音频对齐误差 `< 300ms`」，复现「人工听 3 段核对」，证据「逐句偏移记录」）、`examgraph.md §5.8`（「倍速（走 `playbackRate`，不进 SSML）和跳句共用同一时间轴」，即 `startMs` 与 `endMs` 均属句级时间轴）及 `qa_template.md §3.1 / §3.2 / §3.5`，人工凭据的声明原文、表头字段与逐句数值必须自洽且可独立核验；存在口径矛盾或不确定点时须判 `FAIL`（不得由验收方以机器诊断替代或默许豁免，类比仓库 `WEB-05-round2.md` 人工记录矛盾先判 `FAIL` 再由负责人裁决/补正）。
- **实际**：
  1. **凭据形式与音频存在性已核实**：`data/reports/media03-human-listening-2026-12-25.md`（lines 5–8）含声明人 `GLQ`（非开发/验收 Agent，与 `data/reports/web05-human-trial-2026-12-18.md` 的 `GLQ(人工)` 命名一致）、核验日期 `2026-12-25`、方式「人工核验，使用剪辑软件播放音频并根据波形图来双重核验」与声明原文。3 段音频文件均存在，路径、总时长（`61392` / `66792` / `56208 ms`）及全部 41 句（`13 + 15 + 13`）的 `sentenceId`、`startMs`、`endMs`、`text` 与各自 `report.json` 100% 一致（`rowsReportStartEndMismatch: 0`, `rowsTextMismatch: 0`）。
  2. **核心矛盾（41/41 行记录的是 `endMs` 而非表头/声明所称的 `startMs`）**：
     - 声明原文写明：`本人实际听完以上 3 段音频并独立核对句级起始时间，误差均 < 300ms。`
     - 表头写明：`| sentenceId | 报告 startMs | 报告 endMs | 实听 startMs | 误差 ms | 文本 |`
     - 独立逐行核算结果：`rowsMatchingEndMs: 41`、`rowsMatchingStartMs: 0`。例如 `sample-1-routing` `tldr` 行 `报告 startMs=4040`、`报告 endMs=10560`、`实听 startMs=10540`、`误差 ms=-20`（`10540 - 10560 = -20`，而 `10540 - 4040 = +6500`）；`sample-2-cidr-formula` `outline-1-s4` 行 `28970 - 28760 = +210`（最大误差）；全表 `|实听值 - 报告 startMs|` 范围 `952ms–9460ms`，而 `|实听值 - 报告 endMs|` 范围 `0ms–210ms`（41/41 `< 300ms`）。
     - 客观波形交叉核对确认 `GLQ` 的 41 个读数确实落在各句**话音结束进入静音的边界**（如 `sample-1-routing` `intro` 静音起 `3493ms`、`GLQ` 记 `3500ms`；`outline-1-s3` 静音起 `26294ms`、`GLQ` 记 `26310ms`；`outline-2-s2` 静音起 `39305ms`、`GLQ` 记 `39300ms`；`sample-3-tcp-handshake` `outline-3-s2` 静音起 `46924ms`、`GLQ` 记 `46920ms`），**并非伪造数据**，而是受模板列排布影响（`scripts/media03-tts.ts:279` 将 `实听 startMs` 紧排在 `报告 endMs` 之后）填入了句末时间且未同步修改表头与声明措辞。
  3. **次要人工记录细节**：
     - **哈希标注口径**：`data/reports/media03-human-listening-2026-12-25.md` 中 `SHA-256 hash=...` 3 项均等于各自 `report.json` 的内容缓存键 `hash`（`sha256(voiceProfileId + '\n' + scriptText)`），**不等于** `combined.mp3` 文件本身的 SHA-256（实算分别为 `892fb9e3d27ec64d2a11b362bf3cf470a9789f5d4df44bdd2170cf87acf95928`、`725a026ba23d03cdb43451fc990304eb048e9d3a4c7903a10edf3a3ce43adfa1`、`6f8be3592b7c8513ad342e36fde3c5825c78caab93ec7a2f7c685c52954e0b85`），根因是 `scripts/media03-tts.ts:277` 生成模板文案写为 `SHA-256 hash=${r.hash}`。
     - **6 处零误差行（含 3 段末句）**：`sample-1 pitfall-1` (`61208`)、`sample-2 outline-2-s1` (`30600`)、`sample-2 memory-hook` (`66592`)、`sample-3 outline-1-s4` (`23360`)、`sample-3 outline-2-s2` (`32320`)、`sample-3 memory-hook` (`55848`) 恰与 `repEnd` 完全相等。其中中间 3 句客观句末偏差 ≤60ms；但 3 段末句在 `repEnd` 处仍有尾音能量（`sample-1 pitfall-1` `61200:-34dB, 61240:-33dB, 61280:-33dB` 至约 `61310ms` 跌落、`+102ms`；`sample-2 memory-hook` `66560:-14dB, 66600:-23dB` 至约 `66640ms`、`+48ms`；`sample-3 memory-hook` `55840:-13dB, 55880:-17dB, 55960:-21dB, 56000:-19dB` 至约 `56050ms`、`+202ms`），虽均仍 `< 300ms`，但末句更像是保留了 `repEnd` 未作偏移修正。
     - **模板副本一致**：`.tmp/workflow/media03/human-listening-checklist.md` 与 `data/reports/media03-human-listening-2026-12-25.md` 字节级完全一致（SHA-256 均为 `c6e2e236d0b9608a018d3de5a33ec09fdacd5be4c5849040dcd062223a2d6b19`）。
- **补充机器声学诊断（仅作定位参考，不替代人工凭据）**：
  - 41 句客观起点偏差 `onsetNearStart - repStart` 范围为 `[-70ms, +270ms]`（全部 `< 300ms`；超过 `200ms` 的 3 句均在 `sample-2-cidr-formula`：`tldr` `+230ms`、`outline-1-s2` `+270ms`、`worked-example-2` `+228ms`，`outline-1-s2` 在 `16880ms` 处为 `-84dB`、至 `17120ms` 升至 `-29dB`）。
  - 41 句客观终点偏差 `offsetNearEnd - repEnd` 范围为 `[-250ms, +260ms]`（全部 `< 300ms`；超过 `200ms` 为 `sample-1 outline-3-s1` `-208ms`、`sample-2 tldr` `-250ms`、`sample-2 outline-1-s4` `+260ms`、`sample-3 memory-hook` `+202ms`）。
  - 3 处分片接缝（`sample-1` `39408ms`、`sample-2` `40992ms`、`sample-3` `38448ms`）均落在客观静音区间内（`39305–39503ms`、`40853–41087ms`、`38327–38540ms`）。
- **定位**：`data/reports/media03-human-listening-2026-12-25.md:7,12,31,52`（声明与表头误标 `起始时间 / startMs`），关联模板 `scripts/media03-tts.ts:277,279`。
- **影响范围**：仅人工听测凭据口径完整性；本轮未检出代码实现导致的 `≥ 300ms` 对齐错误，但缺少人类实听核对 `startMs` 的记录且表头/声明与实测数值不符，阻断严格意义下的 AC2 归档。
- **严重级别**：P1（人工凭据文档口径矛盾，阻断 AC2 独立验收 `PASS`）。

### 非阻塞观察（不影响 AC1/AC3/AC4/AC5 判定）

1. **P3 `scripts/media03-tts.ts:277,279` 模板易引发歧义**：`SHA-256 hash=${r.hash}` 易被误读为 mp3 文件 SHA-256（实为缓存键 `contentHash`）；表格列把 `实听 startMs` 放在 `报告 endMs` 右侧，导致听测者按邻列误填 `endMs`。建议后续拆分为 `报告 startMs | 实听 startMs | 误差(start) ms | 报告 endMs | 实听 endMs | 误差(end) ms` 并区分 `contentHash` 与 `fileSha256`。
2. **P3 `sample-2-cidr-formula` 对齐余量偏紧（机器诊断）**：`outline-1-s2` 起始偏移约 `+270ms`、`outline-1-s4` 结束偏移约 `+260ms`，均接近 `300ms` 阈值，主因火山 Seed-Audio 句前/句后气口与字幕时间戳本身存在约 200–270ms 弹性，后续如需更严对齐可在 `MEDIA-03` 外优化或评估 Azure WordBoundary。
3. **P3 `tts.ts` 锁事务调整复核**：round 1 后新增的 `bindCachedAudio` 锁内 `audio_blobs` 复核 + 回退重合成路径在 `POST /audio`（AC1 探针 `run4_lockFallbackResynth`）与 `enqueueAudioBatch`（第七节 `probe-batch-fallback.ts`）均已独立实测通过；回滚兜底删对象在 `ROLLBACK` 后的极窄 TOCTOU 窗口沿用 `API-04-round3.md` §三 观察 3。
4. **P3 环境遗留库**：收尾查库发现 1 个非本轮创建的既有测试库 `qa_a4_ac1_33544_1798093671131`（未擅自删除）；本轮中途取消产生的 2 个 `qa_r2_*` 临时库已全部精确 `DROP`。

## 四、复现步骤

```powershell
# 环境：Windows PowerShell 5.1 / Node v22.20.0 / pnpm 11 / Docker Postgres(localhost:15432) / SILO(localhost:9000) / ffprobe / ffmpeg
Set-Location H:\ExamGraph
git rev-parse HEAD
git status -sb
(Get-FileHash -Algorithm SHA256 -Path 'data/reports/media03-human-listening-2026-12-25.md').Hash.ToLower()

# 1. AC2 人工听测记录一致性与 ffmpeg 静音/PCM 声学核对
pnpm exec tsx .tmp/workflow/qa-media03-r2/audit-ac2.ts
pnpm exec tsx .tmp/workflow/qa-media03-r2/acoustic-check.ts
pnpm exec tsx .tmp/workflow/qa-media03-r2/edge-envelope.ts

# 2. AC3 全部 3 段真实多片与拼接件时长/帧/字节/解码核验
pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac3-r2.ts

# 3. AC1 / AC4 / AC5 与 enqueueAudioBatch 锁失效回退（独立临时库，结束自动 DROP）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac1-r2.ts
pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac4-r2.ts
pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac5-r2.ts
pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-batch-fallback.ts

# 4. 全量门禁、schema 导出一致性与密钥扫描（勿设全局 DATABASE_URL）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
pnpm schema:check
pnpm exec tsx .tmp/workflow/qa-media03-r2/scan-secrets.ts
```

**复现稳定性**：每次必现（`AC2` 口径矛盾稳定复现；`AC1/AC3/AC4/AC5`、`probe-batch-fallback.ts`、`pnpm verify`、`schema:check` 均稳定通过）。

**最小复现数据**：
- `data/reports/media03-human-listening-2026-12-25.md`
- `.tmp/workflow/media03/sample-{1-routing,2-cidr-formula,3-tcp-handshake}/{chunk-0.mp3,chunk-1.mp3,combined.mp3,report.json}`
- `.tmp/workflow/qa-media03-r2/{audit-ac2,acoustic-check,edge-envelope,probe-ac1-r2,probe-ac3-r2,probe-ac4-r2,probe-ac5-r2,probe-batch-fallback,scan-secrets}.ts`

## 五、解决方案

**修复方案 A（推荐：由听测人补正人工听测记录，零代码回归风险）**
- 改动文件：`data/reports/media03-human-listening-2026-12-25.md`（若同时改善未来模板可另改 `scripts/media03-tts.ts:277,279`，但本轮非必须）。
- 具体动作：
  1. 将现有 `实听 startMs` 列更名为 `实听 endMs`（同步将误差列更名为 `误差(end) ms`），并由 `GLQ` 补充逐句 `实听 startMs` 与 `误差(start) ms`（确保 41/41 句均 `|误差(start)| < 300ms` 与 `|误差(end)| < 300ms`）；或至少修正声明原文为实际核验的「句末时间」并重新听测 3 段句首 + 3 段末句（`pitfall-1`、`memory-hook`）。
  2. 将 `SHA-256 hash=...` 明确标注为 `contentHash=...`（可并列附上 `combined.mp3` 文件 SHA-256：`892fb9...` / `725a02...` / `6f8be3...`）。
  3. 同步更新声明人与日期并保持与 `.tmp/workflow/media03/` 副本独立存档。
- 回归风险：仅更新 `data/reports/media03-human-listening-2026-12-25.md` 时零代码回归；不触碰源码与测试断言。
- 预计工作量：10–15 分钟（真人复核表头与补填 `startMs`）。

**备选方案 B（需项目负责人明确裁决，参照 `WEB-05-round2.md` 先例）**
- 若负责人认定 `GLQ` 已实听并核验 3 段真实音频且认可「现有 41/41 句 `endMs` 误差均 ≤210ms + 独立声学诊断 41/41 句 `startMs` 偏移在 `[-70, +270]ms`」足以闭环 AC2，则仍须先修正文档表头与声明用词（避免归档文件名实不符），再由负责人书面特批归档（保留本 round 2 `FAIL` 历史判定）。

**验收复跑清单**（修复后需重新执行的 AC）
- 仅改文档：开 `round 3` 复验 `MEDIA-03` AC2（核对修正后表头/声明/数值一致性与 `contentHash` 标注），无需重跑未改动源码的 AC1/AC3/AC4/AC5；
- 若同时修改 `scripts/media03-tts.ts` 或 `packages/media/src/*`：须重跑 `pnpm verify` 及对应 AC。

## 六、证据附录

### AC1

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac1-r2.ts; Write-Output "AC1_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
{
  "chunkCount": 3,
  "scriptCharCount": 408,
  "expectedHash": "61af4b2d83f9033e2056e8b762e57b9a27782d6a8eef0d7e5b23c53b18eb376a",
  "outboundFetchCount": 0,
  "run1": {
    "status": "done",
    "adapterCalls": 3,
    "cachedEvent": false
  },
  "run2_sameUser": {
    "cachedFlag": true,
    "status": "done",
    "deltaCalls": 0,
    "cachedEvent": true
  },
  "run3_crossUser": {
    "cachedFlag": true,
    "status": "done",
    "deltaCalls": 0,
    "cachedEvent": true
  },
  "run4_lockFallbackResynth": {
    "evictedOnce": true,
    "cachedFlag": true,
    "status": "done",
    "deltaCalls": 3,
    "cachedEvent": false
  },
  "usageChars": {
    "u1": 408,
    "u2": 0,
    "u3": 408
  }
}
AC1_EXIT=0
```

**判定**：`PASS`（同用户二次与跨用户/跨课程复用均 `deltaCalls=0`、`outboundFetchCount=0`、`cachedEvent=true`、用户 2 计费 `0`；并发 GC 删去 `audio_blobs` 后 `bindCachedAudio` 锁内检测返回 `false` 并正确回退重合成且仅计一次费 `u3=408`）

### AC2

**执行命令**

```powershell
pnpm exec tsx .tmp/workflow/qa-media03-r2/audit-ac2.ts
```

**真实输出（汇总与关键样本原文，完整 41 行存 `.tmp/workflow/qa-media03-r2/audit-ac2-v2.out`）**

```text
{
  "headerCheck": {
    "declarerLine": "- 声明人：GLQ",
    "dateLine": "- 核验日期：2026-12-25",
    "methodLine": "- 核验方式：人工核验，使用剪辑软件播放音频并根据波形图来双重核验。",
    "statementLine": "- 声明：本人实际听完以上 3 段音频并独立核对句级起始时间，误差均 < 300ms。"
  },
  "totals": {
    "totalRows": 41,
    "rowsMatchingEndMs": 41,
    "rowsMatchingStartMs": 0,
    "rowsDeltaUnder300End": 41,
    "rowsDeltaUnder300Start": 0,
    "rowsExactZeroDiffToEnd": 6,
    "rowsReportStartEndMismatch": 0,
    "rowsTextMismatch": 0
  },
  "sampleSummary": [
    {
      "sampleId": "sample-1-routing",
      "audioExists": true,
      "audioPathMatchesReport": true,
      "durationMatches": true,
      "declaredHash": "847336bab618f2b95f855d4f5561e10d36a840efa7a9c8ab9de194ee66abab89",
      "reportContentHash": "847336bab618f2b95f855d4f5561e10d36a840efa7a9c8ab9de194ee66abab89",
      "declaredHashMatchesReportContentHash": true,
      "actualAudioFileSha256": "892fb9e3d27ec64d2a11b362bf3cf470a9789f5d4df44bdd2170cf87acf95928",
      "declaredHashMatchesAudioFileSha256": false,
      "rowCount": 13,
      "reportSegCount": 13,
      "maxAbsErrRecorded": 168,
      "maxAbsDiffVsEnd": 168,
      "minAbsDiffVsStart": 952,
      "maxAbsDiffVsStart": 7990,
      "silenceAroundChunkBoundary": [
        { "startMs": 39009, "endMs": 39111, "durationMs": 102 },
        { "startMs": 39305, "endMs": 39503, "durationMs": 199 }
      ],
      "zeroDiffRows": [
        { "sentenceId": "pitfall-1", "repEnd": 61208, "heard": 61208 }
      ]
    },
    {
      "sampleId": "sample-2-cidr-formula",
      "audioExists": true,
      "audioPathMatchesReport": true,
      "durationMatches": true,
      "declaredHash": "38bcc2315f8a1d42924eb6bf1c0f13d25d22880e864c8851a5bfd03486e87d27",
      "reportContentHash": "38bcc2315f8a1d42924eb6bf1c0f13d25d22880e864c8851a5bfd03486e87d27",
      "declaredHashMatchesReportContentHash": true,
      "actualAudioFileSha256": "725a026ba23d03cdb43451fc990304eb048e9d3a4c7903a10edf3a3ce43adfa1",
      "declaredHashMatchesAudioFileSha256": false,
      "rowCount": 15,
      "reportSegCount": 15,
      "maxAbsErrRecorded": 210,
      "maxAbsDiffVsEnd": 210,
      "minAbsDiffVsStart": 960,
      "maxAbsDiffVsStart": 9460,
      "silenceAroundChunkBoundary": [
        { "startMs": 40853, "endMs": 41087, "durationMs": 234 }
      ],
      "zeroDiffRows": [
        { "sentenceId": "outline-2-s1", "repEnd": 30600, "heard": 30600 },
        { "sentenceId": "memory-hook", "repEnd": 66592, "heard": 66592 }
      ]
    },
    {
      "sampleId": "sample-3-tcp-handshake",
      "audioExists": true,
      "audioPathMatchesReport": true,
      "durationMatches": true,
      "declaredHash": "dafb78eb8f5cabd79ceb399fd8b3729003cd32c634b95c08a9594c699bae5129",
      "reportContentHash": "dafb78eb8f5cabd79ceb399fd8b3729003cd32c634b95c08a9594c699bae5129",
      "declaredHashMatchesReportContentHash": true,
      "actualAudioFileSha256": "6f8be3592b7c8513ad342e36fde3c5825c78caab93ec7a2f7c685c52954e0b85",
      "declaredHashMatchesAudioFileSha256": false,
      "rowCount": 13,
      "reportSegCount": 13,
      "maxAbsErrRecorded": 160,
      "maxAbsDiffVsEnd": 160,
      "minAbsDiffVsStart": 1160,
      "maxAbsDiffVsStart": 8432,
      "silenceAroundChunkBoundary": [
        { "startMs": 38327, "endMs": 38540, "durationMs": 213 }
      ],
      "zeroDiffRows": [
        { "sentenceId": "outline-1-s4", "repEnd": 23360, "heard": 23360 },
        { "sentenceId": "outline-2-s2", "repEnd": 32320, "heard": 32320 },
        { "sentenceId": "memory-hook", "repEnd": 55848, "heard": 55848 }
      ]
    }
  ]
}
```

补充客观波形/声学诊断命令与真实输出（**非人工凭据，仅作核对参考**）：

```powershell
pnpm exec tsx .tmp/workflow/qa-media03-r2/acoustic-check.ts > .tmp/workflow/qa-media03-r2/acoustic-check.out; pnpm exec tsx .tmp/workflow/qa-media03-r2/edge-envelope.ts
```

```text
{
  "count": 41,
  "dStartRange": [-70, 270],
  "maxAbsDStart": 270,
  "dStartOver200": [
    { "sample": "sample-2-cidr-formula", "sid": "tldr", "rs": 4560, "onset": 4790, "dStart": 230 },
    { "sample": "sample-2-cidr-formula", "sid": "outline-1-s2", "rs": 16880, "onset": 17150, "dStart": 270 },
    { "sample": "sample-2-cidr-formula", "sid": "worked-example-2", "rs": 54552, "onset": 54780, "dStart": 228 }
  ],
  "dEndRange": [-250, 260],
  "maxAbsDEnd": 260,
  "dEndOver200": [
    { "sample": "sample-1-routing", "sid": "outline-3-s1", "re": 46328, "off": 46120, "dEnd": -208 },
    { "sample": "sample-2-cidr-formula", "sid": "tldr", "re": 14040, "off": 13790, "dEnd": -250 },
    { "sample": "sample-2-cidr-formula", "sid": "outline-1-s4", "re": 28760, "off": 29020, "dEnd": 260 },
    { "sample": "sample-3-tcp-handshake", "sid": "memory-hook", "re": 55848, "off": 56050, "dEnd": 202 }
  ]
}
sample-1-routing pitfall-1.end (center=61208): 60960:-28 61000:-25 61040:-25 61080:-45 61120:-46 61160:-37 61200:-34 61240:-33 61280:-33 61320:-44 61360:-76
sample-2-cidr-formula outline-1-s2.start (center=16880): 16480:-70 16520:-77 16560:-82 16600:-86 16640:-89 16680:-81 16720:-85 16760:-82 16800:-83 16840:-83 16880:-84 16920:-82 16960:-83 17000:-87 17040:-87 17080:-84 17120:-29 17160:-15 17200:-13 17240:-21
sample-2-cidr-formula outline-1-s4.end (center=28760): 28360:-28 28400:-32 28440:-32 28480:-27 28520:-30 28560:-23 28600:-15 28640:-15 28680:-25 28720:-31 28760:-28 28800:-22 28840:-17 28880:-13 28920:-13 28960:-18 29000:-30 29040:-46 29080:-55 29120:-65
sample-2-cidr-formula memory-hook.end (center=66592): 66320:-26 66360:-22 66400:-19 66440:-25 66480:-17 66520:-13 66560:-14 66600:-23 66640:-44 66680:-53 66720:-66 66760:-90
sample-3-tcp-handshake memory-hook.end (center=55848): 55480:-23 55520:-32 55560:-16 55600:-9 55640:-12 55680:-13 55720:-19 55760:-24 55800:-14 55840:-13 55880:-17 55920:-22 55960:-21 56000:-19 56040:-31 56080:-49 56120:-57 56160:-66 56200:-95
```

**判定**：`FAIL`（人工听测文件声明与表头标注为「句级起始时间 / `实听 startMs`」，但 41/41 行实测与比对对象均为句末 `endMs`，缺少人工实听 `startMs` 偏移记录；请按第五节方案 A 补正或由负责人按方案 B 明确裁决）

### AC3

**执行命令**

```powershell
pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac3-r2.ts
```

**真实输出**

```text
{
  "sampleCount": 3,
  "allUnder100ms": true,
  "results": [
    {
      "id": "sample-1-routing",
      "chunks": [
        { "index": 0, "bytes": 315264, "frameCount": 1642, "sampleRate": 24000, "bitrate": 64, "frameMs": 39408, "exactFrameMs": 39408, "ffprobeMs": 39408, "decodeOk": true },
        { "index": 1, "bytes": 175872, "frameCount": 916, "sampleRate": 24000, "bitrate": 64, "frameMs": 21984, "exactFrameMs": 21984, "ffprobeMs": 21984, "decodeOk": true }
      ],
      "combined": { "bytes": 491136, "frameCount": 2558, "frameMs": 61392, "exactFrameMs": 61392, "ffprobeMs": 61392, "decodeOk": true, "exactByteMatch": true },
      "sumChunkFrameMs": 61392,
      "sumChunkProbeMs": 61392,
      "frameDiffMs": 0,
      "exactFrameDiffMs": 0,
      "ffprobeDiffMs": 0,
      "reportMatches": true,
      "under100ms": true
    },
    {
      "id": "sample-2-cidr-formula",
      "chunks": [
        { "index": 0, "bytes": 327936, "frameCount": 1708, "sampleRate": 24000, "bitrate": 64, "frameMs": 40992, "exactFrameMs": 40992, "ffprobeMs": 40992, "decodeOk": true },
        { "index": 1, "bytes": 206400, "frameCount": 1075, "sampleRate": 24000, "bitrate": 64, "frameMs": 25800, "exactFrameMs": 25800, "ffprobeMs": 25800, "decodeOk": true }
      ],
      "combined": { "bytes": 534336, "frameCount": 2783, "frameMs": 66792, "exactFrameMs": 66792, "ffprobeMs": 66792, "decodeOk": true, "exactByteMatch": true },
      "sumChunkFrameMs": 66792,
      "sumChunkProbeMs": 66792,
      "frameDiffMs": 0,
      "exactFrameDiffMs": 0,
      "ffprobeDiffMs": 0,
      "reportMatches": true,
      "under100ms": true
    },
    {
      "id": "sample-3-tcp-handshake",
      "chunks": [
        { "index": 0, "bytes": 307584, "frameCount": 1602, "sampleRate": 24000, "bitrate": 64, "frameMs": 38448, "exactFrameMs": 38448, "ffprobeMs": 38448, "decodeOk": true },
        { "index": 1, "bytes": 142080, "frameCount": 740, "sampleRate": 24000, "bitrate": 64, "frameMs": 17760, "exactFrameMs": 17760, "ffprobeMs": 17760, "decodeOk": true }
      ],
      "combined": { "bytes": 449664, "frameCount": 2342, "frameMs": 56208, "exactFrameMs": 56208, "ffprobeMs": 56208, "decodeOk": true, "exactByteMatch": true },
      "sumChunkFrameMs": 56208,
      "sumChunkProbeMs": 56208,
      "frameDiffMs": 0,
      "exactFrameDiffMs": 0,
      "ffprobeDiffMs": 0,
      "reportMatches": true,
      "under100ms": true
    }
  ]
}
```

**判定**：`PASS`（3 段真实合成产物 `frameDiffMs`、`exactFrameDiffMs`、`ffprobeDiffMs` 全为 `0ms < 100ms`，字节与 `report.json` 核验一致，全部分片与拼接件解码通过）

### AC4

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac4-r2.ts; Write-Output "AC4_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
{
  "defaultBudget": 120000,
  "nodeCharCounts": {
    "n-m0": 48044,
    "n-m1": 44044,
    "n-m2-cached": 36051,
    "n-m3-over": 32052,
    "n-x-hi": 22056,
    "n-x-lo": 18056
  },
  "totalCourseChars": 200303,
  "batchOutcome": {
    "jobId": "j_d3292d35-4794-4c28-8a4a-f05f39707701",
    "courseId": "c-r2-bud",
    "selectedNodeIds": [
      "n-m0",
      "n-m1",
      "n-m2-cached",
      "n-x-hi"
    ],
    "skippedNodeIds": [
      "n-m3-over",
      "n-x-lo"
    ],
    "cachedNodeIds": [
      "n-m2-cached"
    ],
    "failedNodeIds": [],
    "billedChars": 114144,
    "budgetChars": 120000
  },
  "usageChars": 114144,
  "withinBudget": true,
  "dbStatuses": [
    { "node_id": "n-m0", "status": "ready", "error_code": null },
    { "node_id": "n-m1", "status": "ready", "error_code": null },
    { "node_id": "n-m2-cached", "status": "ready", "error_code": null },
    { "node_id": "n-m3-over", "status": "none", "error_code": "TTS_BUDGET_EXCEEDED" },
    { "node_id": "n-x-hi", "status": "ready", "error_code": null },
    { "node_id": "n-x-lo", "status": "none", "error_code": "TTS_BUDGET_EXCEEDED" }
  ],
  "planAudioStatuses": {
    "n-m0": "ready",
    "n-m1": "ready",
    "n-m2-cached": "ready",
    "n-m3-over": "none",
    "n-x-hi": "ready",
    "n-x-lo": "none"
  }
}
AC4_EXIT=0
```

**判定**：`PASS`（主线优先 + 缓存零计费 + 非主线按 confusion 降序，`114144 <= 120000`，超限跳过节点在 DB 与 `/plan` 均为 `audioStatus: "none"`）

### AC5

**执行命令**

```powershell
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-ac5-r2.ts; Write-Output "AC5_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
{
  "failChunkCount": 3,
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
  "usageCharsEqualsOnlyOkNode": true,
  "failedAudioGet": {
    "statusCode": 202,
    "status": "failed",
    "reason": "TTS_ALL_PROVIDERS_FAILED",
    "hasHash": false,
    "hasStorageKey": false,
    "hasSegments": false,
    "scriptTextLength": 540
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
AC5_EXIT=0
```

**判定**：`PASS`（第 3 片重试 3 次耗尽后显式降级、无假 `ready`/无假时间轴、未扣费、发 `asset_failed`、保留口播稿与原讲义、临时分片清空、同课成功缓存节点不受影响、计划 `audioStatus: "none"`）

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| 源码 22 文件 `BUNDLE_SHA256` | PASS | 独立重算 `COUNT=22`、`BUNDLE_SHA256=fd5e3054ea4a36c2299ca9fd1bc3e5fc6aa9bb493daccb67ced21f468dd3f3a8`（与派工单及 `API-04-round3.md` 一致） |
| 人工听测记录 SHA-256 | PASS | `c6e2e236d0b9608a018d3de5a33ec09fdacd5be4c5849040dcd062223a2d6b19`（与派工单一致；`.tmp/workflow/media03/human-listening-checklist.md` 哈希相同） |
| `pnpm verify`（含新增 `data/reports/media03-human-listening-2026-12-25.md`） | PASS | 本轮亲跑 `VERIFY_EXIT=0`（日志 `.tmp/workflow/qa-media03-r2/verify.log`）：`eslint .` 通过；根与全部 9 包 `typecheck` Done；全仓测试 `1152 passed, 6 skipped, 0 failed`（schema 85、media 55 含 `synthesize.test.ts` 11、db 38+6skip、docparse 192、engine 207、eval 32、agent 134、web 166、api 128 含 `media03.integration.test.ts` 5 与 `api04.integration.test.ts` 7、root 115）；`check-boundaries` 88 文件 0 违规；`check-strict` 正反例全 PASS |
| `pnpm schema:check` | PASS | 本轮亲跑 `SCHEMA_EXIT=0`（日志 `.tmp/workflow/qa-media03-r2/schema-check.log`）：`全部 32 个 schema 一致` |
| `enqueueAudioBatch` 锁失效回退探针 | PASS | `pnpm exec tsx .tmp/workflow/qa-media03-r2/probe-batch-fallback.ts`（`BF_EXIT=0`）：`evictedOnce: true`, `ttsCalls: 1`, `billedChars: 84`, `assetRow.status: "ready"`；另 `tts.ts` 软删双竞态窗口回滚探针见同源码基线 `qa_reports/API-04-round3.md` §七（`TTS_RACE_EXIT=0`） |
| ADR-3 与无密钥入库 | PASS | `check-boundaries` 合计 `88 个文件，0 处违规（允许范围：0）`；`scan-secrets.ts` 扫描 22 变更文件 + `data/reports/media03-human-listening-2026-12-25.md` 共 `SCANNED_FILES=23 SECRET_HITS=0` |
| 工作区边界与测试库清理 | PASS | `git status -sb` 确认未改任何源码、测试断言、规格、`data/reports/*`、`feature_list.json`、`qa_reports/INDEX.md` 或既有 round 1 报告；`cleanup-dbs.ts` 已 `DROP` 本轮取消产生的 2 个 `qa_r2_*` 临时库（`qa_a4_ac1_33544_1798093671131` 为既有库未动） |

**`pnpm verify` 与 `pnpm schema:check` 汇总原文（提取自 `.tmp/workflow/qa-media03-r2/{verify,schema-check}.log`）**：

```text
packages/schema test:       Tests  85 passed (85)
packages/media test:       Tests  55 passed (55)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/docparse test:       Tests  192 passed (192)
packages/engine test:       Tests  207 passed (207)
packages/eval test:       Tests  32 passed (32)
packages/agent test:       Tests  134 passed (134)
apps/web test:       Tests  166 passed (166)
apps/api test:       Tests  128 passed (128)
      Tests  115 passed (115)
packages/media test:  ✓ src/synthesize.test.ts (11 tests) 64ms
apps/api test:  ✓ src/media03.integration.test.ts (5 tests) 5363ms
apps/api test:  ✓ src/api04.integration.test.ts (7 tests) 5414ms
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 32 个源文件，命中 0 处
[packages/docparse] 扫描 43 个源文件，命中 0 处
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
全部 32 个 schema 一致
VERIFY_EXIT=0
SCHEMA_EXIT=0
```

**`probe-batch-fallback.ts` 真实输出（`BF_EXIT=0`）**：

```text
{
  "evictedOnce": true,
  "ttsCalls": 1,
  "scriptCharCount": 84,
  "outcome": {
    "jobId": "j_77815f22-a868-4699-be62-bcddfe45e1d0",
    "courseId": "c-bf",
    "selectedNodeIds": [
      "n-bf"
    ],
    "skippedNodeIds": [],
    "cachedNodeIds": [],
    "failedNodeIds": [],
    "billedChars": 84,
    "budgetChars": 120000
  },
  "assetRow": {
    "status": "ready",
    "hash": "9f32ce424f16afe8412923e828b469ce342fc03774577d445c75af540dfbaee1"
  }
}
```

**`scan-secrets.ts` 与 `cleanup-dbs.ts` 真实输出**：

```text
SCANNED_FILES=23 SECRET_HITS=0
{
  "foundBefore": [
    "qa_a4_ac1_33544_1798093671131",
    "qa_r2_ac1_55012_1798191333862",
    "qa_r2_bf_69060_1798191357050"
  ],
  "dropped": [
    "qa_r2_ac1_55012_1798191333862",
    "qa_r2_bf_69060_1798191357050"
  ],
  "remaining": [
    "qa_a4_ac1_33544_1798093671131"
  ]
}
```

## 八、规格疑问（可选）

- 疑问 1（沿用 round 1）：`MEDIA-03` AC2 建议后续按 `qa_template.md §3.5` 明确是否同时要求人工核对 `startMs` 与 `endMs`，并优化 `scripts/media03-tts.ts` 的清单表头与哈希命名（`contentHash` vs `fileSha256`）。
- 疑问 2：本项目负责人须裁决对 `data/reports/media03-human-listening-2026-12-25.md` 采取方案 A（由 `GLQ` 更名并补填 `startMs`）还是方案 B（更正表头与声明用词后结合声学诊断特批归档）。
- 需裁决方：项目负责人。

## 九、结论摘要（不超过 5 行）

`MEDIA-03` round 2 判定 **`FAIL`**：AC1（含 `bindCachedAudio` 锁失效回退重合成）、AC3（全部 3 段真实多片 `0ms` 误差与解码）、AC4（200303 字超限调度与 `audioStatus='none'`）、AC5（第 3 片重试耗尽显式降级）及全量门禁（`pnpm verify` `VERIFY_EXIT=0` / 1152 passed 6 skipped、`schema:check` 32/32、`enqueueAudioBatch` 回退探针、ADR-3 88/0、23 文件密钥扫描 0 命中）全部通过；**AC2 因 `data/reports/media03-human-listening-2026-12-25.md` 声明与表头标注「句级起始时间 / `实听 startMs`」，但 41/41 行实测与计算对象均为句末 `endMs`（缺人工 `startMs` 记录；客观波形诊断显示 41/41 句起止偏差分别在 `[-70, +270]ms` / `[-250, +260]ms` 内，末句 `err=0` 与 `contentHash` 标注亦已披露）判 `FAIL`**。请按第五节方案 A 由 `GLQ` 修正表头并补填 `startMs` 后开 round 3，或由负责人按方案 B 裁决。本次验收未修改任何源码、测试断言、规格、`data/reports/*` 或既有报告。
