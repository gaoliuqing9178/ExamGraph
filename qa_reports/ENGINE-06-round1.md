# 验收报告 · ENGINE-06

## 一、基本信息

| 项 | 值 |
|---|---|
| feature_id | ENGINE-06 |
| feature_title | 引擎性能基准与 CI 门禁 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-12 / T5** |
| 报告生成时间 | 2026-12-12 14:03:11（北京时间） |
| 代码基线 | dev HEAD 1ff504d9072f7d599d481428ba59b39b85a0cb50 加派工八文件，路径升序依次 hash.update(path) 与 hash.update(原始字节) 的 SHA256 ce4cbd4272af81b29eb54dfeb442b26322d4e323440b6854e10a2262b1ea6941 |
| 验收方 | 独立全新上下文 QA 子代理 ENGINE06-QA-R1，未参与实现 |
| 判定 | **PASS** |

八文件为 `.github/workflows/ci.yml`、`data/reports/engine-bench.json`、`docs/handoff.md`、`examgraph.md`、`packages/engine/bench/run.ts`、`packages/eval/src/bench-engine-cli.test.ts`、`packages/eval/src/bench-engine.test.ts`、`packages/eval/src/bench-engine.ts`。开始、检查中与结束均核对相同指纹。验收方在仓库仅创建本报告，临时检查脚本与边界报告写入系统临时目录。父方并行更新 AGENTS.md、docs/dev-diary-2026-12-12.md 和 feature_list.json 的进度字段，八文件保持固定。

## 二、验收结果

**总判定为 `PASS`**。

| AC | 判定 | 一句话说明 |
|---|---|---|
| AC1 | PASS | 独立执行根命令，9 个 120 节点工况排期 p95 为 9.149–43.892 ms，100 次/工况，见 §六 AC1 |
| AC2 | PASS | 另一次根命令的二次判定 p95 为 0.546–3.619 ms，真实判定 30–97 节点/工况，生产入口复算与归档摘要相符，见 §六 AC2 |
| AC3 | PASS | 完整 27 工况串行连跑 3 次，输入摘要与结果摘要分别完全一致，三次各工况 p95 独立列出，见 §六 AC3 |
| AC4 | PASS | 根 CLI 对两指标低于/等于/超过阈值的六份完整报告退出 0/1/1，CI test-and-bench 调用同一根命令，见 §六 AC4 |

附加检查通过。亲自运行一次 pnpm verify，六阶段退出 0，合计 661 条测试全部通过，含 DB 的 44 条测试（38 静态与 6 集成）。pnpm schema:check 的 32 个 schema 一致，公开契约与包边界检查通过，候选八文件密钥模式扫描命中 0。

## 三、通过 / 失败原因

- AC1 期望 120 节点排期 p95 严格小于 100 ms。实际每个 120 节点工况均有 100 样本，最大 43.892 ms。定位为 packages/eval/src/bench-engine.ts 第 197–243 行的 benchmarkCase，第 246–255 行生成 27 工况，生产 planSchedule 在 packages/engine/src/tiers.ts 第 117 行，计时涵盖选择、装箱与分级。
- AC2 期望以该工况真实主线与完整有效图执行二次判定，p95 严格小于 200 ms。实际各 120 节点工况图规模均为 120，边数分别为 199/994/3103，唯一主线与真实判定数逐项相等且为 30–97，100 样本/工况，最大 3.619 ms。packages/eval/src/bench-engine.ts 第 204–229 行调用真实 designPlan，packages/engine/src/design.ts 第 24–133 行产生因素、分流与队列。独立调用生产模块校验有限因素及归档 SHA256 一致。
- AC3 期望同种子可复现完整输入与计算结果。实际 27 工况 × 3 次的逐行 inputDigest/resultDigest 完全一致，单次内部 100 样本的结果一致性检查也通过。生成种子及伪随机数在 packages/eval/src/bench-engine.ts 第 21、64–75 行，SHA256 在计时外执行，第 223–231 行逐次核对。三次 120 节点实测排期 p95 范围 8.9704–44.3645 ms，二次判定 0.4899–3.4281 ms，波动见 §六表。
- AC4 期望任意一个 120 节点工况达到上限即阻断。实际仅改变完整报告一个工况的一个指标，99.999/100/100.001 ms 与 199.999/200/200.001 ms 分别产生 0/1/1。packages/eval/src/bench-engine.ts 第 291–303 行使用 >=，packages/engine/bench/run.ts 第 35–43 行传播非零退出，.github/workflows/ci.yml 第 26–38 行调用 pnpm bench:engine，未设 continue-on-error。证据覆盖本地 CLI 退出行为与工作流配置。

## 四、复现步骤

环境为 Windows 11 Git Bash、Node v22.20.0、pnpm 11.1.3，仓库 H:/ExamGraph。依赖已安装，Postgres 可达。下列命令恢复本轮实际临时脚本，脚本中的 H:/ExamGraph 是本轮共同工作目录。QA_DIR 指向此次系统临时目录。三次完整基准采用根 runner 的逐字副本，仅将 import URL 与输出目录重定位到系统临时目录，计时、工况、样本与门禁逻辑保持候选字节。

```bash
cd H:/ExamGraph
QA_DIR="C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI"
mkdir -p "$QA_DIR"
```

恢复 `qa.mjs`。

