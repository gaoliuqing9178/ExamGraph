# 验收报告 · ENGINE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-01 |
| feature_title | 有效图合成与编辑期环检测：对 CourseGraph 应用 UserEdits，合成只读有效图；用户改边先试算，成环则拒绝并返回环路径。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10 / T4**（`feature_list.json` 的 `day: "T4"`；本次验收命令实际执行于 2026-12-10 13:24–13:33） |
| 报告生成时间 | 2026-12-10 13:36 |
| 代码基线 | 分支 `feat/engine-01`，工作树 `H:\ExamGraph-worktrees\engine-01`，HEAD `a8aea8080d9233d599fa7bcbc65b05e9fb763b15` + 未提交变更：新增 `packages/engine/src/cycle.ts`、`packages/engine/src/effective-graph.ts`、`packages/engine/src/__tests__/{cycle,effective-graph}.test.ts`；修改 `packages/engine/src/index.ts`（`git diff --stat` = `1 file changed, 19 insertions(+)`）。验收前后 `git status --short` 均为同一份 4 项清单。 |
| 验收方 | qa-engine-01-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS**（§八 记录 1 条 task 级范围提示，不影响 AC 判定；需父 Agent 裁决） |

> 权限声明：本轮只读源码、规格、公开契约与既有测试，执行命令，在 `H:\ExamGraph-worktrees\engine-01\.tmp\qa\`（该目录被 `.gitignore` 的 `.tmp/` 规则忽略）下编写黑盒临时脚本，仅新增本报告文件。未修改任何源码、测试断言、夹具、schema、`feature_list.json` 或 `qa_reports/INDEX.md`。验收后复核 `git status --short`：

```
 M packages/engine/src/index.ts
?? packages/engine/src/__tests__/
?? packages/engine/src/cycle.ts
?? packages/engine/src/effective-graph.ts
```

（与验收前完全一致；`.tmp/` 被忽略，`git status --ignored --short` 显示 `!! .tmp/`。）

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 五种编辑（confirm / delete / reverse / setType / addedEdges）经 `JSON.stringify` + `JSON.parse` + `CourseGraphSchema/UserEditsSchema.parse` 往返后重放，有效边逐条一致、哈希同为 `7bb2454cd4f81165`、原 `CourseGraph` 与 `UserEdits` 字节级未变（§六 AC1）。 |
| AC2 | PASS | A→B→C 上新增 C→A 返回 `ok=false`、环路径 `["A","B","C","A"]`（首尾相同、相邻三点均有约束边）；低置信边 B→A（conf 0.3）未确认时 `ok=true`、经 confirm 后 `ok=false` 返回 `["A","B","A"]`；两次调用的图与编辑状态均未变（§六 AC2）。 |
| AC3 | PASS | hard 边 A→B（conf 0.42，why「教材第 3 页：先学 A 再学 B」）reverse 后为 B→A，`type/confidence/why/evidence/id` 全部保留（§六 AC3）。 |
| AC4 | PASS | 同一输入两次构建哈希同为 `e8ef572dfdfdf634`、有效边 JSON 相同、缓存返回同一对象；同一节点集下 confirm 低置信边使约束边由 `e1` 变为 `e1,e3`、softMode 由 discount 变 promote 使约束边由 `e1` 变为 `e1,e2`，两次哈希均变化且各自返回正确约束图（§六 AC4）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查（`pnpm verify` 退出码 0、包边界 0 违规、确定性、无 IO/时间/随机、schema 未漂移、无密钥）全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`applyUserEdits` 对原边逐条拷贝后再套用单一 action（`confirm` 仅由 `confirmedEdgeIds` 标记、`reverse` 交换 `source/target`、`setType` 只改 `type`、`delete` 跳过），`addedEdges` 按 id 追加或覆盖。序列化往返不改变任何输入，重放结果与内存构建逐字段一致。
- **AC2**：`previewUserEdits` 先合成候选有效图，再用 `topologicalOrder`（Kahn）判环，剩余节点非空时用 `detectCycle` 回溯闭合路径；纯函数天然回滚，调用后 `JSON.stringify({graph, edits})` 与调用前一致。
- **AC3**：reverse 分支为 `{...edge, source: edge.target, target: edge.source}`，未触碰 `confidence / why / evidence / type / id`。
- **AC4**：`effectiveGraphHash` 覆盖 `softMode`、`LOW_CONFIDENCE_THRESHOLD`、节点集合（`graph.nodes` ∪ 边端点）、全部有效边的 `id/source/target/type/confidence/confirmed/constraint`；缓存以哈希为键，因此约束边或参数变化必然换键。

**任务覆盖（`feature_list.json` 的 6 条 tasks）**

| # | task | 落地证据 | 结论 |
|---|------|----------|------|
| 1 | `apply(confirm/delete/reverse/setType/addedEdges)` | `applyUserEdits` 公开导出；tasks 探针输出 `confirm + reverse + delete + addedEdges => e1:A->B/hard`、`e2:C->B/hard`、`u1:C->B/soft`（竖线分隔），`setType => e1:A->B/soft`；AC1 往返用例 | 已落地 |
| 2 | 约束边筛选：`hard` +（promote 模式下）`soft`，`confidence<0.5` 且未确认不参与 | tasks 探针：`hard 0.9 discount/promote` 均为 `["h"]`；`soft 0.9 discount` 为 `[]`、`promote` 为 `["s"]`；`hard 0.49 promote(未确认)` 为 `[]`、`confirm` 后为 `["l"]`；边界 `hard 0.50` 为 `["b"]` | 已落地 |
| 3 | `related` 永不参与 | tasks 探针：`related 0.9 promote` 与 `related 0.9 promote (confirm)` 均为 `[]` | 已落地 |
| 4 | 试算模式：apply 后跑 Kahn，有环则回滚并返回环路径 | tasks 探针：`成环试算: {"ok":false,"cycle":["A","B","C","A"]}`；AC2 两个场景 + 补充探针 `["B","C","D","B"]`（只含环上节点） | 已落地 |
| 5 | 结果按（节点集合 + 边集合 + 参数）哈希缓存 | tasks 探针：同输入一致 `true`；节点集/边集合/softMode 变化均产生不同哈希；`createEffectiveGraphCache` 命中同一对象；AC4 场景验证不复用旧结果 | 已落地（实现比 spec 更严：可见虚线边也进哈希，见 `effectiveGraphHash` 注释） |
| 6 | 编辑工作流借鉴 LearnGraph「改动预览（草稿）→ 确认 → 基线版本冲突检查」 | 仅「预览」以 `previewUserEdits` 落地，`EffectiveGraph.hash` 可作为基线比对素材；包导出清单中无「确认」或「基线版本冲突检查」接口（见 §六 task6 与 §八） | **部分落地，需父 Agent 裁决范围** |

**覆盖充分性判断（不只看文件名）**

- 强项：仓库既有 `effective-graph.test.ts`（23 例）与 `cycle.test.ts`（9 例）覆盖了 `related`、hard/soft、置信度 0.49/0.5 边界、confirm 后参与、reverse 字段保留、addedEdges 覆盖、五种编辑往返、成环拒绝与路径连通性、哈希与缓存；`pnpm verify` 中 `packages/engine test: Test Files 3 passed (3) / Tests 33 passed (33)`。
- 本轮独立黑盒验证未沿用仓库用例判定：4 条 AC 各用独立 `.tmp/qa/acN.ts` 通过**包公开导出**（`@examgraph/engine` 的 dist 产物）构造输入并打印逐项核对结果；另加 `ac2-extra.ts` 验证环路径不夹带环外节点、`tasks.ts` 覆盖 6 条 tasks。
- 不足：`feature_list.json` 的 task 6 在本包内只能证到「预览 + 稳定哈希」；「确认」「基线版本冲突检查」无函数级产物，也无法在本包内构造可执行验证（详见 §八 第 1 条）。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11.1.3。全部命令可直接复制执行，工作目录见每步注释。

```powershell
# 0) 确认基线与工作区
cd H:\ExamGraph-worktrees\engine-01
git rev-parse HEAD                      # 期望 a8aea8080d9233d599fa7bcbc65b05e9fb763b15
git status --short                      # 期望：1 个 M + 3 个 ??（engine/src 下）

