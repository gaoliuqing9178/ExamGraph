# 验收报告 · PARSE-11

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-11 |
| feature_title | 解析回归测试集：8 门样本 + 畸形样本，作为 CI 阻断项，是 §9.4 可行性矩阵的数据来源 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T4** |
| 报告生成时间 | 2026-12-11 20:51 |
| 代码基线 | 分支 `dev`，HEAD `f3fce58` + 当前工作区待提交候选变更（工作目录 `H:\ExamGraph`） |
| 验收方 | `qa-independent-parse09-11-r1` |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **FAIL** | 在 8 门干净真实样本上 `pnpm test:parsers --require-render` 全绿（478 页 0 失败、PPTX 坐标 1709/1709 = 100%、PDF 坐标 9010/9010 = 100%、PPTX 转换 4/4 失配 0/4 = 0%）；但对真实样本 `microeconomics` 做变异测试破坏 2/12 页（16.7% > 10%）的 `slide*.xml` 后，因上游 `PARSE-09` 的 `summarizePageHealth` 将残留演讲者备注误判为可交付内容，`runParserRegression` 报 `failedPages: 0`、`failureRate: 0` 且门禁 `passed: true`，CI 失败页阻断门禁在带备注真实 PPTX 上失效（见 §六 AC1） |
| AC2 | **PASS** | 独立黑盒脚本逐一执行空 ZIP / 坏 ZIP / `.ppt` 旧格式（3/3 命中 415 结构化拒绝）、缺 `presentation.xml.rels`（415 `missing_relationships`）、超长文本（5 页 110,558 字符、首尾哨兵与 XML 实体完整、0 失败页）与 190 张图片（190 块全部抽出、VLM 精确收敛为 `page × area` 排序前 120、无未捕获异常）（见 §六 AC2） |
| AC3 | **PASS** | 直接读取工作区现存 `data/reports/parse-matrix.json`（未经本轮覆写），校验 `schemaVersion: "1.0.0"`、8 门唯一 `slug` 与 `manifest.json` 一一对应、全部 §9.4 / `/eval` 统计字段及汇总恒等式零违例，且与独立重跑产出确定性字段 0 差异（见 §六 AC3） |

## 三、通过 / 失败原因

### AC1 失败（受上游 `PARSE-09` 缺陷传导，导致 CI 10% 门禁变异测试失效）

- **期望**：按 `PARSE-11 AC1`（「逐课失败页率 ≤10%，真实 PPTX 坐标合法率 100%、长宽比失配率 ≤2%；失败率按 §9.4 的可见页可用性，另列 partial、空白及转换失败」）与 `examgraph.md §10.2`（「`test-parsers`：PPTX + PDF 解析回归（8 门样本，解析失败页 > 10% 阻断）」），当 8 门真实课程中任一门出现超过 10% 的幻灯片 `slide*.xml` 损坏（无法产出任何幻灯片正文/图片/表格块）时，`runParserRegression` 必须将其计入 `failedPages` 并令 `summary.passed = false` 阻断 CI。
- **实际**：
  1. 在干净 8 门样本上，`pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa.json` 退出码 `0`：8 门合计 478 页，失败页 `0/478`（最大逐课失败率 `0.00%`），PPTX 坐标合法 `1709/1709 = 100.00%`（另查严格 `x0 < x1 && y0 < y1` 零宽/零高块均为 0），PDF 坐标合法 `9010/9010 = 100.00%`，PPTX 转换 `4/4`、失配 `0/4 = 0.00%`（最大偏差 `0.0012%`）。
  2. **变异测试暴露门禁失明**：在临时副本中破坏真实样本 `microeconomics/friberg-supply-and-demand.pptx`（12 页均含演讲者备注）的 `slide2.xml` 与 `slide3.xml`（2/12 = **16.7% > 10%**），调用 `runParserRegression({ fixturesDir: tmpDir, skipRender: true })` 后实际得到：
     - `microeconomics.partialPages = 2`
     - `microeconomics.usablePartialPages = 2`、`microeconomics.unusablePartialPages = 0`
     - **`microeconomics.failedPages = 0`**、**`microeconomics.failureRate = 0`**
     - **`summary.passed = true`**、**`summary.failures = []`**（未阻断！）
- **定位**：
  - `scripts/test-parsers.ts:661` 调用 `summarizePageHealth(pages)` 计算每课 `failedPages` 与 `failureRate`；
  - 根因位于 `packages/docparse/src/errors.ts:203-208` 的 `hasDeliverableContent(page)` 未排除 `block.kind === 'note'`（详见 `qa_reports/PARSE-09-round1.md` §三）。
- **影响范围**：8 门真实课程矩阵中的 4 门 PPTX 有 2 门全页含备注（`microeconomics` 12/12、`physiology` 13/13），当前 CI 失败页率门禁对这两门课的整页 slide XML 损坏完全失效（即使 12/12 页全部损坏仍报告 `failureRate = 0`）。
- **严重级别**：P0（`PARSE-11` 核心价值即 CI 回归阻断，门禁对真实样本变异漏检属阻断级）。

