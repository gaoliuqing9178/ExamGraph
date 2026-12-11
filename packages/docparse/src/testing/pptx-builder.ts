/**
 * 合成 PPTX（OOXML）构建器 —— 纯函数，返回内存字节。
 *
 * 为什么手工拼 OOXML 而不用 pptxgenjs：
 * 1. 必须能构造"畸形/乱序"样本（presentation 顺序与文件名顺序不一致、缺 rels、多余形状），
 *    现成库只让你生成它认为合法的文件；
 * 2. 本模块只依赖 fflate，可在 packages/docparse 的 runtime-agnostic 边界内使用，
 *    测试直接拿 Uint8Array，不需要 node:fs（ADR-3）；
 * 3. 输出完全确定（无时间戳、无随机），同一输入同输出，可做 golden 断言。
 *
 * 落盘由 scripts/make-fixtures.ts 负责（那里才允许 node:fs）。
 */
import { strToU8, zipSync } from 'fflate';

/** EMU：1 英寸 = 914400 EMU；16:9 默认 12192000 × 6858000 */
export const SLIDE_W_EMU = 12192000;
export const SLIDE_H_EMU = 6858000;

export type ShapeKind =
  | 'text'
  | 'table'
  | 'image'
  | 'group'
  | 'chart'
  | 'diagram'
  /** mc:AlternateContent：Choice（含 m:oMath 公式）+ 可选 Fallback 图片（PARSE-05） */
  | 'alternate';

export interface ShapeSpec {
  /** 形状 id（写入 <p:cNvPr id>），同一页内唯一 */
  id: number;
  name?: string;
  kind: ShapeKind;
  /** EMU 绝对坐标 */
  x: number;
  y: number;
  cx: number;
  cy: number;
  /** 旋转角度（度，顺时针），写入 a:xfrm/@rot */
  rot?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** 组合形状的子坐标空间；缺省时模拟没有 chOff/chExt 的真实文件 */
  chOff?: { x: number; y: number };
  chExt?: { cx: number; cy: number };
  /** text 形状的文本，按段落分行 */
  paragraphs?: string[];
  /** 占位符类型：title / ctrTitle / body / null（普通文本框） */
  placeholder?: 'title' | 'ctrTitle' | 'body' | null;
  /** 字号（pt），用于解析端推断 role */
  fontSizePt?: number;
  /** table 形状的行列文本 */
  rows?: string[][];
  /** group 形状的子形状 */
  children?: ShapeSpec[];
  /** chart 形状的类别与系列名 */
  chart?: { categories: string[]; series: string[] };
  /** 文本形状故意不写 a:xfrm（真实课件里占位符继承版式几何） */
  noXfrm?: boolean;
  /** alternate：mc:Choice 内的 oMath 列表，每个元素是一个 oMath 的 m:t run 序列 */
  choiceMath?: string[][];
  /** alternate：直接给 oMath 的原始 XML（需要 m:r / m:sSub 交错等真实结构时用，优先于 choiceMath） */
  choiceMathXml?: string[];
  /** alternate：mc:Choice 内的普通文本段落 */
  choiceParagraphs?: string[];
  /** alternate：是否用 m:oMathPara 包裹全部 oMath（真实课件的显示公式） */
  mathPara?: boolean;
  /** alternate：mc:Fallback 内容；缺省或 'none' 时不写 Fallback */
  fallback?: 'image' | 'none';
}

export interface SlideSpec {
  /** 写入 ppt/slides/slide<N>.xml 的 N —— 与演示顺序无关 */
  fileIndex: number;
  shapes: ShapeSpec[];
  /** 备注页文本（notesSlide） */
  notes?: string;
  /** 备注页额外带一个页码占位符（真实课件的备注常只有 sldNum） */
  notesSlideNumber?: boolean;
  /** 隐藏页：<p:sld show="0">，解析端必须跳过（PARSE-02 AC2） */
  hidden?: boolean;
}

export interface PptxSpec {
  /** 演示顺序（sldIdLst 的顺序），引用 slide.fileIndex。乱序夹具靠它构造。 */
  order: number[];
  slides: SlideSpec[];
  slideWidthEmu?: number;
  slideHeightEmu?: number;
  title?: string;
}

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** ZIP 条目固定时间戳（1980-01-01，DOS 时间戳合法区间下限），保证输出字节可复现 */
const FIXED_MTIME = new Date(Date.UTC(1980, 0, 1, 0, 0, 0));

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 固定关系 id，保证输出可复现 */
function rId(n: number): string {
  return `rId${n}`;
}

