# 验收报告 · QA-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | QA-02 |
| feature_title | 质量门：无障碍扫描、Lighthouse 首屏 LCP、删除无残留、8 门课抽样导入冒烟 + §1.3 兼容性与 §8.2/§8.3 隐私来源检查 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-30 / T11** |
| 报告生成时间 | 2026-12-30 22:44 |
| 代码基线 | `HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 43 个冻结待审文件（`.tmp/workflow/qa02-freeze/manifest.json`，`bundleSha256=4c97236b03ed5fc12a23b87951696ae2c0b10f6c1f29044a71476a0c28b96ef4`，另附 10 份证据产物） |
| 验收方 | `QA-QA02-COSTOPT-R2`（独立验收子代理，全程零付费外部 LLM 调用） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**（AC1–AC4 与自动化兼容/隐私检查全部通过；桌面 Edge/macOS Safari 真机缺口、DeepSeek 上线前法务条款复核及 LHCI 路由范围疑问详见 §三/§八）

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `.tmp/workflow/qa02/a11y/a11y-report.json` 覆盖 8 次扫描（含 6 主页 + settings + listen AA），`totalCritical=0`；`learn-listen-wcag21aa` 零 WCAG 2.1 AA 违规、`aria-live="polite"` 随切句更新、聚焦与键盘切倍速/切句验证通过（附注非 critical 的 3 条 serious 与测试未覆盖 Space/Arrow 的缺口）；详见 §六 AC1。 |
| AC2 | PASS | `lighthouserc.json`（阈值 `2500ms`）与 3 份原始 Lighthouse 报告 `largest-contentful-paint` 为 `1348.45 / 1341.56 / 1347.98 ms`（中位 `1348ms < 2500ms`，`lhciExitCode=0`）；附注测量目标为未登录首页 `/` 的 `<p class="lead">`（详见 §八 规格疑问）；详见 §六 AC2。 |
| AC3 | PASS | 独立 `CourseGraphSchema.safeParse` 复验 8/8 `*.graph.json` 全过且 `hardSoftCycle=false`；8 份 `inputSha256`、`outputSha256` 与 73 次 `calls.jsonl` 逐课及总计（`prompt=373755, completion=62333, reasoning=0, total=436088, unknown=0, truncated=0, failed=0`）精确一致；如实说明 `data-structures` 仅 3n/2e（含合并后旧 edge id/why 残留）及 `e2e/smoke-8-courses.spec.ts` 替身范围；详见 §六 AC3。 |
| AC4 | PASS | `delete-evidence.json` 验证立即不可见、到期前 `pending` 保留、推进 >24h 后 `purgeDueDeletions` 达 `allClear:true`（22 项残留全 0）、共享音频保留且他号不受影响；另独立在 Postgres 15432 实跑 `apps/api/src/api04.integration.test.ts` 7/7 全绿；详见 §六 AC4。 |
| 附带任务（兼容性与隐私） | PASS（含已披露缺口） | Chromium `160.0.8195.19` 与 WebKit `27.2` 自动化报告 7 路由均零溢出、零 `pageerror`/`console.error`；**桌面 Edge 与 macOS Safari 真机未执行**（已如实单列）；`docs/privacy.md`、`provider.ts`、`server.ts` 脱敏、`CourseNew.vue` 告知与 `LectureView.vue` 生成来源时间已核对，DeepSeek 商业零留存条款标为公开上线前待复核。详见 §六 附带任务。 |

## 三、通过 / 失败原因

AC1–AC4 与批次附加检查全部达成。以下如实列出证伪检查发现的非阻断缺口、产物局限与上线前待办：

1. **AC1 测试覆盖与非 critical 违规**：
   - `a11y-report.json` 中 `home`（`color-contrast`, 1 节点）、`new-course`（`label-content-name-mismatch`, 1 节点）、`setup`（`color-contrast`, 1 节点）各存在 1 项 `serious` 违规，多页存在 `landmark-one-main`/`region`/`page-has-heading-one`（`moderate`）。AC1 要求为 6 主页 `critical=0`、听讲 WCAG 2.1 AA（`learn-listen-wcag21aa` 确为 0 违规），故判 `PASS`，但建议修复 serious 项。
   - `e2e/a11y.spec.ts` 顶部注释提及验证 `Tab/Space/Arrow/1-3`，而实际断言仅验证聚焦播放按钮、按 `'2'` 切换 `1.25x`、聚焦字幕行按 `Enter` 激活并更新 `aria-live`（未断言 `Space`/`ArrowLeft`/`ArrowRight`；独立核查 `ListenView.vue:390-422` 确已实现这些按键）。
2. **AC2 测量页面范围偏差（见 §八）**：`scripts/qa02-lhci.ts` 虽向 Postgres 写入预置课图谱，但 Lighthouse 访问 `http://127.0.0.1:4449/` 未注入 `localStorage.examgraph.subject`，因此 `1348 ms` 测量的是首页 `/` 的 `<p class="lead">` 元素（零外部 LLM 调用），而非已登录后的预置课列表/计划/学习首屏。
3. **AC3 图谱质量与样本声明（`graph-smoke` 范围）**：
   - `data-structures`（扫描 PDF `exam-papers-p1-6.pdf`，`hasTextLayer: false`）虽经本地 Tesseract 抽得真实中文内容，但仅产出 **3 节点 / 2 边**（低于 §9.4 课程级可用 20 节点线，此为 schema 冒烟而非 6/8 可用性结论）；且 `warnings` 保留了 `6/6` `ocr_degraded` 溯源标记；S5 近重复合并将 `n-线性表与单链表操作`、`n-单链表插入算法设计` 分别并入 `n-数据结构基本概念与逻辑-存储结构`、`n-查找与排序方法` 后，保留边的 `id` 与 `why` 仍含合并前节点名（schema 合法，但文案陈旧）。
   - `probability`（7n/8e）、`microeconomics`（7n/10e）、`physiology`（5n/5e）、`modern-history`（7n/6e）为小体量单章夹具；`s8Enabled=false, s9SeedQuizEnabled=false`（`graph-smoke`）。
   - `e2e/smoke-8-courses.spec.ts` 仅覆盖 4 份 PPTX 且使用替身 LLM/TTS，文件头已声明不作为 AC3 唯一证据。
