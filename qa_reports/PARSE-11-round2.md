# 验收报告 · PARSE-11

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-11 |
| feature_title | 解析回归测试集：8 门样本 + 畸形样本，作为 CI 阻断项，是 §9.4 可行性矩阵的数据来源 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-11 / T4** |
| 报告生成时间 | 2026-12-11 21:05 |
| 代码基线 | 分支 `dev`，HEAD `f3fce58` + 当前工作区待提交候选变更（工作目录 `H:\ExamGraph`） |
| 验收方 | `qa-independent-parse09-11-r2` |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | Round 1 缺陷已彻底闭环：`pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa-r2.json` 退出码 `0`，8 门合计 478 页 0 失败（最大逐课失败率 `0.00% ≤ 10%`）、PPTX 坐标 `1709/1709 = 100.00%`（另独立严格核查 `x0 < x1 && y0 < y1` 0 违例）、原生 PDF 坐标 `9004/9004 = 100.00%`（含扫描 OCR 固定替身共 `9010/9010`）、PPTX 转换 `4/4` 失配 `0/4 = 0.00% ≤ 2%`；在真实带备注样本 `microeconomics`（2/12 = `16.67%`）与 `physiology`（2/13 = `15.38%`）的变异测试中均精准计入 `failedPages` 并令 CI 门禁 `gatePassed: false` 阻断，而 `physiology` 1/13（`7.69% ≤ 10%`）准确放行（见 §六 AC1） |
| AC2 | **PASS** | 独立黑盒脚本逐一执行空 ZIP / 损坏 ZIP / `.ppt` 旧格式 / 随机乱码（4/4 命中 415 结构化拒绝）、无 `presentation.xml.rels` 与悬空 `rId`（2/2 命中 415 `missing_relationships`）、超长文本（5 页 110,558 字符，首尾哨兵、XML 实体、bbox、schema、0 失败页全过）与 190 张图片（190 块全部抽出，VLM 精确收敛为 `page × area` 排序前 120，0 未捕获异常）（见 §六 AC2） |
| AC3 | **PASS** | 直接读取工作区现存 `data/reports/parse-matrix.json`（未经本轮覆写，SHA256 前后完全一致），校验 `schemaVersion: "1.0.0"`、`validateMatrixReport` 0 错误、8 门唯一 `slug` 与 `manifest.json` 顺序及页数完全一致、逐行与汇总数学恒等式 0 违例，且与本次独立重跑产出的确定性字段 0 差异（见 §六 AC3） |

## 三、通过 / 失败原因

全部 AC 达成，且共同基线批次附加检查全部通过：

1. **AC1（round 1 FAIL 闭环，本轮通过）**：
   - **干净 8 门实测**：独立运行 `pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa-r2.json` 退出码 `0`（原 `data/reports/parse-matrix.json` SHA256 `553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9` 未受修改）：8 门合计 478 可见页，失败页 `0/478`（最大逐课失败率 `0.00%`），PPTX 坐标合法 `1709/1709 = 100.00%`（独立严格核查 `x0 < x1 && y0 < y1` 且在 `[0,1]` 违例 `0`），原生文本 PDF 坐标合法 `9004/9004 = 100.00%`（独立严格核查违例 `0`，另加扫描件 `data-structures` 6 条固定 OCR 块共 `9010/9010`），PPTX 转换 `4/4`、长宽比失配 `0/4 = 0.00%`（最大相对偏差 `0.0012%`），且本次产出与工作区现存矩阵全部 31 项确定性字段 0 差异。另核 `scripts/test-parsers.ts:685` 已按 round 1 建议加固为 `sample.format === 'pptx' || sample.hasTextLayer || block.bbox !== undefined`，原生文本 PDF 若缺 bbox 不再静默跳过。
   - **真实带备注课程变异测试（round 1 阻断门禁失明复验）**：上游 `packages/docparse/src/errors.ts:203-209` 修复并在 `scripts/parse11-matrix.test.ts:133-164` 新增守卫后，本轮对两门全页含演讲者备注的真实 PPTX 副本做三组变异对照：
     - `microeconomics`（12 页、12 备注）破坏 `slide2.xml` + `slide3.xml`（2/12 = `16.67% > 10%`）→ `partialPages: 2`、`usablePartialPages: 0`、`unusablePartialPages: 2`、`failedPages: 2`（`[2, 3]`）、`failureRate: 0.1667`、**`gatePassed: false`**（命中阻断：`课程 microeconomics 失败页率 16.67% 超过 10% 上限（2/12）`）；
     - `physiology`（13 页、13 备注）破坏 `slide4.xml` + `slide6.xml`（2/13 = `15.38% > 10%`）→ `failedPages: 2`（`[4, 6]`）、`failureRate: 0.1538`、**`gatePassed: false`**（命中阻断：`课程 physiology 失败页率 15.38% 超过 10% 上限（2/13）`）；
     - `physiology` 仅破坏 `slide4.xml`（1/13 = `7.69% ≤ 10%`）→ `failedPages: 1`（`[4]`）、`failureRate: 0.0769`、**`gatePassed: true`**（阈值边界准确）。
