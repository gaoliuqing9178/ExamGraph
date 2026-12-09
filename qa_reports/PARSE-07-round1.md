# 验收报告 · PARSE-07

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-07 |
| feature_title | EMU 坐标归一化到 0~1，并计算 PPTX 与转出 PDF 的长宽比偏差，用于判定 bbox 高亮是否可用。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-10 / T3**（`feature_list.json` 的 `day: "T3"`；本次验收命令实际执行于 2026-12-10 00:54–01:01） |
| 报告生成时间 | 2026-12-10 01:10 |
| 代码基线 | `05fbe87285ce6e9da7eeefcef3a2fe3d74b82abe`（HEAD）+ **未提交工作区变更**：新增 `packages/docparse/src/pptx/normalize.ts`、`packages/docparse/src/mismatch.ts`、`packages/docparse/src/pptx/reading-order.ts`、`packages/docparse/src/__tests__/{pptx-normalize,mismatch,pptx-reading-order}.test.ts`、`scripts/parse07-real-samples.test.ts`；修改 `packages/docparse/src/index.ts`、`packages/docparse/src/pptx/parse.ts`、`packages/docparse/src/pptx/shapes.ts`。验收前后 `git status --porcelain` 完全一致。 |
| 验收方 | qa-parse-06-07-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS**（附 §八 的非阻塞缺口：task 4「置 `CourseGraph.docs[].layoutMismatch`」在本候选版本中没有任何调用点/测试，见 §八） |

> 权限声明：本轮只读源码、规格与测试，执行命令，在 `%TEMP%\qa-parse0607` 下编写只读探针（不写入仓库），仅写入 `qa_reports/PARSE-06-round1.md` 与 `qa_reports/PARSE-07-round1.md`。未修改任何源码、测试断言、schema、夹具或规格文件。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 包内用例 7 passed；真实样本守卫 1 passed（`samples=4 pages=208 locatedBlocks=1709`）；验收方独立探针逐文件统计 `violations=0`，合计 208 页 / 1709 个可绘块，越界与翻转均为 0（§六 AC1）。 |
| AC2 | PASS | 阈值用例 4 passed；独立探针给出同比例 `false`、恰好 1% `false`、0.99% `false`、1.01% `true`、1.1% `true`，逐例打印相对偏差（§六 AC2）。 |
| AC3 | PASS | 用例 3 passed；独立探针对同一份 16:9 PPTX，等比 1280×720 / 1920×1080 为 `false`，非等比 1280×768 / 1024×768 为 `true`（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查（`pnpm verify` 退出码 0、包边界 0 违规、无 schema 破坏、无密钥）全过 → `PASS`。§八 记录的两处 task 级缺口不影响 AC 判定，但需负责人确认是否属本 feature 交付范围。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`normalizeBBox` 以页宽高分别归一化并 clamp 到 `[0,1]`，同时修正翻转；`shapes.ts` 的 `toBBox` 已改为调用它，因此解析产物（合成 6 夹具 11 页 + 真实 4 课件 208 页）全部落在 `[0,1]` 且 `x0≤x1`、`y0≤y1`。
- **AC2**：`measureLayoutMismatch` 用 `|slideAspect − pdfAspect| / slideAspect` 与 1% 比较；比较前按 12 位有效数字收敛，保证恰好 1% 不因浮点噪声被判 true。
- **AC3**：非等比拉伸使 `pdfAspect` 偏离 `16/9`，相对偏差 6.25%（5:3）与 25%（4:3），均 `true`；等比 16:9 的 1280×720 与 1920×1080 均 `false`。

**覆盖充分性判断（不只看文件名）**：

- 强项：`pptx-normalize.test.ts` 既有纯函数用例（整页、比例、clamp、翻转、非法尺寸），也有经 `parsePptx` 的产物级断言；`scripts/parse07-real-samples.test.ts` 真正读取 4 份真实 PPTX 并逐块断言；`mismatch.test.ts` 覆盖阈值等值、两侧与非等比/等比对照。验收方独立探针与这些用例结论一致。
- 不足 1：task 4 要求的「`> 1%` 时置 `CourseGraph.docs[].layoutMismatch = true`」没有任何实现代码或测试。全仓检索 `measureLayoutMismatch|layoutMismatch:` 只命中 `packages/schema` 的字段定义、`mismatch.ts` 的返回值与测试，没有 CourseGraph/DocMeta 构建处调用它。
- 不足 2：AC2 evidence 的「原生 PDF 不计入 PPTX 失配率」没有聚合层实现可验证——库内只有单对尺寸的纯函数，没有「遍历文档并决定哪些文档参与失配率」的代码。
- 不足 3：AC2 check 的「实际渲染件对照由 PARSE-08 提供」本轮无 PARSE-08 产物，未做真实 PPTX→PDF 渲染对照；这与 check 的分工一致，不算本 feature 的失败依据。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。以下命令逐条可复制执行。

