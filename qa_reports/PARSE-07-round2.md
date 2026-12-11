# 验收报告 · PARSE-07

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-07 |
| feature_title | EMU 坐标归一化到 0~1，并计算 PPTX 与转出 PDF 的长宽比偏差，用于判定 bbox 高亮是否可用。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-10 / T3**（`feature_list.json` 的 `day: "T3"`；本次验收命令实际执行于 2026-12-10 01:15–01:19） |
| 报告生成时间 | 2026-12-10 01:22 |
| 代码基线 | `05fbe87285ce6e9da7eeefcef3a2fe3d74b82abe`（HEAD）+ **未提交工作区变更**：新增 `packages/docparse/src/pptx/normalize.ts`、`packages/docparse/src/mismatch.ts`、`packages/docparse/src/pptx/reading-order.ts`、`packages/docparse/src/__tests__/{pptx-normalize,mismatch,pptx-reading-order}.test.ts`、`scripts/parse07-real-samples.test.ts`；修改 `packages/docparse/src/index.ts`、`packages/docparse/src/pptx/parse.ts`、`packages/docparse/src/pptx/shapes.ts`。验收前后 `git status --porcelain` 为同一份 12 项清单（本报告写入后仅多出两份 round 2 报告）。 |
| 验收方 | qa-parse-06-07-round2（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS**（§八 记录一条 task 级范围缺口，不影响 AC 判定） |

> 权限声明：本轮只读源码、规格、测试与夹具，执行命令，在 `%TEMP%\qa-parse0607-round2` 下编写只读探针（不写入仓库），仅新增 `qa_reports/PARSE-06-round2.md` 与 `qa_reports/PARSE-07-round2.md`。未修改任何源码、测试断言、夹具、schema 或规格文件。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 包内用例 `7 passed`；真实样本守卫 `1 passed`（`samples=4 pages=208 locatedBlocks=1709`）；验收方独立探针逐文件统计 `violations=0`，合计 208 页 / 1709 个可绘块，越界、翻转、缺失 bbox 均为 0（§六 AC1）。 |
| AC2 | PASS | 阈值用例 `4 passed`；独立探针逐例给出同比例 `false`、0.99% `false`、恰好 1% `false`（1:1 与 16:9 两种基准）、1.01% `true`、1.1% `true`，并打印两种尺寸与相对偏差（§六 AC2）。 |
| AC3 | PASS | 用例 `3 passed`；独立探针对同一份 16:9 PPTX，等比 1280×720 / 1920×1080 为 `false`，非等比 1280×768 / 1024×768 为 `true`（§六 AC3）。 |

> 总判定规则：全部 AC 为 PASS 且附加检查（`pnpm verify` 退出码 0、包边界 0 违规、无 schema 破坏、无密钥）全过 → `PASS`。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL / BLOCKED。

- **AC1**：`normalizeBBox` 以 `sldSz` 的 `cx/cy` 分别归一化，先做 `min/max` 翻转修正、再 clamp 到 `[0,1]`；`shapes.ts` 的 `toBBox` 已改为调用它，因此解析产物（合成 6 夹具 11 页 + 真实 4 课件 208 页）全部落在 `[0,1]` 且 `x0≤x1`、`y0≤y1`。
- **AC2**：`measureLayoutMismatch` 计算 `|slideAspect − pdfAspect| / slideAspect`，与 `0.01` 比较；比较前按 12 位有效数字收敛，避免「恰好 1%」因浮点误差被判 `true`。探针中 1:1 与 16:9 两种基准的恰好 1% 均为 `false`，+1 EMU 的 1.0000082% 为 `true`。
- **AC3**：非等比拉伸使 `pdfAspect` 偏离 `16/9`，相对偏差 6.25%（5:3）与 25%（4:3），均 `true`；等比 16:9 的 1280×720 与 1920×1080 均 `false`。