2. **AC2（通过）**：4 类畸形与大输入用例独立黑盒验证均符合预期，坏 ZIP（4 变体）与无必要关系（2 变体）全部返回 415 结构化诊断；超长文本 5 页 110,558 字符完整保留首尾哨兵与解码实体且 0 失败页；190 张图片全部抽出并精确收敛至 `page × area` 排序前 120 次 VLM 调用，无未捕获异常。
3. **AC3（通过）**：直接读取工作区现存 `data/reports/parse-matrix.json`（`generatedAt: "2026-12-11T12:57:04.685Z"`），`validateMatrixReport` 返回 `[]`，8 门唯一 `slug` 与 `manifest.json` 顺序、格式、页数完全吻合，全部 §9.4 / `/eval` 统计字段、汇总恒等式与 4/4 畸形用例结果均自洽。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 5.1 / Node `v22.20.0` / pnpm `11.1.3` / Docker（`examgraph-libreoffice` 为 healthy）

```powershell
# 1) 干净 8 门回归实测（输出至临时路径，并核验仓库内 data/reports/parse-matrix.json 哈希未变）
Set-Location H:\ExamGraph
$beforeHash = (Get-FileHash "H:\ExamGraph\data\reports\parse-matrix.json" -Algorithm SHA256).Hash
pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa-r2.json
$afterHash = (Get-FileHash "H:\ExamGraph\data\reports\parse-matrix.json" -Algorithm SHA256).Hash
Write-Output "UNCHANGED=$($beforeHash -eq $afterHash)"
Remove-Item -Recurse -Force .tmp/qa -ErrorAction SilentlyContinue

# 2) 复验 Round 1 变异阻断（在临时副本中破坏真实带备注课程 microeconomics 2/12 = 16.67% > 10%）
@'
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runParserRegression } from './scripts/test-parsers.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const tmpDir = resolve('.tmp/qa/mutated-micro-r2');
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
  console.log(JSON.stringify({
    gatePassed: report.summary.passed,
    gateFailures: report.summary.failures,
    microeconomics: report.courses.find((c) => c.slug === 'microeconomics'),
  }, null, 2));
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
'@ | pnpm exec tsx -

# 3) AC2 与 AC3 独立黑盒验证脚本见 §六 证据附录（均可直接复制执行）
```

**复现稳定性**：每次必现（8 门解析确定性哈希与变异门禁均 100% 确定性；LibreOffice 渲染耗时随容器负载小幅波动但均远低于 90 s 上限）。

**最小复现数据**：`data/fixtures/pptx/manifest.json`、8 门真实课程样本、`data/reports/parse-matrix.json` 与 `packages/docparse/src/__tests__/fixtures/malformed.ts`。

## 五、解决方案

**本轮判定为 `PASS`，无需返工修复。可执行交付与下游衔接步骤如下：**