```bash
cat > "$QA_DIR/qa.mjs" <<'ENGINE06_QA_EOF'
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'H:/ExamGraph';
const dir = dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2];
const env = { ...process.env, NO_COLOR: '1' };
delete env.FORCE_COLOR;
const sha = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
function capture(name, command, args) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', shell: command === 'pnpm' && process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 });
  writeFileSync(join(dir, name + '.stdout'), result.stdout ?? '');
  writeFileSync(join(dir, name + '.stderr'), result.stderr ?? '');
  writeFileSync(join(dir, name + '.json'), JSON.stringify({command, args, status: result.status, signal: result.signal, error: result.error?.message}, null, 2));
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  console.log('EXIT_CODE=' + result.status);
  if (result.error) throw result.error;
  return result;
}
if (mode === 'verify' || mode === 'schema') {
  const result = capture(mode, 'pnpm', [mode === 'verify' ? 'verify' : 'schema:check']);
  assert.equal(result.status, 0);
} else if (mode === 'ac1' || mode === 'ac2') {
  const result = capture(mode, 'pnpm', ['bench:engine', '--no-write']);
  assert.equal(result.status, 0);
  const rows = result.stdout.split(/\r?\n/).filter(line => /^120\//.test(line));
  assert.equal(rows.length, 9);
  for (const line of rows) {
    const match = line.match(/samples=(\d+)\/(\d+) tasks=(\d+) judgments=(\d+) schedule p95=([\d.]+) ms judgment p95=([\d.]+) ms/);
    assert.ok(match, line);
    assert.equal(+match[1], 100);
    assert.equal(+match[2], 100);
    assert.ok(+match[3] > 0 && +match[4] > 0);
    assert.ok(+match[mode === 'ac1' ? 5 : 6] < (mode === 'ac1' ? 100 : 200));
  }
  console.log(mode + ' independent checks=PASS conditions=9 samples=100 each');
} else if (mode === 'ac3') {
  let runner = readFileSync(root + '/packages/engine/bench/run.ts', 'utf8');
  runner = runner.replace("'../../eval/src/bench-engine.js'", JSON.stringify(pathToFileURL(root + '/packages/eval/src/bench-engine.ts').href));
  runner = runner.replace("new URL('../../../data/reports/', import.meta.url)", 'new URL(' + JSON.stringify(pathToFileURL(dir + '/').href) + ')');
  writeFileSync(join(dir, 'runner.mts'), runner);
  const reports = [];
  for (let i = 1; i <= 3; i++) {
    const result = capture('ac3-run' + i, process.execPath, [root + '/node_modules/tsx/dist/cli.mjs', join(dir, 'runner.mts')]);
    assert.equal(result.status, 0);
    const report = JSON.parse(readFileSync(join(dir, 'engine-bench.json'), 'utf8'));
    writeFileSync(join(dir, 'ac3-run' + i + '-report.json'), JSON.stringify(report, null, 2) + '\n');
    assert.equal(report.cases.length, 27);
    assert.equal(report.seed, 20261212);
    assert.ok(report.cases.every(row => row.schedule.count === 100 && row.judgment.count === 100));
    reports.push(report);
  }
  const inputs = report => report.cases.map(row => [row.size, row.budgetRatio, row.density, row.seed, row.edgeCount, row.inputDigest]);
  const results = report => report.cases.map(row => [row.size, row.budgetRatio, row.density, row.taskCount, row.judgmentCount, row.resultDigest]);
  assert.deepEqual(inputs(reports[0]), inputs(reports[1]));
  assert.deepEqual(inputs(reports[0]), inputs(reports[2]));
  assert.deepEqual(results(reports[0]), results(reports[1]));
  assert.deepEqual(results(reports[0]), results(reports[2]));
  for (let i = 0; i < reports.length; i++) console.log('RUN=' + (i + 1) + ' INPUT_SHA256=' + sha(inputs(reports[i])) + ' RESULT_SHA256=' + sha(results(reports[i])));
  console.log('AC3 identical_inputs=true identical_results=true conditions=27 repetitions=3');
  const timing = reports[0].cases.map((row, i) => ({ condition: `${row.size}/${row.budgetRatio}/${row.density}`, scheduleP95: reports.map(report => report.cases[i].schedule.p95), judgmentP95: reports.map(report => report.cases[i].judgment.p95) }));
  console.log(JSON.stringify(timing, null, 2));
  writeFileSync(join(dir, 'ac3-summary.json'), JSON.stringify({inputDigest: sha(inputs(reports[0])), resultDigest: sha(results(reports[0])), timing}, null, 2));
} else if (mode === 'ac4') {
  const base = JSON.parse(readFileSync(root + '/data/reports/engine-bench.json', 'utf8'));
  for (const [metric, limit] of [['schedule', 100], ['judgment', 200]]) {
    for (const [label, offset] of [['below', -0.001], ['equal', 0], ['above', 0.001]]) {
      const report = structuredClone(base);
      const row = report.cases.find(row => row.size === 120);
      row[metric] = { count: 100, p50: 1, p95: limit + offset, p99: limit + 1 };
      const path = join(dir, `ac4-${metric}-${label}.json`);
      writeFileSync(path, JSON.stringify(report, null, 2) + '\n');
      console.log(`SCENARIO=${metric}/${label} target=120/${row.budgetRatio}/${row.density} p95=${row[metric].p95}`);
      const result = capture(`ac4-${metric}-${label}`, 'pnpm', ['bench:engine', '--check', path.replaceAll('\\', '/')]);
      assert.equal(result.status === 0, label === 'below');
    }
  }
  const ci = readFileSync(root + '/.github/workflows/ci.yml', 'utf8');
  const block = ci.slice(ci.indexOf('  test-and-bench:'), ci.indexOf('  test-parsers:'));
  assert.match(block, /run: pnpm bench:engine/);
  assert.doesNotMatch(block, /continue-on-error/);
  console.log('CI test-and-bench literal block:\n' + block);
  console.log('AC4 CLI boundary cases=6 expected_exit_codes=PASS');
} else if (mode === 'invariants') {
  const initial = JSON.parse(readFileSync(join(dir, 'baseline.json'), 'utf8'));
  const hash = createHash('sha256');
  for (const path of Object.keys(initial.files).sort()) {
    const bytes = readFileSync(root + '/' + path);
    assert.equal(sha(bytes), initial.files[path]);
    hash.update(path); hash.update(bytes);
  }
  const actual = hash.digest('hex');
  assert.equal(actual, initial.sha256);
  console.log('CANDIDATE_SHA256=' + actual + ' unchanged=true files=8');
} else {
  throw new Error('Unknown mode ' + mode);
}
ENGINE06_QA_EOF
```

恢复 `audit.mts`。

