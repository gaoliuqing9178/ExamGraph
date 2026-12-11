# 验收报告 · PARSE-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-03 |
| feature_title | 遍历 p:spTree 抽取文本形状、表格、组合形状、图片、SmartArt、图表的块，产出带坐标的 DocBlock[]。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-09 / T2**（`feature_list.json` 的 `day: "T2"`；本次验收命令实际执行于 2026-12-09 13:57–14:12） |
| 报告生成时间 | 2026-12-09 14:12 |
| 代码基线 | `0dd3454a4e18d63082d224fb9ff336ac8a01fad9`（HEAD）+ **未提交工作区变更**（`git status --porcelain --untracked-files=all` 原文见 §七）。验收前后工作区清单一致，验收方未修改任何源码、测试断言、schema、夹具或规格文件。 |
| 验收方 | qa-parse-03-04-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **FAIL** |

> 权限声明：本轮只读源码与规格，执行命令、构造只读探针（全部位于 `%TEMP%`，不写入仓库），写入 `qa_reports/PARSE-03-round1.md`。未改动仓库任何受控文件。

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 指标实质达标（208 页、1478 个真值单元、TP=1478/FP=0/FN=0、四项偏差 0%），但交付的守卫 `scripts/parse03-metrics.test.ts` 在默认 5 s 超时下不可复现：同一命令一次 2507 ms 通过、多次 5.8–6.5 s `TestTimeoutError`；`pnpm verify` 因此退出码 1。证据见 §六 AC1。 |
| AC2 | PASS | 4 条组合坐标用例全绿：单层缩放/偏移、嵌套组合、90° 旋转外接矩形、缺 chOff/chExt 时保留子块并告警；误差断言为 1e-6～1e-7，远小于 0.01。对照真值来自 `docs/upstream-reuse.md` 第 58 行的 pptxtojson@3.0.2 实测。 |
| AC3 | PASS | 3×4 表格产出 12 个块，id 为 `sp5!r1c1` … `sp5!r3c4`，`sp5!r2c3` 文本为 `g`，role 全为 body；相邻单元格 bbox 边界相接。 |
| AC4 | PASS | 乱序夹具按 sldIdLst 还原；空白页保留原页号且 `blocks: []`；empty-slide 不抛错；4 个合成夹具页内 ID 唯一。真实 4 份课件 208 页：页号连续、空页 0、重复 ID 页 0；生理学 6 个纯图页均有 image 块且 `hasTextLayer=false`。 |

## 三、通过 / 失败原因

### AC1 失败

- **期望**：`feature_list.json` 的 AC1 `check` 要求取 manifest 全部 PPTX，逐份与真值按“页、来源形状、原文”一对一匹配，输出逐份计数偏差与 200 页总 TP/FP/FN、precision/recall。`pnpm verify` 应退出码 0。
- **实际**：
  1. 指标本身达标。守卫打印 `[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000`；四份课件逐份 `dev=0.00%`，均 <10%；精度/召回均 1.0000 ≥ 0.98。
  2. 但该守卫未给用例设置超时，继承 Vitest 默认 `testTimeout = 5000 ms`。用例实际耗时 5857–6473 ms，**在全部断言已通过并打印 total 之后**被 Vitest 判为 `TestTimeoutError: Test timed out in 5000ms`，测试文件判失败、vitest 退出码 1。
  3. 同一基线同一命令出现**通过/失败两种结果**：首次 `pnpm verify` 中该用例 2507 ms 通过；随后单独运行与第二次 `pnpm verify` 均为 5.8–6.5 s 超时失败。按 `qa_template.md` §3.2「跑了但结果不稳定属于 FAIL」，不能判 PASS。
  4. 连带影响：第二次 `pnpm verify` 在 test 阶段退出码 1（`Test Files 1 failed | 3 passed (4)`、`Tests 1 failed | 48 passed (49)`），后续 `check:boundaries` / `check:strict` 未在该次执行（另单独执行均通过，见 §七）。
- **定位**：`scripts/parse03-metrics.test.ts:64` 的 `it('逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%', () => {` 未传第三个超时参数，仓库也无 `testTimeout` 全局配置（`vitest.config.ts` 仅配置 `include`）。用例一次解析 4 份共 5.7 MB、208 页真实 PPTX，单次耗时处于 2.5–6.5 s 抖动区间。
- **严重级别**：P1（不改变产品输出，但使本 feature 的核心指标守卫与整批 `pnpm verify` 不可复现，属验收阻断级）。

