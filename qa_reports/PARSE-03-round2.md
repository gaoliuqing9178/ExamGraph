# 验收报告 · PARSE-03

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-03 |
| feature_title | 遍历 p:spTree 抽取文本形状、表格、组合形状、图片、SmartArt、图表的块，产出带坐标的 DocBlock[]。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-09 / T2**（`feature_list.json` 的 `day: "T2"`；本次验收命令实际执行于 2026-12-09 14:19–14:25） |
| 报告生成时间 | 2026-12-09 14:26 |
| 代码基线 | `0dd3454a4e18d63082d224fb9ff336ac8a01fad9`（HEAD）+ **未提交工作区变更**（含本轮重建的 6 个合成夹具与 `.gitignore`；`git status --porcelain --untracked-files=all` 原文见 §七）。验收前后工作区清单一致，验收方未修改任何源码、测试断言、schema、夹具、真值或规格文件。 |
| 验收方 | qa-parse-03-04-round2（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

> 权限声明：本轮只读源码与规格，执行命令，构造只读探针（全部位于 `%TEMP%\qa-parse-r2`，不写入仓库），写入 `qa_reports/PARSE-03-round2.md` 与 `qa_reports/PARSE-04-round2.md`。未改动仓库任何受控文件。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 上一轮的超时已消失：同一守卫连续 3 次均在 5.8–5.9 s 内通过、退出码 0；独立逐页对照 208 页、1478 个真值单元，TP=1478/FP=0/FN=0、P=R=1.0000、逐份偏差 0%；`pnpm verify` 中该用例 2765 ms 通过。证据见 §六 AC1。 |
| AC2 | PASS | 4 条组合坐标用例全绿：单层缩放/偏移、嵌套组合、90° 旋转外接矩形、缺 chOff/chExt 时保留子块并告警；断言精度 1e-6～1e-7，远小于 0.01。对照真值来自 `docs/upstream-reuse.md` 第 58 行的 pptxtojson@3.0.2 实测。 |
| AC3 | PASS | 3×4 表格产出 12 个块，id 为 `sp5!r1c1` … `sp5!r3c4`，`sp5!r2c3` 文本为 `g`，role 全为 body；相邻单元格 bbox 边界相接。 |
| AC4 | PASS | 乱序夹具按 sldIdLst 还原；空白页保留原页号且 `blocks: []`；empty-slide 不抛错；4 个合成夹具页内 ID 唯一。真实 4 份课件 208 页：页号连续、空页 0、重复 ID 页 0；生理学 6 个纯图页均有 image 块且 `hasTextLayer=false`。 |

## 三、通过 / 失败原因

全部 AC 达成。上一轮唯一的 FAIL（`scripts/parse03-metrics.test.ts` 未设用例超时、默认 5 s 下反复 `TestTimeoutError` 并拖垮 `pnpm verify`）已确认消失：

- **期望**：该守卫在真实样本（5.7 MB、208 页）上稳定通过，且 `pnpm verify` 退出码 0。
- **实际**：`scripts/parse03-metrics.test.ts:70-151` 为用例显式传入 `60_000` ms 超时；连续 3 次运行用例本体耗时 5801 / 5836 / 5894 ms，均 `Test Files 1 passed (1)`、退出码 0；`pnpm verify` 中 2765 ms 通过，整条命令退出码 0。指标阈值（`dev<0.1`、P/R≥0.98、`pages≥200`）未被放宽。
- **上一轮非 AC 发现**：合成夹具已与 builder 重新同步（6 个夹具 + `sample.pptx` 逐字节一致）；备注断言已改为从 `notesHeavySpec.slides[].notes` 派生；真值缺失时守卫会失败而非静默 skip；Office 锁文件已被 `.gitignore` 的 `~$*` 忽略且不在 `git status` 中。详见 §八。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 7 / Node 22 / pnpm 11。命令默认在 `H:\ExamGraph` 执行。

