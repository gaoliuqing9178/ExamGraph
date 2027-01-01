/**
 * PARSE-02 —— 页序还原。
 *
 * 规格 §5.3 第 2–3 步：
 * - 读 ppt/presentation.xml 的 sldSz（cx, cy）作为归一化基准；
 * - 按 p:sldIdLst 的顺序取 slideN（每项 r:id 到 presentation.xml.rels 查 Target），
 *   **不是**按 rels 条目顺序，也不是按文件名字典序（否则 slide10.xml 会排在 slide2.xml 前面）；
 * - 跳过 show="0" 的隐藏页；
 * - 解析 docProps/app.xml 交叉校验幻灯片总数。
 */
import { XMLParser } from 'fast-xml-parser';

import { PptxParseError } from './unzip.js';
import type { PptxPackage } from './unzip.js';
import { validateXml } from './xml.js';

const PRESENTATION_PART = 'ppt/presentation.xml';
const PRESENTATION_RELS = 'ppt/_rels/presentation.xml.rels';
const APP_PROPS = 'docProps/app.xml';

/** 关系类型尾段必须是 `/slide`（排除 slideMaster / slideLayout） */
const SLIDE_REL_SUFFIX = '/slide';

export interface SlideRef {
  /** 包内路径，如 ppt/slides/slide10.xml */
  path: string;
  /** presentation.xml.rels 里的关系 id */
  relId: string;
  /** p:sldId 的 id 属性 */
  slideId: string;
}

export interface PlacedSlide extends SlideRef {
  /** 可见页中的 1-based 演示位置 */
  position: number;
}

export interface SlideOrder {
  /** sldSz 的 cx / cy（EMU），后续 bbox 归一化的分母 */
  slideWidthEmu: number;
  slideHeightEmu: number;
  aspectRatio: number;
  /** 可见页，按演示顺序 */
  slides: PlacedSlide[];
  /** 被跳过的隐藏页，按演示顺序 */
  hiddenSlides: SlideRef[];
  /** sldIdLst 里的页数（含隐藏页） */
  totalSlides: number;
  /** docProps/app.xml 的 <Slides>；缺 app.xml 时为 null */
  declaredSlideCount: number | null;
  /** 声明页数与实际不一致（只置标志，不抛错：真实样本存在 app.xml 写 0 的情况） */
  slideCountMismatch: boolean;
}

type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // EMU 数值与文本一律按字符串取，避免解析器把 "0" 变成数字 0 之类的隐式转换
  parseTagValue: false,
  parseAttributeValue: false,
});

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function attr(node: unknown, name: string): string | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const value = (node as XmlNode)[`@_${name}`];
  return typeof value === 'string' ? value : undefined;
}

