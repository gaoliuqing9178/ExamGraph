# 验收报告 · ENGINE-07

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-07 |
| feature_title | 四路权重融合与总学习耗时 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T5**（按本批派工单） |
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
| AC1 | PASS | 200 组最大误差 1.7053025658242404e-13，空图安全，见六 AC1。 |
| AC2 | PASS | 范围、作业、仅大纲三场景真题可靠度及贡献均零并有提示，见六 AC2。 |
| AC3 | PASS | exam/homework/outline 各自先折扣成 1:0.9 后归一化，融合匹配公式，见六 AC3。 |
| AC4 | PASS | 四类节点难度 1..5 分钟单调，边界 15/90，见六 AC4。 |

### 本轮完整 AC 原文

#### AC1

- criterion `非空有效图的 w_v 求和为 100（误差 < 0.01），空图安全返回`
- check `随机 200 组非空图并另测空图；无额外信号时覆盖大纲兜底`
- evidence `非空图最大偏差，空图不产生 NaN`

#### AC2

- criterion `没有真题时 r_exam=0，不产生真题贡献`
- check `用无真题、有范围或作业的样本，再用只有大纲的对照`
- evidence `shares.exam 全为 0，各场景仍有有效分布和降级提示`

#### AC3

- criterion `有确认的范围时，其余各信号的范围外 D_k 先乘 ε=0.1，再分别归一化`
- check `构造范围内外原始分量为 1:9 的非范围信号，逐项比对折扣、归一化分布及融合结果`
- evidence `该信号归一化后内外比为 1:0.9，最终权重与 §4.7 公式一致`

#### AC4

- criterion `c_v 在 [15,90]，固定页幅、节点类型及练习输入时随难度单调不减`
- check `用相同练习估时遍历 difficulty 1..5 并触达上下限`
- evidence `列出分钟序列与两个边界值`

## 三、通过 / 失败原因

全部 AC 达成。200 组最大误差 1.7053025658242404e-13，空图安全，见六 AC1。 范围、作业、仅大纲三场景真题可靠度及贡献均零并有提示，见六 AC2。 exam/homework/outline 各自先折扣成 1:0.9 后归一化，融合匹配公式，见六 AC3。 四类节点难度 1..5 分钟单调，边界 15/90，见六 AC4。

实现与断言定位为 `H:/ExamGraph/packages/engine/src/weights.ts:57、132、142、167 与 H:/ExamGraph/packages/engine/src/duration.ts:49、71`。批次检查通过，完整命令、stdout/stderr 与退出码归档于 `H:/ExamGraph/qa_reports/ENGINE-03-round1.md` 第七节。

## 四、复现步骤

环境为 Windows 11、Node v22.20.0、pnpm 11.1.3，当前工作区依赖已安装。以下命令针对本报告共同候选基线执行。

第六节 AC 附录中的四条命令使用本节脚本。为在新终端复现，将以下完整脚本写入一个新的 OS 临时目录，示例文件名 `qa-07.mjs`，再执行下列命令。脚本通过绝对路径导入构建后的正常公开入口，所有输入由验收方独立构造。

