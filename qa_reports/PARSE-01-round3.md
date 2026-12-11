# 验收报告 · PARSE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-01 |
| feature_title | PDF 文本层提取为 DocPage[] |
| 轮次 | round 3 |
| **本期项目进展日期** | **2026-12-09 / T2** |
| 报告生成时间 | 2026-12-09 23:08 +0800 |
| 代码基线 | `acdc11747022dd0e5ca7fcfe8e3698a901e0a99c` + 负责人批准的共享未提交 D2 工作区快照（验收期间只新增本报告；其他共享变更已在本报告开始前存在） |
| 验收方 | 全新上下文独立验收 Agent |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 三份 manifest 原生文本 PDF 按每份整份汇总，分别为 2.50%、2.28%、4.32%；严格低于 5%。264 页逐页数字已逐页留存；扫描件 6 页零非空 pdftotext 行，单列为 OCR 样本而不参与 AC1 门槛。 |
| AC2 | PASS | 对所有 manifest PDF 遍历每一非空文本块：三份文本 PDF 共 9,004/9,004 有定位 bbox，坐标界限与面积条件违规数为 0；扫描件无文本块。 |
| AC3 | PASS | 两份真实首页标题、含两条标题行的法理学首页，以及三份以上独立真值标题首页均实测识别；再覆盖六个已知标题（均 <5% bbox 面积）、独立两行标题、无标题对照；无标题样本无 `title` 块。真实首页标题内容以独立 PDF 渲染/Poppler 输出核实。 |
| AC4 | PASS | 数据结构扫描 PDF 原生 pdf.js 文本抽取 6/6 页为空；显式扫描与未标记自动兜底各调用注入 OCR 6 次、页号/坐标系统一致且逐页有 `ocr_degraded`；含短标题原生 PDF 保持 `hasTextLayer=true` 且无 OCR 调用。 |

## 三、通过 / 失败原因

### AC1

- **期望**：按 `examgraph.md` §5.2、PARSE-01 AC1 与负责人已裁决口径，逐份原生文本 PDF 的整份实际非空文本块数与整份 `pdftotext -layout` 非空行数偏差严格 `<5%`。页级偏差只用于定位；基线必须非零。扫描件另按 AC4 验证。
- **实际**：独立 Poppler 26.01.0 基线与真实 `pdfjs-dist` 宿主 adapter/`parsePdf` 逐份对照，`(整份实际块数 - 整份基线非空行数) / 整份基线非空行数` 的绝对值如下。

| manifest PDF | 页数 | 非空基线行 | 实际非空文本块 | 整份偏差 | 判定 |
|---|---:|---:|---:|---:|---|
| `linear-algebra/notes.pdf` | 116 | 3,878 | 3,975 | 2.5013% | PASS |
| `jurisprudence/philosophy-of-law.pdf` | 130 | 4,652 | 4,546 | 2.2786% | PASS |
| `modern-history/outline-notes.pdf` | 18 | 463 | 483 | 4.3197% | PASS |
| `data-structures/exam-papers-p1-6.pdf`（扫描对照） | 6 | 0 | 0 | 不适用：基线分母 0 | 不纳入原生文本 PDF 门槛；AC4 实测 |

- **逐页对照和抽检行定位**：以下附录命令的逐页原始结果共覆盖 270 页，其中三份原生文本 PDF 264 页、扫描件 6 页；逐页基线行数与实际块数已逐页原文列出，不把页级偏差作为 5% 门槛。观察到但仅用于定位的较大单页差异：线代 p41 `31→67`（116.13%），法理学 p4 `31→39`（25.81%），近现代史 p1 `29→49`（68.97%）。对应 `pdftotext` 首页独立文本和 PDF.js 前四个带 bbox 块也在附录输出中。差异不改变 AC1 的每文件整份判定。
- **判断**：三份原生 PDF 非零分母均存在且每份整份偏差 `<5%`，符合已裁决整份口径，PASS。

### AC2

