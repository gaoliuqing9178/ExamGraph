/**
 * PARSE-03 AC1 真值草稿的独立枚举器（只依赖 fflate / fast-xml-parser）。
 *
 * 刻意不复用 pptx/shapes.ts 的解析逻辑：这里只按 OOXML 原文枚举
 * 「非空文本形状 + 非空表格单元格」，作为待负责人复核的对照真值。
 */
import { XMLParser } from 'fast-xml-parser';

import { readSlideOrder } from '../pptx/order.js';
import { unzipPptx } from '../pptx/unzip.js';

export interface TruthUnit {
  id: string;
  kind: 'text' | 'table';
  text: string;
}

export interface TruthPage {
  page: number;
  units: TruthUnit[];
}

export interface TruthSample {
  slug: string;
  file: string;
  pages: TruthPage[];
}

type Node = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
});

function asArray<T>(v: T | T[] | undefined): T[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

function attr(node: unknown, key: string): string | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const value = (node as Node)[`@_${key}`];
  return typeof value === 'string' ? value : undefined;
}

function child(node: unknown, key: string): unknown {
  if (typeof node !== 'object' || node === null) return undefined;
  return (node as Node)[key];
}

function path(node: unknown, ...keys: string[]): unknown {
  return keys.reduce((cur, key) => child(cur, key), node);
}

function textOf(node: unknown): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  return '';
}

function paragraphText(txBody: unknown): string {
  return asArray(child(txBody, 'a:p'))
    .map((p) => asArray(child(p, 'a:r')).map((r) => textOf(child(r, 'a:t'))).join(''))
    .join('\n');
}

function tableUnits(frame: unknown, out: TruthUnit[]): void {
  const frameId = attr(path(frame, 'p:nvGraphicFramePr', 'p:cNvPr'), 'id') ?? '?';
  const tbl = child(path(frame, 'a:graphic', 'a:graphicData'), 'a:tbl');
  asArray(child(tbl, 'a:tr')).forEach((row, r) => {
    asArray(child(row, 'a:tc')).forEach((cell, c) => {
      const value = paragraphText(child(cell, 'a:txBody'));
      if (value.trim() === '') return;
      out.push({ id: `sp${frameId}!r${r + 1}c${c + 1}`, kind: 'table', text: value });
    });
  });
}

function walk(container: unknown, out: TruthUnit[]): void {
  for (const tag of ['p:sp', 'p:pic', 'p:graphicFrame', 'p:grpSp', 'mc:AlternateContent']) {
    for (const shape of asArray(child(container, tag))) {
      if (tag === 'p:grpSp') {
        walk(shape, out);
        continue;
      }
      if (tag === 'mc:AlternateContent') {
        const inner =
          asArray(child(shape, 'mc:Choice'))[0] ?? asArray(child(shape, 'mc:Fallback'))[0];
        if (inner !== undefined) walk(inner, out);
        continue;
      }
      if (tag === 'p:sp') {
        const value = paragraphText(child(shape, 'p:txBody'));
        if (value.trim() === '') continue;
        const id = attr(path(shape, 'p:nvSpPr', 'p:cNvPr'), 'id') ?? '?';
        out.push({ id: `sp${id}`, kind: 'text', text: value });
        continue;
      }
      if (tag === 'p:graphicFrame') {
        const uri = attr(path(shape, 'a:graphic', 'a:graphicData'), 'uri') ?? '';
        if (uri.includes('/table')) tableUnits(shape, out);
      }
    }
  }
}

/** 逐可见页枚举文本单元；不含备注、图片与空文本 */
export function enumerateTruthPages(bytes: Uint8Array): TruthPage[] {
  const pkg = unzipPptx(bytes);
  const order = readSlideOrder(pkg);
  return order.slides.map((slide) => {
    const tree = path(parser.parse(pkg.text(slide.path) ?? ''), 'p:sld', 'p:cSld', 'p:spTree');
    const units: TruthUnit[] = [];
    walk(tree, units);
    return { page: slide.position, units };
  });
}
