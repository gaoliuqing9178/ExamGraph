# 验收报告 · PARSE-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-08 |
| feature_title | PPTX → PDF 的渲染链路：调 LibreOffice 容器、单并发锁、90 秒超时、内存上限，产物存对象存储供前端 pdf.js 渲染 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-11 / T3** |
| 报告生成时间 | 2026-12-11 19:13 |
| 代码基线 | 独立 worktree `H:\ExamGraph\.worktrees\parse-08`，分支 `workspace/PARSE-08`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15` ＋ 当前未提交工作区变更（`.gitattributes`、`apps/api/package.json`、`data/fixtures/pptx/manifest.json`、`docker/Dockerfile.libreoffice`、`docker/lo-healthcheck.sh`、`package.json`、`packages/docparse/src/index.ts`、`pnpm-lock.yaml` 修改；`apps/api/src/workers/{render.ts,render.test.ts,render-lock.ts,render-lock.test.ts}`、4 个补充 PPTX 样本目录、`packages/docparse/src/render.ts`、`packages/docparse/src/__tests__/render.test.ts`、`qa_reports/PARSE-08-round1.md`、`scripts/parse08-render.ts`、`scripts/parse08-samples.test.ts` 新增未跟踪） |
| 验收方 | `qa-parse08-r2`（独立验收子 Agent，未参与实现） |
| 判定 | **PASS** |

---

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 8 份互异且具独立授权的真实 PPTX（`manifest.samples` 4 份 + `manifest.supplementalPptx` 4 份，sha256 去重为 8，逐份核实内嵌/站点授权与 ≤5 MB）全部转换成功且耗时 2.66–9.47 s（远低于 90 s），产物非空且带 `%PDF-` 头，页数与页尺寸有效，`layoutMismatch` 写回且 D2-6 映射不入 `DocPage`；4 份原生 PDF 全部旁路且未计入转换次数（见「六、证据附录 · AC1」） |
| AC2 | **PASS** | 跨 3 个独立 OS 进程共提交 9 个真实转换任务（含 `proc-A` 单进程 5 并发，3 进程时间窗真实重叠 6701 ms）：合并日志最大并发 1；容器内独立 `/proc` UUID 采样 59 次观测到最大同时作业数为 1、全部 9 个 UUID 归属本次作业；Postgres `pg_locks` 实测 advisory lock 持有者峰值 1 且结束后清零；持锁子进程被 `SIGKILL` 强杀后 1 ms 内自动释放并可重获（见「六、证据附录 · AC2」） |
| AC3 | **PASS** | 未传自定义超时，按默认 `RENDER_TIMEOUT_MS=90000` 配置用含子进程的阻塞桩触发超时中止（90748 ms，`code=timeout`）；容器内本次 `/work/<jobId>` 目录 `GONE`、`/work` UUID 目录数 0、父子阻塞进程 `leftover_processes=0`、Postgres 锁计数 0；随后正常任务 3105 ms 立即 `converted`（见「六、证据附录 · AC3」） |
| AC4 | **PASS** | 令容器不可用（不存在的容器名 + 全新 `courseId`/`docId`）：`status=failed`、`pdfKey=null`、`error.code=container_unavailable`、`diagnostics=[{code:"render_failed",...}]`、worker 产出可定位告警 `pptx_render_failed`、原文 26 页 135 块按同一引用原样保留且全部通过 `DocPageSchema` 校验、对象存储渲染前后均无产物；跨进程锁异常时亦优雅降级保原文（worker 层，整条任务按 AC 原文由 AGENT-07 验；见「六、证据附录 · AC4」） |

> 总判定规则：AC1–AC4 全部为 `PASS`，且全部批次附加检查与 round 1 F1–F4 复验均通过 → **`PASS`**。

---

## 三、通过 / 失败原因

全部 AC（AC1–AC4）、任务项与 round 1 遗留项（FAIL 点及 F1–F4）均已达成：

1. **round 1 AC1 FAIL 闭环（方案 A）**：`data/fixtures/pptx/manifest.json` 保留 TRACK-01 原有 8 门课（4 PPTX + 4 PDF），新增 `supplementalPptx` 4 份独立授权真实课件（CDC Public Domain ×2、Charles University CC BY 4.0 ×1、NPS Public Domain ×1），均 ≤5 MB、与原有 4 份 PPTX 共计 8 份且 sha256 去重后仍为 8。验收方独立解包 4 份新增 PPTX 核对 `docProps/core.xml` 作者、第 1 页内嵌许可声明（CDC 两份均含 Public Domain 原文；`web-applications` 第 1 页含 CC BY 4.0 原文及 `http://creativecommons.org/licenses/by/4.0/` 超链接）与 SHA-256，均与各自 `license.md` 完全一致。
2. **round 1 F1 闭环（Windows 检出 CRLF 致健康检查失败）**：`.gitattributes` 已补充 `docker/*.sh text eol=lf`（`git ls-files --eol -- docker/lo-healthcheck.sh` 实测 `i/lf w/lf attr/text eol=lf`，本地 CR 字节数为 0）；`docker/Dockerfile.libreoffice` 镜像层已增加 `sed -i 's/\r$//' /usr/local/bin/lo-healthcheck && chmod +x /usr/local/bin/lo-healthcheck` 双重兜底；容器内 `/usr/local/bin/lo-healthcheck` 实测 `bytes=3880 CR_count=0`，`examgraph-libreoffice-parse08` 连续健康检查 `ExitCode=0`（`Health=healthy FailingStreak=0`）。
3. **round 1 F2 闭环（跨进程单并发锁）**：新增 `apps/api/src/workers/render-lock.ts` 基于 Postgres 会话级 advisory lock（`RENDER_LOCK_KEY=808001`）实现跨进程互斥，`createLibreOfficeChannel` 强制要求传入 `lock` 且锁覆盖转换与清理全过程；单进程 5 并发 + 3 进程跨进程并发实测容器侧与日志侧峰值均为 1，且持锁进程 `SIGKILL` 后锁随会话立即释放。
4. **round 1 F3 闭环（脚本凭据兜底移除）**：`scripts/parse08-render.ts` 已改用 `requireEnv()`，缺失 `S3_ENDPOINT` / `DATABASE_URL` / `S3_SECRET_ACCESS_KEY` 均立即抛错（退出码 1），全量新增/修改代码密钥扫描 0 命中。
5. **round 1 F4 核验（包导出与公开契约）**：`packages/docparse/src/index.ts` 的 22 行 PARSE-08 additive 导出已经负责人确认属获批范围；`packages/schema` 无改动，32 份 JSON Schema 与 Zod 一致；`apps/api/src/server.ts` 未改动；ADR-3 包边界 0 违规。
6. **任务项核验**：容器内存上限实测 `2147483648`（2 GB）；隐藏页 PPTX 经真实 LibreOffice 转换验证 `ExportHiddenSlides=false` 生效（3 页含 1 隐藏页 → 输出 2 页 PDF，D2-6 `pageMap=identity(2->2)`，映射未入 `DocPage`）；页位图按需生成写入 `{courseId}/page/{docId}/{n}.webp`（合法 `RIFF/WEBP`），二次请求 `cached=true` 且不再调用容器。

