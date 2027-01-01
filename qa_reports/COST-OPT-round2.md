# 验收报告 · COST-OPT

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | COST-OPT |
| feature_title | 成本控制、阶段推理策略、调用前预算、S3 紧凑渲染、诊断透传、S2 超大单章护栏、HTTP 401/402/403 fail-fast 与本地 Tesseract OCR 适配器（清单外专项） |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-30 / 清单外专项（COST-OPT round 2）** |
| 报告生成时间 | 2026-12-30 22:44 |
| 代码基线 | `HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 43 个冻结待审文件（`.tmp/workflow/qa02-freeze/manifest.json`，`bundleSha256=4c97236b03ed5fc12a23b87951696ae2c0b10f6c1f29044a71476a0c28b96ef4`，另附 10 份证据产物） |
| 验收方 | `QA-QA02-COSTOPT-R2`（独立验收子代理，全程零付费外部 LLM 调用） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `apps/api`、`packages/agent`、`scripts` 无 `32768`/`65536`/`minTokens` 统一下限；`DEFAULT_STAGE_THINKING_POLICY` 满足 `S2/S3/S4/S8/S9_generate='off'`、`S9_verify='high'`、`default='off'` 且不含 `'max'`，支持局部覆盖；`.tmp/workflow/s4-opt/summary.json` 与 `s3-opt/calls.jsonl` 佐证关闭 S3/S4 默认 thinking；详见 §六 AC1。 |
| AC2 | PASS | `finish_reason='length'` 立即抛 `OUTPUT_TRUNCATED` 无 JSON 修复重发；`SharedAttemptBudget` 共享物理调用上限；`PreCallBudget` 原子预占、total/completion 独立、`reasoningTokens` 不重复累加、未知 usage 单列并保留保守预占；`releaseUnused()` 已修复 round 1 P3，组合预算回滚时退还 `callsAttempted`（独立探针 `b1.callsAttempted=0`）；详见 §六 AC2。 |
| AC3 | PASS | `packages/docparse`、`packages/agent/prompts/s3_v1.md` 及 `buildChapterExtractionInput` 函数体未改；`s3_v2` 紧凑渲染、`s2-skeleton.ts` `splitOversizedChapters` 护栏（60p+/45p+ 按间距 ≥10 页候选或 25p 切块）及 `HTTP 401/402/403` fail-fast 全部实跑通过（含 `s1-pdf-ingest`、`gate01` PG 集成与 401/402/403 独立探针）；详见 §六 AC3。 |
| AC4 | PASS | `diagnosticStepKey` 并发隔离、账本按父阶段聚合、绝不进入供应商请求体（独立探针与单测双验）；`ingest.ts` 接入可选本地 Tesseract `pdfOcrAdapter`（传 `null` 或 `OCR_DISABLE=1` 禁用，零新增 npm 依赖，零外部云调用）；`tesseract-ocr.test.ts` 第 1 页实样本 OCR 通过；`qa02-smoke-8-courses.ts` 默认 `graph-smoke` 且 `calls.jsonl` 无 prompt/response/thinking 正文；详见 §六 AC4。 |

> 批次附加检查（同基线 `pnpm verify`、`pnpm schema:check`、Postgres 全量 `@examgraph/api` 测试、`pnpm -r build`、43 文件无密钥扫描、ADR-3 包边界 88/0 与验收前后 `manifest.json` 核对）全部通过，原文归档见 [QA-02-round1.md](file:///H:/ExamGraph/qa_reports/QA-02-round1.md) §七。

## 三、通过 / 失败原因

全部 AC 达成，无 P0/P1 阻断项。以下记录 4 条不阻断本轮 PASS 的实测观察（证伪检查发现的次要瑕疵）：

1. **P3 标签残留（`apps/api/src/server.ts:360`）**：`const s4ReasoningEffort = stageEffortOverrides.S4 ?? 'high';` 未同步 `DEFAULT_STAGE_THINKING_POLICY.S4`（现为 `'off'`）。实际发往供应商的请求由 `resolveStageEffort` 解析为 `'off'`，但未设置环境变量时 `modelLabels.S4` 仍可能打印 `:high:`。
2. **P3 覆盖缺口（`s8-lecture.ts:746`、`s9-quiz.ts:574,604`）**：`s2/s3/s4` 已接入 `isFatalUpstreamError(error)` 对 `HTTP 401/402/403` fail-fast，但 `s8-lecture.ts` 与 `s9-quiz.ts` 的 `catch` 块尚未调用 `isFatalUpstreamError`，上游计费/鉴权失败在 S8/S9 会被降级或跳过而非立即上抛。AC3 指定范围（`s2/s3/s4/client`、`s1-pdf-ingest`、`gate01`）已全部满足。
3. **P3 平台回退与注释不一致（`apps/api/src/adapters/tesseract-ocr.ts:116-123,132`）**：`resolveTesseractBinary()` 在非 Windows 且未设 `TESSERACT_BIN` 时直接返回 `null`（不探测 `PATH` 中的 `tesseract`）；第 132 行注释提及“同文档按字节哈希复用容器临时 PDF”，但实现仍逐页 `docker cp` 并在 `finally` 删除。均不影响本机 Win11 行为与安全清理。
4. **P3 过程插曲记录**：验收途中 `pnpm exec tsx -e` 含 top-level `await` 的一次性命令曾挂起，已终止并改写为 scratch 目录的 `async function main()` 脚本 `probe-costopt.ts` 正常完成（退出码 0）。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3 / Postgres localhost:15432
Set-Location H:\ExamGraph

# 1. 基线与保护路径核对
git rev-parse HEAD
git diff HEAD -- packages/schema packages/docparse packages/agent/prompts/s3_v1.md data/presets/tcpip-routing-2026/graph.json scripts/agent03-pair.ts qa_reports/GATE-01-round1.md qa_reports/GATE-01-round2.md qa_reports/GATE-01-round3.md

# 2. AC1：全局下限检索 + 默认策略单测
Select-String -Path (Get-ChildItem -Path apps/api,packages/agent,scripts -Recurse -File | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\dist\\' } | Select-Object -ExpandProperty FullName) -Pattern '32768|65536|minTokens'
pnpm --filter @examgraph/agent exec vitest run src/llm/cost-control.test.ts --reporter=verbose

# 3. AC2/AC3/AC4：双预算回滚、HTTP 401/402/403 fail-fast 与诊断键不泄出探针
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity-cli\brain\311a8b3f-fb35-40bc-8c73-0a245b443234\scratch\probe-costopt.ts'

# 4. AC3：阶段与 client 单测 + s3-nodes.ts 保护核查
git diff HEAD -- packages/agent/src/stages/s3-nodes.ts
pnpm --filter @examgraph/agent exec vitest run src/stages/s2-skeleton.test.ts src/stages/s3-nodes.test.ts src/stages/s4-edges.test.ts src/llm/client.test.ts --reporter=verbose

# 5. AC3/AC4：Postgres 支撑的 @examgraph/api 集成（含 s1-pdf-ingest、gate01、tesseract-ocr 实样本）
$env:EXAMGRAPH_PG_TEST='1'
$env:EXAMGRAPH_TEST_DATABASE_URL='postgresql://examgraph:examgraph_dev@localhost:15432/examgraph'
pnpm --filter @examgraph/api exec vitest run --reporter=verbose

# 6. 附加检查：独立无并发校验与构建
pnpm verify
pnpm schema:check
pnpm -r build
```