# 1) 构建包产物（黑盒脚本走 @examgraph/engine 的 dist）
pnpm --filter @examgraph/engine build

# 2) AC1：五种编辑的序列化往返
pnpm exec tsx .tmp/qa/ac1.ts

# 3) AC2：新增边成环 / 低置信边确认后成环
pnpm exec tsx .tmp/qa/ac2.ts
pnpm exec tsx .tmp/qa/ac2-extra.ts      # 补充：环路径只含环上节点

# 4) AC3：reverse 后 confidence 与 why 保留
pnpm exec tsx .tmp/qa/ac3.ts

# 5) AC4：缓存确定性与约束变化
pnpm exec tsx .tmp/qa/ac4.ts

# 6) 6 条 tasks 核对
pnpm exec tsx .tmp/qa/tasks.ts

# 7) 批次附加检查（全量）
pnpm verify; echo "EXITCODE=$LASTEXITCODE"
pnpm schema:check
pnpm check:boundaries
pnpm exec tsx -e "console.log('locale=', Intl.DateTimeFormat().resolvedOptions().locale)"
```

**复现稳定性**：必现。AC1–AC4 与 tasks 脚本各执行 1 次；`ac4.ts` 额外跨进程执行 2 次，两次 `hash 1` 均为 `e8ef572dfdfdf634`（见 §六 AC4 跨进程段）。

**最小复现数据**：脚本内自建夹具（`CourseGraphSchema.parse` 的 2–4 节点小图），不依赖 `data/fixtures`。脚本全文见 §六，可直接落盘到 `.tmp/qa/` 后按上面命令运行。

## 五、解决方案

本轮全部 AC 为 `PASS`，无需修复。

建议（不构成 FAIL，供父 Agent 决策）：

**方案 A：把 task 6 的「确认 / 基线版本冲突检查」显式标注归属**
- 改动文件：`feature_list.json`（ENGINE-01 的 `tasks[5]`）
- 改动内容：改写为「有效图预览（草稿）与稳定哈希由本包提供；『确认』写入与『基线版本冲突检查』由 API-01/WEB-11 在持久化层实现」，或在 ENGINE-01 内补一个纯函数 `checkBaseline(expectedHash, currentHash)` 之类的比对入口
- 回归风险：无（纯文档/范围调整）；若补入口，需同时补 `packages/engine` 单测与导出声明
- 预计工作量：文档 10 分钟；补入口 1 小时
- 需复跑的 AC：若仅改文档，复跑 AC1–AC4 即可确认无实现变化；若补入口，AC4 需重跑（哈希契约未变）

**验收复跑清单**（若后续改动 `packages/engine/src`）
- AC1、AC2、AC3、AC4 全部重跑，另加 `pnpm verify`

## 六、证据附录

所有临时脚本位于 `H:\ExamGraph-worktrees\engine-01\.tmp\qa\`（被 gitignore），全文如下，可直接落盘复现。

### AC1

**执行命令**

```powershell
cd H:\ExamGraph-worktrees\engine-01
pnpm --filter @examgraph/engine build
pnpm exec tsx .tmp/qa/ac1.ts
```

**脚本全文 `.tmp/qa/ac1.ts`**

```ts
/**
 * ENGINE-01 · AC1 黑盒脚本：五种编辑经序列化往返后仍可回放。
 * 只调用 @examgraph/engine 包公开导出（dist 产物），不引用内部文件。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import { buildEffectiveGraph } from '@examgraph/engine';

function node(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `node-${id}`,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  extra: Partial<KnowledgeEdge> = {},
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type: 'hard',
    confidence: 0.9,
    why: `why-${id}`,
    evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    origin: 'llm',
    ...extra,
  };
}

const graph: CourseGraph = CourseGraphSchema.parse({
  schemaVersion: 2,
  courseId: 'c-ac1',
  name: 'AC1',
  license: 'MIT',
  docs: [],
  chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
  nodes: ['A', 'B', 'C', 'D'].map(node),
  edges: [
    edge('e1', 'A', 'B', { confidence: 0.3 }), // confirm
    edge('e2', 'B', 'C'), // reverse
    edge('e3', 'C', 'D', { confidence: 0.5 }), // setType
    edge('e4', 'A', 'D', { type: 'related' }), // delete
  ],
  exams: [],
  scope: [],
  homework: [],
  signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
});

const edits: UserEdits = UserEditsSchema.parse({
  edges: {
    e1: { action: 'confirm' },
    e2: { action: 'reverse' },
    e3: { action: 'setType', type: 'soft' },
    e4: { action: 'delete' },
  },
  addedEdges: [edge('u1', 'D', 'A', { type: 'soft', origin: 'user', confidence: 0.4 })],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});

const graphBefore = JSON.stringify(graph);
const editsBefore = JSON.stringify(edits);

// 1) 内存内直接构建
const inMemory = buildEffectiveGraph(graph, edits, { softMode: 'promote' });

// 2) 序列化往返（JSON + Zod）后重放
const wire = JSON.stringify({ graph, edits });
const decoded = JSON.parse(wire) as { graph: CourseGraph; edits: UserEdits };
const reparsedGraph = CourseGraphSchema.parse(decoded.graph);
const reparsedEdits = UserEditsSchema.parse(decoded.edits);
const replayed = buildEffectiveGraph(reparsedGraph, reparsedEdits, { softMode: 'promote' });

function row(e: (typeof inMemory.edges)[number]) {
  return `${e.id}: ${e.source}->${e.target} type=${e.type} conf=${e.confidence} confirmed=${String(e.confirmed)} constraint=${String(e.constraint)} why=${e.why}`;
}

console.log('== 五种编辑后的有效边（内存内构建） ==');
for (const e of [...inMemory.edges].sort((a, b) => a.id.localeCompare(b.id))) console.log(row(e));

console.log('== 期望 ==');
console.log('e1: A->B type=hard conf=0.3 confirmed=true constraint=true（confirm 仅标记，不改 confidence）');
console.log('e2: C->B type=hard conf=0.9 confirmed=false constraint=true（reverse 交换首尾）');
console.log('e3: C->D type=soft conf=0.5 confirmed=false constraint=true（setType 改类型，promote 下参与）');
console.log('e4: 已删除，不出现');
console.log('u1: D->A type=soft conf=0.4 confirmed=true constraint=true（addedEdges）');

console.log('== 往返后重放的有效边 ==');
for (const e of [...replayed.edges].sort((a, b) => a.id.localeCompare(b.id))) console.log(row(e));

console.log('== 往返前后一致性 ==');
console.log('内存构建 hash      =', inMemory.hash);
console.log('往返重放 hash      =', replayed.hash);
console.log('edges JSON 相同    =', JSON.stringify(inMemory.edges) === JSON.stringify(replayed.edges));
console.log('constraintEdges 数 =', inMemory.constraintEdges.length, '/', replayed.constraintEdges.length);
console.log('原 CourseGraph 未变 =', JSON.stringify(graph) === graphBefore);
console.log('原 UserEdits 未变   =', JSON.stringify(edits) === editsBefore);

const ok =
  JSON.stringify(inMemory.edges) === JSON.stringify(replayed.edges) &&
  inMemory.hash === replayed.hash &&
  JSON.stringify(graph) === graphBefore &&
  JSON.stringify(edits) === editsBefore &&
  inMemory.edges.map((e) => e.id).sort().join(',') === 'e1,e2,e3,u1';
console.log('AC1 结果:', ok ? 'PASS' : 'FAIL');
```

**真实输出**

```text
$ pnpm --filter @examgraph/engine build
CLI Cleaning output folder
ESM Build start
ESM dist\index.js     6.76 KB
ESM dist\index.js.map 18.89 KB
ESM ⚡️ Build success in 53ms
DTS Build start
DTS ⚡️ Build success in 694ms
DTS dist\index.d.ts 3.21 KB

$ pnpm exec tsx .tmp/qa/ac1.ts
== 五种编辑后的有效边（内存内构建） ==
e1: A->B type=hard conf=0.3 confirmed=true constraint=true why=why-e1
e2: C->B type=hard conf=0.9 confirmed=false constraint=true why=why-e2
e3: C->D type=soft conf=0.5 confirmed=false constraint=true why=why-e3
u1: D->A type=soft conf=0.4 confirmed=true constraint=true why=why-u1
== 期望 ==
e1: A->B type=hard conf=0.3 confirmed=true constraint=true（confirm 仅标记，不改 confidence）
e2: C->B type=hard conf=0.9 confirmed=false constraint=true（reverse 交换首尾）
e3: C->D type=soft conf=0.5 confirmed=false constraint=true（setType 改类型，promote 下参与）
e4: 已删除，不出现
u1: D->A type=soft conf=0.4 confirmed=true constraint=true（addedEdges）
== 往返后重放的有效边 ==
e1: A->B type=hard conf=0.3 confirmed=true constraint=true why=why-e1
e2: C->B type=hard conf=0.9 confirmed=false constraint=true why=why-e2
e3: C->D type=soft conf=0.5 confirmed=false constraint=true why=why-e3
u1: D->A type=soft conf=0.4 confirmed=true constraint=true why=why-u1
== 往返前后一致性 ==
内存构建 hash      = 7bb2454cd4f81165
往返重放 hash      = 7bb2454cd4f81165
edges JSON 相同    = true
constraintEdges 数 = 4 / 4
原 CourseGraph 未变 = true
原 UserEdits 未变   = true
AC1 结果: PASS
```

**判定**：PASS。五种编辑各自生效（confirm 不改 confidence、reverse 交换首尾、setType 只改类型、delete 移除、addedEdges 追加），序列化往返后结果与哈希一致，原图与编辑层未被修改。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph-worktrees\engine-01
pnpm exec tsx .tmp/qa/ac2.ts
pnpm exec tsx .tmp/qa/ac2-extra.ts
```

**脚本全文 `.tmp/qa/ac2.ts`**

```ts
/**
 * ENGINE-01 · AC2 黑盒脚本：产生约束环的编辑被拒绝，返回完整闭合路径。
 * 场景 1：A→B→C 上新增 C→A。
 * 场景 2：低置信边（B→A, conf 0.3）确认后成环；未确认时不成环。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import { previewUserEdits } from '@examgraph/engine';

function node(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `node-${id}`,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  extra: Partial<KnowledgeEdge> = {},
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type: 'hard',
    confidence: 0.9,
    why: `why-${id}`,
    evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    origin: 'llm',
    ...extra,
  };
}

function makeGraph(id: string, nodeIds: string[], edges: KnowledgeEdge[]): CourseGraph {
  return CourseGraphSchema.parse({
    schemaVersion: 2,
    courseId: id,
    name: id,
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: nodeIds.map(node),
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  });
}

const emptyEdits = (): UserEdits =>
  UserEditsSchema.parse({
    edges: {},
    addedEdges: [],
    nodes: {},
    forcedInclude: [],
    diagramOverride: {},
  });

function checkPath(path: string[], constraintEdges: Array<{ source: string; target: string }>) {
  const closed = path.length >= 2 && path[0] === path[path.length - 1];
  const adjacent: string[] = [];
  for (let i = 0; i < path.length - 1; i += 1) {
    const has = constraintEdges.some((e) => e.source === path[i] && e.target === path[i + 1]);
    adjacent.push(`${path[i]}->${path[i + 1]}:${has ? '有约束边' : '缺边'}`);
  }
  return { closed, adjacent: adjacent.join(', ') };
}

// ---------- 场景 1：A→B→C 新增 C→A ----------
const g1 = makeGraph('c-ac2-1', ['A', 'B', 'C'], [edge('e1', 'A', 'B'), edge('e2', 'B', 'C')]);
const edits1 = UserEditsSchema.parse({
  edges: {},
  addedEdges: [edge('u1', 'C', 'A', { origin: 'user' })],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});
const snap1 = JSON.stringify({ g1, edits1 });
const allEdges1 = [...g1.edges, ...edits1.addedEdges];
const r1 = previewUserEdits(g1, edits1, { softMode: 'discount' });

console.log('== 场景 1：A->B->C 上新增 C->A ==');
console.log('结果 ok =', r1.ok);
if (!r1.ok) {
  console.log('返回环路径 =', JSON.stringify(r1.cycle));
  console.log('首尾相同 =', r1.cycle[0] === r1.cycle[r1.cycle.length - 1]);
  const c = checkPath(r1.cycle, allEdges1);
  console.log('闭合 =', c.closed, '| 相邻检查 =', c.adjacent);
}
console.log('调用后 CourseGraph/UserEdits 未变 =', JSON.stringify({ g1, edits1 }) === snap1);

// ---------- 场景 2：低置信边确认后成环 ----------
const g2 = makeGraph(
  'c-ac2-2',
  ['A', 'B'],
  [edge('e1', 'A', 'B'), edge('e2', 'B', 'A', { confidence: 0.3 })],
);
const beforeConfirm = previewUserEdits(g2, emptyEdits(), { softMode: 'discount' });
const edits2 = UserEditsSchema.parse({
  edges: { e2: { action: 'confirm' } },
  addedEdges: [],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});
const snap2 = JSON.stringify({ g2, edits2 });
const afterConfirm = previewUserEdits(g2, edits2, { softMode: 'discount' });

console.log('== 场景 2：B->A 置信度 0.3 ==');
console.log('未确认 ok =', beforeConfirm.ok, '（低置信边不参与约束，故不成环）');
console.log('确认后 ok =', afterConfirm.ok);
if (!afterConfirm.ok) {
  console.log('返回环路径 =', JSON.stringify(afterConfirm.cycle));
  const c = checkPath(afterConfirm.cycle, g2.edges);
  console.log('闭合 =', c.closed, '| 相邻检查 =', c.adjacent);
}
console.log('调用后 CourseGraph/UserEdits 未变 =', JSON.stringify({ g2, edits2 }) === snap2);

const ok =
  r1.ok === false &&
  r1.cycle[0] === r1.cycle[r1.cycle.length - 1] &&
  new Set(r1.cycle).size === 3 &&
  beforeConfirm.ok === true &&
  afterConfirm.ok === false &&
  afterConfirm.cycle[0] === afterConfirm.cycle[afterConfirm.cycle.length - 1] &&
  JSON.stringify({ g1, edits1 }) === snap1 &&
  JSON.stringify({ g2, edits2 }) === snap2;
console.log('AC2 结果:', ok ? 'PASS' : 'FAIL');
```

**脚本全文 `.tmp/qa/ac2-extra.ts`（补充：环路径不夹带环外节点）**

```ts
/**
 * ENGINE-01 · AC2 补充探针：环路径只覆盖真实闭合环，且方向与约束边一致。
 * 图：A→B→C→D（hard），新增 D→B，期望环 [B,C,D,B]，不应把 A 纳入。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import { previewUserEdits } from '@examgraph/engine';

function node(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: id,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(id: string, source: string, target: string): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type: 'hard',
    confidence: 0.9,
    why: id,
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    origin: 'llm',
  };
}

const graph: CourseGraph = CourseGraphSchema.parse({
  schemaVersion: 2,
  courseId: 'c-ac2-extra',
  name: 'AC2-extra',
  license: 'MIT',
  docs: [],
  chapters: [{ id: 'ch1', title: 'c', order: 0 }],
  nodes: ['A', 'B', 'C', 'D'].map(node),
  edges: [edge('e1', 'A', 'B'), edge('e2', 'B', 'C'), edge('e3', 'C', 'D')],
  exams: [],
  scope: [],
  homework: [],
  signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
});

const edits: UserEdits = UserEditsSchema.parse({
  edges: {},
  addedEdges: [edge('u1', 'D', 'B')],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});

const result = previewUserEdits(graph, edits, { softMode: 'discount' });
console.log('ok =', result.ok);
if (!result.ok) {
  console.log('cycle =', JSON.stringify(result.cycle));
  console.log('闭合 =', result.cycle[0] === result.cycle[result.cycle.length - 1]);
  console.log('是否只含环上节点 =', JSON.stringify([...new Set(result.cycle)].sort()) === JSON.stringify(['B', 'C', 'D']));
  const all = [...graph.edges, ...edits.addedEdges];
  console.log(
    '相邻均有约束边 =',
    result.cycle.slice(0, -1).every((from, i) => all.some((e) => e.source === from && e.target === result.cycle[i + 1])),
  );
}
```

**真实输出**

```text
$ pnpm exec tsx .tmp/qa/ac2.ts
== 场景 1：A->B->C 上新增 C->A ==
结果 ok = false
返回环路径 = ["A","B","C","A"]
首尾相同 = true
闭合 = true | 相邻检查 = A->B:有约束边, B->C:有约束边, C->A:有约束边
调用后 CourseGraph/UserEdits 未变 = true
== 场景 2：B->A 置信度 0.3 ==
未确认 ok = true （低置信边不参与约束，故不成环）
确认后 ok = false
返回环路径 = ["A","B","A"]
闭合 = true | 相邻检查 = A->B:有约束边, B->A:有约束边
调用后 CourseGraph/UserEdits 未变 = true
AC2 结果: PASS

$ pnpm exec tsx .tmp/qa/ac2-extra.ts
ok = false
cycle = ["B","C","D","B"]
闭合 = true
是否只含环上节点 = true
相邻均有约束边 = true
```

**判定**：PASS。成环编辑被拒绝，环路径首尾相同、相邻节点间确有约束边、不夹带环外节点；低置信边未确认时正确不参与约束（因此不成环），确认后成环被拒；调用前后原图与编辑状态不变。

### AC3

**执行命令**

```powershell
cd H:\ExamGraph-worktrees\engine-01
pnpm exec tsx .tmp/qa/ac3.ts
```

**脚本全文 `.tmp/qa/ac3.ts`**

```ts
/**
 * ENGINE-01 · AC3 黑盒脚本：对一条 hard 边执行 reverse，置信度与 why 保留。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import { buildEffectiveGraph } from '@examgraph/engine';

function node(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `node-${id}`,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

const original: KnowledgeEdge = {
  id: 'e1',
  source: 'A',
  target: 'B',
  type: 'hard',
  confidence: 0.42,
  why: '教材第 3 页：先学 A 再学 B',
  evidence: [{ docId: 'd1', page: 3, blocks: ['b3', 'b4'] }],
  origin: 'llm',
};

const graph: CourseGraph = CourseGraphSchema.parse({
  schemaVersion: 2,
  courseId: 'c-ac3',
  name: 'AC3',
  license: 'MIT',
  docs: [],
  chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
  nodes: [node('A'), node('B')],
  edges: [original],
  exams: [],
  scope: [],
  homework: [],
  signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
});

const edits: UserEdits = UserEditsSchema.parse({
  edges: { e1: { action: 'reverse' } },
  addedEdges: [],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});

const before = JSON.stringify(graph);
const built = buildEffectiveGraph(graph, edits, { softMode: 'discount' });
const reversed = built.edges[0];

console.log('== 原始 hard 边 ==');
console.log(JSON.stringify(original));
console.log('== reverse 后的边 ==');
console.log(JSON.stringify(reversed));
console.log('== 逐字段核对 ==');
console.log('source 互换 =', reversed?.source === 'B' && reversed?.target === 'A');
console.log('type 保留   =', reversed?.type === 'hard');
console.log('confidence 保留 =', reversed?.confidence === 0.42, '(实际', reversed?.confidence, ')');
console.log('why 保留    =', reversed?.why === original.why, '(实际', JSON.stringify(reversed?.why), ')');
console.log('evidence 保留 =', JSON.stringify(reversed?.evidence) === JSON.stringify(original.evidence));
console.log('id 保留     =', reversed?.id === original.id);
console.log('原 CourseGraph 未变 =', JSON.stringify(graph) === before);

const ok =
  reversed?.source === 'B' &&
  reversed?.target === 'A' &&
  reversed?.confidence === 0.42 &&
  reversed?.why === original.why &&
  JSON.stringify(reversed?.evidence) === JSON.stringify(original.evidence) &&
  JSON.stringify(graph) === before;
console.log('AC3 结果:', ok ? 'PASS' : 'FAIL');
```

**真实输出**

```text
$ pnpm exec tsx .tmp/qa/ac3.ts
== 原始 hard 边 ==
{"id":"e1","source":"A","target":"B","type":"hard","confidence":0.42,"why":"教材第 3 页：先学 A 再学 B","evidence":[{"docId":"d1","page":3,"blocks":["b3","b4"]}],"origin":"llm"}
== reverse 后的边 ==
{"id":"e1","source":"B","target":"A","type":"hard","confidence":0.42,"why":"教材第 3 页：先学 A 再学 B","evidence":[{"docId":"d1","page":3,"blocks":["b3","b4"]}],"origin":"llm","confirmed":false,"constraint":false}
== 逐字段核对 ==
source 互换 = true
type 保留   = true
confidence 保留 = true (实际 0.42 )
why 保留    = true (实际 "教材第 3 页：先学 A 再学 B" )
evidence 保留 = true
id 保留     = true
原 CourseGraph 未变 = true
AC3 结果: PASS
```

**判定**：PASS。`source/target` 互换，`type/confidence/why/evidence/id` 全部保留，原图未变。（`confirmed=false / constraint=false` 是因为该边置信度 0.42 < 0.5 且未经 confirm，符合 §4.3 第 2 条，与本 AC 无关。）

### AC4

**执行命令**

```powershell
cd H:\ExamGraph-worktrees\engine-01
pnpm exec tsx .tmp/qa/ac4.ts
# 跨进程确定性（同一脚本再跑 2 次，只取 hash 行比较）
$a = (pnpm exec tsx .tmp/qa/ac4.ts 2>&1 | Select-String 'hash 1').Line; $b = (pnpm exec tsx .tmp/qa/ac4.ts 2>&1 | Select-String 'hash 1').Line; "run1: $a"; "run2: $b"; "same=$($a -eq $b)"
```

**脚本全文 `.tmp/qa/ac4.ts`**

```ts
/**
 * ENGINE-01 · AC4 黑盒脚本：有效图缓存对同一输入确定；约束变化不复用旧结果。
 * 同一节点集（A,B,C），分别改变约束边与 softMode。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import { buildEffectiveGraph, createEffectiveGraphCache } from '@examgraph/engine';

function node(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `node-${id}`,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  extra: Partial<KnowledgeEdge> = {},
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type: 'hard',
    confidence: 0.9,
    why: `why-${id}`,
    evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    origin: 'llm',
    ...extra,
  };
}

const baseGraph: CourseGraph = CourseGraphSchema.parse({
  schemaVersion: 2,
  courseId: 'c-ac4',
  name: 'AC4',
  license: 'MIT',
  docs: [],
  chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
  nodes: ['A', 'B', 'C'].map(node),
  edges: [
    edge('e1', 'A', 'B'),
    edge('e2', 'B', 'C', { type: 'soft', confidence: 0.9 }),
    edge('e3', 'C', 'A', { confidence: 0.2 }),
  ],
  exams: [],
  scope: [],
  homework: [],
  signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
});

const noEdits: UserEdits = UserEditsSchema.parse({
  edges: {},
  addedEdges: [],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});
const confirmEdits: UserEdits = UserEditsSchema.parse({
  edges: { e3: { action: 'confirm' } },
  addedEdges: [],
  nodes: {},
  forcedInclude: [],
  diagramOverride: {},
});

// 1) 同一输入重复调用（无缓存与有缓存各测）
const h1 = buildEffectiveGraph(baseGraph, noEdits, { softMode: 'discount' });
const h2 = buildEffectiveGraph(baseGraph, noEdits, { softMode: 'discount' });
console.log('== 同一输入重复构建 ==');
console.log('hash 1 =', h1.hash);
console.log('hash 2 =', h2.hash);
console.log('hash 一致 =', h1.hash === h2.hash);
console.log('edges JSON 一致 =', JSON.stringify(h1.edges) === JSON.stringify(h2.edges));

const cache = createEffectiveGraphCache();
const c1 = cache.get(baseGraph, noEdits, { softMode: 'discount' });
const c2 = cache.get(baseGraph, noEdits, { softMode: 'discount' });
console.log('缓存同输入返回同一对象 =', c1 === c2, '| cache.size =', cache.size);

// 2) 同一节点集，改变约束边（confirm 低置信 e3）
const confirmed = cache.get(baseGraph, confirmEdits, { softMode: 'discount' });
console.log('== 同一节点集，改变约束边（confirm e3） ==');
console.log('原 constraintEdges =', h1.constraintEdges.map((e) => e.id).join(',') || '(空)');
console.log('新 constraintEdges =', confirmed.constraintEdges.map((e) => e.id).join(',') || '(空)');
console.log('hash 原/新 =', h1.hash, '/', confirmed.hash, '| 哈希不同 =', h1.hash !== confirmed.hash);
console.log('缓存条目数 =', cache.size, '（未复用旧结果）');

// 3) 同一节点集，改变 softMode
const promote = cache.get(baseGraph, noEdits, { softMode: 'promote' });
console.log('== 同一节点集，改变 softMode（discount -> promote） ==');
console.log('discount constraintEdges =', h1.constraintEdges.map((e) => e.id).join(',') || '(空)');
console.log('promote  constraintEdges =', promote.constraintEdges.map((e) => e.id).join(',') || '(空)');
console.log('hash discount/promote =', h1.hash, '/', promote.hash, '| 哈希不同 =', h1.hash !== promote.hash);

// 4) 再取一次 discount，确认缓存返回的是最早那份结果
const again = cache.get(baseGraph, noEdits, { softMode: 'discount' });
console.log('== 回取 discount ==');
console.log('与首次 discount 同一对象 =', again === c1, '| constraintEdges =', again.constraintEdges.map((e) => e.id).join(','));
console.log('cache.size =', cache.size);

const ok =
  h1.hash === h2.hash &&
  JSON.stringify(h1.edges) === JSON.stringify(h2.edges) &&
  c1 === c2 &&
  h1.constraintEdges.length === 1 &&
  confirmed.constraintEdges.length === 2 &&
  h1.hash !== confirmed.hash &&
  h1.hash !== promote.hash &&
  promote.constraintEdges.length === 2 &&
  again === c1;
console.log('AC4 结果:', ok ? 'PASS' : 'FAIL');
```

**真实输出**

```text
$ pnpm exec tsx .tmp/qa/ac4.ts
== 同一输入重复构建 ==
hash 1 = e8ef572dfdfdf634
hash 2 = e8ef572dfdfdf634
hash 一致 = true
edges JSON 一致 = true
缓存同输入返回同一对象 = true | cache.size = 1
== 同一节点集，改变约束边（confirm e3） ==
原 constraintEdges = e1
新 constraintEdges = e1,e3
hash 原/新 = e8ef572dfdfdf634 / e04ca72df91bbc28 | 哈希不同 = true
缓存条目数 = 2 （未复用旧结果）
== 同一节点集，改变 softMode（discount -> promote） ==
discount constraintEdges = e1
promote  constraintEdges = e1,e2
hash discount/promote = e8ef572dfdfdf634 / ed9be1fe03061a86 | 哈希不同 = true
== 回取 discount ==
与首次 discount 同一对象 = true | constraintEdges = e1
cache.size = 3
AC4 结果: PASS

$ 跨进程两次运行
run1: hash 1 = e8ef572dfdfdf634
run2: hash 1 = e8ef572dfdfdf634
same=True
```

**判定**：PASS。同一输入重复调用结果与哈希一致、缓存命中返回同一对象；同一节点集下改变约束边（confirm 低置信边）或改变 softMode 均得到不同哈希与正确的约束图，未复用旧结果；跨进程哈希一致。

### tasks 核对（6 条）

**执行命令**

```powershell
cd H:\ExamGraph-worktrees\engine-01
pnpm exec tsx .tmp/qa/tasks.ts
```

**脚本全文 `.tmp/qa/tasks.ts`**

```ts
/**
 * ENGINE-01 · tasks 核对黑盒脚本（6 条 tasks）。
 * 逐条打印可判定的行为证据；task 6 的编辑工作流检查另附导出清单。
 */