```bash
cd H:/ExamGraph
pnpm --filter @examgraph/engine build
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC1
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC2
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC3
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC4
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
if(mode==='07-AC1') {
  const seed=12110701,random=rng(seed);let maxDeviation=0,outlineOnly=0;
  for(let i=0;i<200;i++) {const count=1+Math.floor(random()*120),nodes=Array.from({length:count},(_,j)=>({id:`w${j}`,pageSpan:{from:1,to:1+Math.floor(random()*90)}}));const scope=i%3===0?[{id:'scope',rawText:'qa',matches:[{nodeId:'w0',emphasis:'in',confidence:1}]}]:[];scope.forEach(s=>ScopeSignalSchema.parse(s));const out=fuseWeights({nodes,scope,scopeConfirmed:scope.length>0,referenceYear:2026});const sum=Object.values(out.weights).reduce((s,w)=>s+w.value,0);maxDeviation=Math.max(maxDeviation,Math.abs(sum-100));assert.ok(Math.abs(sum-100)<.01);for(const w of Object.values(out.weights))WeightSchema.parse(w);if(!scope.length){assert.equal(out.lambdas.outline,1);outlineOnly++;}}
  const empty=fuseWeights({nodes:[],referenceYear:2026});assert.deepEqual(empty.weights,{});assert.ok(!JSON.stringify(empty).includes('null'));console.log(JSON.stringify({AC:mode,seed,nonEmptyRuns:200,outlineOnlyRuns:outlineOnly,maximumSumDeviation:maxDeviation,empty,noNaN:true}));
}
if(mode==='07-AC2') {
  const nodes=[{id:'in',pageSpan:{from:1,to:2}},{id:'out',pageSpan:{from:1,to:3}}];
  const cases={scope:{scope:[{id:'s',rawText:'qa',matches:[{nodeId:'in',emphasis:'in',confidence:1}]}],scopeConfirmed:true},homework:{homework:[{id:'h',text:'qa',nodeIds:['out']}]},outline:{}};
  for(const [label,signals] of Object.entries(cases)){(signals.scope??[]).forEach(s=>ScopeSignalSchema.parse(s));(signals.homework??[]).forEach(h=>HomeworkItemSchema.parse(h));const out=fuseWeights({nodes,referenceYear:2026,...signals});assert.equal(out.reliabilities.exam,0);assert.ok(Object.values(out.weights).every(w=>w.shares.exam===0));approx(Object.values(out.weights).reduce((s,w)=>s+w.value,0),100);assert.ok(out.warnings.includes('EXAM_UNAVAILABLE'));console.log(JSON.stringify({AC:mode,label,...out}));}
}
if(mode==='07-AC3') {
  const nodes=[{id:'in',pageSpan:{from:1,to:1}},{id:'out',pageSpan:{from:1,to:9}}];
  const exams=[{id:'e',examId:'exam',questionNo:'1',text:'qa',qtype:'qa',totalScore:10,allocations:[{nodeId:'in',share:.1,confidence:1},{nodeId:'out',share:.9,confidence:1}]}];
  const homework=Array.from({length:10},(_,i)=>({id:`h${i}`,text:'qa',nodeIds:[i===0?'in':'out']}));
  const scope=[ScopeSignalSchema.parse({id:'s',rawText:'qa',matches:[{nodeId:'in',emphasis:'in',confidence:1}]})];
  const out=fuseWeights({nodes,referenceYear:2026,scopeConfirmed:true,scope,exams:exams.map(e=>ExamQuestionSchema.parse(e)),homework:homework.map(h=>HomeworkItemSchema.parse(h))});
  const r={scope:1,exam:1-Math.exp(-1/10),homework:.6*(1-Math.exp(-10/15)),outline:.3};
  const pi={scope:1,exam:.8,homework:.5,outline:.3},denom=Object.keys(pi).reduce((s,k)=>s+pi[k]*r[k],0),lambda=Object.fromEntries(Object.keys(pi).map(k=>[k,pi[k]*r[k]/denom]));
  for(const k of ['exam','homework','outline']){approx(out.distributions[k].in,1/1.9);approx(out.distributions[k].out,.9/1.9);approx(out.distributions[k].out/out.distributions[k].in,.9);}
  for(const k of Object.keys(pi)){approx(out.reliabilities[k],r[k]);approx(out.lambdas[k],lambda[k]);}
  const expected={in:100*(lambda.scope+(lambda.exam+lambda.homework+lambda.outline)/1.9),out:100*(lambda.exam+lambda.homework+lambda.outline)*.9/1.9};
  approx(out.weights.in.value,expected.in);approx(out.weights.out.value,expected.out);approx(out.weights.in.confidence,denom/2.6);
  console.log(JSON.stringify({AC:mode,rawNonScope:{in:1,out:9},discountedNonScope:{in:1,out:.9},expectedReliabilities:r,expectedLambdas:lambda,expectedWeights:expected,actual:out,formulaTolerance:1e-7}));
}
if(mode==='07-AC4') {
  for(const type of ['concept','calculation','derivation','comprehensive']){const minutes=[];for(let difficulty=1;difficulty<=5;difficulty++){const out=estimateDuration({node:{id:'n',nodeType:type,difficulty,pageSpan:{from:1,to:4}},practiceMinutes:45});assert.ok(out.minutes>=15&&out.minutes<=90);minutes.push(out.minutes);}for(let i=1;i<minutes.length;i++)assert.ok(minutes[i]>=minutes[i-1]);console.log(JSON.stringify({AC:mode,nodeType:type,pages:4,practiceMinutes:45,difficulties:[1,2,3,4,5],minutes}));}
  const lower=estimateDuration({node:{id:'n',nodeType:'concept',difficulty:1,pageSpan:{from:1,to:1}},practiceMinutes:0});const upper=estimateDuration({node:{id:'n',nodeType:'comprehensive',difficulty:5,pageSpan:{from:1,to:200}},practiceMinutes:500});assert.equal(lower.minutes,15);assert.equal(upper.minutes,90);console.log(JSON.stringify({AC:mode,lowerBoundary:lower,upperBoundary:upper}));
}
console.log('CHECK PASSED '+mode);
```