### AC2 / AC3 通过要点

- **AC2**：4 类畸形与大输入用例均通过独立黑盒验证（详见 §六 AC2）。
- **AC3**：`data/reports/parse-matrix.json` 结构、8 门唯一标识、数值不变量及与独立重跑的确定性哈希全部吻合（详见 §六 AC3）。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 5.1 / Node v22.20.0 / pnpm 11.1.3 / tsx 4.23.15；Docker 中 `examgraph-libreoffice` 为 healthy。

```powershell
# 1) 干净 8 门回归实测（输出至临时路径，不覆写仓库内 data/reports/parse-matrix.json）
Set-Location H:\ExamGraph
pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa.json
Remove-Item -Recurse -Force .tmp/qa -ErrorAction SilentlyContinue

# 2) 复现 AC1 失败：在临时副本中破坏真实样本 microeconomics 的 2/12 页（16.7% > 10%）
@'
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runParserRegression } from './scripts/test-parsers.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const tmpDir = resolve('.tmp/qa/mutated-micro-repro');
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });
try {
  cpSync(resolve('data/fixtures/pptx'), tmpDir, { recursive: true });
  const microPath = join(tmpDir, 'microeconomics/friberg-supply-and-demand.pptx');
  const entries = unzipSync(new Uint8Array(readFileSync(microPath)));
  entries['ppt/slides/slide2.xml'] = strToU8('<p:sld><broken');
  entries['ppt/slides/slide3.xml'] = strToU8('<p:sld><broken');
  writeFileSync(microPath, zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) }));

  const report = await runParserRegression({ fixturesDir: tmpDir, skipRender: true });
  const microRow = report.courses.find((c) => c.slug === 'microeconomics');
  console.log(JSON.stringify({
    mutatedSlides: ['slide2.xml', 'slide3.xml'],
    expectedMinFailureRate: 2 / 12,
    gatePassed: report.summary.passed,
    gateFailures: report.summary.failures,
    microeconomics: {
      pages: microRow?.pages,
      textBlocks: microRow?.textBlocks,
      noteBlocks: microRow?.noteBlocks,
      partialPages: microRow?.partialPages,
      usablePartialPages: microRow?.usablePartialPages,
      unusablePartialPages: microRow?.unusablePartialPages,
      failedPages: microRow?.failedPages,
      failureRate: microRow?.failureRate,
    },
  }, null, 2));
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
'@ | pnpm exec tsx -
```

**复现稳定性**：每次必现（变异测试纯确定性，无随机性）。

**最小复现数据**：`data/fixtures/pptx/manifest.json` 及 8 门真实样本（其中变异对象为 `data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx` 的临时副本）。

## 五、解决方案

**修复方案 A（推荐）**

- **改动文件**：
  1. `packages/docparse/src/errors.ts`（与 `PARSE-09` 共用修复：在 `hasDeliverableContent` 排除 `block.kind === 'note'`，并调整 `normalBlankPages` 排除有非空备注的完整页，详见 `qa_reports/PARSE-09-round1.md` §五）；
  2. `scripts/parse11-matrix.test.ts`（新增门禁变异守卫：确认带备注 PPTX 超过 10% 幻灯片 `slide*.xml` 损坏时，经 `parsePptx → summarizePageHealth → evaluateMatrixThresholds` 必然产出 `failureRate > 0.1` 且 `passed === false`）；
  3. （可选顺带加固）`scripts/test-parsers.ts:685`：对 `sample.format === 'pdf' && sample.hasTextLayer` 的原生文本 PDF，将所有非 `note` 块均计入 `locatedBlocks`（而非仅在 `block.bbox !== undefined` 时计入），防止原生 PDF 若出现漏 bbox 块时被静默跳过；
  4. 修复后重新运行 `pnpm test:parsers --require-render` 确认 `data/reports/parse-matrix.json` 零异常并保持最新。
- **关键代码**：
  ```ts
  // packages/docparse/src/errors.ts
  export function hasDeliverableContent(page: DocPage): boolean {
    return page.blocks.some((block) => {
      if (block.kind === 'note') return false;
      if (block.kind === 'image') return true;
      return block.text.trim() !== '';
    });
  }

  // scripts/test-parsers.ts:685（可选加固）
  if (block.kind === 'note') continue;
  if (sample.format === 'pptx' || sample.hasTextLayer || block.bbox !== undefined) {
    locatedBlocks += 1;
    if (isValidNormalizedBBox(block, sample.format === 'pdf')) {
      validBBoxBlocks += 1;
    }
  }
  ```
- **回归风险**：干净 8 门真实课程全部无 `partial` 页且原生 PDF 9010/9010 块均有合法 bbox，重跑后 `parse-matrix.json` 的 8 门确定性数值与哈希保持一致；仅在真实发生 slide XML 损坏时准确拉响 >10% 门禁。
- **预计工作量**：0.5 小时（与 `PARSE-09` 修复合并落地，另加 30 s 重跑 `pnpm test:parsers`）。

