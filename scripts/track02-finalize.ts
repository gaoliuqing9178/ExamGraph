/**
 * TRACK-02 主金标收口：加入 PDF 文档元数据、检查双格式同页文本等价性，
 * 然后把 graph.json / quiz.json 写入预设目录并通过 eval validatePreset。
 *
 * 用法：先把 PDF 放到预设 source/ 下，再运行 `pnpm exec tsx scripts/track02-finalize.ts`。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { createPdfJsAdapter } from '../apps/api/src/adapters/pdfjs.js';
import { parsePdf, parsePptx } from '../packages/docparse/dist/index.js';
import { CourseGraphSchema, QuizItemValidatedSchema } from '../packages/schema/dist/index.js';
import { validatePreset } from '../packages/eval/src/preset.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const PRESET = path.join(ROOT, 'data/presets/tcpip-routing-2026');
const DRAFT_GRAPH = path.join(ROOT, '.tmp/track02/draft/graph.json');
const DRAFT_QUIZ = path.join(ROOT, '.tmp/track02/draft/quiz.json');
const PPTX = path.join(PRESET, 'source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx');
const PDF = path.join(PRESET, 'source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf');
const DOC_PPTX = 'tcpip-2026-pptx';
const DOC_PDF = 'tcpip-2026-pdf';

function sha256(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function tokens(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

if (!fs.existsSync(PDF)) {
  console.error(`缺少 PDF：${PDF}`);
  process.exit(1);
}

const graph = JSON.parse(fs.readFileSync(DRAFT_GRAPH, 'utf8')) as {
  docs: Array<Record<string, unknown>>;
  nodes: Array<{ id: string; evidence: Array<{ docId: string; page: number }> }>;
  [key: string]: unknown;
};
const quiz = JSON.parse(fs.readFileSync(DRAFT_QUIZ, 'utf8')) as unknown[];

const pptxBytes = fs.readFileSync(PPTX);
const pdfBytes = fs.readFileSync(PDF);
const pdfHash = sha256(pdfBytes);

const pdfPages = await parsePdf({
  bytes: new Uint8Array(pdfBytes),
  docId: DOC_PDF,
  adapter: createPdfJsAdapter(),
});

// 用 PPTX 首页比例与 PDF 首页比例判断 layoutMismatch
const pptxDoc = graph.docs.find((doc) => doc.docId === DOC_PPTX);
if (pptxDoc === undefined) throw new Error('draft graph missing pptx doc');
const pptxPages = Number(pptxDoc.pages);
if (pdfPages.length !== pptxPages) {
  throw new Error(`PDF 页数 ${pdfPages.length} 与 PPTX 页数 ${pptxPages} 不一致`);
}

const pptxAspect = 16 / 9;
const pdfFirst = pdfPages[0]!;
const pdfAspect = pdfFirst.width / pdfFirst.height;
const layoutMismatch = Math.abs(pptxAspect - pdfAspect) / pptxAspect > 0.01;

graph.docs = [
  {
    docId: DOC_PPTX,
    name: 'TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx',
    kind: 'pptx',
    pages: pptxPages,
    sha256: sha256(pptxBytes),
    layoutMismatch: false,
  },
  {
    docId: DOC_PDF,
    name: 'TCPIP_Concepts_and_IP_Routing_2026_enUS.pdf',
    kind: 'pdf',
    pages: pdfPages.length,
    sha256: pdfHash,
    layoutMismatch,
  },
];

// 双格式同页文本等价性：以 PPTX 页面文本与 PDF 文本层的 Jaccard 相似度衡量
const pptxParsed = parsePptx(new Uint8Array(pptxBytes), { docId: DOC_PPTX });
const pdfByPage = new Map(pdfPages.map((page) => [page.page, page]));
const overlaps: number[] = [];
for (const page of pptxParsed.pages) {
  const pdfPage = pdfByPage.get(page.page);
  if (pdfPage === undefined) {
    overlaps.push(0);
    continue;
  }
  const pptxTokens = tokens(
    page.blocks
      .filter((block) => block.kind !== 'note')
      .map((block) => block.text)
      .join(' '),
  );
  const pdfTokens = tokens(pdfPage.blocks.map((block) => block.text).join(' '));
  overlaps.push(jaccard(pptxTokens, pdfTokens));
}
const meanOverlap = overlaps.reduce((sum, value) => sum + value, 0) / overlaps.length;
const minOverlap = Math.min(...overlaps);
const pagesBelowHalf = overlaps.filter((value) => value < 0.5).length;

CourseGraphSchema.parse(graph);
for (const item of quiz) QuizItemValidatedSchema.parse(item);

fs.writeFileSync(path.join(PRESET, 'graph.json'), `${JSON.stringify(graph, null, 2)}\n`);
fs.writeFileSync(path.join(PRESET, 'quiz.json'), `${JSON.stringify(quiz, null, 2)}\n`);

const result = validatePreset({ graph, quiz });
if (meanOverlap < 0.6 || pagesBelowHalf > Math.ceil(pptxPages * 0.1)) {
  result.ok = false;
  result.errors.push(
    `双格式同页文本重叠不足：mean=${meanOverlap.toFixed(3)}, min=${minOverlap.toFixed(3)}, below0.5=${pagesBelowHalf}`,
  );
}
console.log(
  JSON.stringify(
    {
      pdfPages: pdfPages.length,
      pdfSha256: pdfHash,
      layoutMismatch,
      pdfAspect: Number(pdfAspect.toFixed(4)),
      textOverlap: {
        mean: Number(meanOverlap.toFixed(3)),
        min: Number(minOverlap.toFixed(3)),
        pagesBelowHalf,
      },
      validation: { ok: result.ok, errors: result.errors, warnings: result.warnings },
    },
    null,
    2,
  ),
);
if (!result.ok) process.exit(1);
