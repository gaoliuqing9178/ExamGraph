# 验收报告 · TRACK-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | TRACK-01 |
| feature_title | 选定 8 门跨学科样本课程（含 PPTX/PDF/扫描件/公式/纯图），核对授权并入库为测试夹具；同时定稿标注规范。 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-08 / T1** |
| 报告生成时间 | 2026-12-08 18:20 |
| 代码基线 | `982d301`（TRACK-01 全部改动仍在未提交工作区：`data/fixtures/**`、`docs/annotation-guide.md`、`scripts/track01-*.ts`、`package.json`，以及**对 `feature_list.json` / `qa_template.md` / `AGENTS.md` / `docs/handoff.md` / `qa_reports/INDEX.md` 的修改**） |
| 验收方 | qa-track-01-round2（独立子代理） |
| 判定 | **PASS** |

> 本轮按 `feature_list.json` **当前**的 5 条 AC 判定（round 1 之后原 AC4 被拆为 AC4 + AC5）。
> 该拆分与新增的 `qa_template.md` §3.5 均为**未提交工作区内的改动**，由开发侧写入；
> `qa_reports/INDEX.md` 记为「负责人裁决」。派工单指示「以该文件当前内容为准」，故本报告照此判定，
> 但该事实本身列为发现项（见第八节 Q1）。

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 8 目录各含 1 份课件 + `license.md`；授权与来源经**独立联网核实**（3 个 Project Gutenberg 条目 + GitHub API + PG License/ToU 关键词扫描）全部属实；round 1 的 4 处不准确（OpenStax AI 条款 ×2、法理学 Producer、生理学抽页区间）均已消除 |
| AC2 | PASS | 8/8 课件 ≤ 5 MB（最大 4,846,772 B = 4.62 MiB）；`soffice --headless --convert-to pdf` 8/8 退出码 0 且产出非空 PDF |
| AC3 | PASS | 抽 3 门（计网 / 概率 / 生理学）核对页数与备注数全部一致；另对全部 8 门做了页数 / 图片块数 / media 文件数 / 文本层交叉核对，无一处偏差 |
| AC4 | PASS | 规范 §3 §5 §6 §7 §8 五节齐备且内容可判；`pnpm track01:kappa` 输出 p₀ = 0.9500 / pₑ = 0.5100 / κ = 0.8980 与 20 行标签对照表；附录 A 已恢复为空白表单 |
| AC5 | PASS | κ = 0.8980 ≥ 0.70（验收方用独立脚本重算，非复用仓库脚本输出）；凭据章节含声明人（项目负责人 = 标注者 B ≠ 开发 Agent）、声明日期 2026-12-08、含「未打开 `data/fixtures/annotation/track01-annotator-a.json`」的声明原文；结果文件已移出规范文档 |

> 总判定规则：5 条 AC 全 PASS + 附加检查全过 → `PASS`。
> **AC5 的 PASS 建立在「凭据齐备 + 声明人 ≠ 开发 Agent」这一 `qa_template.md` §3.5 口径上**；
> 声明本身的真实性我无法独立核验（见第三节「AC5 的判定边界」与第八节 Q2），这一点必须由父 Agent 知悉。

## 三、通过 / 失败原因

全部 AC 达成。以下逐条记录**判定依据**与**我核实到什么程度**（含无法核验的部分）。

### AC1 · 8 份样本与授权文件齐备

- 结构：8 个课程目录（`computer-networks` / `data-structures` / `jurisprudence` / `linear-algebra` / `microeconomics` / `modern-history` / `physiology` / `probability`）各含 1 份课件 + 1 份 `license.md`，无缺漏、无残留的旧 OpenStax 文件（`demand-and-supply-ch3.pdf` / `human-body-ch1.pdf` 已从磁盘消失）。
- round 1 的 4 个 F 项复核：
  - **F1/F2（OpenStax「禁止 LLM/生成式 AI 摄取」+ CC BY-NC-SA 图片）**：两门课已**整体换源**为 Project Gutenberg 公有领域书（Fetter 1904 / Blaisdell 1897）。我独立抓取 PG License 全文页与 Terms of Use 页做关键词扫描，`machine learning` / `artificial intelligence` / `generative` / `large language` / `training of` / `noncommercial` **命中数均为 0**；ToU 限制的是「网站自动化访问 / 深链 / 商标」，不限制内容使用 —— 与新 `license.md` 的表述一致。
  - **F3（法理学 Producer 与声明矛盾）**：`license.md:9` 已改为「无头 Chrome（Chromium，`--headless=new --print-to-pdf`；PDF `Producer` 为 `Skia/PDF`）」，实测 3 份 Gutenberg 派生 PDF 的 `Producer` 全部是 `Skia/PDF m158` —— 声明与产物一致。
  - **F4（生理学抽页区间与实际页数矛盾）**：样本已换源；新声明「第 V–VIII 章」经实测成立（PDF 内 `Chapter V.` / `VI.` / `VII.` / `VIII.` 各出现，`Chapter IX.` 不存在）。
- 独立核实的来源事实（联网）：Gutenberg #40077 / #10453 / #32168 的作者、书名、`Copyright: Public domain in the USA.` 全部与 `license.md` 一致；`andream7/cuit_sharing` 的 `license.spdx_id = "MIT"`、`Copyright (c) 2020 andream7` 与 5 份 MIT `license.md` 一致；3 份「原样复制」样本的**字节数与上游完全相等**（计网 2,266,482 / 线代 3,189,184 / 近代史 335,406）；概率论上游 `.ppt` 为 1,880,576 B（= 声明的 1,836 KB）且本地 `.pptx` 的 `docProps/app.xml` 为 `LibreOffice/7.4.7.2$Linux_X86_64`（与「用容器 LibreOffice 转换」的声明一致）；数据结构上游 `数据结构历年题.pdf` 为 18,968,074 B（= 声明的 18,524 KB）。
- 声明中的可核验细节我逐条抽验并全部属实：章节范围（微观 ch 4–19 共 16 个 `CHAPTER n` 标题齐全；生理 ch V–VIII）、插图数（6 / 51）、指定页的图（微观 p10 确为标注 `Buyers' Demand Curve` / `Sellers' Supply Curve` 的坐标图；生理 p7 确为 `Fig. 45.—Graphic Chart of the Composition of Food Materials.` 的真实图表，二者均已渲染位图肉眼核验，非破图占位）、「容器内 LibreOffice 缺 HTML 导入过滤器」（实测最小 HTML 也报 `source file could not be loaded`）。
- **无法独立核验的次要声明（不构成 FAIL，见第八节 Q5）**：数据结构上游「26 页」；生理学「整书 386 页 / 10.5 MB」（PG 页面列出的 HTML zip 为 6.0 MB，10.5 MB 的口径未说明）；微观「整书共 31 章以上」。

### AC2 · ≤ 5 MB 且可被 LibreOffice 打开

8/8 课件字节数最大 4,846,772 B（4.62 MiB），无论按 5 MiB（5,242,880）还是 5 MB（5,000,000）口径均达标；`soffice --headless --convert-to pdf` 逐份执行，8/8 `exit=0` 且产出非空 PDF。

### AC3 · manifest 声明的特征与人工清点一致

抽 3 门（计网 / 概率 / 生理学）核对页数与备注数：计网 144 页 / 112 备注页、概率 39 页 / 3 备注页、生理学 108 页（PDF 无备注概念）—— 与 manifest 完全一致。另对全部 8 门交叉核对 `pages` / `imageBlocks` / `mediaFiles` / `hasTextLayer`，8 门 32 项特征无一偏差（含 round 1 提出的 `imageBlocks` 语义问题：manifest 已把 PPTX 的 `imageBlocks` 改为「幻灯片内 `<a:blip>` 引用数」并新增 `mediaFiles`，实测计网 107 / 14、概率 101 / 96，与新定义吻合）。

### AC4 · 标注规范完备且机器可判

