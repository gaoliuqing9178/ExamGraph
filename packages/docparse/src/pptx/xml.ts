/**
 * OOXML 解析的共用小工具（PARSE-03/04）。
 *
 * 与 order.ts 的解析器区别：这里 `trimValues: false`。
 * 文本 run 里的尾随空格有意义（"foo " + "bar" 不能粘成 "foobar"），
 * 实体（&amp; / &quot;）由解析器统一解码，保留原文。
 */
import { XMLParser } from 'fast-xml-parser';

export type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
});

export function parseXml(xml: string): XmlNode {
  return parser.parse(xml) as XmlNode;
}

export function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export function attr(node: unknown, name: string): string | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const value = (node as XmlNode)[`@_${name}`];
  return typeof value === 'string' ? value : undefined;
}

/** 取子元素；文本节点或缺失时返回 undefined */
export function child(node: unknown, key: string): unknown {
  if (typeof node !== 'object' || node === null) return undefined;
  return (node as XmlNode)[key];
}

/** 取 a:t 之类的文本值；空标签与数字都归一成字符串 */
export function textValue(node: unknown): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  return '';
}

export function numAttr(node: unknown, name: string): number | undefined {
  const raw = attr(node, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** 沿路径取节点，任一段缺失即返回 undefined */
export function path(node: unknown, ...keys: string[]): unknown {
  let cur = node;
  for (const key of keys) {
    cur = child(cur, key);
    if (cur === undefined) return undefined;
  }
  return cur;
}
