# 验收报告 · PARSE-09

## 一、基本信息

| 项 | 值 |
|----|----|
| feature_id | PARSE-09 |
| feature_title | 区分 §5.3 的五类失败或降级；记录可定位的诊断和用户提示 |
| 轮次 | round 2 |
| **本期项目进展日期** | **2026-12-11 / T3** |
| 报告生成时间 | 2026-12-11 21:05 |
| 代码基线 | 分支 `dev`，HEAD `f3fce58` + 当前工作区待提交候选变更（工作目录 `H:\ExamGraph`） |
| 验收方 | `qa-independent-parse09-11-r2` |
| 判定 | **PASS** |

## 二、验收结果

**总判定：`PASS`**

| AC | 判定 | 一句话说明 |
|----|------|-----------|
| AC1 | **PASS** | 独立黑盒脚本分别构造损坏包/旧格式 `.ppt`/非 PPTX ZIP/纯文本、局部坏页（含叠加渲染超时）、纯图 4 页（含第 4 页小图及带备注+单图 VLM 失败对照）、真实定时器触发的渲染超时（含 `rm -rf` 清理与容器不可用对照）、以及长宽比失配（10% / 1.1% 与 1.0% 边界及未知页映射对照），五类场景的拒绝/继续、是否有渲染页、是否可画框与提示文案全部符合 §5.3（见 §六 AC1） |
| AC2 | **PASS** | Round 1 阻塞缺陷已彻底闭环：独立黑盒覆盖无备注 21 页、**带演讲者备注 21 页（`malformed_xml` / `missing_spTree` / `empty_xml` 三种破坏形态）**、22 页含 1 隐藏页 + 21 可见带备注页、以及 §9.4 混合口径 21 页（含正常空白页、正常仅备注无形状页、`usablePartial`、`unusablePartial`），第 11 页仅剩 `note` 块时 `hasDeliverableContent === false`，全部准确计入 `unusablePartialPages` / `failedPages`（分母 21、`failedCount: 1`、`failureRate: 1/21`），其余 20 页保持完整（见 §六 AC2） |
| AC3 | **PASS** | 10 类不可恢复 PPTX 错误均抛出 `DocParseError`/`PptxParseError`（`recoverable: false`）并稳定映射至 §7.3 HTTP 415 `UNSUPPORTED_FORMAT`；真实 `parsePdf` + `createPdfJsAdapter()` 对损坏/非 PDF/空字节均包装为 `DocParseError('invalid_pdf')` 并映射 HTTP 422 `PARSE_FAILED`；`TypeError`/`RangeError` 返回 `null` 不伪装；4 类带备注局部坏页与混合/OCR 失败 PDF 均不抛错并返回页号与可恢复诊断（见 §六 AC3） |

## 三、通过 / 失败原因

全部 AC 达成，且共同基线批次附加检查全部通过：

1. **AC1（通过）**：对照 `examgraph.md §5.3`「失败与降级」五类场景，实测损坏包/旧格式 `.ppt`/非 PPTX ZIP/纯文本一律抛出 `PptxParseError extends DocParseError` 并映射 415 `UNSUPPORTED_FORMAT`（提示「文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）」）；局部坏页保留页号与 `partial` 诊断、其余页完整继续并给出「`N` 页解析不完整」提示；全篇无文本纯图（含第 4 页小图与带备注纯图变体）强制全量 VLM 图注并给出「该课件为图片型，建议补充 PDF 版」提示；渲染超时通过 `createLibreOfficeChannel` 真实定时器中止并执行清理，`hasRenderedPdf: false`、`canHighlightBBox: false`、`evidenceMode: 'text_only'`、原文完整保留且 `failedCount: 0`；长宽比失配 >1%（10% 与 1.1%）置 `layoutMismatch: true`、`canHighlightBBox: false`、`evidenceMode: 'page_and_block_list'`，精确 1.0% 边界判 `layoutMismatch: false`、`status: 'ok'`。
2. **AC2（round 1 FAIL 闭环，本轮通过）**：
   - **期望 vs 实际**：round 1 在「带演讲者备注的 21 页 PPTX 破坏第 11 页 `slide11.xml`」场景下因 `hasDeliverableContent` 未排除 `block.kind === 'note'` 导致 `failedCount: 0`。本轮实测 `packages/docparse/src/errors.ts:203-209` 已显式排除 `block.kind === 'note'`，并在 `packages/docparse/src/errors.ts:267-271` 修正 `normalBlankPages` 排除含非空备注的正常完整页。
   - **独立验证结果**：带备注 21 页在 `malformed_xml`、`missing_spTree`、`empty_xml` 三种破坏下，第 11 页虽保留 `note!sp2`（`kind: "note"`, `order: -1`, `hasBBox: false`），但 `hasDeliverableContent === false`，均精确输出 `totalVisiblePages: 21`、`completePages: 20`、`partialPages: [11]`、`usablePartialPages: []`、`unusablePartialPages: [11]`、`failedPages: [11]`、`failedCount: 1`、`failureRate: 0.047619047619047616`，其余 20 页全部完整且通过 `DocPageSchema`；同时在 §9.4 混合 21 页中，正常仅备注页（p6）计入 `completePages` 且不误算进 `normalBlankPages`（`normalBlankPages: 1` 仅计 p4），坏备注完整正文页（p9）计入 `usablePartialPages: [9]` 而不进 `failedPages`，坏正文带备注页（p15）计入 `unusablePartialPages: [15]` 与 `failedPages: [15]`。
3. **AC3（通过，并关闭 round 1 两项非阻塞观察）**：
   - 10 类不可恢复 PPTX 输入全部映射 HTTP 415 `UNSUPPORTED_FORMAT`（`retryable: false`），非解析运行时异常 `TypeError`/`RangeError` 映射 `null`；
   - `packages/docparse/src/pdf/parse.ts:206-214` 已捕获 `adapter.open(bytes)` 抛错并包装为 `DocParseError('invalid_pdf', ...)`，实测经真实 `createPdfJsAdapter()` 传入损坏 PDF、纯文本与空字节均抛出 `DocParseError` 并映射 HTTP 422 `PARSE_FAILED`；
   - `packages/docparse/src/errors.ts:448-486` 已改按 `hasUnlocatedOcrPage` 输出扫描页提示，实测混合 PDF（第 1 页有文本 bbox、第 2 页无文本扫描页无 bbox、第 3 页提取失败）同时输出 `["1 页解析不完整", "该页无文本层，已为你定位到整页"]`。

## 四、复现步骤

> 环境：Windows 11 / PowerShell 5.1 / Node `v22.20.0` / pnpm `11.1.3` / Docker（`examgraph-libreoffice`、`examgraph-postgres`、`examgraph-silo` 均为 healthy）

