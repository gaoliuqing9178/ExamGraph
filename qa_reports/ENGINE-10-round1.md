# 验收报告 · ENGINE-10

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | ENGINE-10 |
| feature_title | 难懂度二次判定、类型推荐与图表预算分配 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-12 / T5** |
| 报告生成时间 | 2026-12-12 13:44，本机时间 |
| 代码基线 | dev，HEAD `5d9e1bd536fd332b829a617210aa37cfc13f6175` 加派工单列明的七个候选文件 |
| 候选文件 SHA256 | `ad8244d3f730fe96a205a9b997470bf4d664be5b5dffea87531036959be20c09`，按路径升序依次更新路径和文件原始字节，验收开始与结束一致 |
| 验收方 | ENGINE-10 独立验收子 Agent，未参与实现，全部命令由验收方执行 |
| 判定 | **PASS** |

七个候选路径为 `H:/ExamGraph/docs/handoff.md`、`H:/ExamGraph/examgraph.md`、`H:/ExamGraph/packages/engine/src/__tests__/confusion.test.ts`、`H:/ExamGraph/packages/engine/src/__tests__/design.test.ts`、`H:/ExamGraph/packages/engine/src/confusion.ts`、`H:/ExamGraph/packages/engine/src/design.ts`、`H:/ExamGraph/packages/engine/src/index.ts`。

## 二、验收结果

**总判定为 `PASS`。**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 同一冻结输入连续 20 次输出 SHA256 唯一，20 次 PlanSchema 校验成功，输入未变。见六 AC1。 |
| AC2 | PASS | 21 条直接边界断言及 6 条集成断言通过，覆盖六因子、promote 深度、完整覆写估时、全课平均度数和孤立节点。见六 AC2。 |
| AC3 | PASS | 高分 calculation/derivation 首推 practice，comprehensive 含 visual/practice，概念难度覆写正确，0.62 等号及阈值两侧分流正确。见六 AC3。 |
| AC4 | PASS | 40 节点、42 任务、预算 24 的入选和降级集合准确，图与音频按学习顺序去重，超额 force_on 同分及异分分配均符合 D9。见六 AC4。 |
| AC5 | PASS | 无反馈、两种单反馈、双反馈及同类重复集合分别得到 0/.25/.25/.5/.5，固定五因子分数正确，最终 clamp=1。见六 AC5。 |
| AC6 | PASS | 独立种子 0x6e10c0de 的 200 对输入，分数、原始分流和设计入口原始分流的单调性违例数均为 0，I8 违例数为 0。见六 AC6。 |

附加检查全部通过。Docker 就绪后重新执行 `pnpm verify`，651 条测试通过，其中 DB 44 条、引擎 198 条，六阶段独立退出码均为 0。`pnpm schema:check` 的 32 份 schema 一致。DB 迁移集成另行实跑 6 条通过。

## 三、通过 / 失败原因

全部 AC 达成。规格依据为 `H:/ExamGraph/feature_list.json` ENGINE-10 全条目、`H:/ExamGraph/examgraph.md` §4.10–4.11 及 2026-12-12 D4/D9 授权裁决、既有 Plan/PlanDesign/UserStudyState/PlanParams 公开契约。

- AC1 期望同一输入输出字节级一致。实际 20 次 SHA256 均为 `1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b`，冻结输入未被修改。对应 `H:/ExamGraph/packages/engine/src/design.ts` 第 24 行入口与第 115 行返回构造。
- AC2 期望六因子按规格归一化。实际 difficulty 1/5、hardDepth 0/4、minutes 15/90、mastery 1/0 等端点及 clamp 全部符合，promote 深度 4→1、覆写完整 90 分钟→1、degree 1/全课均度 10/7→0.7。对应 `H:/ExamGraph/packages/engine/src/confusion.ts` 第 19–27 行与 `H:/ExamGraph/packages/engine/src/design.ts` 第 39–65 行。
- AC3 期望先比较 required 阈值且含等号，再比较 0.45，并按类型和概念难度调整推荐。实际固定 score=0.62 时，threshold=0.619999999/0.62/0.620000001 得到 required/required/optional，高分计算和推导首位均为 practice。对应 `H:/ExamGraph/packages/engine/src/confusion.ts` 第 41–57 行。
- AC4 期望 force_off 排除，force_on 优先，同组按 score 降序及 ID 升序，占额后按实际学习顺序消费。实际 24 个获配节点为 n03–n23、n38、n39、n40，n24–n30 降为 optional，图队列仅有 24 个唯一 ID。28 个 force_on、硬预算 24 的同分用例降级 f25–f28，异分用例优先纳入 f27/f28，再按 ID 选 f01–f22。对应 `H:/ExamGraph/packages/engine/src/design.ts` 第 76–101 行与第 122–125 行。
- AC5 期望每类反馈各加 .25，同类集合去重，分数 clamp。实际五因子固定时 score 为 .28/.53/.53/.78/.78，封顶输入的未裁剪和为 1.15、最终为 1。对应 `H:/ExamGraph/packages/engine/src/confusion.ts` 第 26 行和第 30–38 行、`H:/ExamGraph/packages/engine/src/design.ts` 第 48–49 行。
- AC6 期望固定上下文、阈值与种子下配对因子单调，复算一致。实际 200 组，低分原始状态分布 none=30、optional=60、required=110，四种违例计数均为 0。比较使用预算分配前的原始分流，图设计集成上下文固定为 6 节点深度 5 链且只有 subject 一个主线节点，预算 24。对应 `H:/ExamGraph/packages/engine/src/confusion.ts` 第 19–43 行与 `H:/ExamGraph/packages/engine/src/design.ts` 第 53–75 行。

### 非阻断观察

将超额 force_on 的输出 Plan 再作为输入时，`H:/ExamGraph/packages/engine/src/design.ts` 第 92–94 行会保留旧 warnings 并再次追加同一超额提示。附加检查已实测第一次 warnings 长度为 1，第二次长度为 2，tasks 和 design 完全一致。I8 的判定对象为相同输入重复计算，本轮规格没有要求将上一次输出回灌后 warnings 幂等，因此此项记录为非阻断观察。普通已有 Plan 连续回灌三次时输出哈希一致，已有 lectureStatus/audioStatus 保留。

### 执行环境与取证脚本修正

首次 `pnpm verify` 退出 0，但 DB 集成因当时 Docker daemon 未启动而跳过 6 条。收到环境补充后，验收方自行执行 `docker info`，服务端版本为 29.7.2，并执行 `docker compose up -d && docker compose ps`，三项长期服务均 healthy。随后另跑迁移集成、再次全量 verify、再逐阶段记录退出码，DB 跳过已解除。

验收方临时黑盒脚本的初始版本曾遇到 Windows ESM 绝对路径格式错误、PLAN_PARAM_DEFAULTS 不是 schema 根入口导出、合成 docs 字段误写 id 的取证准备错误。已在系统临时目录内改用 file URL、从现有 user.ts 获取默认参数、修正为既有 docId 字段，然后重新独立执行全部 AC。以下证据采用修正后的完整可执行脚本和本轮最后成功执行的原始输出。

## 四、复现步骤

环境为 Windows 11、Git Bash、Node v22.20.0、pnpm 11.1.3。依赖已安装，Docker Desktop 就绪。最小输入为验收方在系统临时目录构造的确定性合成图、计划和状态。各输入先经既有 CourseGraph/PlanParams/UserStudyState schema 校验，设计输出通过 PlanSchema 校验。

复现目录为 `C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs`。以下初始化命令、共享脚本和第六节每项脚本可完整恢复取证程序。脚本使用绝对源码入口，临时目录在仓库外。

```bash
cd H:/ExamGraph
mkdir -p C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs
```

先执行本节后续的共享脚本恢复命令，再执行第六节各 AC 的恢复和运行命令。第七节附加检查命令在相同候选基线上执行。每条 AC 独立启动一个进程，各自输出单独归档。

**复现稳定性**为固定输入、固定种子下可重现。AC1 本轮连续复算 20 次。AC6 每个配对输入均另外复算一次，比较完整 Plan JSON 的 SHA256。全量测试的持续时间、进程号和临时探针目录属于运行环境数据。

## 五、解决方案

本轮没有阻断修复需求。`H:/ExamGraph/packages/engine/src/confusion.ts`、`H:/ExamGraph/packages/engine/src/design.ts` 与 `H:/ExamGraph/packages/engine/src/index.ts` 的本轮交付满足 AC1–AC6。

可执行的回归清单如下。

1. 按第六节依次重跑 AC1–AC6 的独立脚本，保留其单独原文输出。
2. 对任何预算或排序逻辑改动，重点复跑 40/24 集合、同分和异分超额 force_on、force_off、零预算、optional 剩余额度、全低分不制图、拆分任务和音频去重顺序。
3. 对因子或反馈逻辑改动，复跑 27 条边界与集成断言、promote 深度、完整估时覆写、无边图、重复反馈去重、penalty 及 clamp、种子 0x6e10c0de 的 200 组单调性和 I8。
4. 对入口或任务状态改动，复跑公开 `planSchedule → designPlan → PlanSchema` 链路、已有 Plan 回灌、冻结输入和资产状态保留。
5. Docker 就绪时执行 `pnpm verify` 和 `pnpm schema:check`，检查 DB 集成实际执行且所有阶段退出码为 0。

非阻断 warning 重复若纳入后续开发范围，可在 `H:/ExamGraph/packages/engine/src/design.ts` 第 92–94 行将提示设为固定字符串并在 `warnings.includes(message)` 为 false 时追加。回归风险为应保留调用方其他 warnings、第一次超额仍有提示、已存在同一提示时只保留一条。该改进不属于本轮 AC 必需修复，当前候选基线保持原样。

### 共享取证脚本恢复命令

下列脚本只写系统临时目录。`run-command.cjs` 捕获独立 stdout/stderr 和真实退出码，传给每个进程的 cwd 固定为 H:/ExamGraph。

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/common.mts <<'QA_SOURCE_EOF'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as engine from 'file:///H:/ExamGraph/packages/engine/src/index.ts';
import {
  CourseGraphSchema, PlanSchema, PlanParamsSchema, UserStudyStateSchema,
} from 'file:///H:/ExamGraph/packages/schema/src/index.ts';
import { PLAN_PARAM_DEFAULTS } from 'file:///H:/ExamGraph/packages/schema/src/user.ts';

