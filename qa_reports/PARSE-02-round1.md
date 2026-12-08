# 验收报告 · PARSE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-02 |
| feature_title | PPTX 解包与页序还原。必须严格按 presentation.xml.rels 的顺序取 slide，不得按文件名字典序。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-09 / T2**（按既有报告 `T1 = 2026-12-08` 推算；本次验收命令实际执行于 2026-12-08） |
| 报告生成时间 | 2026-12-08 21:20 |
| 代码基线 | `52c71c820f54660a901e91ac9cff52edf219007a`（`dev` 分支 HEAD）+ **未提交工作区变更**，范围如下（`git status --porcelain` 原文）：<br>`M data/fixtures/pptx/{cjk-fonts,empty-slide,minimal,mixed-shapes,notes-heavy,out-of-order}.pptx`、`M data/samples/sample.pptx`、`M packages/docparse/package.json`、`M packages/docparse/src/testing/pptx-builder.ts`、`M pnpm-lock.yaml`、`?? packages/docparse/src/__tests__/pptx-order.test.ts`、`?? packages/docparse/src/pptx/order.ts`、`?? packages/docparse/src/pptx/unzip.ts` |
| 验收方 | qa-parse-02-round1（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

> 权限声明：本轮验收**未修改任何源码、测试断言或规格文件**。`git status --porcelain` 在验收前后两次输出一致（见 §七）。验收用的独立脚本全部写在仓库之外（`C:\Users\lx8nb\AppData\Local\Temp\parse02-qa\`）。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 乱序夹具输出 title 序列 = `["第十章 复习重点","第二章 数据链路层","第一章 概述"]`，与用正则独立推导的 `sldIdLst` 顺序一致，且与文件名字典序 `["第一章 概述","第十章 复习重点","第二章 数据链路层"]` 不同；另在 144 页真实课件上验证通过 |
| AC2 | PASS | 5 页 / 第 4 页隐藏的样本输出 `totalSlides=5`、可见 4 页、`hiddenSlides=["ppt/slides/slide4.xml"]`，隐藏页 title 不在结果中；在真实 PowerPoint 课件上注入 `show="0"` 后同样成立 |
| AC3 | PASS | 16:9 读出 `12192000 × 6858000`（比值 `1.7777777777777777`），4:3 读出 `9144000 × 6858000`（比值 `1.3333333333333333`），均与原始 `<p:sldSz>` 一致 |

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL、无 BLOCKED。补充三条影响后续 feature 的关键事实（均不构成 AC 失败）：

1. **实现取的是 `p:sldIdLst` 顺序 + `presentation.xml.rels` 的 rId→Target 映射，而不是 rels 文件里 `<Relationship>` 的出现顺序。** 在真实 144 页课件 `data/fixtures/pptx/computer-networks/01-overview.pptx` 上，这两种读法在**全部 144 个位置都不同**（rels 文件序前 6 条是 `slide25 / slide116 / slide20 / slide41 / slide46 / slide62`）。实现的选择与 PowerPoint 显示顺序一致，因此 AC1 成立；但规格 §5.3 第 3 步的字面措辞与实现不一致，见 §八 Q1。
2. **现有乱序夹具无法区分「sldIdLst 顺序」与「rels 文件顺序」两种读法**——`pptx-builder.ts` 生成的 `presentation.xml.rels` 与 `sldIdLst` 同序。守卫能挡住「按文件名字典序」，但挡不住「按 rels 文件顺序」。见 §八 Q2。
3. **AC3 criterion 的后半句「用于后续归一化」在本轮不可观测**（PARSE-03 尚未实现，仓库内无任何 bbox 归一化代码）。本轮按 `check` 字段（对 16:9 与 4:3 断言宽高比）判定，证据充分；下游消费点见 §八 Q3。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node 22.20.0 / pnpm（工作区已 install）/ Docker 三容器 healthy
cd H:/ExamGraph

# ---------- 0. 基线确认 ----------
git status --porcelain
git rev-parse HEAD

# ---------- 1. 批次全量检查（§七 归档的原文即此命令的输出） ----------
pnpm verify

# ---------- 2. 各 AC 的 check（仓库自带测试，逐条单独执行） ----------
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC1" --reporter=verbose
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC2" --reporter=verbose
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC3" --reporter=verbose

# ---------- 3. 独立验证（不依赖实现自带的测试与解析器） ----------
# 先把本报告「附录 A」的 verify.ts / verify2.ts 原样存到仓库之外：
#   C:\Users\lx8nb\AppData\Local\Temp\parse02-qa\verify.ts
#   C:\Users\lx8nb\AppData\Local\Temp\parse02-qa\verify2.ts
# （脚本只用正则读原始 XML 推导期望值，再与 readSlideOrder() 的实际输出对比）
New-Item -ItemType Directory -Force C:\Users\lx8nb\AppData\Local\Temp\parse02-qa | Out-Null

pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" ac1        # AC1：乱序夹具 + 独立推导
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" ac2        # AC2：5 页第 4 页隐藏
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" ac3        # AC3：16:9 与 4:3
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" real       # 4 门真实 PPTX 样本回归
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify2.ts" relsdiff  # rels 文件序 vs sldIdLst 序
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify2.ts" drift     # 落盘夹具 vs 构建器字节一致性
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify2.ts" realhidden # 真实课件注入 show="0"

# ---------- 4. 本基线改动了 data/samples/sample.pptx 与 cjk-fonts.pptx，回归 INFRA-02 的转换链路 ----------
pnpm verify:libreoffice
```

**复现稳定性**：全部为确定性纯函数（`buildPptx` 固定 mtime、`readSlideOrder` 无随机无时间依赖），每次必现；本轮每条命令均实际执行 1–2 次，结论一致。

