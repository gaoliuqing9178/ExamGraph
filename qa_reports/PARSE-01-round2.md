# 验收报告 · PARSE-01

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-01 |
| feature_title | PDF 文本层提取为 DocPage[] |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-09 / T2** |
| 报告生成时间 | 2026-12-09 21:25 |
| 代码基线 | `acdc117` + 本轮验收所见共享工作区变更（含 PARSE-01 AC1 整份汇总口径裁决；未提交快照） |
| 验收方 | 全新上下文独立验收 Agent |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | PASS | 三份原生文本 PDF 的整份块数汇总偏差分别为 2.50%、2.28%、4.32%，均严格小于 5%；264 页逐页对照仅用于定位，完整原始表见第六节 AC1。 |
| AC2 | PASS | 三份原生文本 PDF 的 9,004 个文本块均有可定位 bbox，坐标违例 0；扫描件无原生文本块，单列。 |
| AC3 | FAIL | 五份人工真值标题样本中，三份 manifest 原生 PDF 的可识别首页标题都输出为 `body`（title block 数 0），两份独立标题 PDF 夹具通过。 |
| AC4 | PASS | 真实扫描 PDF 的 6 页均确认无原生文本层；显式扫描标记与未标记空页自动兜底均调用注入的 OCR adapter，并记录逐页 `ocr_degraded` 与正确页号/页尺寸；短原生文本对照未进入 OCR。未检查生产 OCR 识别质量。 |

## 三、通过 / 失败原因

### AC1

- **期望**：按负责人已裁决的 `examgraph.md` §5.2 与 `feature_list.json` PARSE-01 AC1，以每份 PDF 整份非空基线行数为分母，整份文本块汇总偏差严格小于 5%；逐页统计只定位差异，不设置单页阈值。
- **实际**：Poppler `pdftotext -layout` 基线与 pdf.js 宿主适配器 / `parsePdf` 实测：
  - `linear-algebra/notes.pdf`：116 页，整份非空基线 3,878 行，实际文本块 3,975，偏差 `abs(3975-3878)/3878 = 2.50%`。
  - `jurisprudence/philosophy-of-law.pdf`：130 页，基线 4,652 行，实际 4,546，偏差 `2.28%`。
  - `modern-history/outline-notes.pdf`：18 页，基线 463 行，实际 483，偏差 `4.32%`。
  - 扫描件 `data-structures/exam-papers-p1-6.pdf`：6 页，无文本层；pdftotext 基线 0 行，无非零分母，不纳入 AC1，按 AC4 验证。
- **定位数据**：三份原生 PDF 共 264 页的逐页基线行数、实际块数和页级偏差原始表在 `C:\Users\lx8nb\AppData\Local\Temp\examgraph-parse01-r2.egSQsH\ac1-full.log`。抽检定位：线代 p41 `31 → 67`（116.13%），p35 `65 → 24`（63.08%），法理学 p4 `31 → 39`（25.81%），近现代史 p1 `29 → 49`（68.97%）。这些页差异依裁决只作定位信息，不改变整份 AC1 判定。页面身份由 `pdfinfo` 独立确认与 manifest 一致（116 / 130 / 18 / 6 页）。
- **真实文本抽检**：线代 p41 的 `L6` 对应“例 1. 将……化为标准形”，矩阵括号在 `L4/L5` 分成同高度的两个块；法理学 p4 的 `L8` 为 `Contents`，同一基线布局行的页码在 `L7`；近现代史 p1 的 `L5/L6` 对应表头同一布局行的不同分段。逐页解析前 10 个 `L<n>` 块及 bbox 的原文输出见 `C:\Users\lx8nb\AppData\Local\Temp\examgraph-parse01-r2.egSQsH\ac1-spotcheck.log`。

### AC2

- **期望**：所有原生文本行的 bbox 均在 `[0,1]`，且 `x0 < x1`、`y0 < y1`；文本行可定位率 100%。
- **实际**：逐块遍历三份 manifest 原生文本 PDF 的所有非空文本块：线代 `3975/3975` 有 bbox、0 违例；法理学 `4546/4546`、0 违例；近现代史 `483/483`、0 违例。合计 `9004/9004` 可定位，坐标违例 0。扫描 PDF `hasTextLayer=false`，0 个原生文本块，独立列示。四份逐份原始输出见 `C:\Users\lx8nb\AppData\Local\Temp\examgraph-parse01-r2.egSQsH\ac2-detail.log`。

### AC3 失败

- **期望**：五份首页人工真值标题的期望块 ID / 实际 title 块 ID 对照符合字号分位标题规则，并另有无标题页对照。
- **实际**：三份原生 PDF 首页均未识别出 title block，尽管文本层及标题字符串可读：
  - 线性代数，p1，真实标题“第一章：行列式”，块 `L3` 实际 `role=body`，字号比例 `0.0143`，归一化 bbox 面积约 `0.0020`；该页 title block 数为 0。
  - 法理学，p1，已知书名“AN INTRODUCTION TO THE / PHILOSOPHY OF LAW”分别为 `L18` / `L19`，实际均 `role=body`；字号比例 `0.0303`，bbox 面积分别 `0.0156` / `0.0123`；该页 title block 数为 0。
  - 近现代史，p1，“中国近代史纲要知识点”为 `L1`，实际 `role=body`，字号比例 `0.0201`，bbox 面积约 `0.0053`；该页 title block 数为 0。
  - 另两份独立 PDF 真值夹具（线性代数、法理学场景）均返回 `L1` / `role=title`；完整五夹具回归测试也逐例 PASS。单独人工确认无标题的控制 PDF 返回 4 个 `body`、0 个 `title`。
- **定位**：角色赋值在 `packages/docparse/src/pdf/parse.ts:140-164` 的 `titleCutoff()` / `makeBlocks()`；pdf.js 字号取值在 `apps/api/src/adapters/pdfjs.ts:72-104`。三份原生首屏 blocks、字号、bbox 和角色的完整原文见 `C:\Users\lx8nb\AppData\Local\Temp\examgraph-parse01-r2.egSQsH\ac3-real-blocks.log`；独立 fixture 五条的实际/期望 ID 与判定见 `ac3-five-fixtures.log`；仓库五标题测试的实际执行原文见第六节 AC3。
- **失败影响**：原生课件中被人工标作标题的行不会得到 `role=title`，下游基于角色排序、标题锚点或标题页处理时无法利用这些真实标题。当前实现任务要求字号分位且面积占页比 `>5%`；三份实际首页标题行的实测面积均低于 5%，而两份面积足够大的合成夹具通过。该发现是输出不符合验收要求，不是环境阻塞。

### AC4

- **期望**：manifest 的扫描 PDF 使用真实 pdf.js 宿主适配器验证无原生文本层；对显式扫描页及未标记空文本页注入可记录 OCR adapter，检查调用页号/尺寸、逐页诊断；短文本页作未降级对照。
- **实际**：`data-structures/exam-papers-p1-6.pdf`：真实扫描样本 6/6 页原生文本为空。未标记自动检测和显式标记两种输入均各调用 6 次，页号按 `1,2,3,4,5,6`，OCR 请求宽高均与 pdf.js 读取的各页尺寸一致，所有页面均有 `ocr_degraded`。未标记零文本假适配器自动调用 OCR 并保留页号 7 / 尺寸 `200×100`。仅含短文本 `Unit 4` 的原生 PDF 控制页 `hasTextLayer=true`、OCR 调用数 0、无诊断。完整实测输出见 AC4 附录。
- **范围边界**：按清单只验证降级路径与元数据；注入 adapter 返回空 fragments，不对生产 OCR 服务的识别质量作结论。

## 四、复现步骤

环境：候选基线工作区，Node `v22.20.0`、pnpm `11.1.3`、Windows 11 Git Bash；AC1 使用 WSL 内 Poppler `pdftotext 26.01.0`；AC3/AC4 的 PDF 控制样本需要 Python 与 ReportLab（本轮 `4.5.1`）。下面是**根据本轮探针整理的自包含复现**，不依赖本机旧临时文件；归档补正未重跑这些整理后的命令。本轮实际执行命令和原始输出分别在第六、七节。

