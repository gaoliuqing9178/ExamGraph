/** WEB-02 上传文件预检：类型与 200 MB 单文件上限（与 API-01 字节口径一致）。 */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

export type UploadFileKind = 'pptx' | 'pdf';

export type UploadFileCheck =
  | { ok: true; kind: UploadFileKind }
  | { ok: false; code: 'legacy_ppt' | 'too_large' | 'unsupported'; message: string };

export function checkUploadFile(file: { name: string; size: number }): UploadFileCheck {
  const name = file.name.trim();
  const lower = name.toLowerCase();
  if (lower.endsWith('.ppt')) {
    return {
      ok: false,
      code: 'legacy_ppt',
      message: `不支持 .ppt 旧格式（${name}），请另存为 .pptx 后再上传`,
    };
  }
  const kind: UploadFileKind | null = lower.endsWith('.pptx')
    ? 'pptx'
    : lower.endsWith('.pdf')
      ? 'pdf'
      : null;
  if (kind === null) {
    return {
      ok: false,
      code: 'unsupported',
      message: `仅支持 .pptx 或 .pdf 文件（收到「${name}」）`,
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: 'too_large',
      message: `文件「${name}」超过 200 MB 上限，请压缩或拆分后再上传`,
    };
  }
  return { ok: true, kind };
}
