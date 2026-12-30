# 验收报告 · COST-OPT

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | COST-OPT |
| feature_title | 成本控制 + Codex 裁决 #5 授权的 S3 紧凑渲染与 `diagnosticStepKey` 诊断透传（清单外专项） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-30 / 清单外专项（COST-OPT，依据 Codex 裁决 #5）** |
| 报告生成时间 | 2026-12-30 19:50 |
| 代码基线 | `HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 派工单所列 17 个待审文件（SHA-256 17/17 完全一致） |
| 验收方 | `QA-COSTOPT-R1`（独立只读验收子代理，全程零付费外部 LLM 调用） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `apps/api`、`packages/agent`、`scripts` 中已无 `32768`/`65536`/`minTokens` 统一下限；默认策略满足 `S2/S8/S9:generate=off`、`S3/S4/S9:verify=high` 且不含 `max`；详见 §六 AC1。 |
| AC2 | PASS | `finish_reason=length` 立即抛 `OUTPUT_TRUNCATED` 无 JSON 修复重发；`SharedAttemptBudget` 合并限制外层/网络/修复调用；`PreCallBudget` 原子预占、total/completion 独立生效、`reasoningTokens` 不重复累加、未知 usage 单列并保留保守预占（含超时探针实测）；详见 §六 AC2。 |
| AC3 | PASS | `packages/docparse` 与 `buildChapterExtractionInput` 未改；`S3_PROMPT_VERSION='s3_v2'` 且 `s3_v2.md` 同步更新；`s3-nodes.test.ts` 原第 122/124 行断言未改（仅因新增 2 行 import 顺移），`seenUsers` 与旧 301 行 stub 仅更新格式并保留语义断言；`modern-history/outline-notes.pdf` 字符显著压缩且 `refs` 完全一致；详见 §六 AC3。 |
| AC4 | PASS | `diagnosticStepKey` 完整透传至 `onCallRecord`（并发隔离、重试/超时保留、账本仍按父阶段聚合、绝不进入 provider 请求体）；`ingest.ts` `makeStageClient` 透传 `scope.stepKey`；`qa02-smoke-8-courses.ts` 默认 `runS8=false, seedQuiz=false` 并接入单课/整批预算与 `calls.jsonl`；详见 §六 AC4。 |

> 批次附加检查：`pnpm verify`（独立无并发复跑 `VERIFY_SOLO_EXIT=0`，另如实记录首次并发竞态 `VERIFY_EXIT=1`）、`pnpm -r build`（`BUILD_EXIT=0`）、17 个文件 SHA-256 核对（17/17 一致）、`packages/schema` / `packages/docparse` / `packages/agent/prompts/s3_v1.md` diff 为空、17 个目标文件无密钥入库（0 命中）、ADR-3 包边界（88 个文件 / 0 违规）全部通过。详见 §七。

## 三、通过 / 失败原因

全部 AC 达成，无 P0/P1 阻断项。以下记录 4 条不阻断本轮 PASS 的实测观察与基线差异（供负责人与后续步骤参考，详见 §五 与 §八）：

1. **P3 代码观察（`PreCallBudget.callsAttempted` 计数语义）**：`packages/agent/src/llm/budget.ts:104` 在 `reserve()` 通过时立即递增 `this.attempted += 1`，而 `packages/agent/src/llm/client.ts:184-198` 按顺序预占多个预算（如 `[courseBudget, batchBudget]`）时，若第 2 个预算拒绝，`courseBudget.releaseUnused()` 会退还预占 token，但不会回退 `courseBudget.callsAttempted`。这不影响 token 预算阻断与实际用量核算，但可能使未发出的请求在单课快照中多计 1 次 `callsAttempted`。
2. **派工单措辞冲突已核实**：派工单「必读材料」第 2 条写有 "`git diff` 对 `packages/agent/src/stages/s3-nodes.test.ts`、`packages/docparse` 须为空"，但同派工单 AC3 与 `.tmp/workflow/codex-ruling-5.md` §1 明确批准更新 `s3-nodes.test.ts` 的 `seenUsers` 与第 301 行 stub 格式断言并新增紧凑格式测试。按裁决 #5 与 AC3 核验结果符合授权范围（额外新增了 1 个 HTTP 402 测试用例，见 §八）。
3. **首次并发 `pnpm verify` 竞态波动**：首次执行 `pnpm verify` 时与 `pnpm -r build` 及两个 `tsx` 脚本并发，导致 `apps/web/src/views/Graph.test.ts` 出现 5 个失败与 2 个 `TypeError: el.value.getBBox is not a function` 未捕获异常（`VERIFY_EXIT=1`）；随后单独复跑 `Graph.test.ts` 通过（6/6，`WEB_GRAPH_EXIT=0`），无并发单独重跑完整 `pnpm verify` 全部通过（`VERIFY_SOLO_EXIT=0`）。该测试文件不在本批 17 个待审文件内。
4. **后续对照实验参数提醒**：`packages/agent/src/stages/s3-nodes.ts:332` 当前仍保持 `maxTokens: 4096`，尚未改为 `codex-ruling-5.md` §2 批准的实验局部值 `8192`（本批 AC1–AC4 未要求提前改动默认生产值，执行四次真实 S3 对照时需注意显式采用局部 `8192`）。

## 四、复现步骤

```powershell
# 环境：Windows 11 / PowerShell 5.1 / Node 22 / pnpm
Set-Location H:\ExamGraph

# 1. 核对 HEAD、无副作用目录 diff 与 17 个目标文件 SHA-256
git rev-parse HEAD
git diff -- packages/schema packages/docparse packages/agent/prompts/s3_v1.md
$files = @(
  "packages/agent/prompts/s3_v2.md",
  "packages/agent/src/index.ts",
  "packages/agent/src/llm/policy.ts",
  "packages/agent/src/llm/budget.ts",
  "packages/agent/src/llm/provider.ts",
  "packages/agent/src/llm/client.ts",
  "packages/agent/src/llm/cost-control.test.ts",
  "packages/agent/src/stages/s2-skeleton.ts",
  "packages/agent/src/stages/s3-nodes.ts",
  "packages/agent/src/stages/s3-nodes.test.ts",
  "packages/agent/src/stages/s4-edges.ts",
  "packages/agent/src/stages/s8-lecture.ts",
  "packages/agent/src/stages/s9-quiz.ts",
  "apps/api/src/server.ts",
  "apps/api/src/workers/ingest.ts",
  "scripts/gate01-run.ts",
  "scripts/qa02-smoke-8-courses.ts"
)
foreach ($f in $files) { "$((Get-FileHash -Algorithm SHA256 -Path $f).Hash.ToLower())  $f" }