```bash
cd H:/ExamGraph
# 依赖尚未安装时先按仓库要求执行 pnpm install。
set -o pipefail
qa=$(mktemp -d "${TMPDIR:-/tmp}/examgraph-parse01-repro.XXXXXX")
export QA_DIR="$(cygpath -am "$qa")"
python -I - <<'PY'
from os import environ
from pathlib import Path
from reportlab.pdfgen import canvas
out = Path(environ['QA_DIR'])
fixtures = [
    ('title-linear-algebra.pdf', 'Linear Algebra', 29, 20, 140),
    ('title-data-structures.pdf', 'Data Structures', 30, 25, 125),
    ('title-modern-history.pdf', 'Modern History', 28, 40, 135),
    ('title-philosophy-of-law.pdf', 'Philosophy of Law', 28, 15, 150),
    ('title-microeconomics.pdf', 'Microeconomics', 30, 30, 130),
]
for file, title, size, x, y in fixtures:
    pdf = canvas.Canvas(str(out / file), pagesize=(500, 200))
    pdf.setFont('Helvetica-Bold', size)
    pdf.drawString(x, y, title)
    pdf.setFont('Helvetica', 10)
    pdf.drawString(20, 25, 'Body text')
    pdf.save()
pdf = canvas.Canvas(str(out / 'no-title.pdf'), pagesize=(500, 200))
pdf.setFont('Helvetica', 12)
for y, text in [(155, 'Paragraph line one'), (125, 'Paragraph line two'),
                (95, 'Paragraph line three'), (65, 'Paragraph line four')]:
    pdf.drawString(20, y, text)
pdf.save()
pdf = canvas.Canvas(str(out / 'short-title.pdf'), pagesize=(500, 200))
pdf.setFont('Helvetica', 11)
pdf.drawString(20, 145, 'Unit 4')
pdf.save()
PY
cat > "$qa/probe.mts" <<'TS'
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { parsePdf } = await import(pathToFileURL(resolve('packages/docparse/src/pdf/parse.ts')).href);
const { createPdfJsAdapter } = await import(pathToFileURL(resolve('apps/api/src/adapters/pdfjs.ts')).href);
const root = resolve('data/fixtures/pptx');
const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
const pdfs = manifest.samples.filter(s => s.format === 'pdf');
const adapter = createPdfJsAdapter();
const read = async path => new Uint8Array(await readFile(path));
const parse = async (path, docId) => parsePdf({ bytes: await read(path), docId, adapter });
const lines = page => page.blocks.filter(b => b.kind === 'text' && b.text.trim());
const pct = (actual, baseline) => baseline ? (Math.abs(actual - baseline) / baseline * 100).toFixed(2) + '%' : 'n/a';
const spot = { 'linear-algebra/notes.pdf': [1, 41], 'jurisprudence/philosophy-of-law.pdf': [1, 4], 'modern-history/outline-notes.pdf': [1, 2] };
const mode = process.argv[2];

if (mode === 'ac1') {
  for (const s of pdfs.filter(s => s.hasTextLayer)) {
    const path = resolve(root, s.file);
    const wslPath = execFileSync('wsl.exe', ['--exec', 'wslpath', '-a', '-u', path], { encoding: 'utf8' }).trim();
    const raw = execFileSync('wsl.exe', ['--exec', 'pdftotext', '-layout', wslPath, '-'], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    const chunks = raw.split('\f');
    if (chunks.at(-1)?.trim() === '') chunks.pop(); // 末尾换页符不是额外页面
    const text = chunks.map(page => page.split(/\r?\n/).filter(line => line.trim()));
    const pages = await parse(path, s.slug);
    assert.equal(pages.length, text.length, s.file);
    const base = text.reduce((sum, page) => sum + page.length, 0);
    const actual = pages.reduce((sum, page) => sum + lines(page).length, 0);
    assert(base > 0, s.file);
    const pass = Math.abs(actual - base) / base < 0.05;
    if (!pass) process.exitCode = 1;
    console.log('WHOLE', s.file, pages.length, base, actual, pct(actual, base), pass ? 'PASS' : 'FAIL');
    pages.forEach((page, i) => {
      assert.equal(page.page, i + 1, s.file);
      const blocks = lines(page);
      console.log('PAGE', s.file, page.page, text[i].length, blocks.length, pct(blocks.length, text[i].length));
      if (spot[s.file]?.includes(page.page)) {
        console.log('SPOT BASELINE', JSON.stringify(text[i].slice(0, 10)));
        console.log('SPOT BLOCKS', JSON.stringify(blocks.slice(0, 10).map(({id, text, bbox}) => ({id, text, bbox}))));
      }
    });
  }
} else if (mode === 'ac2') {
  for (const s of pdfs) {
    const pages = await parse(resolve(root, s.file), s.slug);
    const blocks = pages.flatMap(lines);
    const located = blocks.filter(b => b.bbox);
    const violations = located.filter(({bbox: b}) => !(0 <= b.x0 && b.x0 < b.x1 && b.x1 <= 1 && 0 <= b.y0 && b.y0 < b.y1 && b.y1 <= 1));
    console.log(s.file, { pages: pages.length, textPages: pages.filter(p => p.hasTextLayer).length,
      valid: located.length - violations.length, total: blocks.length, missing: blocks.length - located.length, violations: violations.length });
  }
} else if (mode === 'ac3') {
  const cases = [
    [resolve(root, 'linear-algebra/notes.pdf'), ['第一章：行列式'], ['L3']],
    [resolve(root, 'jurisprudence/philosophy-of-law.pdf'), ['AN INTRODUCTION TO THE', 'PHILOSOPHY OF LAW'], ['L18', 'L19']],
    [resolve(root, 'modern-history/outline-notes.pdf'), ['中国近代史纲要知识点'], ['L1']],
    ...[['linear-algebra', 'Linear Algebra'], ['data-structures', 'Data Structures'],
       ['modern-history', 'Modern History'], ['philosophy-of-law', 'Philosophy of Law'], ['microeconomics', 'Microeconomics']]
       .map(([slug, title]) => [resolve(process.env.QA_DIR, `title-${slug}.pdf`), [title], ['L1']]),
    [resolve(process.env.QA_DIR, 'no-title.pdf'), [], []],
  ];
  for (const [path, headings, expectedIds] of cases) {
    const [first] = await parse(path);
    console.log(JSON.stringify({path, page: first.page, expectedIds,
      actualIds: first.blocks.filter(b => b.role === 'title').map(b => b.id),
      headingBlocks: first.blocks.filter(b => headings.includes(b.text))}));
  }
} else if (mode === 'ac4') {
  const scan = await read(resolve(root, manifest.ocrDegradationSample));
  const source = await adapter.open(scan);
  const metadata = source.pages;
  try {
    for (const p of metadata) {
      const fragments = await source.getTextFragments(p.page);
      assert.deepEqual(fragments, []);
      console.log('NATIVE', p, 'fragments=0');
    }
  } finally { await source.close?.(); }
  const fake = { async open() { return { pages: [{page: 7, width: 200, height: 100}], async getTextFragments() { return []; } }; } };
  const short = await read(resolve(process.env.QA_DIR, 'short-title.pdf'));
  for (const [label, bytes, reader, hints, expectedPages] of [
    ['unmarked scan', scan, adapter, [], metadata],
    ['explicit scan', scan, adapter, metadata.map(p => p.page), metadata],
    ['fake zero text', new Uint8Array([1]), fake, [], [{page: 7, width: 200, height: 100}]],
    ['short native text', short, adapter, [], [{page: 1, width: 500, height: 200}]],
  ]) {
    const calls = [];
    const pages = await parsePdf({bytes, adapter: reader, scanPages: hints, ocr: { async recognize(r) {
      const coordinateSpace = {unit: 'pt', origin: 'top-left', width: r.width, height: r.height};
      calls.push({page: r.page, coordinateSpace});
      return {coordinateSpace, coordinatesTrusted: true, fragments: []};
    } }});
    const native = label === 'short native text';
    assert.deepEqual(pages.map(({page, width, height}) => ({page, width, height})), expectedPages);
    assert.deepEqual(calls, native ? [] : expectedPages.map(({page, width, height}) => ({page, coordinateSpace: {unit: 'pt', origin: 'top-left', width, height}})));
    for (const page of pages) {
      assert.equal(page.hasTextLayer, native);
      assert.equal(page.diagnostics?.some(d => d.code === 'ocr_degraded') ?? false, !native);
      if (native) assert.deepEqual(lines(page).map(b => b.text), ['Unit 4']);
    }
    console.log(label, JSON.stringify({calls, pages}));
  }
} else { throw new Error('Use ac1, ac2, ac3 or ac4'); }
TS
pnpm exec tsx "$qa/probe.mts" ac1 2>&1 | tee "$qa/ac1.log"
pnpm exec tsx "$qa/probe.mts" ac2 2>&1 | tee "$qa/ac2.log"
pnpm exec tsx "$qa/probe.mts" ac3 2>&1 | tee "$qa/ac3.log"
pnpm exec tsx "$qa/probe.mts" ac4 2>&1 | tee "$qa/ac4.log"
pnpm --filter @examgraph/api exec vitest run src/adapters/pdf-title.test.ts --silent=false --reporter=verbose
```

**复现稳定性**：本轮重复解析原生 PDF 得到相同整份与逐页计数。个别嵌入字体会产生 warning。上面的复现命令只在新临时目录写入探针、控制 PDF 与日志，不调用会直接写入仓库 `data/reports/` 的开发基线脚本。

**最小复现数据**：`data/fixtures/pptx/manifest.json` 选择三份原生文本 PDF 与 `ocrDegradationSample`；控制样本由上面的脚本重建。

## 五、解决方案

**AC3 修复/裁决方案**

- **改动文件**：在项目负责人裁决面积阈值前不要擅自改规格或降低阈值。实现候选为 `packages/docparse/src/pdf/parse.ts` 的 `titleCutoff()` / `makeBlocks()`；如验证字号源不稳定，再调整 `apps/api/src/adapters/pdfjs.ts` 的 PDF.js fragment 字号提取。
- **可执行处理**：以三份真实样本首页和两份面积/字号已知的独立 PDF 为回归输入，打印每个候选标题的原始字号、页内分位、归一 bbox 与面积；先由负责人明确“页内 90 分位且面积 >5%”是否必须同时适用于真实的一行/多行标题、以及面积应由文字 bbox 还是版面标题区域计算。按裁决修正标题判定或样本验收口径，再运行第六节复跑项。不可把测试期望改成现有 `body` 以掩盖失败。
- **回归风险**：放宽面积阈值可能把大号正文或页眉误判为标题；仅改字号来源也无法解决真实标题 bbox 面积低于 5% 的情况。需同时保留无标题页、短标题页、低于 5% 面积正文、超过阈值已知标题四种对照。
- **复跑 AC**：AC3 全部五页标题及无标题页；AC4 短标题 OCR 对照；`pnpm verify`。若修复影响 bbox 或分行合并，也须复跑 AC1、AC2。

## 六、证据附录

> 下列命令和输出均来自本轮实际执行。归档补正只整理证据与复现，不重新执行检查、不改任何 AC 判定。

### AC1

以下是本轮实际执行的命令；路径记录当时的位置，不是复现前置条件。自包含复现见第四节。