```powershell
# 0) 确认基线与待验收工作区
cd H:\ExamGraph
git rev-parse HEAD
git status --porcelain

# 1) AC1：归一化纯函数 + 合成夹具产物级断言
cd H:\ExamGraph\packages\docparse
$env:NO_COLOR='1'
pnpm exec vitest run src/__tests__/pptx-normalize.test.ts

# 2) AC1：真实 PPTX 全样本守卫
cd H:\ExamGraph
pnpm exec vitest run scripts/parse07-real-samples.test.ts --reporter=verbose

# 3) AC1：独立探针（逐文件统计越界/翻转，并直接打印 normalizeBBox）
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-normalize.ts"

# 4) AC2：阈值两侧与等值
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/mismatch.test.ts -t "阈值两侧与等值"
cd H:\ExamGraph
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac2-mismatch.ts"

# 5) AC3：等比 / 非等比拉伸
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/mismatch.test.ts -t "非等比拉伸"
cd H:\ExamGraph
pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac3-stretch.ts"

# 6) 共同基线全量检查
pnpm verify
```

**复现稳定性**：AC1–AC3 每次必现通过（定向用例与探针各执行 2 次，结果一致）。

**最小复现数据**：

- 合成：`packages/docparse/src/testing/fixtures.ts` 的 6 个规格（11 页）。
- 真实：`data/fixtures/pptx/computer-networks/01-overview.pptx`（144 页）、`probability/lecture-1-4-classical-model.pptx`（39 页）、`microeconomics/friberg-supply-and-demand.pptx`（12 页）、`physiology/phyl142l-heart-circulation.pptx`（13 页）。
- 阈值：探针内联尺寸对（1000×1000 vs 1010×1000 等），不需要外部 PDF。

**只读探针脚本**（验收方本轮编写，位于 `%TEMP%\qa-parse0607\`）：

- `probe-normalize.ts`：直接 `parsePptx` 4 份真实课件，统计缺 bbox / 越界 / 翻转块数，并打印 `normalizeBBox` 三个边界输入。
- `probe-ac2-mismatch.ts`：7 组尺寸对，打印 `slideAspect`、`pdfAspect`、`relativeDeviation`、`layoutMismatch`。
- `probe-ac3-stretch.ts`：同一 16:9 PPTX 对 2 组等比 + 2 组非等比 PDF 尺寸。

## 五、解决方案

**AC1–AC3 无行为修复需求。**

非 AC 缺口的处理建议：

- **task 4 的接线**：若确定 `CourseGraph.docs[].layoutMismatch` 属本 feature 交付范围，应在构建 `DocMeta` 的位置调用 `measureLayoutMismatch(slideSize, pdfPageSize)` 并写入布尔值；当前仓库尚无 CourseGraph 构建代码，建议明确归入 PARSE-08 或后续 GRAPH 类 feature，并在 `AGENTS.md`/日报记录归属。
- **「原生 PDF 不计入失配率」**：若需要聚合层，建议新增一个只接收 `{kind: 'pptx'|'pdf', sizes}` 列表的纯函数并补测试；当前纯函数形态下该条为天然成立（原生 PDF 不进函数参数），无需改动。
- **测试补强**：若负责人希望覆盖 task 4，请增加「构建 DocMeta 后字段被置位」的用例；否则在清单里把 task 4 标注为后续 feature。

**验收复跑清单**：若接线代码新增或 `mismatch.ts` 变更，复跑 AC1–AC3、`pnpm verify`，并复验 PARSE-08 的联动。

## 六、证据附录

### AC1

**执行命令 1（包内用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-normalize.test.ts
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 62ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  01:00:29
   Duration  628ms (import 58%, tests 20%, transform 18%, worker 4%)
```

**执行命令 2（真实 PPTX 全样本守卫）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec vitest run scripts/parse07-real-samples.test.ts --reporter=verbose
```

**真实输出 2**

```text

 RUN  v5.1.2 H:/ExamGraph

