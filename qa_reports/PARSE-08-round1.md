# 验收报告 · PARSE-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-08 |
| feature_title | PPTX → PDF 渲染链路：调 LibreOffice 容器、单并发锁、90 秒超时、内存上限，产物存对象存储供前端 pdf.js 渲染 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10 / T3** |
| 报告生成时间 | 2026-12-10 14:20 |
| 代码基线 | 独立 worktree `H:\ExamGraph\.worktrees\parse-08`，分支 `workspace/PARSE-08`，HEAD `a8aea80`（dev）＋未提交工作区变更（`apps/api/package.json`、`docker/Dockerfile.libreoffice`、`package.json`、`packages/docparse/src/index.ts`、`pnpm-lock.yaml` 已修改；`apps/api/src/workers/render.ts`、`apps/api/src/workers/render.test.ts`、`packages/docparse/src/render.ts`、`packages/docparse/src/__tests__/render.test.ts`、`scripts/parse08-render.ts` 新增未跟踪） |
| 验收方 | `qa-parse08-r1`（独立验收子 Agent，未参与实现） |
| 判定 | **FAIL** |

---

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 8 份互不相同的 PPTX 全部转换成功且每份 < 90 s、原生 PDF 旁路正常（技术行为达标），但 `check` 要求的「补**独立授权** PPTX 至 8 份」未达成：仓库内除 manifest 的 4 份真实课件外，只剩项目自生成合成夹具，无第 5 份起带独立授权的 PPTX |
| AC2 | PASS | 同时提交 5 个转换任务：实现自报信号量峰值 1；验收方用容器内 `/proc` 独立采样（44 次）观测到的最大同时作业目录数为 1，且采样到的 5 个 UUID 全部属于本次作业 |
| AC3 | PASS | 默认（实际）`RENDER_TIMEOUT_MS=90000` 配置下 90456 ms 触发 `timeout` 中止；本次临时目录 `dir=GONE`、无残留转换进程；超时后正常任务仍 `converted` |
| AC4 | PASS | 容器不可用时 `status=failed`、`pdfKey=null`、`diagnostics=[render_failed]`、`error.code=container_unavailable`、原文 144 页按同一引用原样返回、对象存储无产物、worker 产出 `pptx_render_failed` 可定位告警（worker 层；整条任务链按 AC 原文归 AGENT-07） |

> 总判定规则：任一 AC 为 FAIL → `FAIL`。AC2/AC3/AC4 与全部批次附加检查均通过；AC1 的失败点是**样本口径（独立授权）**，不是渲染实现缺陷。

---

## 三、通过 / 失败原因

### AC1 失败

- **期望**：`check` 原文「取 manifest 全部 PPTX 并补**独立授权** PPTX 至 8 份转换；另走全部原生 PDF 的旁路，不计入 8 次转换」，`evidence` 要求「8 份真实转换的耗时、非空产物和页尺寸」。
- **实际**：
  - manifest（`data/fixtures/pptx/manifest.json`）8 门课中只有 **4 份 PPTX**（computer-networks / probability / microeconomics / physiology），其余 4 门是 PDF。
  - 验收方已把转换份数补足到 **8 份互不相同的 PPTX**（sha256 去重后 `distinct=8`），8 份全部 `status=converted`、每份 1.8–7.6 s（远低于 90 s）、产物非空且带 `%PDF-` 头、页尺寸与页数均读出、`pageMap=identity`、原生 PDF 4 份全部 `native_pdf` 且未触发任何转换。
  - 但补足的 4 份是**项目自生成的合成夹具**（`minimal.pptx` / `out-of-order.pptx` / `mixed-shapes.pptx` / `notes-heavy.pptx`，由 `scripts/make-fixtures.ts` 生成，见 `docs/handoff.md` §九），**不是带独立授权的第三方课件**，仓库内也不存在此类文件。
- **已尝试的补样本途径（全部落空，如实记录）**：
  1. `data/fixtures/pptx/manifest.json`：仅 4 份 PPTX。
  2. 全仓 `**/*.pptx` 检索：13 个文件 = 4 份 manifest 真实课件 + 6 个合成夹具 + `data/samples/sample.pptx`（**与 `cjk-fonts.pptx` sha256 完全相同** `3E6842A4A8457C40`，不能计为不同样本）+ `docker/lo-healthcheck.pptx`（健康检查夹具）+ `.tmp/hidden-deck.pptx`（临时产物）。
  3. 用户附件目录 `c:\Users\lx8nb\.trae-cn\attachments\6b1a357148e04cc0f5a51390`：**目录不存在**。
  4. `docs/handoff.md` §九 记录的选样线索（Pat Morin 教材源文件、Jim Hefferon 教学页、近代史扫描件）：均未入库、无授权凭据，且非 PPTX 课件；验收方无权自行取得授权。
