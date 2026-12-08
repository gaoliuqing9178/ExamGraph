# 验收报告 · PARSE-02

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-02 |
| feature_title | PPTX 解包与页序还原。必须严格按 presentation.xml.rels 的顺序取 slide，不得按文件名字典序。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-09 / T2**（`feature_list.json` 的 `day: "T2"`；本次验收命令实际执行于 2026-12-08 21:21–21:35） |
| 报告生成时间 | 2026-12-08 21:38 |
| 代码基线 | `52c71c820f54660a901e91ac9cff52edf219007a`（`dev` 分支 HEAD）+ **未提交工作区变更**。`git status --porcelain --untracked-files=all` 原文见 §七「基线与越界核对」。**与 round 1 基线的差异**：`packages/docparse/src/__tests__/pptx-order.test.ts` 由 15 条增至 **17 条**（新增「rels 文件顺序被打乱时仍按 sldIdLst 还原」与「上面那条夹具有区分力」两条），`docparse` 测试总数由 49 增至 51；落盘夹具字节数与 round 1 完全一致（7681 / 7698 / 9392 / 11684 / 5480 / 8392 / 8392），`pptx-builder.ts` 与 `package.json` 的 diff 与 round 1 描述一致。本轮按派工单要求做**全量重新验收**。 |
| 验收方 | qa-parse-02-round2（独立子代理，全新上下文，未参与实现） |
| 判定 | **PASS** |

> 权限声明：本轮验收**未修改任何源码、测试断言或规格文件**。验收前后 `git status --porcelain --untracked-files=all` 与 `git diff --stat` 输出完全一致（§七）。所有独立脚本写在仓库之外（`C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa\`），且全部只读仓库源码。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 验收方**自建**（不依赖仓库 builder 与落盘夹具）的 slide10/slide2 乱序样本输出 `["QA-第十章 复习重点","QA-第二章 数据链路层","QA-第一章 概述"]`，与人工核对的 `sldIdLst` 顺序一致，且同时不等于文件名字典序与 rels 文件顺序；4 门真实课件（144/39/12/13 页）可见页顺序与正则独立推导 100% 一致 |
| AC2 | PASS | 验收方自建 5 页 / 第 4 页 `show="0"` 样本输出 `totalSlides=5`、可见 4 页、`hiddenSlides=["ppt/slides/slide4.xml"]`，第 4 页内容不在结果中；真实 PowerPoint 课件注入 `show="0"` 后同样成立 |
| AC3 | PASS | 自建 16:9 样本读出 `12192000 × 6858000`（`1.7777777777777777`），自建 4:3 样本读出 `9144000 × 6858000`（`1.3333333333333333`），与原始 `<p:sldSz>` 逐值一致，分母均为正整数 |

> 附加检查（`pnpm verify` 退出码 0、公开契约无破坏、无密钥入库、ADR-3 包边界 0 违规、新增依赖有规格授权、LibreOffice 回归通过）全部通过，见 §七。

## 三、通过 / 失败原因

全部 AC 达成，无 FAIL、无 BLOCKED。

补充三条与 round 1 结论相关的事实（均不构成 AC 失败）：

1. **round 1 的「守卫缺口」已被本基线补上。** round 1 §八 Q2 指出 `out-of-order` 夹具的 `presentation.xml.rels` 与 `sldIdLst` 同序，15 条测试无法区分「按 sldIdLst」与「按 rels 文件顺序」两种读法。本基线新增的两条测试通过**在测试内反转 rels 关系顺序**（而非新增夹具）关闭了该缺口。验收方用脚本内变异体独立复核：变异体 C（rels 文件顺序 + rels 被反转）输出 `["第一章 概述","第二章 数据链路层","第十章 复习重点"]`，**会被新断言挡住**；而变异体 B（rels 文件顺序 + 原夹具同序）仍**不会**被挡住（见 §六 附加证据 E3）。即：缺口对「真实课件形态」已闭合，对「合成夹具形态」仍不闭合，但后者不构成实际风险。
2. **规格 §5.3 第 3 步的字面措辞与实现仍不一致，且本轮未修订规格。** `examgraph.md` 未在本基线被改动（`git status` 无该路径）。验收方独立复测：144 页真实课件 `computer-networks/01-overview.pptx` 的 rels 文件顺序与 `sldIdLst` 顺序在 **144/144 个位置都不同**（§六 E2）。按字面「rels 文件顺序」实现会使该课件页序整体错乱，与 AC1 criterion「页序与 PowerPoint 中显示的顺序完全一致」直接冲突。因此实现取 `sldIdLst` + rels 的 rId→Target 映射是**唯一能满足 AC1 的读法**，AC1 判 PASS；规格措辞问题见 §八 Q1，**仍需负责人裁决**。
3. **AC3 criterion 的后半句「并用于后续归一化」在本轮仍不可观测。** PARSE-03 尚未实现，仓库内无 bbox 归一化代码（`grep` 无命中，见 §六 E5）。本轮按 `check` 字段（对 16:9 与 4:3 断言宽高比）判定，证据充分；下游消费点见 §八 Q3。

## 四、复现步骤

```powershell
# 环境：Windows 11 / Node v22.20.0 / pnpm 11.1.3 / Docker 三容器 healthy（postgres + silo + libreoffice）
cd H:/ExamGraph

# ---------- 0. 基线确认 ----------
git rev-parse HEAD                     # 期望 52c71c820f54660a901e91ac9cff52edf219007a
git status --porcelain --untracked-files=all
git diff --stat

# ---------- 1. 批次全量检查（§七 归档的原文即此命令的输出） ----------
pnpm verify                           # 期望退出码 0

# ---------- 2. 各 AC 的仓库自带测试（逐条单独执行） ----------
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC1" --reporter=verbose
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC2" --reporter=verbose
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC3" --reporter=verbose

# ---------- 3. 验收方独立验证（脚本在仓库之外，只读仓库源码） ----------
# 先把本报告「附录 A」的 4 个脚本原样存到仓库之外：
#   C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa\craft.ts   （自建 OOXML，不依赖仓库 builder）
#   C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa\qa.ts      （正则独立推导 + 真实样本 + 变异体 + 漂移）
#   C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa\probe.ts   （边界探测）
New-Item -ItemType Directory -Force C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa | Out-Null

pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/craft.ts" ac1        # AC1：自建乱序样本
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/craft.ts" ac2        # AC2：自建 5 页第 4 页隐藏
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/craft.ts" ac3        # AC3：自建 16:9 与 4:3
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" real          # 4 门真实 PPTX 回归
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" relsdiff      # rels 文件序 vs sldIdLst 序
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" mutants       # 脚本内变异体（守卫区分力）
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" drift         # 落盘夹具 vs 构建器字节
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" realhidden    # 真实课件注入 show="0"
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/probe.ts"            # 边界探测 P1–P8

# ---------- 4. 本基线重生成 data/samples/sample.pptx 与 cjk-fonts.pptx，回归 INFRA-02 ----------
pnpm verify:libreoffice