**验收复跑清单**（修复后需由全新子代理开 round 2 重新执行的 AC）
- `PARSE-11`：AC1（含 `pnpm test:parsers --require-render` 与 `microeconomics` 2/12 坏页变异测试）、AC2、AC3；
- 同步复验前置 `PARSE-09` 的 AC1–AC3 与全量 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令 1（8 门真实样本 + LibreOffice 渲染，写临时文件并校验原矩阵零改动）**

```powershell
Set-Location H:\ExamGraph
$beforeHash = (Get-FileHash "H:\ExamGraph\data\reports\parse-matrix.json" -Algorithm SHA256).Hash
Write-Output "BEFORE_SHA256=$beforeHash"
pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa.json
$rc = $LASTEXITCODE
$afterHash = (Get-FileHash "H:\ExamGraph\data\reports\parse-matrix.json" -Algorithm SHA256).Hash
Write-Output "AFTER_SHA256=$afterHash"
Write-Output "EXIT_CODE=$rc"
```

**真实输出 1**

```text
BEFORE_SHA256=F74B9BE7D86CD5FC4814E1D463001D299E8DCBE41986948342BB45AAE170368F
$ tsx scripts/test-parsers.ts "--require-render" "--out" ".tmp/qa/parse-matrix-qa.json"
== PARSE-11 解析回归矩阵（8 门真实课程 + 4 类畸形/大输入） ==
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
  [PPTX] computer-networks  pages=144 text=1106 img=115 formula= 0 tables= 2 vlm= 67 fail=0/144 partial=0(u=0/f=0) blank=0 bbox=1256/1256 parse=2034ms render=converted(mismatch=false, dev=0.00%, 7512ms)
  [PDF ] data-structures    pages=  6 text=   6 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/6 partial=0(u=0/f=0) blank=0 bbox=6/6 parse=368ms render=native_pdf
  [PDF ] linear-algebra     pages=116 text=3975 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/116 partial=0(u=0/f=0) blank=0 bbox=3975/3975 parse=1637ms render=native_pdf
  [PPTX] probability        pages= 39 text= 202 img= 93 formula= 0 tables= 0 vlm= 47 fail=0/39 partial=0(u=0/f=0) blank=0 bbox=295/295 parse=448ms render=converted(mismatch=false, dev=0.00%, 8487ms)
  [PPTX] microeconomics     pages= 12 text=  77 img= 16 formula= 0 tables= 0 vlm= 16 fail=0/12 partial=0(u=0/f=0) blank=0 bbox=93/93 parse=65ms render=converted(mismatch=false, dev=0.00%, 3305ms)
  [PPTX] physiology         pages= 13 text=  58 img=  7 formula= 0 tables= 0 vlm=  7 fail=0/13 partial=0(u=0/f=0) blank=0 bbox=65/65 parse=47ms render=converted(mismatch=false, dev=0.00%, 3365ms)
  [PDF ] jurisprudence      pages=130 text=4546 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/130 partial=0(u=0/f=0) blank=0 bbox=4546/4546 parse=835ms render=native_pdf
  [PDF ] modern-history     pages= 18 text= 483 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/18 partial=0(u=0/f=0) blank=0 bbox=483/483 parse=83ms render=native_pdf

== 畸形与大输入回归（4 例） ==
  PASS  bad_zip        命中结构化 415 拒绝 3/3（empty_zip:not_a_pptx, corrupt_zip:corrupt_zip, legacy_ppt:legacy_ppt）
  PASS  missing_rels   结构化 415 诊断（reason=missing_relationships）
  PASS  long_text      页数=5 总字符=110558 schema合法=true 失败页=0
  PASS  many_images    抽取图片=190 候选=190 实际VLM调用=120/120

汇总：8 门合计 478 页，失败页 0（最大逐课失败率 0.00% ≤ 10%），PPTX 坐标合法率 100.00%，PPTX 转换 4/4（失配 0，率=0.00%）
报告已写入：H:\ExamGraph\.tmp\qa\parse-matrix-qa.json

PARSE-11 门禁全部通过
AFTER_SHA256=F74B9BE7D86CD5FC4814E1D463001D299E8DCBE41986948342BB45AAE170368F
EXIT_CODE=0
```

**执行命令 2（确定性比对 + 门禁阈值边界 + 真实 PPTX 零宽/零高坐标复核）**