**任务覆盖（`feature_list.json` tasks）**：① EMU → `x/cxPage`、`y/cyPage` —— `normalize.ts` + AC1 探针；② clamp 与翻转修正 —— AC1 探针（越界/翻转/整页/半页四例）；③ 读出 PDF 页宽高并计算相对偏差 —— `mismatch.ts` + AC2 探针；④ `>1%` 置 `CourseGraph.docs[].layoutMismatch = true` —— **本候选版本没有任何调用点**（见 §八 第 1 条）。

**覆盖充分性判断（不只看文件名）**

- 强项：`pptx-normalize.test.ts` 既有纯函数边界（整页、按页宽高分别归一化、越界 clamp、翻转修正、非法页尺寸抛错），也有经 `parsePptx` 的产物级断言（全部合成夹具 + 越界形状被 clamp）；`scripts/parse07-real-samples.test.ts` 真实读取 4 份 PPTX、208 页逐块断言，缺样本时 `skipIf` 跳过（本轮样本齐备，实际执行）；`mismatch.test.ts` 覆盖等值、两侧、等比/非等比与非法尺寸。验收方探针与这些结论一致。
- 不足 1：task 4 的「置 `CourseGraph.docs[].layoutMismatch`」没有任何实现代码或测试。全仓检索 `measureLayoutMismatch|layoutMismatch:` 只命中 `packages/schema` 字段定义与 JSON Schema、`mismatch.ts` 返回值、`index.ts` 导出和三份测试，没有 CourseGraph/DocMeta 构建处。见 §八 第 1 条与 §五。
- 不足 2：AC2 evidence 的「原生 PDF 不计入 PPTX 失配率」没有聚合层可验证——库内只有单对尺寸的纯函数，没有「遍历文档并按 kind 决定是否参与」的代码。当前接口下该条天然成立（原生 PDF 不会作为参数传入），但无法由机器用例证明聚合行为。
- 不足 3：AC2 check 写明「实际渲染件对照由 PARSE-08 提供」，本轮无 PARSE-08 产物，未做真实 PPTX→PDF 页尺寸对照；与 check 的分工一致，不作为本 feature 的失败依据。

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

# 3) AC2：阈值两侧与等值
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/mismatch.test.ts -t "阈值两侧与等值"

# 4) AC3：等比 / 非等比拉伸
pnpm exec vitest run src/__tests__/mismatch.test.ts -t "非等比拉伸"

# 5) 同批次全量检查（PARSE-06 与 PARSE-07 共用）
cd H:\ExamGraph
pnpm verify
```

**独立探针（补充证据）**

- `%TEMP%\qa-parse0607-round2\probe-normalize.mts`：读取 `data/fixtures/pptx/manifest.json` 中全部 `format=pptx` 样本，逐文件统计页数、可绘块数与违例数，并直接打印 `normalizeBBox` 的整页/越界/翻转/半页/非法尺寸结果。
- `%TEMP%\qa-parse0607-round2\probe-mismatch.mts ac2|ac3`：对 `measureLayoutMismatch` 输入已知尺寸对，打印 `slideAspect`、`pdfAspect`、`relativeDeviation`、`layoutMismatch`。

探针是临时只读脚本，不随仓库交付；输入尺寸已在 §六 逐例列出，按相同数值直接调用 `measureLayoutMismatch` 即可复现。

**复现稳定性**：AC1–AC3 每次必现通过（定向用例与探针各执行 2 次，结果一致）。

**最小复现数据**：`packages/docparse/src/testing/fixtures.ts`（6 规格 11 页）+ 真实 4 份 PPTX（`data/fixtures/pptx/`）；阈值用内联尺寸对（1000×1000 vs 1009.9/1010/1010.1/1011×1000 等），不需要外部 PDF。

## 五、解决方案

**AC1–AC3 无行为修复需求。**

非 AC / task 级事项的处理建议：

- **task 4 的接线**：`CourseGraph.docs[].layoutMismatch` 目前没有任何生产代码写入。`docs/handoff.md` §十一「PARSE-05/07–11、AGENT-02」行已写明「失配函数先用已知尺寸，真实转换在 PARSE-08」，而 `feature_list.json` 的 AC2/AC3 check 也只要求「输入判定函数」。因此本报告按 AC 判 PASS，但请在 `AGENTS.md` §9 或日报中明确该字段的写入归属（PARSE-08 或后续 GRAPH/AGENT 类 feature），避免后续把 task 当作已交付。
- **若负责人认定 task 4 属本 feature 范围**：需新增构建 `DocMeta` 的位置调用 `measureLayoutMismatch(slideSize, pdfPageSize)` 并写入布尔值，补「字段被置位」用例后开 round 3。
- **「原生 PDF 不计入失配率」**：若后续要做整库失配率统计，建议新增只接收 `{kind:'pptx'|'pdf', sizes}` 列表的纯函数并补测试；当前纯函数形态下该条天然成立。
- **回归风险**：若修改 `normalize.ts` 的 clamp/翻转或 `mismatch.ts` 的阈值，需复跑 AC1–AC3、`pptx-normalize.test.ts` 与 `mismatch.test.ts` 全文件、`scripts/parse07-real-samples.test.ts`，并复验 PARSE-08 的渲染对照。

## 六、证据附录

### AC1

**执行命令 1（包内用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/pptx-normalize.test.ts
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 73ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  01:15:59
   Duration  779ms (import 60%, tests 18%, transform 18%, worker 4%)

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

 ✓ scripts/parse07-real-samples.test.ts > PARSE-07 AC1 —— 真实 PPTX 全样本 > 所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1 2509ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  01:16:00
   Duration  3.20s (tests 89%, import 8%, transform 3%)

```

