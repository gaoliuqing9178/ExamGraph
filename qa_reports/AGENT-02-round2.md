# 验收报告 · AGENT-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-02 |
| feature_title | LLMClient 适配层 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-12 / T6** |
| 报告生成时间 | 2026-12-12 19:25:37 +08:00 Asia/Singapore |
| 代码基线 | H:/ExamGraph dev HEAD 14bde5cf14d2d0bdfc2e622b414b45832bdbc8cd + .tmp/workflow/agent-dev/candidate.json 的24文件，清单SHA256 da522705212b6e174a30ce0f3ce7bced50f3115045efd2ea12a3c119bc9becdf |
| 验收方 | agent_qa_round2，全新上下文，未参与实现 |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|------------|
| AC1 | PASS | 三个provider的四档目标正确，独立七组温度/主备交叉探针通过 |
| AC2 | PASS | 主500两次后第三次切备，429退避和已知费用累计正确 |
| AC3 | PASS | 20请求峰值4，超时但仍在运行的provider也保持物理并发4 |
| AC4 | PASS | 持久跨job累计960000/1200000、独立课程240000、熔断后0次；迟到成功/错误单连接池恰好记账 |
| AC5 | PASS | 坏好2次、坏坏好3次、耗尽3次，校验错误进入修复提示并计费、最终阶段降级 |
| AC6 | PASS | 原PPTX应用组合入口与失败降级通过，真实qwen3-vl-plus两次公式/图片转写成功写回 |

## 三、通过 / 失败原因

全部 AC 达成。round1 的失败事实保留在原报告，本轮重新执行得到以下结果。

- AC1 的期望是核验与出题模型或温度至少一项独立。实际同模型默认reasoning 0.1、verify 0.2，显式0.4冲突在两个请求顺序均被VERIFY_NOT_INDEPENDENT拒绝，fallback重合两个顺序同样拒绝。定位 packages/agent/src/llm/client.ts:121–137。四档路由仍为a:quick、b:think、c:check、c:see。
- AC4 的期望是最终返回的确定usage计入课程、job、step。原迟到60ms/超时10ms独立探针实际得到102，新增单连接池探针对迟到成功、ProviderError携带usage分别得到job/step102，重复投递每组provider仅1次、checkpoint仅1条。定位client.ts:141–173、apps/api/src/workers/ledger.ts:38–46及75–105。
- 附加检查要求生产可组合消费。实际全仓build后原生Node导入dist/queue.js与dist/workers/vision.js成功，四队列真实pg-boss消费完成，四job均done且各有5 Token、checkpoint和done事件。原round1生产入口问题定位的apps/api/tsup.config.ts:4已覆盖queue与vision入口。

## 四、复现步骤

环境为Windows PowerShell、Node v22.20.0、pnpm11.1.3，本机Postgres可用。以下总入口逐条调用独立命令，完整每AC命令与原文在第六节。运行总入口会先执行verify，再顺序执行schema导出和检查。

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
powershell -NoProfile -ExecutionPolicy Bypass -File .tmp/workflow/qa-agent-round2/run.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .tmp/workflow/qa-agent-round2/probes.ps1
pnpm build
node .tmp/workflow/qa-agent-round2/production-consume.mjs
node .tmp/workflow/agent-dev/baseline.mjs check
```

**复现稳定性** 本轮逐AC独立执行一轮，迟到usage另有原探针、开发回归测试与自建小池探针交叉覆盖。真实模型输出文本与Token数可变化，tier、MIME、写回状态和调用数断言固定。

**最小复现数据** 原迟到usage为60ms返回/10ms超时且确定费用102。模型独立性探针使用同模型主备及other→same切备。真实vision使用单页OMML合成PPTX和既有心脏课件抽出的PNG构成单图PPTX。数据库探针创建随机隔离用户、课程与job，并在finally清理。

## 五、解决方案

本轮全部通过，当前无需源码修复。后续涉及client.ts、ledger.ts、queue.ts、tsup.config.ts的改动，应保留本轮探针并逐项重跑AC1、AC2、AC3、AC4、AC5、AC6与AGENT-01 AC1/AC2，以及完整verify、顺序schema检查和原生Node生产消费。回归风险包括迟到用量双计、池会话已释放后记账、主备模型重合及显式温度覆盖。当前改动文件需求为无，预计修复工作量为0。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/agent exec vitest run src/llm/client.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC1'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent

{ seen: [ 'a:quick', 'b:think', 'c:check', 'c:see' ] }
 ✓ src/llm/client.test.ts > AC1 routes each tier via configured provider 5ms
 ↓ src/llm/client.test.ts > AC2 two 500 responses switch to backup; 429 backs off
 ↓ src/llm/client.test.ts > AC3 20 requests peak at 4
 ↓ src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair
 ↓ src/llm/client.test.ts > AC5 bad-good
 ↓ src/llm/client.test.ts > AC5 bad-bad-good
 ↓ src/llm/client.test.ts > AC5 exhausted
 ↓ src/llm/client.test.ts > closed whitelist fields survive split UTF8, duplicate and nested keys
 ↓ src/llm/client.test.ts > success breaks consecutive upstream failures before a repair
 ↓ src/llm/client.test.ts > ignoring signal still times out without an unhandled rejection
 ↓ src/llm/client.test.ts > closed empty object, trailing whitespace and malformed preview
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=false
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=true
 ✓ src/llm/client.test.ts > AC1 same model verify uses independent temperature 1ms
 ↓ src/llm/client.test.ts > AC3 timed out providers still occupy their physical concurrency slots
 ↓ src/llm/client.test.ts > AC4 late persistence failure is observable and blocks further calls

 Test Files  1 passed (1)
      Tests  2 passed | 14 skipped (16)
   Start at  19:20:28
   Duration  212ms (import 71%, transform 19%, tests 7%, worker 3%)

```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round2/independence.ts
```

**真实 stdout/stderr 原文**

```text
{"label":"defaults","seen":[{"tier":"reasoning","model":"same","temperature":0.1},{"tier":"verify","model":"same","temperature":0.2}],"error":""}
{"label":"reverse","seen":[{"tier":"verify","model":"same","temperature":0.2},{"tier":"reasoning","model":"same","temperature":0.1}],"error":""}
{"label":"explicit-conflict","seen":[{"tier":"reasoning","model":"same","temperature":0.4}],"error":"VERIFY_NOT_INDEPENDENT"}
{"label":"reverse-conflict","seen":[{"tier":"verify","model":"same","temperature":0.4}],"error":"VERIFY_NOT_INDEPENDENT"}
{"label":"explicit-distinct","seen":[{"tier":"reasoning","model":"same","temperature":0.4},{"tier":"verify","model":"same","temperature":0.3}],"error":""}
{"direction":"forward","seen":["reasoning:other:0.4","reasoning:other:0.4","reasoning:same:0.4"],"error":"VERIFY_NOT_INDEPENDENT"}
{"direction":"reverse","seen":["verify:same:0.4","reasoning:other:0.4","reasoning:other:0.4"],"error":"VERIFY_NOT_INDEPENDENT"}
INDEPENDENCE_MATRIX_PASS
```

**退出码** 0

**判定** PASS

### AC2

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/agent exec vitest run src/llm/client.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC2'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent

{
  calls: [ 'quick', 'quick', 'spare', 'spare' ],
  delays: [ 1000, 2000, 4000 ],
  usage: { promptTokens: 36, completionTokens: 4 }
}
 ↓ src/llm/client.test.ts > AC1 routes each tier via configured provider
 ✓ src/llm/client.test.ts > AC2 two 500 responses switch to backup; 429 backs off 4ms
 ↓ src/llm/client.test.ts > AC3 20 requests peak at 4
 ↓ src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair
 ↓ src/llm/client.test.ts > AC5 bad-good
 ↓ src/llm/client.test.ts > AC5 bad-bad-good
 ↓ src/llm/client.test.ts > AC5 exhausted
 ↓ src/llm/client.test.ts > closed whitelist fields survive split UTF8, duplicate and nested keys
 ↓ src/llm/client.test.ts > success breaks consecutive upstream failures before a repair
 ↓ src/llm/client.test.ts > ignoring signal still times out without an unhandled rejection
 ↓ src/llm/client.test.ts > closed empty object, trailing whitespace and malformed preview
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=false
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=true
 ↓ src/llm/client.test.ts > AC1 same model verify uses independent temperature
 ↓ src/llm/client.test.ts > AC3 timed out providers still occupy their physical concurrency slots
 ↓ src/llm/client.test.ts > AC4 late persistence failure is observable and blocks further calls

 Test Files  1 passed (1)
      Tests  1 passed | 15 skipped (16)
   Start at  19:20:29
   Duration  241ms (import 69%, transform 23%, tests 5%, worker 2%)

```