import type { CourseGraph, KnowledgeEdge, KnowledgeNode, UserEdits } from '@examgraph/schema';
import { CourseGraphSchema, UserEditsSchema } from '@examgraph/schema';
import * as engine from '@examgraph/engine';

function node(id: string): KnowledgeNode {
  return {
    id,
    chapterId: 'ch1',
    title: `node-${id}`,
    summary: '',
    nodeType: 'concept',
    difficulty: 3,
    pageSpan: { docId: 'd1', from: 1, to: 1 },
    minutes: 30,
    weight: {
      value: 10,
      confidence: 0.6,
      shares: { scope: 0.1, exam: 0.2, homework: 0.3, outline: 0.4 },
    },
    evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  extra: Partial<KnowledgeEdge> = {},
): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type: 'hard',
    confidence: 0.9,
    why: `why-${id}`,
    evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
    origin: 'llm',
    ...extra,
  };
}

function makeGraph(id: string, nodeIds: string[], edges: KnowledgeEdge[]): CourseGraph {
  return CourseGraphSchema.parse({
    schemaVersion: 2,
    courseId: id,
    name: id,
    license: 'MIT',
    docs: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: nodeIds.map(node),
    edges,
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  });
}

const editsOf = (partial: Partial<UserEdits>): UserEdits =>
  UserEditsSchema.parse({
    edges: {},
    addedEdges: [],
    nodes: {},
    forcedInclude: [],
    diagramOverride: {},
    ...partial,
  });

