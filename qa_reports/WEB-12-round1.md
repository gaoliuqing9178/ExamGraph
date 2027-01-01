# 验收报告 · WEB-12

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-12 |
| feature_title | 听讲模式：字幕逐句高亮、点句跳转、倍速、无音频时的按需生成入口、无障碍支持 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-25 / T10** |
| 报告生成时间 | 2026-12-25 18:16 |
| 代码基线 | HEAD `8a8692a737775294ba7c58f8c8bc271831d32576` + 26 个待提交变更（派工单 `BUNDLE_SHA256=0ac71d3c65abaad7b5cb49f72310b0973e70ab19830c1b9d73d05a34c1c87aae`；验收方工作树 26 文件指纹 `f51b25110304b7a26434ade22610c744e129803912efb7cc62f30fc3d5c2ea90`，验收前后一致） |
| 验收方 | 独立验收子 Agent `QA-WEB12-WEB16-R1` |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 61.392s 方舟 MP3 连续播放 32.57s（7 次句切换），逐句切换误差 `+9` 至 `+176 ms`，40ms 采样最大误差 `143 ms`，均 `< 300 ms`（见 §六 AC1；期间可见缺陷 2 的残留错误横幅，另列 P2）。 |
| AC2 | PASS | 点击 5 个不同句（索引 1/3/5/7/10）后 `currentTime` 与 `segments[].startMs` 差值分别为 `+10/+46/+45/+27/+26 ms`（均 `< 200 ms`），暂停点击可重播，暂停拖动进度条至 `19000 ms` 立即更新高亮句与 `aria-live`（见 §六 AC2）。 |
| AC3 | PASS | 就绪后静置切换 `1.5×`、`1.25×`、`1.0×`，`playbackRate` 同步更新且 `preservesPitch=true`，网络请求数 `0`（见 §六 AC3）。 |
| AC4 | PASS | `@axe-core/playwright`（`wcag2a`/`wcag2aa`）在就绪态与 `audioStatus=none` 态均 `0` 违规；11 组实测对比度 `6.7:1`–`17.85:1` 全达 AA；纯键盘序列（Space/ArrowRight/ArrowLeft/3/2/1/Space）与 `aria-live` 播报、下方讲义原文均核验通过（见 §六 AC4）。 |
| AC5 | **FAIL** | 热缓存起播 `9 ms`/`23 ms`、本地注入 250ms 首片冷缓存 D7 起播 `439 ms`、配额耗尽 422 提示恢复时间且实际播放 ≥90% 不改 `p`（`0.4 -> 0.4`）；但**暂停状态下直接拖动进度条至 95%（实际播放 0 ms）即误触发 `heard` 徽章并上报 `audio_end` 事件**（见 §三缺陷 1 与 §六 AC5）。此外真实火山方舟在线冷合成 `<3 s` 未在本轮实连验证（历史 `report.json` 2 片总耗时 `21615 ms`）。 |

获批附带边界核验：
- `apps/web/src/stores/learn.ts` 按 `courseId+nodeId` 隔离 `/audio` 与 `/diagrams` 404 缓存：通过（真实浏览器拦截 `n_seek` 为 404 后切至 `n_hot` 仍请求 `n_hot` 音频与图表并正常就绪，回切 `n_seek` 命中缓存未重复 404；单测与真栈计数均为 `{ seekAudio: 1, seekDiagram: 1, hotAudio: 1, hotDiagram: 1 }`）。
- `audioStatus=none` 显示按需生成及配额字数（实测 `语音未生成，开始生成（占用 327 字配额）`），422 `TTS_BUDGET_EXCEEDED` 按 §7.3 显示恢复时间（实测 `本月语音字符配额已耗尽，将于 2027-01-01T00:00:00.000Z 恢复。`）：通过。
- 新增 devDependency `@axe-core/playwright@4.14.1`（`MPL-2.0`，`engines.node >= 22.12.0`），`apps/web/dist/` 无泄漏，`package.json` `engines.node` 维持 `>=22.12.0 <23.0.0`：通过（见 §七）。