```powershell
Set-Location H:\ExamGraph
@'
import { readFileSync } from 'node:fs';
import {
  evaluateMatrixThresholds,
  runParserRegression,
  validateMatrixReport,
} from './scripts/test-parsers.js';
import type { ParseMatrixReport } from './scripts/test-parsers.js';

const saved = JSON.parse(readFileSync('data/reports/parse-matrix.json', 'utf8')) as ParseMatrixReport;
const fresh = JSON.parse(readFileSync('.tmp/qa/parse-matrix-qa.json', 'utf8')) as ParseMatrixReport;

const diffs: string[] = [];
const deterministicKeys = [
  'slug', 'course', 'format', 'file', 'hasTextLayer', 'pages', 'textBlocks', 'imageBlocks',
  'formulaBlocks', 'tableCount', 'tableCellBlocks', 'noteBlocks', 'chartBlocks',
  'vlmCandidates', 'vlmCalls', 'ocrPages', 'completePages', 'normalBlankPages',
  'partialPages', 'usablePartialPages', 'unusablePartialPages', 'failedPages',
  'failureRate', 'locatedBlocks', 'validBBoxBlocks', 'bboxValidRate',
  'renderStatus', 'pdfPageCount', 'layoutMismatch', 'pageMapKind', 'deterministicDigest',
] as const;

for (let i = 0; i < 8; i += 1) {
  const s = saved.courses[i];
  const f = fresh.courses[i];
  for (const k of deterministicKeys) {
    if (JSON.stringify(s?.[k]) !== JSON.stringify(f?.[k])) {
      diffs.push(`${s?.slug}.${k}: saved=${JSON.stringify(s?.[k])} fresh=${JSON.stringify(f?.[k])}`);
    }
  }
}
console.log('FRESH_VS_SAVED_DIFFS', JSON.stringify({ diffCount: diffs.length, diffs }));

const baseRow = saved.courses[0]!;
const gFailAt10 = evaluateMatrixThresholds([{ ...baseRow, pages: 20, failedPages: 2, failureRate: 0.1 }]);
const gFailOver10 = evaluateMatrixThresholds([{ ...baseRow, pages: 20, failedPages: 3, failureRate: 0.15 }]);
const gPptxBboxFail = evaluateMatrixThresholds([{ ...baseRow, locatedBlocks: 100, validBBoxBlocks: 99, bboxValidRate: 0.99 }]);
const gPdfBboxFail = evaluateMatrixThresholds([{ ...saved.courses[2]!, locatedBlocks: 100, validBBoxBlocks: 99, bboxValidRate: 0.99 }]);
const gMismatch2Pct = evaluateMatrixThresholds([
  ...Array.from({ length: 49 }, (_, i) => ({ ...baseRow, slug: `ok-${i}`, layoutMismatch: false })),
  { ...baseRow, slug: 'mm-1', layoutMismatch: true },
]);
const gMismatchOver2Pct = evaluateMatrixThresholds([
  ...Array.from({ length: 48 }, (_, i) => ({ ...baseRow, slug: `ok-${i}`, layoutMismatch: false })),
  { ...baseRow, slug: 'mm-1', layoutMismatch: true },
]);
const gRenderFailed = evaluateMatrixThresholds([{ ...baseRow, renderStatus: 'failed', layoutMismatch: null }]);
const gRequireRenderSkipped = evaluateMatrixThresholds(
  [{ ...baseRow, renderStatus: 'skipped', layoutMismatch: null }],
  { requireRender: true },
);

let missingDirRejected = false;
try {
  await runParserRegression({ fixturesDir: 'H:/ExamGraph/data/fixtures/__no_such_dir__', skipRender: true });
} catch {
  missingDirRejected = true;
}

console.log('GATE_BOUNDARY_CHECKS', JSON.stringify({
  validateErrors: validateMatrixReport(fresh),
  failAt10Passed: gFailAt10.passed,
  failOver10Blocked: !gFailOver10.passed,
  pptxBbox99Blocked: !gPptxBboxFail.passed,
  pdfBbox99Blocked: !gPdfBboxFail.passed,
  mismatchExact2PctPassed: gMismatch2Pct.passed,
  mismatchOver2PctBlocked: !gMismatchOver2Pct.passed,
  renderFailedBlocked: !gRenderFailed.passed,
  requireRenderSkippedBlocked: !gRequireRenderSkipped.passed,
  missingDirRejected,
}));
'@ | pnpm exec tsx -
```

**真实输出 2**

```text
FRESH_VS_SAVED_DIFFS {"diffCount":0,"diffs":[]}
GATE_BOUNDARY_CHECKS {"validateErrors":[],"failAt10Passed":true,"failOver10Blocked":true,"pptxBbox99Blocked":true,"pdfBbox99Blocked":true,"mismatchExact2PctPassed":true,"mismatchOver2PctBlocked":true,"renderFailedBlocked":true,"requireRenderSkippedBlocked":true,"missingDirRejected":true}
```

