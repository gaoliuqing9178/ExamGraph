# 验收报告 · ENGINE-08

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-08 |
| feature_title | 掌握度更新：微测 Beta 先验、未测节点插值、硬先修上限、完成/自检/随堂练习四种更新路径。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T5**（`feature_list.json` 的 `day: "T5"`；验收执行于 2026-12-11 20:01–20:08） |
| 报告生成时间 | 2026-12-11 20:08 |
| 代码基线 | `H:\ExamGraph` 工作树，HEAD `c89e955` + 待提交变更（`packages/engine/src/{grade,mastery,closure,greedy}.ts`、`packages/engine/src/raw-import.d.ts`、`packages/engine/src/index.ts`、`packages/engine/src/__tests__/{grade,mastery,greedy}.test.ts`、`docs/handoff.md`） |
| 验收方 | qa-engine-09-08-02-round1（独立验收子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 2/2、1/1、0/2 经 `quizPosterior` 与 `initializeFromQuiz` 得出未舍入值 `0.65`、`0.5333333333333333`（`1.6/3`）、`0.15`（偏差均为 0 < `1e-9`），1/1 存储值不被舍入，仅 `displayMastery` 显示为 `0.53`；未测节点插值同章为 `0.35`、无已测章为 `0.30`（§六 AC1）。 |
| AC2 | PASS | 前置 `p=0.2`、后继 `p=0.9` 时，`source` 为 `default`/`quiz`/`completed` 均被压到 `0.45`，`manual` 保持 `0.9`；多前置取最小值且沿硬先修链按拓扑序传递，中间 `manual` 正确阻断压低；`initializeFromQuiz` 自动应用硬先修上限（§六 AC2）。 |
| AC3 | PASS | 已完成节点（`p=0.90`、在 `done` 中）触发自检失败后，`p` 压至 `0.5`（≤ 0.50）、移出 `done`、`signals={replan:true,confused:true,heard:false}`，原快照未改；将更新后状态输入 `selectNodes` 证实节点重新进入重排候选（§六 AC3）。 |
| AC4 | PASS | 独立 LCG 随机种子下混合 `complete` / `selfcheck(pass/fail)` / `inline` / `heard` 与 `applyHardPrereqCap` 连续执行 1000 次更新，所有节点 `p` 观测范围为 `[0.04573445627465844, 1]`，越界数 0（§六 AC4）。 |

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`quizPosterior` 严格实现 `(c + 0.6) / (n + 2)`（先验 `Beta(0.6, 1.4)`），`initializeFromQuiz` 直接存储未舍入浮点值（1/1 存 `1.6/3`，`!== 0.53`），`displayMastery` 仅用于显示四舍五入至两位小数（`0.53`）；未测节点按 `0.5 × 同章已测均值 + 0.5 × 0.30` 插值（无已测章时取基线 `0.30`）。
- **AC2**：`applyHardPrereqCap` 按 `topologicalOrder` 顺序计算直接硬先修最小 `p + 0.25`，仅对非 `manual` 节点生效，因此约束沿硬先修链传递且对 `source === 'manual'` 豁免；入参对象不被修改。
- **AC3**：`applyMasteryEvent` 在 `selfcheck` 且 `passed === false` 时将 `p` 置为 `min(current.p, 0.50)`、从 `done` 过滤该节点，并输出 `signals = { replan: true, confused: true, heard: false }` 供重排与下一次二次判定（`ENGINE-10`）消费；其余路径（`complete`、`selfcheck passed`、`inline`、`heard`）亦逐项核实符合 §4.8。
- **AC4**：所有写入路径均经过 `clamp(p, 0, 1)`（随堂练习为 `clamp(0.7p + 0.3a, 0, 0.95)`），1000 次随机混合更新与硬先修上限叠加后越界数为 0。

## 四、复现步骤

> 环境：Windows 11 / Windows PowerShell 5.1 / Node 22.20.0 / pnpm 11.1.3。以下脚本全文均列于「六、证据附录」，落盘至 `.tmp/qa/` 后可直接复制运行。