## 三、通过 / 失败原因

### 缺陷 1：AC5 失败 — 暂停拖动进度条（未实际播放）即误报 `audio_end` 听完信号
- **期望**：`feature_list.json` `WEB-12` AC5 要求“另核**实际播放至少 90%** 时的反馈”。仅拖动游标或跳转至 ≥90% 处（未实际播放）不应上报 `audio_end` 或显示“已记入听完信号（≥90%）”。
- **实际**：在 `c_qa_main/learn/n_seek`（初始 `audioMs=0`、暂停态、未调用 `play()`）将进度条直接拖至 `95%`（`58322 ms`）后，`[data-testid="listen-heard-badge"]` 立即出现（`seekOnlyHeardBadge: 1`），且向 `POST /api/v1/courses/c_qa_main/events` 发送了 `1` 条 `action: "audio_end"` 事件（`seekOnlyAudioEndEvents: 1`）。
- **定位**：[ListenView.vue](file:///H:/ExamGraph/apps/web/src/components/learn/ListenView.vue#L222) — `seekToMs(ms, autoPlay)` 在第 222 行无条件调用 `checkHeardProgress(safeMs)`，将进度游标位置等同于实际播放比例。
- **影响范围**：用户暂停快进、误点末句或用 `ArrowRight` 跳读时，会污染 `learning_events` 中的 `audio_end` 记录与后续推荐信号。
- **严重级别**：P2（AC5 功能语义缺陷，直接导致 AC5 判 `FAIL`）

### 缺陷 2（AC1/AC2 复现中发现，须一并修复）：`AbortError` 被误判为自动播放受阻，且恢复播放后错误横幅永久滞留
- **期望**：快速暂停/跳句中断尚未 resolve 的 `el.play()` Promise（抛出 `AbortError`）时不应报“浏览器阻止了自动播放”；即便曾出现播放错误，当 `<audio>` 触发 `playing` 正常播放后也应清除 `mediaError`。
- **实际**：AC2 快速点击切换暂停后，进入 AC1 连续播放 32.57s 期间，页面持续展示红色 `role="alert"` 横幅 `浏览器阻止了自动播放，请再次点击播放。`（见 `real-qa-v2.log` 中 `mediaErrorBannerDuringPlayback` 与截图 `.tmp/workflow/qa-r1/screenshots/web12-listen-ready.png`：`00:32 / 01:01`、`起播 10 ms` 且顶部仍显示该红框）。
- **定位**：
  - [ListenView.vue](file:///H:/ExamGraph/apps/web/src/components/learn/ListenView.vue#L155-L157) — `tryPlayElement()` 的 `.catch(() => ...)` 未区分 `AbortError` 与 `NotAllowedError`。
  - [ListenView.vue](file:///H:/ExamGraph/apps/web/src/components/learn/ListenView.vue#L286-L295) — `handleAudioPlaying()` 未执行 `mediaError.value = ''`。
- **影响范围**：用户暂停后点句重播并迅速操作其他句或暂停时，界面会持续误报红框告警，影响可信度与辅助技术播报（`role="alert"`）。
- **严重级别**：P2

### 非阻塞观察（P3）
1. **向终端用户泄漏内部规格编号**：[ListenView.vue](file:///H:/ExamGraph/apps/web/src/components/learn/ListenView.vue#L612) 标题渲染为 `对应讲义原文（§8.3）`，建议改为 `对应讲义原文`。
2. **字幕未自动滚动至当前句**：截图 `.tmp/workflow/qa-r1/screenshots/web12-listen-ready.png` 中播至 `00:31`（第 7 句）时，第 8 句已贴近滚动容器底边，`.subtitle-list` 未调用 `scrollIntoView` 自动跟随滚动（`examgraph.md §6.4` 描述“整段讲义作为字幕滚动展示”）。
3. **真实在线方舟冷合成 `<3 s` 边界未实测**：本轮 QA 未调用线上方舟密钥，冷缓存起播 `439 ms` 系基于真实 DB/API D7 首片流式链路 + 注入 `250 ms` 首片延时的真实方舟 MP3 字节测得；历史产物 `.tmp/workflow/media03/sample-1-routing/report.json` 记录 `2` 片总耗时 `elapsedMs: 21615`。建议在交付说明中明确区分“本地 D7 链路开销（~189 ms）”与“上游方舟首片合成耗时”，或实测在线首片 TTFB 并在必要时按 `§1.3`/`§11.2` 对齐口径。
4. **`listen-sync-lecture` 未展示 `selfCheck`**：当前与 `@examgraph/media` `buildNarrationScript` 一致（口播稿同样不含 `selfCheck`），不构成音频与讲义不一致。

## 四、复现步骤

```powershell
# 环境：Node v22.20.0 / pnpm 11.1.3 / Windows 11 / Docker 容器 examgraph-postgres (localhost:15432)
Set-Location H:\ExamGraph

# 1. 全量校验与构建（含 PG 集成测试、schema、前端构建、Playwright 现有套件）
$env:EXAMGRAPH_TEST_DATABASE_URL = "postgresql://examgraph:examgraph_dev@localhost:15432/examgraph"
$env:EXAMGRAPH_PG_TEST = "1"
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/web build
pnpm --filter @examgraph/web test:e2e

# 2. 真栈独立 QA 复现（临时 DB 从头 migrate + 真实 Fastify API + 真实 Ark 61.392s MP3 + Chromium）
# 脚本位置：H:\ExamGraph\.tmp\workflow\qa-r1\real-qa-e2e.ts
# 脚本自动创建/迁移/清理临时库 examgraph_qa_r1_* 与临时对象目录 .tmp/workflow/qa-r1/objects
pnpm exec tsx .tmp/workflow/qa-r1/real-qa-e2e.ts 2>&1 | Tee-Object -FilePath ".tmp/workflow/qa-r1/real-qa-v2.log"

# 3. 单独检查缺陷 1 与缺陷 2 输出
Select-String -Path ".tmp/workflow/qa-r1/real-qa-v2.log" -Pattern "ac5_adversarialSeekOnly|seekOnlyHeardBadge|seekOnlyAudioEndEvents|mediaErrorBannerDuringPlayback" -Context 0,3
```

**复现稳定性**：缺陷 1 每次必现（3/3 逻辑确定性触发）；缺陷 2 在 `real-qa-e2e.ts` 连续 run 1（截图）与 run 2（`real-qa-v2.log`）均稳定复现。

**最小复现数据**：
- 真实方舟音频与时间轴：`.tmp/workflow/media03/sample-1-routing/{combined.mp3,chunk-0.mp3,chunk-1.mp3,report.json}`
- 独立验收脚本：`.tmp/workflow/qa-r1/real-qa-e2e.ts`
- 截图：`.tmp/workflow/qa-r1/screenshots/web12-listen-ready.png`（1280×860，102,037 B）、`web12-listen-none.png`（1280×827，110,216 B）

## 五、解决方案

**修复方案 A（推荐）**
1. **修复缺陷 1（`heard` 仅基于实际播放而非跳进度）**
   - 改动文件：`apps/web/src/components/learn/ListenView.vue`（及补充 `ListenView.test.ts` 用例）
   - 改动内容：
     - 从 `seekToMs()` 第 222 行移除 `checkHeardProgress(safeMs)`；
     - 在 `syncFromElement()` 与 `handleAudioEnded()` 中，仅在 `el.played` 覆盖时长（合并 `TimeRanges`）达到 `totalDurationMs * 0.9`（或至少仅在 `!el.paused` 且真实播放增量推进后）时才触发 `heard`：
       ```ts
       function playedSeconds(ranges: TimeRanges): number {
         let total = 0;
         for (let i = 0; i < ranges.length; i += 1) {
           total += Math.max(0, ranges.end(i) - ranges.start(i));
         }
         return total;
       }
       // syncFromElement 中（非 seek 回调）使用 playedSeconds(el.played) * 1000 / totalDurationMs 计算 ratio
       ```
     - 若需兼容 jsdom 单测中无真实 `TimeRanges` 的 `audio.currentTime = 18; trigger('timeupdate')`，则须在 `handleAudioTimeUpdate` 仅当 `isPlaying` 或 `el.played.length > 0` 时检查，或在 `ListenView.test.ts` 中模拟 `playing` / `played`；**不要**在 `seekToMs()` 或暂停态 `handleAudioSeeked` 触发 `checkHeardProgress`。
   - 回归风险：低；需确认真实播放跨 90%（含中间曾手动拖动跳回或重听）能正确触发一次 `audio_end`，而暂停拖动 95% 不触发。
2. **修复缺陷 2（清除 `AbortError` 误报与滞留 `mediaError`）**
   - 改动文件：`apps/web/src/components/learn/ListenView.vue`
   - 改动内容：
     - `tryPlayElement()` 的 `.catch((err: unknown) => ...)` 中，若 `err instanceof DOMException && err.name === 'AbortError'` 直接忽略；仅对 `NotAllowedError` 显示“浏览器阻止了自动播放，请再次点击播放。”；
     - `handleAudioPlaying()` 开头增加 `mediaError.value = '';`；
     - 同时建议 `handleAudioPause()` 或 `seekToMs()` 在状态切回正常时保留真实解码错误但不保留旧 autoplay 提示。
   - 回归风险：极低。
3. **可选顺带清理（P3）**：将第 612 行 `对应讲义原文（§8.3）` 改为 `对应讲义原文`；在 `activeIdx` 变化且正在播放时对对应字幕按钮调用 `scrollIntoView({ block: 'nearest' })`。
- 预计工作量：1–2 小时。

**验收复跑清单**（修复后 round 2 需重新执行的 AC）：
- `WEB-12` AC1、AC2（核验 `mediaErrorBannerDuringPlayback` 为 `null`）、AC4（确认无异常 `role="alert"`）、AC5（确认暂停拖动 95% `seekOnlyHeardBadge=0` 与 `seekOnlyAudioEndEvents=0`，实际播放 ≥90% 触发 `1` 次且 `p` 不变）。
- 依赖方回归：若 `ListenView.vue` 仅内部修复且未改公开 props/emits，复跑 `pnpm verify` 与 `pnpm --filter @examgraph/web test:e2e` 即可。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r1/real-qa-v2.log','utf8').split('=== QA_REAL_STACK_SUMMARY ===')[1]); console.log(JSON.stringify(j.web12.ac1_alignment30s, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`，`REAL_QA_V2_EXIT=0`）

```json
{
  "recordedWallMs": 32572,
  "finalAudioMs": 32538,
  "mediaErrorBannerDuringPlayback": "浏览器阻止了自动播放，请再次点击播放。",
  "transitions": [
    {
      "idx": 0,
      "sentenceId": "intro",
      "segStartMs": 0,
      "audioMsAtFlip": 9,
      "diffMs": 9,
      "ariaLive": "这一节我们讲 路由表与最长前缀匹配。"
    },
    {
      "idx": 1,
      "sentenceId": "tldr",
      "segStartMs": 4040,
      "audioMsAtFlip": 4205,
      "diffMs": 165,
      "ariaLive": "先说结论：路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。"
    },
    {
      "idx": 2,
      "sentenceId": "outline-1-s1",
      "segStartMs": 11120,
      "audioMsAtFlip": 11137,
      "diffMs": 17,
      "ariaLive": "路由表查找。"
    },
    {
      "idx": 3,
      "sentenceId": "outline-1-s2",
      "segStartMs": 12600,
      "audioMsAtFlip": 12730,
      "diffMs": 130,
      "ariaLive": "当数据包抵达路由器时，路由器读取目的地址并查找路由表。"
    },
    {
      "idx": 4,
      "sentenceId": "outline-1-s3",
      "segStartMs": 18320,
      "audioMsAtFlip": 18496,
      "diffMs": 176,
      "ariaLive": "如果路由表里有多条匹配项，路由器必须选择掩码最长的一条路由表项，这就是最长前缀匹配。"
    },
    {
      "idx": 5,
      "sentenceId": "outline-1-s4",
      "segStartMs": 26880,
      "audioMsAtFlip": 26961,
      "diffMs": 81,
      "ariaLive": "路由表找不到匹配项时，路由器会使用默认路由表项"
    },
    {
      "idx": 6,
      "sentenceId": "outline-2-s1",
      "segStartMs": 31560,
      "audioMsAtFlip": 31659,
      "diffMs": 99,
      "ariaLive": "转发与丢弃。"
    }
  ],
  "maxSampleErrorMs": 143,
  "worstSample": {
    "audioMs": 18463,
    "domIdx": 3,
    "expectedIdx": 4,
    "errMs": 143
  }
}
```

**判定**：`PASS`（7 个切换点误差范围 `9–176 ms`，40ms 采样最大误差 `143 ms`，均 `< 300 ms`；滞留错误横幅已单列为 P2 缺陷 2）。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r1/real-qa-v2.log','utf8').split('=== QA_REAL_STACK_SUMMARY ===')[1]); console.log(JSON.stringify({ clicks: j.web12.ac2_clicks, pausedSlider: j.web12.ac2_pausedSlider }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`）

```json
{
  "clicks": [
    {
      "idx": 1,
      "sentenceId": "tldr",
      "expectedStartMs": 4040,
      "actualMs": 4050,
      "diffMs": 10,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "先说结论：路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。"
    },
    {
      "idx": 3,
      "sentenceId": "outline-1-s2",
      "expectedStartMs": 12600,
      "actualMs": 12646,
      "diffMs": 46,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "当数据包抵达路由器时，路由器读取目的地址并查找路由表。"
    },
    {
      "idx": 5,
      "sentenceId": "outline-1-s4",
      "expectedStartMs": 26880,
      "actualMs": 26925,
      "diffMs": 45,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "路由表找不到匹配项时，路由器会使用默认路由表项"
    },
    {
      "idx": 7,
      "sentenceId": "outline-2-s2",
      "expectedStartMs": 33240,
      "actualMs": 33267,
      "diffMs": 27,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "选中路由表项后，路由器把数据包发往下一跳接口，同时把生存时间减一。"
    },
    {
      "idx": 10,
      "sentenceId": "outline-3-s2",
      "expectedStartMs": 46728,
      "actualMs": 46754,
      "diffMs": 26,
      "replayedFromPaused": true,
      "active": "true",
      "ariaLive": "很多同学误以为先匹配先命中，其实路由表匹配看掩码长度，不看书写顺序；"
    }
  ],
  "pausedSlider": {
    "activeId": "outline-1-s3",
    "ariaLive": "如果路由表里有多条匹配项，路由器必须选择掩码最长的一条路由表项，这就是最长前缀匹配。",
    "timeReadout": "00:19 / 01:01"
  }
}
```

**判定**：`PASS`（5 个不同句误差 `10–46 ms`，均 `< 200 ms`，暂停点句重播与暂停拖动高亮/播报均即时生效）。

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r1/real-qa-v2.log','utf8').split('=== QA_REAL_STACK_SUMMARY ===')[1]); console.log(JSON.stringify({ rate15: j.web12.ac3_rate15, rate125: j.web12.ac3_rate125, requestsAfterReady: j.web12.ac3_networkRequestsAfterReady }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`）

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

**判定**：`PASS`（切换 `1.5×`/`1.25×`/`1.0×` 期间无任何新网络请求，且 `preservesPitch=true`）。

### AC4

**执行命令**

```powershell
cd H:\ExamGraph
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r1/real-qa-v2.log','utf8').split('=== QA_REAL_STACK_SUMMARY ===')[1]); console.log(JSON.stringify({ axeReadySevere: j.web12.ac4_axeReadySevere, axeReadyAll: j.web12.ac4_axeReadyAll, axeNoneSevere: j.web12.ac4_axeNoneSevere, axeNoneAll: j.web12.ac4_axeNoneAll, contrastAudit: j.web12.ac4_contrastAudit, keyboardSteps: j.web12.ac4_keyboardSteps, syncLectureLen: j.web12.ac4_syncLectureLen }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`）

```json
{
  "axeReadySevere": [],
  "axeReadyAll": [],
  "axeNoneSevere": [],
  "axeNoneAll": [],
  "contrastAudit": [
    { "label": "play-btn", "fg": "rgb(255, 255, 255)", "bg": "rgb(29, 78, 216)", "fontSize": "13px", "contrast": 6.7 },
    { "label": "time-readout", "fg": "rgb(15, 23, 42)", "bg": "rgb(248, 250, 252)", "fontSize": "13px", "contrast": 17.06 },
    { "label": "rate-active", "fg": "rgb(255, 255, 255)", "bg": "rgb(29, 78, 216)", "fontSize": "12px", "contrast": 6.7 },
    { "label": "rate-inactive", "fg": "rgb(30, 41, 59)", "bg": "rgb(255, 255, 255)", "fontSize": "12px", "contrast": 14.63 },
    { "label": "voice-chip", "fg": "rgb(51, 65, 85)", "bg": "rgb(226, 232, 240)", "fontSize": "12px", "contrast": 8.4 },
    { "label": "keyboard-hint", "fg": "rgb(71, 85, 105)", "bg": "rgb(248, 250, 252)", "fontSize": "12px", "contrast": 7.24 },
    { "label": "subtitle-active", "fg": "rgb(30, 58, 138)", "bg": "rgb(219, 234, 254)", "fontSize": "14px", "contrast": 8.49 },
    { "label": "subtitle-active-time", "fg": "rgb(30, 58, 138)", "bg": "rgb(219, 234, 254)", "fontSize": "12px", "contrast": 8.49 },
    { "label": "subtitle-inactive", "fg": "rgb(30, 41, 59)", "bg": "rgb(255, 255, 255)", "fontSize": "14px", "contrast": 14.63 },
    { "label": "subtitle-inactive-time", "fg": "rgb(51, 65, 85)", "bg": "rgb(255, 255, 255)", "fontSize": "12px", "contrast": 10.35 },
    { "label": "sync-lecture", "fg": "rgb(15, 23, 42)", "bg": "rgb(255, 255, 255)", "fontSize": "15px", "contrast": 17.85 }
  ],
  "keyboardSteps": [
    { "step": "initial", "paused": true, "currentTimeMs": 0, "playbackRate": 1, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" },
    { "step": "after Space (play)", "paused": false, "currentTimeMs": 164, "playbackRate": 1, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" },
    { "step": "after ArrowRight (+5s)", "paused": false, "currentTimeMs": 5110, "playbackRate": 1, "activeId": "tldr", "ariaLive": "先说结论：路由器根据路由表执行最长前缀匹配，把数据包转发到下一跳。" },
    { "step": "after ArrowLeft (-5s)", "paused": false, "currentTimeMs": 121, "playbackRate": 1, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" },
    { "step": "after 3 (1.5x)", "paused": false, "currentTimeMs": 244, "playbackRate": 1.5, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" },
    { "step": "after 2 (1.25x)", "paused": false, "currentTimeMs": 363, "playbackRate": 1.25, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" },
    { "step": "after 1 (1.0x)", "paused": false, "currentTimeMs": 498, "playbackRate": 1, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" },
    { "step": "after Space (pause)", "paused": true, "currentTimeMs": 500, "playbackRate": 1, "activeId": "intro", "ariaLive": "这一节我们讲 路由表与最长前缀匹配。" }
  ],
  "syncLectureLen": 341
}
```

**判定**：`PASS`（axe 在就绪与未生成两态均 `0` 条违规；11 组实测对比度均远超 4.5:1；纯键盘播放、跳句、变速与 `aria-live` 播报、讲义原文展示全部符合要求；另见 `.tmp/workflow/qa-r1/screenshots/web12-listen-none.png` 核验讲义原文内容）。

### AC5

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/workflow/qa-r1/real-qa-e2e.ts 2>&1 | Tee-Object -FilePath ".tmp/workflow/qa-r1/real-qa-v2.log"
# 查看 AC5 实测行与冷缓存 D7 过渡日志
Select-String -Path ".tmp/workflow/qa-r1/real-qa-v2.log" -Pattern "COLD_STARTUP_IMMEDIATE|COLD_DB_AFTER_PLAY|COLD_FINAL|ac5_|boundary_perNode404" -Context 0,3
```

**真实输出**（逐字摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`）

```text
COLD_STARTUP_IMMEDIATE: {"timedOut":false,"elapsedToPlayingMs":439,"startupAttr":"438","audioStatus":"pending"}
COLD_DB_AFTER_PLAY: [{"node_id":"n_cold","status":"pending","error_code":null,"chunks":1}]
COLD_FINAL: {"coldFinalStatus":{"audioStatus":"ready"},"coldDbFinal":[{"node_id":"n_cold","status":"ready","error_code":null,"chunks":0}]}
```

```json
{
  "ac5_hotLatencyMs": {
    "playingMs": 9,
    "firstFrameMs": 23
  },
  "ac5_coldStartup": {
    "timedOut": false,
    "elapsedToPlayingMs": 439,
    "startupAttr": "438",
    "audioStatus": "pending"
  },
  "ac5_coldPlaceholderText": "语音未生成，\n开始生成\n（占用 327 字配额）",
  "ac5_quotaErrorText": "本月语音字符配额已耗尽，将于 2027-01-01T00:00:00.000Z 恢复。",
  "ac5_heardPlay": {
    "pBefore": 0.4,
    "pAfter": 0.4,
    "heardEventCount": 1
  },
  "ac5_adversarialSeekOnly": {
    "seekOnlyHeardBadge": 1,
    "seekOnlyAudioEndEvents": 1
  },
  "boundary_perNode404": {
    "calls404": {
      "seekAudio": 1,
      "seekDiagram": 1,
      "hotAudio": 1,
      "hotDiagram": 1
    },
    "atHotStatus": "n_hot",
    "backAtSeek": "n_seek"
  }
}
```

**判定**：`FAIL`（暂停态直接拖动至 95% 未实际播放即触发 `seekOnlyHeardBadge=1` 与 `seekOnlyAudioEndEvents=1`，违背“实际播放至少 90%”；其余子项如热缓存 9/23ms、本地冷缓存 D7 439ms、配额字数与 422 恢复时间、实际播放 ≥90% 不改 `p` 与节点级 404 缓存隔离均符合预期）。

## 七、批次附加检查（`WEB-12` 与 `WEB-16` 共同基线归档）

| 检查项 | 结果 | 证据（命令 / 真实输出 / 退出码） |
|--------|------|--------------------------------|
| `pnpm verify`（`EXAMGRAPH_PG_TEST=1`） | PASS（注：`packages/db` 有 6 条跳过，系未设 `DATABASE_URL`） | 退出码 `0`（日志 `.tmp/workflow/qa-r1/verify.log`）：`eslint .` 通过；`tsc --noEmit` 与 9 包 `typecheck` 通过；各包测试汇总见下；`check-boundaries` 88 个文件 `0` 处违规；`check-strict` 正反例全部 `PASS`。 |
| `pnpm schema:check` | PASS | 退出码 `0`（日志 `.tmp/workflow/qa-r1/schema-check.log`）：`全部 32 个 schema 一致`。 |
| `pnpm --filter @examgraph/web build` | PASS | 退出码 `0`（日志 `.tmp/workflow/qa-r1/web-build.log`）：`✓ built in 826ms`；`Select-String` 扫描 `apps/web/dist` 命中 `axe-core`/`@axe-core` `0` 处。 |
| `pnpm --filter @examgraph/web test:e2e` | PASS | 退出码 `0`（日志 `.tmp/workflow/qa-r1/web-e2e.log`）：`37 passed (43.3s)`（含 `web12.spec.ts` 3 条、`web16.spec.ts` 1 条）。 |
| 公开契约 & 依赖 & 引擎下限 | PASS | `git diff -- packages/ apps/api/` 为空（未改 schema 字段、API 路径或包导出）；`apps/web/package.json` 仅增 devDep `@axe-core/playwright@4.14.1`（`MPL-2.0`，`engines.node >= 22.12.0`，传递依赖 `axe-core@4.14.1` `MPL-2.0` `>=4`）；根 `package.json` `engines` 仍为 `{ node: '>=22.12.0 <23.0.0', pnpm: '>=11.0.0' }`；`docs/upstream-reuse.md` 已登记。 |
| 密钥扫描 | PASS | `node .tmp/workflow/qa-r1/check-meta.mjs`：`Secret scan completed: files=26, hits=0`。 |
| ADR-3 包边界 | PASS | `check-boundaries.ts`：`[packages/schema] 13 / 0`，`[packages/engine] 32 / 0`，`[packages/docparse] 43 / 0`，合计 `88 个文件，0 处违规`。 |
| 基线未篡改 | PASS | 验收前后 `HEAD=8a8692a737775294ba7c58f8c8bc271831d32576`、`BASELINE_FILE_COUNT=26`、`BASELINE_FINGERPRINT=f51b25110304b7a26434ade22610c744e129803912efb7cc62f30fc3d5c2ea90` 完全一致；临时数据库 `examgraph_qa_r1_*`（0 rows）、临时对象目录（`False`）与端口 `4393/4394` 已全部清理。 |

`pnpm verify` 各包原文汇总（摘自 `.tmp/workflow/qa-r1/verify.log`）：

```text
packages/schema test:  Test Files  2 passed (2) | Tests  85 passed (85)
packages/media test:  Test Files  6 passed (6) | Tests  55 passed (55)
packages/db test:  Test Files  1 passed | 1 skipped (2) | Tests  38 passed | 6 skipped (44)
packages/docparse test:  Test Files  17 passed (17) | Tests  192 passed (192)
packages/engine test:  Test Files  14 passed (14) | Tests  207 passed (207)
packages/agent test:  Test Files  16 passed (16) | Tests  134 passed (134)
apps/web test:  Test Files  31 passed (31) | Tests  190 passed (190)
packages/eval test:  Test Files  6 passed (6) | Tests  32 passed (32)
apps/api test:  Test Files  24 passed (24) | Tests  128 passed (128)
(root) Test Files  14 passed (14) | Tests  115 passed (115)
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
VERIFY_EXIT=0
```

## 八、规格疑问（可选）

- 疑问：`examgraph.md §1.3` 要求冷缓存“TTS 首段起播未命中 < 3 s”，而历史真实火山方舟样本（`.tmp/workflow/media03/sample-1-routing/report.json`）两片总合成耗时 `elapsedMs: 21615`。当前 `WEB-12` 前端在首片就绪后起播开销约 `189 ms`，但受上游模型 TTFB 制约，是否能满足 `< 3 s` 取决于 `MEDIA-03` 在线首片延迟或 `§11.2` L1 预生成降级。
- 建议：明确 `<3 s` 指标度量口径是否含上游方舟合成时间，并在交付文档标注实测环境（本地注入首片 vs 线上方舟）。
- 需裁决方：项目负责人（参考 `docs/handoff.md` 与 `examgraph.md §1.3`/`§11.2`）。

## 九、结论摘要

`WEB-12` 本轮判定 **`FAIL`**（AC1–AC4 通过，**AC5 失败**）。真栈实测发现两项 P2 缺陷：① `ListenView.vue:222` 的 `seekToMs()` 无条件调用 `checkHeardProgress()`，导致暂停态直接拖动进度条至 95%（0 ms 实际播放）即误报 `audio_end` 与听完徽章；② `ListenView.vue:156,286` 将 `AbortError` 误判为自动播放受阻且 `handleAudioPlaying()` 未清 `mediaError`，导致错误红框在 32s 正常播放期间持续滞留。请按 §五修复后开 `WEB-12` round 2 复验；修复前本批不可提交。