export { assert, engine, PLAN_PARAM_DEFAULTS, CourseGraphSchema, PlanSchema, PlanParamsSchema, UserStudyStateSchema };
export const sha256 = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const stateAt = (p) => ({ p, source: 'manual', updatedAt: '2026-12-12T00:00:00Z' });
export function node(id, changes = {}) {
  return {
    id, chapterId: 'chapter', title: id, summary: '', nodeType: 'concept', difficulty: 3,
    pageSpan: { docId: 'doc', from: 1, to: 1 }, minutes: 30,
    weight: { value: 1, confidence: 1, shares: { scope: 0, exam: 0, homework: 0, outline: 1 } },
    evidence: [{ docId: 'doc', page: 1, blocks: [] }], terms: [], ...changes,
  };
}
export function edge(source, target, type = 'hard', id = `${source}-${target}-${type}`) {
  return { id, source, target, type, confidence: 1, why: '', evidence: [], origin: 'golden' };
}
export function task(nodeId, day = 1, kind = 'core', changes = {}) {
  return {
    id: `${nodeId}:${kind}:${day}`, nodeId, day, minutes: 30, kind, gain: 1, floor: false,
    explain: { gain: 1, minutes: 30, prereqs: [], signals: { scope: 0, exam: 0, homework: 0, outline: 1 }, confidence: 1 },
    ...changes,
  };
}
export function makeCase(nodes, edges = [], tasks = nodes.map((n) => task(n.id)), changes = {}) {
  const params = PlanParamsSchema.parse({ ...PLAN_PARAM_DEFAULTS, ...changes.params });
  const state = UserStudyStateSchema.parse({
    schemaVersion: 2, courseId: 'qa', target: 80, dailyBudget: [], nodeStates: {}, done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {}, progress: {}, ...changes.state,
  });
  const course = CourseGraphSchema.parse({
    schemaVersion: 2, courseId: 'qa', name: 'Independent ENGINE-10 QA', license: 'synthetic',
    docs: [{ docId: 'doc', name: 'synthetic', kind: 'pdf', pages: 1, sha256: 'qa-fixture', layoutMismatch: false }],
    chapters: [{ id: 'chapter', title: 'chapter', order: 0 }], nodes, edges,
    exams: [], scope: [], homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'high' },
  });
  const graph = engine.buildEffectiveGraph(course, state.edits, { softMode: params.softMode });
  const plan = {
    tasks, sprint: [], defer: [],
    expected: { before: 15, after: 80, target: 80, threshold: 80, feasible: true },
    warnings: [], ...changes.plan,
  };
  return { graph, plan, state, params,
    ...(changes.selfcheckFailed ? { selfcheckFailed: changes.selfcheckFailed } : {}),
    ...(changes.misunderstood ? { misunderstood: changes.misunderstood } : {}),
  };
}
export function freezeDeep(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const item of Object.values(value)) freezeDeep(item);
  }
  return value;
}
export const almost = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-12, `${message}: actual=${actual}, expected=${expected}`);
QA_SOURCE_EOF
```

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs <<'QA_SOURCE_EOF'
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const name = process.argv[2];
const commands = {
  verify: 'pnpm verify',
  verifyDB: 'pnpm verify',
  db: 'pnpm --filter @examgraph/db exec vitest run src/__tests__/migration.test.ts --reporter=verbose',
  compose: 'docker compose ps',
  schema: 'pnpm schema:check',
  AC1: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/ac1.mts`,
  AC2: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/ac2.mts`,
  AC3: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/ac3.mts`,
  AC4: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/ac4.mts`,
  AC5: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/ac5.mts`,
  AC6: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/ac6.mts`,
  additional: `pnpm exec tsx ${__dirname.replaceAll('\\', '/')}/additional.mts`,
};
if (!commands[name]) throw new Error(`Unknown command ${name}`);
const result = spawnSync(commands[name], {
  cwd: 'H:/ExamGraph', shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
});
fs.writeFileSync(path.join(__dirname, `${name}.stdout.txt`), result.stdout || '');
fs.writeFileSync(path.join(__dirname, `${name}.stderr.txt`), result.stderr || '');
fs.writeFileSync(path.join(__dirname, `${name}.result.json`), JSON.stringify({ command: commands[name], status: result.status, signal: result.signal, error: result.error?.message }, null, 2));
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
console.log(`EXIT_CODE=${result.status}`);
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
QA_SOURCE_EOF
```

## 六、证据附录

每条 AC 均执行独立命令并给出独立原文输出。以下程序为验收方根据规格独立构造，调用现有公开 engine 源码入口。

### AC1

**复现脚本恢复命令**

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac1.mts <<'QA_SOURCE_EOF'
import { assert, engine, makeCase, node, edge, task, sha256, PlanSchema, freezeDeep, stateAt } from './common.mts';
const nodes = Array.from({ length: 8 }, (_, i) => node(`i${i}`, { difficulty: i % 5 + 1, minutes: 15 + i * 12, nodeType: ['concept', 'calculation', 'derivation', 'comprehensive'][i % 4] }));
const edges = [edge('i0', 'i1'), edge('i1', 'i2'), edge('i2', 'i3', 'soft'), edge('i3', 'i4'), edge('i5', 'i6', 'related')];
const input = makeCase(nodes, edges, [task('i3', 2), task('i0', 1), task('i1', 1), task('i2', 2), task('i3', 3, 'practice'), ...nodes.slice(4).map((n) => task(n.id, 3))], {
  params: { softMode: 'promote', diagramBudget: 4 },
  state: { nodeStates: { i1: stateAt(0.2), i5: stateAt(0.75) }, done: [], edits: { edges: {}, addedEdges: [], nodes: { i4: { minutes: 100 } }, forcedInclude: [], diagramOverride: { i0: 'force_on', i6: 'force_off' } } },
  selfcheckFailed: ['i2', 'i2', 'i7'], misunderstood: ['i3'],
});
freezeDeep(input);
const original = sha256(input);
const hashes = [];
let result;
for (let run = 1; run <= 20; run++) {
  result = engine.designPlan(input);
  PlanSchema.parse(result);
  const hash = sha256(result);
  hashes.push(hash);
  console.log(`run=${String(run).padStart(2, '0')} sha256=${hash}`);
}
assert.equal(new Set(hashes).size, 1);
assert.equal(sha256(input), original);
console.log(JSON.stringify({ uniqueHashes: new Set(hashes).size, inputUnchanged: true, schemaValidRuns: 20, judgments: result.design.judgments, diagramQueue: result.design.diagramQueue, audioQueue: result.design.audioQueue }));
console.log('AC1 PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs AC1
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac1.mts`。

**原始 stdout**

```text
run=01 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=02 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=03 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=04 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=05 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=06 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=07 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=08 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=09 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=10 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=11 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=12 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=13 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=14 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=15 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=16 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=17 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=18 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=19 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
run=20 sha256=1c719c96d66ba096f400d9b96536a4526a48b5e940234c57b073579d2e22e12b
{"uniqueHashes":1,"inputUnchanged":true,"schemaValidRuns":20,"judgments":[{"nodeId":"i0","factors":{"difficulty":0,"chainDepth":0,"timeCost":0,"unmastered":0.85,"relationLoad":0.8,"penalty":0},"confusion":0.29000000000000004,"diagram":"required","modes":["listen","read"]},{"nodeId":"i1","factors":{"difficulty":0.25,"chainDepth":0.25,"timeCost":0.16,"unmastered":0.8,"relationLoad":1,"penalty":0},"confusion":0.4590000000000001,"diagram":"optional","modes":["practice","read"]},{"nodeId":"i3","factors":{"difficulty":0.75,"chainDepth":0.75,"timeCost":0.48,"unmastered":0.85,"relationLoad":1,"penalty":0.25},"confusion":1,"diagram":"required","modes":["visual","practice","read"]},{"nodeId":"i2","factors":{"difficulty":0.5,"chainDepth":0.5,"timeCost":0.32,"unmastered":0.85,"relationLoad":1,"penalty":0.25},"confusion":0.868,"diagram":"required","modes":["practice","visual","read"]},{"nodeId":"i4","factors":{"difficulty":1,"chainDepth":1,"timeCost":1,"unmastered":0.85,"relationLoad":0.8,"penalty":0},"confusion":0.9400000000000001,"diagram":"required","modes":["visual","practice","read"]},{"nodeId":"i5","factors":{"difficulty":0,"chainDepth":0,"timeCost":0.8,"unmastered":0.25,"relationLoad":0.8,"penalty":0},"confusion":0.29,"diagram":"none","modes":["practice","read"]},{"nodeId":"i6","factors":{"difficulty":0.25,"chainDepth":0,"timeCost":0.96,"unmastered":0.85,"relationLoad":0.8,"penalty":0},"confusion":0.509,"diagram":"none","modes":["practice","read"]},{"nodeId":"i7","factors":{"difficulty":0.5,"chainDepth":0,"timeCost":1,"unmastered":0.85,"relationLoad":0,"penalty":0.25},"confusion":0.72,"diagram":"optional","modes":["visual","practice","read"]}],"diagramQueue":["i0","i3","i2","i4"],"audioQueue":["i0"]}
AC1 PASS
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac1.mts",
  "status": 0,
  "signal": null
}
```

**判定为 PASS。** 以上输出为 AC1 本轮单独进程的实际数据和断言结果。

### AC2

**复现脚本恢复命令**

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac2.mts <<'QA_SOURCE_EOF'
import { assert, almost, engine, makeCase, node, edge, task, stateAt, PlanSchema } from './common.mts';
const base = { difficulty: 1, hardDepth: 0, minutes: 15, mastery: 1, degree: 0, averageDegree: 2 };
const cases = [
  ['difficulty 1', {}, 'difficulty', 0], ['difficulty 5', { difficulty: 5 }, 'difficulty', 1],
  ['hardDepth 0', {}, 'chainDepth', 0], ['hardDepth 4', { hardDepth: 4 }, 'chainDepth', 1], ['hardDepth 9 clamp', { hardDepth: 9 }, 'chainDepth', 1],
  ['minutes 15', {}, 'timeCost', 0], ['minutes 90', { minutes: 90 }, 'timeCost', 1], ['minutes 5 clamp', { minutes: 5 }, 'timeCost', 0], ['minutes 150 clamp', { minutes: 150 }, 'timeCost', 1],
  ['mastery 1', {}, 'unmastered', 0], ['mastery 0', { mastery: 0 }, 'unmastered', 1], ['mastery .4', { mastery: .4 }, 'unmastered', .6],
  ['degree 0', {}, 'relationLoad', 0], ['degree 1 mean2', { degree: 1 }, 'relationLoad', .5], ['degree 2 mean2', { degree: 2 }, 'relationLoad', 1], ['degree 10 clamp', { degree: 10 }, 'relationLoad', 1], ['no edges', { averageDegree: 0 }, 'relationLoad', 0],
  ['no feedback', {}, 'penalty', 0], ['selfcheck failed', { selfcheckFailed: true }, 'penalty', .25], ['misunderstood', { misunderstood: true }, 'penalty', .25], ['both feedback', { selfcheckFailed: true, misunderstood: true }, 'penalty', .5],
];
for (const [label, changes, factor, expected] of cases) {
  const actual = engine.confusionFactors({ ...base, ...changes })[factor];
  almost(actual, expected, label);
  console.log(`${label}: ${factor}=${actual} expected=${expected} PASS`);
}
const nodes = Array.from({ length: 7 }, (_, i) => node(`b${i}`, { difficulty: 1, minutes: 15 }));
const edges = [edge('b0', 'b1'), edge('b1', 'b2'), edge('b2', 'b3', 'soft'), edge('b3', 'b4'), edge('b0', 'b5', 'related')];
const input = makeCase(nodes, edges, [task('b4', 1, 'core', { minutes: 18 }), task('b4', 2, 'practice', { minutes: 27 }), task('b6')], {
  params: { softMode: 'promote' }, state: { nodeStates: { b4: stateAt(.4) }, edits: { edges: {}, addedEdges: [], nodes: { b4: { minutes: 90 } }, forcedInclude: [], diagramOverride: {} } },
});
const result = engine.designPlan(input);
PlanSchema.parse(result);
const b4 = result.design.judgments.find((j) => j.nodeId === 'b4');
const b6 = result.design.judgments.find((j) => j.nodeId === 'b6');
almost(b4.factors.chainDepth, 1, 'promoted soft chain depth');
almost(b4.factors.timeCost, 1, 'full edited minutes despite split tasks');
almost(b4.factors.unmastered, .6, 'state mastery');
almost(b4.factors.relationLoad, .7, 'degree1/(10/7)');
almost(b6.factors.relationLoad, 0, 'isolated node');
assert.equal(result.design.judgments.length, 2);
console.log(JSON.stringify({ integration: { b4, b6, averageDegree: 10 / 7, wholeGraphNodes: 7, displayEdges: 5, splitTaskMinutes: [18, 27], editedFullMinutes: 90 }, assertions: cases.length + 6 }));
console.log('AC2 PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs AC2
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac2.mts`。

**原始 stdout**

