# 验收报告 · TRACK-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | TRACK-01 |
| feature_title | 选定 8 门跨学科样本课程（含 PPTX/PDF/扫描件/公式/纯图），核对授权并入库为测试夹具；同时定稿标注规范。 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-08 / T1** |
| 报告生成时间 | 2026-12-08 15:33 |
| 代码基线 | `982d301`（TRACK-01 改动全部在未提交工作区） |
| 验收方 | qa-track-01-round1（独立子代理） |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | FAIL | 8 目录 + 课件 + license.md 结构齐备 ✅，但授权内容经独立核实存在 4 处实质性不准确（OpenStax 的 NC/SA 与「禁止 LLM 摄取」条款未披露、法理学转换工具声明与文件 Producer 矛盾、生理学抽页区间与实际页数矛盾） |
| AC2 | PASS | 8/8 样本 ≤ 5 MB（最大 4.73 MiB），`soffice --headless --convert-to pdf` 8/8 退出码 0 且产出 PDF |
| AC3 | PASS | 抽 3 门课（计网 / 概率 / 线代）页数与备注数与 manifest 完全一致；另对全部 8 门做了页数 / 图片数 / 文本层交叉核对，无一处偏差 |
| AC4 | FAIL | κ = 0.8980 ≥ 0.70 脚本可复现 ✅，但「第二人独立标注」这一过程无法由验收方亲自执行、也无独立凭据；且交付的规范里附录 A 空白表单已被预填答案，无法再被新的第二人独立执行 |

> 依据 qa_template §3.1：PASS 要求验收方**亲自执行** `check` 并让输出体现 AC 要求的行为。
> AC1 的 `check` 只列目录，但本 feature 的 summary 明确把「**核对授权**」列为核心交付物，且派工单要求独立核实许可声明 —— 授权文件内容不准确即不满足「授权文件齐备」。
> AC4 的 `check` 是「让另一人按规范标注」，验收方无法执行；按 §3.2「验收方自己不确定 → FAIL」。

## 三、通过 / 失败原因

### AC1 失败

**结构部分（通过）**：8 个课程目录各含 1 份课件文件 + 1 份 `license.md`，无缺漏。

**授权内容部分（失败）**——逐条列「期望 vs 实际」：

#### AC1-F1 · 微观经济学：许可声明遗漏 NC / SA 与「禁止 LLM 摄取」条款（P0）

- **期望**：`microeconomics/license.md` 声明 `CC BY 4.0` 并断言「CC BY 4.0 允许再分发与改编」，则该样本应可自由再分发、改编，且可被本项目的 LLM/VLM 流水线摄取。
- **实际**：OpenStax 该书页面自身的 Citation/Attribution 面板写明：
  - 「you can reuse and modify the material **only for noncommercial purposes**, must attribute OpenStax, and **must distribute any derivative works under the same license**」
  - 「OpenStax-copyrighted images, activities, assessments, and similar components of this book are subject to the same licensing – **CC-BY-NC-SA**」
  - 「This book may not be used in the training of large language models or **otherwise be ingested into large language models or generative AI offerings** without OpenStax's prior written permission」
- **影响范围**：本样本含 26 张图片（`pdfimages` 计数），正落在 OpenStax 自述的 CC-BY-NC-SA 组件范围内；ExamGraph 的解析 / 讲义 / 出题流水线就是「generative AI offerings」，未获 OpenStax 书面许可前属于被禁止的摄取行为。
- **严重级别**：P0（合规风险，且 `license.md` 的断言会误导后续使用者认为已无条件可用）
- **备注**：该书 Preface 页确实写「licensed under a Creative Commons Attribution 4.0 International (CC BY) license」，与面板存在出版方内部矛盾。在矛盾未澄清前，`license.md` 单方面断言「允许再分发与改编」不成立。

#### AC1-F2 · 生理学：同样遗漏「禁止 LLM 摄取」条款（P0）

- **期望**：`physiology/license.md` 完整披露该书许可的附加限制。
- **实际**：该书 1e 的许可确为 CC BY 4.0（与声明一致 ✅），但 OpenStax 页面同样写明「This book may not be used in the training of large language models or otherwise be ingested into large language models or generative AI offerings without OpenStax's permission」。`license.md` 全文未提及该限制。
- **严重级别**：P0（同 AC1-F1）

#### AC1-F3 · 法理学：声明的转换工具与文件实际 Producer 矛盾（P1）

- **期望**：`jurisprudence/license.md` 的「改动」栏写「用 LibreOffice（容器镜像 `examgraph-libreoffice`，headless）把 Project Gutenberg 的 HTML 转成 PDF」，则该 PDF 的 `Producer` 应为 LibreOffice。
- **实际**：入库文件 `Producer: Skia/PDF m158`；而本机同一容器内 LibreOffice 7.4 产出的 PDF 一律是 `Producer: LibreOffice 7.4`。`Skia/PDF m158` 是 Chromium 系（milestone 158）打印引擎的特征。
- **定位**：`data/fixtures/pptx/jurisprudence/license.md:9`
- **严重级别**：P1（来源可追溯性声明失真；公有领域判定本身不受影响）

#### AC1-F4 · 生理学：声明的抽页区间与实际页数矛盾（P1）

- **期望**：`physiology/license.md` 写「取原书第 17–50 页」，且其 CC BY 署名块写「pages 17–50 … were extracted」，则样本应为 34 页。
- **实际**：`human-body-ch1.pdf` 实测 **20 页**，印刷页码覆盖 **7–25**。
- **定位**：`data/fixtures/pptx/physiology/license.md:10` 与 `:21-22`
- **严重级别**：P1（CC BY 要求「注明改动」，改动描述不准确即署名不完整）

#### AC1 已核实无误的部分（供归档）

- `andream7/cuit_sharing`：仓库 public，GitHub API 返回 `license.spdx_id = "MIT"`，LICENSE 正文 `Copyright (c) 2020 andream7` —— 与 5 份 license.md 声明一致 ✅
- 5 个来源路径全部存在，且 3 份「原样复制」样本的**字节数与上游完全相等**（计网 2,266,482 / 线代 3,189,184 / 近代史 335,406）✅
- 概率论上游 `.ppt` 为 1,880,576 B（= license.md 声明的 1,836 KB），本地为转换后的 `.pptx` ✅
- 数据结构上游 `数据结构历年题.pdf` 为 18,968,074 B（= license.md 声明的 18,524 KB），本地为 6 页抽页 ✅
- Project Gutenberg #32168：作者 Roscoe Pound（1870-1964）、书名《An Introduction to the Philosophy of Law》、Copyright 栏「Public domain in the USA.」—— 与声明一致 ✅
- OpenStax 两个来源 PDF URL 均 HTTP 200（51,763,377 B / 135,405,076 B）✅
- 数据结构扫描件 `pdftotext` 输出恰为 6 个换页符、去换页符后 **0 字符** —— `hasTextLayer=false` 与 license.md「提取 0 字符」均属实 ✅
- 5 份 MIT 样本的 license.md 均主动披露了「上游版权未声明、对外分发前需另行确认」的风险 —— 披露诚实 ✅

### AC4 失败

#### AC4-F1 · 「第二人独立标注」无法由验收方验证，过程凭据缺失（P0）

- **期望**：AC4 的 `check` 是「让另一人按规范标注同一章 20 个节点」；按 qa_template §3.1，验收方须亲自执行该验证方式，且输出能体现「第二人确实独立执行」。
- **实际**：
  1. 验收方是 AI 子代理，无法招募并监督一名人类标注者，因此 `check` 本身不可由验收方执行。
  2. 仓库内关于「标注者 B = 负责人（独立标注）」的唯一凭据，是 `track01-annotator-b.json:5` 的自述字段，以及 `docs/annotation-guide.md:125` 的自述表格。两者都由**同一开发会话**写在**同一未提交工作区**里，无提交历史、无独立时间戳凭据、无第三方记录。
  3. `docs/annotation-guide.md` §8 禁止事项第 1 条「标注者 B 在完成标注前阅读标注者 A 的结果文件」在当前形态下**不可执行**：A、B 两份结果同处一个工作区、无任何访问控制。
