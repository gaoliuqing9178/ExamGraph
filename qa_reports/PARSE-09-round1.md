# 验收报告 · PARSE-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-09 |
| feature_title | 区分 §5.3 的五类失败或降级；记录可定位的诊断和用户提示 |
| 轮次 | round 1 |
| **本期项目进展日期** | **2026-12-11 / T3** |
| 报告生成时间 | 2026-12-11 20:51 |
| 代码基线 | 分支 `dev`，HEAD `f3fce58` + 当前工作区待提交候选变更（工作目录 `H:\ExamGraph`） |
| 验收方 | `qa-independent-parse09-11-r1` |
| 判定 | **FAIL** |

## 二、验收结果

**总判定：`FAIL`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 独立黑盒脚本分别构造损坏包/旧格式 `.ppt`/非 PPTX、局部坏页、4 页纯图（含第 4 页小图）、真实定时器触发的渲染超时与长宽比失配（10% / 1.1% 及 1% 边界对照），五类场景的拒绝/继续、是否有渲染页、是否可画框及提示文案全部符合 §5.3（见 §六 AC1） |
| AC2 | **FAIL** | 无备注的 21 页（含隐藏页变体与混合对照）统计正确；但对 **带演讲者备注的 21 页 PPTX** 将第 11 页 `slide11.xml` 破坏为畸形 XML 后，该页 0 形状/0 正文/0 bbox、`hasTextLayer: false`、仅残留 `notesSlide11.xml` 的 `note` 块，却因 `hasDeliverableContent` 未排除 `kind === 'note'` 而被判为 `usablePartialPages: [11]`、`failedPages: []`、`failedCount: 0`、`failureRate: 0`，违反「畸形页计入失败页统计」并连带令下游 `PARSE-11` 的 ≤10% 失败页门禁在带备注真实课件上失明（见 §六 AC2） |
| AC3 | **PASS** | 10 类不可恢复 PPTX 输入与 `DocParseError('invalid_pdf')` 均返回 `recoverable: false` 及可稳定映射到 §7.3 415 `UNSUPPORTED_FORMAT` / 422 `PARSE_FAILED` 的原因码，未知运行时 `TypeError` 返回 `null` 不伪装为 415；4 类局部坏页与扫描/失败 PDF 均不抛错并返回页号与可恢复结果（见 §六 AC3；另记 `parsePdf` 未将损坏 PDF 包装为 `invalid_pdf` 供后续跟进） |

## 三、通过 / 失败原因

### AC2 失败（阻塞级）

- **期望**：按 `PARSE-09 AC2`（「畸形页计入失败页统计，其余页继续」）与 `examgraph.md §9.4`（「`partial` 单独记录，可交付该页有效内容时计为可用，无法交付时计入失败分子」），无论幻灯片是否附带 `notesSlide` 演讲者备注，只要某页的幻灯片正文 XML（`ppt/slides/slide11.xml`）解析异常（`slide_xml_malformed`）导致该页产出 **0 个幻灯片内容块**（无正文/标题/图片/表格/公式、无 `bbox`、`hasTextLayer: false`），第 11 页均须计入 `unusablePartialPages: [11]`、`failedPages: [11]`、`failedCount: 1`、`failureRate: 1/21`（≈ `0.0476`），其余 20 页保持完整。
- **实际**：构造 21 页含演讲者备注的 PPTX（与本仓真实样本 `microeconomics`、`physiology`、`notes-heavy` 同构），破坏 `ppt/slides/slide11.xml` 为 `<p:sld><p:cSld><broken` 后，`parsePptx` 在 `readSlideShapes` 报 `slide_xml_malformed` 返回空块后仍继续执行 `readSlideNotes` 写入 `{ id: "note!sp2", kind: "note", role: "note", order: -1, hasBBox: false }`；随后 `summarizePageHealth` 调用 `hasDeliverableContent` 时因未排除 `kind === 'note'` 而返回 `true`，最终汇总为：
  - `totalVisiblePages: 21`、`completePages: 20`、`partialPages: [11]`
  - **`usablePartialPages: [11]`**、**`unusablePartialPages: []`**
  - **`failedPages: []`**、**`failedCount: 0`**、**`failureRate: 0`**
- **定位**：
  - `packages/docparse/src/errors.ts:203-208`：`hasDeliverableContent(page)` 只判断 `block.kind === 'image'` 或 `block.text.trim() !== ''`，**遗漏了排除 `block.kind === 'note'`**（对照同仓其它位置：`packages/docparse/src/pptx/parse.ts:68` 的 `hasTextLayer`、`packages/docparse/src/vlm.ts:49` 的 `computePageTextStats`、`scripts/test-parsers.ts:684` 的 `locatedBlocks` 均已显式排除 `kind === 'note'`）。
  - `packages/docparse/src/errors.ts:249-258`：`summarizePageHealth` 直接以 `hasDeliverableContent(page)` 区分 `usablePartialPages` 与 `unusablePartialPages`/`failedPages`，导致带备注的畸形页整页失算。
- **影响范围**：
  1. `PARSE-09 AC2`：任何含演讲者备注的 PPTX 发生整页 slide XML 损坏时均不计入失败页统计；
  2. `PARSE-11 AC1` / `TRACK-03`：本仓 4 门真实 PPTX 样本中有 2 门（`microeconomics` 12/12 页带备注、`physiology` 13/13 页带备注）全页含备注；实测破坏 `microeconomics` 2/12 页（16.7% > 10%）甚至全部 12/12 页（100%）的 `slide*.xml` 后，`runParserRegression` 仍输出 `failedPages: 0`、`failureRate: 0` 且 CI 门禁 `passed: true`（详见 `qa_reports/PARSE-11-round1.md`）。
- **严重级别**：P0（破坏核心失败页统计口径与 CI 10% 阻断门禁）。

### AC1 / AC3 通过要点与非阻塞观察