---

## 四、复现步骤

> 以下每步均可在 `H:\ExamGraph\.worktrees\parse-08` 下直接复制执行（验收方 5 个独立脚本均位于仓库外临时目录 `C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\`）。

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm 11；Docker 已运行
# 容器：examgraph-postgres (5432)、examgraph-silo (9000/9001)、examgraph-libreoffice-parse08 (2 GB, healthy)
Set-Location 'H:\ExamGraph\.worktrees\parse-08'

# 1) 批次附加检查：全仓校验与 32 份 Schema 一致性
pnpm verify
pnpm schema:check

# 2) 容器内存上限、健康检查、F1 属性与 F3 缺环境变量报错核验
docker inspect examgraph-libreoffice-parse08 --format 'Memory={{.HostConfig.Memory}} MemorySwap={{.HostConfig.MemorySwap}} Image={{.Config.Image}} Health={{.State.Health.Status}} FailingStreak={{.State.Health.FailingStreak}}'
git ls-files --eol -- docker/lo-healthcheck.sh
docker exec examgraph-libreoffice-parse08 /usr/local/bin/lo-healthcheck
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\verify-samples.ts

# 3) AC1 独立验收（8 份独立授权 PPTX 真实转换 + 4 份原生 PDF 旁路 + 隐藏页 D2-6 + 页位图缓存）
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac1.ts

# 4) AC2 独立验收（单进程 5 并发 + 3 进程跨进程并发 + 容器 /proc 采样 + PG pg_locks + SIGKILL 释放）
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac2.ts

# 5) AC3 独立验收（默认 90s 超时配置 + 父/子阻塞桩进程与临时目录清理 + 锁释放 + 正常任务恢复）
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac3.ts

# 6) AC4 独立验收（容器不可用 + 全新 docId + 原文 DocPageSchema 校验 + 对象存储无残留 + 锁异常边界）
pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac4.ts
```