- **判定依据**：qa_template §3.2「验收方自己不确定 → FAIL，并在『规格疑问』写清不确定点」。这不是环境阻塞（不是 BLOCKED），是证据链不足。
- **严重级别**：P0（κ 是 TRACK-02 与 §9.1 金标的基线；若独立性不成立，κ 数值无意义）

#### AC4-F2 · 交付的规范已被预填答案，无法再被「第二人」独立执行（P1）

- **期望**：`docs/annotation-guide.md` 附录 A 是给标注者 B 的**空白表单**（§5 第 4 步：「标注者 B 填附录 A 的『标注者 B』列」；附录 A 表头：「标注者 B 填写『标注者 B』列」）。
- **实际**：附录 A 的「标注者 B」列与「依据」列 **20 行全部已填**（`docs/annotation-guide.md:95-114`）。因此：
  - 规范本身不再是可复用的空白表单；
  - 任何后续第三人（例如 TRACK-02 的第二位标注者）打开这份规范，就会直接看到这 20 行的答案 —— 与 §8「禁止事项」的精神冲突；
  - AC4 的 criterion 是「标注规范**可被**第二人独立执行」，交付形态下该可执行性已被消耗。
- **严重级别**：P1

#### AC4-F3 · 时间线不支持「先写规范、再独立标注」的顺序（P1）

- **期望**：规格 §9.1 要求的顺序是「**先写《标注规范》**……两人独立标注」。
- **实际**（文件系统时间戳）：
  | 文件 | CreationTime | LastWriteTime |
  |---|---|---|
  | `track01-annotator-a.json` | 14:37:07 | 15:21:43 |
  | `docs/annotation-guide.md` | 14:51:13 | 14:57:05 |
  | `track01-annotator-b.json` | 14:56:20 | 15:21:43 |
  | `scripts/track01-kappa.ts` | 14:56:36 | 14:57:29 |
  标注者 A 的结果文件比规范早 14 分钟创建；且 A 文件里的 20 组「目标/前置」与附录 A 完全一致 —— 即附录 A 的固定节点对很可能是从 A 的标注结果反推写入规范的，而不是先有规范再由 A 依规范标注。
- **限定说明**：NTFS `CreationTime` 在文件被复制/移动后可能失真，本条是**强信号而非结论**；但它足以让「A 依规范独立标注」这一前提无法被确认。
- **严重级别**：P1

#### AC4 已核实无误的部分（供归档）

- `pnpm track01:kappa` 可复现，输出 `κ = 0.8980 ≥ 0.7`、`c = 19/20`、`p₀ = 0.9500`、`pₑ = 0.5100`，与 `docs/annotation-guide.md` 附录 B 报告的四个数字**完全一致** ✅
- 脚本确实强制两份标注 20 行一一对应（id / 目标 / 前置），并对 κ < 0.70 设非 0 退出码 —— 守卫有效 ✅
- 取材有效：规范声明「第二章 矩阵（笔记 P8–P19）」，经核实该笔记使用**印刷页码**，印刷 P8 = PDF 第 20 页（页首印 `P8` + `2.1 矩阵概念`），印刷 P19 = PDF 第 48 页（`2.7 矩阵的秩（二）`），第三章起于印刷 P20 ✅
- 20 个目标/前置节点全部可在该章（PDF p20–48）内检索到；唯一术语差异是「方阵的幂」，原文作「幂运算：Ak = AA…（A 为方阵）」（印刷 P10），属合理命名 ✅
- 规范 §3 给出了 hard/soft/related 的判定三问 + 5 条边界裁决口径，作为判定依据是充分的 ✅

## 四、复现步骤

```powershell
# 环境：Windows 11 + PowerShell 7；Node 22 / pnpm 9；docker compose 三服务已 healthy
cd H:\ExamGraph
docker compose ps        # 应看到 examgraph-libreoffice / -postgres / -silo 三个 healthy

# ── AC1 结构部分：8 目录各含课件 + license.md ──────────────────────────
bash -c "ls -la data/fixtures/pptx/*/"

# ── AC1-F1 / AC1-F2：OpenStax 官方许可条款（浏览器或 WebFetch）──────────
#   https://openstax.org/books/principles-economics-2e/pages/1-introduction
#   https://openstax.org/books/anatomy-and-physiology/pages/1-introduction
#   重点看页面底部 Citation/Attribution 面板

# ── AC1-F1 / AC1-F3 / AC1-F4：Producer 与抽页区间实测 ──────────────────
docker compose exec -T libreoffice sh -c 'for f in /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/physiology/human-body-ch1.pdf; do echo -n "$f -> "; pdfinfo "$f" | grep -E "^(Producer|Pages)"; done'
# 另：把同容器 LibreOffice 产出的 PDF 拿来对照 Producer
docker compose exec -T libreoffice sh -c 'mkdir -p /tmp/qa && soffice --headless --norestore -env:UserInstallation=file:///tmp/qa/p --convert-to pdf /fixtures/jurisprudence/philosophy-of-law.pdf --outdir /tmp/qa >/dev/null 2>&1; pdfinfo /tmp/qa/philosophy-of-law.pdf | grep Producer'

# ── AC1 上游可访问性与许可（GitHub API）────────────────────────────────
#   https://api.github.com/repos/andream7/cuit_sharing            -> license.spdx_id = MIT
#   https://api.github.com/repos/andream7/cuit_sharing/license    -> LICENSE 正文
#   https://api.github.com/repos/andream7/cuit_sharing/contents/%E7%BA%BF%E6%80%A7%E4%BB%A3%E6%95%B0
#   https://api.github.com/repos/andream7/cuit_sharing/contents/%E8%AE%A1%E7%AE%97%E6%9C%BA%E7%BD%91%E7%BB%9C/%E7%BD%91%E7%BB%9C%E7%A9%BA%E9%97%B4%E5%AE%89%E5%85%A8%E5%AD%A6%E9%99%A2%E8%AE%A1%E7%AE%97%E6%9C%BA%E7%BD%91%E7%BB%9CC%20PPT
#   https://api.github.com/repos/andream7/cuit_sharing/contents/%E6%95%B0%E6%8D%AE%E7%BB%93%E6%9E%84/%E4%B8%80%E5%A0%86%E5%8D%B7%E5%AD%90
#   https://api.github.com/repos/andream7/cuit_sharing/contents/%E6%A6%82%E7%8E%87%E8%AE%BA/C/%E8%AF%BE%E4%BB%B6
#   https://api.github.com/repos/andream7/cuit_sharing/contents/%E8%BF%91%E4%BB%A3%E5%8F%B2
#   https://www.gutenberg.org/ebooks/32168

# ── AC2：≤5 MB + LibreOffice 逐份转换 ─────────────────────────────────
Get-ChildItem data/fixtures/pptx/*/* -File | Select-Object @{n='MB';e={[math]::Round($_.Length/1MB,3)}}, Length, Name | Sort-Object Length -Descending | Format-Table -AutoSize
docker compose exec -T libreoffice sh -c 'set -u; rm -rf /tmp/qa; mkdir -p /tmp/qa; for f in /fixtures/computer-networks/01-overview.pptx /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/linear-algebra/notes.pdf /fixtures/microeconomics/demand-and-supply-ch3.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/physiology/human-body-ch1.pdf /fixtures/probability/lecture-1-4-classical-model.pptx; do b=$(basename "$f"); echo "=== $b ==="; rm -rf /tmp/qa/p; soffice --headless --norestore -env:UserInstallation=file:///tmp/qa/p --convert-to pdf "$f" --outdir /tmp/qa >/tmp/qa/log 2>&1; echo "exit=$?"; cat /tmp/qa/log; ls -l "/tmp/qa/${b%.*}.pdf" 2>&1; done'

# ── AC3：抽 3 门课核对页数 / 备注数（PPTX 用 zip 条目，PDF 用 pdfinfo）──
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($f in @('data/fixtures/pptx/computer-networks/01-overview.pptx','data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx')) {
  $z = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $f))
  Write-Output "$f slides=$(@($z.Entries | Where-Object { $_.FullName -match '^ppt/slides/slide\d+\.xml$' }).Count) notes=$(@($z.Entries | Where-Object { $_.FullName -match '^ppt/notesSlides/notesSlide\d+\.xml$' }).Count)"
  $z.Dispose()
}
docker compose exec -T libreoffice sh -c 'pdfinfo /fixtures/linear-algebra/notes.pdf | grep -E "^Pages"'

# ── AC3 附加：其余 5 门 PDF 的页数 / 图片数 / 文本层 ──────────────────
docker compose exec -T libreoffice sh -c 'for f in /fixtures/linear-algebra/notes.pdf /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/microeconomics/demand-and-supply-ch3.pdf /fixtures/physiology/human-body-ch1.pdf; do echo "=== $f ==="; pdfinfo "$f" | grep -E "^(Pages|Page size|Producer)"; echo -n "pdfimages -list lines: "; pdfimages -list "$f" 2>/dev/null | tail -n +3 | wc -l; echo -n "pdftotext chars: "; pdftotext "$f" - 2>/dev/null | wc -c; done'

# ── AC4-F1 凭据缺口：κ 数值可复现，但「第二人独立」无独立凭据 ─────────
pnpm track01:kappa
Get-ChildItem data/fixtures/annotation/*, docs/annotation-guide.md, scripts/track01-kappa.ts | Select-Object Name, CreationTime, LastWriteTime | Format-Table -AutoSize

# ── AC4-F2 预填答案：附录 A 的「标注者 B」列已填满 20 行 ───────────────
#   见本报告第六节 AC4 的 grep 输出（正则 ^\| [0-9]+ \| .* \| (hard|soft|related) \|）

# ── AC4 取材有效性：印刷 P8 = PDF p20，印刷 P19 = PDF p48 ─────────────
docker compose exec -T libreoffice sh -c 'for p in $(seq 18 36); do t=$(pdftotext -f $p -l $p /fixtures/linear-algebra/notes.pdf - 2>/dev/null | tr -d "\r"); lbl=$(echo "$t" | grep -oE "^P[0-9]+" | head -1); sec=$(echo "$t" | grep -oE "[0-9]+\.[0-9]+ [^ ]+" | head -2 | tr "\n" ";"); echo "pdf_p$p  printed=$lbl  sections=$sec"; done'
```