- **AC1**：五类场景独立黑盒验证均符合 §5.3（详见 §六 AC1）。
- **AC3**：10 类不可恢复 PPTX 错误均稳定映射至 415 `UNSUPPORTED_FORMAT`（`retryable: false`），4 类局部坏页与扫描/失败 PDF 均返回可恢复诊断与页号（详见 §六 AC3）。
- **非阻塞观察（供开发顺带加固，不单独判 FAIL）**：
  1. `packages/docparse/src/pdf/parse.ts:204` 的 `await adapter.open(bytes)` 未捕获底层解析异常并包装为 `DocParseError('invalid_pdf', ...)`；实测向 `parsePdf` + `createPdfJsAdapter()` 传入非 PDF 字节时抛出原生 `InvalidPDFException`，`isUnrecoverableParseError` 返回 `false`、`mapParseErrorToApi` 返回 `null`（尽管 `errors.ts:38,92` 已定义 `invalid_pdf → 422 PARSE_FAILED`）。
  2. `packages/docparse/src/errors.ts:476` 的 `evaluatePdfDegradation` 在混合 PDF（第 1 页有文本 bbox、第 2 页无文本扫描页无 bbox）下因全局 `hasAnyLocatedBlock === true` 而抑制了 `userHints` 中的 `PARSE_USER_HINTS.scanPdfPageOnly`（`degradations` 中仍保留）；按「存在无 bbox 的 `ocr_degraded` 页」判断更精确。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 5.1 / Node v22.20.0 / pnpm 11.1.3 / tsx 4.23.15

```powershell
# 1) 进入工作目录并确认基线
Set-Location H:\ExamGraph
git rev-parse --short HEAD
git status --short

# 2) 复现 AC2 失败：21 页带演讲者备注的 PPTX 中第 11 页 slide11.xml 畸形
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { evaluatePptxDegradation, parsePptx } from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const order = Array.from({ length: 21 }, (_, i) => i + 1);
const slides = order.map((i) => ({
  fileIndex: i,
  shapes: [shapes.title(2, `标题-${i}`), shapes.body(3, [`正文-${i}`])],
  notes: `第 ${i} 页口述备注`,
}));
const entries = unzipSync(buildPptx({ title: '21-pages-with-notes', order, slides }));
entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
const bytes = zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) });

const parsed = parsePptx(bytes, { docId: 'notes-21-bad11' });
const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
const p11 = parsed.pages[10]!;
console.log(JSON.stringify({
  p11Blocks: p11.blocks.map((b) => ({ id: b.id, kind: b.kind, role: b.role, order: b.order, hasBBox: b.bbox !== undefined })),
  p11HasTextLayer: p11.hasTextLayer,
  p11Diag: p11.diagnostics,
  pageHealth: report.pageHealth,
  userHints: report.userHints,
}, null, 2));
'@ | pnpm exec tsx -
```

**复现稳定性**：每次必现（纯确定性，无外部依赖）。

**最小复现数据**：由 `packages/docparse/src/testing/pptx-builder.ts` 构造的 21 页带备注 PPTX（破坏 `ppt/slides/slide11.xml`）；真实样本对照见 `data/fixtures/pptx/microeconomics/friberg-supply-and-demand.pptx`。

## 五、解决方案

**修复方案 A（推荐）**

- **改动文件**：
  1. `packages/docparse/src/errors.ts`
  2. `packages/docparse/src/__tests__/degrade.test.ts`（新增带备注畸形页回归守卫，并做变异测试）
  3. （可选顺带加固）`packages/docparse/src/pdf/parse.ts`：捕获 `adapter.open(bytes)` 抛错并统一包装为 `DocParseError('invalid_pdf', ...)`