- **归档与提交流程（父 Agent 执行）**：
  1. 保留 `qa_reports/PARSE-11-round2.md`（与前置 `qa_reports/PARSE-09-round2.md` 同批全过），向 `qa_reports/INDEX.md` 追加 `PARSE-11` round 2 `PASS` 记录（只增不改历史 round 1 行）；
  2. 将 `feature_list.json` 中 `PARSE-11` 的 `status` 更新为 `done`；
  3. 按 `AGENTS.md` §3.3 以 `PARSE-11:` 前缀独立提交本 feature 改动（`package.json` `test:parsers`、`.github/workflows/ci.yml`、`scripts/test-parsers.ts`、`scripts/parse11-matrix.test.ts`、`packages/docparse/src/__tests__/fixtures/malformed.ts`、`packages/docparse/src/__tests__/regression.test.ts`、`data/reports/parse-matrix.json` 等），并在开发日报引用本报告路径。
- **下游衔接关注点（不阻断本项）**：
  - `TRACK-03 AC3`：在 `/eval` 页面实际消费 `data/reports/parse-matrix.json` 的 8 门指标时，注意标注 `modelStubPolicy: "deterministic-fixed-stubs (formula/vlm/ocr)"`，区分固定替身回归结果与生产 VLM/OCR 质量实测；
  - 后续若改动 `data/fixtures/pptx/` 任一课程样本或解析器确定性输出，须同步重跑 `pnpm test:parsers --require-render` 更新 `data/reports/parse-matrix.json` 并过 `scripts/parse11-matrix.test.ts`。
- **回归风险**：低。CI 流水线 `.github/workflows/ci.yml` 已配置 `test-parsers` 作业（隔离 2 GB LibreOffice 容器 + `lo-healthcheck` + `pnpm test:parsers --require-render --no-write`），且 `scripts/parse11-matrix.test.ts`（5 条）与 `packages/docparse/src/__tests__/regression.test.ts`（4 条）均已接入 `pnpm verify`。
- **验收复跑清单**：本项已全部 `PASS`，无需再开 round 3；后续修改解析层或样本清单时复跑 `pnpm test:parsers --require-render --no-write` 与 `pnpm verify`。

## 六、证据附录

### AC1

**执行命令 1（8 门真实样本 + LibreOffice 渲染，写临时文件并校验原矩阵零改动）**

```powershell
Set-Location H:\ExamGraph
$beforeHash = (Get-FileHash "H:\ExamGraph\data\reports\parse-matrix.json" -Algorithm SHA256).Hash
Write-Output "BEFORE_SHA256=$beforeHash"
pnpm test:parsers --require-render --out .tmp/qa/parse-matrix-qa-r2.json
$rc = $LASTEXITCODE
$afterHash = (Get-FileHash "H:\ExamGraph\data\reports\parse-matrix.json" -Algorithm SHA256).Hash
Write-Output "AFTER_SHA256=$afterHash"
Write-Output "HASH_UNCHANGED=$($beforeHash -eq $afterHash)"
Write-Output "EXIT_CODE=$rc"
```

**真实输出 1**