**复现稳定性**：上述命令在当前冻结基线上每次必现（注意不要将 `pnpm verify` 与 `pnpm -r build` 并发执行；沙盒如报 `fs.realpath.native EPERM`，需在宿主环境运行 `pnpm`/`vitest`）。

**最小复现数据**：`data/fixtures/pptx/data-structures/exam-papers-p1-6.pdf`（OCR 第 1 页）、`data/fixtures/pptx/modern-history/outline-notes.pdf`（S1 PDF + 402 fail-fast）、`.tmp/workflow/s4-opt/summary.json`、`.tmp/workflow/s3-opt/calls.jsonl`。

## 五、解决方案

本轮全部 AC 判定为 `PASS`，无需阻断性返工。以下为针对 §三 四条 P3 观察项的可选后续清理方案：

**可选清理方案 A（同步 `server.ts` 阶段标签默认值，P3）**
- 改动文件：`apps/api/src/server.ts:360`
- 改动内容：引入 `DEFAULT_STAGE_THINKING_POLICY`，将 `const s4ReasoningEffort = stageEffortOverrides.S4 ?? 'high';` 改为 `const s4ReasoningEffort = stageEffortOverrides.S4 ?? DEFAULT_STAGE_THINKING_POLICY.S4;`。
- 回归风险：极低，仅影响诊断标签文本 `modelLabels.S4`。
- 预计工作量：5 分钟；复跑 `COST-OPT AC1` 与 `pnpm verify`。