**复现稳定性**：AC1-F1/F2 依赖 OpenStax 官网当前文案（2026-12-08 抓取）；AC1-F3/F4、AC2、AC3、AC4 各项**每次必现**（纯本地文件与容器内工具）。

**最小复现数据**：`data/fixtures/pptx/`（8 门样本 + `manifest.json`）、`data/fixtures/annotation/track01-annotator-{a,b}.json`、`docs/annotation-guide.md`（均在工作区，未提交）。

## 五、解决方案

### 修复方案 A（推荐）· AC1 授权文件

1. **改动文件**：`data/fixtures/pptx/microeconomics/license.md`
   - **改动内容**：把「许可：CC BY 4.0」改为如实记录出版方两处表述的冲突，并新增两节：
     - 「OpenStax 页面 Citation/Attribution 面板的附加条件」：仅限非商业用途、衍生作品须同许可、OpenStax 版权图片/活动/测验为 **CC BY-NC-SA**；
     - 「**AI 摄取限制**：本书不得用于训练大语言模型、也不得在未获 OpenStax 书面许可的情况下被摄取进 LLM / 生成式 AI 产品。」
   - **回归风险**：若判定该限制不可接受（见下方需裁决项），本样本应从 8 门中替换或标记为「仅限本地非 AI 解析验证」。

2. **改动文件**：`data/fixtures/pptx/physiology/license.md`
   - **改动内容**：新增与上条相同的「AI 摄取限制」节（该书 1e 的 CC BY 4.0 声明本身无误，保留）。

3. **改动文件**：`data/fixtures/pptx/jurisprudence/license.md:9`
   - **改动内容**：把「用 LibreOffice（容器镜像 `examgraph-libreoffice`，headless）把 HTML 转成 PDF」改为实际使用的工具（`Producer: Skia/PDF m158`，Chromium 系打印引擎）；若确实想用 LibreOffice，重跑一次转换让声明与产物一致。

4. **改动文件**：`data/fixtures/pptx/physiology/license.md:10` 与 `:21-22`
   - **改动内容**：把「取原书第 17–50 页」与署名块里的「pages 17–50」改为实际区间。实测样本为 20 页、印刷页码 7–25；若「17–50」指原书 PDF 页序，则实际是 PDF 第 17–36 页。两者取其一并写清「PDF 页序」还是「印刷页码」。