```powershell
# 1) 进入工作目录并确认共同代码基线
Set-Location H:\ExamGraph
git rev-parse --short HEAD
git branch --show-current
git status --short

# 2) 运行共同基线全量检查、Schema 一致性与包构建
pnpm verify
pnpm schema:check
pnpm --filter @examgraph/docparse build

# 3) 独立复验 Round 1 失败项（AC2：21 页带演讲者备注 PPTX，第 11 页 XML 畸形 / 缺 spTree / 空 XML）
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { evaluatePptxDegradation, hasDeliverableContent, parsePptx } from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');

const order = Array.from({ length: 21 }, (_, i) => i + 1);
const slides = order.map((i) => ({
  fileIndex: i,
  shapes: [shapes.title(2, `标题-${i}`), shapes.body(3, [`正文-${i}`])],
  notes: `第 ${i} 页口述备注`,
}));
const entries = unzipSync(buildPptx({ title: '21-with-notes', order, slides }));
entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
const parsed = parsePptx(zipSync(entries, { mtime: new Date(Date.UTC(1980, 0, 1)) }), { docId: 'notes-21-bad11' });
const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
console.log(JSON.stringify({
  p11Deliverable: hasDeliverableContent(parsed.pages[10]!),
  pageHealth: report.pageHealth,
  userHints: report.userHints,
}, null, 2));
'@ | pnpm exec tsx -

# 4) 各 AC 完整黑盒脚本见 §六 证据附录（AC1 / AC2 / AC3 三段脚本相互独立，可直接复制运行）
```

**复现稳定性**：每次必现（全流程确定性，无随机性）。

**最小复现数据**：由 `packages/docparse/src/testing/pptx-builder.ts` 构造的五类合成 PPTX、带备注 21 页 PPTX 与损坏 PDF 字节流；完整单测守卫见 `packages/docparse/src/__tests__/degrade.test.ts`（16 条全绿）。

## 五、解决方案

**本轮判定为 `PASS`，无需返工修复。可执行交付与下游衔接步骤如下：**

- **归档与提交流程（父 Agent 执行）**：
  1. 保留 `qa_reports/PARSE-09-round2.md`（与 `qa_reports/PARSE-11-round2.md` 同批全过），向 `qa_reports/INDEX.md` 追加 `PARSE-09` round 2 `PASS` 记录（只增不改历史 round 1 行）；
  2. 将 `feature_list.json` 中 `PARSE-09` 的 `status` 更新为 `done`；
  3. 按 `AGENTS.md` §3.3 以 `PARSE-09:` 前缀独立提交本 feature 改动，并在开发日报引用本报告路径。
- **下游衔接关注点（不阻断本项）**：
  - `API-01 AC3`：在 Fastify 上传/解析路由捕获 `DocParseError` 并调用 `mapParseErrorToApi(err)`，落地 HTTP 415 `UNSUPPORTED_FORMAT` 与 422 `PARSE_FAILED` 实际网络响应；
  - `WEB-15`：证据抽屉消费 `DocumentDegradationReport` 的 `evidenceMode`（`bbox_highlight` / `page_and_block_list` / `text_only` / `page_only`）与逐页 `DocPage.diagnostics`；
  - 生产 OCR（`docling-serve` / `marker`）：维持 `docs/upstream-reuse.md` 边界，不进入默认 Compose 启动权重，生产部署另行报审。
- **回归风险**：低。`hasDeliverableContent`、`summarizePageHealth`、`parsePdf` 包装与 `evaluatePdfDegradation` 均已有针对性单测守卫（`degrade.test.ts` 新增 4 条用例共 16 条），且全仓 572 条测试无回归。
- **验收复跑清单**：本项已全部 `PASS`，无需再开 round 3；后续仅在修改 `packages/docparse/src/errors.ts` 或 `packages/docparse/src/pptx/{parse,shapes,order,unzip}.ts` 时回归运行 `pnpm --filter @examgraph/docparse test -- degrade` 与 `pnpm test:parsers`。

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
  RenderChannelError,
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
      shapes.body(3, [`第 ${i} 页正文内容，长度超过八十个字符用于与纯图页形成清晰对照：操作系统进程调度、虚拟内存分页与文件系统索引节点结构。`]),
    ],
  }));
  return buildPptx({ title: `deck-${n}`, order, slides });
}

function makePureImageDeck(n: number, withNotes = false): Uint8Array {
  const order = Array.from({ length: n }, (_, i) => i + 1);
  const slides = order.map((i) => ({
    fileIndex: i,
    shapes: [
      i === 4
        ? shapes.image(10 + i, 500_000, 500_000, 1_800_000, 1_100_000)
        : shapes.image(10 + i, 500_000, 500_000, 8_000_000, 4_500_000),
    ],
    ...(withNotes ? { notes: `纯图页第 ${i} 页口述备注` } : {}),
  }));
  return buildPptx({ title: `pure-img-${n}`, order, slides });
}

function okChannel(pageCount: number, pageSize = SLIDE_PT): PptxRenderChannel {
  return { async convert() { return { pdf: PDF_MAGIC, pageCount, pageSize }; } };
}

// 1. 损坏包 / .ppt 旧格式 / 非 PPTX ZIP / 纯文本
const badInputs = [
  { name: 'corrupt_zip', bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xaa]) },
  { name: 'legacy_ppt', bytes: Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]) },
  { name: 'non_pptx_zip', bytes: zipSync({ 'word/document.xml': strToU8('<w:document/>') }, { mtime: FIXED_MTIME }) },
  { name: 'plain_text', bytes: strToU8('plain text disguised as pptx') },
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

// 2. 局部坏页（4 页中第 2 页 XML 畸形）+ 局部坏页叠加渲染超时对照
const entries2 = unzipSync(makeTextDeck(4));
entries2['ppt/slides/slide2.xml'] = strToU8('<?xml version="1.0"?><p:sld><p:cSld><p:spTree><broken');
const partialBytes = zipSync(entries2, { mtime: FIXED_MTIME });
const res2 = await parsePptxWithDegradation({
  bytes: partialBytes,
  docId: 's2-partial',
  renderChannel: okChannel(4),
});
const res2WithTimeout = await parsePptxWithDegradation({
  bytes: partialBytes,
  docId: 's2-partial-timeout',
  renderChannel: { async convert() { throw new RenderChannelError('timeout', 'timeout > 90s'); } },
});
console.log('SCENARIO_2_PARTIAL', JSON.stringify({
  status: res2.report.status,
  continued: res2.report.pages.length === 4,
  allSchemaValid: res2.report.pages.every((p) => DocPageSchema.safeParse(p).success),
  hasRenderedPdf: res2.report.hasRenderedPdf,
  canHighlightBBox: res2.report.canHighlightBBox,
  evidenceMode: res2.report.evidenceMode,
  blockCounts: res2.report.pages.map((p) => p.blocks.length),
  p2Diag: res2.report.pages[1]?.diagnostics?.map((d) => d.code),
  partialPages: res2.report.pageHealth.partialPages,
  failedPages: res2.report.pageHealth.failedPages,
  userHints: res2.report.userHints,
  combinedWithTimeout: {
    hasRenderedPdf: res2WithTimeout.report.hasRenderedPdf,
    canHighlightBBox: res2WithTimeout.report.canHighlightBBox,
    evidenceMode: res2WithTimeout.report.evidenceMode,
    failedPages: res2WithTimeout.report.pageHealth.failedPages,
    degradationKinds: res2WithTimeout.report.degradations.map((d) => d.kind),
    userHints: res2WithTimeout.report.userHints,
  },
}));

