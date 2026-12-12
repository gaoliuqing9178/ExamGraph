# 验收报告 · CI-FIX-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | CI-FIX-01 |
| feature_title | GitHub Actions CI 运行时与干净检出测试修复 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-12 / 排期外 CI 维护** |
| 报告生成时间 | 2026-12-12 20:06 Asia/Singapore |
| 代码基线 | HEAD d33c728c7287c77e48a0bd59d38350c781daddb5 加下列两个候选文件，工作流沿用 HEAD |
| 验收方 | 独立子代理 ci_fix_round2 |
| 判定 | **PASS** |

候选文件 SHA256 与派工单完全一致。

| 文件 | SHA256 |
|------|--------|
| apps/web/vitest.config.ts | 223928A3036B498709232540A11082BB6ABC34AF2588C590468922F0EBEDA243 |
| scripts/ci-runtime.test.ts | 6B2FB0657CDB2B6500E420A7B4D798321A950B33AFE514B5E43D96C968DCDBCC |
| .github/workflows/ci.yml | 6F6EE57A06EC0CD5F9B090CA1AD02038F8BC3A0D72A0AA86C8208CA37B05FFDB |

本轮范围采用 round2 派工单中的 AC1–AC4。round1 报告编号与本轮判定标准的映射以本轮派工单为准。产品 69 项状态由父代理维护。

## 二、验收结果

**总判定为 PASS。**

| AC | 判定 | 一句话说明 |
|----|------|------------|
| AC1 | PASS | 三 job 均使用 Node22.20.0，满足项目 Node22 和 pnpm11.1.3 要求，安装顺序、缓存及官方 Actions 定义和 inputs 核对通过 |
| AC2 | PASS | 9 个工作区 dist 全部隔离，dist 数量为0时独立 pnpm test 退出0，Web 正常入口通过，finally恢复9个目录 |
| AC3 | PASS | 4条守卫正例全过，Node22.12变异及去除Web alias变异分别只触发对应断言，恢复后4条全过 |
| AC4 | PASS | 原门禁逐字保留，schema32项一致，性能27组通过，解析478页0失败且PPTX转换4/4 |

## 三、通过 / 失败原因

- AC1 期望三个 CI job 同时满足 pnpm11 和项目 Node22 约束。实际三个 .github/workflows/ci.yml 的 node-version 均为22.20.0，pnpm发行元数据的 engines.node 为 >=22.13，项目范围为 >=22.12.0 <23.0.0。三个 job 均先 setup-node，再 pnpm/action-setup，最后 frozen-lockfile 安装。官方 action.yml 的 Node24 和本工作流所用 inputs 均存在，证据见六、AC1。
- AC2 期望干净检出没有工作区 dist 时正常执行根 pnpm test。实际在 apps 和 packages 的全部9个 dist 移走后确认数量为0，Web入口运行1条通过，全部工作区及根109条通过，命令退出0。finally 逐个恢复原目录，最终数量为9，证据见六、AC2。定位在 apps/web/vitest.config.ts 第4、8行的共享源码 alias。
- AC3 期望守卫识别旧Node和Web工作区解析回退。实际临时副本 Node22.12 引发 scripts/ci-runtime.test.ts 第27行失败，去除Web resolve.alias 引发第18行失败，各自其余3条通过。恢复后的副本4条通过，证据见六、AC3。
- AC4 期望保留原门禁且专项执行成功。实际按原修复前提交 fb417132f15d711f983f796633b3d60b041c84a8 比较每个job自安装命令起的尾部字节相同。三个专项命令退出0，证据见六、AC4。

独立验收方亲自执行完整 pnpm verify，710条测试通过，ADR-3扫描86文件0违规，strict正反例全部通过。全量输出集中在第七节。

## 四、复现步骤

环境使用 Windows PowerShell、Node v22.20.0、pnpm11.1.3，已安装仓库依赖，本地现有Postgres与 examgraph-libreoffice 容器可用。以下命令从仓库根执行。探针和隔离脚本完整原文在第六节附录，均保留于 .tmp/workflow/ci-fix-qa2。

```powershell
Set-Location H:/ExamGraph
node --version
pnpm --version
node .tmp/workflow/ci-fix-qa2/audit.mjs ac1
node .tmp/workflow/ci-fix-qa2/official-content.mjs
pwsh -NoProfile -File .tmp/workflow/ci-fix-qa2/ac2.ps1
pwsh -NoProfile -File .tmp/workflow/ci-fix-qa2/ac3.ps1
node .tmp/workflow/ci-fix-qa2/audit.mjs ac4
pnpm schema:check
pnpm bench:engine
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice'
pnpm test:parsers --require-render --no-write
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
node .tmp/workflow/ci-fix-qa2/audit.mjs additional
```

