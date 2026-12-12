/**
 * PARSE-03 —— p:spTree 形状遍历。
 *
 * 规格 §5.3 第 4–6 步：文本形状、表格单元格、组合形状、图片、SmartArt/图表，
 * 产出带页内归一化坐标的 DocBlock[]。块 id 取自原生 cNvPr，表格单元格为
 * `sp5!r2c1`；组合形状的子坐标先按 chOff/chExt 与 off/ext 还原到页内，
 * 再统一用 sldSz 归一化。
 *
 * 局部失败只记 warning，不中断整页/整课（§5.3「失败与降级」）。
 */
import type { BBox, DocBlock } from '@examgraph/schema';

import { collectFormulaTexts, formulaKey } from './formula.js';
import type { FormulaBranch } from './formula.js';
import { normalizeBBox } from './normalize.js';
import { asArray, attr, child, numAttr, parseXml, path, textValue, validateXml } from './xml.js';
import type { XmlNode } from './xml.js';
import type { Relationship } from './rels.js';
import { readRelationships, resolvePartPath, tryReadRelationships } from './rels.js';
import type { PptxPackage } from './unzip.js';

export type ParseWarningCode =
  | 'slide_xml_malformed'
  | 'shape_unreadable'
  | 'geometry_missing'
  | 'graphic_unsupported'
  | 'chart_degraded'
  | 'diagram_degraded'
  | 'image_target_missing'
  | 'duplicate_block_id'
  | 'formula_fallback'
  | 'notes_unreadable';

export interface ParseWarning {
  code: ParseWarningCode;
  page: number;
  blockId?: string;
  message: string;
}

/** 页内顺序无关，PARSE-06 会按 §3.2 重排；这里只保证确定性 */
export interface SlideShapesResult {
  blocks: DocBlock[];
  warnings: ParseWarning[];
}

type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(a: Matrix, b: Matrix): Matrix {
  // 返回 a∘b：apply(result, p) = apply(a, apply(b, p))
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

const translate = (tx: number, ty: number): Matrix => [1, 0, 0, 1, tx, ty];
const scale = (sx: number, sy: number): Matrix => [sx, 0, 0, sy, 0, 0];

function rotate(rad: number): Matrix {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, s, -s, c, 0, 0];
}

function around(cx: number, cy: number, m: Matrix): Matrix {
  return multiply(multiply(translate(cx, cy), m), translate(-cx, -cy));
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

interface Point {
  x: number;
  y: number;
}

interface Rect {
  x: number;
  y: number;
  cx: number;
  cy: number;
}

interface Xfrm {
  off: Point | undefined;
  ext: Point | undefined;
  chOff: Point | undefined;
  chExt: Point | undefined;
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

function readOff(node: unknown): Point | undefined {
  const x = numAttr(node, 'x');
  const y = numAttr(node, 'y');
  return x === undefined || y === undefined ? undefined : { x, y };
}

function readExt(node: unknown): Point | undefined {
  const cx = numAttr(node, 'cx');
  const cy = numAttr(node, 'cy');
  return cx === undefined || cy === undefined ? undefined : { x: cx, y: cy };
}

function readXfrm(node: unknown): Xfrm | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const rotRaw = numAttr(node, 'rot') ?? 0;
  return {
    off: readOff(child(node, 'a:off')),
    ext: readExt(child(node, 'a:ext')),
    chOff: readOff(child(node, 'a:chOff')),
    chExt: readExt(child(node, 'a:chExt')),
    rot: (rotRaw / 60000) * (Math.PI / 180),
    flipH: attr(node, 'flipH') === '1',
    flipV: attr(node, 'flipV') === '1',
  };
}

/** 形状自身 xfrm 的变换：绕自身中心旋转/翻转，坐标仍留在父坐标系 */
function shapeMatrix(xfrm: Xfrm | undefined): Matrix {
  if (xfrm === undefined || xfrm.off === undefined || xfrm.ext === undefined) return IDENTITY;
  const cx = xfrm.off.x + xfrm.ext.x / 2;
  const cy = xfrm.off.y + xfrm.ext.y / 2;
  const flip: Matrix = [xfrm.flipH ? -1 : 1, 0, 0, xfrm.flipV ? -1 : 1, 0, 0];
  return around(cx, cy, multiply(rotate(xfrm.rot), flip));
}

/** 组合形状：chOff/chExt → off/ext 的缩放与偏移，再叠加组合自身的旋转/翻转 */
function groupMatrix(xfrm: Xfrm): Matrix | undefined {
  if (
    xfrm.off === undefined ||
    xfrm.ext === undefined ||
    xfrm.chOff === undefined ||
    xfrm.chExt === undefined ||
    xfrm.chExt.x === 0 ||
    xfrm.chExt.y === 0
  ) {
    return undefined;
  }
  const base = multiply(
    multiply(translate(xfrm.off.x, xfrm.off.y), scale(xfrm.ext.x / xfrm.chExt.x, xfrm.ext.y / xfrm.chExt.y)),
    translate(-xfrm.chOff.x, -xfrm.chOff.y),
  );
  const cx = xfrm.off.x + xfrm.ext.x / 2;
  const cy = xfrm.off.y + xfrm.ext.y / 2;
  const flip: Matrix = [xfrm.flipH ? -1 : 1, 0, 0, xfrm.flipV ? -1 : 1, 0, 0];
  const local = around(cx, cy, multiply(rotate(xfrm.rot), flip));
  return multiply(local, base);
}

function rectCorners(rect: Rect): Point[] {
  return [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.cx, y: rect.y },
    { x: rect.x, y: rect.y + rect.cy },
    { x: rect.x + rect.cx, y: rect.y + rect.cy },
  ];
}

