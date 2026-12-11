# 验收报告 · ENGINE-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-03 |
| feature_title | 拓扑装箱与学习会话 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T4**（按本批派工单） |
| 报告生成时间 | 2026-12-11 22:37:33（Asia/Shanghai） |
| 代码基线 | dev HEAD `bea14a3afd473a374bf9e035a78f2e7e6c73b68d` + 派工单指定 19 文件候选 |
| 候选 SHA256 | `c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad` |
| 验收方 | 独立验收子 Agent，本次全新上下文、未参与实现 |
| 判定 | **PASS** |

初始派工指纹 `761d28847cd039f21f02285970aca6c5c8b0b6c288fd650cb52319eabb4db3ff` 后由父方补充更正两处 pure-rand 版本文档。实际候选指纹与父方冻结后的 `c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad` 相符，安装包和锁文件版本为 `pure-rand@8.4.2`。父方后来新增的 `H:/ExamGraph/docs/dev-diary-2026-12-11.md` 属候选外日报，记录为父方工作。

## 二、验收结果

**总判定 `PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 200 组 / 1969 次约束顺序检查零违例，见六 AC1。 |
| AC2 | PASS | 200 组 / 830 个日容量检查零违例，见六 AC2。 |
| AC3 | PASS | 90 分钟单节点两组均为 core36 + practice54，跨日保持邻接，见六 AC3。 |
| AC4 | PASS | 45 分钟正例分组，其余三组不合并，原子任务保持，见六 AC4。 |

### 本轮完整 AC 原文

#### AC1

- criterion `任务顺序满足硬先修在前（I3）`
- check `随机 200 组断言`
- evidence `违例数 0`

#### AC2

- criterion `每日总时长不超当日容量`
- check `随机断言`
- evidence `违例数 0`

#### AC3

- criterion `长节点的 core/practice 按 40%/60% 相邻排列且总时长守恒，可跨日`
- check `在有充足连续容量和跨日容量的两组输入核对 task、节点 ID 和分钟数`
- evidence `两个分段顺序、占比与总分钟，按同一计量精度比较`

#### AC4

- criterion `同日相邻 3 个 core 合计 ≥45 分钟可组成会话，Plan.tasks 保留原子任务`
- check `对恰好 45 分钟、不足 45 分钟、跨日及被 practice 隔开的序列分别派生分组`
- evidence `逐组原 task ID 和分钟；合格正例一组，其余不触发合并`

## 三、通过 / 失败原因

全部 AC 达成。200 组 / 1969 次约束顺序检查零违例，见六 AC1。 200 组 / 830 个日容量检查零违例，见六 AC2。 90 分钟单节点两组均为 core36 + practice54，跨日保持邻接，见六 AC3。 45 分钟正例分组，其余三组不合并，原子任务保持，见六 AC4。

实现与断言定位为 `H:/ExamGraph/packages/engine/src/pack.ts:57 与 H:/ExamGraph/packages/engine/src/session.ts:10`。批次检查通过，完整命令、stdout/stderr 与退出码归档于 `H:/ExamGraph/qa_reports/ENGINE-03-round1.md` 第七节。

## 四、复现步骤

环境为 Windows 11、Node v22.20.0、pnpm 11.1.3，当前工作区依赖已安装。以下命令针对本报告共同候选基线执行。

第六节 AC 附录中的四条命令使用本节脚本。为在新终端复现，将以下完整脚本写入一个新的 OS 临时目录，示例文件名 `qa-03.mjs`，再执行下列命令。脚本通过绝对路径导入构建后的正常公开入口，所有输入由验收方独立构造。

```bash
cd H:/ExamGraph
pnpm --filter @examgraph/engine build
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC1
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC2
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC3
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC4
```

### 独立复现脚本全文

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as engine from 'file:///H:/ExamGraph/packages/engine/dist/index.js';
import { SprintDeferSchema, WeightSchema, ExamQuestionSchema, ScopeSignalSchema, HomeworkItemSchema } from 'file:///H:/ExamGraph/packages/schema/dist/index.js';
const { planSchedule, packTasks, selectNodes, deriveSessions, buildEffectiveGraph, fuseWeights, estimateDuration } = engine;
const params = { target: 80, pPost: .85, pFloor: .15, margin: 0, softMode: 'discount', softDiscount: .15, bufferRatio: 0, minChunk: 15, splitThreshold: 60, stabilityBoost: 1.15, swapRounds: 50, confusionThreshold: .62, diagramBudget: 24 };
const node = (id, minutes = 30, weight = 10, extra = {}) => ({ id, chapterId: 'ch', title: id, summary: '', nodeType: 'concept', difficulty: 3, pageSpan: { docId: 'doc', from: 1, to: 1 }, minutes, weight: { value: weight, confidence: .8, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } }, evidence: [{docId: 'doc', page: 1, blocks: ['b']}], terms: [], ...extra });
const edge = (source, target, type = 'hard') => ({id: `${source}->${target}`, source, target, type, confidence: 1, why: 'qa', evidence: [], origin: 'rule'});
function request(nodes, edges = [], days = [180], overrides = {}) {
  const p = {...params, ...overrides};
  const graph = buildEffectiveGraph({schemaVersion: 2, courseId: 'qa', name: 'qa', license: 'MIT', docs: [], chapters: [{id:'ch',title:'qa',order:0}], nodes, edges, exams:[], scope:[], homework:[], signalSummary:{examCount:0,hasScope:false,hasHomework:false,overallConfidence:'low'}}, {edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}}, {softMode:p.softMode});
  return {input:{graph,nodeStates:{},done:[],params:p,budgetRemaining:days.reduce((s,m)=>s+Math.floor(m*(1-p.bufferRatio)),0)},dailyBudget:days.map(minutes=>({minutes})),params:p};
}
function rng(seed) { let a = seed >>> 0; return () => { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function randomRequest(random, index) {
  const integer = (lo,hi) => lo + Math.floor(random()*(hi-lo+1));
  const count = integer(5,120);
  const nodes = Array.from({length:count},(_,i)=>node(`q${String(i).padStart(3,'0')}`,integer(5,180),integer(1,1000),{difficulty:integer(1,5)}));
  const total = nodes.reduce((s,n)=>s+n.weight.value,0);
  for (const n of nodes) {n.weight.value = 100*n.weight.value/total; n.weight.confidence = random();}
  const density = [.03,.15,.45][index%3];
  const edges = [];
  for(let i=0;i<count;i++) for(let j=i+1;j<count;j++) if(random()<density) edges.push(edge(nodes[i].id,nodes[j].id,random()<.7?'hard':'soft'));
  const days = Array.from({length:integer(1,7)},()=>integer(0,900));
  const r = request(nodes,edges,days,{bufferRatio:integer(0,25)/100,softMode:index%2?'promote':'discount',minChunk:[5,10,15][index%3],splitThreshold:[45,60,90][index%3]});
  for (const n of nodes) {if(random()<.85)r.input.nodeStates[n.id]={p:integer(0,100)/100};if(random()<.07)r.input.done.push(n.id);}
  r.input.forcedInclude=nodes.filter(()=>random()<.06).map(n=>n.id);
  return r;
}
const probability = (r,id) => r.input.nodeStates[id]?.p ?? r.params.pFloor;
const unmastered = (r,id) => !r.input.done.includes(id) && probability(r,id)<r.params.pPost;
const approx = (a,b) => assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const mode = process.argv[2];
if(mode==='03-AC1') {
  const seed=12110301, random=rng(seed);let checks=0,nonVacuous=0;
  for(let i=0;i<200;i++) {
    const r=randomRequest(random,i), before=digest(r), out=planSchedule(r);
    for(const e of r.input.graph.constraintEdges) {
      if(!out.main.includes(e.target)||!unmastered(r,e.source))continue;
      const pre=out.tasks.flatMap((t,k)=>t.nodeId===e.source?[k]:[]), post=out.tasks.flatMap((t,k)=>t.nodeId===e.target?[k]:[]);
      assert.ok(pre.length>0 && post.length>0);assert.ok(Math.max(...pre)<Math.min(...post));checks++;
    }
    if(out.tasks.length)nonVacuous++;
    assert.equal(digest(r),before);assert.deepEqual(planSchedule(r),out);
  }
  assert.ok(checks>0);console.log(JSON.stringify({AC:mode,seed,runs:200,constraintOrderChecks:checks,plansWithTasks:nonVacuous,I3Violations:0,determinismChecks:200,inputMutationViolations:0}));
}
if(mode==='03-AC2') {
  const seed=12110302, random=rng(seed);let checks=0,maxExcess=-Infinity,positiveDays=0;
  for(let i=0;i<200;i++) {
    const r=randomRequest(random,i),out=planSchedule(r);
    r.dailyBudget.forEach((day,index)=>{const capacity=Math.floor(day.minutes*(1-r.params.bufferRatio));const used=out.tasks.filter(t=>t.day===index+1).reduce((s,t)=>s+t.minutes,0);maxExcess=Math.max(maxExcess,used-capacity);assert.ok(used<=capacity+1e-7);if(used>0)positiveDays++;checks++;});
    assert.ok(out.tasks.every(t=>t.minutes+1e-7>=r.params.minChunk));
  }
  console.log(JSON.stringify({AC:mode,seed,runs:200,dailyCapacityChecks:checks,daysWithTasks:positiveDays,maximumUsedMinusCapacity:maxExcess,violations:0}));
}
if(mode==='03-AC3') {
  for(const days of [[90],[40,60]]) {
    const r=request([node('long',90,100)],[],days),out=planSchedule(r);
    assert.equal(out.tasks.length,2);assert.deepEqual(out.tasks.map(t=>t.kind),['core','practice']);assert.ok(out.tasks.every(t=>t.nodeId==='long'));approx(out.tasks[0].minutes,36);approx(out.tasks[1].minutes,54);approx(out.tasks.reduce((s,t)=>s+t.minutes,0),90);
    assert.deepEqual(out.tasks.map(t=>t.day),days.length===1?[1,1]:[1,2]);
    console.log(JSON.stringify({AC:mode,dailyBudget:days,tasks:out.tasks.map(({id,nodeId,kind,day,minutes})=>({id,nodeId,kind,day,minutes})),ratios:out.tasks.map(t=>t.minutes/90),totalMinutes:out.tasks.reduce((s,t)=>s+t.minutes,0),tolerance:1e-7}));
  }
}
if(mode==='03-AC4') {
  const tasks=planSchedule(request(['a','b','c'].map(id=>node(id,15)),[],[45])).tasks;
  const cases={exact45:tasks,below45:tasks.map(t=>({...t,minutes:14})),crossDay:tasks.map((t,i)=>({...t,day:i===2?2:1})),practiceBetween:[tasks[0],{...tasks[0],id:'interrupt:practice',nodeId:'interrupt',kind:'practice'},tasks[1],tasks[2]]};
  for(const [label,input] of Object.entries(cases)) {const before=digest(input),sessions=deriveSessions(input);assert.equal(sessions.length,label==='exact45'?1:0);assert.equal(digest(input),before);if(sessions.length)assert.deepEqual(sessions[0].taskIds,input.map(t=>t.id));console.log(JSON.stringify({AC:mode,label,tasks:input.map(({id,kind,day,minutes})=>({id,kind,day,minutes})),sessions,atomicTasksPreserved:true}));}
}
console.log('CHECK PASSED '+mode);
```