### AC2 / AC3 / AC4 通过

- AC2：`docs/upstream-reuse.md` 第 58 行记录了组原点 (100,50) pt、子原点 (40,20) pt、两轴缩放 2 的独立对照实测，真值 `(120,130,60,30)`、`(200,70,40,20)`；单测以 `toBeCloseTo(…, 6)` 比较，实际误差 ≤ 1e-6，满足 <0.01。
- AC3：3×4 样本 12 块、id 可定位、文本与 role 正确；不做额外推断。
- AC4：合成夹具与真实样本均满足；真实样本额外证据见 §六 AC4。

### 非 AC 阻塞但应在提交前处理的发现

1. **合成夹具与 builder 不同步（违反 AGENTS §12）**：本轮修改了 `packages/docparse/src/testing/pptx-builder.ts`（新增 chart/diagram/noXfrm/chOff 等 XML），但未重跑 `pnpm fixtures:build`。用当前 builder 在内存重建 6 个夹具与落盘文件逐字节比较：

   ```text
   minimal.pptx built=7701 disk=7681 identical=false
   out-of-order.pptx built=7762 disk=7698 identical=false
   mixed-shapes.pptx built=9432 disk=9392 identical=false
   notes-heavy.pptx built=11746 disk=11684 identical=false
   empty-slide.pptx built=5502 disk=5480 identical=false
   cjk-fonts.pptx built=8414 disk=8392 identical=false
   ```

   目前测试都走内存 `buildPptx`，故不影响 `pnpm verify` 的用例结果；但 `data/fixtures/pptx/*.pptx` 已不是当前 builder 产物，违反 AGENTS §12「改动 pptx-builder 后必须重跑 fixtures:build」，并会让后续依赖落盘夹具的检查（如 `verify:libreoffice`、人工对照）看到旧字节。
2. **仓库内出现 Office 锁文件**：`data/fixtures/pptx/computer-networks/~$01-overview.pptx`（`??` 未跟踪）。提交前应删除，不能入库。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。全部命令在 `H:\ExamGraph` 执行。

```powershell
cd H:\ExamGraph

# 1) 复现 AC1 守卫超时（默认 5 s）
pnpm exec vitest run scripts/parse03-metrics.test.ts
# 观察：先打印 [total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000，
# 随后出现 TestTimeoutError: Test timed out in 5000ms；Test Files 1 failed (1)

# 2) 仅提高单测超时（不改任何文件），证明指标本身达标
pnpm exec vitest run scripts/parse03-metrics.test.ts --testTimeout=60000
# 期望：1 passed，耗时约 6.2 s

# 3) 复现整批 verify 失败
pnpm verify
# 期望（当前基线）：test 阶段 scripts/parse03-metrics.test.ts 超时，退出码 1

# 4) AC2 / AC3 / AC4 的定向单测
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC2" --reporter=verbose
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC3" --reporter=verbose
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC4" --reporter=verbose
```

**复现稳定性**：AC1 超时为**间歇必现**——首次 `pnpm verify` 中 2507 ms 通过，之后单独运行及第二次 `pnpm verify` 在 5857 / 5913 / 6428 / 6473 ms 连续失败；耗时随机器负载波动，恰好跨过 5000 ms 阈值。其余 AC 每次必过。

**最小复现数据**：

- AC1：`data/fixtures/pptx/{computer-networks,probability,microeconomics,physiology}/*.pptx`（共 208 页）+ `data/fixtures/pptx/parse03-truth.json`
- AC2/AC3/AC4：内存合成夹具（`packages/docparse/src/testing/fixtures.ts`），无需外部文件

**真实样本补充核对（只读探针，脚本见 §六 AC1/AC4 代码块）**：`C:\Users\lx8nb\AppData\Local\Temp\ac1-parse03-truth.ts`、`ac4-parse03-real.ts`。

## 五、解决方案

**修复方案 A（推荐，最小改动）**

- 改动文件：`scripts/parse03-metrics.test.ts`
- 改动内容：给用例显式超时（真实样本解析 5.7 MB、208 页，建议 30–60 s），不改任何断言：

  ```ts
  // 方案 1：用例第三个参数
  it('逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%', () => {
    // ... 原逻辑不变
  }, 60_000);

  // 方案 2：本文件统一
  describe.skipIf(available.length === 0)('PARSE-03 AC1 —— 200 张真实可见幻灯片', { timeout: 60_000 }, () => {
    // ...
  });
  ```

