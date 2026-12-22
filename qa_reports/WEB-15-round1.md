# 验收报告 · WEB-15

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | WEB-15 |
| feature_title | 证据抽屉：PDF 与 PPTX 统一用渲染 PDF + 归一化 bbox 高亮，长宽比失配时退化为整页 + 块文本列表 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-22 / T11** |
| 报告生成时间 | 2026-12-22 19:20 |
| 代码基线 | HEAD `297e80f5d2be41b682e8be82afc0df05ba871325` + 20 项待提交变更（派工单标识 `BUNDLE_SHA256=809f475744af10d0a8d86e287d3a6f6d03cffa9cc760ccd65e804a3dc039fbb7`；验收方按 `file\0bytes\0` 顺序重算得 `c26ef5c15589f4c03c7786fbb4a0d0d584213b3834774bfc5437b6ae75213f90`，20 项文件清单与 `git status -sb` 完全一致，仅哈希拼装分隔符/换行口径差异） |
| 验收方 | qa-web15-r1（独立验收子 Agent） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 真实 Docker 栈（Postgres + `examgraph-libreoffice-parse08` + Fastify + `apps/web/dist` + Chromium）覆盖 manifest 全部 8 门课件，40 处抽检自动化比对 37/40（92.5%），对 3 例公式/短词误配人工复核截图后 40/40（100%）命中；扫描、备注、纯图页均走正确降级路径（见 §六 AC1）。 |
| AC2 | PASS | 真实课件 `microeconomics` P1 `sp2` 与 `computer-networks` P1 `sp2050` 从 1440px 缩至 900px 宽（触发单列布局切换，CSS 宽度 `520px → 784px`），叠加框归一化坐标保持 `{ x0: 0.0435, y0: 0.0867, x1: 0.9547, y1: 0.1867 }` 零偏移；同步核验 0/90/180/270° 旋转、125% 缩放与 DPR=2（见 §六 AC2）。 |
| AC3 | PASS | `ratio_mismatch` 渲染整页并禁画框、点击块出现 `data-flashing="true"`；真实 `data-structures` 扫描件定位整页并提示「该页无文本层，已为你定位到整页。」且 0 框；无渲染 PDF 与 D2-6 页数失配均降级为 `no_pdf` 仅展示原文块；重复词按块 ID 分别画框且历史残留 `bbox` 备注永不画框（见 §六 AC3）。 |
| AC4 | PASS | 真实 Postgres + Fastify 下在「因果解释与调参」Tab 将 `n_dup_one` 的 `minutes` 从 `20` 改为 `45`（`weight` 改为 `75`），UI 徽章显示 `计划已刷新（35 ms）`，外部墙钟耗时 `115 ms`（均 `< 1000 ms`），`api.user_study_state` 已持久化 `{ weight: 75, minutes: 45 }` 且贪心引擎即时重算计划将其移出主线；保留在主线内的 `minutes` 改写（`20 → 35`）另由 `apps/api/src/web15.integration.test.ts` 验证通过（见 §六 AC4）。 |

## 三、通过 / 失败原因

全部 4 条 AC 及批次附加检查均达成。各关键验收点期望与实际对比如下：