5. **需裁决（不可由开发自行决定）**：OpenStax 两份样本的「禁止 LLM / 生成式 AI 摄取」条款与 ExamGraph 的产品形态直接冲突。选项：
   - (a) 向 OpenStax 提交 [reuse request form](https://openstax.org/r/content-reuse-request) 取得书面许可；
   - (b) 把这两门课换成许可无 AI 限制的替代来源；
   - (c) 明确降级：这两门只做「文本层 / 版面解析」验证，不进入讲义生成与出题流水线。
   **需裁决方**：项目负责人。

### 修复方案 B · AC4 标注独立性

1. **改动文件**：`docs/annotation-guide.md`
   - **改动内容**：
     - 附录 A 恢复为**空白表单**（「标注者 B」列与「依据」列清空），把已填内容只保留在 `data/fixtures/annotation/track01-annotator-b.json`；
     - 附录 B（κ 结果）移到独立文件（如 `data/fixtures/annotation/track01-kappa-result.md`），避免规范正文携带答案；
     - §8 禁止事项补一条：「规范正文不得包含任何标注者的答案」。
   - **回归风险**：`pnpm track01:kappa` 读的是 JSON，不受影响；需重跑一次确认仍为 0.8980。

2. **新增独立凭据**（AC4-F1 的核心）：把「第二人独立标注」变成可核验的事实，二选一：
   - (a) 由标注者 B 本人把原始填表**单独提交**（独立 commit / 独立 PR，commit 时间早于 A 结果文件被公开的时间），并在 `data/fixtures/annotation/README.md` 记录：谁、何时、用哪份材料、是否在标注前接触过 A 的结果；
   - (b) 由负责人出一份署名声明（姓名/日期/「标注前未阅读 track01-annotator-a.json」），作为 `qa_reports/` 的附件。
   - **同时**把 A 的结果文件在 B 完成前置于仓库外（B 完成后才入库），否则 §8 第 1 条无法执行。

3. **顺序证据**（AC4-F3）：在规范里补写「本规范定稿时间」与「A/B 标注时间」的对照；若实际顺序是「先标注后写规范」，必须重做一轮：先定稿规范 → A、B 各自依规范重新独立标注 → 重算 κ。**不得**用现有标签回填。

4. **验收复跑清单**（修复后需重新执行的 AC）：
   - AC1（全部 4 个 F 项）、AC4（全部 3 个 F 项）
   - AC2 / AC3 不需复跑（已 PASS，且修复不触及样本文件字节与 manifest 特征）

### 顺带处理（不属 AC，但会被 TRACK-02 踩到）

- `docs/handoff.md:169,173` 与 `AGENTS.md` §12 仍写「TRACK-01 真实样本未到位 / 未到位前的替代」，需同步更新。
- `manifest.json` 的 `imageBlocks` 定义为「ppt/media 下图片数」，与 §9.4 指标表里的「图片块数」不是同一量（计网实测 14 个 media 文件 vs 幻灯片内 107 处 `<a:blip>` 引用）。建议改名为 `mediaFiles` 并另加 `imageRefs`，否则 PARSE-03 的「图片块数」与 manifest 对不上。详见第八节。

## 六、证据附录

### AC1

**执行命令**

```bash
cd H:/ExamGraph && bash -c "ls -la data/fixtures/pptx/*/"
```

**真实输出**

```text
data/fixtures/pptx/computer-networks/:
total 2220
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 14:36 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb 2266482 Dec  8 14:31 01-overview.pptx
-rwxrwxrwx 1 lx8nb lx8nb    2365 Dec  8 14:36 license.md

data/fixtures/pptx/data-structures/:
total 4740
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 14:36 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rw-r--r-- 1 root  root  4846772 Dec  8 14:32 exam-papers-p1-6.pdf
-rwxrwxrwx 1 lx8nb lx8nb    2624 Dec  8 14:36 license.md

data/fixtures/pptx/jurisprudence/:
total 1948
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb    2435 Dec  8 15:14 license.md
-rwxrwxrwx 1 lx8nb lx8nb 1990334 Dec  8 15:17 philosophy-of-law.pdf

data/fixtures/pptx/linear-algebra/:
total 3120
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 14:36 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb    2537 Dec  8 14:36 license.md
-rwxrwxrwx 1 lx8nb lx8nb 3189184 Dec  8 14:31 notes.pdf

data/fixtures/pptx/microeconomics/:
total 1360
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rw-r--r-- 1 root  root  1385844 Dec  8 15:15 demand-and-supply-ch3.pdf
-rwxrwxrwx 1 lx8nb lx8nb    1932 Dec  8 15:14 license.md

data/fixtures/pptx/modern-history/:
total 332
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:13 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb    2919 Dec  8 15:13 license.md
-rwxrwxrwx 1 lx8nb lx8nb  335406 Dec  8 15:05 outline-notes.pdf

data/fixtures/pptx/physiology/:
total 4848
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rw-r--r-- 1 root  root  4956864 Dec  8 15:16 human-body-ch1.pdf
-rwxrwxrwx 1 lx8nb lx8nb    1893 Dec  8 15:14 license.md

data/fixtures/pptx/probability/:
total 1028
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 14:36 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rw-r--r-- 1 root  root  1045253 Dec  8 14:31 lecture-1-4-classical-model.pptx
-rwxrwxrwx 1 lx8nb lx8nb    2512 Dec  8 14:36 license.md
```

**执行命令**（AC1-F1 · OpenStax 官方许可条款，取自该书页面底部 Citation/Attribution 面板）

```text
WebFetch https://openstax.org/books/principles-economics-2e/pages/1-introduction
```

**真实输出**（节选，原文）

```text
**Reuse and redistribution of this content in digital or print format:**

-  This book may not be used in the training of large language models or otherwise be ingested into large language models or generative AI offerings without OpenStax's prior written permission.

-  This book uses the  [  Creative Commons Attribution License](http://creativecommons.org/licenses/by/4.0/), which means that you can reuse and modify the material only for noncommercial purposes, must attribute OpenStax, and must distribute any derivative works under the same license.

-  Any commercial printing of this textbook, including using a local or custom printer, must be approved by OpenStax, and proper citation provided.

-  OpenStax-copyrighted images, activities, assessments, and similar components of this book are subject to the same licensing – CC-BY-NC-SA. They can be used for noncommercial purposes with attribution. Commercial use requires permission.
```

对照 `data/fixtures/pptx/microeconomics/license.md:9` 与 `:27`：

```text
- **许可**：**CC BY 4.0** —— <https://creativecommons.org/licenses/by/4.0/>
...
1. CC BY 4.0 允许再分发与改编，**前提是保留署名、许可链接并注明改动**——本文件即署名与改动声明。
```

**执行命令**（AC1-F2 · 生理学同条款）

```text
WebFetch https://openstax.org/books/anatomy-and-physiology/pages/1-introduction
```

**真实输出**（节选，原文）

```text
This book may not be used in the training of large language models or otherwise be ingested into large language models or generative AI offerings without OpenStax's permission.

 Want to cite, share, or modify this book? This book uses the  [  Creative Commons Attribution License   ](http://creativecommons.org/licenses/by/4.0/) and you must attribute OpenStax.
```

**执行命令**（AC1-F3 · Producer 矛盾）

```bash
docker compose exec -T libreoffice sh -c 'echo "=== LibreOffice 自己产出的 PDF 的 Producer ==="; for f in /tmp/qa/01-overview.pdf /tmp/qa/philosophy-of-law.pdf /tmp/qa/notes.pdf; do echo -n "$f -> "; pdfinfo "$f" | grep -E "^Producer"; done; echo; echo "=== 入库样本的 Producer ==="; for f in /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/microeconomics/demand-and-supply-ch3.pdf /fixtures/physiology/human-body-ch1.pdf; do echo -n "$f -> "; pdfinfo "$f" | grep -E "^Producer"; done'
```

**真实输出**

```text
=== LibreOffice 自己产出的 PDF 的 Producer ===
/tmp/qa/01-overview.pdf -> Producer:        LibreOffice 7.4
/tmp/qa/philosophy-of-law.pdf -> Producer:        LibreOffice 7.4
/tmp/qa/notes.pdf -> Producer:        LibreOffice 7.4

=== 入库样本的 Producer ===
/fixtures/jurisprudence/philosophy-of-law.pdf -> Producer:        Skia/PDF m158
/fixtures/microeconomics/demand-and-supply-ch3.pdf -> Producer:        cairo 1.16.0 (https://cairographics.org)
/fixtures/physiology/human-body-ch1.pdf -> Producer:        cairo 1.16.0 (https://cairographics.org)
```

**执行命令**（AC1-F4 · 生理学抽页区间）

```bash
docker compose exec -T libreoffice sh -c 'echo "=== physiology 末 2 页 ==="; pdftotext -f 19 -l 20 /fixtures/physiology/human-body-ch1.pdf - 2>/dev/null | grep -oE "^[0-9]{1,3}$|^Chapter [0-9]+ \|.*" | head -20'
```

**真实输出**

```text
=== physiology 末 2 页 ===
Chapter 1 | An Introduction to the Human Body
25
Chapter 1 | An Introduction to the Human Body
```

（`pdfinfo` 实测该文件 `Pages: 20`；`license.md` 声明「取原书第 17–50 页」= 34 页。）

**执行命令**（AC1 上游仓库许可核实）

```text
WebFetch https://api.github.com/repos/andream7/cuit_sharing/license
```

**真实输出**（节选，原文）

```text
{
  "name": "LICENSE",
  "path": "LICENSE",
  "sha": "ee123ee2f2ed2780deb476e39f1814eba89b9f7e",
  "size": 1065,
  "download_url": "https://raw.githubusercontent.com/andream7/cuit_sharing/main/LICENSE",
  "type": "file",
  ...
  "license": {
    "key": "mit",
    "name": "MIT License",
    "spdx_id": "MIT",
    "url": "https://api.github.com/licenses/mit",
    "node_id": "MDc6TGljZW5zZTEz"
  }
}
```

（同一 API 的 `content` 字段 base64 解码后首行为 `MIT License` / `Copyright (c) 2020 andream7`，与 5 份 `license.md` 的声明一致。）

**执行命令**（AC1 上游文件存在性与字节数核对）

```text
WebFetch https://api.github.com/repos/andream7/cuit_sharing/contents/%E7%BA%BF%E6%80%A7%E4%BB%A3%E6%95%B0
```

**真实输出**（节选，原文）

```text
[
  {
    "name": "线性代数笔记.pdf",
    "path": "线性代数/线性代数笔记.pdf",
    "sha": "8d859ca723d7c07e4f6b570159c1cb022642fb37",
    "size": 3189184,
    ...
    "type": "file",
```

（本地 `data/fixtures/pptx/linear-algebra/notes.pdf` 实测 `3189184` 字节 —— 与上游**完全相等**，证实「原样复制」。计网 `01概述.pptx` 上游 `size: 2266482`、本地 `2266482`；近代史上游 `size: 335406`、本地 `335406`；概率论上游 `.ppt` `size: 1880576`；数据结构上游 `size: 18968074` —— 全部与各自 `license.md` 的声明吻合。）

**执行命令**（AC1 公版书核实）

```text
WebFetch https://www.gutenberg.org/ebooks/32168
```

**真实输出**（节选，原文）

```text
| Author | [Pound, Roscoe, 1870-1964](https://www.gutenberg.org/ebooks/author/35706) |
| Title | An Introduction to the Philosophy of Law |
| eBook-No. | 32168 |
| Release Date | Apr 28, 2010 |
| Copyright | Public domain in the USA. |
```

**执行命令**（AC1 扫描件「0 字符」核实）

```bash
docker compose exec -T libreoffice sh -c 'echo "=== data-structures pdftotext 细节 ==="; pdftotext /fixtures/data-structures/exam-papers-p1-6.pdf - 2>/dev/null | od -c | head -5; echo -n "去掉换页符后的字符数: "; pdftotext /fixtures/data-structures/exam-papers-p1-6.pdf - 2>/dev/null | tr -d "\f\n\r " | wc -c'
```

**真实输出**

```text
=== data-structures pdftotext 细节 ===
0000000  \f  \f  \f  \f  \f  \f
0000006
去掉换页符后的字符数: 0
```

**判定**：FAIL（结构齐备 ✅；授权内容 4 处实质性不准确 ❌）

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
Get-ChildItem data/fixtures/pptx/*/* -File | Select-Object @{n='MB';e={[math]::Round($_.Length/1MB,3)}}, Length, Name | Sort-Object Length -Descending | Format-Table -AutoSize
```

**真实输出**

```text
  MB  Length Name
  --  ------ ----
4.73 4956864 human-body-ch1.pdf
4.62 4846772 exam-papers-p1-6.pdf
3.04 3189184 notes.pdf
2.16 2266482 01-overview.pptx
1.90 1990334 philosophy-of-law.pdf
1.32 1385844 demand-and-supply-ch3.pdf
1.00 1045253 lecture-1-4-classical-model.pptx
0.32  335406 outline-notes.pdf
0.00    2919 license.md
0.00    2624 license.md
0.00    2537 license.md
0.00    2512 license.md
0.00    2435 license.md
0.00    2365 license.md
0.00    1932 license.md
0.00    1893 license.md
```

（8 份课件最大 4,956,864 B = 4.73 MiB，无论按 5 MiB 还是 5,000,000 B 口径均 ≤ 5 MB。）

**执行命令**

```bash
docker compose exec -T libreoffice sh -c 'set -u; rm -rf /tmp/qa; mkdir -p /tmp/qa; for f in /fixtures/computer-networks/01-overview.pptx /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/linear-algebra/notes.pdf /fixtures/microeconomics/demand-and-supply-ch3.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/physiology/human-body-ch1.pdf /fixtures/probability/lecture-1-4-classical-model.pptx; do b=$(basename "$f"); echo "=== $b ==="; rm -rf /tmp/qa/p; soffice --headless --norestore -env:UserInstallation=file:///tmp/qa/p --convert-to pdf "$f" --outdir /tmp/qa >/tmp/qa/log 2>&1; echo "exit=$?"; cat /tmp/qa/log; ls -l "/tmp/qa/${b%.*}.pdf" 2>&1; done'
```

**真实输出**

```text
=== 01-overview.pptx ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/computer-networks/01-overview.pptx -> /tmp/qa/01-overview.pdf using filter : impress_pdf_Export
-rw-r--r-- 1 root root 1886865 Dec  8 07:24 /tmp/qa/01-overview.pdf
=== exam-papers-p1-6.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/data-structures/exam-papers-p1-6.pdf -> /tmp/qa/exam-papers-p1-6.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 2726383 Dec  8 07:24 /tmp/qa/exam-papers-p1-6.pdf
=== philosophy-of-law.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/jurisprudence/philosophy-of-law.pdf -> /tmp/qa/philosophy-of-law.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 564790 Dec  8 07:24 /tmp/qa/philosophy-of-law.pdf
=== notes.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/linear-algebra/notes.pdf -> /tmp/qa/notes.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 2116559 Dec  8 07:24 /tmp/qa/notes.pdf
=== demand-and-supply-ch3.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/microeconomics/demand-and-supply-ch3.pdf -> /tmp/qa/demand-and-supply-ch3.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 935085 Dec  8 07:24 /tmp/qa/demand-and-supply-ch3.pdf
=== outline-notes.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/modern-history/outline-notes.pdf -> /tmp/qa/outline-notes.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 465088 Dec  8 07:24 /tmp/qa/outline-notes.pdf
=== human-body-ch1.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/physiology/human-body-ch1.pdf -> /tmp/qa/human-body-ch1.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 1822457 Dec  8 07:24 /tmp/qa/human-body-ch1.pdf
=== lecture-1-4-classical-model.pptx ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/probability/lecture-1-4-classical-model.pptx -> /tmp/qa/lecture-1-4-classical-model.pdf using filter : impress_pdf_Export
-rw-r--r-- 1 root root 849970 Dec  8 07:24 /tmp/qa/lecture-1-4-classical-model.pdf
```

**判定**：PASS（8/8 退出码 0 且产出非空 PDF；8/8 ≤ 5 MB）

### AC3

**执行命令**（抽 3 门中的 2 门 PPTX：页数 = slide 数，备注数 = notesSlide 数，图片数 = ppt/media 图片数）

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($f in @('data/fixtures/pptx/computer-networks/01-overview.pptx','data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx')) {
  $z = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $f))
  $slides = @($z.Entries | Where-Object { $_.FullName -match '^ppt/slides/slide\d+\.xml$' })
  $notes  = @($z.Entries | Where-Object { $_.FullName -match '^ppt/notesSlides/notesSlide\d+\.xml$' })
  $media  = @($z.Entries | Where-Object { $_.FullName -match '^ppt/media/' })
  $mediaImg = @($media | Where-Object { $_.FullName -match '\.(png|jpe?g|gif|emf|wmf|bmp|tiff?)$' })
  Write-Output "=== $f ==="
  Write-Output ("slides      = " + $slides.Count)
  Write-Output ("notesSlides = " + $notes.Count)
  Write-Output ("ppt/media   = " + $media.Count + "  (image ext = " + $mediaImg.Count + ")")
  Write-Output ("media ext breakdown: " + (($media | ForEach-Object { [System.IO.Path]::GetExtension($_.FullName) } | Group-Object | ForEach-Object { "$($_.Name)x$($_.Count)" }) -join ', '))
  $z.Dispose()
}
```

**真实输出**

```text
=== data/fixtures/pptx/computer-networks/01-overview.pptx ===
slides      = 144
notesSlides = 112
ppt/media   = 14  (image ext = 14)
media ext breakdown: .emfx2, .jpegx1, .pngx3, .wmfx8
=== data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx ===
slides      = 39
notesSlides = 3
ppt/media   = 100  (image ext = 96)
media ext breakdown: .gifx1, .jpegx3, .pngx6, .WAVx4, .wmfx86
```

**执行命令**（抽 3 门中的第 3 门 PDF + 另 5 门全量交叉核对）

```bash
docker compose exec -T libreoffice sh -c 'for f in /fixtures/linear-algebra/notes.pdf /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/microeconomics/demand-and-supply-ch3.pdf /fixtures/physiology/human-body-ch1.pdf; do echo "=== $f ==="; pdfinfo "$f" | grep -E "^(Pages|Page size|Producer)"; echo -n "pdfimages -list lines: "; pdfimages -list "$f" 2>/dev/null | tail -n +3 | wc -l; echo -n "pdftotext chars: "; pdftotext "$f" - 2>/dev/null | wc -c; done'
```

**真实输出**

```text
=== /fixtures/linear-algebra/notes.pdf ===
Producer:        Microsoft® Word LTSC
Pages:           116
Page size:       595.32 x 841.92 pts (A4)
pdfimages -list lines: 915
pdftotext chars: 146293
=== /fixtures/data-structures/exam-papers-p1-6.pdf ===
Pages:           6
Page size:       595 x 430.38 pts
pdfimages -list lines: 6
pdftotext chars: 6
=== /fixtures/modern-history/outline-notes.pdf ===
Producer:
Pages:           18
Page size:       612 x 792 pts (letter)
pdfimages -list lines: 0
pdftotext chars: 25065
=== /fixtures/jurisprudence/philosophy-of-law.pdf ===
Producer:        Skia/PDF m158
Pages:           130
Page size:       612 x 792 pts (letter)
pdfimages -list lines: 0
pdftotext chars: 355816
=== /fixtures/microeconomics/demand-and-supply-ch3.pdf ===
Producer:        cairo 1.16.0 (https://cairographics.org)
Pages:           38
Page size:       612 x 792 pts (letter)
pdfimages -list lines: 26
pdftotext chars: 105913
=== /fixtures/physiology/human-body-ch1.pdf ===
Producer:        cairo 1.16.0 (https://cairographics.org)
Pages:           20
Page size:       612 x 792 pts (letter)
pdfimages -list lines: 20
pdftotext chars: 47712
```

**核对结果表**（写入报告，AC3 evidence 要求）

| 课程 | manifest pages | 实测页数 | manifest notesPages | 实测备注页 | manifest imageBlocks | 实测图片数 | manifest hasTextLayer | 实测 |
|---|---|---|---|---|---|---|---|---|
| 计算机网络 | 144 | 144 ✅ | 112 | 112 ✅ | 14 | 14（ppt/media 图片）✅ | true | PPTX 有文本 ✅ |
| 概率论与数理统计 | 39 | 39 ✅ | 3 | 3 ✅ | 96 | 96（100 个 media 减 4 个 WAV）✅ | true | PPTX 有文本 ✅ |
| 线性代数 | 116 | 116 ✅ | 0 | 0（PDF 无备注）✅ | 915 | 915 ✅ | true | 146,293 字符 ✅ |
| 数据结构 | 6 | 6 ✅ | 0 | 0 ✅ | 6 | 6 ✅ | false | 去换页符后 0 字符 ✅ |
| 微观经济学 | 38 | 38 ✅ | 0 | 0 ✅ | 26 | 26 ✅ | true | 105,913 字符 ✅ |
| 生理学 | 20 | 20 ✅ | 0 | 0 ✅ | 20 | 20 ✅ | true | 47,712 字符 ✅ |
| 法理学 | 130 | 130 ✅ | 0 | 0 ✅ | 0 | 0 ✅ | true | 355,816 字符 ✅ |
| 中国近现代史 | 18 | 18 ✅ | 0 | 0 ✅ | 0 | 0 ✅ | true | 25,065 字符 ✅ |

**判定**：PASS（抽 3 门页数与备注数全部一致；另 5 门交叉核对亦无偏差。`imageBlocks` 与 manifest 自述定义一致，但其定义与 §9.4「图片块数」不是同一量，见第八节）

### AC4

**执行命令**

```powershell
cd H:\ExamGraph
pnpm track01:kappa
```

**真实输出**

```text
$ tsx scripts/track01-kappa.ts
== TRACK-01 AC4 · Cohen's κ ==

标注者 A：A（20 行）
标注者 B：B（20 行）

--- 1. 两份标注是否同源 ---
  PASS  20 行一一对应（id / 目标 / 前置 / 标签合法性）

--- 2. 逐行对照 ---
  #   A        B        一致  目标节点 ← 前置节点
   1  related  related  ✓     零矩阵 ← 矩阵的定义
   2  related  related  ✓     n 阶方阵 ← 矩阵的定义
   3  related  related  ✓     单位阵 ← n 阶方阵
   4  soft     soft     ✓     矩阵的数乘 ← 矩阵的加法
   5  hard     hard     ✓     矩阵的乘法 ← 矩阵的定义
   6  hard     hard     ✓     矩阵可交换 ← 矩阵的乘法
   7  hard     hard     ✓     方阵的幂 ← 矩阵的乘法
   8  hard     hard     ✓     与单位阵相乘的性质（AE = EA = A） ← 单位阵
   9  soft     soft     ✓     矩阵的转置 ← 矩阵的乘法
  10  hard     hard     ✓     对称矩阵（Aᵀ = A） ← 矩阵的转置
  11  hard     hard     ✓     反对称矩阵 ← 矩阵的转置
  12  hard     hard     ✓     分块矩阵的乘法 ← 矩阵的乘法
  13  hard     hard     ✓     分块矩阵的转置 ← 矩阵的转置
  14  hard     hard     ✓     方阵的行列式 ← n 阶方阵
  15  hard     soft     ✗     伴随矩阵 ← 行列式按行展开（第一章）
  16  hard     hard     ✓     伴随矩阵 ← 方阵的行列式
  17  hard     hard     ✓     用伴随矩阵求逆矩阵 ← 伴随矩阵
  18  hard     hard     ✓     逆矩阵的定义（AB = BA = E） ← 矩阵的乘法
  19  hard     hard     ✓     初等方阵 ← 初等变换
  20  related  related  ✓     对角形矩阵 ← 数量矩阵

--- 3. κ 计算（仲裁前）---
  hard     pA=0.700  pB=0.650  乘积=0.4550
  soft     pA=0.100  pB=0.150  乘积=0.0150
  related  pA=0.200  pB=0.200  乘积=0.0400
  一致数 c = 19 / 20
  p₀ = 0.9500
  pₑ = 0.5100
  κ  = (0.9500 − 0.5100) / (1 − 0.5100) = 0.8980

--- 4. 阈值判定 ---
  PASS  κ = 0.8980 ≥ 0.7

分歧 1 项（κ 达标后按 §7 逐条仲裁，不参与 κ）：
  - #15 伴随矩阵 ← 行列式按行展开（第一章）：A=hard / B=soft

全部通过
```

**执行命令**（AC4-F2 · 附录 A 空白表单已被预填）

```text
Grep pattern: ^\| [0-9]+ \| .* \| (hard|soft|related) \|
path: h:\ExamGraph\docs\annotation-guide.md
```

**真实输出**

```text
95:| 1 | 零矩阵 | 矩阵的定义 | related | 零矩阵是矩阵的特例，检查元素是否全为 0 即可识别。 |
96:| 2 | n 阶方阵 | 矩阵的定义 | related | n 阶方阵只是按形状划出的特例，行数和列数都等于 n 即可。 |
97:| 3 | 单位阵 | n 阶方阵 | related | 单位阵是主对角线全为 1、其余元素全为 0 的特殊方阵。 |
98:| 4 | 矩阵的数乘 | 矩阵的加法 | soft | 加法的逐元素思路有助于理解数乘，但数乘只将每个元素乘以标量，不做矩阵加法。 |
99:| 5 | 矩阵的乘法 | 矩阵的定义 | hard | 判断能否相乘、计算乘积元素，都需要用到矩阵的行列结构。 |
100:| 6 | 矩阵可交换 | 矩阵的乘法 | hard | 判断两个给定矩阵是否可交换，要用矩阵乘法比较 `AB` 与 `BA`。 |
101:| 7 | 方阵的幂 | 矩阵的乘法 | hard | 方阵的高次幂由同一方阵反复相乘得到，求值需要矩阵乘法。 |
102:| 8 | 与单位阵相乘的性质（AE = EA = A） | 单位阵 | hard | 单位阵对角线上为 1、其余位置为 0，使乘积求和只保留原矩阵的对应元素。 |
103:| 9 | 矩阵的转置 | 矩阵的乘法 | soft | 乘积的转置性质把两种运算联系起来，但求单个矩阵的转置只需互换行列。 |
104:| 10 | 对称矩阵（Aᵀ = A） | 矩阵的转置 | hard | 按 `Aᵀ = A` 判定对称性，需要比较矩阵和它的转置。 |
105:| 11 | 反对称矩阵 | 矩阵的转置 | hard | 按 `Aᵀ = −A` 判定反对称性，需要比较矩阵的转置和它的负矩阵。 |
106:| 12 | 分块矩阵的乘法 | 矩阵的乘法 | hard | 结果的每个子块由若干对子块相乘再相加得到，子块之间仍用普通矩阵乘法。 |
107:| 13 | 分块矩阵的转置 | 矩阵的转置 | hard | 分块转置既要交换子块的行列位置，也要对每个子块做普通转置。 |
108:| 14 | 方阵的行列式 | n 阶方阵 | hard | 行列式只对方阵定义，须先确认行数和列数相等才能求值。 |
109:| 15 | 伴随矩阵 | 行列式按行展开（第一章） | soft | 按行展开可帮助计算代数余子式中的行列式，但也可用消元等方法，不必按行展开。 |
110:| 16 | 伴随矩阵 | 方阵的行列式 | hard | 构造伴随矩阵需要求代数余子式，而每个余子式都要对删去指定行、列后的方阵求行列式。 |
111:| 17 | 用伴随矩阵求逆矩阵 | 伴随矩阵 | hard | 当 `det(A) ≠ 0` 时，求逆公式 `A⁻¹ = adj(A)/det(A)` 直接用到伴随矩阵。 |
112:| 18 | 逆矩阵的定义（AB = BA = E） | 矩阵的乘法 | hard | 验证 `B` 是否为 `A` 的逆矩阵，要用矩阵乘法检验 `AB = BA = E`。 |
113:| 19 | 初等方阵 | 初等变换 | hard | 初等方阵由单位阵经一次初等行或列变换得到，构造时需要执行该变换。 |
114:| 20 | 对角形矩阵 | 数量矩阵 | related | 数量矩阵是主对角线元素全相等的特殊对角形矩阵，而一般对角形矩阵不要求它们相等。 |

Found 20 lines
```

（表头 `docs/annotation-guide.md:93` 为 `| # | 目标节点 | 最主要前置节点 | 标注者 B | 依据（可选，一句话） |`，第 4 列即「标注者 B」列 —— 20 行全部已填。）

**执行命令**（AC4-F1 / AC4-F3 · 时间线与凭据）

```powershell
Get-ChildItem data/fixtures/annotation/*, docs/annotation-guide.md, data/fixtures/pptx/manifest.json, scripts/track01-kappa.ts, scripts/track01-manifest.test.ts | Select-Object Name, CreationTime, LastWriteTime | Format-Table -AutoSize
```

**真实输出**

```text
Name                     CreationTime          LastWriteTime
----                     ------------          -------------
track01-annotator-a.json 8/12/2026 下午2:37:07 8/12/2026 下午3:21:43
track01-annotator-b.json 8/12/2026 下午2:56:20 8/12/2026 下午3:21:43
annotation-guide.md      8/12/2026 下午2:51:13 8/12/2026 下午2:57:05
manifest.json            8/12/2026 下午3:18:27 8/12/2026 下午3:20:38
track01-kappa.ts         8/12/2026 下午2:56:36 8/12/2026 下午2:57:29
track01-manifest.test.ts 8/12/2026 下午3:20:23 8/12/2026 下午3:21:43
```

（`track01-annotator-b.json` 中「标注者 B = 负责人（独立标注）」的声明见该文件第 5 行；`docs/annotation-guide.md:125` 同样自述「标注者 B | 负责人（独立标注，填于附录 A）」。除此之外工作区内无任何独立凭据。）

**执行命令**（AC4 取材有效性 · 印刷页码映射）

```bash
docker compose exec -T libreoffice sh -c 'for p in $(seq 18 36); do t=$(pdftotext -f $p -l $p /fixtures/linear-algebra/notes.pdf - 2>/dev/null | tr -d "\r"); lbl=$(echo "$t" | grep -oE "^P[0-9]+" | head -1); sec=$(echo "$t" | grep -oE "[0-9]+\.[0-9]+ [^ ]+" | head -2 | tr "\n" ";"); echo "pdf_p$p  printed=$lbl  sections=$sec"; done'
```

**真实输出**

```text
pdf_p18  printed=  sections=
pdf_p19  printed=P7  sections=1.5 克莱姆（Cramer）法则.;
pdf_p20  printed=P8  sections=2.1 矩阵概念;
pdf_p21  printed=  sections=
pdf_p22  printed=P9  sections=2.2 矩阵运算（一）;
pdf_p23  printed=  sections=
pdf_p24  printed=  sections=
pdf_p25  printed=P10  sections=2.2 矩阵运算（二）;
pdf_p26  printed=  sections=
pdf_p27  printed=P11  sections=2.3 特殊矩阵（都是方阵）;
pdf_p28  printed=  sections=
pdf_p29  printed=  sections=
pdf_p30  printed=P12  sections=2.4 逆矩阵（一）;
pdf_p31  printed=  sections=
pdf_p32  printed=P13  sections=2.4 逆矩阵（二）;
pdf_p33  printed=  sections=
pdf_p34  printed=  sections=
pdf_p35  printed=  sections=
pdf_p36  printed=P14  sections=2.5 分块矩阵;
```

（另核实印刷 P19 = PDF p48，章节为 `2.7 矩阵的秩（二）`；印刷 P20 = PDF p51，章节 `3.1`，即第三章起点。规范声明的「第二章 矩阵（笔记 P8–P19）」成立。）

**执行命令**（AC4 · 20 个节点在章内可检索）

```bash
docker compose exec -T libreoffice sh -c 'pdftotext -f 20 -l 48 /fixtures/linear-algebra/notes.pdf /tmp/ch2.txt 2>/dev/null; echo "chars=$(wc -c < /tmp/ch2.txt)"; for t in 零矩阵 "n 阶方阵" 阶方阵 单位阵 数乘 矩阵的加法 矩阵的乘法 可交换 方阵的幂 转置 对称矩阵 反对称 分块 伴随 逆矩阵 初等方阵 初等变换 数量矩阵 对角形 行列式按行展开; do printf "%-16s %s\n" "$t" "$(grep -c "$t" /tmp/ch2.txt)"; done'
```

**真实输出**

```text
chars=39057
零矩阵        6
n 阶方阵      6
阶方阵        9
单位阵        8
数乘           6
矩阵的加法  2
矩阵的乘法  4
可交换        6
方阵的幂     0
转置           9
对称矩阵     12
反对称        3
分块           16
伴随           8
逆矩阵        21
初等方阵     15
初等变换     15
数量矩阵     5
对角形        9
行列式按行展开 1
```

（「方阵的幂」计数为 0 是术语差异：原文作「幂运算：Ak = AA…（A 为方阵）」，见印刷 P10，属合理命名。）

**判定**：FAIL（κ 数值可复现且达标 ✅；但「第二人独立标注」的过程无法验证 ❌、交付规范已被预填答案 ❌、时间线不支持「先规范后标注」❌）

## 七、附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm lint` | 通过 | `pnpm verify` 输出 `$ eslint .` 后无任何 error/warning 行 |
| `pnpm typecheck` | 通过 | 9 个 workspace 全部 `Done`：`packages/schema` / `apps/web` / `packages/docparse` / `packages/db` / `packages/engine` / `packages/media` / `packages/eval` / `packages/agent` / `apps/api` |
| `pnpm test` 全量 | 通过 | 见下方原始输出（9 个 workspace + 根 scripts，合计 251 条，无 failed） |
| 未越界修改契约 | 通过 | `git diff --stat` 仅 `package.json | 3 ++-`（新增 `track01:kappa` 脚本）；`git status --porcelain` 无任何 `packages/*/src`、`packages/schema/schemas`、`apps/*` 改动 |
| 无密钥入库 | 通过 | 对 8 份 `license.md` 扫描 `api[_-]?key\|secret\|password\|token\|BEGIN .* PRIVATE KEY\|AKIA[0-9A-Z]{16}\|sk-[A-Za-z0-9]{20,}` → `No matches found`；新增的 2 个 ts 脚本与 2 个 JSON 只含标注数据 |
| 包边界约束（ADR-3） | 通过 | `check-boundaries` 输出：`合计：20 个文件，0 处违规（允许范围：0）` |
| 严格模式 | 通过 | `check-strict` 输出：`PASS  根 tsconfig 无错误` |

**`pnpm test` 原始输出（节选关键行）**

```text
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  72 passed (72)
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  43 passed (43)
packages/docparse test:  Test Files  2 passed (2)
packages/docparse test:       Tests  34 passed (34)
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
apps/api test:  Test Files  2 passed (2)
apps/api test:       Tests  4 passed (4)

 ✓ scripts/track01-manifest.test.ts (27 tests) 19ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 58ms
 ✓ scripts/export-json-schema.test.ts (9 tests) 3369ms

 Test Files  3 passed (3)
      Tests  47 passed (47)
```

**`pnpm verify` 尾部原始输出**

```text
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 5 个源文件，命中 0 处

合计：20 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
```

**未做的检查（如实说明）**

- 未对 `scripts/track01-manifest.test.ts` 做变异测试（AGENTS.md §11 要求守卫必须变异测试）。原因：变异测试需临时改动仓库文件，验收方被禁止修改源码/断言。**该守卫的变异测试是否做过，仓库内无证据**，建议开发方补做并在日报说明。
- 未运行 `pnpm schema:export && pnpm schema:check`：本 feature 未改 Zod schema，`pnpm verify` 内的 JSON Schema 一致性用例已通过。

## 八、规格疑问

1. **`manifest.imageBlocks` 与 §9.4 指标「图片块数」不是同一量**（P1，会在 PARSE-03 爆炸）
   - manifest 的 `description` 自述「PPTX 为 ppt/media 下图片数」，实测该定义下数值正确（计网 14、概率 96）。
   - 但幻灯片内实际图片引用数（`<a:blip>`）为：计网 **107**、概率 **101**。计网相差 7.6 倍。
   - §9.4 的 12 项指标要求记录「图片块数」，PARSE-03 产出的必然是「块」而不是「media 文件数」。两者在 §9.4 的可行性矩阵里无法对齐。
   - **建议**：manifest 拆成 `mediaFiles`（当前值）与 `imageRefs`（块引用数），或直接改名为 `mediaFiles` 并注明「≠ §9.4 图片块数」。
   - **需裁决方**：项目负责人 / PARSE-03 owner。

2. **AC4 的 `check` 是人类过程，无法被机器或 AI 验收方执行**
   - `check` 写「让另一人按规范标注同一章 20 个节点」，`evidence` 写「Cohen's κ ≥ 0.70」。
   - 机器可判定的只有 κ 的算术；「第二人是否真的独立」这一半无法判定。这导致本 AC 在当前形态下**结构性地无法被完整验收**。
   - **建议**：把 AC4 拆成两条 —— AC4a「标注规范存在且判定口径完备（机器可判定：规范含 hard/soft/related 判定三问 + 边界裁决口径 + 取材可定位）」；AC4b「双人独立标注 κ ≥ 0.70（须由负责人提供独立凭据，见第五节方案 B-2）」。
   - **需裁决方**：项目负责人。

3. **§9.1 要求「两人独立标注核心节点、先修边」，本轮只判「类型」**
   - 规范 §5 第 2 步固定了 20 组「目标/前置」，标注者只判 hard/soft/related。因此 κ = 0.8980 度量的是「在开发者选定的 20 组配对上的类型一致率」，**不是** §9.1 要求的「节点抽取 + 先修边抽取」的一致率。
   - AC4 自身的 `check`（「标注同一章 20 个节点」）与该收窄是相容的，故未据此判 FAIL；但 TRACK-02 的 κ 若沿用同一口径，将无法作为 §9.1 金标的可信基线。
   - **建议**：TRACK-02 明确区分「类型 κ」与「节点/边抽取 κ」，后者需两人各自独立列节点与前置。
   - **需裁决方**：项目负责人 / TRACK-02 owner。

4. **§9.4 的形态预期与实际样本形态大面积偏离（本轮未据此判 FAIL）**
   - §9.4 表格期望 8 门中 7 门为 PPTX、1 门为扫描 PDF；实际入库 2 门 PPTX + 6 门 PDF，扫描件由「数据结构」而非「中国近现代史」承担。
   - 8 门全部在 `manifest.specDeviation` 里自述了偏离原因，披露是诚实的；AC1–AC4 也未把「形态符合 §9.4」列入判定标准，故不判 FAIL。
   - 但 §9.4 的验证目的（「算法步骤能否生成流程图」「公式抽取与口语化读法」「纯图片页的 VLM 图注质量」「图表类课件能否生成 compare」）在当前样本形态下**多数无法被验证**：线代是 PDF 笔记（公式在 PDF 里，不是 PPTX 公式对象）、生理学是 PDF（不是「大量截图与解剖图」的 PPTX）、微观是 PDF（不是 PPTX 图表）。
   - **需裁决方**：项目负责人（是否接受形态降级，或补 PPTX 形态样本）。

5. **§9.1 主金标要求「PPTX 与 PDF 各一份」用于验证解析等价性**
   - 当前计网样本只有 PPTX（144 页），无配套 PDF；且它是「第 1 章 概述」，而 §9.1 要求「6–8 章，120–180 页」。
   - TRACK-01 的 summary 只提 8 门样本，未提主金标，故不判 FAIL；但 TRACK-02 的 `dependsOn: ["TRACK-01"]`，若主金标要 PPTX+PDF 双份，TRACK-01 应补齐。
   - **需裁决方**：项目负责人 / TRACK-02 owner。

## 九、结论摘要

TRACK-01 **不能进下一阶段**：AC2（8/8 ≤5 MB + LibreOffice 可打开）与 AC3（manifest 特征与人工清点一致）通过，但 **AC1 与 AC4 判 FAIL**。AC1 的问题在授权核实——OpenStax 两份样本的 license.md 未披露「仅限非商业 + 衍生同许可 + 图片为 CC BY-NC-SA」以及「未经书面许可不得被 LLM/生成式 AI 摄取」，后者与 ExamGraph 的产品形态直接冲突，必须由负责人裁决（申请许可 / 换样本 / 降级为纯解析验证）；另有两处改动声明与文件事实不符（法理学 Producer、生理学抽页区间）。AC4 的 κ = 0.8980 数值可复现且达标，但「第二人独立标注」缺乏可核验凭据，且交付的规范里空白表单已被预填答案、时间线不支持「先规范后标注」——需补独立凭据并把附录 A 恢复为空白表单后开 round 2。开发方另需处理 manifest `imageBlocks` 语义与 §9.4「图片块数」的 7.6 倍偏差，否则 PARSE-03 会踩坑。