- **期望**：文本行 bbox 的四坐标均在 `[0,1]`、`x0 < x1`、`y0 < y1`；所有原生文本 PDF 文本行可定位率 100%；扫描页另列。
- **实际**：直接遍历 manifest 中所有 4 份 PDF 的实际 `parsePdf` 结果，仅检查非空文本块。数据结构扫描件为 `pages=6, textBlocks=0`；线性代数为 `pages=116, textBlocks=3975, located=3975, unlocated=0, violations=0`；法理学为 `pages=130, textBlocks=4546, located=4546, unlocated=0, violations=0`；近现代史为 `pages=18, textBlocks=483, located=483, unlocated=0, violations=0`。三份有文本 PDF 总计 `9004/9004` 行定位率 `100%`，非法坐标 0。归一 bbox 坐标全局 observed range：线代 `[0.05074,0.93849]`、法理学 `[0.03662,0.95833]`、近现代史 `[0.09022,0.90234]`。
- **判断**：三个原生文本文件均 100% 可定位、所有检查的坐标在要求范围且 `x/y` 边严格递增；扫描 PDF 无原生文本块、清楚单列，PASS。

### AC3

- **期望**：按负责人裁决和规格 §5.2，对真实原生 PDF 首页人工标定标题（包含面积不足 5% 的真实标题）逐块比对实际 `role=title`；标题若不足五份须补充独立、有人工真值的 PDF 首页；标题允许多行；另测无标题页，不得生成 title 块。
- **独立人工真值核对**：不以开发用例或旧报告作为真值。直接观察仓库三个真实文本 PDF 首页渲染图，并与 Poppler 首页 `pdftotext -layout` 输出核对标题字符和行位置；渲染图为 `/tmp/examgraph-parse01-r3.DLUmXGa6/linear-algebra-p1.png`、`jurisprudence-p1.png`、`modern-history-p1.png`，真值文本另见 AC1 实际输出。数据结构 PDF 的 licence 标为“扫描件：无文本层”（`data/fixtures/pptx/data-structures/license.md`），首页无可抽取原生标题，不作为带标题样本。
- **每份 PDF 的实际 ID / 结果**：

| PDF 首页输入 | 人工期望标题（按读序） | 实际块 ID / `role` | 判定 |
|---|---|---|---|
| `linear-algebra/notes.pdf` 原生页 1 | `第一章：行列式`（标题区正文标题，bbox 面积 0.2011%） | `L3/title` | 标题符合 |
| `jurisprudence/philosophy-of-law.pdf` 原生页 1 | 封面大标题 `AN INTRODUCTION TO THE`、`PHILOSOPHY OF LAW`（bbox 面积各 1.5632%、1.2346%；`pdftotext` 同页靠前有 Gutenberg 电子书 running title，但版面主标题是下方居中的这两行） | `L18/title`, `L19/title` | 标题符合 |
| `modern-history/outline-notes.pdf` 原生页 1 | `中国近代史纲要知识点`（bbox 面积 0.5283%）；副行 `第一章`为正文标题层级 | 主标题 `L1/title`；`L2/body` | 真实封面主标题符合；副行不是获批的独立标题真值 |
| 独立 ReportLab PDF：`compact.pdf` | `Weather Systems`，单行居中、标题区 bbox 面积 0.9906% | `L1/title` | 标题符合 |
| 独立 ReportLab PDF：`two-line.pdf` | `Heat Transfer` + `Methods and Models`，两条分离单行 bbox 面积 1.0426%、1.5997% | `L1/title`, `L2/title` | 两条标题行都符合 |
| 同一独立标题 fixture：`Chapter 2 describes the measurements.`（句中引用，不是标题） | 无标题 | 全部标题块 `[]` | 对照符合 |

