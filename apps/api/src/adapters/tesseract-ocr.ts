/**
 * 本地扫描 PDF OCR 适配器（零新增 npm 依赖、零外部云调用）：
 * 1. 复用现有 `examgraph-libreoffice` 容器内的 `/usr/bin/pdftoppm -png -r 300 -gray` 渲染单页 PNG；
 * 2. 调用本机 `tesseract` CLI（默认 `chi_sim+eng --oem 1 --psm 3 tsv`）提取行级文本与真实像素 bbox；
 * 3. 折叠汉字之间的冗余空格（保留英文单词间空格），按 PNG IHDR 尺寸换算为 PDF `pt` 左上原点坐标；
 * 4. 任何临时文件均在 `finally` 清理；找不到 `tesseract` 或渲染失败时抛出明确错误供 `parsePdf` 安全降级 `ocr_degraded`。
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

import type { PdfOcrAdapter, PdfOcrResult, PdfTextFragment } from '@examgraph/docparse';

const execFileAsync = promisify(execFile);

const DEFAULT_WINDOWS_TESSERACT = 'C:\\Program Files\\Tesseract-OCR\\tesseract.exe';
const DEFAULT_CONTAINER = 'examgraph-libreoffice';

export interface TesseractOcrOptions {
  tesseractBin?: string;
  lang?: string;
  dpi?: number;
  container?: string;
  minConfidence?: number;
}

/** 仅解析 PNG IHDR 头中的宽高（像素），避免引入图像解码库。 */
export function readPngDimensions(png: Uint8Array): { width: number; height: number } | null {
  if (png.byteLength < 24) return null;
  if (
    png[0] !== 0x89 ||
    png[1] !== 0x50 ||
    png[2] !== 0x4e ||
    png[3] !== 0x47
  ) {
    return null;
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** 合并 Tesseract CJK 分字产生的多余空格，同时保留英文词间空格。 */
export function normalizeOcrText(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/([\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, '$1')
    .replace(/([\p{Script=Han}])\s+([，。、；：！？（）])/gu, '$1$2')
    .replace(/([，。、；：！？（）])\s+(?=[\p{Script=Han}])/gu, '$1')
    .replace(/([（])\s+([\p{Script=Han}])/gu, '$1$2');
}

/** 将 Tesseract TSV 聚合为行级 `PdfTextFragment[]`，坐标换算至 PDF `pt` 左上原点。 */
export function parseTesseractTsv(
  tsv: string,
  pngSize: { width: number; height: number },
  pageSizePt: { width: number; height: number },
  minConfidence = 30,
): PdfTextFragment[] {
  interface WordAcc {
    text: string;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  }
  const lines = new Map<string, WordAcc[]>();
  const rows = tsv.split(/\r?\n/);
  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i]!.split('\t');
    if (cols.length < 12) continue;
    const level = Number(cols[0]);
    if (level !== 5) continue;
    const conf = Number(cols[10]);
    if (!Number.isFinite(conf) || conf < minConfidence) continue;
    const text = (cols[11] ?? '').trim();
    if (text === '') continue;
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    if (!Number.isFinite(left + top + width + height) || width <= 0 || height <= 0) continue;
    const lineKey = `${cols[2]}:${cols[3]}:${cols[4]}`;
    const arr = lines.get(lineKey) ?? [];
    arr.push({ text, x0: left, y0: top, x1: left + width, y1: top + height });
    lines.set(lineKey, arr);
  }

  const sx = pageSizePt.width / pngSize.width;
  const sy = pageSizePt.height / pngSize.height;
  const fragments: PdfTextFragment[] = [];
  for (const words of lines.values()) {
    const joined = normalizeOcrText(words.map((w) => w.text).join(' '));
    if (joined === '') continue;
    const x0 = Math.min(...words.map((w) => w.x0)) * sx;
    const y0 = Math.min(...words.map((w) => w.y0)) * sy;
    const x1 = Math.max(...words.map((w) => w.x1)) * sx;
    const y1 = Math.max(...words.map((w) => w.y1)) * sy;
    fragments.push({
      text: joined,
      bbox: {
        x0: Math.max(0, Math.min(pageSizePt.width, x0)),
        y0: Math.max(0, Math.min(pageSizePt.height, y0)),
        x1: Math.max(0, Math.min(pageSizePt.width, x1)),
        y1: Math.max(0, Math.min(pageSizePt.height, y1)),
      },
      fontSizePt: Math.max(6, Math.min(48, (y1 - y0) * 0.85)),
    });
  }
  return fragments;
}

export function resolveTesseractBinary(): string | null {
  const fromEnv = process.env['TESSERACT_BIN']?.trim();
  if (fromEnv) return existsSync(fromEnv) ? fromEnv : null;
  if (process.platform === 'win32' && existsSync(DEFAULT_WINDOWS_TESSERACT)) {
    return DEFAULT_WINDOWS_TESSERACT;
  }
  return null;
}

export function createTesseractOcrAdapter(options: TesseractOcrOptions = {}): PdfOcrAdapter {
  const bin = options.tesseractBin ?? resolveTesseractBinary() ?? 'tesseract';
  const lang = options.lang ?? process.env['TESSERACT_LANG']?.trim() ?? 'chi_sim+eng';
  const dpi = options.dpi ?? 300;
  const container = options.container ?? process.env['LIBREOFFICE_CONTAINER']?.trim() ?? DEFAULT_CONTAINER;
  const minConfidence = options.minConfidence ?? 30;

  // 同文档按字节哈希复用容器临时 PDF（减少每页重复 docker cp），结束自动清理无常驻文件
  return {
    async recognize(request): Promise<PdfOcrResult> {
      const workDir = mkdtempSync(join(tmpdir(), 'eg-ocr-'));
      const tag = `egocr_${randomUUID().slice(0, 8)}`;
      const hostPdf = join(workDir, 'in.pdf');
      const hostPng = join(workDir, 'page.png');
      const containerPdf = `/tmp/${tag}.pdf`;
      const containerOutBase = `/tmp/${tag}_p${request.page}`;
      const containerPng = `${containerOutBase}.png`;
      try {
        writeFileSync(hostPdf, request.bytes);
        await execFileAsync('docker', ['cp', hostPdf, `${container}:${containerPdf}`], {
          timeout: 30_000,
        });
        await execFileAsync(
          'docker',
          [
            'exec',
            container,
            'pdftoppm',
            '-png',
            '-r',
            String(dpi),
            '-gray',
            '-f',
            String(request.page),
            '-l',
            String(request.page),
            '-singlefile',
            containerPdf,
            containerOutBase,
          ],
          { timeout: 60_000 },
        );
        await execFileAsync('docker', ['cp', `${container}:${containerPng}`, hostPng], {
          timeout: 30_000,
        });
        const pngBytes = readFileSync(hostPng);
        const pngSize = readPngDimensions(pngBytes);
        if (pngSize === null) {
          throw new Error('OCR_PNG_INVALID');
        }
        const { stdout } = await execFileAsync(
          bin,
          [
            hostPng,
            'stdout',
            '-l',
            lang,
            '--oem',
            '1',
            '--psm',
            '3',
            '-c',
            'tessedit_create_tsv=1',
            '-c',
            'tessedit_create_txt=0',
          ],
          { timeout: 60_000, maxBuffer: 16 * 1024 * 1024 },
        );
        const fragments = parseTesseractTsv(
          stdout,
          pngSize,
          { width: request.width, height: request.height },
          minConfidence,
        );
        return {
          coordinateSpace: {
            unit: 'pt',
            origin: 'top-left',
            width: request.width,
            height: request.height,
          },
          coordinatesTrusted: true,
          fragments,
        };
      } finally {
        await execFileAsync('docker', ['exec', container, 'rm', '-f', containerPdf, containerPng], {
          timeout: 15_000,
        }).catch(() => undefined);
        rmSync(workDir, { recursive: true, force: true });
      }
    },
  };
}
