# 验收报告 · INFRA-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | INFRA-01 |
| feature_title | Monorepo 八工作区与 strict/边界检查（pnpm workspaces + TypeScript strict + ADR-3 包边界机器检查） |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10（T1）** |
| 报告生成时间 | 2026-12-10 13:18 |
| 代码基线 | `a8aea80`（分支 `dev`，工作树 `h:\ExamGraph`；验收开始时 `git status --porcelain` 为空，源码/断言/规格未改动；本报告为新增未跟踪文件） |
| 验收方 | 独立验收子代理（qa-infra-round1，未参与实现） |
| 判定 | **BLOCKED**（三条 AC 均 PASS；批次附加检查 `pnpm verify` 因环境污染在 lint 阶段无法执行完，见 §三） |

## 二、验收结果

**总判定：`BLOCKED`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `pnpm -r list --depth -1` 列出八个基础包另加 `@examgraph/db` 共 9 个 workspace 包；`pnpm -r build` 按拓扑顺序（schema 先于其余）全部构建成功、退出码 0，各包 `dist` 产物存在（§六 AC1）。 |
| AC2 | PASS | `pnpm typecheck` 退出码 0；`pnpm check:strict --negative` 四个隔离探针分别命中 TS7006 / TS18047 / TS2532 / TS2375，四次均 PASS（§六 AC2）。 |
| AC3 | PASS | `pnpm check:boundaries` 扫描 43 个源文件 0 处违规；`--self-test` 六类违规夹具全部命中；`--inject schema` 在 `packages/schema/src` 植入 `node:fs` 后被检出并自动删除（§六 AC3）。 |
| 批次附加检查 `pnpm verify` | BLOCKED | `pnpm verify` 在第一步 `pnpm lint` 失败（218 errors，全部为 `multiple candidate TSConfigRootDirs`），根因是仓库内存在非本批、未跟踪的 `.worktrees/parse-05-10` 目录；排除该目录后 lint 退出码 0，typecheck/test/boundaries/strict 正反例全部退出码 0（§七）。 |

> 总判定规则说明：AC1–AC3 全部 PASS；但批次附加检查中 `pnpm verify` 这一条无法在本机按原命令完成（执行环境被非本批产物污染，且派工单禁止我触碰该目录），按 `qa_template.md` §3.2「因环境不可用而无法执行 → BLOCKED」判为 BLOCKED，不以 PASS 处置。

## 三、通过 / 失败原因

- **AC1 / AC2 / AC3：全部达成。** 证据见 §六，每条 AC 均为验收方亲自执行的命令与原文输出。
- **阻塞点（仅影响批次附加检查 `pnpm verify`，不影响三条 AC）：**
  - **期望**：`pnpm verify`（= `pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative`）六阶段全部退出码 0。
  - **实际**：第一阶段 `eslint .` 报 218 个 error 后退出码 1，全部错误形如
    `0:0  error  Parsing error: No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present: - H:\ExamGraph - H:\ExamGraph\.worktrees\parse-05-10`
    （原文见 §七）。`tsc`/`vitest` 无法被执行到。
  - **定位**：`h:\ExamGraph\eslint.config.js:9-19` 的 `ignores` 只含 `**/node_modules/**`、`**/dist/**`、`**/coverage/**`、`**/.tmp/**`、`qa_reports/**`、`.github/**`、`pnpm-lock.yaml`，未忽略 `.worktrees/**`；且 `typescript-eslint` 的 `parserOptions.tsconfigRootDir` 未显式设置，一旦仓库内出现第二个 tsconfig 根就整体解析失败。
  - **触发物**：`H:\ExamGraph\.worktrees\parse-05-10`（LastWriteTime 2026-12-10 13:15），由 `.git/info/exclude:7:/.worktrees/` 本地排除（**不在 `.gitignore`、不在基线提交内**），属另一开发任务的 worktree；派工单明确禁止进入/修改该目录，因此我未删除、未改动。
  - **排除手段**：`pnpm exec eslint . --ignore-pattern ".worktrees/**"` 退出码 0（无任何输出）；随后 `pnpm typecheck`、`pnpm test`、`pnpm check:boundaries`、`pnpm check:strict`、`pnpm check:strict --negative` 全部退出码 0（§七）。即：**排除该非本批目录后，`pnpm verify` 的六阶段等价链路全绿**。
  - **与基线的关系**：该目录不在 `a8aea80` 中，`git status --porcelain` 为空；在干净工作树（不含 `.worktrees/`）上不会复现。故这不是本 feature 代码缺陷，而是「仓库内嵌 worktree」这一开发布局与 eslint 配置的冲突。
  - **严重级别**：P1——不影响产品代码与三条 AC，但会阻断本批及后续**所有** feature 的送验前置 `pnpm verify`，必须由父 Agent 决策处置。