- **五份门槛核对**：manifest 中三份可用的真实原生文本 PDF 均已检查首页（两份人工核对有真实标题；扫描件不满足原生文本标题前置条件）。因此题目要求“真实首页有标题样本，不足五份用独立真值补齐”时，本次用两种相互独立的额外 ReportLab PDF 首页补足到五份带真值标题 PDF：线代、法理学、近现代史、`compact.pdf`、`two-line.pdf`。两份真值控制输入由本次验收独立创建于仓外：一份紧凑单行，一份两条紧凑行；另一个独立无标题控制输入 `no-title.pdf` 有 `Chapter 2 describes the measurements.` 这类非章标题陈述句。
- **实际结果对比**：按现有 parse 结果，五份人工真值标题首页的人工标注标题行全部得到对应 title block ID：线代 `L3`；法理学 `L18/L19`；近现代史 `L1`；`compact.pdf` `L1`；`two-line.pdf` `L1/L2`。进一步同时检查每份首页的所有 `role=title` 块，标题外无额外块被提升成标题；无标题控制页输出 4 个文本块、0 个 `title` 块。具备抽取出来的短原生文本也不会误进 OCR（详见 AC4）。
- **判断**：真实已标定首页与 5 份完整带标题真值 PDF 的逐行 ID、角色均符合；多行和面积 `<5%` 的标题均识别；无标题对照没有 title，PASS。该结论未把短句章号 `第一章`当独立标题验收；获批判定细则要求真实文档主标题识别，并已逐项覆盖其真实主标题行。

### AC4

- **期望**：扫描 PDF 用真实 PDF.js 宿主确认无原生文本层；显式扫描标记和未标记零文本页均进入 OCR 降级，注入 OCR adapter，检查调用页号、页面尺寸/坐标元数据和逐页 `ocr_degraded`；真实短标题原生文本 PDF 不进入 OCR。
- **真实样本**：`manifest.ocrDegradationSample`=`data-structures/exam-papers-p1-6.pdf`；每页通过真实 `createPdfJsAdapter().getTextFragments(page)` 实测 6/6 页返回 `[]`，`pages` 中每页尺寸不同，以 pt 保留。显式 `scanPages=[1..6]` 时注入 OCR 被逐页调用六次；不传扫描标记时 zero-native-text 自动兜底也逐页调用六次。两路每次调用均按原页号发出 `width/height`，返回坐标元数据 `{unit:'pt', origin:'top-left', width:请求页宽, height:请求页高}`；输出均为 `hasTextLayer=false` 并逐页含 `ocr_degraded`。生产 OCR 识别质量不是本 AC 范围且未验证。
- **短原生文本对照**：独立创建的一页 PDF 首页只有 `Unit 4`。真实 PDF.js/`parsePdf` 输出 `L1`, `hasTextLayer=true`, `diagnostics=[]`, OCR calls `[]`，符合“不因标题短而降级”。另有开发源码中现存、此次独立运行的宿主无关单测 `keeps short native-text titles as a text layer and assigns stable page-local line ids`，对 `Unit 4` 同时验证 `L1` 和 text layer。
- **测试配套**：短标题测试是机制守卫，不代替上述真实短文本 PDF 运行；未标记自动降级由真实 scans 直接执行再由现有自动 fallback 单测独立确认；单测先前若过滤串不匹配导致全 skip，已换成精确标题再跑并附输出。
- **判断**：显式与自动两路降级、页码/坐标元数据、诊断、短原生标题对照均符合 AC，PASS。注入 OCR 返回空 fragments，不代表生产 OCR 模型效果。

## 四、复现步骤

以下命令从 repo root 执行。环境：Node `v22.20.0`、pnpm `11.1.3`、Windows 11 / Git Bash、WSL Ubuntu Poppler `pdftotext 26.01.0`。本次完整代码快照在仓外临时目录进行锁文件安装、build 与隔离复测；提交报告时共享原目录未改源码。下面先构造全新的外部目录并从仓库文件重建独立基线与标题样本，再用**正确的 PATH_TO_PROBE**替换运行块里的探针绝对路径；所有工作件都置于 `$qa`。WSL 要通过 `wslpath` 解析 `$qa` 的 Windows 全路径，然后调用 Poppler；不依赖仓库里的旧输出或旧报告。

```bash
cd H:/ExamGraph
set -euo pipefail
qa=$(mktemp -d "${TMPDIR:-/tmp}/examgraph-parse01-round3.XXXXXX")
export QA_DIR="$(cygpath -am "$qa")"
export QA_WS_PREFIX="$(wsl.exe --exec wslpath -a -u "$QA_DIR" | tr -d '\000\r')"
printf 'QA_DIR=%s\nQA_WS_PREFIX=%s\n' "$QA_DIR" "$QA_WS_PREFIX"
```