**复现稳定性**：AC1、AC2、AC3、AC4 与全部附加检查均实测一次且 100% 通过（每次必现）；AC3 在默认 `RENDER_TIMEOUT_MS=90000` 下耗时 90748 ms 稳定触发中止。

**最小复现数据**：
- AC1：`data/fixtures/pptx/manifest.json` 全部 4 份 `samples` PPTX + 4 份 `supplementalPptx` PPTX + 4 份原生 PDF
- AC2：上述 5 份真实 PPTX（`microeconomics`、`physiology`、`web-applications`、`pacific-war-history`、`probability`）
- AC3：`data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx` + 容器内临时父/子阻塞桩（测毕已删除）
- AC4：`data/fixtures/pptx/web-applications/03-web-applications.pptx` + 不存在的容器名 `qa-parse08-r2-nonexistent-container`

---

## 五、解决方案

**本轮验收已全部通过（PASS），无阻断性缺陷，无需修复即可进入归档与按 feature 提交阶段。**

**非阻断加固建议（可选，供后续迭代参考）**
- 改动文件：`apps/api/src/workers/render-lock.ts`（约第 103–118、184–197 行）与 `apps/api/src/workers/render-lock.test.ts`（第 192 行）
- 改动内容：在 `createPgRenderLock` 的 `PgLockClient.release(destroy?: boolean)` 中，当 `pg_advisory_unlock` 抛出异常（但连接本身尚未断开）时，调用底层 `client.release(true)` 主动销毁该连接而非放回连接池复用，避免极端 SQL 异常场景下 advisory lock 在池化连接复用期间短暂残留至会话结束。
- 回归风险：低；只需同步更新 `render-lock.test.ts` 中针对「解锁失败后池化复用」的断言语义。
- 验收复跑清单：本轮无需复跑；若后续实施上述加固，仅需复跑 `pnpm --filter @examgraph/api test -- render-lock` 及 AC2 跨进程锁用例。

**提交前仓库卫生提示（非阻断）**
- `git status` 中 `docker/lo-healthcheck.sh` 虽 `git diff` 为空且 `git ls-files --eol` 为 `i/lf w/lf attr/text eol=lf`，但在 `core.autocrlf=true` 的 worktree 下暂存区前仍显示 ` M`；提交 PARSE-08 时 `git add` 会将其归一为 LF 索引状态，无需修改文件内容。

---

## 六、证据附录

> 每条 AC 均由独立脚本单独执行并原文粘贴 stdout/stderr，无任何输出复用。

### AC1

**执行命令**