## 四、复现步骤

> 环境：Windows 11 + PowerShell 7、Node v22.20.0、pnpm 11.1.3、Docker 客户端 29.7.2（daemon 未运行，不影响本 feature）。所有命令工作目录 `h:\ExamGraph`。

```powershell
cd h:\ExamGraph
git rev-parse HEAD                     # 期望 a8aea8080d9233d599fa7bcbc65b05e9fb763b15
git status --porcelain                 # 期望无输出（干净）

# AC1
pnpm -r list --depth -1
pnpm -r build
echo "EXITCODE=$LASTEXITCODE"          # 期望 0

# AC2
pnpm typecheck
echo "EXITCODE=$LASTEXITCODE"          # 期望 0
pnpm check:strict
echo "EXITCODE=$LASTEXITCODE"          # 期望 0
pnpm check:strict --negative
echo "EXITCODE=$LASTEXITCODE"          # 期望 0，四行 PASS

# AC3
pnpm check:boundaries
echo "EXITCODE=$LASTEXITCODE"          # 期望 0，0 处违规
pnpm exec tsx scripts/check-boundaries.ts --self-test
echo "EXITCODE=$LASTEXITCODE"          # 期望 0，六行 PASS
pnpm exec tsx scripts/check-boundaries.ts --inject schema
echo "EXITCODE=$LASTEXITCODE"          # 期望 0，检出 1 处 node:fs

# 批次附加检查（BLOCKED 复现）
pnpm verify                            # 在本机因 .worktrees/parse-05-10 于 lint 阶段失败
pnpm exec eslint . --ignore-pattern ".worktrees/**"
echo "EXITCODE=$LASTEXITCODE"          # 期望 0（证明失败只来自该目录）
```

**复现稳定性**：AC1–AC3 每次必现（各执行 2 次，结果一致）；`pnpm verify` 的 lint 失败在 `.worktrees/parse-05-10` 存在时必现。

**最小复现数据**：`H:\ExamGraph\.worktrees\parse-05-10`（未跟踪、本地 exclude 的嵌套 worktree）。不需要任何业务夹具。

## 五、解决方案

**方案 A（推荐，零代码改动）**
- 动作：由父 Agent 把 `.worktrees/parse-05-10` 移出仓库目录（例如移到 `H:\ExamGraph-worktrees\`，与派工单所述 `engine-01` 同处），或确认该 worktree 已完成后删除。
- 复查：`git status --porcelain` 为空 → `pnpm verify` 应六阶段全绿。
- 回归风险：无（不动源码、不动断言）。若该 worktree 仍在使用，迁移需对应 agent 用 `git worktree move` 重新登记。

**方案 B（配置层加固，需父 Agent 决定是否提交）**
- 改动文件：`h:\ExamGraph\eslint.config.js`
- 改动内容：在 `ignores` 数组追加 `'**/.worktrees/**'`；并给 TS 规则块的 `languageOptions.parserOptions` 增加 `tsconfigRootDir: import.meta.dirname`，彻底消除「多个候选 TSConfigRootDir」解析错误。
- 回归风险：改的是 lint 配置，不影响运行时；需重跑 `pnpm lint` 与 `pnpm verify`。若项目约定 worktree 一律放仓库外，则方案 A 足够，方案 B 可选。

**验收复跑清单**
- 仅需重跑批次附加检查 `pnpm verify`；AC1–AC3 已 PASS 且不受影响（若采用方案 B 改了 `eslint.config.js`，需重跑 `pnpm lint` 与 `pnpm check:boundaries`）。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd h:\ExamGraph && pnpm -r list --depth -1
```