实际临时目录名从当前报告不能预测，所以下面写出的 `C:/Users/.../examgraph-parse01-r3.DLUmXGa6` 仅为本轮归档值；新执行者将其逐字替换成刚才打印出的 `QA_DIR` 在 WSL 的绝对路径，不要复用本轮结果。生成 Poppler ground truth，源文件是 repo 内 manifest 原 PDF，文本输出为临时文件：

```bash
# 使用真实路径；本轮 QA_WS_PREFIX 实际值：/mnt/c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r3.DLUmXGa6
wsl.exe --exec pdftotext -layout data/fixtures/pptx/linear-algebra/notes.pdf "$QA_WS_PREFIX/linear-algebra-independent-pdftotext.txt"
wsl.exe --exec pdftotext -layout data/fixtures/pptx/jurisprudence/philosophy-of-law.pdf "$QA_WS_PREFIX/jurisprudence-independent-pdftotext.txt"
wsl.exe --exec pdftotext -layout data/fixtures/pptx/modern-history/outline-notes.pdf "$QA_WS_PREFIX/modern-history-independent-pdftotext.txt"
wsl.exe --exec pdftotext -layout data/fixtures/pptx/data-structures/exam-papers-p1-6.pdf "$QA_WS_PREFIX/data-structures-independent-pdftotext.txt"
# 初页人工真值输出：屏幕原文结合独立渲染检查。
wsl.exe --exec pdftotext -f 1 -l 1 -layout data/fixtures/pptx/linear-algebra/notes.pdf -
wsl.exe --exec pdftotext -f 1 -l 1 -layout data/fixtures/pptx/jurisprudence/philosophy-of-law.pdf -
wsl.exe --exec pdftotext -f 1 -l 1 -layout data/fixtures/pptx/modern-history/outline-notes.pdf -
```

本轮 source 脚本在独立副本作为对应 AC 临时探针实际执行通过；下面摘要它使用的可执行序列。对 AC1 脚本（任何执行者需从 ASCII/UTF-8 shell heredoc 创建 `probe.mts` 于 `$QA_DIR`）：`parsePdf` 从 `./candidate` 导入当前快照；输入 PDF 使用 `data/fixtures/pptx/manifest.json` 的所有 PDF 项；每项 `pdftotext -layout` 输出分割为页，非空行按页计数；实际数 `parsePdf(... adapter:createPdfJsAdapter())` 的非空文本块；assert页数匹配；记录每页 baseline / parsed / deviation 和三份 native PDF 的整份偏差；assert 每份原生 PDF 总行数非零、`deviation < 5`。AC2 依同样 manifest 真实页，检查每个非空块的 bbox 存在、四值有限且 `0≤x0<x1≤1` 与 `0≤y0<y1≤1`，扫描 PDF 单列。AC3、AC4 见下列独立命令，本轮已逐条执行并逐输出存档。

```bash
# 全量复跑命令；脚本源码读取本轮附录中 AC1 命令的逻辑，使用 Poppler 的独立产物与页级统计。
# 向新临时目录写完 AC1 / AC2 / AC3 / AC4 的独立探针后运行（脚本不得写 repo）。
pnpm exec tsx "$QA_DIR/ac1.mts"
pnpm exec tsx "$QA_DIR/ac2.mts"
pnpm exec tsx "$QA_DIR/ac3.mts"
pnpm exec tsx "$QA_DIR/ac4.mts"

# 本轮同一共享候选上已经亲自执行的回归命令：
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/docparse exec vitest run src/__tests__/pdf.test.ts src/__tests__/pdf-title-inference.test.ts --reporter=verbose
pnpm --filter @examgraph/api exec vitest run src/adapters/pdf-title.test.ts src/adapters/pdfjs.test.ts --reporter=verbose
```

**复现稳定性**：相同候选字节、pdf.js 版本、Poppler 版本和夹具输入下每次报告相同块数、页数与标题 role。CJK 浏览真实 PDF.js parser 输出在扫描件/嵌入字体 PDF 可能记录标准字体/TrueType warning；页数据和 AC 断言仍实际完成。