**退出码** 0

**判定** PASS

### AC3

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/agent exec vitest run src/llm/client.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC3'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent

{ calls: 20, peak: 4 }
 ↓ src/llm/client.test.ts > AC1 routes each tier via configured provider
 ↓ src/llm/client.test.ts > AC2 two 500 responses switch to backup; 429 backs off
 ✓ src/llm/client.test.ts > AC3 20 requests peak at 4 81ms
 ↓ src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair
 ↓ src/llm/client.test.ts > AC5 bad-good
 ↓ src/llm/client.test.ts > AC5 bad-bad-good
 ↓ src/llm/client.test.ts > AC5 exhausted
 ↓ src/llm/client.test.ts > closed whitelist fields survive split UTF8, duplicate and nested keys
 ↓ src/llm/client.test.ts > success breaks consecutive upstream failures before a repair
 ↓ src/llm/client.test.ts > ignoring signal still times out without an unhandled rejection
 ↓ src/llm/client.test.ts > closed empty object, trailing whitespace and malformed preview
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=false
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=true
 ↓ src/llm/client.test.ts > AC1 same model verify uses independent temperature
{ peak: 4 }
 ✓ src/llm/client.test.ts > AC3 timed out providers still occupy their physical concurrency slots 137ms
 ↓ src/llm/client.test.ts > AC4 late persistence failure is observable and blocks further calls

 Test Files  1 passed (1)
      Tests  2 passed | 14 skipped (16)
   Start at  19:20:30
   Duration  433ms (tests 70%, import 22%, transform 7%, worker 1%)

```

**退出码** 0

**判定** PASS

### AC4

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/agent exec vitest run src/llm/client.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC4'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent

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
 ↓ src/llm/client.test.ts > AC1 routes each tier via configured provider
 ↓ src/llm/client.test.ts > AC2 two 500 responses switch to backup; 429 backs off
 ↓ src/llm/client.test.ts > AC3 20 requests peak at 4
 ✓ src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair 5ms
 ↓ src/llm/client.test.ts > AC5 bad-good
 ↓ src/llm/client.test.ts > AC5 bad-bad-good
 ↓ src/llm/client.test.ts > AC5 exhausted
 ↓ src/llm/client.test.ts > closed whitelist fields survive split UTF8, duplicate and nested keys
 ↓ src/llm/client.test.ts > success breaks consecutive upstream failures before a repair
 ↓ src/llm/client.test.ts > ignoring signal still times out without an unhandled rejection
 ↓ src/llm/client.test.ts > closed empty object, trailing whitespace and malformed preview
 ✓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=false 130ms
 ✓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=true 124ms
 ↓ src/llm/client.test.ts > AC1 same model verify uses independent temperature
 ↓ src/llm/client.test.ts > AC3 timed out providers still occupy their physical concurrency slots
 ✓ src/llm/client.test.ts > AC4 late persistence failure is observable and blocks further calls 31ms

 Test Files  1 passed (1)
      Tests  4 passed | 12 skipped (16)
   Start at  19:20:32
   Duration  496ms (tests 77%, import 17%, transform 5%, worker 1%)

```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/api exec vitest run src/queue.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC4 ledger|late usage'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/apps/api

{
  course: 1200000,
  job: 240000,
  step: 240000,
  warning: true,
  blocked: true
}
 ↓ src/queue.test.ts > AC1 concurrent delivery and replay commit once
 ↓ src/queue.test.ts > AC2 worker killed before step 4
 ↓ src/queue.test.ts > AC2 worker killed during step 4
 ✓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once 96ms
 ↓ src/queue.test.ts > pg-boss consumes graph and registers all four queues
 ↓ src/queue.test.ts > one connection can run and bill a duplicate delivery
{ lateTokens: 102 }
 ✓ src/queue.test.ts > late usage persists after worker releases its pooled session 87ms

 Test Files  1 passed (1)
      Tests  2 passed | 5 skipped (7)
   Start at  19:20:33
   Duration  492ms (tests 50%, import 44%, transform 5%, worker 1%)

```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round2/pg-budget.ts
```

**真实 stdout/stderr 原文**

```text
job1 error+repair usage {
  course: 960000,
  job: 960000,
  step: 960000,
  warning: true,
  blocked: false
}
job2 cutoff {
  course: 1200000,
  job: 240000,
  step: 240000,
  warning: true,
  blocked: true
}
post-cutoff providerCalls 0
independent course {
  course: 240000,
  job: 240000,
  step: 240000,
  warning: false,
  blocked: false
}
persisted events [ { type: 'warning', code: 'TOKEN_BUDGET_80' } ]
INDEPENDENT_PG_BUDGET_PASS
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round2/late-usage.ts
```

**真实 stdout/stderr 原文**

```text
{"providerSettled":true,"providerReturnedUsage":102,"expectedCourseUsage":102,"actualCourseUsage":102}
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round2/late-small-pool.ts
```

**真实 stdout/stderr 原文**

```text
{"mode":"success","result":[-1,-1],"calls":1,"state":{"course":102,"job":102,"step":102,"warning":false,"blocked":false},"events":[{"type":"checkpoint"}]}
{"mode":"provider-error","result":[-1,-1],"calls":1,"state":{"course":204,"job":102,"step":102,"warning":false,"blocked":false},"events":[{"type":"checkpoint"}]}
LATE_USAGE_SMALL_POOL_PASS
```

**退出码** 0

**判定** PASS

### AC5

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/agent exec vitest run src/llm/client.test.ts src/orchestrator.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC5'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent

{ calls: 3, result: { output: -1, degraded: true } }
{ calls: 1, result: { output: -1, degraded: true } }
 ↓ src/orchestrator.test.ts > AC3 type guard fixture really omits degrade
 ↓ src/orchestrator.test.ts > AC4 configured delay before each retry
 ✓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=undefined 3ms
 ✓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=5 0ms
{
  label: 'bad-good',
  count: 2,
  errors: [ '\n请重新生成完整 JSON，修复以下错误：JSON syntax error' ],
  usage: { course: 20, job: 20, step: 20, warning: false, blocked: false }
}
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
 ↓ src/llm/client.test.ts > AC1 routes each tier via configured provider
 ↓ src/llm/client.test.ts > AC2 two 500 responses switch to backup; 429 backs off
 ↓ src/llm/client.test.ts > AC3 20 requests peak at 4
 ↓ src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair
 ✓ src/llm/client.test.ts > AC5 bad-good 4ms
 ✓ src/llm/client.test.ts > AC5 bad-bad-good 1ms
 ✓ src/llm/client.test.ts > AC5 exhausted 2ms
 ↓ src/llm/client.test.ts > closed whitelist fields survive split UTF8, duplicate and nested keys
 ↓ src/llm/client.test.ts > success breaks consecutive upstream failures before a repair
 ↓ src/llm/client.test.ts > ignoring signal still times out without an unhandled rejection
 ↓ src/llm/client.test.ts > closed empty object, trailing whitespace and malformed preview
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=false
 ↓ src/llm/client.test.ts > AC4 late usage is charged exactly once after timeout failure=true
 ↓ src/llm/client.test.ts > AC1 same model verify uses independent temperature
 ↓ src/llm/client.test.ts > AC3 timed out providers still occupy their physical concurrency slots
 ↓ src/llm/client.test.ts > AC4 late persistence failure is observable and blocks further calls

 Test Files  2 passed (2)
      Tests  5 passed | 15 skipped (20)
   Start at  19:20:34
   Duration  216ms (import 75%, transform 15%, tests 7%, worker 3%)