```powershell
Set-Location 'H:\ExamGraph\.worktrees\parse-08'; $env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'; pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac1.ts; Write-Output "AC1_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
== QA-PARSE08-R2 · AC1 独立验收 ==
  container=examgraph-libreoffice-parse08 courseId=qa-parse08-r2-ac1-1796987290889 pptxCount=8 nativePdfCount=4
  computer-networks [manifest.samples | MIT] sha256=3cf3ebfe482be1c9 inBytes=2266482 status=converted durationMs=8647 pdfBytes=1745011 header=%PDF- visiblePages=144 hiddenSlides=0 pdfPages=144 pageSize=780.009x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/computer-networks.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  computer-networks 转换成功且耗时 < 90s  durationMs=8647
  PASS  computer-networks 产物非空、%PDF- 头、存储键正确  bytes=1745011
  PASS  computer-networks D2-6 映射可用且映射不入 DocPage  map=identity(144->144)
  probability [manifest.samples | MIT] sha256=9b537e7503a7c2d1 inBytes=1045253 status=converted durationMs=9466 pdfBytes=783102 header=%PDF- visiblePages=39 hiddenSlides=0 pdfPages=39 pageSize=720x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/probability.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  probability 转换成功且耗时 < 90s  durationMs=9466
  PASS  probability 产物非空、%PDF- 头、存储键正确  bytes=783102
  PASS  probability D2-6 映射可用且映射不入 DocPage  map=identity(39->39)
  microeconomics [manifest.samples | CC BY 4.0] sha256=73f36e7e091b5675 inBytes=1645854 status=converted durationMs=3000 pdfBytes=691332 header=%PDF- visiblePages=12 hiddenSlides=0 pdfPages=12 pageSize=960.009x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/microeconomics.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  microeconomics 转换成功且耗时 < 90s  durationMs=3000
  PASS  microeconomics 产物非空、%PDF- 头、存储键正确  bytes=691332
  PASS  microeconomics D2-6 映射可用且映射不入 DocPage  map=identity(12->12)
  physiology [manifest.samples | CC BY 4.0] sha256=4178a4fd9bb68375 inBytes=910740 status=converted durationMs=3042 pdfBytes=445903 header=%PDF- visiblePages=13 hiddenSlides=0 pdfPages=13 pageSize=960.009x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/physiology.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  physiology 转换成功且耗时 < 90s  durationMs=3042
  PASS  physiology 产物非空、%PDF- 头、存储键正确  bytes=445903
  PASS  physiology D2-6 映射可用且映射不入 DocPage  map=identity(13->13)
  public-health-prevention-effectiveness [manifest.supplementalPptx | Public Domain] sha256=e5c8de6c218cacfc inBytes=3654152 status=converted durationMs=4062 pdfBytes=1242453 header=%PDF- visiblePages=40 hiddenSlides=0 pdfPages=40 pageSize=720x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/public-health-prevention-effectiveness.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  public-health-prevention-effectiveness 转换成功且耗时 < 90s  durationMs=4062
  PASS  public-health-prevention-effectiveness 产物非空、%PDF- 头、存储键正确  bytes=1242453
  PASS  public-health-prevention-effectiveness D2-6 映射可用且映射不入 DocPage  map=identity(40->40)
  public-health-surveillance [manifest.supplementalPptx | Public Domain] sha256=8e08272a7ecc4d41 inBytes=4163290 status=converted durationMs=5358 pdfBytes=1463297 header=%PDF- visiblePages=58 hiddenSlides=0 pdfPages=58 pageSize=720x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/public-health-surveillance.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  public-health-surveillance 转换成功且耗时 < 90s  durationMs=5358
  PASS  public-health-surveillance 产物非空、%PDF- 头、存储键正确  bytes=1463297
  PASS  public-health-surveillance D2-6 映射可用且映射不入 DocPage  map=identity(58->58)
  web-applications [manifest.supplementalPptx | CC BY 4.0] sha256=5256a77798360634 inBytes=1542877 status=converted durationMs=2800 pdfBytes=526280 header=%PDF- visiblePages=26 hiddenSlides=0 pdfPages=26 pageSize=960.009x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/web-applications.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  web-applications 转换成功且耗时 < 90s  durationMs=2800
  PASS  web-applications 产物非空、%PDF- 头、存储键正确  bytes=526280
  PASS  web-applications D2-6 映射可用且映射不入 DocPage  map=identity(26->26)
  pacific-war-history [manifest.supplementalPptx | Public Domain] sha256=5fdd8d5cfd574c8c inBytes=689443 status=converted durationMs=2661 pdfBytes=669669 header=%PDF- visiblePages=20 hiddenSlides=0 pdfPages=20 pageSize=720x540 layoutMismatch=false pageMap=identity pdfKey=qa-parse08-r2-ac1-1796987290889/render/pacific-war-history.pdf DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks
  PASS  pacific-war-history 转换成功且耗时 < 90s  durationMs=2661
  PASS  pacific-war-history 产物非空、%PDF- 头、存储键正确  bytes=669669
  PASS  pacific-war-history D2-6 映射可用且映射不入 DocPage  map=identity(20->20)
  PASS  8 份独立授权 PPTX 互不相同（sha256 去重）  distinct=8
  PASS  CourseGraph.docs[].layoutMismatch 写回全部 8 份文档  count=8
  [native_pdf] data-structures: status=native_pdf pdfKey=null deltaConvertJobs=0
  PASS  data-structures 原生 PDF 旁路直接使用
  [native_pdf] linear-algebra: status=native_pdf pdfKey=null deltaConvertJobs=0
  PASS  linear-algebra 原生 PDF 旁路直接使用
  [native_pdf] jurisprudence: status=native_pdf pdfKey=null deltaConvertJobs=0
  PASS  jurisprudence 原生 PDF 旁路直接使用
  [native_pdf] modern-history: status=native_pdf pdfKey=null deltaConvertJobs=0
  PASS  modern-history 原生 PDF 旁路直接使用
  PASS  原生 PDF 旁路未触发任何转换（总转换数仍为 8）  convertJobs=8

== 任务项核验：隐藏页 D2-6 真实转换 + 页位图按需生成与缓存 ==
  hidden-deck: totalSlides=3 hidden=1 visible=2 pdfPages=2 pageMap={"kind":"identity","visiblePages":2,"pdfPages":2}
  PASS  真实 LibreOffice 不导出隐藏页，D2-6 映射为 identity(2->2)
  pageBitmap key=qa-parse08-r2-ac1-1796987290889/page/pacific-war-history/1.webp first.cached=false bytes=104256 header=RIFF/WEBP second.cached=true bitmapJobs(1st->2nd)=1->1
  PASS  页位图写入 {courseId}/page/{docId}/{n}.webp 且为合法 WebP
  PASS  页位图二次命中缓存且未再次调用容器

AC1_ALL_PASS=true
AC1_EXIT=0
```