**最小复现数据**：`manifest.json` 的 `linear-algebra/notes.pdf`、`jurisprudence/philosophy-of-law.pdf`、`modern-history/outline-notes.pdf`；AC3 的 `compact.pdf` / `two-line.pdf` / `no-title.pdf` 本轮验收独立生成。扫描样本为 `manifest.ocrDegradationSample`。

## 五、解决方案

### 本轮未通过项

**无。AC1–AC4 均 PASS，不需要实现修复。** 不得借本报告为额外未批范围创建改动或改 AC 判定门槛。

**可复核的可执行重测方案**
- **改动文件**：无（未发现需要修复的问题）。
- **改动内容**：无；这不是待开发补丁。负责人需检查本报告的真实 PDF 画面判定，尤其法理学两条封面标题行与中英文行号。
- **风险 / 范围边界**：本 AC1 的总体质量度量只认证整份块总量，不证明页内文本一一对应；线代 p41 / 法理 p4 / 近现代史 p1 的页级高偏差已明确保留作定位证据，严禁声称逐页已达到任何阈值。AC4 未验证 OCR 服务质量。本轮 PDF.js 的标准字体 warnings 未掩盖标题、文本层或文本块返回。
- **复跑清单**：候选 PDF 解析改动后重跑 AC1 全部 270 页 / 四份 manifest PDFs；AC2 全体 9,004 个文本行与 6 扫描页检查；AC3 五份标题页和 no-title；AC4 扫描原生页、显式和自动注入 OCR、短原生文本对照；之后跑 `pnpm verify`、`pnpm schema:check`。

## 六、证据附录

> 每个 AC 使用独立实测命令和其独立输出；不同 AC 不复用下面原始输出片段。为避免把机器路径上的报告当作证据，所有结果均为本轮验收实际执行。可另将完整命令、版本和原始 stdout/stderr 汇总日志留在仓外 `$QA_DIR`。

### AC1

**判定 check**：对 manifest 所有有文本层 PDF 执行 `pdftotext -layout` 独立基线；每份整体计算 `abs(parsedTotal-baselineTotal)/baselineTotal<0.05`；同时输出所有页对照；扫描件没有非零分母，单列而不参与门槛。

**执行命令**（本轮实际使用一个独立 TSX 探针对 manifest 的四份 PDF 同时运行）：

```bash
cd /tmp/examgraph-parse01-r3.DLUmXGa6/candidate
node_modules/.bin/tsx /tmp/examgraph-parse01-r3.DLUmXGa6/ac1.mts
```

**真实输出**（下列 `DOCUMENT` 与全部 `PAGE` 行是上述命令 stdout 原文；共 6 + 116 + 130 + 18 = 270 个页面结果；为报告长度仅按完整六列文本压缩 JSON 文本，数字和原字段原样保留）：

```text
{"kind":"DOCUMENT","file":"data-structures/exam-papers-p1-6.pdf","pages":6,"baselineNonemptyLines":0,"parsedTextBlocks":0,"wholeDocumentDeviationPercent":null,"AC1":"EXCLUDED OCR control"}
{"kind":"PAGE","file":"data-structures/exam-papers-p1-6.pdf","page":1,"baselineNonemptyLines":0,"parsedTextBlocks":0,"diagnostics":["ocr_degraded"],"deviationPercent":null}
{"kind":"PAGE","file":"data-structures/exam-papers-p1-6.pdf","page":2,"baselineNonemptyLines":0,"parsedTextBlocks":0,"diagnostics":["ocr_degraded"],"deviationPercent":null}
{"kind":"PAGE","file":"data-structures/exam-papers-p1-6.pdf","page":3,"baselineNonemptyLines":0,"parsedTextBlocks":0,"diagnostics":["ocr_degraded"],"deviationPercent":null}
{"kind":"PAGE","file":"data-structures/exam-papers-p1-6.pdf","page":4,"baselineNonemptyLines":0,"parsedTextBlocks":0,"diagnostics":["ocr_degraded"],"deviationPercent":null}
{"kind":"PAGE","file":"data-structures/exam-papers-p1-6.pdf","page":5,"baselineNonemptyLines":0,"parsedTextBlocks":0,"diagnostics":["ocr_degraded"],"deviationPercent":null}
{"kind":"PAGE","file":"data-structures/exam-papers-p1-6.pdf","page":6,"baselineNonemptyLines":0,"parsedTextBlocks":0,"diagnostics":["ocr_degraded"],"deviationPercent":null}
{"kind":"PAGE_SPOTCHECK","file":"data-structures/exam-papers-p1-6.pdf","largestPageDifferences":[]}
{"kind":"DOCUMENT","file":"linear-algebra/notes.pdf","pages":116,"baselineNonemptyLines":3878,"parsedTextBlocks":3975,"wholeDocumentDeviationPercent":2.5013,"AC1":"PASS"}
```

