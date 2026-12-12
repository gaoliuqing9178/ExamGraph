# 验收报告 · AGENT-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-02 |
| feature_title | LLMClient 适配层 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-12 / T6** |
| 报告生成时间 | 2026-12-12 19:12:57 Asia/Singapore |
| 代码基线 | H:/ExamGraph dev HEAD 14bde5cf14d2d0bdfc2e622b414b45832bdbc8cd + .tmp/workflow/agent-dev/candidate.json 的23文件，清单SHA256 a7323b97d96aeb87fe838a67909ee497bd1b09e640105990bf7a46c69fbd1f2f |
| 验收方 | agent_qa_round1，全新上下文，未参与实现 |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|------------|
| AC1 | FAIL | 四档路由正例通过，§5.9 verify 与 reasoning 同模型同温度可成功调用，缺独立性守卫 |
| AC2 | PASS | 第三次转 fallback，退避1000/2000/4000ms |
| AC3 | PASS | 同job20请求峰值4 |
| AC4 | FAIL | 跨job/课程隔离正例通过，超时后已返回的102 Token漏记 |
| AC5 | PASS | 坏好2次、坏坏好3次、耗尽3次并阶段降级 |
| AC6 | PASS | 真实PPTX应用组合入口、provider边界、服务失败降级及2次真实模型写回均验证 |

## 三、通过 / 失败原因

### AC1 失败

- **期望** 规格 §5.9 要求 verify 与出题不同模型或不同温度，路由应保持此不变量。
- **实际** reasoning 和 verify 都调用 p:same-model，temperature 均为0.1，两个请求均成功。独立探针断言退出1。四档不同模型的配置正例仍通过。
- **定位** packages/agent/src/llm/router.ts:7–25 只验证 provider:model 格式，packages/agent/src/llm/client.ts:108 统一默认temperature0.1。
- **影响范围** 后续 AGENT-06 S9 双通道解题会失去模型/温度独立性。不给答案提示仍需 AGENT-06 单独保证。
- **严重级别** P1。

### AC4 失败

- **期望** 逐步逐job用量应计入所有已确认供应商费用，包括已超时后最终返回的usage。
- **实际** provider在60ms返回prompt100+completion2，请求10ms时已TIMEOUT。等待100ms且provider已settled，course/job/step仍0，期望102。独立探针退出1。
- **定位** packages/agent/src/llm/client.ts:38–50 的Promise.race先被abort拒绝，107–123的结果与charge只处理抢先返回的供应商结果，没有观察/记账迟到结果。
- **影响范围** 同课预算低估、80%告警延后、跨job熔断失准。已有PgLedger可以持久化正常返回用量，但收不到被丢弃的usage。
- **严重级别** P1。这是本次请求在同进程内最终取得确定usage的窗口，与进程中止且供应商账单尚未返回的D7窗口分别记录。

## 四、复现步骤

环境为Windows PowerShell、Node v22.20.0、pnpm 11.1.3，项目现有Postgres测试库可用。下列命令均由验收方实际执行。

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round1/verify-independence.ts
pnpm exec tsx .tmp/workflow/qa-agent-round1/late-usage.ts
pnpm exec tsx .tmp/workflow/qa-agent-round1/pg-budget.ts
pnpm exec tsx .tmp/workflow/qa-agent-round1/real-vision.ts
```

各AC完整独立测试命令见第六节。独立探针源码逐字归档在本报告附录，以便临时目录缺失时重建。真实模型探针通过项目loadEnv读取既有DASHSCOPE_API_KEY，日志没有打印凭据。

**复现稳定性** 两项失败各单独执行一次，条件确定。真实模型响应文本会变化，tier、边界与写回断言固定。

**最小复现数据** verify-independence.ts的同模型路由与late-usage.ts的60ms返回/10ms超时；真实视觉用单页OMML及从既有心脏课件抽取的一张PNG构成单图PPTX。

## 五、解决方案

### 修复方案 A（推荐）

- 改动文件 packages/agent/src/llm/client.ts、router.ts及相关回归测试。
- 记账改动 将供应商调用的settlement与请求等待生命周期分离。在供应商promise成功或ProviderError携带usage时恰好一次记账，请求本身仍可及时TIMEOUT/ABORTED。为迟到记账提供可观察失败路径，防止被吞。正常路径也由同一settlement处理，避免双计。不得等待不响应取消的provider才向调用方返回超时。
- 独立性改动 为verify提供不同的默认温度或拒绝冲突路由/请求。校验reasoning、verify主备组合以及显式temperature覆盖，防止主备切换后同模型同温度。
- 回归风险 正常返回双计、取消后泄漏未处理拒绝、用量写入失败、迟到调用跨worker退出的持久恢复窗口。后者须保留D7的真实供应商幂等/账单核对边界。
- 预计工作量 2–4小时。

**验收复跑清单** AGENT-02 AC1、AC2、AC3、AC4、AC5、AC6，AGENT-01 AC1/AC2与小连接池用量测试，全量verify及schema导出一致性。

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

 Test Files  1 passed (1)
      Tests  1 passed | 10 skipped (11)
   Start at  19:05:32
   Duration  220ms (import 71%, transform 20%, tests 6%, worker 3%)

```