```text
difficulty 1: difficulty=0 expected=0 PASS
difficulty 5: difficulty=1 expected=1 PASS
hardDepth 0: chainDepth=0 expected=0 PASS
hardDepth 4: chainDepth=1 expected=1 PASS
hardDepth 9 clamp: chainDepth=1 expected=1 PASS
minutes 15: timeCost=0 expected=0 PASS
minutes 90: timeCost=1 expected=1 PASS
minutes 5 clamp: timeCost=0 expected=0 PASS
minutes 150 clamp: timeCost=1 expected=1 PASS
mastery 1: unmastered=0 expected=0 PASS
mastery 0: unmastered=1 expected=1 PASS
mastery .4: unmastered=0.6 expected=0.6 PASS
degree 0: relationLoad=0 expected=0 PASS
degree 1 mean2: relationLoad=0.5 expected=0.5 PASS
degree 2 mean2: relationLoad=1 expected=1 PASS
degree 10 clamp: relationLoad=1 expected=1 PASS
no edges: relationLoad=0 expected=0 PASS
no feedback: penalty=0 expected=0 PASS
selfcheck failed: penalty=0.25 expected=0.25 PASS
misunderstood: penalty=0.25 expected=0.25 PASS
both feedback: penalty=0.5 expected=0.5 PASS
{"integration":{"b4":{"nodeId":"b4","factors":{"difficulty":0,"chainDepth":1,"timeCost":1,"unmastered":0.6,"relationLoad":0.7,"penalty":0},"confusion":0.575,"diagram":"optional","modes":["listen","read"]},"b6":{"nodeId":"b6","factors":{"difficulty":0,"chainDepth":0,"timeCost":0,"unmastered":0.85,"relationLoad":0,"penalty":0},"confusion":0.17,"diagram":"none","modes":["listen","read"]},"averageDegree":1.4285714285714286,"wholeGraphNodes":7,"displayEdges":5,"splitTaskMinutes":[18,27],"editedFullMinutes":90},"assertions":27}
AC2 PASS
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac2.mts",
  "status": 0,
  "signal": null
}
```

**判定为 PASS。** 以上输出为 AC2 本轮单独进程的实际数据和断言结果。

### AC3

**复现脚本恢复命令**

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac3.mts <<'QA_SOURCE_EOF'
import { assert, engine, makeCase, node, task, stateAt, PlanSchema } from './common.mts';
for (const type of ['calculation', 'derivation', 'comprehensive']) {
  const input = makeCase([node('type', { nodeType: type, difficulty: 5, minutes: 90 })], [], [task('type')], { state: { nodeStates: { type: stateAt(0) } }, selfcheckFailed: ['type'], misunderstood: ['type'] });
  const output = engine.designPlan(input);
  PlanSchema.parse(output);
  const judgment = output.design.judgments[0];
  assert.equal(judgment.confusion, 1);
  if (type === 'comprehensive') {
    assert.ok(judgment.modes.includes('visual'));
    assert.ok(judgment.modes.includes('practice'));
  } else assert.equal(judgment.modes[0], 'practice');
  console.log(JSON.stringify({ type, ...judgment }));
}
for (const difficulty of [1, 2, 4, 5]) {
  const modes = engine.recommendModes('concept', difficulty, 'none');
  assert.equal(modes[0], difficulty <= 2 ? 'listen' : 'visual');
  assert.ok(modes.includes('read'));
  console.log(JSON.stringify({ conceptDifficulty: difficulty, rawDiagram: 'none', modes }));
}
const input = makeCase([node('boundary', { difficulty: 5, minutes: 75 })], [], [task('boundary')], { state: { nodeStates: { boundary: stateAt(0) } } });
for (const [threshold, expected] of [[.62 - 1e-9, 'required'], [.62, 'required'], [.62 + 1e-9, 'optional']]) {
  const output = engine.designPlan({ ...input, params: { ...input.params, confusionThreshold: threshold } });
  const j = output.design.judgments[0];
  assert.equal(j.confusion, .62);
  assert.equal(j.diagram, expected);
  console.log(JSON.stringify({ threshold, score: j.confusion, rawRouting: engine.diagramNeed(j.confusion, threshold), finalDiagram: j.diagram, expected }));
}
for (const [score, threshold, expected] of [[.45 - 1e-9, .62, 'none'], [.45, .62, 'optional'], [.45 + 1e-9, .62, 'optional'], [.3, .3, 'required'], [0, 0, 'required'], [1, 1, 'required']]) {
  const actual = engine.diagramNeed(score, threshold);
  assert.equal(actual, expected);
  console.log(JSON.stringify({ score, threshold, rawRouting: actual, expected }));
}
console.log('AC3 PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs AC3
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac3.mts`。

**原始 stdout**

```text
{"type":"calculation","nodeId":"type","factors":{"difficulty":1,"chainDepth":0,"timeCost":1,"unmastered":1,"relationLoad":0,"penalty":0.5},"confusion":1,"diagram":"required","modes":["practice","visual","read"]}
{"type":"derivation","nodeId":"type","factors":{"difficulty":1,"chainDepth":0,"timeCost":1,"unmastered":1,"relationLoad":0,"penalty":0.5},"confusion":1,"diagram":"required","modes":["practice","visual","read"]}
{"type":"comprehensive","nodeId":"type","factors":{"difficulty":1,"chainDepth":0,"timeCost":1,"unmastered":1,"relationLoad":0,"penalty":0.5},"confusion":1,"diagram":"required","modes":["visual","practice","read"]}
{"conceptDifficulty":1,"rawDiagram":"none","modes":["listen","read"]}
{"conceptDifficulty":2,"rawDiagram":"none","modes":["listen","read"]}
{"conceptDifficulty":4,"rawDiagram":"none","modes":["visual","practice","read"]}
{"conceptDifficulty":5,"rawDiagram":"none","modes":["visual","practice","read"]}
{"threshold":0.619999999,"score":0.62,"rawRouting":"required","finalDiagram":"required","expected":"required"}
{"threshold":0.62,"score":0.62,"rawRouting":"required","finalDiagram":"required","expected":"required"}
{"threshold":0.620000001,"score":0.62,"rawRouting":"optional","finalDiagram":"optional","expected":"optional"}
{"score":0.449999999,"threshold":0.62,"rawRouting":"none","expected":"none"}
{"score":0.45,"threshold":0.62,"rawRouting":"optional","expected":"optional"}
{"score":0.45000000100000004,"threshold":0.62,"rawRouting":"optional","expected":"optional"}
{"score":0.3,"threshold":0.3,"rawRouting":"required","expected":"required"}
{"score":0,"threshold":0,"rawRouting":"required","expected":"required"}
{"score":1,"threshold":1,"rawRouting":"required","expected":"required"}
AC3 PASS
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac3.mts",
  "status": 0,
  "signal": null
}
```

**判定为 PASS。** 以上输出为 AC3 本轮单独进程的实际数据和断言结果。

### AC4

**复现脚本恢复命令**

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac4.mts <<'QA_SOURCE_EOF'
import { assert, almost, engine, makeCase, node, task, stateAt, PlanSchema } from './common.mts';
const ids = Array.from({ length: 40 }, (_, i) => `n${String(i + 1).padStart(2, '0')}`);
const score = (i) => i <= 30 ? .65 - .001 * (i - 1) : .60 - .01 * (i - 31);
const nodes = ids.map((id) => node(id, { difficulty: 5, minutes: 90 }));
const nodeStates = Object.fromEntries(ids.map((id, i) => [id, stateAt((.65 - score(i + 1)) / .2)]));
const forcedIds = ['n38', 'n39', 'n40'];
const offIds = ['n01', 'n02', 'n35'];
const overrides = Object.fromEntries([...forcedIds.map((id) => [id, 'force_on']), ...offIds.map((id) => [id, 'force_off'])]);
const tasks = Array.from({ length: 40 }, (_, i) => task(ids[(12 + 17 * i) % 40], 3 - i % 3));
tasks.splice(2, 0, task('n03', 4, 'practice', { minutes: 54 }), task('n13', 4, 'practice', { minutes: 54 }));
const input = makeCase(nodes, [], tasks, { state: { nodeStates, edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: overrides } } });
const output = engine.designPlan(input);
PlanSchema.parse(output);
const expectedAllocated = [...ids.slice(2, 23), ...forcedIds];
const expectedDowngraded = ids.slice(23, 30);
assert.equal(output.design.diagramQueue.length, 24);
assert.equal(new Set(output.design.diagramQueue).size, 24);
assert.deepEqual([...output.design.diagramQueue].sort(), [...expectedAllocated].sort());
const expectedOrder = [...new Set(tasks.map((t, index) => ({ ...t, index })).sort((a, b) => a.day - b.day || a.index - b.index).map((t) => t.nodeId))];
assert.deepEqual(output.design.judgments.map((j) => j.nodeId), expectedOrder);
assert.deepEqual(output.design.diagramQueue, expectedOrder.filter((id) => expectedAllocated.includes(id)));
const downgraded = output.design.judgments.filter((j) => !forcedIds.includes(j.nodeId) && !offIds.includes(j.nodeId) && score(ids.indexOf(j.nodeId) + 1) >= .62 && j.diagram === 'optional').map((j) => j.nodeId).sort();
assert.deepEqual(downgraded, expectedDowngraded);
for (const j of output.design.judgments) {
  almost(j.confusion, score(ids.indexOf(j.nodeId) + 1), j.nodeId);
  if (offIds.includes(j.nodeId)) {
    assert.equal(j.diagram, 'none');
    assert.ok(!output.design.diagramQueue.includes(j.nodeId));
  }
}
assert.equal(output.design.judgments.length, 40);
const scores = Object.fromEntries([...output.design.judgments].sort((a, b) => a.nodeId.localeCompare(b.nodeId)).map((j) => [j.nodeId, Number(j.confusion.toFixed(6))]));
console.log(JSON.stringify({ scenario: '40 nodes / 24 diagrams', scores, forceOn: forcedIds, forceOff: offIds, tasks: tasks.map((t) => `${t.day}:${t.nodeId}:${t.kind}`), expectedAllocated, actualAllocated: [...output.design.diagramQueue].sort(), diagramQueueInLearningOrder: output.design.diagramQueue, downgradedRequired: downgraded, judgments: output.design.judgments.length, tasksCount: output.tasks.length }));
const overflowIds = Array.from({ length: 30 }, (_, i) => `f${String(i + 1).padStart(2, '0')}`);
const overflow = makeCase([...overflowIds].reverse().map((id) => node(id, { difficulty: 5, minutes: 90 })), [], [...overflowIds].reverse().map((id) => task(id)), {
  state: { nodeStates: Object.fromEntries(overflowIds.map((id, i) => [id, stateAt(i < 28 ? .5 : 0)])), edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: Object.fromEntries(overflowIds.slice(0, 28).map((id) => [id, 'force_on'])) } },
});
const excess = engine.designPlan(overflow);
assert.deepEqual(excess.design.diagramQueue, overflowIds.slice(0, 24).reverse());
for (const id of overflowIds.slice(24, 28)) assert.equal(excess.design.judgments.find((j) => j.nodeId === id).diagram, 'optional');
assert.equal(excess.warnings.length, 1);
assert.ok(excess.warnings[0].includes('force_on'));
console.log(JSON.stringify({ scenario: '28 equal-score force_on / hard budget24, nonforced have higher scores', forcedScore: .55, nonForcedScore: .65, forceOnCount: 28, allocatedInLearningOrder: excess.design.diagramQueue, downgradedForceOn: overflowIds.slice(24, 28), unallocatedHigherScoreRequired: overflowIds.slice(28), warnings: excess.warnings }));
const variedForcedInput = { ...overflow, state: { ...overflow.state, nodeStates: { ...overflow.state.nodeStates, f27: stateAt(.1), f28: stateAt(.2) } } };
const variedForced = engine.designPlan(variedForcedInput);
const variedExpected = [...overflowIds.slice(0, 22), 'f27', 'f28'];
assert.deepEqual([...variedForced.design.diagramQueue].sort(), [...variedExpected].sort());
assert.deepEqual(variedForced.design.diagramQueue, ['f28', 'f27', ...overflowIds.slice(0, 22).reverse()]);
console.log(JSON.stringify({ scenario: '28 force_on / unequal scores then ID ties', boostedForceOn: { f27: variedForced.design.judgments.find((j) => j.nodeId === 'f27').confusion, f28: variedForced.design.judgments.find((j) => j.nodeId === 'f28').confusion }, allocatedInLearningOrder: variedForced.design.diagramQueue, downgradedForceOn: ['f23', 'f24', 'f25', 'f26'] }));
const optionalCase = makeCase([node('required', { difficulty: 5, minutes: 90 }), node('optional', { difficulty: 5, minutes: 90 })], [], [task('optional'), task('required')], { params: { diagramBudget: 2 }, state: { nodeStates: { required: stateAt(0), optional: stateAt(.5) } } });
const optionalOutput = engine.designPlan(optionalCase);
assert.deepEqual(optionalOutput.design.diagramQueue, ['optional', 'required']);
assert.equal(optionalOutput.design.judgments[0].diagram, 'optional');
const allOptional = engine.designPlan({ ...optionalCase, state: { ...optionalCase.state, nodeStates: { required: stateAt(.5), optional: stateAt(.5) } } });
assert.deepEqual(allOptional.design.diagramQueue, []);
const zeroBudget = engine.designPlan({ ...input, params: { ...input.params, diagramBudget: 0 } });
assert.deepEqual(zeroBudget.design.diagramQueue, []);
assert.equal(zeroBudget.design.summary.diagramRequired, 0);
console.log(JSON.stringify({ optionalRemainder: optionalOutput.design.diagramQueue, allocatedOptionalStatus: optionalOutput.design.judgments[0].diagram, allBelowThresholdQueue: allOptional.design.diagramQueue, zeroBudgetQueue: zeroBudget.design.diagramQueue }));
const audioInput = makeCase([node('listenA', { difficulty: 2 }), node('listenB', { difficulty: 1 }), node('listenC', { difficulty: 3 })], [], [task('listenA', 2), task('listenC', 1), task('listenB', 1), task('listenC', 3, 'practice'), task('listenB', 2, 'practice')]);
const audioOutput = engine.designPlan(audioInput);
assert.deepEqual(audioOutput.design.audioQueue, ['listenC', 'listenB', 'listenA']);
assert.equal(new Set(audioOutput.design.audioQueue).size, 3);
console.log(JSON.stringify({ audioTasks: audioInput.plan.tasks.map((t) => `${t.day}:${t.nodeId}:${t.kind}`), audioQueueInLearningOrder: audioOutput.design.audioQueue, audioJudgments: audioOutput.design.judgments.length }));
console.log('AC4 PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs AC4
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac4.mts`。

