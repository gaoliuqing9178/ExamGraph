import { spawnSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parsePdf } from '../packages/docparse/src/pdf/parse.js';

import { createPdfJsAdapter } from '../apps/api/src/adapters/pdfjs.js';

interface Manifest {
  samples: { slug: string; file: string; format: string; hasTextLayer: boolean }[];
  ocrDegradationSample: string;
}

function run(command: string, args: string[]) {
  return spawnSync(command, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
}

function findPoppler() {
  function probe(variant: {
    source: string;
    execute(args: string[]): ReturnType<typeof run>;
    version?(flag: string): ReturnType<typeof run>;
    pathFor(file: string): string;
  }) {
    const versionOutput: string[] = [];
    // Record the requested long flag, then try Poppler's documented short flag.
    for (const flag of ['--version', '-v']) {
      const result = variant.version?.(flag) ?? variant.execute([flag]);
      if (result.error !== undefined) return undefined;
      versionOutput.push(`$ pdftotext ${flag}`, result.stdout, result.stderr);
      if (result.status === 0 && /\bpoppler\b/i.test(`${result.stdout}\n${result.stderr}`)) {
        return { ...variant, versionOutput: versionOutput.filter(Boolean).join('\n') };
      }
    }
    return undefined;
  }

  const fromPath = probe({
    source: 'PATH',
    execute: (args) => run('pdftotext', args),
    version: (flag) => run('pdftotext', [flag]),
    pathFor: (file) => file,
  });
  if (fromPath !== undefined) return fromPath;

  if (process.platform === 'win32') {
    const listing = spawnSync('wsl.exe', ['--list', '--quiet']);
    const listingText = listing.stdout.toString('utf16le');
    const distros = listing.status === 0
      ? listingText.replace(new RegExp(String.fromCodePoint(0xfeff), 'u'), '').split(/\r?\n/).map((name) => name.trim()).filter(Boolean)
      : [];
    const wslVariants = [undefined, ...distros];
    for (const distro of wslVariants) {
      const prefix = distro === undefined ? ['--exec'] : ['--distribution', distro, '--exec'];
      const source = distro === undefined ? 'WSL default distro' : `WSL ${distro}`;
      const poppler = probe({
        source,
        execute: (args) => run('wsl.exe', [...prefix, 'pdftotext', ...args]),
        version: (flag) => {
          const result = run('wsl.exe', [...prefix, 'pdftotext', flag]);
          if (result.stdout.includes('\u0000')) {
            result.stdout = result.stdout.split('\u0000').join('');
          }
          if (result.stderr.includes('\u0000')) {
            result.stderr = result.stderr.split('\u0000').join('');
          }
          return result;
        },
        pathFor(file) {
          const result = run('wsl.exe', [...prefix, 'wslpath', '-a', '-u', file]);
          if (result.status !== 0 || result.stdout.trim() === '') {
            throw new Error(`${source} could not map ${file}: ${result.error?.message ?? result.stderr}`);
          }
          return result.stdout.trim();
        },
      });
      if (poppler !== undefined) return poppler;
    }
  }

  throw new Error('Poppler pdftotext not found in PATH or an installed WSL distribution (Xpdf is not a Poppler baseline).');
}

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputDir = resolve(root, 'data/reports/parse01');
const manifest = JSON.parse(
  await readFile(resolve(root, 'data/fixtures/pptx/manifest.json'), 'utf8'),
) as Manifest;
const pdfSamples = manifest.samples.filter((sample) => sample.format === 'pdf');
if (!pdfSamples.some(({ file }) => file === manifest.ocrDegradationSample) || !pdfSamples.some(({ hasTextLayer }) => hasTextLayer)) {
  throw new Error('Manifest must identify both native-text PDF samples and the OCR degradation PDF.');
}
const poppler = findPoppler();
console.log(`pdftotext source=${poppler.source}\n${poppler.versionOutput}`);
console.log('AC1 compares whole-document block and line totals; individual page deviations are recorded separately.');
const titleCandidates: Record<string, string> = {
  'linear-algebra/notes.pdf': '第一章：行列式',
  'jurisprudence/philosophy-of-law.pdf': 'The Project Gutenberg eBook of An Introduction to the Philosophy of Law',
  'modern-history/outline-notes.pdf': '中国近代史纲要知识点',
};
let failed = false;
const reports: {
  baselineTool: { source: string; versionOutput: string };
  titleObservation?: {
    candidateText: string;
    blockId: string | null;
    role: string | null;
    bbox: unknown;
    normalizedFontSize: number | null;
    matchesTitleRule: boolean;
  };
  file: string;
  baselineLines: number;
  parsedBlocks: number;
  deviationPercent: number | null;
  coordinateViolations: number;
  locatedTextBlocks: number;
  ocrInvocations: number;
  aggregatePass: boolean | null;
  ocrRequests: { page: number; width: number; height: number }[];
  pages: {
    page: number;
    width: number;
    height: number;
    hasTextLayer: boolean;
    diagnostics: string[];
    baselineLines: number;
    parsedBlocks: number;
    deviationPercent: number | null;
  }[];
}[] = [];

await mkdir(outputDir, { recursive: true });
for (const sample of pdfSamples) {
  const filePath = resolve(root, 'data/fixtures/pptx', sample.file);
  const baselinePath = poppler.pathFor(filePath);
  const baseline = poppler.execute(['-layout', baselinePath, '-']);
  if (baseline.error !== undefined) throw baseline.error;
  if (baseline.status !== 0) {
    throw new Error(`${poppler.source} pdftotext failed for ${sample.file}: ${baseline.stderr}`);
  }

  const baselineText = baseline.stdout;
  const baselinePages = baselineText
    .split('\f')
    .map((page) => page.split(/\r?\n/).filter((line) => line.trim() !== '').length);
  const baselineLines = baselinePages.reduce((sum, lines) => sum + lines, 0);
  const bytes = new Uint8Array(await readFile(filePath));
  const ocrRequests: { page: number; width: number; height: number }[] = [];
  const pages = await parsePdf({
    bytes,
    docId: sample.slug,
    adapter: createPdfJsAdapter(),
    ocr: {
      async recognize({ page, width, height }) {
        ocrRequests.push({ page, width, height });
        return {
          coordinateSpace: { unit: 'pt', origin: 'top-left', width, height },
          coordinatesTrusted: true,
          fragments: [],
        };
      },
    },
  });

  const blocks = pages.flatMap((page) => page.blocks.filter((block) => block.text.trim() !== ''));
  const comparablePages = pages.map((page, index) => {
    const baselineCount = baselinePages[index] ?? 0;
    const parsedCount = page.blocks.filter((block) => block.text.trim() !== '').length;
    return {
      page: page.page,
      width: page.width,
      height: page.height,
      hasTextLayer: page.hasTextLayer,
      diagnostics: page.diagnostics?.map(({ code }) => code) ?? [],
      baselineLines: baselineCount,
      parsedBlocks: parsedCount,
      deviationPercent: baselineCount === 0
        ? null
        : (Math.abs(parsedCount - baselineCount) / baselineCount) * 100,
    };
  });
  const deviationPercent = baselineLines === 0
    ? null
    : (Math.abs(blocks.length - baselineLines) / baselineLines) * 100;
  const aggregatePass = sample.hasTextLayer
    ? deviationPercent !== null && deviationPercent < 5
    : null;
  const locatedTextBlocks = blocks.filter((block) => block.bbox !== undefined).length;
  const coordinateViolations = blocks.filter((block) => {
    const bbox = block.bbox;
    return bbox !== undefined &&
      (bbox.x0 < 0 || bbox.y0 < 0 || bbox.x1 > 1 || bbox.y1 > 1 || bbox.x0 >= bbox.x1 || bbox.y0 >= bbox.y1);
  }).length;

  const candidateText = titleCandidates[sample.file];
  const firstPage = pages[0];
  const candidate = candidateText === undefined
    ? undefined
    : firstPage?.blocks.find(({ text }) => text === candidateText);
  const titleObservation = candidateText === undefined
    ? undefined
    : {
      candidateText,
      blockId: candidate?.id ?? null,
      role: candidate?.role ?? null,
      bbox: candidate?.bbox ?? null,
      normalizedFontSize: candidate?.fontSize ?? null,
      matchesTitleRule: candidate?.role === 'title',
    };

  reports.push({
    baselineTool: { source: poppler.source, versionOutput: poppler.versionOutput },
    ...(titleObservation === undefined ? {} : { titleObservation }),
    file: sample.file,
    baselineLines,
    parsedBlocks: blocks.length,
    deviationPercent,
    coordinateViolations,
    locatedTextBlocks,
    ocrInvocations: ocrRequests.length,
    ocrRequests,
    aggregatePass,
    pages: comparablePages,
  });
  console.log(`${basename(sample.file)} pages=${pages.length} pdftotextLines=${baselineLines} blocks=${blocks.length} aggregateDeviation=${deviationPercent?.toFixed(2) ?? 'n/a'}% aggregateAC1=${aggregatePass === null ? 'N/A' : aggregatePass ? 'PASS' : 'FAIL'} bboxViolations=${coordinateViolations} located=${locatedTextBlocks} OCR calls=${ocrRequests.length}`);
  if (aggregatePass === false || coordinateViolations > 0 || locatedTextBlocks !== blocks.length) {
    failed = true;
  }
  if (titleObservation !== undefined) {
    console.log(`realTitleObservation file=${sample.file} page=1 candidate=${JSON.stringify(titleObservation.candidateText)} blockId=${titleObservation.blockId ?? 'missing'} actualRole=${titleObservation.role ?? 'missing'} bbox=${JSON.stringify(titleObservation.bbox)} normalizedFontSize=${titleObservation.normalizedFontSize ?? 'missing'} titleRuleMatch=${String(titleObservation.matchesTitleRule)}`);
  }
  if (sample.file === manifest.ocrDegradationSample) {
    const scanPages = pages.filter((page) => !page.hasTextLayer);
    const actualCalls = ocrRequests.map(({ page, width, height }) => `p${page}(${width.toFixed(1)}x${height.toFixed(1)}pt)`).join(',');
    const diagnostics = scanPages.map((page) => `p${page.page}:${page.diagnostics?.map(({ code }) => code).join(',') ?? 'none'}`).join(';');
    const everyPageHasOcrDiagnostic = scanPages.every((page) => page.diagnostics?.some(({ code }) => code === 'ocr_degraded'));
    const callsMatchPages = ocrRequests.length === pages.length && ocrRequests.every(({ page }, index) => page === pages[index]?.page);
    if (scanPages.length !== pages.length || !callsMatchPages || !everyPageHasOcrDiagnostic) {
      throw new Error(`OCR invocation check failed: noText=${scanPages.length}/${pages.length}, calls=${ocrRequests.length}/${pages.length}, pageOrder=${callsMatchPages}, diagnostics=${everyPageHasOcrDiagnostic}`);
    }
    console.log(`scanVerification pagesWithoutText=${scanPages.length}/${pages.length} OCR call details=[${actualCalls}] diagnostics=[${diagnostics}]`);
  }
}

await writeFile(resolve(outputDir, 'summary.json'), `${JSON.stringify(reports, null, 2)}\n`, 'utf8');
if (failed) process.exitCode = 1;