**判定**：**PASS**

---

### AC2

**执行命令**

```powershell
Set-Location 'H:\ExamGraph\.worktrees\parse-08'; $env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'; pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac2.ts; Write-Output "AC2_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
== QA-PARSE08-R2 · AC2 独立验收（跨进程 + 单进程并发串行化）==
  [proc-A] pid=85808 exit=0 jobs=5 statuses=converted,converted,converted,converted,converted window=28614ms
  [proc-B] pid=78736 exit=0 jobs=2 statuses=converted,converted window=6701ms
  [proc-C] pid=84800 exit=0 jobs=2 statuses=converted,converted window=34402ms
  totalJobs=9 wallMs=35107 triProcessOverlapMs=6701 logMaxConcurrency=1 maxLockWaitMs=28355 containerProcSamples=59 containerMaxSimultaneous=1 observedUUIDs=9 foreignUUIDs=0 pgLockObserved=true pgLockMaxHolders=1 pgLocksAfter=0
  PASS  3 个独立进程共 9 个任务（含 proc-A 单进程 5 并发）全部 converted
  PASS  3 个进程时间窗真实重叠（跨进程并发压力存在）  overlapMs=6701
  PASS  跨进程合并日志最大并发为 1  logPeak=1
  PASS  容器 /proc 独立采样任一时刻最多 1 个作业目录在跑  samples=59 max=1
  PASS  容器采样 UUID 全部属于本次 3 进程作业  foreign=0
  PASS  Postgres advisory lock 确实被持有且最大持有者为 1、结束后无泄漏

== F2 崩溃安全核验：持锁子进程 SIGKILL 后锁随 PG 会话自动释放 ==
  locksWhileHeld=1 blockedWhileHeld=true acquireAfterSIGKILL=1ms locksAfterRelease=0
  PASS  持锁期间其他进程被阻塞
  PASS  持锁进程被 SIGKILL 后锁自动释放并可立即重获

AC2_ALL_PASS=true
AC2_EXIT=0
```

**判定**：**PASS**

---

### AC3

**执行命令**

```powershell
Set-Location 'H:\ExamGraph\.worktrees\parse-08'; $env:LIBREOFFICE_CONTAINER='examgraph-libreoffice-parse08'; pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac3.ts; Write-Output "AC3_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
== QA-PARSE08-R2 · AC3 独立验收（默认 90000ms 超时中止 + 子进程/临时目录清理）==
  configuredTimeoutMs=90000 elapsedMs=90748 jobId=551b5de4-c074-46d3-a349-093a1cc80b43 errCode=timeout
  errMsg=PPTX → PDF 转换超过 90000 ms 已终止
  containerProbe=dir=GONE | leftover_processes=0 | work_uuid_dirs=0 | pgLocksAfterTimeout=0
  recoveryTask: status=converted durationMs=3105 pageCount=12 pdfKey=qa-parse08-r2-ac3-1796987504561/render/ac3-recovery.pdf
  PASS  默认 90s 配置生效且超时中止  timeoutMs=90000 elapsedMs=90748 code=timeout
  PASS  本次临时目录已彻底清理
  PASS  阻塞父/子进程全部清理无残留
  PASS  超时后跨进程锁已释放
  PASS  超时后正常转换任务可立即恢复处理

AC3_ALL_PASS=true
AC3_EXIT=0
```