```bash
cat > "$QA_DIR/audit.mts" <<'ENGINE06_QA_EOF'
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createBenchWorkload, BENCH_SIZES, BENCH_BUDGET_RATIOS, BENCH_DENSITIES, summarizeTimings, checkEngineBenchmark } from 'file:///H:/ExamGraph/packages/eval/src/bench-engine.ts';
import { planSchedule, designPlan } from 'file:///H:/ExamGraph/packages/engine/src/index.ts';
const base = JSON.parse(readFileSync('H:/ExamGraph/data/reports/engine-bench.json', 'utf8'));
const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
if (process.argv[2] === 'judgments') {
  for (const size of BENCH_SIZES) for (const budgetRatio of BENCH_BUDGET_RATIOS) for (const density of Object.keys(BENCH_DENSITIES) as (keyof typeof BENCH_DENSITIES)[]) {
    const workload = createBenchWorkload({ size, budgetRatio, density });
    const graph = workload.schedule.input.graph;
    assert.equal(graph.nodes.length, size);
    assert.ok(graph.edges.every(edge => edge.source < edge.target));
    const plan = planSchedule(workload.schedule);
    const designed = designPlan({graph, plan, state: workload.state, params: workload.schedule.params});
    const ids = new Set(plan.tasks.map(task => task.nodeId));
    const judgments = designed.design.judgments;
    assert.ok(ids.size > 0);
    assert.equal(judgments.length, ids.size);
    assert.ok(judgments.every(j => ids.has(j.nodeId) && Number.isFinite(j.confusion) && Object.values(j.factors).every(Number.isFinite)));
    const row = base.cases.find((row: {size: number; budgetRatio: number; density: string}) => row.size === size && row.budgetRatio === budgetRatio && row.density === density);
    assert.equal(sha(workload), row.inputDigest);
    assert.equal(sha(designed), row.resultDigest);
    if (size === 120) console.log(`${size}/${budgetRatio}/${density} graphNodes=${graph.nodes.length} graphEdges=${graph.edges.length} tasks=${plan.tasks.length} uniqueMain=${ids.size} actualJudgments=${judgments.length} finiteFactors=true archivedInputMatch=true archivedResultMatch=true`);
  }
  console.log('PRODUCTION_JUDGMENT_CHECK=PASS conditions=27');
} else {
  assert.deepEqual(summarizeTimings(Array.from({ length: 100 }, (_, i) => 100 - i)), { count: 100, p50: 50, p95: 95, p99: 99 });
  console.log('NEAREST_RANK known_samples=100 p50=50 p95=95 p99=99 PASS');
  const variants: [string, (report: typeof base) => void][] = [
    ['missing', report => report.cases.pop()],
    ['duplicate', report => report.cases.push(report.cases[0])],
    ['empty-tasks', report => report.cases[0].taskCount = 0],
    ['empty-judgments', report => report.cases[0].judgmentCount = 0],
    ['nonfinite', report => report.cases[0].schedule.p95 = NaN],
    ['short-samples', report => report.cases[0].judgment.count = 99],
    ['invalid-quantiles', report => report.cases[0].judgment.p50 = report.cases[0].judgment.p99 + 1],
  ];
  assert.deepEqual(checkEngineBenchmark(base), []);
  for (const [name, modify] of variants) {
    const report = structuredClone(base); modify(report);
    const failures = checkEngineBenchmark(report);
    assert.ok(failures.length > 0, name);
    console.log(`${name} rejected=true messages=${JSON.stringify(failures)}`);
  }
  console.log('REPORT_GUARDS=PASS archivedConditions=' + base.cases.length);
}
ENGINE06_QA_EOF
```

恢复 `contracts.mjs`。

```bash
cat > "$QA_DIR/contracts.mjs" <<'ENGINE06_QA_EOF'
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const root = 'H:/ExamGraph';
const git = args => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
const protectedPaths = ['packages/schema', 'apps/api', 'packages/engine/src/index.ts', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', ...['schema', 'engine', 'docparse', 'eval', 'agent', 'media', 'db'].map(name => `packages/${name}/package.json`)];
const changed = git(['diff', 'HEAD', '--name-only', '--', ...protectedPaths]);
const untracked = git(['ls-files', '--others', '--exclude-standard', '--', ...protectedPaths]);
assert.equal(changed, ''); assert.equal(untracked, '');
console.log('PUBLIC_CONTRACT_DIFF=none schema/API/engine-exports/package-manifests/lockfile/node-engine');
const initial = JSON.parse(readFileSync(new URL('./baseline.json', import.meta.url), 'utf8'));
const findings = [];
const patterns = [ /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, /\b(?:sk-[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|ghp_[A-Za-z0-9]{30,})\b/g, /\b(?:api[_-]?key|secret|password|access[_-]?token)\s*[:=]\s*['\"][^'\"\r\n]{8,}['\"]/gi ];
for (const path of Object.keys(initial.files)) {
  const text = readFileSync(root + '/' + path, 'utf8');
  for (const [index, pattern] of patterns.entries()) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) findings.push({ path, pattern: index + 1 });
  }
}
assert.deepEqual(findings, []);
console.log('SECRET_SCAN candidateFiles=8 findings=0 patterns=private-key/provider-token/literal-credential');
const trackedEnv = git(['ls-files', '--', '.env.local', '.env', 'credentials.json']);
assert.equal(trackedEnv, '');
console.log('TRACKED_LOCAL_CREDENTIAL_FILES=none');
console.log('GIT_STATUS\n' + git(['status', '--short']));
ENGINE06_QA_EOF
```

恢复 `baseline.json`。

```bash
cat > "$QA_DIR/baseline.json" <<'ENGINE06_QA_EOF'
{
  "head": "1ff504d9072f7d599d481428ba59b39b85a0cb50",
  "sha256": "ce4cbd4272af81b29eb54dfeb442b26322d4e323440b6854e10a2262b1ea6941",
  "files": {
    ".github/workflows/ci.yml": "7ad6664228f425e64a0de3f451ddfbce2c3b962accf9c755e9ed3aa45e7864ca",
    "data/reports/engine-bench.json": "d1826473100dc98ca5da99ae7c821dc936bf72d8809ed011f934383826777a91",
    "docs/handoff.md": "f11b59a5cf38cb94e258c67295a1b67f2536366372acc20d8699f3fd691c4059",
    "examgraph.md": "6e36247a01b324b81570a52f33c38591e005b6cbc24ebdaff39a1b5869f21fba",
    "packages/engine/bench/run.ts": "9c671f7e321ab71dbec883c3181ebd819bc390082ed42fa6217d16b9fd068312",
    "packages/eval/src/bench-engine-cli.test.ts": "31dd08bf10b9b7b767326462ae0c36ab6ff483762a5a5fb4d58e89dbe866d589",
    "packages/eval/src/bench-engine.test.ts": "f9459272d2a3d2ecd001e8920598e8a9177ea35cf51a4392a363060088b1003a",
    "packages/eval/src/bench-engine.ts": "0e687f8c56bc0b8617bab03b2ab6b03c3f876d53b5cb9457ead917bf4bdc1044"
  }
}
ENGINE06_QA_EOF
```

按本轮顺序执行以下完整命令。AC1/AC2 各为独立根命令，AC3 三次完整测量串行执行。

```bash
cd H:/ExamGraph
node "$QA_DIR/qa.mjs" verify
node "$QA_DIR/qa.mjs" ac1
node "$QA_DIR/qa.mjs" ac2
node H:/ExamGraph/node_modules/tsx/dist/cli.mjs "$QA_DIR/audit.mts" judgments
node "$QA_DIR/qa.mjs" ac3
node "$QA_DIR/qa.mjs" schema
node "$QA_DIR/contracts.mjs"
node "$QA_DIR/qa.mjs" ac4
node H:/ExamGraph/node_modules/tsx/dist/cli.mjs "$QA_DIR/audit.mts" guards
node "$QA_DIR/qa.mjs" invariants
```

**复现稳定性** 同种子完整 27 工况三次输入与结果逐行相同，六份边界报告的 CLI 退出码符合预期。计时随运行变化，各次实测独立记录。

**最小复现数据** 固定种子 20261212、生成器 createBenchWorkload 与候选 data/reports/engine-bench.json。AC4 脚本由该完整报告复制出六份报告，仅改首个 120 节点工况的单个指标，保留 27 个工况、100 样本及合法分位数。