- **改动内容**：
  1. 在 `hasDeliverableContent(page)`（`packages/docparse/src/errors.ts:203-208`）中排除 `block.kind === 'note'`，使演讲者备注（`order: -1`、无 `bbox`、不属幻灯片正文层）不再掩盖整页 `slideN.xml` 解析失败；
  2. 在 `summarizePageHealth(pages)`（`packages/docparse/src/errors.ts:266-269`）的 `normalBlankPages` 判定中补充检查是否存在非空 `note` 块，避免「正常无形状但有备注的完整页」被误计为纯空白页；
  3. 在 `degrade.test.ts` 新增两条守卫用例：
     - 21 页均含演讲者备注、第 11 页 `slide11.xml` 畸形 → 断言 `partialPages: [11]`、`usablePartialPages: []`、`unusablePartialPages: [11]`、`failedPages: [11]`、`failedCount: 1`、`failureRate ≈ 1/21`；
     - 完整页仅含 `notesSlide` 损坏（幻灯片正文完整）→ 仍为 `usablePartialPages` 且 `failedCount: 0`（确认未破坏 usable partial 口径）。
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

  // summarizePageHealth 内（completePages 分支）
  completePages += 1;
  const hasNote = page.blocks.some((block) => block.kind === 'note' && block.text.trim() !== '');
  if (!deliverable && !hasNote && !isOcrDegraded) {
    normalBlankPages += 1;
  }
  ```
- **回归风险**：
  - 现有 `PARSE-04`（备注单独保留且 `order=-1`、无 `bbox`）、`PARSE-09` 的 usable partial（仅备注损坏或 `slideN.xml.rels` 损坏但正文完整）、以及 8 门正常真实课程矩阵均不受影响；
  - 若未来存在「仅含演讲者备注、幻灯片正文完好无损且无形状的正常页」，因无 `partial` 诊断仍计入 `completePages`，且通过 `!hasNote` 避免误计 `normalBlankPages`。
- **预计工作量**：0.5–1 小时（含测试与 `pnpm verify`）。

**验收复跑清单**（修复后需由全新子代理开 round 2 重新执行的 AC）
- `PARSE-09`：AC1、AC2（含无备注与带备注两类 21 页）、AC3，以及批次 `pnpm verify` / `pnpm schema:check` / `pnpm --filter @examgraph/docparse build`；
- `PARSE-11`（直接依赖 `PARSE-09` 的 `summarizePageHealth`）：AC1（含 `microeconomics` 2/12 坏页变异测试）、AC2、AC3。

## 六、证据附录

### AC1

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { DocPageSchema } from './packages/schema/src/index.js';
import {
  DocParseError,
  PARSE_USER_HINTS,
  PptxParseError,
  isImageOnlyDocument,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  parsePptxWithDegradation,
} from './packages/docparse/src/index.js';
import type { ImageCaptionAdapter, PptxRenderChannel } from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';
import { createLibreOfficeChannel } from './apps/api/src/workers/render.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1));
const PDF_MAGIC = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const SLIDE_PT = { width: 960, height: 540 };

function makeTextDeck(n: number): Uint8Array {
  const order = Array.from({ length: n }, (_, i) => i + 1);
  const slides = order.map((i) => ({
    fileIndex: i,
    shapes: [
      shapes.title(2, `标题 ${i}`),
      shapes.body(3, [`第 ${i} 页正文内容，长度超过八十个字符用于与纯图页形成清晰对照：TCP/IP 协议分层模型与分组交换机制。`]),
    ],
  }));
  return buildPptx({ title: `deck-${n}`, order, slides });
}

function makePureImageDeck(n: number): Uint8Array {
  const order = Array.from({ length: n }, (_, i) => i + 1);
  const slides = order.map((i) => ({
    fileIndex: i,
    shapes: [
      i === 4
        ? shapes.image(10 + i, 500_000, 500_000, 2_400_000, 1_400_000)
        : shapes.image(10 + i, 500_000, 500_000, 8_000_000, 4_500_000),
    ],
  }));
  return buildPptx({ title: `pure-img-${n}`, order, slides });
}

function okChannel(pageCount: number, pageSize = SLIDE_PT): PptxRenderChannel {
  return { async convert() { return { pdf: PDF_MAGIC, pageCount, pageSize }; } };
}

// 1. 损坏包 / .ppt 旧格式 / 非 PPTX ZIP
const badInputs = [
  { name: 'corrupt_zip', bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xaa]) },
  { name: 'legacy_ppt', bytes: Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]) },
  { name: 'non_pptx_zip', bytes: zipSync({ 'note.txt': strToU8('not pptx') }, { mtime: FIXED_MTIME }) },
];
for (const item of badInputs) {
  let caught: unknown;
  try {
    await parsePptxWithDegradation({ bytes: item.bytes, docId: item.name });
  } catch (err) {
    caught = err;
  }
  const api = mapParseErrorToApi(caught);
  console.log('SCENARIO_1', item.name, JSON.stringify({
    rejected: caught !== undefined,
    isPptxParseError: caught instanceof PptxParseError,
    isDocParseError: caught instanceof DocParseError,
    unrecoverable: isUnrecoverableParseError(caught),
    httpStatus: api?.httpStatus,
    code: api?.body.error.code,
    reason: api?.reason,
    retryable: api?.body.error.retryable,
    message: api?.body.error.message,
  }));
}

// 2. 局部坏页
const entries2 = unzipSync(makeTextDeck(3));
entries2['ppt/slides/slide2.xml'] = strToU8('<?xml version="1.0"?><p:sld><p:cSld><p:spTree><broken');
const res2 = await parsePptxWithDegradation({
  bytes: zipSync(entries2, { mtime: FIXED_MTIME }),
  docId: 's2-partial',
  renderChannel: okChannel(3),
});
console.log('SCENARIO_2_PARTIAL', JSON.stringify({
  status: res2.report.status,
  continued: res2.report.pages.length === 3,
  allSchemaValid: res2.report.pages.every((p) => DocPageSchema.safeParse(p).success),
  hasRenderedPdf: res2.report.hasRenderedPdf,
  canHighlightBBox: res2.report.canHighlightBBox,
  evidenceMode: res2.report.evidenceMode,
  p1Blocks: res2.report.pages[0]?.blocks.length,
  p2Blocks: res2.report.pages[1]?.blocks.length,
  p2Diag: res2.report.pages[1]?.diagnostics?.map((d) => d.code),
  p3Blocks: res2.report.pages[2]?.blocks.length,
  partialPages: res2.report.pageHealth.partialPages,
  failedPages: res2.report.pageHealth.failedPages,
  userHints: res2.report.userHints,
}));

// 3. 纯图课件（4 页，含第 4 页小图）
const vlmCalled: string[] = [];
const vlmAdapter: ImageCaptionAdapter = {
  async caption(req) {
    vlmCalled.push(`p${req.page}:${req.blockId}`);
    return { caption: `解剖图 p${req.page}`, keyTerms: ['结构', `页${req.page}`], type: 'diagram' };
  },
};
const res3 = await parsePptxWithDegradation({
  bytes: makePureImageDeck(4),
  docId: 's3-pure-img',
  vlmAdapter,
  renderChannel: okChannel(4),
});
console.log('SCENARIO_3_IMAGE_ONLY', JSON.stringify({
  status: res3.report.status,
  isImageOnly: isImageOnlyDocument(res3.report.pages),
  imageOnlyDeck: res3.report.imageOnlyDeck,
  forceVlmCaption: res3.report.forceVlmCaption,
  hasRenderedPdf: res3.report.hasRenderedPdf,
  canHighlightBBox: res3.report.canHighlightBBox,
  evidenceMode: res3.report.evidenceMode,
  vlmCalls: vlmCalled,
  allCaptioned: res3.report.pages.every((p) => p.blocks.every((b) => b.kind === 'image' && Boolean(b.caption))),
  userHints: res3.report.userHints,
}));

// 4. 渲染超时（通过 createLibreOfficeChannel 真实定时器触发超时 + 清理）
let cleanupCalled = false;
const hangingLoChannel = createLibreOfficeChannel({
  container: 'fake-lo',
  timeoutMs: 80,
  lock: { async acquire() { return { async release() {} }; } },
  exec: ({ args, signal }) => new Promise((resolve, reject) => {
    if (args.some((a) => a.includes('rm -rf'))) {
      cleanupCalled = true;
      resolve({ stdout: '', stderr: '' });
      return;
    }
    signal?.addEventListener('abort', () => reject(new Error('aborted by timeout')), { once: true });
  }),
});
const res4 = await parsePptxWithDegradation({
  bytes: makeTextDeck(2),
  docId: 's4-timeout',
  renderChannel: hangingLoChannel,
  renderTimeoutMs: 80,
});
console.log('SCENARIO_4_RENDER_TIMEOUT', JSON.stringify({
  status: res4.report.status,
  hasRenderedPdf: res4.report.hasRenderedPdf,
  canHighlightBBox: res4.report.canHighlightBBox,
  layoutMismatch: res4.report.layoutMismatch,
  evidenceMode: res4.report.evidenceMode,
  renderErrorCode: res4.renderResult?.error?.code,
  cleanupCalled,
  pageDiagCodes: res4.report.pages.map((p) => p.diagnostics?.map((d) => d.code)),
  textPreserved: res4.report.pages.every((p) => p.blocks.some((b) => b.text.includes('正文内容'))),
  degradations: res4.report.degradations.map((d) => ({ kind: d.kind, code: d.code, recoverable: d.recoverable })),
  userHints: res4.report.userHints,
}));

// 5. 长宽比失配 > 1% vs 边界 <= 1%
const res5Mismatch = await parsePptxWithDegradation({
  bytes: makeTextDeck(2),
  docId: 's5-mismatch',
  renderChannel: okChannel(2, { width: 960, height: 600 }),
});
const res5Exact1Pct = await parsePptxWithDegradation({
  bytes: makeTextDeck(2),
  docId: 's5-exact-1pct',
  renderChannel: okChannel(2, { width: 960 * 1.01, height: 540 }),
});
const res5Over1Pct = await parsePptxWithDegradation({
  bytes: makeTextDeck(2),
  docId: 's5-over-1pct',
  renderChannel: okChannel(2, { width: 960 * 1.011, height: 540 }),
});
console.log('SCENARIO_5_RATIO_MISMATCH', JSON.stringify({
  over10pct: {
    status: res5Mismatch.report.status,
    hasRenderedPdf: res5Mismatch.report.hasRenderedPdf,
    layoutMismatch: res5Mismatch.report.layoutMismatch,
    canHighlightBBox: res5Mismatch.report.canHighlightBBox,
    evidenceMode: res5Mismatch.report.evidenceMode,
    deviation: res5Mismatch.renderResult?.mismatch?.relativeDeviation,
    pageDiagCodes: res5Mismatch.report.pages.map((p) => p.diagnostics?.map((d) => d.code)),
    userHints: res5Mismatch.report.userHints,
  },
  exact1pct: {
    status: res5Exact1Pct.report.status,
    layoutMismatch: res5Exact1Pct.report.layoutMismatch,
    canHighlightBBox: res5Exact1Pct.report.canHighlightBBox,
    evidenceMode: res5Exact1Pct.report.evidenceMode,
    deviation: res5Exact1Pct.renderResult?.mismatch?.relativeDeviation,
  },
  over1_1pct: {
    status: res5Over1Pct.report.status,
    layoutMismatch: res5Over1Pct.report.layoutMismatch,
    canHighlightBBox: res5Over1Pct.report.canHighlightBBox,
    evidenceMode: res5Over1Pct.report.evidenceMode,
    deviation: res5Over1Pct.renderResult?.mismatch?.relativeDeviation,
  },
}));
console.log('PARSE_USER_HINTS_CHECK', JSON.stringify({
  unsupportedFormat: PARSE_USER_HINTS.unsupportedFormat,
  imageOnlyDeck: PARSE_USER_HINTS.imageOnlyDeck,
}));
'@ | pnpm exec tsx -
```