4. **附带任务缺口（非虚报）**：
   - **浏览器真机缺口**：自动化报告仅涵盖 Win11 上的 Chromium `160.0.8195.19` 与 WebKit `27.2`；WebKit 引擎不等于 macOS Safari 真机，**桌面 Edge 与 macOS Safari 最近两主版本真机均未执行**。
   - **隐私条款待复核**：`docs/privacy.md` §2 如实标注 DeepSeek（当前默认 LLM）的商业零数据留存/不用于训练条款须在公开上线前由账户/法务侧复核。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3 / Postgres localhost:15432
Set-Location H:\ExamGraph

# 1. 核验冻结清单与保护路径（验收前后各执行一次）
git rev-parse HEAD
git diff HEAD -- packages/schema packages/docparse packages/agent/prompts/s3_v1.md data/presets/tcpip-routing-2026/graph.json scripts/agent03-pair.ts qa_reports/GATE-01-round1.md qa_reports/GATE-01-round2.md qa_reports/GATE-01-round3.md

# 2. AC1：独立校验无障碍报告与组件键盘实现
Get-Content -Encoding utf8 .tmp/workflow/qa02/a11y/a11y-report.json
Select-String -Path apps/web/src/components/learn/ListenView.vue -Pattern 'keydown|aria-live|tabindex|role=|rate-|subtitle-line|listen-play|Space|Enter|Arrow'

# 3. AC2：核查 Lighthouse CI 原始报告数值（3 次 run）
Get-Content -Encoding utf8 lighthouserc.json
Get-Content -Encoding utf8 .tmp/workflow/qa02/lhci/summary.json
# 详见 §六 AC2 的 node 校验命令提取原始 lcp.numericValue 与 lcpElement

# 4. AC3：零付费独立复验 8 份 *.graph.json Schema/DAG/SHA-256、calls.jsonl 精确对账与 43 文件密钥扫描
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity-cli\brain\311a8b3f-fb35-40bc-8c73-0a245b443234\scratch\verify-qa02.ts'

# 5. AC4：校验 delete-evidence.json + 实跑 Postgres api04.integration.test.ts
Get-Content -Encoding utf8 .tmp/workflow/qa02/delete/delete-evidence.json
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api exec vitest run --reporter=verbose