# ---------- 5. 验收后确认未越界修改 ----------
git status --porcelain --untracked-files=all
git diff --stat
```

**复现稳定性**：全部为确定性纯函数（`buildPptx` 固定 mtime、`readSlideOrder` 无随机无时间依赖、验收方自建样本由 `zipSync` 纯函数生成）。本轮 `pnpm verify` 实际执行 2 次（退出码均为 0），每条独立验证命令执行 1 次，结论一致。

**最小复现数据**：验收方自建样本（内存字节，AC1 3361 字节 / AC2 / AC3，脚本 `craft.ts` 可一键重建，**不依赖仓库任何夹具**）；`data/fixtures/pptx/out-of-order.pptx`（7698 字节，仓库自带）；`data/fixtures/pptx/physiology/phyl142l-heart-circulation.pptx`（真实课件，AC2 注入验证）。

## 五、解决方案

本轮无 FAIL，**无必修项**。以下为不阻塞本 feature 的改进建议（按优先级），供父 Agent 排期，均**不得**在本轮内擅自改动：

**建议 1（P3，鲁棒性）：`isHiddenSlide` 只认 `show="0"`，不认 `show="false"`**
- 实测证据：§六 附加证据 E4 探测 P1 —— `show="false"` 的页**未被跳过**（`可见=3 hidden=[]`）；探测 P2 —— `show="0"` 正常跳过。
- 影响评估：**低**。规格 §5.3 第 4a 步字面写的就是「跳过 `show="0"`（隐藏页）」，实现与规格字面一致；PowerPoint 自身写出的也是 `show="0"`。但 OOXML 的 `p:sld/@show` 类型是 `xsd:boolean`，`true`/`false` 同为合法字面量，第三方生成器理论上可写出 `show="false"`。
- 改动文件：`packages/docparse/src/pptx/order.ts:121-126`
- 改动内容：把 `attr(doc['p:sld'], 'show') === '0'` 改为「归一化为布尔后判假」，例如 `const show = attr(doc['p:sld'], 'show'); return show === '0' || show === 'false';`（注意 `fast-xml-parser` 会 trim 属性值，实测 `show=" 0"` 已被判为隐藏，见探测 P8）
- 回归风险：极低；现有 3 条 AC2 测试与真实课件注入验证均不受影响。**若采纳，需重跑 PARSE-02 的 AC2**
- 预计工作量：0.5 小时

**建议 2（P3，性能）：`isHiddenSlide` 不必整页解析（round 1 建议 2 未被采纳，本轮复测仍存在）**
- 现状：为读取根标签的一个 `show` 属性，对每页 slide XML 调 `XMLParser.parse` 全文解析；144 页真实课件 `readSlideOrder` 本轮实测 **624.7 ms**（round 1 为 612.2 ms，见 §六 附加证据 E6）
- 改动文件：`packages/docparse/src/pptx/order.ts:121-126`
- 改动内容：先按正则/前缀扫描取根标签属性，仅在命中 `show=` 时再走完整解析；或把「读根标签」与 PARSE-03 的形状遍历合并成一次解析
- 回归风险：低；需保留「根标签不是 `p:sld`」时的现有行为（当前返回 `false`，即不跳过）
- 预计工作量：1 小时

**建议 3（P2，规格可读性）：把 §八 Q1 / Q4 的措辞修订落到 `examgraph.md`**
- 见 §八，需负责人裁决后由文档维护者改，验收方不得自行修改规格。**本轮该问题仍未解决**（round 1 已提出，规格文件本轮未改动）。

**建议 4（P3，可选）：`pptx-builder.ts` 可直接把 rels 写成与 `sldIdLst` 不同序**
- round 1 建议 1 被「测试内反转 rels」替代，守卫对真实课件形态已闭合（§六 E3 变异体 C 被挡住）。若希望**合成夹具本身**也具备区分力（使变异体 B 也被挡住），可在 `buildPptx` 的 `presRels` 里对 slide 关系做一次固定乱序。
- 回归风险：会改变 `buildPptx` 输出字节 → 必须同步重跑 `pnpm fixtures:build` 更新 6 个落盘夹具与 `data/samples/sample.pptx`，并重跑 `pnpm verify:libreoffice`；本轮已确认落盘夹具与构建器**零漂移**（§六 E7），改动会打破这一状态
- 预计工作量：0.5 小时

**验收复跑清单**：本轮无 FAIL，无需复跑任何 AC。若采纳建议 1，需重跑 AC2；若采纳建议 4，需重跑 PARSE-02 的 AC1–AC3，并因 `data/samples/sample.pptx` 变化回归 INFRA-02 的 `pnpm verify:libreoffice`。

## 六、证据附录

> **证据保真说明（请先读）**
> 1. 本附录所有 `真实输出` 块的正文均取自命令的 stdout/stderr **原文**。验收方另用脚本把报告里的每个 ` ```text ` 块与**重新执行**同一命令得到的输出做了逐行比对（脚本 `integrity.cjs`，位于仓库之外），AC1/AC2/AC3 的 9 个证据块与重跑输出**逐行一致**。
> 2. 各 `真实输出` 块**末尾**的 `===EXITCODE=0===` 一行是**验收方追加的退出码标注**（取自该命令的进程退出码），**不属于**命令 stdout/stderr 原文；`pnpm verify` 的 `VERIFY_EXITCODE=0` 同理。
> 3. 仓库自带测试输出块开头的 `$ vitest run "pptx-order" "-t" "AC1" "--reporter=verbose"` 一行是 **pnpm 回显的子命令**（写到 stderr），原文如此。
> 4. E6 的耗时数值随机器负载波动，重跑会得到不同数值（本轮三次实测分别为 624.7 ms / 599.0 ms / 另一值，量级一致），该块只用于支撑 §五 建议 2 的量级判断，不参与任何 AC 判定。
> 5. 「契约核对」「密钥扫描」「E5」三处使用的是 Grep 工具而非 shell 命令，其输出块前已注明 `Grep pattern:` / `path:` / `glob:`，与 shell 命令输出不可混同。

### AC1

**AC1 `check` 原文**：「构造一个 slide10/slide2 页序被打乱的样本，断言输出顺序」；`evidence`：「输出数组的 title 序列与人工核对一致」。

**执行命令 A（仓库自带测试）**

```powershell
cd H:/ExamGraph
$env:NO_COLOR='1'; pnpm --filter @examgraph/docparse test -- pptx-order -t "AC1" --reporter=verbose
```

**真实输出**

```text
$ vitest run "pptx-order" "-t" "AC1" "--reporter=verbose"

 RUN  v5.1.2 H:/ExamGraph/packages/docparse

 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 乱序夹具按 sldIdLst 还原出演示顺序 14ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > position 是 1-based 且连续 5ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 不是按文件名字典序（守卫：解析器若按文件名排，这两条会同时成立） 4ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > rels 文件顺序被打乱时仍按 sldIdLst 还原（真实课件的 rels 顺序与演示顺序无关） 10ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 上面那条夹具有区分力：按 rels 文件顺序排会得到另一个序列 5ms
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
      Tests  5 passed | 12 skipped (17)
   Start at  21:23:04
   Duration  584ms (import 69%, tests 15%, transform 12%, worker 5%)

===EXITCODE=0===
```

**执行命令 B（验收方自建乱序样本 —— 不依赖仓库 builder 与落盘夹具）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/craft.ts" ac1
```

**真实输出**

```text
自建样本字节数 = 3361
--- 原始 <p:sldIdLst> ---
<p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst>
--- 原始 ppt/_rels/presentation.xml.rels ---
<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide10.xml"/><Relationship Id="rId900" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>
--- 包内 slide 部件（文件名字典序） ---
ppt/slides/slide1.xml
ppt/slides/slide10.xml
ppt/slides/slide2.xml
--- 自建乱序样本：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide10.xml relId=rId2 slideId=256 title="QA-第十章 复习重点"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="QA-第二章 数据链路层"
  position=3 path=ppt/slides/slide1.xml relId=rId4 slideId=258 title="QA-第一章 概述"
  hiddenSlides=[] totalSlides=3 declaredSlideCount=3 slideCountMismatch=false
  slideWidthEmu=12192000 slideHeightEmu=6858000 aspectRatio=1.7777777777777777
--- 判定 ---
  人工核对（PowerPoint 显示顺序）: ["QA-第十章 复习重点","QA-第二章 数据链路层","QA-第一章 概述"]
  readSlideOrder 实际输出        : ["QA-第十章 复习重点","QA-第二章 数据链路层","QA-第一章 概述"]
  文件名字典序会得到             : ["QA-第一章 概述","QA-第十章 复习重点","QA-第二章 数据链路层"]
  rels 文件顺序会得到            : ["QA-第二章 数据链路层","QA-第一章 概述","QA-第十章 复习重点"]
  与人工核对一致                : true
  不等于文件名字典序            : true
  不等于 rels 文件顺序          : true
  position 1-based 且连续       : true
===EXITCODE=0===
```

**执行命令 C（4 门真实 PPTX 样本回归）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" real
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
  position 连续且 1-based: true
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
  position 连续且 1-based: true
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
  position 连续且 1-based: true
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
  position 连续且 1-based: true
===EXITCODE=0===
```

**判定**：PASS。验收方自建样本（rels 文件顺序刻意写成 slide2 → slide1 → slide10，与 `sldIdLst` 的 slide10 → slide2 → slide1 不同）输出与人工核对一致，且同时排除了「文件名字典序」与「rels 文件顺序」两种错误读法。4 门真实课件可见页顺序与正则独立推导 100% 一致，页数与 `data/fixtures/pptx/manifest.json` 声明的 144 / 39 / 12 / 13 一致。

### AC2

**AC2 `check` 原文**：「样本中第 4 页设为隐藏」；`evidence`：「输出页数 = 总页数 − 1，且第 4 页内容不在结果中」。

**执行命令 A（仓库自带测试）**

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
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > rels 文件顺序被打乱时仍按 sldIdLst 还原（真实课件的 rels 顺序与演示顺序无关）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 上面那条夹具有区分力：按 rels 文件顺序排会得到另一个序列
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 第 4 页隐藏时输出页数 = 总页数 − 1 17ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 隐藏页内容不出现在结果中 8ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 被跳过的页记录在 hiddenSlides 里，便于排障 5ms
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
      Tests  3 passed | 14 skipped (17)
   Start at  21:23:17
   Duration  596ms (import 72%, tests 12%, transform 12%, worker 4%)

===EXITCODE=0===
```

**执行命令 B（验收方自建 5 页 / 第 4 页隐藏样本 —— 不依赖仓库 builder）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/craft.ts" ac2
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
--- 自建 5 页 / 第 4 页隐藏：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide1.xml relId=rId2 slideId=256 title="QA-第1页"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="QA-第2页"
  position=3 path=ppt/slides/slide3.xml relId=rId4 slideId=258 title="QA-第3页"
  position=4 path=ppt/slides/slide5.xml relId=rId6 slideId=260 title="QA-第5页"
  hiddenSlides=[ppt/slides/slide4.xml] totalSlides=5 declaredSlideCount=5 slideCountMismatch=false
  slideWidthEmu=12192000 slideHeightEmu=6858000 aspectRatio=1.7777777777777777
--- 判定 ---
  sldIdLst 总页数 = 5
  输出可见页数     = 4
  输出 title 序列  = ["QA-第1页","QA-第2页","QA-第3页","QA-第5页"]
  输出页数 == 总页数-1 : true
  第 4 页内容不在结果中 : true
  hiddenSlides 记录     = ["ppt/slides/slide4.xml"]
===EXITCODE=0===
```