**复现稳定性** 固定 seed 与本候选基线时统计和断言可重复。测试时长、时间戳、日志中进程 ID 会随执行变化。

**最小复现数据** 本节临时脚本中的内联输入、固定随机 seed 及边界样本。

## 五、解决方案

本轮验收通过，交付方案可直接归档。涉及文件为 `H:/ExamGraph/packages/engine/src/pack.ts:57 与 H:/ExamGraph/packages/engine/src/session.ts:10`，本轮所需修复改动为零。回归时保持本节验证过的行为，并对上述文件的后续变更复跑本报告全部 AC、批次 `pnpm verify` 和 `pnpm schema:check`。

回归风险包括 碎片回滚、跨日拆分邻接、先修完成顺序及会话原子任务保留。

## 六、证据附录

各 AC 的日志来自各自独立执行的命令。stdout/stderr 均为捕获原文，未裁剪或改写。ENGINE-05 的不同 AC 即使覆盖相同测试，也来自不同次执行的独立捕获。

### AC1

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC1
```

**stdout 原文**

```text
{"AC":"03-AC1","seed":12110301,"runs":200,"constraintOrderChecks":1969,"plansWithTasks":193,"I3Violations":0,"determinismChecks":200,"inputMutationViolations":0}
CHECK PASSED 03-AC1
```

**stderr 原文**

```text

```

退出码 `0`。

**判定 `PASS`**

### AC2

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC2
```

**stdout 原文**

```text
{"AC":"03-AC2","seed":12110302,"runs":200,"dailyCapacityChecks":830,"daysWithTasks":503,"maximumUsedMinusCapacity":0,"violations":0}
CHECK PASSED 03-AC2
```

**stderr 原文**

```text

```

退出码 `0`。

**判定 `PASS`**

### AC3

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC3
```

**stdout 原文**

```text
{"AC":"03-AC3","dailyBudget":[90],"tasks":[{"id":"long:core","nodeId":"long","kind":"core","day":1,"minutes":36},{"id":"long:practice","nodeId":"long","kind":"practice","day":1,"minutes":54}],"ratios":[0.4,0.6],"totalMinutes":90,"tolerance":1e-7}
{"AC":"03-AC3","dailyBudget":[40,60],"tasks":[{"id":"long:core","nodeId":"long","kind":"core","day":1,"minutes":36},{"id":"long:practice","nodeId":"long","kind":"practice","day":2,"minutes":54}],"ratios":[0.4,0.6],"totalMinutes":90,"tolerance":1e-7}
CHECK PASSED 03-AC3
```

**stderr 原文**

```text

```

退出码 `0`。

**判定 `PASS`**

### AC4

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-03.mjs" 03-AC4
```

**stdout 原文**

```text
{"AC":"03-AC4","label":"exact45","tasks":[{"id":"a:core","kind":"core","day":1,"minutes":15},{"id":"b:core","kind":"core","day":1,"minutes":15},{"id":"c:core","kind":"core","day":1,"minutes":15}],"sessions":[{"taskIds":["a:core","b:core","c:core"],"day":1,"minutes":45}],"atomicTasksPreserved":true}
{"AC":"03-AC4","label":"below45","tasks":[{"id":"a:core","kind":"core","day":1,"minutes":14},{"id":"b:core","kind":"core","day":1,"minutes":14},{"id":"c:core","kind":"core","day":1,"minutes":14}],"sessions":[],"atomicTasksPreserved":true}
{"AC":"03-AC4","label":"crossDay","tasks":[{"id":"a:core","kind":"core","day":1,"minutes":15},{"id":"b:core","kind":"core","day":1,"minutes":15},{"id":"c:core","kind":"core","day":2,"minutes":15}],"sessions":[],"atomicTasksPreserved":true}
{"AC":"03-AC4","label":"practiceBetween","tasks":[{"id":"a:core","kind":"core","day":1,"minutes":15},{"id":"interrupt:practice","kind":"practice","day":1,"minutes":15},{"id":"b:core","kind":"core","day":1,"minutes":15},{"id":"c:core","kind":"core","day":1,"minutes":15}],"sessions":[],"atomicTasksPreserved":true}
CHECK PASSED 03-AC4
```

**stderr 原文**

```text

```

退出码 `0`。