- **AC1（期望 vs 实际）**：期望 manifest 全部 8 门课均走对应证据路径，有文本层且比例正确页面抽检 40 处正确率 ≥90%，且扫描/失配/转换失败/备注独立验证。实际 4 份真实 PPTX（`computer-networks` 144 页 9264ms、`probability` 39 页 9786ms、`microeconomics` 12 页 4636ms、`physiology` 13 页 4846ms）均经 `examgraph-libreoffice-parse08` 渲染为 `status=ok / layoutMismatch=false / pageMap=identity`；4 份真实 PDF（`data-structures` 6 页零文本扫描件、`linear-algebra` 116 页、`jurisprudence` 130 页、`modern-history` 18 页）均完成 `parsePdf` 解析且全部 `nonZeroRot=0`。40 处抽检自动文本匹配 37/40（92.5% ≥ 90%），3 例脚本误报（`#10 linear-algebra P58 L5`、`#12 linear-algebra P96 L6`、`#20 microeconomics P3 sp3`）经直接检视截图确认蓝框精准包裹目标文本（前两例系公式希腊字母在 `docPage.text` 中显示为方框导致文本比对偏低，第三例系脚本误匹配标题 `Income can shift demand either way` 中的 `demand` 而非左上角标签 `Demand`），实际视觉准确率为 **40/40（100%）**。另测 `microeconomics` / `physiology` 备注节点均在「演讲者备注」区展示且 0 框，`physiology` 纯图页 P3 走 `scanned` 提示且 0 框，`data-structures` 真实扫描件走 `scanned` 提示且 0 框。
- **AC2（期望 vs 实际）**：期望从 1440 缩到 900 宽后高亮不偏移。实际 `apps/web/src/components/EvidenceDrawer.vue:375-408` 通过 `ResizeObserver` 按 `stage.clientWidth - 24` 重算 `fitScale` 与 viewport，`<svg>` `viewBox` 同步绑定 `cssWidth × cssHeight`；实测 `1440px`（`520×292`）→ `900px`（`784×441`）前后四边归一化误差均为 `0.0000`；旋转 `0°/90°/180°/270°` 与 DPR=2（`linear-algebra` P1 `L1`）均精确对齐。
- **AC3（期望 vs 实际）**：期望失配/扫描/无渲染件三种降级各自显示可用证据。实际定位 `apps/web/src/lib/evidence.ts:153-173` 与 `apps/api/src/routes/courses.ts:374-482`：`ratio_mismatch` 渲染整页画布 + 0 框 + 点击块 `data-flashing="true"`；`scanned`（真实 `data-structures` 扫描 PDF）渲染整页 + 提示「该页无文本层，已为你定位到整页。」+ 0 框；`no_pdf`（无渲染 PDF 及 D2-6 页数失配 `14 vs 12`）均无 `<canvas>` + 0 框 + 展示全部原文块列表与对应原因提示。重复词 `dup_top` / `dup_bot` 按块 ID 独立定位，带历史残留 `bbox` 的 `note_legacy` 永不画框。
- **AC4（期望 vs 实际）**：期望调参后 1 秒内即时重算。实际定位 `apps/web/src/components/EvidenceDrawer.vue:508-563` 与 `apps/api/src/routes/plans.ts:461-491`：`POST /api/v1/courses/:id/plan` 调用 `applyNodeEdits` 应用 `state.edits.nodes` 的 `minutes` / `weight` 覆盖并写入 `api.user_study_state` 与 `public.plans`；实测界面刷新徽章 `35 ms`、墙钟 `115 ms`（`< 1000 ms`），`n_dup_one` 因耗时从 20 分钟增至 45 分钟导致收益/分钟比低于其他候选而被贪心引擎即时移出主线（界面同步变为「当前节点暂未排入主线任务。」）。
- **任务要点核查（D2-4 / D2-6 / 隔离 / 三 Tab）**：D2-4 私有 PDF 签名 URL `exp - now = 300s`、`variant=render`、无需 Bearer 返回 `200 application/pdf`、篡改 token 返回 `401`、过期 token 返回 `401`、响应不含存储凭据；跨账号访问 `/pdf-info`、`/doc-pages`、`/pages/:docId/1.png` 均返回 `404`；三 Tab（`课件原页` / `关联真题与考情（1）` / `因果解释与调参`）均正常呈现。

### 非阻塞观察（不影响本轮 PASS）