**原始 stdout**

```text
{"scenario":"40 nodes / 24 diagrams","scores":{"n01":0.65,"n02":0.649,"n03":0.648,"n04":0.647,"n05":0.646,"n06":0.645,"n07":0.644,"n08":0.643,"n09":0.642,"n10":0.641,"n11":0.64,"n12":0.639,"n13":0.638,"n14":0.637,"n15":0.636,"n16":0.635,"n17":0.634,"n18":0.633,"n19":0.632,"n20":0.631,"n21":0.63,"n22":0.629,"n23":0.628,"n24":0.627,"n25":0.626,"n26":0.625,"n27":0.624,"n28":0.623,"n29":0.622,"n30":0.621,"n31":0.6,"n32":0.59,"n33":0.58,"n34":0.57,"n35":0.56,"n36":0.55,"n37":0.54,"n38":0.53,"n39":0.52,"n40":0.51},"forceOn":["n38","n39","n40"],"forceOff":["n01","n02","n35"],"tasks":["3:n13:core","2:n30:core","4:n03:practice","4:n13:practice","1:n07:core","3:n24:core","2:n01:core","1:n18:core","3:n35:core","2:n12:core","1:n29:core","3:n06:core","2:n23:core","1:n40:core","3:n17:core","2:n34:core","1:n11:core","3:n28:core","2:n05:core","1:n22:core","3:n39:core","2:n16:core","1:n33:core","3:n10:core","2:n27:core","1:n04:core","3:n21:core","2:n38:core","1:n15:core","3:n32:core","2:n09:core","1:n26:core","3:n03:core","2:n20:core","1:n37:core","3:n14:core","2:n31:core","1:n08:core","3:n25:core","2:n02:core","1:n19:core","3:n36:core"],"expectedAllocated":["n03","n04","n05","n06","n07","n08","n09","n10","n11","n12","n13","n14","n15","n16","n17","n18","n19","n20","n21","n22","n23","n38","n39","n40"],"actualAllocated":["n03","n04","n05","n06","n07","n08","n09","n10","n11","n12","n13","n14","n15","n16","n17","n18","n19","n20","n21","n22","n23","n38","n39","n40"],"diagramQueueInLearningOrder":["n07","n18","n40","n11","n22","n04","n15","n08","n19","n12","n23","n05","n16","n38","n09","n20","n13","n06","n17","n39","n10","n21","n03","n14"],"downgradedRequired":["n24","n25","n26","n27","n28","n29","n30"],"judgments":40,"tasksCount":42}
{"scenario":"28 equal-score force_on / hard budget24, nonforced have higher scores","forcedScore":0.55,"nonForcedScore":0.65,"forceOnCount":28,"allocatedInLearningOrder":["f24","f23","f22","f21","f20","f19","f18","f17","f16","f15","f14","f13","f12","f11","f10","f09","f08","f07","f06","f05","f04","f03","f02","f01"],"downgradedForceOn":["f25","f26","f27","f28"],"unallocatedHigherScoreRequired":["f29","f30"],"warnings":["force_on 数量超过图表预算，未获配节点已降为 optional"]}
{"scenario":"28 force_on / unequal scores then ID ties","boostedForceOn":{"f27":0.63,"f28":0.61},"allocatedInLearningOrder":["f28","f27","f22","f21","f20","f19","f18","f17","f16","f15","f14","f13","f12","f11","f10","f09","f08","f07","f06","f05","f04","f03","f02","f01"],"downgradedForceOn":["f23","f24","f25","f26"]}
{"optionalRemainder":["optional","required"],"allocatedOptionalStatus":"optional","allBelowThresholdQueue":[],"zeroBudgetQueue":[]}
{"audioTasks":["2:listenA:core","1:listenC:core","1:listenB:core","3:listenC:practice","2:listenB:practice"],"audioQueueInLearningOrder":["listenC","listenB","listenA"],"audioJudgments":3}
AC4 PASS
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac4.mts",
  "status": 0,
  "signal": null
}
```

**判定为 PASS。** 以上输出为 AC4 本轮单独进程的实际数据和断言结果。

### AC5

**复现脚本恢复命令**

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac5.mts <<'QA_SOURCE_EOF'
import { assert, almost, engine, makeCase, node, task, stateAt } from './common.mts';
const fixed = makeCase([node('feedback', { difficulty: 3, minutes: 30 })], [], [task('feedback')], { state: { nodeStates: { feedback: stateAt(.5) } } });
const feedbackCases = [
  ['none', [], [], 0, .28],
  ['selfcheck only', ['feedback'], [], .25, .53],
  ['manual only', [], ['feedback'], .25, .53],
  ['both', ['feedback'], ['feedback'], .5, .78],
  ['duplicates still once per kind', ['feedback', 'feedback', 'feedback'], ['feedback', 'feedback'], .5, .78],
];
let firstFive;
for (const [label, selfcheckFailed, misunderstood, expectedPenalty, expectedScore] of feedbackCases) {
  const j = engine.designPlan({ ...fixed, selfcheckFailed, misunderstood }).design.judgments[0];
  const { penalty, ...five } = j.factors;
  if (firstFive) assert.deepEqual(five, firstFive);
  firstFive = five;
  almost(penalty, expectedPenalty, label);
  almost(j.confusion, expectedScore, label);
  console.log(JSON.stringify({ label, factors: j.factors, confusion: j.confusion, expectedPenalty, expectedScore }));
}
const cappedInput = makeCase([node('cap', { difficulty: 5, minutes: 90 })], [], [task('cap')], { state: { nodeStates: { cap: stateAt(0) } }, selfcheckFailed: ['cap'], misunderstood: ['cap'] });
const capped = engine.designPlan(cappedInput).design.judgments[0];
assert.equal(capped.factors.penalty, .5);
assert.equal(capped.confusion, 1);
const upper = engine.confusionScore({ difficulty: 1, chainDepth: 1, timeCost: 1, unmastered: 1, relationLoad: 1, penalty: .5 });
const lower = engine.confusionScore({ difficulty: 0, chainDepth: 0, timeCost: 0, unmastered: 0, relationLoad: 0, penalty: 0 });
assert.equal(upper, 1);
assert.equal(lower, 0);
console.log(JSON.stringify({ clamp: { cappedJudgment: capped, uncappedExpected: 1.15, allHighWithPenalty: upper, allZero: lower } }));
console.log('AC5 PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs AC5
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac5.mts`。

**原始 stdout**

```text
{"label":"none","factors":{"difficulty":0.5,"chainDepth":0,"timeCost":0.2,"unmastered":0.5,"relationLoad":0,"penalty":0},"confusion":0.28,"expectedPenalty":0,"expectedScore":0.28}
{"label":"selfcheck only","factors":{"difficulty":0.5,"chainDepth":0,"timeCost":0.2,"unmastered":0.5,"relationLoad":0,"penalty":0.25},"confusion":0.53,"expectedPenalty":0.25,"expectedScore":0.53}
{"label":"manual only","factors":{"difficulty":0.5,"chainDepth":0,"timeCost":0.2,"unmastered":0.5,"relationLoad":0,"penalty":0.25},"confusion":0.53,"expectedPenalty":0.25,"expectedScore":0.53}
{"label":"both","factors":{"difficulty":0.5,"chainDepth":0,"timeCost":0.2,"unmastered":0.5,"relationLoad":0,"penalty":0.5},"confusion":0.78,"expectedPenalty":0.5,"expectedScore":0.78}
{"label":"duplicates still once per kind","factors":{"difficulty":0.5,"chainDepth":0,"timeCost":0.2,"unmastered":0.5,"relationLoad":0,"penalty":0.5},"confusion":0.78,"expectedPenalty":0.5,"expectedScore":0.78}
{"clamp":{"cappedJudgment":{"nodeId":"cap","factors":{"difficulty":1,"chainDepth":0,"timeCost":1,"unmastered":1,"relationLoad":0,"penalty":0.5},"confusion":1,"diagram":"required","modes":["visual","practice","read"]},"uncappedExpected":1.15,"allHighWithPenalty":1,"allZero":0}}
AC5 PASS
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac5.mts",
  "status": 0,
  "signal": null
}
```

**判定为 PASS。** 以上输出为 AC5 本轮单独进程的实际数据和断言结果。

### AC6

**复现脚本恢复命令**

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac6.mts <<'QA_SOURCE_EOF'
import { assert, engine, makeCase, node, edge, task, stateAt, sha256, PlanSchema } from './common.mts';
const seed = 0x6e10c0de;
let randomState = seed >>> 0;
function random() {
  randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
  return randomState / 4294967296;
}
const threshold = .62;
const rank = { none: 0, optional: 1, required: 2 };
let scoreViolations = 0, routeViolations = 0, determinismViolations = 0, designRouteViolations = 0;
const counts = { none: 0, optional: 0, required: 0 };
const records = [];
const contextNodes = Array.from({ length: 5 }, (_, i) => node(`context${i}`, { difficulty: 1, minutes: 15 }));
const contextEdges = contextNodes.slice(0, -1).map((n, i) => edge(n.id, contextNodes[i + 1].id));
contextEdges.push(edge('context4', 'subject'));
for (let i = 0; i < 200; i++) {
  const low = {
    difficulty: 1 + Math.floor(random() * 5), hardDepth: Math.floor(random() * 7),
    minutes: 5 + random() * 100, mastery: random(), degree: Math.floor(random() * 8), averageDegree: 3,
    selfcheckFailed: random() < .2, misunderstood: random() < .2,
  };
  const high = {
    difficulty: Math.min(5, low.difficulty + Math.floor(random() * 3)), hardDepth: low.hardDepth + Math.floor(random() * 4),
    minutes: low.minutes + random() * 90, mastery: low.mastery * random(), degree: low.degree + Math.floor(random() * 4), averageDegree: 3,
    selfcheckFailed: low.selfcheckFailed || random() < .5, misunderstood: low.misunderstood || random() < .5,
  };
  const calculate = (input) => {
    const factors = engine.confusionFactors(input);
    const score = engine.confusionScore(factors);
    return { factors, score, raw: engine.diagramNeed(score, threshold) };
  };
  const a = calculate(low), b = calculate(high);
  scoreViolations += Number(b.score + 1e-14 < a.score);
  routeViolations += Number(rank[b.raw] < rank[a.raw]);
  determinismViolations += Number(sha256(a) !== sha256(calculate(low)) || sha256(b) !== sha256(calculate(high)));
  counts[a.raw]++;
  const designInput = (f) => makeCase([...contextNodes, node('subject', { difficulty: f.difficulty, minutes: f.minutes })], contextEdges, [task('subject')], {
    params: { confusionThreshold: threshold, diagramBudget: 24 },
    state: { nodeStates: { subject: stateAt(f.mastery) } },
    selfcheckFailed: f.selfcheckFailed ? ['subject'] : [], misunderstood: f.misunderstood ? ['subject'] : [],
  });
  const inputA = designInput(low), inputB = designInput(high);
  const planA = engine.designPlan(inputA), planB = engine.designPlan(inputB);
  PlanSchema.parse(planA);
  PlanSchema.parse(planB);
  const judgmentA = planA.design.judgments[0], judgmentB = planB.design.judgments[0];
  const rawA = engine.diagramNeed(judgmentA.confusion, threshold), rawB = engine.diagramNeed(judgmentB.confusion, threshold);
  designRouteViolations += Number(rank[rawB] < rank[rawA]);
  const repeatA = sha256(planA) === sha256(engine.designPlan(inputA));
  const repeatB = sha256(planB) === sha256(engine.designPlan(inputB));
  determinismViolations += Number(!repeatA || !repeatB);
  records.push({ low, high, a, b, planA: sha256(planA), planB: sha256(planB), rawA, rawB });
  console.log(`pair=${String(i + 1).padStart(3, '0')} direct=${a.score.toFixed(8)}/${b.score.toFixed(8)} raw=${a.raw}/${b.raw} design=${rawA}/${rawB} I8=${repeatA && repeatB ? 'same/same' : 'DIFFERENT'}`);
}
console.log(JSON.stringify({ seed, seedHex: '0x6e10c0de', generator: 'LCG a=1664525 c=1013904223 mod2^32', pairs: 200, threshold, averageDegree: 3, context: 'fixed 6-node depth5 chain; one main-line subject; diagramBudget24; raw routing compared before allocation', rawLowCounts: counts, scoreViolations, routeViolations, designRouteViolations, determinismViolations, recordsSha256: sha256(records), firstPair: records[0] }));
assert.equal(scoreViolations + routeViolations + determinismViolations + designRouteViolations, 0);
assert.ok(Object.values(counts).every((n) => n > 0));
console.log('AC6 PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs AC6
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac6.mts`。