**可选清理方案 B（补齐 S8/S9 fatal upstream fail-fast 与 Tesseract Linux PATH/注释，P3）**
- 改动文件：`packages/agent/src/stages/s8-lecture.ts:746`、`packages/agent/src/stages/s9-quiz.ts:574,604`、`apps/api/src/adapters/tesseract-ocr.ts:116-132`
- 改动内容：S8/S9 `catch` 补 `if (options.signal?.aborted === true || isFatalUpstreamError(error)) throw error;`；`resolveTesseractBinary()` 在非 Windows 环境若需自动启用可补 `which tesseract` 或明确文档限定 `TESSERACT_BIN`；更正 line 132 缓存注释或按文档字节哈希实现复用。
- 回归风险：低；需复跑 `s8-lecture.test.ts`、`s9-quiz.test.ts`、`tesseract-ocr.test.ts` 与 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令**

```powershell
Select-String -Path (Get-ChildItem -Path apps/api,packages/agent,scripts -Recurse -File | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\dist\\' } | Select-Object -ExpandProperty FullName) -Pattern '32768|65536|minTokens' | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }
Select-String -Path (Get-ChildItem -Path apps/api,packages/agent,scripts -Recurse -File | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\dist\\' } | Select-Object -ExpandProperty FullName) -Pattern 'DEFAULT_STAGE_THINKING_POLICY|DEEPSEEK_REASONING_EFFORT|S3_PROMPT_VERSION|s4ReasoningEffort|maxTokens' | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }
pnpm --filter @examgraph/agent exec vitest run src/llm/cost-control.test.ts --reporter=verbose
```

**真实输出**

检索原文（`32768|65536|minTokens` 为空，仅见 `SEARCH_32K_64K_DONE`）：

```text
SEARCH_32K_64K_DONE
H:\ExamGraph\apps\api\src\server.ts:351: const globalEffortOverride = parseEffort(process.env['DEEPSEEK_REASONING_EFFORT']);
H:\ExamGraph\apps\api\src\server.ts:360: const s4ReasoningEffort = stageEffortOverrides.S4 ?? 'high';
H:\ExamGraph\apps\api\src\server.ts:427: S4: `${providerId}:${s4Model}${providerId === 'deepseek' ? `:${s4ReasoningEffort}` : ''}:${s4CrossMode}`,
H:\ExamGraph\packages\agent\src\llm\policy.ts:18: export const DEFAULT_STAGE_THINKING_POLICY: Readonly<StageThinkingPolicy> = Object.freeze({
H:\ExamGraph\packages\agent\src\llm\policy.ts:34: ...DEFAULT_STAGE_THINKING_POLICY,
H:\ExamGraph\packages\agent\src\llm\provider.ts:50: max_tokens: r.maxTokens,
H:\ExamGraph\packages\agent\src\stages\s2-skeleton.ts:404: maxTokens: 2048,
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:27: export const S3_PROMPT_VERSION = 's3_v2';
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:332: maxTokens: 4096,
H:\ExamGraph\packages\agent\src\stages\s4-edges.ts:450: maxTokens: S4_MAX_TOKENS,
H:\ExamGraph\packages\agent\src\stages\s4-edges.ts:637: maxTokens: S4_MAX_TOKENS,
H:\ExamGraph\packages\agent\src\stages\s8-lecture.ts:739: maxTokens: 4096,
H:\ExamGraph\packages\agent\src\stages\s8-lecture.ts:786: maxTokens: 4096,
H:\ExamGraph\packages\agent\src\stages\s8-lecture.ts:843: maxTokens: 2048,
H:\ExamGraph\packages\agent\src\stages\s9-quiz.ts:567: maxTokens: 2048,
H:\ExamGraph\packages\agent\src\stages\s9-quiz.ts:597: maxTokens: 1024,
H:\ExamGraph\packages\agent\src\stages\s11-diagram.ts:552: maxTokens: 4096,
```