// ---- task 1：apply(confirm/delete/reverse/setType/addedEdges) ----
console.log('== task1 五种编辑 ==');
const g1 = makeGraph(
  'c-t1',
  ['A', 'B', 'C'],
  [
    edge('e1', 'A', 'B', { confidence: 0.3 }),
    edge('e2', 'B', 'C'),
    edge('e3', 'C', 'A', { type: 'related' }),
  ],
);
const t1 = engine.applyUserEdits(
  g1,
  editsOf({
    edges: {
      e1: { action: 'confirm' },
      e2: { action: 'reverse' },
      e3: { action: 'delete' },
    },
    addedEdges: [edge('u1', 'C', 'B', { type: 'soft', origin: 'user' })],
  }),
);
const t1b = engine.applyUserEdits(
  makeGraph('c-t1b', ['A', 'B'], [edge('e1', 'A', 'B')]),
  editsOf({ edges: { e1: { action: 'setType', type: 'soft' } } }),
);
console.log('confirm + reverse + delete + addedEdges =>', t1.map((e) => `${e.id}:${e.source}->${e.target}/${e.type}`).join(' | '));
console.log('setType =>', t1b.map((e) => `${e.id}:${e.source}->${e.target}/${e.type}`).join(' | '));

// ---- task 2 + task 3：约束边筛选 ----
console.log('== task2/task3 约束边筛选 ==');
function constraintIds(edges: KnowledgeEdge[], softMode: 'discount' | 'promote', edits: UserEdits = editsOf({})) {
  const g = makeGraph('c-t2', ['A', 'B'], edges);
  return engine.buildEffectiveGraph(g, edits, { softMode }).constraintEdges.map((e) => e.id);
}
console.log('hard 0.9  discount:', JSON.stringify(constraintIds([edge('h', 'A', 'B')], 'discount')));
console.log('hard 0.9  promote :', JSON.stringify(constraintIds([edge('h', 'A', 'B')], 'promote')));
console.log('soft 0.9  discount:', JSON.stringify(constraintIds([edge('s', 'A', 'B', { type: 'soft' })], 'discount')));
console.log('soft 0.9  promote :', JSON.stringify(constraintIds([edge('s', 'A', 'B', { type: 'soft' })], 'promote')));
console.log('hard 0.49 promote (未确认):', JSON.stringify(constraintIds([edge('l', 'A', 'B', { confidence: 0.49 })], 'promote')));
console.log('hard 0.49 promote (confirm):', JSON.stringify(constraintIds([edge('l', 'A', 'B', { confidence: 0.49 })], 'promote', editsOf({ edges: { l: { action: 'confirm' } } }))));
console.log('hard 0.50 promote (未确认):', JSON.stringify(constraintIds([edge('b', 'A', 'B', { confidence: 0.5 })], 'promote')));
console.log('related 0.9 promote:', JSON.stringify(constraintIds([edge('r', 'A', 'B', { type: 'related' })], 'promote')));
console.log('related 0.9 promote (confirm):', JSON.stringify(constraintIds([edge('r', 'A', 'B', { type: 'related' })], 'promote', editsOf({ edges: { r: { action: 'confirm' } } }))));
console.log('origin=user hard 0.1 discount:', JSON.stringify(constraintIds([edge('u', 'A', 'B', { confidence: 0.1, origin: 'user' })], 'discount')));