```powershell
cd H:\ExamGraph

# 1) 连续 3 次运行 AC1 指标守卫，记录每次耗时与退出码
for ($i=1; $i -le 3; $i++) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  pnpm exec vitest run scripts/parse03-metrics.test.ts
  $code = $LASTEXITCODE
  $sw.Stop()
  Write-Output "EXITCODE=$code ELAPSED_MS=$($sw.ElapsedMilliseconds)"
}

# 2) AC1 的独立逐页对照（只读探针，脚本见 §六 AC1）
pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac1-truth.ts"

# 3) AC2 / AC3 / AC4 定向用例（每项单独执行）
cd H:\ExamGraph\packages\docparse
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC2" --reporter=verbose
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC3" --reporter=verbose
pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC4" --reporter=verbose

# 4) AC4 的真实样本补充核对（只读探针，脚本见 §六 AC4）
cd H:\ExamGraph
pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac4-real.ts"

# 5) 共同基线全量检查
pnpm verify
```

**复现稳定性**：AC1 守卫 3/3 必现通过（5801 / 5836 / 5894 ms）；AC2/AC3/AC4 每次必过。`pnpm verify` 退出码 0。

**最小复现数据**：

- AC1：`data/fixtures/pptx/{computer-networks,probability,microeconomics,physiology}/*.pptx`（共 208 页）+ `data/fixtures/pptx/parse03-truth.json`
- AC2/AC3/AC4：内存合成夹具（`packages/docparse/src/testing/fixtures.ts`）；AC4 另用上述 4 份真实 PPTX

**只读探针脚本**（验收方本轮编写，位于 `%TEMP%\qa-parse-r2\`）：

- `ac1-truth.ts`：逐页按 id+原文比对真值与解析结果（见 §六 AC1）
- `ac4-real.ts`：页号连续性、空页、页内 ID 唯一、纯图页 image 块（见 §六 AC4）
- `fixtures-sync.ts`：内存重建 6 个夹具与落盘文件逐字节比较（见 §八）

## 五、解决方案

**本 feature 无行为修复需求。**

交付前仍需完成（非 AC 阻塞）：

1. 把 `data/fixtures/pptx/parse03-truth.json`、`data/fixtures/pptx/parse03-truth-review.md`、`scripts/parse03-metrics.test.ts`、`scripts/parse03-truth.ts`、`packages/docparse/src/testing/truth.ts` 一并纳入提交；真值文件当前仍是未跟踪的 `??` 产物，若漏提交会丢失 AC1 的对照件。
2. 保持 `pnpm fixtures:build` 的产物与 builder 同步（本轮已一致，见 §八）。
3. Office 锁文件已被 `~$*` 全局忽略，不需要也不应提交。

**建议（不阻塞）**：

- 给 `scripts/parse03-metrics.test.ts` 补一条变异守卫（在真值副本中删一个 run 或改一个字符，确认守卫变红），以证明指标守卫有区分力。
- `parse03-truth-review.md` 补齐复核人、复核日期与“复核前未参考解析输出”的声明（本轮按派工单将其视为负责人已确认的对照件）。

**验收复跑清单**：无需复跑；如需回归，AC1–AC4 与 `pnpm verify` 按 §四 全跑。

## 六、证据附录

### AC1

**执行命令 1（连续 3 次运行指标守卫）**

```powershell
cd H:\ExamGraph
for ($i=1; $i -le 3; $i++) {
  Write-Output "===== RUN $i ====="
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  pnpm exec vitest run scripts/parse03-metrics.test.ts *>&1 | Tee-Object -Variable out
  $code = $LASTEXITCODE
  $sw.Stop()
  Write-Output "EXITCODE=$code ELAPSED_MS=$($sw.ElapsedMilliseconds)"
}
```

**真实输出**

```text
===== RUN 1 =====

 RUN  v5.1.2 H:/ExamGraph

stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 5804ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 5801ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  14:19:01
   Duration  7.09s (tests 91%, import 7%, transform 2%)