```text
BEFORE_SHA256=553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9
$ tsx scripts/test-parsers.ts "--require-render" "--out" ".tmp/qa/parse-matrix-qa-r2.json"
== PARSE-11 解析回归矩阵（8 门真实课程 + 4 类畸形/大输入） ==
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
  [PPTX] computer-networks  pages=144 text=1106 img=115 formula= 0 tables= 2 vlm= 67 fail=0/144 partial=0(u=0/f=0) blank=0 bbox=1256/1256 parse=2592ms render=converted(mismatch=false, dev=0.00%, 9571ms)
  [PDF ] data-structures    pages=  6 text=   6 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/6 partial=0(u=0/f=0) blank=0 bbox=6/6 parse=471ms render=native_pdf
  [PDF ] linear-algebra     pages=116 text=3975 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/116 partial=0(u=0/f=0) blank=0 bbox=3975/3975 parse=1964ms render=native_pdf
  [PPTX] probability        pages= 39 text= 202 img= 93 formula= 0 tables= 0 vlm= 47 fail=0/39 partial=0(u=0/f=0) blank=0 bbox=295/295 parse=611ms render=converted(mismatch=false, dev=0.00%, 10372ms)
  [PPTX] microeconomics     pages= 12 text=  77 img= 16 formula= 0 tables= 0 vlm= 16 fail=0/12 partial=0(u=0/f=0) blank=0 bbox=93/93 parse=99ms render=converted(mismatch=false, dev=0.00%, 4282ms)
  [PPTX] physiology         pages= 13 text=  58 img=  7 formula= 0 tables= 0 vlm=  7 fail=0/13 partial=0(u=0/f=0) blank=0 bbox=65/65 parse=82ms render=converted(mismatch=false, dev=0.00%, 4462ms)
  [PDF ] jurisprudence      pages=130 text=4546 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/130 partial=0(u=0/f=0) blank=0 bbox=4546/4546 parse=1076ms render=native_pdf
  [PDF ] modern-history     pages= 18 text= 483 img=  0 formula= 0 tables= 0 vlm=  0 fail=0/18 partial=0(u=0/f=0) blank=0 bbox=483/483 parse=106ms render=native_pdf

== 畸形与大输入回归（4 例） ==
  PASS  bad_zip        命中结构化 415 拒绝 3/3（empty_zip:not_a_pptx, corrupt_zip:corrupt_zip, legacy_ppt:legacy_ppt）
  PASS  missing_rels   结构化 415 诊断（reason=missing_relationships）
  PASS  long_text      页数=5 总字符=110558 schema合法=true 失败页=0
  PASS  many_images    抽取图片=190 候选=190 实际VLM调用=120/120

汇总：8 门合计 478 页，失败页 0（最大逐课失败率 0.00% ≤ 10%），PPTX 坐标合法率 100.00%，PPTX 转换 4/4（失配 0，率=0.00%）
报告已写入：H:\ExamGraph\.tmp\qa\parse-matrix-qa-r2.json

PARSE-11 门禁全部通过
AFTER_SHA256=553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9
HASH_UNCHANGED=True
EXIT_CODE=0
```

**执行命令 2（确定性比对 + 4 PPTX / 3 原生 PDF 严格 bbox 独立复核 + 门禁阈值边界）**