**真实输出**

```text
examgraph@0.1.0 H:\ExamGraph (PRIVATE)

@examgraph/api@0.1.0 H:\ExamGraph\apps\api (PRIVATE)

@examgraph/web@0.1.0 H:\ExamGraph\apps\web (PRIVATE)

@examgraph/agent@0.1.0 H:\ExamGraph\packages\agent (PRIVATE)

@examgraph/db@0.1.0 H:\ExamGraph\packages\db (PRIVATE)

@examgraph/docparse@0.1.0 H:\ExamGraph\packages\docparse (PRIVATE)

@examgraph/engine@0.1.0 H:\ExamGraph\packages\engine (PRIVATE)

@examgraph/eval@0.1.0 H:\ExamGraph\packages\eval (PRIVATE)

@examgraph/media@0.1.0 H:\ExamGraph\packages\media (PRIVATE)

@examgraph/schema@0.1.0 H:\ExamGraph\packages\schema (PRIVATE)
```

`@examgraph/{schema,engine,docparse,agent,media,eval}` + `apps/{web,api}` 为 §2.4 的八个基础工作区；`@examgraph/db` 为 DB-01 交付后新增，按 AC1 说明同样参与全仓构建。

**执行命令**

```powershell
cd h:\ExamGraph && pnpm -r build 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
Scope: 9 of 10 workspace projects
packages/schema build$ tsup
packages/schema build: CLI Building entry: src/index.ts
packages/schema build: CLI Using tsconfig: tsconfig.json
packages/schema build: CLI tsup v9.0.0
packages/schema build: CLI Using tsup config: H:\ExamGraph\packages\schema\tsup.config.ts
packages/schema build: CLI Target: node22
packages/schema build: CLI Cleaning output folder
packages/schema build: ESM Build start
packages/schema build: ESM dist\index.js    23.53 KB
packages/schema build: ESM dist\index.js.map 60.98 KB
packages/schema build: ESM ⚡️ Build success in 91ms
packages/schema build: DTS Build start
packages/schema build: DTS ⚡️ Build success in 2401ms
packages/schema build: DTS dist\index.d.ts 49.74 KB
packages/schema build: Done
apps/web build$ vite build
packages/engine build$ tsup
packages/docparse build$ tsup
packages/db build$ tsup
packages/engine build: CLI Building entry: src/index.ts
packages/docparse build: CLI Building entry: src/index.ts, src/testing/fixtures.ts, src/testing/pptx-builder.ts
packages/engine build: CLI Using tsconfig: tsconfig.json
packages/engine build: CLI tsup v9.0.0
packages/engine build: CLI Using tsup config: H:\ExamGraph\packages\engine\tsup.config.ts
packages/docparse build: CLI Using tsconfig: tsconfig.json
packages/docparse build: CLI tsup v9.0.0
packages/docparse build: CLI Using tsup config: H:\ExamGraph\packages\docparse\tsup.config.ts
packages/engine build: CLI Target: node22
packages/docparse build: CLI Target: node22
packages/engine build: CLI Cleaning output folder
packages/docparse build: CLI Cleaning output folder
packages/engine build: ESM Build start
packages/docparse build: ESM Build start
packages/db build: CLI Building entry: src/index.ts
packages/db build: CLI Using tsconfig: tsconfig.json
packages/db build: CLI tsup v9.0.0
packages/db build: CLI Using tsup config: H:\ExamGraph\packages\db\tsup.config.ts
packages/db build: CLI Target: node22
packages/engine build: ESM dist\index.js    153.00 B
packages/engine build: ESM dist\index.js.map 290.00 B
packages/engine build: ESM ⚡️ Build success in 43ms
packages/db build: CLI Cleaning output folder
packages/db build: ESM Build start
packages/db build: ESM dist\index.js    9.77 KB
packages/db build: ESM dist\index.js.map 23.41 KB
packages/db build: ESM ⚡️ Build success in 82ms
packages/docparse build: ESM dist\testing\pptx-builder.js    165.00 B
packages/docparse build: ESM dist\chunk-HG5RSNQR.js          23.65 KB
packages/docparse build: ESM dist\testing\fixtures.js        5.77 KB
packages/docparse build: ESM dist\testing\pptx-builder.js.map 76.00 B
packages/docparse build: ESM dist\chunk-HG5RSNQR.js.map      44.82 KB
packages/docparse build: ESM dist\index.js                   44.06 KB
packages/docparse build: ESM dist\testing\fixtures.js.map    8.30 KB
packages/docparse build: ESM dist\index.js.map               116.88 KB
packages/docparse build: ESM ⚡️ Build success in 234ms
packages/engine build: DTS Build start
packages/docparse build: DTS Build start
packages/db build: DTS Build start
packages/engine build: DTS ⚡️ Build success in 1793ms
packages/engine build: DTS dist\index.d.ts 175.00 B
packages/engine build: Done
packages/media build$ tsup
apps/web build: vite v8.4.1 building client environment for production...
apps/web build: transforming...
apps/web build: ✓ 134 modules transformed.
packages/media build: CLI Building entry: src/index.ts
packages/media build: CLI Using tsconfig: tsconfig.json
packages/media build: CLI tsup v9.0.0
packages/media build: CLI Using tsup config: H:\ExamGraph\packages\media\tsup.config.ts
packages/media build: CLI Target: node22
packages/media build: CLI Cleaning output folder
packages/media build: ESM Build start
packages/media build: ESM dist\index.js    150.00 B
packages/media build: ESM dist\index.js.map 300.00 B
packages/media build: ESM ⚡️ Build success in 48ms
apps/web build: rendering chunks...
apps/web build: computing gzip size...
apps/web build: dist/index.html                   0.40 kB │ gzip:  0.29 kB
apps/web build: dist/assets/index-BTWhct12.css    0.20 kB │ gzip:  0.17 kB
apps/web build: dist/assets/index-BaBv-3zI.js   191.74 kB │ gzip: 64.11 kB
apps/web build: ✓ built in 1.06s
apps/web build: Done
packages/media build: DTS Build start
packages/docparse build: DTS ⚡️ Build success in 3790ms
packages/docparse build: DTS dist\index.d.ts               8.68 KB
packages/docparse build: DTS dist\testing\fixtures.d.ts    1.28 KB
packages/docparse build: DTS dist\testing\pptx-builder.d.ts 2.72 KB
packages/docparse build: Done
packages/media build: DTS ⚡️ Build success in 1603ms
packages/media build: DTS dist\index.d.ts 184.00 B
packages/media build: Done
packages/db build: DTS ⚡️ Build success in 5903ms
packages/db build: DTS dist\index.d.ts 80.18 KB
packages/db build: Done
packages/agent build$ tsup
packages/eval build$ tsup
packages/eval build: CLI Building entry: src/index.ts
packages/eval build: CLI Using tsconfig: tsconfig.json
packages/eval build: CLI tsup v9.0.0
packages/eval build: CLI Using tsup config: H:\ExamGraph\packages\eval\tsup.config.ts
packages/agent build: CLI Building entry: src/index.ts
packages/agent build: CLI Using tsconfig: tsconfig.json
packages/agent build: CLI tsup v9.0.0
packages/agent build: CLI Using tsup config: H:\ExamGraph\packages\agent\tsup.config.ts
packages/eval build: CLI Target: node22
packages/agent build: CLI Target: node22
packages/eval build: CLI Cleaning output folder
packages/agent build: CLI Cleaning output folder
packages/eval build: ESM Build start
packages/agent build: ESM Build start
packages/eval build: ESM dist\index.js    147.00 B
packages/eval build: ESM dist\index.js.map 285.00 B
packages/eval build: ESM ⚡️ Build success in 42ms
packages/agent build: ESM dist\index.js    150.00 B
packages/agent build: ESM dist\index.js.map 291.00 B
packages/agent build: ESM ⚡️ Build success in 44ms
packages/agent build: DTS Build start
packages/eval build: DTS Build start
packages/agent build: DTS ⚡️ Build success in 1605ms
packages/agent build: DTS dist\index.d.ts 175.00 B
packages/eval build: DTS ⚡️ Build success in 1613ms
packages/eval build: DTS dist\index.d.ts 169.00 B
packages/agent build: Done
packages/eval build: Done
apps/api build$ tsup
apps/api build: CLI Building entry: src/server.ts
apps/api build: CLI Using tsconfig: tsconfig.json
apps/api build: CLI tsup v9.0.0
apps/api build: CLI Using tsup config: H:\ExamGraph\apps\api\tsup.config.ts
apps/api build: CLI Target: node22
apps/api build: CLI Cleaning output folder
apps/api build: ESM Build start
apps/api build: ESM dist\server.js    917.00 B
apps/api build: ESM dist\server.js.map 1.88 KB
apps/api build: ESM ⚡️ Build success in 24ms
apps/api build: DTS Build start
apps/api build: DTS ⚡️ Build success in 2864ms
apps/api build: DTS dist\server.d.ts 679.00 B
apps/api build: Done
EXITCODE=0
```