function textBody(shape: ShapeSpec): string {
  const paras = shape.paragraphs ?? [''];
  const sz = shape.fontSizePt !== undefined ? ` sz="${shape.fontSizePt * 100}"` : '';
  const body = paras
    .map((p) => `<a:p><a:r><a:rPr lang="zh-CN"${sz} dirty="0"/><a:t>${esc(p)}</a:t></a:r></a:p>`)
    .join('');
  return `<p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${body}</p:txBody>`;
}

function placeholderTag(shape: ShapeSpec): string {
  const ph = shape.placeholder;
  if (ph === undefined || ph === null) return '';
  const type = ph === 'title' || ph === 'ctrTitle' ? ` type="${ph}"` : ' type="body" idx="1"';
  return `<p:nvPr><p:ph${type}/></p:nvPr>`;
}

function xfrmXml(shape: ShapeSpec, tag = 'a'): string {
  const attrs = [
    shape.rot !== undefined ? ` rot="${Math.round(shape.rot * 60000)}"` : '',
    shape.flipH === true ? ' flipH="1"' : '',
    shape.flipV === true ? ' flipV="1"' : '',
  ].join('');
  const child =
    shape.chOff !== undefined && shape.chExt !== undefined
      ? `<a:chOff x="${shape.chOff.x}" y="${shape.chOff.y}"/><a:chExt cx="${shape.chExt.cx}" cy="${shape.chExt.cy}"/>`
      : '';
  // graphicFrame 的位置写在 p:xfrm 下，子元素仍是 a:off / a:ext
  const inner = `<a:off x="${shape.x}" y="${shape.y}"/><a:ext cx="${shape.cx}" cy="${shape.cy}"/>${child}`;
  return `<${tag}:xfrm${attrs}>${inner}</${tag}:xfrm>`;
}

function chartFrameXml(shape: ShapeSpec): string {
  const name = esc(shape.name ?? `Chart${shape.id}`);
  return (
    `<p:graphicFrame>` +
    `<p:nvGraphicFramePr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `${xfrmXml(shape, 'p')}` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
    `<c:chart r:id="${rId(100 + shape.id)}"/>` +
    `</a:graphicData></a:graphic></p:graphicFrame>`
  );
}

function diagramFrameXml(shape: ShapeSpec): string {
  const name = esc(shape.name ?? `Diagram${shape.id}`);
  return (
    `<p:graphicFrame>` +
    `<p:nvGraphicFramePr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `${xfrmXml(shape, 'p')}` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram">` +
    `<dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="" r:lo="" r:qs="" r:cs=""/>` +
    `</a:graphicData></a:graphic></p:graphicFrame>`
  );
}

