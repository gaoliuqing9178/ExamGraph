# 验收报告 · WEB-12

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-12 |
| feature_title | 听讲模式：字幕逐句高亮、点句跳转、倍速、无音频时的按需生成入口、无障碍支持 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 18:36 |
| 代码基线 | HEAD `8a8692a737775294ba7c58f8c8bc271831d32576` + 26 个待提交变更（派工单 `BUNDLE_SHA256=5604c1e6fb15a26439a0334942260943356cc95f1641a71d34251d017581e506`；验收方工作树 26 文件 `path:sha256` 汇总指纹 `90dbb1a5ba09dc175c05f132f3a1ba6aa431edd099499c3031012b5a615b4f1e`，验收前后一致；历史报告 `qa_reports/WEB-12-round1.md`、`qa_reports/WEB-16-round1.md` 未列入且未被改动） |
| 验收方 | 独立验收子 Agent `QA-WEB12-R2` |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 61.392s 方舟 MP3 连续播放 32.561s（7 次句切换），逐句切换误差 `+6` 至 `+205 ms`，40ms 采样最大误差 `158 ms`（均 `< 300 ms`）；播放期间 `mediaErrorBannerDuringPlayback=null`、`alertsDuringPlayback=[]`，当前句自动滚动至视口内（`activeLineInViewport=true`，见 §六 AC1 与截图 `.tmp/workflow/qa-r2/screenshots/web12-r2-listen-ready.png`）。 |
| AC2 | PASS | 点 5 个不同句（索引 1/3/5/7/10）后 `currentTime` 与 `segments[].startMs` 差值分别为 `+13/+50/+34/+37/+35 ms`（均 `< 200 ms`），暂停点句可重播且 `alerts=[]`；快速连击暂停/切句压测无任何 `role="alert"`；暂停拖动进度条至 `19000 ms` 立即更新高亮句与 `aria-live`（见 §六 AC2）。 |
| AC3 | PASS | 就绪后静置切换 `1.5×`、`1.25×`、`1.0×`，`playbackRate` 同步更新且 `preservesPitch=true`，网络请求数 `0`（含非音频请求，见 §六 AC3）。 |
| AC4 | PASS | `@axe-core/playwright`（`wcag2a`/`wcag2aa`）在就绪态与 `audioStatus=none` 态均 `0` 违规；11 组实测对比度 `6.7:1`–`17.85:1` 全达 AA；纯键盘序列（Space/ArrowRight/ArrowLeft/3/2/1/Space）与 `aria-live` 播报全部通过且无异常 `role="alert"`；讲义标题为 `对应讲义原文`，未泄漏 `§` 规格编号（见 §六 AC4）。 |
| AC5 | PASS | 热缓存起播 `1 ms`/`25 ms`（`< 300 ms`）；冷缓存本地注入 250ms 首片 D7 起播 `429 ms`（`< 3 s`）；配额字数显示与 422 恢复时间提示正确；**对抗验证通过**：暂停拖动至 95%（0ms 播放）`heardBadgeCount=0`/`audioEndEvents=0`，跳至末尾仅播 `1492 ms` 直至 `ended` 仍为 `0`/`0`；实际播放 ≥90%（`55521 / 61392 = 0.9044`）仅触发 1 次 `audio_end` 且 `p` 不变（`0.4 -> 0.4`）（见 §六 AC5）。 |

获批附带边界核验：
- `apps/web/src/stores/learn.ts` 按 `courseId+nodeId` 隔离 `/audio` 与 `/diagrams` 404 缓存且按需生成可清除：通过（拦截 `n_miss` 404 后切至 `n_hot` 仍请求并就绪 `{ missAudio: 1, missDiagram: 1, hotAudio: 1, hotDiagram: 1 }`；回切 `n_miss` 命中缓存未重复 404；点击按需生成触发 `POST` 并清除缓存重新 `GET`，计为 `{ missAudio: 2, missGenerate: 1 }`；详见 §六 AC5 证据）。
- `audioStatus=none` 显示按需生成及配额字数（实测 `语音未生成，开始生成（占用 327 字配额）`），422 `TTS_BUDGET_EXCEEDED` 按 §7.3 显示恢复时间（实测 `本月语音字符配额已耗尽，将于 2027-01-01T00:00:00.000Z 恢复。`）：通过。
- devDependency `@axe-core/playwright@4.14.1`（`MPL-2.0`，`engines.node >= 22.12.0`，传递依赖 `axe-core@4.14.1`）：未进入 `apps/web/dist/`（命中 `0`），根 `package.json` `engines.node` 维持 `>=22.12.0 <23.0.0`，`docs/upstream-reuse.md` 已登记：通过（见 §七）。

