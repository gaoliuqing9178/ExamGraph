import { describe, expect, it } from 'vitest';

import { MAX_UPLOAD_BYTES, checkUploadFile } from './uploads.js';

describe('上传文件预检（WEB-02 AC3/AC4）', () => {
  it('识别 PPTX 与 PDF 并允许混合', () => {
    expect(checkUploadFile({ name: 'a.pptx', size: 1024 })).toEqual({ ok: true, kind: 'pptx' });
    expect(checkUploadFile({ name: 'b.PDF', size: 1024 })).toEqual({ ok: true, kind: 'pdf' });
  });

  it('.ppt 旧格式返回含「请另存为 .pptx」的可读错误', () => {
    const result = checkUploadFile({ name: 'old.ppt', size: 1024 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('legacy_ppt');
      expect(result.message).toContain('请另存为 .pptx');
    }
    const upper = checkUploadFile({ name: 'OLD.PPT', size: 1024 });
    expect(upper.ok).toBe(false);
    if (!upper.ok) expect(upper.message).toContain('请另存为 .pptx');
  });

  it('恰好 200 MB 受理，多一字节拒绝', () => {
    expect(checkUploadFile({ name: 'max.pptx', size: MAX_UPLOAD_BYTES })).toEqual({
      ok: true,
      kind: 'pptx',
    });
    const over = checkUploadFile({ name: 'over.pdf', size: MAX_UPLOAD_BYTES + 1 });
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.code).toBe('too_large');
      expect(over.message).toContain('200 MB');
    }
  });

  it('不支持的文件类型给出明确提示', () => {
    const result = checkUploadFile({ name: 'notes.txt', size: 10 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('unsupported');
  });
});