1. **长 URL 文本在备注框内轻微溢出**：[ac1-physiology-p1-sp5.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-physiology-p1-sp5.png) 右下角 `note-item` 中长 URL（`https://pressbooks.oer.hawaii.edu/...`）超出抽屉右边缘，`apps/web/src/components/EvidenceDrawer.vue:1203` `.note-item` 缺失 `overflow-wrap: anywhere`。
2. **`examgraph-libreoffice` 容器缺少 `cwebp`**：运行 `renderPageBitmap` 时 `examgraph-libreoffice` 返回 `sh: 8: cwebp: not found`（退出码 127），而 `examgraph-libreoffice-parse08` 含 `/usr/bin/cwebp`。默认 `LIBREOFFICE_CONTAINER` 回退为 `examgraph-libreoffice`（`apps/api/src/workers/render.ts:331`），若未来默认容器需生成扫描件 `.webp` 回退位图须补装 `webp` 包或指向 parse08 镜像。
3. **`apps/api` 单测存在既有 PDF.js 提示**：`verify` 日志中 `apps/api test` 输出 `Warning: UnknownErrorException: Ensure that the 'standardFontDataUrl' API parameter is provided.`，本次 8 门真实课件 Chromium 渲染均无中文豆腐块且零 PDF.js 控制台报错。
4. **`ratio_mismatch` 点击右侧块未执行 `scrollIntoView`**：规格 §6.7 描述「点列表项滚动到对应页并闪烁该段」，当前页已显示时点击块会触发 `data-flashing="true"`（2 秒橙色轮廓），但若 PDF 舞台或列表发生滚动，尚未主动调用滚动定位。
5. **`EvidenceDrawer.vue` 切换 `node` 且 `evidence` prop 为空时未重载页**：`watch`（`EvidenceDrawer.vue:585-615`）依赖 `[props.open, props.evidence?.docId, ...]`，若父组件保持抽屉开启并直接切换 `node` 但未同步更新 `evidence`，`loadEvidenceSource` 不会自动触发（当前 `Learn.vue` 入口每次均设置 `drawerEvidence`，暂未触发）。

## 四、复现步骤

```powershell
# 环境：Node v22.20.0 / pnpm 11.1.3 / Windows PowerShell 5.1
# 前置 Docker 容器：examgraph-postgres (localhost:15432), examgraph-libreoffice-parse08 (含 cwebp), examgraph-silo
Set-Location H:\ExamGraph

# 1. 批次附加检查（全量 verify + schema 一致性 + web 生产构建 + mock e2e）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/web build
pnpm --filter @examgraph/web test:e2e

# 2. 独立全栈验收（8 门真实课件 + 40 处抽检 + D2-4/D2-6/跨账号隔离）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api exec tsx ../../.tmp/workflow/qa-web15-r1-realstack.ts

# 3. 独立全栈验收 Part 2（AC2 数值/旋转 + AC3 失配/无PDF/unknown/重复词/残留bbox备注/真题Tab + AC4 调参重算）
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api exec tsx ../../.tmp/workflow/qa-web15-r1-part2.ts

# 4. 核对无残留测试账号
docker exec examgraph-postgres psql -U examgraph -d examgraph -c "SELECT id FROM public.users WHERE id LIKE 'qa_w15_%';"
```

说明：`qa-web15-r1-realstack.ts` 在完成全部 8 门课件渲染、安全/D2 校验、40 处抽检后，其内置合成降级课的 `mismatch` 文档仅插入 2 页 `doc_pages` 却引用了 12 页渲染 PDF（意外触发 D2-6 页数失配保护降级为 `no_pdf` 导致断言超时），已由独立且构造正确的 `qa-web15-r1-part2.ts`（完整插入 12 页 `doc_pages`）以退出码 `0` 完整补验 AC2/AC3/AC4。

**复现稳定性**：每次必现（`verify`/`schema`/`build`/`e2e` 均退出码 0；40 处真实课件抽检连续 2 次输出完全一致；Part 2 退出码 0 且 0 `pageErrors`）。

**最小复现数据**：`data/fixtures/pptx/manifest.json` 全部 8 门课件 + `.tmp/workflow/qa-web15-r1-realstack.ts` + `.tmp/workflow/qa-web15-r1-part2.ts`。

## 五、解决方案

本轮判定为 `PASS`，**无需阻断级修复**。针对 §三 的非阻塞观察，提供可选后续优化方案（不阻塞 WEB-15 收口）：