**真实输出**

```text
SCENARIO_1 corrupt_zip {"rejected":true,"isPptxParseError":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）"}
SCENARIO_1 legacy_ppt {"rejected":true,"isPptxParseError":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"legacy_ppt","retryable":false,"message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）"}
SCENARIO_1 non_pptx_zip {"rejected":true,"isPptxParseError":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"not_a_pptx","retryable":false,"message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）"}
SCENARIO_2_PARTIAL {"status":"degraded","continued":true,"allSchemaValid":true,"hasRenderedPdf":true,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","p1Blocks":2,"p2Blocks":0,"p2Diag":["partial"],"p3Blocks":2,"partialPages":[2],"failedPages":[2],"userHints":["1 页解析不完整"]}
SCENARIO_3_IMAGE_ONLY {"status":"degraded","isImageOnly":true,"imageOnlyDeck":true,"forceVlmCaption":true,"hasRenderedPdf":true,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","vlmCalls":["p1:sp11","p2:sp12","p3:sp13","p4:sp14"],"allCaptioned":true,"userHints":["该课件为图片型，建议补充 PDF 版"]}
SCENARIO_4_RENDER_TIMEOUT {"status":"degraded","hasRenderedPdf":false,"canHighlightBBox":false,"layoutMismatch":false,"evidenceMode":"text_only","renderErrorCode":"timeout","cleanupCalled":true,"pageDiagCodes":[["render_failed"],["render_failed"]],"textPreserved":true,"degradations":[{"kind":"render_timeout","code":"render_failed","recoverable":true}],"userHints":["渲染超时或不可用，已降级为仅文本证据列表（学习页原页视图显示纯文本）"]}
SCENARIO_5_RATIO_MISMATCH {"over10pct":{"status":"degraded","hasRenderedPdf":true,"layoutMismatch":true,"canHighlightBBox":false,"evidenceMode":"page_and_block_list","deviation":0.0999999999999999,"pageDiagCodes":[["ratio_mismatch"],["ratio_mismatch"]],"userHints":["渲染页长宽比失配超过 1%，已禁用 bbox 高亮，改为整页与块文本列表"]},"exact1pct":{"status":"ok","layoutMismatch":false,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","deviation":0.010000000000000064},"over1_1pct":{"status":"degraded","layoutMismatch":true,"canHighlightBBox":false,"evidenceMode":"page_and_block_list","deviation":0.010999999999999996}}
PARSE_USER_HINTS_CHECK {"unsupportedFormat":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）","imageOnlyDeck":"该课件为图片型，建议补充 PDF 版"}
```