**最小复现数据**：`data/fixtures/pptx/out-of-order.pptx`（7698 字节，AC1）、`buildPptx(hiddenSlideSpec)` 内存字节（AC2）、`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（真实课件，AC2 注入验证）。

## 五、解决方案

本轮无 FAIL，**无必修项**。以下为不阻塞本 feature 的改进建议（按优先级），供父 Agent 排期，均**不得**在本轮内擅自改动：

**建议 1（P2，守卫缺口）：补一个「rels 文件顺序 ≠ sldIdLst 顺序」的夹具**
- 改动文件：`packages/docparse/src/testing/pptx-builder.ts`（在 `presRels` 里对 slide 关系做一次固定乱序，例如按 `fileIndex` 升序写出而 `order` 保持乱序）+ `packages/docparse/src/__tests__/pptx-order.test.ts`
- 改动内容：新增一条断言「输出顺序 = sldIdLst 顺序，且 ≠ rels 文件顺序」。当前夹具两种顺序同序，若将来有人把实现改成「按 rels 文件顺序」，15 条测试**全部仍会绿**，而 144 页真实课件的页序会整体错乱（已实测：144/144 位置不同）。
- 回归风险：会改变 `buildPptx` 输出字节 → 必须同步重跑 `pnpm fixtures:build` 更新 6 个落盘夹具与 `data/samples/sample.pptx`，并重跑 `pnpm verify:libreoffice`
- 预计工作量：0.5 小时

**建议 2（P3，性能）：`isHiddenSlide` 不必整页解析**
- 现状：为读取根标签的一个 `show` 属性，对每页 slide XML 调 `XMLParser.parse` 全文解析；144 页真实课件 `readSlideOrder` 实测 **612.2 ms**（见 §六 附加证据 E4）
- 改动文件：`packages/docparse/src/pptx/order.ts:121-126`
- 改动内容：先按正则/前缀扫描取根标签属性，仅在命中 `show=` 时再走完整解析；或把「读根标签」与 PARSE-03 的形状遍历合并成一次解析
- 回归风险：低；需保留「根标签不是 `p:sld`」时的现有行为（当前返回 `false`，即不跳过）
- 预计工作量：1 小时

**建议 3（P3，规格可读性）：把 §八 Q1 / Q4 的措辞修订落到 `examgraph.md`**
- 见 §八，需负责人裁决后由文档维护者改，验收方不得自行修改规格。

**验收复跑清单**：本轮无 FAIL，无需复跑任何 AC。若采纳建议 1（改动 `buildPptx`），需重跑 PARSE-02 的 AC1–AC3，并因为 `data/samples/sample.pptx` 变化而回归 INFRA-02 的 `pnpm verify:libreoffice`。

## 六、证据附录

### AC1

**执行命令**

```powershell
cd H:/ExamGraph
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC1" --reporter=verbose
```

**真实输出**

```text
$ vitest run "pptx-order" "-t" "AC1" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 乱序夹具按 sldIdLst 还原出演示顺序 16ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > position 是 1-based 且连续 5ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 不是按文件名字典序（守卫：解析器若按文件名排，这两条会同时成立） 5ms
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 第 4 页隐藏时输出页数 = 总页数 − 1
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 隐藏页内容不出现在结果中
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 被跳过的页记录在 hiddenSlides 里，便于排障
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 16:9 样本的宽高比约为 1.778
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 4:3 样本的宽高比约为 1.333
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际一致时 slideCountMismatch 为 false
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际不一致时只置标志位，不抛错（真实样本存在 app.xml 写 0 的情况）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 缺 app.xml 时 declaredSlideCount 为 null 且不算失配
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 非 ZIP 字节被拒绝，错误码为 not_a_zip
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 合法 ZIP 但没有 ppt/presentation.xml 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > sldIdLst 引用了 rels 里不存在的 rId 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 确定性 > 同一输入两次解析结果完全一致

 Test Files  1 passed (1)
      Tests  3 passed | 12 skipped (15)
   Start at  21:14:44
   Duration  690ms (import 73%, transform 14%, tests 9%, worker 5%)
```

**独立验证命令**（期望值用正则从原始 XML 推导，不经 `fast-xml-parser`、不读实现代码）

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" ac1
```

**真实输出**

```text
FILE = H:/ExamGraph/data/fixtures/pptx/out-of-order.pptx（7698 字节）
--- 原始 <p:sldIdLst>（人工核对用） ---
<p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst>
--- 原始 ppt/_rels/presentation.xml.rels（人工核对用） ---
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide10.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId900" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>
--- 包内 slide 部件（文件名字典序） ---
ppt/slides/slide1.xml
ppt/slides/slide10.xml
ppt/slides/slide2.xml
--- 独立推导的演示顺序（正则，不经 fast-xml-parser） ---
  relId=rId2 target=slides/slide10.xml type=http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide title="第十章 复习重点"
  relId=rId3 target=slides/slide2.xml type=http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide title="第二章 数据链路层"
  relId=rId4 target=slides/slide1.xml type=http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide title="第一章 概述"
--- rels 文件中 slide 关系的出现顺序 ---
  slides/slide10.xml -> slides/slide2.xml -> slides/slide1.xml
--- out-of-order.pptx：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide10.xml relId=rId2 slideId=256 title="第十章 复习重点"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="第二章 数据链路层"
  position=3 path=ppt/slides/slide1.xml relId=rId4 slideId=258 title="第一章 概述"
  hiddenSlides=[] totalSlides=3 declaredSlideCount=3 slideCountMismatch=false
  slideWidthEmu=12192000 slideHeightEmu=6858000 aspectRatio=1.7777777777777777
--- 判定 ---
  独立推导 title 序列 : ["第十章 复习重点","第二章 数据链路层","第一章 概述"]
  readSlideOrder 序列 : ["第十章 复习重点","第二章 数据链路层","第一章 概述"]
  文件名字典序序列    : ["第一章 概述","第十章 复习重点","第二章 数据链路层"]
  与独立推导一致      : true
  与文件名字典序不同  : true
```

**判定**：PASS。输出 title 序列与人工核对（原始 `sldIdLst` + rels 映射）一致，且明确不等于文件名字典序。

### AC2

**执行命令**

```powershell
cd H:/ExamGraph
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC2" --reporter=verbose
```

**真实输出**

```text
$ vitest run "pptx-order" "-t" "AC2" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 乱序夹具按 sldIdLst 还原出演示顺序
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > position 是 1-based 且连续
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 不是按文件名字典序（守卫：解析器若按文件名排，这两条会同时成立）
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 第 4 页隐藏时输出页数 = 总页数 − 1 19ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 隐藏页内容不出现在结果中 9ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 被跳过的页记录在 hiddenSlides 里，便于排障 9ms
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 16:9 样本的宽高比约为 1.778
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 4:3 样本的宽高比约为 1.333
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际一致时 slideCountMismatch 为 false
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际不一致时只置标志位，不抛错（真实样本存在 app.xml 写 0 的情况）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 缺 app.xml 时 declaredSlideCount 为 null 且不算失配
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 非 ZIP 字节被拒绝，错误码为 not_a_zip
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 合法 ZIP 但没有 ppt/presentation.xml 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > sldIdLst 引用了 rels 里不存在的 rId 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 确定性 > 同一输入两次解析结果完全一致

 Test Files  1 passed (1)
      Tests  3 passed | 12 skipped (15)
   Start at  21:14:44
   Duration  708ms (import 70%, transform 13%, tests 12%, worker 5%)
```

**独立验证命令（合成样本：先核对原始 XML 里只有第 4 页带 `show="0"`）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" ac2
```

**真实输出**

```text
--- 每页 slide XML 的根标签（人工核对 show 属性） ---
  ppt/slides/slide1.xml: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  ppt/slides/slide2.xml: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  ppt/slides/slide3.xml: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  ppt/slides/slide4.xml: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" show="0">
  ppt/slides/slide5.xml: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
--- 原始 <p:sldIdLst> ---
<p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId4"/><p:sldId id="259" r:id="rId5"/><p:sldId id="260" r:id="rId6"/></p:sldIdLst>
--- 5 页 / 第 4 页隐藏：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide1.xml relId=rId2 slideId=256 title="第一页"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="第二页"
  position=3 path=ppt/slides/slide3.xml relId=rId4 slideId=258 title="第三页"
  position=4 path=ppt/slides/slide5.xml relId=rId6 slideId=260 title="第五页"
  hiddenSlides=[ppt/slides/slide4.xml] totalSlides=5 declaredSlideCount=5 slideCountMismatch=false
  slideWidthEmu=12192000 slideHeightEmu=6858000 aspectRatio=1.7777777777777777
--- 判定 ---
  sldIdLst 总页数 = 5
  输出可见页数     = 4
  输出 title 序列  = ["第一页","第二页","第三页","第五页"]
  输出页数 == 总页数-1 : true
  第 4 页内容不在结果中 : true
  hiddenSlides 记录     = ["ppt/slides/slide4.xml"]