**退出码** 0

**判定** 四档路由正例 PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round1/verify-independence.ts
```

**真实 stdout/stderr 原文**

```text
[{"tier":"reasoning","model":"same-model","temperature":0.1},{"tier":"verify","model":"same-model","temperature":0.1}]
node:internal/modules/run_main:123
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: verify must differ from generation in model or temperature
    at <anonymous> (H:\ExamGraph\.tmp\workflow\qa-agent-round1\verify-independence.ts:10:8) {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: false,
  expected: true,
  operator: '==',
  diff: 'simple'
}

Node.js v22.20.0
```

**退出码** 1

**判定** FAIL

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

 Test Files  1 passed (1)
      Tests  1 passed | 10 skipped (11)
   Start at  19:05:33
   Duration  220ms (import 71%, transform 21%, tests 5%, worker 3%)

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
 ✓ src/llm/client.test.ts > AC3 20 requests peak at 4 71ms
 ↓ src/llm/client.test.ts > AC4 usage across two jobs and isolated courses counts retry and repair
 ↓ src/llm/client.test.ts > AC5 bad-good
 ↓ src/llm/client.test.ts > AC5 bad-bad-good
 ↓ src/llm/client.test.ts > AC5 exhausted
 ↓ src/llm/client.test.ts > closed whitelist fields survive split UTF8, duplicate and nested keys
 ↓ src/llm/client.test.ts > success breaks consecutive upstream failures before a repair
 ↓ src/llm/client.test.ts > ignoring signal still times out without an unhandled rejection
 ↓ src/llm/client.test.ts > closed empty object, trailing whitespace and malformed preview

 Test Files  1 passed (1)
      Tests  1 passed | 10 skipped (11)
   Start at  19:05:33
   Duration  289ms (tests 45%, import 41%, transform 13%, worker 2%)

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

 Test Files  1 passed (1)
      Tests  1 passed | 10 skipped (11)
   Start at  19:05:35
   Duration  227ms (import 69%, transform 21%, tests 6%, worker 3%)

```

**退出码** 0

**判定** 正常流程 PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/api exec vitest run src/queue.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC4 ledger'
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
 ✓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once 107ms
 ↓ src/queue.test.ts > pg-boss consumes graph and registers all four queues
 ↓ src/queue.test.ts > one connection can run and bill a duplicate delivery

 Test Files  1 passed (1)
      Tests  1 passed | 5 skipped (6)
   Start at  19:05:36
   Duration  436ms (import 57%, tests 36%, transform 7%, worker 1%)

```

**退出码** 0

**判定** PgLedger正常流程 PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round1/pg-budget.ts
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

**判定** 独立跨job/课程对照 PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round1/late-usage.ts
```

**真实 stdout/stderr 原文**

```text
{"providerSettled":true,"providerReturnedUsage":102,"expectedCourseUsage":102,"actualCourseUsage":0}
node:internal/modules/run_main:123
    triggerUncaughtException(
    ^

AssertionError [ERR_ASSERTION]: settled provider usage must be accounted after timeout

0 !== 102

    at <anonymous> (H:\ExamGraph\.tmp\workflow\qa-agent-round1\late-usage.ts:12:8) {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: 0,
  expected: 102,
  operator: 'strictEqual',
  diff: 'simple'
}

Node.js v22.20.0
```

**退出码** 1

**判定** FAIL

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
 ✓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=undefined 4ms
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

 Test Files  2 passed (2)
      Tests  5 passed | 10 skipped (15)
   Start at  19:05:37
   Duration  228ms (import 73%, transform 16%, tests 7%, worker 3%)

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
 ✓ src/workers/vision.test.ts > AC6 vision real PPTX provider available=true 1103ms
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
 ✓ src/workers/vision.test.ts > AC6 vision real PPTX provider available=false 999ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  19:05:38
   Duration  2.39s (tests 93%, import 5%, transform 2%)

```

**退出码** 0

**判定** mock边界/服务不可用 PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsx .tmp/workflow/qa-agent-round1/real-vision.ts
```