- **定位**：样本层（非代码）。`feature_list.json` PARSE-08 `acceptance[0].check`（约 418 行）与 `data/fixtures/pptx/manifest.json` 的 4 PPTX / 4 PDF 现状之间的缺口。
- **影响范围**：不影响渲染实现正确性；影响 PARSE-08 AC1 的可判定性与后续 PARSE-09 / PARSE-11 的真实样本回归矩阵（`docs/handoff.md` §九 已记录「8 门课现有 4 份 PPTX 和 4 份 PDF」）。
- **严重级别**：P1（验收口径未达成，阻断 PARSE-08 判 PASS；但实现侧无缺陷）。

### AC2 / AC3 / AC4 通过

- 全部由验收方亲自执行 `check` 描述的验证方式并原文留证（见「六、证据附录」）。
- AC2 的独立采样不依赖实现自报：验收方在容器内按 `/work/<uuid>` 正则扫描 `/proc/*/cmdline`，44 次采样中最大同时作业目录数为 1；批次墙钟 25204 ms（5 个任务串行），采样到的 5 个 UUID 全部属于本次 5 个作业，无历史残留进程。
- AC3 使用验收方自带阻塞桩（`/tmp/qa-blocking-soffice`，阻塞在 FIFO 上、不产生子进程），在**默认超时配置**（未传 `timeoutMs`，`RENDER_TIMEOUT_MS=90000`）下触发，90456 ms 中止；容器内 `dir=GONE`、`leftover_processes=0`；随后正常任务 `converted`。
- AC4 使用不存在的容器名 `qa-parse08-nonexistent-container`，并使用**全新 docId**（`ac4-fresh-doc`）以避免与 AC1 已成功写入的键冲突；渲染前后 `exists` 均为 `false`。

### 附加发现（不构成 AC 失败，但需处理）

| 编号 | 级别 | 现象 | 定位 |
|---|---|---|---|
| F1 | **P1（Windows 检出可用性）** | 派工单称专属容器 healthy，实际接手时为 **unhealthy**（`FailingStreak=55`），健康检查日志为 `exec /usr/local/bin/lo-healthcheck: no such file or directory`（ExitCode 255）。根因：worktree 检出 `core.autocrlf=true` 且 `.gitattributes` 只覆盖 `deploy/cron.d/*`，`docker/lo-healthcheck.sh` 被检出为 CRLF（接手时实测 CR 字节数 **100**，主仓库同文件为 **0**），容器内 `#!/bin/sh\r` 解释器不存在。验收方把该文件行尾归一为 LF 并重建容器后才 healthy | `docker/lo-healthcheck.sh`、`.gitattributes`、`docker/Dockerfile.libreoffice` |
| F2 | P2（规格/部署） | 「全局单并发信号量」是**进程级**（`export const globalRenderSemaphore = createSemaphore(1)`，模块级、无跨进程锁）。`examgraph.md` §10.3 同时写「worker 容器（同一镜像，不同命令，**可横向扩**）」与「LibreOffice 隔离：单独容器 + 单并发锁」——横向扩后多 worker 进程会并发驱动同一个 LibreOffice 容器，AC2 在生产拓扑下不成立 | `apps/api/src/workers/render.ts:112`；`examgraph.md` §10.3 |
| F3 | P2（卫生） | `scripts/parse08-render.ts:38` 硬编码开发默认凭据兜底（`S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` 缺失时回落到本地开发默认值，与 `.env.example` 中已公开的本地开发值一致，**非真实密钥**），建议缺失即报错 | `scripts/parse08-render.ts:34-39` |
| F4 | 需确认 | `packages/docparse/src/index.ts` 新增 22 行 PARSE-08 契约导出（additive，未删除/未改既有签名）；`packages/schema` 未改动、32 个 JSON Schema 与 Zod 完全一致。按 `AGENTS.md` §6.2「需要修改包导出须先确认」，请负责人确认该 additive 导出是否已在获批范围内 | `packages/docparse/src/index.ts:49-70` |

---

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 7 / Node 22.20.0 / pnpm 11；Docker 已运行
# 专属容器：examgraph-libreoffice-parse08（compose 项目 parse-08，镜像 parse-08-libreoffice:latest）
cd H:\ExamGraph\.worktrees\parse-08

# 0) 环境准备（非验收结论）：worktree 首次跑测试前需构建
pnpm build            # 实测 BUILD_EXIT=0

# 1) 批次附加检查
pnpm verify           # 实测 VERIFY_EXIT=0（lint/typecheck/test/check:boundaries/check:strict/--negative）
pnpm schema:check     # 实测 SCHEMA_CHECK_EXIT=0（32 个 schema 一致）