// 3. 纯图课件（4 页含第 4 页小图；另测纯图+备注+单图VLM失败降级）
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
const vlmCalledWithNotes: string[] = [];
const partialFailVlm: ImageCaptionAdapter = {
  async caption(req) {
    vlmCalledWithNotes.push(`p${req.page}:${req.blockId}`);
    if (req.page === 2) throw new Error('vlm transient error');
    return { caption: `备注纯图 p${req.page}`, keyTerms: ['图', `页${req.page}`], type: 'diagram' };
  },
};
const res3Notes = await parsePptxWithDegradation({
  bytes: makePureImageDeck(4, true),
  docId: 's3-pure-img-notes',
  vlmAdapter: partialFailVlm,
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
  withNotesAndOneVlmFail: {
    imageOnlyDeck: res3Notes.report.imageOnlyDeck,
    forceVlmCaption: res3Notes.report.forceVlmCaption,
    vlmCalls: vlmCalledWithNotes,
    captionedCount: res3Notes.report.pages.flatMap((p) => p.blocks).filter((b) => b.kind === 'image' && Boolean(b.caption)).length,
    allSchemaValid: res3Notes.report.pages.every((p) => DocPageSchema.safeParse(p).success),
    userHints: res3Notes.report.userHints,
  },
}));

// 4. 渲染超时（通过 createLibreOfficeChannel 真实定时器触发超时 + 清理）与容器不可用对照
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
const res4Unavail = await parsePptxWithDegradation({
  bytes: makeTextDeck(2),
  docId: 's4-unavailable',
  renderChannel: { async convert() { throw new RenderChannelError('container_unavailable', 'container stopped'); } },
});
console.log('SCENARIO_4_RENDER_TIMEOUT', JSON.stringify({
  timeout: {
    status: res4.report.status,
    hasRenderedPdf: res4.report.hasRenderedPdf,
    canHighlightBBox: res4.report.canHighlightBBox,
    layoutMismatch: res4.report.layoutMismatch,
    evidenceMode: res4.report.evidenceMode,
    renderErrorCode: res4.renderResult?.error?.code,
    cleanupCalled,
    failedCount: res4.report.pageHealth.failedCount,
    pageDiagCodes: res4.report.pages.map((p) => p.diagnostics?.map((d) => d.code)),
    textPreserved: res4.report.pages.every((p) => p.blocks.some((b) => b.text.includes('正文内容'))),
    degradations: res4.report.degradations.map((d) => ({ kind: d.kind, code: d.code, recoverable: d.recoverable })),
    userHints: res4.report.userHints,
  },
  unavailableContrast: {
    renderErrorCode: res4Unavail.renderResult?.error?.code,
    degradationKinds: res4Unavail.report.degradations.map((d) => d.kind),
    hasRenderedPdf: res4Unavail.report.hasRenderedPdf,
    evidenceMode: res4Unavail.report.evidenceMode,
  },
}));