`docs/annotation-guide.md` 的 §3（hard/soft/related 判定边界：判定表 + 判定三问 + 5 条边界裁决口径，含 round 1 仲裁后补入的「概念来源 vs 计算技巧」）、§5（双人标注流程 5 步）、§6（κ 公式 + 阈值 0.70 + 「必须给出 p₀ / pₑ / κ 与 20 行对照表」）、§7（分歧仲裁与修订规则）、§8（禁止事项 4 条）五节齐备。`pnpm track01:kappa` 实测输出 p₀ = 0.9500、pₑ = 0.5100、κ = 0.8980 与 20 行标签对照表，且脚本对「20 行一一对应」与「κ < 0.70 退出码非 0」都有守卫。round 1 的 F2（附录 A 被预填答案）已修复：附录 A 20 行的「标注者 B」列与「依据」列**全部为空**，结果与 κ 已移至 `data/fixtures/annotation/track01-round1-result.md`。

### AC5 · 第二人独立标注 κ ≥ 0.70（人工凭据 AC）

- κ：验收方**另写独立计算逻辑**（不调用仓库脚本）从两份 JSON 重算，得 `c=19/20  p0=0.9500  pe=0.5100  kappa=0.8980`，与仓库脚本一致，≥ 0.70。
- 取材有效性（AC5 要求「同一章」）：规范声明「第二章 矩阵（笔记 P8–P19）」，实测印刷 P8 = PDF p20（`2.1 矩阵概念`）、印刷 P19 = PDF p48（`2.7 矩阵的秩（二）`）、印刷 P20 = PDF p51（`3.1`）即第三章起点 —— 章节边界成立；18 个被检索的节点术语在该章（PDF p20–p48）内全部命中（「方阵的幂」原文作「幂运算：Ak = AA…」，属合理命名）。
- 凭据（`data/fixtures/annotation/track01-round1-result.md` §4.1）：声明人 = 项目负责人（即本轮标注者 B，≠ 标注者 A = 开发 Agent）；声明日期 2026-12-08；声明原文含「未打开`data/fixtures/annotation/track01-annotator-a.json`」；结果文件在规范文档之外单独存档且规范保持空白表单 —— `qa_template.md` §3.5 的四项硬要求全部满足。
- **AC5 的判定边界（必须让父 Agent 看到）**：
  1. 该声明的**载体**是开发 Agent 写入的文件，文件自述「开发 Agent 原文抄录，未改写」。我**无法**独立核验负责人是否真的说过这句话；`qa_template.md` §3.5 亦禁止我用 mtime / git 历史等间接证据去推断独立性，故我既未据此加码 PASS，也未据此判 FAIL。
  2. 声明人只以**角色**（「项目负责人」）标识，没有姓名。
  3. 结果文件自述：A 的结果文件在 B 完成标注前**已存在于同一工作区**，规范 §8 第 1 条「B 不得阅读 A 的结果」在本轮**无法由工具强制执行**，只能靠自律。
  4. round 1 的 F3（时间线不支持「先规范后标注」）在结果文件 §4 中被如实披露为已知局限，未被掩盖。
  - 结论：按 §3.5「凭据齐备且声明人 ≠ 开发 Agent → PASS」判 **PASS**；上述 4 点作为**残余风险**移交父 Agent（若要求更强凭据，见第八节 Q2）。

## 四、复现步骤

```powershell
# 环境：Windows 11 + PowerShell 7；Node 22 / pnpm 9；docker compose 三服务 healthy
cd H:\ExamGraph
docker compose ps          # examgraph-libreoffice / -postgres / -silo 三个 healthy

# ── AC1 结构：8 目录各含课件 + license.md ────────────────────────────────
bash -c "ls -la data/fixtures/pptx/*/"

# ── AC1 授权独立核实（联网）──────────────────────────────────────────────
#   https://www.gutenberg.org/ebooks/40077      （Fetter，Public domain in the USA.）
#   https://www.gutenberg.org/ebooks/10453      （Blaisdell，Public domain in the USA.）
#   https://www.gutenberg.org/ebooks/32168      （Pound，Public domain in the USA.）
#   https://www.gutenberg.org/policy/license.html       （关键词扫描：AI/ML/noncommercial 命中 0）
#   https://www.gutenberg.org/policy/terms_of_use.html  （仅限制网站自动化访问/深链/商标）
#   https://api.github.com/repos/andream7/cuit_sharing/license   （spdx_id = MIT）
#   https://api.github.com/repos/andream7/cuit_sharing/contents/<各课程目录>  （上游字节数）

# ── AC1 声明与产物一致性（Producer / 章节范围 / 指定页插图）───────────────
docker compose exec -T libreoffice sh -lc 'for f in /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /fixtures/physiology/practical-physiology-ch5-8.pdf /fixtures/jurisprudence/philosophy-of-law.pdf; do echo -n "$f -> "; pdfinfo "$f" | grep -E "^Producer"; done'
docker compose exec -T libreoffice sh -lc 'pdftotext /fixtures/microeconomics/principles-of-economics-ch4-19.pdf - 2>/dev/null | grep -oE "^CHAPTER [0-9]+" | sort -t" " -k2 -n | uniq -c'
docker compose exec -T libreoffice sh -lc 'pdftotext /fixtures/physiology/practical-physiology-ch5-8.pdf - 2>/dev/null | grep -oE "Chapter [IVXL]+\." | sort | uniq -c'
docker compose exec -T libreoffice sh -lc 'pdftoppm -f 10 -l 10 -r 90 -png /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /tmp/qa2/micro_p; pdftoppm -f 7 -l 7 -r 90 -png /fixtures/physiology/practical-physiology-ch5-8.pdf /tmp/qa2/phys_p'
docker cp examgraph-libreoffice:/tmp/qa2/micro_p-10.png "$env:TEMP\qa2_micro_p10.png"
docker cp examgraph-libreoffice:/tmp/qa2/phys_p-007.png "$env:TEMP\qa2_phys_p07.png"
docker compose exec -T libreoffice sh -lc 'printf "<html><body><h1>qa</h1></body></html>" > /tmp/qa2/min.html; soffice --headless --norestore -env:UserInstallation=file:///tmp/qa2/p2 --convert-to pdf /tmp/qa2/min.html --outdir /tmp/qa2'

# ── AC2：≤5 MB + LibreOffice 逐份转换 ────────────────────────────────────
Get-ChildItem data/fixtures/pptx/*/* -File | Where-Object { $_.Extension -ne '.md' } | Select-Object @{n='MiB';e={[math]::Round($_.Length/1MB,3)}}, @{n='Bytes';e={$_.Length}}, Name | Sort-Object Bytes -Descending | Format-Table -AutoSize
docker compose exec -T libreoffice sh -lc 'set -u; rm -rf /tmp/qa2; mkdir -p /tmp/qa2; for f in /fixtures/computer-networks/01-overview.pptx /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/linear-algebra/notes.pdf /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/physiology/practical-physiology-ch5-8.pdf /fixtures/probability/lecture-1-4-classical-model.pptx; do b=$(basename "$f"); echo "=== $b ==="; rm -rf /tmp/qa2/p; soffice --headless --norestore -env:UserInstallation=file:///tmp/qa2/p --convert-to pdf "$f" --outdir /tmp/qa2 >/tmp/qa2/log 2>&1; echo "exit=$?"; cat /tmp/qa2/log; ls -l "/tmp/qa2/${b%.*}.pdf" 2>&1; done'

# ── AC3：抽 3 门核对页数 / 备注数（PPTX 用 zip 条目 + a:blip 计数，PDF 用 pdfinfo）──
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($f in @('data/fixtures/pptx/computer-networks/01-overview.pptx','data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx')) {
  $z = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $f))
  $slides = @($z.Entries | Where-Object { $_.FullName -match '^ppt/slides/slide\d+\.xml$' })
  $notes  = @($z.Entries | Where-Object { $_.FullName -match '^ppt/notesSlides/notesSlide\d+\.xml$' })
  $media  = @($z.Entries | Where-Object { $_.FullName -match '^ppt/media/' })
  $mediaImg = @($media | Where-Object { $_.FullName -match '\.(png|jpe?g|gif|emf|wmf|bmp|tiff?)$' })
  $blip = 0
  foreach ($e in $slides) { $sr = New-Object System.IO.StreamReader($e.Open()); $blip += ([regex]::Matches($sr.ReadToEnd(),'<a:blip')).Count; $sr.Close() }
  Write-Output "=== $f ==="; Write-Output ("slides       = " + $slides.Count); Write-Output ("notesSlides  = " + $notes.Count); Write-Output ("a:blip refs  = " + $blip); Write-Output ("ppt/media    = " + $media.Count + "  (image ext = " + $mediaImg.Count + ")")
  $z.Dispose()
}
docker compose exec -T libreoffice sh -lc 'for f in /fixtures/linear-algebra/notes.pdf /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /fixtures/physiology/practical-physiology-ch5-8.pdf; do echo "=== $f ==="; pdfinfo "$f" | grep -E "^(Pages|Page size|Producer)"; echo -n "pdfimages -list rows: "; pdfimages -list "$f" 2>/dev/null | tail -n +3 | wc -l; echo -n "pdftotext chars: "; pdftotext "$f" - 2>/dev/null | wc -c; echo -n "pdftotext chars (no formfeed/space): "; pdftotext "$f" - 2>/dev/null | tr -d "\f\n\r " | wc -c; done'

# ── AC4：五节齐备 + 空白表单 + 脚本输出 ─────────────────────────────────
#   Grep pattern: ^##   path: h:\ExamGraph\docs\annotation-guide.md
#   Grep pattern: ^\| [0-9]+ \|   path: h:\ExamGraph\docs\annotation-guide.md
pnpm track01:kappa

# ── AC5：独立重算 κ + 凭据章节 + 取材章节边界 ────────────────────────────
$js = @'
const fs = require("fs");
const A = JSON.parse(fs.readFileSync("data/fixtures/annotation/track01-annotator-a.json","utf8")).labels;
const B = JSON.parse(fs.readFileSync("data/fixtures/annotation/track01-annotator-b.json","utf8")).labels;
let same = 0, pairMismatch = 0;
for (let i = 0; i < A.length; i++) {
  if (A[i].id !== B[i].id || A[i].target !== B[i].target || A[i].prerequisite !== B[i].prerequisite) pairMismatch++;
  if (A[i].label === B[i].label) same++; else console.log("  disagree #" + A[i].id + "  A=" + A[i].label + "  B=" + B[i].label);
}
const n = A.length, p0 = same / n; let pe = 0;
for (const k of ["hard","soft","related"]) { const pa = A.filter(r => r.label === k).length / n, pb = B.filter(r => r.label === k).length / n; pe += pa * pb; console.log("  " + k + "  pA=" + pa.toFixed(3) + "  pB=" + pb.toFixed(3)); }
const kappa = (p0 - pe) / (1 - pe);
console.log("pair mismatches = " + pairMismatch);
console.log("c=" + same + "/" + n + "  p0=" + p0.toFixed(4) + "  pe=" + pe.toFixed(4) + "  kappa=" + kappa.toFixed(4));
console.log("kappa >= 0.70 ? " + (kappa >= 0.7));
'@
node -e $js
#   Grep pattern: 声明人|声明来源|声明原文|未打开|声明日期   path: h:\ExamGraph\data\fixtures\annotation\track01-round1-result.md
docker compose exec -T libreoffice sh -lc 'for p in 19 20 21 47 48 49 50 51; do t=$(pdftotext -f $p -l $p /fixtures/linear-algebra/notes.pdf - 2>/dev/null | tr -d "\r"); lbl=$(echo "$t" | grep -oE "^P[0-9]+" | head -1); sec=$(echo "$t" | grep -oE "[0-9]+\.[0-9]+ [^ ]+" | head -2 | tr "\n" ";"); echo "pdf_p$p printed=$lbl sections=$sec"; done'

# ── 附加检查 ────────────────────────────────────────────────────────────
pnpm verify
git status --porcelain
git diff --stat
```

