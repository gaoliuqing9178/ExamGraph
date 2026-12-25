# 验收报告 · WEB-16

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-16 |
| feature_title | 设置页：隐私与删除、音色选择、关闭 AI 讲解、导出、验证删除 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-25 / T11** |
| 报告生成时间 | 2026-12-25 18:16 |
| 代码基线 | HEAD `8a8692a737775294ba7c58f8c8bc271831d32576` + 26 个待提交变更（派工单 `BUNDLE_SHA256=0ac71d3c65abaad7b5cb49f72310b0973e70ab19830c1b9d73d05a34c1c87aae`；验收方工作树 26 文件指纹 `f51b25110304b7a26434ade22610c744e129803912efb7cc62f30fc3d5c2ea90`，验收前后一致） |
| 验收方 | 独立验收子 Agent `QA-WEB12-WEB16-R1` |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 关闭 AI 讲解开关后进入 `/c/c_qa_main/learn/n_hot`（含已就绪讲义与音频），讲义/听讲/图表三个 tab 计数均为 `0`，仅保留 `["原页", "练习"]`（见 §六 AC1 与截图 `web16-03-ai-off-learn.png`）。 |
| AC2 | PASS | 在新建临时 Postgres 库（从头迁移 4 份 SQL）与本地对象存储上完整走通二次确认弹窗（取消保留数据、确认删除跳转 `/`、横幅验证删除 `purged`/全 22 项残留 `0`/保留共享音频 `1`、设置页验证删除与真实 ZIP 导出），截图序列齐备（见 §六 AC2）。 |

获批附带边界核验：
- `docs/privacy.md` 已补齐 D6 §4（`GET /api/v1/account/deletion-verify` 唯一 `allowDeletedUser: true`、当前 `Bearer <subject>` 无 `exp` 与生产 JWT ≤7 天建议、墓碑仅含 ID/时间戳/状态/待清理键且无课件正文、建议 `purged_at` 满 30 天归档/清除）及真实供应商清单（阿里云 DashScope、火山方舟 Ark、Azure Speech 延后未接入）：通过。
- 音色仅展示已验证火山音色（`zh-female-warm` 默认、`zh-female-calm` 备选），Azure 明确标注延后未接入：通过（见 `web16-01-settings.png`）。
- 试听逻辑：无就绪音频课程（`c_qa_noaudio`）如实提示 `当前课程暂无已就绪的语音样本，可前往听讲页按需生成后再试听。` 并给出听讲页链接 `/c/c_qa_noaudio/learn/n_empty`；有就绪音频课程（`c_qa_main`）播放本课程已就绪音频（`n_hot`）：通过。
- 站内隐私与第三方供应商说明面板、导出真实 ZIP（`1,500,446` B、62 文件、原件 PDF SHA-256 逐字节一致、包含真实 Ark MP3）、`/` 与设置页双处“验证删除”入口均正常工作：通过。

## 三、通过 / 失败原因

全部 AC 达成（无 P0/P1/P2 缺陷）。以下为**非阻塞 P3 观察**，供后续润色参考：
1. **关闭 AI 讲解后左栏大纲仍显示讲义标题**：截图 `web16-03-ai-off-learn.png` 中虽已完全隐藏讲义/听讲/图表三个 tab 并默认展示 `原页`，但左栏 `LearnOutline` 仍列出 `一句话结论 / 路由表查找 / 转发与丢弃 / 常见易错点 / 常见误区 / 记忆锚点 / 自检`（属既有 `Learn.vue` 行为，不在 AC1 要求隐藏的三个 tab 范围内）。
2. **试听未限制“前段”自动停止**：`Settings.vue:159-168` 调用 `previewAudioEl.value.play()` 播放整段音频直至用户手动点击“停止试听”，未按时间自动截断前段（功能可用，不影响验收）。
3. **隐私面板切换按钮占满整行**：`web16-01-settings.png` 与 `web16-02-privacy-panel.png` 中 `.settings-card` 使用 `display: flex; flex-direction: column`，使“查看/收起隐私说明与第三方供应商清单”按钮被默认拉伸为全宽，与上方按钮视觉宽度不一致。
4. **顶部 Toast 短暂遮挡导航**：`web16-05-home-after-delete.png` 与 `web16-06-home-verified.png` 中删除提示 Toast 位于顶部居中，短暂遮挡顶部导航的“学习页 / 可行性矩阵”链接（全局既有 Toast 样式）。
5. **仓库文档为代码文本而非超链接**：`Settings.vue:459` 展示 `完整声明与墓碑保留 / 注销核验说明见仓库文档 <code>docs/privacy.md</code>。`（已按获批边界提供完整站内说明面板，非阻塞）。

## 四、复现步骤

