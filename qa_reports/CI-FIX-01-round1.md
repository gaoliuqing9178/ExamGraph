# 验收报告 · CI-FIX-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | CI-FIX-01 |
| feature_title | CI Node 与 Actions 运行时兼容性修复 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-12 / 排期外 CI 修复** |
| 报告生成时间 | 2026-12-12 19:51 Asia/Singapore |
| 代码基线 | HEAD fb417132f15d711f983f796633b3d60b041c84a8 加候选工作区变更，下列 SHA256 固定 |
| 验收方 | 独立子代理 ci_fix_qa |
| 判定 | **PASS** |

工作流 SHA256 为 6F6EE57A06EC0CD5F9B090CA1AD02038F8BC3A0D72A0AA86C8208CA37B05FFDB。
回归测试 SHA256 为 DE2972F3DA108B2254989B6ABEC45AA18DA885C41F4FBD9183D490183A8BD0DD。

## 二、验收结果

**总判定：PASS**

| AC | 判定 | 一句话说明 |
|----|------|------------|
| AC1 | PASS | 三个 job 均由 Node 22.12.0 升为 22.20.0，符合 pnpm 11.1.3 和项目 Node 22 范围 |
| AC2 | PASS | 三个官方发行版均经 GitHub API HTTP 200 验证，action.yml 使用 node24，所用 inputs 存在 |
| AC3 | PASS | 三 job 顺序、缓存、frozen lockfile 通过独立断言，安装后的原门禁逐字一致 |
| AC4 | PASS | 三条回归测试通过，临时 Node22.12 副本仅兼容性测试失败，恢复后再次三条通过 |

## 三、通过 / 失败原因

全部 AC 达成。AC1 期望三个 job 同时满足 pnpm 的 >=22.13 和项目 >=22.12.0 <23.0.0，实际版本均为 22.20.0，定位于 .github/workflows/ci.yml 的三个 node-version 字段。AC2 期望 Actions 使用 Node24，实际三个发布文件的 runs.using 均为 node24。AC3 期望既有门禁完整保留，实际每个 job 自 pnpm install 起的内容与 HEAD 完全相等。AC4 期望守卫识别旧版，实际唯一失败断言为 expected 12 to be greater than or equal to 13，定位 scripts/ci-runtime.test.ts 第20行。

本次判定对应本地候选基线和官方 action 定义。远端 GitHub Actions 执行结果由父代理提交推送后继续核验。

## 四、复现步骤

所有命令使用 PowerShell，从仓库根执行。完整探针源代码位于第六节，亦已保存到 .tmp/workflow/ci-fix-qa/audit.mjs。官方响应保存于同目录的 *.api.json、*.action.yml 和 pnpm-package.json。

```powershell
Set-Location H:/ExamGraph
node --version
pnpm --version
node .tmp/workflow/ci-fix-qa/audit.mjs ac1
node .tmp/workflow/ci-fix-qa/audit.mjs ac2
node .tmp/workflow/ci-fix-qa/audit.mjs ac3
pnpm exec vitest run scripts/ci-runtime.test.ts
$env:EXAMGRAPH_PG_TEST='1'
pnpm verify
pnpm schema:check
pnpm bench:engine
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice'
pnpm test:parsers --require-render --no-write
```

**复现稳定性** 本轮正例和临时副本恢复正例均通过。旧版 Node 变异稳定触发目标断言。

**最小复现数据** .github/workflows/ci.yml 与 scripts/ci-runtime.test.ts。解析附加检查使用项目现有8门课程夹具和现有 examgraph-libreoffice 容器。

## 五、解决方案

当前候选满足验收范围，采用 .github/workflows/ci.yml 三个 job 的 Node22.20.0、checkout v7.0.1、setup-node v7.2.0、pnpm/action-setup v6.1.1，并保留 scripts/ci-runtime.test.ts。项目 Node 最低版本和公开契约保持当前内容。回归风险为后续降回22.12或重新排列安装顺序，复跑 AC1 至 AC4 及 pnpm verify 可检测本轮覆盖项。父代理恢复 bench 生成的 data/reports/engine-bench.json 后保留本报告，继续提交和远端 CI 验证。