**1. 完整页表：执行独立探针，将原始输出重定向到 `ac1-full.log`，终端打印统计**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-standalone.mts > /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-full.log 2>&1; rc=$?; printf 'COMMAND_EXIT=%s\n' "$rc"; printf '=== WHOLE DOCUMENT RESULTS ===\n'; awk -F '\t' '$1 == "WHOLE" || $1 == "SCAN" {print}' /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-full.log; printf '=== PAGE ROW COUNT ===\n'; awk -F '\t' '$1 == "PAGE" {n++} END {print n+0}' /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-full.log; printf '=== MAXIMUM PER-PAGE DIFFERENCES ===\n'; awk -F '\t' '$1 == "PAGE" {split($6,a,"="); gsub(/%/,"",a[2]); key=$2; if(a[2]+0>max[key]){max[key]=a[2]+0;line[key]=$0}} END {for(k in max) print line[k]}' /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-full.log; exit "$rc"
```

**该命令的终端原文**

```text
COMMAND_EXIT=0
=== WHOLE DOCUMENT RESULTS ===
WHOLE	data-structures/exam-papers-p1-6.pdf	pages=6	baselineNonemptyLines=0	actualTextBlocks=0	deviationPercent=n/a	AC1=EXCLUDED_NO_BASELINE
SCAN	data-structures/exam-papers-p1-6.pdf	baselineTextPages=0/7	AC1=EXCLUDED_BY_SPEC
WHOLE	linear-algebra/notes.pdf	pages=116	baselineNonemptyLines=3878	actualTextBlocks=3975	deviationPercent=2.50	AC1=PASS
WHOLE	jurisprudence/philosophy-of-law.pdf	pages=130	baselineNonemptyLines=4652	actualTextBlocks=4546	deviationPercent=2.28	AC1=PASS
WHOLE	modern-history/outline-notes.pdf	pages=18	baselineNonemptyLines=463	actualTextBlocks=483	deviationPercent=4.32	AC1=PASS
=== PAGE ROW COUNT ===
264
=== MAXIMUM PER-PAGE DIFFERENCES ===
PAGE	modern-history/outline-notes.pdf	1	baseline=29	actual=49	pageDeviation=68.97%
PAGE	linear-algebra/notes.pdf	41	baseline=31	actual=67	pageDeviation=116.13%
PAGE	jurisprudence/philosophy-of-law.pdf	4	baseline=31	actual=39	pageDeviation=25.81%
```

**同一命令重定向保存的原文（264 条 `PAGE` 记录全部列出）**

```text
WHOLE	data-structures/exam-papers-p1-6.pdf	pages=6	baselineNonemptyLines=0	actualTextBlocks=0	deviationPercent=n/a	AC1=EXCLUDED_NO_BASELINE
SCAN	data-structures/exam-papers-p1-6.pdf	baselineTextPages=0/7	AC1=EXCLUDED_BY_SPEC
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
WHOLE	linear-algebra/notes.pdf	pages=116	baselineNonemptyLines=3878	actualTextBlocks=3975	deviationPercent=2.50	AC1=PASS
PAGE	linear-algebra/notes.pdf	1	baseline=36	actual=34	pageDeviation=5.56%
PAGE	linear-algebra/notes.pdf	2	baseline=22	actual=21	pageDeviation=4.55%
PAGE	linear-algebra/notes.pdf	3	baseline=37	actual=37	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	4	baseline=22	actual=28	pageDeviation=27.27%
PAGE	linear-algebra/notes.pdf	5	baseline=19	actual=19	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	6	baseline=35	actual=43	pageDeviation=22.86%
PAGE	linear-algebra/notes.pdf	7	baseline=30	actual=40	pageDeviation=33.33%
PAGE	linear-algebra/notes.pdf	8	baseline=40	actual=48	pageDeviation=20.00%
PAGE	linear-algebra/notes.pdf	9	baseline=41	actual=39	pageDeviation=4.88%
PAGE	linear-algebra/notes.pdf	10	baseline=48	actual=51	pageDeviation=6.25%
PAGE	linear-algebra/notes.pdf	11	baseline=9	actual=9	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	12	baseline=42	actual=53	pageDeviation=26.19%
PAGE	linear-algebra/notes.pdf	13	baseline=38	actual=49	pageDeviation=28.95%
PAGE	linear-algebra/notes.pdf	14	baseline=43	actual=59	pageDeviation=37.21%
PAGE	linear-algebra/notes.pdf	15	baseline=35	actual=37	pageDeviation=5.71%
PAGE	linear-algebra/notes.pdf	16	baseline=32	actual=55	pageDeviation=71.88%
PAGE	linear-algebra/notes.pdf	17	baseline=38	actual=56	pageDeviation=47.37%
PAGE	linear-algebra/notes.pdf	18	baseline=8	actual=8	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	19	baseline=33	actual=40	pageDeviation=21.21%
PAGE	linear-algebra/notes.pdf	20	baseline=40	actual=45	pageDeviation=12.50%
PAGE	linear-algebra/notes.pdf	21	baseline=8	actual=7	pageDeviation=12.50%
PAGE	linear-algebra/notes.pdf	22	baseline=37	actual=42	pageDeviation=13.51%
PAGE	linear-algebra/notes.pdf	23	baseline=40	actual=49	pageDeviation=22.50%
PAGE	linear-algebra/notes.pdf	24	baseline=42	actual=29	pageDeviation=30.95%
PAGE	linear-algebra/notes.pdf	25	baseline=46	actual=36	pageDeviation=21.74%
PAGE	linear-algebra/notes.pdf	26	baseline=36	actual=16	pageDeviation=55.56%
PAGE	linear-algebra/notes.pdf	27	baseline=45	actual=63	pageDeviation=40.00%
PAGE	linear-algebra/notes.pdf	28	baseline=42	actual=40	pageDeviation=4.76%
PAGE	linear-algebra/notes.pdf	29	baseline=19	actual=16	pageDeviation=15.79%
PAGE	linear-algebra/notes.pdf	30	baseline=40	actual=44	pageDeviation=10.00%
PAGE	linear-algebra/notes.pdf	31	baseline=34	actual=36	pageDeviation=5.88%
PAGE	linear-algebra/notes.pdf	32	baseline=31	actual=26	pageDeviation=16.13%
PAGE	linear-algebra/notes.pdf	33	baseline=54	actual=44	pageDeviation=18.52%
PAGE	linear-algebra/notes.pdf	34	baseline=54	actual=45	pageDeviation=16.67%
PAGE	linear-algebra/notes.pdf	35	baseline=65	actual=24	pageDeviation=63.08%
PAGE	linear-algebra/notes.pdf	36	baseline=59	actual=66	pageDeviation=11.86%
PAGE	linear-algebra/notes.pdf	37	baseline=41	actual=81	pageDeviation=97.56%
PAGE	linear-algebra/notes.pdf	38	baseline=57	actual=61	pageDeviation=7.02%
PAGE	linear-algebra/notes.pdf	39	baseline=18	actual=7	pageDeviation=61.11%
PAGE	linear-algebra/notes.pdf	40	baseline=29	actual=26	pageDeviation=10.34%
PAGE	linear-algebra/notes.pdf	41	baseline=31	actual=67	pageDeviation=116.13%
PAGE	linear-algebra/notes.pdf	42	baseline=40	actual=73	pageDeviation=82.50%
PAGE	linear-algebra/notes.pdf	43	baseline=54	actual=92	pageDeviation=70.37%
PAGE	linear-algebra/notes.pdf	44	baseline=35	actual=36	pageDeviation=2.86%
PAGE	linear-algebra/notes.pdf	45	baseline=45	actual=46	pageDeviation=2.22%
PAGE	linear-algebra/notes.pdf	46	baseline=21	actual=21	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	47	baseline=24	actual=23	pageDeviation=4.17%
PAGE	linear-algebra/notes.pdf	48	baseline=32	actual=36	pageDeviation=12.50%
PAGE	linear-algebra/notes.pdf	49	baseline=55	actual=57	pageDeviation=3.64%
PAGE	linear-algebra/notes.pdf	50	baseline=46	actual=57	pageDeviation=23.91%
PAGE	linear-algebra/notes.pdf	51	baseline=34	actual=33	pageDeviation=2.94%
PAGE	linear-algebra/notes.pdf	52	baseline=7	actual=8	pageDeviation=14.29%
PAGE	linear-algebra/notes.pdf	53	baseline=35	actual=33	pageDeviation=5.71%
PAGE	linear-algebra/notes.pdf	54	baseline=19	actual=19	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	55	baseline=29	actual=36	pageDeviation=24.14%
PAGE	linear-algebra/notes.pdf	56	baseline=15	actual=15	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	57	baseline=42	actual=31	pageDeviation=26.19%
PAGE	linear-algebra/notes.pdf	58	baseline=31	actual=29	pageDeviation=6.45%
PAGE	linear-algebra/notes.pdf	59	baseline=12	actual=14	pageDeviation=16.67%
PAGE	linear-algebra/notes.pdf	60	baseline=31	actual=29	pageDeviation=6.45%
PAGE	linear-algebra/notes.pdf	61	baseline=9	actual=9	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	62	baseline=39	actual=47	pageDeviation=20.51%
PAGE	linear-algebra/notes.pdf	63	baseline=34	actual=50	pageDeviation=47.06%
PAGE	linear-algebra/notes.pdf	64	baseline=35	actual=27	pageDeviation=22.86%
PAGE	linear-algebra/notes.pdf	65	baseline=5	actual=5	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	66	baseline=45	actual=33	pageDeviation=26.67%
PAGE	linear-algebra/notes.pdf	67	baseline=45	actual=47	pageDeviation=4.44%
PAGE	linear-algebra/notes.pdf	68	baseline=69	actual=56	pageDeviation=18.84%
PAGE	linear-algebra/notes.pdf	69	baseline=12	actual=11	pageDeviation=8.33%
PAGE	linear-algebra/notes.pdf	70	baseline=37	actual=29	pageDeviation=21.62%
PAGE	linear-algebra/notes.pdf	71	baseline=39	actual=28	pageDeviation=28.21%
PAGE	linear-algebra/notes.pdf	72	baseline=39	actual=57	pageDeviation=46.15%
PAGE	linear-algebra/notes.pdf	73	baseline=56	actual=44	pageDeviation=21.43%
PAGE	linear-algebra/notes.pdf	74	baseline=23	actual=35	pageDeviation=52.17%
PAGE	linear-algebra/notes.pdf	75	baseline=24	actual=22	pageDeviation=8.33%
PAGE	linear-algebra/notes.pdf	76	baseline=67	actual=55	pageDeviation=17.91%
PAGE	linear-algebra/notes.pdf	77	baseline=32	actual=28	pageDeviation=12.50%
PAGE	linear-algebra/notes.pdf	78	baseline=36	actual=33	pageDeviation=8.33%
PAGE	linear-algebra/notes.pdf	79	baseline=43	actual=34	pageDeviation=20.93%
PAGE	linear-algebra/notes.pdf	80	baseline=53	actual=45	pageDeviation=15.09%
PAGE	linear-algebra/notes.pdf	81	baseline=28	actual=30	pageDeviation=7.14%
PAGE	linear-algebra/notes.pdf	82	baseline=30	actual=39	pageDeviation=30.00%
PAGE	linear-algebra/notes.pdf	83	baseline=29	actual=30	pageDeviation=3.45%
PAGE	linear-algebra/notes.pdf	84	baseline=23	actual=23	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	85	baseline=51	actual=41	pageDeviation=19.61%
PAGE	linear-algebra/notes.pdf	86	baseline=37	actual=31	pageDeviation=16.22%
PAGE	linear-algebra/notes.pdf	87	baseline=20	actual=18	pageDeviation=10.00%
PAGE	linear-algebra/notes.pdf	88	baseline=31	actual=28	pageDeviation=9.68%
PAGE	linear-algebra/notes.pdf	89	baseline=21	actual=21	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	90	baseline=39	actual=50	pageDeviation=28.21%
PAGE	linear-algebra/notes.pdf	91	baseline=50	actual=56	pageDeviation=12.00%
PAGE	linear-algebra/notes.pdf	92	baseline=49	actual=55	pageDeviation=12.24%
PAGE	linear-algebra/notes.pdf	93	baseline=7	actual=7	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	94	baseline=42	actual=38	pageDeviation=9.52%
PAGE	linear-algebra/notes.pdf	95	baseline=29	actual=33	pageDeviation=13.79%
PAGE	linear-algebra/notes.pdf	96	baseline=29	actual=16	pageDeviation=44.83%
PAGE	linear-algebra/notes.pdf	97	baseline=34	actual=31	pageDeviation=8.82%
PAGE	linear-algebra/notes.pdf	98	baseline=25	actual=24	pageDeviation=4.00%
PAGE	linear-algebra/notes.pdf	99	baseline=32	actual=34	pageDeviation=6.25%
PAGE	linear-algebra/notes.pdf	100	baseline=59	actual=34	pageDeviation=42.37%
PAGE	linear-algebra/notes.pdf	101	baseline=33	actual=29	pageDeviation=12.12%
PAGE	linear-algebra/notes.pdf	102	baseline=44	actual=52	pageDeviation=18.18%
PAGE	linear-algebra/notes.pdf	103	baseline=22	actual=25	pageDeviation=13.64%
PAGE	linear-algebra/notes.pdf	104	baseline=32	actual=24	pageDeviation=25.00%
PAGE	linear-algebra/notes.pdf	105	baseline=4	actual=4	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	106	baseline=46	actual=35	pageDeviation=23.91%
PAGE	linear-algebra/notes.pdf	107	baseline=35	actual=28	pageDeviation=20.00%
PAGE	linear-algebra/notes.pdf	108	baseline=31	actual=47	pageDeviation=51.61%
PAGE	linear-algebra/notes.pdf	109	baseline=14	actual=15	pageDeviation=7.14%
PAGE	linear-algebra/notes.pdf	110	baseline=51	actual=30	pageDeviation=41.18%
PAGE	linear-algebra/notes.pdf	111	baseline=4	actual=4	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	112	baseline=28	actual=22	pageDeviation=21.43%
PAGE	linear-algebra/notes.pdf	113	baseline=22	actual=20	pageDeviation=9.09%
PAGE	linear-algebra/notes.pdf	114	baseline=10	actual=10	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	115	baseline=8	actual=8	pageDeviation=0.00%
PAGE	linear-algebra/notes.pdf	116	baseline=4	actual=4	pageDeviation=0.00%
WHOLE	jurisprudence/philosophy-of-law.pdf	pages=130	baselineNonemptyLines=4652	actualTextBlocks=4546	deviationPercent=2.28	AC1=PASS
PAGE	jurisprudence/philosophy-of-law.pdf	1	baseline=24	actual=24	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	2	baseline=26	actual=25	pageDeviation=3.85%
PAGE	jurisprudence/philosophy-of-law.pdf	3	baseline=39	actual=38	pageDeviation=2.56%
PAGE	jurisprudence/philosophy-of-law.pdf	4	baseline=31	actual=39	pageDeviation=25.81%
PAGE	jurisprudence/philosophy-of-law.pdf	5	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	6	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	7	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	8	baseline=40	actual=38	pageDeviation=5.00%
PAGE	jurisprudence/philosophy-of-law.pdf	9	baseline=40	actual=40	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	10	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	11	baseline=41	actual=40	pageDeviation=2.44%
PAGE	jurisprudence/philosophy-of-law.pdf	12	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	13	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	14	baseline=39	actual=39	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	15	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	16	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	17	baseline=34	actual=35	pageDeviation=2.94%
PAGE	jurisprudence/philosophy-of-law.pdf	18	baseline=38	actual=40	pageDeviation=5.26%
PAGE	jurisprudence/philosophy-of-law.pdf	19	baseline=40	actual=38	pageDeviation=5.00%
PAGE	jurisprudence/philosophy-of-law.pdf	20	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	21	baseline=42	actual=40	pageDeviation=4.76%
PAGE	jurisprudence/philosophy-of-law.pdf	22	baseline=39	actual=39	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	23	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	24	baseline=42	actual=40	pageDeviation=4.76%
PAGE	jurisprudence/philosophy-of-law.pdf	25	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	26	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	27	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	28	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	29	baseline=37	actual=36	pageDeviation=2.70%
PAGE	jurisprudence/philosophy-of-law.pdf	30	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	31	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	32	baseline=40	actual=40	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	33	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	34	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	35	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	36	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	37	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	38	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	39	baseline=39	actual=39	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	40	baseline=39	actual=38	pageDeviation=2.56%
PAGE	jurisprudence/philosophy-of-law.pdf	41	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	42	baseline=39	actual=36	pageDeviation=7.69%
PAGE	jurisprudence/philosophy-of-law.pdf	43	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	44	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	45	baseline=40	actual=40	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	46	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	47	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	48	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	49	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	50	baseline=42	actual=40	pageDeviation=4.76%
PAGE	jurisprudence/philosophy-of-law.pdf	51	baseline=40	actual=40	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	52	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	53	baseline=42	actual=40	pageDeviation=4.76%
PAGE	jurisprudence/philosophy-of-law.pdf	54	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	55	baseline=36	actual=36	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	56	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	57	baseline=43	actual=40	pageDeviation=6.98%
PAGE	jurisprudence/philosophy-of-law.pdf	58	baseline=40	actual=38	pageDeviation=5.00%
PAGE	jurisprudence/philosophy-of-law.pdf	59	baseline=41	actual=38	pageDeviation=7.32%
PAGE	jurisprudence/philosophy-of-law.pdf	60	baseline=43	actual=40	pageDeviation=6.98%
PAGE	jurisprudence/philosophy-of-law.pdf	61	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	62	baseline=43	actual=39	pageDeviation=9.30%
PAGE	jurisprudence/philosophy-of-law.pdf	63	baseline=39	actual=39	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	64	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	65	baseline=41	actual=39	pageDeviation=4.88%
PAGE	jurisprudence/philosophy-of-law.pdf	66	baseline=39	actual=39	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	67	baseline=41	actual=38	pageDeviation=7.32%
PAGE	jurisprudence/philosophy-of-law.pdf	68	baseline=39	actual=37	pageDeviation=5.13%
PAGE	jurisprudence/philosophy-of-law.pdf	69	baseline=39	actual=38	pageDeviation=2.56%
PAGE	jurisprudence/philosophy-of-law.pdf	70	baseline=43	actual=39	pageDeviation=9.30%
PAGE	jurisprudence/philosophy-of-law.pdf	71	baseline=40	actual=38	pageDeviation=5.00%
PAGE	jurisprudence/philosophy-of-law.pdf	72	baseline=42	actual=39	pageDeviation=7.14%
PAGE	jurisprudence/philosophy-of-law.pdf	73	baseline=41	actual=40	pageDeviation=2.44%
PAGE	jurisprudence/philosophy-of-law.pdf	74	baseline=44	actual=40	pageDeviation=9.09%
PAGE	jurisprudence/philosophy-of-law.pdf	75	baseline=42	actual=40	pageDeviation=4.76%
PAGE	jurisprudence/philosophy-of-law.pdf	76	baseline=41	actual=38	pageDeviation=7.32%
PAGE	jurisprudence/philosophy-of-law.pdf	77	baseline=39	actual=39	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	78	baseline=40	actual=39	pageDeviation=2.50%
PAGE	jurisprudence/philosophy-of-law.pdf	79	baseline=43	actual=40	pageDeviation=6.98%
PAGE	jurisprudence/philosophy-of-law.pdf	80	baseline=42	actual=40	pageDeviation=4.76%
PAGE	jurisprudence/philosophy-of-law.pdf	81	baseline=40	actual=38	pageDeviation=5.00%
PAGE	jurisprudence/philosophy-of-law.pdf	82	baseline=41	actual=40	pageDeviation=2.44%
PAGE	jurisprudence/philosophy-of-law.pdf	83	baseline=32	actual=32	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	84	baseline=29	actual=31	pageDeviation=6.90%
PAGE	jurisprudence/philosophy-of-law.pdf	85	baseline=31	actual=31	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	86	baseline=33	actual=35	pageDeviation=6.06%
PAGE	jurisprudence/philosophy-of-law.pdf	87	baseline=32	actual=33	pageDeviation=3.13%
PAGE	jurisprudence/philosophy-of-law.pdf	88	baseline=31	actual=32	pageDeviation=3.23%
PAGE	jurisprudence/philosophy-of-law.pdf	89	baseline=31	actual=32	pageDeviation=3.23%
PAGE	jurisprudence/philosophy-of-law.pdf	90	baseline=28	actual=29	pageDeviation=3.57%
PAGE	jurisprudence/philosophy-of-law.pdf	91	baseline=29	actual=29	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	92	baseline=29	actual=31	pageDeviation=6.90%
PAGE	jurisprudence/philosophy-of-law.pdf	93	baseline=32	actual=31	pageDeviation=3.13%
PAGE	jurisprudence/philosophy-of-law.pdf	94	baseline=29	actual=28	pageDeviation=3.45%
PAGE	jurisprudence/philosophy-of-law.pdf	95	baseline=29	actual=29	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	96	baseline=29	actual=29	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	97	baseline=20	actual=20	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	98	baseline=22	actual=23	pageDeviation=4.55%
PAGE	jurisprudence/philosophy-of-law.pdf	99	baseline=37	actual=37	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	100	baseline=30	actual=30	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	101	baseline=23	actual=23	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	102	baseline=26	actual=26	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	103	baseline=26	actual=26	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	104	baseline=22	actual=22	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	105	baseline=22	actual=22	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	106	baseline=28	actual=28	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	107	baseline=25	actual=26	pageDeviation=4.00%
PAGE	jurisprudence/philosophy-of-law.pdf	108	baseline=30	actual=30	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	109	baseline=35	actual=36	pageDeviation=2.86%
PAGE	jurisprudence/philosophy-of-law.pdf	110	baseline=37	actual=37	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	111	baseline=28	actual=28	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	112	baseline=24	actual=24	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	113	baseline=26	actual=26	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	114	baseline=25	actual=25	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	115	baseline=24	actual=24	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	116	baseline=36	actual=36	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	117	baseline=29	actual=30	pageDeviation=3.45%
PAGE	jurisprudence/philosophy-of-law.pdf	118	baseline=28	actual=28	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	119	baseline=25	actual=25	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	120	baseline=25	actual=26	pageDeviation=4.00%
PAGE	jurisprudence/philosophy-of-law.pdf	121	baseline=21	actual=21	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	122	baseline=22	actual=22	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	123	baseline=25	actual=25	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	124	baseline=33	actual=33	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	125	baseline=37	actual=37	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	126	baseline=34	actual=34	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	127	baseline=36	actual=36	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	128	baseline=36	actual=36	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	129	baseline=34	actual=34	pageDeviation=0.00%
PAGE	jurisprudence/philosophy-of-law.pdf	130	baseline=17	actual=17	pageDeviation=0.00%
Warning: TT: undefined function: 32
WHOLE	modern-history/outline-notes.pdf	pages=18	baselineNonemptyLines=463	actualTextBlocks=483	deviationPercent=4.32	AC1=PASS
PAGE	modern-history/outline-notes.pdf	1	baseline=29	actual=49	pageDeviation=68.97%
PAGE	modern-history/outline-notes.pdf	2	baseline=25	actual=25	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	3	baseline=26	actual=26	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	4	baseline=27	actual=27	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	5	baseline=27	actual=27	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	6	baseline=23	actual=23	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	7	baseline=28	actual=28	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	8	baseline=28	actual=28	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	9	baseline=26	actual=26	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	10	baseline=26	actual=26	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	11	baseline=26	actual=26	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	12	baseline=27	actual=27	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	13	baseline=25	actual=25	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	14	baseline=26	actual=26	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	15	baseline=26	actual=26	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	16	baseline=27	actual=27	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	17	baseline=29	actual=29	pageDeviation=0.00%
PAGE	modern-history/outline-notes.pdf	18	baseline=12	actual=12	pageDeviation=0.00%
```

扫描件的 `baselineTextPages=0/7` 中，`7` 是直接按 `` 拆分得到的段数，包含末尾换页后的空段；物理页数为 `pages=6`。扫描件不计入 AC1，原生 PDF 的整份行数不受这个空段影响。

**2. 独立汇总及所选页的偏差定位**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-real.mts 2>&1 | tee /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-real.log
```