```powershell
# 0) 进入工作区并核对基线
cd H:\ExamGraph
git rev-parse --short HEAD              # 期望 c89e955

# 1) 构建 @examgraph/engine（黑盒脚本从公开 dist 导出导入）
pnpm --filter @examgraph/engine build

# 2) 按顺序独立执行 AC1–AC4 黑盒验证脚本（脚本全文见 §六）
pnpm exec tsx .tmp/qa/engine08-ac1.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine08-ac2.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine08-ac3.ts; Write-Output "EXIT=$LASTEXITCODE"
pnpm exec tsx .tmp/qa/engine08-ac4.ts; Write-Output "EXIT=$LASTEXITCODE"

# 3) 批次全量校验（同基线完整原文见 qa_reports/ENGINE-09-round1.md §七）
pnpm verify; Write-Output "EXIT_CODE=$LASTEXITCODE"
```

**复现稳定性**：每次必现（纯函数且 AC4 使用固定种子 `987654321` 的独立 LCG PRNG，AC1–AC4 退出码均为 0）。

**最小复现数据**：脚本内自建 `NodeStudyState` / `MasterySnapshot` 及 2 节点 `CourseGraph` 夹具，无外部文件或服务依赖。

## 五、解决方案

本轮全部 AC 及批次附加检查均为 `PASS`，无需修复代码。

**后续集成注意事项（不构成 FAIL）**
- 涉及文件：`packages/engine/src/mastery.ts`、未来 `apps/api` 与 `ENGINE-10` 消费方
- 说明：`applyMasteryEvent` 不接收 `hardEdges`，若后续业务流要求在单节点事件更新后同步传播硬先修上限，需在应用层串联调用 `applyHardPrereqCap`（详见 §八）
- 回归风险：修改 Beta 伪计数、上限偏移 `0.25`、自检失败阈值 `0.50` 或信号结构会影响微测初始化、排期候选及 `ENGINE-10` 的 `factors.penalty`
- 需复跑的 AC：ENGINE-08 AC1、AC2、AC3、AC4 全量复跑，并重新执行 `pnpm verify`

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine08-ac1.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine08-ac1.ts`**

```ts
import {
  displayMastery,
  initializeFromQuiz,
  interpolateUntested,
  quizPosterior,
} from '@examgraph/engine';

const EPS = 1e-9;
let allOk = true;

console.log('== 1. Beta 公式未舍入值比对 (c + 0.6) / (n + 2) ==');
const cases: Array<{ label: string; c: number; n: number; expected: number; expectedDisplay: number }> = [
  { label: '2/2', c: 2, n: 2, expected: 0.65, expectedDisplay: 0.65 },
  { label: '1/1', c: 1, n: 1, expected: 1.6 / 3, expectedDisplay: 0.53 },
  { label: '0/2', c: 0, n: 2, expected: 0.15, expectedDisplay: 0.15 },
];

for (const tc of cases) {
  const raw = quizPosterior(tc.c, tc.n);
  const diff = Math.abs(raw - tc.expected);
  const disp = displayMastery(raw);
  const ok = diff < EPS && disp === tc.expectedDisplay;
  if (!ok) allOk = false;
  console.log(
    `${tc.label}: raw=${raw} expected=${tc.expected} diff=${diff} display=${disp} expectedDisplay=${tc.expectedDisplay} ok=${ok}`,
  );
}

console.log('== 2. initializeFromQuiz 保留未舍入值（1/1 !== 0.53）与未测节点插值 ==');
const init = initializeFromQuiz({
  nodes: [
    { id: 'n_1_1', chapterId: 'ch1' },
    { id: 'n_2_2', chapterId: 'ch2' },
    { id: 'n_0_2', chapterId: 'ch2' },
    { id: 'n_untested_ch2', chapterId: 'ch2' },
    { id: 'n_untested_ch3', chapterId: 'ch3' },
  ],
  results: {
    n_1_1: { correct: 1, total: 1 },
    n_2_2: { correct: 2, total: 2 },
    n_0_2: { correct: 0, total: 2 },
  },
  hardEdges: [],
  at: '2026-12-11T12:00:00Z',
});