```

**退出码** 0

**判定** PASS

### AC6

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/api exec vitest run src/workers/vision.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC6'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/apps/api

{
  file: 'discrete-math/10-groups-and-rings.pptx',
  count: 41,
  status: 'ok'
}
{ tier: 'vision', requests: 41, images: [] }
{
  file: 'physiology/phyl142l-heart-circulation.pptx',
  count: 7,
  status: 'ok'
}
{
  tier: 'vision',
  requests: 7,
  images: [
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png'
  ]
}
 ✓ src/workers/vision.test.ts > AC6 vision real PPTX provider available=true 1040ms
{
  file: 'discrete-math/10-groups-and-rings.pptx',
  count: 41,
  status: 'failed'
}
{ tier: 'vision', requests: 164, images: [] }
{
  file: 'physiology/phyl142l-heart-circulation.pptx',
  count: 7,
  status: 'failed'
}
{
  tier: 'vision',
  requests: 28,
  images: [
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png',
    'image/png'
  ]
}
 ✓ src/workers/vision.test.ts > AC6 vision real PPTX provider available=false 951ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  19:20:35
   Duration  2.26s (tests 93%, import 5%, transform 2%)

```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round2/real-vision.ts
```

**真实 stdout/stderr 原文**

```text
provider boundary {"tier":"vision","model":"qwen3-vl-plus","userCharacters":3,"images":[]}
formula written back {"records":[{"page":1,"blockId":"sp4","status":"ok","latex":"x = 2","speech":"x 等于 2"}],"blocks":[{"kind":"formula","latex":"x = 2","speech":"x 等于 2"}]}
provider boundary {"tier":"vision","model":"qwen3-vl-plus","userCharacters":7,"images":[{"mime":"image/png","bytes":71956,"sha256":"81dd8bf54c02b3d160de0db89a7e52de44238265d158225f7b95e524634c7622"}]}
caption written back {"records":[{"page":1,"blockId":"sp5","status":"ok","caption":"人类心脏解剖结构示意图，显示了心房、心室、主动脉、肺动脉、上腔静脉和冠状动脉等主要结构。","keyTerms":["心脏","心房","心室","主动脉","肺动脉","上腔静脉","冠状动脉"],"type":"解剖示意图"}],"blocks":[{"kind":"image","caption":"人类心脏解剖结构示意图，显示了心房、心室、主动脉、肺动脉、上腔静脉和冠状动脉等主要结构。"}]}
http boundary [{"model":"qwen3-vl-plus","fields":["model","temperature","response_format","messages"],"roles":["system","user"],"imageCount":0},{"model":"qwen3-vl-plus","fields":["model","temperature","response_format","messages"],"roles":["system","user"],"imageCount":1}]
real usage {"course":393,"job":393,"step":393,"warning":false,"blocked":false}
real calls 2
REAL_VISION_COMPOSITION_PASS
```

**退出码** 0

**判定** PASS

### 独立探针原文

#### .tmp/workflow/qa-agent-round2/independence.ts

```typescript
import { strict as assert } from 'node:assert';
import { z } from 'zod';
import { LLMClient, MemoryLedger, ProviderError, routesFromEnv } from '../../../packages/agent/src/index.ts';
const schema=z.object({ok:z.boolean()});
const req={system:'JSON',user:'QA',schema};
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,'p:same']))));
for(const [label,first,second,t1,t2] of [
 ['defaults','reasoning','verify',undefined,undefined],
 ['reverse','verify','reasoning',undefined,undefined],
 ['explicit-conflict','reasoning','verify',0.4,0.4],
 ['reverse-conflict','verify','reasoning',0.4,0.4],
 ['explicit-distinct','reasoning','verify',0.4,0.3],
] as const){
 const seen:{tier:string;model:string;temperature:number|undefined}[]=[];
 const client=new LLMClient(routes,{p:async r=>{seen.push({tier:r.tier,model:r.model,temperature:r.temperature});return {text:'{"ok":true}',usage:{promptTokens:1,completionTokens:1}}}},new MemoryLedger());
 const scope={courseId:label,jobId:label,stepKey:'S9'};
 await client.request(scope,{...req,tier:first,...(t1===undefined?{}:{temperature:t1})});
 let error='';try{await client.request(scope,{...req,tier:second,...(t2===undefined?{}:{temperature:t2})});}catch(e){error=(e as Error).message;}
 console.log(JSON.stringify({label,seen,error}));
 if(label.includes('conflict')) assert.equal(error,'VERIFY_NOT_INDEPENDENT');
 else {assert.equal(seen.length,2);assert.notEqual(seen[0]!.temperature,seen[1]!.temperature);}
}
// primary/fallback intersection with explicit temperature, both request orders.
for(const direction of ['forward','reverse']){
 const split=structuredClone(routes);split.reasoning.primary.model='other';split.reasoning.fallback.model='same';
 const seen:string[]=[];const client=new LLMClient(split,{p:async r=>{seen.push(`${r.tier}:${r.model}:${r.temperature}`);if(r.model==='other')throw new ProviderError(500);return {text:'{"ok":true}',usage:{promptTokens:1,completionTokens:1}}}},new MemoryLedger(),async()=>{});
 const scope={courseId:direction,jobId:direction,stepKey:'S9'};let error='';
 try{
 if(direction==='reverse')await client.request(scope,{...req,tier:'verify',temperature:0.4});
 await client.request(scope,{...req,tier:'reasoning',temperature:0.4});
 if(direction==='forward')await client.request(scope,{...req,tier:'verify',temperature:0.4});
 }catch(e){error=(e as Error).message;}
 console.log(JSON.stringify({direction,seen,error}));assert.equal(error,'VERIFY_NOT_INDEPENDENT');
}
console.log('INDEPENDENCE_MATRIX_PASS');
```

#### .tmp/workflow/qa-agent-round2/late-usage.ts

```typescript
import { strict as assert } from 'node:assert';
import { z } from 'zod';
import {LLMClient,MemoryLedger,routesFromEnv} from '../../../packages/agent/src/index.ts';
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,'p:test']))));
const ledger=new MemoryLedger();let settled=false;
const client=new LLMClient(routes,{p:async()=>{await new Promise(r=>setTimeout(r,60));settled=true;return{text:'{"ok":true}',usage:{promptTokens:100,completionTokens:2}};}},ledger);
const scope={courseId:'late',jobId:'late',stepKey:'S3'};
await assert.rejects(client.request(scope,{tier:'reasoning',system:'JSON',user:'QA',schema:z.object({ok:z.boolean()}),timeoutMs:10}),/TIMEOUT/);
await new Promise(r=>setTimeout(r,100));
const state=await ledger.read(scope);
console.log(JSON.stringify({providerSettled:settled,providerReturnedUsage:102,expectedCourseUsage:102,actualCourseUsage:state.course}));
assert.equal(state.course,102,'settled provider usage must be accounted after timeout');
```

#### .tmp/workflow/qa-agent-round2/pg-budget.ts

```typescript
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { z } from 'zod';
import { LLMClient, ProviderError, routesFromEnv } from '../../../packages/agent/src/index.ts';
import { PgLedger } from '../../../apps/api/src/workers/ledger.ts';
const url = readFileSync('.env.example','utf8').match(/^DATABASE_URL=(.+)$/m)![1]!.trim();
const pool = new Pool({connectionString:url});
const userId=randomUUID(), courseId=randomUUID(), otherCourse=randomUUID(), jobId=randomUUID(), secondJob=randomUUID(), controlJob=randomUUID();
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,`p:${t}-${k}`]))));
try {
 await pool.query('insert into users(id,email) values($1,$2)',[userId,`${userId}@example.invalid`]);
 for(const c of [courseId,otherCourse]) await pool.query("insert into courses(id,user_id,name,license,status) values($1,$2,'QA','fixture','parsing')",[c,userId]);
 for(const [j,c] of [[jobId,courseId],[secondJob,courseId],[controlJob,otherCourse]]) await pool.query("insert into jobs(id,course_id,status,kind) values($1,$2,'queued','graph')",[j,c]);
 let calls=0;
 const provider=async()=>{
   calls++;
   if(calls===1)throw new ProviderError(500,{promptTokens:299999,completionTokens:1});
   return {text:calls===2?'{}':'{"ok":true}',usage:{promptTokens:(calls===2?300000:calls===3?360000:240000)-1,completionTokens:1}};
 };
 let client=new LLMClient(routes,{p:provider},new PgLedger(pool,userId),async()=>{});
 const scope={courseId,jobId,stepKey:'S3'};
 const req={tier:'reasoning' as const,user:'QA',system:'JSON',schema:z.object({ok:z.boolean()})};
 await client.request(scope,req);
 console.log('job1 error+repair usage',await client.ledger.read(scope));
 assert.equal((await client.ledger.read(scope)).course,960000);
 client=new LLMClient(routes,{p:provider},new PgLedger(pool,userId),async()=>{});
 const next={...scope,jobId:secondJob,stepKey:'S8'};
 await client.request(next,req);
 const cutoff=await client.ledger.read(next);
 console.log('job2 cutoff',cutoff);
 assert.equal(cutoff.course,1200000);
 const before=calls;
 for(const s of [scope,next])await assert.rejects(client.request(s,req),/TOKEN_BUDGET_EXCEEDED/);
 console.log('post-cutoff providerCalls',calls-before);
 assert.equal(calls,before);
 const control={courseId:otherCourse,jobId:controlJob,stepKey:'S3'};
 await client.request(control,req);
 console.log('independent course',await client.ledger.read(control));
 assert.equal((await client.ledger.read(control)).course,240000);
 const events=await pool.query("select type,payload->>'code' as code from job_events where job_id in ($1,$2) order by seq",[jobId,secondJob]);
 console.log('persisted events',events.rows);
 assert.deepEqual(events.rows,[{type:'warning',code:'TOKEN_BUDGET_80'}]);
 console.log('INDEPENDENT_PG_BUDGET_PASS');
} finally {await pool.query('delete from users where id=$1',[userId]);await pool.end();}
```

#### .tmp/workflow/qa-agent-round2/late-small-pool.ts

```typescript
import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {z} from 'zod';
import {LLMClient,ProviderError,routesFromEnv,defineStep} from '../../../packages/agent/src/index.ts';
import {PgLedger} from '../../../apps/api/src/workers/ledger.ts';
import {runJob} from '../../../apps/api/src/queue.ts';
const url=readFileSync('.env.example','utf8').match(/^DATABASE_URL=(.+)$/m)![1]!.trim();
const pool=new Pool({connectionString:url,max:1,connectionTimeoutMillis:1200});
const userId=randomUUID(),courseId=randomUUID();
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,`p:${t}-${k}`]))));
try{
 await pool.query('insert into users(id,email) values($1,$2)',[userId,`${userId}@example.invalid`]);
 await pool.query("insert into courses(id,user_id,name,license,status) values($1,$2,'QA','fixture','parsing')",[courseId,userId]);
 for(const mode of ['success','provider-error']){
 const jobId=randomUUID();await pool.query("insert into jobs(id,course_id,status,kind) values($1,$2,'queued','graph')",[jobId,courseId]);
 const job={userId,courseId,jobId};let calls=0;
 const client=new LLMClient(routes,{p:async()=>{calls++;await new Promise(r=>setTimeout(r,65));if(mode==='provider-error')throw new ProviderError(500,{promptTokens:100,completionTokens:2});return {text:'1',usage:{promptTokens:100,completionTokens:2}};}},new PgLedger(pool,userId));
 const step=defineStep(z.number(),z.number(),{key:'S3',tier:'reasoning',retry:{max:0,backoffMs:[]},async run(_,ctx){return (await ctx.request({system:'JSON',user:'QA',schema:z.number(),timeoutMs:10})).data;},async degrade(){return -1;}});
 const result=await Promise.all([runJob(pool,job,[step],0,client),runJob(pool,job,[step],0,client)]);
 await pool.query('select 1');
 await client.settleUsage();const state=await client.ledger.read({...job,stepKey:'S3'});
 const events=await pool.query('select type from job_events where job_id=$1 order by seq',[jobId]);
 console.log(JSON.stringify({mode,result,calls,state,events:events.rows}));
 assert.deepEqual(result,[-1,-1]);assert.equal(calls,1);assert.equal(state.job,102);assert.deepEqual(events.rows,[{type:'checkpoint'}]);
 }
 console.log('LATE_USAGE_SMALL_POOL_PASS');
}finally{await pool.query('delete from users where id=$1',[userId]);await pool.end();}
```

#### .tmp/workflow/qa-agent-round2/real-vision.ts

```typescript
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { LLMClient,MemoryLedger,chatProvider,routesFromEnv } from '../../../packages/agent/src/index.ts';
import { buildPptx } from '../../../packages/docparse/src/testing/pptx-builder.ts';
import { parsePptx,pptxImages } from '../../../packages/docparse/src/index.ts';
import { parseWithVision } from '../../../apps/api/src/workers/vision.ts';
import { loadEnv } from '../../../scripts/lib/env.ts';
const {unzipSync,zipSync}=createRequire(new URL('../../../packages/docparse/package.json',import.meta.url))('fflate');
const env=loadEnv();assert.ok(env.DASHSCOPE_API_KEY);
const model=env.DASHSCOPE_VISION_MODEL||'qwen3-vl-plus';
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,`dash:${model}`]))));
const captures:unknown[]=[];
const transport=chatProvider(env.DASHSCOPE_BASE_URL||'https://dashscope.aliyuncs.com/compatible-mode/v1',env.DASHSCOPE_API_KEY,async (url,opts)=>{
 const body=JSON.parse(String(opts?.body));
 captures.push({model:body.model,fields:Object.keys(body),roles:body.messages.map((m:any)=>m.role),imageCount:Array.isArray(body.messages[1].content)?body.messages[1].content.filter((c:any)=>c.type==='image_url').length:0});
 assert.ok(!String(opts?.body).includes('UEsDB'));
 return fetch(url,opts);
});
const ledger=new MemoryLedger();let calls=0;
const client=new LLMClient(routes,{dash:async r=>{assert.equal(r.tier,'vision');calls++;console.log('provider boundary',JSON.stringify({tier:r.tier,model:r.model,userCharacters:r.user.length,images:r.images?.map(i=>({mime:i.mime,bytes:i.data.length,sha256:createHash('sha256').update(i.data).digest('hex')}))??[]}));return transport(r);}},ledger);
const scope={courseId:'qa-real',jobId:'qa-real',stepKey:'S1'};
const formula=buildPptx({order:[1],slides:[{fileIndex:1,shapes:[{id:4,kind:'alternate',x:10,y:10,cx:300000,cy:300000,choiceMath:[['x','=','2']],fallback:'none'}]}]});
const f=await parseWithVision(formula,'formula',client,scope);
assert.equal(f.formulas.length,1);assert.equal(f.formulas[0]?.status,'ok');
console.log('formula written back',JSON.stringify({records:f.formulas,blocks:f.pages[0]?.blocks.map(b=>({kind:b.kind,latex:b.latex,speech:b.speech}))}));
const source=readFileSync('data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx');
const pages=parsePptx(source).pages, images=pptxImages(source);
const page=pages.find(p=>p.blocks.some(b=>b.kind==='image'&&images(p.page,b.id)))!;
const block=page.blocks.find(b=>b.kind==='image'&&images(page.page,b.id))!;
const image=images(page.page,block.id)!;
const synthetic=buildPptx({order:[1],slides:[{fileIndex:1,shapes:[{id:5,kind:'image',x:0,y:0,cx:12192000,cy:6858000}]}]});
const parts=unzipSync(synthetic);parts['ppt/media/image1.png']=image.data;
const bytes=zipSync(parts);
const out=await parseWithVision(bytes,'known-trigger-image',client,scope);
console.log('caption written back',JSON.stringify({records:out.captions,blocks:out.pages[0]?.blocks.map(b=>({kind:b.kind,caption:b.caption}))}));
assert.equal(out.captions.length,1);assert.equal(out.captions[0]?.status,'ok');
console.log('http boundary',JSON.stringify(captures));console.log('real usage',JSON.stringify(await ledger.read(scope)));console.log('real calls',calls);
assert.equal(calls,2);console.log('REAL_VISION_COMPOSITION_PASS');
```

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm verify六阶段 | PASS | 下方完整原文，退出0，706条测试通过 |
| schema:export / schema:check | PASS | verify完成后顺序执行，退出均0，32项一致 |
| 公开契约 / 密钥 / ADR-3 | PASS | contracts原文及verify边界输出，86文件0违规，候选secret pattern命中0 |
| 基线前后 | PASS | 三次baseline检查均BASELINE_UNCHANGED，候选清单hash与派工一致 |
| API构建与全仓构建 | PASS | 下方build原文及原生Node消费，生产入口含queue、vision |
| 真实pg-boss/小池 | PASS | AGENT-01-round2.md第七节pg-boss与单连接池原文，另本报告AC4独立小池探针 |

### 六阶段全量原文

PowerShell 5对pnpm向stderr输出的脚本标题会附NativeCommandError包装。下面保留原文，命令真实退出码为0，各阶段完成。

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
```