**执行命令 3（证伪变异测试：在临时副本中破坏真实样本 `microeconomics` 2/12 = 16.7% 幻灯片 XML）**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runParserRegression } from './scripts/test-parsers.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const tmpDir = resolve('.tmp/qa/mutated-micro-repro');
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });
try {
  cpSync(resolve('data/fixtures/pptx'), tmpDir, { recursive: true });
  const microPath = join(tmpDir, 'microeconomics/friberg-supply-and-demand.pptx');
  const entries = unzipSync(new Uint8Array(readFileSync(microPath)));
  entries['ppt/slides/slide2.xml'] = strToU8('<p:sld><broken');
  entries['ppt/slides/slide3.xml'] = strToU8('<p:sld><broken');
  writeFileSync(microPath, zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) }));

  const report = await runParserRegression({ fixturesDir: tmpDir, skipRender: true });
  const microRow = report.courses.find((c) => c.slug === 'microeconomics');
  console.log(JSON.stringify({
    mutatedSlides: ['slide2.xml', 'slide3.xml'],
    expectedMinFailureRate: 2 / 12,
    gatePassed: report.summary.passed,
    gateFailures: report.summary.failures,
    microeconomics: {
      pages: microRow?.pages,
      textBlocks: microRow?.textBlocks,
      noteBlocks: microRow?.noteBlocks,
      partialPages: microRow?.partialPages,
      usablePartialPages: microRow?.usablePartialPages,
      unusablePartialPages: microRow?.unusablePartialPages,
      failedPages: microRow?.failedPages,
      failureRate: microRow?.failureRate,
    },
  }, null, 2));
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
'@ | pnpm exec tsx -
```

**真实输出 3**

```text
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
{
  "mutatedSlides": [
    "slide2.xml",
    "slide3.xml"
  ],
  "expectedMinFailureRate": 0.16666666666666666,
  "gatePassed": true,
  "gateFailures": [],
  "microeconomics": {
    "pages": 12,
    "textBlocks": 64,
    "noteBlocks": 12,
    "partialPages": 2,
    "usablePartialPages": 2,
    "unusablePartialPages": 0,
    "failedPages": 0,
    "failureRate": 0
  }
}
```

**判定**：`FAIL`（干净 8 门样本实测均达标，但对真实课程 `microeconomics` 注入 2/12 = 16.7% 畸形页后因上游 `PARSE-09` `hasDeliverableContent` 缺陷导致 `failedPages = 0`、`failureRate = 0` 且 CI 门禁返回 `gatePassed: true`，未能按 §9.4/§10.2 阻断回归）。

### AC2

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { DocPageSchema } from './packages/schema/src/index.js';
import {
  VLM_CALL_LIMIT,
  captionImages,
  collectCaptionCandidates,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  parsePptx,
  selectCaptionCandidates,
  summarizePageHealth,
} from './packages/docparse/src/index.js';
import type { ImageCaptionAdapter } from './packages/docparse/src/index.js';
import {
  LONG_TEXT_MIN_CHARS,
  MANY_IMAGES_COUNT,
  buildCorruptZipFixture,
  buildEmptyZipFixture,
  buildLegacyPptFixture,
  buildLongTextPptxFixture,
  buildManyImagesPptxFixture,
  buildXmlWithoutRelsFixture,
} from './packages/docparse/src/__tests__/fixtures/malformed.js';

for (const item of [
  { name: 'empty_zip', bytes: buildEmptyZipFixture() },
  { name: 'corrupt_zip', bytes: buildCorruptZipFixture() },
  { name: 'legacy_ppt', bytes: buildLegacyPptFixture() },
]) {
  let caught: unknown;
  try {
    parsePptx(item.bytes, { docId: item.name });
  } catch (err) {
    caught = err;
  }
  const api = mapParseErrorToApi(caught);
  console.log('AC2_BAD_ZIP', item.name, JSON.stringify({
    unrecoverable: isUnrecoverableParseError(caught),
    httpStatus: api?.httpStatus,
    code: api?.body.error.code,
    reason: api?.reason,
    retryable: api?.body.error.retryable,
  }));
}

{
  let caught: unknown;
  try {
    parsePptx(buildXmlWithoutRelsFixture(), { docId: 'no-rels' });
  } catch (err) {
    caught = err;
  }
  const api = mapParseErrorToApi(caught);
  console.log('AC2_MISSING_RELS', JSON.stringify({
    unrecoverable: isUnrecoverableParseError(caught),
    httpStatus: api?.httpStatus,
    code: api?.body.error.code,
    reason: api?.reason,
    detailsReason: api?.body.error.details?.['reason'],
  }));
}

{
  const fixture = buildLongTextPptxFixture();
  const t0 = Date.now();
  const parsed = parsePptx(fixture.bytes, { docId: 'long-text-qa' });
  const elapsedMs = Date.now() - t0;
  const totalChars = parsed.pages.reduce((s, p) => s + p.blocks.reduce((a, b) => a + b.text.length, 0), 0);
  const allText = parsed.pages.flatMap((p) => p.blocks.map((b) => b.text)).join('\n');
  const allBBoxOk = parsed.pages.every((p) =>
    p.blocks.every((b) => b.bbox !== undefined && b.bbox.x0 >= 0 && b.bbox.y0 >= 0 && b.bbox.x1 <= 1 && b.bbox.y1 <= 1 && b.bbox.x0 < b.bbox.x1 && b.bbox.y0 < b.bbox.y1),
  );
  const health = summarizePageHealth(parsed.pages);
  console.log('AC2_LONG_TEXT', JSON.stringify({
    pages: parsed.pages.length,
    expectedPages: fixture.expectedPages,
    totalChars,
    meetsMinChars: totalChars >= LONG_TEXT_MIN_CHARS,
    hasStartSentinel: allText.includes(fixture.sentinelStart),
    hasEndSentinel: allText.includes(fixture.sentinelEnd),
    decodedEntitiesIntact: allText.includes('TCP/IP & HTTP <200 OK> "滑动窗口"'),
    allSchemaValid: parsed.pages.every((p) => DocPageSchema.safeParse(p).success),
    allBBoxOk,
    failedCount: health.failedCount,
    elapsedMs,
  }));
}

{
  const fixture = buildManyImagesPptxFixture(MANY_IMAGES_COUNT);
  const t0 = Date.now();
  const parsed = parsePptx(fixture.bytes, { docId: 'many-images-qa' });
  const expectedTop120 = selectCaptionCandidates(collectCaptionCandidates(parsed.pages), VLM_CALL_LIMIT)
    .map((c) => `${c.page}:${c.blockId}`)
    .sort();

  const calledKeys: string[] = [];
  const adapter: ImageCaptionAdapter = {
    async caption(req) {
      calledKeys.push(`${req.page}:${req.blockId}`);
      return { caption: `img p${req.page} ${req.blockId}`, keyTerms: ['图', `p${req.page}`], type: 'figure' };
    },
  };
  const captioned = await captionImages(parsed.pages, adapter);
  const elapsedMs = Date.now() - t0;

  const outImages = captioned.pages.flatMap((p) => p.blocks.filter((b) => b.kind === 'image'));
  const allBBoxOk = outImages.every(
    (b) => b.bbox !== undefined && b.bbox.x0 >= 0 && b.bbox.y0 >= 0 && b.bbox.x1 <= 1 && b.bbox.y1 <= 1 && b.bbox.x0 < b.bbox.x1 && b.bbox.y0 < b.bbox.y1,
  );
  const actualTop120 = [...calledKeys].sort();
  console.log('AC2_MANY_IMAGES', JSON.stringify({
    pages: captioned.pages.length,
    imageBlocks: outImages.length,
    candidateCount: captioned.candidateCount,
    vlmCalls: calledKeys.length,
    vlmLimit: VLM_CALL_LIMIT,
    captionedBlocks: outImages.filter((b) => b.caption !== undefined).length,
    uncaptionedBlocks: outImages.filter((b) => b.caption === undefined).length,
    exactTop120Match: JSON.stringify(actualTop120) === JSON.stringify(expectedTop120),
    allSchemaValid: captioned.pages.every((p) => DocPageSchema.safeParse(p).success),
    allBBoxOk,
    elapsedMs,
  }));
}
'@ | pnpm exec tsx -
```