# 2) 容器资源上限与健康（AC 前置事实）
docker inspect examgraph-libreoffice-parse08 --format "Memory={{.HostConfig.Memory}} Health={{.State.Health.Status}}"

# 3) AC1（8 份互异 PPTX + 原生 PDF 旁路）与 AC3（90 s 超时）——验收方自写脚本，位于仓库之外
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\parse08-qa-r1\qa-parse08.ts
#   该脚本的 8 份输入（相对 worktree 根）：
#     data/fixtures/pptx/computer-networks/01-overview.pptx
#     data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx
#     data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx
#     data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx
#     data/fixtures/pptx/minimal.pptx
#     data/fixtures/pptx/out-of-order.pptx
#     data/fixtures/pptx/mixed-shapes.pptx
#     data/fixtures/pptx/notes-heavy.pptx
#   原生 PDF 旁路：data-structures / linear-algebra / jurisprudence / modern-history 四份 PDF

# 4) AC2（独立 /proc 采样）与 AC4（全新 docId）——验收方复核脚本
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\parse08-qa-r1\qa-parse08-recheck.ts

# 5) 开发方自带取证脚本（对照用，AC1 只有 4 份 PPTX）
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'; pnpm parse08:render
```

**复现稳定性**：AC1/AC2/AC3/AC4 均已实跑一次并全部按预期复现；AC3 的超时耗时在 90.0–90.5 s 区间（实测 90456 ms）。AC2 的独立采样对探针实现敏感——首版探针因自身 cmdline 含 `/work/` 而自匹配，已改为 UUID 正则后复测（见「六、证据附录 · 验收方取证设计缺陷」）。

**最小复现数据**：`data/fixtures/pptx/computer-networks/01-overview.pptx`（AC3 阻塞桩输入）、`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（位图）、不存在的容器名 `qa-parse08-nonexistent-container`（AC4）。

---

## 五、解决方案

**修复方案 A（推荐，样本侧）**

- 改动文件：`data/fixtures/pptx/manifest.json` + 新增 `data/fixtures/pptx/<slug>/` 4 份带 `license.md` 的独立授权 PPTX；同步 `scripts/track01-manifest.test.ts` 守卫与 `docs/handoff.md` §九。
- 改动内容：补 4 份**独立授权**（MIT / CC BY / Public Domain 等，逐份 `license.md` 记录来源与改编说明）的真实课件 PPTX，使可转换 PPTX 达到 8 份；随后按本报告「四、复现步骤」第 3 步重跑 AC1。
- 关键点：必须是**互不相同**的文件（本轮已踩到 `data/samples/sample.pptx` 与 `cjk-fonts.pptx` sha256 相同的坑）。
- 回归风险：新增样本会进入 `scripts/parse03-metrics.test.ts` / `scripts/parse07-real-samples.test.ts` / `scripts/track01-manifest.test.ts` 的统计分母，需同步核对阈值。
- 预计工作量：4–6 小时（含授权核对）。

**修复方案 B（改规格，需负责人裁决）**

- 改动文件：`feature_list.json` PARSE-08 `acceptance[0].check`（约 418 行）。
- 改动内容：把「补独立授权 PPTX 至 8 份」改为「取 manifest 全部 PPTX，并允许用仓库自有合成夹具补足至 8 份互异 PPTX」，同时在 `evidence` 中要求列出每份样本的来源类别。
- 依据：本轮已用 4 份真实课件 + 4 份合成夹具完成 8 次真实转换并全部达标，技术口径无缺口；缺的只是样本授权口径。
- 回归风险：规格放宽后，真实课件覆盖度仍只有 4 份，PARSE-09 / PARSE-11 的真实样本回归矩阵仍受限（`docs/handoff.md` §九已记录）。
- 预计工作量：0.5 小时（仅规格与本报告归档）。
- **若采纳方案 B，AC1 可基于本报告「六、证据附录 · AC1」的同一份证据直接改判 PASS，无需重跑。**

**附加发现的修复**

- F1（建议本轮内修）：在 `.gitattributes` 增加 `docker/*.sh text eol=lf`（或 `docker/** text eol=lf`），或在 `docker/Dockerfile.libreoffice` 的 `COPY lo-healthcheck.sh` 之后加 `RUN sed -i 's/\r$//' /usr/local/bin/lo-healthcheck`；回归风险：需在 Linux 与 Windows 检出各验证一次健康检查。
- F2：请负责人裁决「单并发锁」的作用域——若 worker 横向扩，需跨进程锁（pg advisory lock / 文件锁 / 队列单消费者）；若维持单 worker 进程，应在 §10.3 明确「LibreOffice 单并发以单 worker 进程为前提」。
- F3：把 `scripts/parse08-render.ts` 的凭据兜底改为缺失即报错（`throw`），保持密钥只走环境变量。
- F4：请确认 `packages/docparse` 的 additive 导出属获批范围。