复现稳定性为本轮每条主检查执行一次，守卫正例与恢复后执行各一次，两类变异各一次。dist 隔离在 try/finally 内执行，移动前校验绝对源路径和目标路径均位于指定目录内。再次复现 AC2 时保持没有并发构建。

最小复现数据采用仓库现有测试与 .github/workflows/ci.yml。变异仅发生在 .tmp/workflow/ci-fix-qa2/mutation。

## 五、解决方案

本轮四条AC全部达成，后续执行方案为由父代理归档本报告、按批准范围提交两个候选文件、推送后继续核验三个远端 CI job。

- 涉及文件为 apps/web/vitest.config.ts 与 scripts/ci-runtime.test.ts，保留本轮共享 alias 与守卫。
- 回归风险集中在未来修改共享 workspaceAlias、工作区exports或Node约束时，需同步复跑本报告AC1至AC4与完整 pnpm verify。
- 本地 bench 命令生成 data/reports/engine-bench.json，父代理已将原样产物保存到 .tmp/workflow/ci-fix-qa2/engine-bench.json 并恢复原跟踪文件。
- 完整测试中的 scripts/export-json-schema.test.ts 原有测试调用 runScript([])，会重导出JSON Schema并产生Git行尾刷新提示。独立命令只执行 schema:check，最终 git diff --name-only 没有schema变化。
- 远端执行结果由父代理在推送后核验，本报告判定对应已固定的本地候选。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa2/audit.mjs ac1
node .tmp/workflow/ci-fix-qa2/official-content.mjs
```

**真实输出**

```text
project engines.node=>=22.12.0 <23.0.0; packageManager=pnpm@11.1.3; official pnpm engines.node=>=22.13
lint-and-typecheck: Node=22.20.0 project-compatible=true pnpm-compatible=true order=Node<pnpm<install cache=true frozen-lockfile=true
test-and-bench: Node=22.20.0 project-compatible=true pnpm-compatible=true order=Node<pnpm<install cache=true frozen-lockfile=true
test-parsers: Node=22.20.0 project-compatible=true pnpm-compatible=true order=Node<pnpm<install cache=true frozen-lockfile=true
actions/checkout@v7.0.1 saved official definition=https://raw.githubusercontent.com/actions/checkout/v7.0.1/action.yml action.yml runs.using=node24 inputs=(workflow supplies none)
actions/setup-node@v7.2.0 saved official definition=https://raw.githubusercontent.com/actions/setup-node/v7.2.0/action.yml action.yml runs.using=node24 inputs=node-version
pnpm/action-setup@v6.1.1 saved official definition=https://raw.githubusercontent.com/pnpm/action-setup/v6.1.1/action.yml action.yml runs.using=node24 inputs=cache,package_json_file
AC1 PASS
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac1.log`。

官方定义原文沿用round1保存的GitHub API响应和action.yml。本轮独立核对API响应中的下载URL、action运行时、inputs及Git blob SHA1一致性。元数据来自 registry.npmjs.org/pnpm/11.1.3 的既有原文保存件。

```text
checkout official content blob SHA1=5b0524f730db83f9513c18ab31a6c086c7239076 matches saved API response
setup-node official content blob SHA1=e2ae3a3eec76a14026a8777df48acdaa5e9c1ff6 matches saved API response
action-setup official content blob SHA1=1e37115e0c7decc8687e296fc59086ecf4fcffaa matches saved API response
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac1-official-content.log`。

**判定为 PASS。**

### AC2

**执行命令**

```powershell
Set-Location H:/ExamGraph
pwsh -NoProfile -File .tmp/workflow/ci-fix-qa2/ac2.ps1
```

脚本内部实际测试命令与输入环境如下。

```powershell
$env:EXAMGRAPH_PG_TEST='1'
pnpm test
```

**隔离与恢复的真实输出**

```text
ISOLATED H:\ExamGraph\apps\api\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\apps-api-dist
ISOLATED H:\ExamGraph\apps\web\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\apps-web-dist
ISOLATED H:\ExamGraph\packages\agent\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-agent-dist
ISOLATED H:\ExamGraph\packages\db\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-db-dist
ISOLATED H:\ExamGraph\packages\docparse\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-docparse-dist
ISOLATED H:\ExamGraph\packages\engine\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-engine-dist
ISOLATED H:\ExamGraph\packages\eval\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-eval-dist
ISOLATED H:\ExamGraph\packages\media\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-media-dist
ISOLATED H:\ExamGraph\packages\schema\dist -> H:\ExamGraph\.tmp\workflow\ci-fix-qa2\dist-backup\packages-schema-dist
workspace_dist_before_test=0
COMMAND pnpm test
pnpm_test_exit=0
RESTORED H:\ExamGraph\apps\api\dist
RESTORED H:\ExamGraph\apps\web\dist
RESTORED H:\ExamGraph\packages\agent\dist
RESTORED H:\ExamGraph\packages\db\dist
RESTORED H:\ExamGraph\packages\docparse\dist
RESTORED H:\ExamGraph\packages\engine\dist
RESTORED H:\ExamGraph\packages\eval\dist
RESTORED H:\ExamGraph\packages\media\dist
RESTORED H:\ExamGraph\packages\schema\dist
workspace_dist_after_restore=9
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac2-isolation.log`。

**独立 pnpm test 的完整真实输出**

```text
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  19:59:43
packages/schema test:    Duration  318ms (import 56%, tests 28%, transform 12%, worker 3%)
packages/schema test: Done
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
apps/web test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  19:59:44
packages/docparse test:    Duration  1.21s (tests 49%, import 41%, worker 5%, transform 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  19:59:45
packages/media test:    Duration  210ms (import 52%, transform 21%, worker 17%, tests 9%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  19:59:44
apps/web test:    Duration  1.78s (environment 79%, import 17%, transform 3%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  19:59:44
packages/db test:    Duration  3.02s (tests 54%, import 45%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  19:59:44
packages/engine test:    Duration  44.45s (tests 96%, import 3%, transform 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  20:00:28
packages/eval test:    Duration  3.09s (tests 90%, import 7%, transform 2%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  22 passed (22)
packages/agent test:    Start at  20:00:28
packages/agent test:    Duration  3.30s (tests 89%, import 9%, transform 1%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797076833327,"pid":82292,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797076833332,"pid":82292,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":4.066899999999919,"msg":"request completed"}
apps/api test:  Test Files  8 passed (8)
apps/api test:       Tests  51 passed (51)
apps/api test:    Start at  20:00:32
apps/api test:    Duration  3.39s (tests 77%, import 20%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  12 passed (12)
      Tests  109 passed (109)
   Start at  20:00:36
   Duration  8.07s (tests 93%, import 6%, transform 1%)
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac2-test.log`。

**判定为 PASS。**

### AC3

**执行命令**

```powershell
Set-Location H:/ExamGraph
pwsh -NoProfile -File .tmp/workflow/ci-fix-qa2/ac3.ps1
```

每阶段实际命令为 pnpm exec vitest run --root .tmp/workflow/ci-fix-qa2/mutation --config vitest.config.mjs。完整可执行构造过程位于本节末尾。原测试文件逐字复制，只有临时副本的工作流Node字段或Web alias被变异。夹具配置通过绝对路径alias解析 @vitejs/plugin-vue，依赖入口与本地Web工作区相同。

#### 正例

```text

 RUN  v5.1.2 H:/ExamGraph/.tmp/workflow/ci-fix-qa2/mutation


 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:03:04
   Duration  404ms (import 90%, transform 6%, worker 2%, tests 2%)
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac3-positive.log`。

#### Node22.12变异

临时工作流把所有 node-version: '22.20.0' 替换为 node-version: '22.12.0'。

```text

 RUN  v5.1.2 H:/ExamGraph/.tmp/workflow/ci-fix-qa2/mutation

 ❯ scripts/ci-runtime.test.ts (4 tests | 1 failed) 6ms
   ❯ CI runtime compatibility (4)
     × 三个 job 使用兼容 pnpm 11 的 Node 22 LTS 3ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  scripts/ci-runtime.test.ts > CI runtime compatibility > 三个 job 使用兼容 pnpm 11 的 Node 22 LTS
AssertionError: expected 12 to be greater than or equal to 13
 ❯ scripts/ci-runtime.test.ts:27:35
     25|       expect(version, job.split('\n')[0]).not.toBeNull();
     26|       expect(Number(version![1])).toBe(22);
     27|       expect(Number(version![2])).toBeGreaterThanOrEqual(13);
       |                                   ^
     28|     }
     29|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
   Start at  20:03:05
   Duration  353ms (import 91%, transform 4%, tests 3%, worker 2%)
```

退出码 `1`。原始日志 `.tmp/workflow/ci-fix-qa2/ac3-node-mutation.log`。

#### Web解析回退变异

先恢复临时工作流，再从临时Web配置移除 resolve: { alias: workspaceAlias }。

```text

 RUN  v5.1.2 H:/ExamGraph/.tmp/workflow/ci-fix-qa2/mutation

 ❯ scripts/ci-runtime.test.ts (4 tests | 1 failed) 8ms
   ❯ CI runtime compatibility (4)
     × Web 测试解析工作区源码，无需预先生成 dist 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  scripts/ci-runtime.test.ts > CI runtime compatibility > Web 测试解析工作区源码，无需预先生成 dist
AssertionError: expected undefined to deeply equal { …(9) }

- Expected:
{
  "@examgraph/agent": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/agent/src/index.ts",
  "@examgraph/db": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/db/src/index.ts",
  "@examgraph/docparse": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/docparse/src/index.ts",
  "@examgraph/docparse/testing/fixtures": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/docparse/src/testing/fixtures.ts",
  "@examgraph/docparse/testing/pptx-builder": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/docparse/src/testing/pptx-builder.ts",
  "@examgraph/engine": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/engine/src/index.ts",
  "@examgraph/eval": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/eval/src/index.ts",
  "@examgraph/media": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/media/src/index.ts",
  "@examgraph/schema": "H:\\ExamGraph\\.tmp\\workflow\\ci-fix-qa2\\mutation\\packages/schema/src/index.ts",
}

+ Received:
undefined

 ❯ scripts/ci-runtime.test.ts:18:42
     16| describe('CI runtime compatibility', () => {
     17|   it('Web 测试解析工作区源码，无需预先生成 dist', () => {
     18|     expect(webTestConfig.resolve?.alias).toEqual(workspaceAlias);
       |                                          ^
     19|   });
     20|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
   Start at  20:03:06
   Duration  350ms (import 89%, transform 5%, tests 4%, worker 2%)
```

退出码 `1`。原始日志 `.tmp/workflow/ci-fix-qa2/ac3-web-mutation.log`。

#### 恢复后的临时副本

恢复临时Web配置后再次执行。

```text

 RUN  v5.1.2 H:/ExamGraph/.tmp/workflow/ci-fix-qa2/mutation


 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:03:07
   Duration  350ms (import 91%, transform 5%, worker 2%, tests 2%)
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac3-restored.log`。

**判定为 PASS。** 两类失败都来自对应守卫断言，恢复后4条通过。

### AC4

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa2/audit.mjs ac4
pnpm schema:check
pnpm bench:engine
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice'
pnpm test:parsers --require-render --no-write
```

**原门禁逐字比较的真实输出**

```text
lint-and-typecheck: all original gates preserved byte-for-byte after install
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm schema:check
      - run: pnpm check:boundaries
      - run: pnpm check:strict
      - run: pnpm check:strict --negative
test-and-bench: all original gates preserved byte-for-byte after install
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
      - name: Enforce schedule and judgment performance thresholds
        run: pnpm bench:engine
test-parsers: all original gates preserved byte-for-byte after install
      - run: pnpm install --frozen-lockfile
      - name: Start isolated LibreOffice container
        run: |
          docker build -f docker/Dockerfile.libreoffice -t examgraph-libreoffice docker
          docker run -d --name examgraph-libreoffice --memory=2g --memory-swap=4g examgraph-libreoffice
          docker exec examgraph-libreoffice /usr/local/bin/lo-healthcheck
      - name: Run 8-course parser regression & malformed suite
        env:
          LIBREOFFICE_CONTAINER: examgraph-libreoffice
        run: pnpm test:parsers --require-render --no-write
      - name: Run docparse malformed/degrade unit tests
        run: pnpm --filter @examgraph/docparse test
      - name: Cleanup LibreOffice container
        if: always()
        run: docker rm -f examgraph-libreoffice || true
AC4 gate preservation PASS
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac4-gates.log`。

**schema真实输出**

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

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac4-schema.log`。

**性能真实输出**

```text
$ pnpm --filter @examgraph/engine bench
$ tsx bench/run.ts
Report saved to H:\ExamGraph\data\reports\engine-bench.json
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.495 ms judgment p95=0.109 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.352 ms judgment p95=0.147 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.988 ms judgment p95=0.258 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.171 ms judgment p95=0.083 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.224 ms judgment p95=0.102 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.770 ms judgment p95=0.266 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=1.242 ms judgment p95=0.056 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=1.155 ms judgment p95=0.126 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.693 ms judgment p95=0.187 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=3.463 ms judgment p95=0.205 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=4.635 ms judgment p95=0.354 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=10.381 ms judgment p95=1.030 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=3.587 ms judgment p95=0.247 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=6.246 ms judgment p95=0.568 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=9.960 ms judgment p95=1.294 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=4.052 ms judgment p95=0.294 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=5.038 ms judgment p95=0.579 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=9.614 ms judgment p95=1.399 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=14.201 ms judgment p95=0.802 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=30.729 ms judgment p95=1.740 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=66.674 ms judgment p95=4.465 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=16.980 ms judgment p95=0.977 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=28.816 ms judgment p95=1.801 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=49.248 ms judgment p95=4.363 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=12.832 ms judgment p95=1.017 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=27.277 ms judgment p95=1.828 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=46.029 ms judgment p95=4.596 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac4-bench.log`。

**解析真实输出**

```text
$ tsx scripts/test-parsers.ts "--require-render" "--no-write"
== PARSE-11 解析回归矩阵（8 门真实课程 + 4 类畸形/大输入） ==
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
  [PPTX] computer-networks  pages=144 text=1106 img=115 formula= 0 tables= 2 vlm= 67 fail=0/144 partial=0(u=0/f=0) blank=0 bbox=1256/1256 parse=2306ms render=converted(mismatch=false, dev=0.00%, 12038ms)
  [PDF ] data-structures    pages=  6 text=   6 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/6 partial=0(u=0/f=0) blank=0 bbox=6/6 parse=386ms render=native_pdf
  [PDF ] linear-algebra     pages=116 text=3975 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/116 partial=0(u=0/f=0) blank=0 bbox=3975/3975 parse=1749ms render=native_pdf
  [PPTX] probability        pages= 39 text= 202 img= 93 formula= 0 tables= 0 vlm= 47 fail=0/39 partial=0(u=0/f=0) blank=0 bbox=295/295 parse=560ms render=converted(mismatch=false, dev=0.00%, 12454ms)
  [PPTX] microeconomics     pages= 12 text=  77 img= 16 formula= 0 tables= 0 vlm= 16 fail=0/12 partial=0(u=0/f=0) blank=0 bbox=93/93 parse=76ms render=converted(mismatch=false, dev=0.00%, 6868ms)
  [PPTX] physiology         pages= 13 text=  58 img=  7 formula= 0 tables= 0 vlm=  7 fail=0/13 partial=0(u=0/f=0) blank=0 bbox=65/65 parse=68ms render=converted(mismatch=false, dev=0.00%, 6832ms)
  [PDF ] jurisprudence      pages=130 text=4546 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/130 partial=0(u=0/f=0) blank=0 bbox=4546/4546 parse=980ms render=native_pdf
  [PDF ] modern-history     pages= 18 text= 483 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/18 partial=0(u=0/f=0) blank=0 bbox=483/483 parse=108ms render=native_pdf

== 畸形与大输入回归（4 例） ==
  PASS  bad_zip        命中结构化 415 拒绝 3/3（empty_zip:not_a_pptx, corrupt_zip:corrupt_zip, legacy_ppt:legacy_ppt）
  PASS  missing_rels   结构化 415 诊断（reason=missing_relationships）
  PASS  long_text      页数=5 总字符=110558 schema合法=true 失败页=0
  PASS  many_images    抽取图片=190 候选=190 实际VLM调用=120/120

汇总：8 门合计 478 页，失败页 0（最大逐课失败率 0.00% ≤ 10%），PPTX 坐标合法率 100.00%，PPTX 转换 4/4（失配 0，率=0.00%）

PARSE-11 门禁全部通过
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/ac4-parsers.log`。

**判定为 PASS。**

### 探针与隔离脚本完整原文

#### audit.mjs

```text
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const normalize = text => text.replace(/\r\n/g, '\n');
const workflow = normalize(readFileSync('.github/workflows/ci.yml', 'utf8'));
const jobs = text => text.split('\njobs:\n')[1].split(/^ {2}(?=[a-z][\w-]*:\s*$)/m).slice(1);
const mode = process.argv[2];
if (mode === 'ac1') {
  const project = JSON.parse(readFileSync('package.json', 'utf8'));
  const pnpm = JSON.parse(readFileSync('.tmp/workflow/ci-fix-qa/pnpm-package.json', 'utf8'));
  assert.equal(project.engines.node, '>=22.12.0 <23.0.0');
  assert.equal(project.packageManager, 'pnpm@11.1.3');
  assert.equal(pnpm.engines.node, '>=22.13');
  console.log(`project engines.node=${project.engines.node}; packageManager=${project.packageManager}; official pnpm engines.node=${pnpm.engines.node}`);
  const parsed = jobs(workflow);
  assert.equal(parsed.length, 3);
  for (const job of parsed) {
    const version = job.match(/node-version: ['"]?(\d+)\.(\d+)\.(\d+)/);
    assert(version);
    assert.equal(+version[1], 22);
    assert(+version[2] >= 13);
    assert(job.indexOf('actions/setup-node@') < job.indexOf('pnpm/action-setup@'));
    assert(job.indexOf('pnpm/action-setup@') < job.indexOf('pnpm install --frozen-lockfile'));
    assert.match(job, /cache: true/);
    console.log(`${job.split('\n')[0]} Node=${version.slice(1).join('.')} project-compatible=true pnpm-compatible=true order=Node<pnpm<install cache=true frozen-lockfile=true`);
  }
  for (const [file, ref, inputs] of [
    ['checkout', 'actions/checkout@v7.0.1', []],
    ['setup-node', 'actions/setup-node@v7.2.0', ['node-version']],
    ['action-setup', 'pnpm/action-setup@v6.1.1', ['cache', 'package_json_file']],
  ]) {
    const action = readFileSync(`.tmp/workflow/ci-fix-qa/${file}.action.yml`, 'utf8');
    const api = JSON.parse(readFileSync(`.tmp/workflow/ci-fix-qa/${file}.api.json`, 'utf8'));
    assert.match(action, /using:\s*['"]?node24/);
    assert(api.download_url.includes('/' + ref.split('@')[1] + '/action.yml'));
    for (const input of inputs) assert.match(action, new RegExp(`\\n  ${input}:`));
    console.log(`${ref} saved official definition=${api.download_url} action.yml runs.using=node24 inputs=${inputs.join(',') || '(workflow supplies none)'}`);
  }
  console.log('AC1 PASS');
}
if (mode === 'ac4') {
  const original = normalize(execFileSync('git', ['show', 'fb417132f15d711f983f796633b3d60b041c84a8:.github/workflows/ci.yml'], {encoding:'utf8'}));
  const before = jobs(original), after = jobs(workflow);
  assert.equal(before.length, after.length);
  for (let index = 0; index < before.length; index++) {
    const fromInstall = text => text.slice(text.indexOf('      - run: pnpm install'));
    assert.equal(fromInstall(after[index]), fromInstall(before[index]));
    console.log(`${after[index].split('\n')[0]} all original gates preserved byte-for-byte after install`);
    console.log(fromInstall(after[index]).trimEnd());
  }
  console.log('AC4 gate preservation PASS');
}
if (mode === 'additional') {
  const names = execFileSync('git', ['diff', '--name-only'], {encoding:'utf8'}).trim().split('\n').filter(Boolean);
  console.log(`tracked differences=${names.join(',')}`);
  assert(names.every(name => ['apps/web/vitest.config.ts', 'scripts/ci-runtime.test.ts', 'data/reports/engine-bench.json'].includes(name)));
  const candidate = readFileSync('apps/web/vitest.config.ts', 'utf8') + readFileSync('scripts/ci-runtime.test.ts', 'utf8');
  assert(!/(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(candidate));
  console.log('candidate secret-pattern hits=0');
  console.log('public schema/API/package export change files=0');
}
```

#### official-content.mjs

```text
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

for (const file of ['checkout', 'setup-node', 'action-setup']) {
  const action = readFileSync(`.tmp/workflow/ci-fix-qa/${file}.action.yml`);
  const api = JSON.parse(readFileSync(`.tmp/workflow/ci-fix-qa/${file}.api.json`, 'utf8'));
  const blob = createHash('sha1').update(`blob ${action.length}\0`).update(action).digest('hex');
  assert.equal(blob, api.sha);
  console.log(`${file} official content blob SHA1=${blob} matches saved API response`);
}
```

#### ac2.ps1

```text
$ErrorActionPreference = 'Stop'
Set-Location 'H:/ExamGraph'
$root = (Resolve-Path '.').Path
$backup = Join-Path $root '.tmp/workflow/ci-fix-qa2/dist-backup'
New-Item -ItemType Directory -Force -Path $backup | Out-Null
$moved = @()
try {
  foreach ($area in @('apps', 'packages')) {
    foreach ($workspace in Get-ChildItem -LiteralPath (Join-Path $root $area) -Directory) {
      $source = Join-Path $workspace.FullName 'dist'
      if (-not (Test-Path -LiteralPath $source)) { continue }
      $source = (Resolve-Path -LiteralPath $source).Path
      $destination = [System.IO.Path]::GetFullPath((Join-Path $backup "$area-$($workspace.Name)-dist"))
      if (-not $source.StartsWith($root + '\') -or -not $destination.StartsWith($backup + '\')) { throw 'Move target escaped intended workspace' }
      if (Test-Path -LiteralPath $destination) { throw "Backup exists: $destination" }
      Move-Item -LiteralPath $source -Destination $destination
      $moved += [pscustomobject]@{Source=$source; Destination=$destination}
      Write-Output "ISOLATED $source -> $destination"
    }
  }
  $remaining = @(Get-ChildItem -LiteralPath 'apps','packages' -Directory | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Directory -Filter dist })
  Write-Output "workspace_dist_before_test=$($remaining.Count)"
  if ($remaining.Count -ne 0) { throw 'Workspace dist remains' }
  $env:EXAMGRAPH_PG_TEST = '1'
  Write-Output 'COMMAND pnpm test'
  & pnpm test *> '.tmp/workflow/ci-fix-qa2/ac2-test.log'
  $testExit = $LASTEXITCODE
  Write-Output "pnpm_test_exit=$testExit"
  $testExit | Set-Content -LiteralPath '.tmp/workflow/ci-fix-qa2/ac2-test.exit' -Encoding utf8
} finally {
  foreach ($entry in $moved) {
    if (Test-Path -LiteralPath $entry.Source) { throw "Unexpected regenerated dist prevents restore: $($entry.Source)" }
    Move-Item -LiteralPath $entry.Destination -Destination $entry.Source
    Write-Output "RESTORED $($entry.Source)"
  }
  $restored = @(Get-ChildItem -LiteralPath 'apps','packages' -Directory | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Directory -Filter dist })
  Write-Output "workspace_dist_after_restore=$($restored.Count)"
}
exit $testExit
```

#### ac3.ps1

```text
$ErrorActionPreference = 'Stop'
Set-Location 'H:/ExamGraph'
$fixture = '.tmp/workflow/ci-fix-qa2/mutation'
New-Item -ItemType Directory -Force -Path "$fixture/scripts","$fixture/.github/workflows","$fixture/apps/web" | Out-Null
Copy-Item -LiteralPath 'scripts/ci-runtime.test.ts' -Destination "$fixture/scripts/ci-runtime.test.ts" -Force
Copy-Item -LiteralPath '.github/workflows/ci.yml' -Destination "$fixture/.github/workflows/ci.yml" -Force
Copy-Item -LiteralPath 'apps/web/vitest.config.ts' -Destination "$fixture/apps/web/vitest.config.ts" -Force
Copy-Item -LiteralPath 'vitest.shared.ts' -Destination "$fixture/vitest.shared.ts" -Force
'{"type":"module"}' | Set-Content -LiteralPath "$fixture/package.json" -Encoding utf8
@'
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const require = createRequire(pathToFileURL(process.cwd() + '/apps/web/package.json'));
const plugin = require.resolve('@vitejs/plugin-vue').replaceAll('\\', '/');
writeFileSync('.tmp/workflow/ci-fix-qa2/mutation/vitest.config.mjs', `export default { resolve: { alias: {'@vitejs/plugin-vue': ${JSON.stringify(plugin)}}}, test: { include: ['scripts/ci-runtime.test.ts'] } };\n`);
'@ | node --input-type=module
pnpm exec vitest run --root $fixture --config vitest.config.mjs *> '.tmp/workflow/ci-fix-qa2/ac3-positive.log'
$LASTEXITCODE | Set-Content -LiteralPath '.tmp/workflow/ci-fix-qa2/ac3-positive.exit' -Encoding utf8
$workflow = "$fixture/.github/workflows/ci.yml"
$original = Get-Content -LiteralPath $workflow -Raw -Encoding utf8
$original.Replace("node-version: '22.20.0'", "node-version: '22.12.0'") | Set-Content -LiteralPath $workflow -Encoding utf8
pnpm exec vitest run --root $fixture --config vitest.config.mjs *> '.tmp/workflow/ci-fix-qa2/ac3-node-mutation.log'
$LASTEXITCODE | Set-Content -LiteralPath '.tmp/workflow/ci-fix-qa2/ac3-node-mutation.exit' -Encoding utf8
Copy-Item -LiteralPath '.github/workflows/ci.yml' -Destination $workflow -Force
$web = "$fixture/apps/web/vitest.config.ts"
$original = Get-Content -LiteralPath $web -Raw -Encoding utf8
$original.Replace('  resolve: { alias: workspaceAlias },', '') | Set-Content -LiteralPath $web -Encoding utf8
pnpm exec vitest run --root $fixture --config vitest.config.mjs *> '.tmp/workflow/ci-fix-qa2/ac3-web-mutation.log'
$LASTEXITCODE | Set-Content -LiteralPath '.tmp/workflow/ci-fix-qa2/ac3-web-mutation.exit' -Encoding utf8
Copy-Item -LiteralPath 'apps/web/vitest.config.ts' -Destination $web -Force
pnpm exec vitest run --root $fixture --config vitest.config.mjs *> '.tmp/workflow/ci-fix-qa2/ac3-restored.log'
$LASTEXITCODE | Set-Content -LiteralPath '.tmp/workflow/ci-fix-qa2/ac3-restored.exit' -Encoding utf8
```


### 验收夹具初始错误与纠正

初始AC1探针误读保存件为release响应，实际保存件为contents API响应。已改为检查download_url并核对blob SHA1。初始变异副本依赖链接在临时目录下解析失败，已改为夹具专用绝对路径插件alias。对应初始输出保存在 .tmp/workflow/ci-fix-qa2/ac1-initial-probe-error.log 与 ac3-initial-fixture-error.log，正式证据使用修正后的独立执行结果。构造复现脚本时的一次PowerShell嵌套here-string解析错误由apply_patch写入脚本后重跑解决。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm verify | PASS | 下方独立完整输出，退出0，710条测试通过，含本地Postgres |
| ADR-3边界 | PASS | 同一verify输出扫描86文件0违规 |
| strict正反例 | PASS | 同一verify输出给出正例与4类错误探针 |
| 公开契约 | PASS | 候选仅Web测试配置及CI守卫，git diff路径核查未涉及schema/API/package exports |
| 密钥 | PASS | 候选文本常见凭据模式0命中，命令与原文见下方 |
| 基线冻结 | PASS | 最终3文件哈希与派工一致，dist全部恢复 |

### 独立完整门禁

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
```

**真实输出**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/db typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  20:01:58
packages/schema test:    Duration  295ms (import 59%, tests 26%, transform 11%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test$ vitest run
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  20:01:58
packages/docparse test:    Duration  1.22s (tests 48%, import 41%, transform 7%, worker 4%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  20:02:00
packages/media test:    Duration  196ms (import 51%, transform 22%, worker 18%, tests 8%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  20:01:59
apps/web test:    Duration  1.77s (environment 79%, import 16%, transform 2%, tests 2%, worker 1%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  20:01:58
packages/db test:    Duration  2.96s (tests 53%, import 45%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  20:01:58
packages/engine test:    Duration  42.98s (tests 96%, import 3%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  20:02:42
packages/eval test:    Duration  3.27s (tests 90%, import 7%, transform 2%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  22 passed (22)
packages/agent test:    Start at  20:02:42
packages/agent test:    Duration  3.34s (tests 89%, import 9%, transform 1%, worker 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797076966563,"pid":69956,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797076966568,"pid":69956,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":3.644399999999905,"msg":"request completed"}
apps/api test:  Test Files  8 passed (8)
apps/api test:       Tests  51 passed (51)
apps/api test:    Start at  20:02:45
apps/api test:    Duration  3.41s (tests 78%, import 20%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  12 passed (12)
      Tests  109 passed (109)
   Start at  20:02:49
   Duration  7.98s (tests 92%, import 6%, transform 1%)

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
.tmp/strict-HkXrbw/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-HkXrbw/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-HkXrbw/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-HkXrbw/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/verify.log`。

### 公开契约、密钥与改动范围

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa2/audit.mjs additional
```

**真实输出**

```text
warning: in the working copy of 'apps/web/vitest.config.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'data/reports/engine-bench.json', LF will be replaced by CRLF the next time Git touches it
tracked differences=apps/web/vitest.config.ts,data/reports/engine-bench.json,scripts/ci-runtime.test.ts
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
warning: in the working copy of 'scripts/ci-runtime.test.ts', LF will be replaced by CRLF the next time Git touches it
candidate secret-pattern hits=0
public schema/API/package export change files=0
```

退出码 `0`。原始日志 `.tmp/workflow/ci-fix-qa2/additional.log`。

此处schema行尾提示与既有导出测试的副作用一致，git diff --name-only实际列出的文件仅候选2文件与bench产物。独立验收方未手动编辑源码、断言或规格。测试本身的临时Schema变异与恢复遵循其既有afterEach逻辑。

### 最终候选哈希与工作区状态

**执行命令**

```powershell
Set-Location H:/ExamGraph
Get-FileHash -Algorithm SHA256 -LiteralPath 'apps/web/vitest.config.ts','scripts/ci-runtime.test.ts','.github/workflows/ci.yml' | Format-List
git status -sb
```

**真实输出**

```text

Algorithm : SHA256
Hash      : 223928A3036B498709232540A11082BB6ABC34AF2588C590468922F0EBEDA243
Path      : H:\ExamGraph\apps\web\vitest.config.ts

Algorithm : SHA256
Hash      : 6B2FB0657CDB2B6500E420A7B4D798321A950B33AFE514B5E43D96C968DCDBCC
Path      : H:\ExamGraph\scripts\ci-runtime.test.ts

Algorithm : SHA256
Hash      : 6F6EE57A06EC0CD5F9B090CA1AD02038F8BC3A0D72A0AA86C8208CA37B05FFDB
Path      : H:\ExamGraph\.github\workflows\ci.yml

## dev...origin/dev
 M apps/web/vitest.config.ts
 M data/reports/engine-bench.json
 M scripts/ci-runtime.test.ts
```

Get-FileHash与git status均退出0。以上为验收冻结时原始输出。随后父代理将bench生成物原样保存在 .tmp/workflow/ci-fix-qa2/engine-bench.json，并恢复 data/reports/engine-bench.json。两个源码候选哈希继续一致。

## 八、规格疑问

本轮无规格冲突。CI-FIX-01 属排期外维护范围，AC按本轮派工单验收。

## 九、结论摘要

CI-FIX-01 round2 判定PASS，四条AC及独立完整门禁全部通过。
无dist测试入口正常，9个dist已全部恢复。
两类变异分别触发守卫，恢复副本再次4条通过。
bench生成物已保存在指定临时日志目录，远端CI待父代理推送后核验。