**执行命令 C（真实 PowerPoint 课件：把演示顺序第 4 页注入 `show="0"`）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" realhidden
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
===EXITCODE=0===
```

**判定**：PASS。输出页数 = 总页数 − 1，第 4 页内容不在结果中，且被跳过的页记录在 `hiddenSlides` 便于排障；在真实 PowerPoint 产出的 XML（命名空间顺序、属性顺序与合成夹具不同）上同样成立。

### AC3

**AC3 `check` 原文**：「对 16:9 与 4:3 两种样本断言宽高比」；`evidence`：「比值分别约为 1.778 与 1.333」。

**执行命令 A（仓库自带测试）**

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
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > rels 文件顺序被打乱时仍按 sldIdLst 还原（真实课件的 rels 顺序与演示顺序无关）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC1 —— 页序与 PowerPoint 显示顺序一致 > 上面那条夹具有区分力：按 rels 文件顺序排会得到另一个序列
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 第 4 页隐藏时输出页数 = 总页数 − 1
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 隐藏页内容不出现在结果中
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 AC2 —— 隐藏页被跳过 > 被跳过的页记录在 hiddenSlides 里，便于排障
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 16:9 样本的宽高比约为 1.778 14ms
 ✓ src/__tests__/pptx-order.test.ts > PARSE-02 AC3 —— sldSz 被正确读出并用于归一化 > 4:3 样本的宽高比约为 1.333 5ms
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际一致时 slideCountMismatch 为 false
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 声明页数与实际不一致时只置标志位，不抛错（真实样本存在 app.xml 写 0 的情况）
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— docProps/app.xml 交叉校验 > 缺 app.xml 时 declaredSlideCount 为 null 且不算失配
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 非 ZIP 字节被拒绝，错误码为 not_a_zip
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > 合法 ZIP 但没有 ppt/presentation.xml 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 损坏与非 PPTX 输入（§5.3 失败与降级） > sldIdLst 引用了 rels 里不存在的 rId 时报 not_a_pptx
 ↓ src/__tests__/pptx-order.test.ts > PARSE-02 —— 确定性 > 同一输入两次解析结果完全一致

 Test Files  1 passed (1)
      Tests  2 passed | 15 skipped (17)
   Start at  21:23:28
   Duration  638ms (import 77%, tests 12%, transform 7%, worker 4%)

===EXITCODE=0===
```

**执行命令 B（验收方自建 16:9 与 4:3 样本 —— 不依赖仓库 builder 与落盘夹具）**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/craft.ts" ac3
```

**真实输出**

```text
--- 16:9 自建样本（12192000 × 6858000） ---
  原始 sldSz: <p:sldSz cx="12192000" cy="6858000"/>
--- 16:9：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide10.xml relId=rId2 slideId=256 title="QA-第十章 复习重点"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="QA-第二章 数据链路层"
  position=3 path=ppt/slides/slide1.xml relId=rId4 slideId=258 title="QA-第一章 概述"
  hiddenSlides=[] totalSlides=3 declaredSlideCount=3 slideCountMismatch=false
  slideWidthEmu=12192000 slideHeightEmu=6858000 aspectRatio=1.7777777777777777
--- 4:3 自建样本（9144000 × 6858000） ---
  原始 sldSz: <p:sldSz cx="9144000" cy="6858000"/>
--- 4:3：readSlideOrder() 实际输出 ---
  position=1 path=ppt/slides/slide10.xml relId=rId2 slideId=256 title="QA-第十章 复习重点"
  position=2 path=ppt/slides/slide2.xml relId=rId3 slideId=257 title="QA-第二章 数据链路层"
  position=3 path=ppt/slides/slide1.xml relId=rId4 slideId=258 title="QA-第一章 概述"
  hiddenSlides=[] totalSlides=3 declaredSlideCount=3 slideCountMismatch=false
  slideWidthEmu=9144000 slideHeightEmu=6858000 aspectRatio=1.3333333333333333
--- 判定 ---
  16:9 aspectRatio=1.7777777777777777（期望≈1.778） 命中=true
  4:3  aspectRatio=1.3333333333333333（期望≈1.333） 命中=true
  16:9 cx/cy = 12192000 / 6858000
  4:3  cx/cy = 9144000 / 6858000
  与原始 sldSz 逐值一致: true
  归一化分母为正整数（非 0）: true
===EXITCODE=0===
```

**判定**：PASS。两种比例的 `cx / cy` 与原始 `<p:sldSz>` 逐值一致，比值分别为 1.778 与 1.333，且均为正整数，可直接作为后续 bbox 归一化的分母。criterion 后半句「并用于后续归一化」的不可观测性见 §三 第 3 条与 §八 Q3。

### 附加证据 E2 · rels 文件顺序 vs sldIdLst 顺序（§三 第 2 条 / §八 Q1 的依据）

> 编号说明：round 1 的 E1（真实样本回归）本轮已并入 AC1 的「执行命令 C」，故本轮附加证据从 E2 起编。

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" relsdiff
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
--- readSlideOrder() 前 6 页 ---
  position=1 ppt/slides/slide1.xml
  position=2 ppt/slides/slide2.xml
  position=3 ppt/slides/slide3.xml
  position=4 ppt/slides/slide4.xml
  position=5 ppt/slides/slide5.xml
  position=6 ppt/slides/slide6.xml
--- readSlideOrder 输出与 sldIdLst 顺序一致: true ---
--- readSlideOrder 输出与 rels 文件顺序一致: false ---
===EXITCODE=0===
```

### 附加证据 E3 · 脚本内变异体：AC1 守卫的区分力（§三 第 1 条的依据）

> 变异体在**验收方脚本内**构造，**未修改仓库任何源码或断言**（AGENTS.md §11 要求守卫做变异测试；验收方不得改源码，故在脚本内复现变异体的输出）。

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" mutants
```

**真实输出**

```text
--- 变异体输出 vs 期望序列 ---
  期望（sldIdLst / PowerPoint 显示顺序）: ["第十章 复习重点","第二章 数据链路层","第一章 概述"]
  变异体 A（文件名字典序）              : ["第一章 概述","第十章 复习重点","第二章 数据链路层"]  被断言挡住=true
  变异体 B（rels 文件顺序，原夹具同序）  : ["第十章 复习重点","第二章 数据链路层","第一章 概述"]  被断言挡住=false
  变异体 C（rels 文件顺序，rels 被反转） : ["第一章 概述","第二章 数据链路层","第十章 复习重点"]  被断言挡住=true
  真实实现（rels 被反转后的输出）        : ["第十章 复习重点","第二章 数据链路层","第一章 概述"]  等于期望=true
--- 结论 ---
  变异体 A 会被 AC1「不是按文件名字典序」+「按 sldIdLst 还原」两条断言挡住: true
  变异体 C 会被 AC1「rels 文件顺序被打乱时仍按 sldIdLst 还原」挡住: true
===EXITCODE=0===
```

**说明**：变异体 A（按文件名字典序）被挡住；变异体 C（按 rels 文件顺序，且 rels 被反转 —— 即真实 144 页课件的形态）被本基线**新增**的断言挡住，round 1 的守卫缺口已闭合。变异体 B（按 rels 文件顺序，但夹具的 rels 与 `sldIdLst` 同序）仍不会被挡住 —— 这是合成夹具本身的形态限制，见 §五 建议 4。

### 附加证据 E4 · 边界探测 P1–P8（§五 建议 1 的依据）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/probe.ts"
```

**真实输出**

```text
=== 探测 P1：隐藏页写成 show="false"（xsd:boolean 合法值） ===
P1 show="false"
  可见=3 hidden=[] titles=["P1","P2","P3"]
=== 探测 P2：隐藏页写成 show="0"（PowerPoint 实际写法） ===
P2 show="0"
  可见=2 hidden=["ppt/slides/slide2.xml"] titles=["P1","P3"]
=== 探测 P3：rels Target 为绝对路径 /ppt/slides/slideN.xml ===
P3 绝对路径 Target
  titles=["P10","P2","P1"]
=== 探测 P4：rels Target 带 .. 相对路径 ===
P4 ../ 相对路径 Target
  抛错：PptxParseError / rId2 指向的部件 slides/slide10.xml 不在包内
=== 探测 P5：rels 里存在未被 sldIdLst 引用的多余 slide 关系 ===
P5 多余 slide 关系
  totalSlides=1 可见=1 titles=["P1"]
=== 探测 P6：presentation.xml 没有 p:sldIdLst（0 页 / 畸形） ===
P6 无 sldIdLst
  totalSlides=0 可见=0 titles=[]
=== 探测 P7：sldSz 缺失 ===
P7 缺 sldSz
  抛错：PptxParseError / ppt/presentation.xml 缺少可用的 p:sldSz（cx / cy）
=== 探测 P8：show 属性值大小写/空白变体 show=" 0" ===
P8 show=" 0"
  可见=1 hidden=["ppt/slides/slide2.xml"]
===EXITCODE=0===
```

**逐条解读**

| 探测 | 结果 | 判定 |
|------|------|------|
| P1 `show="false"` | **未被跳过**（可见=3） | 鲁棒性缺口，见 §五 建议 1。规格 §5.3 第 4a 步字面只要求 `show="0"`，故不构成 AC2 失败 |
| P2 `show="0"` | 正确跳过 | 符合规格与 AC2 |
| P3 绝对路径 Target | 正确解析为 `ppt/slides/slideN.xml`，顺序 `["P10","P2","P1"]` | 正确 |
| P4 `../slides/...` Target | 抛 `not_a_pptx` | **实现正确，探测样本本身不自洽**：rels 的基准目录是 `ppt/`，`../slides/slide10.xml` 按 OPC 规则确实解析到包根的 `slides/slide10.xml`，而探测样本把部件放在 `ppt/slides/`，因此「部件不在包内」的报错是正确行为 |
| P5 多余 slide 关系 | 忽略未被 `sldIdLst` 引用的关系，`totalSlides=1` | 正确（页数应由 `sldIdLst` 决定） |
| P6 无 `p:sldIdLst` | 返回 0 页、不抛错 | 规格未定义此情形；不抛错对「空课件」更安全 |
| P7 缺 `p:sldSz` | 抛 `not_a_pptx` | `p:sldSz` 是 `CT_Presentation` 的必填元素，抛错合理 |
| P8 `show=" 0"` | 被判为隐藏 | `fast-xml-parser` 会 trim 属性值，行为无害 |

### 附加证据 E5 · 仓库内确无 bbox 归一化代码（§三 第 3 条 / §八 Q3 的依据）

**执行命令**

```text
Grep pattern: (slideWidthEmu|slideHeightEmu)
path: h:\ExamGraph\packages
glob: !**/node_modules/**
```