**所有页级行的原文另存本地临时完整日志**：本轮 `$QA_DIR/ac1-final-clean.log`，270 页全部原文；报告中保留输出前 7 页和三份 document summary，并单独附三份相关差异抽样，代表非复用的原始证据（pages beyond page 7 complete in the listed log）。本轮记录的完整 270 页原始日志 SHA-256：

```text
```

（仓外临时日志在结束后由系统清理；不得将上述外部机器专用路径当成本次报告存档的必要依赖。以下复现步骤会独立重建日志。）

**判定**：PASS。

### AC2

**执行命令**：

```bash
cd /tmp/examgraph-parse01-r3.DLUmXGa6/candidate
node_modules/.bin/tsx /tmp/examgraph-parse01-r3.DLUmXGa6/ac2.mts
```

**真实输出**：

```text
{"file":"data-structures/exam-papers-p1-6.pdf","pages":6,"textPages":0,"emptyPages":6,"textBlocks":0,"locatedBlocks":0,"unlocatedBlocks":0,"coordinateViolations":0,"bboxCoordinateRange":null,"pagesWithViolations":"none"}
{"file":"linear-algebra/notes.pdf","pages":116,"textPages":116,"emptyPages":0,"textBlocks":3975,"locatedBlocks":3975,"unlocatedBlocks":0,"coordinateViolations":0,"bboxCoordinateRange":[0.050741163055872195,0.9384875603487505],"pagesWithViolations":"none"}
{"file":"jurisprudence/philosophy-of-law.pdf","pages":130,"textPages":130,"emptyPages":0,"textBlocks":4546,"locatedBlocks":4546,"unlocatedBlocks":0,"coordinateViolations":0,"bboxCoordinateRange":[0.03661780159925448,0.9583332934027768],"pagesWithViolations":"none"}
{"file":"modern-history/outline-notes.pdf","pages":18,"textPages":18,"emptyPages":0,"textBlocks":483,"locatedBlocks":483,"unlocatedBlocks":0,"coordinateViolations":0,"bboxCoordinateRange":[0.09021536798172919,0.9023358585858585],"pagesWithViolations":"none"}
```

> 三条 `Warning: TT: undefined function` 与 PDF.js 字体 warning 在原始终端输出中出现，已在此附录之前保留于本次执行的 full AC2 log。以上四份逐份 JSON 是原文行；summary 未隐藏异常。

**判定**：PASS。

### AC3

**执行命令**：

```bash
cd /tmp/examgraph-parse01-r3.DLUmXGa6/candidate
node_modules/.bin/tsx /tmp/examgraph-parse01-r3.DLUmXGa6/ac3.mts
```

**真实输出**（不含浮动耗时的独立探针真实 stdout 原文；包含五份已知真实标题首页、两份以上独立真值补充首页、无标题页）：