## 五、解决方案

本轮全部 AC 达成。维护与回归方案如下。

- 涉及文件为 packages/eval/src/bench-engine.ts、packages/engine/bench/run.ts 与 .github/workflows/ci.yml。后续修改任何计时入口、样本规模或门禁时，执行 §四的 AC1–AC4 命令及 pnpm verify、pnpm schema:check，逐项保存原始结果。
- 回归风险包括将真实 designPlan 替换为占位、移走选择/装箱/三档分级计时、将 >= 改成 >、少测工况或样本，以及把计时值参与可复现摘要。现有独立检查覆盖真实产物、nearest-rank、空判定/缺失/重复/非有限/样本不足/非法分位数与边界退出码。
- 本轮真实生产入口复算覆盖全部 27 工况。若后续变更候选实现，应重新生成候选报告，再由新验收上下文复跑 AC1–AC4，保留三次逐工况摘要及时间波动。回归执行预计数分钟，沿用原阈值 100/200 ms。

## 六、证据附录

以下每个 AC 使用独立执行输出。stdout 与 stderr 分开原文归档。测试套件结果统一放在 §七，AC 证据直接执行根 CLI 或生产入口。

### AC1

**执行命令**

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs ac1
```
脚本实际调用 `pnpm bench:engine --no-write`，并断言 9 个 120 节点工况、100 样本及排期 p95 < 100 ms。

**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.107 ms judgment p95=0.084 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.370 ms judgment p95=0.112 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.655 ms judgment p95=0.207 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.936 ms judgment p95=0.054 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.052 ms judgment p95=0.085 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.353 ms judgment p95=0.174 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.881 ms judgment p95=0.035 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.932 ms judgment p95=0.082 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.157 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.463 ms judgment p95=0.122 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=4.097 ms judgment p95=0.316 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=7.675 ms judgment p95=0.851 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.570 ms judgment p95=0.127 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.373 ms judgment p95=0.269 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=6.957 ms judgment p95=0.687 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.738 ms judgment p95=0.148 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.653 ms judgment p95=0.347 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=6.828 ms judgment p95=0.881 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=10.647 ms judgment p95=0.633 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=25.646 ms judgment p95=1.107 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=43.892 ms judgment p95=3.050 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=11.614 ms judgment p95=0.531 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=20.254 ms judgment p95=1.062 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=33.847 ms judgment p95=3.457 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.149 ms judgment p95=0.676 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=19.131 ms judgment p95=1.453 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=30.068 ms judgment p95=2.750 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--no-write"
$ tsx bench/run.ts "--no-write"
```

**实际退出码** `0`。

脚本附加原文为 `ac1 independent checks=PASS conditions=9 samples=100 each`。**判定为 PASS**。

### AC2

**执行命令**

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs ac2
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.037 ms judgment p95=0.075 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.074 ms judgment p95=0.123 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.605 ms judgment p95=0.201 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.919 ms judgment p95=0.058 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.042 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.423 ms judgment p95=0.180 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.881 ms judgment p95=0.035 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.963 ms judgment p95=0.082 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.511 ms judgment p95=0.203 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.498 ms judgment p95=0.127 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.754 ms judgment p95=0.255 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=7.814 ms judgment p95=0.823 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.364 ms judgment p95=0.145 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.504 ms judgment p95=0.288 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.044 ms judgment p95=0.705 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.959 ms judgment p95=0.196 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.730 ms judgment p95=0.358 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.120 ms judgment p95=0.903 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=10.752 ms judgment p95=0.546 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=21.449 ms judgment p95=1.348 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=46.166 ms judgment p95=3.280 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=11.954 ms judgment p95=0.590 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=21.131 ms judgment p95=1.570 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=37.012 ms judgment p95=3.511 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.556 ms judgment p95=0.911 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.678 ms judgment p95=1.494 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=34.220 ms judgment p95=3.619 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--no-write"
$ tsx bench/run.ts "--no-write"
```

**实际退出码** `0`。

脚本附加原文为 `ac2 independent checks=PASS conditions=9 samples=100 each`。

独立校验实际主线和因素，命令如下。

```bash
cd H:/ExamGraph && node H:/ExamGraph/node_modules/tsx/dist/cli.mjs C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/audit.mts judgments
```
**stdout 原文**

```text
120/0.25/sparse graphNodes=120 graphEdges=199 tasks=43 uniqueMain=39 actualJudgments=39 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.25/medium graphNodes=120 graphEdges=994 tasks=44 uniqueMain=33 actualJudgments=33 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.25/dense graphNodes=120 graphEdges=3103 tasks=44 uniqueMain=30 actualJudgments=30 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.5/sparse graphNodes=120 graphEdges=199 tasks=86 uniqueMain=70 actualJudgments=70 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.5/medium graphNodes=120 graphEdges=994 tasks=87 uniqueMain=62 actualJudgments=62 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.5/dense graphNodes=120 graphEdges=3103 tasks=86 uniqueMain=60 actualJudgments=60 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.75/sparse graphNodes=120 graphEdges=199 tasks=129 uniqueMain=97 actualJudgments=97 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.75/medium graphNodes=120 graphEdges=994 tasks=132 uniqueMain=93 actualJudgments=93 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
120/0.75/dense graphNodes=120 graphEdges=3103 tasks=131 uniqueMain=91 actualJudgments=91 finiteFactors=true archivedInputMatch=true archivedResultMatch=true
PRODUCTION_JUDGMENT_CHECK=PASS conditions=27
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

**判定为 PASS**。

### AC3

**执行命令**

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs ac3
```

**三次子进程 stdout/stderr 原文与实际退出码**

#### 第 1 次

**stdout 原文**

```text
Report saved to C:\Users\lx8nb\AppData\Local\Temp\engine06-qa-3y4nRI\engine-bench.json
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.173 ms judgment p95=0.071 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.157 ms judgment p95=0.111 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.553 ms judgment p95=0.193 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.985 ms judgment p95=0.051 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.125 ms judgment p95=0.126 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.315 ms judgment p95=0.226 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=1.000 ms judgment p95=0.037 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.957 ms judgment p95=0.084 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.325 ms judgment p95=0.155 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.503 ms judgment p95=0.125 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=4.160 ms judgment p95=0.256 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=7.747 ms judgment p95=0.862 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.645 ms judgment p95=0.130 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.830 ms judgment p95=0.368 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=10.189 ms judgment p95=1.036 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=3.198 ms judgment p95=0.168 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.600 ms judgment p95=0.398 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.219 ms judgment p95=0.751 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=10.598 ms judgment p95=0.606 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=21.097 ms judgment p95=1.012 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=44.364 ms judgment p95=3.100 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=12.030 ms judgment p95=0.737 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=20.566 ms judgment p95=1.509 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=34.088 ms judgment p95=3.173 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=8.970 ms judgment p95=0.621 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=19.518 ms judgment p95=1.155 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=30.201 ms judgment p95=3.382 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