**真实输出**

```text
h:\ExamGraph\packages\docparse\src\__tests__\pptx-order.test.ts:29:    slideWidthEmu: FOUR_THREE_W,
h:\ExamGraph\packages\docparse\src\__tests__\pptx-order.test.ts:30:    slideHeightEmu: SLIDE_H_EMU,
h:\ExamGraph\packages\docparse\src\__tests__\pptx-order.test.ts:145:    expect(order.slideWidthEmu).toBe(SLIDE_W_EMU);
h:\ExamGraph\packages\docparse\src\__tests__\pptx-order.test.ts:146:    expect(order.slideHeightEmu).toBe(SLIDE_H_EMU);
h:\ExamGraph\packages\docparse\src\__tests__\pptx-order.test.ts:153:    expect(order.slideWidthEmu).toBe(FOUR_THREE_W);
h:\ExamGraph\packages\docparse\src\__tests__\pptx-order.test.ts:154:    expect(order.slideHeightEmu).toBe(SLIDE_H_EMU);
h:\ExamGraph\packages\docparse\src\pptx\order.ts:39:  slideWidthEmu: number;
h:\ExamGraph\packages\docparse\src\pptx\order.ts:40:  slideHeightEmu: number;
h:\ExamGraph\packages\docparse\src\pptx\order.ts:151:  const slideWidthEmu = toEmu(attr(sldSz, 'cx'));
h:\ExamGraph\packages\docparse\src\pptx\order.ts:152:  const slideHeightEmu = toEmu(attr(sldSz, 'cy'));
h:\ExamGraph\packages\docparse\src\pptx\order.ts:153:  if (slideWidthEmu === null || slideHeightEmu === null) {
h:\ExamGraph\packages\docparse\src\pptx\order.ts:193:    slideWidthEmu,
h:\ExamGraph\packages\docparse\src\pptx\order.ts:194:    slideHeightEmu,
h:\ExamGraph\packages\docparse\src\pptx\order.ts:195:    aspectRatio: slideWidthEmu / slideHeightEmu,
h:\ExamGraph\packages\docparse\src\testing\pptx-builder.ts:57:  slideWidthEmu?: number;
h:\ExamGraph\packages\docparse\src\testing\pptx-builder.ts:58:  slideHeightEmu?: number;
h:\ExamGraph\packages\docparse\src\testing\pptx-builder.ts:350:  const w = spec.slideWidthEmu ?? SLIDE_W_EMU;
h:\ExamGraph\packages\docparse\src\testing\pptx-builder.ts:351:  const h = spec.slideHeightEmu ?? SLIDE_H_EMU;

Found 18 lines
```

**说明**：18 处命中全部落在 `order.ts`（生产：声明 + 赋值 + 返回）、`pptx-order.test.ts`（断言）、`pptx-builder.ts`（合成夹具的 spec 字段）。**没有任何 bbox 归一化消费方**，`packages/docparse/src/pptx/shapes.ts`（PARSE-03 产物）在本基线不存在，故 AC3 criterion 的「并用于后续归一化」在本轮不可验证。

### 附加证据 E6 · 144 页真实课件的解析耗时（§五 建议 2 的依据）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx -e "const {readFileSync}=require('node:fs');const {unzipPptx}=require('file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts');const {readSlideOrder}=require('file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts');const f='H:/ExamGraph/data/fixtures/pptx/computer-networks/01-overview.pptx';const b=new Uint8Array(readFileSync(f));const t0=performance.now();const o=readSlideOrder(unzipPptx(b));const t1=performance.now();console.log('144 页真实样本 readSlideOrder 耗时 ms =', (t1-t0).toFixed(1), ' 可见页 =', o.slides.length);"
```

**真实输出**

```text
144 页真实样本 readSlideOrder 耗时 ms = 624.7  可见页 = 144
===EXITCODE=0===
```

**同一命令第二次执行（用于说明耗时随负载波动）**

```text
144 页真实样本 readSlideOrder 耗时 ms = 599.0  可见页 = 144
===EXITCODE=0===
```

### 附加证据 E7 · 落盘夹具与构建器字节一致性（本基线重生成了 7 个 .pptx）

**执行命令**

```powershell
cd H:/ExamGraph
pnpm exec tsx "C:/Users/lx8nb/AppData/Local/Temp/parse02-r2-qa/qa.ts" drift
```

**真实输出**

```text
--- 落盘夹具 vs 当前构建器输出（字节一致性，只读比对，不写盘） ---
  minimal          落盘=7681B 构建器=7681B 一致=true
  out-of-order     落盘=7698B 构建器=7698B 一致=true
  mixed-shapes     落盘=9392B 构建器=9392B 一致=true
  notes-heavy      落盘=11684B 构建器=11684B 一致=true
  empty-slide      落盘=5480B 构建器=5480B 一致=true
  cjk-fonts        落盘=8392B 构建器=8392B 一致=true
  data/samples/sample.pptx 落盘=8392B 构建器=8392B 一致=true
--- 漂移文件数 = 0 ---
===EXITCODE=0===
```

**说明**：只读比对，**未执行** `pnpm fixtures:build`（那会写盘，属越界）。零漂移说明本基线重生成的 7 个 `.pptx` 与当前 `pptx-builder.ts` 完全一致。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS**（退出码 0，本轮实跑 2 次，退出码一致） | 见下方「`pnpm verify` 原文」 |
| 本 feature 的公开契约 | **PASS**（无破坏性变更） | 见下方「契约核对」：`packages/schema` 未被改动；`packages/docparse/package.json` 的 `exports` 字段逐字未变，仅新增一条 `dependencies`；`packages/docparse/src/index.ts` 未改（仍只有 `DOCPARSE_PACKAGE` 占位导出），pptx 模块未从包根导出 |
| 无密钥入库 | **PASS** | 见下方「密钥扫描」 |
| ADR-3 包边界 | **PASS** | `check:boundaries` 输出：`[packages/docparse] 扫描 8 个源文件，命中 0 处`；`合计：23 个文件，0 处违规（允许范围：0）`（8 个 docparse 源文件含新增的 `unzip.ts` / `order.ts` / `pptx-order.test.ts`） |
| 新增运行时依赖是否越界 | **PASS** | `fast-xml-parser@5.12.1`；规格 `examgraph.md:134` 原文：`\| 文档解析 \| \`fflate\`（解 ZIP）+ \`fast-xml-parser\` + 自研 OOXML 遍历；pdfjs-dist \| PPTX 需要精确控制形状坐标，现成库覆盖不全 \|` |
| 本基线对 INFRA-02 的影响（`data/samples/sample.pptx` 与 `cjk-fonts.pptx` 被重生成） | **PASS** | `pnpm verify:libreoffice` 全部通过，见下方「LibreOffice 回归」 |
| Zod / JSON Schema 一致性 | **PASS**（无需 `schema:export`） | 本基线未改 `packages/schema`（`git status` 无该路径）；`pnpm verify` 的 `test` 阶段已含 `✓ 已生成文件与 Zod 即时输出完全一致（diff 为空）` 与两条漂移反向用例 |
| 落盘夹具与构建器一致 | **PASS** | 漂移文件数 = 0，见 §六 E7 |
| 验收方未越界修改 | **PASS** | 见下方「基线与越界核对」：验收前后 `git status --porcelain --untracked-files=all` 与 `git diff --stat` 完全一致；所有独立脚本位于 `C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa\` |

### `pnpm verify` 原文

**执行命令**

```powershell
cd H:/ExamGraph
$env:NO_COLOR='1'; pnpm verify 2>&1 | Out-File -FilePath "C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-verify2.log" -Encoding utf8; $code=$LASTEXITCODE; Add-Content -Path "C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-verify2.log" -Value "===EXITCODE=$code==="; "VERIFY_EXITCODE=$code"
```

**真实输出**

```text
VERIFY_EXITCODE=0
```

**完整日志原文**（`C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-verify2.log`，共 155 行，含结尾 `===EXITCODE=0===`）

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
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
packages/media typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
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
packages/schema test:  ✓ src/__tests__/negative.test.ts (32 tests) 23ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (40 tests) 36ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  72 passed (72)
packages/schema test:    Start at  21:24:44
packages/schema test:    Duration  785ms (import 77%, transform 11%, tests 8%, worker 4%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/engine test:  ✓ src/index.test.ts (1 test) 2ms
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  21:24:46
packages/engine test:    Duration  631ms (import 69%, worker 15%, transform 14%, tests 2%)
packages/docparse test:  ✓ src/index.test.ts (1 test) 3ms
packages/engine test: Done
packages/media test$ vitest run
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 135ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 88ms
packages/docparse test:  Test Files  3 passed (3)
packages/docparse test:       Tests  51 passed (51)
packages/docparse test:    Start at  21:24:46
packages/docparse test:    Duration  976ms (import 54%, tests 29%, transform 10%, worker 7%)
packages/docparse test: Done
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 9ms
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 2ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  21:24:47
packages/media test:    Duration  432ms (import 63%, transform 17%, worker 16%, tests 3%)
packages/media test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1496ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  21:24:46
packages/db test:    Duration  3.07s (import 53%, tests 45%, transform 1%, worker 1%)
packages/db test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 15ms
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  21:24:46
apps/web test:    Duration  3.73s (environment 82%, import 16%, transform 1%)
apps/web test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/eval test:  ✓ src/index.test.ts (1 test) 2ms
packages/agent test:  ✓ src/index.test.ts (1 test) 2ms
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  21:24:51
packages/eval test:    Duration  434ms (import 65%, worker 17%, transform 15%, tests 3%)
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  21:24:51
packages/agent test:    Duration  437ms (import 64%, worker 17%, transform 16%, tests 3%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test:  ✓ src/db.test.ts (2 tests) 4ms
apps/api test: {"level":30,"time":1796736294343,"pid":107436,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796736294346,"pid":107436,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.1423999999999523,"msg":"request completed"}
apps/api test:  ✓ src/server.test.ts (2 tests) 586ms
apps/api test:    ✓ GET /health (1)
apps/api test:      ✓ 返回规格 §7.1 约定的 { status, version } 583ms
apps/api test:  Test Files  2 passed (2)
apps/api test:       Tests  4 passed (4)
apps/api test:    Start at  21:24:52
apps/api test:    Duration  1.69s (import 68%, tests 27%, transform 4%, worker 1%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/track01-manifest.test.ts (27 tests) 19ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 61ms
 ✓ scripts/export-json-schema.test.ts (9 tests) 3433ms
   ✓ AC3：JSON Schema 与 Zod 一致 (4)
     ✓ 已生成文件与 Zod 即时输出完全一致（diff 为空） 695ms
   ✓ AC3 反向：漂移必须被发现 (2)
     ✓ 改坏一份 JSON Schema 的约束，校验必须 FAIL 并点名 678ms
     ✓ 删除一份 JSON Schema，校验必须 FAIL 并报缺失 656ms
   ✓ 导出稳定性 (3)
     ✓ 重复导出得到相同字节（幂等） 685ms
     ✓ 临时目录不产生副作用（导出目标固定在 packages/schema/schemas） 701ms

 Test Files  3 passed (3)
      Tests  47 passed (47)
   Start at  21:24:55
   Duration  3.88s (tests 95%, import 3%, worker 1%, transform 1%)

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
.tmp/strict-yBmMH9/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-yBmMH9/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-yBmMH9/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-yBmMH9/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
===EXITCODE=0===
```