EXITCODE=0 ELAPSED_MS=10719
===== RUN 2 =====

 RUN  v5.1.2 H:/ExamGraph

stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 5838ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 5836ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  14:19:11
   Duration  7.08s (tests 91%, import 7%, transform 2%)

EXITCODE=0 ELAPSED_MS=9959
===== RUN 3 =====

 RUN  v5.1.2 H:/ExamGraph

stdout | scripts/parse03-metrics.test.ts > PARSE-03 AC1 —— 200 张真实可见幻灯片 > 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98%
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
[total] pages=208 truth=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000

 ✓ scripts/parse03-metrics.test.ts (1 test) 5896ms
   ✓ PARSE-03 AC1 —— 200 张真实可见幻灯片 (1)
     ✓ 逐份文本块计数偏差 < 10%，总精确率与召回率 ≥ 98% 5894ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  14:19:21
   Duration  7.11s (tests 92%, import 6%, transform 1%)

EXITCODE=0 ELAPSED_MS=9921
```

**执行命令 2（独立逐页对照，不复用守卫输出）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac1-truth.ts"
```

**真实输出**

```text
[computer-networks] pages=144 truth=1141 actual=1141 TP=1141 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  p1: truth=2 actual=2 逐项顺序一致=true
  p73: truth=3 actual=3 逐项顺序一致=true
  p144: truth=25 actual=25 逐项顺序一致=true
[probability] pages=39 truth=202 actual=202 TP=202 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  p1: truth=4 actual=4 逐项顺序一致=true
  p20: truth=2 actual=2 逐项顺序一致=true
  p39: truth=1 actual=1 逐项顺序一致=true
[microeconomics] pages=12 truth=77 actual=77 TP=77 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  p1: truth=7 actual=7 逐项顺序一致=true
  p7: truth=6 actual=6 逐项顺序一致=true
  p12: truth=7 actual=7 逐项顺序一致=true
[physiology] pages=13 truth=58 actual=58 TP=58 FP=0 FN=0 P=1.0000 R=1.0000 dev=0.00%
  p1: truth=4 actual=4 逐项顺序一致=true
  p7: truth=0 actual=0 逐项顺序一致=true
  p13: truth=10 actual=10 逐项顺序一致=true
[total] pages=208 truth=1478 actual=1478 TP=1478 FP=0 FN=0 P=1.0000 R=1.0000
EXITCODE=0
```

**判定**：PASS。逐份偏差均为 0%（<10%），总精确率/召回率 1.0000（≥98%），208 页（≥200）；守卫在 3 次连续运行中稳定通过，且 `pnpm verify` 中该用例 2765 ms 通过（见 §七）。

### AC2

**执行命令**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC2" --reporter=verbose
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 标题与正文各自成块，id 来自 cNvPr，按段落合并
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > bbox 用 sldSz 归一化到 0~1
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 占位符没有自带 xfrm 时继承版式几何
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致 17ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 嵌套组合逐层叠加变换 6ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 旋转 90° 的 bbox 按外接矩形计算 7ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 组合缺少 chOff/chExt 时保留子块并记 warning，不中断整页 14ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 乱序文件名按 sldIdLst 还原为演示顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 空白页保留原页号且零块，相邻页仍指向原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > empty-slide 夹具零块不抛错
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 所有夹具的页内块 ID 唯一
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 纯图页产出可引用的 image 块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 图表取类别名与系列名生成文本块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > SmartArt 退化为 image 块并告警
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段

 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Start at  14:24:41
   Duration  630ms (import 64%, transform 17%, tests 15%, worker 4%)