stdout | scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1
[PARSE-07] samples=4 pages=208 locatedBlocks=1709

 ✓ scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 2311ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  01:00:34
   Duration  2.86s (tests 90%, import 7%, transform 2%)
```

**执行命令 3（独立探针：逐文件违例计数）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-normalize.ts"
```

**真实输出 3**

```text
computer-networks/01-overview.pptx: pages=144 locatedBlocks=1256 violations=0
probability/lecture-1-4-classical-model.pptx: pages=39 locatedBlocks=295 violations=0
microeconomics/friberg-supply-and-demand.pptx: pages=12 locatedBlocks=93 violations=0
physiology/phyl142l-heart-circulation.pptx: pages=13 locatedBlocks=65 violations=0
TOTAL pages=208 locatedBlocks=1709 outOfRangeOrFlipped=0
--- normalizeBBox 直接盘点 ---
整页: {"x0":0,"y0":0,"x1":1,"y1":1}
越界(-100,-50,1200,1500): {"x0":0,"y0":0,"x1":1,"y1":1}
翻转(400,300,200,100): {"x0":0.2,"y0":0.1,"x1":0.4,"y1":0.3}
```

**判定**：AC1 PASS。4 份真实课件 208 页共 1709 个可绘块，以及全部合成夹具页面，均无越界、无翻转、无缺 bbox；clamp 与翻转修正在直接调用中可见。真实样本守卫在缺样本时会 skip（`describe.skipIf`），本轮 4 份样本齐备，实际执行。

### AC2

**执行命令 1（阈值两侧与等值用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/mismatch.test.ts -t "阈值两侧与等值"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/mismatch.test.ts (7 tests | 3 skipped) 3ms

 Test Files  1 passed (1)
      Tests  4 passed | 3 skipped (7)
   Start at  01:00:31
   Duration  356ms (import 57%, transform 23%, worker 16%, tests 4%)
```

**执行命令 2（独立探针：逐例打印两种尺寸、相对偏差与布尔值）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac2-mismatch.ts"
```

**真实输出 2**

```text
阈值常量=0.01
16:9 同比例 12192000x6858000 vs 960x540: slideAspect=1.77777777778 pdfAspect=1.77777777778 relativeDeviation=0.00000000000 layoutMismatch=false
4:3 同比例 9144000x6858000 vs 800x600: slideAspect=1.33333333333 pdfAspect=1.33333333333 relativeDeviation=0.00000000000 layoutMismatch=false
恰好 1% 1000x1000 vs 1010x1000: slideAspect=1.00000000000 pdfAspect=1.01000000000 relativeDeviation=0.0100000000000 layoutMismatch=false
略低于 1% 1000x1000 vs 1009.9x1000: slideAspect=1.00000000000 pdfAspect=1.00990000000 relativeDeviation=0.00990000000000 layoutMismatch=false
略高于 1% 1000x1000 vs 1010.1x1000: slideAspect=1.00000000000 pdfAspect=1.01010000000 relativeDeviation=0.0101000000000 layoutMismatch=true
1.1% 1000x1000 vs 1011x1000: slideAspect=1.00000000000 pdfAspect=1.01100000000 relativeDeviation=0.0110000000000 layoutMismatch=true
小于 1% 12192000x6858000 vs 1272x720: slideAspect=1.77777777778 pdfAspect=1.76666666667 relativeDeviation=0.00625000000000 layoutMismatch=false
```

**判定**：AC2 PASS。等值与以下均 `false`，严格大于 1% 才 `true`；相对偏差逐例给出。原生 PDF 不在本纯函数输入范围内，不参与该判定。

### AC3

**执行命令 1（非等比拉伸用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/mismatch.test.ts -t "非等比拉伸"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/mismatch.test.ts (7 tests | 4 skipped) 3ms

 Test Files  1 passed (1)
      Tests  3 passed | 4 skipped (7)
   Start at  01:00:32
   Duration  357ms (import 58%, transform 21%, worker 16%, tests 4%)
```

**执行命令 2（独立探针：同一 PPTX 对等比/非等比 PDF 尺寸）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "$env:TEMP\qa-parse0607\probe-ac3-stretch.ts"
```

**真实输出 2**

