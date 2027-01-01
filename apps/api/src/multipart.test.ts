import { describe, expect, it } from 'vitest';

import { ApiError } from './errors.js';
import { boundaryFromContentType, parseMultipartBody } from './multipart.js';

function makeBody(
  boundary: string,
  parts: readonly { name: string; filename?: string; contentType?: string; data: string | Buffer }[],
): Buffer {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename !== undefined) head += `; filename="${part.filename}"`;
    head += '\r\n';
    if (part.contentType !== undefined) head += `Content-Type: ${part.contentType}\r\n`;
    head += '\r\n';
    chunks.push(
      Buffer.from(head, 'utf8'),
      typeof part.data === 'string' ? Buffer.from(part.data, 'utf8') : part.data,
      Buffer.from('\r\n', 'utf8'),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return Buffer.concat(chunks);
}

describe('multipart 解析', () => {
  it('提取字段与二进制文件，保持原始字节', () => {
    const boundary = 'XBOUND123';
    const binary = Buffer.from([0x00, 0xff, 0x10, 0x0d, 0x0a, 0x41]);
    const body = makeBody(boundary, [
      { name: 'kind', data: 'pptx' },
      { name: 'scanned', data: 'true' },
      {
        name: 'file',
        filename: '课件 a.pptx',
        contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        data: binary,
      },
    ]);

    const parts = parseMultipartBody(body, boundary);
    expect(parts).toHaveLength(3);
    expect(parts[0]).toMatchObject({ name: 'kind', data: Buffer.from('pptx') });
    expect(parts[1]).toMatchObject({ name: 'scanned', data: Buffer.from('true') });
    expect(parts[2]?.name).toBe('file');
    expect(parts[2]?.filename).toBe('课件 a.pptx');
    expect(parts[2]?.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    );
    expect(parts[2]?.data.equals(binary)).toBe(true);
  });

  it('从 Content-Type 读取带引号与不带引号的 boundary', () => {
    expect(boundaryFromContentType('multipart/form-data; boundary="abc-123"')).toBe('abc-123');
    expect(boundaryFromContentType('multipart/form-data; charset=utf-8; boundary=xyz')).toBe('xyz');
  });

  it('缺少或非法 boundary 抛 400 INVALID_PAYLOAD', () => {
    for (const value of [undefined, '', 'application/json', 'multipart/form-data', 'multipart/form-data; boundary=']) {
      expect(() => boundaryFromContentType(value)).toThrowError(ApiError);
      try {
        boundaryFromContentType(value);
      } catch (error) {
        expect(error).toMatchObject({ statusCode: 400, code: 'INVALID_PAYLOAD', retryable: false });
      }
    }
  });

  it('畸形请求体抛 400 INVALID_PAYLOAD', () => {
    const cases = [
      Buffer.from('no boundary here'),
      Buffer.from('--XB\r\nContent-Disposition: form-data; name="kind"\r\n\r\npdf'),
      Buffer.from('--XB\r\nContent-Disposition: form-data; name="kind"\r\n\r\npdf\r\n--XB--\r\nEXTRA'),
      Buffer.from('--XB--\r\n'),
    ];
    for (const body of cases) {
      expect(() => parseMultipartBody(body, 'XB')).toThrowError(ApiError);
    }
    expect(() =>
      parseMultipartBody(
        Buffer.from('--XB\r\nContent-Type: text/plain\r\n\r\nhello\r\n--XB--\r\n'),
        'XB',
      ),
    ).toThrowError(/Content-Disposition/);
  });

  it('拒绝缺少字段名的分段与超过分段上限的请求体', () => {
    const noName = Buffer.from('--XB\r\nContent-Disposition: form-data\r\n\r\na\r\n--XB--\r\n');
    expect(() => parseMultipartBody(noName, 'XB')).toThrowError(ApiError);

    const many: Buffer[] = [];
    for (let i = 0; i < 65; i += 1) {
      many.push(Buffer.from(`--XB\r\nContent-Disposition: form-data; name="f${i}"\r\n\r\nx\r\n`));
    }
    many.push(Buffer.from('--XB--\r\n'));
    expect(() => parseMultipartBody(Buffer.concat(many), 'XB')).toThrowError(/分段数量过多/);
  });
});