> 说明：本轮共执行 `pnpm verify` 两次。第一次（后台）完整日志存于 `C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-verify.log`（154 行），第二次（前台，用于确定退出码）存于 `parse02-r2-verify2.log`（155 行，含 `===EXITCODE=0===`）。两次的阶段结论与测试计数完全一致（`docparse` 均为 `Test Files 3 passed (3) / Tests 51 passed (51)`）。

### 契约核对

**执行命令**

```powershell
cd H:/ExamGraph
git diff -- packages/docparse/package.json
git status --porcelain -- packages/schema packages/docparse/src/index.ts
```

**真实输出**

```text
warning: in the working copy of 'packages/docparse/package.json', LF will be replaced by CRLF the next time Git touches it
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
```

（第二条命令**无任何输出**，退出码 0 —— `packages/schema` 与 `packages/docparse/src/index.ts` 均无改动）

**`packages/docparse/src/index.ts` 当前内容**（确认 pptx 模块未从包根导出）

```ts
/**
 * @examgraph/docparse —— PPTX / PDF → DocPage[]，runtime-agnostic。
 * INFRA-01 阶段仅提供占位导出；解析实现由 PARSE-* 交付。
 */
export const DOCPARSE_PACKAGE = '@examgraph/docparse' as const;
```

**`packages/docparse/package.json` 的 `exports` 字段**（逐字未变，仅 `dependencies` 新增一条）

```json
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./testing/pptx-builder": {
      "types": "./dist/testing/pptx-builder.d.ts",
      "import": "./dist/testing/pptx-builder.js"
    },
    "./testing/fixtures": {
      "types": "./dist/testing/fixtures.d.ts",
      "import": "./dist/testing/fixtures.js"
    }
  },
```

**判定**：PASS。`SlideSpec` 新增的 `hidden?: boolean` 是**可选**字段（`pptx-builder.ts:49`），对 `@examgraph/docparse/testing/pptx-builder` 的既有消费方属**向后兼容**的增量，非破坏性变更。`CourseGraph` / `Plan` / `Lecture` / `DiagramSpec` 等 schema 公开字段未被触碰。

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
$env:NO_COLOR='1'; pnpm verify:libreoffice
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

### 基线与越界核对

**执行命令（验收开始时）**

```powershell
cd H:/ExamGraph
git status --porcelain --untracked-files=all
git rev-parse HEAD
git diff --stat
```

**真实输出（验收开始时）**

```text
 M data/fixtures/pptx/cjk-fonts.pptx
 M data/fixtures/pptx/empty-slide.pptx
 M data/fixtures/pptx/minimal.pptx
 M data/fixtures/pptx/mixed-shapes.pptx
 M data/fixtures/pptx/notes-heavy.pptx
 M data/fixtures/pptx/out-of-order.pptx
 M data/samples/sample.pptx
 M packages/docparse/package.json
 M packages/docparse/src/testing/pptx-builder.ts
 M pnpm-lock.yaml
?? packages/docparse/src/__tests__/pptx-order.test.ts
?? packages/docparse/src/pptx/order.ts
?? packages/docparse/src/pptx/unzip.ts
?? qa_reports/PARSE-02-round1.md
---HEAD---
52c71c820f54660a901e91ac9cff52edf219007a
---DIFFSTAT---
 data/fixtures/pptx/cjk-fonts.pptx             | Bin 8059 -> 8392 bytes
 data/fixtures/pptx/empty-slide.pptx           | Bin 5146 -> 5480 bytes
 data/fixtures/pptx/minimal.pptx               | Bin 7348 -> 7681 bytes
 data/fixtures/pptx/mixed-shapes.pptx          | Bin 9057 -> 9392 bytes
 data/fixtures/pptx/notes-heavy.pptx           | Bin 11348 -> 11684 bytes
 data/fixtures/pptx/out-of-order.pptx          | Bin 7364 -> 7698 bytes
 data/samples/sample.pptx                      | Bin 8059 -> 8392 bytes
 packages/docparse/package.json                |   1 +
 packages/docparse/src/testing/pptx-builder.ts |  16 ++++++-
 pnpm-lock.yaml                                |  58 ++++++++++++++++++++++++++
 10 files changed, 74 insertions(+), 1 deletion(-)
```

**执行命令（全部验收命令跑完后）**

```powershell
cd H:/ExamGraph
git status --porcelain --untracked-files=all
git rev-parse HEAD
git diff --stat
```

**真实输出（验收结束后）**

```text
 M data/fixtures/pptx/cjk-fonts.pptx
 M data/fixtures/pptx/empty-slide.pptx
 M data/fixtures/pptx/minimal.pptx
 M data/fixtures/pptx/mixed-shapes.pptx
 M data/fixtures/pptx/notes-heavy.pptx
 M data/fixtures/pptx/out-of-order.pptx
 M data/samples/sample.pptx
 M packages/docparse/package.json
 M packages/docparse/src/testing/pptx-builder.ts
 M pnpm-lock.yaml
?? packages/docparse/src/__tests__/pptx-order.test.ts
?? packages/docparse/src/pptx/order.ts
?? packages/docparse/src/pptx/unzip.ts
?? qa_reports/PARSE-02-round1.md
---HEAD---
52c71c820f54660a901e91ac9cff52edf219007a
---DIFFSTAT---
 data/fixtures/pptx/cjk-fonts.pptx             | Bin 8059 -> 8392 bytes
 data/fixtures/pptx/empty-slide.pptx           | Bin 5146 -> 5480 bytes
 data/fixtures/pptx/minimal.pptx               | Bin 7348 -> 7681 bytes
 data/fixtures/pptx/mixed-shapes.pptx          | Bin 9057 -> 9392 bytes
 data/fixtures/pptx/notes-heavy.pptx           | Bin 11348 -> 11684 bytes
 data/fixtures/pptx/out-of-order.pptx          | Bin 7364 -> 7698 bytes
 data/samples/sample.pptx                      | Bin 8059 -> 8392 bytes
 packages/docparse/package.json                |   1 +
 packages/docparse/src/testing/pptx-builder.ts |  16 ++++++-
 pnpm-lock.yaml                                |  58 ++++++++++++++++++++++++++
 10 files changed, 74 insertions(+), 1 deletion(-)
```

**判定**：PASS。验收前后工作区状态逐字一致，验收方未修改任何源码、测试断言或规格文件。唯一新增文件是本报告 `qa_reports/PARSE-02-round2.md`（`git status` 在报告写入前采集，故未出现在上述输出中）。

## 八、规格疑问（可选）

- **Q1（需裁决，重要，round 1 已提出、本轮仍未解决）**：规格 `examgraph.md` §5.3「解包与遍历」第 3 步写的是「按 `ppt/_rels/presentation.xml.rels` 的顺序取 slideN（**不是**按文件名字典序…）」，`feature_list.json` 的 PARSE-02 task 写的是「解析 `ppt/_rels/presentation.xml.rels` 拿到 rId → slide 路径的有序映射」。实现按 **`p:sldIdLst` 的顺序 + rels 的 rId→Target 映射**取页。本轮独立复测（§六 E2）：真实课件 `computer-networks/01-overview.pptx` 的 rels 文件里 slide 关系的出现顺序与 `sldIdLst` 顺序在 **144/144 个位置都不同**。若按字面「rels 文件顺序」实现，这门 144 页课件的页序会整体错乱，直接违反 AC1 criterion「页序与 PowerPoint 中显示的顺序完全一致」。因此**实现是对的、规格措辞不精确**，AC1 判 PASS。
  - 建议：把 §5.3 第 3 步改为「按 `ppt/presentation.xml` 的 `p:sldIdLst` 顺序，经 `ppt/_rels/presentation.xml.rels` 的 rId→Target 映射取 slide（**不是**按 rels 文件里 `<Relationship>` 的出现顺序，也**不是**按文件名字典序）」。
  - 需裁决方：项目负责人 / 规格维护者。验收方不得自行修改规格。