**判定**：`PASS`（五类场景均有对应结果、渲染/画框标记与规范提示；超时与比例失配及 1% 阈值边界均独立实测通过）。

### AC2

**执行命令（对照 1：无备注 21 页、含 1 隐藏页 21 可见页、21 页混合口径）**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { DocPageSchema } from './packages/schema/src/index.js';
import {
  evaluatePptxDegradation,
  parsePptx,
  summarizePageHealth,
} from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';
import type { SlideSpec } from './packages/docparse/src/testing/pptx-builder.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');
const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1));

// Case A: 21 页含第 11 页 XML 畸形
{
  const order = Array.from({ length: 21 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => ({
    fileIndex: i,
    shapes: [shapes.title(2, `标题-${i}`), shapes.body(3, [`正文-${i}`])],
  }));
  const entries = unzipSync(buildPptx({ title: '21-pages', order, slides }));
  entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
  const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: 'ac2-21' });
  const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
  const intactOthers = parsed.pages.filter((p) => p.page !== 11).every(
    (p) => p.diagnostics === undefined && p.blocks.some((b) => b.text.includes(`正文-${p.page}`)),
  );
  console.log('AC2_CASE_A_21_PAGES', JSON.stringify({
    pageCount: parsed.pages.length,
    pageNumbers1To21: parsed.pages.map((p) => p.page).join(',') === order.join(','),
    allSchemaValid: parsed.pages.every((p) => DocPageSchema.safeParse(p).success),
    intactOthers,
    p11Diag: parsed.pages[10]?.diagnostics,
    p11Blocks: parsed.pages[10]?.blocks.length,
    pageHealth: report.pageHealth,
    userHints: report.userHints,
  }));
}

// Case B: 22 页含 1 页隐藏页（fileIndex=5）+ 21 可见页，可见第 17 页（fileIndex=18）畸形
{
  const order = Array.from({ length: 22 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => ({
    fileIndex: i,
    hidden: i === 5,
    shapes: [shapes.title(2, `文件页-${i}`), shapes.body(3, [`内容-${i}`])],
  }));
  const entries = unzipSync(buildPptx({ title: '22-with-1-hidden', order, slides }));
  entries['ppt/slides/slide18.xml'] = strToU8('<p:sld><truncated');
  const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: 'ac2-hidden-21' });
  const summary = summarizePageHealth(parsed.pages);
  console.log('AC2_CASE_B_21_VISIBLE_WITH_HIDDEN', JSON.stringify({
    totalSlidesInPres: parsed.order.totalSlides,
    hiddenSlides: parsed.order.hiddenSlides.length,
    visiblePages: parsed.pages.length,
    pageHealth: summary,
  }));
}