**真实 stdout/stderr 原文**

```text
provider boundary {"tier":"vision","model":"qwen3-vl-plus","userCharacters":3,"images":[]}
formula written back {"records":[{"page":1,"blockId":"sp4","status":"ok","latex":"x = 2","speech":"x 等于 2"}],"blocks":[{"kind":"formula","latex":"x = 2","speech":"x 等于 2"}]}
provider boundary {"tier":"vision","model":"qwen3-vl-plus","userCharacters":7,"images":[{"mime":"image/png","bytes":71956,"sha256":"81dd8bf54c02b3d160de0db89a7e52de44238265d158225f7b95e524634c7622"}]}
caption written back {"records":[{"page":1,"blockId":"sp5","status":"ok","caption":"人类心脏解剖结构示意图，显示了心房、心室、主动脉、肺动脉及冠状动脉等主要结构。","keyTerms":["心脏","心房","心室","主动脉","肺动脉","冠状动脉"],"type":"解剖示意图"}],"blocks":[{"kind":"image","caption":"人类心脏解剖结构示意图，显示了心房、心室、主动脉、肺动脉及冠状动脉等主要结构。"}]}
http boundary [{"model":"qwen3-vl-plus","fields":["model","temperature","response_format","messages"],"roles":["system","user"],"imageCount":0},{"model":"qwen3-vl-plus","fields":["model","temperature","response_format","messages"],"roles":["system","user"],"imageCount":1}]
real usage {"course":384,"job":384,"step":384,"warning":false,"blocked":false}
real calls 2
REAL_VISION_COMPOSITION_PASS
```

**退出码** 0

**判定** 真实qwen3-vl-plus/应用组合入口 PASS

### 独立探针源码

#### .tmp/workflow/qa-agent-round1/verify-independence.ts

```typescript
import {strict as assert} from 'node:assert';
import {z} from 'zod';
import {LLMClient,MemoryLedger,routesFromEnv} from '../../../packages/agent/src/index.ts';
const routes=routesFromEnv(Object.fromEntries(['FAST','REASONING','VERIFY','VISION'].flatMap(t=>['PRIMARY','FALLBACK'].map(k=>[`LLM_${t}_${k}`,'p:same-model']))));
const seen:{tier:string,model:string,temperature:number|undefined}[]=[];
const client=new LLMClient(routes,{p:async r=>{seen.push({tier:r.tier,model:r.model,temperature:r.temperature});return{text:'{"ok":true}',usage:{promptTokens:1,completionTokens:1}};}},new MemoryLedger());
const scope={courseId:'verify',jobId:'verify',stepKey:'S9'};
for(const tier of ['reasoning','verify'] as const)await client.request(scope,{tier,system:'JSON',user:'QA',schema:z.object({ok:z.boolean()})});
console.log(JSON.stringify(seen));
assert.ok(seen[0]!.model!==seen[1]!.model||seen[0]!.temperature!==seen[1]!.temperature,'verify must differ from generation in model or temperature');
```

#### .tmp/workflow/qa-agent-round1/late-usage.ts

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

#### .tmp/workflow/qa-agent-round1/pg-budget.ts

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

#### .tmp/workflow/qa-agent-round1/real-vision.ts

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
| pnpm verify | PASS | 隔离执行完整六阶段退出0，原文如下 |
| schema:export / schema:check | PASS | 隔离顺序执行均退出0，32 schema一致 |
| 公开契约 | PASS | 批准的agent必要导出、docparse pptxImages、p-limit3.1.0/zod4.6.7及API docparse依赖；共享schema/DB/Node下限diff为0 |
| 无密钥入库 | PASS | 23个候选文件凭据模式扫描命中0，人工检查chatProvider错误不含key，env不打印 |
| ADR-3 | PASS | verify原文86文件0违规 |
| 生产queue入口 | FAIL | 见AGENT-01-round1.md第七节，影响本批真实worker部署 |
| 基线前后 | PASS | 开始实际执行baseline.mjs check为BASELINE_UNCHANGED，结束输出原文如下 |

### 全量检查原文