#### 第 2 次

**stdout 原文**

```text
Report saved to C:\Users\lx8nb\AppData\Local\Temp\engine06-qa-3y4nRI\engine-bench.json
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=0.996 ms judgment p95=0.061 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.118 ms judgment p95=0.121 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.662 ms judgment p95=0.257 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.889 ms judgment p95=0.052 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.056 ms judgment p95=0.091 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.338 ms judgment p95=0.188 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.964 ms judgment p95=0.055 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.979 ms judgment p95=0.085 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.446 ms judgment p95=0.192 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.397 ms judgment p95=0.126 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.751 ms judgment p95=0.262 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=7.591 ms judgment p95=0.733 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.459 ms judgment p95=0.128 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.868 ms judgment p95=0.333 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.101 ms judgment p95=0.686 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.708 ms judgment p95=0.147 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.571 ms judgment p95=0.351 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.099 ms judgment p95=0.818 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=13.431 ms judgment p95=0.710 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=21.279 ms judgment p95=1.043 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=43.438 ms judgment p95=3.190 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=12.207 ms judgment p95=0.581 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=19.900 ms judgment p95=1.365 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=34.166 ms judgment p95=3.428 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.037 ms judgment p95=0.534 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=19.369 ms judgment p95=1.249 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=29.898 ms judgment p95=2.845 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

#### 第 3 次

**stdout 原文**

```text
Report saved to C:\Users\lx8nb\AppData\Local\Temp\engine06-qa-3y4nRI\engine-bench.json
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=0.950 ms judgment p95=0.066 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.111 ms judgment p95=0.112 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.607 ms judgment p95=0.191 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=0.902 ms judgment p95=0.053 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.043 ms judgment p95=0.090 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.313 ms judgment p95=0.185 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.872 ms judgment p95=0.038 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.954 ms judgment p95=0.082 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.423 ms judgment p95=0.197 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.711 ms judgment p95=0.130 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.641 ms judgment p95=0.247 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=7.600 ms judgment p95=0.671 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.430 ms judgment p95=0.120 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.337 ms judgment p95=0.279 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=6.751 ms judgment p95=0.846 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.771 ms judgment p95=0.173 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.501 ms judgment p95=0.325 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=6.712 ms judgment p95=0.987 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=10.439 ms judgment p95=0.490 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=24.448 ms judgment p95=1.297 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=43.263 ms judgment p95=3.227 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=11.840 ms judgment p95=0.751 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=20.043 ms judgment p95=1.345 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=33.735 ms judgment p95=3.284 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.498 ms judgment p95=0.812 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=19.696 ms judgment p95=1.594 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=30.196 ms judgment p95=3.201 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

**独立摘要比对原文**

```text
RUN=1 INPUT_SHA256=723dcdc815e9091675bc351d94407e9ab086127404092f4cc1de8828128d64d3 RESULT_SHA256=f097b17c8e17b7fd1f364b54a7b14d545810b18c849e83c3790f0c38265dfd72
RUN=2 INPUT_SHA256=723dcdc815e9091675bc351d94407e9ab086127404092f4cc1de8828128d64d3 RESULT_SHA256=f097b17c8e17b7fd1f364b54a7b14d545810b18c849e83c3790f0c38265dfd72
RUN=3 INPUT_SHA256=723dcdc815e9091675bc351d94407e9ab086127404092f4cc1de8828128d64d3 RESULT_SHA256=f097b17c8e17b7fd1f364b54a7b14d545810b18c849e83c3790f0c38265dfd72
AC3 identical_inputs=true identical_results=true conditions=27 repetitions=3
```

上述 INPUT_SHA256 对 27 行 [size,budgetRatio,density,seed,edgeCount,inputDigest] 的 JSON 计算，RESULT_SHA256 对 [size,budgetRatio,density,taskCount,judgmentCount,resultDigest] 的 JSON 计算。脚本先对完整数组作 deepEqual，再打印摘要。

**各次 p95 波动表** 单位 ms，表中保留四位小数，原始 CLI 输出在上方。

| 工况 | 排期 run1 | 排期 run2 | 排期 run3 | 二次 run1 | 二次 run2 | 二次 run3 |
|---|---:|---:|---:|---:|---:|---:|
| 30/0.25/sparse | 1.1731 | 0.9958 | 0.9499 | 0.0706 | 0.0610 | 0.0664 |
| 30/0.25/medium | 1.1567 | 1.1183 | 1.1110 | 0.1111 | 0.1214 | 0.1122 |
| 30/0.25/dense | 1.5533 | 1.6617 | 1.6066 | 0.1928 | 0.2571 | 0.1912 |
| 30/0.5/sparse | 0.9846 | 0.8891 | 0.9021 | 0.0508 | 0.0525 | 0.0533 |
| 30/0.5/medium | 1.1247 | 1.0557 | 1.0425 | 0.1265 | 0.0909 | 0.0898 |
| 30/0.5/dense | 1.3150 | 1.3379 | 1.3128 | 0.2255 | 0.1877 | 0.1849 |
| 30/0.75/sparse | 0.9999 | 0.9637 | 0.8717 | 0.0368 | 0.0546 | 0.0377 |
| 30/0.75/medium | 0.9567 | 0.9794 | 0.9540 | 0.0842 | 0.0849 | 0.0815 |
| 30/0.75/dense | 1.3250 | 1.4460 | 1.4228 | 0.1553 | 0.1922 | 0.1974 |
| 60/0.25/sparse | 2.5026 | 2.3973 | 2.7109 | 0.1247 | 0.1256 | 0.1299 |
| 60/0.25/medium | 4.1599 | 3.7506 | 3.6413 | 0.2560 | 0.2619 | 0.2474 |
| 60/0.25/dense | 7.7470 | 7.5907 | 7.6004 | 0.8619 | 0.7331 | 0.6708 |
| 60/0.5/sparse | 2.6446 | 2.4591 | 2.4295 | 0.1300 | 0.1285 | 0.1199 |
| 60/0.5/medium | 3.8301 | 3.8682 | 3.3367 | 0.3682 | 0.3334 | 0.2790 |
| 60/0.5/dense | 10.1891 | 7.1007 | 6.7508 | 1.0365 | 0.6856 | 0.8459 |
| 60/0.75/sparse | 3.1983 | 2.7083 | 2.7709 | 0.1685 | 0.1466 | 0.1735 |
| 60/0.75/medium | 3.5998 | 3.5714 | 3.5008 | 0.3976 | 0.3506 | 0.3252 |
| 60/0.75/dense | 7.2192 | 7.0987 | 6.7119 | 0.7508 | 0.8176 | 0.9866 |
| 120/0.25/sparse | 10.5978 | 13.4310 | 10.4389 | 0.6065 | 0.7103 | 0.4899 |
| 120/0.25/medium | 21.0969 | 21.2788 | 24.4479 | 1.0118 | 1.0429 | 1.2965 |
| 120/0.25/dense | 44.3645 | 43.4378 | 43.2626 | 3.0999 | 3.1902 | 3.2271 |
| 120/0.5/sparse | 12.0296 | 12.2073 | 11.8395 | 0.7370 | 0.5811 | 0.7511 |
| 120/0.5/medium | 20.5665 | 19.9001 | 20.0429 | 1.5087 | 1.3651 | 1.3447 |
| 120/0.5/dense | 34.0876 | 34.1658 | 33.7350 | 3.1733 | 3.4281 | 3.2845 |
| 120/0.75/sparse | 8.9704 | 9.0366 | 9.4985 | 0.6209 | 0.5336 | 0.8120 |
| 120/0.75/medium | 19.5176 | 19.3686 | 19.6961 | 1.1552 | 1.2489 | 1.5945 |
| 120/0.75/dense | 30.2007 | 29.8981 | 30.1958 | 3.3816 | 2.8454 | 3.2013 |