策略源码核验（`packages/agent/src/llm/policy.ts:18-26`）：

```ts
export const DEFAULT_STAGE_THINKING_POLICY: Readonly<StageThinkingPolicy> = Object.freeze({
  S2: 'off',
  S3: 'off',
  S4: 'off',
  S8: 'off',
  S9_generate: 'off',
  S9_verify: 'high',
  default: 'off',
});
```

`cost-control.test.ts` 策略与保留 `max_tokens` 用例输出（完整 10/10 见下）：

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/llm/cost-control.test.ts > Cost control · stage thinking policy & payload preservation > 按阶段分配默认 thinking effort，且 max 不在默认配置中 2ms
 ✓ src/llm/cost-control.test.ts > Cost control · stage thinking policy & payload preservation > DeepSeek provider 保留阶段自身 max_tokens（不抬升到 32k/64k）并解析 finish_reason 与 reasoning_tokens 22ms
 ✓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > finish_reason=length 立即抛 OUTPUT_TRUNCATED 且不做同参数 JSON 修复重发 2ms
 ✓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > S3 单章遇 OUTPUT_TRUNCATED 停止重复重试并显式标记 pending 4ms
 ✓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > 网络重试、JSON 修复与外层重试共享物理调用上限 1ms
 ✓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 默认工程预算阈值与方案一致 0ms
 ✓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 并发请求调用前原子预占：超预算的请求绝不发往供应商 34ms
 ✓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > total 上限与 completion 上限各自独立生效，且 reasoningTokens 不重复计入 totalTokens 1ms
 ✓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 未返回 usage 的失败调用单列 unknownUsageCalls 且保留保守预占（不填 0） 1ms
 ✓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > diagnosticStepKey 并发隔离、重试保留、账本仍按父阶段聚合且不进入供应商请求体 45ms

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  21:40:36
   Duration  574ms (import 47%, tests 27%, transform 25%, worker 1%)
```

历史对照证据核查（`.tmp/workflow/s4-opt/summary.json` 与 `.tmp/workflow/s3-opt/calls.jsonl`，零正文泄漏）：
- `s4-opt/summary.json`：`callsAttempted=8, unknownUsageCalls=0, totalTokens=48849 (prompt=27050, completion=21799, reasoning=14966)`；`la:ch2/la:cross/jp:ch1/jp:cross` 的 `effort=off` 4/4 `finishReason="stop", schemaOk=true`；而 `effort=low` 有 3/4（`la:cross`/`jp:ch1`/`jp:cross`）`finishReason="length", reasoningTokens=4096, schemaOk=false`。
- `s3-opt/calls.jsonl`：4 行均无 `prompt/system/user/messages/response/text/content/thinking` 键（`s3OptCount=4 forbidden=[]`）；`modern-history` `effort=off` 为 `stop, 14/14 nodes, 88/88 refs`，`effort=high` 为 `length, reasoningTokens=8192, nodeCount=0`；`physiology` `effort=off` 为 `stop, 5/5 nodes, 11/13 noteRefs`，`effort=high` 为 `stop, 6/6 nodes, 12/13 noteRefs`。

**判定**：`PASS`

### AC2

**执行命令**

```powershell
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity-cli\brain\311a8b3f-fb35-40bc-8c73-0a245b443234\scratch\probe-costopt.ts'
```

**真实输出**

双预算回滚独立探针输出（`b1=10000` 放行、`b2=100` 拒绝，`b1.releaseUnused()` 退还 `callsAttempted` 与预占 token）：

```text
DUAL_ROLLBACK: {"err":"Error: TOKEN_BUDGET_EXCEEDED","calls":0,"b1":{"promptTokens":0,"completionTokens":0,"reasoningTokens":0,"totalTokens":0,"reservedTotalTokens":0,"reservedCompletionTokens":0,"unresolvedReservedTotalTokens":0,"unresolvedReservedCompletionTokens":0,"unknownUsageCalls":0,"callsAttempted":0,"callsBlocked":0},"b2":{"promptTokens":0,"completionTokens":0,"reasoningTokens":0,"totalTokens":0,"reservedTotalTokens":0,"reservedCompletionTokens":0,"unresolvedReservedTotalTokens":0,"unresolvedReservedCompletionTokens":0,"unknownUsageCalls":0,"callsAttempted":0,"callsBlocked":1}}
```

源码核验（`packages/agent/src/llm/budget.ts:132-141` 与 `client.ts:185-199,421-424`）：

```ts
  releaseUnused(reservation: BudgetReservation): void {
    if (reservation.settled) return;
    reservation.settled = true;
    this.attempted = Math.max(0, this.attempted - 1);
    this.inFlightTotal = Math.max(
      0,
      this.inFlightTotal - (reservation.promptTokens + reservation.completionTokens),
    );
    this.inFlightCompletion = Math.max(0, this.inFlightCompletion - reservation.completionTokens);
  }