```

**上游对照值来源**：`docs/upstream-reuse.md` 第 58 行记录：组原点 (100,50) pt、子原点 (40,20) pt、两轴缩放 2，两个子形状页内 `(x,y,w,h)` 真值为 `(120,130,60,30)`、`(200,70,40,20)`，由 pptxtojson@3.0.2 隔离探针实测并加组原点后逐项相等。单测以 `toBeCloseTo(…, 6/7)` 比较，误差远小于 0.01。

**判定**：PASS。

### AC3

**执行命令**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC3" --reporter=verbose
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 标题与正文各自成块，id 来自 cNvPr，按段落合并
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > bbox 用 sldSz 归一化到 0~1
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 占位符没有自带 xfrm 时继承版式几何
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 嵌套组合逐层叠加变换
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 旋转 90° 的 bbox 按外接矩形计算
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 组合缺少 chOff/chExt 时保留子块并记 warning，不中断整页
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块 19ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠 5ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 乱序文件名按 sldIdLst 还原为演示顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 空白页保留原页号且零块，相邻页仍指向原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > empty-slide 夹具零块不抛错
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 所有夹具的页内块 ID 唯一
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 纯图页产出可引用的 image 块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 图表取类别名与系列名生成文本块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > SmartArt 退化为 image 块并告警
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段

 Test Files  1 passed (1)
      Tests  2 passed | 22 skipped (24)
   Start at  14:24:43
   Duration  612ms (import 70%, transform 17%, tests 9%, worker 4%)
```

**判定**：PASS（12 块、id `sp5!r1c1`…`sp5!r3c4`、`sp5!r2c3` 文本 `g`、role 全 body 均由断言验证）。

### AC4

**执行命令 1（合成夹具定向用例）**

```powershell
cd H:\ExamGraph\packages\docparse; pnpm exec vitest run src/__tests__/pptx-shapes.test.ts -t "PARSE-03 AC4" --reporter=verbose
```

**真实输出**

```text
 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 标题与正文各自成块，id 来自 cNvPr，按段落合并
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > bbox 用 sldSz 归一化到 0~1
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC1 —— 文本形状与基础坐标 > 占位符没有自带 xfrm 时继承版式几何
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > chOff/chExt 与 off/ext 的缩放偏移与上游对照结果一致
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 嵌套组合逐层叠加变换
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 旋转 90° 的 bbox 按外接矩形计算
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC2 —— 组合形状子坐标 > 组合缺少 chOff/chExt 时保留子块并记 warning，不中断整页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 3x4 表格产出 12 个可定位的块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC3 —— 表格单元格 > 单元格 bbox 落在表格框内且互不重叠
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 乱序文件名按 sldIdLst 还原为演示顺序 20ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 空白页保留原页号且零块，相邻页仍指向原页 9ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > empty-slide 夹具零块不抛错 6ms
 ✓ src/__tests__/pptx-shapes.test.ts > PARSE-03 AC4 —— 页序、空页与页内 ID 唯一 > 所有夹具的页内块 ID 唯一 32ms
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 纯图页产出可引用的 image 块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > 图表取类别名与系列名生成文本块
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-03 其他形状：图片 / 图表 / SmartArt > SmartArt 退化为 image 块并告警
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > notes-heavy 三页备注逐页归属原页
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 无备注页不产生伪备注
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注页只有页码占位符时不当作备注正文
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC1 —— 备注收录与归属 > 备注原文保真：引号与 XML 实体解码后不变
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC2 —— 备注 order 与正文序列 > 插入备注不改变正文块的 ID 与相对顺序
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 结构化片段包含备注原文与页/块引用
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 字符串渲染带确定性头行，正文与备注片段逐项匹配
 ↓ src/__tests__/pptx-shapes.test.ts > PARSE-04 AC3 —— 抽取输入 > 无备注页不产生备注片段

 Test Files  1 passed (1)
      Tests  4 passed | 20 skipped (24)
   Start at  14:24:45
   Duration  672ms (import 60%, tests 21%, transform 15%, worker 4%)
```

**执行命令 2（真实样本补充核对，不与上面复用）**

```powershell
cd H:\ExamGraph; pnpm exec tsx "C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\ac4-real.ts"
```

**真实输出**