**判定**：**PASS**

---

### AC4

**执行命令**

```powershell
Set-Location 'H:\ExamGraph\.worktrees\parse-08'; pnpm exec tsx C:\Users\lx8nb\AppData\Local\Temp\qa-parse08-r2\ac4.ts; Write-Output "AC4_EXIT=$LASTEXITCODE"
```

**真实输出**

```text
== QA-PARSE08-R2 · AC4 独立验收（容器不可用故障可诊断 + 原文完整保留）==
  [warn] LibreOffice 临时目录清理失败 {"event":"libreoffice_cleanup_failed","jobId":"76225bdf-4e3e-4041-bb4a-ab6c65d3835b","jobDir":"/work/76225bdf-4e3e-4041-bb4a-ab6c65d3835b","reason":"docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-r2-nonexistent-container"}
  [warn] PPTX 渲染失败，仅交付原文证据 {"event":"pptx_render_failed","courseId":"qa-parse08-r2-ac4-1796987278116","docId":"ac4-web-apps-fresh","code":"container_unavailable","message":"LibreOffice 容器不可用：docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-r2-nonexistent-container","durationMs":189}
  status=failed pdfKey=null error={"code":"container_unavailable","message":"LibreOffice 容器不可用：docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-r2-nonexistent-container"} diagnostics=[{"code":"render_failed","message":"LibreOffice 容器不可用：docker exec 失败（退出码 1）：Error response from daemon: No such container: qa-parse08-r2-nonexistent-container"}]
  pages=26 sameRef=true totalBlocks=135 schemaValidPages=26/26 sampleText="Web Applications Fundamentals"
  storageExistsBefore=false storageExistsAfter=false warnCount=2
  [lock-unavailable] status=failed pdfKey=null error={"code":"conversion_failed","message":"无法取得渲染锁：connect ECONNREFUSED 127.0.0.1:59999"} samePagesRef=true warns=1
  PASS  状态为 failed 且无可用 PDF
  PASS  诊断为 render_failed 且原因码为 container_unavailable
  PASS  worker 产出可定位告警（含 event/courseId/docId/code/message/durationMs）
  PASS  原文页按原引用完整保留，全部通过 DocPageSchema 校验且含可查文本块  pages=26 blocks=135
  PASS  对象存储渲染前后均无产物
  PASS  附加边界：跨进程锁异常时亦优雅降级且保留原文

AC4_ALL_PASS=true
AC4_EXIT=0
```

**判定**：**PASS**