**复现稳定性** 固定 seed 与本候选基线时统计和断言可重复。测试时长、时间戳、日志中进程 ID 会随执行变化。

**最小复现数据** 本节临时脚本中的内联输入、固定随机 seed 及边界样本。

## 五、解决方案

本轮验收通过，交付方案可直接归档。涉及文件为 `H:/ExamGraph/packages/engine/src/weights.ts:57、132、142、167 与 H:/ExamGraph/packages/engine/src/duration.ts:49、71`，本轮所需修复改动为零。回归时保持本节验证过的行为，并对上述文件的后续变更复跑本报告全部 AC、批次 `pnpm verify` 和 `pnpm schema:check`。

回归风险包括 缺失信号的可靠度重归一化、范围外分布折扣顺序、各路 shares 与读练融合。

## 六、证据附录

各 AC 的日志来自各自独立执行的命令。stdout/stderr 均为捕获原文，未裁剪或改写。ENGINE-05 的不同 AC 即使覆盖相同测试，也来自不同次执行的独立捕获。

### AC1

**实际执行命令**

```bash
cd H:/ExamGraph
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC1
```

**stdout 原文**

```text
{"AC":"07-AC1","seed":12110701,"nonEmptyRuns":200,"outlineOnlyRuns":133,"maximumSumDeviation":1.7053025658242404e-13,"empty":{"weights":{},"distributions":{"scope":{},"exam":{},"homework":{},"outline":{}},"reliabilities":{"scope":0,"exam":0,"homework":0,"outline":0},"lambdas":{"scope":0,"exam":0,"homework":0,"outline":0},"warnings":["EMPTY_GRAPH"]},"noNaN":true}
CHECK PASSED 07-AC1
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
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC2
```

**stdout 原文**

```text
{"AC":"07-AC2","label":"scope","weights":{"in":{"value":98.92301555644197,"confidence":0.41923076923076924,"shares":{"scope":0.9274193548387096,"exam":0,"homework":0,"outline":0.07258064516129033}},"out":{"value":1.0769844435580376,"confidence":0.41923076923076924,"shares":{"scope":0,"exam":0,"homework":0,"outline":1}}},"distributions":{"scope":{"in":1,"out":0},"exam":{"in":0,"out":0},"homework":{"in":0,"out":0},"outline":{"in":0.8695652173913044,"out":0.13043478260869568}},"reliabilities":{"scope":1,"exam":0,"homework":0,"outline":0.3},"lambdas":{"scope":0.9174311926605504,"exam":0,"homework":0,"outline":0.08256880733944953},"warnings":["EXAM_UNAVAILABLE","HOMEWORK_UNAVAILABLE"]}
{"AC":"07-AC2","label":"homework","weights":{"in":{"value":32.922441603005566,"confidence":0.04205688634250564,"shares":{"scope":0,"exam":0,"homework":0,"outline":1}},"out":{"value":67.07755839699442,"confidence":0.04205688634250564,"shares":{"scope":0,"exam":0,"homework":0.26378264825570763,"outline":0.7362173517442924}}},"distributions":{"scope":{"in":0,"out":0},"exam":{"in":0,"out":0},"homework":{"in":0,"out":1},"outline":{"in":0.4,"out":0.6}},"reliabilities":{"scope":0,"exam":0,"homework":0.03869580898102933,"outline":0.3},"lambdas":{"scope":0,"exam":0,"homework":0.17693895992486067,"outline":0.8230610400751392},"warnings":["EXAM_UNAVAILABLE"]}
{"AC":"07-AC2","label":"outline","weights":{"in":{"value":40,"confidence":0.03461538461538461,"shares":{"scope":0,"exam":0,"homework":0,"outline":1}},"out":{"value":60,"confidence":0.03461538461538461,"shares":{"scope":0,"exam":0,"homework":0,"outline":1}}},"distributions":{"scope":{"in":0,"out":0},"exam":{"in":0,"out":0},"homework":{"in":0,"out":0},"outline":{"in":0.4,"out":0.6}},"reliabilities":{"scope":0,"exam":0,"homework":0,"outline":0.3},"lambdas":{"scope":0,"exam":0,"homework":0,"outline":1},"warnings":["EXAM_UNAVAILABLE","HOMEWORK_UNAVAILABLE"]}
CHECK PASSED 07-AC2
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
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC3
```