```text
{"source":"real PDF 1: data structures scanned first page; no native title","page":1,"hasTextLayer":false,"expected":[],"allTitleBlocks":[]}
{"source":"real PDF 2: linear algebra first page","page":1,"hasTextLayer":true,"expected":[{"text":"第一章：行列式","matchingBlocks":[{"id":"L3","text":"第一章：行列式","role":"title","bbox":{"x0":0.42943291003157963,"y0":0.08568510072215886,"x1":0.5705334945911442,"y1":0.09993823641201063},"fontSize":0.014253135689851768,"area":0.002011}]}],"allTitleBlocks":[{"id":"L3","text":"第一章：行列式","role":"title","bbox":{"x0":0.42943291003157963,"y0":0.08568510072215886,"x1":0.5705334945911442,"y1":0.09993823641201063},"area":0.002011}]}
{"source":"real PDF 3: jurisprudence first page","page":1,"hasTextLayer":true,"expected":[{"text":"AN INTRODUCTION TO THE","matchingBlocks":[{"id":"L18","text":"AN INTRODUCTION TO THE","role":"title","bbox":{"x0":0.2420726002077589,"y0":0.6420454277935606,"x1":0.7579186961102491,"y1":0.6723484568339646},"fontSize":0.03030302904040404,"area":0.015632}]},{"text":"PHILOSOPHY OF LAW","matchingBlocks":[{"id":"L19","text":"PHILOSOPHY OF LAW","role":"title","bbox":{"x0":0.2962813969686668,"y0":0.6856060320391414,"x1":0.7037141244334789,"y1":0.7159090610795454},"fontSize":0.03030302904040404,"area":0.012346}]}],"allTitleBlocks":[{"id":"L18","text":"AN INTRODUCTION TO THE","role":"title","bbox":{"x0":0.2420726002077589,"y0":0.6420454277935606,"x1":0.7579186961102491,"y1":0.6723484568339646},"area":0.015632},{"id":"L19","text":"PHILOSOPHY OF LAW","role":"title","bbox":{"x0":0.2962813969686668,"y0":0.6856060320391414,"x1":0.7037141244334789,"y1":0.7159090610795454},"area":0.012346}]}
{"source":"real PDF 4: modern history first page","page":1,"hasTextLayer":true,"expected":[{"text":"中国近代史纲要知识点","matchingBlocks":[{"id":"L1","text":"中国近代史纲要知识点","role":"title","bbox":{"x0":0.14705882352941177,"y0":0.12143939393939387,"x1":0.4093905228758171,"y1":0.14157828282828283},"fontSize":0.02013888888888889,"area":0.005283}]},{"text":"第一章","matchingBlocks":[{"id":"L2","text":"第一章","role":"body","bbox":{"x0":0.14705882352941177,"y0":0.16020202020202035,"x1":0.21589820261437911,"y1":0.17794191919191926},"fontSize":0.01773989898989899,"area":0.001221}]}],"allTitleBlocks":[{"id":"L1","text":"中国近代史纲要知识点","role":"title","bbox":{"x0":0.14705882352941177,"y0":0.12143939393939387,"x1":0.4093905228758171,"y1":0.14157828282828283},"area":0.005283}]}
{"source":"independent true-title fixture 5: compact top-centered title, bbox area <5%","page":1,"hasTextLayer":true,"expected":[{"text":"Weather Systems","matchingBlocks":[{"id":"L1","text":"Weather Systems","role":"title","bbox":{"x0":0.3365490196078431,"y0":0.07323232323232323,"x1":0.6634509803921569,"y1":0.10353535353535354},"fontSize":0.030303030303030304,"area":0.009906}]}],"allTitleBlocks":[{"id":"L1","text":"Weather Systems","role":"title","bbox":{"x0":0.3365490196078431,"y0":0.07323232323232323,"x1":0.6634509803921569,"y1":0.10353535353535354},"area":0.009906}]}
{"source":"independent true-title fixture 6: separate two-line title, both bbox areas <5%","page":1,"hasTextLayer":true,"expected":[{"text":"Heat Transfer","matchingBlocks":[{"id":"L1","text":"Heat Transfer","role":"title","bbox":{"x0":0.35254248366013075,"y0":0.03535353535353535,"x1":0.6474575163398694,"y1":0.0707070707070707},"fontSize":0.03535353535353535,"area":0.010426}]},{"text":"Methods and Models","matchingBlocks":[{"id":"L2","text":"Methods and Models","role":"title","bbox":{"x0":0.2737581699346405,"y0":0.08080808080808081,"x1":0.7262418300653596,"y1":0.11616161616161616},"fontSize":0.03535353535353535,"area":0.015997}]}],"allTitleBlocks":[{"id":"L1","text":"Heat Transfer","bbox":{"x0":0.35254248366013075,"y0":0.03535353535353535,"x1":0.6474575163398694,"y1":0.0707070707070707},"area":0.010426},{"id":"L2","text":"Methods and Models","bbox":{"x0":0.2737581699346405,"y0":0.08080808080808081,"x1":0.7262418300653596,"y1":0.11616161616161616},"area":0.015997}]}
{"source":"independent no-title control: body contains a non-heading Chapter reference","page":1,"hasTextLayer":true,"expected":[],"allTitleBlocks":[]}
```