**真实输出**

```text
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
WHOLE linear-algebra/notes.pdf pages=116 baselineLines=3878 actualBlocks=3975 deviation=2.50% AC1=PASS
PAGE linear-algebra/notes.pdf 1: baselineNonemptyLines=36 actualBlocks=34 (page deviation 5.56%, locational only)
PAGE linear-algebra/notes.pdf 35: baselineNonemptyLines=65 actualBlocks=24 (page deviation 63.08%, locational only)
PAGE linear-algebra/notes.pdf 37: baselineNonemptyLines=41 actualBlocks=81 (page deviation 97.56%, locational only)
PAGE linear-algebra/notes.pdf 41: baselineNonemptyLines=31 actualBlocks=67 (page deviation 116.13%, locational only)
PAGE linear-algebra/notes.pdf 42: baselineNonemptyLines=40 actualBlocks=73 (page deviation 82.50%, locational only)
PAGE linear-algebra/notes.pdf 43: baselineNonemptyLines=54 actualBlocks=92 (page deviation 70.37%, locational only)
PAGE linear-algebra/notes.pdf 100: baselineNonemptyLines=59 actualBlocks=34 (page deviation 42.37%, locational only)
WHOLE jurisprudence/philosophy-of-law.pdf pages=130 baselineLines=4652 actualBlocks=4546 deviation=2.28% AC1=PASS
PAGE jurisprudence/philosophy-of-law.pdf 1: baselineNonemptyLines=24 actualBlocks=24 (page deviation 0.00%, locational only)
PAGE jurisprudence/philosophy-of-law.pdf 4: baselineNonemptyLines=31 actualBlocks=39 (page deviation 25.81%, locational only)
PAGE jurisprudence/philosophy-of-law.pdf 8: baselineNonemptyLines=40 actualBlocks=38 (page deviation 5.00%, locational only)
Warning: TT: undefined function: 32
WHOLE modern-history/outline-notes.pdf pages=18 baselineLines=463 actualBlocks=483 deviation=4.32% AC1=PASS
PAGE modern-history/outline-notes.pdf 1: baselineNonemptyLines=29 actualBlocks=49 (page deviation 68.97%, locational only)
PAGE modern-history/outline-notes.pdf 2: baselineNonemptyLines=25 actualBlocks=25 (page deviation 0.00%, locational only)
```