```powershell
Set-Location H:\ExamGraph
@'
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPdfJsAdapter } from './apps/api/src/adapters/pdfjs.js';
import { parsePdf, parsePptx } from './packages/docparse/src/index.js';
import {
  evaluateMatrixThresholds,
  runParserRegression,
  validateMatrixReport,
} from './scripts/test-parsers.js';
import type { ParseMatrixReport } from './scripts/test-parsers.js';

const saved = JSON.parse(readFileSync('data/reports/parse-matrix.json', 'utf8')) as ParseMatrixReport;
const fresh = JSON.parse(readFileSync('.tmp/qa/parse-matrix-qa-r2.json', 'utf8')) as ParseMatrixReport;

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

// 独立核查全部 4 门真实 PPTX 与 3 门原生文本 PDF 的严格 bbox（[0,1] 且 x0 < x1, y0 < y1）
const manifest = JSON.parse(readFileSync('data/fixtures/pptx/manifest.json', 'utf8')) as {
  samples: { slug: string; format: 'pptx' | 'pdf'; file: string; hasTextLayer: boolean }[];
};
const pdfAdapter = createPdfJsAdapter();
let pptxTotalLoc = 0;
let pptxStrictBad = 0;
let pdfNativeTotalLoc = 0;
let pdfNativeStrictBad = 0;

for (const s of manifest.samples) {
  const bytes = new Uint8Array(readFileSync(join('data/fixtures/pptx', s.file)));
  if (s.format === 'pptx') {
    const { pages } = parsePptx(bytes, { docId: s.slug });
    for (const p of pages) {
      for (const b of p.blocks) {
        if (b.kind === 'note') continue;
        pptxTotalLoc += 1;
        const bb = b.bbox;
        if (!bb || bb.x0 < 0 || bb.y0 < 0 || bb.x1 > 1 || bb.y1 > 1 || !(bb.x0 < bb.x1) || !(bb.y0 < bb.y1)) {
          pptxStrictBad += 1;
        }
      }
    }
  } else if (s.hasTextLayer) {
    const pages = await parsePdf({ bytes, docId: s.slug, adapter: pdfAdapter });
    for (const p of pages) {
      for (const b of p.blocks) {
        pdfNativeTotalLoc += 1;
        const bb = b.bbox;
        if (!bb || bb.x0 < 0 || bb.y0 < 0 || bb.x1 > 1 || bb.y1 > 1 || !(bb.x0 < bb.x1) || !(bb.y0 < bb.y1)) {
          pdfNativeStrictBad += 1;
        }
      }
    }
  }
}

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

console.log('FRESH_VS_SAVED_DIFFS', JSON.stringify({ diffCount: diffs.length, diffs }));
console.log('STRICT_BBOX_AUDIT', JSON.stringify({
  pptxTotalLoc,
  pptxStrictBad,
  pdfNativeTotalLoc,
  pdfNativeStrictBad,
}));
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
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
FRESH_VS_SAVED_DIFFS {"diffCount":0,"diffs":[]}
STRICT_BBOX_AUDIT {"pptxTotalLoc":1709,"pptxStrictBad":0,"pdfNativeTotalLoc":9004,"pdfNativeStrictBad":0}
GATE_BOUNDARY_CHECKS {"validateErrors":[],"failAt10Passed":true,"failOver10Blocked":true,"pptxBbox99Blocked":true,"pdfBbox99Blocked":true,"mismatchExact2PctPassed":true,"mismatchOver2PctBlocked":true,"renderFailedBlocked":true,"requireRenderSkippedBlocked":true,"missingDirRejected":true}
```

**执行命令 3（真实带备注 PPTX 变异测试：`microeconomics` 2/12 >10%、`physiology` 2/13 >10%、`physiology` 1/13 ≤10% 对照）**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runParserRegression } from './scripts/test-parsers.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

async function runMutationCase(label: string, relFile: string, slug: string, corruptSlides: string[]) {
  const tmpDir = resolve(`.tmp/qa/mutated-${label}`);
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  try {
    cpSync(resolve('data/fixtures/pptx'), tmpDir, { recursive: true });
    const targetPath = join(tmpDir, relFile);
    const entries = unzipSync(new Uint8Array(readFileSync(targetPath)));
    for (const slide of corruptSlides) {
      entries[`ppt/slides/${slide}`] = strToU8('<p:sld><broken');
    }
    writeFileSync(targetPath, zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) }));

    const report = await runParserRegression({ fixturesDir: tmpDir, skipRender: true });
    const row = report.courses.find((c) => c.slug === slug);
    console.log('MUTATION_CASE', label, JSON.stringify({
      slug,
      corruptSlides,
      gatePassed: report.summary.passed,
      gateFailures: report.summary.failures,
      pages: row?.pages,
      noteBlocks: row?.noteBlocks,
      partialPages: row?.partialPages,
      usablePartialPages: row?.usablePartialPages,
      unusablePartialPages: row?.unusablePartialPages,
      failedPages: row?.failedPages,
      failedPageNumbers: row?.failedPageNumbers,
      failureRate: row?.failureRate,
    }));
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