## 三、通过 / 失败原因

**全部 AC 达成**（round 1 两项 P2 缺陷已确认修复）：
1. round 1 缺陷 1（暂停拖动进度条误报 `audio_end`）：`ListenView.vue` 已移除 `seekToMs()` 中的 `checkHeardProgress()`，改为在 `checkHeardProgress()` 中通过 `el.played` 真实已播放区间合并计算 `sumMergedPlayedMs(...) / duration`。真栈对抗实测：暂停拖至 95%（`playedMs=0`）及跳至末尾短播 `1492 ms` 直至 `ended` 均不触发 `heard` / `audio_end`；从 0 真实播至 90.44% 仅触发 1 次且不改 `p`。
2. round 1 缺陷 2（`AbortError` 误报自动播放受阻与错误横幅滞留）：`tryPlayElement()` 已忽略 `AbortError` 且 `handleAudioPlaying()` 已清零 `mediaError.value`。真栈 AC1 32.561s 连续播放与 AC2 快速连击暂停/切句均无任何 `role="alert"`；`ListenView.test.ts` 单测亦验证 `AbortError` 忽略、`NotAllowedError` 提示与恢复 `playing` 后清除。
3. round 1 P3 清理：`对应讲义原文` 已去掉 `（§8.3）`（`specRefLeaksReady=[]`、`specRefLeaksNone=[]`）；播放中 `activeIdx` 变化已调用 `scrollIntoView({ block: 'nearest' })`（`activeLineInViewport=true`）。