构建按拓扑先后执行：`packages/schema` 先完成，随后并行构建依赖它的 `engine/docparse/db/web`，再构建 `media/agent/eval`，最后 `apps/api`；退出码 0。

> 说明：上面这段为 `pnpm -r build` 的原样输出，仅去除了 ANSI 颜色控制码（原文形如 `[34mCLI[39m`），去码后的文本、顺序、数值与原文逐字一致。

**构建产物与包元数据核查（同一基线的独立命令）**

```powershell
cd h:\ExamGraph
Get-ChildItem packages\*\dist\index.js, apps\api\dist\server.js, apps\web\dist\index.html | Select-Object FullName,Length
```

```text
FullName                                     Length
--------                                     ------
H:\ExamGraph\packages\agent\dist\index.js       150
H:\ExamGraph\packages\db\dist\index.js        10112
H:\ExamGraph\packages\docparse\dist\index.js  45223
H:\ExamGraph\packages\engine\dist\index.js      153
H:\ExamGraph\packages\eval\dist\index.js        147
H:\ExamGraph\packages\media\dist\index.js       150
H:\ExamGraph\packages\schema\dist\index.js    25429
H:\ExamGraph\apps\api\dist\server.js            917
H:\ExamGraph\apps\web\dist\index.html           402
```