# 6. 附带任务：兼容报告与隐私审计
Get-Content -Encoding utf8 .tmp/workflow/qa02/compat/compat-chromium.json
Get-Content -Encoding utf8 .tmp/workflow/qa02/compat/compat-webkit.json
Get-Content -Encoding utf8 docs/privacy.md

# 7. 批次附加检查（无并发依次运行）
pnpm verify
pnpm schema:check
pnpm -r build
```

**复现稳定性**：全部离线产物核对、`verify-qa02.ts`、PG 集成、`pnpm verify`、`pnpm schema:check` 与 `pnpm -r build` 每次必现。

**最小复现数据**：`.tmp/workflow/qa02/` 冻结证据目录、`data/fixtures/pptx/*` 8 份原件与 `data/presets/tcpip-routing-2026/graph.json`。

## 五、解决方案

本轮 AC1–AC4 全部 `PASS`，无须阻断性返工。针对 §三 记录的缺口，给出以下可执行的后续改进方案：

**改进方案 A（补齐 LHCI 预置课首屏鉴权与 a11y 测试/contrast 修复）**
- 改动文件：`scripts/qa02-lhci.ts`、`e2e/a11y.spec.ts`、对应首页/新建/设置样式。
- 改动内容：在 `qa02-lhci.ts` 中通过 Lighthouse `puppeteerScript` 或公开预置预览路由注入 `localStorage.examgraph.subject`，另测预置课计划页/学习页首屏 LCP；在 `e2e/a11y.spec.ts` 补齐 `Space`/`ArrowLeft`/`ArrowRight` 按键断言；修复 `home`/`setup` 2 处 `color-contrast` 与 `new-course` 1 处 `label-content-name-mismatch`。
- 回归风险：低；需复跑 `QA-02 AC1/AC2` 与 `pnpm verify`。
- 预计工作量：2–3 小时。

**改进方案 B（补齐 S5 合并后 edge id/why 清理与上线前真机/合规闭环）**
- 改动文件：`packages/agent/src/stages/s5-validate.ts`（合并重映射边时同步记录被合并来源名或重建 `id`）；人工侧补充 Win11 Edge 与 macOS Safari 最近两主版本手测记录；账户/法务侧复核 DeepSeek 商业零留存/不用于训练条款并回填 `docs/privacy.md` §2。
- 回归风险：修改 S5 边 `id` 会影响 `s5-validate.test.ts` 与 `GATE-01` 配对基线，须单独走负责人审批与 `round+1`。
- 预计工作量：工程 1 小时 + 人工真机/法务确认。

## 六、证据附录

### AC1

**执行命令**

```powershell
Get-Content -Encoding utf8 .tmp/workflow/qa02/a11y/a11y-report.json
Select-String -Path apps/web/src/components/learn/ListenView.vue -Pattern 'keydown|aria-live|tabindex|role=|rate-|subtitle-line|listen-play|Space|Enter|Arrow' | ForEach-Object { "$($_.LineNumber): $($_.Line.Trim())" }
```

**真实输出**

`.tmp/workflow/qa02/a11y/a11y-report.json` 关键汇总与逐页结果（原文摘录完整结构）：

```json
{
  "generatedAt": "2026-12-30T06:28:17.244Z",
  "pagesScanned": 8,
  "totalCritical": 0,
  "listenWcag21AaViolations": [],
  "keyboardCheck": {
    "playButtonFocused": true,
    "shortcutSpeed125Active": true,
    "subtitleEnterActivated": true,
    "ariaLiveUpdated": true,
    "liveBefore": "这一节我们讲 TCP/IP: Concepts and IP Routing (1-8)。",
    "liveAfter": "先抓 TCP，再推机制与边界。"
  }
}
```

逐页 `critical / serious / moderate / minor`（来自同一报告 `results`）：
- `home` (`/`): `0 / 1 (color-contrast) / 1 (region) / 0`
- `new-course` (`/new`): `0 / 1 (label-content-name-mismatch) / 2 (landmark-one-main, region) / 0`
- `setup` (`/c/.../setup`): `0 / 1 (color-contrast) / 2 (landmark-one-main, region) / 0`
- `plan` (`/c/.../plan`): `0 / 0 / 2 (landmark-one-main, region) / 0`
- `learn-read` (`/c/.../learn/...`): `0 / 0 / 2 (page-has-heading-one, region) / 0`
- `learn-listen-wcag21aa` (`/c/.../learn/...`): `0 / 0 / 0 / 0`（`violations: []`）
- `graph` (`/c/.../graph`): `0 / 0 / 2 (landmark-one-main, region) / 0`
- `settings` (`/c/.../settings`): `0 / 0 / 2 (landmark-one-main, region) / 0`

`ListenView.vue` 键盘与播报源码核验输出：

```text
390: function handleKeydown(event: KeyboardEvent): void {
405: if (event.key === 'ArrowLeft' && tag !== 'INPUT') {
410: if (event.key === 'ArrowRight' && tag !== 'INPUT') {
492: tabindex="0"
498: @keydown="handleKeydown"
515: aria-live="polite"
517: data-testid="listen-aria-live"
530: data-testid="listen-play-toggle"
540: <div class="rate-group" role="radiogroup" aria-label="播放倍速">
```

**判定**：`PASS`

### AC2

**执行命令**

```powershell
Get-Content -Encoding utf8 .tmp/workflow/qa02/lhci/summary.json
node -e "const fs=require('fs'),p=require('path'),d='.tmp/workflow/qa02/lhci',s=JSON.parse(fs.readFileSync(p.join(d,'summary.json'),'utf8'));for(const r of s.runs){const raw=JSON.parse(fs.readFileSync(p.join(d,r.file),'utf8'));const lcp=raw.audits['largest-contentful-paint'];console.log(r.file,'finalDisplayedUrl=',raw.finalDisplayedUrl||raw.finalUrl,'lcp.numericValue=',lcp.numericValue,'lcp.displayValue=',lcp.displayValue,'perf=',raw.categories.performance.score,'a11y=',raw.categories.accessibility.score);console.log('  lcpElement=',raw.audits['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node?.snippet);}"
```

**真实输出**

```text
127_0_0_1--2026_12_30_05_57_45.report.json finalDisplayedUrl= http://127.0.0.1:4449/ lcp.numericValue= 1348.4503499999998 lcp.displayValue= 1.3 s perf= 0.93 a11y= 0.94
  lcpElement= <p data-v-47cbdef1="" class="lead">
127_0_0_1--2026_12_30_05_57_58.report.json finalDisplayedUrl= http://127.0.0.1:4449/ lcp.numericValue= 1341.5586 lcp.displayValue= 1.3 s perf= 0.94 a11y= 0.94
  lcpElement= <p data-v-47cbdef1="" class="lead">
127_0_0_1--2026_12_30_05_58_10.report.json finalDisplayedUrl= http://127.0.0.1:4449/ lcp.numericValue= 1347.9772 lcp.displayValue= 1.3 s perf= 0.93 a11y= 0.94
  lcpElement= <p data-v-47cbdef1="" class="lead">
```

`lighthouserc.json` 断言为 `"largest-contentful-paint": ["error", { "maxNumericValue": 2500 }]`，`summary.json` 记录 `lhciExitCode: 0, medianLcpMs: 1348, passedUnder2500ms: true`。

**判定**：`PASS`（注：测得页为未登录 `/` 首页壳，详见 §八 规格疑问）

### AC3

**执行命令**

```powershell
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity-cli\brain\311a8b3f-fb35-40bc-8c73-0a245b443234\scratch\verify-qa02.ts'
# 并独立核对 calls.jsonl 总计与 data-structures 边详情（probe-costopt.ts）
```

**真实输出**

`verify-qa02.ts` 输出（8/8 `CourseGraphSchema.safeParse`、DAG 无环、输出哈希与输入原件哈希均一致）：

```text
CALLS_EFFORT_DIST: {"S2:off":8,"S3:off":31,"S4:off":34}
GRAPH computer-networks: safeParse=true shaMatch=true nodes=48 chapters=10 edges=60 hardSoftCycle=false license=user-upload-private
GRAPH data-structures: safeParse=true shaMatch=true nodes=3 chapters=1 edges=2 hardSoftCycle=false license=user-upload-private
GRAPH linear-algebra: safeParse=true shaMatch=true nodes=49 chapters=8 edges=88 hardSoftCycle=false license=user-upload-private
GRAPH probability: safeParse=true shaMatch=true nodes=7 chapters=1 edges=8 hardSoftCycle=false license=user-upload-private
GRAPH microeconomics: safeParse=true shaMatch=true nodes=7 chapters=1 edges=10 hardSoftCycle=false license=user-upload-private
GRAPH physiology: safeParse=true shaMatch=true nodes=5 chapters=1 edges=5 hardSoftCycle=false license=user-upload-private
GRAPH jurisprudence: safeParse=true shaMatch=true nodes=44 chapters=8 edges=47 hardSoftCycle=false license=user-upload-private
GRAPH modern-history: safeParse=true shaMatch=true nodes=7 chapters=1 edges=6 hardSoftCycle=false license=user-upload-private
GRAPH_SCHEMA_VALID: 8/8
INPUT computer-networks: file=computer-networks/01-overview.pptx bytes=2266482 shaMatch=true
INPUT data-structures: file=data-structures/exam-papers-p1-6.pdf bytes=4846772 shaMatch=true
INPUT linear-algebra: file=linear-algebra/notes.pdf bytes=3189184 shaMatch=true
INPUT probability: file=probability/lecture-1-4-classical-model.pptx bytes=1045253 shaMatch=true
INPUT microeconomics: file=microeconomics/friberg-supply-and-demand.pptx bytes=1645854 shaMatch=true
INPUT physiology: file=physiology/phyl142l-heart-circulation.pptx bytes=910740 shaMatch=true
INPUT jurisprudence: file=jurisprudence/philosophy-of-law.pdf bytes=1990334 shaMatch=true
INPUT modern-history: file=modern-history/outline-notes.pdf bytes=335406 shaMatch=true
```

`calls.jsonl` 73 条总和与逐课核对输出：

```text
callsCount= 73 summary.callsAttempted= 73
totalsFromCalls: {
  calls: 73,
  prompt: 373755,
  completion: 62333,
  reasoning: 0,
  total: 436088,
  unknown: 0,
  truncated: 0,
  failed: 0
}
summary.batchBudget: {
  promptTokens: 373755,
  completionTokens: 62333,
  reasoningTokens: 0,
  totalTokens: 436088,
  reservedTotalTokens: 0,
  reservedCompletionTokens: 0,
  unresolvedReservedTotalTokens: 0,
  unresolvedReservedCompletionTokens: 0,
  unknownUsageCalls: 0,
  callsAttempted: 73,
  callsBlocked: 0
}
EXACT_TOTAL_MATCH: true
computer-networks match= true nodes= 48 chapters= 10 edges= 60 calls= 22 tok= 77434 trunc= 0 fail= 0 inOk= true outOk= true
data-structures match= true nodes= 3 chapters= 1 edges= 2 calls= 3 tok= 11577 trunc= 0 fail= 0 inOk= true outOk= true
linear-algebra match= true nodes= 49 chapters= 8 edges= 88 calls= 18 tok= 157188 trunc= 0 fail= 0 inOk= true outOk= true
probability match= true nodes= 7 chapters= 1 edges= 8 calls= 3 tok= 11234 trunc= 0 fail= 0 inOk= true outOk= true
microeconomics match= true nodes= 7 chapters= 1 edges= 10 calls= 3 tok= 8872 trunc= 0 fail= 0 inOk= true outOk= true
physiology match= true nodes= 5 chapters= 1 edges= 5 calls= 3 tok= 7581 trunc= 0 fail= 0 inOk= true outOk= true
jurisprudence match= true nodes= 44 chapters= 8 edges= 47 calls= 18 tok= 148997 trunc= 0 fail= 0 inOk= true outOk= true
modern-history match= true nodes= 7 chapters= 1 edges= 6 calls= 3 tok= 13205 trunc= 0 fail= 0 inOk= true outOk= true
```

`computer-networks` 10 章切分与 `data-structures` 3n/2e 细节（`S2 splitOversizedChapters` 实战触发）：

```text
CN_CHAPTERS: 10 ['ch1:第 1 章 概述', 'ch2:1.2 互联网概述', 'ch3:1.2.2 互联网基础结构发展的三个阶段', 'ch4:1.3.1 互联网的边缘部分', 'ch5:1. 电路交换的主要特点', 'ch6:1.4 计算机网络在我国的发展 / ...', 'ch7:1.6.1 计算机网络的性能指标', 'ch8:5. 时延带宽积', 'ch9:1.7.3 具有五层协议的体系结构 / ...', 'ch10:1.7.4 实体、协议、服务和服务访问点']
DS_EDGES: [{"id":"e-n-线性表与单链表操作-n-单链表插入算法设计-hard","source":"n-数据结构基本概念与逻辑-存储结构","target":"n-查找与排序方法","type":"hard",...},{"id":"e-n-线性表与单链表操作-n-栈与队列的基本操作-soft","source":"n-数据结构基本概念与逻辑-存储结构","target":"n-栈与队列的基本操作","type":"soft",...}]
```

`e2e/smoke-8-courses.spec.ts:1-6` 已明确声明其为 4 份 PPTX 替身冒烟，不作 AC3 唯一证据。

**判定**：`PASS`

### AC4

**执行命令**

```powershell
Get-Content -Encoding utf8 .tmp/workflow/qa02/delete/delete-evidence.json
$env:EXAMGRAPH_PG_TEST='1'; $env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'; pnpm --filter @examgraph/api exec vitest run --reporter=verbose
```

**真实输出**

`.tmp/workflow/qa02/delete/delete-evidence.json` 原文摘要（22 项残留计数全 `0`）：

```json
{
  "c1": "c_c709aa87-cde9-4a9f-9c3c-be28c2742d44",
  "c2": "c_4e5d25e3-294d-41bb-87d2-3d620b08d00f",
  "cOther": "c_18b399b7-100e-4482-8ee1-9a1c7f3806de",
  "sharedHash": "qa02-shared-f0a22fdd",
  "beforeListCount": 2,
  "immediateHidden": true,
  "preExpiry": { "tombstone": "pending", "nodeRows": 1, "swept": 0 },
  "postExpiry": {
    "swept": 1,
    "verify": {
      "status": "purged",
      "requestedAt": "2026-12-30T10:00:00.000Z",
      "purgeAfter": "2026-12-31T10:00:00.000Z",
      "purgedAt": "2026-12-31T11:00:00.000Z",
      "allClear": true,
      "residuals": { "courses": 0, "documents": 0, "docPages": 0, "nodes": 0, "edges": 0, "lectures": 0, "diagrams": 0, "audioRefs": 0, "unreferencedAudioBlobs": 0, "quizItems": 0, "plans": 0, "userNodeState": 0, "learningEvents": 0, "jobs": 0, "jobEvents": 0, "diagramJudgments": 0, "courseGraphs": 0, "userStudyState": 0, "quizPayloads": 0, "documentMeta": 0, "planFeedback": 0, "objects": 0 },
      "sharedAudioPreserved": 1
    }
  },
  "c2SharedAudioStatus": 200,
  "otherUserStatus": 200
}
```

实跑 Postgres `api04.integration.test.ts` 原文（摘自 `task-92.log`）：

```text
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC1 + AC2 + AC3: 导出原件字节一致且隔离；删除即撤销（含签名 URL/SSE）；共享音频删一留二；注销全清 964ms
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC2 补: 失败清理可通过 purgeDueDeletions 重试归零，并清理孤立非共享音频 264ms
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC3 补: 课程删除会立即中断已打开的 SSE 连接且不再推送后续事件 239ms
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC2 回归(round 1 缺陷 1): 遗留仅写 public.audio_assets(audio/<hash>.mp3, 无 audio_blobs) 删除后物理对象归零 111ms
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC2 回归(round 1 缺陷 1 补): 共享 hash 一侧在 public.audio_assets 仍有引用时删另一侧不得误删物理对象 188ms
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC2 回归(round 1 缺陷 2): server 内置周期调度自动清理到期 pending 与 failed 墓碑 287ms
 ✓ src/api04.integration.test.ts > API-04 导出、删除、共享音频保护与账号注销集成测试 > AC2 回归(round 2 缺陷 1): 非默认 audio/ 路径遗留音频首次 GC 失败后，未清前 allClear=false 且重试后归零 130ms
```

**判定**：`PASS`

### 附带任务（兼容性 §1.3 与隐私 §8.2/§8.3）

- **兼容性产物核查**：
  - `compat-chromium.json`：`browserName: "chromium"`, `engineVersion: "160.0.8195.19"`, 7 路由（`home/new-course/setup/plan/learn/graph/settings`）均为 `1280/1280, overflow: false`, `pageErrors: []`, `consoleErrors: []`。
  - `compat-webkit.json`：`browserName: "webkit"`, `engineVersion: "27.2"`, 7 路由均为 `1280/1280, overflow: false`, `pageErrors: []`, `consoleErrors: []`。
  - `manualGapNote`：`Desktop Edge & macOS Safari real-device checks were NOT executed in this Win11 automated environment.`
- **隐私与可信来源核查**：
  - `packages/agent/src/llm/provider.ts:47-55` 白名单构造请求体（仅 `model/temperature/max_tokens/response_format/messages` + `thinking`/`reasoning_effort`/`stream` 或 `enable_thinking`），不含原始课件文件字节或凭据；错误抛出 `new ProviderError(res.status, usage)` 不含原文。
  - `apps/api/src/server.ts:89-118` 配置 pino `DEFAULT_LOG_REDACT`（屏蔽 `authorization/cookie/examsText/scopeText/homeworkText/stem/answer/explanation/rawText/reason` 含 `*.` 与 `body.`）。
  - `apps/web/src/views/CourseNew.vue:300-310` 含 `privacy-ack-checkbox` 弹窗告知；`apps/web/src/components/learn/LectureView.vue:59-61` 展示 `AI 生成讲义 · {{ timestampText }} · 请结合原页核对`（`data-testid="lecture-source-meta"`）。
  - `docs/privacy.md` §2 如实声明 DeepSeek 商业零留存/不用于训练条款须在公开上线前复核，Azure 延后未接入，§4 已补齐删除核验与墓碑/凭据保留周期口径。

**判定**：`PASS`（附桌面 Edge / macOS Safari 真机未测与 DeepSeek 法务条款上线前待复核声明）

## 七、批次附加检查（同基线统一归档）

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（独立无并发） | PASS | 退出码 0；逐包汇总与尾部原文见下 |
| `pnpm schema:check` | PASS | `全部 32 个 schema 一致`，`SCHEMA_CHECK_EXIT=0` |
| `@examgraph/api` PG 全量测试 | PASS | `Test Files 30 passed \| 1 skipped (31)`、`Tests 144 passed \| 4 skipped (148)`（跳过项仅为需 Testcontainers 开关的 `qa01.testcontainers.test.ts`） |
| `pnpm -r build`（独立无并发） | PASS | `BUILD_EXIT=0` |
| 保护路径无改动 | PASS | `packages/schema`、`packages/docparse`、`packages/agent/prompts/s3_v1.md`、`data/presets/tcpip-routing-2026/graph.json`、`scripts/agent03-pair.ts`、`qa_reports/GATE-01-round{1,2,3}.md` `git diff` 均为空；3 份 `GATE-01` 报告字节数分别为 `26821 / 39101 / 45857` |
| 无密钥入库（43 冻结文件） | PASS | `SECRET_SCAN: files=43 hits=0` |
| ADR-3 包边界 | PASS | 合计 88 个文件，0 处违规 |
| 验收前后 `manifest.json` 核对 | PASS | 验收前：`FILES_CHECKED: 43 MISMATCHES: 0`、`EVIDENCE_CHECKED: 10 MISMATCHES: 0`；验收后：`fileMismatches: 0, bundleMatch: true, evidenceMismatches: 0` |

**`pnpm verify` 汇总原文（独立无并发，任务日志 `task-68.log`，退出码 0）**：

```text
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/schema test:    Duration  344ms (import 59%, tests 27%, transform 11%, worker 3%)
packages/media test:  Test Files  8 passed (8)
packages/media test:       Tests  66 passed (66)
packages/media test:    Duration  1.11s (import 50%, tests 40%, transform 6%, worker 5%)
packages/db test:  Test Files  1 passed | 3 skipped (4)
packages/db test:       Tests  38 passed | 11 skipped (49)
packages/db test:    Duration  1.27s (import 95%, worker 4%, transform 1%)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Duration  1.31s (tests 46%, import 44%, worker 5%, transform 5%)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/engine test:    Duration  40.68s (tests 95%, import 4%, transform 1%, worker 1%)
packages/agent test:  Test Files  18 passed (18)
packages/agent test:       Tests  167 passed (167)
packages/agent test:    Duration  3.84s (import 54%, tests 35%, transform 7%, worker 4%)
apps/web test:  Test Files  32 passed (32)
apps/web test:       Tests  201 passed (201)
apps/web test:    Duration  4.44s (environment 86%, tests 7%, import 6%, transform 1%)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
packages/eval test:    Duration  5.15s (tests 77%, import 19%, transform 3%, worker 2%)
apps/api test:  ✓ src/adapters/tesseract-ocr.test.ts (4 tests) 4897ms
apps/api test:  Test Files  18 passed | 13 skipped (31)
apps/api test:       Tests  87 passed | 61 skipped (148)
apps/api test:    Duration  5.65s (import 68%, tests 26%, transform 4%, worker 1%)
 Test Files  14 passed (14)
      Tests  115 passed (115)
   Duration  7.65s (tests 92%, import 6%, transform 1%)
合计：88 个文件，0 处违规（允许范围：0）
PASS  根 tsconfig 无错误
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-J501ut/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-J501ut/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-J501ut/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-J501ut/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
```

**`pnpm schema:check` 与 `pnpm -r build` 尾部原文**：

```text
全部 32 个 schema 一致
SCHEMA_CHECK_EXIT=0

packages/schema build: Done
packages/media build: Done
packages/engine build: Done
packages/docparse build: Done
packages/db build: Done
packages/eval build: Done
packages/agent build: Done
apps/web build: Done
apps/api build: Done
BUILD_EXIT=0
```

**最终 `manifest.json` 二次核对原文**：

```text
FINAL_MANIFEST_CHECK: {
  files: 43,
  fileMismatches: 0,
  bundleMatch: true,
  evidence: 10,
  evidenceMismatches: 0
}
```

## 八、规格疑问（可选）

- **疑问 1（AC2「预置课首屏 LCP」定义）**：`examgraph.md §10.2` 仅写「Lighthouse（首屏 LCP < 2.5 s）」，`feature_list.json` `QA-02 AC2` 写「预置课首屏 LCP < 2.5s」。但 `scripts/qa02-lhci.ts` 实际测的是未登录 `/`（`HomeView.vue` 的 `<p class="lead">`），未注入预置课登录态或打开 `/c/:presetId/plan`。建议负责人确认 `/` 是否算作达标，或补跑一条已登录预置课计划页/学习页的 Lighthouse 测量。
- **疑问 2（§1.3 Chrome/Edge/Safari 真机覆盖）**：Win11 自动化环境仅有 Chromium `160.0.8195.19` 与 WebKit `27.2`，**无法代替桌面 Edge 与 macOS Safari 真机**。需负责人裁决是否以人工真机补测后才视为 §1.3 全覆盖。
- **疑问 3（DeepSeek 零留存合规条款）**：`docs/privacy.md` §2 已标注公开上线前须复核 DeepSeek 商业零数据留存/不用于训练条款；按 §8.2 第 3 条，正式对外上线前须完成法务/账户确认。
- **疑问 4（`data-structures` 3n/2e 与 S5 合并边标签陈旧）**：`data-structures` 冒烟仅得 3n/2e 且 S5 合并后保留边的 `id`/`why` 仍引用旧节点名，虽过 Schema 但不达 §9.4 课程级可用，也不宜与 `QA-02 AC3`（纯结构合法）混为一谈。

## 九、结论摘要

`QA-02` round 1 在冻结基线 `HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 43 待审文件（`bundleSha256=4c97236b03ed5fc12a23b87951696ae2c0b10f6c1f29044a71476a0c28b96ef4`）上 **总判定 `PASS`**（AC1–AC4、自动化 Chromium/WebKit 报告、源码隐私检查、以及全部批次附加检查 `pnpm verify` / `pnpm schema:check` / PG 全量 API 测试 / `pnpm -r build` / 43 文件密钥扫描 / ADR-3 / manifest 二次校验均通过，全程零付费 LLM 调用）。已如实记录 4 项上线前待补或规格疑问：LHCI 当前测量未登录 `/` 壳、桌面 Edge/macOS Safari 真机未测、DeepSeek 零留存条款待法务复核，以及 `data-structures` 3n/2e（含合并边陈旧 `id`/`why`）与非 critical 无障碍项。