**真实 stdout/stderr 原文**

```text
node.exe : $ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ($ pnpm lint && ...rict --negative:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  19:21:05
packages/schema test:    Duration  269ms (import 58%, tests 26%, transform 13%, worker 4%)
packages/schema test: Done
apps/web test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  19:21:05
packages/docparse test:    Duration  1.02s (tests 47%, import 42%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  19:21:07
packages/media test:    Duration  161ms (import 48%, transform 25%, worker 15%, tests 11%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  19:21:06
apps/web test:    Duration  1.47s (environment 80%, import 16%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  19:21:05
packages/db test:    Duration  2.73s (tests 57%, import 40%, transform 2%, worker 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  19:21:05
packages/engine test:    Duration  38.95s (tests 96%, import 3%, transform 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  19:21:45
packages/eval test:    Duration  2.83s (tests 91%, import 6%, transform 2%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  22 passed (22)
packages/agent test:    Start at  19:21:45
packages/agent test:    Duration  3.25s (tests 91%, import 7%, transform 1%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797074509224,"pid":89816,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797074509228,"pid":89816,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.8098999999999705,"msg":"request completed"}
apps/api test:  Test Files  8 passed (8)
apps/api test:       Tests  51 passed (51)
apps/api test:    Start at  19:21:48
apps/api test:    Duration  3.19s (tests 80%, import 18%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  11 passed (11)
      Tests  105 passed (105)
   Start at  19:21:52
   Duration  6.60s (tests 94%, import 5%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 30 个源文件，命中 0 处

[packages/docparse] 扫描 43 个源文件，命中 0 处

合计：86 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-IcLq9u/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-IcLq9u/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-IcLq9u/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-IcLq9u/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**退出码** 0

**判定** PASS

### 顺序schema导出与一致性

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm schema:export
```

**真实 stdout/stderr 原文**

```text
node.exe : $ tsx scripts/export-json-schema.ts
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ($ tsx scripts/export-json-schema.ts:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
== 导出 JSON Schema ==

  BBox                   422 B
  DocBlock               3238 B
  DocDiagnostic          445 B
  DocPage                5441 B
  Evidence               539 B
  Chapter                472 B
  KnowledgeNode          4004 B
  KnowledgeEdge          1573 B
  ExamQuestion           1392 B
  ScopeSignal            988 B
  HomeworkItem           476 B
  CourseGraph            14110 B
  LectureSection         1225 B
  Lecture                4362 B
  DiagramNode            606 B
  DiagramEdge            655 B
  DiagramSpec            4845 B
  AudioSegment           518 B
  AudioAsset             1515 B
  VoiceProfile           694 B
  EdgeEdit               1248 B
  UserEdits              4787 B
  UserStudyState         10128 B
  LearningEvent          1085 B
  PlanParams             1802 B
  ExplainCard            1595 B
  PlanTask               3565 B
  ConfusionFactors       862 B
  PlanDesign             3345 B
  Plan                   12861 B
  QuizItem               2491 B
  QuizItemValidated      2503 B

已导出 32 个 schema 到 packages/schema/schemas/
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm schema:check
```

**真实 stdout/stderr 原文**

