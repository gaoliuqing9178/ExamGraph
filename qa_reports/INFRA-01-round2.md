# 验收报告 · INFRA-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | INFRA-01 |
| feature_title | Monorepo 八工作区与 strict/边界检查（pnpm workspaces + TypeScript strict + ADR-3 包边界机器检查） |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-10（T1）** |
| 报告生成时间 | 2026-12-10 13:48 |
| 代码基线 | `1541180f5d1aa819065071c11602162b0769ae19`（分支 `dev`，工作树 `h:\ExamGraph`；验收开始时 `git status --porcelain` 为空，源码/断言/规格未改动；本报告为新增未跟踪文件） |
| 验收方 | 独立验收子代理（qa-infra-round2，未参与实现） |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | `pnpm -r list --depth -1` 列出八个基础工作区另加 `@examgraph/db` 共 9 个 workspace 包（另含根包）；`pnpm -r build` 按拓扑顺序（schema 先完成）全部构建成功、退出码 0，各包 `dist` 产物齐备（§六 AC1）。 |
| AC2 | PASS | `pnpm typecheck` 退出码 0；`pnpm check:strict --negative` 四个隔离探针分别命中 TS7006 / TS18047 / TS2532 / TS2375，四次均 PASS；`pnpm check:strict` 正向零错误（§六 AC2）。 |
| AC3 | PASS | `pnpm check:boundaries` 扫描 47 个源文件 0 处违规；`--self-test` 六类违规夹具全部命中；`--inject schema` 在 `packages/schema/src` 植入 `node:fs` 后被检出并自动删除（§六 AC3）。 |
| 批次附加检查 `pnpm verify` | PASS | 六阶段 `lint / typecheck / test / check:boundaries / check:strict / check:strict --negative` 全部退出码 0，原文见 §七（round 1 的 `.worktrees` lint 阻塞已由提交 `a065333` 在 `eslint.config.js` 增加 `**/.worktrees/**` 忽略消除）。 |

> 总判定规则说明：三条 AC 全部 PASS，`pnpm verify` 六阶段全绿，附加检查（公开契约 / 无密钥入库 / ADR-3 边界）全部通过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成。附加以往轮次的阻塞点在本轮已解除：round 1 的 `pnpm verify` 因仓库内未跟踪的 `.worktrees/parse-05-10` 触发 `multiple candidate TSConfigRootDirs` 于 lint 阶段失败；本轮基线 `1541180` 之前的提交 `a065333`（`chore: eslint 忽略仓内 .worktrees 目录`）已在 `eslint.config.js:14-15` 加入 `'**/.worktrees/**'`，`pnpm verify` 原命令直接退出码 0（§七），无需任何 `--ignore-pattern` 变通。

## 四、复现步骤

> 环境：Windows 11 + PowerShell 7、Node v22.20.0、pnpm 11.1.3。全部命令工作目录 `h:\ExamGraph`。

```powershell
cd h:\ExamGraph
git rev-parse HEAD                        # 期望 1541180f5d1aa819065071c11602162b0769ae19
git status --porcelain                    # 期望无输出（干净）

# AC1
pnpm -r list --depth -1                   # 期望 9 个 workspace 包 + 根
pnpm -r build
echo "EXITCODE=$LASTEXITCODE"             # 期望 0
Get-ChildItem packages\*\dist\index.js, apps\api\dist\server.js, apps\web\dist\index.html | Select-Object FullName,Length

# AC2
pnpm typecheck
echo "EXITCODE=$LASTEXITCODE"             # 期望 0
pnpm check:strict
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，PASS 根 tsconfig 无错误
pnpm check:strict --negative
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，四行 PASS

# AC3
pnpm check:boundaries
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，0 处违规
pnpm exec tsx scripts/check-boundaries.ts --self-test
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，六行 PASS
pnpm exec tsx scripts/check-boundaries.ts --inject schema
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，检出 1 处 node:fs 并自动删除

# 批次附加检查
pnpm verify
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，六阶段全绿
pnpm schema:check
echo "EXITCODE=$LASTEXITCODE"             # 期望 0，32 个 schema 一致
```

**复现稳定性**：AC1–AC3 与 `pnpm verify` 均每次必现（本轮各执行 1 次，结果与 round 1 排除污染后的等价链路一致）。