**3. 抽检行定位：实际块 ID、文本与 bbox**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-spotcheck.mts > /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-spotcheck.log 2>&1; rc=$?; cat /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac1-spotcheck.log; printf '\nCOMMAND_EXIT=%s\n' "$rc"; exit "$rc"
```

**真实输出**

```text
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
FILE linear-algebra/notes.pdf
PAGE 1 actualBlocks=34
L1	body	"视频：《线性代数》——宋浩老师"	bbox={"x0":0.15121951219512195,"y0":0.050741163055872195,"x1":0.37057380904387555,"y1":0.06143101482326102}
L2	body	"笔记：我只想S leep"	bbox={"x0":0.7167069811193979,"y0":0.050741163055872195,"x1":0.8490694080494523,"y1":0.06143101482326102}
L3	body	"第一章：行列式"	bbox={"x0":0.42943291003157963,"y0":0.08568510072215886,"x1":0.5705334945911442,"y1":0.09993823641201063}
L4	body	"P1 1.1二阶三阶行列式"	bbox={"x0":0.15121951219512195,"y0":0.10421417711896619,"x1":0.3578243633676006,"y1":0.11846731280881796}
L5	body	"二阶行列式：2行2列4个元素."	bbox={"x0":0.15121951219512195,"y0":0.1412723299125807,"x1":0.43850366189612305,"y1":0.15552546560243247}
L6	body	"如：a c d b=ad−cb；a a 11 21 a a 12 22=a a 11 22−a a 12 21，其中a ij，i为行标，j为列标.从"	bbox={"x0":0.15121951219512195,"y0":0.16604266755517594,"x1":0.8489887791439897,"y1":0.20544613625141817}
L7	body	"左上角到右下角的线叫主对角线，从右上角到左下角的线叫次对角线."	bbox={"x0":0.15121951219512195,"y0":0.21538863549980988,"x1":0.7661425787811597,"y1":0.22964177118966164}
L8	body	"例1.−1 1= (−1)−21."	bbox={"x0":0.15121951219512195,"y0":0.25819064703731043,"x1":0.423385742121884,"y1":0.2846541543139491}
L9	body	"2"	bbox={"x0":0.2160040773099524,"y0":0.27948458650899405,"x1":0.26884085707925476,"y1":0.29449311492778407}
L10	body	"爱辈"	bbox={"x0":0.20198335960747008,"y0":0.3148710613019934,"x1":0.26119311931346684,"y1":0.3291687275797439}
PAGE 41 actualBlocks=67
L1	body	"视频：《线性代数》——宋浩老师"	bbox={"x0":0.15121951219512195,"y0":0.050741163055872195,"x1":0.37057380904387555,"y1":0.06143101482326102}
L2	body	"笔记：我只想S leep"	bbox={"x0":0.7167069811193979,"y0":0.050741163055872195,"x1":0.8490694080494523,"y1":0.06143101482326102}
L3	body	"1 2 1"	bbox={"x0":0.2192055918232631,"y0":0.08936627790735219,"x1":0.32593204153402155,"y1":0.10472873199528868}
L4	body	""	bbox={"x0":0.21920559528668143,"y0":0.1035093615070141,"x1":0.22688620159615386,"y1":0.11775514510878167}
L5	body	""	bbox={"x0":0.31825143868796746,"y0":0.10350941850944667,"x1":0.3259320449974399,"y1":0.11775520211121425}
L6	body	"例1.将−1−1 0化为标准形."	bbox={"x0":0.15121951219512195,"y0":0.11069540867306865,"x1":0.43971309547806214,"y1":0.13542854427974152}
L7	body	"0 1 1"	bbox={"x0":0.21920560254084187,"y0":0.13079341884025242,"x1":0.3259320522516003,"y1":0.14629987844333278}
L8	body	""	bbox={"x0":0.21920560616431306,"y0":0.14442187334899445,"x1":0.2268862124737855,"y1":0.15866765695076201}
L9	body	""	bbox={"x0":0.31825144956559903,"y0":0.1444219303514269,"x1":0.32593205587507146,"y1":0.15866771395319446}
L10	body	"1 3 2"	bbox={"x0":0.21920560943755088,"y0":0.15341198763986835,"x1":0.32593205914830936,"y1":0.17097888496706742}
FILE jurisprudence/philosophy-of-law.pdf
PAGE 1 actualBlocks=24
L1	body	"The Project Gutenberg eBook of An Introduction to the Philosophy of Law"	bbox={"x0":0.07762714137337877,"y0":0.04526514868213383,"x1":0.9223539940336312,"y1":0.06344696705334593}
L2	body	"This eBook is for the use of anyone anywhere in the United States and most other parts of the"	bbox={"x0":0.09436274116625816,"y0":0.08712120849116167,"x1":0.938291457035893,"y1":0.10227272301136363}
L3	body	"world at no cost and with almost no restrictions whatsoever. You may copy it, give it away or"	bbox={"x0":0.09436274116625816,"y0":0.10984848027146468,"x1":0.9280566315643054,"y1":0.12499999479166662}
L4	body	"re-use it under the terms of the Project Gutenberg License included with this eBook or online"	bbox={"x0":0.09436274116625816,"y0":0.13257575205176766,"x1":0.935677865968322,"y1":0.14772726657196963}
L5	body	"at www.gutenberg.org. If you are not located in the United States, you will have to check the"	bbox={"x0":0.09436274116625816,"y0":0.15530302383207067,"x1":0.9263901688062901,"y1":0.17045453835227262}
L6	body	"laws of the country where you are located before using this eBook."	bbox={"x0":0.09436274116625816,"y0":0.17803029561237366,"x1":0.6975647156926451,"y1":0.19318181013257563}
L7	body	"Title: An Introduction to the Philosophy of Law"	bbox={"x0":0.09436274116625816,"y0":0.21590908191287875,"x1":0.5171751291147609,"y1":0.23106059643308072}
L8	body	"Author: Roscoe Pound"	bbox={"x0":0.09436274116625816,"y0":0.25378786821338384,"x1":0.2966179656997411,"y1":0.2689393827335858}
L9	body	"Release date: April 28,2010[eBook #32168]"	bbox={"x0":0.09436274116625816,"y0":0.31439392629419194,"x1":0.4873597310051083,"y1":0.3295454408143939}
L10	body	"Most recently updated: January 6,2021"	bbox={"x0":0.1727941104473039,"y0":0.3371211980744949,"x1":0.529243104962909,"y1":0.3522727125946969}
PAGE 4 actualBlocks=39
L1	body	"treating them in terms of the eighteenth-century natural law or the nineteenth-century"	bbox={"x0":0.055147056525735295,"y0":0.037878786300504945,"x1":0.9448377207013684,"y1":0.053030300820706894}
L2	body	"metaphysical jurisprudence which stand for philosophy in the general understanding of lawyers."	bbox={"x0":0.055147056525735295,"y0":0.06060605808080823,"x1":0.9276442080667837,"y1":0.07575757260101018}
L3	body	"R O S C O E P O U N D."	bbox={"x0":0.827282441020093,"y0":0.09469696575126287,"x1":0.9448502672763351,"y1":0.10984848027146482}
L4	body	"Harvard Law School,"	bbox={"x0":0.055147056525735295,"y0":0.12878787342171694,"x1":0.24339396525368237,"y1":0.14393938794191888}
L5	body	"October 25,1921."	bbox={"x0":0.07475489884599672,"y0":0.15151514520202022,"x1":0.2335167231407243,"y1":0.16666665972222217}
L6	body	"[Pg 12]"	bbox={"x0":0.8807827451634624,"y0":0.18434658332268003,"x1":0.9325638752258627,"y1":0.19696968876262635}
L7	body	"[Pg 13]"	bbox={"x0":0.8807827451634624,"y0":0.23548294482836168,"x1":0.9325638752258627,"y1":0.24810605026830804}
L8	body	"Contents"	bbox={"x0":0.4347043323775148,"y0":0.23768938403566928,"x1":0.5652841956793341,"y1":0.2604166558159723}
L9	body	"I.The Function of Legal Philosophy 15"	bbox={"x0":0.330633417596156,"y0":0.29450756348642676,"x1":0.6808294692350453,"y1":0.30965907800662873}
L10	body	"II.The End of Law"	bbox={"x0":0.32488893254139195,"y0":0.31912877458175526,"x1":0.48320627979483566,"y1":0.33428028910195723}
Warning: TT: undefined function: 32
FILE modern-history/outline-notes.pdf
PAGE 1 actualBlocks=49
L1	body	"中国近代史纲要知识点"	bbox={"x0":0.14705882352941177,"y0":0.12143939393939387,"x1":0.4093905228758171,"y1":0.14157828282828283}
L2	body	"第一章"	bbox={"x0":0.14705882352941177,"y0":0.16020202020202035,"x1":0.21589820261437911,"y1":0.17794191919191926}
L3	body	"近代的不平等条约与外国的侵略战争"	bbox={"x0":0.14705882352941177,"y0":0.19566919191919196,"x1":0.46195637254901967,"y1":0.2108207070707071}
L4	body	"将侵略战争与不平等条约及其特殊意义列举："	bbox={"x0":0.14705882352941177,"y0":0.2267297979797979,"x1":0.5392156862745098,"y1":0.24188131313131306}
L5	body	"侵略时间战争历史意义"	bbox={"x0":0.14705882352941177,"y0":0.26066919191919197,"x1":0.4109803921568628,"y1":0.2758207070707071}
L6	body	"不平等条签订时间不平等条约的特"	bbox={"x0":0.5121568627450981,"y0":0.26066919191919197,"x1":0.8519607843137255,"y1":0.2758207070707071}
L7	body	"战争"	bbox={"x0":0.14705882352941177,"y0":0.28021464646464656,"x1":0.18627450980392157,"y1":0.2953661616161617}
L8	body	"约"	bbox={"x0":0.5121568627450981,"y0":0.28021464646464656,"x1":0.5317647058823529,"y1":0.2953661616161617}
L9	body	"（猜测不殊意义"	bbox={"x0":0.6096078431372549,"y0":0.28021464646464656,"x1":0.7735294117647058,"y1":0.2953661616161617}
L10	body	"做重点）"	bbox={"x0":0.6096078431372549,"y0":0.2999116161616161,"x1":0.6880392156862745,"y1":0.3150631313131313}
PAGE 2 actualBlocks=25
L1	body	"反侵略战争失败及其原因"	bbox={"x0":0.14705882352941177,"y0":0.09097222222222216,"x1":0.36352647058823534,"y1":0.10612373737373731}
L2	body	"近代史中国人民第一次大规模的反侵略战争："	bbox={"x0":0.14705882352941177,"y0":0.12248683262819395,"x1":0.5392156862745098,"y1":0.13839520202020206}
L3	body	"三元里人民的抗英斗争"	bbox={"x0":0.14705882352941177,"y0":0.154304292929293,"x1":0.3431372549019608,"y1":0.16945580808080815}
L4	body	"各大反侵略战争失败原因："	bbox={"x0":0.14705882352941177,"y0":0.18582142858778983,"x1":0.38235294117647056,"y1":0.20172979797979795}
L5	body	"1.社会制度的腐败（最重要的原因）"	bbox={"x0":0.14705882352941177,"y0":0.21748737373737373,"x1":0.4601960784313725,"y1":0.23279040404040405}
L6	body	"2.经济技术的落后（重要原因而非决定因素）"	bbox={"x0":0.14705882352941177,"y0":0.24854797979797982,"x1":0.5386274509803921,"y1":0.26369949494949496}
L7	body	"瓜分中国图谋的失败"	bbox={"x0":0.14705882352941177,"y0":0.28081944444444445,"x1":0.3241154411764706,"y1":0.2959709595959596}
L8	body	"重要原因："	bbox={"x0":0.14705882352941177,"y0":0.3123365801029414,"x1":0.24509803921568626,"y1":0.32824494949494953}
L9	body	"帝国主义列强之间的矛盾与制约"	bbox={"x0":0.14705882352941177,"y0":0.34415277777777775,"x1":0.4215686274509804,"y1":0.35930429292929295}
L10	body	"根本原因："	bbox={"x0":0.14705882352941177,"y0":0.3756699134362747,"x1":0.24509803921568626,"y1":0.39157828282828283}