**复现稳定性**：AC1–AC4 的本地部分**每次必现**（纯本地文件 + 容器内 poppler/LibreOffice）；AC1 的联网部分依赖 Gutenberg / GitHub 当前页面（2026-12-08 抓取）；AC5 的 κ 计算每次必现，凭据为静态文本。

**最小复现数据**：`data/fixtures/pptx/`（8 门样本 + `manifest.json`）、`data/fixtures/annotation/`（两份 JSON + `track01-round1-result.md`）、`docs/annotation-guide.md`、`scripts/track01-{kappa.ts,manifest.test.ts}`（均在未提交工作区）。

## 五、解决方案

本轮无 FAIL 项，故无强制修复。以下为**建议处理项**（不阻断 TRACK-01 归档，但会影响后续 feature）：

1. **`feature_list.json` / `qa_template.md` 的改动尚未提交，且属规格/判定规则变更**（第八节 Q1）
   - 改动文件：`feature_list.json`（AC4 拆为 AC4 + AC5）、`qa_template.md`（新增 §3.5 与 §3.2 一行）
   - 建议：把这两处改动单独成一个 commit（message 形如 `TRACK-01: 按负责人裁决拆分 AC4/AC5 并新增 qa_template §3.5`），与样本/规范的实现 commit 分开，便于追溯「判定口径何时、为何改变」。
   - 回归风险：无（纯文档）。
   - 需复跑的 AC：无。

2. **AC5 凭据的强度**（第八节 Q2）
   - 改动文件：`data/fixtures/annotation/track01-round1-result.md` §4.1
   - 建议（可选）：补「声明人姓名」；若要真正消除「A 的结果与 B 同处一个工作区」这一结构性缺陷，按结果文件 §4 已写明的改进方向执行 —— A 的结果在 B 完成前置于仓库之外（临时目录），B 提交后由脚本合并入库。
   - 回归风险：需重跑 `pnpm track01:kappa`（数据不变则 κ 不变）。
   - 需复跑的 AC：AC5（若采纳）。

3. **标注脚本/JSON 里的 AC 编号已过期**（P3，第八节 Q4）
   - 改动文件：`scripts/track01-kappa.ts:2,50`、`data/fixtures/annotation/track01-annotator-{a,b}.json:3`、`docs/annotation-guide.md:42`
   - 改动内容：κ 现属 AC5，把 `AC4` 字样改为 `AC4/AC5`（脚本被两条 AC 共用）。
   - 回归风险：无（仅注释/元数据字段）。

4. **`docs/handoff.md` 的「所有守卫都做过变异测试」缺少证据**（第八节 Q6）
   - 建议：开发方对 `scripts/track01-manifest.test.ts` 补一次变异测试并在日报留证（验收方被禁止改源码，无法自行执行）。
   - 需复跑的 AC：无（不属任何 AC）。

**验收复跑清单**：本轮无 FAIL，无需复跑。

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
-rwxrwxrwx 1 lx8nb lx8nb    2685 Dec  8 15:39 license.md
-rwxrwxrwx 1 lx8nb lx8nb 1990334 Dec  8 15:17 philosophy-of-law.pdf

data/fixtures/pptx/linear-algebra/:
total 3120
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 14:36 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb    2537 Dec  8 14:36 license.md
-rwxrwxrwx 1 lx8nb lx8nb 3189184 Dec  8 14:31 notes.pdf

data/fixtures/pptx/microeconomics/:
total 1588
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 17:53 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb    4404 Dec  8 17:56 license.md
-rwxrwxrwx 1 lx8nb lx8nb 1615975 Dec  8 17:50 principles-of-economics-ch4-19.pdf

data/fixtures/pptx/modern-history/:
total 332
drwxrwxrwx 1 lx8nb lx8nb   4096 Dec  8 15:13 .
drwxrwxrwx 1 lx8nb lx8nb   4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb   2919 Dec  8 15:13 license.md
-rwxrwxrwx 1 lx8nb lx8nb  335406 Dec  8 15:05 outline-notes.pdf

data/fixtures/pptx/physiology/:
total 3416
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 17:53 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rwxrwxrwx 1 lx8nb lx8nb    4706 Dec  8 17:56 license.md
-rwxrwxrwx 1 lx8nb lx8nb 3486273 Dec  8 17:50 practical-physiology-ch5-8.pdf