**真实输出**

```text
AC2_BAD_ZIP empty_zip {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"not_a_pptx","retryable":false}
AC2_BAD_ZIP corrupt_zip {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false}
AC2_BAD_ZIP legacy_ppt {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"legacy_ppt","retryable":false}
AC2_MISSING_RELS {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"missing_relationships","detailsReason":"missing_relationships"}
AC2_LONG_TEXT {"pages":5,"expectedPages":5,"totalChars":110558,"meetsMinChars":true,"hasStartSentinel":true,"hasEndSentinel":true,"decodedEntitiesIntact":true,"allSchemaValid":true,"allBBoxOk":true,"failedCount":0,"elapsedMs":44}
AC2_MANY_IMAGES {"pages":38,"imageBlocks":190,"candidateCount":190,"vlmCalls":120,"vlmLimit":120,"captionedBlocks":120,"uncaptionedBlocks":70,"exactTop120Match":true,"allSchemaValid":true,"allBBoxOk":true,"elapsedMs":44}
```

**判定**：`PASS`（四类畸形与大输入用例均返回结构化诊断或完整/预算降级结果，无未捕获异常）。

### AC3

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { readFileSync } from 'node:fs';
import { validateMatrixReport } from './scripts/test-parsers.js';
import type { ParseMatrixReport } from './scripts/test-parsers.js';

const manifest = JSON.parse(readFileSync('data/fixtures/pptx/manifest.json', 'utf8')) as {
  samples: { slug: string; course: string; format: 'pptx' | 'pdf'; file: string; pages: number }[];
};
const matrix = JSON.parse(readFileSync('data/reports/parse-matrix.json', 'utf8')) as ParseMatrixReport;

const validationErrors = validateMatrixReport(matrix);
const slugs = matrix.courses.map((c) => c.slug);
const manifestSlugs = manifest.samples.map((s) => s.slug);