```powershell
cd h:\ExamGraph
foreach ($p in 'packages/schema','packages/db','packages/engine','packages/docparse','packages/agent','packages/media','packages/eval','apps/api','apps/web') {
  $j = Get-Content "$p/package.json" -Raw | ConvertFrom-Json
  "{0,-20} name={1,-22} main={2,-18} types={3,-16} buildScript={4}" -f $p,$j.name,$j.main,$j.types,($j.scripts.build)
}
```

```text
packages/schema      name=@examgraph/schema      main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
packages/db          name=@examgraph/db          main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
packages/engine      name=@examgraph/engine      main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
packages/docparse    name=@examgraph/docparse    main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
packages/agent       name=@examgraph/agent       main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
packages/media       name=@examgraph/media       main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
packages/eval        name=@examgraph/eval        main=./dist/index.js    types=./dist/index.d.ts buildScript=tsup
apps/api             name=@examgraph/api         main=./dist/server.js   types=./dist/server.d.ts buildScript=tsup
apps/web             name=@examgraph/web         main=                   types=                  buildScript=vite build
```

**判定**：PASS（AC1：八个基础工作区 + db 包可识别，拓扑构建退出码 0，产物齐备）。

### AC2

**执行命令**

```powershell
cd h:\ExamGraph && pnpm typecheck 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck: Done
packages/db typecheck: Done
apps/web typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
EXITCODE=0
```

**执行命令**

```powershell
cd h:\ExamGraph && pnpm check:strict --negative 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-9tzDGR/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-9tzDGR/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-9tzDGR/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-9tzDGR/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXITCODE=0
```

**执行命令**

```powershell
cd h:\ExamGraph && pnpm check:strict 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
EXITCODE=0
```

**判定**：PASS（AC2：隐式 any / null / 越界索引 / 可选属性四个维度均被机器抓出，真实代码正向零错误）。

