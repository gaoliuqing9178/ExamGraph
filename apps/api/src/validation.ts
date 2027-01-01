/**
 * API-01 上传入口的同步格式校验（≤ 8 MB 时执行；更大文件延迟到解析阶段）。
 *
 * 不可恢复输入（.ppt 旧格式、损坏包、非法 PDF）抛出 docparse 的 DocParseError，
 * 由统一错误层映射为 415 UNSUPPORTED_FORMAT / 422 PARSE_FAILED；
 * 可恢复降级（局部坏页、纯图片课件、扫描页）不抛错，仍返回 202。
 */
import {
  DocParseError,
  PARSE_USER_HINTS,
  isOle2Header,
  parsePdf,
  parsePptxWithDegradation,
} from '@examgraph/docparse';
import type { DocKind, DocPage } from '@examgraph/schema';

import { createPdfJsAdapter } from './adapters/pdfjs.js';
import { SYNC_VALIDATE_MAX_BYTES } from './config.js';
import { ApiError } from './errors.js';

export interface UploadValidationResult {
  pages: number;
  parseStatus: 'uploaded' | 'degraded' | 'pending';
  diagnostics: { code: string; message?: string }[];
}

export function sniffImageKind(bytes: Uint8Array): 'png' | 'jpeg' | 'gif' | 'webp' | null {
  if (bytes.length >= 8) {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (png.every((value, index) => bytes[index] === value)) return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (bytes.length >= 6) {
    const head = Buffer.from(bytes.subarray(0, 6)).toString('latin1');
    if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
  }
  if (bytes.length >= 12) {
    const riff = Buffer.from(bytes.subarray(0, 4)).toString('latin1');
    const webp = Buffer.from(bytes.subarray(8, 12)).toString('latin1');
    if (riff === 'RIFF' && webp === 'WEBP') return 'webp';
  }
  return null;
}

export async function validateUploadedDocument(
  kind: DocKind,
  filename: string,
  bytes: Buffer,
  docId: string,
): Promise<UploadValidationResult> {
  if (isOle2Header(bytes) || /\.ppt$/i.test(filename)) {
    throw new DocParseError('legacy_ppt', PARSE_USER_HINTS.unsupportedFormat);
  }
  if (bytes.byteLength > SYNC_VALIDATE_MAX_BYTES) {
    return { pages: 0, parseStatus: 'pending', diagnostics: [] };
  }
  if (kind === 'image') {
    if (sniffImageKind(bytes) === null) {
      throw new ApiError(415, 'UNSUPPORTED_FORMAT', '不支持的图片格式（支持 PNG/JPEG/WebP/GIF）', false);
    }
    return { pages: 1, parseStatus: 'uploaded', diagnostics: [] };
  }
  if (kind === 'pptx') {
    const result = await parsePptxWithDegradation({ bytes, docId });
    const report = result.report;
    const diagnostics = report.degradations.map((item) => ({
      code: item.code,
      message: item.message,
    }));
    return {
      pages: report.pages.length,
      parseStatus: report.status === 'degraded' ? 'degraded' : 'uploaded',
      diagnostics,
    };
  }
  // pdf
  const magic = Buffer.from(bytes.subarray(0, 5)).toString('latin1');
  if (magic !== '%PDF-') {
    throw new DocParseError('invalid_pdf', 'PDF 文件头缺失或已损坏');
  }
  let pages: DocPage[];
  try {
    // pdf.js 明确拒绝 Node Buffer（要求纯 Uint8Array），这里复制为 Uint8Array 再解析
    const pdfBytes = new Uint8Array(bytes.byteLength);
    pdfBytes.set(bytes);
    pages = await parsePdf({ bytes: pdfBytes, docId, adapter: createPdfJsAdapter() });
  } catch (error) {
    if (error instanceof DocParseError) throw error;
    throw new DocParseError(
      'invalid_pdf',
      `PDF 解析失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (pages.length === 0) {
    throw new DocParseError('invalid_pdf', 'PDF 没有任何页面');
  }
  const diagnostics = pages.flatMap((page) => page.diagnostics ?? []).map((item) => ({
    code: item.code,
    ...(item.message === undefined ? {} : { message: item.message }),
  }));
  return {
    pages: pages.length,
    parseStatus: diagnostics.length > 0 ? 'degraded' : 'uploaded',
    diagnostics,
  };
}
