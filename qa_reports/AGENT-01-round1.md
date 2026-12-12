# 验收报告 · AGENT-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-01 |
| feature_title | Agent 编排器骨架 |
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
| AC1 | PASS | 三次并发加一次重放，6步实际run各一次，6checkpoint加1done |
| AC2 | PASS | S3提交后S4之前和S4未提交时分别杀worker，均只恢复S4/S7/S12 |
| AC3 | PASS | 独立省略degrade的真实tsc输出TS2741并退出2 |
| AC4 | PASS | 真实调用间隔1003ms、2005ms，第三次成功 |

附加交付检查FAIL，API生产构建缺queue模块/worker入口。源码入口的四项AC通过并不消除此交付缺口。

## 三、通过 / 失败原因

### 生产构建入口失败

- **期望** 本feature交付由apps/api worker驱动、pg-boss注册四类job的骨架，标准生产构建应交付可导入的队列入口或在现有server入口接通等效worker路径。
- **实际** pnpm --filter @examgraph/api build退出0，dist仅server.js/server.js.map/server.d.ts。node导入dist/queue.js报ERR_MODULE_NOT_FOUND退出1。源码pg-boss集成用例退出0，但运行使用vitest源码alias。
- **定位** apps/api/tsup.config.ts:4只配置src/server.ts入口，apps/api/src/server.ts:19–27仅注册health，没有queue引用；apps/api/src/queue.ts:88–109的registerQueues不会进入生产产物。
- **影响范围** AGENT-01生产worker入口缺失，也影响AGENT-02用量与视觉服务在真实队列消费中的接入。
- **严重级别** P1。

四条AC自身均达成。AGENT-02迟到usage缺陷独立归档于AGENT-02-round1.md。

## 四、复现步骤

环境为Windows PowerShell、Node v22.20.0、pnpm11.1.3、既有本机Postgres。逐AC的完整独立命令见第六节，生产入口使用如下命令。

```powershell
Set-Location H:/ExamGraph
pnpm --filter @examgraph/api build
Get-ChildItem apps/api/dist -Name
node --input-type=module -e "import('./apps/api/dist/queue.js').then(m=>console.log(Object.keys(m))).catch(e=>{console.error(e.code,e.message);process.exitCode=1})"
```

**复现稳定性** 标准build后必现，当前入口配置决定产物集合。

**最小复现数据** 当前apps/api/tsup.config.ts及src/server.ts，无业务数据依赖。

## 五、解决方案

### 修复方案 A（推荐）

- 改动文件 apps/api/tsup.config.ts、apps/api/src/queue.ts及必要的worker入口文件。
- 改动内容 将现有queue模块列入构建入口，确保dist/queue.js及声明可导入，并按本批骨架契约提供消费方可组合调用registerQueues的生产模块。若以独立worker进程启动，则明确生产脚本与依赖注入入口，避免仅在vitest源码alias中存在。阶段业务实现仍由后续feature提供。
- 关键配置 entry包含src/server.ts及src/queue.ts，构建后用原生node导入queue.js并核对runJob/registerQueues。
- 回归风险 clean构建误删产物、跨包dist导入、import时副作用启动服务、声明导出遗漏。
- 预计工作量 1小时。

**验收复跑清单** AGENT-01全部AC、生产clean build加原生Node导入、pg-boss四队列真实消费、小连接池并发账本，全量verify，受影响AGENT-02预算/vision。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/api exec vitest run src/queue.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC1'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/apps/api

{
  calls: [ 'S1', 'S2', 'S3', 'S4', 'S7', 'S12' ],
  saved: {
    status: 'done',
    completed: [ 'S1', 'S2', 'S3', 'S4', 'S7', 'S12' ],
    events: [
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'done'
    ]
  }
}
 ✓ src/queue.test.ts > AC1 concurrent delivery and replay commit once 178ms
 ↓ src/queue.test.ts > AC2 worker killed before step 4
 ↓ src/queue.test.ts > AC2 worker killed during step 4
 ↓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once
 ↓ src/queue.test.ts > pg-boss consumes graph and registers all four queues
 ↓ src/queue.test.ts > one connection can run and bill a duplicate delivery

 Test Files  1 passed (1)
      Tests  1 passed | 5 skipped (6)
   Start at  19:05:41
   Duration  502ms (tests 48%, import 46%, transform 6%, worker 1%)

```

**退出码** 0

**判定** PASS

### AC2

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/api exec vitest run src/queue.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC2'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ↓ src/queue.test.ts > AC1 concurrent delivery and replay commit once
{
  mode: 'before',
  log: 'run:S1\nrun:S2\nrun:S3\nPAUSE\n',
  saved: {
    status: 'running',
    completed: [ 'S1', 'S2', 'S3' ],
    events: [ 'checkpoint', 'checkpoint', 'checkpoint' ]
  },
  resumed: [ 'S4', 'S7', 'S12' ],
  after: {
    status: 'done',
    completed: [ 'S1', 'S2', 'S3', 'S4', 'S7', 'S12' ],
    events: [
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'done'
    ]
  }
}
 ✓ src/queue.test.ts > AC2 worker killed before step 4 447ms
{
  mode: 'during',
  log: 'run:S1\nrun:S2\nrun:S3\nrun:S4\nPAUSE\n',
  saved: {
    status: 'running',
    completed: [ 'S1', 'S2', 'S3' ],
    events: [ 'checkpoint', 'checkpoint', 'checkpoint' ]
  },
  resumed: [ 'S4', 'S7', 'S12' ],
  after: {
    status: 'done',
    completed: [ 'S1', 'S2', 'S3', 'S4', 'S7', 'S12' ],
    events: [
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'checkpoint',
      'done'
    ]
  }
}
 ✓ src/queue.test.ts > AC2 worker killed during step 4 416ms
 ↓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once
 ↓ src/queue.test.ts > pg-boss consumes graph and registers all four queues
 ↓ src/queue.test.ts > one connection can run and bill a duplicate delivery

 Test Files  1 passed (1)
      Tests  2 passed | 4 skipped (6)
   Start at  19:05:42
   Duration  1.19s (tests 81%, import 16%, transform 2%)

```