### AC3

**执行命令**

```powershell
cd h:\ExamGraph && pnpm check:boundaries 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 28 个源文件，命中 0 处

合计：43 个文件，0 处违规（允许范围：0）
EXITCODE=0
```

**执行命令**

```powershell
cd h:\ExamGraph && pnpm exec tsx scripts/check-boundaries.ts --self-test 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
== check-boundaries 自检（夹具应全部命中） ==
PASS  static.ts        命中模块: [fs]
PASS  side-effect.ts   命中模块: [crypto]
PASS  dynamic.ts       命中模块: [path]
PASS  require.ts       命中模块: [zlib]
PASS  bare.ts          命中模块: [path]
PASS  export-from.ts   命中模块: [os]
EXITCODE=0
```

**执行命令**

```powershell
cd h:\ExamGraph && pnpm exec tsx scripts/check-boundaries.ts --inject schema 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
== 注入验证：已临时写入 packages/schema/src/__boundary_probe__.ts ==
  ✗ packages/schema/src/__boundary_probe__.ts:1  static import/export → node:fs
      import { readFileSync } from 'node:fs';

合计 1 处违规（期望 ≥ 1）
探针文件已删除：true
EXITCODE=0
```

注入后复查 `git status --porcelain` 为空，确认探针文件已清理、工作树未被改动。

**判定**：PASS（AC3：三个可移植包真实源树 0 违规；六类反例夹具全部命中；真实目录注入违规能被检出并自动清理）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **BLOCKED** | 原命令在本机 lint 阶段失败（218 errors，全部 `multiple candidate TSConfigRootDirs`），失败原文见下方「附加检查 A」。根因是非本批、未跟踪的 `H:\ExamGraph\.worktrees\parse-05-10`；派工单禁止我触碰该目录。 |
| `pnpm verify` 等价链路（lint 排除该目录） | PASS | 见下方「附加检查 B」：`eslint` 退出码 0，typecheck/test/boundaries/strict/strict --negative 全部退出码 0。 |
| 公开契约（workspace 命名 / 导出 / db 包纳入构建） | PASS | §六 AC1 的 `pnpm -r list`、`package.json` 元数据表、`dist` 产物清单；`pnpm-workspace.yaml` 声明 `apps/*` 与 `packages/*`。 |
| 无密钥入库 | PASS | `git ls-files \| Select-String '(^\|/)\.env'` 仅输出 `.env.example`；`.env.local` 不存在且被 `.gitignore:10-12`（`.env` / `.env.local` / `.env.*.local`）覆盖；`docker-compose.yml` 与 `.env.example` 中凭据均为 `*-dev*` 形式的本地默认值并注明「不是真实凭据」。 |

### 附加检查 A：`pnpm verify` 原文（失败）

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .

H:\ExamGraph\.worktrees\parse-05-10\apps\api\src\adapters\pdf-title.test.ts
  0:0  error  Parsing error: No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present:
 - H:\ExamGraph
 - H:\ExamGraph\.worktrees\parse-05-10
You'll need to explicitly set tsconfigRootDir in your parser options.
See: https://tseslint.com/parser-tsconfigrootdir

H:\ExamGraph\.worktrees\parse-05-10\apps\api\src\adapters\pdfjs.test.ts
  0:0  error  Parsing error: No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present:
 - H:\ExamGraph
 - H:\ExamGraph\.worktrees\parse-05-10
...
H:\ExamGraph\vitest.config.ts
  0:0  error  Parsing error: No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present:
 - H:\ExamGraph
 - H:\ExamGraph\.worktrees\parse-05-10
You'll need to explicitly set tsconfigRootDir in your parser options.
See: https://tseslint.com/parser-tsconfigrootdir

H:\ExamGraph\vitest.shared.ts
  0:0  error  Parsing error: No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are present:
 - H:\ExamGraph
 - H:\ExamGraph\.worktrees\parse-05-10
You'll need to explicitly set tsconfigRootDir in your parser options.
See: https://tseslint.com/parser-tsconfigrootdir

✖ 218 problems (218 errors, 0 warnings)