// 5. 长宽比失配 > 1% vs 边界 <= 1% + 未知页映射对照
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
const res5UnknownMap = await parsePptxWithDegradation({
  bytes: makeTextDeck(2),
  docId: 's5-unknown-map',
  renderChannel: okChannel(3, SLIDE_PT),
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
  unknownPageMap: {
    status: res5UnknownMap.report.status,
    hasRenderedPdf: res5UnknownMap.report.hasRenderedPdf,
    layoutMismatch: res5UnknownMap.report.layoutMismatch,
    canHighlightBBox: res5UnknownMap.report.canHighlightBBox,
    evidenceMode: res5UnknownMap.report.evidenceMode,
    userHints: res5UnknownMap.report.userHints,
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
SCENARIO_1 plain_text {"rejected":true,"isPptxParseError":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"message":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）"}
SCENARIO_2_PARTIAL {"status":"degraded","continued":true,"allSchemaValid":true,"hasRenderedPdf":true,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","blockCounts":[2,0,2,2],"p2Diag":["partial"],"partialPages":[2],"failedPages":[2],"userHints":["1 页解析不完整"],"combinedWithTimeout":{"hasRenderedPdf":false,"canHighlightBBox":false,"evidenceMode":"text_only","failedPages":[2],"degradationKinds":["render_timeout","partial_pages"],"userHints":["渲染超时或不可用，已降级为仅文本证据列表（学习页原页视图显示纯文本）","1 页解析不完整"]}}
SCENARIO_3_IMAGE_ONLY {"status":"degraded","isImageOnly":true,"imageOnlyDeck":true,"forceVlmCaption":true,"hasRenderedPdf":true,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","vlmCalls":["p1:sp11","p2:sp12","p3:sp13","p4:sp14"],"allCaptioned":true,"userHints":["该课件为图片型，建议补充 PDF 版"],"withNotesAndOneVlmFail":{"imageOnlyDeck":true,"forceVlmCaption":true,"vlmCalls":["p1:sp11","p2:sp12","p3:sp13","p4:sp14"],"captionedCount":3,"allSchemaValid":true,"userHints":["该课件为图片型，建议补充 PDF 版"]}}
SCENARIO_4_RENDER_TIMEOUT {"timeout":{"status":"degraded","hasRenderedPdf":false,"canHighlightBBox":false,"layoutMismatch":false,"evidenceMode":"text_only","renderErrorCode":"timeout","cleanupCalled":true,"failedCount":0,"pageDiagCodes":[["render_failed"],["render_failed"]],"textPreserved":true,"degradations":[{"kind":"render_timeout","code":"render_failed","recoverable":true}],"userHints":["渲染超时或不可用，已降级为仅文本证据列表（学习页原页视图显示纯文本）"]},"unavailableContrast":{"renderErrorCode":"container_unavailable","degradationKinds":["render_failed"],"hasRenderedPdf":false,"evidenceMode":"text_only"}}
SCENARIO_5_RATIO_MISMATCH {"over10pct":{"status":"degraded","hasRenderedPdf":true,"layoutMismatch":true,"canHighlightBBox":false,"evidenceMode":"page_and_block_list","deviation":0.0999999999999999,"pageDiagCodes":[["ratio_mismatch"],["ratio_mismatch"]],"userHints":["渲染页长宽比失配超过 1%，已禁用 bbox 高亮，改为整页与块文本列表"]},"exact1pct":{"status":"ok","layoutMismatch":false,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","deviation":0.010000000000000064},"over1_1pct":{"status":"degraded","layoutMismatch":true,"canHighlightBBox":false,"evidenceMode":"page_and_block_list","deviation":0.010999999999999996},"unknownPageMap":{"status":"degraded","hasRenderedPdf":true,"layoutMismatch":false,"canHighlightBBox":false,"evidenceMode":"page_and_block_list","userHints":["可见页与渲染 PDF 页数不一致，已禁用 bbox 高亮，改为整页与块文本列表"]}}
PARSE_USER_HINTS_CHECK {"unsupportedFormat":"文件可能已损坏或为 .ppt 旧格式（请另存为 .pptx）","imageOnlyDeck":"该课件为图片型，建议补充 PDF 版"}
```

**判定**：`PASS`（五类场景均有对应结果、渲染/画框标记与规范提示；含叠加降级、纯图带备注与单图失败、超时定时器清理、1% 边界与未知页映射对照，全部通过）。

### AC2

**执行命令**

```powershell
Set-Location H:\ExamGraph
@'
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { DocPageSchema } from './packages/schema/src/index.js';
import {
  evaluatePptxDegradation,
  hasDeliverableContent,
  parsePptx,
  summarizePageHealth,
} from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';
import type { SlideSpec } from './packages/docparse/src/testing/pptx-builder.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');
const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1));

// Case A: 无备注 21 页，第 11 页 XML 畸形
{
  const order = Array.from({ length: 21 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => ({
    fileIndex: i,
    shapes: [shapes.title(2, `标题-${i}`), shapes.body(3, [`正文-${i}`])],
  }));
  const entries = unzipSync(buildPptx({ title: '21-no-notes', order, slides }));
  entries['ppt/slides/slide11.xml'] = strToU8('<p:sld><p:cSld><broken');
  const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: 'ac2-no-notes-21' });
  const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
  const intactOthers = parsed.pages.filter((p) => p.page !== 11).every(
    (p) => p.diagnostics === undefined && p.blocks.some((b) => b.text.includes(`正文-${p.page}`)),
  );
  console.log('AC2_CASE_A_NO_NOTES_21', JSON.stringify({
    pageCount: parsed.pages.length,
    pageNumbers1To21: parsed.pages.map((p) => p.page).join(',') === order.join(','),
    allSchemaValid: parsed.pages.every((p) => DocPageSchema.safeParse(p).success),
    intactOthers,
    p11Blocks: parsed.pages[10]?.blocks.length,
    p11Diag: parsed.pages[10]?.diagnostics?.map((d) => d.code),
    pageHealth: report.pageHealth,
    userHints: report.userHints,
  }));
}

// Case B: 带演讲者备注 21 页（Round 1 失败复验），第 11 页 slide11.xml 畸形 / 缺 spTree / 空 XML
{
  const order = Array.from({ length: 21 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => ({
    fileIndex: i,
    shapes: [shapes.title(2, `标题-${i}`), shapes.body(3, [`正文-${i}`])],
    notes: `第 ${i} 页口述备注`,
  }));
  const baseBytes = buildPptx({ title: '21-with-notes', order, slides });

  for (const variant of [
    { name: 'malformed_xml', xml: '<p:sld><p:cSld><broken' },
    { name: 'missing_spTree', xml: '<?xml version="1.0"?><p:sld><p:cSld/></p:sld>' },
    { name: 'empty_xml', xml: '' },
  ]) {
    const entries = unzipSync(baseBytes);
    entries['ppt/slides/slide11.xml'] = strToU8(variant.xml);
    const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: `ac2-notes-${variant.name}` });
    const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
    const p11 = parsed.pages[10]!;
    const intactOthers = parsed.pages.filter((p) => p.page !== 11).every(
      (p) => p.diagnostics === undefined && p.blocks.some((b) => b.text.includes(`正文-${p.page}`)),
    );
    console.log('AC2_CASE_B_WITH_NOTES_21', variant.name, JSON.stringify({
      pageCount: parsed.pages.length,
      allSchemaValid: parsed.pages.every((p) => DocPageSchema.safeParse(p).success),
      intactOthers,
      p11Blocks: p11.blocks.map((b) => ({ id: b.id, kind: b.kind, role: b.role, order: b.order, hasBBox: b.bbox !== undefined })),
      p11HasTextLayer: p11.hasTextLayer,
      p11Deliverable: hasDeliverableContent(p11),
      p11Diag: p11.diagnostics?.map((d) => d.code),
      pageHealth: report.pageHealth,
      userHints: report.userHints,
    }));
  }
}

// Case C: 22 页含 1 隐藏页（fileIndex=5）+ 21 可见页均带备注，可见第 17 页（fileIndex=18）畸形
{
  const order = Array.from({ length: 22 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => ({
    fileIndex: i,
    hidden: i === 5,
    shapes: [shapes.title(2, `文件页-${i}`), shapes.body(3, [`内容-${i}`])],
    notes: `文件页 ${i} 备注`,
  }));
  const entries = unzipSync(buildPptx({ title: '22-with-1-hidden-notes', order, slides }));
  entries['ppt/slides/slide18.xml'] = strToU8('<p:sld><truncated');
  const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: 'ac2-hidden-notes-21' });
  const summary = summarizePageHealth(parsed.pages);
  console.log('AC2_CASE_C_HIDDEN_NOTES_21', JSON.stringify({
    totalSlidesInPres: parsed.order.totalSlides,
    hiddenSlides: parsed.order.hiddenSlides.length,
    visiblePages: parsed.pages.length,
    pageHealth: summary,
  }));
}

// Case D: §9.4 口径混合 21 页（17 正常 + p4 正常空白 + p6 仅备注无形状正常页 + p9 usable partial 坏备注 + p15 unusable partial 坏正文但有备注）
{
  const order = Array.from({ length: 21 }, (_, i) => i + 1);
  const slides: SlideSpec[] = order.map((i) => {
    if (i === 4) return { fileIndex: i, shapes: [] };
    if (i === 6) return { fileIndex: i, shapes: [], notes: '第 6 页纯口述备注（正文无形状且无错误）' };
    if (i === 9) return { fileIndex: i, shapes: [shapes.title(2, '可用部分页')], notes: '原备注' };
    if (i === 15) return { fileIndex: i, shapes: [shapes.title(2, '正文将被破坏')], notes: '第 15 页仍有备注但正文损坏' };
    return { fileIndex: i, shapes: [shapes.title(2, `页-${i}`)], notes: `页 ${i} 备注` };
  });
  const entries = unzipSync(buildPptx({ title: '21-mixed-94', order, slides }));
  entries['ppt/notesSlides/notesSlide9.xml'] = strToU8('<p:notes><broken');
  entries['ppt/slides/slide15.xml'] = strToU8('<?xml version="1.0"?><p:sld><p:cSld/></p:sld>');
  const parsed = parsePptx(zipSync(entries, { mtime: FIXED_MTIME }), { docId: 'ac2-mixed-94' });
  const report = evaluatePptxDegradation({ pages: parsed.pages, warnings: parsed.warnings });
  console.log('AC2_CASE_D_MIXED_94_21', JSON.stringify({
    p4Blocks: parsed.pages[3]?.blocks.length,
    p6Blocks: parsed.pages[5]?.blocks.map((b) => b.kind),
    p6Diag: parsed.pages[5]?.diagnostics,
    p9Diag: parsed.pages[8]?.diagnostics?.map((d) => d.code),
    p15Blocks: parsed.pages[14]?.blocks.map((b) => b.kind),
    p15Diag: parsed.pages[14]?.diagnostics?.map((d) => d.code),
    pageHealth: report.pageHealth,
    userHints: report.userHints,
  }));
}
'@ | pnpm exec tsx -
```

**真实输出**

```text
AC2_CASE_A_NO_NOTES_21 {"pageCount":21,"pageNumbers1To21":true,"allSchemaValid":true,"intactOthers":true,"p11Blocks":0,"p11Diag":["partial"],"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[11],"usablePartialPages":[],"unusablePartialPages":[11],"failedPages":[11],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["1 页解析不完整"]}
AC2_CASE_B_WITH_NOTES_21 malformed_xml {"pageCount":21,"allSchemaValid":true,"intactOthers":true,"p11Blocks":[{"id":"note!sp2","kind":"note","role":"note","order":-1,"hasBBox":false}],"p11HasTextLayer":false,"p11Deliverable":false,"p11Diag":["partial"],"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[11],"usablePartialPages":[],"unusablePartialPages":[11],"failedPages":[11],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["1 页解析不完整"]}
AC2_CASE_B_WITH_NOTES_21 missing_spTree {"pageCount":21,"allSchemaValid":true,"intactOthers":true,"p11Blocks":[{"id":"note!sp2","kind":"note","role":"note","order":-1,"hasBBox":false}],"p11HasTextLayer":false,"p11Deliverable":false,"p11Diag":["partial"],"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[11],"usablePartialPages":[],"unusablePartialPages":[11],"failedPages":[11],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["1 页解析不完整"]}
AC2_CASE_B_WITH_NOTES_21 empty_xml {"pageCount":21,"allSchemaValid":true,"intactOthers":true,"p11Blocks":[{"id":"note!sp2","kind":"note","role":"note","order":-1,"hasBBox":false}],"p11HasTextLayer":false,"p11Deliverable":false,"p11Diag":["partial"],"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[11],"usablePartialPages":[],"unusablePartialPages":[11],"failedPages":[11],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["1 页解析不完整"]}
AC2_CASE_C_HIDDEN_NOTES_21 {"totalSlidesInPres":22,"hiddenSlides":1,"visiblePages":21,"pageHealth":{"totalVisiblePages":21,"completePages":20,"normalBlankPages":0,"partialPages":[17],"usablePartialPages":[],"unusablePartialPages":[17],"failedPages":[17],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true}}
AC2_CASE_D_MIXED_94_21 {"p4Blocks":0,"p6Blocks":["note"],"p9Diag":["partial"],"p15Blocks":["note"],"p15Diag":["partial"],"pageHealth":{"totalVisiblePages":21,"completePages":19,"normalBlankPages":1,"partialPages":[9,15],"usablePartialPages":[9],"unusablePartialPages":[15],"failedPages":[15],"failedCount":1,"failureRate":0.047619047619047616,"hasPartialPages":true},"userHints":["2 页解析不完整"]}
```

**判定**：`PASS`（无备注与带备注两类 21 页、隐藏页变体与 §9.4 混合边界全部达标，round 1 的演讲者备注掩盖失败页缺陷已彻底修复）。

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
import type { PdfAdapter, PdfOcrAdapter } from './packages/docparse/src/index.js';
import { buildPptx, shapes } from './packages/docparse/src/testing/pptx-builder.js';
import { createPdfJsAdapter } from './apps/api/src/adapters/pdfjs.js';

const docparseReq = createRequire(resolve('packages/docparse/package.json'));
const { strToU8, unzipSync, zipSync } = docparseReq('fflate') as typeof import('fflate');
const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1));

const baseDeck = buildPptx({
  title: 'base',
  order: [1, 2],
  slides: [
    { fileIndex: 1, shapes: [shapes.title(2, '首页'), shapes.body(3, ['正文1'])], notes: '备注1' },
    { fileIndex: 2, shapes: [shapes.title(2, '次页'), shapes.body(3, ['正文2'])], notes: '备注2' },
  ],
});
function mutate(fn: (e: Record<string, Uint8Array>) => void): Uint8Array {
  const e = unzipSync(baseDeck);
  fn(e);
  return zipSync(e, { mtime: FIXED_MTIME });
}

// 1. 10 类不可恢复 PPTX 错误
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
  console.log('UNRECOVERABLE_PPTX', c.label, JSON.stringify({
    threw: caught !== undefined,
    unrecoverable: isUnrecoverableParseError(caught),
    httpStatus: api?.httpStatus,
    code: api?.body.error.code,
    reason: api?.reason,
    retryable: api?.body.error.retryable,
    hasDetails: Boolean(api?.body.error.details),
  }));
}

// 2. 真实 createPdfJsAdapter() + parsePdf 遇到非 PDF / 损坏 PDF → 422 PARSE_FAILED
const realPdfAdapter = createPdfJsAdapter();
for (const c of [
  { label: 'corrupt_pdf_bytes', bytes: strToU8('%PDF-1.7\nnot-valid-xref-trailer') },
  { label: 'plain_text_as_pdf', bytes: strToU8('this is not a pdf') },
  { label: 'empty_pdf_bytes', bytes: new Uint8Array(0) },
]) {
  let caught: unknown;
  try {
    await parsePdf({ bytes: c.bytes, docId: c.label, adapter: realPdfAdapter });
  } catch (err) {
    caught = err;
  }
  const api = mapParseErrorToApi(caught);
  console.log('UNRECOVERABLE_PDF_REAL', c.label, JSON.stringify({
    threw: caught !== undefined,
    isDocParseError: caught instanceof DocParseError,
    unrecoverable: isUnrecoverableParseError(caught),
    httpStatus: api?.httpStatus,
    code: api?.body.error.code,
    reason: api?.reason,
    retryable: api?.body.error.retryable,
  }));
}

// 3. 非解析运行时异常不伪装为 415/422
for (const err of [new TypeError('internal bug'), new RangeError('out of range')]) {
  console.log('NON_PARSE_RUNTIME_ERR', err.name, JSON.stringify({
    unrecoverable: isUnrecoverableParseError(err),
    mappedToApi: mapParseErrorToApi(err),
  }));
}

// 4. 4 类可恢复 PPTX 局部异常（在带备注课件上验证不抛错且可用/不可用分类准确）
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

// 5. 可恢复 PDF 降级（混合文本页 + 扫描页 + 失败页，以及 OCR 抛错页）
const mixedAdapter: PdfAdapter = {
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
const pdfPages = await parsePdf({ bytes: new Uint8Array(), docId: 'pdf-rec-mixed', adapter: mixedAdapter });
const pdfReport = evaluatePdfDegradation(pdfPages);
console.log('RECOVERABLE_PDF_MIXED', JSON.stringify({
  status: pdfReport.status,
  hasRenderedPdf: pdfReport.hasRenderedPdf,
  canHighlightBBox: pdfReport.canHighlightBBox,
  evidenceMode: pdfReport.evidenceMode,
  allRecoverable: pdfReport.degradations.every((d) => d.recoverable === true),
  degradations: pdfReport.degradations.map((d) => ({ kind: d.kind, code: d.code, pages: d.pages })),
  pageHealth: pdfReport.pageHealth,
  userHints: pdfReport.userHints,
}));

const failingOcr: PdfOcrAdapter = {
  async recognize() {
    throw new Error('OCR worker timeout');
  },
};
const ocrFailAdapter: PdfAdapter = {
  async open() {
    return {
      pages: [{ page: 1, width: 612, height: 792 }],
      async getTextFragments() { return []; },
      async close() {},
    };
  },
};
const ocrFailPages = await parsePdf({ bytes: new Uint8Array(), docId: 'pdf-ocr-fail', adapter: ocrFailAdapter, ocr: failingOcr });
const ocrFailReport = evaluatePdfDegradation(ocrFailPages);
console.log('RECOVERABLE_PDF_OCR_FAIL', JSON.stringify({
  status: ocrFailReport.status,
  evidenceMode: ocrFailReport.evidenceMode,
  allRecoverable: ocrFailReport.degradations.every((d) => d.recoverable === true),
  p1Diag: ocrFailReport.pages[0]?.diagnostics?.map((d) => d.code),
  pageHealth: ocrFailReport.pageHealth,
  userHints: ocrFailReport.userHints,
}));
'@ | pnpm exec tsx -
```

**真实输出**

```text
UNRECOVERABLE_PPTX corrupt_zip {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX zero_bytes {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX plain_text {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_zip","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX legacy_ppt_ole2 {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"legacy_ppt","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX empty_zip {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"not_a_pptx","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX non_pptx_zip {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"not_a_pptx","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX missing_pres_rels {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"missing_relationships","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX corrupt_pres_xml {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_structure","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX corrupt_pres_rels {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_structure","retryable":false,"hasDetails":true}
UNRECOVERABLE_PPTX missing_slide_part {"threw":true,"unrecoverable":true,"httpStatus":415,"code":"UNSUPPORTED_FORMAT","reason":"corrupt_structure","retryable":false,"hasDetails":true}
Warning: Indexing all PDF objects
UNRECOVERABLE_PDF_REAL corrupt_pdf_bytes {"threw":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":422,"code":"PARSE_FAILED","reason":"invalid_pdf","retryable":false}
Warning: Indexing all PDF objects
UNRECOVERABLE_PDF_REAL plain_text_as_pdf {"threw":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":422,"code":"PARSE_FAILED","reason":"invalid_pdf","retryable":false}
UNRECOVERABLE_PDF_REAL empty_pdf_bytes {"threw":true,"isDocParseError":true,"unrecoverable":true,"httpStatus":422,"code":"PARSE_FAILED","reason":"invalid_pdf","retryable":false}
NON_PARSE_RUNTIME_ERR TypeError {"unrecoverable":false,"mappedToApi":null}
NON_PARSE_RUNTIME_ERR RangeError {"unrecoverable":false,"mappedToApi":null}
RECOVERABLE_PPTX malformed_slide1_xml {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"slide_xml_malformed"}],"partialPages":[1],"usablePartialPages":[],"unusablePartialPages":[1],"failedPages":[1],"page2Intact":true}
RECOVERABLE_PPTX corrupt_slide1_rels {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"notes_unreadable"},{"page":1,"code":"shape_unreadable"}],"partialPages":[1],"usablePartialPages":[1],"unusablePartialPages":[],"failedPages":[],"page2Intact":true}
RECOVERABLE_PPTX corrupt_notes1_xml {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"notes_unreadable"}],"partialPages":[1],"usablePartialPages":[1],"unusablePartialPages":[],"failedPages":[],"page2Intact":true}
RECOVERABLE_PPTX missing_spTree_slide1 {"threw":false,"status":"degraded","pagesReturned":2,"allRecoverable":true,"warningPages":[{"page":1,"code":"shape_unreadable"}],"partialPages":[1],"usablePartialPages":[],"unusablePartialPages":[1],"failedPages":[1],"page2Intact":true}
RECOVERABLE_PDF_MIXED {"status":"degraded","hasRenderedPdf":true,"canHighlightBBox":true,"evidenceMode":"bbox_highlight","allRecoverable":true,"degradations":[{"kind":"partial_pages","code":"partial","pages":[3]},{"kind":"ocr_degraded","code":"ocr_degraded","pages":[2,3]}],"pageHealth":{"totalVisiblePages":3,"completePages":2,"normalBlankPages":0,"partialPages":[3],"usablePartialPages":[],"unusablePartialPages":[3],"failedPages":[3],"failedCount":1,"failureRate":0.3333333333333333,"hasPartialPages":true},"userHints":["1 页解析不完整","该页无文本层，已为你定位到整页"]}
RECOVERABLE_PDF_OCR_FAIL {"status":"degraded","evidenceMode":"page_only","allRecoverable":true,"p1Diag":["ocr_degraded","render_failed"],"pageHealth":{"totalVisiblePages":1,"completePages":0,"normalBlankPages":0,"partialPages":[],"usablePartialPages":[],"unusablePartialPages":[],"failedPages":[1],"failedCount":1,"failureRate":1,"hasPartialPages":false},"userHints":["该页无文本层，已为你定位到整页"]}
```

**判定**：`PASS`（不可恢复错误与可恢复告警边界清晰，10 类 PPTX 与 3 类真实 `pdfjs` 错误均精确映射 §7.3，4 类带备注局部坏页与混合/OCR 失败 PDF 均返回可恢复诊断与页号）。

## 七、批次附加检查

> 本节归档本批（`PARSE-09` + `PARSE-11`）在共同基线（分支 `dev`，HEAD `f3fce58` + 当前工作区待提交候选变更）上执行的全量检查原文；`qa_reports/PARSE-11-round2.md` §七直接引用本节。

| 检查项 | 结果 | 证据 |
|--------|------|------|
| `pnpm verify` | **PASS** | 6 阶段全绿（`lint` / `typecheck` / `test` 合计 **572 条全过、0 失败、0 跳过** / `check:boundaries` 69 文件 0 违规 / `check:strict` / `check:strict --negative` 4 探针全命中），退出码 `0`（见下方原文） |
| `pnpm schema:check` | **PASS** | 全部 32 个 Zod Schema 与 `packages/schema/schemas/*.json` 零漂移，退出码 `0`（见下方原文） |
| `pnpm --filter @examgraph/docparse build` | **PASS** | ESM + DTS 构建成功，退出码 `0`（见下方原文） |
| 公开契约与 ADR-3 边界 | **PASS** | `packages/schema` 无改动；`apps/api/src/routes/` 无改动；`packages/docparse/src/index.ts` 仅做向后兼容的增量导出（`PptxParseError extends DocParseError` 保留 `code` 与 2 参构造）；`check:boundaries` 扫描 `schema`(13) + `engine`(14) + `docparse`(42) = 69 文件 0 处 `node:*` 违规 |
| 无密钥入库 | **PASS** | 正则扫描本批 20 个改动/新增文件，`SECRET_SCAN_HITS=0`（见下方原文） |
| 工作区只读边界 | **PASS** | 验收结束后 `.tmp/qa` 已彻底清除（`Test-Path = False`），`data/reports/parse-matrix.json` SHA256 保持 `553C4EE816BBB281310F5EF54A35E8FC6FA1ECCC43B132EFC9E9A453F47561E9` 未变，除本轮两份 round 2 报告外未改动任何仓库文件 |

### 附加检查原文记录

**1. `pnpm verify`（退出码 `0`，耗时 37 s）**

```text
$ pnpm lint && pnpm typecheck && pnpm test && pnpm check:boundaries && pnpm check:strict && pnpm check:strict --negative
$ eslint .
$ tsc --noEmit -p tsconfig.json && pnpm -r typecheck
Scope: 9 of 10 workspace projects
packages/schema typecheck$ tsc --noEmit -p tsconfig.json
packages/schema typecheck: Done
packages/db typecheck$ tsc --noEmit -p tsconfig.json
packages/engine typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck$ tsc --noEmit -p tsconfig.json
apps/web typecheck$ vue-tsc --noEmit -p tsconfig.json
packages/engine typecheck: Done
packages/media typecheck$ tsc --noEmit -p tsconfig.json
packages/docparse typecheck: Done
apps/web typecheck: Done
packages/db typecheck: Done
packages/media typecheck: Done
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
packages/schema test:  ✓ src/__tests__/negative.test.ts (39 tests) 27ms
packages/schema test:  ✓ src/__tests__/positive.test.ts (42 tests) 39ms
packages/schema test:  Test Files  2 passed (2)
packages/schema test:       Tests  81 passed (81)
packages/schema test:    Start at  21:00:28
packages/schema test:    Duration  345ms (import 66%, tests 20%, transform 11%, worker 3%)
packages/schema test: Done
apps/web test$ vitest run
packages/db test$ vitest run
packages/docparse test$ vitest run
packages/engine test$ vitest run
packages/docparse test:  RUN  v5.1.2 H:/ExamGraph/packages/docparse
packages/db test:  RUN  v5.1.2 H:/ExamGraph/packages/db
packages/engine test:  RUN  v5.1.2 H:/ExamGraph/packages/engine
apps/web test:  RUN  v5.1.2 H:/ExamGraph/apps/web
packages/engine test:  ✓ src/__tests__/mastery.test.ts (16 tests) 27ms
packages/engine test:  ✓ src/__tests__/cycle.test.ts (9 tests) 22ms
packages/engine test:  ✓ src/index.test.ts (1 test) 4ms
packages/docparse test:  ✓ src/__tests__/mismatch.test.ts (7 tests) 6ms
packages/docparse test:  ✓ src/__tests__/pdf-title-inference.test.ts (2 tests) 6ms
packages/docparse test:  ✓ src/__tests__/pdf.test.ts (11 tests) 18ms
packages/docparse test:  ✓ src/__tests__/image.test.ts (2 tests) 7ms
packages/docparse test:  ✓ src/__tests__/vlm-trigger.test.ts (8 tests) 7ms
packages/engine test:  ✓ src/__tests__/effective-graph.test.ts (23 tests) 56ms
packages/engine test:  ✓ src/__tests__/grade.test.ts (46 tests) 34ms
packages/docparse test:  ✓ src/index.test.ts (1 test) 4ms
packages/docparse test:  ✓ src/__tests__/formula-latex-render.test.ts (3 tests) 75ms
packages/docparse test:  ✓ src/testing/pptx-builder.test.ts (33 tests) 271ms
packages/docparse test:  ✓ src/__tests__/render.test.ts (16 tests) 158ms
packages/docparse test:  ✓ src/__tests__/vlm-caption.test.ts (12 tests) 55ms
packages/docparse test:  ✓ src/__tests__/pptx-normalize.test.ts (7 tests) 165ms
packages/docparse test:  ✓ src/__tests__/pptx-order.test.ts (17 tests) 207ms
packages/docparse test:  ✓ src/__tests__/pptx-formula.test.ts (16 tests) 224ms
packages/docparse test:  ✓ src/__tests__/pptx-reading-order.test.ts (13 tests) 251ms
packages/docparse test:  ✓ src/__tests__/pptx-shapes.test.ts (24 tests) 301ms
packages/db test:  ✓ src/__tests__/schema-contract.test.ts (38 tests) 14ms
packages/docparse test:  ✓ src/__tests__/degrade.test.ts (16 tests) 297ms
packages/docparse test:  ✓ src/__tests__/regression.test.ts (4 tests) 199ms
packages/engine test:  ✓ src/__tests__/greedy.test.ts (24 tests) 487ms
packages/docparse test:  Test Files  17 passed (17)
packages/docparse test:       Tests  192 passed (192)
packages/docparse test:    Start at  21:00:29
packages/docparse test:    Duration  1.08s (import 45%, tests 44%, worker 6%, transform 5%)
packages/engine test:  Test Files  6 passed (6)
packages/engine test:       Tests  119 passed (119)
packages/engine test:    Start at  21:00:29
packages/engine test:    Duration  1.08s (import 45%, tests 41%, worker 9%, transform 6%)
packages/engine test: Done
packages/docparse test: Done
packages/media test$ vitest run
packages/media test:  RUN  v5.1.2 H:/ExamGraph/packages/media
packages/media test:  ✓ src/index.test.ts (1 test) 2ms
packages/media test:  Test Files  1 passed (1)
packages/media test:       Tests  1 passed (1)
packages/media test:    Start at  21:00:30
packages/media test:    Duration  173ms (import 50%, transform 23%, worker 18%, tests 8%, environment 1%)
packages/media test: Done
apps/web test:  ✓ src/views/HomeView.test.ts (1 test) 16ms
apps/web test:  Test Files  1 passed (1)
packages/web test:       Tests  1 passed (1)
apps/web test:    Start at  21:00:29
apps/web test:    Duration  1.59s (environment 81%, import 16%, transform 1%, tests 1%)
apps/web test: Done
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: learning_events_2028_02 已挂接，从 DEFAULT 迁回 2 行
packages/db test: stdout | src/__tests__/migration.test.ts > 迁移到最终结构（集成，需 Postgres） > AC3 · 并发回填闰月时保留原事件，月界之后的行仍在 DEFAULT
packages/db test: 月份分区已就绪
packages/db test:  ✓ src/__tests__/migration.test.ts (6 tests) 1451ms
packages/db test:  Test Files  2 passed (2)
packages/db test:       Tests  44 passed (44)
packages/db test:    Start at  21:00:29
packages/db test:    Duration  2.57s (tests 52%, import 46%, worker 2%, transform 1%)
packages/db test: Done
packages/agent test$ vitest run
packages/eval test$ vitest run
packages/agent test:  RUN  v5.1.2 H:/ExamGraph/packages/agent
packages/eval test:  RUN  v5.1.2 H:/ExamGraph/packages/eval
packages/agent test:  ✓ src/index.test.ts (1 test) 2ms
packages/eval test:  ✓ src/index.test.ts (1 test) 2ms
packages/agent test:  Test Files  1 passed (1)
packages/eval test:  Test Files  1 passed (1)
packages/eval test:       Tests  1 passed (1)
packages/eval test:    Start at  21:00:32
packages/agent test:       Tests  1 passed (1)
packages/agent test:    Start at  21:00:32
packages/agent test:    Duration  184ms (import 52%, transform 22%, worker 17%, tests 8%, environment 1%)
packages/eval test:    Duration  184ms (import 49%, transform 25%, worker 17%, tests 8%, environment 1%)
packages/eval test: Done
packages/agent test: Done
apps/api test$ vitest run
apps/api test:  RUN  v5.1.2 H:/ExamGraph/apps/api
apps/api test:  ✓ src/adapters/pdfjs.test.ts (2 tests) 5ms
apps/api test:  ✓ src/workers/render-lock.test.ts (10 tests) 184ms
apps/api test:  ✓ src/db.test.ts (2 tests) 5ms
apps/api test:  ✓ src/server.test.ts (2 tests) 190ms
apps/api test:  ✓ src/adapters/pdf-title.test.ts (9 tests) 323ms
apps/api test:  ✓ src/workers/render.test.ts (17 tests) 335ms
apps/api test:  Test Files  6 passed (6)
apps/api test:       Tests  42 passed (42)
apps/api test:    Start at  21:00:32
apps/api test:    Duration  777ms (import 50%, tests 44%, transform 4%, worker 2%)
apps/api test: Done

 RUN  v5.1.2 H:/ExamGraph

 ✓ scripts/parse08-samples.test.ts (23 tests) 26ms
 ✓ scripts/check-boundaries.test.ts (11 tests) 46ms
 ✓ scripts/parse10-samples.test.ts (8 tests) 46ms
 ✓ scripts/track01-manifest.test.ts (30 tests) 490ms
 ✓ scripts/parse05-formula-recall.test.ts (1 test) 1353ms
 ✓ scripts/export-json-schema.test.ts (10 tests) 2554ms
 ✓ scripts/parse03-metrics.test.ts (1 test) 3341ms
 ✓ scripts/parse07-real-samples.test.ts (1 test) 3364ms
 ✓ scripts/parse11-matrix.test.ts (5 tests) 6640ms

 Test Files  9 passed (9)
      Tests  90 passed (90)
   Start at  21:00:34
   Duration  7.54s (tests 93%, import 6%, transform 1%)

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
.tmp/strict-UzyxFB/__strict_probe__.ts(1,23): error TS7006: Parameter 'a' implicitly has an 'any' type.
PASS  null 上取属性（strictNullChecks）（期望 TS18047，tsc 2）
.tmp/strict-UzyxFB/__strict_probe__.ts(3,10): error TS18047: 'x' is possibly 'null'.
PASS  noUncheckedIndexedAccess（数组下标可能是 undefined）（期望 TS2532，tsc 2）
.tmp/strict-UzyxFB/__strict_probe__.ts(2,10): error TS2532: Object is possibly 'undefined'.
PASS  exactOptionalPropertyTypes（可选属性不能显式传 undefined）（期望 TS2375，tsc 2）
.tmp/strict-UzyxFB/__strict_probe__.ts(5,3): error TS2375: Type '{ a: undefined; }' is not assignable to type 'Opt' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
  Types of property 'a' are incompatible.
    Type 'undefined' is not assignable to type 'number'.
EXIT_CODE=0
```

**2. `pnpm schema:check` 与 `pnpm --filter @examgraph/docparse build`（退出码 `0` / `0`）**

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
$ tsup
CLI Building entry: src/index.ts, src/testing/fixtures.ts, src/testing/pptx-builder.ts
CLI Using tsconfig: tsconfig.json
CLI tsup v9.0.0
CLI Using tsup config: H:\ExamGraph\packages\docparse\tsup.config.ts
CLI Target: node22
CLI Cleaning output folder
ESM Build start
ESM dist\testing\fixtures.js         5.77 KB
ESM dist\chunk-PROBTHYF.js           25.37 KB
ESM dist\testing\pptx-builder.js     165.00 B
ESM dist\index.js                    81.92 KB
ESM dist\chunk-PROBTHYF.js.map       50.45 KB
ESM dist\testing\fixtures.js.map     8.30 KB
ESM dist\index.js.map                217.65 KB
ESM dist\testing\pptx-builder.js.map 76.00 B
ESM ⚡️ Build success in 282ms
DTS Build start
DTS ⚡️ Build success in 1955ms
DTS dist\index.d.ts                25.57 KB
DTS dist\testing\fixtures.d.ts     1.28 KB
DTS dist\testing\pptx-builder.d.ts 3.25 KB
SCHEMA_CHECK_RC=0 DOCPARSE_BUILD_RC=0
```

**3. 密钥扫描与公开契约路径 diff**

```text
SCANNED_FILES=20
  FILE: .github/workflows/ci.yml
  FILE: data/reports/parse-matrix.json
  FILE: package.json
  FILE: packages/docparse/src/__tests__/degrade.test.ts
  FILE: packages/docparse/src/__tests__/fixtures/malformed.ts
  FILE: packages/docparse/src/__tests__/regression.test.ts
  FILE: packages/docparse/src/errors.ts
  FILE: packages/docparse/src/index.ts
  FILE: packages/docparse/src/pdf/parse.ts
  FILE: packages/docparse/src/pptx/notes.ts
  FILE: packages/docparse/src/pptx/order.ts
  FILE: packages/docparse/src/pptx/parse.ts
  FILE: packages/docparse/src/pptx/rels.ts
  FILE: packages/docparse/src/pptx/shapes.ts
  FILE: packages/docparse/src/pptx/unzip.ts
  FILE: packages/docparse/src/pptx/xml.ts
  FILE: packages/docparse/src/vlm.ts
  FILE: scripts/parse11-matrix.test.ts
  FILE: scripts/test-parsers.ts
  FILE: vitest.config.ts
SECRET_SCAN_HITS=0
```

（`git diff --name-only -- packages/schema apps/api/src/routes/` 输出为空，确认未改动任何已定 Schema 契约或 API 路由。）

## 八、规格疑问（可选）

- 疑问（非阻塞集成备忘）：在 `packages/docparse/src/errors.ts:262-265` 中，扫描 PDF 页若 OCR 适配器显式抛错（带 `ocr_degraded` + `render_failed` 且 0 块），`summarizePageHealth` 会将其计入 `failedPages` 而不计入 `completePages` 与 `partialPages`（即该场景下 `completePages + partialPages < totalVisiblePages`），这符合 §9.4「无法交付计入失败分子」口径，也不虚报 `partial`。提醒下游 `TRACK-03` / `/eval` 在接入真实生产 OCR 报表时，不要假设存在 OCR 失败页时仍恒满足 `completePages + partialPages === totalVisiblePages`。
- 建议：维持现行实现，仅在 `TRACK-03` 消费报表时按 `completePages + partialPages + ocrFailedPages === totalVisiblePages` 或直接读取 `failedPages`/`failureRate` 展示。
- 需裁决方：无须阻断裁决。

## 九、结论摘要

`PARSE-09` round 2 判 **`PASS`**（AC1 PASS、AC2 PASS、AC3 PASS，共同基线 `pnpm verify` 572 条测试与 6 阶段检查、`pnpm schema:check` 32/32、`@examgraph/docparse` 构建及密钥扫描全绿）。Round 1 的阻塞缺陷（带演讲者备注的 21 页畸形页被 `note` 块掩盖为 `failedCount=0`）及两项非阻塞观察（`parsePdf` 打开异常包装为 `invalid_pdf`、混合 PDF 扫描页提示）均已独立复验彻底闭环；与同批 `PARSE-11` 一并达到归档与提交条件。
