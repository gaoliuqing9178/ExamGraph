# 验收报告 · AGENT-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | AGENT-01 |
| feature_title | Agent 编排器骨架 |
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
| AC1 | PASS | 同job三次并发加重放，六个真实run各一次、六checkpoint加1done |
| AC2 | PASS | 第3步提交后第4步前及第4步未提交时杀worker，恢复均仅运行S4/S7/S12 |
| AC3 | PASS | 独立省略degrade的tsc负例真实输出TS2741且退出2 |
| AC4 | PASS | 前两次失败后的真实间隔1004ms与2001ms，第三次成功 |

## 三、通过 / 失败原因

全部 AC 达成。round1的生产入口失败已经独立复验通过。

- 期望生产构建交付可组合worker入口。实际API build含dist/queue.js、dist/workers/vision.js及声明文件，原生Node导入导出registerQueues、runJob，生产消费探针通过真实pg-boss分别消费parse/graph/content/eval四类job，四job均done且有checkpoint/done与usage。定位apps/api/tsup.config.ts:4、apps/api/src/queue.ts:69–119。完整独立输出归档在AGENT-02-round2.md第七节生产构建与原生Node消费。
- 重复投递期望已提交step只执行一次。实际三个并发与一次重放共执行S1/S2/S3/S4/S7/S12各一次。进程恢复期望跳过已提交前三步，实际两个kill场景都从S4继续。定位apps/api/src/queue.ts:69–99、packages/agent/src/orchestrator.ts的orchestrate。
- 已确认迟到usage会影响本feature的worker生命周期。本轮AGENT-02 AC4独立小池探针在worker释放会话后准确记账，两个并发投递只提交1条checkpoint。该证据单独归属AGENT-02 AC4，本feature附加检查引用其位置。

## 四、复现步骤

环境为Windows PowerShell、Node v22.20.0、pnpm11.1.3、本机Postgres测试库。每AC独立命令见第六节，全量与生产构建按下列命令复现。负例tsc预期退出2并输出TS2741。

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
powershell -NoProfile -ExecutionPolicy Bypass -File .tmp/workflow/qa-agent-round2/run.ps1
pnpm build
node .tmp/workflow/qa-agent-round2/production-consume.mjs
node .tmp/workflow/agent-dev/baseline.mjs check
```

**复现稳定性** 本轮各AC独立执行一轮，全量verify又执行对应测试。两个worker kill场景均真实终止子进程且仅恢复未提交部分。重试间隔按系统调度有毫秒级浮动，符合1s/2s配置。

**最小复现数据** 随机隔离数据库用户、课程与job，六步S1/S2/S3/S4/S7/S12，restart.fixture.ts提供before/during暂停点。AC3探针文件在第六节逐字归档。

## 五、解决方案

本轮全部通过，当前无需源码修复。后续修改queue.ts、ledger.ts、orchestrator.ts、step.ts、tsup.config.ts时，保留必填degrade类型约束、会话级幂等锁和短事务checkpoint，并复跑本feature全部AC、AGENT-02 AC4、小连接池和原生Node四队列消费，以及完整verify。回归风险包括重复提交、恢复重复执行、连接池饥饿及生产构建漏入口。当前改动文件需求为无，预计修复工作量为0。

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
 ✓ src/queue.test.ts > AC1 concurrent delivery and replay commit once 173ms
 ↓ src/queue.test.ts > AC2 worker killed before step 4
 ↓ src/queue.test.ts > AC2 worker killed during step 4
 ↓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once
 ↓ src/queue.test.ts > pg-boss consumes graph and registers all four queues
 ↓ src/queue.test.ts > one connection can run and bill a duplicate delivery
 ↓ src/queue.test.ts > late usage persists after worker releases its pooled session

 Test Files  1 passed (1)
      Tests  1 passed | 6 skipped (7)
   Start at  19:20:38
   Duration  490ms (tests 47%, import 46%, transform 6%, worker 1%)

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
 ✓ src/queue.test.ts > AC2 worker killed before step 4 441ms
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
 ✓ src/queue.test.ts > AC2 worker killed during step 4 390ms
 ↓ src/queue.test.ts > AC4 ledger across workers, ownership, warning once
 ↓ src/queue.test.ts > pg-boss consumes graph and registers all four queues
 ↓ src/queue.test.ts > one connection can run and bill a duplicate delivery
 ↓ src/queue.test.ts > late usage persists after worker releases its pooled session

 Test Files  1 passed (1)
      Tests  2 passed | 5 skipped (7)
   Start at  19:20:39
   Duration  1.13s (tests 82%, import 16%, transform 2%)

```