// Case C: 21 页混合（18 正常正文 + 1 正常空白页[p4] + 1 usable partial[p9 坏备注] + 1 unusable partial[p15 缺 spTree]）
{
  const order = Array.from({ length: 21 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => {
    if (i === 4) return { fileIndex: i, shapes: [] };
    if (i === 9) return { fileIndex: i, shapes: [shapes.title(2, '可用部分页')], notes: '原备注' };
    return { fileIndex: i, shapes: [shapes.title(2, `页-${i}`)] };
  });
  const entries = unzipSync(buildPptx({ title: '21-mixed', order, slides }));
  entries['ppt/notesSlides/notesSlide9.xml'] = strToU8('<p:notes><broken');
  entries['ppt/slides/slide15.xml'] = strToU8('<?xml version="1.0"?><p:sld><p:cSld/></p:sld>');
  const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: 'ac2-mixed-21' });
  const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
  console.log('AC2_CASE_C_MIXED_21', JSON.stringify({
    pageHealth: report.pageHealth,
    userHints: report.userHints,
  }));
}
'@ | pnpm exec tsx -
```

**真实输出（对照 1）**

```text
AC2_CASE_A_21_PAGES {"pageCount":21,"pageNumbers1To21":true,"allSchemaValid":true,"intactOthers":true,"p11Diag":[{"code":"partial","message":"幻灯片 ppt/slides/slide11.xml XML 损坏：InvalidXml（行 1 列 1）：Invalid '[    \"p:sld\",    \"p:cSld\",    \"broken\"]' found."}],"p11Blocks":0,"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[11],"usablePartialPages":[],"unusablePartialPages":[11],"failedPages":[11],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["1 页解析不完整"]}
AC2_CASE_B_21_VISIBLE_WITH_HIDDEN {"totalSlidesInPres":22,"hiddenSlides":1,"visiblePages":21,"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[17],"usablePartialPages":[],"unusablePartialPages":[17],"failedPages":[17],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true}}
AC2_CASE_C_MIXED_21 {"pageHealth":{"totalVisiblePages":21,"completePages":19,"normalBlankPages":1,"partialPages":[9,15],"usablePartialPages":[9],"unusablePartialPages":[15],"failedPages":[15],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["2 页解析不完整"]}
```

**执行命令（证伪失败用例：21 页带演讲者备注，第 11 页 `slide11.xml` 畸形）**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { evaluatePptxDegradation, parsePptx } from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const order = Array.from({ length: 21 }, (_, i) => i + 1);
const slides = order.map((i) => ({
  fileIndex: i,
  shapes: [shapes.title(2, `标题-${i}`), shapes.body(3, [`正文-${i}`])],
  notes: `第 ${i} 页口述备注`,
}));
const entries = unzipSync(buildPptx({ title: '21-pages-with-notes', order, slides }));
entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
const bytes = zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) });

const parsed = parsePptx(bytes, { docId: 'notes-21-bad11' });
const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
const p11 = parsed.pages[10]!;
console.log(JSON.stringify({
  p11Blocks: p11.blocks.map((b) => ({ id: b.id, kind: b.kind, role: b.role, order: b.order, hasBBox: b.bbox !== undefined })),
  p11HasTextLayer: p11.hasTextLayer,
  p11Diag: p11.diagnostics,
  pageHealth: report.pageHealth,
  userHints: report.userHints,
}, null, 2));
'@ | pnpm exec tsx -
```

**真实输出（证伪失败用例）**

```text
{
  "p11Blocks": [
    {
      "id": "note!sp2",
      "kind": "note",
      "role": "note",
      "order": -1,
      "hasBBox": false
    }
  ],
  "p11HasTextLayer": false,
  "p11Diag": [
    {
      "code": "partial",
      "message": "幻灯片 ppt/slides/slide11.xml XML 损坏：InvalidXml（行 1 列 1）：Invalid '[    \"p:sld\",    \"p:cSld\",    \"broken\"]' found."
    }
  ],
  "pageHealth": {
    "totalVisiblePages": 21,
    "completePages": 20,
    "normalBlankPages": 0,
    "partialPages": [
      11
    ],
    "usablePartialPages": [
      11
    ],
    "unusablePartialPages": [],
    "failedPages": [],
    "failedCount": 0,
    "failureRate": 0,
    "hasPartialPages": true
  },
  "userHints": [
    "1 页解析不完整"
  ]
}
```

**判定**：`FAIL`（带演讲者备注的 21 页 PPTX 第 11 页 XML 完全畸形、0 个幻灯片正文/形状块时，因 `hasDeliverableContent` 未排除 `kind === 'note'`，`failedPages` 为 `[]`、`failedCount` 为 `0`、`failureRate` 为 `0`，未计入失败页统计）。

### AC3

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import {
  DocParseError,
  evaluatePdfDegradation,
  evaluatePptxDegradation,
  isUnrecoverableParseError,
  mapParseErrorToApi,
  parsePdf,
  parsePptx,
} from './packages/docparse/src/index.js';
import type { PdfAdapter } from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');
const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1));

const baseDeck = buildPptx({
  title: 'base',
  order: [1, 2],
  slides: [
    { fileIndex: 1, shapes: [shapes.title(2, '首页'), shapes.body(3, ['正文1'])], notes: '备注1' },
    { fileIndex: 2, shapes: [shapes.title(2, '次页'), shapes.body(3, ['正文2'])] },
  ],
});
function mutate(fn: (e: Record<string, Uint8Array>) => void): Uint8Array {
  const e = unzipSync(baseDeck);
  fn(e);
  return zipSync(e, { mtime: FIXED_MTIME });
}

const unrecoverableCases: { label: string; bytes: Uint8Array }[] = [
  { label: 'corrupt_zip', bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xde, 0xad, 0xbe, 0xef]) },
  { label: 'zero_bytes', bytes: new Uint8Array(0) },
  { label: 'plain_text', bytes: strToU8('not a zip file at all') },
  { label: 'legacy_ppt_ole2', bytes: Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]) },
  { label: 'empty_zip', bytes: zipSync({}, { mtime: FIXED_MTIME }) },
  { label: 'non_pptx_zip', bytes: zipSync({ 'word/document.xml': strToU8('<w:document/>') }, { mtime: FIXED_MTIME }) },
  { label: 'missing_pres_rels', bytes: mutate((e) => { delete e['ppt/_rels/presentation.xml.rels']; }) },
  { label: 'corrupt_pres_xml', bytes: mutate((e) => { e['ppt/presentation.xml'] = strToU8('<p:presentation><broken'); }) },
  { label: 'corrupt_pres_rels', bytes: mutate((e) => { e['ppt/_rels/presentation.xml.rels'] = strToU8('<Relationships><broken'); }) },
  { label: 'missing_slide_part', bytes: mutate((e) => { delete e['ppt/slides/slide1.xml']; }) },
];

for (const c of unrecoverableCases) {
  let caught: unknown;
  try {
    parsePptx(c.bytes, { docId: c.label });
  } catch (err) {
    caught = err;
  }
  const api = mapParseErrorToApi(caught);
  console.log('UNRECOVERABLE', c.label, JSON.stringify({
    threw: caught !== undefined,
    unrecoverable: isUnrecoverableParseError(caught),
    httpStatus: api?.httpStatus,
    code: api?.body.error.code,
    reason: api?.reason,
    retryable: api?.body.error.retryable,
    hasDetails: Boolean(api?.body.error.details),
  }));
}

const pdfErr = new DocParseError('invalid_pdf', 'PDF 头部损坏');
const pdfApi = mapParseErrorToApi(pdfErr);
console.log('UNRECOVERABLE_PDF_ERR', JSON.stringify({
  unrecoverable: isUnrecoverableParseError(pdfErr),
  httpStatus: pdfApi?.httpStatus,
  code: pdfApi?.body.error.code,
  reason: pdfApi?.reason,
  retryable: pdfApi?.body.error.retryable,
}));

const runtimeErr = new TypeError('internal bug');
console.log('NON_PARSE_RUNTIME_ERR', JSON.stringify({
  unrecoverable: isUnrecoverableParseError(runtimeErr),
  mappedToApi: mapParseErrorToApi(runtimeErr),
}));

const recoverablePptxCases = [
  { label: 'malformed_slide1_xml', bytes: mutate((e) => { e['ppt/slides/slide1.xml'] = strToU8('<p:sld><broken'); }) },
  { label: 'corrupt_slide1_rels', bytes: mutate((e) => { e['ppt/slides/_rels/slide1.xml.rels'] = strToU8('<Relationships><broken'); }) },
  { label: 'corrupt_notes1_xml', bytes: mutate((e) => { e['ppt/notesSlides/notesSlide1.xml'] = strToU8('<p:notes><broken'); }) },
  { label: 'missing_spTree_slide1', bytes: mutate((e) => { e['ppt/slides/slide1.xml'] = strToU8('<?xml version="1.0"?><p:sld><p:cSld/></p:sld>'); }) },
];