```

**独立验证命令（真实 PowerPoint 课件：把演示顺序第 4 页注入 `show="0"`）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify2.ts" realhidden
```

**真实输出**

```text
FILE = H:/ExamGraph/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx
注入前：第 4 页 = ppt/slides/slide4.xml，title="Trace the two circuits"
注入前根标签: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
注入后根标签: <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" show="0">
注入前 totalSlides=13 可见=13 隐藏=0
注入后 totalSlides=13 可见=12 隐藏=1
注入后 hiddenSlides=["ppt/slides/slide4.xml"]
注入后第 4 位 path = ppt/slides/slide5.xml（注入前第 5 位 = ppt/slides/slide5.xml）
被隐藏页 title="Trace the two circuits" 是否仍出现在结果: false
可见页数 == 总页数 - 1: true
```

**判定**：PASS。输出页数 = 总页数 − 1，第 4 页内容不在结果中；在真实 PowerPoint 产出的 XML（命名空间顺序、属性顺序与合成夹具不同）上同样成立。

### AC3

**执行命令**

```powershell
cd H:/ExamGraph
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC3" --reporter=verbose
```

**真实输出**

```text
$ vitest run "pptx-order" "-t" "AC3" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 乱序夹具按 sldIdLst 还原出演示顺序
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > position 是 1-based 且连续
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 不是按文件名字典序（守卫：解析器若按文件名排，这两条会同时成立）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 第 4 页隐藏时输出页数 = 总页数 − 1
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 隐藏页内容不出现在结果中
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 被跳过的页记录在 hiddenSlides 里，便于排障
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 16:9 样本的宽高比约为 1.778 15ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 4:3 样本的宽高比约为 1.333 4ms
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际一致时 slideCountMismatch 为 false
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际不一致时只置标志位，不抛错（真实样本存在 app.xml 写 0 的情况）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 缺 app.xml 时 declaredSlideCount 为 null 且不算失配
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 非 ZIP 字节被拒绝，错误码为 not_a_zip
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 合法 ZIP 但没有 ppt/presentation.xml 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > sldIdLst 引用了 rels 里不存在的 rId 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 确定性 > 同一输入两次解析结果完全一致

 Test Files  1 passed (1)
      Tests  2 passed | 13 skipped (15)
   Start at  21:14:44
   Duration  659ms (import 73%, transform 15%, tests 7%, worker 4%)
```

**独立验证命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" ac3
```

**真实输出**

```text
--- 16:9 样本：H:/ExamGraph/data/fixtures/pptx/out-of-order.pptx ---
  原始 sldSz: <p:sldSz cx="12192000" cy="6858000"/>
--- 16:9：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide10.xml relId=rId2 slideId=256 title="第十章 复习重点"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="第二章 数据链路层"
  position=3 path=ppt/slides/slide1.xml relId=rId4 slideId=258 title="第一章 概述"
  hiddenSlides=[] totalSlides=3 declaredSlideCount=3 slideCountMismatch=false
  slideWidthEmu=12192000 slideHeightEmu=6858000 aspectRatio=1.7777777777777777
--- 4:3 样本（9144000 × 6858000 EMU） ---
  原始 sldSz: <p:sldSz cx="9144000" cy="6858000"/>
--- 4:3：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide1.xml relId=rId2 slideId=256 title="第四章 页面比例"
  hiddenSlides=[] totalSlides=1 declaredSlideCount=1 slideCountMismatch=false
  slideWidthEmu=9144000 slideHeightEmu=6858000 aspectRatio=1.3333333333333333
--- 判定 ---
  16:9 aspectRatio=1.7777777777777777（期望≈1.778） 命中=true
  4:3  aspectRatio=1.3333333333333333（期望≈1.333） 命中=true
  16:9 cx/cy = 12192000 / 6858000
  4:3  cx/cy = 9144000 / 6858000
  归一化分母可用（非 0 且为正整数）: true
```

**判定**：PASS。两种比例的 `cx/cy` 与原始 `<p:sldSz>` 逐值一致，比值分别为 1.778 与 1.333，可直接作为后续 bbox 归一化的分母。

### 附加证据 E1 · 4 门真实 PPTX 样本回归（AC1/AC2/AC3 的真实数据面）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify.ts" real
```

**真实输出**

```text
=== H:/ExamGraph/data/fixtures/pptx/computer-networks/01-overview.pptx ===
  sldIdLst 条目数=144  rels slide 关系数=144
  totalSlides=144 可见=144 隐藏=0
  独立推导隐藏页=[]
  declaredSlideCount=144 slideCountMismatch=false
  sldSz cx/cy=9906000/6858000 aspectRatio=1.4444444444444444
  可见页顺序与独立推导一致: true
  rels 文件顺序与 sldIdLst 顺序一致: false
  前 3 页 path: ppt/slides/slide1.xml, ppt/slides/slide2.xml, ppt/slides/slide3.xml
  末 3 页 path: ppt/slides/slide142.xml, ppt/slides/slide143.xml, ppt/slides/slide144.xml
=== H:/ExamGraph/data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx ===
  sldIdLst 条目数=39  rels slide 关系数=39
  totalSlides=39 可见=39 隐藏=0
  独立推导隐藏页=[]
  declaredSlideCount=null slideCountMismatch=false
  sldSz cx/cy=9144000/6858000 aspectRatio=1.3333333333333333
  可见页顺序与独立推导一致: true
  rels 文件顺序与 sldIdLst 顺序一致: true
  前 3 页 path: ppt/slides/slide1.xml, ppt/slides/slide2.xml, ppt/slides/slide3.xml
  末 3 页 path: ppt/slides/slide37.xml, ppt/slides/slide38.xml, ppt/slides/slide39.xml
=== H:/ExamGraph/data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx ===
  sldIdLst 条目数=12  rels slide 关系数=12
  totalSlides=12 可见=12 隐藏=0
  独立推导隐藏页=[]
  declaredSlideCount=0 slideCountMismatch=true
  sldSz cx/cy=12192000/6858000 aspectRatio=1.7777777777777777
  可见页顺序与独立推导一致: true
  rels 文件顺序与 sldIdLst 顺序一致: true
  前 3 页 path: ppt/slides/slide1.xml, ppt/slides/slide2.xml, ppt/slides/slide3.xml
  末 3 页 path: ppt/slides/slide10.xml, ppt/slides/slide11.xml, ppt/slides/slide12.xml
=== H:/ExamGraph/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx ===
  sldIdLst 条目数=13  rels slide 关系数=13
  totalSlides=13 可见=13 隐藏=0
  独立推导隐藏页=[]
  declaredSlideCount=0 slideCountMismatch=true
  sldSz cx/cy=12191969/6858000 aspectRatio=1.777773257509478
  可见页顺序与独立推导一致: true
  rels 文件顺序与 sldIdLst 顺序一致: true
  前 3 页 path: ppt/slides/slide1.xml, ppt/slides/slide2.xml, ppt/slides/slide3.xml
  末 3 页 path: ppt/slides/slide11.xml, ppt/slides/slide12.xml, ppt/slides/slide13.xml
```

**说明**：4 门真实课件全部解析成功，可见页顺序与独立推导 100% 一致；页数与 `data/fixtures/pptx/manifest.json` 声明的 144 / 39 / 12 / 13 一致。真实样本中没有隐藏页，AC2 的真实数据面由 E3 的注入验证覆盖。

