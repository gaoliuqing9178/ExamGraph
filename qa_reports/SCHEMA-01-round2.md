# 验收报告 · SCHEMA-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | SCHEMA-01 |
| feature_title | §3 全部 Zod schema 与 JSON Schema 导出 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-09 / T1**（feature_list.json 标注 day T1） |
| 报告生成时间 | 2026-12-09 |
| 代码基线 | `acdc117` + 共享工作区现有未提交变更；验收期间未修改源码、测试、规格或清单 |
| 验收方 | 独立验收子 Agent |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | registry 中所有 schema 合法样本可 parse，schema 工作区 81 项测试通过。 |
| AC2 | PASS | Evidence.docId 数字输入被拒且 issue path 包含 `docId`，DiagramSpec 19 节点被拒且 issue path 包含 `nodes`。 |
| AC3 | PASS | 32 个导出 schema 无漂移，导出测试中的改坏和删除文件反例均失败并定位，测试恢复文件后通过。 |
| AC4 | PASS | 18/30 通过，19/30 的 `nodes` 与 18/31 的 `edges` 超限分别拒绝。 |

## 三、通过 / 失败原因

全部 AC 达成。负例测试直接检查 ZodError 路径，数量测试在完整合法样本上只改变 nodes 或 edges 数量。JSON Schema 同步检查列出 32 个一致项，导出测试还对 DiagramSpec 约束变异和 Evidence 文件删除执行了失败断言。未发现本 feature 的公开契约问题。

## 四、复现步骤

环境为 Node.js 22、pnpm 11，在项目根目录执行：

```bash
cd H:/ExamGraph
pnpm --filter @examgraph/schema test
pnpm --filter @examgraph/schema exec vitest run src/__tests__/negative.test.ts -t 'AC2：Evidence 非法输入|AC4：DiagramSpec 节点数与边数上限'
pnpm schema:check
pnpm exec vitest run scripts/export-json-schema.test.ts
pnpm --filter @examgraph/schema exec vitest run src/__tests__/negative.test.ts -t 'AC4：DiagramSpec 节点数与边数上限'
```

上述逐项命令均在本轮执行并于证据附录留存原始输出。复现稳定性为每次确定性通过。测试中的 JSON Schema 变异用例会在 afterEach 中恢复原文件。

## 五、解决方案

无失败项，无需代码修复。若后续更改 Zod schema，按 AGENTS.md §4 重新执行 `pnpm schema:export && pnpm schema:check`，并复跑本报告 AC1–AC4。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/schema test
```

**真实输出**

```text
$ vitest run

 RUN  v5.1.2 H:/ExamGraph/packages/schema


 Test Files  2 passed (2)
      Tests  81 passed (81)
   Start at  18:50:08
   Duration  335ms (import 66%, tests 21%, transform 10%, worker 3%)
```

**判定**：PASS。正向测试使用 registry 全量遍历合法样本，断言每个 schema parse 成功且 registry 与样本表一一对应；总计 81 项通过。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/schema exec vitest run src/__tests__/negative.test.ts -t 'AC2：Evidence 非法输入|AC4：DiagramSpec 节点数与边数上限'
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/schema


 Test Files  1 passed (1)
      Tests  10 passed | 29 skipped (39)
   Start at  18:50:10
   Duration  272ms (import 73%, transform 17%, tests 7%, worker 4%)
```

**判定**：PASS。被选中的 Evidence 非法输入测试通过，测试实现通过 `issuePaths(err)` 断言 `docId` 路径。另有 DiagramSpec 数量路径验证在 AC4 单独留证。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && pnpm schema:check && pnpm exec vitest run scripts/export-json-schema.test.ts
```

**真实输出**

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

 RUN  v5.1.2 H:/ExamGraph


 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  18:50:12
   Duration  2.31s (tests 99%, import 1%)
```

**判定**：PASS。`scripts/export-json-schema.test.ts` 中的变异测试将 `DiagramSpec.json` 的 `nodes.maxItems` 从 18 改为 99，要求校验失败并点名 DiagramSpec，另删除 Evidence.json 要求校验失败；afterEach 会恢复文件。该测试文件全量 10 项通过。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/schema exec vitest run src/__tests__/negative.test.ts -t 'AC4：DiagramSpec 节点数与边数上限'
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/schema


 Test Files  1 passed (1)
      Tests  5 passed | 34 skipped (39)
   Start at  18:50:15
   Duration  279ms (import 74%, transform 16%, tests 7%, worker 4%)
```

**判定**：PASS。测试分别验证 18 个节点/30 条边通过、19 个节点错误路径为 `nodes`、31 条边错误路径为 `edges`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 本报告 §七“全量 verify 原始输出”；退出码 0。 |
| `pnpm schema:check` | PASS | 本报告 AC3；32 个 schema 一致。 |
| 本 feature 的公开契约 | PASS | 对照 examgraph.md §3.2–§3.7、§4.1、§5.8、§5.11；本轮只读验收，测试覆盖 registry 的 schema 列表、Document D1 union 与数量边界。 |
| 无密钥入库 | PASS | `git status --short` 初始候选差异未显示密钥文件；本轮没有写入源码或配置。 |

### 全量 verify 原始输出

**执行命令**

```bash
cd H:/ExamGraph && pnpm verify
```

**真实输出**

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
packages/media typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
apps/web typecheck: Done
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
packages/schema test:    Start at  18:51:23
packages/schema test:    Duration  348ms (import 69%, tests 19%, transform 9%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/docparse test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  18:51:23
packages/engine test:    Duration  302ms (import 48%, worker 23%, transform 21%, tests 7%, environment 1%)
packages/engine test: Done
packages/docparse test:  Test Files  7 passed (7)
packages/docparse test:       Tests  87 passed (87)
packages/docparse test:    Start at  18:51:23
packages/docparse test:    Duration  631ms (tests 48%, import 40%, transform 6%, worker 6%)
packages/docparse test: Done
packages/media test$ vitest run
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  18:51:23
packages/db test:    Duration  906ms (import 95%, transform 2%, worker 2%, tests 1%)
packages/db test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  18:51:24
packages/media test:    Duration  236ms (import 49%, transform 24%, worker 18%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  18:51:24
apps/web test:    Duration  1.72s (environment 84%, import 14%, transform 1%, tests 1%)
apps/web test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  18:51:26
packages/agent test:    Duration  221ms (import 49%, transform 25%, worker 17%, tests 8%, environment 1%)
packages/agent test: Done
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  18:51:26
packages/eval test:    Duration  222ms (import 50%, transform 22%, worker 19%, tests 9%, environment 1%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1796813487486,"pid":75860,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796813487490,"pid":75860,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.5836000000000467,"msg":"request completed"}
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  12 passed (12)
apps/api test:    Start at  18:51:26
apps/api test:    Duration  633ms (import 71%, tests 21%, transform 5%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  4 passed (4)
      Tests  49 passed (49)
   Start at  18:51:27
   Duration  2.92s (tests 96%, import 2%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 22 个源文件，命中 0 处

合计：37 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-VDOS9Z/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-VDOS9Z/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-VDOS9Z/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-VDOS9Z/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.

[exited with code 0]
```

## 八、规格疑问（可选）

无。`

## 九、结论摘要（不超过 5 行）

SCHEMA-01 round 2 全部 AC PASS。schema 正向、错误路径、数量边界、导出同步与漂移反例均由独立命令验证。共同基线 `pnpm verify` 退出码 0。