**原始 stdout**

```text
pair=001 direct=0.44481630/1.00000000 raw=none/required design=optional/required I8=same/same
pair=002 direct=0.65002330/1.00000000 raw=required/required design=optional/required I8=same/same
pair=003 direct=0.74036892/1.00000000 raw=required/required design=required/required I8=same/same
pair=004 direct=0.81580930/1.00000000 raw=required/required design=required/required I8=same/same
pair=005 direct=0.55716016/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=006 direct=0.64856878/1.00000000 raw=required/required design=required/required I8=same/same
pair=007 direct=0.44159850/0.98135142 raw=none/required design=optional/required I8=same/same
pair=008 direct=0.52975944/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=009 direct=0.94109500/1.00000000 raw=required/required design=required/required I8=same/same
pair=010 direct=0.55079946/0.99484742 raw=optional/required design=optional/required I8=same/same
pair=011 direct=0.63503645/1.00000000 raw=required/required design=optional/required I8=same/same
pair=012 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=013 direct=0.37482135/1.00000000 raw=none/required design=optional/required I8=same/same
pair=014 direct=0.58179654/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=015 direct=0.73237471/1.00000000 raw=required/required design=required/required I8=same/same
pair=016 direct=0.75087168/0.92519902 raw=required/required design=required/required I8=same/same
pair=017 direct=0.51166615/1.00000000 raw=optional/required design=required/required I8=same/same
pair=018 direct=0.37634818/0.97223624 raw=none/required design=optional/required I8=same/same
pair=019 direct=0.41326675/0.72108594 raw=none/required design=none/required I8=same/same
pair=020 direct=0.53387255/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=021 direct=0.68840558/1.00000000 raw=required/required design=required/required I8=same/same
pair=022 direct=0.85861062/0.87646420 raw=required/required design=required/required I8=same/same
pair=023 direct=0.42208747/0.91792611 raw=none/required design=optional/required I8=same/same
pair=024 direct=0.39595966/1.00000000 raw=none/required design=optional/required I8=same/same
pair=025 direct=0.84917843/1.00000000 raw=required/required design=required/required I8=same/same
pair=026 direct=0.69947106/1.00000000 raw=required/required design=required/required I8=same/same
pair=027 direct=0.44532982/1.00000000 raw=none/required design=optional/required I8=same/same
pair=028 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=029 direct=0.31224723/0.71681114 raw=none/required design=optional/required I8=same/same
pair=030 direct=0.84362141/1.00000000 raw=required/required design=required/required I8=same/same
pair=031 direct=0.66841115/1.00000000 raw=required/required design=required/required I8=same/same
pair=032 direct=0.36150053/1.00000000 raw=none/required design=optional/required I8=same/same
pair=033 direct=0.49511410/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=034 direct=0.57973395/0.77224213 raw=optional/required design=required/required I8=same/same
pair=035 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=036 direct=0.52289222/1.00000000 raw=optional/required design=required/required I8=same/same
pair=037 direct=0.42110211/1.00000000 raw=none/required design=optional/required I8=same/same
pair=038 direct=0.72623747/1.00000000 raw=required/required design=required/required I8=same/same
pair=039 direct=0.95381609/1.00000000 raw=required/required design=required/required I8=same/same
pair=040 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=041 direct=0.97378487/1.00000000 raw=required/required design=required/required I8=same/same
pair=042 direct=0.59244922/1.00000000 raw=optional/required design=required/required I8=same/same
pair=043 direct=0.61245238/1.00000000 raw=optional/required design=required/required I8=same/same
pair=044 direct=0.77264031/1.00000000 raw=required/required design=required/required I8=same/same
pair=045 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=046 direct=0.51094610/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=047 direct=0.81444989/1.00000000 raw=required/required design=required/required I8=same/same
pair=048 direct=0.53505566/0.89404148 raw=optional/required design=required/required I8=same/same
pair=049 direct=0.62591539/1.00000000 raw=required/required design=required/required I8=same/same
pair=050 direct=0.72110023/0.85871086 raw=required/required design=required/required I8=same/same
pair=051 direct=0.33720109/0.68712727 raw=none/required design=optional/required I8=same/same
pair=052 direct=0.55206475/1.00000000 raw=optional/required design=required/required I8=same/same
pair=053 direct=0.55153430/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=054 direct=0.93474747/1.00000000 raw=required/required design=required/required I8=same/same
pair=055 direct=0.76766861/1.00000000 raw=required/required design=required/required I8=same/same
pair=056 direct=0.93787242/1.00000000 raw=required/required design=required/required I8=same/same
pair=057 direct=0.62849683/0.78949396 raw=required/required design=optional/required I8=same/same
pair=058 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=059 direct=0.63853288/1.00000000 raw=required/required design=required/required I8=same/same
pair=060 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=061 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=062 direct=0.64819898/1.00000000 raw=required/required design=required/required I8=same/same
pair=063 direct=0.55347661/0.89857951 raw=optional/required design=required/required I8=same/same
pair=064 direct=0.57537359/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=065 direct=0.54955050/0.78109789 raw=optional/required design=required/required I8=same/same
pair=066 direct=0.68902834/1.00000000 raw=required/required design=required/required I8=same/same
pair=067 direct=0.44638819/1.00000000 raw=none/required design=optional/required I8=same/same
pair=068 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=069 direct=0.89450380/1.00000000 raw=required/required design=required/required I8=same/same
pair=070 direct=0.64432793/1.00000000 raw=required/required design=required/required I8=same/same
pair=071 direct=0.67881484/1.00000000 raw=required/required design=required/required I8=same/same
pair=072 direct=0.34688028/1.00000000 raw=none/required design=none/required I8=same/same
pair=073 direct=0.42516462/1.00000000 raw=none/required design=optional/required I8=same/same
pair=074 direct=0.92765771/1.00000000 raw=required/required design=required/required I8=same/same
pair=075 direct=0.44496943/0.65796654 raw=none/required design=optional/required I8=same/same
pair=076 direct=0.61958702/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=077 direct=0.75504305/0.89484178 raw=required/required design=required/required I8=same/same
pair=078 direct=0.53725264/0.92018161 raw=optional/required design=required/required I8=same/same
pair=079 direct=0.93752610/1.00000000 raw=required/required design=required/required I8=same/same
pair=080 direct=0.59227444/0.73052976 raw=optional/required design=required/required I8=same/same
pair=081 direct=0.62303406/1.00000000 raw=required/required design=required/required I8=same/same
pair=082 direct=0.78972326/1.00000000 raw=required/required design=required/required I8=same/same
pair=083 direct=0.40072148/1.00000000 raw=none/required design=optional/required I8=same/same
pair=084 direct=0.45651173/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=085 direct=0.72657673/1.00000000 raw=required/required design=required/required I8=same/same
pair=086 direct=0.61870406/0.82318402 raw=optional/required design=optional/required I8=same/same
pair=087 direct=0.34085270/0.87159609 raw=none/required design=none/required I8=same/same
pair=088 direct=0.74183351/0.93204260 raw=required/required design=required/required I8=same/same
pair=089 direct=0.33427635/0.82092281 raw=none/required design=optional/required I8=same/same
pair=090 direct=0.56854550/0.77029914 raw=optional/required design=optional/required I8=same/same
pair=091 direct=0.43676950/1.00000000 raw=none/required design=optional/required I8=same/same
pair=092 direct=0.64260280/1.00000000 raw=required/required design=required/required I8=same/same
pair=093 direct=0.53486818/0.76660142 raw=optional/required design=required/required I8=same/same
pair=094 direct=0.42715986/0.99230425 raw=none/required design=optional/required I8=same/same
pair=095 direct=0.66529895/0.85524263 raw=required/required design=required/required I8=same/same
pair=096 direct=0.47073638/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=097 direct=0.31533881/0.94527071 raw=none/required design=optional/required I8=same/same
pair=098 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=099 direct=0.74426513/1.00000000 raw=required/required design=required/required I8=same/same
pair=100 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=101 direct=0.78138053/1.00000000 raw=required/required design=required/required I8=same/same
pair=102 direct=0.49646047/0.81850599 raw=optional/required design=required/required I8=same/same
pair=103 direct=0.92691309/1.00000000 raw=required/required design=required/required I8=same/same
pair=104 direct=0.78451337/0.89669322 raw=required/required design=required/required I8=same/same
pair=105 direct=0.69056298/0.83790216 raw=required/required design=required/required I8=same/same
pair=106 direct=0.82142265/0.91630492 raw=required/required design=required/required I8=same/same
pair=107 direct=0.63476205/1.00000000 raw=required/required design=required/required I8=same/same
pair=108 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=109 direct=0.60480840/0.82069034 raw=optional/required design=required/required I8=same/same
pair=110 direct=0.58594192/0.78514330 raw=optional/required design=required/required I8=same/same
pair=111 direct=0.58941275/0.78417653 raw=optional/required design=required/required I8=same/same
pair=112 direct=0.60815332/1.00000000 raw=optional/required design=required/required I8=same/same
pair=113 direct=0.84277935/1.00000000 raw=required/required design=required/required I8=same/same
pair=114 direct=0.88723083/1.00000000 raw=required/required design=required/required I8=same/same
pair=115 direct=0.59528246/1.00000000 raw=optional/required design=required/required I8=same/same
pair=116 direct=0.73193107/1.00000000 raw=required/required design=required/required I8=same/same
pair=117 direct=0.96753722/1.00000000 raw=required/required design=required/required I8=same/same
pair=118 direct=0.96097658/1.00000000 raw=required/required design=required/required I8=same/same
pair=119 direct=0.55489314/1.00000000 raw=optional/required design=required/required I8=same/same
pair=120 direct=0.54508693/0.88870938 raw=optional/required design=optional/required I8=same/same
pair=121 direct=0.46896236/0.48001684 raw=optional/optional design=optional/optional I8=same/same
pair=122 direct=0.41451989/0.66097430 raw=none/required design=optional/required I8=same/same
pair=123 direct=0.69486731/0.86699890 raw=required/required design=required/required I8=same/same
pair=124 direct=0.63895836/1.00000000 raw=required/required design=required/required I8=same/same
pair=125 direct=0.89339642/0.96668682 raw=required/required design=required/required I8=same/same
pair=126 direct=0.45651370/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=127 direct=0.96908766/1.00000000 raw=required/required design=required/required I8=same/same
pair=128 direct=0.39288760/0.91507138 raw=none/required design=optional/required I8=same/same
pair=129 direct=0.54136743/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=130 direct=0.39911777/0.79334574 raw=none/required design=none/required I8=same/same
pair=131 direct=0.81325452/0.99594417 raw=required/required design=required/required I8=same/same
pair=132 direct=0.86398435/1.00000000 raw=required/required design=required/required I8=same/same
pair=133 direct=0.63538342/1.00000000 raw=required/required design=required/required I8=same/same
pair=134 direct=0.53264496/1.00000000 raw=optional/required design=required/required I8=same/same
pair=135 direct=0.76764840/1.00000000 raw=required/required design=required/required I8=same/same
pair=136 direct=0.59890844/1.00000000 raw=optional/required design=required/required I8=same/same
pair=137 direct=0.33634686/0.56060207 raw=none/optional design=optional/required I8=same/same
pair=138 direct=0.65909207/1.00000000 raw=required/required design=required/required I8=same/same
pair=139 direct=0.57520046/0.96242826 raw=optional/required design=required/required I8=same/same
pair=140 direct=0.86007424/1.00000000 raw=required/required design=required/required I8=same/same
pair=141 direct=0.78607058/0.90910661 raw=required/required design=required/required I8=same/same
pair=142 direct=0.96314998/1.00000000 raw=required/required design=required/required I8=same/same
pair=143 direct=0.56142056/0.95166153 raw=optional/required design=optional/required I8=same/same
pair=144 direct=0.72563255/1.00000000 raw=required/required design=required/required I8=same/same
pair=145 direct=0.82190111/1.00000000 raw=required/required design=required/required I8=same/same
pair=146 direct=0.70149756/1.00000000 raw=required/required design=required/required I8=same/same
pair=147 direct=0.50833897/0.85047040 raw=optional/required design=required/required I8=same/same
pair=148 direct=0.50525144/1.00000000 raw=optional/required design=none/required I8=same/same
pair=149 direct=0.73549299/1.00000000 raw=required/required design=required/required I8=same/same
pair=150 direct=0.41458928/0.64237584 raw=none/required design=none/optional I8=same/same
pair=151 direct=0.66576167/1.00000000 raw=required/required design=required/required I8=same/same
pair=152 direct=0.59699394/1.00000000 raw=optional/required design=required/required I8=same/same
pair=153 direct=0.50019539/0.61997369 raw=optional/optional design=none/optional I8=same/same
pair=154 direct=0.73360557/1.00000000 raw=required/required design=required/required I8=same/same
pair=155 direct=0.87450335/1.00000000 raw=required/required design=required/required I8=same/same
pair=156 direct=0.58837766/1.00000000 raw=optional/required design=required/required I8=same/same
pair=157 direct=0.47981276/0.90319633 raw=optional/required design=none/required I8=same/same
pair=158 direct=0.70287818/1.00000000 raw=required/required design=required/required I8=same/same
pair=159 direct=0.71767483/0.87151808 raw=required/required design=required/required I8=same/same
pair=160 direct=0.81918998/1.00000000 raw=required/required design=required/required I8=same/same
pair=161 direct=0.50677613/0.83845736 raw=optional/required design=optional/required I8=same/same
pair=162 direct=0.67082710/1.00000000 raw=required/required design=required/required I8=same/same
pair=163 direct=0.56989018/0.72651471 raw=optional/required design=optional/required I8=same/same
pair=164 direct=0.82569112/1.00000000 raw=required/required design=required/required I8=same/same
pair=165 direct=0.78543640/0.82961368 raw=required/required design=required/required I8=same/same
pair=166 direct=0.54478105/1.00000000 raw=optional/required design=required/required I8=same/same
pair=167 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=168 direct=0.41592260/0.67057034 raw=none/required design=optional/required I8=same/same
pair=169 direct=0.68477823/1.00000000 raw=required/required design=required/required I8=same/same
pair=170 direct=0.33900610/0.65697729 raw=none/required design=optional/required I8=same/same
pair=171 direct=0.53316554/0.94781081 raw=optional/required design=optional/required I8=same/same
pair=172 direct=0.71560280/1.00000000 raw=required/required design=required/required I8=same/same
pair=173 direct=0.91444297/0.98531307 raw=required/required design=required/required I8=same/same
pair=174 direct=0.92492373/1.00000000 raw=required/required design=required/required I8=same/same
pair=175 direct=0.72279932/1.00000000 raw=required/required design=required/required I8=same/same
pair=176 direct=0.47193428/0.87072328 raw=optional/required design=optional/required I8=same/same
pair=177 direct=0.70386283/1.00000000 raw=required/required design=required/required I8=same/same
pair=178 direct=0.97318970/1.00000000 raw=required/required design=required/required I8=same/same
pair=179 direct=0.63134048/1.00000000 raw=required/required design=required/required I8=same/same
pair=180 direct=0.60664432/1.00000000 raw=optional/required design=required/required I8=same/same
pair=181 direct=0.74184342/1.00000000 raw=required/required design=required/required I8=same/same
pair=182 direct=0.75764232/1.00000000 raw=required/required design=required/required I8=same/same
pair=183 direct=0.82459633/1.00000000 raw=required/required design=required/required I8=same/same
pair=184 direct=0.61251813/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=185 direct=0.59447745/0.97434183 raw=optional/required design=optional/required I8=same/same
pair=186 direct=0.33114986/1.00000000 raw=none/required design=optional/required I8=same/same
pair=187 direct=0.73862598/0.89381272 raw=required/required design=required/required I8=same/same
pair=188 direct=0.72596276/1.00000000 raw=required/required design=required/required I8=same/same
pair=189 direct=0.66147496/1.00000000 raw=required/required design=required/required I8=same/same
pair=190 direct=0.52158839/1.00000000 raw=optional/required design=required/required I8=same/same
pair=191 direct=0.56518077/1.00000000 raw=optional/required design=required/required I8=same/same
pair=192 direct=0.83656667/0.97290315 raw=required/required design=required/required I8=same/same
pair=193 direct=0.80645865/0.98492581 raw=required/required design=required/required I8=same/same
pair=194 direct=0.49375762/0.78712084 raw=optional/required design=optional/required I8=same/same
pair=195 direct=0.56975235/1.00000000 raw=optional/required design=optional/required I8=same/same
pair=196 direct=0.82418898/0.98643489 raw=required/required design=required/required I8=same/same
pair=197 direct=0.58683122/1.00000000 raw=optional/required design=required/required I8=same/same
pair=198 direct=0.82539372/0.98114977 raw=required/required design=required/required I8=same/same
pair=199 direct=1.00000000/1.00000000 raw=required/required design=required/required I8=same/same
pair=200 direct=0.72352919/0.90934354 raw=required/required design=required/required I8=same/same
{"seed":1846591710,"seedHex":"0x6e10c0de","generator":"LCG a=1664525 c=1013904223 mod2^32","pairs":200,"threshold":0.62,"averageDegree":3,"context":"fixed 6-node depth5 chain; one main-line subject; diagramBudget24; raw routing compared before allocation","rawLowCounts":{"none":30,"optional":60,"required":110},"scoreViolations":0,"routeViolations":0,"designRouteViolations":0,"determinismViolations":0,"recordsSha256":"7fc4d3c3d6ea8b8b505e11e06dbf933944296497b3ce3e3daf9b048b31eddcca","firstPair":{"low":{"difficulty":2,"hardDepth":0,"minutes":34.058671719394624,"mastery":0.091505226213485,"degree":7,"averageDegree":3,"selfcheckFailed":false,"misunderstood":false},"high":{"difficulty":4,"hardDepth":2,"minutes":81.08167640399188,"mastery":0.059090767479638956,"degree":8,"averageDegree":3,"selfcheckFailed":true,"misunderstood":true},"a":{"factors":{"difficulty":0.25,"chainDepth":0,"timeCost":0.25411562292526163,"unmastered":0.908494773786515,"relationLoad":1,"penalty":0},"score":0.44481629819609225,"raw":"none"},"b":{"factors":{"difficulty":0.75,"chainDepth":0.5,"timeCost":0.8810890187198918,"unmastered":0.9409092325203611,"relationLoad":1,"penalty":0.5},"score":1,"raw":"required"},"planA":"5b3a88273607b35d51fc16469d9aff38fd3bfd7dd1079a7f5877b53d78abf43c","planB":"2653b59481c359ee2d2f58a9323ca405cb8df372c8977b440dab99b2903641ee","rawA":"optional","rawB":"required"}}
AC6 PASS
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/ac6.mts",
  "status": 0,
  "signal": null
}
```