### 附加证据 E2 · rels 文件顺序 vs sldIdLst 顺序（§八 Q1 的依据）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify2.ts" relsdiff
```

**真实输出**

```text
FILE = H:/ExamGraph/data/fixtures/pptx/computer-networks/01-overview.pptx
sldIdLst 条目数 = 144，rels 中 slide 关系数 = 144
--- sldIdLst 前 6 条（r:id -> target） ---
  [0] <p:sldId id="256" r:id="rId2"/>  ->  slides/slide1.xml
  [1] <p:sldId id="257" r:id="rId3"/>  ->  slides/slide2.xml
  [2] <p:sldId id="258" r:id="rId4"/>  ->  slides/slide3.xml
  [3] <p:sldId id="259" r:id="rId5"/>  ->  slides/slide4.xml
  [4] <p:sldId id="260" r:id="rId6"/>  ->  slides/slide5.xml
  [5] <p:sldId id="261" r:id="rId7"/>  ->  slides/slide6.xml
--- rels 文件中 slide 关系前 6 条 ---
  [0] slides/slide25.xml
  [1] slides/slide116.xml
  [2] slides/slide20.xml
  [3] slides/slide41.xml
  [4] slides/slide46.xml
  [5] slides/slide62.xml
--- 两者顺序不同的位置数 = 144 ---
  下标 0: sldIdLst=slides/slide1.xml  rels文件序=slides/slide25.xml
  下标 1: sldIdLst=slides/slide2.xml  rels文件序=slides/slide116.xml
  下标 2: sldIdLst=slides/slide3.xml  rels文件序=slides/slide20.xml
  下标 3: sldIdLst=slides/slide4.xml  rels文件序=slides/slide41.xml
  下标 4: sldIdLst=slides/slide5.xml  rels文件序=slides/slide46.xml
  下标 5: sldIdLst=slides/slide6.xml  rels文件序=slides/slide62.xml
  下标 6: sldIdLst=slides/slide7.xml  rels文件序=slides/slide67.xml
  下标 7: sldIdLst=slides/slide8.xml  rels文件序=slides/slide83.xml
  下标 8: sldIdLst=slides/slide9.xml  rels文件序=slides/slide88.xml
  下标 9: sldIdLst=slides/slide10.xml  rels文件序=slides/slide111.xml
--- readSlideOrder() 前 6 页 ---
  position=1 ppt/slides/slide1.xml
  position=2 ppt/slides/slide2.xml
  position=3 ppt/slides/slide3.xml
  position=4 ppt/slides/slide4.xml
  position=5 ppt/slides/slide5.xml
  position=6 ppt/slides/slide6.xml
--- readSlideOrder 输出与 sldIdLst 顺序一致: true ---
--- readSlideOrder 输出与 rels 文件顺序一致: false ---
```

### 附加证据 E3 · 落盘夹具与构建器字节一致性（本基线重生成了 7 个 .pptx）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-qa/verify2.ts" drift
```

**真实输出**

```text
--- 落盘夹具 vs 当前构建器输出（字节一致性） ---
  minimal          落盘=7681B 构建器=7681B 一致=true
  out-of-order     落盘=7698B 构建器=7698B 一致=true
  mixed-shapes     落盘=9392B 构建器=9392B 一致=true
  notes-heavy      落盘=11684B 构建器=11684B 一致=true
  empty-slide      落盘=5480B 构建器=5480B 一致=true
  cjk-fonts        落盘=8392B 构建器=8392B 一致=true
  data/samples/sample.pptx 落盘=8392B 构建器=8392B 一致=true
--- 漂移文件数 = 0 ---
```