```text
computer-networks: pages=144/144 页号连续=true 空页=[] 重复ID页=[] 
probability: pages=39/39 页号连续=true 空页=[] 重复ID页=[] 
microeconomics: pages=12/12 页号连续=true 空页=[] 重复ID页=[] 
physiology: pages=13/13 页号连续=true 空页=[] 重复ID页=[] 
  纯图页 3: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 全部块=2
  纯图页 5: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 全部块=2
  纯图页 7: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 全部块=2
  纯图页 8: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 全部块=2
  纯图页 10: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 全部块=2
  纯图页 12: image块=1 id=[sp2] 文本块=0 hasTextLayer=false 全部块=2
EXITCODE=0
```

（纯图页“全部块=2”= 1 个 image 块 + 1 个 note 块，符合 PARSE-04 备注保留；正文文本块为 0。）

**判定**：PASS。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 2026-12-09 14:23 在 `HEAD 0dd3454 + 未提交变更` 执行，`VERIFY_EXITCODE=0`。lint 通过；typecheck 9 个 workspace 全部 `Done`；各 workspace 测试：schema 77、docparse 75、db 38 passed + 6 skipped、engine/media/agent/eval/web/api 各 1–4，均 passed；根级 `scripts` 测试 `Test Files 4 passed (4)`、`Tests 49 passed (49)`，其中 `scripts/parse03-metrics.test.ts (1 test) 2765ms` passed；`check:boundaries` 31 文件 0 违规；`check:strict` 正向 PASS；`--negative` 4 个探针全 PASS。完整日志：`C:\Users\lx8nb\AppData\Local\Temp\qa-parse-r2\verify-round2.log`。 |
| `check:boundaries` | PASS | `合计：31 个文件，0 处违规（允许范围：0）`。 |
| `check:strict` / `--negative` | PASS | 正向 `PASS 根 tsconfig 无错误`；反向 TS7006 / TS18047 / TS2532 / TS2375 四个探针全部 `PASS`。 |
| JSON Schema 一致性 | PASS | `pnpm schema:check` → `全部 31 个 schema 一致`，退出码 0。 |
| 公开契约 | PASS | 未改动既有字段形状；新增 `parsePptx`、`readPlaceholderGeometry`、`readSlideShapes`、`readSlideNotes`、`buildExtractionSegments`、`renderExtractionInput` 由 `packages/docparse/src/index.ts` 导出。D1 的 `DocBlock`/`DocPage` 变更为负责人已裁决项。 |
| ADR-3 包边界 | PASS | check:boundaries 0 违规；`packages/docparse/src` 未引入 `node:*`。 |
| 无密钥入库 | PASS | 对 `packages/docparse/src/**/*.ts` 与 `scripts/*.ts` 搜索 `AKIA|PRIVATE KEY|secret_key|api[_-]?key|password=` 无匹配（`NO_MATCH`）。 |
| 基线与越界核对 | 一致 | 验收开始与结束时 `git status --porcelain --untracked-files=all` 相比，仅新增本轮两份 `qa_reports/PARSE-0*-round2.md`；其余清单完全相同。验收方未修改任何源码、测试断言、schema、夹具、真值或规格文件。 |

基线（验收结束时原文）：

```text
 M .gitignore
 M AGENTS.md
 M data/fixtures/pptx/cjk-fonts.pptx
 M data/fixtures/pptx/empty-slide.pptx
 M data/fixtures/pptx/minimal.pptx
 M data/fixtures/pptx/mixed-shapes.pptx
 M data/fixtures/pptx/notes-heavy.pptx
 M data/fixtures/pptx/out-of-order.pptx
 M data/samples/sample.pptx
 M docs/handoff.md
 M package.json
 M packages/docparse/src/index.ts
 M packages/docparse/src/testing/pptx-builder.ts
 M packages/schema/schemas/DocBlock.json
 M packages/schema/schemas/DocPage.json
 M packages/schema/src/__tests__/negative.test.ts
 M packages/schema/src/doc.ts
 M scripts/export-json-schema.test.ts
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
?? qa_reports/PARSE-03-round1.md
?? qa_reports/PARSE-04-round1.md
?? scripts/parse03-metrics.test.ts
?? scripts/parse03-truth.ts
```