**判定为 PASS。** 以上输出为 AC6 本轮单独进程的实际数据和断言结果。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm verify | PASS | 本节保留首次与 Docker 就绪后重跑的完整 stdout/stderr、退出码 |
| 六阶段独立退出码 | PASS | 本节逐阶段保留命令、原文输出及退出码，全部为 0 |
| Postgres 集成 | PASS | 单独迁移测试 6/6 通过，全量 DB 测试 44/44 通过 |
| schema:check | PASS | 32 份 schema 全部一致 |
| 公开契约 | PASS | schema/API/manifest/lock 无改动，五个纯函数从现有 engine 根源码导出，符合 §4.11 授权 |
| 无密钥入库 | PASS | 七文件全文检查，固定密钥特征扫描命中 0，工作区候选清单保持一致 |
| ADR-3 | PASS | 85 个文件，0 处违规 |
| 空图、无边、重复输入、资产状态 | PASS | 本节独立附加程序及原始输出 |

### 7.1 基线与只读边界

执行结束基线与派工单相同。仓库中唯一新增交付文件为本报告，临时黑盒脚本及日志均保存在系统临时目录。

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/audit.cjs <<'QA_SOURCE_EOF'
const fs = require('node:fs');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const paths = ['docs/handoff.md','examgraph.md','packages/engine/src/__tests__/confusion.test.ts','packages/engine/src/__tests__/design.test.ts','packages/engine/src/confusion.ts','packages/engine/src/design.ts','packages/engine/src/index.ts'].sort();
const hash = crypto.createHash('sha256');
for (const p of paths) { hash.update(p); hash.update(fs.readFileSync(`H:/ExamGraph/${p}`)); }
const result = { head: cp.execSync('git rev-parse HEAD', { cwd: 'H:/ExamGraph' }).toString().trim(), candidateSha256: hash.digest('hex'), node: process.version, pnpm: cp.execSync('pnpm --version', { cwd: 'H:/ExamGraph' }).toString().trim(), status: cp.execSync('git status --short', { cwd: 'H:/ExamGraph' }).toString().trimEnd() };
if (result.candidateSha256 !== 'ad8244d3f730fe96a205a9b997470bf4d664be5b5dffea87531036959be20c09') throw new Error('Candidate changed');
const text = JSON.stringify(result, null, 2) + '\n';
fs.writeFileSync(`${__dirname}/audit.stdout.txt`, text);
process.stdout.write(text);
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/audit.cjs
```

**原始 stdout，退出码 0**

```text
{
  "head": "5d9e1bd536fd332b829a617210aa37cfc13f6175",
  "candidateSha256": "ad8244d3f730fe96a205a9b997470bf4d664be5b5dffea87531036959be20c09",
  "node": "v22.20.0",
  "pnpm": "11.1.3",
  "status": " M docs/handoff.md\n M examgraph.md\n M packages/engine/src/index.ts\n?? packages/engine/src/__tests__/confusion.test.ts\n?? packages/engine/src/__tests__/design.test.ts\n?? packages/engine/src/confusion.ts\n?? packages/engine/src/design.ts"
}
```

### 7.2 首次 pnpm verify

首次全量命令退出 0，6 条 DB 集成被跳过，本次不以跳过结果作为 DB 验收凭据。

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs verify
```