### 附加证据 E4 · 144 页真实课件的解析耗时（§五 建议 2 的依据）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx -e "const {readFileSync}=require('node:fs');const {unzipPptx}=require('file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts');const {readSlideOrder}=require('file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts');const f='H:/ExamGraph/data/fixtures/pptx/computer-networks/01-overview.pptx';const b=new Uint8Array(readFileSync(f));const t0=performance.now();const o=readSlideOrder(unzipPptx(b));const t1=performance.now();console.log('144 页真实样本 readSlideOrder 耗时 ms =', (t1-t0).toFixed(1), ' 可见页 =', o.slides.length);"
```

**真实输出**

```text
144 页真实样本 readSlideOrder 耗时 ms = 612.2  可见页 = 144
```

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（退出码 0） | 见下方「`pnpm verify` 原文」 |
| 本 feature 的公开契约 | **PASS**（无破坏性变更） | `packages/schema` 未被改动（`git status` 无该路径）；`packages/docparse/package.json` 仅新增一条 `dependencies`，`exports` 字段未变（见下方「契约核对」）；`packages/docparse/src/index.ts` 未改，pptx 模块尚未从包根导出（后续接入时属新增导出，非破坏性） |
| 无密钥入库 | **PASS** | 见下方「密钥扫描」 |
| ADR-3 包边界 | **PASS** | `check:boundaries` 输出：`[packages/docparse] 扫描 8 个源文件，命中 0 处`；`合计：23 个文件，0 处违规（允许范围：0）`（含新增的 `unzip.ts` / `order.ts` / `pptx-order.test.ts`） |
| 新增运行时依赖是否越界 | **PASS** | `fast-xml-parser@5.12.1`；规格 `examgraph.md:134` 原文：`\| 文档解析 \| \`fflate\`（解 ZIP）+ \`fast-xml-parser\` + 自研 OOXML 遍历；pdfjs-dist \| PPTX 需要精确控制形状坐标，现成库覆盖不全 \|`；`pnpm-lock.yaml:204-206` 记为 `specifier: 5.12.1 / version: 5.12.1` |
| 本基线对 INFRA-02 的影响（`data/samples/sample.pptx` 被重生成） | **PASS** | `pnpm verify:libreoffice` 全部通过，见下方「LibreOffice 回归」 |
| Zod / JSON Schema 一致性 | **PASS**（无需 `schema:export`） | 本基线未改 `packages/schema`；`pnpm verify` 的 `test` 阶段已含 `✓ 已生成文件与 Zod 即时输出完全一致（diff 为空）` 与漂移反向用例 |
| 验收方未越界修改 | **PASS** | 验收前后 `git status --porcelain` 输出一致（下方「契约核对」含验收后原文）；所有独立脚本位于 `C:\Users\lx8nb\AppData\Local\Temp\parse02-qa\` |

### `pnpm verify` 原文

**执行命令**

```powershell
cd H:/ExamGraph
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
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
packages/media typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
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
packages/schema test:  ✓ src/__tests__/negative.test.ts (32 tests) 26ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (40 tests) 37ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  72 passed (72)
packages/schema test:    Start at  21:09:07
packages/schema test:    Duration  789ms (import 76%, transform 12%, tests 8%, worker 4%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/engine test:  ✓ src/index.test.ts (1 test) 2ms
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  21:09:09
packages/engine test:    Duration  681ms (import 68%, worker 16%, transform 14%, tests 2%)
packages/engine test: Done
packages/docparse test:  ✓ src/index.test.ts (1 test) 3ms
packages/engine test: Done
packages/media test$ vitest run
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 163ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (15 tests) 80ms
packages/docparse test:  Test Files  3 passed (3)
packages/docparse test:       Tests  49 passed (49)
packages/docparse test:    Start at  21:09:09
packages/docparse test:    Duration  1.04s (import 53%, tests 29%, transform 10%, worker 7%)
packages/docparse test: Done
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 9ms
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 3ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  21:09:11
packages/media test:    Duration  445ms (import 63%, worker 16%, transform 15%, tests 3%)
packages/media test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1752ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  21:09:09
packages/db test:    Duration  3.41s (import 50%, tests 47%, transform 1%, worker 1%)
packages/db test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 20ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  21:09:12
apps/web test:    Duration  4.30s (environment 78%, import 20%, transform 1%, tests 1%)
apps/web test: Done
packages/eval test$ vitest run
packages/agent test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  ✓ src/index.test.ts (1 test) 3ms
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  21:09:15
packages/agent test:    Duration  443ms (import 62%, worker 16%, transform 15%, tests 3%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test:  ✓ src/db.test.ts (2 tests) 5ms
apps/api test: {"level":30,"time":1796735357947,"pid":112416,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796735357951,"pid":112416,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.8310999999998785,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 577ms
apps/api test:    ✓ GET /health (1)
apps/api test:      ✓ 返回规格 §7.1 约定的 { status, version } 575ms
apps/api test:  Test Files  2 passed (2)
apps/api test:       Tests  4 passed (4)
apps/api test:    Start at  21:09:16
apps/api test:    Duration  1.65s (import 67%, tests 28%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/track01-manifest.test.ts (27 tests) 20ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 91ms
 ✓ scripts/export-json-schema.test.ts (9 tests) 3467ms
   ✓ AC3：JSON Schema 与 Zod 一致 (4)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 697ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 663ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 672ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 715ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 702ms

 Test Files  3 passed (3)
      Tests  47 passed (47)
   Start at  21:09:18
   Duration  3.93s (tests 95%, import 3%, worker 1%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 8 个源文件，命中 0 处

合计：23 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-ADZd7T/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-ADZd7T/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-ADZd7T/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-ADZd7T/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
===EXITCODE=0===
```

### 契约核对

**执行命令**

```powershell
cd H:/ExamGraph
git diff -- packages/docparse/package.json
git status --porcelain --untracked-files=all | Select-String '^\?\?'
```

**真实输出**

```text
diff --git a/packages/docparse/package.json b/packages/docparse/package.json
index e001139..304fdad 100644
--- a/packages/docparse/package.json
+++ b/packages/docparse/package.json
@@ -30,6 +30,7 @@
   },
   "dependencies": {
     "@examgraph/schema": "workspace:*",
+    "fast-xml-parser": "5.12.1",
     "fflate": "0.8.4"
   },
   "devDependencies": {
?? packages/docparse/src/__tests__/pptx-order.test.ts
?? packages/docparse/src/pptx/order.ts
?? packages/docparse/src/pptx/unzip.ts
```

### 密钥扫描

**执行命令**（对 `packages/docparse/src` 全量扫描常见凭据形态）

```text
Grep pattern: (api[_-]?key|secret|password|token|BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16})
path: h:\ExamGraph\packages\docparse\src   (case-insensitive)
```

**真实输出**

```text
No matches found
```

### LibreOffice 回归（本基线重生成 `data/samples/sample.pptx` 与 `data/fixtures/pptx/cjk-fonts.pptx`）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm verify:libreoffice
```

**真实输出**

```text
$ tsx scripts/verify-libreoffice.ts
== LibreOffice PPTX→PDF 转换与中文字形验证 ==

--- sample.pptx ---
  PASS  文本层非空  296 字符
  PASS  文本层含中文标题
  PASS  文本层含拉丁文本
  位图 801×450，有墨行 186，墨迹占比 0.0282，重复行比例 0.0484
  PASS  页面非空白  ink=0.0282
  PASS  无豆腐块（重复行比例 ≤ 0.15）  repeat=0.0484

--- cjk-fonts.pptx ---
  PASS  文本层非空  296 字符
  PASS  文本层含中文标题
  PASS  文本层含拉丁文本
  位图 801×450，有墨行 186，墨迹占比 0.0282，重复行比例 0.0484
  PASS  页面非空白  ink=0.0282
  PASS  无豆腐块（重复行比例 ≤ 0.15）  repeat=0.0484

全部通过
===EXITCODE=0===
```

## 八、规格疑问（可选）

- **Q1（需裁决，重要）**：规格 `examgraph.md` §5.3「解包与遍历」第 3 步写的是「按 `ppt/_rels/presentation.xml.rels` 的顺序取 slideN」，`feature_list.json` 的 PARSE-02 task 写的是「解析 `ppt/_rels/presentation.xml.rels` 拿到 rId → slide 路径的有序映射」。实现按 **`p:sldIdLst` 的顺序 + rels 的 rId→Target 映射**取页。实测真实课件 `computer-networks/01-overview.pptx`：rels 文件里 slide 关系的出现顺序与 `sldIdLst` 顺序在 **144/144 个位置都不同**（见 §六 E2）。若按字面「rels 文件顺序」实现，这门 144 页课件的页序会整体错乱。因此**实现是对的、规格措辞不精确**。
  - 建议：把 §5.3 第 3 步改为「按 `ppt/presentation.xml` 的 `p:sldIdLst` 顺序，经 `ppt/_rels/presentation.xml.rels` 的 rId→Target 映射取 slide（**不是**按 rels 文件里 `<Relationship>` 的出现顺序，也**不是**按文件名字典序）」。
  - 需裁决方：项目负责人 / 规格维护者。验收方不得自行修改规格。
- **Q2（守卫缺口，建议排期）**：`out-of-order` 夹具的 `presentation.xml.rels` 与 `sldIdLst` 同序，因此现有 15 条测试无法区分「按 sldIdLst」与「按 rels 文件顺序」两种读法。建议按 §五 建议 1 补一个 rels 顺序被刻意打乱的夹具，或增加一条针对真实样本的用例（缺样本时 skip，符合 AGENTS.md §12）。
- **Q3（AC3 criterion 的可观测性）**：AC3 criterion 写「sldSz 被正确读出**并用于后续归一化**」，但 `check` 只要求断言宽高比。PARSE-03 尚未实现，仓库内无 bbox 归一化代码，「用于后续归一化」在本轮不可验证。本轮按 `check` 判定 PASS。PARSE-03 落地时必须消费 `SlideOrder.slideWidthEmu / slideHeightEmu`（`packages/docparse/src/pptx/order.ts:39-41`），否则该 criterion 的后半句会落空。
- **Q4（`slideCountMismatch` 语义未定义）**：task 要求「解析 `docProps/app.xml` 交叉校验幻灯片总数」，规格未定义不一致时怎么办。实现选择「只置标志、不抛错」。实测真实样本：微观经济学（12 页）与生理学（13 页）的 `app.xml` 写 `<Slides>0</Slides>`，因此这两门课 `slideCountMismatch` **恒为 true**；概率论缺 `app.xml`（`declaredSlideCount=null`）。下游若把该标志当作错误条件，会误报两门真实课件。建议在规格或类型注释里明确「仅作排障提示，不得作为失败条件」。

## 九、结论摘要（不超过 5 行）

PARSE-02 round 1 **PASS**：AC1 / AC2 / AC3 全部达成，每条均有仓库自带测试与独立验证（正则推导期望值 + 真实 PowerPoint 课件）双重原始输出。`pnpm verify` 退出码 0，包边界 0 违规，无密钥入库，`fast-xml-parser` 有规格 §134 授权，本基线重生成的夹具通过 `pnpm verify:libreoffice`。需负责人裁决一项规格措辞（§八 Q1：规格字面要求「按 rels 文件顺序」，实测会打乱真实 144 页课件，实现按 `sldIdLst` 是正确的）。另有两项非阻塞建议：补 rels 顺序乱序夹具（P2）、`isHiddenSlide` 免整页解析（P3，144 页实测 612.2 ms）。

---

## 附录 A · 独立验证脚本全文（§四 复现步骤所需）

> 两个脚本都放在**仓库之外**（`C:\Users\lx8nb\AppData\Local\Temp\parse02-qa\`），只读仓库源码，不修改任何文件。
> 期望值一律用正则从原始 XML 推导，不复用 `order.ts` 的解析逻辑。

### A.1 `verify.ts`（模式：`ac1` / `ac2` / `ac3` / `real`）

```ts
/**
 * 独立验收脚本（PARSE-02 round 1）—— 位于仓库之外，不修改任何源码。
 * 期望值一律用「正则 + 原始 XML」独立推导，不复用 order.ts 的解析逻辑，
 * 再与 readSlideOrder() 的实际输出对比。
 */
import { readFileSync } from 'node:fs';

import { unzipPptx } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts';
import { readSlideOrder } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts';
import {
  SLIDE_H_EMU,
  buildPptx,
  shapes,
} from 'file:///H:/ExamGraph/packages/docparse/src/testing/pptx-builder.ts';

type Pkg = ReturnType<typeof unzipPptx>;

function firstText(pkg: Pkg, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<a:t>([^<]*)<\/a:t>/.exec(xml)?.[1] ?? '';
}

function rootTag(pkg: Pkg, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<p:sld\b[^>]*>/.exec(xml)?.[0] ?? '(未找到 p:sld 根标签)';
}

/** 独立推导：正则读 sldIdLst + rels，不经过 fast-xml-parser */
function independentOrder(pkg: Pkg): { relId: string; target: string; type: string }[] {
  const pres = pkg.text('ppt/presentation.xml') ?? '';
  const relsXml = pkg.text('ppt/_rels/presentation.xml.rels') ?? '';
  const lst = /<p:sldIdLst>([\s\S]*?)<\/p:sldIdLst>/.exec(pres)?.[1] ?? '';
  const sldIds = [...lst.matchAll(/<p:sldId\b[^>]*?\/?>/g)].map((m) => m[0]);
  const relMap = new Map<string, { type: string; target: string }>();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = /Id="([^"]*)"/.exec(m[1] ?? '')?.[1];
    const type = /Type="([^"]*)"/.exec(m[1] ?? '')?.[1];
    const target = /Target="([^"]*)"/.exec(m[1] ?? '')?.[1];
    if (id !== undefined && type !== undefined && target !== undefined) {
      relMap.set(id, { type, target });
    }
  }
  return sldIds.map((s) => {
    const relId = /r:id="([^"]*)"/.exec(s)?.[1] ?? '(无 r:id)';
    const rel = relMap.get(relId);
    return { relId, target: rel?.target ?? '(rels 缺失)', type: rel?.type ?? '(rels 缺失)' };
  });
}