# 2. AC1：全局 max_tokens 统一下限检索 + 阶段策略单测
Select-String -Path (Get-ChildItem -Path apps/api,packages/agent,scripts -Recurse -File | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\dist\\' } | Select-Object -ExpandProperty FullName) -Pattern '32768|65536|minTokens'
pnpm --filter @examgraph/agent exec vitest run src/llm/cost-control.test.ts -t "Cost control · stage thinking policy" --reporter=verbose

# 3. AC2：完整 agent 测试套件 + 超时/网络重试离线探针
pnpm --filter @examgraph/agent exec vitest run
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\probe-timeout.ts'

# 4. AC3：s3-nodes.test.ts diff/单测 + modern-history 紧凑渲染离线实测（短 docId 与 UUID docId）
git diff -- packages/agent/src/stages/s3-nodes.test.ts
pnpm --filter @examgraph/agent exec vitest run src/stages/s3-nodes.test.ts --reporter=verbose
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\compare-s3.ts'
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\check-s3-uuid.ts'

# 5. AC4：diagnosticStepKey 单测 + makeStageClient/S9 离线探针
pnpm --filter @examgraph/agent exec vitest run src/llm/cost-control.test.ts -t "diagnosticStepKey" --reporter=verbose
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\probe-s9-diag.ts'

# 6. 附加检查：独立无并发运行全量校验与构建
pnpm verify
pnpm -r build
```

**复现稳定性**：AC1–AC4 离线命令与探针每次必现；`pnpm verify` 在无并发竞争下通过（`VERIFY_SOLO_EXIT=0`），高并发竞争下曾出现一次 `apps/web/src/views/Graph.test.ts` 偶发失败。

**最小复现数据**：`data/fixtures/pptx/modern-history/outline-notes.pdf`（AC3）；纯离线 mock provider / `MemoryLedger`（AC1、AC2、AC4）。

## 五、解决方案

本轮全部 AC 为 `PASS`，**无须阻断性修复即可进入提交与后续四次真实 S3 对照准备**。以下为针对 §三 P3 观察项与后续流程的可选改进方案（推荐在下一轮或单独小补丁中处理，勿夹带进本轮已验基线）：

**可选优化方案 A（修复多预算回滚时的 `callsAttempted` 虚增，P3）**
- 改动文件：`packages/agent/src/llm/budget.ts`（第 104 行与 `releaseUnused`）、`packages/agent/src/llm/client.ts`（第 184–198 行）。
- 改动内容：在 `releaseUnused(reservation)` 中增加 `this.attempted = Math.max(0, this.attempted - 1);`（并仅允许在未发出请求前调用一次，已有 `if (reservation.settled) return;` 守卫），确保第 2 个预算拒绝并回滚第 1 个预算时，`callsAttempted` 不虚增。
- 关键代码：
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
- 回归风险：低；需确认 `client.ts` 中 `releaseUnused` 仅在 `!dispatched`（请求未真正发往供应商）路径调用（已核实 `client.ts:191,375,393` 均满足）。
- 预计工作量：15 分钟。
- **验收复跑清单**（若实施该改动）：COST-OPT AC2（补充双预算 `courseBudget` 放行 + `batchBudget` 拦截后断言 `courseBudget.snapshot().callsAttempted === 0`）、`pnpm verify`。

**可选优化方案 B（后续 4 次 S3 对照与提交前清理）**
- 提交前按负责人范围拆开 17 个待审文件与工作区其余无关改动（`apps/web/src/App.vue`、`docs/*`、`e2e/*`、`package.json`、`pnpm-lock.yaml` 等）。
- 执行 `codex-ruling-5.md` §2 的首轮 4 次真实 S3 对照实验时，确保实验入口显式局部传入 `maxTokens: 8192`，关闭欠抽取自动重试与 JSON 修复。

## 六、证据附录

### AC1

**执行命令**

```powershell
# 检索全局 max_tokens 统一下限与阶段传参
Select-String -Path (Get-ChildItem -Path apps/api,packages/agent,scripts -Recurse -File | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\dist\\' } | Select-Object -ExpandProperty FullName) -Pattern '32768|65536|minTokens' | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }
Select-String -Path packages/agent/src/stages/s2-skeleton.ts,packages/agent/src/stages/s3-nodes.ts,packages/agent/src/stages/s4-edges.ts,packages/agent/src/stages/s8-lecture.ts,packages/agent/src/stages/s9-quiz.ts -Pattern 'client\.request' | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }
Select-String -Path (Get-ChildItem -Path apps,packages,scripts -Recurse -File | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\dist\\' } | Select-Object -ExpandProperty FullName) -Pattern 'makeSender|DEEPSEEK_REASONING_EFFORT|S3_PROMPT_VERSION|s3_v1|s3_v2' | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }

# 运行 AC1 对应单测子集
pnpm --filter @examgraph/agent exec vitest run src/llm/cost-control.test.ts -t "Cost control · stage thinking policy" --reporter=verbose
```

**真实输出**

```text
---SEARCH 32768|65536|minTokens---
---SEARCH client.request in s2/s3/s4/s8/s9---
H:\ExamGraph\packages\agent\src\stages\s2-skeleton.ts:325: const response = await client.request(stageScope(job, 'S2:skeleton'), {
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:326: const response = await client.request(scope, {
H:\ExamGraph\packages\agent\src\stages\s4-edges.ts:444: const response = await client.request(stageScope(job, stepKey), {
H:\ExamGraph\packages\agent\src\stages\s4-edges.ts:631: const response = await client.request(stageScope(job, 'S4:verify'), {
H:\ExamGraph\packages\agent\src\stages\s8-lecture.ts:733: const response = await client.request(scope, {
H:\ExamGraph\packages\agent\src\stages\s8-lecture.ts:780: const response = await client.request(stageScope(job, `S8:${node.id}:rewrite`), {
H:\ExamGraph\packages\agent\src\stages\s8-lecture.ts:832: const response = await client.request(stageScope(job, `S8:${node.id}:worked-example`), {
H:\ExamGraph\packages\agent\src\stages\s9-quiz.ts:561: const response = await client.request(stageScope(job, `S9:${node.id}:generate`), {
H:\ExamGraph\packages\agent\src\stages\s9-quiz.ts:592: const response = await client.request(stageScope(job, `S9:${node.id}:verify:${index}`), {
---SEARCH DEEPSEEK_REASONING_EFFORT / makeSender---
H:\ExamGraph\apps\api\src\server.ts:351: const globalEffortOverride = parseEffort(process.env['DEEPSEEK_REASONING_EFFORT']);
H:\ExamGraph\packages\agent\prompts\s3_v1.md:1: # S3 知识点抽取（s3_v1）
H:\ExamGraph\packages\agent\prompts\s3_v2.md:1: # S3 知识点抽取（s3_v2）
H:\ExamGraph\packages\agent\src\stages\s3-nodes.test.ts:10: S3_PROMPT_VERSION,
H:\ExamGraph\packages\agent\src\stages\s3-nodes.test.ts:225: expect(result.promptVersion).toBe(S3_PROMPT_VERSION);
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:27: export const S3_PROMPT_VERSION = 's3_v2';
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:28: const S3_PROMPT_FILE = 's3_v2.md';
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:471: promptVersion: S3_PROMPT_VERSION,
H:\ExamGraph\packages\agent\src\stages\s3-nodes.ts:552: promptVersion: S3_PROMPT_VERSION,
H:\ExamGraph\scripts\gate01-browser-verify.mjs:342: reasoningEffort: isDeepSeek ? process.env['DEEPSEEK_REASONING_EFFORT'] || 'high' : 'disabled',
H:\ExamGraph\scripts\gate01-run.ts:129: const globalEffortOverride = parseEffort(env['DEEPSEEK_REASONING_EFFORT']);
H:\ExamGraph\scripts\qa01-real-12min.ts:7: * `DEEPSEEK_REASONING_EFFORT=high` 与 `S4_CROSS_MODE=top5`），上传已授权 178 页真实 PPTX
H:\ExamGraph\scripts\qa01-real-12min.ts:82: process.env['DEEPSEEK_REASONING_EFFORT'] =
H:\ExamGraph\scripts\qa01-real-12min.ts:83: process.env['DEEPSEEK_REASONING_EFFORT']?.trim() || 'high';
H:\ExamGraph\scripts\qa01-real-12min.ts:287: reasoningEffort: process.env['DEEPSEEK_REASONING_EFFORT'],
```

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/llm/cost-control.test.ts > Cost control · stage thinking policy & payload preservation > 按阶段分配默认 thinking effort，且 max 不在默认配置中 2ms
 ✓ src/llm/cost-control.test.ts > Cost control · stage thinking policy & payload preservation > DeepSeek provider 保留阶段自身 max_tokens（不抬升到 32k/64k）并解析 finish_reason 与 reasoning_tokens 16ms
 ↓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > finish_reason=length 立即抛 OUTPUT_TRUNCATED 且不做同参数 JSON 修复重发
 ↓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > S3 单章遇 OUTPUT_TRUNCATED 停止重复重试并显式标记 pending
 ↓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > 网络重试、JSON 修复与外层重试共享物理调用上限
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 默认工程预算阈值与方案一致
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 并发请求调用前原子预占：超预算的请求绝不发往供应商
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > total 上限与 completion 上限各自独立生效，且 reasoningTokens 不重复计入 totalTokens
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 未返回 usage 的失败调用单列 unknownUsageCalls 且保留保守预占（不填 0）
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > diagnosticStepKey 并发隔离、重试保留、账本仍按父阶段聚合且不进入供应商请求体

 Test Files  1 passed (1)
      Tests  2 passed | 8 skipped (10)
   Start at  19:49:40
   Duration  374ms (import 59%, transform 31%, tests 8%, worker 2%)
```

代码核对摘要（已逐文件精读）：
- `packages/agent/src/llm/policy.ts:18-26`：`DEFAULT_STAGE_THINKING_POLICY` 冻结为 `{ S2: 'off', S3: 'high', S4: 'high', S8: 'off', S9_generate: 'off', S9_verify: 'high', default: 'off' }`，无 `max`。
- `packages/agent/src/llm/provider.ts:47-65`：`buildDeepSeekThinkingFields` 仅写 `thinking`/`reasoning_effort`/`stream`，不修改 `max_tokens`。
- `apps/api/src/server.ts:344-423`、`scripts/gate01-run.ts:122-193`、`scripts/qa02-smoke-8-courses.ts:106-205`：均已删除 `makeSender` 与 `minTokens` 抬升逻辑，`max` 仅允许经环境变量显式覆盖。
- 阶段传参核对：`s2-skeleton.ts:332` 显式 `'off'`；`s8-lecture.ts:740,787,844` 三处均显式 `'off'`；`s9-quiz.ts:568` 显式 `'off'`、`s9-quiz.ts:598` 显式 `'high'`；`s3-nodes.ts:326` 与 `s4-edges.ts:444,631` 交由 `resolveStageEffort` 解析为 `'high'`。

**判定**：`PASS`

### AC2

**执行命令**

```powershell
pnpm --filter @examgraph/agent exec vitest run
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\probe-timeout.ts'
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

stdout | src/llm/client.test.ts > AC1 routes each tier via configured provider
{ seen: [ 'a:quick', 'b:think', 'c:check', 'c:see' ] }

stdout | src/llm/client.test.ts > AC2 two 500 responses switch to backup; 429 backs off
{
  calls: [ 'quick', 'quick', 'spare', 'spare' ],
  delays: [ 1000, 2000, 4000 ],
  usage: { promptTokens: 36, completionTokens: 4 }
}

stdout | src/stages/s6-signals.test.ts > AGENT-06 S6 题干切分与 share 归一化 > AC1：随机 50 题的 share 之和恒为 1（最大偏差记录）
S6_AC1_MAX_SHARE_DEVIATION=1.1102230246251565e-16

 ✓ src/stages/s8-lecture.test.ts (15 tests) 41ms
 ✓ src/stages/s7-assemble.test.ts (7 tests) 40ms
 ✓ src/index.test.ts (1 test) 3ms
 ✓ src/stages/s12-settle.test.ts (3 tests) 8ms
 ✓ src/coverage.test.ts (6 tests) 9ms
 ✓ src/stages/s9-quiz.test.ts (12 tests) 23ms
 ✓ src/llm/provider.test.ts (1 test) 23ms
 ✓ src/stages/s2-skeleton.test.ts (6 tests) 14ms
 ✓ src/validate/scc.test.ts (5 tests) 6ms
 ✓ src/stages/s6-signals.test.ts (13 tests) 32ms
 ✓ src/stages/s7-weights.test.ts (6 tests) 9ms
stdout | src/llm/client.test.ts > AC3 20 requests peak at 4
{ calls: 20, peak: 4 }

 ✓ src/stages/s5-validate.test.ts (25 tests) 35ms
stdout | src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair
{
  warning: {
    course: 960000,
    job: 960000,
    step: 960000,
    warning: true,
    blocked: false
  },
  cut: {
    course: 1200000,
    job: 240000,
    step: 240000,
    warning: true,
    blocked: true
  },
  stage: 'S8',
  newCalls: 0,
  control: {
    course: 240000,
    job: 240000,
    step: 240000,
    warning: false,
    blocked: false
  }
}

stdout | src/llm/client.test.ts > AC5 bad-good
{
  label: 'bad-good',
  count: 2,
  errors: [ '\n请重新生成完整 JSON，修复以下错误：JSON syntax error' ],
  usage: { course: 20, job: 20, step: 20, warning: false, blocked: false }
}

stdout | src/llm/client.test.ts > AC5 bad-bad-good
{
  label: 'bad-bad-good',
  count: 3,
  errors: [
    '\n' +
      '请重新生成完整 JSON，修复以下错误：[{"path":["ok"],"code":"invalid_type","message":"Invalid input: expected boolean, received undefined"}]',
    '\n请重新生成完整 JSON，修复以下错误：JSON syntax error'
  ],
  usage: { course: 30, job: 30, step: 30, warning: false, blocked: false }
}

stdout | src/llm/client.test.ts > AC5 exhausted
{
  label: 'exhausted',
  count: 3,
  errors: [
    '\n' +
      '请重新生成完整 JSON，修复以下错误：[{"path":["ok"],"code":"invalid_type","message":"Invalid input: expected boolean, received undefined"}]',
    '\n请重新生成完整 JSON，修复以下错误：JSON syntax error'
  ],
  usage: { course: 30, job: 30, step: 30, warning: false, blocked: false }
}

 ✓ src/stages/s4-edges.test.ts (12 tests) 64ms
 ✓ src/stages/s3-nodes.test.ts (9 tests) 91ms
 ✓ src/llm/cost-control.test.ts (10 tests) 133ms
 ✓ src/stages/s11-diagram.test.ts (11 tests) 454ms
   ✓ AGENT-09 S11 diagram generation (11)
     ✓ 一次通过时仅调 1 次 LLM，回写 elkjs layout 并导出含锚定计数的 SVG 303ms
stdout | src/llm/client.test.ts > AC3 timed out providers still occupy their physical concurrency slots
{ peak: 4 }

 ✓ src/llm/client.test.ts (20 tests) 528ms
stdout | src/orchestrator.test.ts > AC4 configured delay before each retry
{
  times: [ 0, 1009, 3014 ],
  intervals: [ 1009, 2005 ],
  out: { output: 5, degraded: false }
}

stdout | src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=undefined
{ calls: 3, result: { output: -1, degraded: true } }

stdout | src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=5
{ calls: 1, result: { output: -1, degraded: true } }

 ✓ src/orchestrator.test.ts (4 tests) 3022ms
   ✓ AC4 configured delay before each retry 3016ms

 Test Files  18 passed (18)
      Tests  166 passed (166)
   Start at  19:44:34
   Duration  3.53s (tests 46%, import 44%, transform 9%, worker 1%)
```

超时与网络重试探针输出（证伪测试：`abort-honoring-provider`、`hanging-provider-ignores-abort`、`network-retry-preserves-diagnosticStepKey`）：

```json
START
{
  "case": "abort-honoring-provider",
  "errMsg": "Error: TIMEOUT",
  "recordsCount": 1,
  "records": [
    {
      "attemptId": "68b087bf-4a88-4dd0-a56e-46991ec55a6f",
      "courseId": "c1",
      "jobId": "j1",
      "stepKey": "S3",
      "diagnosticStepKey": "S3:ch1",
      "inputSha256": "f30a8c69aa63889b1c10206f9668943724ee24dff65dcd7790e7d41426d3031e",
      "model": "deepseek-flash",
      "effort": "high",
      "maxTokens": 500,
      "promptTokens": null,
      "completionTokens": null,
      "reasoningTokens": null,
      "usageKnown": false,
      "finishReason": null,
      "retryReason": "initial",
      "status": "timeout",
      "httpStatus": null,
      "latencyMs": 56,
      "reservedPromptTokens": 2,
      "reservedCompletionTokens": 500,
      "at": "2026-12-30T11:47:32.665Z"
    }
  ],
  "budgetSnapshot": {
    "promptTokens": 0,
    "completionTokens": 0,
    "reasoningTokens": 0,
    "totalTokens": 0,
    "reservedTotalTokens": 0,
    "reservedCompletionTokens": 0,
    "unresolvedReservedTotalTokens": 502,
    "unresolvedReservedCompletionTokens": 500,
    "unknownUsageCalls": 1,
    "callsAttempted": 1,
    "callsBlocked": 0
  }
}
{
  "case": "hanging-provider-ignores-abort",
  "errMsg": "Error: TIMEOUT",
  "recordsCount": 1,
  "records": [
    {
      "attemptId": "06794db2-c9b2-4c39-9e83-5c82f067b03f",
      "courseId": "c1",
      "jobId": "j1",
      "stepKey": "S3",
      "diagnosticStepKey": "S3:ch1",
      "inputSha256": "f30a8c69aa63889b1c10206f9668943724ee24dff65dcd7790e7d41426d3031e",
      "model": "deepseek-flash",
      "effort": "high",
      "maxTokens": 500,
      "promptTokens": null,
      "completionTokens": null,
      "reasoningTokens": null,
      "usageKnown": false,
      "finishReason": null,
      "retryReason": "initial",
      "status": "timeout",
      "httpStatus": null,
      "latencyMs": 61,
      "reservedPromptTokens": 2,
      "reservedCompletionTokens": 500,
      "at": "2026-12-30T11:47:32.773Z"
    }
  ],
  "budgetSnapshot": {
    "promptTokens": 0,
    "completionTokens": 0,
    "reasoningTokens": 0,
    "totalTokens": 0,
    "reservedTotalTokens": 0,
    "reservedCompletionTokens": 0,
    "unresolvedReservedTotalTokens": 502,
    "unresolvedReservedCompletionTokens": 500,
    "unknownUsageCalls": 1,
    "callsAttempted": 1,
    "callsBlocked": 0
  }
}
{
  "case": "network-retry-preserves-diagnosticStepKey",
  "records": [
    {
      "stepKey": "S9",
      "diagnosticStepKey": "S9:n-foo:verify:1",
      "retryReason": "initial",
      "effort": "high",
      "status": "http_error",
      "usageKnown": false,
      "promptTokens": null,
      "completionTokens": null
    },
    {
      "stepKey": "S9",
      "diagnosticStepKey": "S9:n-foo:verify:1",
      "retryReason": "network_retry",
      "effort": "high",
      "status": "ok",
      "usageKnown": true,
      "promptTokens": 20,
      "completionTokens": 10
    }
  ],
  "budgetSnapshot": {
    "promptTokens": 20,
    "completionTokens": 10,
    "reasoningTokens": 0,
    "totalTokens": 30,
    "reservedTotalTokens": 0,
    "reservedCompletionTokens": 0,
    "unresolvedReservedTotalTokens": 502,
    "unresolvedReservedCompletionTokens": 500,
    "unknownUsageCalls": 1,
    "callsAttempted": 2,
    "callsBlocked": 0
  }
}
```

关键源码核对：
- `packages/agent/src/llm/client.ts:421-424`：`result.finishReason === 'length'` 记录 `truncated` 后直接 `throw new ModelFailure('OUTPUT_TRUNCATED')`，不进入 `json_repair` 或网络重试。
- `packages/agent/src/stages/s3-nodes.ts:312,320,333-334,362`：单章共享 `attemptBudget: { used: 0, max: CHAPTER_MAX_PHYSICAL_CALLS (4) }`，遇 `isNonRetryableOutputError` 立即中断（`TOKEN_BUDGET_EXCEEDED` 直接重抛中止后续章节）。
- `packages/agent/src/llm/budget.ts:88-155`：`reserve()` 同步无 `await`，`maxTotalTokens` 与 `maxCompletionTokens` 各自独立判定；`settle()` 按 `actualPrompt + actualCompletion` 核算 `totalTokens`（`reasoningTokens` 仅明细累计），`actual === undefined` 转入 `unresolvedTotal`/`unresolvedCompletion` 并递增 `unknownCalls`。

**判定**：`PASS`

### AC3

**执行命令**

```powershell
git diff -- packages/agent/src/stages/s3-nodes.test.ts
git show HEAD:packages/agent/src/stages/s3-nodes.test.ts | Select-Object -Skip 120 -First 6 | ForEach-Object -Begin { $i=121 } -Process { "${i}: $_"; $i++ }
$lines = Get-Content -Encoding utf8 packages/agent/src/stages/s3-nodes.test.ts; 120..126 | ForEach-Object { "${_}: $($lines[$_-1])" }
pnpm --filter @examgraph/agent exec vitest run src/stages/s3-nodes.test.ts --reporter=verbose
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\compare-s3.ts'
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\check-s3-uuid.ts'
```

**真实输出**

`git diff -- packages/agent/src/stages/s3-nodes.test.ts`：

```diff
diff --git a/packages/agent/src/stages/s3-nodes.test.ts b/packages/agent/src/stages/s3-nodes.test.ts
index 1405c2d..8431bfd 100644
--- a/packages/agent/src/stages/s3-nodes.test.ts
+++ b/packages/agent/src/stages/s3-nodes.test.ts
@@ -6,8 +6,10 @@ import { describe, expect, it } from 'vitest';
 
 import type { LLMRequest, LLMResponse, Scope } from '../index.js';
 import {
+  ModelFailure,
   S3_PROMPT_VERSION,
   buildChapterExtractionInput,
+  buildCompactChapterExtractionInput,
   extractNodes,
   type S2Chapter,
   type StageClient,
@@ -133,6 +135,40 @@ describe('AGENT-03 S3 知识点抽取', () => {
     expect(buildChapterExtractionInput(ch, pages).text).toBe(built.text);
   });
 
+  it('紧凑渲染保留页码/块 ID/顺序/引用集合/非默认标记，省略默认 kind=text role=body', () => {
+    const ch = chapter('ch1', 'dA', 1, 2, '紧凑渲染测试');
+    const pages: DocPage[] = [
+      page('dA', 1, [
+        textBlock('b1', 'title', 0, '标题甲'),
+        textBlock('b2', 'body', 1, '正文乙'),
+        noteBlock('note!b1', '备注丙'),
+        { id: 'b3', kind: 'table', role: 'body', order: 2, text: 'A | B' },
+        { id: 'b4', kind: 'formula', role: 'body', order: 3, text: 'E=mc^2' },
+        imageBlock('b5', 4, '结构图', ['核心词']),
+      ]),
+      page('dA', 2, [textBlock('b1', 'body', 0, '跨页同名块正文')]),
+      page('dB', 1, [textBlock('b1', 'body', 0, '异文档干扰正文')]),
+    ];
+    const legacy = buildChapterExtractionInput(ch, pages);
+    const compact = buildCompactChapterExtractionInput(ch, pages);
+    expect(compact.refs).toEqual(legacy.refs);
+    expect(compact.text).toContain('=== p1 ===');
+    expect(compact.text).toContain('=== p2 ===');
+    expect(compact.text).toContain('[b1 role=title] 标题甲');
+    expect(compact.text).toContain('[b2] 正文乙');
+    expect(compact.text).toContain('[note!b1 kind=note role=note] 备注丙');
+    expect(compact.text).toContain('[b3 kind=table] A | B');
+    expect(compact.text).toContain('[b4 kind=formula] E=mc^2');
+    expect(compact.text).toContain('[b5 kind=image] caption: 结构图 | keyTerms: 核心词');
+    expect(compact.text).toContain('[b1] 跨页同名块正文');
+    expect(compact.text).not.toContain('doc=dA');
+    expect(compact.text).not.toContain('kind=text');
+    expect(compact.text).not.toContain('role=body');
+    expect(compact.text).not.toContain('异文档干扰正文');
+    expect(compact.text.indexOf('[b1 role=title]')).toBeLessThan(compact.text.indexOf('[b2]'));
+    expect(compact.text.indexOf('=== p1 ===')).toBeLessThan(compact.text.indexOf('=== p2 ==='));
+  });
+
   it('按章抽取并汇总节点与全课术语表，字段齐全且输出可复现', async () => {
     const pages = [
       simplePage('dA', 1, '路由基础', '路由器根据目的地址转发分组。'),
@@ -297,7 +333,7 @@ describe('AGENT-03 S3 知识点抽取', () => {
     const seenUsers: string[] = [];
     const handler = (req: LLMRequest<unknown>) => {
       seenUsers.push(req.user);
-      if (req.user.includes(noteText) && req.user.includes(`block=${noteId}`)) {
+      if (req.user.includes(noteText) && req.user.includes(`[${noteId} kind=note role=note]`)) {
         return {
           nodes: [
             rawNode({
@@ -324,9 +360,8 @@ describe('AGENT-03 S3 知识点抽取', () => {
     const withNotes = await extractNodes({ pages, chapters }, stubClient(handler).client, job);
     expect(seenUsers).toHaveLength(1);
     expect(seenUsers[0]).toContain(noteText);
-    expect(seenUsers[0]).toContain(
-      `[doc=d1 page=1 block=${noteId} kind=note role=note]`,
-    );
+    expect(seenUsers[0]).toContain(`[${noteId} kind=note role=note]`);
+    expect(seenUsers[0]).not.toContain('doc=d1 page=1 block=');
     expect(withNotes.nodes).toHaveLength(1);
     expect(withNotes.nodes[0]?.summary).toContain(noteText);
     expect(withNotes.nodes[0]?.evidence).toEqual([
@@ -344,7 +379,7 @@ describe('AGENT-03 S3 知识点抽取', () => {
     );
     expect(seenUsers).toHaveLength(2);
     expect(seenUsers[1]).not.toContain(noteText);
-    expect(seenUsers[1]).not.toContain(`block=${noteId}`);
+    expect(seenUsers[1]).not.toContain(`[${noteId} kind=note role=note]`);
     expect(withoutNotes.nodes).toHaveLength(1);
     expect(withoutNotes.nodes[0]?.title).toBe('Sliding window body only');
     expect(withoutNotes.nodes[0]?.summary).not.toContain(noteText);
@@ -385,6 +420,24 @@ describe('AGENT-03 S3 知识点抽取', () => {
     expect(result.warnings.join('\n')).toContain('待补');
   });
 
+  it('HTTP 402 上游计费失败立即终止且不重试、不调用后续章节', async () => {
+    const pages = [
+      simplePage('dA', 1, 'A1', '内容 A1'),
+      simplePage('dB', 1, 'B1', '内容 B1'),
+    ];
+    const chapters = [chapter('ch1', 'dA', 1, 1, '章一'), chapter('ch2', 'dB', 1, 1, '章二')];
+    const calls = { 'S3:ch1': 0, 'S3:ch2': 0 };
+    const { client } = stubClient((_req, scope) => {
+      const key = scope.stepKey as 'S3:ch1' | 'S3:ch2';
+      calls[key] += 1;
+      return new ModelFailure('LLM_UPSTREAM_HTTP_402', 402);
+    });
+    await expect(
+      extractNodes({ pages, chapters }, client, job, { concurrency: 1 }),
+    ).rejects.toThrow('LLM_UPSTREAM_HTTP_402');
+    expect(calls).toEqual({ 'S3:ch1': 1, 'S3:ch2': 0 });
+  });
+
   it('并发完成顺序打乱时仍按章节顺序汇总，空章节不调用模型', async () => {
```

原第 121–126 行与当前第 120–126 行（UTF-8 原文对比，因新增 2 行 import 整体顺移 +2，断言文本零改动）：

```text
121:     expect(built.text).toContain('[doc=dA page=1 block=sp3 kind=text role=body]\n正文内容甲');
122:     expect(built.text).toContain(
123:       '[doc=dA page=1 block=note!sp2 kind=note role=note]\n备注：强调乙',
124:     );
125:     expect(built.text).toContain('block=sp4');
126:     expect(built.text).toContain('拓扑图：两个网段');
---CURRENT---
120:     ];
121:     const ch = chapter('ch1', 'dA', 1, 2);
122:     const built = buildChapterExtractionInput(ch, pages);
123:     expect(built.text).toContain('[doc=dA page=1 block=sp3 kind=text role=body]\n正文内容甲');
124:     expect(built.text).toContain(
125:       '[doc=dA page=1 block=note!sp2 kind=note role=note]\n备注：强调乙',
126:     );
```

`s3-nodes.test.ts` 单测输出：

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 按章拼接 PARSE-04 抽取输入，含备注与图注/术语且限定本章页块 3ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 紧凑渲染保留页码/块 ID/顺序/引用集合/非默认标记，省略默认 kind=text role=body 1ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 按章抽取并汇总节点与全课术语表，字段齐全且输出可复现 8ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > AC3 过滤非法证据：同号页异文档、无效页/块、空 blocks 不计，节点无有效证据则丢弃 1ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > AC4 notes-heavy 实际 S3 入口收到正确页备注，正文与备注分别影响抽取 31ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 单章失败独立重试 2 次后标记待补，不影响其他章节 2ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > HTTP 402 上游计费失败立即终止且不重试、不调用后续章节 1ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 并发完成顺序打乱时仍按章节顺序汇总，空章节不调用模型 26ms
 ✓ src/stages/s3-nodes.test.ts > AGENT-03 S3 知识点抽取 > 长章节（>=8 页）首次有效节点不足 2 个时重试一次并采用更完整结果 2ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  19:49:44
   Duration  569ms (import 48%, transform 33%, tests 18%, worker 1%)
```

`compare-s3.ts` 输出（`data/fixtures/pptx/modern-history/outline-notes.pdf`，`docId='doc_mh'`）：

```json
Warning: TT: undefined function: 32
{
  "pages": 18,
  "totalBlocks": 483,
  "nonDefaultBlocks": 1,
  "bodyRoleBlocks": 482,
  "titleRoleBlocks": 1,
  "noteBlocks": 0,
  "imageBlocks": 0,
  "tableBlocks": 0,
  "formulaBlocks": 0,
  "nonDefaultSamples": [
    {
      "id": "L1",
      "kind": "text",
      "role": "title"
    }
  ],
  "legacyChars": 33606,
  "compactChars": 11882,
  "savedChars": 21724,
  "reductionPct": 64.64,
  "refsEqual": true,
  "refPageCount": 18,
  "totalRefBlocks": 483,
  "missingTexts": 0,
  "compactHasDocPrefix": false,
  "compactHasDefaultKindText": false,
  "compactHasDefaultRoleBody": false,
  "compactSampleLines": [
    "=== p1 ===",
    "[L1 role=title] 中国近代史纲要知识点",
    "[L2] 第一章",
    "[L3] 近代的不平等条约与外国的侵略战争",
    "[L4] 将侵略战争与不平等条约及其特殊意义列举：",
    "[L5] 侵略时间战争历史意义"
  ],
  "legacySampleLines": [
    "[doc=doc_mh page=1 block=L1 kind=text role=title]",
    "中国近代史纲要知识点",
    "",
    "[doc=doc_mh page=1 block=L2 kind=text role=body]",
    "第一章",
    ""
  ]
}
COMPARE_EXIT=0
```

`check-s3-uuid.ts` 输出（UUID 长度 `docId` 复核 + 图片块相对顺序核对）：

```json
Warning: TT: undefined function: 32
{
  "docId": "doc_12345678-1234-1234-1234-1234567890ab",
  "legacyChars": 50028,
  "compactChars": 11882,
  "savedChars": 38146,
  "reductionPct": 76.25
}
{
  "syntheticLegacy": "[doc=d1 page=1 block=txt1 kind=text role=body]\n正文在图后\n\n[doc=d1 page=1 block=note1 kind=note role=note]\n备注\n\n[doc=d1 page=1 block=img1 kind=image]\ncaption: 架构图\nkeyTerms: API",
  "syntheticCompact": "=== p1 ===\n[txt1] 正文在图后\n[note1 kind=note role=note] 备注\n[img1 kind=image] caption: 架构图 | keyTerms: API"
}
```

核对结论：`S3_PROMPT_VERSION = 's3_v2'`、`s3_v2.md` 已同步描述紧凑格式且 `s3-nodes.ts:271` 在章级头声明一次 `docId`；`modern-history/outline-notes.pdf` 在短 `docId` 下由 `33,606 → 11,882`（`-64.64%`），在 UUID 长度 `docId` 下由 `50,028 → 11,882`（`-76.25%`），达到裁决 #5 `49,062 → ~11,500` 目标量级，18 页 483 块 `refs` 集合完全一致且正文零丢失；`syntheticCompact` 与 `syntheticLegacy` 对 `segments` 与 `image` caption 的相对顺序保持一致。

**判定**：`PASS`

### AC4

**执行命令**

```powershell
pnpm --filter @examgraph/agent exec vitest run src/llm/cost-control.test.ts -t "diagnosticStepKey" --reporter=verbose
pnpm exec tsx 'C:\Users\lx8nb\.gemini\antigravity\brain\5957f679-3860-4b2d-920d-3d4df3149557\scratch\probe-s9-diag.ts'
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ↓ src/llm/cost-control.test.ts > Cost control · stage thinking policy & payload preservation > 按阶段分配默认 thinking effort，且 max 不在默认配置中
 ↓ src/llm/cost-control.test.ts > Cost control · stage thinking policy & payload preservation > DeepSeek provider 保留阶段自身 max_tokens（不抬升到 32k/64k）并解析 finish_reason 与 reasoning_tokens
 ↓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > finish_reason=length 立即抛 OUTPUT_TRUNCATED 且不做同参数 JSON 修复重发
 ↓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > S3 单章遇 OUTPUT_TRUNCATED 停止重复重试并显式标记 pending
 ↓ src/llm/cost-control.test.ts > Cost control · finish_reason=length & shared attempt cap > 网络重试、JSON 修复与外层重试共享物理调用上限
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 默认工程预算阈值与方案一致
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 并发请求调用前原子预占：超预算的请求绝不发往供应商
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > total 上限与 completion 上限各自独立生效，且 reasoningTokens 不重复计入 totalTokens
 ↓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > 未返回 usage 的失败调用单列 unknownUsageCalls 且保留保守预占（不填 0）
 ✓ src/llm/cost-control.test.ts > Cost control · pre-call atomic budget & unknown usage tracking > diagnosticStepKey 并发隔离、重试保留、账本仍按父阶段聚合且不进入供应商请求体 43ms

 Test Files  1 passed (1)
      Tests  1 passed | 9 skipped (10)
   Start at  19:49:42
   Duration  453ms (import 55%, transform 29%, tests 14%, worker 1%)
```

`probe-s9-diag.ts` 输出（复刻 `ingest.ts:667-675` 的 `makeStageClient` + 父阶段 `S9` 范围调用 `generate`/`verify:1`）：

```json
{
  "records": [
    {
      "stepKey": "S9",
      "diagnosticStepKey": "S9:n-foo:generate",
      "effort": "off",
      "maxTokens": 2048,
      "promptTokens": 100,
      "completionTokens": 50,
      "reasoningTokens": 30
    },
    {
      "stepKey": "S9",
      "diagnosticStepKey": "S9:n-foo:verify:1",
      "effort": "high",
      "maxTokens": 1024,
      "promptTokens": 100,
      "completionTokens": 50,
      "reasoningTokens": 30
    }
  ],
  "sentBodies": [
    {
      "max_tokens": 2048,
      "thinking": {
        "type": "disabled"
      },
      "hasDiagnosticStepKey": false,
      "hasSubKey": false
    },
    {
      "max_tokens": 1024,
      "thinking": {
        "type": "enabled"
      },
      "reasoning_effort": "high",
      "hasDiagnosticStepKey": false,
      "hasSubKey": false
    }
  ],
  "parentLedgerStep": 300,
  "subGenLedgerStep": 0,
  "subVerLedgerStep": 0,
  "resolveCheck": {
    "S2": "off",
    "S2skel": "off",
    "S3": "high",
    "S3ch1": "high",
    "S4": "high",
    "S4verify": "high",
    "S8": "off",
    "S8node": "off",
    "S9": "off",
    "S9gen": "off",
    "S9ver": "high",
    "defaultUnknown": "off"
  }
}
```

源码核对摘要：
- `packages/agent/src/llm/client.ts:82-88`：`ProviderRequest` 显式 `Omit<..., 'diagnosticStepKey'>`；`provider.ts:47-56` 白名单构造 `bodyObj`，不会包含 `diagnosticStepKey`。
- `apps/api/src/workers/ingest.ts:667-675`：`makeStageClient` 透传 `...(req.diagnosticStepKey === undefined ? { diagnosticStepKey: scope.stepKey } : {})`。
- `scripts/qa02-smoke-8-courses.ts:116-144,187-205`：默认 `runS8 = process.env['QA02_RUN_S8'] === '1'`（`false`）、`seedQuiz = process.env['QA02_SEED_QUIZ'] === '1'`（`false`）；挂载 `courseBudget`（默认 `SINGLE_COURSE_TEST_BUDGET`: 300k/80k）与 `batchBudget`（默认 `EIGHT_COURSE_SMOKE_BUDGET`: 800k/200k）；`onCallRecord` 逐次追加写入 `.tmp/workflow/qa02/smoke-8-courses/calls.jsonl`。

**判定**：`PASS`

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify`（独立无并发） | PASS | `VERIFY_SOLO_EXIT=0`；全量阶段原文汇总见下方（注：首次与 `pnpm -r build` 及两个 `tsx` 并发时 `apps/web/src/views/Graph.test.ts` 发生竞态失败 `VERIFY_EXIT=1`，单独复跑 `Graph.test.ts` 6/6 `WEB_GRAPH_EXIT=0`，随后无并发完整重跑 `VERIFY_SOLO_EXIT=0`）。 |
| `pnpm -r build` | PASS | `BUILD_EXIT=0`（`apps/web`、`packages/eval`、`packages/agent`、`apps/api`）。 |
| 17 个待审文件 SHA-256 | PASS | 17/17 与派工单逐字节一致（见下方原文输出）。 |
| 受保护路径 diff 为空 | PASS | `git diff -- packages/schema packages/docparse packages/agent/prompts/s3_v1.md` 输出 `EMPTY_CHECK_LEN=0`（仅 Git LF/CRLF 提示，无任何差异行）。 |
| 无密钥入库 | PASS | 对 17 个待审文件执行正则扫描（`sk-`、`ghp_`、`AKIA`、`api_key`、`DEEPSEEK_API_KEY=`、`DASHSCOPE_API_KEY=`、`PRIVATE KEY`），输出 `CLEAN: 0 matches`。 |
| ADR-3 包边界检查 | PASS | `packages/schema` 13 文件 0 处、`packages/engine` 32 文件 0 处、`packages/docparse` 43 文件 0 处，合计 88 个文件 0 处违规。 |
| 严格模式正反例 | PASS | `check:strict` 根 tsconfig 无错误；`check:strict --negative` 四项探针（TS7006/TS18047/TS2532/TS2375）全部按预期检出。 |
| 必填五项字段 | PASS | 进展日期、验收结果、通过/失败原因、复现步骤、解决方案均已完整填写。 |

**`pnpm verify` 独立无并发汇总原文（ANSI 剥离，退出码 `VERIFY_SOLO_EXIT=0`）**：

```text
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  85 passed (85)
packages/media test:  Test Files  8 passed (8)
packages/media test:       Tests  66 passed (66)
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/db test:  Test Files  1 passed | 3 skipped (4)
packages/db test:       Tests  38 passed | 11 skipped (49)
packages/engine test:  Test Files  14 passed (14)
packages/engine test:       Tests  207 passed (207)
packages/agent test:  Test Files  18 passed (18)
packages/agent test:       Tests  166 passed (166)
apps/web test:  Test Files  32 passed (32)
apps/web test:       Tests  201 passed (201)
packages/eval test:  Test Files  6 passed (6)
packages/eval test:       Tests  32 passed (32)
apps/api test:  Test Files  17 passed | 13 skipped (30)
apps/api test:       Tests  83 passed | 61 skipped (144)
 Test Files  14 passed (14)
      Tests  115 passed (115)
```

`pnpm verify` 尾部（包边界与严格模式正反例）：

```text
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 32 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：88 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-im3kCl/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-im3kCl/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-im3kCl/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-im3kCl/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**`pnpm -r build` 原文尾部（`BUILD_EXIT=0`）**：

```text
BUILD_EXIT=0
apps/web build: ✓ built in 1.39s
apps/web build: Done
packages/eval build: DTS ⚡️ Build success in 883ms
packages/eval build: Done
packages/agent build: DTS ⚡️ Build success in 1238ms
packages/agent build: Done
apps/api build: ESM ⚡️ Build success in 39ms
apps/api build: DTS ⚡️ Build success in 3025ms
apps/api build: Done
```

**17 个待审文件 SHA-256 实测原文**：

```text
cc51a5c5ad35267efc9afe96fda26037d3230c60880a8e5f438525af5888906c  packages/agent/prompts/s3_v2.md
fa66cef57f71c86ffc59515ee03ee8fca92b9947ebe0bd6ad21aac1bf63ce875  packages/agent/src/index.ts
5c2e661dbc5fa28de57b18a43a2b7246d3985cae1c12d8144c555fa56193dd11  packages/agent/src/llm/policy.ts
4d0d99b1acf50e121093f5ae79fdcece90f3d972355d2f594d59c0f1c290213b  packages/agent/src/llm/budget.ts
8fe31422f359638238fcacfe7b1725340503151fcc0498b985cdc733f18e4c98  packages/agent/src/llm/provider.ts
3e69f114d382e6fb9d52a20ea65df385a9eca17d7a953b44ec16e96d29a5cb01  packages/agent/src/llm/client.ts
110eca186fba1d5101537b99e9cbb253dd86bd4b33d83b6d9549ff44f94d1f09  packages/agent/src/llm/cost-control.test.ts
0edcc0e6345c6b92f5ee04c8abd59483f4de9f84b7cba265767f85c81b8ac8cb  packages/agent/src/stages/s2-skeleton.ts
22088bc610b7fe4cbee153019c58b61ef01f3274d3247f89cfced2d2e3fcbdef  packages/agent/src/stages/s3-nodes.ts
944c8e0f846ee6e6e9aaccb1cebfc80412c33afc20f63c7253d80e0c28fd5255  packages/agent/src/stages/s3-nodes.test.ts
a3310d320e3587a305e6f2db66464dd200c602f5fd250f86bf774560a1f11f04  packages/agent/src/stages/s4-edges.ts
064bdb221fbd310a1653ebeccb0a2ef0f53cefe6807541400a2dd5c8ceaff0b3  packages/agent/src/stages/s8-lecture.ts
0c0b761f2908c81d9dd51d811def4ce8ddd233601355e7ad1101dcc5a85b3ad3  packages/agent/src/stages/s9-quiz.ts
956a447753973460d1ff8a3d5812904c66b43c6eaac05a067cf503802cc60817  apps/api/src/server.ts
cb16fe913ca781eac36bb0bbe8cb0741006edae9bb1cc083a319e92b933d43cf  apps/api/src/workers/ingest.ts
2c58ebd9b2527dd4fc0e1c570dd14eddbf1412b8e6c1806270b0fb215e96c6c7  scripts/gate01-run.ts
62feb2f725cc39027707cd36829c0e3f218e9c01bc678188f4df1538e6f0d6ee  scripts/qa02-smoke-8-courses.ts
```

## 八、规格疑问（可选）

- **疑问 1（派工单自相矛盾）**：派工单「必读材料」第 2 条要求 "`git diff` 对 `packages/agent/src/stages/s3-nodes.test.ts`、`packages/docparse` 须为空"，但 AC3 与 `.tmp/workflow/codex-ruling-5.md` §1 明确批准更新 `s3-nodes.test.ts` 的 `seenUsers` 与第 301 行 stub 格式判断，并新增紧凑格式测试（实测另新增了 HTTP 402 终止测试）。建议后续派工单直接引用裁决条款，避免与 AC3 冲突。
- **疑问 2（`s3-nodes.ts:332` 仍为 `maxTokens: 4096`）**：`codex-ruling-5.md` §2 批准 S3 局部使用 `maxTokens=8192` 进行 4 次对照实验；本批 AC 未要求修改默认生产值，需负责人确认在对照脚本中局部传入 `8192` 还是实验后再改 `s3-nodes.ts`。
- **疑问 3（无关脏文件与提交范围）**：当前工作区除本批 17 个待审文件外，另有 `apps/web/src/App.vue`、`docs/*`、`e2e/*`、`package.json`、`pnpm-lock.yaml`、`packages/agent/src/llm/client.test.ts`、`s2-skeleton.test.ts`、`s4-edges.test.ts`、`scripts/qa01-real-12min.ts` 等未提交/未跟踪改动；提交 `COST-OPT` 时须注意范围隔离。
- **疑问 4（`ingest.ts:912` `s4StageClient` 与非目标脚本）**：当 `s4Model !== model` 时 `options.s4StageClient` 会绕过 `makeStageClient(ctx)` 直接以子键入账（属既有设计）；`scripts/qa01-real-12min.ts` 与 `scripts/gate01-browser-verify.mjs` 仍读取 `DEEPSEEK_REASONING_EFFORT`（无 `32768`/`65536`/`minTokens`）。均不影响本轮 AC1–AC4。

## 九、结论摘要

`COST-OPT` round 1 在基线 `HEAD=c18ed8e01cf4d7afdcafd5d018fd4235a99c1a4c` + 17 个核对一致的待审文件上 **总判定 `PASS`**（AC1–AC4 全部 `PASS`，独立无并发 `pnpm verify` 退出码 0，`pnpm -r build` 退出码 0，ADR-3 边界 0 违规，密钥扫描 0 命中，全程零付费 LLM 调用）。已如实披露首次并发 `pnpm verify` 出现的 `Graph.test.ts` 竞态失败、`PreCallBudget.callsAttempted` 双预算回滚虚增 P3 观察、派工单关于 `s3-nodes.test.ts` diff 的措辞冲突以及工作区其余无关改动；建议归档本报告并在按范围隔离提交后，按 Codex 裁决 #5 进入有预算上限的四次真实 S3 对照实验。