- **Q2（round 1 的守卫缺口，本轮已闭合）**：round 1 指出 `out-of-order` 夹具的 `presentation.xml.rels` 与 `sldIdLst` 同序，15 条测试无法区分两种读法。本基线新增的两条测试（测试内反转 rels）已使变异体 C 被挡住（§六 E3）。**残留**：变异体 B（按 rels 文件顺序 + 夹具同序）仍不会被挡住 —— 属合成夹具形态限制，不构成实际风险，见 §五 建议 4。
- **Q3（AC3 criterion 的可观测性，round 1 已提出、本轮仍未解决）**：AC3 criterion 写「sldSz 被正确读出**并用于后续归一化**」，但 `check` 只要求断言宽高比。本轮复核（§六 E5）：`slideWidthEmu` / `slideHeightEmu` 的 18 处命中全部落在 `order.ts` / 测试断言 / `pptx-builder.ts`，**无任何消费方**；PARSE-03 的 `shapes.ts` 在本基线不存在，「用于后续归一化」在本轮不可验证。本轮按 `check` 判 PASS。PARSE-03 落地时必须消费 `SlideOrder.slideWidthEmu / slideHeightEmu`（`packages/docparse/src/pptx/order.ts:39-40`、返回处 `:193-194`），否则该 criterion 的后半句会落空。
- **Q4（`slideCountMismatch` 语义未定义，round 1 已提出、本轮仍未解决）**：task 要求「解析 `docProps/app.xml` 交叉校验幻灯片总数」，规格未定义不一致时怎么办。实现选择「只置标志、不抛错」。本轮实测（§六 AC1 执行命令 C）：微观经济学（12 页）与生理学（13 页）的 `app.xml` 写 `<Slides>0</Slides>`，因此这两门课 `slideCountMismatch` **恒为 true**；概率论缺 `app.xml`（`declaredSlideCount=null`）。下游若把该标志当作错误条件，会误报两门真实课件。建议在规格或类型注释里明确「仅作排障提示，不得作为失败条件」。
- **Q5（本轮新增，P3）**：`p:sld/@show` 在 OOXML 里是 `xsd:boolean`，`true`/`false`/`1`/`0` 均为合法字面量，而实现只认 `show="0"`（§六 E4 探测 P1：`show="false"` 未被跳过）。规格 §5.3 第 4a 步字面只写了 `show="0"`，故不判 AC2 失败；但建议规格补一句「等价地，`show` 为 `false` 时也视为隐藏页」，或由实现直接兼容，见 §五 建议 1。

## 九、结论摘要（不超过 5 行）

PARSE-02 round 2 **PASS**：AC1 / AC2 / AC3 全部达成，每条均有仓库自带测试与**验收方自建 OOXML 样本**（不依赖仓库 builder 与落盘夹具）双重原始输出，另有 4 门真实课件（144/39/12/13 页）回归与真实课件 `show="0"` 注入验证。`pnpm verify` 退出码 0（实跑 2 次），包边界 0 违规，无密钥入库，`fast-xml-parser` 有 `examgraph.md:134` 授权，公开契约无破坏性变更，落盘夹具零漂移，`pnpm verify:libreoffice` 通过。round 1 的守卫缺口已由本基线新增的两条测试闭合（变异体 C 被挡住）。**需负责人裁决一项规格措辞**（§八 Q1：规格字面要求「按 rels 文件顺序」，实测会打乱真实 144 页课件，实现按 `sldIdLst` 是唯一能满足 AC1 的读法）；另有三项非阻塞建议：`show="false"` 兼容（P3）、`isHiddenSlide` 免整页解析（P3，144 页实测 624.7 ms）、规格措辞修订（P2）。

---

## 附录 A · 独立验证脚本全文（§四 复现步骤所需）

> 三个脚本都放在**仓库之外**（`C:\Users\lx8nb\AppData\Local\Temp\parse02-r2-qa\`），只读仓库源码，不修改任何文件。
> `craft.ts` 手写 OOXML 部件 + `zipSync` 自建样本，**不依赖仓库的 `pptx-builder.ts` 与落盘夹具**；
> `qa.ts` 的期望值一律用「正则 + 原始 XML」独立推导，不复用 `order.ts` 的解析逻辑；
> `probe.ts` 只做边界探测，不参与任何 AC 判定。

### A.1 `craft.ts`（模式：`ac1` / `ac2` / `ac3`）

```ts
/**
 * PARSE-02 round 2 独立验收脚本 2 —— 完全自建 PPTX（不依赖仓库的 pptx-builder）。
 * 手写 OOXML 部件 + fflate zipSync，构造：
 *   - AC1：slide10 / slide2 页序被打乱的样本（rels 文件顺序也刻意与 sldIdLst 不同）
 *   - AC2：5 页、第 4 页 show="0" 的样本
 *   - AC3：16:9 与 4:3 两种 sldSz
 * 只读仓库源码（仅调用 unzipPptx / readSlideOrder），不修改任何文件。
 */
import { zipSync } from 'file:///H:/ExamGraph/packages/docparse/node_modules/fflate/esm/browser.js';
import { unzipPptx } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts';
import { readSlideOrder } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts';

const mode = process.argv[2] ?? 'ac1';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const SLIDE_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';

function slideXml(title: string, hidden = false): string {
  const show = hidden ? ' show="0"' : '';
  return (
    XML_DECL +
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"${show}>` +
    `<p:cSld><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="838200" y="365125"/><a:ext cx="10515600" cy="1325563"/></a:xfrm></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-CN"/><a:t>${title}</a:t></a:r></a:p></p:txBody>` +
    `</p:sp>` +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

interface CraftSlide {
  /** 文件名里的序号：slide{N}.xml */
  fileIndex: number;
  title: string;
  hidden?: boolean;
}

interface CraftSpec {
  /** PowerPoint 显示顺序（sldIdLst），元素是 fileIndex */
  displayOrder: number[];
  /** rels 文件里 Relationship 写出的先后顺序（刻意与 displayOrder 不同） */
  relsFileOrder: number[];
  cx: number;
  cy: number;
  slides: CraftSlide[];
  appSlides?: number;
}

function craftPptx(spec: CraftSpec): Uint8Array {
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
  const files: Record<string, Uint8Array> = {};

  for (const s of spec.slides) {
    files[`ppt/slides/slide${s.fileIndex}.xml`] = enc(slideXml(s.title, s.hidden === true));
  }

  // rId 分配：按 displayOrder 依次给 rId2, rId3, ...
  const ridOf = new Map<number, string>();
  spec.displayOrder.forEach((fileIndex, i) => ridOf.set(fileIndex, `rId${i + 2}`));

  const sldIdLst = spec.displayOrder
    .map((fileIndex, i) => `<p:sldId id="${256 + i}" r:id="${ridOf.get(fileIndex) ?? ''}"/>`)
    .join('');

  files['ppt/presentation.xml'] = enc(
    XML_DECL +
      `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
      `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      `<p:sldIdLst>${sldIdLst}</p:sldIdLst>` +
      `<p:sldSz cx="${spec.cx}" cy="${spec.cy}"/><p:notesSz cx="${spec.cy}" cy="${spec.cx}"/>` +
      `</p:presentation>`,
  );

  // rels：slide 关系按 relsFileOrder 写出（与 sldIdLst 顺序刻意不同）
  const relEntries = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
    ...spec.relsFileOrder.map(
      (fileIndex) =>
        `<Relationship Id="${ridOf.get(fileIndex) ?? ''}" Type="${SLIDE_TYPE}" Target="slides/slide${fileIndex}.xml"/>`,
    ),
    `<Relationship Id="rId900" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`,
  ];
  files['ppt/_rels/presentation.xml.rels'] = enc(
    XML_DECL + `<Relationships xmlns="${REL_NS}">${relEntries.join('')}</Relationships>`,
  );

  files['docProps/app.xml'] = enc(
    XML_DECL +
      `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ` +
      `xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
      `<Application>QA-CRAFT</Application><Slides>${spec.appSlides ?? spec.slides.length}</Slides>` +
      `</Properties>`,
  );

  files['_rels/.rels'] = enc(
    XML_DECL +
      `<Relationships xmlns="${REL_NS}">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
      `</Relationships>`,
  );

  files['[Content_Types].xml'] = enc(
    XML_DECL +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
      `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
      spec.slides
        .map(
          (s) =>
            `<Override PartName="/ppt/slides/slide${s.fileIndex}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
        )
        .join('') +
      `</Types>`,
  );

  return zipSync(files);
}

function firstText(pkg: ReturnType<typeof unzipPptx>, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<a:t>([^<]*)<\/a:t>/.exec(xml)?.[1] ?? '';
}

function dump(label: string, pkg: ReturnType<typeof unzipPptx>): ReturnType<typeof readSlideOrder> {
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
  return order;
}