### 非阻塞观察（P3，不阻断本轮 PASS）
1. **D7 `chunk -> stream` 切换时的死代码风险（跨浏览器）**：[ListenView.vue](file:///H:/ExamGraph/apps/web/src/components/learn/ListenView.vue#L212-L219) 中 `loadedSourceKind.value = target.kind;` 在判断 `if (loadedSourceKind.value === 'chunk' && target.kind === 'stream')` **之前**执行，导致该条件恒为 `false`，`carriedPlayedIntervals` 永远为空。在本次 Playwright Chromium 真栈实测（`real-qa-r2.ts` 与 `probe-d7.ts`）中，切流后 Chromium 返回 `played: [[0, 18840]]` 故播完仍触发 `heardBadgeCount=1`；但在严格按 HTML5 媒体加载算法于更换 `src` 后重置 `played` 的浏览器（如 Safari/Firefox）上，冷缓存首段播超过 10% 后切流续播可能会漏报 `heard`。建议后续单开小修补（见 §五）。
2. **真实线上方舟冷合成 `<3 s` 未实连验证**：本轮冷缓存起播 `429 ms` 系基于真实 DB/API D7 链路 + 本地注入 `250 ms` 首片延时的真实方舟 MP3 字节测得；历史产物 `.tmp/workflow/media03/sample-1-routing/report.json` 记录 `2` 片总耗时 `elapsedMs: 21615`。详见 §八。
3. **`pnpm verify` 首次运行遇到 Windows 文件操作瞬态失败**：第一次运行（`task-37`）`scripts/export-json-schema.test.ts` 在 `afterEach` 写回 `packages/schema/schemas/DiagramSpec.json` 时抛 `Error: UNKNOWN: unknown error, open`，随即独立重跑 `pnpm verify`（`task-70`）退出码 `0` 全绿，且 `packages/schema/` 无变更、`pnpm schema:check` 32 份一致。

## 四、复现步骤

```powershell
# 环境：Node v22.20.0 / pnpm 11.1.3 / Windows 11 / Docker 容器 examgraph-postgres (localhost:15432)
Set-Location H:\ExamGraph

# 1. 全量校验、schema 一致性、前端构建与现有 Playwright 套件
$env:EXAMGRAPH_TEST_DATABASE_URL = "postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"
$env:EXAMGRAPH_PG_TEST = "1"
cmd /c "pnpm verify > .tmp/workflow/qa-r2/verify-run2.log 2>&1"
$LASTEXITCODE  # 期望 0
pnpm schema:check
pnpm --filter @examgraph/web build
pnpm --filter @examgraph/web test:e2e

# 2. 真栈独立验收脚本（临时库从头 migrate + 真实 Fastify API + 真实 61.392s Ark MP3 + Vite + Chromium）
cmd /c "pnpm exec tsx .tmp/workflow/qa-r2/real-qa-r2.ts > .tmp/workflow/qa-r2/real-qa-r2-run2.log 2>&1"
$LASTEXITCODE  # 期望 0

# 3. 单独探针复现 D7 chunk -> stream 切换行为（验证 carriedPlayedIntervals 观察项）
cmd /c "pnpm exec tsx .tmp/workflow/qa-r2/probe-d7.ts > .tmp/workflow/qa-r2/probe-d7-v4.log 2>&1"
$LASTEXITCODE  # 期望 0
```

**复现稳定性**：`real-qa-r2.ts` AC1–AC5 与附带边界结果在 `run2` 全项稳定通过；`probe-d7.ts` 稳定观察到 `chunk (39408ms) -> stream (61392ms)` 自动过渡及 `heardBadgeCount=1`；`pnpm verify` 首次在 `export-json-schema.test.ts` 发生 1 次 Windows `UNKNOWN` 文件写瞬态报错，重跑即全绿。

**最小复现数据**：
- 真实方舟音频与时间轴：`.tmp/workflow/media03/sample-1-routing/{combined.mp3,chunk-0.mp3,chunk-1.mp3,report.json}`
- 独立验收脚本：`.tmp/workflow/qa-r2/real-qa-r2.ts`、`.tmp/workflow/qa-r2/probe-d7.ts`
- 截图：`.tmp/workflow/qa-r2/screenshots/web12-r2-listen-ready.png`、`.tmp/workflow/qa-r2/screenshots/web12-r2-listen-none.png`

## 五、解决方案

本轮 `WEB-12` 全部 AC 已通过，无阻断缺陷。针对 §三的非阻塞 P3 观察 1，建议在后续维护提交中顺带修复跨浏览器死代码：

**修复方案 A（推荐，非阻塞后续跟进）**
- 改动文件：`apps/web/src/components/learn/ListenView.vue`、`apps/web/src/components/learn/ListenView.test.ts`
- 改动内容：在覆盖 `loadedSourceKind.value` 前保存 `const prevKind = loadedSourceKind.value;`，再判断是否从 `'chunk'` 切到 `'stream'` 以收集 `el.played` 区间：
  ```ts
  const prevUrl = activeObjectUrl.value;
  const prevKind = loadedSourceKind.value;
  activeObjectUrl.value = nextUrl;
  loadedSourceUrl.value = target.url;
  loadedSourceKind.value = target.kind;
  if (prevUrl !== null) URL.revokeObjectURL(prevUrl);

  const el = audioEl.value;
  if (el !== null) {
    if (prevKind === 'chunk' && target.kind === 'stream') {
      carriedPlayedIntervals = [
        ...carriedPlayedIntervals,
        ...extractPlayedIntervals(el),
      ];
    }
    el.src = nextUrl;
    ...
  ```
  并在 `ListenView.test.ts` 中补充一条单测：在 `chunk` 态设置 `played = [[0, 6]]`（30%），切换至 `ready` 的 `stream` 态并模拟 `el.played` 重置为 `[[6, 20]]`（70%），断言合并后仍触发 1 次 `heard`。
- 回归风险：低；需避免同一节点 `stream -> stream` 重复累加（`prevKind === 'chunk' && target.kind === 'stream'` 已限定）。
- 预计工作量：30 分钟。

**验收复跑清单**（若采纳上述 P3 修补）：仅需复跑 `WEB-12` AC5 与 `ListenView.test.ts` 即可。

## 六、证据附录

### AC1

**执行命令**

```powershell
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r2/real-qa-r2-run2.log','utf8').split('=== QA_R2_SUMMARY ===')[1]); console.log('---AC1---'); console.log(JSON.stringify(j.ac1_alignment30s, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r2/real-qa-r2-run2.log`，`REAL_QA_R2_EXIT=0`）

```json
{
  "recordedWallMs": 32561,
  "finalAudioMs": 32519,
  "mediaErrorBannerDuringPlayback": null,
  "alertsDuringPlayback": [],
  "activeLineInViewport": true,
  "transitions": [
    {
      "idx": 0,
      "sentenceId": "intro",
      "segStartMs": 0,
      "audioMsAtFlip": 6,
      "diffMs": 6,
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。"
    },
    {
      "idx": 1,
      "sentenceId": "tldr",
      "segStartMs": 4040,
      "audioMsAtFlip": 4245,
      "diffMs": 205,
      "ariaLive": "先说结论：路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。"
    },
    {
      "idx": 2,
      "sentenceId": "outline-1-s1",
      "segStartMs": 11120,
      "audioMsAtFlip": 11240,
      "diffMs": 120,
      "ariaLive": "路由表查找。"
    },
    {
      "idx": 3,
      "sentenceId": "outline-1-s2",
      "segStartMs": 12600,
      "audioMsAtFlip": 12720,
      "diffMs": 120,
      "ariaLive": "当数据包抵达路由器时，路由器读取目的地址并查找路由表。"
    },
    {
      "idx": 4,
      "sentenceId": "outline-1-s3",
      "segStartMs": 18320,
      "audioMsAtFlip": 18481,
      "diffMs": 161,
      "ariaLive": "如果路由表里有多条匹配项，路由器必须选择掩码最长的一条路由表项，这就是最长前缀匹配。"
    },
    {
      "idx": 5,
      "sentenceId": "outline-1-s4",
      "segStartMs": 26880,
      "audioMsAtFlip": 27008,
      "diffMs": 128,
      "ariaLive": "路由表找不到匹配项时，路由器会使用默认路由表项"
    },
    {
      "idx": 6,
      "sentenceId": "outline-2-s1",
      "segStartMs": 31560,
      "audioMsAtFlip": 31613,
      "diffMs": 53,
      "ariaLive": "转发与丢弃。"
    }
  ],
  "maxSampleErrorMs": 158,
  "worstSample": {
    "audioMs": 4198,
    "domIdx": 0,
    "expectedIdx": 1,
    "errMs": 158
  }
}
```

**判定**：`PASS`（7 个切换点误差 `6–205 ms`，40ms 采样最大误差 `158 ms`，均 `< 300 ms`；无滞留错误横幅且当前句在视口内可见）。

### AC2

**执行命令**

```powershell
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r2/real-qa-r2-run2.log','utf8').split('=== QA_R2_SUMMARY ===')[1]); console.log('---AC2---'); console.log(JSON.stringify({ clicks: j.ac2_clicks, abortStress: j.ac2_abortStress, pausedSlider: j.ac2_pausedSlider }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r2/real-qa-r2-run2.log`）

```json
{
  "clicks": [
    {
      "idx": 1,
      "sentenceId": "tldr",
      "expectedStartMs": 4040,
      "actualMs": 4053,
      "diffMs": 13,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "先说结论：路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。",
      "alerts": []
    },
    {
      "idx": 3,
      "sentenceId": "outline-1-s2",
      "expectedStartMs": 12600,
      "actualMs": 12650,
      "diffMs": 50,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "当数据包抵达路由器时，路由器读取目的地址并查找路由表。",
      "alerts": []
    },
    {
      "idx": 5,
      "sentenceId": "outline-1-s4",
      "expectedStartMs": 26880,
      "actualMs": 26914,
      "diffMs": 34,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "路由表找不到匹配项时，路由器会使用默认路由表项",
      "alerts": []
    },
    {
      "idx": 7,
      "sentenceId": "outline-2-s2",
      "expectedStartMs": 33240,
      "actualMs": 33277,
      "diffMs": 37,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "选中路由表项后，路由器把数据包发往下一跳接口，同时把生存时间减一。",
      "alerts": []
    },
    {
      "idx": 10,
      "sentenceId": "outline-3-s2",
      "expectedStartMs": 46728,
      "actualMs": 46763,
      "diffMs": 35,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "很多同学误以为先匹配先命中，其实路由表匹配看掩码长度，不看书写顺序；",
      "alerts": []
    }
  ],
  "abortStress": {
    "abortErrorsCaught": 0,
    "alerts": [],
    "paused": true,
    "currentTimeMs": 0
  },
  "pausedSlider": {
    "activeId": "outline-1-s3",
    "ariaLive": "如果路由表里有多条匹配项，路由器必须选择掩码最长的一条路由表项，这就是最长前缀匹配。",
    "timeReadout": "00:19 / 01:01",
    "alerts": []
  }
}
```

**判定**：`PASS`（5 个不同句误差 `13–50 ms`，均 `< 200 ms`，暂停点句重播、快速连击暂停/切句与暂停拖动均正常且零误报 `role="alert"`）。

### AC3

**执行命令**

```powershell
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r2/real-qa-r2-run2.log','utf8').split('=== QA_R2_SUMMARY ===')[1]); console.log('---AC3---'); console.log(JSON.stringify({ rate15: j.ac3_rate15, rate125: j.ac3_rate125, requestsAfterReady: j.ac3_networkRequestsAfterReady }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r2/real-qa-r2-run2.log`）

```json
{
  "rate15": {
    "playbackRate": 1.5,
    "preservesPitch": true
  },
  "rate125": {
    "playbackRate": 1.25,
    "preservesPitch": true
  },
  "requestsAfterReady": []
}
```

**判定**：`PASS`（切换 `1.5×`/`1.25×`/`1.0×` 期间无任何新网络请求且 `preservesPitch=true`）。

### AC4

**执行命令**

```powershell
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r2/real-qa-r2-run2.log','utf8').split('=== QA_R2_SUMMARY ===')[1]); console.log('---AC4---'); console.log(JSON.stringify({ axeReadySevere: j.ac4_axeReadySevere, axeReadyAll: j.ac4_axeReadyAll, axeNoneSevere: j.ac4_axeNoneSevere, axeNoneAll: j.ac4_axeNoneAll, contrastAudit: j.ac4_contrastAudit, keyboardSteps: j.ac4_keyboardSteps, specRefLeaksReady: j.ac4_specRefLeaksReady, specRefLeaksNone: j.ac4_specRefLeaksNone, syncLectureHeading: j.ac4_syncLectureHeading, syncLectureLen: j.ac4_syncLectureLen }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r2/real-qa-r2-run2.log`）

```json
{
  "axeReadySevere": [],
  "axeReadyAll": [],
  "axeNoneSevere": [],
  "axeNoneAll": [],
  "contrastAudit": [
    {
      "label": "play-btn",
      "fg": "rgb(255, 255, 255)",
      "bg": "rgb(29, 78, 216)",
      "fontSize": "13px",
      "contrast": 6.7
    },
    {
      "label": "time-readout",
      "fg": "rgb(15, 23, 42)",
      "bg": "rgb(248, 250, 252)",
      "fontSize": "13px",
      "contrast": 17.06
    },
    {
      "label": "rate-active",
      "fg": "rgb(255, 255, 255)",
      "bg": "rgb(29, 78, 216)",
      "fontSize": "12px",
      "contrast": 6.7
    },
    {
      "label": "rate-inactive",
      "fg": "rgb(30, 41, 59)",
      "bg": "rgb(255, 255, 255)",
      "fontSize": "12px",
      "contrast": 14.63
    },
    {
      "label": "voice-chip",
      "fg": "rgb(51, 65, 85)",
      "bg": "rgb(226, 232, 240)",
      "fontSize": "12px",
      "contrast": 8.4
    },
    {
      "label": "keyboard-hint",
      "fg": "rgb(71, 85, 105)",
      "bg": "rgb(248, 250, 252)",
      "fontSize": "12px",
      "contrast": 7.24
    },
    {
      "label": "subtitle-active",
      "fg": "rgb(30, 58, 138)",
      "bg": "rgb(219, 234, 254)",
      "fontSize": "14px",
      "contrast": 8.49
    },
    {
      "label": "subtitle-active-time",
      "fg": "rgb(30, 58, 138)",
      "bg": "rgb(219, 234, 254)",
      "fontSize": "12px",
      "contrast": 8.49
    },
    {
      "label": "subtitle-inactive",
      "fg": "rgb(30, 41, 59)",
      "bg": "rgb(255, 255, 255)",
      "fontSize": "14px",
      "contrast": 14.63
    },
    {
      "label": "subtitle-inactive-time",
      "fg": "rgb(51, 65, 85)",
      "bg": "rgb(255, 255, 255)",
      "fontSize": "12px",
      "contrast": 10.35
    },
    {
      "label": "sync-lecture",
      "fg": "rgb(15, 23, 42)",
      "bg": "rgb(255, 255, 255)",
      "fontSize": "15px",
      "contrast": 17.85
    }
  ],
  "keyboardSteps": [
    {
      "step": "initial",
      "paused": true,
      "currentTimeMs": 0,
      "playbackRate": 1,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    },
    {
      "step": "after Space (play)",
      "paused": false,
      "currentTimeMs": 172,
      "playbackRate": 1,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    },
    {
      "step": "after ArrowRight (+5s)",
      "paused": false,
      "currentTimeMs": 5103,
      "playbackRate": 1,
      "activeId": "tldr",
      "ariaLive": "先说结论：路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。",
      "alerts": []
    },
    {
      "step": "after ArrowLeft (-5s)",
      "paused": false,
      "currentTimeMs": 99,
      "playbackRate": 1,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    },
    {
      "step": "after 3 (1.5x)",
      "paused": false,
      "currentTimeMs": 225,
      "playbackRate": 1.5,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    },
    {
      "step": "after 2 (1.25x)",
      "paused": false,
      "currentTimeMs": 346,
      "playbackRate": 1.25,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    },
    {
      "step": "after 1 (1.0x)",
      "paused": false,
      "currentTimeMs": 484,
      "playbackRate": 1,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    },
    {
      "step": "after Space (pause)",
      "paused": true,
      "currentTimeMs": 486,
      "playbackRate": 1,
      "activeId": "intro",
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。",
      "alerts": []
    }
  ],
  "specRefLeaksReady": [],
  "specRefLeaksNone": [],
  "syncLectureHeading": "对应讲义原文",
  "syncLectureLen": 335
}
```

**判定**：`PASS`（就绪态与 `audioStatus=none` 态 axe 均 `0` 违规，11 组对比度 `6.7:1`–`17.85:1` 全达 AA，键盘控制与 `aria-live` 播报正常、零异常 `role="alert"`、零规格编号泄漏，讲义原文标题为 `对应讲义原文`）。

### AC5

**执行命令**

```powershell
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r2/real-qa-r2-run2.log','utf8').split('=== QA_R2_SUMMARY ===')[1]); console.log('---AC5---'); console.log(JSON.stringify({ hotLatencyMs: j.ac5_hotLatencyMs, coldStartup: j.ac5_coldStartup, coldDbAfterPlay: j.ac5_coldDbAfterPlay, coldDbFinal: j.ac5_coldDbFinal, coldPlaceholderText: j.ac5_coldPlaceholderText, quotaErrorText: j.ac5_quotaErrorText, advSeekOnly95: j.ac5_advSeekOnly95, advTailPlay: j.ac5_advTailPlay, positiveFullPlay: j.ac5_positiveFullPlay, advD7ChunkToStream: j.ac5_advD7ChunkToStream, boundary_perNode404: j.boundary_perNode404 }, null, 2));"
# D7 独立探针关键行
Select-String -Path ".tmp/workflow/qa-r2/probe-d7-v4.log" -Pattern "^SNAP "
```

**真实输出**（摘自 `.tmp/workflow/qa-r2/real-qa-r2-run2.log` 与 `.tmp/workflow/qa-r2/probe-d7-v4.log`）

```json
{
  "hotLatencyMs": {
    "playingMs": 1,
    "firstFrameMs": 25
  },
  "coldStartup": {
    "timedOut": false,
    "elapsedToPlayingMs": 429,
    "startupAttr": "428",
    "audioStatus": "pending"
  },
  "coldDbAfterPlay": [
    {
      "node_id": "n_cold",
      "status": "pending",
      "error_code": null,
      "chunks": 1
    }
  ],
  "coldDbFinal": [
    {
      "node_id": "n_cold",
      "status": "ready",
      "error_code": null,
      "chunks": 0
    }
  ],
  "coldPlaceholderText": "语音未生成，\n开始生成\n（占用 327 字配额）",
  "quotaErrorText": "本月语音字符配额已耗尽，将于 2027-01-01T00:00:00.000Z 恢复。",
  "advSeekOnly95": {
    "currentTimeMs": 58300,
    "paused": true,
    "playedMs": 0,
    "heardBadgeCount": 0,
    "audioEndEvents": 0
  },
  "advTailPlay": {
    "ended": true,
    "currentTimeMs": 61392,
    "durationMs": 61392,
    "playedRanges": [
      [
        59900,
        61392
      ]
    ],
    "playedMs": 1492,
    "heardBadgeCount": 0,
    "audioEndEvents": 0
  },
  "positiveFullPlay": {
    "pBefore": 0.4,
    "pAfter": 0.4,
    "audioEndEvents": 1,
    "tracking": {
      "ended": true,
      "elapsedWallMs": 41113,
      "finalPlayedMs": 61392,
      "finalRanges": [
        [
          0,
          61392
        ]
      ],
      "durationMs": 61392,
      "firstBadgeAt": {
        "elapsedWallMs": 37051,
        "audioMs": 55521,
        "playedMs": 55521,
        "ratio": 0.9044,
        "badgeText": "已记入听完信号（≥90%，不直接改变掌握度 p）"
      },
      "finalBadgeCount": 1
    }
  },
  "advD7ChunkToStream": {
    "chunkStartStatus": "pending",
    "afterSwitch": {
      "paused": false,
      "currentTimeMs": 16284,
      "durationMs": 61392,
      "playedRangesAfterSwitch": [
        [
          0,
          16284
        ]
      ]
    },
    "endSnap": {
      "durationMs": 61392,
      "streamPlayedRanges": [
        [
          0,
          61392
        ]
      ],
      "streamPlayedMs": 61392,
      "streamPlayedRatio": 1,
      "heardBadgeCount": 1
    },
    "audioEndEvents": 1
  },
  "boundary_perNode404": {
    "atHotNode": "n_hot",
    "callsAfterHot": {
      "missAudio": 1,
      "missDiagram": 1,
      "hotAudio": 1,
      "hotDiagram": 1,
      "missGenerate": 0
    },
    "backAtMissNode": "n_miss",
    "callsBackAtMissCached": {
      "missAudio": 1,
      "missDiagram": 1,
      "hotAudio": 1,
      "hotDiagram": 1,
      "missGenerate": 0
    },
    "callsAfterGenerate": {
      "missAudio": 2,
      "missDiagram": 1,
      "hotAudio": 1,
      "hotDiagram": 1,
      "missGenerate": 1
    }
  }
}
```

```text
SNAP chunk_playing {"status":"pending","src":"blob:http://127.0.0.1:4397/3ef3b9ae-9579-497d-b16b-9b9a36544c71","durMs":39408,"curMs":252,"paused":false,"played":[[0,252]]}
SNAP chunk_mid {"status":"pending","src":"blob:http://127.0.0.1:4397/3ef3b9ae-9579-497d-b16b-9b9a36544c71","durMs":39408,"curMs":4690,"paused":false,"played":[[0,4690]]}
SNAP just_ready {"status":"ready","src":"blob:http://127.0.0.1:4397/3ef3b9ae-9579-497d-b16b-9b9a36544c71","durMs":39408,"curMs":17585,"paused":false,"played":[[0,17585]]}
SNAP after_ready_1s {"status":"ready","src":"blob:http://127.0.0.1:4397/b72894b3-3527-419d-8c38-6df91b3f5607","durMs":61392,"curMs":18840,"paused":false,"played":[[0,18840]]}
SNAP after_ready_2s {"status":"ready","src":"blob:http://127.0.0.1:4397/b72894b3-3527-419d-8c38-6df91b3f5607","durMs":61392,"curMs":20364,"paused":false,"played":[[0,20364]]}
SNAP end {"src":"blob:http://127.0.0.1:4397/b72894b3-3527-419d-8c38-6df91b3f5607","durMs":61392,"curMs":61392,"played":[[0,61392]],"heardBadgeCount":1}
```

**判定**：`PASS`（热缓存 1/25 ms，冷缓存 D7 本地首片 429 ms；暂停拖 95% 与末尾短播 1492 ms 均未触发 `heard`；实际播放 ≥90% 仅触发 1 次 `audio_end` 且 `p` 不变；按需生成配额字数、422 恢复时间与节点级 404 隔离及清除全部达成；D7 切流死代码观察另列 §三 P3）。

## 七、批次附加检查

| 检查项 | 结果 | 证据（命令 / 真实输出 / 退出码） |
|--------|------|--------------------------------|
| `pnpm verify`（`EXAMGRAPH_TEST_DATABASE_URL=... EXAMGRAPH_PG_TEST=1`） | PASS（首跑 1 次瞬态失败，重跑全绿；`packages/db` 6 条跳过） | 首跑 `task-37`（`.tmp/workflow/qa-r2/verify.log`）：`VERIFY_EXIT=1`（`scripts/export-json-schema.test.ts` `afterEach` 写回 `DiagramSpec.json` 抛 `Error: UNKNOWN`）；独立重跑 `task-70`（`.tmp/workflow/qa-r2/verify-run2.log`）：`VERIFY_RUN2_EXIT=0`，`eslint .`、`tsc --noEmit`、9 包 `typecheck`、全部单测与根测试、`check-boundaries`、`check-strict` 正反例全过。`packages/db` 中 `migration.test.ts` 读 `DATABASE_URL`（默认 `5432`），未设故 6 条按设计跳过。 |
| `pnpm schema:check` | PASS | 退出码 `0`（`.tmp/workflow/qa-r2/schema-check.log`）：`全部 32 个 schema 一致`。 |
| `pnpm --filter @examgraph/web build` | PASS | 退出码 `0`（`.tmp/workflow/qa-r2/web-build.log`）：`✓ built in 991ms`；扫描 `apps/web/dist` 命中 `axe-core`/`@axe-core`：`0`。 |
| `pnpm --filter @examgraph/web test:e2e` | PASS | 退出码 `0`（`.tmp/workflow/qa-r2/web-e2e.log`）：`37 passed (43.5s)`（含 `web12.spec.ts` 3 条、`web16.spec.ts` 1 条）。 |
| 公开契约 & 依赖 & 引擎下限 | PASS | `git diff -- packages/ apps/api/` 行数 `0`（未改 schema 字段、API 路径或包导出）；`apps/web/package.json` 仅新增 devDependency `@axe-core/playwright@4.14.1`（`MPL-2.0`，`engines.node >= 22.12.0`，传递依赖 `axe-core@4.14.1`）；根 `package.json` `engines` 为 `{ node: '>=22.12.0 <23.0.0', pnpm: '>=11.0.0' }`；`docs/upstream-reuse.md` 已登记。 |
| 密钥扫描 | PASS | `node .tmp/workflow/qa-r2/check-cleanup-and-secrets.mjs`：`Secret scan completed: files=26, hits=0`。 |
| ADR-3 包边界 | PASS | `check-boundaries.ts`（`verify-run2.log`）：`[packages/schema] 13 / 0`，`[packages/engine] 32 / 0`，`[packages/docparse] 43 / 0`，合计 `88 个文件，0 处违规（允许范围：0）`。 |
| 清理与基线完整性 | PASS | 验收前后 `HEAD=8a8692a737775294ba7c58f8c8bc271831d32576`、`COUNT=26`、`SHA256_colon=90dbb1a5ba09dc175c05f132f3a1ba6aa431edd099499c3031012b5a615b4f1e`；`QA_DBS: []`；`LISTENING_COUNT=0`（4395–4398 无监听进程）；临时对象目录 `.tmp/workflow/qa-r2/objects` 与 `probe-objects` 均已删除（`False`/`False`）。 |

`verify-run2.log` 各包原文汇总：

```text
packages/schema test:  Test Files  2 passed (2) | Tests  85 passed (85)
packages/media test:  Test Files  6 passed (6) | Tests  55 passed (55)
packages/docparse test:  Test Files  17 passed (17) | Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 1 skipped (2) | Tests  38 passed | 6 skipped (44)
packages/engine test:  Test Files  14 passed (14) | Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16) | Tests  134 passed (134)
apps/web test:  Test Files  31 passed (31) | Tests  192 passed (192) (含 ListenView.test.ts 6 tests 174ms)
packages/eval test:  Test Files  6 passed (6) | Tests  32 passed (32)
apps/api test:  Test Files  24 passed (24) | Tests  128 passed (128)
(root) Test Files  14 passed (14) | Tests  115 passed (115)
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

## 八、规格疑问（可选）

- 疑问：延续 round 1 疑问——`examgraph.md §1.3` 要求冷缓存“TTS 首段起播未命中 < 3 s”，本轮本地 D7 链路 + 注入 `250 ms` 首片延时实测 `429 ms`（链路开销约 `179 ms`），但历史真实方舟样本（`.tmp/workflow/media03/sample-1-routing/report.json`）两片总耗时 `elapsedMs: 21615`。实际线上是否 `<3 s` 仍取决于上游方舟首片 TTFB 与 `§11.2` L1 预生成策略。
- 建议：交付文档明确注明本地注入首片与线上方舟首片 TTFB 的口径差异，并决定是否需实连方舟测首片 TTFB。
- 需裁决方：项目负责人。

## 九、结论摘要

`WEB-12` round 2 判定 **`PASS`**（AC1–AC5 全部通过，批次附加检查全绿，临时库/对象目录/后台进程已清零，26 文件基线未变动）。round 1 的两项 P2 缺陷（拖动 95% 误报 `audio_end`、`AbortError` 误报与滞留错误横幅）及 P3 规格编号/自动滚动均已验证修复；另发现 1 处非阻塞跨浏览器 P3 死代码（`ListenView.vue:212-217` 提前覆盖 `loadedSourceKind.value`），建议按 §五在后续提交中顺带修正。本轮验收结果可交父 Agent 归档并更新 `qa_reports/INDEX.md`。