捕获器实际启动的命令为 `pnpm verify`。

**原始 stdout**

```text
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
packages/schema test:    Start at  13:28:23
packages/schema test:    Duration  264ms (import 59%, tests 26%, transform 12%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/docparse test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  13:28:24
packages/docparse test:    Duration  914ms (tests 48%, import 41%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  13:28:24
packages/db test:    Duration  977ms (import 94%, worker 3%, transform 2%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  13:28:25
packages/media test:    Duration  165ms (import 50%, transform 24%, worker 17%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  13:28:24
apps/web test:    Duration  1.39s (environment 81%, import 15%, transform 2%, tests 2%)
apps/web test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  13:28:24
packages/engine test:    Duration  33.42s (tests 95%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/eval test:  Test Files  1 passed (1)
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  13:28:58
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  13:28:58
packages/eval test:    Duration  152ms (import 46%, transform 23%, worker 21%, tests 9%, environment 1%)
packages/agent test:    Duration  153ms (import 48%, transform 26%, worker 17%, tests 9%, environment 1%)
packages/agent test: Done
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797053339087,"pid":49688,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797053339090,"pid":49688,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.4694000000000074,"msg":"request completed"}
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  13:28:58
apps/api test:    Duration  703ms (tests 48%, import 46%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  9 passed (9)
      Tests  90 passed (90)
   Start at  13:28:59
   Duration  5.46s (tests 93%, import 5%, transform 1%)

== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 30 个源文件，命中 0 处

[packages/docparse] 扫描 42 个源文件，命中 0 处

合计：85 个文件，0 处违规（允许范围：0）
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-ExeNHz/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-ExeNHz/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-ExeNHz/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-ExeNHz/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**原始 stderr**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
$ pnpm -r test && vitest run
$ tsx scripts/check-boundaries.ts
$ tsx scripts/check-strict.ts
$ tsx scripts/check-strict.ts "--negative"
```

**捕获器退出结果原文**

```text
{
  "command": "pnpm verify",
  "status": 0,
  "signal": null
}
```

### 7.3 Docker 服务与 DB 集成补证

验收方执行过 `cd H:/ExamGraph && docker info --format '{{.ServerVersion}}'`，返回原文 `29.7.2`，退出 0。验收方还执行 `cd H:/ExamGraph && docker compose up -d && docker compose ps`，退出 0。随后以下独立命令再次捕获三项长期服务健康状态。

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs compose
```

捕获器实际启动的命令为 `docker compose ps`。

**原始 stdout**

```text
NAME                    IMAGE                                               COMMAND                  SERVICE       CREATED      STATUS                   PORTS
examgraph-libreoffice   examgraph-libreoffice                               "sleep infinity"         libreoffice   4 days ago   Up 6 minutes (healthy)   
examgraph-postgres      postgres:16-alpine                                  "docker-entrypoint.s…"   postgres      4 days ago   Up 6 minutes (healthy)   0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp
examgraph-silo          docker.io/pgsty/silo:RELEASE.2026-12-07T07-00-00Z   "/usr/bin/docker-ent…"   silo          4 days ago   Up 6 minutes (healthy)   0.0.0.0:9000-9001->9000-9001/tcp, [::]:9000-9001->9000-9001/tcp
```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "docker compose ps",
  "status": 0,
  "signal": null
}
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs db
```

捕获器实际启动的命令为 `pnpm --filter @examgraph/db exec vitest run src/__tests__/migration.test.ts --reporter=verbose`。

**原始 stdout**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/db

 ✓ src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC1 · 全新库一次迁移出 16 张表 6ms
 ✓ src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · learning_events 是分区父表且至少有一个按月分区 4ms
 ✓ src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC4 · 重复插入同一 hash 抛唯一约束错误（23505） 13ms
stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行

stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
月份分区已就绪

 ✓ src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC2 · 删除 course 级联清理所有子表 91ms
 ✓ src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 事件按 at 落到对应月份分区 14ms
 ✓ src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT 75ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  13:36:42
   Duration  2.05s (tests 80%, import 20%, transform 1%)

```

**原始 stderr**

此流为空。

**捕获器退出结果原文**

```text
{
  "command": "pnpm --filter @examgraph/db exec vitest run src/__tests__/migration.test.ts --reporter=verbose",
  "status": 0,
  "signal": null
}
```

### 7.4 Docker 就绪后重新运行 pnpm verify

以下为第二次全量 verify 的完整原始输出。DB 44 条全部实跑，所有工作区与根测试共 651 条通过。

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs verifyDB
```

捕获器实际启动的命令为 `pnpm verify`。

**原始 stdout**

```text
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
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
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  13:37:46
packages/schema test:    Duration  264ms (import 59%, tests 26%, transform 12%, worker 3%)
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
packages/docparse test:    Start at  13:37:47
packages/docparse test:    Duration  949ms (tests 47%, import 43%, worker 5%, transform 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  13:37:48
packages/media test:    Duration  166ms (import 47%, transform 29%, worker 16%, tests 8%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  13:37:47
apps/web test:    Duration  1.45s (environment 81%, import 15%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  13:37:47
packages/db test:    Duration  2.52s (tests 53%, import 45%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  13:37:47
packages/engine test:    Duration  34.18s (tests 95%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  13:38:21
packages/agent test:    Duration  155ms (import 50%, transform 24%, worker 17%, tests 9%, environment 1%)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  13:38:21
packages/eval test:    Duration  148ms (import 48%, transform 24%, worker 17%, tests 10%, environment 1%)
packages/agent test: Done
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797053902515,"pid":7608,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797053902519,"pid":7608,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.5990999999999644,"msg":"request completed"}
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  13:38:22
apps/api test:    Duration  673ms (tests 48%, import 46%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  9 passed (9)
      Tests  90 passed (90)
   Start at  13:38:23
   Duration  5.59s (tests 93%, import 5%, transform 1%)

== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 30 个源文件，命中 0 处

[packages/docparse] 扫描 42 个源文件，命中 0 处

合计：85 个文件，0 处违规（允许范围：0）
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-mPWs1H/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-mPWs1H/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-mPWs1H/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-mPWs1H/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**原始 stderr**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
$ pnpm -r test && vitest run
$ tsx scripts/check-boundaries.ts
$ tsx scripts/check-strict.ts
$ tsx scripts/check-strict.ts "--negative"
```

**捕获器退出结果原文**

```text
{
  "command": "pnpm verify",
  "status": 0,
  "signal": null
}
```

### 7.5 六阶段独立退出码与完整输出