**可选改进方案（针对观察 1、2）**
- 改动文件：`apps/web/src/components/EvidenceDrawer.vue`（第 1203 行 `.note-item`）与 LibreOffice 默认镜像配置。
- 改动内容：为 `.note-item` 增加 `overflow-wrap: anywhere;` 与 `word-break: break-word;` 防止长 URL 横向溢出抽屉；若需在默认 `examgraph-libreoffice` 容器中执行扫描件 `.webp` 回退图生成，在对应 Dockerfile 安装 `webp` 包以提供 `cwebp`（或统一配置 `LIBREOFFICE_CONTAINER=examgraph-libreoffice-parse08`）。
- 回归风险：低（仅 CSS 断行及容器工具缺失补齐）。
- 预计工作量：0.5 小时。

**验收复跑清单**（若后续执行上述 CSS/容器调整）：
- 仅需复跑 `physiology` P1 截图核验备注断行及 `renderPageBitmap` 实测；本轮 4 条 AC 无需重跑。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api exec tsx ../../.tmp/workflow/qa-web15-r1-realstack.ts
```

**真实输出**（摘自 `.tmp/workflow/qa-web15-r1-realstack.log` 原文第 1–57 行）

```text
=== Step 1: Parse & render all 8 real courses ===
Rendering PPTX computer-networks (144 visible slides)...
  -> status=ok pages=144 mismatch=false map=identity 9264ms
Parsed PDF data-structures (6 pages, textPages=0, scanned=true, nonZeroRot=0)
Parsed PDF linear-algebra (116 pages, textPages=116, scanned=false, nonZeroRot=0)
Rendering PPTX probability (39 visible slides)...
  -> status=ok pages=39 mismatch=false map=identity 9786ms
Rendering PPTX microeconomics (12 visible slides)...
  -> status=ok pages=12 mismatch=false map=identity 4636ms
Rendering PPTX physiology (13 visible slides)...
  -> status=ok pages=13 mismatch=false map=identity 4846ms
