# 验收报告 · ENGINE-04

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-04 |
| feature_title | 三档分级与保底闭包 |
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
| AC1 | PASS | 200 组 / 9567 个正收益候选互斥并集覆盖，见六 AC1。 |
| AC2 | PASS | 30 个边界候选得到 8 个 sprint，见六 AC2。 |
| AC3 | PASS | 三类枚举齐全且 SprintDeferSchema 验证通过，见六 AC3。 |
| AC4 | PASS | 闭包可行时优先、不可行不透支，60% 不告警而超出才告警，见六 AC4。 |

### 本轮完整 AC 原文

#### AC1

- criterion `三档互斥且并集覆盖全部 ΔE>0 的节点`
- check `随机断言`
- evidence `交集为空，并集 = 候选集`

#### AC2

- criterion `sprint 数量 ≤ 8`
- check `构造 30 个边界节点`
- evidence `sprint.length === 8`

#### AC3

- criterion `defer 每条都有原因枚举与 explain 卡片`
- check `断言字段完整`
- evidence `缺失数 0`

#### AC4

- criterion `可容纳的保底闭包优先预留，超出预算时遵守 I2`
- check `对普通贪心会挤走的可行保底闭包和超过所有剩余预算的闭包分别运行，检查超 60% 的提示`
- evidence `可行例保底在 S，超预算例无透支，预留超过 60% 才有对应告警`

## 三、通过 / 失败原因

全部 AC 达成。200 组 / 9567 个正收益候选互斥并集覆盖，见六 AC1。 30 个边界候选得到 8 个 sprint，见六 AC2。 三类枚举齐全且 SprintDeferSchema 验证通过，见六 AC3。 闭包可行时优先、不可行不透支，60% 不告警而超出才告警，见六 AC4。

实现与断言定位为 `H:/ExamGraph/packages/engine/src/tiers.ts:10、34、117`。批次检查通过，完整命令、stdout/stderr 与退出码归档于 `H:/ExamGraph/qa_reports/ENGINE-03-round1.md` 第七节。

## 四、复现步骤

环境为 Windows 11、Node v22.20.0、pnpm 11.1.3，当前工作区依赖已安装。以下命令针对本报告共同候选基线执行。

第六节 AC 附录中的四条命令使用本节脚本。为在新终端复现，将以下完整脚本写入一个新的 OS 临时目录，示例文件名 `qa-04.mjs`，再执行下列命令。脚本通过绝对路径导入构建后的正常公开入口，所有输入由验收方独立构造。

```bash
cd H:/ExamGraph
pnpm --filter @examgraph/engine build
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC1
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC2
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC3
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC4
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
if(mode==='04-AC1') {
  const seed=12110401,random=rng(seed);let candidates=0;
  for(let i=0;i<200;i++) {
    const r=randomRequest(random,i),out=planSchedule(r),groups=[out.main,out.sprint,out.defer.map(t=>t.nodeId)],flat=groups.flat();
    const expected=r.input.graph.nodes.filter(n=>unmastered(r,n.id)&&n.weight.value*(r.params.pPost-probability(r,n.id))>0).map(n=>n.id).sort();
    assert.equal(new Set(flat).size,flat.length);assert.deepEqual([...flat].sort(),expected);candidates+=expected.length;
  }
  console.log(JSON.stringify({AC:mode,seed,runs:200,positiveCandidates:candidates,intersectionViolations:0,coverageViolations:0}));
}
if(mode==='04-AC2') {
  const r=request(Array.from({length:30},(_,i)=>node(`b${String(i).padStart(2,'0')}`,30,100/30)),[],[30]);const out=planSchedule(r);assert.equal(out.sprint.length,8);
  console.log(JSON.stringify({AC:mode,candidates:30,main:out.main,sprint:out.sprint,sprintLength:out.sprint.length,deferCount:out.defer.length}));
}
if(mode==='04-AC3') {
  const nodes=[node('pre',200),node('long',200),node('weak',30,10,{weight:{value:10,confidence:.1,shares:{scope:0,exam:0,homework:0,outline:1}}}),node('ratio',50)];
  const out=planSchedule(request(nodes,[edge('pre','long')],[]));
  assert.deepEqual(new Set(out.defer.map(t=>t.reason)),new Set(['long_chain','low_signal','low_ratio']));
  for(const item of out.defer){SprintDeferSchema.parse(item);assert.equal(item.explain.risk,'仅基于现有样本估算，如老师口头强调请一键纳入');}
  console.log(JSON.stringify({AC:mode,defer:out.defer,validatedBy:'SprintDeferSchema',missingFields:0}));
}
if(mode==='04-AC4') {
  const floor=node('floor',20,1,{difficulty:2});
  const cases=[['feasibleClosure',request([node('pre',30,1),floor,node('greedy',50,98)],[edge('pre','floor')],[50])],['infeasibleClosure',request([node('pre',90,1),floor,node('greedy',30,98)],[edge('pre','floor')],[30])],['exact60Percent',request([node('floor',18,1,{difficulty:2})],[],[30])],['above60Percent',request([floor],[],[30])]];
  for(const [label,r] of cases){const out=planSchedule(r),used=out.tasks.reduce((s,t)=>s+t.minutes,0),capacity=r.input.budgetRemaining;assert.ok(used<=capacity);const warn=out.warnings.some(w=>w.includes('60%'));if(label==='feasibleClosure'){assert.ok(out.selection.selected.includes('floor'));assert.ok(out.main.includes('floor'));assert.ok(!out.selection.selected.includes('greedy'));assert.equal(warn,true);}if(label==='infeasibleClosure')assert.ok(!out.selection.selected.includes('floor'));if(label==='exact60Percent')assert.equal(warn,false);if(label==='above60Percent')assert.equal(warn,true);console.log(JSON.stringify({AC:mode,label,selected:out.selection.selected,floorReserved:out.selection.floor,main:out.main,usedMinutes:used,capacity,warnings:out.warnings,tasks:out.tasks.map(({nodeId,minutes,floor})=>({nodeId,minutes,floor}))}));}
}
console.log('CHECK PASSED '+mode);
```

