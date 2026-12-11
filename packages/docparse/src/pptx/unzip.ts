/**
 * PARSE-02 —— PPTX 解包（fflate）。
 *
 * 只做「字节 → 部件表」，不做任何 OOXML 语义解析。
 * IO 全部在内存里完成，调用方自己决定字节从哪来（上传流 / Storage 接口）。
 */
import { strFromU8, unzipSync } from 'fflate';

import { DocParseError, PARSE_USER_HINTS, isOle2Header } from '../errors.js';
import type { UnrecoverableParseReason } from '../errors.js';

/** §5.3「失败与降级」：ZIP 损坏 / 非 pptx 一律拒绝上传 */
export type PptxErrorCode = 'not_a_zip' | 'not_a_pptx';

export class PptxParseError extends DocParseError {
  readonly code: PptxErrorCode;

  constructor(code: PptxErrorCode, message: string, reason?: UnrecoverableParseReason) {
    const resolvedReason: UnrecoverableParseReason =
      reason ?? (code === 'not_a_zip' ? 'corrupt_zip' : 'not_a_pptx');
    super(resolvedReason, message);
    this.name = 'PptxParseError';
    this.code = code;
  }
}

export interface PptxPackage {
  /** 包内所有部件路径（POSIX 分隔符，升序） */
  readonly paths: readonly string[];
  has(path: string): boolean;
  bytes(path: string): Uint8Array | undefined;
  /** 按 UTF-8 解码；部件不存在时返回 undefined */
  text(path: string): string | undefined;
}

const PRESENTATION_PART = 'ppt/presentation.xml';

export function unzipPptx(bytes: Uint8Array): PptxPackage {
  if (isOle2Header(bytes)) {
    throw new PptxParseError(
      'not_a_zip',
      `${PARSE_USER_HINTS.unsupportedFormat}（检测到 OLE2 复合文档头）`,
      'legacy_ppt',
    );
  }

  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes);
  } catch (err) {
    throw new PptxParseError(
      'not_a_zip',
      `${PARSE_USER_HINTS.unsupportedFormat}（ZIP 解包失败：${(err as Error).message}）`,
      'corrupt_zip',
    );
  }

  const files = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(raw)) {
    // ZIP 里的目录条目（以 / 结尾）不是部件
    if (path.endsWith('/')) continue;
    files.set(path, data);
  }

  if (!files.has(PRESENTATION_PART)) {
    throw new PptxParseError(
      'not_a_pptx',
      `ZIP 内缺少 ${PRESENTATION_PART}，不是 PPTX 文件`,
      'not_a_pptx',
    );
  }

  return {
    paths: [...files.keys()].sort(),
    has: (path) => files.has(path),
    bytes: (path) => files.get(path),
    text: (path) => {
      const data = files.get(path);
      return data === undefined ? undefined : strFromU8(data);
    },
  };
}