```text
等比 1280x720 (16:9): pdfAspect=1.77777777778 relativeDeviation=0.00000000000 layoutMismatch=false
等比 1920x1080 (16:9): pdfAspect=1.77777777778 relativeDeviation=0.00000000000 layoutMismatch=false
非等比 1280x768 (5:3): pdfAspect=1.66666666667 relativeDeviation=0.0625000000000 layoutMismatch=true
非等比 1024x768 (4:3): pdfAspect=1.33333333333 relativeDeviation=0.250000000000 layoutMismatch=true
```

**判定**：AC3 PASS。同一份 16:9 PPTX，等比 PDF 均 `false`；两组非等比拉伸均超过 1% 并置 `true`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 2026-12-10 00:58 在共同基线重跑：`VERIFY_EXITCODE=0`。完整日志 `C:\Users\lx8nb\AppData\Local\Temp\qa-parse0607\verify-round1.log`。关键行：`$ eslint .`（无输出，链继续）、9 个 workspace `typecheck: Done`、`packages/docparse test:  Test Files  10 passed (10)` / `Tests  115 passed (115)`、根级 `Test Files  5 passed (5)` / `Tests  50 passed (50)`（含本 feature 的 `samples=4 pages=208 locatedBlocks=1709`）、`合计：43 个文件，0 处违规（允许范围：0）`、`PASS  根 tsconfig 无错误`、四种严格模式反例 `PASS`。 |
| 本 feature 的公开契约 | PASS | 未改任何 schema 字段；`normalizeBBox`、`measureLayoutMismatch`、`LAYOUT_MISMATCH_THRESHOLD` 及类型经 `packages/docparse/src/index.ts` 导出；`check:boundaries` 0 违规（新文件不引 `node:*`）。 |
| 无密钥入库 | PASS | 对 10 个新增/修改文件做 `api[_-]?key|secret|password|passwd|token=|PRIVATE KEY` 扫描，`NO_SECRET_SCAN_DONE`（无命中）。 |
| 基线与越界核对 | 一致 | 验收前后 `git status --porcelain` 为同一份 10 项清单；本轮只新增两份 QA 报告与 `%TEMP%` 探针。 |

## 八、规格疑问（非阻塞，需负责人确认范围）

1. **task 4「`> 1%` 时置 `CourseGraph.docs[].layoutMismatch = true`」未实现、未测试**
   - 规格：`examgraph.md` §3.2「…该文档标记 `layoutMismatch = true`」；§6.7「`layoutMismatch === true`：不画框…」。
   - 实际：`packages/docparse/src/mismatch.ts` 只返回 `layoutMismatch` 布尔值；全仓检索 `measureLayoutMismatch|layoutMismatch:` 仅命中 schema 字段（`packages/schema/src/course.ts:168`）、`mismatch.ts` 与其测试，没有 CourseGraph/DocMeta 构建代码调用它。`feature_list.json` 的 AC2/AC3 check 均写明「输入判定函数」，故 AC 判定不受影响。
   - 建议：明确该接线归 PARSE-08 还是后续 feature；若仍属本 feature，请补「构建 DocMeta 时字段置位」的用例并复验。
2. **「原生 PDF 不计入 PPTX 失配率」无聚合实现**
   - 当前只有单对 `PageSize → boolean` 的纯函数，没有遍历文档/区分 `kind` 的聚合层。该条在现有接口下天然成立（原生 PDF 不参与调用），但若后续要做整库失配率统计，需要新增聚合函数与测试。
3. **阈值比较的精度处理**：`mismatch.ts:38` 用 12 位有效数字收敛，比 1% 大但相对量级小于约 `1e-12` 的偏差会被收敛为恰好 1% 而判 `false`。这是为「恰好 1%」抗浮点噪声做的取舍，实际 PDF 尺寸为整数点值，影响可忽略；记录备查。
4. **真实渲染对照缺位**：AC2 check 指定「实际渲染件对照由 PARSE-08 提供」，本轮无 PARSE-08 产物，未验证真实 PPTX→PDF 页尺寸；不属本 feature 的 AC 失败依据。

## 九、结论摘要

PARSE-07 round 1 的 AC1–AC3 全部 PASS：1709 个真实块归一化零违例，阈值等值/两侧与非等比拉伸判定均正确，`pnpm verify` 退出码 0。需负责人确认两点范围归属：task 4 的 `CourseGraph.docs[].layoutMismatch` 接线尚无代码（AC 只要求判定函数），以及「原生 PDF 不计入失配率」没有聚合层。若确认属本 feature，应补接线与用例后开 round 2；否则归档为 PASS。