**判定为 PASS**。

### AC4

**执行命令**

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs ac4
```

#### schedule/below

根 CLI 的实际命令如下。完整边界 JSON 可由 §四 qa.mjs 的 ac4 模式恢复。

```bash
cd H:/ExamGraph && pnpm bench:engine --check C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-below.json
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.311 ms judgment p95=0.072 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.233 ms judgment p95=0.109 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.722 ms judgment p95=0.208 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.038 ms judgment p95=0.061 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.109 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.659 ms judgment p95=0.210 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.954 ms judgment p95=0.039 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.995 ms judgment p95=0.086 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.524 ms judgment p95=0.128 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.870 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=8.116 ms judgment p95=0.742 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.623 ms judgment p95=0.132 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.657 ms judgment p95=0.372 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.106 ms judgment p95=0.680 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.944 ms judgment p95=0.160 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.685 ms judgment p95=0.342 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.338 ms judgment p95=0.807 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=99.999 ms judgment p95=0.543 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.771 ms judgment p95=1.122 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=52.139 ms judgment p95=3.784 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=17.503 ms judgment p95=0.933 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.917 ms judgment p95=1.739 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=66.661 ms judgment p95=5.120 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.933 ms judgment p95=0.655 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.403 ms judgment p95=1.459 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=35.510 ms judgment p95=3.952 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-below.json"
$ tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-below.json"
```

**实际退出码** `0`。

#### schedule/equal

根 CLI 的实际命令如下。完整边界 JSON 可由 §四 qa.mjs 的 ac4 模式恢复。

```bash
cd H:/ExamGraph && pnpm bench:engine --check C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-equal.json
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.311 ms judgment p95=0.072 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.233 ms judgment p95=0.109 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.722 ms judgment p95=0.208 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.038 ms judgment p95=0.061 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.109 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.659 ms judgment p95=0.210 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.954 ms judgment p95=0.039 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.995 ms judgment p95=0.086 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.524 ms judgment p95=0.128 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.870 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=8.116 ms judgment p95=0.742 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.623 ms judgment p95=0.132 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.657 ms judgment p95=0.372 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.106 ms judgment p95=0.680 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.944 ms judgment p95=0.160 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.685 ms judgment p95=0.342 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.338 ms judgment p95=0.807 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=100.000 ms judgment p95=0.543 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.771 ms judgment p95=1.122 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=52.139 ms judgment p95=3.784 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=17.503 ms judgment p95=0.933 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.917 ms judgment p95=1.739 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=66.661 ms judgment p95=5.120 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.933 ms judgment p95=0.655 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.403 ms judgment p95=1.459 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=35.510 ms judgment p95=3.952 ms
H:\ExamGraph\packages\engine:
[ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] @examgraph/engine@0.1.0 bench: `tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-equal.json"`
Exit status 1
[ELIFECYCLE] Command failed with exit code 1.
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-equal.json"
$ tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-equal.json"
120/0.25/sparse schedule p95=100 ms >= 100 ms
```

**实际退出码** `1`。

#### schedule/above

根 CLI 的实际命令如下。完整边界 JSON 可由 §四 qa.mjs 的 ac4 模式恢复。

```bash
cd H:/ExamGraph && pnpm bench:engine --check C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-above.json
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.311 ms judgment p95=0.072 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.233 ms judgment p95=0.109 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.722 ms judgment p95=0.208 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.038 ms judgment p95=0.061 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.109 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.659 ms judgment p95=0.210 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.954 ms judgment p95=0.039 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.995 ms judgment p95=0.086 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.524 ms judgment p95=0.128 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.870 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=8.116 ms judgment p95=0.742 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.623 ms judgment p95=0.132 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.657 ms judgment p95=0.372 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.106 ms judgment p95=0.680 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.944 ms judgment p95=0.160 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.685 ms judgment p95=0.342 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.338 ms judgment p95=0.807 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=100.001 ms judgment p95=0.543 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.771 ms judgment p95=1.122 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=52.139 ms judgment p95=3.784 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=17.503 ms judgment p95=0.933 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.917 ms judgment p95=1.739 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=66.661 ms judgment p95=5.120 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.933 ms judgment p95=0.655 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.403 ms judgment p95=1.459 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=35.510 ms judgment p95=3.952 ms
H:\ExamGraph\packages\engine:
[ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] @examgraph/engine@0.1.0 bench: `tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-above.json"`
Exit status 1
[ELIFECYCLE] Command failed with exit code 1.
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-above.json"
$ tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-schedule-above.json"
120/0.25/sparse schedule p95=100.001 ms >= 100 ms
```

**实际退出码** `1`。

#### judgment/below

根 CLI 的实际命令如下。完整边界 JSON 可由 §四 qa.mjs 的 ac4 模式恢复。

```bash
cd H:/ExamGraph && pnpm bench:engine --check C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-below.json
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.311 ms judgment p95=0.072 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.233 ms judgment p95=0.109 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.722 ms judgment p95=0.208 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.038 ms judgment p95=0.061 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.109 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.659 ms judgment p95=0.210 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.954 ms judgment p95=0.039 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.995 ms judgment p95=0.086 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.524 ms judgment p95=0.128 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.870 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=8.116 ms judgment p95=0.742 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.623 ms judgment p95=0.132 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.657 ms judgment p95=0.372 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.106 ms judgment p95=0.680 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.944 ms judgment p95=0.160 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.685 ms judgment p95=0.342 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.338 ms judgment p95=0.807 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=11.069 ms judgment p95=199.999 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.771 ms judgment p95=1.122 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=52.139 ms judgment p95=3.784 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=17.503 ms judgment p95=0.933 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.917 ms judgment p95=1.739 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=66.661 ms judgment p95=5.120 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.933 ms judgment p95=0.655 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.403 ms judgment p95=1.459 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=35.510 ms judgment p95=3.952 ms
[bench:engine] PASS: 27 conditions, 100 samples each, 120-node p95 < 100/200 ms
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-below.json"
$ tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-below.json"
```

**实际退出码** `0`。

#### judgment/equal

根 CLI 的实际命令如下。完整边界 JSON 可由 §四 qa.mjs 的 ac4 模式恢复。

```bash
cd H:/ExamGraph && pnpm bench:engine --check C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-equal.json
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.311 ms judgment p95=0.072 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.233 ms judgment p95=0.109 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.722 ms judgment p95=0.208 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.038 ms judgment p95=0.061 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.109 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.659 ms judgment p95=0.210 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.954 ms judgment p95=0.039 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.995 ms judgment p95=0.086 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.524 ms judgment p95=0.128 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.870 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=8.116 ms judgment p95=0.742 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.623 ms judgment p95=0.132 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.657 ms judgment p95=0.372 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.106 ms judgment p95=0.680 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.944 ms judgment p95=0.160 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.685 ms judgment p95=0.342 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.338 ms judgment p95=0.807 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=11.069 ms judgment p95=200.000 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.771 ms judgment p95=1.122 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=52.139 ms judgment p95=3.784 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=17.503 ms judgment p95=0.933 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.917 ms judgment p95=1.739 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=66.661 ms judgment p95=5.120 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.933 ms judgment p95=0.655 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.403 ms judgment p95=1.459 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=35.510 ms judgment p95=3.952 ms
H:\ExamGraph\packages\engine:
[ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] @examgraph/engine@0.1.0 bench: `tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-equal.json"`
Exit status 1
[ELIFECYCLE] Command failed with exit code 1.
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-equal.json"
$ tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-equal.json"
120/0.25/sparse judgment p95=200 ms >= 200 ms
```

**实际退出码** `1`。

#### judgment/above

根 CLI 的实际命令如下。完整边界 JSON 可由 §四 qa.mjs 的 ac4 模式恢复。

```bash
cd H:/ExamGraph && pnpm bench:engine --check C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-above.json
```
**stdout 原文**

```text
30/0.25/sparse samples=100/100 tasks=11 judgments=11 schedule p95=1.311 ms judgment p95=0.072 ms
30/0.25/medium samples=100/100 tasks=10 judgments=8 schedule p95=1.233 ms judgment p95=0.109 ms
30/0.25/dense samples=100/100 tasks=11 judgments=7 schedule p95=1.722 ms judgment p95=0.208 ms
30/0.5/sparse samples=100/100 tasks=22 judgments=18 schedule p95=1.038 ms judgment p95=0.061 ms
30/0.5/medium samples=100/100 tasks=21 judgments=16 schedule p95=1.109 ms judgment p95=0.088 ms
30/0.5/dense samples=100/100 tasks=22 judgments=15 schedule p95=1.659 ms judgment p95=0.210 ms
30/0.75/sparse samples=100/100 tasks=33 judgments=24 schedule p95=0.954 ms judgment p95=0.039 ms
30/0.75/medium samples=100/100 tasks=32 judgments=23 schedule p95=0.995 ms judgment p95=0.086 ms
30/0.75/dense samples=100/100 tasks=34 judgments=23 schedule p95=1.352 ms judgment p95=0.167 ms
60/0.25/sparse samples=100/100 tasks=22 judgments=22 schedule p95=2.524 ms judgment p95=0.128 ms
60/0.25/medium samples=100/100 tasks=23 judgments=16 schedule p95=3.870 ms judgment p95=0.267 ms
60/0.25/dense samples=100/100 tasks=22 judgments=15 schedule p95=8.116 ms judgment p95=0.742 ms
60/0.5/sparse samples=100/100 tasks=42 judgments=37 schedule p95=2.623 ms judgment p95=0.132 ms
60/0.5/medium samples=100/100 tasks=45 judgments=33 schedule p95=3.657 ms judgment p95=0.372 ms
60/0.5/dense samples=100/100 tasks=44 judgments=29 schedule p95=7.106 ms judgment p95=0.680 ms
60/0.75/sparse samples=100/100 tasks=66 judgments=49 schedule p95=2.944 ms judgment p95=0.160 ms
60/0.75/medium samples=100/100 tasks=65 judgments=48 schedule p95=3.685 ms judgment p95=0.342 ms
60/0.75/dense samples=100/100 tasks=66 judgments=46 schedule p95=7.338 ms judgment p95=0.807 ms
120/0.25/sparse samples=100/100 tasks=43 judgments=39 schedule p95=11.069 ms judgment p95=200.001 ms
120/0.25/medium samples=100/100 tasks=44 judgments=33 schedule p95=22.771 ms judgment p95=1.122 ms
120/0.25/dense samples=100/100 tasks=44 judgments=30 schedule p95=52.139 ms judgment p95=3.784 ms
120/0.5/sparse samples=100/100 tasks=86 judgments=70 schedule p95=17.503 ms judgment p95=0.933 ms
120/0.5/medium samples=100/100 tasks=87 judgments=62 schedule p95=22.917 ms judgment p95=1.739 ms
120/0.5/dense samples=100/100 tasks=86 judgments=60 schedule p95=66.661 ms judgment p95=5.120 ms
120/0.75/sparse samples=100/100 tasks=129 judgments=97 schedule p95=9.933 ms judgment p95=0.655 ms
120/0.75/medium samples=100/100 tasks=132 judgments=93 schedule p95=20.403 ms judgment p95=1.459 ms
120/0.75/dense samples=100/100 tasks=131 judgments=91 schedule p95=35.510 ms judgment p95=3.952 ms
H:\ExamGraph\packages\engine:
[ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL] @examgraph/engine@0.1.0 bench: `tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-above.json"`
Exit status 1
[ELIFECYCLE] Command failed with exit code 1.
```

**stderr 原文**

```text
$ pnpm --filter @examgraph/engine bench "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-above.json"
$ tsx bench/run.ts "--check" "C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/ac4-judgment-above.json"
120/0.25/sparse judgment p95=200.001 ms >= 200 ms
```

**实际退出码** `1`。

**CI 核对的实际工作流文本**

```yaml
  test-and-bench:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22.12.0'
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
      - name: Enforce schedule and judgment performance thresholds
        run: pnpm bench:engine

