/**
 * PARSE-02 —— PPTX 解包（fflate）。
 *
 * 只做「字节 → 部件表」，不做任何 OOXML 语义解析。
 * IO 全部在内存里完成，调用方自己决定字节从哪来（上传流 / Storage 接口）。
 */
import { strFromU8, unzipSync } from 'fflate';

/** §5.3「失败与降级」：ZIP 损坏 / 非 pptx 一律拒绝上传 */
export type PptxErrorCode = 'not_a_zip' | 'not_a_pptx';

export class PptxParseError extends Error {
  readonly code: PptxErrorCode;

  constructor(code: PptxErrorCode, message: string) {
    super(message);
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
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes);
  } catch (err) {
    throw new PptxParseError(
      'not_a_zip',
      `文件不是合法 ZIP（可能已损坏，或为 .ppt 旧格式）：${(err as Error).message}`,
    );
  }

  const files = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(raw)) {
    // ZIP 里的目录条目（以 / 结尾）不是部件
    if (path.endsWith('/')) continue;
    files.set(path, data);
  }

  if (!files.has(PRESENTATION_PART)) {
    throw new PptxParseError('not_a_pptx', `ZIP 内缺少 ${PRESENTATION_PART}，不是 PPTX 文件`);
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