**退出码** 0

**判定** PASS

### AC3

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec tsc --noEmit -p .tmp/workflow/qa-agent-round2/tsconfig.json
```

**真实 stdout/stderr 原文**

```text
.tmp/workflow/qa-agent-round2/missing-degrade.ts(2,14): error TS2741: Property 'degrade' is missing in type '{ key: string; tier: "reasoning"; retry: { max: number; backoffMs: number[]; }; run(input: number): Promise<number>; }' but required in type 'Step<number, number>'.
```

**退出码** 2

**判定** PASS，负例按预期编译失败

负例及tsconfig原文如下。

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
  times: [ 0, 1004, 3005 ],
  intervals: [ 1004, 2001 ],
  out: { output: 5, degraded: false }
}
 ✓ src/orchestrator.test.ts > AC4 configured delay before each retry 3008ms
 ↓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=undefined
 ↓ src/orchestrator.test.ts > AGENT-02 AC5 exhausts repairs once then degrades; budget=5

 Test Files  1 passed (1)
      Tests  1 passed | 3 skipped (4)
   Start at  19:20:42
   Duration  3.22s (tests 97%, import 2%, transform 1%)

```

**退出码** 0

**判定** PASS

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm verify六阶段 | PASS | 同基线AGENT-02-round2.md第七节六阶段全量原文，退出0，706条测试 |
| schema导出一致性 | PASS | 同基线AGENT-02-round2.md第七节顺序schema导出与一致性，32项一致，均退出0 |
| 公开契约 / 密钥 / ADR-3 | PASS | AGENT-02-round2.md第七节完整contracts脚本/输出和verify边界输出 |
| 基线前后 | PASS | AGENT-02-round2.md第七节三次baseline原文均BASELINE_UNCHANGED |
| 生产构建入口 | PASS | AGENT-02-round2.md第七节API与全仓build、原生Node导入和生产四队列消费完整输出 |
| 迟到usage与会话释放 | PASS | AGENT-02-round2.md第六节AC4独立late-small-pool成功与ProviderError两组输出 |
| pg-boss与单连接池 | PASS | 下方本轮独立命令原文 |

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
 ✓ src/queue.test.ts > pg-boss consumes graph and registers all four queues 1683ms
 ✓ src/queue.test.ts > one connection can run and bill a duplicate delivery 47ms
 ↓ src/queue.test.ts > late usage persists after worker releases its pooled session

 Test Files  1 passed (1)
      Tests  2 passed | 5 skipped (7)
   Start at  19:20:46
   Duration  2.04s (tests 90%, import 9%, transform 1%)

```

**退出码** 0

**判定** PASS

## 八、规格疑问

无新增规格冲突。按本批D7裁决验图谱就绪与最终完成分离、S12后done、恢复跳过已提交checkpoint。供应商已计费而进程退出前本地未取得确定usage的窗口仍按D7单列。

## 九、结论摘要

总判定PASS，4条AC全部达成。round1生产入口缺失已通过build与原生Node四队列实际消费复验。共同基线全量verify与schema顺序检查通过。AGENT-02迟到usage与核验独立性复验均通过，本轮未发现跨feature失败或阻塞。