```text
node.exe : $ tsx scripts/export-json-schema.ts --check
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ($ tsx scripts/e...hema.ts --check:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==

  PASS  BBox                   一致
  PASS  DocBlock               一致
  PASS  DocDiagnostic          一致
  PASS  DocPage                一致
  PASS  Evidence               一致
  PASS  Chapter                一致
  PASS  KnowledgeNode          一致
  PASS  KnowledgeEdge          一致
  PASS  ExamQuestion           一致
  PASS  ScopeSignal            一致
  PASS  HomeworkItem           一致
  PASS  CourseGraph            一致
  PASS  LectureSection         一致
  PASS  Lecture                一致
  PASS  DiagramNode            一致
  PASS  DiagramEdge            一致
  PASS  DiagramSpec            一致
  PASS  AudioSegment           一致
  PASS  AudioAsset             一致
  PASS  VoiceProfile           一致
  PASS  EdgeEdit               一致
  PASS  UserEdits              一致
  PASS  UserStudyState         一致
  PASS  LearningEvent          一致
  PASS  PlanParams             一致
  PASS  ExplainCard            一致
  PASS  PlanTask               一致
  PASS  ConfusionFactors       一致
  PASS  PlanDesign             一致
  PASS  Plan                   一致
  PASS  QuizItem               一致
  PASS  QuizItemValidated      一致

全部 32 个 schema 一致
```

**退出码** 0

**判定** PASS

### 公开契约与密钥扫描

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/qa-agent-round2/contracts.mjs
```

**真实 stdout/stderr 原文**

```text
CANDIDATE_SECRET_PATTERN_MATCHES 0
SHARED_SCHEMA_DIFF_BYTES 0
DB_SCHEMA_DIFF_BYTES 0
ROOT_NODE_VERSION_DIFF_BYTES 0
DECLARED_NEW_DEPENDENCIES {"agent":{"@examgraph/engine":"workspace:*","@examgraph/schema":"workspace:*","p-limit":"3.1.0","zod":"4.6.7"},"apiDocparse":"workspace:*"}
PUBLIC_EXPORTS_AGENT export const AGENT_PACKAGE = '@examgraph/agent' as const;
export * from './llm/router.js';
export * from './llm/budget.js';
export * from './llm/client.js';
export * from './llm/provider.js';
export * from './step.js';
export * from './orchestrator.js';