const p11 = init.n_1_1?.p ?? NaN;
const pUnCh2 = init.n_untested_ch2?.p ?? NaN;
const pUnCh3 = init.n_untested_ch3?.p ?? NaN;
const expUnCh2 = 0.35;
const expUnCh3 = 0.3;

const checks: Array<[string, boolean]> = [
  ['n_1_1 存储值未舍入 (p === 1.6/3 && p !== 0.53)', Math.abs(p11 - 1.6 / 3) < EPS && p11 !== 0.53],
  ['n_1_1 显示值为 0.53', displayMastery(p11) === 0.53],
  ['n_1_1 source === quiz', init.n_1_1?.source === 'quiz'],
  ['n_untested_ch2 插值 === 0.35', Math.abs(pUnCh2 - expUnCh2) < EPS],
  ['n_untested_ch2 source === default', init.n_untested_ch2?.source === 'default'],
  ['n_untested_ch3 无已测章 === 0.30', Math.abs(pUnCh3 - expUnCh3) < EPS],
  ['interpolateUntested(0.8) === 0.55', Math.abs(interpolateUntested(0.8) - 0.55) < EPS],
];

for (const [desc, ok] of checks) {
  if (!ok) allOk = false;
  console.log(`${desc}: ok=${ok}`);
}
console.log(
  `rawValues: n_1_1=${p11}, n_untested_ch2=${pUnCh2}, n_untested_ch3=${pUnCh3}`,
);
console.log(`ENGINE-08 AC1 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
== 1. Beta 公式未舍入值比对 (c + 0.6) / (n + 2) ==
2/2: raw=0.65 expected=0.65 diff=0 display=0.65 expectedDisplay=0.65 ok=true
1/1: raw=0.5333333333333333 expected=0.5333333333333333 diff=0 display=0.53 expectedDisplay=0.53 ok=true
0/2: raw=0.15 expected=0.15 diff=0 display=0.15 expectedDisplay=0.15 ok=true
== 2. initializeFromQuiz 保留未舍入值（1/1 !== 0.53）与未测节点插值 ==
n_1_1 存储值未舍入 (p === 1.6/3 && p !== 0.53): ok=true
n_1_1 显示值为 0.53: ok=true
n_1_1 source === quiz: ok=true
n_untested_ch2 插值 === 0.35: ok=true
n_untested_ch2 source === default: ok=true
n_untested_ch3 无已测章 === 0.30: ok=true
interpolateUntested(0.8) === 0.55: ok=true
rawValues: n_1_1=0.5333333333333333, n_untested_ch2=0.35, n_untested_ch3=0.3
ENGINE-08 AC1 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。Beta 后验公式与显示四舍五入分离，未测节点插值与存储精度全部吻合规格。

---

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine08-ac2.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine08-ac2.ts`**

```ts
import { applyHardPrereqCap, initializeFromQuiz } from '@examgraph/engine';
import type { NodeStudyState } from '@examgraph/schema';

const AT = '2026-12-11T12:00:00Z';
const st = (p: number, source: NodeStudyState['source']): NodeStudyState => ({
  p,
  source,
  updatedAt: AT,
});

const EPS = 1e-12;
let allOk = true;

console.log('== 1. 前置 p=0.2，后继 p=0.9（非 manual 压到 0.45，manual 保持 0.9） ==');
for (const src of ['default', 'quiz', 'completed', 'manual'] as const) {
  const input = { pre: st(0.2, 'quiz'), post: st(0.9, src) };
  const snap = JSON.stringify(input);
  const out = applyHardPrereqCap(input, [{ source: 'pre', target: 'post' }]);
  const expected = src === 'manual' ? 0.9 : 0.45;
  const actual = out.post?.p ?? NaN;
  const unchanged = JSON.stringify(input) === snap;
  const ok = Math.abs(actual - expected) < EPS && out.pre?.p === 0.2 && unchanged;
  if (!ok) allOk = false;
  console.log(
    `post.source=${src}: pre.p=${out.pre?.p} post.p=${actual} expected=${expected} inputUnchanged=${unchanged} ok=${ok}`,
  );
}

console.log('== 2. 多前置取最小值 + 沿硬先修链传递 + 中间 manual 阻断 ==');
const chainOut = applyHardPrereqCap(
  {
    a: st(0.1, 'quiz'),
    b: st(0.5, 'quiz'),
    c: st(0.95, 'quiz'),
    d: st(0.95, 'default'),
    m: st(0.9, 'manual'),
    afterM: st(0.95, 'quiz'),
  },
  [
    { source: 'a', target: 'c' },
    { source: 'b', target: 'c' },
    { source: 'c', target: 'd' },
    { source: 'a', target: 'm' },
    { source: 'm', target: 'afterM' },
  ],
);
const chainChecks: Array<[string, number, number]> = [
  ['c (min(0.1,0.5)+0.25)', chainOut.c?.p ?? NaN, 0.35],
  ['d (传递 0.35+0.25)', chainOut.d?.p ?? NaN, 0.6],
  ['m (manual 例外)', chainOut.m?.p ?? NaN, 0.9],
  ['afterM (前驱 m=0.9, 上限1.15不压)', chainOut.afterM?.p ?? NaN, 0.95],
];
for (const [label, actual, expected] of chainChecks) {
  const ok = Math.abs(actual - expected) < EPS;
  if (!ok) allOk = false;
  console.log(`${label}: actual=${actual} expected=${expected} ok=${ok}`);
}

console.log('== 3. initializeFromQuiz 端到端自动应用硬先修上限 ==');
const initOut = initializeFromQuiz({
  nodes: [
    { id: 'pre', chapterId: 'ch1' },
    { id: 'post', chapterId: 'ch1' },
  ],
  results: {
    pre: { correct: 0, total: 2 },
    post: { correct: 2, total: 2 },
  },
  hardEdges: [{ source: 'pre', target: 'post' }],
  at: AT,
});
const initOk =
  Math.abs((initOut.pre?.p ?? NaN) - 0.15) < EPS && Math.abs((initOut.post?.p ?? NaN) - 0.4) < EPS;
if (!initOk) allOk = false;
console.log(`initializeFromQuiz: pre.p=${initOut.pre?.p} post.p=${initOut.post?.p} expectedPost=0.4 ok=${initOk}`);

console.log(`ENGINE-08 AC2 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
== 1. 前置 p=0.2，后继 p=0.9（非 manual 压到 0.45，manual 保持 0.9） ==
post.source=default: pre.p=0.2 post.p=0.45 expected=0.45 inputUnchanged=true ok=true
post.source=quiz: pre.p=0.2 post.p=0.45 expected=0.45 inputUnchanged=true ok=true
post.source=completed: pre.p=0.2 post.p=0.45 expected=0.45 inputUnchanged=true ok=true
post.source=manual: pre.p=0.2 post.p=0.9 expected=0.9 inputUnchanged=true ok=true
== 2. 多前置取最小值 + 沿硬先修链传递 + 中间 manual 阻断 ==
c (min(0.1,0.5)+0.25): actual=0.35 expected=0.35 ok=true
d (传递 0.35+0.25): actual=0.6 expected=0.6 ok=true
m (manual 例外): actual=0.9 expected=0.9 ok=true
afterM (前驱 m=0.9, 上限1.15不压): actual=0.95 expected=0.95 ok=true
== 3. initializeFromQuiz 端到端自动应用硬先修上限 ==
initializeFromQuiz: pre.p=0.15 post.p=0.4 expectedPost=0.4 ok=true
ENGINE-08 AC2 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。硬先修上限对所有非 manual 来源生效且沿拓扑序传递，`manual` 例外保持原值。

---

### AC3

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine08-ac3.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine08-ac3.ts`**

```ts
import {
  applyMasteryEvent,
  buildEffectiveGraph,
  selectNodes,
  type MasterySnapshot,
} from '@examgraph/engine';
import { CourseGraphSchema, PlanParamsSchema, UserEditsSchema } from '@examgraph/schema';

const AT0 = '2026-12-11T10:00:00Z';
const AT1 = '2026-12-11T11:00:00Z';

let allOk = true;
const check = (label: string, cond: boolean, detail: string) => {
  if (!cond) allOk = false;
  console.log(`${label}: ${detail} ok=${cond}`);
};

console.log('== 1. 已完成节点 (p=0.90, in done) 触发自检失败 ==');
const snap1: MasterySnapshot = {
  nodeStates: {
    n1: { p: 0.9, source: 'completed', updatedAt: AT0 },
    n2: { p: 0.88, source: 'completed', updatedAt: AT0 },
  },
  done: ['n1', 'n2'],
};
const frozen1 = JSON.stringify(snap1);
const fail1 = applyMasteryEvent(
  snap1,
  { kind: 'selfcheck', nodeId: 'n1', passed: false },
  { pPost: 0.85, at: AT1 },
);
check('p 压至 ≤ 0.50 (实际 0.5)', fail1.nodeStates.n1?.p === 0.5, `p=${fail1.nodeStates.n1?.p}`);
check('updatedAt 更新', fail1.nodeStates.n1?.updatedAt === AT1, `updatedAt=${fail1.nodeStates.n1?.updatedAt}`);
check('n1 移出 done 且 n2 保留', JSON.stringify(fail1.done) === JSON.stringify(['n2']), `done=${JSON.stringify(fail1.done)}`);
check('signals.replan === true', fail1.signals.replan === true, `signals=${JSON.stringify(fail1.signals)}`);
check('signals.confused === true (没懂/二次判定失败信号)', fail1.signals.confused === true, `confused=${fail1.signals.confused}`);
check('signals.heard === false', fail1.signals.heard === false, `heard=${fail1.signals.heard}`);
check('原快照未被修改', JSON.stringify(snap1) === frozen1, `unchanged=${JSON.stringify(snap1) === frozen1}`);

console.log('== 2. 已低于 0.50 的已完成节点触发自检失败（min(p, 0.50) 不抬高 p） ==');
const snap2: MasterySnapshot = {
  nodeStates: { n3: { p: 0.35, source: 'completed', updatedAt: AT0 } },
  done: ['n3'],
};
const fail2 = applyMasteryEvent(
  snap2,
  { kind: 'selfcheck', nodeId: 'n3', passed: false },
  { pPost: 0.85, at: AT1 },
);
check('p 保持 0.35', fail2.nodeStates.n3?.p === 0.35, `p=${fail2.nodeStates.n3?.p}`);
check('n3 移出 done', fail2.done.length === 0, `done=${JSON.stringify(fail2.done)}`);

console.log('== 3. 联动核对：自检失败后的状态重新进入 ENGINE-02 重排候选 ==');
const course = CourseGraphSchema.parse({
  schemaVersion: 2,
  courseId: 'qa-c1',
  name: 'QA',
  license: 'MIT',
  docs: [],
  chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
  nodes: ['n1', 'n2'].map((id) => ({
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty: 2,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: { value: 50, confidence: 0.8, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  })),
  edges: [],
  exams: [],
  scope: [],
  homework: [],
  signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
});
const emptyEdits = UserEditsSchema.parse({
  edges: {},
  addedEdges: [],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});
const eff = buildEffectiveGraph(course, emptyEdits, { softMode: 'discount' });
const defaultParams = PlanParamsSchema.parse({
  target: 80,
  pPost: 0.85,
  pFloor: 0.15,
  margin: 0,
  softMode: 'discount',
  softDiscount: 0.15,
  bufferRatio: 0.1,
  minChunk: 15,
  splitThreshold: 60,
  stabilityBoost: 1.15,
  swapRounds: 50,
  confusionThreshold: 0.62,
  diagramBudget: 24,
});
const planBefore = selectNodes({
  graph: eff,
  nodeStates: snap1.nodeStates,
  done: snap1.done,
  params: defaultParams,
  budgetRemaining: 60,
});
const planAfter = selectNodes({
  graph: eff,
  nodeStates: fail1.nodeStates,
  done: fail1.done,
  params: defaultParams,
  budgetRemaining: 60,
});
check('自检失败前 n1 在 done 不新排', planBefore.added.length === 0, `before.added=${JSON.stringify(planBefore.added)}`);
check('自检失败后 n1 重新进入重排并被选入', JSON.stringify(planAfter.added) === JSON.stringify(['n1']), `after.added=${JSON.stringify(planAfter.added)}`);

console.log('== 4. 其他更新路径（complete / selfcheck pass / inline / heard）快速核对 ==');
const comp = applyMasteryEvent(
  { nodeStates: { a: { p: 0.3, source: 'default', updatedAt: AT0 } }, done: [] },
  { kind: 'complete', nodeId: 'a' },
  { pPost: 0.85, at: AT1 },
);
check('complete: p=max(0.3,0.85)=0.85, source=completed, in done', comp.nodeStates.a?.p === 0.85 && comp.nodeStates.a?.source === 'completed' && comp.done.includes('a'), JSON.stringify(comp));

const scPass = applyMasteryEvent(
  { nodeStates: { a: { p: 0.6, source: 'quiz', updatedAt: AT0 } }, done: [] },
  { kind: 'selfcheck', nodeId: 'a', passed: true },
  { pPost: 0.85, at: AT1 },
);
check('selfcheck pass: p=max(0.6,0.85)=0.85', scPass.nodeStates.a?.p === 0.85 && !scPass.signals.confused, JSON.stringify(scPass));

const inl = applyMasteryEvent(
  { nodeStates: { a: { p: 0.8, source: 'completed', updatedAt: AT0 } }, done: ['a'] },
  { kind: 'inline', nodeId: 'a', accuracy: 0.2 },
  { pPost: 0.85, at: AT1 },
);
check('inline: p=0.62 且不移出 done', Math.abs((inl.nodeStates.a?.p ?? 0) - 0.62) < 1e-12 && inl.done.includes('a'), JSON.stringify(inl));

const hrd = applyMasteryEvent(
  { nodeStates: { a: { p: 0.42, source: 'quiz', updatedAt: AT0 } }, done: [] },
  { kind: 'heard', nodeId: 'a', playedRatio: 0.9 },
  { pPost: 0.85, at: AT1 },
);
check('heard(0.9): signals.heard=true 且 p 保持 0.42', hrd.signals.heard === true && hrd.nodeStates.a?.p === 0.42, JSON.stringify(hrd));

console.log(`ENGINE-08 AC3 SUMMARY: ${allOk ? 'PASS' : 'FAIL'}`);
if (!allOk) process.exit(1);
```

**真实输出**

```text
== 1. 已完成节点 (p=0.90, in done) 触发自检失败 ==
p 压至 ≤ 0.50 (实际 0.5): p=0.5 ok=true
updatedAt 更新: updatedAt=2026-12-11T11:00:00Z ok=true
n1 移出 done 且 n2 保留: done=["n2"] ok=true
signals.replan === true: signals={"replan":true,"confused":true,"heard":false} ok=true
signals.confused === true (没懂/二次判定失败信号): confused=true ok=true
signals.heard === false: heard=false ok=true
原快照未被修改: unchanged=true ok=true
== 2. 已低于 0.50 的已完成节点触发自检失败（min(p, 0.50) 不抬高 p） ==
p 保持 0.35: p=0.35 ok=true
n3 移出 done: done=[] ok=true
== 3. 联动核对：自检失败后的状态重新进入 ENGINE-02 重排候选 ==
自检失败前 n1 在 done 不新排: before.added=[] ok=true
自检失败后 n1 重新进入重排并被选入: after.added=["n1"] ok=true
== 4. 其他更新路径（complete / selfcheck pass / inline / heard）快速核对 ==
complete: p=max(0.3,0.85)=0.85, source=completed, in done: {"nodeStates":{"a":{"p":0.85,"source":"completed","updatedAt":"2026-12-11T11:00:00Z"}},"done":["a"],"signals":{"replan":true,"confused":false,"heard":false}} ok=true
selfcheck pass: p=max(0.6,0.85)=0.85: {"nodeStates":{"a":{"p":0.85,"source":"quiz","updatedAt":"2026-12-11T11:00:00Z"}},"done":[],"signals":{"replan":false,"confused":false,"heard":false}} ok=true
inline: p=0.62 且不移出 done: {"nodeStates":{"a":{"p":0.6199999999999999,"source":"completed","updatedAt":"2026-12-11T11:00:00Z"}},"done":["a"],"signals":{"replan":false,"confused":false,"heard":false}} ok=true
heard(0.9): signals.heard=true 且 p 保持 0.42: {"nodeStates":{"a":{"p":0.42,"source":"quiz","updatedAt":"2026-12-11T10:00:00Z"}},"done":[],"signals":{"replan":false,"confused":false,"heard":true}} ok=true
ENGINE-08 AC3 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。自检失败将 `p` 压至 ≤ 0.50、移出 `done`、产出 `replan` 与 `confused` 失败信号，且联动重排可将其重新排入。

---

### AC4

**执行命令**

```powershell
cd H:\ExamGraph
pnpm exec tsx .tmp/qa/engine08-ac4.ts; Write-Output "EXIT=$LASTEXITCODE"
```

**脚本全文 `.tmp/qa/engine08-ac4.ts`**

```ts
import {
  applyHardPrereqCap,
  applyMasteryEvent,
  type MasteryEvent,
  type MasterySnapshot,
} from '@examgraph/engine';
import type { NodeStudyState } from '@examgraph/schema';

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const rand = lcg(987654321);
const ids = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5'];
const sources: NodeStudyState['source'][] = ['default', 'quiz', 'manual', 'completed'];
const hardEdges = [
  { source: 'k0', target: 'k1' },
  { source: 'k1', target: 'k2' },
  { source: 'k0', target: 'k3' },
  { source: 'k2', target: 'k4' },
  { source: 'k3', target: 'k5' },
];

let snapshot: MasterySnapshot = {
  nodeStates: Object.fromEntries(
    ids.map((id) => [
      id,
      {
        p: rand(),
        source: sources[Math.floor(rand() * sources.length)] ?? 'default',
        updatedAt: '2026-12-11T00:00:00Z',
      },
    ]),
  ),
  done: [],
};

const counts = { complete: 0, selfcheckPass: 0, selfcheckFail: 0, inline: 0, heard: 0, capApplied: 0 };
let violations = 0;
let minP = Infinity;
let maxP = -Infinity;

for (let i = 0; i < 1000; i += 1) {
  const nodeId = ids[Math.floor(rand() * ids.length)] ?? 'k0';
  const pick = rand();
  let event: MasteryEvent;
  if (pick < 0.2) {
    event = { kind: 'complete', nodeId };
    counts.complete += 1;
  } else if (pick < 0.4) {
    event = { kind: 'selfcheck', nodeId, passed: true };
    counts.selfcheckPass += 1;
  } else if (pick < 0.6) {
    event = { kind: 'selfcheck', nodeId, passed: false };
    counts.selfcheckFail += 1;
  } else if (pick < 0.8) {
    const acc = i % 10 === 0 ? 0 : i % 10 === 5 ? 1 : rand();
    event = { kind: 'inline', nodeId, accuracy: acc };
    counts.inline += 1;
  } else {
    event = { kind: 'heard', nodeId, playedRatio: rand() };
    counts.heard += 1;
  }

  const pPostPool = [0, 0.7, 0.85, 0.92, 1, rand()];
  const pPost = pPostPool[i % pPostPool.length] ?? 0.85;
  const res = applyMasteryEvent(snapshot, event, { pPost, at: `2026-12-11T00:00:${String(i % 60).padStart(2, '0')}Z` });
  let nextStates = res.nodeStates;
  if (i % 4 === 0) {
    nextStates = applyHardPrereqCap(nextStates, hardEdges);
    counts.capApplied += 1;
  }
  snapshot = { nodeStates: nextStates, done: res.done };

  for (const s of Object.values(snapshot.nodeStates)) {
    if (!Number.isFinite(s.p) || s.p < 0 || s.p > 1) violations += 1;
    if (s.p < minP) minP = s.p;
    if (s.p > maxP) maxP = s.p;
  }
}

console.log('总更新轮次: 1000');
console.log('事件分布:', JSON.stringify(counts));
console.log(`观测范围: minP=${minP}, maxP=${maxP}`);
console.log(`越界数: ${violations}`);
console.log(`ENGINE-08 AC4 SUMMARY: ${violations === 0 ? 'PASS' : 'FAIL'}`);
if (violations !== 0) process.exit(1);
```

**真实输出**

```text
总更新轮次: 1000
事件分布: {"complete":194,"selfcheckPass":238,"selfcheckFail":176,"inline":211,"heard":181,"capApplied":250}
观测范围: minP=0.04573445627465844, maxP=1
越界数: 0
ENGINE-08 AC4 SUMMARY: PASS
EXIT=0
```

**判定**：PASS。1000 次随机更新叠加硬先修上限后所有节点 `p` 恒在 `[0,1]`，越界数 0。

---

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 共同基线（HEAD `c89e955` + 本批待提交变更）完整输出与退出码 `0` 归档于 `qa_reports/ENGINE-09-round1.md` §七（其中 `packages/engine` 6 文件 119 tests 全过、`check:boundaries` `packages/engine` 14 文件 0 违规、`check:strict` 正反例全过）。 |
| 本 feature 的公开契约 | PASS | `packages/engine/src/mastery.ts` 交付对应 `artifacts`；`packages/engine/src/index.ts` 导出 `HEARD_RATIO`、`applyHardPrereqCap`、`applyMasteryEvent`、`displayMastery`、`initializeFromQuiz`、`interpolateUntested`、`isHeard`、`quizPosterior` 及 6 个接口/类型；`packages/schema` 无改动，32 份 JSON Schema 零漂移（见 `ENGINE-09-round1.md` §七）。 |
| 无密钥入库 & 纯函数核查 | PASS | 共同基线 10 个文件密钥扫描 `SECRET_HITS=0`（原文见 `ENGINE-09-round1.md` §七）；`mastery.ts` 非纯/IO API 扫描 `IMPURE_HITS=0`（`at` 时间戳由调用方注入）。 |

## 八、规格疑问（可选）

无阻塞性规格冲突。附 2 条与 D4 / 后续集成（API-01、ENGINE-10、GATE-02）相关的非阻断提示：
- 疑问 1（自检失败后的 `NodeStudyState.source`）：已完成节点（`source: 'completed'`）触发自检失败后，当前实现移出 `done` 并将 `p` 压至 `min(p, 0.50)`，但 `source` 保持原值 `'completed'`（`examgraph.md` §4.8 未规定自检更新 `source`，且下游 `ENGINE-02` 仅依赖 `!done && p < pPost`）。
- 疑问 2（单节点事件更新后的硬先修上限传递）：`applyMasteryEvent` 不接收 `hardEdges`，若用户自检失败或随堂更新后需立即对后继节点重新应用硬先修上限，需在应用层显式串联 `applyHardPrereqCap`。
- 建议：维持本轮 `PASS`，在 D4（API-01 / ENGINE-10）状态写入契约裁决时顺带明确上述两处应用层约定。
- 需裁决方：项目负责人（随 D4 议题处理，不阻塞 ENGINE-08）。

## 九、结论摘要（不超过 5 行）

`ENGINE-08`（round 1）总判定 **`PASS`**。AC1–AC4 经独立黑盒脚本（导入 `@examgraph/engine` dist 公开导出）全部通过：微测 Beta 后验未舍入与显示分离、硬先修上限生效及 `manual` 例外、自检失败压低 `p≤0.50` 并移出 `done` 且输出 `replan`/`confused` 信号并可重新进入重排、1000 次随机更新越界数为 0。共同基线 `pnpm verify` 与包边界全绿，无阻塞，可随本批归档提交。