（`qa_reports/*-round2.md` 为本轮报告，写入后不计入上表。）

## 八、规格疑问与上一轮非 AC 发现复核（非阻塞）

1. **合成夹具与 builder 同步（上一轮发现 1）——已修复**：用当前 builder 在内存重建 6 个夹具与 `sample.pptx`，与落盘文件逐字节比较：

   ```text
   minimal.pptx built=7701 disk=7701 identical=true
   out-of-order.pptx built=7762 disk=7762 identical=true
   mixed-shapes.pptx built=9432 disk=9432 identical=true
   notes-heavy.pptx built=11746 disk=11746 identical=true
   empty-slide.pptx built=5502 disk=5502 identical=true
   cjk-fonts.pptx built=8414 disk=8414 identical=true
   sample.pptx built=8414 disk=8414 identical=true
   ALL_IDENTICAL=true
   ```

2. **备注页测试断言手抄（上一轮 PARSE-04 发现）——已修复**：`packages/docparse/src/__tests__/pptx-shapes.test.ts` 第 271 行 `const expected = notesHeavySpec.slides.map((slide) => slide.notes ?? '');`，第 349、356–357 行同样从 `notesHeavySpec.slides[]` 取期望文本，未再硬编码备注字符串。

3. **真值缺失时守卫静默 skip（上一轮发现 5）——已修复**：`scripts/parse03-metrics.test.ts:69` 只在 `presentSamples.length === 0` 时 skip；若有真实 PPTX 但缺真值，第 73 行 `expect(existsSync(TRUTH), '缺少对照真值 parse03-truth.json').toBe(true);` 会使用例失败，不再静默通过。

4. **Office 锁文件（上一轮发现 2）——已处理**：`data/fixtures/pptx/computer-networks/~$01-overview.pptx` 仍物理存在，但已被 `.gitignore:30` 的 `~$*` 忽略（`git check-ignore -v` 输出 `.gitignore:30:~$*`），且不在 `git status` 中，不是交付物。

5. **真值抽检记录缺声明人/日期**：`data/fixtures/pptx/parse03-truth-review.md` 仍只有抽样规则、逐课计数与 12 页清单，未写复核人、复核日期与“复核前未参考解析输出”的声明。本轮按派工单将其视为负责人已确认的对照件，不据此判 FAIL；建议提交前补齐，以便 AC1 的人工真值凭据自洽。

6. **AC1 的“人工零块的文档须实际也为零”子句无整份样本覆盖**：manifest 的 4 份 PPTX 均有文本，没有整份零文本文档；本报告用生理学第 7 页（真值 0、实际 0）覆盖页级零块。建议后续补一份纯图片课件，或明确该子句仅作防御性描述。

7. **真值枚举器与解析器的判别独立性**：`packages/docparse/src/testing/truth.ts` 不复用 `shapes.ts` 的块枚举，但仍复用 `readSlideOrder` 与 `sp<id>` / `sp5!r2c1` 命名约定（一对一匹配所需）。1478 个单元 TP=1478/FP=0/FN=0 不能单独证明“抽对原文”，当前依赖 `parse03-truth-review.md` 的 12 页人工抽检。建议补变异守卫，见 §五。

8. **备注 bbox 零几何**：D2 未裁决，`notes.ts` 暂用 `{0,0,0,0}` 占位；消费方不得据此高亮，不属本 AC 判定范围。

## 九、结论摘要

PARSE-03 round 2 的 AC1–AC4 全部 PASS：上一轮的守卫超时已消失（3/3 稳定通过，`pnpm verify` 退出码 0），208 页真实样本指标 P=R=1.0000、逐份偏差 0%，组合坐标、表格单元格、页序/空页/页内 ID 唯一均达标。上一轮的非 AC 发现（夹具不同步、备注断言手抄、真值缺失静默 skip、锁文件）均已处理。交付前只需确保真值与抽检记录随代码一并提交，并建议补齐抽检记录声明与变异守卫。