**复现稳定性** 固定 seed 与本候选基线时统计和断言可重复。测试时长、时间戳、日志中进程 ID 会随执行变化。

**最小复现数据** 本节临时脚本中的内联输入、固定随机 seed 及边界样本。

## 五、解决方案

本轮验收通过，交付方案可直接归档。涉及文件为 `H:/ExamGraph/packages/engine/src/tiers.ts:10、34、117`，本轮所需修复改动为零。回归时保持本节验证过的行为，并对上述文件的后续变更复跑本报告全部 AC、批次 `pnpm verify` 和 `pnpm schema:check`。

回归风险包括 保底闭包被普通贪心挤走、三档遗漏或重叠、8 个冲刺位及 60% 边界。

## 六、证据附录

各 AC 的日志来自各自独立执行的命令。stdout/stderr 均为捕获原文，未裁剪或改写。ENGINE-05 的不同 AC 即使覆盖相同测试，也来自不同次执行的独立捕获。

### AC1

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC1
```

**stdout 原文**

```text
{"AC":"04-AC1","seed":12110401,"runs":200,"positiveCandidates":9567,"intersectionViolations":0,"coverageViolations":0}
CHECK PASSED 04-AC1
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
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC2
```

**stdout 原文**

```text
{"AC":"04-AC2","candidates":30,"main":["b00"],"sprint":["b01","b02","b03","b04","b05","b06","b07","b08"],"sprintLength":8,"deferCount":21}
CHECK PASSED 04-AC2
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
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC3
```

**stdout 原文**

```text
{"AC":"04-AC3","defer":[{"nodeId":"long","reason":"long_chain","explain":{"gain":7,"minutes":200,"prereqs":[{"nodeId":"pre","minutes":200}],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8,"risk":"仅基于现有样本估算，如老师口头强调请一键纳入"}},{"nodeId":"pre","reason":"low_ratio","explain":{"gain":7,"minutes":200,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8,"risk":"仅基于现有样本估算，如老师口头强调请一键纳入"}},{"nodeId":"ratio","reason":"low_ratio","explain":{"gain":7,"minutes":50,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.8,"risk":"仅基于现有样本估算，如老师口头强调请一键纳入"}},{"nodeId":"weak","reason":"low_signal","explain":{"gain":7,"minutes":30,"prereqs":[],"signals":{"scope":0,"exam":0,"homework":0,"outline":1},"confidence":0.1,"risk":"仅基于现有样本估算，如老师口头强调请一键纳入"}}],"validatedBy":"SprintDeferSchema","missingFields":0}
CHECK PASSED 04-AC3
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
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-04.mjs" 04-AC4
```

**stdout 原文**

```text
{"AC":"04-AC4","label":"feasibleClosure","selected":["floor","pre"],"floorReserved":["floor"],"main":["pre","floor"],"usedMinutes":50,"capacity":50,"warnings":["时间极紧，保底考点已占去超过 60% 预算"],"tasks":[{"nodeId":"pre","minutes":30,"floor":false},{"nodeId":"floor","minutes":20,"floor":true}]}
{"AC":"04-AC4","label":"infeasibleClosure","selected":["greedy"],"floorReserved":[],"main":["greedy"],"usedMinutes":30,"capacity":30,"warnings":[],"tasks":[{"nodeId":"greedy","minutes":30,"floor":false}]}
{"AC":"04-AC4","label":"exact60Percent","selected":["floor"],"floorReserved":["floor"],"main":["floor"],"usedMinutes":18,"capacity":30,"warnings":[],"tasks":[{"nodeId":"floor","minutes":18,"floor":true}]}
{"AC":"04-AC4","label":"above60Percent","selected":["floor"],"floorReserved":["floor"],"main":["floor"],"usedMinutes":20,"capacity":30,"warnings":["时间极紧，保底考点已占去超过 60% 预算"],"tasks":[{"nodeId":"floor","minutes":20,"floor":true}]}
CHECK PASSED 04-AC4
```

**stderr 原文**

```text

```

退出码 `0`。

**判定 `PASS`**

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` 六阶段 | PASS | H:/ExamGraph/qa_reports/ENGINE-03-round1.md §7.1。 |
| 公开契约、ADR-3、无密钥 | PASS | H:/ExamGraph/qa_reports/ENGINE-03-round1.md §7.3 至 §7.5。 |
| Schema 输出一致性 | PASS | H:/ExamGraph/qa_reports/ENGINE-03-round1.md §7.2。 |
| 确定性与输入保留 | PASS | 本批 ENGINE-03 六 AC1 和 ENGINE-05 六 AC1 的重复调用、输入快照及锁定重排。 |
| 候选冻结与只写报告 | PASS | H:/ExamGraph/qa_reports/ENGINE-03-round1.md §7.7。 |

## 八、规格疑问

本轮未发现阻断本项 AC 的规格冲突。

## 九、结论摘要

ENGINE-04 round1 判定 PASS。全部 4 条 AC 具备独立命令和原文证据，批次 verify、schema 一致性、契约和边界检查通过。