## 六、证据附录

### 独立探针完整源代码

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const current = readFileSync('.github/workflows/ci.yml','utf8').replace(/\r\n/g,'\n');
const original = execFileSync('git',['show','HEAD:.github/workflows/ci.yml'],{encoding:'utf8'});
const jobs = text => text.split('\njobs:\n')[1].split(/^ {2}(?=[a-z][\w-]*:\s*$)/m).slice(1);
const mode = process.argv[2];
if(mode === 'ac1') {
  const pkg = JSON.parse(readFileSync('package.json','utf8'));
  const pnpm = JSON.parse(readFileSync('.tmp/workflow/ci-fix-qa/pnpm-package.json','utf8'));
  console.log(`project engines.node=${pkg.engines.node}; packageManager=${pkg.packageManager}; pnpm engines.node=${pnpm.engines.node}`);
  assert.equal(pnpm.engines.node, '>=22.13');
  for(const [label,text] of [['OLD',original],['CURRENT',current]]) {
    assert.equal(jobs(text).length,3);
    for(const job of jobs(text)) {
      const version=job.match(/node-version: ['"]?(\d+)\.(\d+)\.(\d+)/);
      const pnpmCompatible=+version[1]>22 || (+version[1]===22 && +version[2]>=13);
      const projectCompatible=+version[1]===22 && +version[2]>=12;
      console.log(`${label} ${job.split('\n')[0]} Node=${version.slice(1).join('.')} pnpmCompatible=${pnpmCompatible} projectCompatible=${projectCompatible}`);
      assert.equal(pnpmCompatible,label==='CURRENT');
      assert.equal(projectCompatible,true);
    }
  }
}
if(mode === 'ac2') {
  for(const [name,ref] of [['checkout','actions/checkout@v7.0.1'],['setup-node','actions/setup-node@v7.2.0'],['action-setup','pnpm/action-setup@v6.1.1']]) {
    const action=readFileSync(`.tmp/workflow/ci-fix-qa/${name}.action.yml`,'utf8');
    assert.match(action,/using:\s*['"]?node24/);
    assert.match(action,new RegExp(name==='action-setup'?"name:.*[Pp]npm":name==='setup-node'?"name:.*[Nn]ode":"name:.*Checkout"));
    console.log(`${ref} verified action.yml uses node24`);
    if(name==='setup-node') {assert.match(action,/\n  node-version:/); console.log('setup-node input node-version exists');}
    if(name==='action-setup') {assert.match(action,/\n  cache:/);assert.match(action,/\n  version:/);console.log('pnpm/action-setup inputs cache and version exist');}
  }
}
if(mode === 'ac3') {
  const before=jobs(original), after=jobs(current);
  for(let index=0;index<3;index++) {
    const job=after[index],old=before[index];
    assert(job.indexOf('actions/setup-node@')<job.indexOf('pnpm/action-setup@'));
    assert(job.indexOf('pnpm/action-setup@')<job.indexOf('pnpm install --frozen-lockfile'));
    assert.match(job,/pnpm\/action-setup@v6.1.1\n        with:\n          cache: true/);
    assert.equal(job.slice(job.indexOf('      - run: pnpm install')),old.slice(old.indexOf('      - run: pnpm install')));
    console.log(`${job.split('\n')[0]} order=Node<pnpm<install; pnpm-cache=true; frozen-lockfile=true; original-gates-identical=true`);
    console.log(job.slice(job.indexOf('      - run: pnpm install')).trimEnd());
  }
}
```
### AC1

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa/audit.mjs ac1
```

**真实输出**

```text
project engines.node=>=22.12.0 <23.0.0; packageManager=pnpm@11.1.3; pnpm engines.node=>=22.13
OLD lint-and-typecheck: Node=22.12.0 pnpmCompatible=false projectCompatible=true
OLD test-and-bench: Node=22.12.0 pnpmCompatible=false projectCompatible=true
OLD test-parsers: Node=22.12.0 pnpmCompatible=false projectCompatible=true
CURRENT lint-and-typecheck: Node=22.20.0 pnpmCompatible=true projectCompatible=true
CURRENT test-and-bench: Node=22.20.0 pnpmCompatible=true projectCompatible=true
CURRENT test-parsers: Node=22.20.0 pnpmCompatible=true projectCompatible=true
```

退出码 `0`。

**判定** PASS。旧工作流三个 job 的 pnpmCompatible=false，新工作流均为 true，项目范围均为 true。pnpm11.1.3 engines 来源 https://registry.npmjs.org/pnpm/11.1.3 。

### AC2 官方发行版获取

**执行命令**

```powershell
Set-Location H:/ExamGraph
foreach ($entry in @(@{Name='checkout';Repo='actions/checkout';Tag='v7.0.1'},@{Name='setup-node';Repo='actions/setup-node';Tag='v7.2.0'},@{Name='action-setup';Repo='pnpm/action-setup';Tag='v6.1.1'})) {
  $url="https://api.github.com/repos/$($entry.Repo)/contents/action.yml?ref=$($entry.Tag)"
  $result=curl.exe -fsSL --max-time 15 -w 'HTTP=%{http_code}' $url -o ".tmp/workflow/ci-fix-qa/$($entry.Name).api.json"
  "$url $result curl_exit=$LASTEXITCODE"
  $data=Get-Content -LiteralPath ".tmp/workflow/ci-fix-qa/$($entry.Name).api.json" -Raw -Encoding utf8 | ConvertFrom-Json
  [IO.File]::WriteAllBytes((Join-Path (Resolve-Path '.tmp/workflow/ci-fix-qa') "$($entry.Name).action.yml"), [Convert]::FromBase64String($data.content))
  "name=$($data.name) git_blob_sha=$($data.sha)"
}
```

**真实输出**

```text
https://api.github.com/repos/actions/checkout/contents/action.yml?ref=v7.0.1 HTTP=200 curl_exit=0
name=action.yml git_blob_sha=5b0524f730db83f9513c18ab31a6c086c7239076
https://api.github.com/repos/actions/setup-node/contents/action.yml?ref=v7.2.0 HTTP=200 curl_exit=0
name=action.yml git_blob_sha=e2ae3a3eec76a14026a8777df48acdaa5e9c1ff6
https://api.github.com/repos/pnpm/action-setup/contents/action.yml?ref=v6.1.1 HTTP=200 curl_exit=0
name=action.yml git_blob_sha=1e37115e0c7decc8687e296fc59086ecf4fcffaa
```

退出码 `0`。

### AC2 运行时及输入核对

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa/audit.mjs ac2
```

**真实输出**

```text
actions/checkout@v7.0.1 verified action.yml uses node24
actions/setup-node@v7.2.0 verified action.yml uses node24
setup-node input node-version exists
pnpm/action-setup@v6.1.1 verified action.yml uses node24
pnpm/action-setup inputs cache and version exist
```

退出码 `0`。

**判定** PASS。三个使用的官方发行版存在，runs.using 均为 node24。pnpm/action-setup 的 cache_dependency_path 默认 pnpm-lock.yaml，package_json_file 默认 package.json。所用 node-version、cache 输入存在。早先 raw 请求遇到连接重置和超时，改用官方 API 成功。

### AC3

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa/audit.mjs ac3
```

**真实输出**

```text
lint-and-typecheck: order=Node<pnpm<install; pnpm-cache=true; frozen-lockfile=true; original-gates-identical=true
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm schema:check
      - run: pnpm check:boundaries
      - run: pnpm check:strict
      - run: pnpm check:strict --negative
test-and-bench: order=Node<pnpm<install; pnpm-cache=true; frozen-lockfile=true; original-gates-identical=true
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
      - name: Enforce schedule and judgment performance thresholds
        run: pnpm bench:engine
test-parsers: order=Node<pnpm<install; pnpm-cache=true; frozen-lockfile=true; original-gates-identical=true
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
```

退出码 `0`。

**判定** PASS。逐 job 检查 Node<pnpm<install、pnpm cache=true、frozen lockfile，并断言原有门禁字节相等。

### AC4 正例

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm exec vitest run scripts/ci-runtime.test.ts
```

**真实输出**

```text

 RUN  v5.1.2 H:/ExamGraph


 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  19:46:17
   Duration  155ms (import 51%, transform 19%, worker 16%, tests 13%, environment 1%)
```

退出码 `0`。

### AC4 Node22.12 变异

**执行命令**

```powershell
Set-Location H:/ExamGraph
New-Item -ItemType Directory -Force -Path '.tmp/workflow/ci-fix-qa/mutation/scripts','.tmp/workflow/ci-fix-qa/mutation/.github/workflows' | Out-Null
Copy-Item -LiteralPath 'scripts/ci-runtime.test.ts' -Destination '.tmp/workflow/ci-fix-qa/mutation/scripts/ci-runtime.test.ts'
Copy-Item -LiteralPath '.github/workflows/ci.yml' -Destination '.tmp/workflow/ci-fix-qa/mutation/.github/workflows/ci.yml'
"export default { test: { include: ['scripts/ci-runtime.test.ts'] } };" | Set-Content -LiteralPath '.tmp/workflow/ci-fix-qa/mutation/vitest.config.mjs' -Encoding utf8
$path = '.tmp/workflow/ci-fix-qa/mutation/.github/workflows/ci.yml'
$text = Get-Content -LiteralPath $path -Raw -Encoding utf8
$text.Replace("node-version: '22.20.0'", "node-version: '22.12.0'") | Set-Content -LiteralPath $path -Encoding utf8
pnpm exec vitest run --root .tmp/workflow/ci-fix-qa/mutation --config vitest.config.mjs
```

**真实输出**

```text

 RUN  v5.1.2 H:/ExamGraph/.tmp/workflow/ci-fix-qa/mutation

 ❯ scripts/ci-runtime.test.ts (3 tests | 1 failed) 5ms
   ❯ CI runtime compatibility (3)
     × 三个 job 使用兼容 pnpm 11 的 Node 22 LTS 4ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  scripts/ci-runtime.test.ts > CI runtime compatibility > 三个 job 使用兼容 pnpm 11 的 Node 22 LTS
AssertionError: expected 12 to be greater than or equal to 13
 ❯ scripts/ci-runtime.test.ts:20:35
     18|       expect(version, job.split('\n')[0]).not.toBeNull();
     19|       expect(Number(version![1])).toBe(22);
     20|       expect(Number(version![2])).toBeGreaterThanOrEqual(13);
       |                                   ^
     21|     }
     22|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Start at  19:47:29
   Duration  201ms (import 48%, transform 35%, tests 9%, worker 8%)
```

退出码 `1`。

### AC4 临时副本恢复

**执行命令**

```powershell
Set-Location H:/ExamGraph
Copy-Item -LiteralPath .github/workflows/ci.yml -Destination .tmp/workflow/ci-fix-qa/mutation/.github/workflows/ci.yml -Force
pnpm exec vitest run --root .tmp/workflow/ci-fix-qa/mutation --config vitest.config.mjs
```

**真实输出**

```text

 RUN  v5.1.2 H:/ExamGraph/.tmp/workflow/ci-fix-qa/mutation


 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  19:47:30
   Duration  151ms (import 53%, transform 17%, worker 16%, tests 14%, environment 1%)
```

退出码 `0`。

**判定** PASS。变异失败来自 Node 次版本断言，其余两条通过。恢复副本后3条通过，仓库源码与测试断言未修改。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| pnpm verify | PASS | 下方完整原文，退出0，709条测试通过，包含Postgres测试 |
| schema:check | PASS | 32个schema一致，退出0 |
| bench:engine | PASS | 27组，每组100样本，退出0 |
| test:parsers | PASS | 478页、4例畸形与大输入、PPTX渲染4/4，退出0 |
| 公开契约和密钥 | PASS | 仅CI与回归测试候选变化，无公开契约变更，候选文本密钥模式命中0 |
| 源码冻结 | PASS | 候选两个hash与派工一致，验收方只写临时目录和本报告 |

### verify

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
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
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
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  19:43:30
packages/schema test:    Duration  279ms (import 58%, tests 25%, transform 13%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  19:43:31
packages/docparse test:    Duration  1.06s (tests 48%, import 41%, transform 6%, worker 4%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  19:43:32
packages/media test:    Duration  170ms (import 51%, transform 25%, worker 15%, tests 8%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  19:43:31
apps/web test:    Duration  1.50s (environment 81%, import 15%, transform 2%, tests 2%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  19:43:31
packages/db test:    Duration  2.64s (tests 50%, import 48%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  19:43:31
packages/engine test:    Duration  48.35s (tests 97%, import 2%, transform 1%)
packages/engine test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  19:44:20
packages/eval test:    Duration  2.84s (tests 91%, import 7%, transform 2%, worker 1%)
packages/eval test: Done
packages/agent test:  Test Files  4 passed (4)
packages/agent test:       Tests  22 passed (22)
packages/agent test:    Start at  19:44:20
packages/agent test:    Duration  3.26s (tests 91%, import 7%, transform 1%)
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797075864286,"pid":95940,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797075864289,"pid":95940,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.679399999999987,"msg":"request completed"}
apps/api test:  Test Files  8 passed (8)
apps/api test:       Tests  51 passed (51)
apps/api test:    Start at  19:44:23
apps/api test:    Duration  3.16s (tests 80%, import 17%, transform 2%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  12 passed (12)
      Tests  108 passed (108)
   Start at  19:44:27
   Duration  7.03s (tests 94%, import 5%, transform 1%)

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
.tmp/strict-nA3cAC/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-nA3cAC/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-nA3cAC/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-nA3cAC/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

退出码 `0`。

### schema

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm schema:check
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
```

退出码 `0`。

### bench

**执行命令**

```powershell
Set-Location H:/ExamGraph
pnpm bench:engine
```

**真实输出**

```text
$ pnpm --filter @examgraph/engine bench
$ tsx bench/run.ts
Report saved to H:\ExamGraph\data\reports\engine-bench.json
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.412 ms judgment p95=0.075 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.326 ms judgment p95=0.122 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.831 ms judgment p95=0.231 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.911 ms judgment p95=0.049 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.114 ms judgment p95=0.099 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.472 ms judgment p95=0.184 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.971 ms judgment p95=0.040 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=1.038 ms judgment p95=0.091 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.511 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.490 ms judgment p95=0.122 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.872 ms judgment p95=0.264 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=10.187 ms judgment p95=0.998 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=3.463 ms judgment p95=0.218 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=4.556 ms judgment p95=0.390 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=9.566 ms judgment p95=1.088 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=4.269 ms judgment p95=0.265 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=5.124 ms judgment p95=0.579 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=9.609 ms judgment p95=1.323 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=14.924 ms judgment p95=0.806 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=27.608 ms judgment p95=1.632 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=61.777 ms judgment p95=4.491 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=23.264 ms judgment p95=1.183 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=29.566 ms judgment p95=1.733 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=46.566 ms judgment p95=4.354 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=12.766 ms judgment p95=0.860 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=26.529 ms judgment p95=1.803 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=48.665 ms judgment p95=4.697 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

退出码 `0`。

### parsers

**执行命令**

```powershell
Set-Location H:/ExamGraph
$env:LIBREOFFICE_CONTAINER='examgraph-libreoffice'
pnpm test:parsers --require-render --no-write
```

**真实输出**

```text
$ tsx scripts/test-parsers.ts "--require-render" "--no-write"
== PARSE-11 解析回归矩阵（8 门真实课程 + 4 类畸形/大输入） ==
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
  [PPTX] computer-networks  pages=144 text=1106 img=115 formula= 0 tables= 2 vlm= 67 fail=0/144 partial=0(u=0/f=0) blank=0 bbox=1256/1256 parse=2251ms render=converted(mismatch=false, dev=0.00%, 10924ms)
  [PDF ] data-structures    pages=  6 text=   6 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/6 partial=0(u=0/f=0) blank=0 bbox=6/6 parse=399ms render=native_pdf
  [PDF ] linear-algebra     pages=116 text=3975 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/116 partial=0(u=0/f=0) blank=0 bbox=3975/3975 parse=1676ms render=native_pdf
  [PPTX] probability        pages= 39 text= 202 img= 93 formula= 0 tables= 0 vlm= 47 fail=0/39 partial=0(u=0/f=0) blank=0 bbox=295/295 parse=503ms render=converted(mismatch=false, dev=0.00%, 11503ms)
  [PPTX] microeconomics     pages= 12 text=  77 img= 16 formula= 0 tables= 0 vlm= 16 fail=0/12 partial=0(u=0/f=0) blank=0 bbox=93/93 parse=134ms render=converted(mismatch=false, dev=0.00%, 6557ms)
  [PPTX] physiology         pages= 13 text=  58 img=  7 formula= 0 tables= 0 vlm=  7 fail=0/13 partial=0(u=0/f=0) blank=0 bbox=65/65 parse=64ms render=converted(mismatch=false, dev=0.00%, 6492ms)
  [PDF ] jurisprudence      pages=130 text=4546 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/130 partial=0(u=0/f=0) blank=0 bbox=4546/4546 parse=929ms render=native_pdf
  [PDF ] modern-history     pages= 18 text= 483 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/18 partial=0(u=0/f=0) blank=0 bbox=483/483 parse=108ms render=native_pdf

== 畸形与大输入回归（4 例） ==
  PASS  bad_zip        命中结构化 415 拒绝 3/3（empty_zip:not_a_pptx, corrupt_zip:corrupt_zip, legacy_ppt:legacy_ppt）
  PASS  missing_rels   结构化 415 诊断（reason=missing_relationships）
  PASS  long_text      页数=5 总字符=110558 schema合法=true 失败页=0
  PASS  many_images    抽取图片=190 候选=190 实际VLM调用=120/120

汇总：8 门合计 478 页，失败页 0（最大逐课失败率 0.00% ≤ 10%），PPTX 坐标合法率 100.00%，PPTX 转换 4/4（失配 0，率=0.00%）

PARSE-11 门禁全部通过
```

退出码 `0`。

### additional

**执行命令**

```powershell
Set-Location H:/ExamGraph
node .tmp/workflow/ci-fix-qa/additional.mjs
```

**真实输出**

```text
warning: in the working copy of '.github/workflows/ci.yml', LF will be replaced by CRLF the next time Git touches it
tracked differences=.github/workflows/ci.yml
candidate files secret-pattern hits=0
public contract changes=0 (tracked source difference is ci.yml only; generated benchmark report produced by authorized command)
```

退出码 `0`。

附加检查探针完整源代码

```javascript
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const diff=execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim().split('\n');
console.log(`tracked differences=${diff.join(', ')}`);
assert(diff.every(path=>['.github/workflows/ci.yml','data/reports/engine-bench.json'].includes(path)));
const text=readFileSync('.github/workflows/ci.yml','utf8')+readFileSync('scripts/ci-runtime.test.ts','utf8');
const secret=/(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(text);
assert.equal(secret,false);
console.log('candidate files secret-pattern hits=0');
console.log('public contract changes=0 (tracked source difference is ci.yml only; generated benchmark report produced by authorized command)');
```
最终候选hash复核原文

```text

Algorithm : SHA256
Hash      : 6F6EE57A06EC0CD5F9B090CA1AD02038F8BC3A0D72A0AA86C8208CA37B05FFDB
Path      : H:\ExamGraph\.github\workflows\ci.yml

Algorithm : SHA256
Hash      : DE2972F3DA108B2254989B6ABEC45AA18DA885C41F4FBD9183D490183A8BD0DD
Path      : H:\ExamGraph\scripts\ci-runtime.test.ts
```
## 八、规格疑问

本轮没有规格冲突。CI-FIX-01 属排期外维护范围，不增加产品69项。

## 九、结论摘要

CI-FIX-01 round1 判定 PASS，AC1至AC4及独立全量、schema、性能、解析门禁全部通过。
Node22.12变异按预期失败，恢复临时副本后通过。
远端CI运行由父代理在提交推送后核实。
