/**
 * API-01 multipart/form-data 解析（单文件 + 少量文本字段，不引入额外依赖）。
 * 输出原始 Buffer 视图（不复制大文件）；单文件上限由上传路由按字节数校验。
 */
import { ApiError } from './errors.js';

export interface MultipartPart {
  name: string;
  filename?: string;
  contentType?: string;
  data: Buffer;
}

const MAX_PARTS = 64;
const MAX_HEADER_BYTES = 16 * 1024;

export function boundaryFromContentType(header: string | undefined): string {
  if (header === undefined || header.trim() === '') {
    throw new ApiError(400, 'INVALID_PAYLOAD', '缺少 multipart 请求 Content-Type', false);
  }
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(header);
  const boundary = (match?.[1] ?? match?.[2] ?? '').trim();
  if (boundary === '' || boundary.length > 200) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart boundary 缺失或无效', false);
  }
  return boundary;
}

function parseDisposition(disposition: string): { name: string | null; filename?: string } {
  const nameMatch = /(?:^|;)\s*name=(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition);
  const rawName = nameMatch?.[1] ?? nameMatch?.[2] ?? '';
  const name = rawName.trim();
  if (name === '') return { name: null };
  const filenameMatch = /(?:^|;)\s*filename=(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition);
  if (filenameMatch === null) return { name };
  const rawFilename = (filenameMatch[1] ?? filenameMatch[2] ?? '').trim();
  if (rawFilename === '') return { name, filename: '' };
  return { name, filename: rawFilename.replace(/\\"/g, '"') };
}

export function parseMultipartBody(body: Buffer, boundary: string): MultipartPart[] {
  const delimiter = Buffer.from(`--${boundary}`, 'latin1');
  let cursor = body.indexOf(delimiter);
  if (cursor < 0) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 请求体缺少起始边界', false);
  }
  cursor += delimiter.length;
  const parts: MultipartPart[] = [];
  let finished = false;
  while (cursor <= body.length) {
    if (body[cursor] === 0x2d && body[cursor + 1] === 0x2d) {
      finished = true;
      break;
    }
    if (body[cursor] === 0x0d && body[cursor + 1] === 0x0a) cursor += 2;
    else if (body[cursor] === 0x0a) cursor += 1;
    else {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 边界后缺少换行', false);
    }
    const next = body.indexOf(delimiter, cursor);
    if (next < 0) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 请求体缺少结束边界', false);
    }
    let partEnd = next;
    if (partEnd >= 2 && body[partEnd - 2] === 0x0d && body[partEnd - 1] === 0x0a) partEnd -= 2;
    else if (partEnd >= 1 && body[partEnd - 1] === 0x0a) partEnd -= 1;
    const part = body.subarray(cursor, partEnd);
    let headerEnd = part.indexOf('\r\n\r\n');
    let separatorLength = 4;
    if (headerEnd < 0) {
      headerEnd = part.indexOf('\n\n');
      separatorLength = 2;
    }
    if (headerEnd < 0) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 分段缺少头部结束符', false);
    }
    if (headerEnd > MAX_HEADER_BYTES) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 分段头部过大', false);
    }
    const headerText = part.subarray(0, headerEnd).toString('utf8');
    const data = part.subarray(headerEnd + separatorLength);
    let disposition = '';
    let contentType: string | undefined;
    for (const line of headerText.split(/\r?\n/)) {
      const colon = line.indexOf(':');
      if (colon <= 0) continue;
      const key = line.slice(0, colon).trim().toLowerCase();
      const value = line.slice(colon + 1).trim();
      if (key === 'content-disposition') disposition = value;
      else if (key === 'content-type') contentType = value;
    }
    if (disposition === '') {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 分段缺少 Content-Disposition', false);
    }
    const { name, filename } = parseDisposition(disposition);
    if (name === null) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 分段缺少字段名', false);
    }
    parts.push({
      name,
      ...(filename === undefined ? {} : { filename }),
      ...(contentType === undefined ? {} : { contentType }),
      data,
    });
    if (parts.length > MAX_PARTS) {
      throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 分段数量过多', false);
    }
    cursor = next + delimiter.length;
  }
  if (!finished) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 请求体未完整结束', false);
  }
  const trailing = body.subarray(cursor + 2).toString('latin1');
  if (trailing !== '' && trailing !== '\r\n' && trailing !== '\n') {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 结束边界后存在多余数据', false);
  }
  if (parts.length === 0) {
    throw new ApiError(400, 'INVALID_PAYLOAD', 'multipart 请求体为空', false);
  }
  return parts;
}