```powershell
# 环境：Node v22.20.0 / pnpm 11.1.3 / Windows 11 / Docker 容器 examgraph-postgres (localhost:15432)
Set-Location H:\ExamGraph

# 1. 运行 WEB-16 单测与现有 E2E
pnpm --filter @examgraph/web test -- Settings.test.ts HomeView.test.ts settings.test.ts
pnpm --filter @examgraph/web test:e2e -- web16.spec.ts

# 2. 运行真栈 QA 验收（新建临时 DB 从头 migrate 4 份 SQL + 真实 API + 本地对象存储 + 共享音频双课程 + Chromium 截图）
pnpm exec tsx .tmp/workflow/qa-r1/real-qa-e2e.ts 2>&1 | Tee-Object -FilePath ".tmp/workflow/qa-r1/real-qa-v2.log"

# 3. 检查 WEB-16 输出与截图尺寸
Select-String -Path ".tmp/workflow/qa-r1/real-qa-v2.log" -Pattern '"web16":' -Context 0,35
Get-ChildItem ".tmp/workflow/qa-r1/screenshots/web16-*.png" | Select-Object Name,Length
```

**复现稳定性**：每次必现（真栈与 mock E2E 均稳定通过）。

**最小复现数据**：
- `.tmp/workflow/qa-r1/real-qa-e2e.ts`（自动构造 `c_qa_main`、`c_qa_shared`、`c_qa_noaudio` 三门课及共享真实 Ark MP3）
- 截图目录：`.tmp/workflow/qa-r1/screenshots/`（共 6 张 `web16-*.png`，均未入仓库跟踪）

## 五、解决方案

本 feature 验收 **`PASS`**，无阻断级修复需求。若后续迭代处理 §三的 P3 观察项，最小改动建议如下（均属可选优化，不阻塞本轮）：
- 在 `apps/web/src/views/Settings.vue` 为 `[data-testid="open-privacy-panel"]` 添加 `align-self: flex-start;`，避免按钮被 flex 列容器拉伸。
- 在 `apps/web/src/views/Settings.vue` 试听时监听 `timeupdate` 可选在 10s 左右暂停以实现“前段试听”。
- 在 `apps/web/src/views/Learn.vue` 当 `!aiExplainEnabled` 时隐藏或切换 `LearnOutline` 为原页/练习大纲（属 `WEB-07` 后续打磨）。
- 回归风险：低；改动后复跑 `Settings.test.ts`、`web16.spec.ts` 与 `Learn.test.ts`。

> **批次说明**：虽然 `WEB-16` 自身（依赖 `API-04`、`WEB-07`）独立判定 `PASS`，但同批 `WEB-12` 为 `FAIL`；按 `AGENTS.md §3.2/§3.5`，整批须待 `WEB-12` 修复并 round 2 复验通过后方可提交。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r1/real-qa-v2.log','utf8').split('=== QA_REAL_STACK_SUMMARY ===')[1]); console.log(JSON.stringify({ remainingTabs: j.web16.ac1_remainingTabs, hiddenTabCounts: j.web16.ac1_hiddenTabCounts }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`）

```json
{
  "remainingTabs": [
    "原页",
    "练习"
  ],
  "hiddenTabCounts": {
    "lecture": 0,
    "listen": 0,
    "diagram": 0
  }
}
```