全量 verify 后另行独立执行六阶段以取得每阶段退出码。

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/stages.cjs <<'QA_SOURCE_EOF'
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const commands = ['pnpm lint', 'pnpm typecheck', 'pnpm test', 'pnpm check:boundaries', 'pnpm check:strict', 'pnpm check:strict --negative'];
const results = [];
for (const [index, command] of commands.entries()) {
  const r = spawnSync(command, { cwd: 'H:/ExamGraph', shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  fs.writeFileSync(path.join(__dirname, `stage${index + 1}.stdout.txt`), r.stdout || '');
  fs.writeFileSync(path.join(__dirname, `stage${index + 1}.stderr.txt`), r.stderr || '');
  const result = { command, status: r.status, signal: r.signal };
  results.push(result);
  console.log(JSON.stringify(result));
}
fs.writeFileSync(path.join(__dirname, 'stages.result.json'), JSON.stringify(results, null, 2));
process.exitCode = results.every((r) => r.status === 0) ? 0 : 1;
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/stages.cjs
```

**逐阶段退出记录原文**

```text
[
  {
    "command": "pnpm lint",
    "status": 0,
    "signal": null
  },
  {
    "command": "pnpm typecheck",
    "status": 0,
    "signal": null
  },
  {
    "command": "pnpm test",
    "status": 0,
    "signal": null
  },
  {
    "command": "pnpm check:boundaries",
    "status": 0,
    "signal": null
  },
  {
    "command": "pnpm check:strict",
    "status": 0,
    "signal": null
  },
  {
    "command": "pnpm check:strict --negative",
    "status": 0,
    "signal": null
  }
]
```

#### pnpm lint

此阶段执行命令为 `cd H:/ExamGraph && pnpm lint`，真实退出码为 0。

**原始 stdout**

此流为空。

**原始 stderr**

```text
$ eslint .
```

#### pnpm typecheck

此阶段执行命令为 `cd H:/ExamGraph && pnpm typecheck`，真实退出码为 0。

**原始 stdout**

```text
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
```

**原始 stderr**

```text
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
```

#### pnpm test

此阶段执行命令为 `cd H:/ExamGraph && pnpm test`，真实退出码为 0。

**原始 stdout**

```text
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  13:38:49
packages/schema test:    Duration  261ms (import 58%, tests 25%, transform 13%, worker 3%)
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
packages/docparse test:    Start at  13:38:50
packages/docparse test:    Duration  956ms (tests 47%, import 42%, transform 5%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  13:38:51
packages/media test:    Duration  162ms (import 50%, transform 27%, worker 15%, tests 8%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  13:38:50
apps/web test:    Duration  1.36s (environment 80%, import 16%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  13:38:50
packages/db test:    Duration  2.49s (tests 54%, import 43%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  13:38:50
packages/engine test:    Duration  33.45s (tests 95%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  13:39:23
packages/agent test:    Duration  157ms (import 48%, transform 27%, worker 16%, tests 9%, environment 1%)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  13:39:23
packages/eval test:    Duration  158ms (import 51%, transform 23%, worker 17%, tests 8%, environment 1%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797053964698,"pid":40064,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797053964702,"pid":40064,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.5552999999999884,"msg":"request completed"}
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  13:39:24
apps/api test:    Duration  682ms (tests 49%, import 46%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  9 passed (9)
      Tests  90 passed (90)
   Start at  13:39:25
   Duration  5.50s (tests 93%, import 5%, transform 1%)

```

**原始 stderr**

```text
$ pnpm -r test && vitest run
```

#### pnpm check:boundaries

此阶段执行命令为 `cd H:/ExamGraph && pnpm check:boundaries`，真实退出码为 0。

**原始 stdout**

```text
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 30 个源文件，命中 0 处

[packages/docparse] 扫描 42 个源文件，命中 0 处

合计：85 个文件，0 处违规（允许范围：0）
```

**原始 stderr**

```text
$ tsx scripts/check-boundaries.ts
```

#### pnpm check:strict

此阶段执行命令为 `cd H:/ExamGraph && pnpm check:strict`，真实退出码为 0。

**原始 stdout**

```text
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
```

**原始 stderr**

```text
$ tsx scripts/check-strict.ts
```

#### pnpm check:strict --negative

此阶段执行命令为 `cd H:/ExamGraph && pnpm check:strict --negative`，真实退出码为 0。

**原始 stdout**

```text
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-nIfKSz/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-nIfKSz/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-nIfKSz/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-nIfKSz/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**原始 stderr**

```text
$ tsx scripts/check-strict.ts "--negative"
```

### 7.6 JSON Schema 一致性

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs schema
```

捕获器实际启动的命令为 `pnpm schema:check`。

**原始 stdout**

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

**原始 stderr**

```text
$ tsx scripts/export-json-schema.ts --check
```

**捕获器退出结果原文**

```text
{
  "command": "pnpm schema:check",
  "status": 0,
  "signal": null
}
```

### 7.7 正常公开链路与边界补证

该命令独立验证空图、无边课程、已有 Plan 连续回灌、资产状态保留、超额 force_on 回灌、真实排期接入 PlanSchema、授权导出与密钥特征。密钥扫描涵盖私钥头、AWS AKIA、sk- 和 GitHub token 格式，同时结合候选七文件源码全文核对。输出中的 Git CRLF 提示按原文保留。

```bash
cat > C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/additional.mts <<'QA_SOURCE_EOF'
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { assert, engine, makeCase, node, edge, task, stateAt, PlanSchema, freezeDeep, sha256 } from './common.mts';
const emptyInput = makeCase([], [], []);
const empty = engine.designPlan(emptyInput);
PlanSchema.parse(empty);
assert.deepEqual(empty.design.diagramQueue, []);
assert.equal(empty.design.summary.totalNodes, 0);
console.log(JSON.stringify({ case: 'empty valid graph', design: empty.design }));
const noEdgeInput = makeCase([node('isolatedHigh', { difficulty: 5, minutes: 90 }), node('isolatedLow', { difficulty: 1, minutes: 15 })], [], [task('isolatedLow'), task('isolatedHigh')], { state: { nodeStates: { isolatedHigh: stateAt(0), isolatedLow: stateAt(.5) } } });
const noEdge = engine.designPlan(noEdgeInput);
PlanSchema.parse(noEdge);
assert.ok(noEdge.design.judgments.every((j) => j.factors.relationLoad === 0 && Number.isFinite(j.confusion)));
assert.deepEqual(noEdge.design.diagramQueue, ['isolatedHigh']);
console.log(JSON.stringify({ case: 'no edges, finite scores', judgments: noEdge.design.judgments, diagramQueue: noEdge.design.diagramQueue }));
const replayInput = makeCase([node('audio'), node('visual', { difficulty: 5 })], [], [task('audio', 2, 'core', { lectureStatus: 'degraded', audioStatus: 'ready' }), task('visual', 1, 'core', { lectureStatus: 'ready', audioStatus: 'none' })]);
freezeDeep(replayInput);
const before = sha256(replayInput);
const first = engine.designPlan(replayInput);
const second = engine.designPlan({ ...replayInput, plan: first });
const third = engine.designPlan({ ...replayInput, plan: second });
assert.deepEqual(first, second);
assert.deepEqual(second, third);
assert.equal(sha256(replayInput), before);
console.log(JSON.stringify({ case: 'existing Plan rejudged three times', hashes: [first, second, third].map(sha256), preservedStatuses: second.tasks.map((t) => ({ id: t.id, lectureStatus: t.lectureStatus, audioStatus: t.audioStatus })), inputUnchanged: true }));
const forced = makeCase([node('forcedA'), node('forcedB')], [], [task('forcedB'), task('forcedA')], { params: { diagramBudget: 1 }, state: { edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: { forcedA: 'force_on', forcedB: 'force_on' } } } });
const forceFirst = engine.designPlan(forced);
const forceRepeat = engine.designPlan({ ...forced, plan: forceFirst });
assert.deepEqual(forceFirst.design, forceRepeat.design);
assert.deepEqual(forceFirst.tasks, forceRepeat.tasks);
console.log(JSON.stringify({ case: 'overflow force_on Plan rejudged', designStable: true, tasksStable: true, firstWarnings: forceFirst.warnings, replayWarnings: forceRepeat.warnings, note: 'replay carries forward warnings and appends another overflow warning; I8 compares identical inputs and does not require idempotent warning deduplication' }));
const integration = makeCase([node('p', { minutes: 20 }), node('q', { minutes: 90, difficulty: 5 }), node('r', { minutes: 30 })], [edge('p', 'q')], [], { state: { nodeStates: { p: stateAt(.15), q: stateAt(.15), r: stateAt(.15) } } });
const schedule = engine.planSchedule({ input: { graph: integration.graph, nodeStates: integration.state.nodeStates, done: [], params: integration.params, budgetRemaining: 360 }, dailyBudget: [{ minutes: 200 }, { minutes: 200 }], params: integration.params });
const planned = engine.designPlan({ ...integration, plan: schedule });
PlanSchema.parse(planned);
assert.equal(planned.tasks.length, schedule.tasks.length);
assert.ok(planned.tasks.length >= 3);
assert.deepEqual(planned.sprint, schedule.sprint);
assert.deepEqual(planned.defer, schedule.defer);
console.log(JSON.stringify({ case: 'public planSchedule -> designPlan -> PlanSchema', taskIds: planned.tasks.map((t) => t.id), judgments: planned.design.judgments.length, queues: { diagram: planned.design.diagramQueue, audio: planned.design.audioQueue }, schemaValid: true }));
const candidate = ['docs/handoff.md', 'examgraph.md', 'packages/engine/src/__tests__/confusion.test.ts', 'packages/engine/src/__tests__/design.test.ts', 'packages/engine/src/confusion.ts', 'packages/engine/src/design.ts', 'packages/engine/src/index.ts'];
const secretPattern = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bsk-[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{20,}/g;
const secretMatches = candidate.flatMap((file) => [...readFileSync(`H:/ExamGraph/${file}`, 'utf8').matchAll(secretPattern)].map(() => file));
assert.equal(secretMatches.length, 0);
const contractPaths = execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'packages/schema', 'schemas', 'apps/api', 'package.json', 'pnpm-lock.yaml', 'packages/engine/package.json'], { cwd: 'H:/ExamGraph', encoding: 'utf8' }).trim();
assert.equal(contractPaths, '');
const functions = ['confusionFactors', 'confusionScore', 'diagramNeed', 'recommendModes', 'designPlan'];
assert.ok(functions.every((key) => typeof engine[key] === 'function'));
console.log(JSON.stringify({ case: 'contract and secrets audit', contractChangedPaths: [], authorizedRuntimeExports: functions, secretPatternsScannedFiles: candidate, secretMatches: secretMatches.length, schemaApiManifestLockUnchanged: true }));
console.log('ADDITIONAL PASS');
QA_SOURCE_EOF
```

**实际执行命令**

```bash
cd H:/ExamGraph
node C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/run-command.cjs additional
```

捕获器实际启动的命令为 `pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/additional.mts`。

**原始 stdout**

```text
{"case":"empty valid graph","design":{"judgments":[],"diagramQueue":[],"audioQueue":[],"summary":{"totalNodes":0,"diagramRequired":0,"listenFirst":0}}}
{"case":"no edges, finite scores","judgments":[{"nodeId":"isolatedLow","factors":{"difficulty":0,"chainDepth":0,"timeCost":0,"unmastered":0.5,"relationLoad":0,"penalty":0},"confusion":0.1,"diagram":"none","modes":["listen","read"]},{"nodeId":"isolatedHigh","factors":{"difficulty":1,"chainDepth":0,"timeCost":1,"unmastered":1,"relationLoad":0,"penalty":0},"confusion":0.6499999999999999,"diagram":"required","modes":["visual","practice","read"]}],"diagramQueue":["isolatedHigh"]}
{"case":"existing Plan rejudged three times","hashes":["d060385169a57fd21353adfc8802004b77697a3752a405f0baa8251ff53f5772","d060385169a57fd21353adfc8802004b77697a3752a405f0baa8251ff53f5772","d060385169a57fd21353adfc8802004b77697a3752a405f0baa8251ff53f5772"],"preservedStatuses":[{"id":"audio:core:2","lectureStatus":"degraded","audioStatus":"ready"},{"id":"visual:core:1","lectureStatus":"ready","audioStatus":"none"}],"inputUnchanged":true}
{"case":"overflow force_on Plan rejudged","designStable":true,"tasksStable":true,"firstWarnings":["force_on 数量超过图表预算，未获配节点已降为 optional"],"replayWarnings":["force_on 数量超过图表预算，未获配节点已降为 optional","force_on 数量超过图表预算，未获配节点已降为 optional"],"note":"replay carries forward warnings and appends another overflow warning; I8 compares identical inputs and does not require idempotent warning deduplication"}
{"case":"public planSchedule -> designPlan -> PlanSchema","taskIds":["p:core","r:core","q:core","q:practice"],"judgments":3,"queues":{"diagram":["p","q"],"audio":["p","r"]},"schemaValid":true}
{"case":"contract and secrets audit","contractChangedPaths":[],"authorizedRuntimeExports":["confusionFactors","confusionScore","diagramNeed","recommendModes","designPlan"],"secretPatternsScannedFiles":["docs/handoff.md","examgraph.md","packages/engine/src/__tests__/confusion.test.ts","packages/engine/src/__tests__/design.test.ts","packages/engine/src/confusion.ts","packages/engine/src/design.ts","packages/engine/src/index.ts"],"secretMatches":0,"schemaApiManifestLockUnchanged":true}
ADDITIONAL PASS
```

**原始 stderr**

```text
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
```

**捕获器退出结果原文**

```text
{
  "command": "pnpm exec tsx C:/Users/lx8nb/AppData/Local/Temp/examgraph-engine10-qa-r1-9H5tOs/additional.mts",
  "status": 0,
  "signal": null
}
```

## 八、规格疑问

本轮六条 AC 与 `H:/ExamGraph/examgraph.md` §4.11 的 2026-12-12 授权裁决没有冲突。超额 force_on 使用硬预算、无边课程 relationLoad=0、optional 的触发与低分不自动制图均依据该裁决判定。已有 Plan 回灌的相同 warning 追加已在第三节作为非阻断观察记录。

## 九、结论摘要

ENGINE-10 round 1 总判定 PASS，AC1–AC6 全部 PASS。
Docker 就绪后 pnpm verify 全过，651 条测试实跑通过，六阶段退出码均为 0，schema:check 32 份一致。
候选七文件哈希验收前后一致，公开契约、密钥与 ADR-3 检查通过。
超额 force_on 的 Plan 回灌会追加相同 warning，tasks/design 稳定，作为非阻断观察留档。
父 Agent 可依据本报告追加验收索引并继续其已授权交付流程。