await runMutationCase('micro-2of12-gt10pct', 'microeconomics/friberg-supply-and-demand.pptx', 'microeconomics', ['slide2.xml', 'slide3.xml']);
await runMutationCase('phys-2of13-gt10pct', 'physiology/phyl142l-heart-circulation.pptx', 'physiology', ['slide4.xml', 'slide6.xml']);
await runMutationCase('phys-1of13-le10pct', 'physiology/phyl142l-heart-circulation.pptx', 'physiology', ['slide4.xml']);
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
MUTATION_CASE micro-2of12-gt10pct {"slug":"microeconomics","corruptSlides":["slide2.xml","slide3.xml"],"gatePassed":false,"gateFailures":["课程 microeconomics 失败页率 16.67% 超过 10% 上限（2/12）"],"pages":12,"noteBlocks":12,"partialPages":2,"usablePartialPages":0,"unusablePartialPages":2,"failedPages":2,"failedPageNumbers":[2,3],"failureRate":0.16666666666666666}
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
MUTATION_CASE phys-2of13-gt10pct {"slug":"physiology","corruptSlides":["slide4.xml","slide6.xml"],"gatePassed":false,"gateFailures":["课程 physiology 失败页率 15.38% 超过 10% 上限（2/13）"],"pages":13,"noteBlocks":13,"partialPages":2,"usablePartialPages":0,"unusablePartialPages":2,"failedPages":2,"failedPageNumbers":[4,6],"failureRate":0.15384615384615385}
Warning: TT: undefined function: 3
Warning: TT: undefined function: 3
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.
Warning: TT: undefined function: 32
MUTATION_CASE phys-1of13-le10pct {"slug":"physiology","corruptSlides":["slide4.xml"],"gatePassed":true,"gateFailures":[],"pages":13,"noteBlocks":13,"partialPages":1,"usablePartialPages":0,"unusablePartialPages":1,"failedPages":1,"failedPageNumbers":[4],"failureRate":0.07692307692307693}
```

**判定**：`PASS`（干净 8 门实测全绿、确定性 0 差异、严格坐标 0 违例，且真实带备注课程超 10% 损坏时门禁准确阻断、≤10% 时准确放行，round 1 失败彻底闭环）。

### AC2

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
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
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';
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

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

// 1. 坏 ZIP / 空 ZIP / 旧格式 .ppt / 随机乱码字节
for (const item of [
  { name: 'empty_zip', bytes: buildEmptyZipFixture() },
  { name: 'corrupt_zip', bytes: buildCorruptZipFixture() },
  { name: 'legacy_ppt', bytes: buildLegacyPptFixture() },
  { name: 'random_garbage', bytes: Uint8Array.from([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0]) },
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

// 2. 无必要关系（缺少 presentation.xml.rels + 悬空 rId 对照）
{
  const danglingEntries = unzipSync(
    buildPptx({
      title: 'dangling-rid',
      order: [1],
      slides: [{ fileIndex: 1, shapes: [shapes.title(2, 'T')] }],
    }),
  );
  danglingEntries['ppt/_rels/presentation.xml.rels'] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>',
  );
  const danglingBytes = zipSync(danglingEntries, { mtime: new Date(Date.UTC(1980, 0, 1)) });

  for (const item of [
    { name: 'xml_without_rels', bytes: buildXmlWithoutRelsFixture() },
    { name: 'dangling_slide_rid', bytes: danglingBytes },
  ]) {
    let caught: unknown;
    try {
      parsePptx(item.bytes, { docId: item.name });
    } catch (err) {
      caught = err;
    }
    const api = mapParseErrorToApi(caught);
    console.log('AC2_MISSING_RELS', item.name, JSON.stringify({
      unrecoverable: isUnrecoverableParseError(caught),
      httpStatus: api?.httpStatus,
      code: api?.body.error.code,
      reason: api?.reason,
      detailsReason: api?.body.error.details?.['reason'],
    }));
  }
}

// 3. 超长文本用例
{
  const fixture = buildLongTextPptxFixture();
  const t0 = Date.now();
  const parsed = parsePptx(fixture.bytes, { docId: 'long-text-qa-r2' });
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

// 4. 190 张图片用例
{
  const fixture = buildManyImagesPptxFixture(MANY_IMAGES_COUNT);
  const t0 = Date.now();
  const parsed = parsePptx(fixture.bytes, { docId: 'many-images-qa-r2' });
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
AC2_BAD_ZIP random_garbage {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false}
AC2_MISSING_RELS xml_without_rels {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"missing_relationships","detailsReason":"missing_relationships"}
AC2_MISSING_RELS dangling_slide_rid {"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"missing_relationships","detailsReason":"missing_relationships"}
AC2_LONG_TEXT {"pages":5,"expectedPages":5,"totalChars":110558,"meetsMinChars":true,"hasStartSentinel":true,"hasEndSentinel":true,"decodedEntitiesIntact":true,"allSchemaValid":true,"allBBoxOk":true,"failedCount":0,"elapsedMs":51}
AC2_MANY_IMAGES {"pages":38,"imageBlocks":190,"candidateCount":190,"vlmCalls":120,"vlmLimit":120,"captionedBlocks":120,"uncaptionedBlocks":70,"exactTop120Match":true,"allSchemaValid":true,"allBBoxOk":true,"elapsedMs":59}
```