- 回归风险：仅放宽超时，不放宽任何断言；指标阈值（dev<10%、P/R≥98%、pages≥200）保持不变。
- 预计工作量：5 分钟。

**修复方案 B（可选，降低耗时）**：把 4 份样本的 `parsePptx` 结果在文件内缓存或在用例外一次性计算，避免与 Vitest 收集/transform 时间叠加；不建议为此改动产品代码。

**修复方案 C（提交前必做，非 AC）**

- 执行 `pnpm fixtures:build`，把重新生成的 6 个 `data/fixtures/pptx/*.pptx` 一并提交，恢复 AGENTS §12 的一致性。
- 删除 `data/fixtures/pptx/computer-networks/~$01-overview.pptx`。
- 回归风险：落盘夹具字节变化；当前无用例读取落盘合成夹具（已 grep 确认），但 `verify:libreoffice` 使用 `cjk-fonts.pptx`，需在有容器时补跑一次。

**验收复跑清单（修复后需重新执行的 AC）**

- PARSE-03 AC1（本报告唯一 FAIL）
- `pnpm verify` 全量（验证退出码 0）
- PARSE-04 AC1–AC3（同一基线的共同检查，见 `qa_reports/PARSE-04-round1.md` §七）

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:\ExamGraph; pnpm exec vitest run scripts/parse03-metrics.test.ts
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph

stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ❯ scripts/parse03-metrics.test.ts (1 test | 1 failed) 6431ms
   ❯ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     × 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 6428ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