/** rels 文件里 slide 关系出现的先后顺序（规格 §5.3 字面要求的"按 rels 顺序"） */
function relsFileSlideOrder(pkg: Pkg): string[] {
  const relsXml = pkg.text('ppt/_rels/presentation.xml.rels') ?? '';
  const out: string[] = [];
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const type = /Type="([^"]*)"/.exec(m[1] ?? '')?.[1] ?? '';
    const target = /Target="([^"]*)"/.exec(m[1] ?? '')?.[1] ?? '';
    if (type.endsWith('/slide')) out.push(target);
  }
  return out;
}

function dumpOrder(label: string, pkg: Pkg): void {
  const order = readSlideOrder(pkg);
  console.log(`--- ${label}：readSlideOrder() 实际输出 ---`);
  for (const s of order.slides) {
    console.log(
      `  position=${s.position} path=${s.path} relId=${s.relId} slideId=${s.slideId} title="${firstText(pkg, s.path)}"`,
    );
  }
  console.log(
    `  hiddenSlides=[${order.hiddenSlides.map((s) => s.path).join(', ')}] totalSlides=${order.totalSlides} declaredSlideCount=${String(order.declaredSlideCount)} slideCountMismatch=${String(order.slideCountMismatch)}`,
  );
  console.log(
    `  slideWidthEmu=${order.slideWidthEmu} slideHeightEmu=${order.slideHeightEmu} aspectRatio=${order.aspectRatio}`,
  );
}

const mode = process.argv[2] ?? 'ac1';

if (mode === 'ac1') {
  const file = 'H:/ExamGraph/data/fixtures/pptx/out-of-order.pptx';
  const bytes = new Uint8Array(readFileSync(file));
  const pkg = unzipPptx(bytes);
  console.log(`FILE = ${file}（${bytes.byteLength} 字节）`);
  console.log('--- 原始 <p:sldIdLst>（人工核对用） ---');
  console.log(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/.exec(pkg.text('ppt/presentation.xml') ?? '')?.[0]);
  console.log('--- 原始 ppt/_rels/presentation.xml.rels（人工核对用） ---');
  console.log(pkg.text('ppt/_rels/presentation.xml.rels'));
  console.log('--- 包内 slide 部件（文件名字典序） ---');
  console.log(pkg.paths.filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).join('\n'));
  console.log('--- 独立推导的演示顺序（正则，不经 fast-xml-parser） ---');
  const indep = independentOrder(pkg);
  for (const e of indep) {
    const path = `ppt/${e.target.replace(/^\.\//, '')}`;
    console.log(`  relId=${e.relId} target=${e.target} type=${e.type} title="${firstText(pkg, path)}"`);
  }
  console.log('--- rels 文件中 slide 关系的出现顺序 ---');
  console.log(`  ${relsFileSlideOrder(pkg).join(' -> ')}`);
  dumpOrder('out-of-order.pptx', pkg);

  const expected = indep.map((e) => firstText(pkg, `ppt/${e.target.replace(/^\.\//, '')}`));
  const actual = readSlideOrder(pkg).slides.map((s) => firstText(pkg, s.path));
  const byFileName = [...readSlideOrder(pkg).slides]
    .map((s) => s.path)
    .sort()
    .map((p) => firstText(pkg, p));
  console.log('--- 判定 ---');
  console.log(`  独立推导 title 序列 : ${JSON.stringify(expected)}`);
  console.log(`  readSlideOrder 序列 : ${JSON.stringify(actual)}`);
  console.log(`  文件名字典序序列    : ${JSON.stringify(byFileName)}`);
  console.log(`  与独立推导一致      : ${String(JSON.stringify(expected) === JSON.stringify(actual))}`);
  console.log(
    `  与文件名字典序不同  : ${String(JSON.stringify(byFileName) !== JSON.stringify(actual))}`,
  );
}