**验收复跑清单**（修复后需重新执行的 AC）

- 方案 A：AC1 全量重跑；AC2/AC3/AC4 无需重跑（实现未变）。
- 方案 B：无需重跑（证据已具备）。
- F1 修复后：需在**全新 worktree 检出**上验证容器健康检查（避免再次被 CRLF 掩盖），并复跑 AC1–AC4 一次。

---

## 六、证据附录

> 说明：验收方首轮自写脚本存在两处**取证设计缺陷**（非实现缺陷），已修正并复测，详见本节末。下列各 AC 的命令与输出均为最终采用版本。

### AC1

**执行命令**

```powershell
cd H:\ExamGraph\.worktrees\parse-08
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\parse08-qa-r1\qa-parse08.ts
```

**真实输出**（原文，节选自该次运行的 AC1 段；完整日志 `…\command-execution\b656431506947b9f8b47bac3e2be6910\output.log`）

```text
== QA-PARSE08-R1 独立取证 ==
  容器=examgraph-libreoffice-parse08 课程前缀=qa-parse08-r1-1796882865072 RENDER_TIMEOUT_MS=90000

== AC1：8 份不同 PPTX 真实转换（每份 < 90 s）+ 原生 PDF 旁路 ==
  cn-01-overview [manifest 真实课件（MIT）] sha256=3cf3ebfe482be1c9 inBytes=2266482 status=converted durationMs=6871 pdfBytes=1745011 header=%PDF- pageCount=144 pageSize=780.009x540 layoutMismatch=false pageMap=identity(144->144) pdfKey=qa-parse08-r1-1796882865072/render/cn-01-overview.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  cn-01-overview 转换成功且耗时 < 90 s  durationMs=6871
  PASS  cn-01-overview 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=1745011 key=qa-parse08-r1-1796882865072/render/cn-01-overview.pdf
  PASS  cn-01-overview 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  prob-lecture-1-4 [manifest 真实课件（MIT）] sha256=9b537e7503a7c2d1 inBytes=1045253 status=converted durationMs=7634 pdfBytes=783102 header=%PDF- pageCount=39 pageSize=720x540 layoutMismatch=false pageMap=identity(39->39) pdfKey=qa-parse08-r1-1796882865072/render/prob-lecture-1-4.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  prob-lecture-1-4 转换成功且耗时 < 90 s  durationMs=7634
  PASS  prob-lecture-1-4 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=783102 key=qa-parse08-r1-1796882865072/render/prob-lecture-1-4.pdf
  PASS  prob-lecture-1-4 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  micro-friberg [manifest 真实课件（CC BY 4.0）] sha256=73f36e7e091b5675 inBytes=1645854 status=converted durationMs=2475 pdfBytes=691332 header=%PDF- pageCount=12 pageSize=960.009x540 layoutMismatch=false pageMap=identity(12->12) pdfKey=qa-parse08-r1-1796882865072/render/micro-friberg.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  micro-friberg 转换成功且耗时 < 90 s  durationMs=2475
  PASS  micro-friberg 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=691332 key=qa-parse08-r1-1796882865072/render/micro-friberg.pdf
  PASS  micro-friberg 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  phys-phyl142l [manifest 真实课件（CC BY 4.0）] sha256=4178a4fd9bb68375 inBytes=910740 status=converted durationMs=2499 pdfBytes=445903 header=%PDF- pageCount=13 pageSize=960.009x540 layoutMismatch=false pageMap=identity(13->13) pdfKey=qa-parse08-r1-1796882865072/render/phys-phyl142l.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  phys-phyl142l 转换成功且耗时 < 90 s  durationMs=2499
  PASS  phys-phyl142l 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=445903 key=qa-parse08-r1-1796882865072/render/phys-phyl142l.pdf
  PASS  phys-phyl142l 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  synth-minimal [仓库合成夹具（scripts/make-fixtures.ts 生成）] sha256=3670ec2e0ea101bf inBytes=7701 status=converted durationMs=1846 pdfBytes=17067 header=%PDF- pageCount=1 pageSize=960.009x540 layoutMismatch=false pageMap=identity(1->1) pdfKey=qa-parse08-r1-1796882865072/render/synth-minimal.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  synth-minimal 转换成功且耗时 < 90 s  durationMs=1846
  PASS  synth-minimal 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=17067 key=qa-parse08-r1-1796882865072/render/synth-minimal.pdf
  PASS  synth-minimal 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  synth-out-of-order [仓库合成夹具（scripts/make-fixtures.ts 生成）] sha256=bab55f8235af15b0 inBytes=7762 status=converted durationMs=1886 pdfBytes=10692 header=%PDF- pageCount=3 pageSize=960.009x540 layoutMismatch=false pageMap=identity(3->3) pdfKey=qa-parse08-r1-1796882865072/render/synth-out-of-order.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  synth-out-of-order 转换成功且耗时 < 90 s  durationMs=1886
  PASS  synth-out-of-order 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=10692 key=qa-parse08-r1-1796882865072/render/synth-out-of-order.pdf
  PASS  synth-out-of-order 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  synth-mixed-shapes [仓库合成夹具（scripts/make-fixtures.ts 生成）] sha256=ef0832cf4217f66b inBytes=9432 status=converted durationMs=1864 pdfBytes=26823 header=%PDF- pageCount=2 pageSize=960.009x540 layoutMismatch=false pageMap=identity(2->2) pdfKey=qa-parse08-r1-1796882865072/render/synth-mixed-shapes.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  synth-mixed-shapes 转换成功且耗时 < 90 s  durationMs=1864
  PASS  synth-mixed-shapes 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=26823 key=qa-parse08-r1-1796882865072/render/synth-mixed-shapes.pdf
  PASS  synth-mixed-shapes 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  synth-notes-heavy [仓库合成夹具（scripts/make-fixtures.ts 生成）] sha256=a5de8d9343cf9071 inBytes=11746 status=converted durationMs=1976 pdfBytes=21465 header=%PDF- pageCount=3 pageSize=960.009x540 layoutMismatch=false pageMap=identity(3->3) pdfKey=qa-parse08-r1-1796882865072/render/synth-notes-heavy.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  synth-notes-heavy 转换成功且耗时 < 90 s  durationMs=1976
  PASS  synth-notes-heavy 产物非空、%PDF- 头、键为 {courseId}/render/{docId}.pdf  bytes=21465 key=qa-parse08-r1-1796882865072/render/synth-notes-heavy.pdf
  PASS  synth-notes-heavy 可见页→渲染页映射可用且映射不入 DocPage  pageMap=identity
  PASS  8 份输入互不相同（sha256 去重后仍为 8）  distinct=8
  data-structures（原生 PDF）: status=native_pdf pdfKey=null 转换次数增量=0
  PASS  data-structures 原生 PDF 直接使用
  linear-algebra（原生 PDF）: status=native_pdf pdfKey=null 转换次数增量=0
  PASS  linear-algebra 原生 PDF 直接使用
  jurisprudence（原生 PDF）: status=native_pdf pdfKey=null 转换次数增量=0
  PASS  jurisprudence 原生 PDF 直接使用
  modern-history（原生 PDF）: status=native_pdf pdfKey=null 转换次数增量=0
  PASS  modern-history 原生 PDF 直接使用
  PASS  原生 PDF 旁路未触发任何转换  convertJobs=8
  本轮实际转换份数=8
```