TestTimeoutError: Test timed out in 5000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ scripts/parse03-metrics.test.ts:64:3
     62|
     63| describe.skipIf(available.length === 0)('PARSE-03 AC1 —— 200 张真实可见幻灯片'…
     64|   it('逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%', () => {
       |   ^
     65|     const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
     66|       samples: { slug: string; file: string }[];
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  14:04:08
   Duration  7.72s (tests 92%, import 6%, transform 1%)
Command failed with exit code 1
```

**同一命令仅提高超时（证明指标达标，不是断言失败）**

```powershell
cd H:\ExamGraph; pnpm exec vitest run scripts/parse03-metrics.test.ts --testTimeout=60000
```

```text
 RUN  v5.1.2 H:/ExamGraph

stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 6218ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 6215ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  14:09:24
   Duration  7.51s (tests 92%, import 6%, transform 1%)
```

**独立逐页对照（只读探针，不复用上面的守卫输出）**

执行命令：

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\ac1-parse03-truth.ts"
```

脚本核心（保存为临时文件即可复跑；只读仓库）：

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePptx } from 'H:/ExamGraph/packages/docparse/src/index.ts';

const FIX = 'H:/ExamGraph/data/fixtures/pptx';
const truth = JSON.parse(readFileSync(join(FIX, 'parse03-truth.json'), 'utf8')) as { samples: any[] };
let totalTruth = 0, totalActual = 0, totalTp = 0, totalFp = 0, totalFn = 0, totalPages = 0;

for (const sample of truth.samples) {
  const parsed = parsePptx(new Uint8Array(readFileSync(join(FIX, sample.file))), { docId: sample.slug });
  let tp = 0, fp = 0, fn = 0, truthCount = 0;
  sample.pages.forEach((page: any, i: number) => {
    const actual = new Map(
      (parsed.pages[i]?.blocks ?? [])
        .filter((b) => b.order >= 0 && (b.kind === 'text' || b.kind === 'table') && b.text.trim() !== '')
        .map((b) => [b.id, b.text] as [string, string]),
    );
    truthCount += page.units.length;
    for (const unit of page.units) {
      if (actual.get(unit.id) === unit.text) { tp++; actual.delete(unit.id); }
      else { fn++; if (actual.has(unit.id)) { fp++; actual.delete(unit.id); } }
    }
    fp += actual.size;
  });
  const actualCount = parsed.pages.reduce(
    (n, p) => n + p.blocks.filter((b) => b.order >= 0 && (b.kind === 'text' || b.kind === 'table') && b.text.trim() !== '').length, 0);
  console.log(`[${sample.slug}] pages=${sample.pages.length} truth=${truthCount} actual=${actualCount} TP=${tp} FP=${fp} FN=${fn} ` +
    `P=${(tp / (tp + fp || 1)).toFixed(4)} R=${(tp / (tp + fn || 1)).toFixed(4)} dev=${(Math.abs(actualCount - truthCount) / truthCount * 100).toFixed(2)}%`);
  for (const idx of [0, Math.floor(sample.pages.length / 2), sample.pages.length - 1]) {
    const page = sample.pages[idx];
    const actual = (parsed.pages[idx]?.blocks ?? [])
      .filter((b) => b.order >= 0 && (b.kind === 'text' || b.kind === 'table') && b.text.trim() !== '')
      .map((b) => `${b.id}[${b.kind}]=${JSON.stringify(b.text)}`);
    const expect = page.units.map((u: any) => `${u.id}[${u.kind}]=${JSON.stringify(u.text)}`);
    console.log(`  页 ${page.page}: truth=${expect.length} actual=${actual.length} 逐项一致=${JSON.stringify(expect) === JSON.stringify(actual)}`);
  }
  totalTruth += truthCount; totalActual += actualCount; totalTp += tp; totalFp += fp; totalFn += fn; totalPages += sample.pages.length;
}
console.log(`[total] pages=${totalPages} truth=${totalTruth} actual=${totalActual} TP=${totalTp} FP=${totalFp} FN=${totalFn} ` +
  `P=${(totalTp / (totalTp + totalFp)).toFixed(4)} R=${(totalTp / (totalTp + totalFn)).toFixed(4)}`);
```

真实输出：

```text
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  页 1: truth=2 actual=2 逐项一致=true
  页 73: truth=3 actual=3 逐项一致=true
  页 144: truth=25 actual=25 逐项一致=true
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  页 1: truth=4 actual=4 逐项一致=true
  页 20: truth=2 actual=2 逐项一致=true
  页 39: truth=1 actual=1 逐项一致=true
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  页 1: truth=7 actual=7 逐项一致=true
  页 7: truth=6 actual=6 逐项一致=true
  页 12: truth=7 actual=7 逐项一致=true
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  页 1: truth=4 actual=4 逐项一致=true
  页 7: truth=0 actual=0 逐项一致=true
  页 13: truth=10 actual=10 逐项一致=true
[total] pages=208 truth=1478 actual=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000
```

**判定**：FAIL（指标本身达标；交付的守卫用例在默认超时下不稳定，且使 `pnpm verify` 失败，不满足 §3.1 第 3 条“换一个执行者重跑得到同样结果”）。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC2" --reporter=verbose
```

**真实输出**

```text
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致 42ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 嵌套组合逐层叠加变换 11ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 旋转 90° 的 bbox 按外接矩形计算 12ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 组合缺少 chOff/chExt 时保留子块并记 warning，不中断整页 38ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Duration  1.51s (import 66%, transform 17%, tests 14%, worker 3%)
```

**上游对照值来源**：`docs/upstream-reuse.md` 第 58 行「额外平移/缩放对照」记录：组原点 (100,50) pt、子原点 (40,20) pt、两轴缩放 2，两个子形状页内 `(x,y,w,h)` 真值为 `(120,130,60,30)`、`(200,70,40,20)`，由 pptxtojson@3.0.2 隔离探针实测并加组原点后逐项相等。单测以此为准，`toBeCloseTo(…, 6)` 等价于误差 ≤ 5e-7。

**判定**：PASS。

### AC3

**执行命令**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC3" --reporter=verbose
```

**真实输出**

```text
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块 36ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠 10ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段
 Test Files  1 passed (1)
      Tests  2 passed | 22 skipped (24)
   Duration  1.48s (import 73%, transform 17%, tests 7%, worker 4%)
```

**判定**：PASS（12 块、id `sp5!r1c1`…`sp5!r3c4`、文本与 role 断言均通过）。

### AC4

**执行命令**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC4" --reporter=verbose
```

**真实输出**

```text
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 乱序文件名按 sldIdLst 还原为演示顺序 43ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 空白页保留原页号且零块，相邻页仍指向原页 22ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > empty-slide 夹具零块不抛错 10ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 所有夹具的页内块 ID 唯一 64ms
 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Duration  1.57s (import 61%, tests 20%, transform 16%, worker 3%)
```

**真实样本补充（不与上面复用）**

执行命令：

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\ac4-parse03-real.ts"
```

脚本核心：

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePptx } from 'H:/ExamGraph/packages/docparse/src/index.ts';

const FIX = 'H:/ExamGraph/data/fixtures/pptx';
const manifest = JSON.parse(readFileSync(join(FIX, 'manifest.json'), 'utf8')) as {
  samples: { slug: string; file: string; format: string; pages: number; imageOnlyPages?: number[] }[];
};
for (const sample of manifest.samples.filter((s) => s.format === 'pptx')) {
  const parsed = parsePptx(new Uint8Array(readFileSync(join(FIX, sample.file))), { docId: sample.slug });
  const positions = parsed.pages.map((p) => p.page);
  const duplicatePages: number[] = [];
  const emptyPages: number[] = [];
  for (const p of parsed.pages) {
    if (p.blocks.length === 0) emptyPages.push(p.page);
    const ids = p.blocks.map((b) => b.id);
    if (new Set(ids).size !== ids.length) duplicatePages.push(p.page);
  }
  console.log(`${sample.slug}: pages=${parsed.pages.length}/${sample.pages} 页号连续=${positions.every((p, i) => p === i + 1)} 空页=[${emptyPages.join(',')}] 重复ID页=[${duplicatePages.join(',')}]`);
  for (const pageNo of sample.imageOnlyPages ?? []) {
    const page = parsed.pages.find((p) => p.page === pageNo);
    const images = page?.blocks.filter((b) => b.kind === 'image') ?? [];
    const text = page?.blocks.filter((b) => b.kind === 'text' || b.kind === 'table') ?? [];
    console.log(`  纯图页 ${pageNo}: image块=${images.length} id=[${images.map((b) => b.id).join(',')}] 文本块=${text.length} hasTextLayer=${page?.hasTextLayer} 块数=${page?.blocks.length}`);
  }
}
```

真实输出：

```text
computer-networks: pages=144/144 页号连续=true 空页=[] 重复ID页=[]
probability: pages=39/39 页号连续=true 空页=[] 重复ID页=[]
microeconomics: pages=12/12 页号连续=true 空页=[] 重复ID页=[]
physiology: pages=13/13 页号连续=true 空页=[] 重复ID页=[]
  纯图页 3: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 块数=2
  纯图页 5: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 块数=2
  纯图页 7: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 块数=2
  纯图页 8: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 块数=2
  纯图页 10: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 块数=2
  纯图页 12: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 块数=2
```

（纯图页“块数=2”= 1 个 image 块 + 1 个 note 块，符合 PARSE-04 的备注保留；正文文本块为 0。）

**判定**：PASS。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **FAIL** | 2026-12-09 14:04:28–14:05:04 在 `HEAD 0dd3454 + 未提交变更` 执行。lint 无输出（通过），typecheck 9 个 workspace 全部 `Done`，各 workspace 测试全部通过（schema 77、docparse 75、db 38+6 skipped、engine/media/agent/eval/web/api 各 1–4 条）。根级 `scripts` 测试 `Test Files 1 failed | 3 passed (4)`、`Tests 1 failed | 48 passed (49)`，失败项 `scripts/parse03-metrics.test.ts` 的 `TestTimeoutError: Test timed out in 5000ms`，`[ELIFECYCLE] Test failed`，`EXITCODE=1`。原文日志：`C:\Users\lx8nb\AppData\Local\Temp\examgraph-verify-clean.log`。另一次同基线 verify（13:59–14:00）该用例 2507 ms 通过并跑完 boundary/strict，故失败为间歇性。 |
| `check:boundaries` | PASS | 单独执行：31 个文件、0 处违规（schema 13 / engine 2 / docparse 16 均 0），`EXIT_BOUNDARIES=0`。 |
| `check:strict` / `--negative` | PASS | 正向 `PASS 根 tsconfig 无错误`；反向 4 个探针（TS7006 / TS18047 / TS2532 / TS2375）全部 `PASS`，退出码 0。 |
| JSON Schema 一致性 | PASS | `pnpm schema:check` → `全部 31 个 schema 一致`，`EXIT=0`。 |
| 公开契约 | PASS（有新增导出） | `DocBlock`/`DocPage` 的 D1 变更是负责人已裁决项；本轮新增 `parsePptx`、`readSlideShapes`、`readSlideNotes`、`buildExtractionSegments`、`renderExtractionInput` 等导出（`packages/docparse/src/index.ts`），未改动既有字段形状。 |
| ADR-3 包边界 | PASS | 同上 check:boundaries 0 违规；`docparse` 未引入 `node:*`。 |
| 无密钥入库 | PASS | 对 `packages/docparse/src` 搜索 `AKIA|PRIVATE KEY|password|secret_key|api[_-]?key` 无匹配；新代码无凭据读取。 |
| 基线与越界核对 | 一致 | 验收开始与结束时 `git status --porcelain --untracked-files=all` 输出完全一致（见下），未修改受控文件。 |

基线（验收结束时原文）：

```text
0dd3454a4e18d63082d224fb9ff336ac8a01fad9
 M AGENTS.md
 M docs/handoff.md
 M package.json
 M packages/docparse/src/index.ts
 M packages/docparse/src/testing/pptx-builder.ts
 M packages/schema/schemas/DocBlock.json
 M packages/schema/schemas/DocPage.json
 M packages/schema/src/__tests__/negative.test.ts
 M packages/schema/src/doc.ts
 M scripts/export-json-schema.test.ts
?? data/fixtures/pptx/computer-networks/~$01-overview.pptx
?? data/fixtures/pptx/parse03-truth-review.md
?? data/fixtures/pptx/parse03-truth.json
?? packages/docparse/src/__tests__/pptx-shapes.test.ts
?? packages/docparse/src/pptx/extraction.ts
?? packages/docparse/src/pptx/notes.ts
?? packages/docparse/src/pptx/parse.ts
?? packages/docparse/src/pptx/rels.ts
?? packages/docparse/src/pptx/shapes.ts
?? packages/docparse/src/pptx/xml.ts
?? packages/docparse/src/testing/truth.ts
?? scripts/parse03-metrics.test.ts
?? scripts/parse03-truth.ts
```

## 八、规格疑问（非阻塞）

1. **真值生成器与解析器的判别独立性问题**：`packages/docparse/src/testing/truth.ts` 虽不复用 `shapes.ts`，但同样按 `a:p/a:r/a:t` 合并、同样用 `sp<cNvPr>` 与 `sp5!r2c1` 命名、同样调用 `readSlideOrder`，因此 1478 个单元出现 TP=1478/FP=0/FN=0 的结果并不能单独证明“抽对了原文”。当前可依赖的人工保障是 `parse03-truth-review.md` 的 12 页抽检（本验收方已逐页复核，12/12 完全一致）。建议后续补一条**变异守卫**（例如在真值副本中删掉一个 run 或改一个字符，确认指标守卫会红），以证明守卫有区分力；不影响本 AC 的指标数值。
2. **抽检记录缺声明人/日期**：`data/fixtures/pptx/parse03-truth-review.md` 只有抽样规则与 12 页清单，未写复核人、复核日期与“复核前未参考解析输出”的声明。若它要作为 AC1 的“人工真值”凭据，建议补齐声明；本轮按派工单把真值当作“已复核对照件”使用。
3. **合成夹具同步**：AGENTS §12 要求改 `pptx-builder.ts` 后重跑 `pnpm fixtures:build`，本轮未执行（§三发现 1）。请确认这是遗漏而非有意保留旧夹具。
4. **“人工零块的文档”子句无样本覆盖**：AC1 的 check 含“人工零块的文档须实际也为零”，但 manifest 的 4 份 PPTX 均有文本，无整份零文本文档；该子句本轮为空集验证。若需要覆盖，应另补一份纯图片课件（或明确该子句仅作防御性描述）。
5. **真值文件缺失时守卫静默跳过**：`scripts/parse03-metrics.test.ts` 在 `data/fixtures/pptx/parse03-truth.json` 不存在时 `available.length === 0`，整个 describe 被 skip，`pnpm verify` 仍会绿。当前该文件是未跟踪的 `??` 产物，提交时必须一并入库；更稳妥的做法是在存在真实 PPTX 但缺真值时 fail 并提示，而不是 skip（AGENTS §12 的 skip 约定针对外部样本，不针对本 feature 自己生成的对照件）。

## 九、结论摘要

PARSE-03 的 AC2/AC3/AC4 通过；AC1 的**指标数值达标**（208 页、1478 单元、P/R=1.0000、偏差 0%），但交付的守卫用例未设超时，在默认 5 s 下反复超时并使 `pnpm verify` 退出码 1，属不可复现的 FAIL。修复 `scripts/parse03-metrics.test.ts:64` 的用例超时后重跑 AC1 与 `pnpm verify`；同时补跑 `fixtures:build` 并删除 Office 锁文件。