---

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（退出码 0） | `eslint .` 0 错；`typecheck` 9/9 包通过；全仓 32 个测试文件、378 条测试全部通过（含 `packages/docparse/src/__tests__/render.test.ts` 16 条、`apps/api/src/workers/render.test.ts` 17 条、`apps/api/src/workers/render-lock.test.ts` 10 条、`scripts/parse08-samples.test.ts` 23 条、`scripts/track01-manifest.test.ts` 27 条）；ADR-3 边界 45 个文件 0 违规；strict 正例与 4 个反例探针全过（原文见下） |
| `pnpm schema:check` | **PASS**（退出码 0） | `全部 32 个 schema 一致`，`SCHEMA_CHECK_EXIT=0`；`git diff -- packages/schema` 为空 |
| 公开契约（含 F4） | **PASS** | `packages/schema` 未改动；`packages/docparse/src/index.ts` 仅新增 22 行 PARSE-08 additive 导出（已获负责人 F4 裁决批准）；`apps/api/src/server.ts` 无新增路由；`DocPage` 未新增映射字段（实测 `DocPageKeys=docId,page,kind,width,height,hasTextLayer,blocks`） |
| 无密钥入库（含 F3） | **PASS** | 新增/改动文件密钥模式扫描 `SECRET_HITS=0`；无环境变量运行 `pnpm parse08:render` 依次测缺 `S3_ENDPOINT`（`NO_ENV_EXIT=1`）、缺 `DATABASE_URL`（`NO_DB_EXIT=1`）、缺 `S3_SECRET_ACCESS_KEY`（`NO_SECRET_EXIT=1`），均立即抛出 `缺少环境变量 ...` |
| ADR-3 包边界 | **PASS** | `packages/schema` 13 文件 / `packages/engine` 2 文件 / `packages/docparse` 30 文件，合计 45 文件 0 处违规 |
| 容器内存上限（2 GB） | **PASS** | `docker inspect examgraph-libreoffice-parse08` → `Memory=2147483648 MemorySwap=4294967296 Image=parse-08-libreoffice Health=healthy FailingStreak=0` |
| F1（CRLF / 健康检查） | **PASS** | `.gitattributes` 含 `docker/*.sh text eol=lf`；`git ls-files --eol -- docker/lo-healthcheck.sh` → `i/lf w/lf attr/text eol=lf`；工作区 `CR_count=0`；容器镜像历史含 `RUN /bin/sh -c sed -i 's/\r$//' /usr/local/bin/lo-healthcheck && chmod +x /usr/local/bin/lo-healthcheck`；容器内 `/usr/local/bin/lo-healthcheck` 实测 `bytes=3880 CR_count=0`；直跑健康检查输出 `ok (ink=0.0282 repeat=0.0484 rows=186)`、`HEALTHCHECK_EXIT=0` |
| 4 份补充样本授权与唯一性 | **PASS** | `verify-samples.ts` 独立解包核对：8 份 PPTX 均 ≤5 MB、`manifest.bytes` 与磁盘一致、`distinct_sha256=8`；4 份新增 PPTX 的 SHA-256、作者、CDC 首页 Public Domain 声明与 Charles University 首页 CC BY 4.0 原文及超链接 `http://creativecommons.org/licenses/by/4.0/` 均与各自 `license.md` 完全一致（原文见下） |
| 仓库只读边界核对 | **PASS** | 验收全过程仅向仓库写入本报告 `qa_reports/PARSE-08-round2.md`；未修改任何源码、测试断言、配置、脚本或规格文件；未停止或删除任何既有容器 |

### 附加检查关键原文

**1. `pnpm verify` 与 `pnpm schema:check`**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck: Done
packages/engine typecheck: Done
packages/media typecheck: Done
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck: Done
$ pnpm -r test && vitest run
packages/schema test:  Test Files  2 passed (2) | Tests  81 passed (81)
packages/engine test:  Test Files  1 passed (1) | Tests  1 passed (1)
packages/docparse test:  ✓ src/__tests__/render.test.ts (16 tests) 132ms
packages/docparse test:  Test Files  11 passed (11) | Tests  133 passed (133)
packages/media test:  Test Files  1 passed (1) | Tests  1 passed (1)
apps/web test:  Test Files  1 passed (1) | Tests  1 passed (1)
packages/db test:  Test Files  2 passed (2) | Tests  44 passed (44)
packages/eval test:  Test Files  1 passed (1) | Tests  1 passed (1)
packages/agent test:  Test Files  1 passed (1) | Tests  1 passed (1)
apps/api test:  ✓ src/workers/render-lock.test.ts (10 tests) 156ms
apps/api test:  ✓ src/workers/render.test.ts (17 tests) 341ms
apps/api test:  Test Files  6 passed (6) | Tests  42 passed (42)
 ✓ scripts/track01-manifest.test.ts (27 tests) 11ms
 ✓ scripts/parse08-samples.test.ts (23 tests) 26ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 45ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 2604ms
 ✓ scripts/parse03-metrics.test.ts (1 test) 3376ms
 ✓ scripts/parse07-real-samples.test.ts (1 test) 3477ms
 Test Files  6 passed (6) | Tests  73 passed (73)
$ tsx scripts/check-boundaries.ts
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 2 个源文件，命中 0 处
[packages/docparse] 扫描 30 个源文件，命中 0 处
合计：45 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
VERIFY_EXIT=0
$ tsx scripts/export-json-schema.ts --check
全部 32 个 schema 一致
SCHEMA_CHECK_EXIT=0
```

**2. F1 容器健康检查与 4 份补充样本独立解包核验（`verify-samples.ts`）**

```text
== F1 容器内脚本字节核验 ==
  /usr/local/bin/lo-healthcheck bytes=3880 CR_count=0