**判定**：**FAIL**（技术行为全部达标：8 份互异 PPTX 均 `converted` 且 1.8–7.6 s < 90 s，产物非空带 `%PDF-` 头，页尺寸/页数读出，`pageMap=identity` 且映射未进入 `DocPage`（`DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks`），原生 PDF 4 份全部旁路且 `convertJobs` 未增加；但补足的 4 份为项目自生成合成夹具，不满足 `check` 的「独立授权」口径）。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph\.worktrees\parse-08
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\parse08-qa-r1\qa-parse08-recheck.ts
```

**真实输出**

```text
== QA-PARSE08-R1 复核（AC2 独立采样修正 + AC4 独立键）==
  容器=examgraph-libreoffice-parse08 课程前缀=qa-parse08-r1-recheck-1796883154522

== AC2：同时提交 5 个转换任务（UUID 正则探针，独立于实现自报）==
  并发提交=5 全部状态=converted,converted,converted,converted,converted 批次墙钟=25204 ms
  采样次数=44 采样到的最大同时作业目录数=1 采样到的不同作业 UUID 数=5
  实现记录的 jobId 数=5 采样 UUID 全部属于本次作业=true
  PASS  5 个任务全部转换成功  statuses=converted,converted,converted,converted,converted
  PASS  容器内独立采样：任一时刻最多 1 个作业目录在跑  maxSimultaneous=1
  PASS  采样到的 UUID 全部来自本次 5 个作业（无历史残留进程）  observed=5 jobIds=5