**stdout 原文**

```text
{"AC":"07-AC3","rawNonScope":{"in":1,"out":9},"discountedNonScope":{"in":1,"out":0.9},"expectedReliabilities":{"scope":1,"exam":0.09516258196404048,"homework":0.29194972858044477,"outline":0.3},"expectedLambdas":{"scope":0.76213416872505,"exam":0.05802132423911475,"homework":0.11125243185058063,"outline":0.0685920751852545},"expectedWeights":{"in":88.73267115013394,"out":11.267328849866047},"actual":{"weights":{"in":{"value":88.73267115013394,"confidence":0.5046557422544057,"shares":{"scope":0.858910431576588,"exam":0.034415214460916395,"homework":0.0659891229930783,"outline":0.04068523096941732}},"out":{"value":11.267328849866049,"confidence":0.5046557422544057,"shares":{"scope":0,"exam":0.2439245852509506,"homework":0.4677108572268355,"outline":0.2883645575222138}}},"distributions":{"scope":{"in":1,"out":0},"exam":{"in":0.5263157894736842,"out":0.4736842105263158},"homework":{"in":0.5263157894736842,"out":0.4736842105263158},"outline":{"in":0.5263157894736842,"out":0.4736842105263158}},"reliabilities":{"scope":1,"exam":0.09516258196404048,"homework":0.29194972858044477,"outline":0.3},"lambdas":{"scope":0.76213416872505,"exam":0.05802132423911475,"homework":0.11125243185058063,"outline":0.0685920751852545},"warnings":[]},"formulaTolerance":1e-7}
CHECK PASSED 07-AC3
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
node "C:/Users/lx8nb/AppData/Local/Temp/examgraph-qa-pLiHsw/qa-07.mjs" 07-AC4
```

**stdout 原文**

```text
{"AC":"07-AC4","nodeType":"concept","pages":4,"practiceMinutes":45,"difficulties":[1,2,3,4,5],"minutes":[27,28.799999999999997,31.799999999999997,34.8,37.8]}
{"AC":"07-AC4","nodeType":"calculation","pages":4,"practiceMinutes":45,"difficulties":[1,2,3,4,5],"minutes":[31.799999999999997,34.8,37.8,40.8,43.8]}
{"AC":"07-AC4","nodeType":"derivation","pages":4,"practiceMinutes":45,"difficulties":[1,2,3,4,5],"minutes":[34.8,37.8,40.8,43.8,46.8]}
{"AC":"07-AC4","nodeType":"comprehensive","pages":4,"practiceMinutes":45,"difficulties":[1,2,3,4,5],"minutes":[37.8,40.8,43.8,46.8,49.8]}
{"AC":"07-AC4","lowerBoundary":{"minutes":15,"readingMinutes":15,"practiceMinutes":0,"warnings":[]},"upperBoundary":{"minutes":90,"readingMinutes":90,"practiceMinutes":500,"warnings":[]}}
CHECK PASSED 07-AC4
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

ENGINE-07 round1 判定 PASS。全部 4 条 AC 具备独立命令和原文证据，批次 verify、schema 一致性、契约和边界检查通过。