**判定**：`PASS`（`讲义`/`听讲`/`图表` 三个视图完全隐藏，仅剩 `原页` 与 `练习`；详见截图 `H:\ExamGraph\.tmp\workflow\qa-r1\screenshots\web16-03-ai-off-learn.png`，`1280x800`，`65,208 bytes`）。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
node -e "const fs=require('node:fs'); const j=JSON.parse(fs.readFileSync('.tmp/workflow/qa-r1/real-qa-v2.log','utf8').split('=== QA_REAL_STACK_SUMMARY ===')[1]); const w=j.web16; console.log(JSON.stringify({ voicePreviewNoAudio: w.voicePreviewNoAudio, voicePreviewReady: w.voicePreviewReady, exportZip: w.exportZip, cancelStayedUrl: w.ac2_cancelStayedUrl, courseCountAfterCancel: w.ac2_courseCountAfterCancel, homeVerifyText: w.ac2_homeVerifyText, settingsVerifyText: w.ac2_settingsVerifyText, deletedCourseRows: w.ac2_deletedCourseRows, sharedBlobStillExists: w.ac2_sharedBlobStillExists, sharedCourseAudioStatus: w.ac2_sharedCourseAudioStatus }, null, 2));"
```

**真实输出**（摘自 `.tmp/workflow/qa-r1/real-qa-v2.log`）

```json
{
  "voicePreviewNoAudio": {
    "noAudioPreviewMsg": "当前课程暂无已就绪的语音样本，可前往听讲页按需生成后再试听。",
    "noAudioLearnHref": "/c/c_qa_noaudio/learn/n_empty"
  },
  "voicePreviewReady": "正在试听本课程已就绪音频（节点 n_hot，音色：女声·温和（默认））。",
  "exportZip": {
    "filename": "examgraph-export-2026-12-25.zip",
    "byteLength": 1500446,
    "fileCount": 62,
    "manifestCourseIds": [
      "c_qa_main",
      "c_qa_shared",
      "c_qa_noaudio"
    ],
    "exportedPdfHashOk": true,
    "exportedAudioPresent": true
  },
  "cancelStayedUrl": "http://127.0.0.1:4393/c/c_qa_main/settings",
  "courseCountAfterCancel": 1,
  "homeVerifyText": "状态：purged · 全部清除（残留计数全为 0） · 保留共享音频：1",
  "settingsVerifyText": "课程：c_qa_main · 状态：purged · allClear：true（全部清除） · 保留共享音频：1\n\n硬删截止时间：2026-12-26T10:14:14.999Z · 实际清除：2026-12-25T10:14:15.055Z\n\ncourses\n0\ndocuments\n0\ndocPages\n0\nnodes\n0\nedges\n0\nlectures\n0\ndiagrams\n0\naudioRefs\n0\nunreferencedAudioBlobs\n0\nquizItems\n0\nplans\n0\nuserNodeState\n0\nlearningEvents\n0\njobs\n0\njobEvents\n0\ndiagramJudgments\n0\ncourseGraphs\n0\nuserStudyState\n0\nquizPayloads\n0\ndocumentMeta\n0\nplanFeedback\n0\nobjects\n0",
  "deletedCourseRows": 0,
  "sharedBlobStillExists": true,
  "sharedCourseAudioStatus": 200
}
```

**截图序列清单与实测观察**（目录 `H:\ExamGraph\.tmp\workflow\qa-r1\screenshots\`）：

| 序号 | 文件路径 | 尺寸 / 字节 | 观察结果 |
|---|---|---|---|
| 1 | `web16-01-settings.png` | `1280x808` / `75,774` B | 显示 AI 讲解开关（已勾选）、火山音色 `女声·温和（默认）`（`火山引擎 Seed-Audio 1.5`）与 `女声·沉稳`、`Azure 神经语音 — 延后未接入`、导出/删除/验证删除三按钮及隐私说明按钮。 |
| 2 | `web16-02-privacy-panel.png` | `1280x1138` / `120,393` B | 展开站内隐私与第三方供应商面板，可见数据边界（§8.2 / D6）、阿里云 DashScope、火山方舟 Ark、Azure Speech 延后说明及 `docs/privacy.md` 引用。 |
| 3 | `web16-03-ai-off-learn.png` | `1280x800` / `65,208` B | AC1 证据：关闭 AI 讲解后进入学习页，顶部仅剩 `原页` 与 `练习` 两个 tab，默认展示 `c_qa_main_d1` 原页块 `b1/b2/b3`。 |
| 4 | `web16-04-delete-dialog.png` | `1280x808` / `76,895` B | 点击“删除当前课程”弹出 `alertdialog` 二次确认框，注明课程名 `QA 主测课程（计网）`、立即撤销访问与 24 小时物理清除，含“取消”与“确认删除”。取消后留在设置页且 DB 行数为 `1`。 |
| 5 | `web16-05-home-after-delete.png` | `1280x800` / `58,545` B | 再次确认删除后跳转至课程列表 `/`，`QA 主测课程（计网）` 已从列表移除（仅余 `c_qa_noaudio`、`c_qa_shared`），顶部 Toast 与 `deleted-course-banner`（含“验证删除”与“关闭”按钮）可见。 |
| 6 | `web16-06-home-verified.png` | `1280x800` / `62,480` B | 在 `/` 横幅点击“验证删除”后实时显示 `状态：purged · 全部清除（残留计数全为 0） · 保留共享音频：1`；同页共享课程音频流 API 仍返回 `200`。 |

**判定**：`PASS`（二次确认、取消保数据、确认回列表、双入口验证删除、22 类残留全 0、共享音频保护与真实 ZIP 导出全部达成）。

## 七、批次附加检查

同基线全量附加检查（`pnpm verify`、`pnpm schema:check`、`pnpm --filter @examgraph/web build`、`pnpm --filter @examgraph/web test:e2e`、公开契约、依赖与 `engines.node`、密钥扫描、ADR-3 包边界与基线指纹核对）已完整归档于 [WEB-12-round1.md](file:///H:/ExamGraph/qa_reports/WEB-12-round1.md) §七「批次附加检查」，此处引用不重复抄录。结论：**全部 PASS**（其中 `packages/db` 6 条因未设 `DATABASE_URL` 跳过；`WEB-16` 独立真栈验证另已对新建临时 DB 从头迁移 4 份 SQL 并完成验证与清理）。

## 八、规格疑问（可选）

无阻断性规格冲突。

## 九、结论摘要

`WEB-16` 本轮判定 **`PASS`**（AC1、AC2 及获批附带边界均通过）。真栈实测确认 AI 讲解关闭后学习页仅剩 `原页`/`练习`，二次确认删除完整跳回 `/` 并完成双入口删除核验（22 项残留全 0、共享音频保留且仍可 HTTP 200 播放），真实 ZIP 导出原件 SHA-256 一致，`docs/privacy.md` 已补齐 D6 说明。存在 5 项非阻塞 P3 样式/体验观察；同批 `WEB-12` 为 `FAIL`，须待其修复复验通过后再整批提交。