**判定 `PASS`**

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` 六阶段 | PASS | 本节 7.1 完整输出与退出码。 |
| 公开契约、ADR-3、无密钥 | PASS | 本节 7.3 至 7.5。 |
| Schema 输出一致性 | PASS | 本节 7.2，32 份一致。 |
| 确定性与输入保留 | PASS | 六 AC1 的 200 组重复调用和输入快照，以及本节 7.6。 |
| 候选冻结与只写报告 | PASS | 本节 7.7 最终工作区核对。 |

### 7.1 六阶段完整验证原文

**实际执行命令**

```bash
cd H:/ExamGraph
pnpm verify
```

**stdout 原文**

```text
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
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
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  22:15:29
packages/schema test:    Duration  385ms (import 65%, tests 21%, transform 10%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  22:15:30
packages/docparse test:    Duration  1.46s (import 47%, tests 41%, transform 6%, worker 6%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  22:15:32
packages/media test:    Duration  223ms (import 51%, transform 20%, worker 18%, tests 10%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  22:15:31
apps/web test:    Duration  2.20s (environment 82%, import 15%, transform 1%, tests 1%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  22:15:30
packages/db test:    Duration  3.07s (tests 51%, import 46%, worker 2%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  11 passed (11)
packages/engine test:       Tests  184 passed (184)
packages/engine test:    Start at  22:15:30
packages/engine test:    Duration  49.06s (tests 95%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  22:16:20
packages/agent test:    Duration  205ms (import 49%, transform 21%, worker 19%, tests 11%, environment 1%)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  22:16:20
packages/eval test:    Duration  205ms (import 51%, transform 20%, worker 20%, tests 8%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1796998581880,"pid":88492,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796998581885,"pid":88492,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":4.010599999999954,"msg":"request completed"}
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  22:16:21
apps/api test:    Duration  929ms (import 54%, tests 41%, transform 4%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  9 passed (9)
      Tests  90 passed (90)
   Start at  22:16:22
   Duration  8.12s (tests 93%, import 6%, transform 1%)

== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 26 个源文件，命中 0 处

[packages/docparse] 扫描 42 个源文件，命中 0 处

合计：81 个文件，0 处违规（允许范围：0）
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-WpxJ0e/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-WpxJ0e/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-WpxJ0e/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-WpxJ0e/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**stderr 原文**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
$ pnpm -r test && vitest run
$ tsx scripts/check-boundaries.ts
$ tsx scripts/check-strict.ts
$ tsx scripts/check-strict.ts "--negative"
```

退出码 `0`。

### 7.2 JSON Schema 一致性原文

**实际执行命令**

```bash
cd H:/ExamGraph
pnpm schema:check
```

**stdout 原文**

```text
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

**stderr 原文**

```text
$ tsx scripts/export-json-schema.ts --check
```

退出码 `0`。

### 7.3 包构建与公开入口

**实际执行命令**

```bash
cd H:/ExamGraph
pnpm --filter @examgraph/engine build
```

**stdout 原文**

```text
[34mCLI[39m Building entry: src/index.ts
[34mCLI[39m Using tsconfig: tsconfig.json
[34mCLI[39m tsup v9.0.0
[34mCLI[39m Using tsup config: H:\ExamGraph\packages\engine\tsup.config.ts
[34mCLI[39m Target: node22
[34mCLI[39m Cleaning output folder
[34mESM[39m Build start
[32mESM[39m [1mdist\index.js     [22m[32m42.37 KB[39m
[32mESM[39m [1mdist\index.js.map [22m[32m115.36 KB[39m
[32mESM[39m ⚡️ Build success in 146ms
[34mDTS[39m Build start
[32mDTS[39m ⚡️ Build success in 999ms
[32mDTS[39m [1mdist\index.d.ts [22m[32m16.27 KB[39m
```

**stderr 原文**

```text
$ tsup
```

退出码 `0`。

**实际执行命令**

```bash
cd H:/ExamGraph
pnpm --filter @examgraph/engine exec node --input-type=module -e "const m=await import('@examgraph/engine'); for(const name of ['packTasks','deriveSessions','classifyTiers','floorNodes','planSchedule','fuseWeights','estimateDuration','estimateReadingMinutes']) { if(typeof m[name]!=='function') throw new Error(name); console.log(name+' public export OK'); }"
```

**stdout 原文**

```text
packTasks public export OK
deriveSessions public export OK
classifyTiers public export OK
floorNodes public export OK
planSchedule public export OK
fuseWeights public export OK
estimateDuration public export OK
estimateReadingMinutes public export OK
```

**stderr 原文**

```text

```

退出码 `0`。

### 7.4 契约、候选密钥模式、纯函数调用与安装许可

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/audit.mjs"
```

**stdout 原文**

```text
candidateSHA256=c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad
HEAD=bea14a3afd473a374bf9e035a78f2e7e6c73b68d
trackedFilesChangedSinceQABaseline=[]
schemaAndApiDiff=""
existingPackageEntryAndRuntimeDependenciesPreserved=true
removedExistingExports=[]
addedApprovedExports=["packTasks","PackInput","PackResult","ScheduledTask","deriveSessions","StudySession","DEFER_NOTICE","classifyTiers","floorNodes","planSchedule","ScheduleInput","TierInput","fuseWeights","FuseWeightsInput","FuseWeightsResult","estimateDuration","estimateReadingMinutes","EstimateDurationInput","DurationEstimate"]
candidateSecretPatternHits=0
newProductionSourcesForbiddenIOTimeRandomHits=0
{"dependency":"fast-check","version":"4.11.0","license":"MIT","installedLicenseFirstLine":"MIT License","containsMITPermission":true}
{"dependency":"pure-rand","version":"8.4.2","license":"MIT","installedLicenseFirstLine":"MIT License","containsMITPermission":true}
```

**stderr 原文**

```text

```

退出码 `0`。

复现审核时将下列 JSON 保存为同一 OS 临时目录下的 `baseline.json`，将随后脚本保存为 `audit.mjs`。该快照为验收开始时的 314 个 tracked 文件原始字节摘要，候选外父方日报在其后新增。

```json
{
  "paths": [
    "examgraph.md",
    "feature_list.json",
    "docs/handoff.md",
    "docs/upstream-reuse.md",
    "packages/engine/package.json",
    "pnpm-lock.yaml",
    "packages/engine/src/index.ts",
    "packages/engine/src/pack.ts",
    "packages/engine/src/session.ts",
    "packages/engine/src/tiers.ts",
    "packages/engine/src/weights.ts",
    "packages/engine/src/duration.ts",
    "packages/engine/src/__tests__/planning-fixtures.ts",
    "packages/engine/src/__tests__/pack.test.ts",
    "packages/engine/src/__tests__/tiers.test.ts",
    "packages/engine/src/__tests__/weights.test.ts",
    "packages/engine/src/__tests__/duration.test.ts",
    "packages/engine/src/__tests__/generators.ts",
    "packages/engine/src/__tests__/property.test.ts"
  ],
  "hash": "c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad",
  "hashes": {
    ".env.example": "b0a824656f50d193f7a1b52f739b423c03b825e21907d1edfff91c0cbc8a964b",
    ".gitattributes": "e2c9d1a468d895a5497ad0717c9375386187f42699c37746a2face85d4a7ba17",
    ".github/workflows/ci.yml": "ff508b5393a92ecaa6d4e329927886f973c80b440948c705ea87ce4b96b07049",
    ".gitignore": "8978e0802d984979157d2473168d9090431f46cc4bfe393116f6bd245326c476",
    ".npmrc": "7151cf397def0c2cb0ab65643701d27d335a72c90f775675b5f826bc7005818a",
    ".prettierignore": "864584dac2194a4ef380381ace387f1f6dce4ad95aa34e1acba869feb7ade2e4",
    ".prettierrc": "bf48eab5c1a1dfe49056fedc555b55d05d494954c2878569b257e413c81c013c",
    ".trae/rules/git-commit-message.md": "41ca0590713b78ada1b65228591d374744725c0c7f69b28f29cf118337b106ab",
    "AGENTS.md": "1cdfcc3eeb62215d9b20af27a1d90851fe87e73ad198c5bc3aefe89cb0955d6c",
    "apps/api/package.json": "60aaa79668c7fe972fba978040dda8e5c0b086a41ee1a04ae1f12a785ce63d51",
    "apps/api/src/adapters/pdf-title.test.ts": "ec55449115165f1c0eafa911e768abfb90f64f42560d507b33c05d27ea5dae71",
    "apps/api/src/adapters/pdfjs.test.ts": "32ad7e3d27d2520aac93e23a546688eff726e1703831a5cc00c96e29bc6d9b5b",
    "apps/api/src/adapters/pdfjs.ts": "278b1509b820fd4a1194fc9c23f70b188369c9199823b6ead4799e45bcdf651e",
    "apps/api/src/db.test.ts": "677ea80f97ec86389877926745066f370c7c3638398eea74e484d55784ec06f4",
    "apps/api/src/db.ts": "2da6b71d1bf4963b2d34475dcd2f53ce184ab3d4ad6b7063a699f6072e073143",
    "apps/api/src/server.test.ts": "2efaabbe9d7d054252b12662bba7c7cce83bedaf9e673a5b7a92abe7c2b6d99f",
    "apps/api/src/server.ts": "cda605081775d8dc0cf2096d5a3f4b77c2c747db4a63ea22d96b28033d5f8a9b",
    "apps/api/src/workers/render-lock.test.ts": "1ce479f3bb670f3e90f0ca99a0db51cabd758a11f5ebc576701d33a21f6aaf60",
    "apps/api/src/workers/render-lock.ts": "dcd1e81ac9f718e1a1538b9f6dd89784acbeca5299cd54eb1c50cb04f1461ab7",
    "apps/api/src/workers/render.test.ts": "56cafd57d9b64b772d70414768911d006b583254511f016a4f4941a0e6d8a727",
    "apps/api/src/workers/render.ts": "cf1941acd84c45d66268f60ad3c2d4b93f8cddf90eec2f203a5aa61e4ce98077",
    "apps/api/tsconfig.json": "fd6aef9c3ad919d9eae389e50d7b883810d537f818737214834b78e6d57a75d9",
    "apps/api/tsup.config.ts": "a866a21b7fb0cc153df3f87416b030bc05ce4f9e47892736135ee0bf8dd5173b",
    "apps/api/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "apps/web/index.html": "a84fbab4e068eec4f333a4c214bdc8e3f62885cd6c3da12eb976606466366b68",
    "apps/web/package.json": "4c2f80d6cda8cf1ca7cd9f88af4a60e5fcd5534e3d197f1875bec430d3767e38",
    "apps/web/src/App.vue": "022a5b22ea7e30bcd132aa99a45cabecf1223ebdaa3f0c6533ba1af96c65c809",
    "apps/web/src/env.d.ts": "f80cc064dc27214e95477f0bed8842c6a5b0cf77241793ea008ab6a5218096b4",
    "apps/web/src/main.ts": "84272c67f7334e37b9b2355eb1a12e2b4adffde5fe4ec11e3661fb5f4c44b541",
    "apps/web/src/views/HomeView.test.ts": "beb164fb0955de6e9df8dd1da8514b1fcefd825429fb5c1183384c9af1884631",
    "apps/web/src/views/HomeView.vue": "68afbcef9537c021198f3e7a6e9a6072e5a85ceb363ad2e4668526669788d5f7",
    "apps/web/tsconfig.json": "70209e898e569fa2ba60de7bb25c401410356cb35915fa3a7cd8746b8fddc9d2",
    "apps/web/vite.config.ts": "47cf4f0f4ca2b09fad49d70a1301e2e153db1c1baf90ba04d70a80d355d37dba",
    "apps/web/vitest.config.ts": "43e60e8e0ae8653717dbc137640865f90b65a82975fd0352042742182bda5354",
    "data/fixtures/annotation/track01-annotator-a.json": "da25be152b0bec79d5648f0856cc9d965ddc6b1eb733aaca019e3c91605c47d6",
    "data/fixtures/annotation/track01-annotator-b.json": "6ab48e0422d32cfa26b513ffa837d738994d4e4e1d2240ce8994bbbc487b6ed4",
    "data/fixtures/annotation/track01-round1-result.md": "becb0b552be420b7cd96dee8249668c3a254774ab7c8d67bdd8477445bc5ca01",
    "data/fixtures/pptx/anatomy-supplement/brain.png": "752d8d49c5e21fd893a49a451d708c21feb5154999f3a7c3fc8ff50a23d68844",
    "data/fixtures/pptx/anatomy-supplement/kidney.png": "c6be1fdfddb42c279bd71e5b0e3a2e267c3691c58cf9aa716cd9683b33549200",
    "data/fixtures/pptx/anatomy-supplement/license.md": "1f56b4b1d75ef42c452dd33ea99ac996c058ea8d063f54d3cc9d723fa8dab6e6",
    "data/fixtures/pptx/anatomy-supplement/liver.png": "9d4801437975ec711b21ff7f22bc2687034d3c1e48a179a2f5ae95333a11a64a",
    "data/fixtures/pptx/anatomy-supplement/lungs.png": "c168caf58aa2028d49eb2e0f6b51c630aa2b8a5bde2861b5c4e0543d3e28149c",
    "data/fixtures/pptx/anatomy-supplement/neuron.png": "4e33cf7e3486e2464016c03d639df394efcfe9cf80a6e36ba422f1fb90e4c513",
    "data/fixtures/pptx/anatomy-supplement/stomach.png": "bb93ca38de8c60681abb93a79b422f412ff45522b086395bbc5dcc0a3dec6fb2",
    "data/fixtures/pptx/cjk-fonts.pptx": "3e6842a4a8457c40be2c9753a7daee9c0684827e53b6da941f4e1f8819ec819a",
    "data/fixtures/pptx/computer-networks/01-overview.pptx": "3cf3ebfe482be1c914da5e13561e08160f3fef301ec7e293133f340445411fcd",
    "data/fixtures/pptx/computer-networks/license.md": "a0e3746dd8645f07391e298574f20f10dc3f3e6736b87d443e51d7294452e482",
    "data/fixtures/pptx/data-structures/exam-papers-p1-6.pdf": "d6c007f2b07db9f2cf98968a07fda8d1091f622228493ee57eb1bbf98b57701d",
    "data/fixtures/pptx/data-structures/license.md": "11b1595ed95b1eedcb9ca6f807fc9dab7508c96a66c5146ed60a1ebb929f8ebc",
    "data/fixtures/pptx/discrete-math/10-groups-and-rings.pptx": "89791d34a5d64d4ead0de27dcf91b7d7117ec294379da22e2fb5140b392cfaf8",
    "data/fixtures/pptx/discrete-math/license.md": "d73a2734345741dd52ffe69aded3e02e3c39c0b3650d340257abe9cab1f72cc1",
    "data/fixtures/pptx/empty-slide.pptx": "f6a3aa9aa3a53690abe13faf1c35fa4f07ad96ad22f3be1a81307d1ea5e1ad8e",
    "data/fixtures/pptx/jurisprudence/license.md": "271190a2afe7b15ca5296bdc263e8890195fafff0d751b5b1043b29d9c1656b5",
    "data/fixtures/pptx/jurisprudence/philosophy-of-law.pdf": "8744342e0f1bb2f7e569cde6e32d5c81c8cab381e534c7f3deb2803670315b77",
    "data/fixtures/pptx/linear-algebra/license.md": "7b28edb758defad0ff9bc29a8b1f0f3a708b6bff38cd84eff06434e96cac568b",
    "data/fixtures/pptx/linear-algebra/notes.pdf": "33421cc9a39ff8473c2b7d04a1fd5b4a4d12a8be72913dab9fff59d8c12ffce3",
    "data/fixtures/pptx/manifest.json": "7fe26202e92634f5467223b0ac0e1fb69f9fe58b87490ba8c4890f52600606af",
    "data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx": "73f36e7e091b5675b4e0dd00463bece5db783dd86e9d571e77ba568d4fd4c706",
    "data/fixtures/pptx/microeconomics/license.md": "ce1eb08aa0f137e98bdc195f95027dea4ccbdf62f0adc84be605fe69811f2c79",
    "data/fixtures/pptx/minimal.pptx": "3670ec2e0ea101bfa93618b3487890404f7d7c53c2ceb65b9f51576f1f3986ce",
    "data/fixtures/pptx/mixed-shapes.pptx": "ef0832cf4217f66baa583dff485c28f2949275ffefb04efee48fbd4f4b51de66",
    "data/fixtures/pptx/modern-history/license.md": "4a58db7c114984fd2f20c8036e7f49c0e9c91cb64c998654564d75a194213f20",
    "data/fixtures/pptx/modern-history/outline-notes.pdf": "f8f9b497d1aa5fd0d0546fc3e39ffa6abdc937d74ad6f60088f1a035b1aa5fdf",
    "data/fixtures/pptx/notes-heavy.pptx": "a5de8d9343cf90719a90a73286fe91b94a259eb7334c031f976a378dc92dd688",
    "data/fixtures/pptx/out-of-order.pptx": "bab55f8235af15b096cc6860586b3d79080e686804dc7b9226f59e9944ae5746",
    "data/fixtures/pptx/pacific-war-history/Japanese-Occupation-of-Guam.pptx": "5fdd8d5cfd574c8c7a1f664c167d789b92f774649d745f120a145c0522ac1fb7",
    "data/fixtures/pptx/pacific-war-history/license.md": "55751e8ff48df9e02b1169cc90582ef6d64ba1abbf5a17032623dc13933bc906",
    "data/fixtures/pptx/parse03-truth-review.md": "645336cc4de29f9ec5ed7992d850e0b0dfc12e9a4d9a8217109e3ac984efc952",
    "data/fixtures/pptx/parse03-truth.json": "dddbca3c5c25fb536b3141b1b1434b5475be2acaeb7843494bd755df8d71a28e",
    "data/fixtures/pptx/physiology/license.md": "ca80b54351a7b9141c88d856d1c180dc92d15bb6ae62678d25eedd6020c336c2",
    "data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx": "4178a4fd9bb68375b667ffac5597aeb6503df4155985960b75f6356a711d240e",
    "data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx": "9b537e7503a7c2d124d38cddafb34dbb4a91ad529b082d999ec03a4d8e749c35",
    "data/fixtures/pptx/probability/license.md": "a8c601f0173d7905440f5bf0f958a503830802d9f96d655e723427372a096369",
    "data/fixtures/pptx/public-health-prevention-effectiveness/introduction-to-prevention-effectiveness.pptx": "e5c8de6c218cacfc2efcf4d684966bb353940510b56c94395fbca8af0fb3e043",
    "data/fixtures/pptx/public-health-prevention-effectiveness/license.md": "739564a8ca6b006df628035d8a0176ba1d672b4c28dbe2de865cc091f87e7f7c",
    "data/fixtures/pptx/public-health-surveillance/introduction-to-surveillance.pptx": "8e08272a7ecc4d4172777b2625c8984d6e7f88d93aaa674050286c816a80c3c2",
    "data/fixtures/pptx/public-health-surveillance/license.md": "5a7f2f5b8c165540b44ddffa13ee7ee3aa2d5ad5807c45533045c3fe89289f26",
    "data/fixtures/pptx/web-applications/03-web-applications.pptx": "5256a77798360634517506a9d1a2a4db7e2ec35fec51f4d1bd867bf818311154",
    "data/fixtures/pptx/web-applications/license.md": "2ce7014241612450eb2dc65d242d7f5ac3958a64968823beab531b4400d63008",
    "data/reports/parse-matrix.json": "553c4ee816bbb281310f5ef54a35e8fc6fa1eccc43b132efc9e9a453f47561e9",
    "data/samples/sample.pptx": "3e6842a4a8457c40be2c9753a7daee9c0684827e53b6da941f4e1f8819ec819a",
    "deploy/cron.d/examgraph-partitions": "5f722681349ce5b53b6d230c444aaf39d0e1e6bcdfb424d0bf93bc42d21ed86d",
    "docker-compose.yml": "77fb8880991579589a8b2ff54c957f5a876bbe891289e076df78be356dc29673",
    "docker/Dockerfile.libreoffice": "3ae48e3b6943652224af580c72bd9af171327337a5ffeed34f0a920353f2ed87",
    "docker/init.sql": "d2d56d405389c831d0d3aeebd56d075eadc9af2de5c4135832f6966dde83bd5a",
    "docker/lo-healthcheck.pptx": "7aa4126b7e352c30c600c2ca5e24c157fbec0c3b5fcd5472aac1cbad84d41818",
    "docker/lo-healthcheck.sh": "6187638db3045804d125eeb61d12a1b7bf0c59966de0a49e3c44b3978676c63a",
    "docs/annotation-guide.md": "e3265de846712ee0d0836e939ec53cb5f4fc6e002b7feadcc65afc92accb687a",
    "docs/dev-diary-2026-12-09.md": "d60972ea8f15270ab069dd8983cd1b841ebcb9ca4fe573e5b61883c897f23ae1",
    "docs/handoff.md": "47bf5390b8c606c0fe5bfd7e6351126f375762dbec5318ca8fd69ea74f38159f",
    "docs/kickoff_prompt.md": "f7cc6cb162eab7d2ab4929a82653b320c68a4f655846c3b0bd0473cc7f37acbe",
    "docs/upstream-reuse.md": "07965786cc5dd0e0736e0cafbdc23758674051a700a5a428c216ce9e0a9e0f9e",
    "eslint.config.js": "ec5d8cf79a490d470d7475d1bc2171465f45490cef5ef795517a89d68c58a694",
    "examgraph.md": "343ddc37f82ce96fd37af3b3b4f4c9002ec8b780d359e9365dba495d9ba59cad",
    "feature_list.json": "d9fd1c6ad3989ed8ed215bfbcf84d7538e6de553c603e5b6574c779b7cb28225",
    "package.json": "2e3e3e43f6b734dd94064238055154629b70ecb416f974aea0d2bcbbd19322de",
    "packages/agent/package.json": "c7dfdb8e267ea7a0e85af1c748b426a3bd4a5c063cdfb86ba226aeb2673fc154",
    "packages/agent/src/index.test.ts": "aa3d5f8ce72c18473280667f47b4dd65375bf5c9c89477a47cc1d9747fa639bf",
    "packages/agent/src/index.ts": "c2187b0437878dc32db459ea331325095c6555623a840001651793bf291b6170",
    "packages/agent/tsconfig.json": "fd6aef9c3ad919d9eae389e50d7b883810d537f818737214834b78e6d57a75d9",
    "packages/agent/tsup.config.ts": "c78e1a64e925dd44b26b1fba00900a06b7d976a634df5efecc65f709ebb989fa",
    "packages/agent/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "packages/db/drizzle.config.ts": "2ace75afba50b27612bc9a5ac156eb2af2108d0f72be9902cefc4ece26132d72",
    "packages/db/drizzle/0000_numerous_madame_web.sql": "3533240bbb899bf304ec44c38ba27c6fb34ffdafb1ef6189502ea635fc738d8d",
    "packages/db/drizzle/meta/0000_snapshot.json": "e3713391474769914b6200be0fad108cbe7fa76af34d2d8f6ae940ba5d5ba0c7",
    "packages/db/drizzle/meta/_journal.json": "bf9e3929c2b2e281339166e3b2faf48a8df39f33f516d6ce902c72ebe95fb5d8",
    "packages/db/package.json": "78b078b232ab0b250d5169bbaf326fd9633aebd50bad6989afc58f8d57d1b30d",
    "packages/db/src/__tests__/migration.test.ts": "5332ab09a489340c47b3f56417514909f67d316b6a4ef988b4a9f63b00c11b00",
    "packages/db/src/__tests__/schema-contract.test.ts": "58551a90a6d390ee522767ee14835a865c445d941a2eb3ae790af1f3743d13f0",
    "packages/db/src/index.ts": "bda4f539382ffdc0784b30646a0d5c22628bfb00602bb45d5e9025fcf4bccdff",
    "packages/db/src/schema.ts": "a13b332c4a9ba7f0ae25ac93a039d11dff2e5942963af147a1bef31ffa5c4f24",
    "packages/db/tsconfig.json": "8e6847cf3e90fca436c31330e54fd5e56be847f7550db608bdd9395db4bb9c46",
    "packages/db/tsup.config.ts": "c78e1a64e925dd44b26b1fba00900a06b7d976a634df5efecc65f709ebb989fa",
    "packages/db/vitest.config.ts": "3cc29367b07fd038e1f9b7e51f4d3cea471519d8b4f86ffd12bbbab379515f83",
    "packages/docparse/package.json": "5622db688be59893f17722b553c08d455a6a116b16fbd03df5c5313f87f8c5be",
    "packages/docparse/src/__tests__/degrade.test.ts": "cf365ffb23b3e4c09316cf1fdd7b45bc6801b4986d4c68ebe8753387de49210e",
    "packages/docparse/src/__tests__/fixtures/malformed.ts": "41386552d60f18122b708da4d5fb399632637c673c367b46ea2c1845da7735a3",
    "packages/docparse/src/__tests__/formula-latex-render.test.ts": "6de8e8335566567b43400848dc37ad18d3020831f52ff23233cac8715c41fed0",
    "packages/docparse/src/__tests__/image.test.ts": "565f7c9bc8013c1262457928ea0e9bfcd7e7ff509e1e718191518eb41cd05f5a",
    "packages/docparse/src/__tests__/mismatch.test.ts": "e0ffa19a6d2cf980ef5d4ffee08ae505b2770282a98401edb0a13debcacc7764",
    "packages/docparse/src/__tests__/pdf-title-inference.test.ts": "739addb84d0fcd8ca560fa568843188a7e48d6994dd6639a2c7e6cf5775ae4e1",
    "packages/docparse/src/__tests__/pdf.test.ts": "251476592e90743b219de962b9dbd4143f1ff946c61979a4903ddc706b4d858d",
    "packages/docparse/src/__tests__/pptx-formula.test.ts": "c1ff9fb380acaba29a8e4acc7be023ddea287d405b614c5c6c81e7a64b2e1b98",
    "packages/docparse/src/__tests__/pptx-normalize.test.ts": "0d4fa3f7870cfa6d9e3844d50e99fa5b88bf0c3be42068406fc471a19191b760",
    "packages/docparse/src/__tests__/pptx-order.test.ts": "fdc500c0b164df77f731e34f0965db1e3553a0fd7c486c124002891520527d05",
    "packages/docparse/src/__tests__/pptx-reading-order.test.ts": "90420126d97c0b0304cfe6b0b66b6a9f8c101a6279063bfb7243eab5b2e17b5c",
    "packages/docparse/src/__tests__/pptx-shapes.test.ts": "864d9daa74ee142a34333f0661d4b48ad00cfd50447a0bbf23b7982430c326e7",
    "packages/docparse/src/__tests__/regression.test.ts": "df50e8773949360ba13c53cb51b9a8ca430f00f69b759cee4027692b9f2cf289",
    "packages/docparse/src/__tests__/render.test.ts": "1eedbefef86b7a6ca6c94ad28789723ed4b90f909bc6af58537ae9154a811242",
    "packages/docparse/src/__tests__/vlm-caption.test.ts": "e3e14540c82977a29d7d965ab1d3268a80021b035cc85dbd0c681b268d3a9f5f",
    "packages/docparse/src/__tests__/vlm-trigger.test.ts": "0cbd1d56221ab2f0ebd66b28dd04efceed20041aac238c65afeb267661149c94",
    "packages/docparse/src/errors.ts": "e49435d452e6637f4fdd61044d38a1810ef9133dce57cbbb7309eec081f5ff1b",
    "packages/docparse/src/image/parse.ts": "a5385a0c1d1f4c4fa491ae2a8838c22f973e89dbdfc4986fa1395e9d3ed62747",
    "packages/docparse/src/index.test.ts": "6e5ad65a324deb6c8b2f8e0ddfaaf81564df352d758ed5066f2171794e7ace38",
    "packages/docparse/src/index.ts": "a8a35325c72c89c6c47af21519b8478fa4253c2efdc774040693eec984e4a647",
    "packages/docparse/src/mismatch.ts": "ca2ab316d55e16e9f9694887a8ba0cc54f45d89cd5d90171d570e7ca6862292b",
    "packages/docparse/src/pdf/parse.ts": "1899e156cabefcec14ba2c9629dac227d2c7170bda00b6ff08571e31de5131be",
    "packages/docparse/src/pdf/types.ts": "7e05ac54ee4a25ecdff5f868fc115f227cd338a43c55c24604f498cdf1242672",
    "packages/docparse/src/pptx/extraction.ts": "0267120c61f5b5f91853a379f343d74febe4e735991e795cbf30178b06484fd1",
    "packages/docparse/src/pptx/formula.ts": "44603c9a7dcbf32f9141b00616ecba7b9539afa2ecc19314b9e2547c9cf66ccc",
    "packages/docparse/src/pptx/normalize.ts": "e3fad4f135daec33aa5081e46e5fe2463acb8d0453465e4e351ed8f380f0fabf",
    "packages/docparse/src/pptx/notes.ts": "1a9ed81ef35e007c3eaf8abfc046a0627b9232d251e3e3afd4f5c3ab4c542a9c",
    "packages/docparse/src/pptx/order.ts": "ba031f889776b7aef8fdfa1ae960fe8a1546e298636a49739e72240b762bbf45",
    "packages/docparse/src/pptx/parse.ts": "7e089b3878a96430b49f8b0a642e076d01d5864d263431ab87fdc7107f7da5f9",
    "packages/docparse/src/pptx/reading-order.ts": "8c33aba1e7817f5b5c0fe175e9b76a0df470b0f9f033bc5e5fe71f95d8674293",
    "packages/docparse/src/pptx/rels.ts": "ae836a3b9acdec24be512f0be3c99991660ded1ea59fb400cb7d9f74cc7c62d4",
    "packages/docparse/src/pptx/shapes.ts": "2524c120184b4e52483fd4d53effb629270ecdbb0c7e703908c94e77a5bc572f",
    "packages/docparse/src/pptx/unzip.ts": "d606587168f97a0f6667d3b2e1bd06b5a7c8221ed9c41fe1c293e016b9e1da30",
    "packages/docparse/src/pptx/xml.ts": "5748466587057d49551337ebe55d9e45dee122c9061b290f9a463b24dc388902",
    "packages/docparse/src/render.ts": "ba48547b02edef66b8d22e69745dec61553936af210488c662eff0af87bbbdae",
    "packages/docparse/src/testing/fixtures.ts": "ac1e69ef78f0581ece31bb5a92ee797afe06071c3a802fc5c9548a487230aa58",
    "packages/docparse/src/testing/omml-truth.ts": "708ff43bb3230d4d8edeac2f4c56559d4bb5f635d8769aac470dc46944cc2e65",
    "packages/docparse/src/testing/pptx-builder.test.ts": "5bf5d47154e03a53d73e2cae5b959dd670d697f7c5c6ac1b57a52608b52d99b4",
    "packages/docparse/src/testing/pptx-builder.ts": "c36b7d69d23d85d4cd5f568d7f9064fb1abde1f044286708bd8ab92608ea6122",
    "packages/docparse/src/testing/truth.ts": "7351aa8e2b910e814a886c46774de002245214f2d95056355f32ec6b9d7e3f44",
    "packages/docparse/src/vision.ts": "b4be7e4b492c222af496db3e40167c946e992e98674efbf8d0990801169ce83a",
    "packages/docparse/src/vlm.ts": "1982ed9575a83bdfca02af1aa0da198a0e6adc8c12cb8629e42ebe19813b2e40",
    "packages/docparse/tsconfig.json": "fd6aef9c3ad919d9eae389e50d7b883810d537f818737214834b78e6d57a75d9",
    "packages/docparse/tsup.config.ts": "88afe62f23a9d65b22a4b7fb77080d3dd2389a0fe5489c7e288b8d8ec5b21142",
    "packages/docparse/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "packages/engine/bench/run.ts": "c9bc557cf85d30eaf3dcf0a74abc6d226865c92aff5944b42766bef0aea47213",
    "packages/engine/package.json": "01492cf8185e4716d21846a1f263adf60e4a861802ab28ef72a0eff012304db6",
    "packages/engine/src/__tests__/cycle.test.ts": "55116ae23a4be1fce7a078511d794ffae075a9f1c4ce3360483ba33685854170",
    "packages/engine/src/__tests__/effective-graph.test.ts": "12b9f0a50ef9a3229f695ef44ada253d4d733125145745435206faf2dfaf2ab4",
    "packages/engine/src/__tests__/grade.test.ts": "4fdbce075d7ad7cc6ba186b27f3b6b7ac63f777fd2342bf35e88ef3dcffb3dff",
    "packages/engine/src/__tests__/greedy.test.ts": "d5c0fcc37782f587a8e26b8e42bfc11c7abb7af92782dfa6dd782e46f67d8644",
    "packages/engine/src/__tests__/mastery.test.ts": "f979037d8c1f9ff716fd3cf0a1d105d560d590f87bb746c4cac2d1435329d39a",
    "packages/engine/src/closure.ts": "ddc09eacbca3895dd05d1a211b8c16a9249953f823915244535087d141e78d99",
    "packages/engine/src/cycle.ts": "4d4703e1403e6f2a20f457fa6863b6f18eb3b986f6ddc62796e53cfc12fc8b27",
    "packages/engine/src/effective-graph.ts": "cca36f772e002affd42da651fa0a8319bb46e17efd041c9af76aeb77c9172872",
    "packages/engine/src/grade.ts": "8f315d8e06fb0f849f41acbd876592bd979d9f8dfec3858d062f6ccf3f3066eb",
    "packages/engine/src/greedy.ts": "92c018f8467018744ad0d4e381258ec21b2f0e10edca5db2b524ebef4496f8ec",
    "packages/engine/src/index.test.ts": "2739745bd02dad38eae983e92ec9643906822acbf0b397a523bb7068b45920eb",
    "packages/engine/src/index.ts": "2e404b0454d423fbdf77dbeb06d5e5c31df99e76a7140dd4d9cb24c68f0477fa",
    "packages/engine/src/mastery.ts": "120aad2c8591e814cb5ef15985ef228fb67ec632f4a61226f8432eb4985fae26",
    "packages/engine/src/raw-import.d.ts": "13f5dfd97e59b0ebdf9154a057fc9a0ac3b56970621258d54ff7eba64a3a25a2",
    "packages/engine/tsconfig.json": "1fc88dfaca5c644122e8ff12220434c8bacdb79e4aa979b99343764357cf5404",
    "packages/engine/tsup.config.ts": "c78e1a64e925dd44b26b1fba00900a06b7d976a634df5efecc65f709ebb989fa",
    "packages/engine/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "packages/eval/package.json": "8acf1d1061633f59696379a5c1e7decee799b3992aa39579a43a72c8ba07efb9",
    "packages/eval/src/index.test.ts": "00eaa993b18da3ffe4caca7bbf0517aae39732ac7e05e22582f6ff1389131302",
    "packages/eval/src/index.ts": "4e06c601606deeadddafb2ef2bbe619cd234bbc8c234681e3d60bcf8737add51",
    "packages/eval/tsconfig.json": "fd6aef9c3ad919d9eae389e50d7b883810d537f818737214834b78e6d57a75d9",
    "packages/eval/tsup.config.ts": "c78e1a64e925dd44b26b1fba00900a06b7d976a634df5efecc65f709ebb989fa",
    "packages/eval/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "packages/media/package.json": "f88c01ff29e9d3de0f04a35f21bb03ef069da92932456247556556d556a41342",
    "packages/media/src/index.test.ts": "b8c63f240950d151286cbf68255144b64507f244814b68e51436f4829c4a5ac5",
    "packages/media/src/index.ts": "0661eccba44c4e23606b3e0b210769a35181c78ca27fd99b03c223fea97fe26f",
    "packages/media/tsconfig.json": "fd6aef9c3ad919d9eae389e50d7b883810d537f818737214834b78e6d57a75d9",
    "packages/media/tsup.config.ts": "c78e1a64e925dd44b26b1fba00900a06b7d976a634df5efecc65f709ebb989fa",
    "packages/media/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "packages/schema/package.json": "9db1edef6a9ee5621ff25d46a837a6172ca9d3077655ce714e4042df79bf34b5",
    "packages/schema/schemas/AudioAsset.json": "162edf435d19441272ddbb931588d9860b89d9745808b3eec4f9f8ed34fa5b24",
    "packages/schema/schemas/AudioSegment.json": "9a3aa9dbcd1a101210b40c78b71415cd9a4d788dc006d71c589d17b09e2039cb",
    "packages/schema/schemas/BBox.json": "df59950c513f792d723ac32b2cf4e088be043360f4c7566439e722123d378b1f",
    "packages/schema/schemas/Chapter.json": "982e0199d3bd61a07734ca767a997451de64be75a9862af707005db0ae532c77",
    "packages/schema/schemas/ConfusionFactors.json": "27634393ab88611967c7fb1b3c0b8d4e5c36c714ae6a0309495971ee68aa1e1d",
    "packages/schema/schemas/CourseGraph.json": "ec02572364cdff6add7913759c6ed47a111a6ae34323f8307be5ff21ca18c02f",
    "packages/schema/schemas/DiagramEdge.json": "6f4b27c8dfd3519a15658094d5a31faeb6b9897b8d0171ad147776adc1d4df66",
    "packages/schema/schemas/DiagramNode.json": "8f3d02fe9997a706d010de3c5a1a7eb82e4a360b68dbfbdde8a04f4c261ebee8",
    "packages/schema/schemas/DiagramSpec.json": "0f30352fa79df1d37f9c4f8543257bb1a532ba52bd502b53e124d51a2d227ab9",
    "packages/schema/schemas/DocBlock.json": "b159539f8fd491274133e2f7588bf0bde4079bed4b1b6a926f7b1e7f338f35b7",
    "packages/schema/schemas/DocDiagnostic.json": "94df93534bf8ee54aa1d1b79d5c0fd4b7c99ed6111833434acc504f9a32509c9",
    "packages/schema/schemas/DocPage.json": "9ed718f98315116da6412c5bb3b9c2dae4c89ed9a59aafade59ef12e8dace633",
    "packages/schema/schemas/EdgeEdit.json": "227680ac95e5434795a9de44775d531cd37932785189256d5048b2e20b5c32b6",
    "packages/schema/schemas/Evidence.json": "d2866c5d9aad0e284e02607f2b3d9b050f4e7baeb24742e72996762e42c80d4b",
    "packages/schema/schemas/ExamQuestion.json": "e11c9a6b859d1d43cd31e6d4e755d9b9f42dc723b9decdf2933038078c3939de",
    "packages/schema/schemas/ExplainCard.json": "003b2d486ef3322ed0456ca7856ca1f2b156fd4a2f635a9bcd56e7879990cd8a",
    "packages/schema/schemas/HomeworkItem.json": "8dc0160eb9246462f4703523d4fac208955178fa53f83676a6d4368b7d07cc00",
    "packages/schema/schemas/KnowledgeEdge.json": "b244a20411d1b5b7b5c68623dc3b5245a17065609c4e3d6480581a125997c8bc",
    "packages/schema/schemas/KnowledgeNode.json": "a207b0c3e32954f567213764980fe46824e126606a97bd5db6a062f891225c2d",
    "packages/schema/schemas/LearningEvent.json": "f6bd58e1256500957939e8544b50ce39fd4ee373a6d6282bebb7a2284230c354",
    "packages/schema/schemas/Lecture.json": "bc607236b49f1845feb7a8df2a6126aec5426e9c895184fb35a8edc240ccb24a",
    "packages/schema/schemas/LectureSection.json": "1d1b72f5a7a8de904ed32a8cce6060a9539e048016d7ede56e736d2dcd2e07cc",
    "packages/schema/schemas/Plan.json": "8d1f6151166afb3ba7f7fe075768d48eabc2f7c6eddccdd304082d941f57f20a",
    "packages/schema/schemas/PlanDesign.json": "b53d0ecd798773d6c5edec2fc8b32fbba8fe5be5800e56a70c3e2e9d04d5f97c",
    "packages/schema/schemas/PlanParams.json": "db365205b18654f82987239e39d30666436b6d96e6c4201d33d8c23ade91744d",
    "packages/schema/schemas/PlanTask.json": "7619ee5f6ed3cd2e351a455acfa0cd29174842fc3dca618a07db28d284237114",
    "packages/schema/schemas/QuizItem.json": "1f4d0fe46f5beec2abdb9228dc074a66316caa3680b4bf1c2ea2982679278f0d",
    "packages/schema/schemas/QuizItemValidated.json": "7447dd31ad9c34724e298a28960057963ce272d84018833d03d9ae94538592eb",
    "packages/schema/schemas/ScopeSignal.json": "043b67b7f9cc8f8bc99a1a2050c46579352b5b550d2b5b9da947d5545d5b23c7",
    "packages/schema/schemas/UserEdits.json": "25e2d58c186298f14e81fd52210387573d9cdd50f2d7cfdae88df5aaac5a7fb6",
    "packages/schema/schemas/UserStudyState.json": "0db9cb8334de40c35ba77cf5e7abce97748c74675aa5541c4c1abf5ad297d460",
    "packages/schema/schemas/VoiceProfile.json": "e47d271a3395035731b799d64956d298c4f1f1b3e8a17ddf3cbf67475bffdc58",
    "packages/schema/src/__fixtures__/samples.ts": "19b775b8e9d9a19737532c38e04e87b01065986ec044179c4e75dd0cd4e59471",
    "packages/schema/src/__tests__/negative.test.ts": "50072becbd325d36ddfc769b7e8096d24c988895e563521da18be41d31cacad5",
    "packages/schema/src/__tests__/positive.test.ts": "33ed9b5f003b47d352690a2c48bf96653509e04c10e41b72694650ad4da1c14d",
    "packages/schema/src/audio.ts": "e2c63008ed0757a4c2af236bab9baf09eb0523dfbb919f131896147ab27160d9",
    "packages/schema/src/course.ts": "7928f3bcb8b2db66bbf30f12568e11b159a685ba1b2a7305eb0351acd7efed0e",
    "packages/schema/src/diagram.ts": "6726c9323fc582bf86d884ab7411c3ac1a5313fb54f00f6c470a52070565550c",
    "packages/schema/src/doc.ts": "e361c80348766c5468af50dafb164a78e11c3347e060e7da80516e5042c7e573",
    "packages/schema/src/index.ts": "84df46b5a0da9094f62f77b13b304d95a57e7467f5e54fbdc5f34aa3cf532460",
    "packages/schema/src/lecture.ts": "4b8685f253381825704c437e41720dd30c184ca79c4afff7005415e96ef7b58c",
    "packages/schema/src/plan.ts": "c969b3ce329c4b54740d922e6d8aa9540ad22a575a99832ed83cd252493b1df8",
    "packages/schema/src/quiz.ts": "e3952e5a47726646796f0581dd1f7d96f3e6f288c6d64b4e70f2fa8151626878",
    "packages/schema/src/registry.ts": "4fce55445bd3fee08577dc0f53f8a3b7224f7dc8935215fa52dd7cb7ba054f14",
    "packages/schema/src/user.ts": "d1114dad9830d0f6a83cf8db8f842ffea2e852044b2fc7657d10f6c48ee7e2bb",
    "packages/schema/tsconfig.json": "fd6aef9c3ad919d9eae389e50d7b883810d537f818737214834b78e6d57a75d9",
    "packages/schema/tsup.config.ts": "c78e1a64e925dd44b26b1fba00900a06b7d976a634df5efecc65f709ebb989fa",
    "packages/schema/vitest.config.ts": "b7eeea5c49f01d84800c28caea4ac6fcc923e5f2202b5c22151a7e24fb6b8af8",
    "pnpm-lock.yaml": "70ec652d91504f21e268750fe7334fc92a9d994aa1d9eaf1324eacd1dca2d686",
    "pnpm-workspace.yaml": "1204a686e6996440d4f653e91d7ba2c28b3ccde6a923bf200d08f6f06caf3df1",
    "qa_reports/DB-01-round1.md": "601c88d25468e98ae1d33879484f9c6b0e7f1faeff8dc37481b96e3c69d47afa",
    "qa_reports/ENGINE-01-round1.md": "7a97fe947923a98429bbfc656f51c0e5fb093313794712b25b1d1dbaccab5f99",
    "qa_reports/ENGINE-02-round1.md": "f8b48d11275162642d3832821edbbaed1f66705a1edb996f0cdd51e526c783b1",
    "qa_reports/ENGINE-08-round1.md": "c72c8f979ccdca495c75c1b02eb3a34650421fe9aa40252777e9c7d143feacaa",
    "qa_reports/ENGINE-09-round1.md": "5088941d530ecf10fa6ae53d0b35de5ef262e4701f7ed9a982e05b0495688c40",
    "qa_reports/INDEX.md": "6fb1f336f8f400ac500651dd717d2656bea54402cc4730937c885cb3402a8cd2",
    "qa_reports/INFRA-01-round1.md": "505e23c84db203d9242bb8202dda46b92bd7619e39bb9c9645bf92dd106380c8",
    "qa_reports/INFRA-01-round2.md": "c509dc8180dbf80da73f5f2a006fcd46f1a03eef3812e9ad49eff610ddc083f8",
    "qa_reports/INFRA-02-round1.md": "1bfccba0df3a2b40ff503e2eb89c88093dff5493caea3cdf0fcb10dc01d2e6e7",
    "qa_reports/INFRA-02-round2.md": "66280d16edcc45f5241d8d3bfb2a03c8bb4dd1843a89665969e585614784857e",
    "qa_reports/PARSE-01-round2.md": "b30401872aa7e2bbbf4150176a674e8290df237474f1d71480ce3aebd8679483",
    "qa_reports/PARSE-01-round3.md": "981b65a9638ee53c3f6394989a994e5bbfd5d1a3ac3020ae64d37f202fbdd0c9",
    "qa_reports/PARSE-02-round1.md": "8bac8055d1497fbef9829a39e81c3cbebfa87dd1e377b310de6c6e348490d17f",
    "qa_reports/PARSE-02-round2.md": "4a214c5e4ff877c2b310c6627f37514541b01725eb4ec383be57deb3d1694c94",
    "qa_reports/PARSE-03-round1.md": "b14472597f51f76f2fce3d8f0779e65053153a36af306922afa9eb3900000fcd",
    "qa_reports/PARSE-03-round2.md": "9736ab4f913e1671dbbd6d1e875ef64dca385e2a6baa2ffda6424492a033a08b",
    "qa_reports/PARSE-04-round1.md": "ead9bdb4c1fbcef92e40149e51766f570f6722e79c451cace89dc06be295dbd1",
    "qa_reports/PARSE-04-round2.md": "9cf2f7fa166fdbe24c6b502798183def164ead361f5a08c462620840f9566ea3",
    "qa_reports/PARSE-04-round3.md": "ace0c95dc6ba24547d04eba16a726a7fdce803dd9619f12472e63051a3261341",
    "qa_reports/PARSE-05-round1.md": "589e1284edde8081ac558532670a29f4377feac7ed853779b8bc1f7050405847",
    "qa_reports/PARSE-06-round1.md": "e5b9e2f75190060d2f134dc5aeee788b75c6c6a385631954c32b2e90d53d3570",
    "qa_reports/PARSE-06-round2.md": "72c264891be72397c61c4aa04debb16c6c1c19eab66a4a2103e739d6ab61d789",
    "qa_reports/PARSE-07-round1.md": "2dea996868d67439465a5f042f173a290be6948868c74919797e62bb10492e61",
    "qa_reports/PARSE-07-round2.md": "66741f614908752a1521f4aef0a355bc7e3864e28858604ac887e0ef5242ecfc",
    "qa_reports/PARSE-08-round1.md": "512cf07f06f21bdfbb2fc32705c9da65e21ca7a4cde7643e9839643ec535f73a",
    "qa_reports/PARSE-08-round2.md": "b9f4dd43c05cc7eba23d88668ea5855dda7d0f8198784021c6e3ba885873924c",
    "qa_reports/PARSE-09-round1.md": "39e032f141e2128d2286507d3e80476d367957f2dbae8b16c26a32ec1b3df13c",
    "qa_reports/PARSE-09-round2.md": "fe268738e57f3958cbb02250dd8b5052504188e6b7ce028cdd409d4c7a748068",
    "qa_reports/PARSE-10-round1.md": "f81a9fa902ccbe0061f35b3f3e97a19ff589ba4e3e7f798a068ef4ee63a635e4",
    "qa_reports/PARSE-10-round2.md": "e3bc1a8aa76195687532f2ba5979225bafeb35d143fa570130b0a0d92dbef198",
    "qa_reports/PARSE-10-round3.md": "3fc1b565d1145b6a6b1aa5cd3a529b4f2d5fd5c601c27db55654b0dc7011993a",
    "qa_reports/PARSE-10-round4.md": "3888093d301f8a2871fb8486b95872012477de716fb9f84ce3cf5b92dc700a80",
    "qa_reports/PARSE-11-round1.md": "917ef31168ec884b53aac77a140d81ba545da59ee2af7c4fdd2c0c4e76269469",
    "qa_reports/PARSE-11-round2.md": "6efa937a6b0617cd626269c5275abd9035edc80392627e265e1d0ab802a90261",
    "qa_reports/SCHEMA-01-round1.md": "fc36595380f3e71924601db5d8cded8604efec1301f8d6f29fb503eda5656480",
    "qa_reports/SCHEMA-01-round2.md": "da6dca0b9930eb30f142d3c91798cab574d5055ec8b6d06a26f5aea41d39b64e",
    "qa_reports/TRACK-01-round1.md": "7142754696cff45cf07e92bb2d70bafe056a9fc23c8236ef48f139f44fe4ab64",
    "qa_reports/TRACK-01-round2.md": "e023988aebaf1be8a50d7e35f4b011acae9965b59e718fdba3f4598969e7fc5c",
    "qa_template.md": "44bdeb687ad788e20a153a1a8326245fb269c08f656a4a1569440edc65bef803",
    "scripts/check-boundaries.test.ts": "5dc600d00ee584fb9a09b5983cc49754eb0c92f277e672b9bad3f6e95faac8cf",
    "scripts/check-boundaries.ts": "0a966ad8a305e2498dcd8484b45890e247889fd1a5e1d6027678aa3b96747845",
    "scripts/check-strict.ts": "8c8fabe94240af915a27cc0a30cb0602f21f0d9addd7619656041246211dc1a2",
    "scripts/db-check.ts": "9b27001c139ba2ba6e2e999dba907c202e1ac9bc9db242cdc868c468a5eafe7c",
    "scripts/db-migrate.ts": "79e0a574b6093e51e5026d351ef6b6e02f4ca302f4e4b12ae891c3daae9c9ed8",
    "scripts/db-partitions.ts": "4485251183dd38bddd867d823b7dd46dc8ad040997f5cc14bad2aad3a3d233c1",
    "scripts/db-reset.ts": "a8a589b04ec943cd25993d1040451981752aa84a81f7e75436e285dae3f65861",
    "scripts/export-json-schema.test.ts": "bb66667a64a122d15f5bcab6ab3789df609d4e895d56164b8f59bfe0990e5f76",
    "scripts/export-json-schema.ts": "94f158e61c304ec1114a7a1031207975f684999240ea3cdfb0e3bda4c10576d8",
    "scripts/lib/db.ts": "a371a84cb05c94383f2f346f7f4341132a37f10094863336b45fa8fe07559fd6",
    "scripts/lib/env.ts": "e63416e117f75ecf2c08a1152685816032c6484fc48e9b615f983b73d72fedd5",
    "scripts/lib/event-partitions.ts": "7ec8f3867e30814b61b5d2127f53ecaa1efa0a8ad103fbd7cdeb9cbc68ead99b",
    "scripts/make-fixtures.ts": "5108ccb9c6ba33fd489362a6cd2156f1793e9a0812967c7c8596bc0870599665",
    "scripts/parse01-baseline.ts": "3900a67f0f7b21b90ef3d7c9316e810ec6b0b12a05dafd8309e07868df626625",
    "scripts/parse03-metrics.test.ts": "ae048682ba0f510e0aa6d077e3799daa0873d74f44d48aa96760820fd9b942d6",
    "scripts/parse03-truth.ts": "eeb8b33793287cff1c571228a9ab85eab865c376baab4a2c43f67ac01defc2c8",
    "scripts/parse05-formula-recall.test.ts": "a07e2e9cfc4e54801a38089364a37f8d5bcd346627f6ea495ccaf92e6193e81c",
    "scripts/parse05-formula-recall.ts": "5f70e23da304bb1c0d70ddd3a3252604e025827a4db240aa109d01a61d961516",
    "scripts/parse07-real-samples.test.ts": "583117359d2772f9c788771ce9073ff3eee29cdc10f192cb002e983163f7d329",
    "scripts/parse08-render.ts": "b85e7efb2a219b08262e38399c49a6f8c9d43dc7b30b6d7e60eaddadf895d303",
    "scripts/parse08-samples.test.ts": "b843a088adf696ff8b6d7b25915598a4095892da766d364ac1f04395eab55111",
    "scripts/parse10-caption-quality.ts": "e55a027008d48052a8a23e6cfe1242d4ae0b735917a7ad34ba669c3a6d935217",
    "scripts/parse10-samples.test.ts": "ab55325aab49121082d12911030b44dc7501d738c157d1917755b325b8267fee",
    "scripts/parse11-matrix.test.ts": "497629e0bc41f3801b78484791f3deff24ededbe821fa9a0811cfeaeb7e1ff85",
    "scripts/test-parsers.ts": "035fc43ecba6339c1bceabbe94fa05b7b43a81b95500b30f31bdb4e5ef41615d",
    "scripts/track01-kappa.ts": "640201c1f9bf090660532b537eedc845bf086f80b52c80082df540555867797f",
    "scripts/track01-manifest.test.ts": "6b054a3ecc61155dc26c7a761d209e46d8ac2db13ceb3ff8c6cdb943f8f4ec66",
    "scripts/verify-libreoffice.ts": "e1e3506c5b81ffaf573442f41b1521dbcd23d38f7e97830c5f0ff8cbf4e1605c",
    "scripts/verify-s3.ts": "9273a2d5714d5c525190d25a00bbd98b5d08fe6c9591802b877fb974ed034e6f",
    "tsconfig.base.json": "0c7fa608ff0902b3f781f7d362a402b5b2cf0443bb1558701142b9d739f4a9c1",
    "tsconfig.json": "154f97f96d22ad1b4a6e4626652de5c0ed95d07b6ec02459aaf5d4562d6388ab",
    "vitest.config.ts": "b3c111da2b6958efaf6aca66c0532056902d7690d025a6c2b4dda5cd9fd5c533",
    "vitest.shared.ts": "ea63b4d74b70fbf4d67b21ebeeee0f8f1dab240d5d239e9ae447593025681e23"
  },
  "head": "bea14a3afd473a374bf9e035a78f2e7e6c73b68d"
}
```

### 审核脚本全文

```javascript
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import cp from 'node:child_process';
import {createRequire} from 'node:module';
const root='H:/ExamGraph',dir='C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw';
const baseline=JSON.parse(fs.readFileSync(dir+'/baseline.json','utf8'));
const require=createRequire(root+'/package.json');
const ts=require('typescript');
const git=(args)=>cp.execFileSync('git',args,{cwd:root,encoding:'utf8'});
const hash=crypto.createHash('sha256');for(const f of baseline.paths)hash.update(f+'\0').update(fs.readFileSync(root+'/'+f)).update('\0');
console.log('candidateSHA256='+hash.digest('hex'));
console.log('HEAD='+git(['rev-parse','HEAD']).trim());
const changed=[];
for(const [f,initial] of Object.entries(baseline.hashes)){const now=fs.existsSync(root+'/'+f)?crypto.createHash('sha256').update(fs.readFileSync(root+'/'+f)).digest('hex'):null;if(now!==initial)changed.push(f);}
console.log('trackedFilesChangedSinceQABaseline='+JSON.stringify(changed));
const schemaDiff=git(['diff','--name-only','HEAD','--','packages/schema','apps/api']);console.log('schemaAndApiDiff='+JSON.stringify(schemaDiff.trim()));
const oldPackage=JSON.parse(git(['show','HEAD:packages/engine/package.json']));
const pkg=JSON.parse(fs.readFileSync(root+'/packages/engine/package.json','utf8'));
for(const field of ['exports','main','module','types','dependencies']){if(JSON.stringify(oldPackage[field])!==JSON.stringify(pkg[field]))throw Error('Changed existing package field '+field);}
console.log('existingPackageEntryAndRuntimeDependenciesPreserved=true');
function exportsOf(text){const ast=ts.createSourceFile('index.ts',text,ts.ScriptTarget.Latest,true);const names=[];for(const stmt of ast.statements){if(ts.isExportDeclaration(stmt)&&stmt.exportClause&&ts.isNamedExports(stmt.exportClause))for(const el of stmt.exportClause.elements)names.push(el.name.text);if(ts.isVariableStatement(stmt)&&stmt.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))for(const dec of stmt.declarationList.declarations)names.push(dec.name.getText(ast));}return names;}
const oldExports=exportsOf(git(['show','HEAD:packages/engine/src/index.ts'])),newExports=exportsOf(fs.readFileSync(root+'/packages/engine/src/index.ts','utf8'));
console.log('removedExistingExports='+JSON.stringify(oldExports.filter(n=>!newExports.includes(n))));console.log('addedApprovedExports='+JSON.stringify(newExports.filter(n=>!oldExports.includes(n))));
const secretPatterns=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,/(?:sk-ant-|sk-proj-|AKIA)[A-Za-z0-9_-]{16,}/g,/(?:api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*["'][A-Za-z0-9_\-]{20,}["']/gi];let secrets=0;
for(const f of baseline.paths){const text=fs.readFileSync(root+'/'+f,'utf8');for(const pattern of secretPatterns)secrets+=[...text.matchAll(pattern)].length;}
console.log('candidateSecretPatternHits='+secrets);
const sourceFiles=baseline.paths.filter(f=>/src\/(?:pack|session|tiers|weights|duration)\.ts$/.test(f));const banned=/(?:from\s*['"]node:|\b(?:Date\.now|Math\.random|setTimeout|setInterval|fetch)\s*\(|new\s+Date\s*\()/g;let impure=0;for(const f of sourceFiles)impure+=[...fs.readFileSync(root+'/'+f,'utf8').matchAll(banned)].length;console.log('newProductionSourcesForbiddenIOTimeRandomHits='+impure);
const req=createRequire(root+'/packages/engine/package.json');for(const name of ['fast-check','pure-rand']){let packagePath;if(name==='fast-check')packagePath=req.resolve('fast-check/package.json');else {const fcReq=createRequire(req.resolve('fast-check/package.json'));packagePath=fcReq.resolve('pure-rand/package.json');}const data=JSON.parse(fs.readFileSync(packagePath,'utf8'));const licensePath=path.join(path.dirname(packagePath),'LICENSE');const license=fs.readFileSync(licensePath,'utf8');console.log(JSON.stringify({dependency:name,version:data.version,license:data.license,installedLicenseFirstLine:license.split(/\r?\n/)[0],containsMITPermission:license.includes('Permission is hereby granted')}));}
if(changed.length||schemaDiff.trim()||secrets||impure||oldExports.some(n=>!newExports.includes(n)))process.exitCode=1;
```

检查对照既有 package 字段、既有导出及当前 schema/API diff，新增导出属于已批准的纯函数入口。候选 19 文件的私钥头、常见访问密钥前缀及硬编码 key/token 模式扫描命中为 0。5 个新增生产源文件的 Node 内置依赖、时间、无种子随机、网络和计时器模式命中为 0，并结合源码逐一审阅。安装包 `fast-check@4.11.0` / `pure-rand@8.4.2` 的 LICENSE 均含 MIT 授权段。

### 7.5 ADR-3 与 TS strict

`pnpm verify` 的完整 ADR-3 与 strict 正反例输出已在 7.1 原文归档。81 个可移植包文件共 0 处边界违规，四个 strict 负例均由 tsc 按期望诊断抓获。

### 7.6 锁定拆分及零预算补充检查

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-supplement.mjs" supplement
```

**stdout 原文**

```text
{"partialLock":[{"id":"a:core","nodeId":"a","day":1,"minutes":36,"kind":"core","gain":19.6,"floor":false,"explain":{"gain":49,"minutes":90,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8}},{"id":"a:practice","nodeId":"a","day":2,"minutes":54,"kind":"practice","gain":29.4,"floor":false,"explain":{"gain":49,"minutes":90,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8}},{"id":"b:core","nodeId":"b","day":2,"minutes":30,"kind":"core","gain":21,"floor":false,"explain":{"gain":21,"minutes":30,"prereqs":[{"nodeId":"a","minutes":90}],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8}}],"afterReplan":[{"id":"a:core","nodeId":"a","day":1,"minutes":36,"kind":"core","gain":19.6,"floor":false,"explain":{"gain":49,"minutes":90,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8}},{"id":"a:practice","nodeId":"a","day":2,"minutes":54,"kind":"practice","gain":29.4,"floor":false,"explain":{"gain":49,"minutes":90,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8}},{"id":"b:core","nodeId":"b","day":2,"minutes":30,"kind":"core","gain":21,"floor":false,"explain":{"gain":21,"minutes":30,"prereqs":[{"nodeId":"a","minutes":90}],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8}}],"inputUnchanged":true,"duplicateTaskIDs":0}
{"zeroBudget":{"tasks":[],"main":[],"overflow":[],"capacities":[],"warnings":[],"sprint":["b"],"defer":[{"nodeId":"a","reason":"low_ratio","explain":{"gain":49,"minutes":90,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8,"risk":"仅基于现有样本估算，如老师口头强调请一键纳入"}}],"selection":{"selected":[],"added":[],"rank":{},"picks":[],"floor":[],"budgetUsed":0,"gainBeforeSwap":0,"gainAfterSwap":0,"swaps":[],"warnings":[]},"expected":{"before":15,"after":15,"target":80,"threshold":80,"feasible":true}}}
CHECK PASSED supplement
```

**stderr 原文**

```text

```

退出码 `0`。

### 补充脚本全文

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as engine from 'file:///H:/ExamGraph/packages/engine/dist/index.js';
import { SprintDeferSchema, WeightSchema } from 'file:///H:/ExamGraph/packages/schema/dist/index.js';
const { planSchedule, packTasks, selectNodes, deriveSessions, buildEffectiveGraph, fuseWeights, estimateDuration } = engine;
const params = { target: 80, pPost: .85, pFloor: .15, margin: 0, softMode: 'discount', softDiscount: .15, bufferRatio: 0, minChunk: 15, splitThreshold: 60, stabilityBoost: 1.15, swapRounds: 50, confusionThreshold: .62, diagramBudget: 24 };
const node = (id, minutes = 30, weight = 10, extra = {}) => ({ id, chapterId: 'ch', title: id, summary: '', nodeType: 'concept', difficulty: 3, pageSpan: { docId: 'doc', from: 1, to: 1 }, minutes, weight: { value: weight, confidence: .8, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } }, evidence: [{docId: 'doc', page: 1, blocks: ['b']}], terms: [], ...extra });
const edge = (source, target, type = 'hard') => ({id: `${source}->${target}`, source, target, type, confidence: 1, why: 'qa', evidence: [], origin: 'rule'});
function request(nodes, edges = [], days = [180], overrides = {}) {
  const p = {...params, ...overrides};
  const graph = buildEffectiveGraph({schemaVersion: 2, courseId: 'qa', name: 'qa', license: 'MIT', docs: [], chapters: [{id:'ch',title:'qa',order:0}], nodes, edges, exams:[], scope:[], homework:[], signalSummary:{examCount:0,hasScope:false,hasHomework:false,overallConfidence:'low'}}, {edges:{},addedEdges:[],nodes:{},forcedInclude:[],diagramOverride:{}}, {softMode:p.softMode});
  return {input:{graph,nodeStates:{},done:[],params:p,budgetRemaining:days.reduce((s,m)=>s+Math.floor(m*(1-p.bufferRatio)),0)},dailyBudget:days.map(minutes=>({minutes})),params:p};
}
function rng(seed) { let a = seed >>> 0; return () => { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function randomRequest(random, index) {
  const integer = (lo,hi) => lo + Math.floor(random()*(hi-lo+1));
  const count = integer(5,120);
  const nodes = Array.from({length:count},(_,i)=>node(`q${String(i).padStart(3,'0')}`,integer(5,180),integer(1,1000),{difficulty:integer(1,5)}));
  const total = nodes.reduce((s,n)=>s+n.weight.value,0);
  for (const n of nodes) {n.weight.value = 100*n.weight.value/total; n.weight.confidence = random();}
  const density = [.03,.15,.45][index%3];
  const edges = [];
  for(let i=0;i<count;i++) for(let j=i+1;j<count;j++) if(random()<density) edges.push(edge(nodes[i].id,nodes[j].id,random()<.7?'hard':'soft'));
  const days = Array.from({length:integer(1,7)},()=>integer(0,900));
  const r = request(nodes,edges,days,{bufferRatio:integer(0,25)/100,softMode:index%2?'promote':'discount',minChunk:[5,10,15][index%3],splitThreshold:[45,60,90][index%3]});
  for (const n of nodes) {if(random()<.85)r.input.nodeStates[n.id]={p:integer(0,100)/100};if(random()<.07)r.input.done.push(n.id);}
  r.input.forcedInclude=nodes.filter(()=>random()<.06).map(n=>n.id);
  return r;
}
const probability = (r,id) => r.input.nodeStates[id]?.p ?? r.params.pFloor;
const unmastered = (r,id) => !r.input.done.includes(id) && probability(r,id)<r.params.pPost;
const approx = (a,b) => assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const mode = process.argv[2];
if(mode==='supplement') {
  const nodes=[node('a',90,70),node('b',30,30)],r=request(nodes,[edge('a','b')],[40,90]);const first=planSchedule(r);const lockedTasks=first.tasks.filter(t=>t.kind==='core'&&t.nodeId==='a');const secondRequest={...r,lockedTasks};const before=digest(secondRequest),second=planSchedule(secondRequest);assert.deepEqual(second.tasks.filter(t=>t.nodeId==='a'),first.tasks.filter(t=>t.nodeId==='a'));assert.equal(before,digest(secondRequest));assert.equal(new Set(second.tasks.map(t=>t.id)).size,second.tasks.length);console.log(JSON.stringify({partialLock:first.tasks,afterReplan:second.tasks,inputUnchanged:true,duplicateTaskIDs:0}));
  const zero=planSchedule({...r,dailyBudget:[],selfcheckFailed:['b']});assert.deepEqual(zero.tasks,[]);assert.ok(zero.sprint.includes('b'));console.log(JSON.stringify({zeroBudget:zero}));
}
console.log('CHECK PASSED '+mode);
```

### 7.7 报告完成前的工作树检查

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/audit.mjs"
```

**stdout 原文**

```text
candidateSHA256=c07b6d21e757f848f6ee2b7aec1bc24460a2d0200ace98463d28bef94b469dad
HEAD=bea14a3afd473a374bf9e035a78f2e7e6c73b68d
trackedFilesChangedSinceQABaseline=[]
schemaAndApiDiff=""
existingPackageEntryAndRuntimeDependenciesPreserved=true
removedExistingExports=[]
addedApprovedExports=["packTasks","PackInput","PackResult","ScheduledTask","deriveSessions","StudySession","DEFER_NOTICE","classifyTiers","floorNodes","planSchedule","ScheduleInput","TierInput","fuseWeights","FuseWeightsInput","FuseWeightsResult","estimateDuration","estimateReadingMinutes","EstimateDurationInput","DurationEstimate"]
candidateSecretPatternHits=0
newProductionSourcesForbiddenIOTimeRandomHits=0
{"dependency":"fast-check","version":"4.11.0","license":"MIT","installedLicenseFirstLine":"MIT License","containsMITPermission":true}
{"dependency":"pure-rand","version":"8.4.2","license":"MIT","installedLicenseFirstLine":"MIT License","containsMITPermission":true}
```

**stderr 原文**

```text

```

退出码 `0`。

**实际执行命令**

```bash
cd H:/ExamGraph
git status --short
```

**stdout 原文**

```text
 M docs/handoff.md
 M docs/upstream-reuse.md
 M examgraph.md
 M feature_list.json
 M packages/engine/package.json
 M packages/engine/src/index.ts
 M pnpm-lock.yaml
?? docs/dev-diary-2026-12-11.md
?? packages/engine/src/__tests__/duration.test.ts
?? packages/engine/src/__tests__/generators.ts
?? packages/engine/src/__tests__/pack.test.ts
?? packages/engine/src/__tests__/planning-fixtures.ts
?? packages/engine/src/__tests__/property.test.ts
?? packages/engine/src/__tests__/tiers.test.ts
?? packages/engine/src/__tests__/weights.test.ts
?? packages/engine/src/duration.ts
?? packages/engine/src/pack.ts
?? packages/engine/src/session.ts
?? packages/engine/src/tiers.ts
?? packages/engine/src/weights.ts
?? qa_reports/ENGINE-03-round1.md
?? qa_reports/ENGINE-04-round1.md
?? qa_reports/ENGINE-05-round1.md
?? qa_reports/ENGINE-07-round1.md
```

**stderr 原文**

```text

```

退出码 `0`。

只读核对覆盖验收开始时全部 tracked 文件的原始字节 SHA256。`trackedFilesChangedSinceQABaseline=[]`，19 文件指纹保持冻结值。工作树中候选源文件和两份修改文档均为接手时既有变更，新增日报由父方声明。验收方仅新增本派工单指定的四份 QA 报告，复现脚本与捕获日志置于 OS 临时目录。

### 7.8 执行过程修正记录

验收方初次临时脚本以 CJS require 读取仅导出 ESM 的 schema 包时产生 ERR_PACKAGE_PATH_NOT_EXPORTED，改为导入构建后的公开 ESM 入口后重跑全部 12 项检查。另一次 I5 测试名过滤器的管道字符未加 shell 引号而执行失败，补上引号后获得 4 passed 的独立捕获。AC2 日志整理时临时命令中的路径拼写错误已更正并重跑获得独立 1 passed 输出。此处均发生在临时执行脚本与命令，最终各 AC 附录只使用已纠正命令的完整真实捕获。

## 八、规格疑问

本轮未发现阻断本项 AC 的规格冲突。

## 九、结论摘要

ENGINE-03 round1 判定 PASS。全部 4 条 AC 具备独立命令和原文证据，批次 verify、schema 一致性、契约和边界检查通过。