function shapeXml(shape: ShapeSpec): string {
  const name = esc(shape.name ?? `${shape.kind}${shape.id}`);

  if (shape.kind === 'chart') return chartFrameXml(shape);
  if (shape.kind === 'diagram') return diagramFrameXml(shape);
  if (shape.kind === 'alternate') return alternateXml(shape);

  const xfrm = xfrmXml(shape);

  if (shape.kind === 'group') {
    const children = (shape.children ?? []).map(shapeXml).join('');
    return (
      `<p:grpSp>` +
      `<p:nvGrpSpPr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr>${xfrm}</p:grpSpPr>` +
      children +
      `</p:grpSp>`
    );
  }

  if (shape.kind === 'table') {
    const rows = shape.rows ?? [];
    const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const gridCols = Array.from({ length: cols }, () => `<a:gridCol w="914400"/>`).join('');
    const trs = rows
      .map(
        (row) =>
          `<a:tr h="370840">` +
          Array.from({ length: cols }, (_, c) => {
            const cell = row[c] ?? '';
            return (
              `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>` +
              `<a:p><a:r><a:rPr lang="zh-CN" dirty="0"/><a:t>${esc(cell)}</a:t></a:r></a:p>` +
              `</a:txBody><a:tcPr/></a:tc>`
            );
          }).join('') +
          `</a:tr>`,
      )
      .join('');
    return (
      `<p:graphicFrame>` +
      `<p:nvGraphicFramePr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
      `<p:xfrm><a:off x="${shape.x}" y="${shape.y}"/><a:ext cx="${shape.cx}" cy="${shape.cy}"/></p:xfrm>` +
      `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">` +
      `<a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${gridCols}</a:tblGrid>${trs}</a:tbl>` +
      `</a:graphicData></a:graphic>` +
      `</p:graphicFrame>`
    );
  }

  if (shape.kind === 'image') {
    // 图片用 blipFill 引用 rId2；测试夹具只验证"能识别为 image 块"，不嵌真二进制
    return (
      `<p:pic>` +
      `<p:nvPicPr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="${rId(2)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
      `</p:pic>`
    );
  }

  return (
    `<p:sp>` +
    `<p:nvSpPr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>${placeholderTag(shape)}</p:nvSpPr>` +
    `${shape.noXfrm === true ? '<p:spPr/>' : `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>`}` +
    textBody(shape) +
    `</p:sp>`
  );
}

function oMathXml(runs: readonly string[]): string {
  const rs = runs.map((run) => `<m:r><m:t>${esc(run)}</m:t></m:r>`).join('');
  return `<m:oMath>${rs}</m:oMath>`;
}

/**
 * mc:AlternateContent：Choice 里放含 m:oMath 的 p:sp（真实 PowerPoint 用 a14:m 包一层），
 * Fallback 里放同一形状 id 的 p:pic —— 解析端必须在 Choice 无可读内容时才回退。
 */
function alternateXml(shape: ShapeSpec): string {
  const name = esc(shape.name ?? `Alt${shape.id}`);
  const xfrm = xfrmXml(shape);
  const math = shape.choiceMathXml ?? (shape.choiceMath ?? []).map(oMathXml);
  const mathBody =
    math.length === 0
      ? ''
      : shape.mathPara === true
        ? `<a:p><a14:m><m:oMathPara>${math.join('')}</m:oMathPara></a14:m></a:p>`
        : math.map((omath) => `<a:p><a14:m>${omath}</a14:m></a:p>`).join('');
  const paras = (shape.choiceParagraphs ?? [])
    .map((p) => `<a:p><a:r><a:rPr lang="zh-CN" dirty="0"/><a:t>${esc(p)}</a:t></a:r></a:p>`)
    .join('');

  const choice =
    `<mc:Choice Requires="m">` +
    `<p:sp>` +
    `<p:nvSpPr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr/></p:nvSpPr>` +
    `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/>${paras}${mathBody}</p:txBody>` +
    `</p:sp>` +
    `</mc:Choice>`;

  const fallback =
    shape.fallback === 'image'
      ? `<mc:Fallback>` +
        `<p:pic>` +
        `<p:nvPicPr><p:cNvPr id="${shape.id}" name="${name}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
        `<p:blipFill><a:blip r:embed="${rId(2)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
        `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
        `</p:pic>` +
        `</mc:Fallback>`
      : '';

  return (
    `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ` +
    `xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" ` +
    `xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main">` +
    choice +
    fallback +
    `</mc:AlternateContent>`
  );
}

function slideXml(slide: SlideSpec): string {
  const shapes = slide.shapes.map(shapeXml).join('');
  const show = slide.hidden === true ? ' show="0"' : '';
  return (
    XML_DECL +
    `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
    `xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"${show}>` +
    `<p:cSld><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>` +
    `<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    shapes +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

function notesXml(slide: SlideSpec): string {
  const sldNum =
    slide.notesSlideNumber === true
      ? `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Slide Number Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>` +
        `<p:nvPr><p:ph type="sldNum" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr/>` +
        `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{00000000-0000-0000-0000-000000000000}" type="slidenum"><a:t>7</a:t></a:fld></a:p></p:txBody></p:sp>`
      : '';
  return (
    XML_DECL +
    `<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
    `<p:cSld><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr/>` +
    sldNum +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>` +
    `<p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-CN" dirty="0"/>` +
    `<a:t>${esc(slide.notes ?? '')}</a:t></a:r></a:p></p:txBody></p:sp>` +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`
  );
}

const SLIDE_RELS = (
  slideFileIndex: number,
  withImage: boolean,
  withNotes: boolean,
  chartIds: readonly number[],
): string => {
  const parts = [
    `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
  ];
  if (withImage) {
    parts.push(
      `<Relationship Id="${rId(2)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>`,
    );
  }
  if (withNotes) {
    parts.push(
      `<Relationship Id="${rId(3)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${slideFileIndex}.xml"/>`,
    );
  }
  for (const id of chartIds) {
    parts.push(
      `<Relationship Id="${rId(100 + id)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${slideFileIndex}-${id}.xml"/>`,
    );
  }
  return (
    XML_DECL +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${parts.join('')}</Relationships>`
  );
};

/**
 * 备注页的反向关系必须指向**本页**的 slide。
 * 写死成 slide1 会让所有备注页都挂到第一页——FR-02 要求备注 100% 收录且归属正确。
 */
const notesRels = (slideFileIndex: number): string =>
  XML_DECL +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${slideFileIndex}.xml"/>` +
  `<Relationship Id="${rId(2)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>` +
  `</Relationships>`;

const SLIDE_LAYOUT =
  XML_DECL +
  `<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
  `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="titleOnly" preserve="1">` +
  `<p:cSld name="Title Only"><p:spTree>` +
  `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>` +
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>` +
  `<p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>` +
  `<p:spPr><a:xfrm><a:off x="838200" y="365125"/><a:ext cx="10515600" cy="1325563"/></a:xfrm>` +
  `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
  `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="zh-CN"/></a:p></p:txBody></p:sp>` +
  `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

const SLIDE_LAYOUT_RELS =
  XML_DECL +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>` +
  `</Relationships>`;

const SLIDE_MASTER =
  XML_DECL +
  `<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
  `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
  `<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>` +
  `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>` +
  `</p:spTree></p:cSld>` +
  `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" ` +
  `accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
  `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="${rId(1)}"/></p:sldLayoutIdLst>` +
  `<p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle>` +
  `<p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle>` +
  `<p:otherStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;

const SLIDE_MASTER_RELS =
  XML_DECL +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
  `<Relationship Id="${rId(2)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>` +
  `</Relationships>`;

const NOTES_MASTER =
  XML_DECL +
  `<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
  `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
  `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
  `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
  `<p:grpSpPr/></p:spTree></p:cSld>` +
  `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" ` +
  `accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
  `<p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle></p:notesMaster>`;

const NOTES_MASTER_RELS =
  XML_DECL +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>` +
  `</Relationships>`;

const THEME =
  XML_DECL +
  `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="ExamGraph">` +
  `<a:themeElements>` +
  `<a:clrScheme name="ExamGraph"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
  `<a:dk2><a:srgbClr val="1F2933"/></a:dk2><a:lt2><a:srgbClr val="F5F7FA"/></a:lt2>` +
  `<a:accent1><a:srgbClr val="2563EB"/></a:accent1><a:accent2><a:srgbClr val="059669"/></a:accent2>` +
  `<a:accent3><a:srgbClr val="D97706"/></a:accent3><a:accent4><a:srgbClr val="DC2626"/></a:accent4>` +
  `<a:accent5><a:srgbClr val="7C3AED"/></a:accent5><a:accent6><a:srgbClr val="0891B2"/></a:accent6>` +
  `<a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink></a:clrScheme>` +
  `<a:fontScheme name="ExamGraph"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
  `<a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
  `<a:fmtScheme name="ExamGraph">` +
  `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
  `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
  `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
  `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
  `</a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const ROOT_RELS =
  XML_DECL +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
  `<Relationship Id="${rId(2)}" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
  `<Relationship Id="${rId(3)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
  `</Relationships>`;

/** docProps/app.xml：PARSE-02 用它交叉校验幻灯片总数（<Slides> 含隐藏页） */
const APP_PROPS = (slides: number): string =>
  XML_DECL +
  `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ` +
  `xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
  `<Application>ExamGraph Fixture Builder</Application><Slides>${slides}</Slides>` +
  `</Properties>`;

const CORE_PROPS = (title: string): string =>
  XML_DECL +
  `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
  `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
  `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
  `<dc:title>${esc(title)}</dc:title><dc:creator>ExamGraph Fixture Builder</dc:creator>` +
  `<cp:lastModifiedBy>ExamGraph Fixture Builder</cp:lastModifiedBy>` +
  `</cp:coreProperties>`;

/** 1×1 透明 PNG：让 image 形状的 blip 引用不至于悬空 */
const TINY_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function hasImage(slide: SlideSpec): boolean {
  const walk = (list: ShapeSpec[]): boolean =>
    list.some(
      (s) =>
        s.kind === 'image' ||
        (s.kind === 'alternate' && s.fallback === 'image') ||
        (s.children !== undefined && walk(s.children)),
    );
  return walk(slide.shapes);
}

function collectCharts(shapes: ShapeSpec[], out: ShapeSpec[] = []): ShapeSpec[] {
  for (const s of shapes) {
    if (s.kind === 'chart') out.push(s);
    if (s.children !== undefined) collectCharts(s.children, out);
  }
  return out;
}

function chartPartXml(shape: ShapeSpec): string {
  const categories = shape.chart?.categories ?? [];
  const series = shape.chart?.series ?? [];
  const serXml = series
    .map(
      (name, i) =>
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
        `<c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>${esc(name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>` +
        `<c:cat><c:strRef><c:strCache>${categories
          .map((c, ci) => `<c:pt idx="${ci}"><c:v>${esc(c)}</c:v></c:pt>`)
          .join('')}</c:strCache></c:strRef></c:cat></c:ser>`,
    )
    .join('');
  return (
    XML_DECL +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
    `<c:chart><c:plotArea><c:barChart><c:barDir val="col"/>${serXml}</c:barChart></c:plotArea>` +
    `<c:plotVisOnly val="1"/></c:chart></c:chartSpace>`
  );
}

/**
 * 构建一个最小但结构完整的 PPTX。
 * 输出字节完全由 spec 决定（无时间戳、无随机），可做 golden 断言。
 */
export function buildPptx(spec: PptxSpec): Uint8Array {
  const w = spec.slideWidthEmu ?? SLIDE_W_EMU;
  const h = spec.slideHeightEmu ?? SLIDE_H_EMU;
  const title = spec.title ?? 'ExamGraph 合成夹具';

  const files: Record<string, Uint8Array> = {};
  const put = (path: string, content: string | Uint8Array): void => {
    files[path] = typeof content === 'string' ? strToU8(content) : content;
  };

  // ---- slides（按 fileIndex 命名，与 order 无关） ----
  let anyImage = false;
  let anyNotes = false;
  const chartParts: string[] = [];
  for (const slide of spec.slides) {
    const img = hasImage(slide);
    const notes = slide.notes !== undefined;
    const charts = collectCharts(slide.shapes);
    anyImage ||= img;
    anyNotes ||= notes;
    put(`ppt/slides/slide${slide.fileIndex}.xml`, slideXml(slide));
    put(
      `ppt/slides/_rels/slide${slide.fileIndex}.xml.rels`,
      SLIDE_RELS(slide.fileIndex, img, notes, charts.map((c) => c.id)),
    );
    for (const chart of charts) {
      const path = `ppt/charts/chart${slide.fileIndex}-${chart.id}.xml`;
      put(path, chartPartXml(chart));
      chartParts.push(path);
    }
    if (notes) {
      put(`ppt/notesSlides/notesSlide${slide.fileIndex}.xml`, notesXml(slide));
      put(
        `ppt/notesSlides/_rels/notesSlide${slide.fileIndex}.xml.rels`,
        notesRels(slide.fileIndex),
      );
    }
  }
  if (anyImage) put('ppt/media/image1.png', TINY_PNG);

  // ---- presentation.xml：sldIdLst 按 order 排，rId 与 fileIndex 绑定 ----
  // rId 分配：rId1 = slideMaster，rId2.. = 各 slide（按 order 顺序分配，制造"文件名乱序"）
  const slideRIds = new Map<number, string>();
  spec.order.forEach((fileIndex, i) => slideRIds.set(fileIndex, rId(i + 2)));

  const sldIdLst = spec.order
    .map((fileIndex, i) => `<p:sldId id="${256 + i}" r:id="${slideRIds.get(fileIndex) ?? ''}"/>`)
    .join('');

  put(
    'ppt/presentation.xml',
    XML_DECL +
      `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
      `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">` +
      `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="${rId(1)}"/></p:sldMasterIdLst>` +
      `<p:sldIdLst>${sldIdLst}</p:sldIdLst>` +
      `<p:sldSz cx="${w}" cy="${h}"/><p:notesSz cx="${h}" cy="${w}"/>` +
      `</p:presentation>`,
  );

  const presRels = [
    `<Relationship Id="${rId(1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
    ...spec.order.map(
      (fileIndex) =>
        `<Relationship Id="${slideRIds.get(fileIndex) ?? ''}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${fileIndex}.xml"/>`,
    ),
    `<Relationship Id="${rId(900)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`,
  ];
  if (anyNotes) {
    presRels.push(
      `<Relationship Id="${rId(901)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>`,
    );
  }
  put(
    'ppt/_rels/presentation.xml.rels',
    XML_DECL +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join('')}</Relationships>`,
  );

  // ---- 固定骨架 ----
  put('ppt/slideLayouts/slideLayout1.xml', SLIDE_LAYOUT);
  put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', SLIDE_LAYOUT_RELS);
  put('ppt/slideMasters/slideMaster1.xml', SLIDE_MASTER);
  put('ppt/slideMasters/_rels/slideMaster1.xml.rels', SLIDE_MASTER_RELS);
  put('ppt/theme/theme1.xml', THEME);
  if (anyNotes) {
    put('ppt/notesMasters/notesMaster1.xml', NOTES_MASTER);
    put('ppt/notesMasters/_rels/notesMaster1.xml.rels', NOTES_MASTER_RELS);
  }
  put('_rels/.rels', ROOT_RELS);
  put('docProps/core.xml', CORE_PROPS(title));
  put('docProps/app.xml', APP_PROPS(spec.slides.length));

  // ---- [Content_Types].xml ----
  const overrides = [
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
    `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`,
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`,
    ...spec.slides.map(
      (s) =>
        `<Override PartName="/ppt/slides/slide${s.fileIndex}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    ),
    ...spec.slides
      .filter((s) => s.notes !== undefined)
      .map(
        (s) =>
          `<Override PartName="/ppt/notesSlides/notesSlide${s.fileIndex}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`,
      ),
    ...chartParts.map(
      (p) =>
        `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
    ),
  ];
  if (anyNotes) {
    overrides.push(
      `<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>`,
    );
  }
  put(
    '[Content_Types].xml',
    XML_DECL +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Default Extension="png" ContentType="image/png"/>` +
      overrides.join('') +
      `</Types>`,
  );

  // 固定压缩级别与时间戳，保证字节可复现。
  // ZIP 的 DOS 时间戳合法范围是 1980–2099，new Date(0)（1970）会被 fflate 拒绝。
  return zipSync(files, { level: 6, mtime: FIXED_MTIME });
}

/**
 * 常用形状的简写构造器，避免夹具里反复写 EMU 数字。
 * 页宽 12192000、页高 6858000（16:9）。
 */
export const shapes = {
  title(id: number, text: string, fontSizePt = 40): ShapeSpec {
    return {
      id,
      name: `Title ${id}`,
      kind: 'text',
      placeholder: 'title',
      x: 838200,
      y: 365125,
      cx: 10515600,
      cy: 1325563,
      paragraphs: [text],
      fontSizePt,
    };
  },
  body(id: number, paragraphs: string[], fontSizePt = 20): ShapeSpec {
    return {
      id,
      name: `Body ${id}`,
      kind: 'text',
      placeholder: 'body',
      x: 838200,
      y: 1825625,
      cx: 10515600,
      cy: 4351338,
      paragraphs,
      fontSizePt,
    };
  },
  textBox(id: number, text: string, x: number, y: number, fontSizePt = 18): ShapeSpec {
    return {
      id,
      name: `TextBox ${id}`,
      kind: 'text',
      placeholder: null,
      x,
      y,
      cx: 4000000,
      cy: 800000,
      paragraphs: [text],
      fontSizePt,
    };
  },
  table(id: number, rows: string[][], x = 838200, y = 2000000): ShapeSpec {
    return { id, name: `Table ${id}`, kind: 'table', x, y, cx: 10515600, cy: 2500000, rows };
  },
  image(id: number, x: number, y: number, cx = 3000000, cy = 2000000): ShapeSpec {
    return { id, name: `Picture ${id}`, kind: 'image', x, y, cx, cy };
  },
  group(id: number, children: ShapeSpec[], x = 0, y = 0): ShapeSpec {
    return {
      id,
      name: `Group ${id}`,
      kind: 'group',
      x,
      y,
      cx: SLIDE_W_EMU,
      cy: SLIDE_H_EMU,
      children,
    };
  },
  chart(id: number, categories: string[], series: string[], x = 838200, y = 2500000): ShapeSpec {
    return {
      id,
      name: `Chart ${id}`,
      kind: 'chart',
      x,
      y,
      cx: 8000000,
      cy: 3000000,
      chart: { categories, series },
    };
  },
  diagram(id: number, x = 838200, y = 2500000): ShapeSpec {
    return { id, name: `Diagram ${id}`, kind: 'diagram', x, y, cx: 6000000, cy: 3000000 };
  },
} as const;