// ---- task 4：试算模式 Kahn 拒绝并返回环路径 ----
console.log('== task4 试算 ==');
const g4 = makeGraph('c-t4', ['A', 'B', 'C'], [edge('e1', 'A', 'B'), edge('e2', 'B', 'C')]);
const rejected = engine.previewUserEdits(g4, editsOf({ addedEdges: [edge('u1', 'C', 'A', { origin: 'user' })] }), { softMode: 'discount' });
console.log('成环试算:', JSON.stringify(rejected));
const accepted = engine.previewUserEdits(g4, editsOf({ addedEdges: [edge('u1', 'C', 'D', { origin: 'user' })] }), { softMode: 'discount' });
console.log('无环试算 ok =', accepted.ok);

// ---- task 5：按节点集合 + 边集合 + 参数哈希缓存 ----
console.log('== task5 缓存键 ==');
const base = makeGraph('c-t5', ['A', 'B', 'C'], [edge('e1', 'A', 'B'), edge('e2', 'B', 'C')]);
const hBase = engine.buildEffectiveGraph(base, editsOf({}), { softMode: 'discount' }).hash;
const hSame = engine.buildEffectiveGraph(base, editsOf({}), { softMode: 'discount' }).hash;
const hNode = engine.buildEffectiveGraph(
  makeGraph('c-t5', ['A', 'B', 'C', 'D'], [edge('e1', 'A', 'B'), edge('e2', 'B', 'C')]),
  editsOf({}),
  { softMode: 'discount' },
).hash;
const hEdge = engine.buildEffectiveGraph(base, editsOf({ addedEdges: [edge('u1', 'C', 'D', { origin: 'user' })] }), { softMode: 'discount' }).hash;
const hParam = engine.buildEffectiveGraph(base, editsOf({}), { softMode: 'promote' }).hash;
console.log('同输入一致        :', hBase === hSame, hBase);
console.log('节点集变化后不同  :', hBase !== hNode, hNode);
console.log('边集合变化后不同  :', hBase !== hEdge, hEdge);
console.log('参数(softMode)变化:', hBase !== hParam, hParam);
const cacheA = engine.createEffectiveGraphCache();
const a1 = cacheA.get(base, editsOf({}), { softMode: 'discount' });
const a2 = cacheA.get(base, editsOf({}), { softMode: 'discount' });
console.log('缓存命中返回同一对象:', a1 === a2, '| size =', cacheA.size);