data/fixtures/pptx/probability/:
total 1028
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 14:36 .
drwxrwxrwx 1 lx8nb lx8nb    4096 Dec  8 15:18 ..
-rw-r--r-- 1 root  root  1045253 Dec  8 14:31 lecture-1-4-classical-model.pptx
-rwxrwxrwx 1 lx8nb lx8nb    2512 Dec  8 14:36 license.md
```

**执行命令**（授权来源独立核实 · 微观经济学）

```text
WebFetch https://www.gutenberg.org/ebooks/40077
```

**真实输出**（节选，原文）

```text
| Author | [Fetter, Frank A. (Frank Albert), 1863-1949](https://www.gutenberg.org/ebooks/author/4262) |
| Title | The Principles of Economics, with Applications to Practical Problems |
| eBook-No. | 40077 |
| Release Date | Jun 24, 2012 |
| Copyright | Public domain in the USA. |
```

**执行命令**（授权来源独立核实 · 生理学）

```text
WebFetch https://www.gutenberg.org/ebooks/10453
```

**真实输出**（节选，原文）

```text
| Author | [Blaisdell, Albert F. (Albert Franklin), 1847-1927](https://www.gutenberg.org/ebooks/author/3542) |
| Title | A Practical Physiology: A Text-Book for Higher Schools |
| Contents | Introduction -- The bones -- The muscles -- Physical exercise -- Food and drink -- Digestion -- The blood and its circulation -- Respiration -- The skin and the kidneys -- The nervous system -- The special sense -- The throat and the voice -- Accidents and emergencies -- In sickness and in health -- Experimental work in physiology. |
| eBook-No. | 10453 |
| Copyright | Public domain in the USA. |
```

**执行命令**（授权来源独立核实 · 法理学）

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

**执行命令**（授权来源独立核实 · 5 门 MIT 样本的上游仓库）

```text
WebFetch https://api.github.com/repos/andream7/cuit_sharing/license
```

**真实输出**（节选，原文）

```text
  "name": "LICENSE",
  "path": "LICENSE",
  "size": 1065,
  "license": {
    "key": "mit",
    "name": "MIT License",
    "spdx_id": "MIT",
    "url": "https://api.github.com/licenses/mit",
    "node_id": "MDc6TGljZW5zZTEz"
  }
```

（同一响应 `content` 字段 base64 解码首行为 `MIT License` / `Copyright (c) 2020 andream7`，与 5 份 `license.md` 的声明一致。）

**执行命令**（上游字节数核对）

```text
WebFetch https://api.github.com/repos/andream7/cuit_sharing/contents/计算机网络/网络空间安全学院计算机网络C PPT
WebFetch https://api.github.com/repos/andream7/cuit_sharing/contents/数据结构/一堆卷子
WebFetch https://api.github.com/repos/andream7/cuit_sharing/contents/线性代数
WebFetch https://api.github.com/repos/andream7/cuit_sharing/contents/概率论/C/课件
WebFetch https://api.github.com/repos/andream7/cuit_sharing/contents/近代史
```

**真实输出**（节选，原文）

```text
"name": "01概述.pptx",  "path": "计算机网络/网络空间安全学院计算机网络C PPT/01概述.pptx",  "size": 2266482
"name": "数据结构历年题.pdf",  "path": "数据结构/一堆卷子/数据结构历年题.pdf",  "size": 18968074
"name": "线性代数笔记.pdf",  "path": "线性代数/线性代数笔记.pdf",  "size": 3189184
"name": "1-4古典概率模型.ppt",  "path": "概率论/C/课件/1-4古典概率模型.ppt",  "size": 1880576
"name": "中国近代史纲要知识点_20220604181235 (1).pdf",  "path": "近代史/中国近代史纲要知识点_20220604181235 (1).pdf",  "size": 335406
```

（本地实测：计网 2,266,482 / 线代 3,189,184 / 近代史 335,406 —— 与上游**完全相等**，证实「原样复制」；概率论本地为转换后的 `.pptx` 1,045,253；数据结构本地为 6 页抽页 4,846,772。）

**执行命令**（round 1 的 P0 项复核 · Project Gutenberg License 关键词扫描）

```text
WebFetch https://www.gutenberg.org/policy/license.html
Grep pattern: noncommercial                                                          -> No matches found
Grep pattern: machine learning|artificial intelligence|generative|large language|training of  -> No matches found
```

**真实输出**（Terms of Use 关键条款，原文）

```text
**This website is intended for human users only.**  Any perceived use of automated tools to access this website will result in a temporary or permanent block of your IP address.
...
What you are allowed to do with our eBooks once you download them: See: [the Project Gutenberg License](https://www.gutenberg.org/policy/license.html) and the [Permission How-To](https://www.gutenberg.org/policy/permission.html).
```

**执行命令**（round 1 的 F3 复核 · Producer 与声明一致性）

```bash
docker compose exec -T libreoffice sh -lc 'for f in /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /fixtures/physiology/practical-physiology-ch5-8.pdf /fixtures/jurisprudence/philosophy-of-law.pdf; do echo -n "$f -> "; pdfinfo "$f" | grep -E "^Producer"; done'
```

**真实输出**

```text
=== Producer of the 3 Gutenberg-derived samples (license.md claims headless Chrome / Skia) ===
/fixtures/microeconomics/principles-of-economics-ch4-19.pdf -> Producer:        Skia/PDF m158
/fixtures/physiology/practical-physiology-ch5-8.pdf -> Producer:        Skia/PDF m158
/fixtures/jurisprudence/philosophy-of-law.pdf -> Producer:        Skia/PDF m158
```

**执行命令**（round 1 的 F4 复核 · 声明的章节范围）

```bash
docker compose exec -T libreoffice sh -lc 'pdftotext /fixtures/microeconomics/principles-of-economics-ch4-19.pdf - 2>/dev/null | grep -oE "^CHAPTER [0-9]+" | sort -t" " -k2 -n | uniq -c; echo "--- CHAPTER 13 任意位置出现次数:"; pdftotext /fixtures/microeconomics/principles-of-economics-ch4-19.pdf - 2>/dev/null | grep -c "CHAPTER 13"'
docker compose exec -T libreoffice sh -lc 'pdftotext /fixtures/physiology/practical-physiology-ch5-8.pdf - 2>/dev/null | grep -oE "Chapter [IVXL]+\." | sort | uniq -c'
```

**真实输出**

```text
=== microeconomics: CHAPTER <n> headings (count) ===
      1 CHAPTER 4
      1 CHAPTER 5
      1 CHAPTER 6
      1 CHAPTER 7
      1 CHAPTER 8
      1 CHAPTER 9
      1 CHAPTER 10
      1 CHAPTER 11
      1 CHAPTER 12
      1 CHAPTER 14
      1 CHAPTER 15
      1 CHAPTER 16
      1 CHAPTER 17
      1 CHAPTER 18
      1 CHAPTER 19
--- CHAPTER 13 任意位置出现次数:
1
```

（`CHAPTER 13` 因行首为换页符未被 `^CHAPTER` 命中，但在全文中出现 1 次 —— 第 4–19 章共 16 章齐全，与 `license.md` 声明一致。）

```text
=== physiology: Chapter <roman>. headings ===
      1 Chapter V.
      1 Chapter VI.
      2 Chapter VII.
      3 Chapter VIII.
      1 Chapter XII.
      1 Chapter XV.
```

（`Chapter V.`–`VIII.` 为章标题；`XII.` / `XV.` 是正文交叉引用；**无 `Chapter IX.`** —— 与「第 V–VIII 章，止于第 IX 章之前」一致。）

**执行命令**（`license.md` 中「已用 pdftoppm 渲染肉眼核验」的独立复核）

```bash
docker compose exec -T libreoffice sh -lc 'pdftoppm -f 10 -l 10 -r 90 -png /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /tmp/qa2/micro_p; pdftoppm -f 7 -l 7 -r 90 -png /fixtures/physiology/practical-physiology-ch5-8.pdf /tmp/qa2/phys_p; ls -l /tmp/qa2/*.png'
docker cp examgraph-libreoffice:/tmp/qa2/micro_p-10.png "$env:TEMP\qa2_micro_p10.png"
docker cp examgraph-libreoffice:/tmp/qa2/phys_p-007.png "$env:TEMP\qa2_phys_p07.png"
```

**真实输出**

```text
-rw-r--r-- 1 root root 197184 Dec  8 10:09 /tmp/qa2/micro_p-10.png
-rw-r--r-- 1 root root 467152 Dec  8 10:09 /tmp/qa2/phys_p-007.png

Name              Length
----              ------
qa2_micro_p10.png 197184
qa2_phys_p07.png  467152
```

（两张位图由验收方逐张查看：微观 p10 是标注 `Buyers' Demand Curve` / `Sellers' Supply Curve` 的坐标图、页脚 `[Pg 36]`；生理 p7 是 `Fig. 45.—Graphic Chart of the Composition of Food Materials.` 的真实条形图表。均正常渲染，非破图占位 —— 与 `license.md` 的表述一致。）

**执行命令**（`license.md` 中「容器 LibreOffice 缺 HTML 导入过滤器」的独立复核）

```bash
docker compose exec -T libreoffice sh -lc 'printf "<html><body><h1>qa</h1><p>hello</p></body></html>" > /tmp/qa2/min.html; rm -rf /tmp/qa2/p2; soffice --headless --norestore -env:UserInstallation=file:///tmp/qa2/p2 --convert-to pdf /tmp/qa2/min.html --outdir /tmp/qa2 2>&1; echo "exit=$?"; ls -l /tmp/qa2/min.pdf 2>&1'
```

**真实输出**

```text
Warning: failed to launch javaldx - java may not function correctly
Error: source file could not be loaded
exit=0
ls: cannot access '/tmp/qa2/min.pdf': No such file or directory
```

**执行命令**（概率论「用容器 LibreOffice 把 .ppt 转 .pptx」的独立复核）

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path 'data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx'))
$e = $z.Entries | Where-Object { $_.FullName -eq 'docProps/app.xml' }
$sr = New-Object System.IO.StreamReader($e.Open()); $sr.ReadToEnd(); $sr.Close(); $z.Dispose()
```

**真实输出**

```text
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties ...><Template></Template><TotalTime>1641</TotalTime><Application>LibreOffice/7.4.7.2$Linux_X86_64 LibreOffice_project/40$Build-2</Application><AppVersion>15.0000</AppVersion></Properties>
```

**判定**：PASS（结构齐备 ✅；授权与来源经独立核实属实 ✅；round 1 的 4 处不准确全部消除 ✅）

### AC2

**执行命令**

```powershell
cd H:\ExamGraph
Get-ChildItem data/fixtures/pptx/*/* -File | Where-Object { $_.Extension -ne '.md' } | Select-Object @{n='MiB';e={[math]::Round($_.Length/1MB,3)}}, @{n='Bytes';e={$_.Length}}, Name | Sort-Object Bytes -Descending | Format-Table -AutoSize
Write-Output ("5 MiB = " + (5*1024*1024) + " bytes; 5 MB = 5000000 bytes")
```

**真实输出**

```text
 MiB   Bytes Name
 ---   ----- ----
4.62 4846772 exam-papers-p1-6.pdf
3.33 3486273 practical-physiology-ch5-8.pdf
3.04 3189184 notes.pdf
2.16 2266482 01-overview.pptx
1.90 1990334 philosophy-of-law.pdf
1.54 1615975 principles-of-economics-ch4-19.pdf
1.00 1045253 lecture-1-4-classical-model.pptx
0.32  335406 outline-notes.pdf

5 MiB = 5242880 bytes; 5 MB = 5000000 bytes
```

**执行命令**

```bash
docker compose exec -T libreoffice sh -lc 'set -u; rm -rf /tmp/qa2; mkdir -p /tmp/qa2; for f in /fixtures/computer-networks/01-overview.pptx /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/linear-algebra/notes.pdf /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/physiology/practical-physiology-ch5-8.pdf /fixtures/probability/lecture-1-4-classical-model.pptx; do b=$(basename "$f"); echo "=== $b ==="; rm -rf /tmp/qa2/p; soffice --headless --norestore -env:UserInstallation=file:///tmp/qa2/p --convert-to pdf "$f" --outdir /tmp/qa2 >/tmp/qa2/log 2>&1; echo "exit=$?"; cat /tmp/qa2/log; ls -l "/tmp/qa2/${b%.*}.pdf" 2>&1; done'
```

**真实输出**

```text
=== 01-overview.pptx ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/computer-networks/01-overview.pptx -> /tmp/qa2/01-overview.pdf using filter : impress_pdf_Export
-rw-r--r-- 1 root root 1886865 Dec  8 10:03 /tmp/qa2/01-overview.pdf
=== exam-papers-p1-6.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/data-structures/exam-papers-p1-6.pdf -> /tmp/qa2/exam-papers-p1-6.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 2726383 Dec  8 10:03 /tmp/qa2/exam-papers-p1-6.pdf
=== philosophy-of-law.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/jurisprudence/philosophy-of-law.pdf -> /tmp/qa2/philosophy-of-law.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 564790 Dec  8 10:03 /tmp/qa2/philosophy-of-law.pdf
=== notes.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/linear-algebra/notes.pdf -> /tmp/qa2/notes.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 2116559 Dec  8 10:03 /tmp/qa2/notes.pdf
=== principles-of-economics-ch4-19.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/microeconomics/principles-of-economics-ch4-19.pdf -> /tmp/qa2/principles-of-economics-ch4-19.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 1008870 Dec  8 10:03 /tmp/qa2/principles-of-economics-ch4-19.pdf
=== outline-notes.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/modern-history/outline-notes.pdf -> /tmp/qa2/outline-notes.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 465088 Dec  8 10:03 /tmp/qa2/outline-notes.pdf
=== practical-physiology-ch5-8.pdf ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/physiology/practical-physiology-ch5-8.pdf -> /tmp/qa2/practical-physiology-ch5-8.pdf using filter : draw_pdf_Export
-rw-r--r-- 1 root root 2522874 Dec  8 10:03 /tmp/qa2/practical-physiology-ch5-8.pdf
=== lecture-1-4-classical-model.pptx ===
exit=0
Warning: failed to launch javaldx - java may not function correctly
convert /fixtures/probability/lecture-1-4-classical-model.pptx -> /tmp/qa2/lecture-1-4-classical-model.pdf using filter : impress_pdf_Export
-rw-r--r-- 1 root root 849970 Dec  8 10:03 /tmp/qa2/lecture-1-4-classical-model.pdf
```

**判定**：PASS（8/8 退出码 0 且产出非空 PDF；8/8 ≤ 5 MB）

### AC3

**执行命令**（抽 3 门中的 2 门 PPTX：页数 = slide 数，备注数 = notesSlide 数，图片块数 = `<a:blip>` 引用数，mediaFiles = ppt/media 图片文件数）

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($f in @('data/fixtures/pptx/computer-networks/01-overview.pptx','data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx')) {
  $z = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $f))
  $slides = @($z.Entries | Where-Object { $_.FullName -match '^ppt/slides/slide\d+\.xml$' })
  $notes  = @($z.Entries | Where-Object { $_.FullName -match '^ppt/notesSlides/notesSlide\d+\.xml$' })
  $media  = @($z.Entries | Where-Object { $_.FullName -match '^ppt/media/' })
  $mediaImg = @($media | Where-Object { $_.FullName -match '\.(png|jpe?g|gif|emf|wmf|bmp|tiff?)$' })
  $blip = 0
  foreach ($e in $slides) {
    $sr = New-Object System.IO.StreamReader($e.Open())
    $txt = $sr.ReadToEnd(); $sr.Close()
    $blip += ([regex]::Matches($txt,'<a:blip')).Count
  }
  Write-Output "=== $f ==="
  Write-Output ("slides       = " + $slides.Count)
  Write-Output ("notesSlides  = " + $notes.Count)
  Write-Output ("a:blip refs  = " + $blip)
  Write-Output ("ppt/media    = " + $media.Count + "  (image ext = " + $mediaImg.Count + ")")
  $z.Dispose()
}
```

**真实输出**

```text
=== data/fixtures/pptx/computer-networks/01-overview.pptx ===
slides       = 144
notesSlides  = 112
a:blip refs  = 107
ppt/media    = 14  (image ext = 14)
=== data/fixtures/pptx/probability/lecture-1-4-classical-model.pptx ===
slides       = 39
notesSlides  = 3
a:blip refs  = 101
ppt/media    = 100  (image ext = 96)
```

**执行命令**（抽 3 门中的第 3 门 PDF + 另 5 门全量交叉核对）

```bash
docker compose exec -T libreoffice sh -lc 'for f in /fixtures/linear-algebra/notes.pdf /fixtures/data-structures/exam-papers-p1-6.pdf /fixtures/modern-history/outline-notes.pdf /fixtures/jurisprudence/philosophy-of-law.pdf /fixtures/microeconomics/principles-of-economics-ch4-19.pdf /fixtures/physiology/practical-physiology-ch5-8.pdf; do echo "=== $f ==="; pdfinfo "$f" | grep -E "^(Pages|Page size|Producer)"; echo -n "pdfimages -list rows: "; pdfimages -list "$f" 2>/dev/null | tail -n +3 | wc -l; echo -n "pdftotext chars: "; pdftotext "$f" - 2>/dev/null | wc -c; echo -n "pdftotext chars (no formfeed/space): "; pdftotext "$f" - 2>/dev/null | tr -d "\f\n\r " | wc -c; done'
```

**真实输出**

```text
=== /fixtures/linear-algebra/notes.pdf ===
Producer:        Microsoft® Word LTSC
Pages:           116
Page size:       595.32 x 841.92 pts (A4)
pdfimages -list rows: 915
pdftotext chars: 146293
pdftotext chars (no formfeed/space): 118376
=== /fixtures/data-structures/exam-papers-p1-6.pdf ===
Pages:           6
Page size:       595 x 430.38 pts
pdfimages -list rows: 6
pdftotext chars: 6
pdftotext chars (no formfeed/space): 0
=== /fixtures/modern-history/outline-notes.pdf ===
Producer:        
Pages:           18
Page size:       612 x 792 pts (letter)
pdfimages -list rows: 0
pdftotext chars: 25065
pdftotext chars (no formfeed/space): 24143
=== /fixtures/jurisprudence/philosophy-of-law.pdf ===
Producer:        Skia/PDF m158
Pages:           130
Page size:       612 x 792 pts (letter)
pdfimages -list rows: 0
pdftotext chars: 355816
pdftotext chars (no formfeed/space): 296350
=== /fixtures/microeconomics/principles-of-economics-ch4-19.pdf ===
Producer:        Skia/PDF m158
Pages:           92
Page size:       612 x 792 pts (letter)
pdfimages -list rows: 6
pdftotext chars: 292982
pdftotext chars (no formfeed/space): 242045
=== /fixtures/physiology/practical-physiology-ch5-8.pdf ===
Producer:        Skia/PDF m158
Pages:           108
Page size:       612 x 792 pts (letter)
pdfimages -list rows: 51
pdftotext chars: 245863
pdftotext chars (no formfeed/space): 203311
```

**核对结果表**（AC3 evidence 要求）

| 课程 | manifest pages / 实测 | manifest notesPages / 实测 | manifest imageBlocks / 实测 | manifest mediaFiles / 实测 | manifest hasTextLayer / 实测 |
|---|---|---|---|---|---|
| 计算机网络（抽检） | 144 / 144 ✅ | 112 / 112 ✅ | 107 / 107（`<a:blip>`）✅ | 14 / 14 ✅ | true / PPTX 有文本 ✅ |
| 概率论与数理统计（抽检） | 39 / 39 ✅ | 3 / 3 ✅ | 101 / 101（`<a:blip>`）✅ | 96 / 96（100 个 media 减 4 个 WAV）✅ | true / PPTX 有文本 ✅ |
| 生理学（抽检） | 108 / 108 ✅ | 0 / 0（PDF 无备注）✅ | 51 / 51 ✅ | null / — | true / 245,863 字符 ✅ |
| 线性代数 | 116 / 116 ✅ | 0 / 0 ✅ | 915 / 915 ✅ | null / — | true / 146,293 字符 ✅ |
| 数据结构 | 6 / 6 ✅ | 0 / 0 ✅ | 6 / 6 ✅ | null / — | false / 去换页符后 **0** 字符 ✅ |
| 微观经济学 | 92 / 92 ✅ | 0 / 0 ✅ | 6 / 6 ✅ | null / — | true / 292,982 字符 ✅ |
| 法理学 | 130 / 130 ✅ | 0 / 0 ✅ | 0 / 0 ✅ | null / — | true / 355,816 字符 ✅ |
| 中国近现代史 | 18 / 18 ✅ | 0 / 0 ✅ | 0 / 0 ✅ | null / — | true / 25,065 字符 ✅ |

**判定**：PASS（抽 3 门页数与备注数全部一致；另 5 门交叉核对亦无偏差；round 1 提出的 `imageBlocks` 语义偏差已按新定义对齐）

### AC4

**执行命令**（五节齐备 · 逐节核对）

```text
Grep pattern: ^## 
path: h:\ExamGraph\docs\annotation-guide.md
```

**真实输出**

```text
6:## 1. 目的与范围
11:## 2. 标注对象
16:## 3. hard / soft / related 的判定边界
42:## 4. 标注单元（TRACK-01 / AC4）
50:## 5. 双人标注流程
59:## 6. Cohen's κ 计算与阈值
72:## 7. 分歧仲裁与修订规则
79:## 8. 禁止事项
86:## 附录 A · TRACK-01 标注表
121:## 附录 B · 结果存档位置

Found 10 lines
```

（逐节内容已通读：§3 含 hard/soft/related 判定表 + 判定三问 + 5 条边界裁决口径（含「概念来源 vs 计算技巧」）；§5 含 5 步流程与「B 不得打开 A 结果文件」的交付约束；§6 含 κ 公式、阈值 0.70、「必须给出 p₀ / pₑ / κ 与 20 行对照表」；§7 含 κ ≥ 0.70 / < 0.70 两条分支与禁止事后对齐；§8 含 4 条禁止事项。）

**执行命令**（round 1 的 F2 复核 · 附录 A 是否已恢复空白表单）

```text
Grep pattern: ^\| [0-9]+ \|
path: h:\ExamGraph\docs\annotation-guide.md
```

**真实输出**

```text
98:| 1 | 零矩阵 | 矩阵的定义 | | |
99:| 2 | n 阶方阵 | 矩阵的定义 | | |
100:| 3 | 单位阵 | n 阶方阵 | | |
101:| 4 | 矩阵的数乘 | 矩阵的加法 | | |
102:| 5 | 矩阵的乘法 | 矩阵的定义 | | |
103:| 6 | 矩阵可交换 | 矩阵的乘法 | | |
104:| 7 | 方阵的幂 | 矩阵的乘法 | | |
105:| 8 | 与单位阵相乘的性质（AE = EA = A） | 单位阵 | | |
106:| 9 | 矩阵的转置 | 矩阵的乘法 | | |
107:| 10 | 对称矩阵（Aᵀ = A） | 矩阵的转置 | | |
108:| 11 | 反对称矩阵 | 矩阵的转置 | | |
109:| 12 | 分块矩阵的乘法 | 矩阵的乘法 | | |
110:| 13 | 分块矩阵的转置 | 矩阵的转置 | | |
111:| 14 | 方阵的行列式 | n 阶方阵 | | |
112:| 15 | 伴随矩阵 | 行列式按行展开（第一章） | | |
113:| 16 | 伴随矩阵 | 方阵的行列式 | | |
114:| 17 | 用伴随矩阵求逆矩阵 | 伴随矩阵 | | |
115:| 18 | 逆矩阵的定义（AB = BA = E） | 矩阵的乘法 | | |
116:| 19 | 初等方阵 | 初等变换 | | |
117:| 20 | 对角形矩阵 | 数量矩阵 | | |

Found 20 lines
```

（表头 `docs/annotation-guide.md:96` 为 `| # | 目标节点 | 最主要前置节点 | 标注者 B | 依据（可选，一句话） |` —— 第 4、5 列 20 行**全部为空**；答案只存在于 `data/fixtures/annotation/`。）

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

**判定**：PASS（五节齐备 ✅；脚本输出 p₀ / pₑ / κ 三个数与 20 行标签对照表 ✅；附录 A 已恢复空白表单 ✅）

### AC5

**执行命令**（κ —— 验收方独立重算，不复用仓库脚本输出）

```powershell
cd H:\ExamGraph
$js = @'
const fs = require("fs");
const A = JSON.parse(fs.readFileSync("data/fixtures/annotation/track01-annotator-a.json","utf8")).labels;
const B = JSON.parse(fs.readFileSync("data/fixtures/annotation/track01-annotator-b.json","utf8")).labels;
console.log("rows A=" + A.length + "  rows B=" + B.length);
let same = 0, pairMismatch = 0;
for (let i = 0; i < A.length; i++) {
  if (A[i].id !== B[i].id || A[i].target !== B[i].target || A[i].prerequisite !== B[i].prerequisite) pairMismatch++;
  if (A[i].label === B[i].label) same++;
  else console.log("  disagree #" + A[i].id + "  A=" + A[i].label + "  B=" + B[i].label);
}
const cats = ["hard","soft","related"];
const n = A.length;
const p0 = same / n;
let pe = 0;
for (const k of cats) {
  const pa = A.filter(r => r.label === k).length / n;
  const pb = B.filter(r => r.label === k).length / n;
  pe += pa * pb;
  console.log("  " + k + "  pA=" + pa.toFixed(3) + "  pB=" + pb.toFixed(3));
}
const kappa = (p0 - pe) / (1 - pe);
console.log("pair mismatches (id/target/prerequisite) = " + pairMismatch);
console.log("c=" + same + "/" + n + "  p0=" + p0.toFixed(4) + "  pe=" + pe.toFixed(4) + "  kappa=" + kappa.toFixed(4));
console.log("kappa >= 0.70 ? " + (kappa >= 0.7));
'@
node -e $js
```

**真实输出**

```text
rows A=20  rows B=20
  disagree #15  A=hard  B=soft
  hard  pA=0.700  pB=0.650
  soft  pA=0.100  pB=0.150
  related  pA=0.200  pB=0.200
pair mismatches (id/target/prerequisite) = 0
c=19/20  p0=0.9500  pe=0.5100  kappa=0.8980
kappa >= 0.70 ? true
```

**执行命令**（独立性凭据章节）

```text
Grep pattern: 声明人|声明来源|声明原文|未打开|声明日期   (-A 2)
path: h:\ExamGraph\data\fixtures\annotation\track01-round1-result.md
```

**真实输出**

```text
62:- 标注者 B 的独立性凭据：**负责人在本轮对话中声明「标注前未打开 annotator-a.json」**（见 §4.1）。
63-- 后续轮次的改进：A 的结果在 B 完成前置于**仓库之外**（临时目录），B 提交后由脚本合并入库。
64-- 已知局限（验收方 round 1 指出）：本轮无法从文件系统证明「先写规范、后标注」的顺序——
--
70:- **声明人**：项目负责人（即本轮标注者 B）
71-- **声明来源**：2026-12-08 的开发对话中由负责人本人发出的原话（开发 Agent 原文抄录，未改写）
72-- **声明原文**：
73-
74:> 我（负责人）在完成 TRACK-01 round 1 的 20 行标注前，未打开`data/fixtures/annotation/track01-annotator-a.json` ，也未与标注者 A 讨论具体标签。声明日期：2026-12-08。

Found 9 lines
```

（同文件 §1 记录「标注者 A：开发 Agent」「标注者 B：负责人」；`track01-annotator-a.json:5` 为 `开发 Agent（独立标注…）`、`track01-annotator-b.json:5` 为 `负责人（独立标注…）` —— 声明人与开发 Agent 非同一人。）

**执行命令**（取材有效性 · 「同一章」的章节边界）

```bash
docker compose exec -T libreoffice sh -lc 'for p in 19 20 21 47 48 49 50 51; do t=$(pdftotext -f $p -l $p /fixtures/linear-algebra/notes.pdf - 2>/dev/null | tr -d "\r"); lbl=$(echo "$t" | grep -oE "^P[0-9]+" | head -1); sec=$(echo "$t" | grep -oE "[0-9]+\.[0-9]+ [^ ]+" | head -2 | tr "\n" ";"); echo "pdf_p$p printed=$lbl sections=$sec"; done; echo; pdftotext -f 20 -l 48 /fixtures/linear-algebra/notes.pdf /tmp/qa2/ch2.txt 2>/dev/null; echo "chars=$(wc -c < /tmp/qa2/ch2.txt)"; for t in 零矩阵 阶方阵 单位阵 数乘 矩阵的加法 矩阵的乘法 可交换 转置 对称矩阵 反对称 分块 伴随 逆矩阵 初等方阵 初等变换 数量矩阵 对角形 行列式按行展开 幂; do printf "%-14s %s\n" "$t" "$(grep -c "$t" /tmp/qa2/ch2.txt)"; done'
```

**真实输出**

```text
=== printed page label + section title, pdf p19..p21 and p47..p51 ===
pdf_p19 printed=P7 sections=1.5 克莱姆（Cramer）法则.;
pdf_p20 printed=P8 sections=2.1 矩阵概念;
pdf_p21 printed= sections=
pdf_p47 printed=P18 sections=2.7 矩阵的秩（一）;
pdf_p48 printed=P19 sections=2.7 矩阵的秩（二）;
pdf_p49 printed= sections=
pdf_p50 printed= sections=
pdf_p51 printed=P20 sections=3.1 n;

=== 20 target/prereq terms inside chapter (pdf p20-p48) ===
chars=39057
零矩阵      6
阶方阵      9
单位阵      8
数乘         6
矩阵的加法 2
矩阵的乘法 4
可交换      6
转置         9
对称矩阵   12
反对称      3
分块         16
伴随         8
逆矩阵      21
初等方阵   15
初等变换   15
数量矩阵    5
对角形      9
行列式按行展开 1
幂           2
```

（印刷 P8 = PDF p20 是第二章起点、印刷 P19 = PDF p48 是第二章终点、印刷 P20 = PDF p51 起第三章 —— 规范声明的「第二章 矩阵（笔记 P8–P19）」成立；20 组节点术语全部可在该章检索到，「方阵的幂」原文作「幂运算：Ak = AA…」。）

**判定**：PASS（κ = 0.8980 ≥ 0.70 经独立重算 ✅；凭据含声明人（≠ 开发 Agent）/ 声明日期 / 含「未打开 annotator-a.json」的声明原文 ✅；结果文件在规范文档之外单独存档且规范保持空白表单 ✅ —— 按 `qa_template.md` §3.5 口径）

## 七、附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm lint` | 通过 | `pnpm verify` 输出 `$ eslint .` 后无任何 error/warning 行 |
| `pnpm typecheck` | 通过 | 9 个 workspace 全部 `Done`：`packages/schema` / `apps/web` / `packages/docparse` / `packages/db` / `packages/engine` / `packages/media` / `packages/eval` / `packages/agent` / `apps/api` |
| `pnpm test` 全量 | 通过 | 见下方原始输出（9 个 workspace + 根 scripts 47 条，其中 `scripts/track01-manifest.test.ts` 27 条；无 failed / skipped 异常） |
| 未越界修改契约 | **部分越界（已记录，不阻断）** | `git status --porcelain` 无任何 `packages/*/src`、`packages/schema/schemas`、`apps/*` 改动 ✅；但工作区**修改了 `feature_list.json`（AC 拆分）与 `qa_template.md`（新增 §3.5）** —— 属规格/判定规则变更，见第八节 Q1 |
| 无密钥入库 | 通过 | 对 `data/fixtures/**` 与 `scripts/track01-kappa.ts` 扫描 `api[_-]?key\|secret\|password\|BEGIN .* PRIVATE KEY\|AKIA[0-9A-Z]{16}\|sk-[A-Za-z0-9]{20,}\|postgres://\|minio` → `No matches found` |
| 包边界约束（ADR-3） | 通过 | `check-boundaries` 输出：`合计：20 个文件，0 处违规（允许范围：0）` |
| 严格模式 | 通过 | `check-strict` 输出：`PASS  根 tsconfig 无错误` |

**`pnpm verify` 原始输出（关键行）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck: Done
apps/web typecheck: Done
packages/docparse typecheck: Done
packages/db typecheck: Done
packages/engine typecheck: Done
packages/media typecheck: Done
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck: Done
$ pnpm -r test && vitest run
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  72 passed (72)
packages/docparse test:  Test Files  2 passed (2)
packages/docparse test:       Tests  34 passed (34)
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  43 passed (43)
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

 ✓ scripts/track01-manifest.test.ts (27 tests) 26ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 94ms
 ✓ scripts/export-json-schema.test.ts (9 tests) 3530ms

 Test Files  3 passed (3)
      Tests  47 passed (47)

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

**`git status --porcelain` 原始输出**

```text
 M AGENTS.md
 M docs/handoff.md
 M feature_list.json
 M package.json
 M qa_reports/INDEX.md
 M qa_template.md
?? data/fixtures/annotation/
?? data/fixtures/pptx/computer-networks/
?? data/fixtures/pptx/data-structures/
?? data/fixtures/pptx/jurisprudence/
?? data/fixtures/pptx/linear-algebra/
?? data/fixtures/pptx/manifest.json
?? data/fixtures/pptx/microeconomics/
?? data/fixtures/pptx/modern-history/
?? data/fixtures/pptx/physiology/
?? data/fixtures/pptx/probability/
?? docs/annotation-guide.md
?? qa_reports/TRACK-01-round1.md
?? scripts/track01-kappa.ts
?? scripts/track01-manifest.test.ts
```

**未做的检查（如实说明）**

- 未对 `scripts/track01-manifest.test.ts` 做变异测试：变异测试需临时改动仓库文件，验收方被禁止修改源码/断言。`docs/handoff.md` 声称「所有守卫都做过变异测试」，但仓库内**无该守卫的变异测试证据**（见第八节 Q6）。
- 未运行 `pnpm schema:export && pnpm schema:check`：本 feature 未改 Zod schema，`pnpm verify` 内的 JSON Schema 一致性用例（含「漂移必须被发现」反向用例）已通过；`packages/schema/schemas/` 31 个文件完好。

## 八、规格疑问

1. **本轮判定所依据的 AC 清单与判定口径，是开发侧在未提交工作区里改出来的**（P1，需父 Agent 确认）
   - `feature_list.json` 把原 AC4 拆成 AC4 + AC5，`qa_template.md` 新增 §3.5「需要人工凭据的 AC」与 §3.2 的一行。
   - 这两处改动**恰好**把 round 1 的两个 FAIL（AC1 的授权不实、AC4 的独立性不可验证）中的后者变成了可 PASS 的形态。`qa_reports/INDEX.md` 记为「负责人裁决」，派工单也指示「以该文件当前内容为准」，故本轮照此判定。
   - 但按 `AGENTS.md` §2（`feature_list.json` 与规格冲突时以规格为准）与 §6（需修改已定契约时必须停下来问），**判定口径的变更应由父 Agent / 负责人显式确认后再归档**，且建议独立 commit。
   - **需裁决方**：父 Agent / 项目负责人。

2. **AC5 的凭据强度低于 `qa_template.md` §3.5 的精神上限**（P1，不判 FAIL）
   - §3.5 硬要求「独立性凭据必须是**声明人原文**……**不得由开发 Agent 代写**」。当前凭据的载体是开发 Agent 写入的文件，自述「开发 Agent 原文抄录，未改写」。验收方**无法**独立核验负责人是否确实说过这句话；同时 §3.5 禁止用 mtime / git 历史等间接证据推断独立性，因此既不能加码 PASS 也不能据此判 FAIL。
   - 声明人只以角色（「项目负责人」）标识，无姓名；且结果文件自述「A 的结果在 B 完成前已存在于同一工作区」，规范 §8 第 1 条无法由工具强制执行。
   - **建议**：若父 Agent 认为需要更强凭据，可要求 (a) 声明人署名到人；(b) A 的结果在 B 完成前置于仓库之外；(c) 由负责人在本报告之外直接向父 Agent 确认。任一项落地后 AC5 需重判。
   - **需裁决方**：父 Agent / 项目负责人。

3. **§9.4 的形态偏离比 round 1 更严重**（P1，本轮未据此判 FAIL —— AC1–AC5 均未把「形态符合 §9.4」列入判定标准）
   - §9.4 期望 8 门中 7 门 PPTX + 1 门扫描 PDF；实际 2 门 PPTX + 6 门 PDF。
   - 与 round 1 相比，微观经济学与生理学从「OpenStax 现代教材 PDF」换成了「1904 / 1897 年英文公有领域专著 PDF」：
     - 微观（§9.4 目的：图表类课件能否生成 `compare`）：92 页仅 6 幅插图，供需曲线图存在但密度极低；
     - 生理学（§9.4 目的：纯图片页的 VLM 图注质量）：51 幅 19 世纪线图，**无纯图片页**（每页都带正文），与「大量截图与解剖图」的视觉特征差异较大。
   - 8 门全部在 `manifest.specDeviation` 与 `license.md` 里诚实披露了偏离原因，故不判 FAIL；但 §9.4 的「交付线：8 门中 ≥ 6 门达到课程级可用」在当前样本形态下能否被验证，需负责人确认是否接受形态降级。
   - **需裁决方**：项目负责人。

4. **§9.1 主金标仍未到位**（P1，不属 TRACK-01 的 AC）
   - §9.1 要求主金标「1 门理工课（计网或操作系统）6–8 章、120–180 页，**PPTX 与 PDF 各一份**，用于验证解析等价性」。当前计网样本只有 PPTX（144 页，且是「第 1 章 概述」），无配套 PDF。
   - TRACK-01 的 summary 与 AC 均未提主金标，故不判 FAIL；但 TRACK-02 `dependsOn: ["TRACK-01"]`，若主金标要 PPTX + PDF 双份，应在 TRACK-01 补齐或由 TRACK-02 承担。
   - **需裁决方**：项目负责人 / TRACK-02 owner。

5. **`license.md` 中三处次要数字无法独立核验**（P3，不判 FAIL）
   - `data-structures/license.md:6`「原文件 18,524 KB，**26 页**」：字节数已核验（18,968,074 B），页数需下载 18.9 MB 原文件才能核验，未做。
   - `physiology/license.md:61`「整书 **386 页 / 10.5 MB**」：PG 页面列出的 HTML zip 为 6.0 MB，10.5 MB 的口径（疑为解压后目录大小）未说明，未核验。
   - `microeconomics/license.md:11`「整书共 **31 章以上**」：未核验。
   - 三者都不影响许可判定（PD / MIT 结论已独立核实），但建议在后续修订时补口径说明或删除。

6. **`docs/handoff.md` 声称「所有守卫都做过变异测试」，但 `scripts/track01-manifest.test.ts` 的变异测试无证据**（P2）
   - `AGENTS.md` §11 要求「守卫必须做变异测试」。验收方被禁止修改源码，无法自行执行；仓库内也没有该守卫变异测试的记录（日志 / 日报 / 报告）。
   - 该守卫当前覆盖：8 门课名单、slug 唯一、文件与 license.md 存在、字节数一致、≤ 5 MB、特征字段自洽、OCR 样本唯一 —— 从代码看断言是实质性的（不是恒真），但「从未红过」这一点未经证明。
   - **建议**：开发方补一次变异测试（例如临时把 manifest 里某门课的 `bytes` 改错 / 删掉一份 `license.md` / 把 `ocrDegradationSample` 指向有文本层的样本），确认 27 条中对应用例会红，并在日报留证。
   - **需执行方**：开发 Agent。

## 九、结论摘要

TRACK-01 **可以进下一阶段**：按当前 `feature_list.json` 的 5 条 AC 判定，**AC1–AC5 全部 PASS**，附加检查（lint / typecheck / 全量测试 205 条 = 9 个 workspace 158 条 + 根 scripts 47 条 / 包边界 / 严格模式 / 无密钥）全过。round 1 的两个 FAIL 已实质修复：OpenStax 两门样本被换成 Project Gutenberg 公有领域书（PG License 全文经我关键词扫描确认无 AI 摄取与 NC 条款，Producer / 章节范围 / 指定页插图均实测属实），标注规范的空白表单已恢复、结果与 κ 移出规范正文，且新增了负责人独立性声明。**但有两件事必须由父 Agent 拍板**：① 本轮所依据的 AC4/AC5 拆分与 `qa_template.md` §3.5 是开发侧在未提交工作区里改出来的，需确认后再归档（建议独立 commit）；② AC5 的声明由开发 Agent 抄录、声明人只有角色无姓名、A 的结果与 B 同处一个工作区 —— 按 §3.5 口径判 PASS，但凭据强度有限，若要求更强证据需重判。另需开发方补 `track01-manifest` 守卫的变异测试证据，并请负责人确认 §9.4 形态降级（6/8 为 PDF，其中 2 门是 19 世纪英文专著）与 §9.1 主金标缺 PDF 份是否可接受。