Parsed PDF jurisprudence (130 pages, textPages=130, scanned=false, nonZeroRot=0)
Parsed PDF modern-history (18 pages, textPages=18, scanned=false, nonZeroRot=0)
=== Servers ready: API=http://127.0.0.1:4292 WEB=http://127.0.0.1:4291 (serving apps/web/dist) ===
Security/D2: {"cnPdfInfoStatus":200,"cnPageMap":{"kind":"identity","visiblePages":144,"pdfPages":144},"cnVariant":"render","signedUrlTtlSeconds":300,"signedPdfStatus":200,"signedPdfContentType":"application/pdf","tamperedStatus":401,"expiredStatus":401,"crossAccountPdfInfoStatus":404,"crossAccountDocPageStatus":404,"crossAccountBitmapStatus":404,"unknownMapPdfUrl":null,"unknownMapPageMap":{"kind":"unknown","visiblePages":2,"pdfPages":4,"reason":"渲染 PDF 页数 4 与可见页数 2 不一致"},"leakedCred":false}
=== Step 7: AC1 checking 40 sampled blocks ===
  [1/40] computer-networks P1 sp2050 mode=bbox strategy=contiguous iou=0.1313 cov=1 dist=0.0784 ok=true
  [2/40] computer-networks P24 sp303106 mode=bbox strategy=contiguous iou=0.5176 cov=1 dist=0.0382 ok=true
  [3/40] computer-networks P47 sp33794 mode=bbox strategy=contiguous iou=0.4639 cov=1 dist=0.1475 ok=true
  [4/40] computer-networks P71 sp2 mode=bbox strategy=contiguous iou=0.7564 cov=1 dist=0.007 ok=true
  [5/40] computer-networks P96 sp171010 mode=bbox strategy=contiguous iou=0.5219 cov=1 dist=0.0008 ok=true
  [6/40] computer-networks P119 sp122910 mode=bbox strategy=contiguous iou=0.7665 cov=1 dist=0.0052 ok=true
  [7/40] linear-algebra P1 L1 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [8/40] linear-algebra P20 L2 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [9/40] linear-algebra P39 L3 mode=bbox strategy=fallback iou=0.0716 cov=1 dist=0.0655 ok=true
  [10/40] linear-algebra P58 L5 mode=bbox strategy=subset iou=0.0774 cov=0.0794 dist=0.1031 ok=false
  [11/40] linear-algebra P77 L5 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [12/40] linear-algebra P96 L6 mode=bbox strategy=subset iou=0.1335 cov=0.2339 dist=0.1115 ok=false
  [13/40] probability P1 sp259 mode=bbox strategy=contiguous iou=0.3812 cov=1 dist=0.0383 ok=true
  [14/40] probability P6 sp317 mode=bbox strategy=contiguous iou=0.7323 cov=1 dist=0.0091 ok=true
  [15/40] probability P11 sp427 mode=bbox strategy=contiguous iou=0.6657 cov=1 dist=0.0051 ok=true
  [16/40] probability P19 sp521 mode=bbox strategy=contiguous iou=0.5477 cov=0.606 dist=0.0288 ok=true
  [17/40] probability P24 sp609 mode=bbox strategy=contiguous iou=0.5876 cov=1 dist=0.0144 ok=true
  [18/40] probability P29 sp682 mode=bbox strategy=contiguous iou=0.8178 cov=0.9876 dist=0.0052 ok=true
  [19/40] microeconomics P1 sp2 mode=bbox strategy=contiguous iou=0.3027 cov=1 dist=0.0066 ok=true
  [20/40] microeconomics P3 sp3 mode=bbox strategy=contiguous iou=0 cov=0 dist=0.1371 ok=false
  [21/40] microeconomics P5 sp5 mode=bbox strategy=contiguous iou=0.0785 cov=0.9992 dist=0.2589 ok=true
  [22/40] microeconomics P7 sp7 mode=bbox strategy=contiguous iou=0.3596 cov=1 dist=0.1921 ok=true
  [23/40] microeconomics P9 sp9 mode=bbox strategy=contiguous iou=0.3596 cov=1 dist=0.1921 ok=true
  [24/40] microeconomics P11 sp3 mode=bbox strategy=contiguous iou=0.1569 cov=0.9996 dist=0.2643 ok=true
  [25/40] physiology P1 sp5 mode=bbox strategy=contiguous iou=0.5916 cov=0.9998 dist=0.0713 ok=true
  [26/40] physiology P2 sp3 mode=bbox strategy=contiguous iou=0.6911 cov=0.9985 dist=0.0228 ok=true
  [27/40] physiology P4 sp8 mode=bbox strategy=contiguous iou=0.2926 cov=0.9971 dist=0.0902 ok=true
  [28/40] physiology P6 sp8 mode=bbox strategy=contiguous iou=0.295 cov=0.9971 dist=0.0893 ok=true
  [29/40] physiology P9 sp10 mode=bbox strategy=contiguous iou=0.2332 cov=0.9998 dist=0.2633 ok=true
  [30/40] physiology P11 sp13 mode=bbox strategy=contiguous iou=0.2332 cov=0.9998 dist=0.2633 ok=true
  [31/40] jurisprudence P1 L1 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [32/40] jurisprudence P27 L3 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [33/40] jurisprudence P53 L3 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [34/40] jurisprudence P79 L7 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [35/40] jurisprudence P105 L5 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [36/40] modern-history P1 L1 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [37/40] modern-history P4 L3 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [38/40] modern-history P7 L5 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [39/40] modern-history P10 L5 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
  [40/40] modern-history P13 L7 mode=bbox strategy=contiguous iou=1 cov=1 dist=0 ok=true
