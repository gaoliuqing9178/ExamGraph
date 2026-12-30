/**
 * 本地 Tesseract OCR 适配器单测与实样本第 1 页集成验证（1.A，零外部云 Token）：
 * - 单测：`readPngDimensions` PNG IHDR 解析、`normalizeOcrText` CJK 空格折叠与英文保留、
 *   `parseTesseractTsv` 置信度过滤与 PDF `pt` 坐标边界钳制；
 * - 实样本集成（仅本机已装 Tesseract 时执行，缺容器则报真实失败不伪造通过）：
 *   `data-structures/exam-papers-p1-6.pdf` 第 1 页经 `createTesseractOcrAdapter()` 返回真实中文文本与合法坐标。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parsePdf } from '@examgraph/docparse';
import { describe, expect, it } from 'vitest';

import { createPdfJsAdapter } from './pdfjs.js';
import {
  createTesseractOcrAdapter,
  normalizeOcrText,
  parseTesseractTsv,
  readPngDimensions,
  resolveTesseractBinary,
} from './tesseract-ocr.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)));

function makePngHeader(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

describe('tesseract-ocr helpers', () => {
  it('解析 PNG IHDR 宽高，拒绝非 PNG 或截断字节', () => {
    expect(readPngDimensions(makePngHeader(2480, 3508))).toEqual({ width: 2480, height: 3508 });
    expect(readPngDimensions(makePngHeader(0, 100))).toBeNull();
    expect(readPngDimensions(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    const badMagic = makePngHeader(100, 100);
    badMagic[0] = 0x00;
    expect(readPngDimensions(badMagic)).toBeNull();
  });

  it('折叠汉字冗余空格与全角标点空隙，保留英文词间空格', () => {
    expect(normalizeOcrText('数 据 结 构 考 试 试 卷')).toBe('数据结构考试试卷');
    expect(normalizeOcrText('一 、 填 空 题 （ 每 空 2 分 ）')).toBe('一、填空题（每空 2 分）');
    expect(normalizeOcrText('Binary Search Tree 时间 复杂度 O(log n)')).toBe(
      'Binary Search Tree 时间复杂度 O(log n)',
    );
  });

  it('TSV 行聚合过滤低置信度词并将 bbox 换算钳制到 PDF pt 范围', () => {
    const tsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '4\t1\t1\t1\t1\t0\t0\t0\t500\t50\t-1\t',
      '5\t1\t1\t1\t1\t1\t100\t200\t80\t40\t92\t数',
      '5\t1\t1\t1\t1\t2\t190\t200\t80\t40\t88\t据',
      '5\t1\t1\t1\t1\t3\t280\t200\t60\t40\t12\t噪', // < minConfidence=30 应过滤
      '5\t1\t1\t1\t2\t1\t950\t980\t120\t60\t85\tStack', // 右下越界应钳制至 pageSizePt
    ].join('\n');

    const fragments = parseTesseractTsv(tsv, { width: 1000, height: 1000 }, { width: 600, height: 800 }, 30);
    expect(fragments).toHaveLength(2);
    expect(fragments[0]?.text).toBe('数据');
    expect(fragments[0]?.bbox).toEqual({ x0: 60, y0: 160, x1: 162, y1: 192 });
    expect(fragments[1]?.text).toBe('Stack');
    expect(fragments[1]?.bbox).toEqual({ x0: 570, y0: 784, x1: 600, y1: 800 });
  });
});

describe.skipIf(resolveTesseractBinary() === null || process.env['OCR_DISABLE'] === '1')(
  'tesseract-ocr real scanned PDF integration',
  () => {
    it('识别 data-structures/exam-papers-p1-6.pdf 第 1 页中文内容且无越界坐标', async () => {
      const fullBytes = readFileSync(
        resolve(REPO_ROOT, 'data/fixtures/pptx/data-structures/exam-papers-p1-6.pdf'),
      );
      const plainBytes = new Uint8Array(fullBytes.byteLength);
      plainBytes.set(fullBytes);
      const adapter = createTesseractOcrAdapter({ dpi: 300 });
      const pages = await parsePdf({
        bytes: plainBytes,
        docId: 'ds-ocr-test',
        adapter: createPdfJsAdapter(),
        ocr: {
          async recognize(req) {
            if (req.page !== 1) {
              return {
                coordinateSpace: { unit: 'pt', origin: 'top-left', width: req.width, height: req.height },
                coordinatesTrusted: true,
                fragments: [],
              };
            }
            return adapter.recognize(req);
          },
        },
      });
      expect(pages).toHaveLength(6);
      const p1 = pages[0]!;
      const text = p1.blocks.map((b) => b.text).join('\n');
      expect(text).toContain('数据结构');
      expect(text).toContain('考试');
      expect(text).toContain('填空');
      expect(p1.hasTextLayer).toBe(false);
      // parsePdf 对无原生文本层页仍保留 ocr_degraded 溯源诊断，但不应出现 render_failed
      expect((p1.diagnostics ?? []).some((d) => d.code === 'ocr_degraded')).toBe(true);
      expect((p1.diagnostics ?? []).some((d) => d.code === 'render_failed')).toBe(false);
      for (const b of p1.blocks) {
        expect(b.bbox).toBeDefined();
        if (b.bbox === undefined) continue;
        expect(b.bbox.x0).toBeGreaterThanOrEqual(0);
        expect(b.bbox.y0).toBeGreaterThanOrEqual(0);
        expect(b.bbox.x1).toBeLessThanOrEqual(1);
        expect(b.bbox.y1).toBeLessThanOrEqual(1);
      }
    }, 90_000);
  },
);