**退出码** 0

**判定** PASS

### AC3

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsc --noEmit -p .tmp/workflow/qa-agent-round1/tsconfig.json
```

**真实 stdout/stderr 原文**

```text
.tmp/workflow/qa-agent-round1/missing-degrade.ts(2,14): error TS2741: Property 'degrade' is missing in type '{ key: string; tier: "reasoning"; retry: { max: number; backoffMs: number[]; }; run(input: number): Promise<number>; }' but required in type 'Step<number, number>'.
```

**退出码** 2

**判定** PASS，负例按预期编译失败

编译负例原文如下。

```typescript
import type { Step } from '../../../packages/agent/src/step.js';
export const missing: Step<number, number> = {
  key: 'S3', tier: 'reasoning', retry: { max: 2, backoffMs: [1000, 2000] },
  async run(input) { return input + 1; }
};
```

```json
{"extends":"../../../tsconfig.base.json","compilerOptions":{"types":["node"]},"include":["missing-degrade.ts"]}
```

### AC4

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/agent exec vitest run src/orchestrator.test.ts --disableConsoleIntercept --reporter=verbose -t 'AC4'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/agent

 ↓ src/orchestrator.test.ts > AC3 type guard fixture really omits degrade
{
  times: [ 0, 1003, 3008 ],
  intervals: [ 1003, 2005 ],
  out: { output: 5, degraded: false }
}
 ✓ src/orchestrator.test.ts > AC4 configured delay before each retry 3011ms
 ↓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=undefined
 ↓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=5

 Test Files  1 passed (1)
      Tests  1 passed | 3 skipped (4)
   Start at  19:05:44
   Duration  3.22s (tests 97%, import 2%, transform 1%)

```

**退出码** 0

**判定** PASS

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm verify六阶段 | PASS | AGENT-02-round1.md第七节隔离全量原文，退出0，同候选基线 |
| schema导出一致性 | PASS | AGENT-02-round1.md第七节，顺序执行均0，32项一致 |
| 公开契约 / 密钥 / ADR-3 | PASS | AGENT-02-round1.md第七节contracts和全量原文，新增导出获批，schema/DB/Node下限未变 |
| 基线前后 | PASS | AGENT-02-round1.md第七节baseline原文，BASELINE_UNCHANGED |
| pg-boss与小连接池 | PASS | 本节独立命令原文 |
| 生产构建入口 | FAIL | 本节build退出0，但原生Node导入queue退出1 |

### pg-boss与单连接池

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm --filter @examgraph/api exec vitest run src/queue.test.ts --disableConsoleIntercept --reporter=verbose -t 'pg-boss|one connection'
```

**真实 stdout/stderr 原文**

```text

 RUN  v5.1.2 H:/ExamGraph/apps/api

 ↓ src/queue.test.ts > AC1 concurrent delivery and replay commit once
 ↓ src/queue.test.ts > AC2 worker killed before step 4
 ↓ src/queue.test.ts > AC2 worker killed during step 4
 ↓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once
{ queues: 4, calls: [ 'S1', 'S2', 'S3', 'S4', 'S7', 'S12' ] }
 ✓ src/queue.test.ts > pg-boss consumes graph and registers all four queues 1820ms
 ✓ src/queue.test.ts > one connection can run and bill a duplicate delivery 48ms

 Test Files  1 passed (1)
      Tests  2 passed | 4 skipped (6)
   Start at  19:05:48
   Duration  2.20s (tests 90%, import 8%, transform 1%)

```

**退出码** 0

**判定** PASS

### 标准生产构建

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm --filter @examgraph/api build
```

**真实 stdout/stderr 原文**

```text
$ tsup
CLI Building entry: src/server.ts
CLI Using tsconfig: tsconfig.json
CLI tsup v9.0.0
CLI Using tsup config: H:\ExamGraph\apps\api\tsup.config.ts
CLI Target: node22
CLI Cleaning output folder
ESM Build start
ESM dist\server.js     917.00 B
ESM dist\server.js.map 1.88 KB
ESM ⚡️ Build success in 8ms
DTS Build start
DTS ⚡️ Build success in 678ms
DTS dist\server.d.ts 679.00 B
```

**退出码** 0

**判定** build命令 PASS

**产物目录真实输出**

```text
server.d.ts
server.js
server.js.map
```

**执行命令**

```powershell
Set-Location H:/ExamGraph
node --input-type=module -e "import('./apps/api/dist/queue.js').then(m=>console.log(Object.keys(m))).catch(e=>{console.error(e.code,e.message);process.exitCode=1})"
```

**真实 stdout/stderr 原文**

```text
ERR_MODULE_NOT_FOUND Cannot find module 'H:\ExamGraph\apps\api\dist\queue.js' imported from H:\ExamGraph\[eval1]
```

**退出码** 1

**判定** FAIL

## 八、规格疑问

无新增规格冲突。本轮负责人D7裁决允许图谱就绪与job完成分开，当前S12后done按此验收。AGENT-02超时后迟到usage未记账另有FAIL，修复影响本feature时应一并复验。

## 九、结论摘要

总判定FAIL。四项AC逐项通过，生产构建没有交付队列模块或等效worker入口。pg-boss源码集成和小连接池真实数据库通过。全量与schema隔离重跑通过。修复生产入口并随AGENT-02修复一起进入新上下文round2。