COMMAND_EXIT=0
```

**4. 抽检原页的独立基线文本：直接调用 `pdftotext`**

```bash
cd H:/ExamGraph && for spec in 'linear-algebra/notes.pdf 41' 'jurisprudence/philosophy-of-law.pdf 4' 'modern-history/outline-notes.pdf 1'; do set -- $spec; printf '\n=== %s page %s ===\n' "$1" "$2"; MSYS_NO_PATHCONV=1 wsl.exe --exec pdftotext -f "$2" -l "$2" -layout "/mnt/h/ExamGraph/data/fixtures/pptx/$1" - 2>/dev/null | python -I -c "import sys; [print(line.rstrip()) for line in sys.stdin if line.strip()]" | head -20; done
```

**该次终端原文节选**（每页摘取与第 3 项块定位相关的行，未改写行内容）

```text
=== linear-algebra/notes.pdf page 41 ===
      1 2      1
                
        −1 −1   0
例 1.将             化为标准形.
      0 1      1
```

```text
=== jurisprudence/philosophy-of-law.pdf page 4 ===
                                           Contents                                          [Pg 13]
                               I.The Function of Legal Philosophy 15
                              II.The End of Law                   59
```

```text
=== modern-history/outline-notes.pdf page 1 ===
侵略   时间      战争历史意义       不平等条 签订时间     不平等条约的特
战争                        约    （猜测不     殊意义
                               做重点）
```

首次运行的仓库脚本会写 `data/reports/parse01/summary.json`（见第七节）；其输出不作为上述独立命令的证据，也不需要运行它来复现。

**判定**：`PASS`。门槛只比较每份整份汇总，不按页级偏差拒绝样本。

### AC2

**执行命令：独立扫描全部 manifest PDF 的文本块坐标**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac2-detail.mts > /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac2-detail.log 2>&1; rc=$?; cat /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac2-detail.log; printf '\nCOMMAND_EXIT=%s\n' "$rc"; exit "$rc"
```

**真实输出**

```text
data-structures/exam-papers-p1-6.pdf: pages=6, nativeTextLayerExpected=false, hasTextPages=0/6, locatedTextBlocks=0/0, missingBBox=0, coordinateViolations=0
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
linear-algebra/notes.pdf: pages=116, nativeTextLayerExpected=true, hasTextPages=116/116, locatedTextBlocks=3975/3975, missingBBox=0, coordinateViolations=0
jurisprudence/philosophy-of-law.pdf: pages=130, nativeTextLayerExpected=true, hasTextPages=130/130, locatedTextBlocks=4546/4546, missingBBox=0, coordinateViolations=0
Warning: TT: undefined function: 32
modern-history/outline-notes.pdf: pages=18, nativeTextLayerExpected=true, hasTextPages=18/18, locatedTextBlocks=483/483, missingBBox=0, coordinateViolations=0

COMMAND_EXIT=0
```

**判定**：`PASS`。原生文本块全部可定位且坐标有效；扫描件的 `0/0` 不作定位率。

### AC3

**1. 生成独立标题夹具**

```bash
python -I C:/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/create-five-title-fixtures.py && cd H:/ExamGraph && pnpm --filter @examgraph/api exec vitest run src/adapters/pdf-title.test.ts --silent=false --reporter=verbose
```

**该次组合执行的 Python 阶段原文（此处不摘录后续 Vitest 阶段）**

```text
title-linear-algebra.pdf: expectedTitle='Linear Algebra' sizePt=29 page=500x200
title-data-structures.pdf: expectedTitle='Data Structures' sizePt=30 page=500x200
title-modern-history.pdf: expectedTitle='Modern History' sizePt=28 page=500x200
title-philosophy-of-law.pdf: expectedTitle='Philosophy of Law' sizePt=28 page=500x200
title-microeconomics.pdf: expectedTitle='Microeconomics' sizePt=30 page=500x200
```

**2. 用真实宿主解析上述五个独立标题夹具**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac3-five-fixtures.mts 2>&1 | tee /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac3-five-fixtures.log
```

**真实输出**

```text
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"file":"title-linear-algebra.pdf","knownTitle":"Linear Algebra","page":1,"hasTextLayer":true,"titleBlockId":"L1","role":"title","fontSize":0.145,"bboxArea":0.05888682,"titleBlockCount":1,"result":"PASS"}
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"file":"title-data-structures.pdf","knownTitle":"Data Structures","page":1,"hasTextLayer":true,"titleBlockId":"L1","role":"title","fontSize":0.15,"bboxArea":0.067014,"titleBlockCount":1,"result":"PASS"}
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"file":"title-modern-history.pdf","knownTitle":"Modern History","page":1,"hasTextLayer":true,"titleBlockId":"L1","role":"title","fontSize":0.14,"bboxArea":0.05749856000000002,"titleBlockCount":1,"result":"PASS"}
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"file":"title-philosophy-of-law.pdf","knownTitle":"Philosophy of Law","page":1,"hasTextLayer":true,"titleBlockId":"L1","role":"title","fontSize":0.14,"bboxArea":0.0692664,"titleBlockCount":1,"result":"PASS"}
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"file":"title-microeconomics.pdf","knownTitle":"Microeconomics","page":1,"hasTextLayer":true,"titleBlockId":"L1","role":"title","fontSize":0.15,"bboxArea":0.07101899999999997,"titleBlockCount":1,"result":"PASS"}
```

**3. 原生样本首页人工标题与解析块对照**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac3-real-blocks.mts 2>&1 | tee /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac3-real-blocks.log
```

**真实输出**