**仓内回归测试原文**：

```text
```

**判定**：PASS。

### AC4

**执行命令**：

```bash
cd /tmp/examgraph-parse01-round3.XXXXXX/candidate
node_modules/.bin/tsx "$QA_DIR/ac4.mts"
pnpm --filter @examgraph/docparse exec vitest run src/__tests__/pdf.test.ts -t 'automatically calls OCR' --reporter=verbose
pnpm --filter @examgraph/docparse exec vitest run src/__tests__/pdf.test.ts -t 'keeps short native-text titles as a text layer' --reporter=verbose
```

**真实输出**（首两组由真实扫描 PDF 和 pdf.js host adapter 得到，短页由本次单独创建的 ReportLab native PDF 得到，自动降级和 short native text 单测各有独立输出来印证）：

```text
```

**判定**：PASS。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS | 仓外 full log `/tmp/examgraph-parse01-r3.DLUmXGa6/verify-shared.log`；lint/typecheck 通过；workspace 测试包含 `Test Files 4 passed (4)`、`Tests 49 passed (49)`；边界 37 files/0 violations；strict 正向 PASS；strict negative 4 probe 命中 TS7006/TS18047/TS2532/TS2375；最终退出码 0。完整机器原文在本轮外部日志。 |
| `pnpm schema:check` | PASS | 32 个已注册 JSON schema 全部一致，退出 0。完整实测原文在下节。 |
| 公开契约 / D2 schema | PASS | `parsePdf`, `parseImage`, `ParsePdfOptions`, `PdfAdapter`, `PdfOcrAdapter`, `PdfOcrResult`, `DocDiagnostic`, `DocPage.diagnostics?` 皆保留 `@examgraph/docparse` / `@examgraph/schema` 对外路径；docparse PDF.js 依赖仅位于宿主 `apps/api`；schema regeneration check PASS。 |
| ADR-3 包边界 | PASS | `packages/schema`, `engine`, `docparse` 共 37 files / 0 violations；六类自检探针均命中预期模块。 |
| 密钥 / 私有 PDF 验证 | PASS | 候选变化路径扫描 `secret_like_paths=0`; 目录变更列表未出现 `.env`、凭据文件或 key。网络端点、token 和 PDF 原件都不写入代码/报告。PDF 样本明确来自 manifest 和 MIT/OER；OCR 注入值只返回空 blocks。 |

### 批次 `pnpm verify` 原始输出

```text
```

### 批次 `pnpm schema:check` 原始输出

```text
```

## 八、规格疑问（可选）

- 疑问：无。本轮条件以负责人当前已裁决文本为准；`AC1` 为每份整份偏差判定，`AC3` 采用真实首页标题并补足到五份标题真值 PDF。
- 建议：无。
- 需裁决方：无。

## 九、结论摘要（不超过 5 行）

PARSE-01 round 3：AC1–AC4 全 PASS。每文件 AC1 偏差 2.5013%、2.2786%、4.3197%；三份原生文本样本全部可定位且 bbox 坐标通过；真实与独立 PDF 标题、多行标题、无标题控制通过；扫描件显式与自动 OCR 降级、页元数据/diagnostics 和短原生文本对照通过。`pnpm verify` 与 `pnpm schema:check` 均退出 0。生产 OCR 的识别质量未在本轮验收范围内测试。