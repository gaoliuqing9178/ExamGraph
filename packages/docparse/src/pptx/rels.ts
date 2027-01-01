/**
 * OOXML 关系（.rels）读取。
 *
 * PARSE-04 用 slideN.xml.rels 找 notesSlide；PARSE-03 用同一份表解析图片、
 * chart 与 OLE 的目标部件。关系类型一律按尾段匹配（排除 slideMaster 等）。
 */
import type { PptxPackage } from './unzip.js';
import { asArray, attr, child, parseXml, validateXml } from './xml.js';

export interface Relationship {
  id: string;
  type: string;
  target: string;
}

export interface ReadRelationshipsResult {
  rels: Map<string, Relationship>;
  error?: string;
}

/** ppt/slides/slide1.xml → ppt/slides/_rels/slide1.xml.rels */
export function relsPathFor(partPath: string): string {
  const slash = partPath.lastIndexOf('/');
  if (slash < 0) return `_rels/${partPath}.rels`;
  return `${partPath.slice(0, slash)}/_rels/${partPath.slice(slash + 1)}.rels`;
}

/** 把 rels 的 Target 解析成包内路径（相对 baseDir，支持绝对路径与 ..） */
export function resolvePartPath(baseDir: string, target: string): string {
  const raw = target.startsWith('/') ? target.slice(1) : `${baseDir}/${target}`;
  const out: string[] = [];
  for (const segment of raw.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      out.pop();
      continue;
    }
    out.push(segment);
  }
  return out.join('/');
}

/** 安全读取 .rels；部件不存在返回空表，XML 损坏返回 error 供调用方记 partial */
export function tryReadRelationships(
  pkg: PptxPackage,
  partPath: string,
): ReadRelationshipsResult {
  const relsPath = relsPathFor(partPath);
  const xml = pkg.text(relsPath);
  const rels = new Map<string, Relationship>();
  if (xml === undefined) return { rels };

  const validity = validateXml(xml);
  if (!validity.ok) {
    return { rels, error: `关系部件 ${relsPath} XML 损坏：${validity.message}` };
  }

  try {
    const root = parseXml(xml)['Relationships'];
    for (const rel of asArray(child(root, 'Relationship'))) {
      const id = attr(rel, 'Id');
      const type = attr(rel, 'Type');
      const target = attr(rel, 'Target');
      if (id !== undefined && type !== undefined && target !== undefined) {
        rels.set(id, { id, type, target });
      }
    }
    return { rels };
  } catch (err) {
    return {
      rels,
      error: `关系部件 ${relsPath} 解析失败：${(err as Error).message}`,
    };
  }
}

export function readRelationships(
  pkg: PptxPackage,
  partPath: string,
): Map<string, Relationship> {
  return tryReadRelationships(pkg, partPath).rels;
}

export function findByTypeSuffix(
  rels: Map<string, Relationship>,
  suffix: string,
): Relationship | undefined {
  for (const rel of rels.values()) {
    if (rel.type.endsWith(suffix)) return rel;
  }
  return undefined;
}