PUBLIC_EXPORTS_DOCPARSE_ADDED diff --git a/packages/docparse/src/index.ts b/packages/docparse/src/index.ts
index 893f123..1d466ec 100644
--- a/packages/docparse/src/index.ts
+++ b/packages/docparse/src/index.ts
@@ -149,0 +150 @@ export type {
+export { pptxImages } from './pptx/media.js';

```

**退出码** 0

**判定** PASS

扫描脚本原文如下，日志未包含密钥值。共享schema、DB表、根Node下限的diff均0；新依赖与导出在本批批准范围内。

```javascript
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const files=JSON.parse(readFileSync('.tmp/workflow/agent-dev/candidate.json','utf8'));
const added=[];
for(const {path} of files){
 let old='';try{old=execFileSync('git',['show',`HEAD:${path}`],{encoding:'utf8',stdio:['ignore','pipe','ignore']});}catch{}
 const text=readFileSync(path,'utf8');
 if(/(?:sk-[A-Za-z0-9]{24,}|AKIA[A-Z0-9]{16}|BEGIN (?:RSA )?PRIVATE KEY)/.test(text))added.push(path);
}
console.log('CANDIDATE_SECRET_PATTERN_MATCHES',added.length);if(added.length)process.exitCode=1;
console.log('SHARED_SCHEMA_DIFF_BYTES',execFileSync('git',['diff','HEAD','--','packages/schema/src'],{encoding:'utf8'}).length);
console.log('DB_SCHEMA_DIFF_BYTES',execFileSync('git',['diff','HEAD','--','packages/db/src'],{encoding:'utf8'}).length);
console.log('ROOT_NODE_VERSION_DIFF_BYTES',execFileSync('git',['diff','HEAD','--','package.json'],{encoding:'utf8'}).length);
console.log('DECLARED_NEW_DEPENDENCIES',JSON.stringify({agent:JSON.parse(readFileSync('packages/agent/package.json','utf8')).dependencies,apiDocparse:JSON.parse(readFileSync('apps/api/package.json','utf8')).dependencies['@examgraph/docparse']}));
console.log('PUBLIC_EXPORTS_AGENT',readFileSync('packages/agent/src/index.ts','utf8'));
console.log('PUBLIC_EXPORTS_DOCPARSE_ADDED',execFileSync('git',['diff','--unified=0','--','packages/docparse/src/index.ts'],{encoding:'utf8'}));
```

### 生产构建与原生Node消费

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm --filter @examgraph/api build
```

**真实 stdout/stderr 原文**

```text
node.exe : $ tsup
At C:\nvm4w\nodejs\pnpm.ps1:16 char:5
+     & "$basedir/node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.mjs"  ...
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ($ tsup:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
CLI Building entry: src/queue.ts, src/server.ts, src/workers/vision.ts
CLI Using tsconfig: tsconfig.json
CLI tsup v9.0.0
CLI Using tsup config: H:\ExamGraph\apps\api\tsup.config.ts
CLI Target: node22
CLI Cleaning output folder
ESM Build start
ESM dist\queue.js              6.69 KB
ESM dist\server.js             917.00 B
ESM dist\workers\vision.js     1.93 KB
ESM dist\queue.js.map          12.97 KB
ESM dist\workers\vision.js.map 3.17 KB
ESM dist\server.js.map         1.88 KB
ESM ⚡️ Build success in 13ms
DTS Build start
DTS ⚡️ Build success in 1433ms
DTS dist\queue.d.ts          1.39 KB
DTS dist\server.d.ts         679.00 B
DTS dist\workers\vision.d.ts 3.89 KB
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
node --input-type=module -e "import('./apps/api/dist/queue.js').then(m=>console.log(Object.keys(m))).catch(e=>{console.error(e.code,e.message);process.exitCode=1})"
```

**真实 stdout/stderr 原文**

```text
[ 'registerQueues', 'runJob' ]
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm build
```

**真实 stdout/stderr 原文**

```text
$ pnpm -r build
Scope: 9 of 10 workspace projects
packages/schema build$ tsup
packages/schema build: CLI Building entry: src/index.ts
packages/schema build: CLI Using tsconfig: tsconfig.json
packages/schema build: CLI tsup v9.0.0
packages/schema build: CLI Using tsup config: H:\ExamGraph\packages\schema\tsup.config.ts
packages/schema build: CLI Target: node22
packages/schema build: CLI Cleaning output folder
packages/schema build: ESM Build start
packages/schema build: ESM dist\index.js     23.53 KB
packages/schema build: ESM dist\index.js.map 60.98 KB
packages/schema build: ESM ⚡️ Build success in 83ms
packages/schema build: DTS Build start
packages/schema build: DTS ⚡️ Build success in 830ms
packages/schema build: DTS dist\index.d.ts 49.74 KB
packages/schema build: Done
apps/web build$ vite build
packages/db build$ tsup
packages/docparse build$ tsup
packages/engine build$ tsup
apps/web build: vite v8.4.1 building client environment for production...
apps/web build: transforming...
apps/web build: ✓ 134 modules transformed.
apps/web build: rendering chunks...
apps/web build: computing gzip size...
apps/web build: dist/index.html                   0.40 kB │ gzip:  0.29 kB
apps/web build: dist/assets/index-BTWhct12.css    0.20 kB │ gzip:  0.17 kB
apps/web build: dist/assets/index-BaBv-3zI.js   191.74 kB │ gzip: 64.11 kB
apps/web build: ✓ built in 152ms
packages/engine build: CLI Building entry: src/index.ts
packages/engine build: CLI Using tsconfig: tsconfig.json
packages/engine build: CLI tsup v9.0.0
packages/engine build: CLI Using tsup config: H:\ExamGraph\packages\engine\tsup.config.ts
packages/engine build: CLI Target: node22
packages/docparse build: CLI Building entry: src/index.ts, src/testing/fixtures.ts, src/testing/pptx-builder.ts
packages/engine build: CLI Cleaning output folder
packages/docparse build: CLI Using tsconfig: tsconfig.json
packages/engine build: ESM Build start
packages/docparse build: CLI tsup v9.0.0
packages/docparse build: CLI Using tsup config: H:\ExamGraph\packages\docparse\tsup.config.ts
packages/db build: CLI Building entry: src/index.ts
packages/db build: CLI Using tsconfig: tsconfig.json
packages/db build: CLI tsup v9.0.0
packages/db build: CLI Using tsup config: H:\ExamGraph\packages\db\tsup.config.ts
packages/docparse build: CLI Target: node22
packages/db build: CLI Target: node22
packages/docparse build: CLI Cleaning output folder
packages/db build: CLI Cleaning output folder
packages/docparse build: ESM Build start
packages/db build: ESM Build start
apps/web build: Done
packages/media build$ tsup
packages/db build: ESM dist\index.js     9.77 KB
packages/db build: ESM dist\index.js.map 23.41 KB
packages/db build: ESM ⚡️ Build success in 76ms
packages/engine build: ESM dist\index.js     47.90 KB
packages/engine build: ESM dist\index.js.map 129.30 KB
packages/engine build: ESM ⚡️ Build success in 200ms
packages/docparse build: ESM dist\chunk-PROBTHYF.js           25.37 KB
packages/docparse build: ESM dist\testing\fixtures.js         5.77 KB
packages/docparse build: ESM dist\index.js                    83.21 KB
packages/docparse build: ESM dist\testing\pptx-builder.js     165.00 B
packages/docparse build: ESM dist\testing\pptx-builder.js.map 76.00 B
packages/docparse build: ESM dist\testing\fixtures.js.map     8.30 KB
packages/docparse build: ESM dist\chunk-PROBTHYF.js.map       50.45 KB
packages/docparse build: ESM dist\index.js.map                220.95 KB
packages/docparse build: ESM ⚡️ Build success in 265ms
packages/engine build: DTS Build start
packages/db build: DTS Build start
packages/docparse build: DTS Build start
packages/media build: CLI Building entry: src/index.ts
packages/media build: CLI Using tsconfig: tsconfig.json
packages/media build: CLI tsup v9.0.0
packages/media build: CLI Using tsup config: H:\ExamGraph\packages\media\tsup.config.ts
packages/media build: CLI Target: node22
packages/media build: CLI Cleaning output folder
packages/media build: ESM Build start
packages/media build: ESM dist\index.js     150.00 B
packages/media build: ESM dist\index.js.map 300.00 B
packages/media build: ESM ⚡️ Build success in 35ms
packages/media build: DTS Build start
packages/engine build: DTS ⚡️ Build success in 774ms
packages/engine build: DTS dist\index.d.ts 17.81 KB
packages/engine build: Done
packages/media build: DTS ⚡️ Build success in 499ms
packages/media build: DTS dist\index.d.ts 184.00 B
packages/media build: Done
packages/docparse build: DTS ⚡️ Build success in 1121ms
packages/docparse build: DTS dist\index.d.ts                25.81 KB
packages/docparse build: DTS dist\testing\fixtures.d.ts     1.28 KB
packages/docparse build: DTS dist\testing\pptx-builder.d.ts 3.25 KB
packages/docparse build: Done
packages/db build: DTS ⚡️ Build success in 1209ms
packages/db build: DTS dist\index.d.ts 80.18 KB
packages/db build: Done
packages/agent build$ tsup
packages/eval build$ tsup
packages/eval build: CLI Building entry: src/index.ts
packages/agent build: CLI Building entry: src/index.ts
packages/eval build: CLI Using tsconfig: tsconfig.json
packages/eval build: CLI tsup v9.0.0
packages/eval build: CLI Using tsup config: H:\ExamGraph\packages\eval\tsup.config.ts
packages/agent build: CLI Using tsconfig: tsconfig.json
packages/agent build: CLI tsup v9.0.0
packages/agent build: CLI Using tsup config: H:\ExamGraph\packages\agent\tsup.config.ts
packages/eval build: CLI Target: node22
packages/agent build: CLI Target: node22
packages/eval build: CLI Cleaning output folder
packages/agent build: CLI Cleaning output folder
packages/eval build: ESM Build start
packages/agent build: ESM Build start
packages/eval build: ESM dist\index.js     147.00 B
packages/eval build: ESM dist\index.js.map 285.00 B
packages/eval build: ESM ⚡️ Build success in 23ms
packages/agent build: ESM dist\index.js     12.45 KB
packages/agent build: ESM dist\index.js.map 30.30 KB
packages/agent build: ESM ⚡️ Build success in 82ms
packages/eval build: DTS Build start
packages/agent build: DTS Build start
packages/eval build: DTS ⚡️ Build success in 450ms
packages/eval build: DTS dist\index.d.ts 169.00 B
packages/eval build: Done
packages/agent build: DTS ⚡️ Build success in 647ms
packages/agent build: DTS dist\index.d.ts 4.35 KB
packages/agent build: Done
apps/api build$ tsup
apps/api build: CLI Building entry: src/queue.ts, src/server.ts, src/workers/vision.ts
apps/api build: CLI Using tsconfig: tsconfig.json
apps/api build: CLI tsup v9.0.0
apps/api build: CLI Using tsup config: H:\ExamGraph\apps\api\tsup.config.ts
apps/api build: CLI Target: node22
apps/api build: CLI Cleaning output folder
apps/api build: ESM Build start
apps/api build: ESM dist\workers\vision.js     1.93 KB
apps/api build: ESM dist\queue.js              6.69 KB
apps/api build: ESM dist\server.js             917.00 B
apps/api build: ESM dist\workers\vision.js.map 3.17 KB
apps/api build: ESM dist\queue.js.map          12.97 KB
apps/api build: ESM dist\server.js.map         1.88 KB
apps/api build: ESM ⚡️ Build success in 13ms
apps/api build: DTS Build start
apps/api build: DTS ⚡️ Build success in 1446ms
apps/api build: DTS dist\queue.d.ts          1.39 KB
apps/api build: DTS dist\server.d.ts         679.00 B
apps/api build: DTS dist\workers\vision.d.ts 3.89 KB
apps/api build: Done
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/qa-agent-round2/production-consume.mjs
```

**真实 stdout/stderr 原文**

```text
{"entryExports":{"registerQueues":"function","runJob":"function","parseWithVision":"function"},"states":[{"kind":"parse","state":"completed"},{"kind":"graph","state":"completed"},{"kind":"content","state":"completed"},{"kind":"eval","state":"completed"}],"calls":["graph","parse","content","eval"],"providerCalls":4,"jobs":[{"kind":"content","status":"done","completed":["S12"],"usage":{"steps":{"S12":5},"prompt":4,"completion":1}},{"kind":"eval","status":"done","completed":["S12"],"usage":{"steps":{"S12":5},"prompt":4,"completion":1}},{"kind":"graph","status":"done","completed":["S12"],"usage":{"steps":{"S12":5},"prompt":4,"completion":1}},{"kind":"parse","status":"done","completed":["S12"],"usage":{"steps":{"S12":5},"prompt":4,"completion":1}}],"events":[{"kind":"content","type":"checkpoint"},{"kind":"content","type":"done"},{"kind":"eval","type":"checkpoint"},{"kind":"eval","type":"done"},{"kind":"graph","type":"checkpoint"},{"kind":"graph","type":"done"},{"kind":"parse","type":"checkpoint"},{"kind":"parse","type":"done"}]}
NATIVE_NODE_PRODUCTION_CONSUMPTION_PASS
```

**退出码** 0

**判定** PASS

生产消费探针只导入dist产物，原文如下。

```javascript
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {Pool} from 'pg';
import {z} from 'zod';
import {registerQueues,runJob} from '../../../apps/api/dist/queue.js';
import {parseWithVision} from '../../../apps/api/dist/workers/vision.js';
import {defineStep,LLMClient,routesFromEnv} from '../../../packages/agent/dist/index.js';
const {PgBoss}=createRequire(new URL('../../../apps/api/package.json',import.meta.url))('pg-boss');
const url=readFileSync('.env.example','utf8').match(/^DATABASE_URL=(.+)$/m)[1].trim();
const userId=randomUUID(),courseId=randomUUID(),schema='testagent'+randomUUID().replaceAll('-','');
const pool=new Pool({connectionString:url,max:2,connectionTimeoutMillis:1500});
const boss=new PgBoss({connectionString:url,schema});
const calls=[];let providerCalls=0;
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,`p:${t}-${k}`]))));
try{
 await pool.query('insert into users(id,email) values($1,$2)',[userId,`${userId}@example.invalid`]);
 await pool.query("insert into courses(id,user_id,name,license,status) values($1,$2,'QA','fixture','parsing')",[courseId,userId]);
 await boss.start();
 await registerQueues(boss,pool,(kind,job,ledger)=>({input:0,client:new LLMClient(routes,{p:async()=>{providerCalls++;return {text:'1',usage:{promptTokens:4,completionTokens:1}}}},ledger),steps:[defineStep(z.number(),z.number(),{key:'S12',tier:'fast',retry:{max:0,backoffMs:[]},async run(_,ctx){calls.push(kind);return (await ctx.request({system:'JSON',user:'QA',schema:z.number()})).data;},async degrade(){return -1;}})]}));
 const sent=[];
 for(const kind of ['parse','graph','content','eval']){
 const jobId=randomUUID();await pool.query("insert into jobs(id,course_id,status,kind) values($1,$2,'queued',$3)",[jobId,courseId,kind]);
 sent.push([kind,await boss.send(kind,{userId,courseId,jobId})]);
 }
 const deadline=Date.now()+14000;let states=[];
 do{states=await Promise.all(sent.map(async([kind,id])=>({kind,state:(await boss.getJobById(kind,id))?.state})));if(states.every(s=>s.state==='completed'))break;await new Promise(r=>setTimeout(r,100));}while(Date.now()<deadline);
 const rows=await pool.query("select kind,status,checkpoint->'completed' as completed,checkpoint->'usage' as usage from jobs where course_id=$1 order by kind",[courseId]);
 const eventRows=await pool.query("select j.kind,e.type from jobs j join job_events e on e.job_id=j.id where j.course_id=$1 order by j.kind,e.seq",[courseId]);
 console.log(JSON.stringify({entryExports:{registerQueues:typeof registerQueues,runJob:typeof runJob,parseWithVision:typeof parseWithVision},states,calls,providerCalls,jobs:rows.rows,events:eventRows.rows}));
 assert.ok(states.every(s=>s.state==='completed'));assert.equal(providerCalls,4);assert.deepEqual(calls.sort(),['content','eval','graph','parse']);
 assert.ok(rows.rows.every(r=>r.status==='done'&&r.usage.prompt+r.usage.completion===5));assert.equal(eventRows.rows.length,8);
 console.log('NATIVE_NODE_PRODUCTION_CONSUMPTION_PASS');
}finally{await boss.stop();await pool.query(`drop schema if exists ${schema} cascade`);await pool.query('delete from users where id=$1',[userId]);await pool.end();}
```

### 基线前后

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/agent-dev/baseline.mjs check
```

**真实 stdout/stderr 原文**

```text
node : warning: in the working copy of 'apps/api/package.json', LF will be replaced by CRLF the next time Git touches it
At H:\ExamGraph\.tmp\workflow\qa-agent-round2\run.ps1:12 char:27
+ ... d 'baseline-before' {node .tmp/workflow/agent-dev/baseline.mjs check}
+                          ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (warning: in the... Git touches it:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
warning: in the working copy of 'apps/api/tsup.config.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/package.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/src/index.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'pnpm-lock.yaml', LF will be replaced by CRLF the next time Git touches it
BASELINE_UNCHANGED
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/agent-dev/baseline.mjs check
```

**真实 stdout/stderr 原文**

```text
node : warning: in the working copy of 'apps/api/package.json', LF will be replaced by CRLF the next time Git touches it
At H:\ExamGraph\.tmp\workflow\qa-agent-round2\run.ps1:31 char:26
+ ... rd 'baseline-after' {node .tmp/workflow/agent-dev/baseline.mjs check}
+                          ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (warning: in the... Git touches it:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
warning: in the working copy of 'apps/api/tsup.config.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/package.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/src/index.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/AudioAsset.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/AudioSegment.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/BBox.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/Chapter.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/ConfusionFactors.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/CourseGraph.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/DiagramEdge.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/DiagramNode.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/DiagramSpec.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/DocBlock.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/DocDiagnostic.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/DocPage.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/EdgeEdit.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/Evidence.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/ExamQuestion.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/ExplainCard.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/HomeworkItem.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/KnowledgeEdge.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/KnowledgeNode.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/LearningEvent.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/Lecture.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/LectureSection.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/Plan.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/PlanDesign.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/PlanParams.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/PlanTask.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/QuizItem.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/QuizItemValidated.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/ScopeSignal.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/UserEdits.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/UserStudyState.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/schema/schemas/VoiceProfile.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'pnpm-lock.yaml', LF will be replaced by CRLF the next time Git touches it
BASELINE_UNCHANGED
```

**退出码** 0

**判定** PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/agent-dev/baseline.mjs check
```

**真实 stdout/stderr 原文**

```text
warning: in the working copy of 'apps/api/package.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'apps/api/tsup.config.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/package.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'packages/agent/src/index.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'pnpm-lock.yaml', LF will be replaced by CRLF the next time Git touches it
BASELINE_UNCHANGED
```

**退出码** 0

**判定** PASS

## 八、规格疑问

无新增规格冲突。D7将进程终止前供应商计费但本地尚未取得/提交usage的窗口单列；本轮迟到探针验证供应商最终实际返回确定usage的同进程情况。S9不给答案提示仍由AGENT-06的业务输入负责证明。

## 九、结论摘要

总判定PASS，6条AC全部达成。round1核验独立性与迟到usage缺陷均经独立输入复验通过。706条全量测试、ADR-3及strict正反例、32项schema一致性通过。生产四队列原生Node消费通过，未发现本轮跨feature失败或阻塞。