首次verify与验收方另一个进程schema:export重叠，导致schema漂移反例失败。此并发由验收方引入，保留原始记录，隔离重跑后通过。开发方确认同时没有写入或测试操作。

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
```

**真实 stdout/stderr 原文**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  19:05:07
packages/schema test:    Duration  286ms (import 61%, tests 23%, transform 12%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  19:05:07
packages/docparse test:    Duration  975ms (tests 49%, import 39%, transform 7%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  19:05:09
packages/media test:    Duration  170ms (import 47%, transform 28%, worker 15%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  19:05:07
apps/web test:    Duration  1.42s (environment 81%, import 15%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  19:05:07
packages/db test:    Duration  2.55s (tests 54%, import 44%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  19:05:07
packages/engine test:    Duration  35.84s (tests 96%, import 3%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  19:05:43
packages/eval test:    Duration  2.79s (tests 91%, import 7%, transform 2%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  17 passed (17)
packages/agent test:    Start at  19:05:43
packages/agent test:    Duration  3.26s (tests 90%, import 8%, transform 1%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797073548027,"pid":60228,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797073548031,"pid":60228,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.6485999999999876,"msg":"request completed"}
apps/api test:  Test Files  8 passed (8)
apps/api test:       Tests  50 passed (50)
apps/api test:    Start at  19:05:47
apps/api test:    Duration  3.16s (tests 80%, import 18%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 ❯ scripts/export-json-schema.test.ts (10 tests | 1 failed) 2064ms
   ❯ AC3 反向：漂移必须被发现 (2)
     × 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 407ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  scripts/export-json-schema.test.ts > AC3 反向：漂移必须被发现 > 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名
AssertionError: expected +0 not to be +0 // Object.is equality
 ❯ scripts/export-json-schema.test.ts:146:22
    144|     const { code, output } = runCheck();
    145|
    146|     expect(code).not.toBe(0);
       |                      ^
    147|     expect(output).toContain('DiagramSpec');
    148|     expect(output).toContain('不一致');

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 10 passed (11)
      Tests  1 failed | 104 passed (105)
   Start at  19:05:51
   Duration  5.85s (tests 94%, import 5%, transform 1%)

[ELIFECYCLE] Test failed. See above for more details.
[ELIFECYCLE] Command failed with exit code 1.
```

**退出码** 1

**判定** 首次运行受验收方并发schema导出干扰，退出1

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
```

**真实 stdout/stderr 原文**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/docparse typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  19:07:23
packages/schema test:    Duration  277ms (import 59%, tests 25%, transform 13%, worker 3%)
packages/schema test: Done
packages/db test$ vitest run
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  19:07:24
packages/docparse test:    Duration  954ms (tests 47%, import 42%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  19:07:25
packages/media test:    Duration  172ms (import 51%, transform 23%, worker 16%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  19:07:24
apps/web test:    Duration  1.38s (environment 80%, import 16%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  19:07:24
packages/db test:    Duration  2.70s (tests 58%, import 40%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  19:07:24
packages/engine test:    Duration  39.81s (tests 96%, import 3%, transform 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  19:08:04
packages/eval test:    Duration  2.75s (tests 90%, import 7%, transform 2%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  17 passed (17)
packages/agent test:    Start at  19:08:04
packages/agent test:    Duration  3.26s (tests 90%, import 8%, transform 1%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797073688273,"pid":93504,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797073688277,"pid":93504,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.9137999999999806,"msg":"request completed"}
apps/api test:  Test Files  8 passed (8)
apps/api test:       Tests  50 passed (50)
apps/api test:    Start at  19:08:07
apps/api test:    Duration  3.14s (tests 80%, import 18%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  11 passed (11)
      Tests  105 passed (105)
   Start at  19:08:11
   Duration  6.21s (tests 93%, import 5%, transform 1%)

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
.tmp/strict-QXvgLa/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-QXvgLa/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-QXvgLa/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-QXvgLa/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**退出码** 0

**判定** 隔离重跑 PASS

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm schema:export
```

**真实 stdout/stderr 原文**

```text
$ tsx scripts/export-json-schema.ts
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
$ tsx scripts/export-json-schema.ts --check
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

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/qa-agent-round1/contracts.mjs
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

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/agent-dev/baseline.mjs check
```

**真实 stdout/stderr 原文**

```text
warning: in the working copy of 'apps/api/package.json', LF will be replaced by CRLF the next time Git touches it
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

## 八、规格疑问

verify独立性按examgraph.md §5.9明确要求判FAIL。模型适配层负责路由/默认与覆盖约束，AGENT-06仍须证明S9不给答案提示。超时后供应商永不返回且费用未知的处理仍依D7，当前FAIL仅针对已经实际返回确定usage却被丢弃的情况。

## 九、结论摘要

总判定FAIL，AC1 verify独立性守卫与AC4迟到usage记账需修复。AC2/3/5/6通过，真实视觉2次调用已写回，正常预算跨job与课程隔离通过。全量verify和schema隔离重跑通过，生产队列入口另在AGENT-01失败。修复后需新上下文round2复验。