**执行命令 3（独立探针：逐文件统计 + `normalizeBBox` 直接盘点）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-normalize.mts"
```

**真实输出 3**

```text
computer-networks/01-overview.pptx: pages=144 locatedBlocks=1256 violations=0
probability/lecture-1-4-classical-model.pptx: pages=39 locatedBlocks=295 violations=0
microeconomics/friberg-supply-and-demand.pptx: pages=12 locatedBlocks=93 violations=0
physiology/phyl142l-heart-circulation.pptx: pages=13 locatedBlocks=65 violations=0
TOTAL pages=208 locatedBlocks=1709 missingBBox=0 violations=0
--- normalizeBBox 直接盘点 ---
整页: {"x0":0,"y0":0,"x1":1,"y1":1}
越界(-100,-50,13000000,8000000): {"x0":0,"y0":0,"x1":1,"y1":1}
翻转(400,300,200,100): {"x0":0.2,"y0":0.1,"x1":0.4,"y1":0.3}
半页(0,0,6096000,3429000): {"x0":0,"y0":0,"x1":0.5,"y1":0.5}
非正页尺寸: 抛出 RangeError: 页面尺寸必须为正数：0×1
```

**判定**：AC1 PASS。4 份真实课件 208 页共 1709 个可绘块，越界、翻转、缺失 bbox 均为 0；全部合成夹具页面同样通过产物级断言（命令 1）。clamp、翻转修正与非法尺寸拒绝在直接调用中可见。

### AC2

**执行命令 1（阈值等值与两侧用例）**

```powershell
cd H:\ExamGraph\packages\docparse; $env:NO_COLOR='1'; pnpm exec vitest run src/__tests__/mismatch.test.ts -t "阈值两侧与等值"
```

**真实输出 1**

```text

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/mismatch.test.ts (7 tests | 3 skipped) 3ms

 Test Files  1 passed (1)
      Tests  4 passed | 3 skipped (7)
   Start at  01:16:00
   Duration  479ms (import 59%, transform 20%, worker 17%, tests 3%)

```

**执行命令 2（独立探针：逐例打印两种尺寸、相对偏差与布尔值）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-mismatch.mts" ac2
```

**真实输出 2**