const rowInvariants: string[] = [];
for (const row of matrix.courses) {
  const m = manifest.samples.find((s) => s.slug === row.slug);
  if (!m) { rowInvariants.push(`${row.slug}: not in manifest`); continue; }
  if (row.pages !== m.pages) rowInvariants.push(`${row.slug}: pages ${row.pages} != manifest ${m.pages}`);
  if (row.format !== m.format) rowInvariants.push(`${row.slug}: format ${row.format} != manifest ${m.format}`);
  if (row.completePages + row.partialPages !== row.pages) rowInvariants.push(`${row.slug}: complete+partial != pages`);
  if (row.usablePartialPages + row.unusablePartialPages !== row.partialPages) rowInvariants.push(`${row.slug}: usable+unusable != partial`);
  if (row.failedPages !== row.failedPageNumbers.length) rowInvariants.push(`${row.slug}: failedPages != failedPageNumbers.length`);
  const expectedFailRate = row.pages === 0 ? 0 : row.failedPages / row.pages;
  if (Math.abs(row.failureRate - expectedFailRate) > 1e-12) rowInvariants.push(`${row.slug}: failureRate mismatch`);
  const expectedBBoxRate = row.locatedBlocks === 0 ? 1 : row.validBBoxBlocks / row.locatedBlocks;
  if (Math.abs(row.bboxValidRate - expectedBBoxRate) > 1e-12) rowInvariants.push(`${row.slug}: bboxValidRate mismatch`);
  if (row.format === 'pptx' && row.renderStatus === 'converted' && row.renderDurationMs === null) {
    rowInvariants.push(`${row.slug}: missing renderDurationMs`);
  }
}

const sumCheck = {
  courseCount: matrix.summary.courseCount === matrix.courses.length,
  totalPages: matrix.summary.totalPages === matrix.courses.reduce((s, c) => s + c.pages, 0),
  totalTextBlocks: matrix.summary.totalTextBlocks === matrix.courses.reduce((s, c) => s + c.textBlocks, 0),
  totalImageBlocks: matrix.summary.totalImageBlocks === matrix.courses.reduce((s, c) => s + c.imageBlocks, 0),
  totalFormulaBlocks: matrix.summary.totalFormulaBlocks === matrix.courses.reduce((s, c) => s + c.formulaBlocks, 0),
  totalTables: matrix.summary.totalTables === matrix.courses.reduce((s, c) => s + c.tableCount, 0),
  totalFailedPages: matrix.summary.totalFailedPages === matrix.courses.reduce((s, c) => s + c.failedPages, 0),
};

console.log('AC3_VALIDATION', JSON.stringify({
  schemaVersion: matrix.schemaVersion,
  feature: matrix.feature,
  generatedAt: matrix.generatedAt,
  validationErrors,
  uniqueSlugCount: new Set(slugs).size,
  slugsMatchManifest: JSON.stringify(slugs) === JSON.stringify(manifestSlugs),
  rowInvariants,
  sumCheck,
  summary: matrix.summary,
}, null, 2));