```

脚本最终原文为 `AC4 CLI boundary cases=6 expected_exit_codes=PASS`。两指标各自低于时通过，等于/超过时由实际根 CLI 返回 1，CI 调用相同根脚本。**判定为 PASS**。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|---|---|---|
| pnpm verify | PASS | 下方一次完整原文与退出码 0，lint、typecheck、test、boundaries、strict 正向、strict 反例均执行 |
| pnpm schema:check | PASS | 32 个 schema 一致，退出 0 |
| 公开契约 | PASS | schema/API/engine 根导出/各包 manifest/lockfile/Node 下限 diff 为空 |
| ADR-3 | PASS | verify 边界检查扫描 85 文件、0 违规，计时与 IO 位于 eval/bench 宿主 |
| 无密钥入库 | PASS | 八文件扫描密钥格式与字面量凭据命中 0，本地凭据文件无跟踪 |
| 候选固定 | PASS | 八文件开始、检查中与结束指纹一致 |

### pnpm verify 的完整一次原始输出

**执行命令**

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs verify
```
包装脚本实际执行 `pnpm verify`，未加筛选、跳过或重写参数。

**stdout 原文**

```text
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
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
packages/schema test:    Start at  13:55:30
packages/schema test:    Duration  260ms (import 59%, tests 25%, transform 12%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  13:55:30
packages/docparse test:    Duration  945ms (tests 46%, import 43%, transform 6%, worker 5%)
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  13:55:32
packages/media test:    Duration  166ms (import 49%, transform 25%, worker 17%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  13:55:31
apps/web test:    Duration  1.39s (environment 80%, import 16%, transform 2%, tests 2%, worker 1%)
apps/web test: Done
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  13:55:30
packages/db test:    Duration  2.34s (tests 52%, import 45%, worker 1%, transform 1%)
packages/db test: Done
packages/engine test:  Test Files  13 passed (13)
packages/engine test:       Tests  198 passed (198)
packages/engine test:    Start at  13:55:31
packages/engine test:    Duration  33.93s (tests 95%, import 3%, transform 1%, worker 1%)
packages/engine test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  13:56:05
packages/agent test:    Duration  165ms (import 50%, transform 28%, worker 14%, tests 8%, environment 1%)
packages/agent test: Done
packages/eval test:  Test Files  3 passed (3)
packages/eval test:       Tests  11 passed (11)
packages/eval test:    Start at  13:56:05
packages/eval test:    Duration  2.71s (tests 91%, import 6%, transform 2%)
packages/eval test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1797054968721,"pid":52512,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1797054968724,"pid":52512,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.5977000000000317,"msg":"request completed"}
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  13:56:08
apps/api test:    Duration  683ms (tests 48%, import 47%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  9 passed (9)
      Tests  90 passed (90)
   Start at  13:56:09
   Duration  5.50s (tests 93%, import 5%, transform 1%)

== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 30 个源文件，命中 0 处

[packages/docparse] 扫描 42 个源文件，命中 0 处

合计：85 个文件，0 处违规（允许范围：0）
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-lIwxzx/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-lIwxzx/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-lIwxzx/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-lIwxzx/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
```