```text
LAYOUT_MISMATCH_THRESHOLD=0.01 probe=ac2
--- AC2 阈值等值与两侧 ---
16:9 同比例 (12192000x6858000 vs 960x540): slideAspect=1.7777777777777777 pdfAspect=1.7777777777777777 relativeDeviation=0 layoutMismatch=false
4:3 同比例 (9144000x6858000 vs 800x600): slideAspect=1.3333333333333333 pdfAspect=1.3333333333333333 relativeDeviation=0 layoutMismatch=false
小于 1% (1000x1000 vs 1009.9x1000): slideAspect=1 pdfAspect=1.0099 relativeDeviation=0.00990000000000002 layoutMismatch=false
恰好 1% (1000x1000 vs 1010x1000): slideAspect=1 pdfAspect=1.01 relativeDeviation=0.010000000000000009 layoutMismatch=false
略高于 1% (1000x1000 vs 1010.1x1000): slideAspect=1 pdfAspect=1.0101 relativeDeviation=0.010099999999999998 layoutMismatch=true
1.1% (1000x1000 vs 1011x1000): slideAspect=1 pdfAspect=1.011 relativeDeviation=0.010999999999999899 layoutMismatch=true
16:9 恰好 1% (12192000x6858000 vs 12313920x6858000): slideAspect=1.7777777777777777 pdfAspect=1.7955555555555556 relativeDeviation=0.010000000000000064 layoutMismatch=false
16:9 略高于 1% (12192000x6858000 vs 12313921x6858000): slideAspect=1.7777777777777777 pdfAspect=1.795555701370662 relativeDeviation=0.010000082020997433 layoutMismatch=true
16:9 略低于 1% (12192000x6858000 vs 12313919x6858000): slideAspect=1.7777777777777777 pdfAspect=1.7955554097404491 relativeDeviation=0.009999917979002695 layoutMismatch=false
```

**判定**：AC2 PASS。同比例与恰好 1%（含 1:1 与 16:9 两种基准）均 `false`；1.0099、0.99999 等低于 1% 均 `false`；1.01%、1.1% 与 16:9 下 +1 EMU 的 1.0000082% 均 `true`。原生 PDF 不在本纯函数输入范围内，不参与该判定。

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
   Start at  01:16:00
   Duration  469ms (import 57%, transform 22%, worker 17%, tests 4%)