console.log('AC3_COURSES_TABLE');
for (const c of matrix.courses) {
  console.log(JSON.stringify({
    slug: c.slug,
    course: c.course,
    format: c.format,
    pages: c.pages,
    textBlocks: c.textBlocks,
    imageBlocks: c.imageBlocks,
    formulaBlocks: c.formulaBlocks,
    tableCount: c.tableCount,
    vlmCalls: c.vlmCalls,
    ocrPages: c.ocrPages,
    partialPages: c.partialPages,
    normalBlankPages: c.normalBlankPages,
    failedPages: c.failedPages,
    failureRate: c.failureRate,
    bboxValidRate: c.bboxValidRate,
    renderStatus: c.renderStatus,
    layoutMismatch: c.layoutMismatch,
    parseDurationMs: c.parseDurationMs,
    renderDurationMs: c.renderDurationMs,
    digestPrefix: c.deterministicDigest.slice(0, 16),
  }));
}
'@ | pnpm exec tsx -
```

**真实输出**

```text
AC3_VALIDATION {
  "schemaVersion": "1.0.0",
  "feature": "PARSE-11",
  "generatedAt": "2026-12-11T12:36:35.973Z",
  "validationErrors": [],
  "uniqueSlugCount": 8,
  "slugsMatchManifest": true,
  "rowInvariants": [],
  "sumCheck": {
    "courseCount": true,
    "totalPages": true,
    "totalTextBlocks": true,
    "totalImageBlocks": true,
    "totalFormulaBlocks": true,
    "totalTables": true,
    "totalFailedPages": true
  },
  "summary": {
    "passed": true,
    "failures": [],
    "maxCourseFailureRate": 0,
    "pptxBBoxValidRate": 1,
    "pdfBBoxValidRate": 1,
    "pptxTotalCount": 4,
    "pptxConvertedCount": 4,
    "pptxRenderFailedCount": 0,
    "pptxLayoutMismatchCount": 0,
    "pptxLayoutMismatchRate": 0,
    "courseCount": 8,
    "totalPages": 478,
    "totalTextBlocks": 10453,
    "totalImageBlocks": 231,
    "totalFormulaBlocks": 0,
    "totalTables": 2,
    "totalFailedPages": 0,
    "malformedPassedCount": 4,
    "malformedTotalCount": 4
  }
}
AC3_COURSES_TABLE
{"slug":"computer-networks","course":"计算机网络","format":"pptx","pages":144,"textBlocks":1106,"imageBlocks":115,"formulaBlocks":0,"tableCount":2,"vlmCalls":67,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":2048,"renderDurationMs":7611,"digestPrefix":"d551ea4ba8f15e4d"}
{"slug":"data-structures","course":"数据结构","format":"pdf","pages":6,"textBlocks":6,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":6,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":341,"renderDurationMs":null,"digestPrefix":"dff6b10f34a37edf"}
{"slug":"linear-algebra","course":"线性代数","format":"pdf","pages":116,"textBlocks":3975,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":1347,"renderDurationMs":null,"digestPrefix":"8a63b6907533a647"}
{"slug":"probability","course":"概率论与数理统计","format":"pptx","pages":39,"textBlocks":202,"imageBlocks":93,"formulaBlocks":0,"tableCount":0,"vlmCalls":47,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":376,"renderDurationMs":8500,"digestPrefix":"f4617c717c0095b6"}
{"slug":"microeconomics","course":"微观经济学","format":"pptx","pages":12,"textBlocks":77,"imageBlocks":16,"formulaBlocks":0,"tableCount":0,"vlmCalls":16,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":56,"renderDurationMs":3245,"digestPrefix":"65296c2122dddfde"}
{"slug":"physiology","course":"生理学","format":"pptx","pages":13,"textBlocks":58,"imageBlocks":7,"formulaBlocks":0,"tableCount":0,"vlmCalls":7,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":55,"renderDurationMs":3312,"digestPrefix":"fb81dbfbb1a7dd1b"}
{"slug":"jurisprudence","course":"法理学","format":"pdf","pages":130,"textBlocks":4546,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":726,"renderDurationMs":null,"digestPrefix":"0e500bf889ba4595"}
{"slug":"modern-history","course":"中国近现代史","format":"pdf","pages":18,"textBlocks":483,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":68,"renderDurationMs":null,"digestPrefix":"e4c16bd418c1abef"}
```

**判定**：`PASS`（8 门唯一标识与全部 §9.4 / `/eval` 消费字段完整一致且数学恒等式 0 违例）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 与 `PARSE-09` 同基线，全量原文与退出码 `0` 归档于 `qa_reports/PARSE-09-round1.md` §七 |
| `pnpm schema:check` 与 `@examgraph/docparse` build | **PASS** | 32/32 schema 一致，ESM+DTS 构建退出码 `0`；原文见 `qa_reports/PARSE-09-round1.md` §七 |
| 本 feature 的公开契约与 CI 配置 | **PASS** | 根 `package.json` 新增 `test:parsers`；`.github/workflows/ci.yml` 落地 §10.2 `lint-and-typecheck` / `test-and-bench` / `test-parsers`（含 `--memory=2g` 隔离容器、`/usr/local/bin/lo-healthcheck` 与 `--require-render --no-write`）；未改动 `packages/schema` 或既有公开导出 |
| 无密钥入库与 ADR-3 边界 | **PASS** | 19 文件密钥扫描 0 命中，`check:boundaries` 69 文件 0 违规；原文见 `qa_reports/PARSE-09-round1.md` §七 |

## 八、规格疑问（可选）

- 疑问：无阻塞性规格冲突；仅记录两项非阻塞口径细节：
  1. `scripts/test-parsers.ts:685` 在统计 PDF 坐标合法率时仅对 `block.bbox !== undefined` 的块累加 `locatedBlocks`；对 `hasTextLayer: true` 的原生文本 PDF（如 `linear-algebra`、`jurisprudence`、`modern-history`），建议将所有非 `note` 块计入分母以防漏 bbox 块被静默跳过（当前 9010/9010 块均有合法 bbox，不改变现行数值）。
  2. `data-structures` 作为扫描 PDF（`hasTextLayer: false`）在 `test-parsers.ts` 中注入了 `FIXED_OCR_ADAPTER` 产出 6 条带可信 bbox 的固定文本块（符合 task 1「模型结果用固定响应」）；未来 `TRACK-03` 实测生产 OCR 时须区分固定替身与真实 OCR 质量。
- 需裁决方：无须阻塞裁决，开发方在 round 2 一并参考即可。

## 九、结论摘要

本轮 `PARSE-11` 判 **`FAIL`**（AC1 **FAIL**、AC2 PASS、AC3 PASS，批次附加检查全绿）。8 门干净样本实测（478 页 0 失败、PPTX 坐标 1709/1709 = 100%、PDF 坐标 9010/9010 = 100%、PPTX 转换 4/4 失配 0/4 = 0%）、4 类畸形/大输入与 `data/reports/parse-matrix.json` 的 `/eval` 契约均已到位；但因前置 `PARSE-09` 的 `hasDeliverableContent` 未排除 `note` 块，变异破坏真实课程 `microeconomics` 2/12（16.7% > 10%）幻灯片 XML 后仍报 `failedPages: 0` 且门禁放行。待修复 `errors.ts` 并补齐 `parse11-matrix.test.ts` 变异守卫后，与 `PARSE-09` 一同开 round 2 复验。