/** 把页内 EMU 矩形变换后归一化为 0~1 bbox（PARSE-07：clamp 与翻转修正） */
function toBBox(rect: Rect, m: Matrix, pageW: number, pageH: number): BBox {
  const pts = rectCorners(rect).map((p) => apply(m, p.x, p.y));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return normalizeBBox(
    { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    { widthEmu: pageW, heightEmu: pageH },
  );
}

function bboxArea(bbox: BBox): number {
  return Math.max(0, bbox.x1 - bbox.x0) * Math.max(0, bbox.y1 - bbox.y0);
}

interface TextResult {
  text: string;
  fontSizeEmuPt: number | undefined;
}

/** a:p / a:r / a:t：按段落合并；a:fld（页码域）不计入正文 */
export function extractText(txBody: unknown): TextResult {
  const paragraphs = asArray(child(txBody, 'a:p'));
  let maxSz: number | undefined;

  const lines: string[] = [];
  for (const para of paragraphs) {
    let line = '';
    for (const run of asArray(child(para, 'a:r'))) {
      line += textValue(child(run, 'a:t'));
      const sz = numAttr(child(run, 'a:rPr'), 'sz');
      if (sz !== undefined) maxSz = Math.max(maxSz ?? 0, sz);
    }

    const defSz = numAttr(path(para, 'a:pPr', 'a:defRPr'), 'sz');
    if (defSz !== undefined) maxSz = Math.max(maxSz ?? 0, defSz);
    const endSz = numAttr(child(para, 'a:endParaRPr'), 'sz');
    if (endSz !== undefined) maxSz = Math.max(maxSz ?? 0, endSz);

    lines.push(line);
  }

  return { text: lines.join('\n'), fontSizeEmuPt: maxSz };
}

/** 兼容空标签、数组与缺失：cNvPr id */
function shapeId(node: XmlNode, nvKey: string): string | undefined {
  return attr(path(node, nvKey, 'p:cNvPr'), 'id');
}

interface PlaceholderRef {
  type: string;
  idx: string;
}

function readPlaceholder(ph: unknown): PlaceholderRef | undefined {
  if (ph === undefined) return undefined;
  if (typeof ph !== 'object' || ph === null) return { type: 'body', idx: '0' };
  return {
    type: attr(ph, 'type') ?? 'body',
    idx: attr(ph, 'idx') ?? '0',
  };
}

export interface PlaceholderGeometry {
  /** 键为 `type:idx` 与 `type:*` */
  byTypeIdx: Map<string, Xfrm>;
  byType: Map<string, Xfrm>;
}

function collectPlaceholderGeometry(
  pkg: PptxPackage,
  partPath: string,
  into: { byTypeIdx: Map<string, Xfrm>; byType: Map<string, Xfrm> },
): void {
  const xml = pkg.text(partPath);
  if (xml === undefined || !validateXml(xml).ok) return;
  let parsed: XmlNode;
  try {
    parsed = parseXml(xml);
  } catch {
    return;
  }
  const tree = path(parsed, 'p:sldLayout', 'p:cSld', 'p:spTree')
    ?? path(parsed, 'p:sldMaster', 'p:cSld', 'p:spTree');
  for (const sp of asArray(child(tree, 'p:sp'))) {
    const ph = readPlaceholder(path(sp, 'p:nvSpPr', 'p:nvPr', 'p:ph'));
    if (ph === undefined) continue;
    const xfrm = readXfrm(path(sp, 'p:spPr', 'a:xfrm'));
    if (xfrm === undefined) continue;
    into.byTypeIdx.set(`${ph.type}:${ph.idx}`, xfrm);
    if (!into.byType.has(ph.type)) into.byType.set(ph.type, xfrm);
  }
}

/** slide → layout → master 的占位符几何继承（真实课件 9% 的形状没有自带 xfrm） */
export function readPlaceholderGeometry(
  pkg: PptxPackage,
  slidePath: string,
): PlaceholderGeometry {
  const geometry: PlaceholderGeometry = { byTypeIdx: new Map(), byType: new Map() };
  const rels = readRelationships(pkg, slidePath);
  const layoutRel = [...rels.values()].find((r) => r.type.endsWith('/slideLayout'));
  if (layoutRel === undefined) return geometry;

  const slideDir = slidePath.slice(0, slidePath.lastIndexOf('/'));
  const layoutPath = resolvePartPath(slideDir, layoutRel.target);
  collectPlaceholderGeometry(pkg, layoutPath, geometry);

  const layoutRels = readRelationships(pkg, layoutPath);
  const masterRel = [...layoutRels.values()].find((r) => r.type.endsWith('/slideMaster'));
  if (masterRel !== undefined) {
    const layoutDir = layoutPath.slice(0, layoutPath.lastIndexOf('/'));
    collectPlaceholderGeometry(pkg, resolvePartPath(layoutDir, masterRel.target), geometry);
  }
  return geometry;
}

interface SlideContext {
  pkg: PptxPackage;
  slideDir: string;
  rels: Map<string, Relationship>;
  placeholders: PlaceholderGeometry;
  /** PARSE-05：按「分支 + 形状 id」索引的 oMath 线性文本（文档序） */
  formulas: Map<string, string[]>;
  pageW: number;
  pageH: number;
  page: number;
  warnings: ParseWarning[];
}

interface BlockDraft {
  embed?: string;
  id: string;
  kind: Exclude<DocBlock['kind'], 'note'>;
  text: string;
  bbox: BBox;
  fontSize?: number;
  role?: 'title' | 'body';
}

function warn(ctx: SlideContext, code: ParseWarningCode, message: string, blockId?: string): void {
  const warning: ParseWarning = { code, page: ctx.page, message };
  if (blockId !== undefined) warning.blockId = blockId;
  ctx.warnings.push(warning);
}

function normalizeFontSize(szHundredths: number | undefined, pageH: number): number | undefined {
  if (szHundredths === undefined) return undefined;
  const pt = szHundredths / 100;
  const pageHpt = pageH / 12700;
  return pageHpt > 0 ? pt / pageHpt : undefined;
}

/** 形状无自带 xfrm 时，从 layout/master 的占位符继承（仅顶层形状） */
function resolveXfrm(
  shape: XmlNode,
  nvKey: string,
  ctx: SlideContext,
  inGroup: boolean,
): Xfrm | undefined {
  const own = readXfrm(path(shape, ...xfrmPath(nvKey)));
  if (own?.off !== undefined && own.ext !== undefined) return own;
  if (inGroup) return undefined;

  const ph = readPlaceholder(path(shape, nvKey, 'p:nvPr', 'p:ph'));
  if (ph === undefined) return undefined;
  return (
    ctx.placeholders.byTypeIdx.get(`${ph.type}:${ph.idx}`) ??
    ctx.placeholders.byType.get(ph.type)
  );
}

function xfrmPath(nvKey: string): string[] {
  return nvKey === 'p:nvGraphicFramePr'
    ? ['p:xfrm']
    : nvKey === 'p:nvGrpSpPr'
      ? ['p:grpSpPr', 'a:xfrm']
      : ['p:spPr', 'a:xfrm'];
}

const SHAPE_TAGS = ['p:sp', 'p:pic', 'p:graphicFrame', 'p:grpSp', 'mc:AlternateContent'] as const;

/** mc:Choice / mc:Fallback 里的第一个形状 id，用于给回退警告定位 */
function firstShapeId(container: unknown): string | undefined {
  const tags = ['p:sp', 'p:pic', 'p:graphicFrame', 'p:grpSp'] as const;
  const nvKeys = {
    'p:sp': 'p:nvSpPr',
    'p:pic': 'p:nvPicPr',
    'p:graphicFrame': 'p:nvGraphicFramePr',
    'p:grpSp': 'p:nvGrpSpPr',
  } as const;

  for (const tag of tags) {
    const shape = asArray(child(container, tag))[0];
    if (typeof shape !== 'object' || shape === null) continue;
    const id = shapeId(shape as XmlNode, nvKeys[tag]);
    if (id !== undefined) return id;
  }
  return undefined;
}

function walkContainer(
  node: unknown,
  m: Matrix,
  ctx: SlideContext,
  inGroup: boolean,
  branch: FormulaBranch,
): BlockDraft[] {
  const out: BlockDraft[] = [];
  for (const tag of SHAPE_TAGS) {
    for (const shape of asArray(child(node, tag))) {
      if (typeof shape !== 'object' || shape === null) continue;
      try {
        if (tag === 'p:grpSp') {
          const xfrm = readXfrm(path(shape, 'p:grpSpPr', 'a:xfrm'));
          const gm = xfrm === undefined ? undefined : groupMatrix(xfrm);
          if (gm === undefined) {
            warn(ctx, 'geometry_missing', '组合形状缺少 chOff/chExt，子形状按已有坐标保留');
            out.push(...walkContainer(shape, m, ctx, true, branch));
          } else {
            out.push(...walkContainer(shape, multiply(m, gm), ctx, true, branch));
          }
          continue;
        }
        if (tag === 'mc:AlternateContent') {
          // PARSE-05：优先 mc:Choice（含 m:oMath 公式）；Choice 产不出任何可读块时才回退 Fallback 图片
          const choice = asArray(child(shape, 'mc:Choice'))[0];
          const fallback = asArray(child(shape, 'mc:Fallback'))[0];
          const choiceBlocks =
            choice === undefined ? [] : walkContainer(choice, m, ctx, inGroup, 'choice');
          if (choiceBlocks.length > 0 || fallback === undefined) {
            out.push(...choiceBlocks);
            continue;
          }
          const id = firstShapeId(fallback) ?? firstShapeId(choice);
          warn(
            ctx,
            'formula_fallback',
            'mc:Choice 无可读内容（无 m:oMath 也无文本），回退 mc:Fallback',
            id === undefined ? undefined : `sp${id}`,
          );
          out.push(...walkContainer(fallback, m, ctx, inGroup, 'fallback'));
          continue;
        }
        const draft = readShape(tag, shape as XmlNode, m, ctx, inGroup, branch);
        if (draft !== undefined) out.push(...draft);
      } catch (err) {
        warn(ctx, 'shape_unreadable', `形状解析失败：${(err as Error).message}`);
      }
    }
  }
  return out;
}

function readShape(
  tag: (typeof SHAPE_TAGS)[number],
  shape: XmlNode,
  m: Matrix,
  ctx: SlideContext,
  inGroup: boolean,
  branch: FormulaBranch,
): BlockDraft[] | undefined {
  if (tag === 'p:sp') return readTextShape(shape, m, ctx, inGroup, branch);
  if (tag === 'p:pic') return readPicture(shape, m, ctx, inGroup);
  return readGraphicFrame(shape, m, ctx, inGroup);
}

function rectOf(xfrm: Xfrm | undefined): Rect {
  return xfrm?.off !== undefined && xfrm.ext !== undefined
    ? { x: xfrm.off.x, y: xfrm.off.y, cx: xfrm.ext.x, cy: xfrm.ext.y }
    : { x: 0, y: 0, cx: 0, cy: 0 };
}

function readTextShape(
  shape: XmlNode,
  m: Matrix,
  ctx: SlideContext,
  inGroup: boolean,
  branch: FormulaBranch,
): BlockDraft[] | undefined {
  const txBody = child(shape, 'p:txBody');
  if (txBody === undefined) return undefined;
  const { text, fontSizeEmuPt } = extractText(txBody);
  const rawId = shapeId(shape, 'p:nvSpPr');
  const formulaTexts = rawId === undefined ? [] : (ctx.formulas.get(formulaKey(branch, rawId)) ?? []);
  const hasText = text.trim() !== '';
  if (!hasText && formulaTexts.length === 0) return undefined;

  const id = rawId ?? 'sp?';
  const xfrm = resolveXfrm(shape, 'p:nvSpPr', ctx, inGroup);
  if (xfrm === undefined) warn(ctx, 'geometry_missing', `形状 ${id} 无坐标，bbox 置零`, `sp${id}`);
  const world = multiply(m, shapeMatrix(xfrm));
  const bbox = toBBox(rectOf(xfrm), world, ctx.pageW, ctx.pageH);

  const drafts: BlockDraft[] = [];
  if (hasText) {
    const ph = readPlaceholder(path(shape, 'p:nvSpPr', 'p:nvPr', 'p:ph'));
    const placeholderTitle = ph?.type === 'title' || ph?.type === 'ctrTitle';

    const draft: BlockDraft = { id: `sp${id}`, kind: 'text', text, bbox };
    const fontSize = normalizeFontSize(fontSizeEmuPt, ctx.pageH);
    if (fontSize !== undefined) draft.fontSize = fontSize;
    if (placeholderTitle) draft.role = 'title';
    drafts.push(draft);
  }

  // PARSE-05：每个 m:oMath 一个 formula 块，text 为 m:t 线性原文（latex/speech 由 vision pass 旁路写入）。
  // 形状只有一个 oMath 且没有文本块时取形状自身 id（spN），否则按出现顺序取 spN!fK，避免撞号。
  const useSubIds = formulaTexts.length > 1 || hasText;
  formulaTexts.forEach((linear, i) => {
    drafts.push({
      id: useSubIds ? `sp${id}!f${i + 1}` : `sp${id}`,
      kind: 'formula',
      text: linear,
      bbox,
    });
  });

  return drafts.length === 0 ? undefined : drafts;
}

function readPicture(
  shape: XmlNode,
  m: Matrix,
  ctx: SlideContext,
  inGroup: boolean,
): BlockDraft[] | undefined {
  const id = shapeId(shape, 'p:nvPicPr') ?? 'sp?';
  const xfrm = resolveXfrm(shape, 'p:nvPicPr', ctx, inGroup);
  if (xfrm === undefined) warn(ctx, 'geometry_missing', `图片 ${id} 无坐标，bbox 置零`, `sp${id}`);

  const embed = attr(path(shape, 'p:blipFill', 'a:blip'), 'r:embed');
  verifyMediaTarget(embed, ctx, `sp${id}`);

  const world = multiply(m, shapeMatrix(xfrm));
  return [
    {
      id: `sp${id}`,
      kind: 'image',
      ...(embed === undefined ? {} : { embed }),
      text: '',
      bbox: toBBox(rectOf(xfrm), world, ctx.pageW, ctx.pageH),
    },
  ];
}

function verifyMediaTarget(embed: string | undefined, ctx: SlideContext, blockId: string): void {
  if (embed === undefined) return;
  const rel = ctx.rels.get(embed);
  if (rel === undefined) {
    warn(ctx, 'image_target_missing', `图片关系 ${embed} 不存在`, blockId);
    return;
  }
  const target = resolvePartPath(ctx.slideDir, rel.target);
  if (!ctx.pkg.has(target)) {
    warn(ctx, 'image_target_missing', `图片部件 ${target} 不在包内`, blockId);
  }
}

function readGraphicFrame(
  shape: XmlNode,
  m: Matrix,
  ctx: SlideContext,
  inGroup: boolean,
): BlockDraft[] | undefined {
  const graphicData = path(shape, 'a:graphic', 'a:graphicData');
  const uri = attr(graphicData, 'uri') ?? '';
  const id = shapeId(shape, 'p:nvGraphicFramePr') ?? 'sp?';
  const xfrm = resolveXfrm(shape, 'p:nvGraphicFramePr', ctx, inGroup);
  if (xfrm === undefined) warn(ctx, 'geometry_missing', `图形 ${id} 无坐标，bbox 置零`, `sp${id}`);

  const rect = rectOf(xfrm);
  const world = multiply(m, shapeMatrix(xfrm));
  const bbox = toBBox(rect, world, ctx.pageW, ctx.pageH);

  if (uri.includes('/table')) {
    return readTableCells(graphicData, id, rect, world, ctx);
  }
  if (uri.includes('/chart')) {
    return readChart(graphicData, id, bbox, ctx);
  }
  if (uri.includes('/diagram')) {
    warn(ctx, 'diagram_degraded', `SmartArt ${id} 退化为图片块，待 VLM`, `sp${id}`);
    return [{ id: `sp${id}`, kind: 'image', text: '', bbox }];
  }
  if (uri.includes('/ole')) {
    // OLE 对象在 OOXML 里带一个用于显示的内嵌 p:pic，可确定的内容是这张图
    const olePic = path(graphicData, 'p:oleObj', 'p:pic');
    const embed = attr(path(olePic, 'p:blipFill', 'a:blip'), 'r:embed');
    if (embed !== undefined) {
      const rel = ctx.rels.get(embed);
      if (rel === undefined) warn(ctx, 'image_target_missing', `OLE 图片关系 ${embed} 不存在`, `sp${id}`);
    }
    return [{ id: `sp${id}`, kind: 'image', text: '', bbox, ...(embed === undefined ? {} : { embed }) }];
  }

  warn(ctx, 'graphic_unsupported', `未支持的 graphicFrame：${uri || '(无 uri)'}`, `sp${id}`);
  return undefined;
}

function readTableCells(
  graphicData: unknown,
  frameId: string,
  frameRect: Rect,
  world: Matrix,
  ctx: SlideContext,
): BlockDraft[] {
  const tbl = child(graphicData, 'a:tbl');
  const rows = asArray(child(tbl, 'a:tr'));
  const cols = asArray(child(path(tbl, 'a:tblGrid'), 'a:gridCol'));

  if (rows.length === 0 || cols.length === 0) {
    warn(ctx, 'shape_unreadable', `表格 ${frameId} 没有行列`, `sp${frameId}`);
    return [];
  }

  const rawCols: number[] = cols.map((c) => numAttr(c, 'w') ?? 0);
  const colWidths = rawCols.every((w) => w === 0) ? rawCols.map(() => 1) : rawCols;
  const totalW = colWidths.reduce((a, b) => a + b, 0);

  const rawRows: number[] = rows.map((r) => numAttr(r, 'h') ?? 0);
  const rowHeights = rawRows.every((h) => h === 0) ? rawRows.map(() => 1) : rawRows;
  const totalH = rowHeights.reduce((a, b) => a + b, 0);

  const out: BlockDraft[] = [];
  rows.forEach((row, r) => {
    const cells = asArray(child(row, 'a:tc'));
    let x = frameRect.x;
    let y = frameRect.y;
    for (let i = 0; i < r; i += 1) y += ((rowHeights[i] ?? 0) / totalH) * frameRect.cy;

    cells.forEach((cell, c) => {
      const width = ((colWidths[c] ?? 0) / totalW) * frameRect.cx;
      const cellRect: Rect = {
        x,
        y,
        cx: width,
        cy: ((rowHeights[r] ?? 0) / totalH) * frameRect.cy,
      };
      out.push({
        id: `sp${frameId}!r${r + 1}c${c + 1}`,
        kind: 'table',
        text: extractText(child(cell, 'a:txBody')).text,
        bbox: toBBox(cellRect, world, ctx.pageW, ctx.pageH),
        role: 'body',
      });
      x += width;
    });
  });

  return out;
}

function seriesText(chart: unknown): string {
  const plotArea = child(chart, 'c:plotArea');
  if (typeof plotArea !== 'object' || plotArea === null) return '';

  const categories = new Set<string>();
  const names: string[] = [];
  for (const [key, value] of Object.entries(plotArea as XmlNode)) {
    if (!key.endsWith('Chart')) continue;
    for (const ser of asArray(child(value, 'c:ser'))) {
      for (const pt of asArray(path(ser, 'c:cat', 'c:strRef', 'c:strCache', 'c:pt'))) {
        const v = textValue(child(pt, 'c:v'));
        if (v !== '') categories.add(v);
      }
      for (const pt of asArray(path(ser, 'c:cat', 'c:numRef', 'c:numCache', 'c:pt'))) {
        const v = textValue(child(pt, 'c:v'));
        if (v !== '') categories.add(v);
      }
      const namePt = asArray(path(ser, 'c:tx', 'c:strRef', 'c:strCache', 'c:pt'))[0];
      const name = textValue(child(namePt, 'c:v')) || textValue(child(path(ser, 'c:tx'), 'c:v'));
      if (name !== '') names.push(name);
    }
  }

  const lines: string[] = [];
  if (categories.size > 0) lines.push(`类别：${[...categories].join('、')}`);
  if (names.length > 0) lines.push(`系列：${names.join('、')}`);
  return lines.join('\n');
}

function readChart(
  graphicData: unknown,
  frameId: string,
  bbox: BBox,
  ctx: SlideContext,
): BlockDraft[] {
  const relId = attr(child(graphicData, 'c:chart'), 'r:id');
  const rel = relId === undefined ? undefined : ctx.rels.get(relId);
  if (rel === undefined) {
    warn(ctx, 'chart_degraded', `图表 ${frameId} 缺少关系，退化为图片块`, `sp${frameId}`);
    return [{ id: `sp${frameId}`, kind: 'image', text: '', bbox }];
  }

  const target = resolvePartPath(ctx.slideDir, rel.target);
  const xml = ctx.pkg.text(target);
  if (xml === undefined) {
    warn(ctx, 'chart_degraded', `图表部件 ${target} 不在包内，退化为图片块`, `sp${frameId}`);
    return [{ id: `sp${frameId}`, kind: 'image', text: '', bbox }];
  }

  const chartValidity = validateXml(xml);
  if (!chartValidity.ok) {
    warn(ctx, 'chart_degraded', `图表部件 ${target} XML 损坏：${chartValidity.message}`, `sp${frameId}`);
    return [{ id: `sp${frameId}`, kind: 'image', text: '', bbox }];
  }

  let chartDoc: XmlNode;
  try {
    chartDoc = parseXml(xml);
  } catch (err) {
    warn(
      ctx,
      'chart_degraded',
      `图表部件 ${target} 解析失败：${(err as Error).message}`,
      `sp${frameId}`,
    );
    return [{ id: `sp${frameId}`, kind: 'image', text: '', bbox }];
  }
  const chart = path(chartDoc, 'c:chartSpace', 'c:chart');
  const text = seriesText(chart);
  return [{ id: `sp${frameId}`, kind: 'text', text, bbox, role: 'body' }];
}

function inferRoles(blocks: BlockDraft[]): void {
  let maxFont: number | undefined;
  for (const b of blocks) {
    if (b.kind === 'text' && b.fontSize !== undefined) {
      maxFont = Math.max(maxFont ?? 0, b.fontSize);
    }
  }

  for (const b of blocks) {
    if (b.role === 'title') continue;
    if (b.kind === 'text') {
      b.role =
        maxFont !== undefined && b.fontSize === maxFont && bboxArea(b.bbox) > 0.08
          ? 'title'
          : 'body';
    } else if (b.kind === 'table') {
      b.role = 'body';
    }
  }
}

/** 保证页内 id 唯一（AC4）；重复时按出现顺序加 `~2` 后缀 */
function dedupeIds(blocks: BlockDraft[], ctx: SlideContext): void {
  const seen = new Map<string, number>();
  for (const b of blocks) {
    const n = seen.get(b.id) ?? 0;
    seen.set(b.id, n + 1);
    if (n > 0) {
      const next = `${b.id}~${n + 1}`;
      warn(ctx, 'duplicate_block_id', `块 id ${b.id} 重复，改为 ${next}`, b.id);
      b.id = next;
    }
  }
}

/** 解析一张可见幻灯片的形状块（不含备注） */
export function readSlideShapes(
  pkg: PptxPackage,
  slidePath: string,
  page: number,
  pageW: number,
  pageH: number,
  media?: Map<string, string>,
): SlideShapesResult {
  const relsResult = tryReadRelationships(pkg, slidePath);
  const ctx: SlideContext = {
    pkg,
    slideDir: slidePath.slice(0, slidePath.lastIndexOf('/')),
    rels: relsResult.rels,
    placeholders: readPlaceholderGeometry(pkg, slidePath),
    formulas: new Map(),
    pageW,
    pageH,
    page,
    warnings: [],
  };

  if (relsResult.error !== undefined) {
    warn(ctx, 'shape_unreadable', relsResult.error);
  }

  const xml = pkg.text(slidePath);
  if (xml === undefined) {
    warn(ctx, 'shape_unreadable', `缺少幻灯片部件 ${slidePath}`);
    return { blocks: [], warnings: ctx.warnings };
  }

  const validity = validateXml(xml);
  if (!validity.ok) {
    warn(ctx, 'slide_xml_malformed', `幻灯片 ${slidePath} XML 损坏：${validity.message}`);
    return { blocks: [], warnings: ctx.warnings };
  }

  let slideDoc: XmlNode;
  try {
    ctx.formulas = collectFormulaTexts(xml);
    slideDoc = parseXml(xml);
  } catch (err) {
    warn(
      ctx,
      'slide_xml_malformed',
      `幻灯片 ${slidePath} XML 解析失败：${(err as Error).message}`,
    );
    return { blocks: [], warnings: ctx.warnings };
  }

  const tree = path(slideDoc, 'p:sld', 'p:cSld', 'p:spTree');
  if (tree === undefined) {
    warn(ctx, 'shape_unreadable', `幻灯片 ${slidePath} 缺少 p:spTree`);
    return { blocks: [], warnings: ctx.warnings };
  }

  const drafts = walkContainer(tree, IDENTITY, ctx, false, 'none');
  inferRoles(drafts);
  dedupeIds(drafts, ctx);
  if (media) {
    for (const { id, embed } of drafts) {
      const rel = embed && ctx.rels.get(embed);
      if (rel && rel.type.endsWith('/image')) media.set(id, resolvePartPath(ctx.slideDir, rel.target));
    }
  }

  const blocks: DocBlock[] = drafts.map((d, i) => ({
    id: d.id,
    kind: d.kind,
    text: d.text,
    bbox: d.bbox,
    order: i,
    ...(d.role === undefined ? {} : { role: d.role }),
    ...(d.fontSize === undefined ? {} : { fontSize: d.fontSize }),
  }));

  return { blocks, warnings: ctx.warnings };
}