**stderr 原文**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
$ pnpm -r test && vitest run
$ tsx scripts/check-boundaries.ts
$ tsx scripts/check-strict.ts
$ tsx scripts/check-strict.ts "--negative"
```

**实际退出码** `0`。

### Schema 一致性

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs schema
```
**stdout 原文**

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

**stderr 原文**

```text
$ tsx scripts/export-json-schema.ts --check
```

**实际退出码** `0`。

### 公开契约与密钥检查

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/contracts.mjs
```
**stdout 原文**

```text
PUBLIC_CONTRACT_DIFF=none schema/API/engine-exports/package-manifests/lockfile/node-engine
SECRET_SCAN candidateFiles=8 findings=0 patterns=private-key/provider-token/literal-credential
TRACKED_LOCAL_CREDENTIAL_FILES=none
GIT_STATUS
M .github/workflows/ci.yml
 M AGENTS.md
 M docs/dev-diary-2026-12-12.md
 M docs/handoff.md
 M examgraph.md
 M feature_list.json
 M packages/engine/bench/run.ts
?? data/reports/engine-bench.json
?? packages/eval/src/bench-engine-cli.test.ts
?? packages/eval/src/bench-engine.test.ts
?? packages/eval/src/bench-engine.ts
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

### 补充反例与 nearest-rank

```bash
cd H:/ExamGraph && node H:/ExamGraph/node_modules/tsx/dist/cli.mjs C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/audit.mts guards
```
**stdout 原文**

```text
NEAREST_RANK known_samples=100 p50=50 p95=95 p99=99 PASS
missing rejected=true messages=["Missing conditions: 120/0.75/dense"]
duplicate rejected=true messages=["Unexpected or duplicate condition 30/0.25/sparse"]
empty-tasks rejected=true messages=["Invalid workload evidence 30/0.25/sparse"]
empty-judgments rejected=true messages=["Invalid workload evidence 30/0.25/sparse"]
nonfinite rejected=true messages=["Invalid schedule samples 30/0.25/sparse"]
short-samples rejected=true messages=["Invalid judgment samples 30/0.25/sparse"]
invalid-quantiles rejected=true messages=["Invalid judgment samples 30/0.25/sparse"]
REPORT_GUARDS=PASS archivedConditions=27
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

### 候选指纹

```bash
cd H:/ExamGraph && node C:/Users/lx8nb/AppData/Local/Temp/engine06-qa-3y4nRI/qa.mjs invariants
```
**stdout 原文**

```text
CANDIDATE_SHA256=ce4cbd4272af81b29eb54dfeb442b26322d4e323440b6854e10a2262b1ea6941 unchanged=true files=8
```

**stderr 原文**

```text
(空)
```

**实际退出码** `0`。

## 八、规格疑问

本轮 AC 与 examgraph.md §1.3、§4.11、§10.1 ENGINE-06 基准口径及 §10.2 一致。敏感性 40 次抽样由尚未交付的 ENGINE-11 承担，ENGINE-06 的获批四条 AC 及专属 27 工况门禁均已执行。本轮 CI 取证覆盖工作流配置与本地实际根命令退出行为，远端 GitHub Actions job 未执行。

## 九、结论摘要（不超过 5 行）

ENGINE-06 round 1 的 AC1–AC4 与批次附加检查全部 PASS，报告进展日期为 2026-12-12 / T5。
完整 27 工况三次的输入摘要和结果摘要各自一致，三次 120 节点排期 p95 8.9704–44.3645 ms、二次判定 p95 0.4899–3.4281 ms。
六份 100/200 ms 边界报告由实际根 CLI 验证退出 0/1/1，CI 配置调用相同命令。
pnpm verify 六阶段全过，661 条测试执行通过，含 6 条 DB 集成，32 个 schema 一致，八文件候选指纹保持固定。
本轮发现阻断缺陷 0，下一步由父方审核报告并按项目协议归档。