if (mode === 'ac2') {
  const spec = {
    title: '独立验收：5 页第 4 页隐藏',
    order: [1, 2, 3, 4, 5],
    slides: [
      { fileIndex: 1, shapes: [shapes.title(2, '第一页')] },
      { fileIndex: 2, shapes: [shapes.title(2, '第二页')] },
      { fileIndex: 3, shapes: [shapes.title(2, '第三页')] },
      { fileIndex: 4, shapes: [shapes.title(2, '第四页 隐藏内容')], hidden: true },
      { fileIndex: 5, shapes: [shapes.title(2, '第五页')] },
    ],
  };
  const pkg = unzipPptx(buildPptx(spec));
  console.log('--- 每页 slide XML 的根标签（人工核对 show 属性） ---');
  for (let i = 1; i <= 5; i += 1) {
    const path = `ppt/slides/slide${i}.xml`;
    console.log(`  ${path}: ${rootTag(pkg, path)}`);
  }
  console.log('--- 原始 <p:sldIdLst> ---');
  console.log(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/.exec(pkg.text('ppt/presentation.xml') ?? '')?.[0]);
  dumpOrder('5 页 / 第 4 页隐藏', pkg);

  const order = readSlideOrder(pkg);
  const texts = order.slides.map((s) => firstText(pkg, s.path));
  console.log('--- 判定 ---');
  console.log(`  sldIdLst 总页数 = ${order.totalSlides}`);
  console.log(`  输出可见页数     = ${order.slides.length}`);
  console.log(`  输出 title 序列  = ${JSON.stringify(texts)}`);
  console.log(`  输出页数 == 总页数-1 : ${String(order.slides.length === order.totalSlides - 1)}`);
  console.log(`  第 4 页内容不在结果中 : ${String(!texts.join('|').includes('隐藏内容'))}`);
  console.log(`  hiddenSlides 记录     = ${JSON.stringify(order.hiddenSlides.map((s) => s.path))}`);
}

if (mode === 'ac3') {
  const sixteenNine = 'H:/ExamGraph/data/fixtures/pptx/out-of-order.pptx';
  const pkg169 = unzipPptx(new Uint8Array(readFileSync(sixteenNine)));
  console.log(`--- 16:9 样本：${sixteenNine} ---`);
  console.log(
    `  原始 sldSz: ${/<p:sldSz\b[^>]*\/?>/.exec(pkg169.text('ppt/presentation.xml') ?? '')?.[0] ?? '(缺失)'}`,
  );
  dumpOrder('16:9', pkg169);

  const pkg43 = unzipPptx(
    buildPptx({
      title: '独立验收：4:3',
      order: [1],
      slideWidthEmu: 9144000,
      slideHeightEmu: 6858000,
      slides: [{ fileIndex: 1, shapes: [shapes.title(2, '第四章 页面比例')] }],
    }),
  );
  console.log('--- 4:3 样本（9144000 × 6858000 EMU） ---');
  console.log(
    `  原始 sldSz: ${/<p:sldSz\b[^>]*\/?>/.exec(pkg43.text('ppt/presentation.xml') ?? '')?.[0] ?? '(缺失)'}`,
  );
  dumpOrder('4:3', pkg43);

  const r169 = readSlideOrder(pkg169);
  const r43 = readSlideOrder(pkg43);
  console.log('--- 判定 ---');
  console.log(
    `  16:9 aspectRatio=${r169.aspectRatio}（期望≈1.778） 命中=${String(Math.abs(r169.aspectRatio - 1.778) < 0.001)}`,
  );
  console.log(
    `  4:3  aspectRatio=${r43.aspectRatio}（期望≈1.333） 命中=${String(Math.abs(r43.aspectRatio - 1.333) < 0.001)}`,
  );
  console.log(`  16:9 cx/cy = ${r169.slideWidthEmu} / ${r169.slideHeightEmu}`);
  console.log(`  4:3  cx/cy = ${r43.slideWidthEmu} / ${r43.slideHeightEmu}`);
  console.log(`  归一化分母可用（非 0 且为正整数）: ${String(r43.slideHeightEmu === SLIDE_H_EMU && r43.slideWidthEmu === 9144000)}`);
}

if (mode === 'real') {
  const files = [
    'H:/ExamGraph/data/fixtures/pptx/computer-networks/01-overview.pptx',
    'H:/ExamGraph/data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx',
    'H:/ExamGraph/data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx',
    'H:/ExamGraph/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx',
  ];
  for (const file of files) {
    console.log(`=== ${file} ===`);
    const pkg = unzipPptx(new Uint8Array(readFileSync(file)));
    const indep = independentOrder(pkg);
    let order;
    try {
      order = readSlideOrder(pkg);
    } catch (err) {
      console.log(`  readSlideOrder 抛错：${(err as Error).message}`);
      continue;
    }
    const expectedPaths = indep.map((e) => `ppt/${e.target.replace(/^\.\//, '')}`);
    const actualPaths = order.slides.map((s) => s.path);
    const hiddenIndep = expectedPaths.filter((p) => /show="0"/.test(rootTag(pkg, p)));
    console.log(`  sldIdLst 条目数=${indep.length}  rels slide 关系数=${relsFileSlideOrder(pkg).length}`);
    console.log(`  totalSlides=${order.totalSlides} 可见=${order.slides.length} 隐藏=${order.hiddenSlides.length}`);
    console.log(`  独立推导隐藏页=${JSON.stringify(hiddenIndep)}`);
    console.log(`  declaredSlideCount=${String(order.declaredSlideCount)} slideCountMismatch=${String(order.slideCountMismatch)}`);
    console.log(`  sldSz cx/cy=${order.slideWidthEmu}/${order.slideHeightEmu} aspectRatio=${order.aspectRatio}`);
    const visibleExpected = expectedPaths.filter((p) => !hiddenIndep.includes(p));
    console.log(
      `  可见页顺序与独立推导一致: ${String(JSON.stringify(visibleExpected) === JSON.stringify(actualPaths))}`,
    );
    if (JSON.stringify(visibleExpected) !== JSON.stringify(actualPaths)) {
      const firstDiff = visibleExpected.findIndex((p, i) => p !== actualPaths[i]);
      console.log(`  首个差异下标=${firstDiff} 期望=${visibleExpected[firstDiff]} 实际=${actualPaths[firstDiff]}`);
    }
    const relsOrder = relsFileSlideOrder(pkg).map((t) => `ppt/${t.replace(/^\.\//, '')}`);
    console.log(
      `  rels 文件顺序与 sldIdLst 顺序一致: ${String(JSON.stringify(relsOrder) === JSON.stringify(expectedPaths))}`,
    );
    console.log(`  前 3 页 path: ${actualPaths.slice(0, 3).join(', ')}`);
    console.log(`  末 3 页 path: ${actualPaths.slice(-3).join(', ')}`);
  }
}
```

### A.2 `verify2.ts`（模式：`relsdiff` / `drift` / `realhidden`）

```ts
/**
 * 独立验收脚本 2（PARSE-02 round 1）—— 仓库之外，不改任何源码。
 * 模式：relsdiff / drift / realhidden
 */
import { readFileSync } from 'node:fs';

import { unzipSync, zipSync } from 'file:///H:/ExamGraph/packages/docparse/node_modules/fflate/esm/browser.js';
import { unzipPptx } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts';
import { readSlideOrder } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts';
import { buildPptx } from 'file:///H:/ExamGraph/packages/docparse/src/testing/pptx-builder.ts';
import { ALL_SPECS } from 'file:///H:/ExamGraph/packages/docparse/src/testing/fixtures.ts';

type Pkg = ReturnType<typeof unzipPptx>;