```

**判定**：**PASS**（同时提交 5 个任务，全部成功；容器内独立 `/proc` 采样 44 次，最大同时作业目录数 1；批次墙钟 25204 ms 与 5 个任务串行相符；采样 UUID 全部属于本次作业，说明无历史残留进程干扰）。

### AC3

**执行命令**

```powershell
cd H:\ExamGraph\.worktrees\parse-08
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\parse08-qa-r1\qa-parse08.ts
```

**真实输出**（原文，AC3 段）

```text
== AC3：默认（实际）90 s 超时配置下中止 + 清理临时目录 ==
  超时耗时=90456 ms  jobId=c802f62c-a515-4f86-be76-1883bb6ebe66  错误码=timeout
  错误消息=PPTX → PDF 转换超过 90000 ms 已终止
  容器内核验：dir=GONE | leftover_processes=0 | work_entries=12
  PASS  按默认 90 s 配置触发超时中止  elapsedMs=90456 code=timeout
  PASS  本次临时目录已清理
  PASS  无残留转换进程
  PASS  超时后正常任务仍可处理  status=converted
```

补充核查（`work_entries=12` 的构成，避免误判为泄漏）：

```text
work_entries=12
total 340
-rw-r--r--  1 root root 229581 05:26:54 bmp.png
-rw-r--r--  1 root root  60372 05:26:54 bmp.webp
-rwxr-xr-x  1 root root   7915 05:25:32 hidden-deck.pptx
drwxr-xr-x  4 root root  4096 05:26:34 probe-cmdline
drwxr-xr-x  2 root root  4096 05:25:34 probe-default
drwxr-xr-x  2 root root  4096 05:25:35 probe-explicit
drwxr-xr-x  3 root root  4096 05:25:32 probe-p1
drwxr-xr-x  3 root root  4096 05:25:34 probe-p2
drwxr-xr-x  4 root root  4096 05:25:46 t-01-overview
drwxr-xr-x  4 root root  4096 05:25:59 t-friberg-supply-and-demand
drwxr-xr-x  4 root root  4096 05:25:52 t-lecture-1-4-classical-model
drwxr-xr-x  4 root root  4096 05:26:01 t-phyl142l-heart-circulation
--- /work 是否还有 UUID 作业目录 ---
0
```

**判定**：**PASS**（默认 `RENDER_TIMEOUT_MS=90000` 下 90456 ms 触发 `timeout`；本次临时目录 `dir=GONE`；`leftover_processes=0`；随后正常任务 `converted`。`/work` 中剩余 12 项均为开发方早前探针产物（`probe-*` / `t-*` / `bmp.*` / `hidden-deck.pptx`），UUID 作业目录数为 0，无作业目录泄漏）。

### AC4

**执行命令**

```powershell
cd H:\ExamGraph\.worktrees\parse-08
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\parse08-qa-r1\qa-parse08-recheck.ts
```

**真实输出**

```text
== AC4：容器不可用（全新 docId，避免与成功产物键冲突）==
  [warn] LibreOffice 临时目录清理失败 {"event":"libreoffice_cleanup_failed","jobId":"b61576bf-fac6-4d0e-bf25-07071052a780","jobDir":"/work/b61576bf-fac6-4d0e-bf25-07071052a780","reason":"docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-nonexistent-container"}
  [warn] PPTX 渲染失败，仅交付原文证据 {"event":"pptx_render_failed","courseId":"qa-parse08-r1-recheck-1796883154522","docId":"ac4-fresh-doc","code":"container_unavailable","message":"LibreOffice 容器不可用：docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-nonexistent-container","durationMs":190}
  status=failed error={"code":"container_unavailable","message":"LibreOffice 容器不可用：docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-nonexistent-container"} diagnostics=[{"code":"render_failed","message":"LibreOffice 容器不可用：docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-nonexistent-container"}] pages=144 pdfKey=null 原文页同一引用=true 渲染前 exists=false 渲染后 exists=false
  PASS  状态为 failed 且没有可用 PDF
  PASS  产出 render_failed 诊断与稳定原因码  diag=render_failed code=container_unavailable
  PASS  原文页原样返回  pages=144
  PASS  失败渲染未在对象存储留下产物  before=false after=false
  PASS  worker 产出可定位告警（pptx_render_failed）  warns=2
```

**判定**：**PASS**（worker 层：告警可定位、原文 144 页按同一引用原样返回、无可用 PDF、对象存储无产物、输出符合既有契约。AC 原文注明「整条任务由 AGENT-07 验」，本轮按 worker 层判定，整条任务链不在本批范围）。

### 任务项（非 AC）：页位图按需生成与缓存

**执行命令**：同 AC1/AC3（`qa-parse08.ts` 末段）。

**真实输出**

```text
== 任务项：页位图按需生成与缓存 ==
  key=qa-parse08-r1-1796882865072/page/synth-notes-heavy/1.webp 首次 cached=false bytes=9470；二次 cached=true
  PASS  位图写入 {courseId}/page/{docId}/{n}.webp
  PASS  二次请求命中缓存