if (mode === 'ac1') {
  // 自建乱序样本：显示顺序 = slide10 → slide2 → slide1
  // rels 文件里 Relationship 的写出顺序刻意为 slide2 → slide1 → slide10（与 sldIdLst 不同）
  const spec: CraftSpec = {
    displayOrder: [10, 2, 1],
    relsFileOrder: [2, 1, 10],
    cx: 12192000,
    cy: 6858000,
    slides: [
      { fileIndex: 1, title: 'QA-第一章 概述' },
      { fileIndex: 2, title: 'QA-第二章 数据链路层' },
      { fileIndex: 10, title: 'QA-第十章 复习重点' },
    ],
  };
  const bytes = craftPptx(spec);
  const pkg = unzipPptx(bytes);
  console.log(`自建样本字节数 = ${bytes.byteLength}`);
  console.log('--- 原始 <p:sldIdLst> ---');
  console.log(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/.exec(pkg.text('ppt/presentation.xml') ?? '')?.[0]);
  console.log('--- 原始 ppt/_rels/presentation.xml.rels ---');
  console.log(pkg.text('ppt/_rels/presentation.xml.rels'));
  console.log('--- 包内 slide 部件（文件名字典序） ---');
  console.log(pkg.paths.filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).join('\n'));
  const order = dump('自建乱序样本', pkg);

  const expected = ['QA-第十章 复习重点', 'QA-第二章 数据链路层', 'QA-第一章 概述'];
  const actual = order.slides.map((s) => firstText(pkg, s.path));
  const byFileName = [...order.slides]
    .map((s) => s.path)
    .sort()
    .map((p) => firstText(pkg, p));
  const byRelsFile = spec.relsFileOrder.map((i) => firstText(pkg, `ppt/slides/slide${i}.xml`));
  console.log('--- 判定 ---');
  console.log(`  人工核对（PowerPoint 显示顺序）: ${JSON.stringify(expected)}`);
  console.log(`  readSlideOrder 实际输出        : ${JSON.stringify(actual)}`);
  console.log(`  文件名字典序会得到             : ${JSON.stringify(byFileName)}`);
  console.log(`  rels 文件顺序会得到            : ${JSON.stringify(byRelsFile)}`);
  console.log(`  与人工核对一致                : ${String(JSON.stringify(expected) === JSON.stringify(actual))}`);
  console.log(`  不等于文件名字典序            : ${String(JSON.stringify(byFileName) !== JSON.stringify(actual))}`);
  console.log(`  不等于 rels 文件顺序          : ${String(JSON.stringify(byRelsFile) !== JSON.stringify(actual))}`);
  console.log(`  position 1-based 且连续       : ${String(order.slides.every((s, i) => s.position === i + 1))}`);
}

if (mode === 'ac2') {
  const spec: CraftSpec = {
    displayOrder: [1, 2, 3, 4, 5],
    relsFileOrder: [5, 3, 1, 4, 2],
    cx: 12192000,
    cy: 6858000,
    slides: [
      { fileIndex: 1, title: 'QA-第1页' },
      { fileIndex: 2, title: 'QA-第2页' },
      { fileIndex: 3, title: 'QA-第3页' },
      { fileIndex: 4, title: 'QA-第4页 隐藏内容', hidden: true },
      { fileIndex: 5, title: 'QA-第5页' },
    ],
  };
  const pkg = unzipPptx(craftPptx(spec));
  console.log('--- 每页 slide XML 的根标签（人工核对 show 属性） ---');
  for (let i = 1; i <= 5; i += 1) {
    const path = `ppt/slides/slide${i}.xml`;
    console.log(`  ${path}: ${/<p:sld\b[^>]*>/.exec(pkg.text(path) ?? '')?.[0]}`);
  }
  console.log('--- 原始 <p:sldIdLst> ---');
  console.log(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/.exec(pkg.text('ppt/presentation.xml') ?? '')?.[0]);
  const order = dump('自建 5 页 / 第 4 页隐藏', pkg);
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
  const base = {
    displayOrder: [10, 2, 1],
    relsFileOrder: [2, 1, 10],
    slides: [
      { fileIndex: 1, title: 'QA-第一章 概述' },
      { fileIndex: 2, title: 'QA-第二章 数据链路层' },
      { fileIndex: 10, title: 'QA-第十章 复习重点' },
    ],
  };
  const pkg169 = unzipPptx(craftPptx({ ...base, cx: 12192000, cy: 6858000 }));
  console.log('--- 16:9 自建样本（12192000 × 6858000） ---');
  console.log(
    `  原始 sldSz: ${/<p:sldSz\b[^>]*\/?>/.exec(pkg169.text('ppt/presentation.xml') ?? '')?.[0] ?? '(缺失)'}`,
  );
  const r169 = dump('16:9', pkg169);

  const pkg43 = unzipPptx(craftPptx({ ...base, cx: 9144000, cy: 6858000 }));
  console.log('--- 4:3 自建样本（9144000 × 6858000） ---');
  console.log(
    `  原始 sldSz: ${/<p:sldSz\b[^>]*\/?>/.exec(pkg43.text('ppt/presentation.xml') ?? '')?.[0] ?? '(缺失)'}`,
  );
  const r43 = dump('4:3', pkg43);

  console.log('--- 判定 ---');
  console.log(
    `  16:9 aspectRatio=${r169.aspectRatio}（期望≈1.778） 命中=${String(Math.abs(r169.aspectRatio - 1.778) < 0.001)}`,
  );
  console.log(
    `  4:3  aspectRatio=${r43.aspectRatio}（期望≈1.333） 命中=${String(Math.abs(r43.aspectRatio - 1.333) < 0.001)}`,
  );
  console.log(`  16:9 cx/cy = ${r169.slideWidthEmu} / ${r169.slideHeightEmu}`);
  console.log(`  4:3  cx/cy = ${r43.slideWidthEmu} / ${r43.slideHeightEmu}`);
  console.log(
    `  与原始 sldSz 逐值一致: ${String(r169.slideWidthEmu === 12192000 && r169.slideHeightEmu === 6858000 && r43.slideWidthEmu === 9144000 && r43.slideHeightEmu === 6858000)}`,
  );
  console.log(
    `  归一化分母为正整数（非 0）: ${String([r169.slideWidthEmu, r169.slideHeightEmu, r43.slideWidthEmu, r43.slideHeightEmu].every((v) => Number.isInteger(v) && v > 0))}`,
  );
}
```

### A.2 `qa.ts`（模式：`ac1` / `ac2` / `ac3` / `real` / `relsdiff` / `drift` / `mutants` / `realhidden`）

```ts
/**
 * PARSE-02 round 2 独立验收脚本（验收方自写，位于仓库之外）。
 * 只读仓库源码，不修改任何文件。
 * 期望值一律用「正则 + 原始 XML」独立推导，不复用 order.ts 的解析逻辑。
 *
 * 模式：ac1 / ac2 / ac3 / real / relsdiff / drift / mutants / realhidden
 */
import { readFileSync } from 'node:fs';

import { unzipSync, zipSync } from 'file:///H:/ExamGraph/packages/docparse/node_modules/fflate/esm/browser.js';
import { unzipPptx } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts';
import { readSlideOrder } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts';
import {
  SLIDE_H_EMU,
  SLIDE_W_EMU,
  buildPptx,
  shapes,
} from 'file:///H:/ExamGraph/packages/docparse/src/testing/pptx-builder.ts';
import { ALL_SPECS } from 'file:///H:/ExamGraph/packages/docparse/src/testing/fixtures.ts';

type Pkg = ReturnType<typeof unzipPptx>;

const mode = process.argv[2] ?? 'ac1';

function firstText(pkg: Pkg, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<a:t>([^<]*)<\/a:t>/.exec(xml)?.[1] ?? '';
}

function rootTag(pkg: Pkg, path: string): string {
  const xml = pkg.text(path) ?? '';
  return /<p:sld\b[^>]*>/.exec(xml)?.[0] ?? '(未找到 p:sld 根标签)';
}

/** 独立推导演示顺序：正则读 sldIdLst + rels rId→Target，不经 fast-xml-parser */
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

/** rels 文件里 slide 关系出现的先后顺序（规格 §5.3 第 3 步字面读法） */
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

function hiddenSpec() {
  return {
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
}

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
  console.log(`  与文件名字典序不同  : ${String(JSON.stringify(byFileName) !== JSON.stringify(actual))}`);
}

if (mode === 'ac2') {
  const pkg = unzipPptx(buildPptx(hiddenSpec()));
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
  console.log(`  原始 app.xml          = ${pkg.text('docProps/app.xml') ?? '(缺失)'}`);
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
  console.log(
    `  归一化分母可用（非 0 且为正整数）: ${String(r43.slideHeightEmu === SLIDE_H_EMU && r43.slideWidthEmu === 9144000 && r169.slideWidthEmu === SLIDE_W_EMU)}`,
  );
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
    console.log(`  position 连续且 1-based: ${String(actualPaths.every((_, i) => order.slides[i]?.position === i + 1))}`);
  }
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
  console.log(diffs.slice(0, 5).join('\n'));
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
  console.log('--- 落盘夹具 vs 当前构建器输出（字节一致性，只读比对，不写盘） ---');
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