const mode = process.argv[2] ?? 'relsdiff';

function firstText(pkg: Pkg, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<a:t>([^<]*)<\/a:t>/.exec(xml)?.[1] ?? '';
}

if (mode === 'relsdiff') {
  const file = 'H:/ExamGraph/data/fixtures/pptx/computer-networks/01-overview.pptx';
  const pkg = unzipPptx(new Uint8Array(readFileSync(file)));
  const pres = pkg.text('ppt/presentation.xml') ?? '';
  const relsXml = pkg.text('ppt/_rels/presentation.xml.rels') ?? '';
  const lst = /<p:sldIdLst>([\s\S]*?)<\/p:sldIdLst>/.exec(pres)?.[1] ?? '';
  const sldIds = [...lst.matchAll(/<p:sldId\b[^>]*?\/?>/g)].map((m) => m[0]);
  const relTarget = new Map<string, string>();
  const relsSlideSeq: string[] = [];
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = /Id="([^"]*)"/.exec(m[1] ?? '')?.[1];
    const type = /Type="([^"]*)"/.exec(m[1] ?? '')?.[1] ?? '';
    const target = /Target="([^"]*)"/.exec(m[1] ?? '')?.[1] ?? '';
    if (id !== undefined) relTarget.set(id, target);
    if (type.endsWith('/slide')) relsSlideSeq.push(target);
  }
  const sldIdLstSeq = sldIds.map((s) => relTarget.get(/r:id="([^"]*)"/.exec(s)?.[1] ?? '') ?? '?');
  console.log(`FILE = ${file}`);
  console.log(`sldIdLst 条目数 = ${sldIds.length}，rels 中 slide 关系数 = ${relsSlideSeq.length}`);
  console.log('--- sldIdLst 前 6 条（r:id -> target） ---');
  sldIds.slice(0, 6).forEach((s, i) => {
    const rid = /r:id="([^"]*)"/.exec(s)?.[1] ?? '?';
    console.log(`  [${i}] ${s}  ->  ${relTarget.get(rid) ?? '?'}`);
  });
  console.log('--- rels 文件中 slide 关系前 6 条 ---');
  relsSlideSeq.slice(0, 6).forEach((t, i) => console.log(`  [${i}] ${t}`));
  const diffs: string[] = [];
  for (let i = 0; i < Math.max(sldIdLstSeq.length, relsSlideSeq.length); i += 1) {
    if (sldIdLstSeq[i] !== relsSlideSeq[i]) {
      diffs.push(`  下标 ${i}: sldIdLst=${sldIdLstSeq[i]}  rels文件序=${relsSlideSeq[i]}`);
    }
  }
  console.log(`--- 两者顺序不同的位置数 = ${diffs.length} ---`);
  console.log(diffs.slice(0, 10).join('\n'));
  const order = readSlideOrder(pkg);
  console.log('--- readSlideOrder() 前 6 页 ---');
  order.slides.slice(0, 6).forEach((s) => console.log(`  position=${s.position} ${s.path}`));
  console.log(
    `--- readSlideOrder 输出与 sldIdLst 顺序一致: ${String(JSON.stringify(order.slides.map((s) => s.path)) === JSON.stringify(sldIdLstSeq.map((t) => `ppt/${t}`)))} ---`,
  );
  console.log(
    `--- readSlideOrder 输出与 rels 文件顺序一致: ${String(JSON.stringify(order.slides.map((s) => s.path)) === JSON.stringify(relsSlideSeq.map((t) => `ppt/${t}`)))} ---`,
  );
}

if (mode === 'drift') {
  console.log('--- 落盘夹具 vs 当前构建器输出（字节一致性） ---');
  let mismatch = 0;
  for (const { name, spec } of ALL_SPECS) {
    const disk = new Uint8Array(readFileSync(`H:/ExamGraph/data/fixtures/pptx/${name}.pptx`));
    const built = buildPptx(spec);
    const same = disk.byteLength === built.byteLength && disk.every((b, i) => b === built[i]);
    if (!same) mismatch += 1;
    console.log(`  ${name.padEnd(16)} 落盘=${disk.byteLength}B 构建器=${built.byteLength}B 一致=${String(same)}`);
  }
  const sampleDisk = new Uint8Array(readFileSync('H:/ExamGraph/data/samples/sample.pptx'));
  const cjk = ALL_SPECS.find((s) => s.name === 'cjk-fonts');
  const sampleBuilt = buildPptx(cjk ? cjk.spec : ALL_SPECS[0]!.spec);
  const sameSample =
    sampleDisk.byteLength === sampleBuilt.byteLength &&
    sampleDisk.every((b, i) => b === sampleBuilt[i]);
  console.log(
    `  ${'data/samples/sample.pptx'.padEnd(16)} 落盘=${sampleDisk.byteLength}B 构建器=${sampleBuilt.byteLength}B 一致=${String(sameSample)}`,
  );
  console.log(`--- 漂移文件数 = ${mismatch + (sameSample ? 0 : 1)} ---`);
}

if (mode === 'realhidden') {
  // 拿真实 PowerPoint 产出的课件，把第 4 页（演示顺序）注入 show="0"，验证跳过逻辑
  const file = 'H:/ExamGraph/data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx';
  const raw = unzipSync(new Uint8Array(readFileSync(file)));
  const pkg0 = unzipPptx(new Uint8Array(readFileSync(file)));
  const before = readSlideOrder(pkg0);
  const target = before.slides[3]!;
  const key = Object.keys(raw).find((k) => k === target.path)!;
  const xml = new TextDecoder().decode(raw[key]!);
  const patched = xml.replace(/<p:sld\b([^>]*)>/, (_m, attrs: string) =>
    attrs.includes('show=') ? `<p:sld${attrs}>` : `<p:sld${attrs} show="0">`,
  );
  console.log(`FILE = ${file}`);
  console.log(`注入前：第 4 页 = ${target.path}，title="${firstText(pkg0, target.path)}"`);
  console.log(`注入前根标签: ${/<p:sld\b[^>]*>/.exec(xml)?.[0]}`);
  console.log(`注入后根标签: ${/<p:sld\b[^>]*>/.exec(patched)?.[0]}`);
  const tampered = { ...raw, [key]: new TextEncoder().encode(patched) };
  const pkg1 = unzipPptx(zipSync(tampered));
  const after = readSlideOrder(pkg1);
  console.log(`注入前 totalSlides=${before.totalSlides} 可见=${before.slides.length} 隐藏=${before.hiddenSlides.length}`);
  console.log(`注入后 totalSlides=${after.totalSlides} 可见=${after.slides.length} 隐藏=${after.hiddenSlides.length}`);
  console.log(`注入后 hiddenSlides=${JSON.stringify(after.hiddenSlides.map((s) => s.path))}`);
  console.log(
    `注入后第 4 位 path = ${after.slides[3]?.path}（注入前第 5 位 = ${before.slides[4]?.path}）`,
  );
  const injectedTitle = firstText(pkg0, target.path);
  const afterTitles = after.slides.map((s) => firstText(pkg1, s.path));
  console.log(`被隐藏页 title="${injectedTitle}" 是否仍出现在结果: ${String(afterTitles.includes(injectedTitle))}`);
  console.log(`可见页数 == 总页数 - 1: ${String(after.slides.length === after.totalSlides - 1)}`);
}
```