```text
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
PDF=linear-algebra/notes.pdf page=1 titleBlocks=0 totalBlocks=34
L1	body	font=0.0107	area=0.0023	"视频：《线性代数》——宋浩老师"
L2	body	font=0.0107	area=0.0014	"笔记：我只想S leep"
L3	body	font=0.0143	area=0.0020	"第一章：行列式"
L4	body	font=0.0143	area=0.0029	"P1 1.1二阶三阶行列式"
L5	body	font=0.0143	area=0.0041	"二阶行列式：2行2列4个元素."
L6	body	font=0.0143	area=0.0275	"如：a c d b=ad−cb；a a 11 21 a a 12 22=a a 11 22−a a 12 21，其中a ij，i为行标，j为列标.从"
L7	body	font=0.0143	area=0.0088	"左上角到右下角的线叫主对角线，从右上角到左下角的线叫次对角线."
L8	body	font=0.0186	area=0.0072	"例1.−1 1= (−1)−21."
L9	body	font=0.0150	area=0.0008	"2"
L10	body	font=0.0143	area=0.0008	"爱辈"
L11	body	font=0.0143	area=0.0017	"=爱你-辈子."
L12	body	font=0.0143	area=0.0006	"例2."
L13	body	font=0.0143	area=0.0008	"子你"
L14	body	font=0.0143	area=0.0008	"宋帅"
L15	body	font=0.0143	area=0.0017	"=宋浩-帅哥."
L16	body	font=0.0143	area=0.0006	"例3."
L17	body	font=0.0143	area=0.0008	"哥浩"
L18	body	font=0.0143	area=0.0017	"三阶行列式："
L19	body	font=0.0144	area=0.0010	"1 2 3"
L20	body	font=0.0144	area=0.0079	"4 5 6=159+267+483−357−249− 1 68."
L21	body	font=0.0144	area=0.0010	"7 8 9"
L22	body	font=0.0143	area=0.0099	"（Ps：在三阶行列式的计算过程中，可将第一列与第二列写在右边，这样便是三"
L23	body	font=0.0143	area=0.0033	"个主对角减去三个次对角."
L24	body	font=0.0144	area=0.0014	"1 2 3 1 2"
L25	body	font=0.0144	area=0.0085	"4 5 6 4 5=159+267+483−357−249− 1 68.）"
L26	body	font=0.0144	area=0.0014	"7 8 9 7 8"
L27	body	font=0.0152	area=0.0011	"1 0"
L28	body	font=0.0152	area=0.0090	"例1.11= +  1 1 1 0+ 1 00−00−   − 1 1 1 1 0."
L29	body	font=0.0144	area=0.0010	"0 0 1"
L30	body	font=0.0147	area=0.0067	"排列：由1 2，， ，n组成的一个有序数组叫n级排列."
L31	body	font=0.0144	area=0.0101	"如：123 132 213 231 312 321为3级排列；3145不是排列，因为没有2，排列的"
L32	body	font=0.0143	area=0.0019	"中间不能缺数."
L33	body	font=0.0185	area=0.0051	"n级排列：n n(−1)321=n!"
L34	body	font=0.0107	area=0.0001	"1"
PDF=jurisprudence/philosophy-of-law.pdf page=1 titleBlocks=0 totalBlocks=24
L1	body	font=0.0182	area=0.0154	"The Project Gutenberg eBook of An Introduction to the Philosophy of Law"
L2	body	font=0.0152	area=0.0128	"This eBook is for the use of anyone anywhere in the United States and most other parts of the"
L3	body	font=0.0152	area=0.0126	"world at no cost and with almost no restrictions whatsoever. You may copy it, give it away or"
L4	body	font=0.0152	area=0.0127	"re-use it under the terms of the Project Gutenberg License included with this eBook or online"
L5	body	font=0.0152	area=0.0126	"at www.gutenberg.org. If you are not located in the United States, you will have to check the"
L6	body	font=0.0152	area=0.0091	"laws of the country where you are located before using this eBook."
L7	body	font=0.0152	area=0.0064	"Title: An Introduction to the Philosophy of Law"
L8	body	font=0.0152	area=0.0031	"Author: Roscoe Pound"
L9	body	font=0.0152	area=0.0060	"Release date: April 28,2010[eBook #32168]"
L10	body	font=0.0152	area=0.0054	"Most recently updated: January 6,2021"
L11	body	font=0.0152	area=0.0025	"Language: English"
L12	body	font=0.0152	area=0.0092	"Other information and formats:www.gutenberg.org/ebooks/32168"
L13	body	font=0.0152	area=0.0091	"Credits: Produced by The Online Distributed Proofreading Team at"
L14	body	font=0.0152	area=0.0081	"https://www.pgdp.net (This fi le was produced from images"
L15	body	font=0.0152	area=0.0071	"generously made available by The Internet Archive)"
L16	body	font=0.0152	area=0.0128	"*** START OF THE PROJECT GUTENBERG EBOOK AN INTRODUCTION TO THE PHILOSOPHY OF"
L17	body	font=0.0152	area=0.0011	"LAW ***"
L18	body	font=0.0303	area=0.0156	"AN INTRODUCTION TO THE"
L19	body	font=0.0303	area=0.0123	"PHILOSOPHY OF LAW"
L20	body	font=0.0126	area=0.0049	"THE ADDRESSES CONTAINED IN THIS BOOK WERE"
L21	body	font=0.0126	area=0.0038	"DELIVERED IN THE WILLIAM L. STORRS"
L22	body	font=0.0126	area=0.0036	"LECTURE SERIES,1921, BEFORE THE"
L23	body	font=0.0126	area=0.0035	"LAW SCHOOL OF YALE UNIVERSITY,"
L24	body	font=0.0126	area=0.0028	"NEW HAVEN, CONNECTICUT"
Warning: TT: undefined function: 32
PDF=modern-history/outline-notes.pdf page=1 titleBlocks=0 totalBlocks=49
L1	body	font=0.0201	area=0.0053	"中国近代史纲要知识点"
L2	body	font=0.0177	area=0.0012	"第一章"
L3	body	font=0.0152	area=0.0048	"近代的不平等条约与外国的侵略战争"
L4	body	font=0.0152	area=0.0059	"将侵略战争与不平等条约及其特殊意义列举："
L5	body	font=0.0152	area=0.0040	"侵略时间战争历史意义"
L6	body	font=0.0152	area=0.0051	"不平等条签订时间不平等条约的特"
L7	body	font=0.0152	area=0.0006	"战争"
L8	body	font=0.0152	area=0.0003	"约"
L9	body	font=0.0152	area=0.0025	"（猜测不殊意义"
L10	body	font=0.0152	area=0.0012	"做重点）"
L11	body	font=0.0152	area=0.0113	"鸦片1840-中国近代史的起点，开中英《南1842年中国近代史的第"
L12	body	font=0.0152	area=0.0079	"战争1842始沦为半殖民地半封建京条约》"
L13	body	font=0.0152	area=0.0018	"一个不平等条"
L14	body	font=0.0152	area=0.0030	"社会，有识之士开始寻"
L15	body	font=0.0152	area=0.0021	"约，割让香港岛"
L16	body	font=0.0152	area=0.0015	"找救国道路"
L17	body	font=0.0152	area=0.0009	"给英国"
L18	body	font=0.0152	area=0.0022	"中美《望1844"
L19	body	font=0.0152	area=0.0021	"扩大领事裁判权"
L20	body	font=0.0152	area=0.0012	"厦条约》"
L21	body	font=0.0152	area=0.0021	"范围，从此外国"
L22	body	font=0.0152	area=0.0021	"人可以在中国横"
L23	body	font=0.0152	area=0.0009	"行不法"
L24	body	font=0.0152	area=0.0039	"第二1856-火烧圆明园"
L25	body	font=0.0152	area=0.0012	"与俄国签"
L26	body	font=0.0152	area=0.0021	"割让领土最多，"
L27	body	font=0.0152	area=0.0020	"次鸦1860"
L28	body	font=0.0152	area=0.0012	"订的一系"
L29	body	font=0.0152	area=0.0018	"共150多万平"
L30	body	font=0.0152	area=0.0006	"片战"
L31	body	font=0.0152	area=0.0009	"列条约"
L32	body	font=0.0152	area=0.0009	"方公里"
L33	body	font=0.0152	area=0.0003	"争"
L34	body	font=0.0152	area=0.0023	"中英《天1858"
L35	body	font=0.0152	area=0.0021	"允许外国公使常"
L36	body	font=0.0152	area=0.0012	"津条约》"
L37	body	font=0.0152	area=0.0009	"驻北京"
L38	body	font=0.0152	area=0.0113	"甲午1894-北洋水师全军覆没，洋中日《马1895年割让台湾及其附"
L39	body	font=0.0152	area=0.0079	"战争1895务运动的失败，加剧了关条约》"
L40	body	font=0.0152	area=0.0021	"属岛屿，澎湖列"
L41	body	font=0.0152	area=0.0030	"帝国主义的侵略，激发"
L42	body	font=0.0152	area=0.0003	"岛"
L43	body	font=0.0152	area=0.0024	"了普遍的民族觉醒"
L44	body	font=0.0152	area=0.0112	"八国1900-彻底沦为半殖民地半封《辛丑条1901年赔款最多，赔款"
L45	body	font=0.0152	area=0.0037	"联军1901建社会"
L46	body	font=0.0152	area=0.0006	"约》"
L47	body	font=0.0152	area=0.0017	"4.5亿两白银"
L48	body	font=0.0152	area=0.0006	"侵华"
L49	body	font=0.0152	area=0.0006	"战争"
```

**4. 单独执行仓库五标题测试（辅助证据，不作实样证据）**

```bash
cd H:/ExamGraph && pnpm --filter @examgraph/api exec vitest run src/adapters/pdf-title.test.ts --silent=false --reporter=verbose
```

**该次执行的原始汇总行**

```text
 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  21:12:09
   Duration  434ms (import 62%, tests 27%, transform 8%, worker 2%)
```

**5. 无标题 PDF 控制**

```bash
cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/no-title-controlled.mts
```

**真实输出**

```text
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"fixture":"no-title.pdf","page":1,"hasTextLayer":true,"blockCount":4,"titleBlocks":0,"roles":["body","body","body","body"]}
```

**判定**：`FAIL`。原生样本人工标题的期望 title ID 无实际匹配（预期章节/书名块 `role=title`，实际全为 `body`）；两份独立 fixture 标题命中，不能抵销三份真实 PDF 首页失败。无标题控制页符合“无标题”结果。

### AC4

**1. 运行真实扫描样本的 OCR 降级与零文本假适配器；该次执行的短文本探针实际读取的是 `title-pdf-a.pdf`，不是前置命令生成的 `short-title.pdf`**

```bash
python -I C:/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/create-short-fixture.py && cd H:/ExamGraph && pnpm exec tsx /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac4.mts 2>&1 | tee /c/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/ac4.log
```

**真实输出**

```text
C:\Users\lx8nb\AppData\Local\Temp\examgraph-parse01-r2.egSQsH\short-title.pdf
real unmarked scan auto-detection: pages=6, nativeTextEmpty=true, calls=6, callsInPageOrder=1,2,3,4,5,6, dimensionsMatchPdfJs=true, diagnosticsPerPage=ocr_degraded, result=PASS
real scan explicit scan-page marker: pages=6, nativeTextEmpty=true, calls=6, callsInPageOrder=1,2,3,4,5,6, dimensionsMatchPdfJs=true, diagnosticsPerPage=ocr_degraded, result=PASS
unmarked empty-text fake-adapter fallback: page=7, hasTextLayer=false, call={"page":7,"width":200,"height":100}, ocrDegraded=true, result=PASS
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
real short-title text control: pages=1, hasTextLayer=true, OCRcalls=0, titleText="Known first page title A", result=PASS
```