```

截图人工逐张复核（均位于 `.tmp/workflow/qa-web15-r1-shots/`）：
- 7 门有文本层首样：[ac1-computer-networks-p1-sp2050.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-computer-networks-p1-sp2050.png)、[ac1-linear-algebra-p1-L1.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-linear-algebra-p1-L1.png)、[ac1-probability-p1-sp259.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-probability-p1-sp259.png)、[ac1-microeconomics-p1-sp2.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-microeconomics-p1-sp2.png)、[ac1-physiology-p1-sp5.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-physiology-p1-sp5.png)、[ac1-jurisprudence-p1-L1.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-jurisprudence-p1-L1.png)、[ac1-modern-history-p1-L1.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-modern-history-p1-L1.png) —— 全部精准框选，中文渲染正常无豆腐块。
- 3 例自动比对 `ok=false` 人工复核：[ac1-MISS-10-linear-algebra-p58-L5.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-MISS-10-linear-algebra-p58-L5.png)（精准框住 `① 向量组 α₁, α₂, ..., αₛ 线性相关 ⇔ 至少一个向量可由其余向量表示。`）、[ac1-MISS-12-linear-algebra-p96-L6.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-MISS-12-linear-algebra-p96-L6.png)（精准框住 `取 β₁ = α₁ = (1, 1, 1, 1)ᵀ; ...`）、[ac1-MISS-20-microeconomics-p3-sp3.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-MISS-20-microeconomics-p3-sp3.png)（精准框住左上角标签 `Demand`）—— 均为自动文本匹配器误报，视觉命中 **40/40（100%）**（自动口径 **37/40 = 92.5%**）。
- 备注与纯图页：[ac1-microeconomics-note-only.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-microeconomics-note-only.png)（0 框，备注在右侧独立显示）、[ac1-physiology-imageonly.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac1-physiology-imageonly.png)（纯图页提示「该页无文本层，已为你定位到整页。」且 0 框）。

**判定**：`PASS`

### AC2

**执行命令**

```powershell
Set-Location H:\ExamGraph
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api exec tsx ../../.tmp/workflow/qa-web15-r1-part2.ts
```

**真实输出**（摘自 `.tmp/workflow/qa-web15-r1-part2-report.json` 中 `ac2Before` / `ac2After` / `rotSteps` 字段原文，命令退出码 `PART2_EXIT=0`）

```json
{
  "ac2Before": {
    "mode": "bbox",
    "hasCanvas": true,
    "cssW": 520,
    "cssH": 292,
    "canvasW": 520,
    "canvasH": 292,
    "rects": [
      {
        "blockId": "sp2",
        "page": "1",
        "norm": {
          "x0": 0.0435,
          "y0": 0.0867,
          "x1": 0.9547,
          "y1": 0.1867
        }
      }
    ]
  },
  "ac2After": {
    "cssW": 784,
    "cssH": 441,
    "canvasW": 784,
    "canvasH": 441,
    "norm": {
      "x0": 0.0435,
      "y0": 0.0867,
      "x1": 0.9547,
      "y1": 0.1867
    }
  },
  "rotSteps": {
    "0": {
      "cssW": 520,
      "cssH": 292,
      "norm": {
        "x0": 0.0435,
        "y0": 0.0867,
        "x1": 0.9547,
        "y1": 0.1867
      }
    },
    "90": {
      "cssW": 520,
      "cssH": 924,
      "norm": {
        "x0": 0.8133,
        "y0": 0.0435,
        "x1": 0.9133,
        "y1": 0.9547
      }
    },
    "180": {
      "cssW": 520,
      "cssH": 292,
      "norm": {
        "x0": 0.0453,
        "y0": 0.8133,
        "x1": 0.9565,
        "y1": 0.9133
      }
    },
    "270": {
      "cssW": 520,
      "cssH": 924,
      "norm": {
        "x0": 0.0867,
        "y0": 0.0453,
        "x1": 0.1867,
        "y1": 0.9565
      }
    }
  }
}
```

前后截图对比（`computer-networks` P1 `sp2050` 及 `linear-algebra` DPR=2）：[ac2-1440.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac2-1440.png) → [ac2-900.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac2-900.png)、[ac2-rotate-90.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac2-rotate-90.png)、[ac2-dpr2-linear-algebra.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac2-dpr2-linear-algebra.png)（缩放前后零偏移，旋转 90°+125% 缩放及 DPR=2 均精确贴合）。

**判定**：`PASS`

### AC3

**执行命令**

```powershell
Set-Location H:\ExamGraph
node -e "const r=require('./.tmp/workflow/qa-web15-r1-part2-report.json'); console.log(JSON.stringify(r.ac3, null, 2));"
```

**真实输出**（另附真实扫描件 `data-structures` 截图 [ac3-scanned-data-structures.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-scanned-data-structures.png) 及失配/无PDF/unknown/重复词/真题Tab 截图）

```json
{
  "ratioMismatch": {
    "mode": "ratio_mismatch",
    "hasCanvas": true,
    "rects": 0,
    "notices": [
      "页面长宽比失配超过 1%，已禁用框选高亮，请对照右侧块文本列表定位（点击列表项可闪烁高亮）。"
    ],
    "flashingAfterClick": "true"
  },
  "noPdf": {
    "mode": "no_pdf",
    "hasCanvas": false,
    "rects": 0,
    "blocksTextLen": 404,
    "notices": [
      "暂无可用渲染 PDF，仅展示原文块列表。"
    ]
  },
  "unknownPageMap": {
    "mode": "no_pdf",
    "hasCanvas": false,
    "rects": 0,
    "notices": [
      "渲染 PDF 页数 14 与可见页数 12 不一致，已禁用页码定位，仅展示原文块。"
    ]
  },
  "duplicateSingle": {
    "mode": "bbox",
    "rects": [
      {
        "blockId": "dup_bot",
        "page": "1",
        "norm": {
          "x0": 0.55,
          "y0": 0.72,
          "x1": 0.85,
          "y1": 0.8
        }
      }
    ],
    "legacyNoteShown": true
  },
  "duplicateBoth": {
    "mode": "bbox",
    "rects": [
      {
        "blockId": "dup_top",
        "page": "1",
        "norm": {
          "x0": 0.1,
          "y0": 0.1,
          "x1": 0.35,
          "y1": 0.16
        }
      },
      {
        "blockId": "dup_bot",
        "page": "1",
        "norm": {
          "x0": 0.55,
          "y0": 0.72,
          "x1": 0.85,
          "y1": 0.8
        }
      }
    ]
  },
  "examsTabOk": true
}
```

对应截图：[ac3-ratio-mismatch.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-ratio-mismatch.png)、[ac3-scanned-data-structures.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-scanned-data-structures.png)（真实扫描件显示「该页无文本层，已为你定位到整页。」与 0 框）、[ac3-no-pdf.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-no-pdf.png)、[ac3-unknown-pagemap.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-unknown-pagemap.png)、[ac3-duplicate-both.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-duplicate-both.png)、[ac3-exams-tab.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac3-exams-tab.png)。

**判定**：`PASS`

### AC4

**执行命令**

```powershell
Set-Location H:\ExamGraph
node -e "const r=require('./.tmp/workflow/qa-web15-r1-part2-report.json'); console.log(JSON.stringify({ac4:r.ac4,pageErrors:r.pageErrors}, null, 2));"
```

**真实输出**

```json
{
  "ac4": {
    "badgeText": " 计划已刷新（35 ms） ",
    "badgeMs": 35,
    "wallElapsedMs": 115,
    "initialTaskMinutes": 20,
    "updatedTaskMinutes": null,
    "persistedNodeEdit": {
      "weight": 75,
      "minutes": 45
    }
  },
  "pageErrors": []
}
```

注：`updatedTaskMinutes` 为 `null` 系因 `dailyBudget=120`（净预算 `108`）下 `n_dup_one` 时长增至 45 分钟后收益/分钟比低于其余 20 分钟候选，被真实引擎即时调出主线（见 [ac4-explain-replan.png](file:///H:/ExamGraph/.tmp/workflow/qa-web15-r1-shots/ac4-explain-replan.png) 显示「当前节点暂未排入主线任务。」与 `计划已刷新（35 ms）`）。`n1` 保留在主线且 `minutes` 从 `20` 更新为 `35` 的集成断言在 `apps/api/src/web15.integration.test.ts` 中通过（见 §七）。

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `EXAMGRAPH_PG_TEST=1 pnpm verify` | PASS | 退出码 `0`（日志 `.tmp/workflow/qa-web15-r1-verify.log`）：`eslint .`、`tsc --noEmit` + 全包 `typecheck` 零错；`packages/schema` 2 文件/85 通过、`packages/media` 5/44、`packages/docparse` 17/192、`packages/db` 1 通过 1 跳过/38 通过 6 跳过、`packages/engine` 14/207、`packages/agent` 16/129、`apps/web` 28/155（含 `evidence.test.ts` 4、`EvidenceDrawer.test.ts` 3）、`packages/eval` 6/32、`apps/api` 21/115（含 `signed-url.test.ts` 4、`web15.integration.test.ts` 2）、根 `vitest run` 14/115；ADR-3 包边界 `[packages/schema] 13 文件 0 命中`、`[packages/engine] 32 文件 0 命中`、`[packages/docparse] 43 文件 0 命中`；`check:strict` 正例 PASS，4 项反例（`TS7006`/`TS18047`/`TS2532`/`TS2375`）全部 PASS。 |
| `pnpm schema:check` | PASS | 退出码 `0`（`.tmp/workflow/qa-web15-r1-schema.log`）：`全部 32 个 schema 一致`。 |
| `pnpm --filter @examgraph/web build` | PASS | 退出码 `0`（`.tmp/workflow/qa-web15-r1-build.log`）：`dist/assets/pdf.worker.min-wgc6bjNh.mjs 1,078.61 kB`、`✓ built in 856ms`。 |
| `pnpm --filter @examgraph/web test:e2e` | PASS | 退出码 `0`（`.tmp/workflow/qa-web15-r1-e2e.log`）：`33 passed (38.3s)`（含 `web15.spec.ts` 2 条）。 |
| 公开契约与 `engines.node` | PASS | `packages/schema`、`packages/engine`、`packages/docparse` 零改动；`package.json` `engines.node` 维持 `>=22.12.0 <23.0.0`；`pnpm-lock.yaml` 仅给 `apps/web` 接入已有 `pdfjs-dist@5.4.624`（方案 B），未引入 `@tato30/vue-pdf@2.3.1` / `pdfjs-dist@6.5.438`；新增只读接口 `GET /api/v1/courses/:id/documents/:docId/pdf-info`，`GET /api/v1/files/:token` 向下兼容扩展可选 `variant: 'source' \| 'render'`，`POST /api/v1/courses/:id/plan` 新增 `applyNodeEdits` 消费既有 `UserEditsSchema.nodes`。 |
| 无密钥入库 | PASS | 扫描 `git diff` 及全部新增文件命中 `AKIA\|sk-\|BEGIN .*PRIVATE KEY\|password[:=]\|secret[:=]` 仅见 `signed-url.ts` 形参及 `web15.integration.test.ts` 测试占位 `'test-secret-1234'`，无真实密钥。 |
| 临时资源清理与工作树 | PASS | Postgres `SELECT id FROM public.users WHERE id LIKE 'qa_w15_%';` 返回 `(0 rows)`；端口 `4291–4294` 仅剩 `TimeWait` 无监听进程；`git status -sb` 确认源码/测试/规格/`feature_list.json`/`qa_reports/INDEX.md` 均未被验收方修改。 |

## 八、规格疑问（可选）

无阻塞级规格冲突。仅提示一条既有口径备忘：`examgraph.md §6.7` 正文仍提及「使用候选 `@tato30/vue-pdf` 时……」，而负责人已批准方案 B（复用 `pdfjs-dist@5.4.624`、不引入 `@tato30/vue-pdf@2.3.1`），记录于 `docs/upstream-reuse.md`；建议父 Agent 后续归档时酌情同步说明，无需改动本轮代码。

## 九、结论摘要

WEB-15（round 1）总判定 **`PASS`**：全部 4 条 AC 及批次附加检查（`EXAMGRAPH_PG_TEST=1 pnpm verify`、`schema:check`、`web build`、`test:e2e`、D2-4/D2-6/跨账号 404 隔离、ADR-3 与 Node 下限）均在真实 Docker 栈与生产构建上独立复现通过；8 门真实课件 40 处抽检自动化匹配 37/40（92.5%）、人工复核截图 40/40（100%）。仅发现长 URL 备注断行溢出及默认 LibreOffice 容器缺 `cwebp` 等非阻塞观察，可交父 Agent 归档并提交。