```

- `client.ts:421-424`：`result.finishReason === 'length'` 记录 `truncated` 后立即抛 `ModelFailure('OUTPUT_TRUNCATED')`，不进入 `json_repair` 或网络重试。
- `budget.ts:88-129`：`reserve()` 同步无 `await` 原子预占，`maxTotalTokens` 与 `maxCompletionTokens` 各自独立判定；`settle()` 仅按 `actual.promptTokens + actual.completionTokens` 计入 `totalTokens`（`reasoningTokens` 单列明细不重复相加），无 `actual` 时转入 `unresolvedTotal`/`unresolvedCompletion` 并递增 `unknownCalls`。

**判定**：`PASS`

### AC3

**执行命令**

```powershell
git diff HEAD -- packages/schema packages/docparse packages/agent/prompts/s3_v1.md data/presets/tcpip-routing-2026/graph.json scripts/agent03-pair.ts qa_reports/GATE-01-round1.md qa_reports/GATE-01-round2.md qa_reports/GATE-01-round3.md
git diff HEAD -- packages/agent/src/stages/s3-nodes.ts | Select-String -Pattern 'buildChapterExtractionInput|buildCompactChapterExtractionInput|S3_PROMPT_VERSION|S3_PROMPT_FILE|isFatalUpstreamError|isNonRetryableOutputError|CHAPTER_MAX_PHYSICAL_CALLS|@@' -Context 0,3 | ForEach-Object { $_.Line }
pnpm --filter @examgraph/agent exec vitest run src/stages/s2-skeleton.test.ts src/stages/s3-nodes.test.ts src/stages/s4-edges.test.ts src/llm/client.test.ts --reporter=verbose
```

**真实输出**

保护路径 `git diff` 为空（`PROTECTED_DIFF_DONE` 前无差异行），且 `s3-nodes.ts` `buildChapterExtractionInput` 函数体零改动（差异从 `return { chapterId: chapter.id, text, refs };` 之后开始新增 `buildCompactChapterExtractionInput`）：

```text
@@ -14,13 +14,20 @@ import { buildExtractionSegments, renderExtractionInput } from '@examgraph/docpa
+  isFatalUpstreamError,
+  isNonRetryableOutputError,
-export const S3_PROMPT_VERSION = 's3_v1';
-const S3_PROMPT_FILE = 's3_v1.md';
+export const S3_PROMPT_VERSION = 's3_v2';
+const S3_PROMPT_FILE = 's3_v2.md';
+const CHAPTER_MAX_PHYSICAL_CALLS = 4;
@@ -135,6 +142,70 @@ export function buildChapterExtractionInput(
+ * 紧凑版 S3 章节抽取渲染（仅用于 S3 模型请求，不改变 `buildChapterExtractionInput` 与 `packages/docparse`）：
+export function buildCompactChapterExtractionInput(
-  const extraction = buildChapterExtractionInput(chapter, input.pages);
+  const extraction = buildCompactChapterExtractionInput(chapter, input.pages);
+  const attemptBudget: SharedAttemptBudget = { used: 0, max: CHAPTER_MAX_PHYSICAL_CALLS };
+      if (options.signal?.aborted || isFatalUpstreamError(error)) throw error;
+      if (isNonRetryableOutputError(error)) break;
```

阶段与 client 单测原文：

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > 规则候选来自 title 块、页码与分隔页标记，不含 objectives 辅助页 3ms
 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > fast 纠偏调用携带页面标题与候选，并返回规范章节 6ms
 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > fast 纠偏失败时按每 25 页切章并告警（多文档独立切块） 1ms
 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > HTTP 402 上游计费失败立即抛出，不降级为 25 页骨架 2ms
 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > 模型章节不重不漏校验失败时同样走 25 页降级 2ms
 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > 大文档单章超 45 页时按规则候选切分，无候选时按 25 页切块 3ms
 ✓ src/stages/s2-skeleton.test.ts > AGENT-03 S2 章节切分与骨架 > 空页面集不发模型调用并返回告警 0ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 按章并行推理并按章内/跨章汇总边，跨章只取各章 top-5 核心节点标题与摘要 9ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 支持 hard/soft/related 三类边，过滤自环/未知节点/无证据边，证据优先绑定 target 并回退 source 2ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 重复同向边按置信度、类型优先级与确定性 why 合并 1ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 模型输出 why 为空或 schema 非法时该章失败告警，不影响其他章且不产出缺 why 边 2ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 按章并行受 p-limit(3) 约束，完成顺序打乱仍按输入章节顺序汇总 38ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 单章失败或跨章失败仅告警并保留其他阶段结果，外部中止直接抛出 4ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > AC3 统计章内与跨章 promptTokens 及比例，超过 60% 时告警 1ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > AC4 孤立节点诊断与无入边无出边集合一致，覆盖人为孤立节点与主金标孤立率 2ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > extractEdges 结果中的孤立诊断与输出边集合一致，空输入不调用模型，单章跳过跨章 1ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > recall_verify 模式：跨章召回覆盖全图非 top-5 节点，且校验阶段独立执行 flip/downgrade/drop 3ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > recall_verify 模式：verify 失败时安全降级保留候选边并告警，外部中止直接抛出 1ms
 ✓ src/stages/s4-edges.test.ts > AGENT-04 S4 先修依赖推理 > 可观测性守卫：crossPlusVerifyToIntraRatio 超过 60% 时显式告警，且 attemptedCalls 统一含失败调用 1ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 按章拼接 PARSE-04 抽取输入，含备注与图注/术语且限定本章页块 3ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 紧凑渲染保留页码/块 ID/顺序/引用集合/非默认标记，省略默认 kind=text role=body 1ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 按章抽取并汇总节点与全课术语表，字段齐全且输出可复现 11ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > AC3 过滤非法证据：同号页异文档、无效页/块、空 blocks 不计，节点无有效证据则丢弃 1ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > AC4 notes-heavy 实际 S3 入口收到正确页备注，正文与备注分别影响抽取 41ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 单章失败独立重试 2 次后标记待补，不影响其他章节 2ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > HTTP 402 上游计费失败立即终止且不重试、不调用后续章节 2ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 并发完成顺序打乱时仍按章节顺序汇总，空章节不调用模型 20ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 长章节（>=8 页）首次有效节点不足 2 个时重试一次并采用更完整结果 2ms
 ✓ src/llm/client.test.ts > fatal upstream HTTP 401 fails fast without retry and preserves status 1ms
 ✓ src/llm/client.test.ts > fatal upstream HTTP 402 fails fast without retry and preserves status 0ms
 ✓ src/llm/client.test.ts > fatal upstream HTTP 403 fails fast without retry and preserves status 0ms
 ✓ src/llm/client.test.ts > HTTP 400 keeps generic LLM_UPSTREAM_ERROR and is not marked fatal billing/auth 0ms

 Test Files  4 passed (4)
      Tests  48 passed (48)
   Start at  21:40:39
   Duration  1.05s (import 48%, tests 35%, transform 15%, worker 1%)
```

独立 HTTP 401/402/403 fail-fast 探针与 PG 支撑集成结果（摘自 `task-92.log`）：

```text
HTTP_FAIL_FAST: {"code":401,"attempts":1,"eMsg":"LLM_UPSTREAM_HTTP_401","eStatus":401,"fatal":true}
HTTP_FAIL_FAST: {"code":402,"attempts":1,"eMsg":"LLM_UPSTREAM_HTTP_402","eStatus":402,"fatal":true}
HTTP_FAIL_FAST: {"code":403,"attempts":1,"eMsg":"LLM_UPSTREAM_HTTP_403","eStatus":403,"fatal":true}
 ✓ src/s1-pdf-ingest.integration.test.ts > S1 PDF 解析与上游 402 fail-fast（集成，需 Postgres） > 有文本层 PDF 经 S1 解析落库，遇 HTTP 402 在 S2 fail-fast 且不调用后续阶段 511ms
 ✓ src/s1-pdf-ingest.integration.test.ts > S1 PDF 解析与上游 402 fail-fast（集成，需 Postgres） > 无文本层扫描 PDF 经 S1 标 ocr_degraded 并在 S7 诚实失败（非 AC3 通过） 300ms
 ✓ src/gate01.integration.test.ts > GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding > S7 仅发布图谱保持 running，S12 唯一发 done；重启跳过已提交步且零重复调用/零重复入账 891ms
 ✓ src/gate01.integration.test.ts > GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding > PgLedger 同一 attemptId 幂等不双记账，重试新 attemptId 照常记账且触发月度额度阻断 53ms
 ✓ src/gate01.integration.test.ts > GATE-01 S1–S12 lifecycle, ledger accounting & T7 quiz seeding > T7 seedDiagnosticQuiz：固定抽样 3 章 × 3 题共 9 题，重跑按章补齐且排除 openSelfChecks 213ms
```

**判定**：`PASS`

### AC4

**执行命令**

```powershell
Select-String -Path apps/api/src/workers/ingest.ts -Pattern 'pdfOcrAdapter|Tesseract|tesseract|makeStageClient|diagnosticStepKey' | ForEach-Object { "$($_.LineNumber): $($_.Line)" }
Select-String -Path docs/upstream-reuse.md -Pattern 'Tesseract|pdftoppm' | ForEach-Object { "$($_.LineNumber): $($_.Line)" }
# probe-costopt.ts DIAG_PROBE + task-92.log tesseract-ocr.test.ts 原文 + verify-qa02.ts calls.jsonl 字段校验
```

**真实输出**

```text
49: import { parsePdf, parsePptx, type PdfOcrAdapter } from '@examgraph/docparse';
66: import { createTesseractOcrAdapter, resolveTesseractBinary } from '../adapters/tesseract-ocr.js';
310:   /** 可选 PDF OCR 适配器（传 null 强制禁用 OCR；未传时若本机存在 Tesseract 且未设 OCR_DISABLE=1 则自动启用）。 */
311:   pdfOcrAdapter?: PdfOcrAdapter | null;
670:   const makeStageClient = (ctx: {
676:         ...(req.diagnosticStepKey === undefined ? { diagnosticStepKey: scope.stepKey } : {}),
758:               options.pdfOcrAdapter === undefined
759:                 ? process.env['OCR_DISABLE'] !== '1' && resolveTesseractBinary() !== null
760:                   ? createTesseractOcrAdapter()
762:                 : (options.pdfOcrAdapter ?? undefined);
---upstream-reuse.md---
72: - **Tesseract OCR CLI（本机 `v5.5.0`，Apache-2.0）** + 既有 `examgraph-libreoffice` 容器内置 **`pdftoppm`（Poppler，GPL）**：零新增 npm 依赖、零新增容器镜像、零外部云 LLM 费用；仅由 `apps/api/src/adapters/tesseract-ocr.ts` 对无文本层扫描 PDF 页面按需调用，解析 TSV 行级文本与真实归一化坐标（支持 `chi_sim+eng`）。未安装 `tesseract` 或设置 `OCR_DISABLE=1` 时安全降级为 `ocr_degraded`。
```

`tesseract-ocr.test.ts`（含第 1 页实样本扫描 PDF OCR，`task-92.log` 原文）：

```text
 ✓ src/adapters/tesseract-ocr.test.ts > tesseract-ocr helpers > 解析 PNG IHDR 宽高，拒绝非 PNG 或截断字节 3ms
 ✓ src/adapters/tesseract-ocr.test.ts > tesseract-ocr helpers > 折叠汉字冗余空格与全角标点空隙，保留英文词间空格 1ms
 ✓ src/adapters/tesseract-ocr.test.ts > tesseract-ocr helpers > TSV 行聚合过滤低置信度词并将 bbox 换算钳制到 PDF pt 范围 2ms
 ✓ src/adapters/tesseract-ocr.test.ts > tesseract-ocr real scanned PDF integration > 识别 data-structures/exam-papers-p1-6.pdf 第 1 页中文内容且无越界坐标 5309ms
```

诊断键透传隔离探针输出与 `calls.jsonl` 脱敏字段核查：

```text
DIAG_PROBE: {"recordStepKey":"S4","recordDiagKey":"S4:cross","recordEffort":"off","bodyHasDiag":false,"bodyHasCross":false}
callKeys= at, attemptId, completionTokens, courseId, diagnosticStepKey, effort, finishReason, httpStatus, inputSha256, jobId, latencyMs, maxTokens, model, promptTokens, reasoningTokens, reservedCompletionTokens, reservedPromptTokens, retryReason, slug, status, stepKey, usageKnown
forbiddenKeysFound= 0
```

`package.json` 核查无新增 Tesseract/OCR npm 依赖；`scripts/qa02-smoke-8-courses.ts:116-118,200-209` 默认 `runS8=false, seedQuiz=false`，接入 `[courseBudget, batchBudget]` 双预算与 `calls.jsonl`。

**判定**：`PASS`

## 七、批次附加检查

同基线（`HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 43 冻结文件、`bundleSha256=4c97236b03ed5fc12a23b87951696ae2c0b10f6c1f29044a71476a0c28b96ef4`）附加检查原文统一归档于 [QA-02-round1.md](file:///H:/ExamGraph/qa_reports/QA-02-round1.md) §七，结论摘要如下：

| 检查项 | 结果 | 证据引用 |
|--------|------|----------|
| `pnpm verify`（独立无并发） | PASS | 退出码 0；见 `QA-02-round1.md` §七 |
| `pnpm schema:check` | PASS | 32/32 一致，退出码 0；见 `QA-02-round1.md` §七 |
| `@examgraph/api` PG 全量测试 | PASS | `30 passed \| 1 skipped (31)`、`144 passed \| 4 skipped (148)`；见 `QA-02-round1.md` §七 |
| `pnpm -r build`（独立无并发） | PASS | `BUILD_EXIT=0`；见 `QA-02-round1.md` §七 |
| 公开契约 / 保护路径 | PASS | `packages/schema`、`packages/docparse`、`s3_v1.md` 等 diff 为空；见 `QA-02-round1.md` §七 |
| 无密钥入库（43 文件） | PASS | `SECRET_SCAN: files=43 hits=0`；见 `QA-02-round1.md` §七 |
| ADR-3 包边界 | PASS | 88 个文件，0 处违规；见 `QA-02-round1.md` §七 |
| 验收前后 `manifest.json` SHA-256 | PASS | 43/43 文件、10/10 证据与 `bundleSha256` 完全一致；见 `QA-02-round1.md` §七 |

## 八、规格疑问（可选）

- 疑问：`server.ts:360` 标签回退值 `'high'`、`s8-lecture.ts`/`s9-quiz.ts` 未接入 `isFatalUpstreamError`、`tesseract-ocr.ts` 在 Linux/macOS 依赖 `TESSERACT_BIN`。
- 建议：在下一轮收尾补丁按 §五 方案 A/B 同步清理，不阻塞本轮冻结基线归档。
- 需裁决方：项目负责人（决定是否在提交前或后续迭代处理）。

## 九、结论摘要

`COST-OPT` round 2 在冻结基线 `HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 43 待审文件（`bundleSha256=4c97236b03ed5fc12a23b87951696ae2c0b10f6c1f29044a71476a0c28b96ef4`）上 **总判定 `PASS`**（AC1–AC4 全部 `PASS`，全程零付费外部 LLM 调用）。round 1 的 P3 观察项 `PreCallBudget.releaseUnused()` 回滚 `callsAttempted` 已确认修复；批次附加检查（`pnpm verify`、`pnpm schema:check`、PG 全量 API 测试、`pnpm -r build`、43 文件密钥扫描、ADR-3 边界、manifest 二次核对）全部通过。已如实记录 `server.ts:360` 诊断标签回退 `'high'`、`s8/s9` 未接 `isFatalUpstreamError` 与 `tesseract-ocr.ts` 非 Win 路径探测/注释 3 项 P3 观察。