**2. 直接核实 manifest 指定扫描件的原生片段数，并读取仅含 `Unit 4` 的 PDF 作对照**

```bash
cd H:/ExamGraph && pnpm exec tsx -e "(async()=>{const {readFile}=await import('node:fs/promises');const {createPdfJsAdapter}=await import('./apps/api/src/adapters/pdfjs.ts');const {parsePdf}=await import('./packages/docparse/src/pdf/parse.ts');const dir='data/fixtures/pptx/';const sample=JSON.parse(await readFile(dir+'manifest.json','utf8')).ocrDegradationSample;const bytes=new Uint8Array(await readFile(dir+sample));const adapter=createPdfJsAdapter();const doc=await adapter.open(bytes);try{for(const p of doc.pages){const f=await doc.getTextFragments(p.page);console.log(JSON.stringify({sample,...p,nativeFragments:Array.isArray(f)?f.length:f}));if(!Array.isArray(f)||f.length!==0)process.exitCode=1;}}finally{await doc.close?.();}let calls=0;const short=new Uint8Array(await readFile('C:/Users/lx8nb/AppData/Local/Temp/examgraph-parse01-r2.egSQsH/short-title.pdf'));const [p]=await parsePdf({bytes:short,adapter,ocr:{async recognize(r){calls++;return {coordinateSpace:{unit:'pt',origin:'top-left',width:r.width,height:r.height},coordinatesTrusted:true,fragments:[]};}}});console.log(JSON.stringify({page:p.page,text:p.blocks.map(b=>b.text),hasTextLayer:p.hasTextLayer,ocrCalls:calls,diagnostics:p.diagnostics??[]}));if(!p.hasTextLayer||calls)process.exitCode=1;})().catch(e=>{console.error(e);process.exitCode=1;})"
```

**真实输出**

```text
{"sample":"data-structures/exam-papers-p1-6.pdf","page":1,"width":595,"height":430.38,"nativeFragments":0}
{"sample":"data-structures/exam-papers-p1-6.pdf","page":2,"width":595,"height":436.13,"nativeFragments":0}
{"sample":"data-structures/exam-papers-p1-6.pdf","page":3,"width":595,"height":429.27,"nativeFragments":0}
{"sample":"data-structures/exam-papers-p1-6.pdf","page":4,"width":595,"height":430,"nativeFragments":0}
{"sample":"data-structures/exam-papers-p1-6.pdf","page":5,"width":595,"height":428.76,"nativeFragments":0}
{"sample":"data-structures/exam-papers-p1-6.pdf","page":6,"width":595,"height":431.37,"nativeFragments":0}
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
{"page":1,"text":["Unit 4"],"hasTextLayer":true,"ocrCalls":0,"diagnostics":[]}
```

**判定**：`PASS`。调用的是本地记录 adapter，不是生产 OCR 服务；此限制符合 AC4 evidence 范围。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | PASS，退出码 0 | 本轮在同一工作区亲自运行。完整日志原文及终端退出码见本节下方。关键原文包括 `Test Files 7 passed (7)` / `Tests 87 passed (87)`（docparse）、`合计：37 个文件，0 处违规`、`PASS 根 tsconfig 无错误` 和四种 strict negative probe PASS。DB 集成测试按环境 skip 6 项（38 passed / 6 skipped），不影响全命令退出码 0。 |
| `pnpm schema:check` | PASS | 本轮执行 `pnpm schema:check`，退出码 0；完整日志原文及终端退出码见本节下方，结尾 `全部 32 个 schema 一致`。 |
| PARSE-01 专项解析 | 通过测试，但 AC3 实样失败 | `pnpm --filter @examgraph/docparse exec vitest run src/__tests__/pdf.test.ts --silent=false --reporter=verbose`：`Test Files 1 passed (1)` / `Tests 8 passed (8)`；单独 title-fixture tests 2 passed。逐例输出在外部临时日志。单测通过不是 AC3 实样证据。 |
| PDF.js 宿主 adapter | PASS | `pnpm --filter @examgraph/api exec vitest run src/adapters/pdfjs.test.ts --silent=false --reporter=verbose`：`Test Files 1 passed (1)` / `Tests 2 passed (2)`。 |
| 公开契约 / 包边界 | PASS | `parsePdf` 与 adapter/options 类型从 `packages/docparse/src/index.ts` 导出；`pdfjs-dist` 在 `apps/api/package.json`，宿主 adapter 位于 `apps/api/src/adapters/pdfjs.ts`，没有把 pdfjs 放入 docparse runtime dependency；`pnpm verify` 的边界检查扫描 37 文件、0 违规。涉及的 DocPage/DocBlock schema 扩展已通过 schema 一致性检查；未见 API 路径改动。 |
| 密钥入库 | PASS | 本轮 `git status --short -- .env .env.* '**/.env' '**/.env.*'` 无输出；解析相关公开变更未添加密钥。 |
| 候选工作区 | 注意 | 验收开始时已有共享未提交变更；报告仅依据 `acdc117` + 该共同工作区判定，不更改源码、测试、规格、清单、索引或历史报告。验收中调用 `scripts/parse01-baseline.ts` 生成了 `data/reports/parse01/summary.json`；开始时的 `git status --short` 合并显示 `?? data/reports/`，不能据此确定该具体文件在运行前是否已存在。运行后的文件已复制到外部临时证据目录；清理请求被拒后未使用替代路径。补正不触碰该产物，也未将其作为验收依据。 |


<details>
<summary>`pnpm verify` 执行证据</summary>

**实际命令**

```bash
cd H:/ExamGraph && set -o pipefail; pnpm verify 2>&1 | tee /tmp/examgraph-parse01-r2.egSQsH/verify.log; result=${PIPESTATUS[0]}; printf '
COMMAND_EXIT=%s
' "$result"; exit "$result"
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
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/media typecheck: Done
packages/docparse typecheck: Done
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
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  20:19:20
packages/schema test:    Duration  318ms (import 67%, tests 21%, transform 10%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/engine test:  Test Files  1 passed (1)
packages/engine test:       Tests  1 passed (1)
packages/engine test:    Start at  20:19:21
packages/engine test:    Duration  289ms (import 46%, worker 25%, transform 21%, tests 8%)
packages/engine test: Done
packages/media test$ vitest run
packages/docparse test:  Test Files  7 passed (7)
packages/docparse test:       Tests  87 passed (87)
packages/docparse test:    Start at  20:19:21
packages/docparse test:    Duration  574ms (tests 48%, import 38%, transform 7%, worker 6%)
packages/docparse test: Done
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/db test:  Test Files  1 passed | 1 skipped (2)
packages/db test:       Tests  38 passed | 6 skipped (44)
packages/db test:    Start at  20:19:21
packages/db test:    Duration  782ms (import 95%, transform 2%, worker 2%, tests 1%)
packages/db test: Done
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  20:19:22
packages/media test:    Duration  177ms (import 49%, transform 23%, worker 19%, tests 9%, environment 1%)
packages/media test: Done
apps/web test:  Test Files  1 passed (1)
apps/web test:       Tests  1 passed (1)
apps/web test:    Start at  20:19:21
apps/web test:    Duration  1.28s (environment 79%, import 18%, tests 1%, transform 1%)
apps/web test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  20:19:23
packages/eval test:    Duration  171ms (import 49%, transform 22%, worker 17%, tests 11%, environment 1%)
packages/agent test:  Test Files  1 passed (1)
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  20:19:23
packages/agent test:    Duration  173ms (import 48%, transform 26%, worker 17%, tests 9%, environment 1%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test: {"level":30,"time":1796818764630,"pid":38892,"hostname":"BYDT","reqId":"req-1","req":{"method":"GET","url":"/health","host":"localhost:80","remoteAddress":"127.0.0.1"},"msg":"incoming request"}
apps/api test: {"level":30,"time":1796818764634,"pid":38892,"hostname":"BYDT","reqId":"req-1","res":{"statusCode":200},"responseTime":2.6195999999999913,"msg":"request completed"}
apps/api test:  Test Files  4 passed (4)
apps/api test:       Tests  12 passed (12)
apps/api test:    Start at  20:19:24
apps/api test:    Duration  602ms (import 71%, tests 22%, transform 5%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph


 Test Files  4 passed (4)
      Tests  49 passed (49)
   Start at  20:19:25
   Duration  2.76s (tests 96%, import 2%, transform 1%)

$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==

[packages/schema] 扫描 13 个源文件，命中 0 处

[packages/engine] 扫描 2 个源文件，命中 0 处

[packages/docparse] 扫描 22 个源文件，命中 0 处

合计：37 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
.tmp/strict-Vq2fqB/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-Vq2fqB/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-Vq2fqB/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-Vq2fqB/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.

COMMAND_EXIT=0
```

</details>


<details>
<summary>`pnpm schema:check` 执行证据</summary>

**实际命令**

```bash
cd H:/ExamGraph && set -o pipefail; pnpm schema:check 2>&1 | tee /tmp/examgraph-parse01-r2.egSQsH/schema-check.log; result=${PIPESTATUS[0]}; printf '
COMMAND_EXIT=%s
' "$result"; exit "$result"
```

**真实输出**

```text
$ tsx scripts/export-json-schema.ts --check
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

COMMAND_EXIT=0
```

</details>

## 八、规格疑问

- **疑问**：`feature_list.json` PARSE-01 tasks 将 title 定义为字号 `>= 页内 90 分位` 且归一化 bbox 面积 `>5%`；AC3 要求人工标定的标题满足字号分位规则。三份 manifest 原生文本 PDF 首页的真实章节/书名标题 bbox 面积实测约 `0.20%`、`1.23%–1.56%`、`0.53%`，均低于任务阈值并被标为 body；面积超过 5% 的独立大标题 fixture 则通过。`examgraph.md` §3.2 / §5.2 没有进一步说明 PDF 标题区域的面积口径。
- **建议**：负责人明确面积阈值是否硬性适用于真实行级 bbox，及 title area 的量化对象；后续修复和验收以同一裁决为准，保留当前真实 PDF 与无标题/短标题对照，不要改测试去迎合实现。
- **需裁决方**：项目负责人。

## 九、结论摘要（不超过 5 行）

本轮 PARSE-01 round 2 总判定 **FAIL**：AC1、AC2、AC4 PASS，AC3 FAIL。三份真实原生 PDF 首页的可识别人工标题均输出为 body，虽然五标题独立 fixture 和无标题控制通过。`pnpm verify` 与 `pnpm schema:check` 均通过；AC3 需先裁决 5% 面积阈值口径，再修复并由全新验收方复跑 AC3 与受影响 AC。