```

**执行命令 2（独立探针：同一 16:9 PPTX 对等比/非等比 PDF 尺寸）**

```powershell
cd H:\ExamGraph; $env:NO_COLOR='1'; pnpm exec tsx "$env:TEMP\qa-parse0607-round2\probe-mismatch.mts" ac3
```

**真实输出 2**

```text
LAYOUT_MISMATCH_THRESHOLD=0.01 probe=ac3
--- AC3 等比 / 非等比拉伸（同一 16:9 PPTX）---
等比 1280x720 (16:9): pdfAspect=1.7777777777777777 relativeDeviation=0 layoutMismatch=false
等比 1920x1080 (16:9): pdfAspect=1.7777777777777777 relativeDeviation=0 layoutMismatch=false
非等比 1280x768 (5:3): pdfAspect=1.6666666666666667 relativeDeviation=0.0624999999999999 layoutMismatch=true
非等比 1024x768 (4:3): pdfAspect=1.3333333333333333 relativeDeviation=0.25 layoutMismatch=true
```

**判定**：AC3 PASS。同一份 16:9 PPTX，等比 PDF 均 `false`；两组非等比拉伸（偏差 6.25%、25%）均超过 1% 并置 `true`。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（退出码 0） | 与 PARSE-06 同一份共同基线执行一次，原文见 `qa_reports/PARSE-06-round2.md` §七（完整日志 `C:\Users\lx8nb\AppData\Local\Temp\qa-parse0607-round2\verify-round2.log`）。关键行：`packages/docparse test:  Test Files  10 passed (10)` / `Tests  117 passed (117)`；根级 `Test Files  5 passed (5)` / `Tests  50 passed (50)`（含本 feature 的 `samples=4 pages=208 locatedBlocks=1709`）；`合计：43 个文件，0 处违规（允许范围：0）`；`PASS  根 tsconfig 无错误`；四种严格模式反例 `PASS`；`VERIFY_EXITCODE=0`。 |
| 本 feature 的公开契约 | PASS | 未改任何 schema 字段；`normalizeBBox`、`measureLayoutMismatch`、`LAYOUT_MISMATCH_THRESHOLD` 与类型经 `packages/docparse/src/index.ts` 导出（附加、非破坏）。`check:boundaries` 对 docparse 28 个源文件 0 违规，新文件不引 `node:*`。 |
| 无密钥入库 | PASS | 对 `packages/docparse/src` 检索 `api[_-]?key|secret|password|passwd|token=|PRIVATE KEY`（不区分大小写）：`No matches found`。 |
| 基线与越界核对 | 一致 | 验收开始与 `pnpm verify` 结束后的 `git status --porcelain` 逐行比对无差异（HEAD 仍为 `05fbe87…`）；本轮只写两份 round 2 报告与 `%TEMP%` 探针。 |
| Zod schema 导出 | 不适用 | 未改 `packages/schema` 的 Zod 定义，无需 `schema:export`。 |

## 八、规格疑问

1. **task 4「`>1%` 时置 `CourseGraph.docs[].layoutMismatch = true`」在本候选版本没有实现与测试**
   - 规格：`examgraph.md` §3.2「该文档标记 `layoutMismatch = true`」；§6.7「`layoutMismatch === true`：不画框…」；`feature_list.json` PARSE-07 tasks 第 4 条。
   - 实际：`packages/docparse/src/mismatch.ts` 只返回布尔值。全仓检索 `measureLayoutMismatch|layoutMismatch:` 只命中 `packages/schema/src/course.ts:168` 与 JSON Schema 的字段定义、`mismatch.ts` 的返回值、`index.ts` 的导出、以及 `mismatch.test.ts`；没有任何 CourseGraph/DocMeta 构建代码调用它（仓库内 `CourseGraph` 只出现在 `packages/schema`，没有构建方）。
   - 分工依据：`docs/handoff.md` §十一「PARSE-05/07–11、AGENT-02」行写明「失配函数先用已知尺寸，真实转换在 PARSE-08」；`feature_list.json` 的 AC2/AC3 check 也只要求「输入判定函数」。
   - 判断：AC1–AC3 判定不受影响；但 task 4 应按「未交付」记录。建议负责人在 `AGENTS.md` §9 或日报中把该字段的写入明确归 PARSE-08 或后续 feature。
   - 需裁决方：项目负责人。

2. **「原生 PDF 不计入 PPTX 失配率」没有聚合实现**
   - 当前只有单对 `PageSize → 判定结果` 的纯函数；原生 PDF 只要不作为参数传入即天然排除。若后续要做整库失配率统计，需要新增聚合函数与测试。

3. **阈值比较的精度取舍**
   - `mismatch.ts:38` 用 `toPrecision(12)` 收敛后再与 `0.01` 比较：比 1% 大、但相对量级小于约 `1e-12` 的偏差会被收敛为恰好 1% 而判 `false`。探针中 16:9 下 +1 EMU（1.0000082%）已判 `true`，说明实际整数页面尺寸不受影响；该取舍是为「恰好 1%」抗浮点噪声，记录备查。

4. **真实渲染对照缺位**
   - AC2 check 指定「实际渲染件对照由 PARSE-08 提供」，本轮无 PARSE-08 产物，未验证真实 PPTX→PDF 页尺寸；不属本 feature 的 AC 失败依据。

## 九、结论摘要

PARSE-07 round 2 在本基线的独立取证下 AC1–AC3 全部 PASS：真实 4 份课件 208 页 1709 个可绘块归一化零违例，clamp/翻转/非法尺寸行为正确；阈值等值（1:1 与 16:9）为 `false`、两侧与非等比拉伸判定正确。共同基线 `pnpm verify` 退出码 0。唯一需负责人确认的是 task 4 的 `CourseGraph.docs[].layoutMismatch` 写入归属：AC 只要求判定函数，`docs/handoff.md` 已把真实转换/接线留给 PARSE-08，但该字段目前确实没有任何写入点。