/** 把 rels 的 Target 解析成包内路径（相对 ppt/，支持绝对路径与 ..） */
function resolvePart(baseDir: string, target: string): string {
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

function toEmu(value: string | undefined): number | null {
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

interface Relationship {
  id: string;
  type: string;
  target: string;
}

function readPresentationRels(pkg: PptxPackage): Map<string, Relationship> {
  const xml = pkg.text(PRESENTATION_RELS);
  if (xml === undefined) {
    throw new PptxParseError(
      'not_a_pptx',
      `缺少 ${PRESENTATION_RELS}，无法还原页序`,
      'missing_relationships',
    );
  }
  const validity = validateXml(xml);
  if (!validity.ok) {
    throw new PptxParseError(
      'not_a_pptx',
      `${PRESENTATION_RELS} XML 损坏：${validity.message}`,
      'corrupt_structure',
    );
  }
  let doc: XmlNode;
  try {
    doc = parser.parse(xml) as XmlNode;
  } catch (err) {
    throw new PptxParseError(
      'not_a_pptx',
      `${PRESENTATION_RELS} XML 解析失败：${(err as Error).message}`,
      'corrupt_structure',
    );
  }
  const root = doc['Relationships'] as XmlNode | undefined;
  const map = new Map<string, Relationship>();
  for (const node of asArray(root?.['Relationship'] as XmlNode | XmlNode[] | undefined)) {
    const id = attr(node, 'Id');
    const type = attr(node, 'Type');
    const target = attr(node, 'Target');
    if (id !== undefined && type !== undefined && target !== undefined) {
      map.set(id, { id, type, target });
    }
  }
  return map;
}

function isHiddenSlide(pkg: PptxPackage, path: string): boolean {
  const xml = pkg.text(path);
  if (xml === undefined) return false;
  // 单页 XML 损坏时不得拖垮整份页序：保留为可见页，交由 PARSE-03/09 标 partial
  if (!validateXml(xml).ok) return false;
  try {
    const doc = parser.parse(xml) as XmlNode;
    return attr(doc['p:sld'], 'show') === '0';
  } catch {
    return false;
  }
}

function readDeclaredSlideCount(pkg: PptxPackage): number | null {
  const xml = pkg.text(APP_PROPS);
  if (xml === undefined) return null;
  if (!validateXml(xml).ok) return null;
  try {
    const doc = parser.parse(xml) as XmlNode;
    const slides = (doc['Properties'] as XmlNode | undefined)?.['Slides'];
    if (typeof slides !== 'string') return null;
    const n = Number(slides);
    return Number.isInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

export function readSlideOrder(pkg: PptxPackage): SlideOrder {
  const presentationXml = pkg.text(PRESENTATION_PART);
  if (presentationXml === undefined) {
    throw new PptxParseError('not_a_pptx', `缺少 ${PRESENTATION_PART}，不是 PPTX 文件`, 'not_a_pptx');
  }
  const presValidity = validateXml(presentationXml);
  if (!presValidity.ok) {
    throw new PptxParseError(
      'not_a_pptx',
      `${PRESENTATION_PART} XML 损坏：${presValidity.message}`,
      'corrupt_structure',
    );
  }

  let doc: XmlNode;
  try {
    doc = parser.parse(presentationXml) as XmlNode;
  } catch (err) {
    throw new PptxParseError(
      'not_a_pptx',
      `${PRESENTATION_PART} XML 解析失败：${(err as Error).message}`,
      'corrupt_structure',
    );
  }
  const presentation = doc['p:presentation'] as XmlNode | undefined;
  if (presentation === undefined) {
    throw new PptxParseError(
      'not_a_pptx',
      `${PRESENTATION_PART} 的根元素不是 p:presentation`,
      'corrupt_structure',
    );
  }

  const sldSz = presentation['p:sldSz'];
  const slideWidthEmu = toEmu(attr(sldSz, 'cx'));
  const slideHeightEmu = toEmu(attr(sldSz, 'cy'));
  if (slideWidthEmu === null || slideHeightEmu === null) {
    throw new PptxParseError(
      'not_a_pptx',
      `${PRESENTATION_PART} 缺少可用的 p:sldSz（cx / cy）`,
      'corrupt_structure',
    );
  }

  const rels = readPresentationRels(pkg);
  const sldIdLst = presentation['p:sldIdLst'] as XmlNode | undefined;
  const sldIds = asArray(sldIdLst?.['p:sldId'] as XmlNode | XmlNode[] | undefined);

  const slides: PlacedSlide[] = [];
  const hiddenSlides: SlideRef[] = [];

  for (const sldId of sldIds) {
    const relId = attr(sldId, 'r:id');
    if (relId === undefined) {
      throw new PptxParseError(
        'not_a_pptx',
        'p:sldId 缺少 r:id 属性',
        'missing_relationships',
      );
    }
    const rel = rels.get(relId);
    if (rel === undefined || !rel.type.endsWith(SLIDE_REL_SUFFIX)) {
      throw new PptxParseError(
        'not_a_pptx',
        `sldIdLst 引用了 ${relId}，但 ${PRESENTATION_RELS} 里没有对应的 slide 关系`,
        'missing_relationships',
      );
    }
    const path = resolvePart('ppt', rel.target);
    if (!pkg.has(path)) {
      throw new PptxParseError(
        'not_a_pptx',
        `${relId} 指向的部件 ${path} 不在包内`,
        'corrupt_structure',
      );
    }

    const ref: SlideRef = { path, relId, slideId: attr(sldId, 'id') ?? '' };
    if (isHiddenSlide(pkg, path)) {
      hiddenSlides.push(ref);
      continue;
    }
    slides.push({ ...ref, position: slides.length + 1 });
  }

  const declaredSlideCount = readDeclaredSlideCount(pkg);
  const totalSlides = sldIds.length;

  return {
    slideWidthEmu,
    slideHeightEmu,
    aspectRatio: slideWidthEmu / slideHeightEmu,
    slides,
    hiddenSlides,
    totalSlides,
    declaredSlideCount,
    slideCountMismatch: declaredSlideCount !== null && declaredSlideCount !== totalSlides,
  };
}