for (const c of recoverablePptxCases) {
  const parsed = parsePptx(c.bytes, { docId: c.label });
  const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
  console.log('RECOVERABLE_PPTX', c.label, JSON.stringify({
    threw: false,
    status: report.status,
    pagesReturned: report.pages.length,
    allRecoverable: report.degradations.every((d) => d.recoverable === true),
    warningPages: parsed.warnings.map((w) => ({ page: w.page, code: w.code })),
    partialPages: report.pageHealth.partialPages,
    usablePartialPages: report.pageHealth.usablePartialPages,
    unusablePartialPages: report.pageHealth.unusablePartialPages,
    failedPages: report.pageHealth.failedPages,
    page2Intact: report.pages[1]?.blocks.some((b) => b.text.includes('正文2')),
  }));
}

const pdfAdapter: PdfAdapter = {
  async open() {
    return {
      pages: [
        { page: 1, width: 612, height: 792 },
        { page: 2, width: 612, height: 792 },
        { page: 3, width: 612, height: 792 },
      ],
      async getTextFragments(p) {
        if (p === 1) return [{ text: '正常页文本', bbox: { x0: 40, y0: 40, x1: 200, y1: 60 }, fontSizePt: 14 }];
        if (p === 2) return [];
        return { status: 'failed', message: '页面流损坏' };
      },
      async close() {},
    };
  },
};
const pdfPages = await parsePdf({ bytes: new Uint8Array(), docId: 'pdf-rec', adapter: pdfAdapter });
const pdfReport = evaluatePdfDegradation(pdfPages);
console.log('RECOVERABLE_PDF', JSON.stringify({
  status: pdfReport.status,
  hasRenderedPdf: pdfReport.hasRenderedPdf,
  canHighlightBBox: pdfReport.canHighlightBBox,
  evidenceMode: pdfReport.evidenceMode,
  allRecoverable: pdfReport.degradations.every((d) => d.recoverable === true),
  degradations: pdfReport.degradations.map((d) => ({ kind: d.kind, code: d.code, pages: d.pages })),
  pageHealth: pdfReport.pageHealth,
  userHints: pdfReport.userHints,
}));
'@ | pnpm exec tsx -
```

**真实输出**

```text
UNRECOVERABLE corrupt_zip {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"hasDetails":true}
UNRECOVERABLE zero_bytes {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"hasDetails":true}
UNRECOVERABLE plain_text {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"hasDetails":true}
UNRECOVERABLE legacy_ppt_ole2 {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"legacy_ppt","retryable":false,"hasDetails":true}
UNRECOVERABLE empty_zip {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"not_a_pptx","retryable":false,"hasDetails":true}
UNRECOVERABLE non_pptx_zip {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"not_a_pptx","retryable":false,"hasDetails":true}
UNRECOVERABLE missing_pres_rels {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"missing_relationships","retryable":false,"hasDetails":true}
UNRECOVERABLE corrupt_pres_xml {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_structure","retryable":false,"hasDetails":true}
UNRECOVERABLE corrupt_pres_rels {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_structure","retryable":false,"hasDetails":true}
UNRECOVERABLE missing_slide_part {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_structure","retryable":false,"hasDetails":true}
UNRECOVERABLE_PDF_ERR {"unrecoverable":true,"httpStatus":422,"code":"PARSE_FAILED","reason":"invalid_pdf","retryable":false}
NON_PARSE_RUNTIME_ERR {"unrecoverable":false,"mappedToApi":null}
RECOVERABLE_PPTX malformed_slide1_xml {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"slide_xml_malformed"}],"partialPages":[1],"usablePartialPages":[1],"unusablePartialPages":[],"failedPages":[],"page2Intact":true}
RECOVERABLE_PPTX corrupt_slide1_rels {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"notes_unreadable"},{"page":1,"code":"shape_unreadable"}],"partialPages":[1],"usablePartialPages":[1],"unusablePartialPages":[],"failedPages":[],"page2Intact":true}
RECOVERABLE_PPTX corrupt_notes1_xml {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"notes_unreadable"}],"partialPages":[1],"usablePartialPages":[1],"unusablePartialPages":[],"failedPages":[],"page2Intact":true}
RECOVERABLE_PPTX missing_spTree_slide1 {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"shape_unreadable"}],"partialPages":[1],"usablePartialPages":[1],"unusablePartialPages":[],"failedPages":[],"page2Intact":true}
RECOVERABLE_PDF {"status":"degraded","hasRenderedPdf":true,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","allRecoverable":true,"degradations":[{"kind":"partial_pages","code":"partial","pages":[3]},{"kind":"ocr_degraded","code":"ocr_degraded","pages":[2,3]}],"pageHealth":{"totalVisiblePages":3,"completePages":2,"normalBlankPages":0,"partialPages":[3],"usablePartialPages":[],"unusablePartialPages":[3],"failedPages":[3],"failedCount":1,"failureRate":0.3333333333333333,"hasPartialPages":true},"userHints":["1 页解析不完整"]}
```

**判定**：`PASS`（不可恢复错误与可恢复告警边界清晰，映射符合 §7.3；注：`malformed_slide1_xml` / `missing_spTree_slide1` 的失败页误归类问题已归入 AC2 判 `FAIL`）。

## 七、批次附加检查

> 本节归档本批（`PARSE-09` + `PARSE-11`）在共同基线（分支 `dev`，HEAD `f3fce58` + 工作区候选变更）上执行的全量检查原文；`qa_reports/PARSE-11-round1.md` §七直接引用本节。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 6 阶段全绿（`lint` / `typecheck` / `test` 567 条全过 / `check:boundaries` 69 文件 0 违规 / `check:strict` / `check:strict --negative` 4 探针全命中），退出码 `0`（见下方原文） |
| `pnpm schema:check` | **PASS** | 全部 32 个 Zod Schema 与 `packages/schema/schemas/*.json` 零漂移，退出码 `0`（见下方原文） |
| `pnpm --filter @examgraph/docparse build` | **PASS** | ESM + DTS 构建成功，退出码 `0`（见下方原文） |
| 公开契约与 ADR-3 边界 | **PASS** | `packages/schema` 无改动；`packages/docparse/src/index.ts` 仅做向后兼容的增量导出（`PptxParseError extends DocParseError` 保留 `code` 与 2 参构造）；`check:boundaries` 扫描 `schema`(13) + `engine`(14) + `docparse`(42) = 69 文件零 `node:*` 违规 |
| 无密钥入库 | **PASS** | 正则扫描本批 19 个改动/新增文件，`SECRET_SCAN_HITS=0`（见下方原文） |

### 附加检查原文记录

**1. `pnpm verify`（退出码 `0`，耗时 34 s）**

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
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
packages/agent typecheck$ tsc --noEmit -p tsconfig.json
packages/eval typecheck$ tsc --noEmit -p tsconfig.json
packages/agent typecheck: Done
packages/eval typecheck: Done
apps/api typecheck$ tsc --noEmit -p tsconfig.json
apps/api typecheck: Done
$ pnpm -r test && vitest run
Scope: 9 of 10 workspace projects
packages/schema test:  Test Files  2 passed (2) / Tests  81 passed (81)
packages/engine test:  Test Files  6 passed (6) / Tests  119 passed (119)
packages/docparse test:  Test Files  17 passed (17) / Tests  188 passed (188) (含 degrade.test.ts 12 tests, regression.test.ts 4 tests)
packages/media test:  Test Files  1 passed (1) / Tests  1 passed (1)
apps/web test:  Test Files  1 passed (1) / Tests  1 passed (1)
packages/db test:  Test Files  2 passed (2) / Tests  44 passed (44) (含 6 条 Postgres 集成测试)
packages/agent test:  Test Files  1 passed (1) / Tests  1 passed (1)
packages/eval test:  Test Files  1 passed (1) / Tests  1 passed (1)
apps/api test:  Test Files  6 passed (6) / Tests  42 passed (42)
根 scripts/ vitest run:  Test Files  9 passed (9) / Tests  89 passed (89) (含 parse11-matrix.test.ts 4 tests)
$ tsx scripts/check-boundaries.ts
== 包边界检查（ADR-3：packages/{schema,engine,docparse} 禁止 Node 内置模块） ==
[packages/schema] 扫描 13 个源文件，命中 0 处
[packages/engine] 扫描 14 个源文件，命中 0 处
[packages/docparse] 扫描 42 个源文件，命中 0 处
合计：69 个文件，0 处违规（允许范围：0）
$ tsx scripts/check-strict.ts
== 严格模式正向验证（真实代码零错误） ==
PASS  根 tsconfig 无错误
$ tsx scripts/check-strict.ts "--negative"
== 严格模式反例验证（探针必须被 tsc 抓到） ==
PASS  隐式 any（参数无类型标注）（期望 TS7006，tsc 2）
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
EXIT_CODE=0
```

**2. `pnpm schema:check` 与 `pnpm --filter @examgraph/docparse build`**

```text
$ tsx scripts/export-json-schema.ts --check
== JSON Schema 一致性校验（Zod 即时输出 vs schemas/*.json） ==
全部 32 个 schema 一致
SCHEMA_EXIT=0
$ tsup
CLI Building entry: src/index.ts, src/testing/fixtures.ts, src/testing/pptx-builder.ts
ESM dist\chunk-PROBTHYF.js           25.37 KB
ESM dist\testing\pptx-builder.js     165.00 B
ESM dist\index.js                    81.36 KB
ESM dist\testing\fixtures.js         5.77 KB
ESM ⚡️ Build success in 187ms
DTS ⚡️ Build success in 1146ms
DTS dist\index.d.ts                25.54 KB
DTS dist\testing\fixtures.d.ts     1.28 KB
DTS dist\testing\pptx-builder.d.ts 3.25 KB
BUILD_EXIT=0
```

**3. 密钥扫描**

```powershell
# 扫描本批 19 个改动/新增文件中的 API Key / 私钥 / 连接串特征
SECRET_SCAN_HITS=0 (scanned 19 files)
```

## 八、规格疑问（可选）

- 疑问：`packages/docparse/src/errors.ts:38,92` 已为损坏 PDF 定义 `invalid_pdf → 422 PARSE_FAILED`，但 `packages/docparse/src/pdf/parse.ts:204` 未捕获 `adapter.open(bytes)` 异常做包装（实测对损坏 PDF 抛出 `InvalidPDFException`，`mapParseErrorToApi` 返回 `null`）。是否要求在 `PARSE-09` 内由 `parsePdf` 包装 `adapter.open` 异常，还是交由 `API-01` 在上传/解析路由层统一映射？
- 建议：在 `parsePdf` 中捕获 `adapter.open(bytes)` 失败并包装为 `DocParseError('invalid_pdf', ...)`（非 `DocParseError` 时包装），保持与 `parsePptx` 对称，便于 `API-01` 仅靠 `mapParseErrorToApi` 统一处理两路格式错误。
- 需裁决方：项目负责人（或开发方在 round 2 修复 AC2 时一并对齐）。

## 九、结论摘要

本轮 `PARSE-09` 判 **`FAIL`**（AC1 PASS、AC2 **FAIL**、AC3 PASS，批次附加检查全绿）。根因在于 `packages/docparse/src/errors.ts:203-208` 的 `hasDeliverableContent` 未排除 `block.kind === 'note'`，导致带演讲者备注的畸形幻灯片页（0 形状/0 正文/0 bbox）被误计为 `usablePartialPages`、`failedPages: []`，同时令依赖它的 `PARSE-11` 失败页率 CI 门禁在 `microeconomics` / `physiology` 等带备注真实课件上失明。按 §五 修复 `hasDeliverableContent` / `normalBlankPages` 并补齐回归守卫后，开 round 2 复验 `PARSE-09` 与 `PARSE-11`。