**最小复现数据**：无业务夹具要求；`pnpm-workspace.yaml`、`tsconfig.base.json`、`eslint.config.js`、`scripts/check-boundaries.ts`、`scripts/check-strict.ts` 均在基线提交中。

## 五、解决方案

本轮无需修复：三条 AC 与批次附加检查均 PASS（round 1 的 lint 阻塞已由基线内提交 `a065333` 解决）。后续仅需父 Agent 按流程归档报告、更新 `qa_reports/INDEX.md` 与 `feature_list.json` 状态。无需改动源码或断言。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd h:\ExamGraph; pnpm -r list --depth -1 2>&1; echo "EXITCODE=$LASTEXITCODE"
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
EXITCODE=0
```

`@examgraph/{schema,engine,docparse,agent,media,eval}` + `apps/{web,api}` 为 §2.4 的八个基础工作区；`@examgraph/db` 为 DB-01 交付后新增，按 AC1 说明同样参与全仓构建。

**执行命令**

```powershell
cd h:\ExamGraph; pnpm -r build 2>&1; echo "EXITCODE=$LASTEXITCODE"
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
packages/schema build: ESM dist\index.js     23.53 KB
packages/schema build: ESM dist\index.js.map 60.98 KB
packages/schema build: ESM ⚡️ Build success in 95ms
packages/schema build: DTS Build start
packages/schema build: DTS ⚡️ Build success in 2086ms
packages/schema build: DTS dist\index.d.ts 49.74 KB
packages/schema build: Done
apps/web build$ vite build
packages/docparse build$ tsup
packages/db build$ tsup
packages/engine build$ tsup
packages/docparse build: CLI Building entry: src/index.ts, src/testing/fixtures.ts, src/testing/pptx-builder.ts
packages/docparse build: CLI Using tsconfig: tsconfig.json
packages/docparse build: CLI tsup v9.0.0
packages/docparse build: CLI Using tsup config: H:\ExamGraph\packages\docparse\tsup.config.ts
packages/docparse build: CLI Target: node22
packages/engine build: CLI Building entry: src/index.ts
packages/db build: CLI Building entry: src/index.ts
packages/engine build: CLI Using tsconfig: tsconfig.json
packages/engine build: CLI tsup v9.0.0
packages/engine build: CLI Using tsup config: H:\ExamGraph\packages\engine\tsup.config.ts
packages/db build: CLI Using tsconfig: tsconfig.json
packages/db build: CLI tsup v9.0.0
packages/db build: CLI Using tsup config: H:\ExamGraph\packages\db\tsup.config.ts
packages/engine build: CLI Target: node22
packages/db build: CLI Target: node22
packages/docparse build: CLI Cleaning output folder
packages/docparse build: ESM Build start
packages/engine build: CLI Cleaning output folder
packages/engine build: ESM Build start
packages/db build: CLI Cleaning output folder
packages/db build: ESM Build start
packages/engine build: ESM dist\index.js     6.76 KB
packages/engine build: ESM dist\index.js.map 19.62 KB
packages/engine build: ESM ⚡️ Build success in 79ms
packages/db build: ESM dist\index.js     9.77 KB
packages/db build: ESM dist\index.js.map 23.41 KB
packages/db build: ESM ⚡️ Build success in 82ms
packages/docparse build: ESM dist\testing\fixtures.js         5.77 KB
packages/docparse build: ESM dist\testing\pptx-builder.js     165.00 B
packages/docparse build: ESM dist\chunk-HG5RSNQR.js           23.65 KB
packages/docparse build: ESM dist\index.js                    44.06 KB
packages/docparse build: ESM dist\testing\fixtures.js.map     8.30 KB
packages/docparse build: ESM dist\testing\pptx-builder.js.map 76.00 B
packages/docparse build: ESM dist\chunk-HG5RSNQR.js.map       44.82 KB
packages/docparse build: ESM dist\index.js.map                116.88 KB
packages/docparse build: ESM ⚡️ Build success in 207ms
packages/docparse build: DTS Build start
packages/engine build: DTS Build start
packages/db build: DTS Build start
apps/web build: vite v8.4.1 building client environment for production...
apps/web build: transforming...
apps/web build: ✓ 134 modules transformed.
apps/web build: rendering chunks...
apps/web build: computing gzip size...
apps/web build: dist/index.html                   0.40 kB │ gzip:  0.29 kB
apps/web build: dist/assets/index-BTWhct12.css    0.20 kB │ gzip:  0.17 kB
apps/web build: dist/assets/index-BaBv-3zI.js   191.74 kB │ gzip: 64.11 kB
apps/web build: ✓ built in 866ms
apps/web build: Done
packages/media build$ tsup
packages/media build: CLI Building entry: src/index.ts
packages/media build: CLI Using tsconfig: tsconfig.json
packages/media build: CLI tsup v9.0.0
packages/media build: CLI Using tsup config: H:\ExamGraph\packages\media\tsup.config.ts
packages/media build: CLI Target: node22
packages/media build: CLI Cleaning output folder
packages/media build: ESM Build start
packages/media build: ESM dist\index.js     150.00 B
packages/media build: ESM dist\index.js.map 300.00 B
packages/media build: ESM ⚡️ Build success in 41ms
packages/engine build: DTS ⚡️ Build success in 2356ms
packages/engine build: DTS dist\index.d.ts 3.21 KB
packages/engine build: Done
packages/media build: DTS Build start
packages/docparse build: DTS ⚡️ Build success in 4197ms
packages/docparse build: DTS dist\index.d.ts               8.68 KB
packages/docparse build: DTS dist\testing\fixtures.d.ts    1.28 KB
packages/docparse build: DTS dist\testing\pptx-builder.d.ts 2.72 KB
packages/docparse build: Done
packages/db build: DTS ⚡️ Build success in 4319ms
packages/db build: DTS dist\index.d.ts 80.18 KB
packages/db build: Done
packages/media build: DTS ⚡️ Build success in 1771ms
packages/media build: DTS dist\index.d.ts 184.00 B
packages/media build: Done
packages/agent build$ tsup
packages/eval build$ tsup
packages/eval build: CLI Building entry: src/index.ts
packages/agent build: CLI Building entry: src/index.ts
packages/agent build: CLI Using tsconfig: tsconfig.json
packages/eval build: CLI Using tsconfig: tsconfig.json
packages/eval build: CLI tsup v9.0.0
packages/eval build: CLI Using tsup config: H:\ExamGraph\packages\eval\tsup.config.ts
packages/agent build: CLI tsup v9.0.0
packages/agent build: CLI Using tsup config: H:\ExamGraph\packages\agent\tsup.config.ts
packages/agent build: CLI Target: node22
packages/eval build: CLI Target: node22
packages/agent build: CLI Cleaning output folder
packages/eval build: CLI Cleaning output folder
packages/eval build: ESM Build start
packages/agent build: ESM Build start
packages/agent build: ESM dist\index.js     150.00 B
packages/agent build: ESM dist\index.js.map 291.00 B
packages/agent build: ESM ⚡️ Build success in 39ms
packages/eval build: ESM dist\index.js     147.00 B
packages/eval build: ESM dist\index.js.map 285.00 B
packages/eval build: ESM ⚡️ Build success in 40ms
packages/agent build: DTS Build start
packages/eval build: DTS Build start
packages/eval build: DTS ⚡️ Build success in 1760ms
packages/eval build: DTS dist\index.d.ts 169.00 B
packages/agent build: DTS ⚡️ Build success in 1770ms
packages/agent build: DTS dist\index.d.ts 175.00 B
packages/eval build: Done
packages/agent build: Done
apps/api build$ tsup
apps/api build: CLI Building entry: src/server.ts
apps/api build: CLI Using tsconfig: tsconfig.json
apps/api build: CLI tsup v9.0.0
apps/api build: CLI Using tsup config: H:\ExamGraph\apps\api\tsup.config.ts
apps/api build: CLI Target: node22
apps/api build: CLI Cleaning output folder
apps/api build: ESM Build start
apps/api build: ESM dist\server.js     917.00 B
apps/api build: ESM dist\server.js.map 1.88 KB
apps/api build: ESM ⚡️ Build success in 18ms
apps/api build: DTS Build start
apps/api build: DTS ⚡️ Build success in 2399ms
apps/api build: DTS dist\server.d.ts 679.00 B
apps/api build: Done
EXITCODE=0
```

> 以上为 `pnpm -r build` 原样输出，仅去除 ANSI 颜色控制码（原文形如 `[34mCLI[39m`、`[32mESM[39m`），去码后的文本、顺序、数值与原文逐字一致。

**构建产物核查（同一基线的独立命令）**

```powershell
cd h:\ExamGraph; Get-ChildItem packages\*\dist\index.js, apps\api\dist\server.js, apps\web\dist\index.html | Select-Object FullName,Length
```

```text
FullName                                     Length
--------                                     ------
H:\ExamGraph\packages\agent\dist\index.js       150
H:\ExamGraph\packages\db\dist\index.js        10112
H:\ExamGraph\packages\docparse\dist\index.js  45223
H:\ExamGraph\packages\engine\dist\index.js     6926
H:\ExamGraph\packages\eval\dist\index.js        147
H:\ExamGraph\packages\media\dist\index.js       150
H:\ExamGraph\packages\schema\dist\index.js    25429
H:\ExamGraph\apps\api\dist\server.js            917
H:\ExamGraph\apps\web\dist\index.html           402
```

构建按拓扑先后执行：`packages/schema` 先完成，随后并行构建依赖它的 `engine/docparse/db/web`，再构建 `media/agent/eval`，最后 `apps/api`；退出码 0。

**判定**：PASS（AC1：八个基础工作区 + db 包可识别，拓扑构建退出码 0，产物齐备）。

### AC2

**执行命令**

```powershell
cd h:\ExamGraph; pnpm typecheck 2>&1; echo "EXITCODE=$LASTEXITCODE"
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
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
EXITCODE=0
```

**执行命令**

```powershell
cd h:\ExamGraph; pnpm check:strict --negative 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-kav799/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-kav799/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-kav799/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-kav799/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXITCODE=0
```

**执行命令（正向，附加）**

```powershell
cd h:\ExamGraph; pnpm check:strict 2>&1; echo "EXITCODE=$LASTEXITCODE"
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
cd h:\ExamGraph; pnpm check:boundaries 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 6 个源文件，命中 0 处

[packages/docparse] 扫描 28 个源文件，命中 0 处

合计：47 个文件，0 处违规（允许范围：0）
EXITCODE=0
```

**执行命令（已有反例，自检夹具）**

```powershell
cd h:\ExamGraph; pnpm exec tsx scripts/check-boundaries.ts --self-test 2>&1; echo "EXITCODE=$LASTEXITCODE"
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
SELFTEST_EXITCODE=0
```

**执行命令（已有反例，真实目录注入）**

```powershell
cd h:\ExamGraph; pnpm exec tsx scripts/check-boundaries.ts --inject schema 2>&1; echo "EXITCODE=$LASTEXITCODE"
```

**真实输出**

```text
== 注入验证：已临时写入 packages/schema/src/__boundary_probe__.ts ==
  ✗ packages/schema/src/__boundary_probe__.ts:1  static import/export → node:fs
      import { readFileSync } from 'node:fs';

合计 1 处违规（期望 ≥ 1）
探针文件已删除：true
INJECT_EXITCODE=0
```

注入后复查 `git status --porcelain` 为空（§七「工作树状态」），确认探针文件已清理、工作树未被改动。

**判定**：PASS（AC3：三个可移植包真实源树 0 违规；六类反例夹具全部命中；真实目录注入违规能被检出并自动清理）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 六阶段全部退出码 0，原文见下方「附加检查 A」。 |
| 公开契约（workspace 命名 / 导出 / db 包纳入构建） | PASS | §六 AC1 的 `pnpm -r list`、`dist` 产物清单；`pnpm-workspace.yaml` 声明 `apps/*` 与 `packages/*`。 |
| 无密钥入库 | PASS | `git ls-files \| Select-String '(^\|/)\.env'` 仅输出 `.env.example`；`.env.local` 不存在（`Test-Path` → `False`）且被 `.gitignore:11` 覆盖（`git check-ignore -v .env.local` → `.gitignore:11:.env.local`）；`.env.example` 中凭据均为 `examgraph_dev` 等本地默认值并注明「不是真实凭据」。 |
| ADR-3 包边界 | PASS | `pnpm check:boundaries` 47 个源文件 0 违规；自检夹具与注入反例均能检出（§六 AC3）。 |
| 工作树状态 | PASS | 验收开始与 `pnpm verify` / 注入探针后 `git status --porcelain` 均为空。 |
| schema 导出一致性（附加） | PASS | `pnpm schema:check` → `全部 32 个 schema 一致`，退出码 0。 |

### 附加检查 A：`pnpm verify` 原文（六阶段全绿）

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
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
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck: Done
packages/agent typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test$ vitest run
packages/schema test:  RUN  v5.1.2 H:/ExamGraph/packages/schema
packages/schema test:  ✓ src/__tests__/negative.test.ts (39 tests) 31ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (42 tests) 46ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  13:46:13
packages/schema test:    Duration  931ms (import 60%, transform 30%, tests 7%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/docparse test$ vitest run
packages/db test$ vitest run
packages/engine test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  ✓ src/__tests__/pdf.test.ts (11 tests) 13ms
packages/docparse test:  ✓ src/__tests__/pdf-title-inference.test.ts (2 tests) 5ms
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 206ms
packages/engine test:  ✓ src/__tests__/cycle.test.ts (9 tests) 18ms
packages/docparse test:  ✓ src/__tests__/mismatch.test.ts (7 tests) 7ms
packages/docparse test:  ✓ src/__tests__/image.test.ts (2 tests) 6ms
packages/engine test:  ✓ src/index.test.ts (1 test) 5ms
packages/docparse test:  ✓ src/index.test.ts (1 test) 4ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 125ms
packages/docparse test:  ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 115ms
packages/docparse test:  ✓ src/__tests__/pptx-reading-order.test.ts (13 tests) 160ms
packages/docparse test:  ✓ src/__tests__/pptx-shapes.test.ts (24 tests) 207ms
packages/docparse test:  Test Files  10 passed (10)
packages/docparse test:       Tests  117 passed (117)
packages/docparse test:    Start at  13:46:15
packages/docparse test:    Duration  2.59s (import 63%, transform 18%, tests 12%, worker 7%)
packages/docparse test: Done
packages/media test$ vitest run
packages/engine test:  ✓ src/__tests__/effective-graph.test.ts (23 tests) 26ms
packages/engine test:  Test Files  3 passed (3)
packages/engine test:       Tests  33 passed (33)
packages/engine test:    Start at  13:46:16
packages/engine test:    Duration  2.76s (import 57%, transform 34%, worker 7%, tests 2%)
packages/engine test: Done
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 9ms
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 3ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  13:46:19
packages/media test:    Duration  514ms (import 54%, transform 30%, worker 13%, tests 3%)
packages/media test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1606ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  13:46:16
packages/db test:    Duration  4.69s (import 61%, tests 33%, transform 4%, worker 2%)
packages/db test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 18ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  13:46:17
apps/web test:    Duration  5.15s (environment 81%, import 16%, transform 2%)
apps/web test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  ✓ src/index.test.ts (1 test) 3ms
packages/eval test:  ✓ src/index.test.ts (1 test) 3ms
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  13:46:23
packages/agent test:    Duration  538ms (import 54%, transform 30%, worker 13%, tests 2%)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  13:46:23
packages/eval test:    Duration  535ms (import 54%, transform 29%, worker 14%, tests 3%)
packages/agent test: Done
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test:  ✓ src/adapters/pdfjs.test.ts (2 tests) 5ms
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: TT: undefined function: 3
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test:  ✓ src/db.test.ts (2 tests) 5ms
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in linear-algebra/notes.pdf
apps/api test: source=linear-algebra/notes.pdf page=1 expected=[{"id":"L3","text":"第一章：行列式"}] actual=[{"id":"L3","text":"第一章：行列式"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in jurisprudence/philosophy-of-law.pdf
apps/api test: source=jurisprudence/philosophy-of-law.pdf page=1 expected=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}] actual=[{"id":"L18","text":"AN INTRODUCTION TO THE"},{"id":"L19","text":"PHILOSOPHY OF LAW"}]
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 real PDF first pages > recognizes the manually labeled first-page title in modern-history/outline-notes.pdf
apps/api test: source=modern-history/outline-notes.pdf page=1 expected=[{"id":"L1","text":"中国近代史纲要知识点"}] actual=[{"id":"L1","text":"中国近代史纲要知识点"}]
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Linear Algebra
apps/api test: source=independent-generated-pdf/Linear Algebra page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Linear Algebra"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Data Structures
apps/api test: source=independent-generated-pdf/Data Structures page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Data Structures"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Modern History
apps/api test: source=independent-generated-pdf/Modern History page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Modern History"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Philosophy of Law
apps/api test: source=independent-generated-pdf/Philosophy of Law page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Philosophy of Law"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > marks the known title on the first page of Microeconomics
apps/api test: source=independent-generated-pdf/Microeconomics page=1 expectedTitleBlockId=L1 actualTitleBlockIds=L1 expectedText="Microeconomics"
apps/api test: stderr | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
apps/api test: stdout | src/adapters/pdf-title.test.ts > PARSE-01 AC3 native PDF title fixtures > retains a short native-text page without assigning it the title role
apps/api test: source=independent-generated-pdf/short-body page=1 expectedTitleBlockIds=none actualTitleBlockIds=none hasTextLayer=true OCRcalls=0
apps/api test:  ✓ src/adapters/pdf-title.test.ts (9 tests) 392ms
apps/api test: {"level":30,"time":1796881587633,"pid":68116,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796881587636,"pid":68116,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.1840000000001965,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 652ms
apps/api test:    ✓ GET /health (1)
apps/api test:      ✓ 返回规格 §7.1 约定的 { status, version } 649ms
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  15 passed (15)
apps/api test:    Start at  13:46:25
apps/api test:    Duration  2.23s (import 59%, tests 25%, transform 13%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/track01-manifest.test.ts (27 tests) 23ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 115ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 4245ms
   ✓ AC3：JSON Schema 与 Zod 一致 (5)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 993ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 822ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 818ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 767ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 818ms
stdout | scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1
[PARSE-07] samples=4 pages=208 locatedBlocks=1709

 ✓ scripts/parse07-real-samples.test.ts (1 test) 3840ms
   ✓ PARSE-07 AC1 —— 真实 PPTX 全样本 (1)
     ✓ 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 3839ms
stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 3842ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 3841ms

 Test Files  5 passed (5)
      Tests  50 passed (50)
   Start at  13:46:28
   Duration  4.97s (tests 89%, import 6%, transform 4%, worker 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 6 个源文件，命中 0 处

[packages/docparse] 扫描 28 个源文件，命中 0 处

合计：47 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-2Dtpf2/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-2Dtpf2/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-2Dtpf2/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-2Dtpf2/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXITCODE=0
```

说明：`apps/api` 的 `Warning:` 行为 pdf.js 缺少 `standardFontDataUrl` 的运行时告警（属既有测试输出，非本批引入），全部测试仍 `passed`，退出码 0。

## 八、规格疑问

- **疑问 1（验收项措辞）**：`feature_list.json` INFRA-01 AC1 写「§2.4 初始八个基础工作区」，而 `examgraph.md` §2.4 的树状结构含 9 个包（含 `db`）。AC1 的 `check` 已用「DB-01 交付后额外的 db 包也参与常规全仓构建」澄清，实测 `pnpm -r list --depth -1` 为 9 个 workspace 包 + 根。两者不冲突，仅提示后续读者以 AC1 的补充说明为准。
- **疑问 2（工程流程，非规格冲突，已收敛）**：round 1 记录过「`eslint.config.js` 未忽略仓内 `.worktrees/**` 导致 `pnpm lint` 对全仓报 `multiple candidate TSConfigRootDirs`」。本轮基线已含提交 `a065333`（`eslint.config.js:14-15` 增加 `'**/.worktrees/**'`），`pnpm verify` 原命令直接退出码 0。建议在 `AGENTS.md` 或文档中固化「worktree 目录须列入 eslint ignores」，避免后续新增目录再次触发。需裁决方：项目负责人（仅文档约定）。

## 九、影响其他 feature 的失败或阻塞

1. 本轮未发现影响其他 feature 的失败或阻塞。round 1 的 `pnpm verify` lint 阻塞已解除，`pnpm verify` 六阶段全绿，其他 feature 的送验前置全量检查恢复可用。
2. `tsconfig.base.json` 的 strict 三项（`strict` / `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`）已对全仓生效（`pnpm typecheck` 覆盖 9 个 workspace 包），`@examgraph/*` 公开导出与 `dist` 产物齐备，ADR-3 三包 0 违规，未改动任何公开契约。

## 十、结论摘要

三条 AC 全部 PASS：九包（八个基础工作区 + db）可识别且 `pnpm -r build` 拓扑构建退出码 0；strict 正向零错误、四个反例探针全部命中预期 TS 错误码；ADR-3 三包 0 违规且自检/注入反例均能检出。批次附加检查 `pnpm verify` 六阶段全绿（round 1 的 `.worktrees` lint 阻塞已由 `a065333` 消除），密钥未入库、公开契约未变。总判定 PASS，可按流程归档并更新进度。