// ---- task 6：编辑工作流（预览 -> 确认 -> 基线冲突检查） ----
console.log('== task6 编辑工作流相关导出 ==');
console.log('@examgraph/engine 导出:', Object.keys(engine).sort().join(', '));
```

**真实输出**

```text
$ pnpm exec tsx .tmp/qa/tasks.ts
== task1 五种编辑 ==
confirm + reverse + delete + addedEdges => e1:A->B/hard | e2:C->B/hard | u1:C->B/soft
setType => e1:A->B/soft
== task2/task3 约束边筛选 ==
hard 0.9  discount: ["h"]
hard 0.9  promote : ["h"]
soft 0.9  discount: []
soft 0.9  promote : ["s"]
hard 0.49 promote (未确认): []
hard 0.49 promote (confirm): ["l"]
hard 0.50 promote (未确认): ["b"]
related 0.9 promote: []
related 0.9 promote (confirm): []
origin=user hard 0.1 discount: ["u"]
== task4 试算 ==
成环试算: {"ok":false,"cycle":["A","B","C","A"]}
无环试算 ok = true
== task5 缓存键 ==
同输入一致        : true 6250413b42b3e539
节点集变化后不同  : true 72ea17de796edfe9
边集合变化后不同  : true 79774321a26e00a4
参数(softMode)变化: true 71534947cef84d40
缓存命中返回同一对象: true | size = 1
== task6 编辑工作流相关导出 ==
@examgraph/engine 导出: ENGINE_PACKAGE, LOW_CONFIDENCE_THRESHOLD, applyUserEdits, buildEffectiveGraph, createEffectiveGraphCache, detectCycle, effectiveGraphHash, previewUserEdits, topologicalOrder
```

**判定**：task 1–5 已落地并有行为证据；task 6 只有「预览」与「稳定哈希」，无「确认 / 基线版本冲突检查」接口（导出清单可证），记入 §八 供父 Agent 裁决。

### 无 IO / 时间 / 随机 的静态核对

**执行命令**

```powershell
cd H:\ExamGraph-worktrees\engine-01
# 在 packages/engine/src 中检索 Node 内置模块与时间/随机调用（Grep：node:|Date|Math.random|performance.now|process.|require(|fetch(|setTimeout）
# 结果：仅两处命中，均为注释或变量名，不是依赖
```

**真实输出**

```text
H:\ExamGraph-worktrees\engine-01\packages\engine\src\effective-graph.ts:119:/** FNV-1a 64 位，Web 标准实现，无 node:* 依赖 */
H:\ExamGraph-worktrees\engine-01\packages\engine\src\cycle.ts:56:  const visit = (node: string): string[] | null => {
```

`packages/engine/src` 的 import 面（Grep `^import|^export .* from`）只有 `@examgraph/schema`（type-only）与相对 `./cycle.js`；测试文件额外引入 `vitest` 与 `@examgraph/schema`。哈希用自实现 FNV-1a 64 位（`BigInt`），未用 `node:crypto`。

**判定**：PASS（无 IO、无时间、无随机；`pnpm check:boundaries` 对本包 6 个源文件 0 命中）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS（退出码 0） | 命令：`cd H:\ExamGraph-worktrees\engine-01; pnpm verify > H:\ExamGraph\.tmp\verify-engine01.log 2>&1`；`EXITCODE=0`，日志 20902 字节。逐阶段原文见下 |
| `pnpm schema:check`（本批未改 Zod，自行加查） | PASS | `全部 32 个 schema 一致`；根套件 `scripts/export-json-schema.test.ts` 10 例通过 |
| 公开契约（`@examgraph/engine` 包导出） | PASS（纯新增，无破坏） | `git diff --stat`：`packages/engine/src/index.ts | 19 +++++++++++++++++++`（仅新增 19 行，无删除）；`dist/index.d.ts` 导出 `ENGINE_PACKAGE` + 8 个函数 + 7 个类型，原 `ENGINE_PACKAGE` 保留 |
| ADR-3 包边界（engine 禁 `node:*`） | PASS | `[packages/engine] 扫描 6 个源文件，命中 0 处`；`合计：47 个文件，0 处违规（允许范围：0）` |
| 确定性（无时间/随机/IO） | PASS | 同输入两次构建哈希一致；跨进程两次运行 `hash 1` 均 `e8ef572dfdfdf634`；源码无 `Date`/`Math.random`/`performance.now`/`node:*` |
| 无密钥入库 | PASS | 新增/修改文件仅 `packages/engine/src/{index,cycle,effective-graph}.ts` 与 `__tests__/`；无 `process.env`、无连接串、无 token（上一条 Grep 覆盖面已包含 `process.`，0 命中） |
| 未改动规格 / 测试 / schema | PASS | 验收前后 `git status --short` 一致；未触碰 `packages/schema`、`feature_list.json`、`qa_reports/INDEX.md` |

**`pnpm verify` 逐阶段原文（关键行，逐字）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
...
$ pnpm -r test && vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph-worktrees/engine-01/packages/engine
packages/engine test:  ✓ src/__tests__/cycle.test.ts (9 tests) 18ms
packages/engine test:  ✓ src/index.test.ts (1 test) 3ms
packages/engine test:  ✓ src/__tests__/effective-graph.test.ts (23 tests) 41ms
packages/engine test:  Test Files  3 passed (3)
packages/engine test:       Tests  33 passed (33)
```

```text
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 6 个源文件，命中 0 处

[packages/docparse] 扫描 28 个源文件，命中 0 处

合计：47 个文件，0 处违规（允许范围：0）
```

```text
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
```

根套件汇总（同一日志）：

```text
 Test Files  5 passed (5)
      Tests  50 passed (50)
```

## 八、规格疑问

1. **task 6 的「确认 / 基线版本冲突检查」是否属 ENGINE-01 范围**
   - 疑问：`feature_list.json` ENGINE-01 `tasks[5]` 要求「编辑工作流借鉴 LearnGraph 的『改动预览（草稿）→ 确认 → 基线版本冲突检查』」，`examgraph.md` §4.3 第 3 条同样写明该工作流。当前候选实现只提供 `previewUserEdits`（草稿试算，成环拒绝）与 `EffectiveGraph.hash`（可作基线比对素材），包导出中不存在「确认」或「基线版本冲突检查」接口。
   - 建议：把「确认」写入与「基线冲突检查」在清单中显式标注由 API-01/WEB-11 在持久化/交互层实现（引擎侧只提供预览与稳定哈希），或在 ENGINE-01 内补一个纯函数比对入口。两种选择不改变公开字段契约，但会影响后续 API/Web 的接口形状，建议在 WEB-11 开工前裁决。
   - 需裁决方：项目负责人。既有裁决见 `docs/handoff.md` §五。

2. **哈希使用 `localeCompare` 排序（确定性观察，非 AC 失败）**
   - 疑问：`effectiveGraphHash` / `cycle.ts` 用 `String.prototype.localeCompare` 排序边与节点。本机默认 locale 为 `zh-Hans-HK`，同进程/同机器内结果稳定（本轮跨进程两次运行哈希一致）。若未来把该哈希持久化并用不同 locale 的进程比对，理论上可能因排序差异产生不同哈希。
   - 建议：若哈希要跨环境比较（如 API 侧保存基线哈希），改用码点序比较（`a < b`）即可消除环境差异；§4.3 第 5 条只要求「按节点/边集合与参数缓存」，当前实现满足该条，故不判 FAIL。
   - 需裁决方：项目负责人（可选，优先级低）。

## 九、结论摘要

ENGINE-01 round 1 判 **PASS**：AC1–AC4 均由独立黑盒脚本（走 `@examgraph/engine` 包公开导出）复现并原文留证，`pnpm verify` 退出码 0、包边界 0 违规、`schema:check` 32 项一致、确定性跨进程可复现，未改动任何源码或断言。唯一需父 Agent 决策的是 task 6 中「确认 / 基线版本冲突检查」的归属（本包仅提供预览与稳定哈希），不影响本轮 AC 判定；建议在 WEB-11 开工前裁决。
