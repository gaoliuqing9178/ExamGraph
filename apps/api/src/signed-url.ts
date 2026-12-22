/** D2-4 私有 PDF 5 分钟签名 URL：HMAC-SHA256，凭据只留服务端。 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export type SignedFileVariant = 'source' | 'render';

export interface SignedFilePayload {
  courseId: string;
  docId: string;
  /** Unix 秒 */
  exp: number;
  /** 缺省或 source 读取原文件；render 读取 PARSE-08 渲染 PDF */
  variant?: SignedFileVariant;
}

function encodePayload(payload: SignedFilePayload): string {
  const body: Record<string, string | number> = {
    courseId: payload.courseId,
    docId: payload.docId,
    exp: payload.exp,
  };
  if (payload.variant === 'render') body['variant'] = 'render';
  return Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
}

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

export function signFileToken(payload: SignedFilePayload, secret: string): string {
  const body = encodePayload(payload);
  return `${body}.${sign(body, secret)}`;
}

export function verifyFileToken(
  token: string,
  secret: string,
  nowSeconds: number,
): SignedFilePayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts as [string, string];
  if (body === '' || signature === '') return null;
  const expected = sign(body, secret);
  // 按规范化 base64url 文本逐字节比较，拒绝非规范编码（尾字符 padding bit 变化）
  const givenBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (givenBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(givenBuf, expectedBuf)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const { courseId, docId, exp, variant } = record;
  if (
    typeof courseId !== 'string' ||
    courseId === '' ||
    typeof docId !== 'string' ||
    docId === '' ||
    typeof exp !== 'number' ||
    !Number.isInteger(exp) ||
    exp <= nowSeconds
  ) {
    return null;
  }
  if (variant !== undefined && variant !== 'source' && variant !== 'render') {
    return null;
  }
  return variant === undefined ? { courseId, docId, exp } : { courseId, docId, exp, variant };
}