**判定**：`PASS`（坏 ZIP、无必要关系、超长文本与 190 张图片四类用例全部通过，结构化诊断与大输入完整/预算降级无未捕获异常）。

### AC3

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateMatrixReport } from './scripts/test-parsers.js';
import type { ParseMatrixReport } from './scripts/test-parsers.js';

const rawText = readFileSync('data/reports/parse-matrix.json', 'utf8');
const sha256 = createHash('sha256').update(rawText).digest('hex').toUpperCase();
const manifest = JSON.parse(readFileSync('data/fixtures/pptx/manifest.json', 'utf8')) as {
  samples: { slug: string; course: string; format: 'pptx' | 'pdf'; file: string; pages: number }[];
};
const matrix = JSON.parse(rawText) as ParseMatrixReport;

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
  malformedPassedCount: matrix.summary.malformedPassedCount === matrix.malformed.filter((m) => m.passed).length,
};

console.log('AC3_VALIDATION', JSON.stringify({
  sha256,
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
  "sha256": "553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9",
  "schemaVersion": "1.0.0",
  "feature": "PARSE-11",
  "generatedAt": "2026-12-11T12:57:04.685Z",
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
    "totalFailedPages": true,
    "malformedPassedCount": true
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
{"slug":"computer-networks","course":"计算机网络","format":"pptx","pages":144,"textBlocks":1106,"imageBlocks":115,"formulaBlocks":0,"tableCount":2,"vlmCalls":67,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":2226,"renderDurationMs":7808,"digestPrefix":"d551ea4ba8f15e4d"}
{"slug":"data-structures","course":"数据结构","format":"pdf","pages":6,"textBlocks":6,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":6,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":344,"renderDurationMs":null,"digestPrefix":"dff6b10f34a37edf"}
{"slug":"linear-algebra","course":"线性代数","format":"pdf","pages":116,"textBlocks":3975,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":1304,"renderDurationMs":null,"digestPrefix":"8a63b6907533a647"}
{"slug":"probability","course":"概率论与数理统计","format":"pptx","pages":39,"textBlocks":202,"imageBlocks":93,"formulaBlocks":0,"tableCount":0,"vlmCalls":47,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":415,"renderDurationMs":8668,"digestPrefix":"f4617c717c0095b6"}
{"slug":"microeconomics","course":"微观经济学","format":"pptx","pages":12,"textBlocks":77,"imageBlocks":16,"formulaBlocks":0,"tableCount":0,"vlmCalls":16,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":57,"renderDurationMs":3497,"digestPrefix":"65296c2122dddfde"}
{"slug":"physiology","course":"生理学","format":"pptx","pages":13,"textBlocks":58,"imageBlocks":7,"formulaBlocks":0,"tableCount":0,"vlmCalls":7,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"converted","layoutMismatch":false,"parseDurationMs":57,"renderDurationMs":3526,"digestPrefix":"fb81dbfbb1a7dd1b"}
{"slug":"jurisprudence","course":"法理学","format":"pdf","pages":130,"textBlocks":4546,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":725,"renderDurationMs":null,"digestPrefix":"0e500bf889ba4595"}
{"slug":"modern-history","course":"中国近现代史","format":"pdf","pages":18,"textBlocks":483,"imageBlocks":0,"formulaBlocks":0,"tableCount":0,"vlmCalls":0,"ocrPages":0,"partialPages":0,"normalBlankPages":0,"failedPages":0,"failureRate":0,"bboxValidRate":1,"renderStatus":"native_pdf","layoutMismatch":null,"parseDurationMs":73,"renderDurationMs":null,"digestPrefix":"e4c16bd418c1abef"}
```

**判定**：`PASS`（8 门唯一标识与全部 §9.4 / `/eval` 消费字段完整一致，行级与汇总数学恒等式 0 违例）。

## 七、批次附加检查

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 与 `PARSE-09` 同基线，6 阶段全绿（572 条测试 0 失败 0 跳过），完整原文与退出码 `0` 归档于 `qa_reports/PARSE-09-round2.md` §七 |
| `pnpm schema:check` 与 `@examgraph/docparse` build | **PASS** | 32/32 Schema 零漂移，ESM + DTS 构建退出码 `0`；完整原文归档于 `qa_reports/PARSE-09-round2.md` §七 |
| 本 feature 的公开契约与 CI 配置 | **PASS** | 根 `package.json` 新增 `test:parsers`；`.github/workflows/ci.yml` 落地 §10.2 `lint-and-typecheck` / `test-and-bench` / `test-parsers`（含 `--memory=2g --memory-swap=4g` 隔离容器、`/usr/local/bin/lo-healthcheck` 与 `pnpm test:parsers --require-render --no-write`）；未改动 `packages/schema` 或既有公开导出 |
| 无密钥入库与 ADR-3 边界 | **PASS** | 20 文件密钥扫描 `SECRET_SCAN_HITS=0`，`check:boundaries` 69 文件 0 处 `node:*` 违规（含 `packages/docparse/src/__tests__/fixtures/malformed.ts` 与 `regression.test.ts`）；原文见 `qa_reports/PARSE-09-round2.md` §七 |
| 工作区只读边界 | **PASS** | 验收结束后 `.tmp/qa` 已彻底清理（`Test-Path = False`），工作区现存 `data/reports/parse-matrix.json` SHA256 保持 `553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9` 未变，未修改任何源码、测试或历史报告 |

## 八、规格疑问（可选）

- 疑问（非阻塞集成备忘）：`data-structures` 作为扫描 PDF（`hasTextLayer: false`）在 `scripts/test-parsers.ts` 中注入固定 OCR 替身产出 6 条带可信 bbox 的文本块（符合 `PARSE-11` task 1「模型结果用固定响应」）；未来 `TRACK-03` 实测生产 OCR 时须区分固定替身回归指标与真实 OCR 质量。另 `scripts/test-parsers.ts:685` 已按 round 1 建议将原生文本 PDF 的所有非 `note` 块纳入 `locatedBlocks` 分母，当前 9004/9004 块均满足严格 `[0,1]` 坐标。
- 需裁决方：无须阻断裁决。

## 九、结论摘要

`PARSE-11` round 2 判 **`PASS`**（AC1 PASS、AC2 PASS、AC3 PASS，共同基线附加检查全绿）。8 门干净样本实测（478 页 0 失败、PPTX 坐标 1709/1709 = 100%、原生 PDF 坐标 9004/9004 = 100%、PPTX 转换 4/4 失配 0/4 = 0%）、4 类畸形/大输入与 `data/reports/parse-matrix.json` `/eval` 契约全部达标；Round 1 暴露的真实带备注课程 CI 门禁失明已在 `microeconomics`（2/12 阻断）与 `physiology`（2/13 阻断、1/13 放行）变异测试中验证彻底闭环，本批可归档提交。