== 样本清单核验 ==
  samples.pptx=4 supplementalPptx=4 totalPptx=8 nativePdf=4
  [computer-networks] bytes=2266482 (manifest=2266482, <=5MB=true) sha256=3cf3ebfe482be1c9... shaInLicense=false license="MIT" creator="920" lastMod="simon" slide1PD=false slide1CC=false slide1CCLink=none
  [probability] bytes=1045253 (manifest=1045253, <=5MB=true) sha256=9b537e7503a7c2d1... shaInLicense=false license="MIT" creator="朱雯" lastMod="Administrator" slide1PD=false slide1CC=false slide1CCLink=none
  [microeconomics] bytes=1645854 (manifest=1645854, <=5MB=true) sha256=73f36e7e091b5675... shaInLicense=true license="CC BY 4.0" creator="Richard Friberg (source) and ExamGraph (adaptation)" lastMod="Steve Canny" slide1PD=false slide1CC=false slide1CCLink=https://creativecommons.org/licenses/by/4.0/
  [physiology] bytes=910740 (manifest=910740, <=5MB=true) sha256=4178a4fd9bb68375... shaInLicense=true license="CC BY 4.0" creator="ExamGraph (adaptation); Sheryl Shook and Marissa Sumida (course source); Servier Medical Art (illustrations)" lastMod="Steve Canny" slide1PD=false slide1CC=false slide1CCLink=none
  [public-health-prevention-effectiveness] bytes=3654152 (manifest=3654152, <=5MB=true) sha256=e5c8de6c218cacfc... shaInLicense=true license="Public Domain" creator="CDC User" lastMod="Opitz, Bruno (CDC/PHIC/OD) (CTR)" slide1PD=true slide1CC=false slide1CCLink=none
  [public-health-surveillance] bytes=4163290 (manifest=4163290, <=5MB=true) sha256=8e08272a7ecc4d41... shaInLicense=true license="Public Domain" creator="Richard C. Dicker" lastMod="Opitz, Bruno (CDC/PHIC/OD) (CTR)" slide1PD=true slide1CC=false slide1CCLink=none
  [web-applications] bytes=1542877 (manifest=1542877, <=5MB=true) sha256=5256a77798360634... shaInLicense=true license="CC BY 4.0" creator="Petr Škoda" lastMod="Petr Škoda" slide1PD=false slide1CC=true slide1CCLink=http://creativecommons.org/licenses/by/4.0/
  [pacific-war-history] bytes=689443 (manifest=689443, <=5MB=true) sha256=5fdd8d5cfd574c8c... shaInLicense=true license="Public Domain" creator="Jennifer Mummart" lastMod="JZapanta" slide1PD=false slide1CC=false slide1CCLink=none
  distinct_sha256=8 (expected=8)
VERIFY_SAMPLES_EXIT=0
```

**3. F3 缺失环境变量即报错实测**

```text
Error: 缺少环境变量 S3_ENDPOINT（本地写入 .env.local，参考 .env.example）
NO_ENV_EXIT=1
Error: 缺少环境变量 DATABASE_URL（本地写入 .env.local，参考 .env.example）
NO_DB_EXIT=1
Error: 缺少环境变量 S3_SECRET_ACCESS_KEY（本地写入 .env.local，参考 .env.example）
NO_SECRET_EXIT=1
SECRET_HITS=0
```

---

## 八、规格疑问（可选）

- 本轮未发现新的规格冲突。round 1 提出的 AC1 样本口径、F2 跨进程锁与 F4 包导出均已按负责人裁决闭环；AC4 注明「整条任务由 AGENT-07 验」，后续在 AGENT-07 验收时需补齐队列/管线端到端降级证据。

---

## 九、结论摘要

PARSE-08 round 2 总判定 **`PASS`**：AC1（8 份互异独立授权真实 PPTX 全量转换 < 90 s + 4 份原生 PDF 旁路 + 隐藏页 D2-6 映射 + 页位图缓存）、AC2（单进程 5 并发 + 3 进程跨进程 Postgres advisory lock 串行化 + 容器 `/proc` 独立采样最大同时作业数 1 + `SIGKILL` 自动释放）、AC3（默认 90 s 超时中止 + 父/子阻塞进程与临时目录彻底清理 + 锁释放 + 正常任务恢复）、AC4（容器不可用可诊断且原文 26 页 135 块原样保留）全部通过。`pnpm verify`（378 条测试）、`pnpm schema:check`（32 份一致）、ADR-3 边界、2 GB 容器内存上限以及 round 1 的 F1–F4 全部复验通过，可归档本报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 后提交。