[ELIFECYCLE] Command failed with exit code 1.
[ELIFECYCLE] Command failed with exit code 1.
```

> 中间被省略的行与上面第 1 段完全相同（同一 `Parsing error: No tsconfigRootDir ...` 报错，逐文件重复），共 218 条；完整日志在本机 `C:\Users\lx8nb\AppData\Roaming\Trae CN\ModularData\ai-agent\command-execution\262249ca743b05d42e23784b146f8972\output.log`。

### 附加检查 B：等价链路原文（全部通过）

```text
$ cd h:\ExamGraph; pnpm exec eslint . --ignore-pattern ".worktrees/**" 2>&1; echo "EXITCODE=$LASTEXITCODE"
EXITCODE=0

$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck: Done
packages/db typecheck: Done
apps/web typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
TEST_EXIT=0
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 28 个源文件，命中 0 处

合计：43 个文件，0 处违规（允许范围：0）
BOUNDARIES_EXIT=0
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
STRICT_EXIT=0
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-sVVlK0/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-sVVlK0/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-sVVlK0/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-sVVlK0/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
STRICT_NEG_EXIT=0
```

`pnpm test` 的输出保存于 `%TEMP%\eg-test.log`（TEST_EXIT=0），各包汇总行（原文，已去除 ANSI 色码）：

```text
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/docparse test:  Test Files  10 passed (10)
packages/docparse test:       Tests  117 passed (117)
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  15 passed (15)
 Test Files  5 passed (5)
      Tests  50 passed (50)
```

## 八、规格疑问

- **疑问 1（验收项措辞）**：`feature_list.json` INFRA-01 AC1 写「§2.4 初始八个基础工作区」，而 `examgraph.md` §2.4 的树状结构含 9 个包（含 `db`）。AC1 的 `check` 已用「DB-01 交付后额外的 db 包也参与常规全仓构建」澄清，实测 `pnpm -r list --depth -1` 为 9 个 workspace 包 + 根。两者不冲突，仅提示后续读者以 AC1 的补充说明为准。
- **疑问 2（工程流程，非规格冲突）**：`AGENTS.md` §4 把 `pnpm verify` 作为提交前必跑，但 `eslint.config.js` 未忽略仓库内嵌的 `.worktrees/**`、也未固定 `tsconfigRootDir`，一旦有 worktree 落在仓库目录内（本机 `.git/info/exclude` 就为此预留了 `/.worktrees/`），`pnpm lint` 会对**全仓每个文件**报 `multiple candidate TSConfigRootDirs`。建议在 `AGENTS.md` §2 或 §4 明确「worktree 一律放仓库外」，或采纳 §五方案 B。需裁决方：项目负责人。

## 九、影响其他 feature 的失败或阻塞

1. **`pnpm verify` 在 lint 阶段被 `.worktrees/parse-05-10` 阻断**（P1）：影响本批 INFRA-02 以及**所有后续 feature** 的送验前置全量检查；清理该目录或加 eslint ignore 后即可恢复。INFRA-02-round1 的 §七 引用本报告 §七。
2. 除此之外，本 feature 未发现影响其他 feature 的契约问题：`tsconfig.base.json` 的 strict 三项（`strict` / `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`）已对全仓生效（`pnpm typecheck` 覆盖 9 个 workspace 包），`@examgraph/*` 公开导出与 `dist` 产物齐备，ADR-3 三包 0 违规。

## 十、结论摘要

三条 AC 全部 PASS：九包（八个基础工作区 + db）可识别且 `pnpm -r build` 拓扑构建退出码 0；strict 正向零错误、四个反例探针全部命中预期 TS 错误码；ADR-3 三包 0 违规且自检/注入反例均能检出。唯一阻塞是批次附加检查 `pnpm verify` 在本机 lint 阶段失败，根因是仓库内未跟踪的 `.worktrees/parse-05-10`（非基线内容、派工单禁止触碰），排除该目录后六阶段等价链路全绿。建议父 Agent 清理/移出该目录（或采纳 eslint ignore 加固）后复跑 `pnpm verify` 即可收敛为 PASS，无需改动产品代码。