```

### 验收方取证设计缺陷（透明披露）

1. 首版 AC2 探针用 `case "$c" in */work/*)` 提取作业目录，**探针自身 `sh -c` 的 cmdline 含 `/work/`**，导致自匹配并误报「最大同时作业目录数=3 / 不同作业目录数=11」。改为 `grep -Eo "/work/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" | sort -u` 后复测为 1 / 5（见 AC2）。
2. 首版 AC4 用 `docId=cn-01-overview` 检查「对象存储没有该次渲染产物」，而该键在 AC1 已成功写入，`exists=true` 属**验收方键冲突**，非实现缺陷。改用全新 `docId=ac4-fresh-doc` 复测，`before=false after=false`（见 AC4）。
3. 首版 8 份集合含 `data/samples/sample.pptx`，其 sha256 与 `cjk-fonts.pptx` 相同（`3E6842A4A8457C40`），实际只有 7 份互异；已替换为 `minimal.pptx` / `out-of-order.pptx` 并由 `distinct=8` 断言守护。

---

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（退出码 0） | `pnpm build` → `BUILD_EXIT=0`；`pnpm verify` → `VERIFY_EXIT=0`。完整日志：`…\command-execution\f50cbab4074c7989de012e8fd7b05c4b\output.log` |
| `pnpm schema:export && pnpm schema:check` | **PASS**（退出码 0） | 本批未改 Zod（`git status` 中 `packages/schema` 无变更），按 `AGENTS.md` §4 非必需；仍执行 `pnpm schema:check` → `全部 32 个 schema 一致`、`SCHEMA_CHECK_EXIT=0` |
| 本 feature 的公开契约 | **PASS（附 1 项待确认）** | `packages/schema` 未改动；`packages/docparse/src/index.ts` 仅**新增** PARSE-08 契约导出（additive，无删除/无改签名）；未新增任何 HTTP 路由（`apps/api/src/server.ts` 无 `render` 引用）；`renderDocument` / `createLibreOfficeChannel` / `ensurePageBitmap` 目前仅被 worker 自身与单测引用，**尚未接入队列/管线**（与 AC4「整条任务由 AGENT-07 验」一致）；`DocPage` 未新增 `pageMap` 字段（实测 `DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks`）。待确认项见 F4 |
| 无密钥入库 | **PASS（附 1 项卫生建议）** | 新增/改动文件中无真实密钥；`scripts/parse08-render.ts:38` 有开发默认值兜底，与 `.env.example` 中已公开的本地开发值一致（`Select-String .env.example -Pattern 'examgraph_dev' -Quiet` → `True`）；`.gitignore` 忽略 `.env` / `.env.local` / `.env.*.local`。建议见 F3 |
| ADR-3 包边界 | **PASS** | `check:boundaries`：`[packages/schema] 扫描 13 个源文件，命中 0 处`、`[packages/engine] 扫描 2 个源文件，命中 0 处`、`[packages/docparse] 扫描 30 个源文件，命中 0 处`、`合计：45 个文件，0 处违规（允许范围：0）`；`packages/docparse/src/render.ts` 只 import `@examgraph/schema` 类型与相对模块，无 `node:*` |
| 容器资源上限（task 要求 2 GB） | **PASS** | `docker inspect examgraph-libreoffice-parse08 --format "Memory={{.HostConfig.Memory}} MemorySwap={{.HostConfig.MemorySwap}} …"` → `Memory=2147483648 MemorySwap=4294967296 NanoCpus=0 Image=parse-08-libreoffice Health=healthy` |
| 容器健康检查（Windows 检出） | **FAIL（附加发现 F1）** | 接手时 `{"Status":"unhealthy","FailingStreak":55,…,"ExitCode":255,"Output":"exec /usr/local/bin/lo-healthcheck: no such file or directory\n"}`；`git config core.autocrlf` → `true`；`git check-attr text eol -- docker/lo-healthcheck.sh` → `text: unspecified` / `eol: unspecified`；接手时 worktree 该文件 CR 字节数 `100`、主仓库同文件 `0`；`.gitattributes` 仅 `deploy/cron.d/* text eol=lf` |
| 验收方写入范围披露 | 已披露 | 验收方为使容器恢复 healthy，把 `docker/lo-healthcheck.sh` 行尾由 CRLF 归一为 LF（**内容未变**：`git hash-object --path=docker/lo-healthcheck.sh docker/lo-healthcheck.sh` = `cb447abb0ccb2f9828ace295bcf281569b1253e1` = `git rev-parse :docker/lo-healthcheck.sh`，`git diff -- docker/lo-healthcheck.sh` 为空；`git status` 仍显示 ` M` 系 `core.autocrlf=true` 下的行尾状态），随后用**已存在**的 `.tmp/compose.parse08.yml`（创建时间 13:25:07，早于本会话；`.gitignore:15:.tmp/`）重建专属容器。除此之外未修改任何源码、测试断言或规格；未停止/删除 `examgraph-libreoffice`、`examgraph-postgres`、`examgraph-silo`、`examgraph-silo-init`（仅对 `examgraph-libreoffice` 做只读 `docker inspect`） |
| 开发方自带取证脚本（对照，不作为任一 AC 的判定证据） | 通过 | `$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'; pnpm parse08:render`（退出码 0，日志 `…\command-execution\6cdfec543c47756cbd857fadea8a3e00\output.log`）末行 `转换任务总数=12  信号量峰值=1` / `全部通过`；该脚本 AC1 只转换 manifest 的 4 份 PPTX，并在输出中自述「实际转换份数=4（AC1 的 8 份口径本轮未达成…）」 |

**`pnpm verify` 关键阶段原文**

```text
BUILD_EXIT=0
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
$ pnpm -r test && vitest run
$ tsx scripts/check-boundaries.ts
$ tsx scripts/check-strict.ts
$ tsx scripts/check-strict.ts "--negative"
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/engine test:  Test Files  1 passed (1)
packages/docparse test:  ✓ src/__tests__/render.test.ts (16 tests) 101ms
packages/docparse test:  Test Files  11 passed (11)
packages/docparse test:       Tests  133 passed (133)
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
apps/web test:  Test Files  1 passed (1)
packages/agent test:  Test Files  1 passed (1)
packages/eval test:  Test Files  1 passed (1)
apps/api test:  ✓ src/workers/render.test.ts (12 tests) 225ms
apps/api test:  Test Files  5 passed (5)
apps/api test:       Tests  27 passed (27)
 Test Files  5 passed (5)
      Tests  50 passed (50)
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 2 个源文件，命中 0 处
[packages/docparse] 扫描 30 个源文件，命中 0 处
合计：45 个文件，0 处违规（允许范围：0）
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
VERIFY_EXIT=0
```

---

## 八、规格疑问

1. **AC1 的「独立授权」口径与仓库样本现状冲突**
   - 疑问：`feature_list.json` PARSE-08 `acceptance[0].check` 要求「补独立授权 PPTX 至 8 份」，但 `data/fixtures/pptx/manifest.json` 现为 4 PPTX / 4 PDF，仓库内不存在第 5 份起带独立授权的 PPTX（`docs/handoff.md` §九已记录同一事实）。
   - 建议：二选一——(A) 补 4 份带 `license.md` 的独立授权 PPTX 入 manifest 后重跑 AC1；(B) 修订 `check` 文本，明确允许仓库自有合成夹具计入 8 份（此时 AC1 可基于本报告证据直接改判 PASS）。
   - 需裁决方：项目负责人。

2. **「全局单并发锁」的作用域与 §10.3 的横向扩冲突**
   - 疑问：`examgraph.md` §10.3 同时要求「worker 容器…可横向扩」与「LibreOffice 隔离：单独容器 + 单并发锁」；实现侧 `globalRenderSemaphore` 为**进程级**（`apps/api/src/workers/render.ts:112`），多 worker 进程/多副本会并发驱动同一 LibreOffice 容器，AC2 在生产拓扑下不成立。
   - 建议：明确「单并发以单 worker 进程为前提」，或引入跨进程锁（pg advisory lock / 文件锁 / 队列单消费者）。
   - 需裁决方：项目负责人。

3. **AC4 的判定边界**
   - 疑问：AC4 `check` 原文「整条任务由 AGENT-07 验」。本轮按 worker 层（告警 / 原文可用 / 无可用 PDF / 契约）判定 PASS；worker 目前尚未接入队列与管线（`renderDocument` 仅被 worker 与单测引用）。
   - 建议：AGENT-07 验收时需补「队列任务失败后下游阶段仍能消费原文」的端到端证据。
   - 需裁决方：项目负责人（与 AGENT-07 排期协调）。

---

## 九、结论摘要

PARSE-08 round 1 总判定 **FAIL**：AC2（并发串行，含容器内独立 `/proc` 采样）、AC3（默认 90 s 超时中止 + 目录与进程清理）、AC4（容器不可用可诊断且原文原样返回）均 PASS，`pnpm verify`、`schema:check`、ADR-3 边界、容器 2 GB 内存上限、公开契约与密钥检查全部通过。AC1 的技术行为达标（8 份互异 PPTX 全部 < 90 s 转换成功、原生 PDF 旁路正常），但 `check` 要求的「独立授权 PPTX」补充口径无法在现有样本下达成，需负责人裁决「补样本」或「修订 check 文本」。另发现两项需处理：Windows 检出下 `docker/lo-healthcheck.sh` 的 CRLF 会让 LibreOffice 容器健康检查永久失败（验收方已临时归一化行尾并重建容器，且未改动文件内容），以及单并发信号量为进程级、与 §10.3 的 worker 横向扩存在冲突。