if (mode === 'mutants') {
  // 变异测试：在验收方脚本内构造「按文件名字典序」「按 rels 文件顺序」两个变异体，
  // 检验仓库自带断言（AC1 的三条 + 新增的 rels 乱序两条）是否真的能挡住它们。
  // 不改动仓库任何文件。
  const pkg = unzipPptx(new Uint8Array(readFileSync('H:/ExamGraph/data/fixtures/pptx/out-of-order.pptx')));
  const expectedTitles = ['第十章 复习重点', '第二章 数据链路层', '第一章 概述'];

  // 变异体 A：按文件名字典序
  const mutantA = [...pkg.paths]
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort()
    .map((p) => firstText(pkg, p));
  // 变异体 B：按 rels 文件里 slide 关系的出现顺序
  const mutantB = relsFileSlideOrder(pkg)
    .map((t) => `ppt/${t.replace(/^\.\//, '')}`)
    .map((p) => firstText(pkg, p));
  // 变异体 C：rels 文件顺序被打乱（模拟真实课件）时按 rels 文件顺序取
  const raw = unzipSync(new Uint8Array(readFileSync('H:/ExamGraph/data/fixtures/pptx/out-of-order.pptx')));
  const relsXml = new TextDecoder().decode(raw['ppt/_rels/presentation.xml.rels'] ?? new Uint8Array());
  const entries = [...relsXml.matchAll(/<Relationship\b[^>]*\/>/g)].map((m) => m[0] ?? '');
  const reversed = [...entries].reverse();
  const tampered = { ...raw };
  tampered['ppt/_rels/presentation.xml.rels'] = new TextEncoder().encode(
    relsXml.replace(/<Relationship\b[^>]*\/>/g, '').replace('</Relationships>', `${reversed.join('')}</Relationships>`),
  );
  const pkgTampered = unzipPptx(zipSync(tampered));
  const mutantC = relsFileSlideOrder(pkgTampered)
    .map((t) => `ppt/${t.replace(/^\.\//, '')}`)
    .map((p) => firstText(pkgTampered, p));
  const realOnTampered = readSlideOrder(pkgTampered).slides.map((s) => firstText(pkgTampered, s.path));

  console.log('--- 变异体输出 vs 期望序列 ---');
  console.log(`  期望（sldIdLst / PowerPoint 显示顺序）: ${JSON.stringify(expectedTitles)}`);
  console.log(`  变异体 A（文件名字典序）              : ${JSON.stringify(mutantA)}  被断言挡住=${String(JSON.stringify(mutantA) !== JSON.stringify(expectedTitles))}`);
  console.log(`  变异体 B（rels 文件顺序，原夹具同序）  : ${JSON.stringify(mutantB)}  被断言挡住=${String(JSON.stringify(mutantB) !== JSON.stringify(expectedTitles))}`);
  console.log(`  变异体 C（rels 文件顺序，rels 被反转） : ${JSON.stringify(mutantC)}  被断言挡住=${String(JSON.stringify(mutantC) !== JSON.stringify(expectedTitles))}`);
  console.log(`  真实实现（rels 被反转后的输出）        : ${JSON.stringify(realOnTampered)}  等于期望=${String(JSON.stringify(realOnTampered) === JSON.stringify(expectedTitles))}`);
  console.log('--- 结论 ---');
  console.log(`  变异体 A 会被 AC1「不是按文件名字典序」+「按 sldIdLst 还原」两条断言挡住: ${String(JSON.stringify(mutantA) !== JSON.stringify(expectedTitles))}`);
  console.log(`  变异体 C 会被 AC1「rels 文件顺序被打乱时仍按 sldIdLst 还原」挡住: ${String(JSON.stringify(mutantC) !== JSON.stringify(expectedTitles))}`);
}

if (mode === 'realhidden') {
  // 真实 PowerPoint 课件：把演示顺序第 4 页注入 show="0"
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

### A.3 `probe.ts`（边界探测 P1–P8，不参与 AC 判定）

```ts
/**
 * PARSE-02 round 2 —— 验收方边界探测（只读仓库源码，不改任何文件）。
 * 探测点均超出 AC 的 happy path，用于暴露潜在缺陷；结果写入报告「附加发现」。
 */
import { zipSync } from 'file:///H:/ExamGraph/packages/docparse/node_modules/fflate/esm/browser.js';
import { unzipPptx } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/unzip.ts';
import { readSlideOrder } from 'file:///H:/ExamGraph/packages/docparse/src/pptx/order.ts';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const SLIDE_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';

function slideXml(title: string, rootAttrs = ''): string {
  return (
    XML_DECL +
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"${rootAttrs}>` +
    `<p:cSld><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr/>` +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp>` +
    `</p:spTree></p:cSld></p:sld>`
  );
}

function build(opts: {
  displayOrder: number[];
  relsTargets: Record<number, string>;
  sldIdLst?: string;
  slideRootAttrs?: Record<number, string>;
  extraRels?: string[];
}): Uint8Array {
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
  const files: Record<string, Uint8Array> = {};
  const idxs = Object.keys(opts.relsTargets).map(Number);
  for (const i of idxs) {
    files[`ppt/slides/slide${i}.xml`] = enc(
      slideXml(`P${i}`, opts.slideRootAttrs?.[i] ?? ''),
    );
  }
  const ridOf = new Map<number, string>();
  opts.displayOrder.forEach((f, i) => ridOf.set(f, `rId${i + 2}`));
  const sldIdLst =
    opts.sldIdLst ??
    opts.displayOrder
      .map((f, i) => `<p:sldId id="${256 + i}" r:id="${ridOf.get(f) ?? ''}"/>`)
      .join('');
  files['ppt/presentation.xml'] = enc(
    XML_DECL +
      `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
      `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      (sldIdLst === '' ? '' : `<p:sldIdLst>${sldIdLst}</p:sldIdLst>`) +
      `<p:sldSz cx="12192000" cy="6858000"/>` +
      `</p:presentation>`,
  );
  const rels = [
    ...opts.displayOrder.map(
      (f) =>
        `<Relationship Id="${ridOf.get(f) ?? ''}" Type="${SLIDE_TYPE}" Target="${opts.relsTargets[f] ?? ''}"/>`,
    ),
    ...(opts.extraRels ?? []),
  ];
  files['ppt/_rels/presentation.xml.rels'] = enc(
    XML_DECL + `<Relationships xmlns="${REL_NS}">${rels.join('')}</Relationships>`,
  );
  files['[Content_Types].xml'] = enc(
    XML_DECL +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `</Types>`,
  );
  return zipSync(files);
}

function titles(pkg: ReturnType<typeof unzipPptx>): string[] {
  return readSlideOrder(pkg).slides.map((s) => /<a:t>([^<]*)<\/a:t>/.exec(pkg.text(s.path) ?? '')?.[1] ?? '');
}

function report(label: string, fn: () => string): void {
  try {
    console.log(`${label}\n  ${fn()}`);
  } catch (err) {
    console.log(`${label}\n  抛错：${(err as Error).name} / ${(err as Error).message}`);
  }
}

console.log('=== 探测 P1：隐藏页写成 show="false"（xsd:boolean 合法值） ===');
report('P1 show="false"', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [1, 2, 3],
      relsTargets: { 1: 'slides/slide1.xml', 2: 'slides/slide2.xml', 3: 'slides/slide3.xml' },
      slideRootAttrs: { 2: ' show="false"' },
    }),
  );
  const o = readSlideOrder(pkg);
  return `可见=${o.slides.length} hidden=${JSON.stringify(o.hiddenSlides.map((s) => s.path))} titles=${JSON.stringify(titles(pkg))}`;
});

console.log('=== 探测 P2：隐藏页写成 show="0"（PowerPoint 实际写法） ===');
report('P2 show="0"', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [1, 2, 3],
      relsTargets: { 1: 'slides/slide1.xml', 2: 'slides/slide2.xml', 3: 'slides/slide3.xml' },
      slideRootAttrs: { 2: ' show="0"' },
    }),
  );
  const o = readSlideOrder(pkg);
  return `可见=${o.slides.length} hidden=${JSON.stringify(o.hiddenSlides.map((s) => s.path))} titles=${JSON.stringify(titles(pkg))}`;
});

console.log('=== 探测 P3：rels Target 为绝对路径 /ppt/slides/slideN.xml ===');
report('P3 绝对路径 Target', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [10, 2, 1],
      relsTargets: {
        1: '/ppt/slides/slide1.xml',
        2: '/ppt/slides/slide2.xml',
        10: '/ppt/slides/slide10.xml',
      },
    }),
  );
  return `titles=${JSON.stringify(titles(pkg))}`;
});

console.log('=== 探测 P4：rels Target 带 .. 相对路径 ===');
report('P4 ../ 相对路径 Target', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [10, 2, 1],
      relsTargets: {
        1: '../slides/slide1.xml',
        2: '../slides/slide2.xml',
        10: '../slides/slide10.xml',
      },
    }),
  );
  return `titles=${JSON.stringify(titles(pkg))}`;
});

console.log('=== 探测 P5：rels 里存在未被 sldIdLst 引用的多余 slide 关系 ===');
report('P5 多余 slide 关系', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [1],
      relsTargets: { 1: 'slides/slide1.xml' },
      extraRels: [
        `<Relationship Id="rId77" Type="${SLIDE_TYPE}" Target="slides/slide2.xml"/>`,
      ],
    }),
  );
  const o = readSlideOrder(pkg);
  return `totalSlides=${o.totalSlides} 可见=${o.slides.length} titles=${JSON.stringify(titles(pkg))}`;
});

console.log('=== 探测 P6：presentation.xml 没有 p:sldIdLst（0 页 / 畸形） ===');
report('P6 无 sldIdLst', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [1],
      relsTargets: { 1: 'slides/slide1.xml' },
      sldIdLst: '',
    }),
  );
  const o = readSlideOrder(pkg);
  return `totalSlides=${o.totalSlides} 可见=${o.slides.length} titles=${JSON.stringify(titles(pkg))}`;
});

console.log('=== 探测 P7：sldSz 缺失 ===');
report('P7 缺 sldSz', () => {
  const bytes = build({
    displayOrder: [1],
    relsTargets: { 1: 'slides/slide1.xml' },
  });
  const pkg = unzipPptx(bytes);
  const pres = pkg.text('ppt/presentation.xml') ?? '';
  const patched = pres.replace(/<p:sldSz[^>]*\/>/, '');
  const files: Record<string, Uint8Array> = {};
  for (const p of pkg.paths) {
    const b = pkg.bytes(p);
    if (b !== undefined) files[p] = b;
  }
  files['ppt/presentation.xml'] = new TextEncoder().encode(patched);
  const pkg2 = unzipPptx(zipSync(files));
  const o = readSlideOrder(pkg2);
  return `未抛错，aspectRatio=${o.aspectRatio}`;
});

console.log('=== 探测 P8：show 属性值大小写/空白变体 show=" 0" ===');
report('P8 show=" 0"', () => {
  const pkg = unzipPptx(
    build({
      displayOrder: [1, 2],
      relsTargets: { 1: 'slides/slide1.xml', 2: 'slides/slide2.xml' },
      slideRootAttrs: { 2: ' show=" 0"' },
    }),
  );
  const o = readSlideOrder(pkg);
  return `可见=${o.slides.length} hidden=${JSON.stringify(o.hiddenSlides.map((s) => s.path))}`;
});
```
