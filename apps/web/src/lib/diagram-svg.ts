/**
 * WEB-13 浏览器端图表几何与导出工具（纯前端无 Node API、无 elkjs）。
 *
 * - 严格按服务端 `spec.layout.nodes` 坐标计算连线与边标签药丸位置（含前向跨层绕行、
 *   `sameCol` 同列宽节点排除、`maxBottomInHorizontalSpan` 避让与标签碰撞化解）；
 * - 导出独立 SVG 兜底与 ≥ 2x 分辨率 PNG 栅格化。
 */
import type { DiagramEdge, DiagramNode, DiagramSpec, Evidence, LayoutBox } from '@examgraph/schema';

export interface DiagramAnchorInfo {
  hits: number | null;
  total: number | null;
}

export interface DiagramCanvasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderedEdgeGeom {
  key: string;
  index: number;
  from: string;
  to: string;
  label?: string;
  style: DiagramEdge['style'];
  arrow: DiagramEdge['arrow'];
  pathD: string;
  labelRect?: DiagramCanvasRect;
  labelCx?: number;
  labelCy?: number;
}

export interface DiagramCanvasGeometry {
  width: number;
  height: number;
  minX: number;
  minY: number;
  edges: RenderedEdgeGeom[];
}

const FONT_STACK = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif";
const PADDING_RIGHT = 32;
const PADDING_BOTTOM = 36;

export function escapeXml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

function charWidth(ch: string): number {
  return ch.charCodeAt(0) > 0xff ? 13 : 7.8;
}

function textWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += charWidth(ch);
  return w;
}

export function wrapText(text: string, maxWidthPx: number): string[] {
  const safeMax = Math.max(48, maxWidthPx);
  const lines: string[] = [];

  for (const rawParagraph of text.split('\n')) {
    const tokens = rawParagraph.match(/[A-Za-z0-9._:/-]+|\s+|[^\sA-Za-z0-9._:/-]/gu) ?? [];
    let current = '';
    let currentWidth = 0;

    for (const token of tokens) {
      if (/^\s+$/u.test(token)) {
        if (current === '') continue;
        const spaceW = charWidth(' ');
        if (currentWidth + spaceW <= safeMax) {
          current += ' ';
          currentWidth += spaceW;
        } else {
          lines.push(current.trimEnd());
          current = '';
          currentWidth = 0;
        }
        continue;
      }
      const tw = textWidth(token);
      if (current !== '' && currentWidth + tw > safeMax) {
        lines.push(current.trimEnd());
        current = '';
        currentWidth = 0;
      }
      if (tw <= safeMax) {
        current += token;
        currentWidth += tw;
      } else {
        for (const ch of token) {
          const cw = charWidth(ch);
          if (current !== '' && currentWidth + cw > safeMax) {
            lines.push(current.trimEnd());
            current = ch;
            currentWidth = cw;
          } else {
            current += ch;
            currentWidth += cw;
          }
        }
      }
    }
    if (current.trim() !== '' || lines.length === 0) lines.push(current.trimEnd());
  }
  return lines.length > 0 ? lines : [''];
}

function rectsOverlap(a: DiagramCanvasRect, b: DiagramCanvasRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function cubicMid(p0: number, p1: number, p2: number, p3: number): number {
  return 0.125 * p0 + 0.375 * p1 + 0.375 * p2 + 0.125 * p3;
}

function resolveLabelRect(
  cx: number,
  cy: number,
  estW: number,
  estH: number,
  occupied: readonly DiagramCanvasRect[],
): DiagramCanvasRect {
  const base: DiagramCanvasRect = { x: cx - estW / 2, y: cy - estH / 2, w: estW, h: estH };
  const offsets = [0, -24, 24, -48, 48, -72, 72, 96, 120];
  for (const dy of offsets) {
    const candidate: DiagramCanvasRect = { x: base.x, y: base.y + dy, w: base.w, h: base.h };
    if (occupied.every((rect) => !rectsOverlap(candidate, rect))) return candidate;
  }
  for (let dy = 144; dy < 600; dy += 24) {
    const candidate: DiagramCanvasRect = { x: base.x, y: base.y + dy, w: base.w, h: base.h };
    if (occupied.every((rect) => !rectsOverlap(candidate, rect))) return candidate;
  }
  return base;
}

function maxBottomInHorizontalSpan(
  boxes: Readonly<Record<string, LayoutBox>>,
  excludeA: string,
  excludeB: string,
  leftX: number,
  rightX: number,
): number {
  const spanL = Math.min(leftX, rightX) - 10;
  const spanR = Math.max(leftX, rightX) + 10;
  let maxB = 0;
  for (const [id, box] of Object.entries(boxes)) {
    if (id === excludeA || id === excludeB) continue;
    if (box.x + box.w > spanL && box.x < spanR) {
      maxB = Math.max(maxB, box.y + box.h);
    }
  }
  return maxB;
}

/** 根据 `spec.layout.nodes` 计算交互画布的 SVG 边路径、药丸位置与总尺寸。 */
export function buildDiagramCanvasGeometry(spec: DiagramSpec): DiagramCanvasGeometry {
  const boxes = spec.layout?.nodes ?? {};
  const nodeMap = new Map<string, DiagramNode>(spec.nodes.map((n) => [n.id, n]));
  const occupied: DiagramCanvasRect[] = [];
  let maxX = 480;
  let maxY = 160;
  const minX = 0;
  let minY = 0;

  for (const node of spec.nodes) {
    const b = boxes[node.id];
    if (b === undefined) continue;
    occupied.push({ x: b.x - 4, y: b.y - 4, w: b.w + 8, h: b.h + 8 });
    maxX = Math.max(maxX, b.x + b.w + PADDING_RIGHT);
    maxY = Math.max(maxY, b.y + b.h + PADDING_BOTTOM);
    minY = Math.min(minY, b.y - 16);
  }

  let detourLane = 0;
  const edges: RenderedEdgeGeom[] = [];

  if (spec.kind !== 'compare') {
    for (let index = 0; index < spec.edges.length; index += 1) {
      const edge = spec.edges[index]!;
      const fromBox = boxes[edge.from];
      const toBox = boxes[edge.to];
      if (fromBox === undefined || toBox === undefined) continue;

      let d: string;
      let labelCx: number;
      let labelCy: number;

      if (edge.from === edge.to) {
        const isDiamond = nodeMap.get(edge.from)?.shape === 'diamond';
        const cx = fromBox.x + fromBox.w / 2;
        const cy = fromBox.y + fromBox.h / 2;
        const sx = isDiamond ? cx - fromBox.w * 0.14 : fromBox.x + fromBox.w * 0.3;
        const ex = isDiamond ? cx + fromBox.w * 0.14 : fromBox.x + fromBox.w * 0.7;
        const attachY = isDiamond ? cy - fromBox.h * 0.36 : fromBox.y;
        const cpY = attachY - 44;
        d = `M ${sx} ${attachY} C ${sx - 18} ${cpY}, ${ex + 18} ${cpY}, ${ex} ${attachY}`;
        labelCx = cx;
        labelCy = cubicMid(attachY, cpY, cpY, attachY);
        minY = Math.min(minY, cpY - 18);
      } else {
        const fcx = fromBox.x + fromBox.w / 2;
        const fcy = fromBox.y + fromBox.h / 2;
        const tcx = toBox.x + toBox.w / 2;
        const tcy = toBox.y + toBox.h / 2;

        if (tcx >= fcx) {
          const sx = fromBox.x + fromBox.w;
          const sy = fcy;
          const ex = toBox.x;
          const ey = tcy;
          const bandTop = Math.min(sy, ey) - 10;
          const bandBottom = Math.max(sy, ey) + 10;
          const sameCol = (b: LayoutBox, cx: number): boolean => Math.abs(b.x + b.w / 2 - cx) <= 2;

          let blocked = false;
          for (const [id, box] of Object.entries(boxes)) {
            if (id === edge.from || id === edge.to) continue;
            if (sameCol(box, fcx) || sameCol(box, tcx)) continue;
            if (box.x + box.w > sx + 2 && box.x < ex - 2 && box.y < bandBottom && box.y + box.h > bandTop) {
              blocked = true;
              break;
            }
          }

          if (blocked) {
            const lane = detourLane;
            detourLane += 1;
            const bsx = fcx;
            const bsy = fromBox.y + fromBox.h;
            const bex = tcx;
            const bey = toBox.y + toBox.h;
            const maxSpanBottom = Math.max(bsy, bey, maxBottomInHorizontalSpan(boxes, edge.from, edge.to, bsx, bex));
            const drop = maxSpanBottom + 36 + lane * 34;
            d = `M ${bsx} ${bsy} C ${bsx} ${drop}, ${bex} ${drop}, ${bex} ${bey}`;
            labelCx = (bsx + bex) / 2;
            labelCy = cubicMid(bsy, drop, drop, bey);
            maxY = Math.max(maxY, drop + 28, labelCy + 24);
          } else {
            const midX = (sx + ex) / 2;
            d = `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ey}, ${ex} ${ey}`;
            labelCx = midX;
            labelCy = cubicMid(sy, sy, ey, ey) - 12;
          }
        } else {
          const lane = detourLane;
          detourLane += 1;
          const sx = fcx;
          const sy = fromBox.y + fromBox.h;
          const ex = tcx;
          const ey = toBox.y + toBox.h;
          const maxSpanBottom = Math.max(sy, ey, maxBottomInHorizontalSpan(boxes, edge.from, edge.to, sx, ex));
          const drop = maxSpanBottom + 46 + lane * 34;
          d = `M ${sx} ${sy} C ${sx} ${drop}, ${ex} ${drop}, ${ex} ${ey}`;
          labelCx = (sx + ex) / 2;
          labelCy = cubicMid(sy, drop, drop, ey);
          maxY = Math.max(maxY, drop + 28, labelCy + 24);
        }
      }

      let labelRect: DiagramCanvasRect | undefined;
      if (edge.label !== undefined && edge.label.trim() !== '') {
        const estW = Math.max(28, textWidth(edge.label) + 14);
        const estH = 20;
        labelRect = resolveLabelRect(labelCx, labelCy, estW, estH, occupied);
        occupied.push({ x: labelRect.x - 3, y: labelRect.y - 2, w: labelRect.w + 6, h: labelRect.h + 4 });
        maxY = Math.max(maxY, labelRect.y + labelRect.h + 16);
        minY = Math.min(minY, labelRect.y - 8);
      }

      edges.push({
        key: `${edge.from}->${edge.to}#${index}`,
        index,
        from: edge.from,
        to: edge.to,
        ...(edge.label === undefined ? {} : { label: edge.label }),
        style: edge.style,
        arrow: edge.arrow,
        pathD: d,
        ...(labelRect === undefined
          ? {}
          : {
              labelRect,
              labelCx: labelRect.x + labelRect.w / 2,
              labelCy: labelRect.y + labelRect.h / 2,
            }),
      });
    }
  }

  return {
    width: Math.max(520, Math.ceil(maxX)),
    height: Math.max(180, Math.ceil(maxY - Math.min(0, minY))),
    minX,
    minY: Math.min(0, Math.floor(minY)),
    edges,
  };
}

export function formatEvidencePageRange(evidence: readonly Evidence[]): string {
  if (evidence.length === 0) return '课件原文';
  const pages = [...new Set(evidence.map((ev) => ev.page))].sort((a, b) => a - b);
  const first = pages[0]!;
  const last = pages[pages.length - 1]!;
  if (first === last) return `课件第 ${first} 页`;
  return `课件第 ${first}–${last} 页`;
}

export function formatHonestAttribution(
  spec: DiagramSpec,
  anchor: DiagramAnchorInfo,
): string {
  const pageText = formatEvidencePageRange(spec.evidence);
  if (spec.status === 'degraded') {
    return `本图由 AI 基于${pageText}生成 · 部分内容未能在原文中找到依据，已退化为文字版`;
  }
  if (anchor.total === 0) {
    return `本图由 AI 基于${pageText}生成，锚定不适用`;
  }
  if (anchor.hits !== null && anchor.total !== null) {
    return `本图由 AI 基于${pageText}生成，已校验 ${anchor.hits}/${anchor.total} 个标签可对应原文`;
  }
  return `本图由 AI 基于${pageText}生成，请结合原页依据核对`;
}

/** 浏览器端兜底：将 DiagramSpec 序列化为自包含独立 SVG（供无服务端 SVG 或本地测试导出）。 */
export function serializeDiagramSvg(
  spec: DiagramSpec,
  anchor: DiagramAnchorInfo = { hits: null, total: null },
): string {
  const geom = buildDiagramCanvasGeometry(spec);
  const boxes = spec.layout?.nodes ?? {};
  const offsetY = 76 - geom.minY;
  const totalWidth = geom.width;
  const totalHeight = geom.height + 76 + 44;

  const captionLines = wrapText(spec.caption, totalWidth - 48);
  const captionSvg = captionLines
    .map((line, i) => `<tspan x="24" y="${46 + i * 16}">${escapeXml(line)}</tspan>`)
    .join('');

  const pathsSvg = geom.edges
    .map((edge) => {
      const dash = edge.style === 'dashed' ? ' stroke-dasharray="6 4"' : '';
      const markerEnd = edge.arrow === 'normal' || edge.arrow === 'both' ? ' marker-end="url(#eg-arrow)"' : '';
      const markerStart = edge.arrow === 'both' ? ' marker-start="url(#eg-arrow-start)"' : '';
      return `<path d="${edge.pathD}" fill="none" stroke="#334155" stroke-width="1.5"${dash}${markerEnd}${markerStart} transform="translate(0 ${offsetY})" />`;
    })
    .join('');

  const labelsSvg = geom.edges
    .map((edge) => {
      if (edge.label === undefined || edge.labelRect === undefined || edge.labelCx === undefined || edge.labelCy === undefined) {
        return '';
      }
      const r = edge.labelRect;
      return (
        `<g transform="translate(0 ${offsetY})">` +
        `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9" />` +
        `<text x="${edge.labelCx}" y="${edge.labelCy}" text-anchor="middle" dominant-baseline="central" font-family="${FONT_STACK}" font-size="11.5" fill="#1e293b">${escapeXml(edge.label)}</text>` +
        `</g>`
      );
    })
    .join('');

  const nodesSvg = spec.nodes
    .map((node, idx) => {
      const box = boxes[node.id] ?? { x: 24 + (idx % 4) * 180, y: 24 + Math.floor(idx / 4) * 76, w: 160, h: 52 };
      const x = box.x;
      const y = box.y + offsetY;
      const cx = x + box.w / 2;
      const cy = y + box.h / 2;
      const fill = node.shape === 'note' ? '#fefce8' : node.shape === 'diamond' ? '#eff6ff' : node.shape === 'circle' ? '#ecfdf5' : '#f8fafc';
      const stroke = node.shape === 'note' ? '#ca8a04' : node.shape === 'diamond' ? '#1d4ed8' : node.shape === 'circle' ? '#047857' : '#334155';
      const lines = wrapText(node.label, node.shape === 'diamond' ? box.w * 0.56 : box.w - 18);
      const lineH = 17;
      const startY = cy - ((lines.length - 1) * lineH) / 2;
      let shapeSvg: string;
      if (node.shape === 'diamond') {
        shapeSvg = `<polygon points="${cx},${y} ${x + box.w},${cy} ${cx},${y + box.h} ${x},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />`;
      } else if (node.shape === 'circle') {
        shapeSvg = `<ellipse cx="${cx}" cy="${cy}" rx="${box.w / 2}" ry="${box.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />`;
      } else if (node.shape === 'note') {
        const fold = 12;
        shapeSvg = `<path d="M ${x} ${y} H ${x + box.w - fold} L ${x + box.w} ${y + fold} V ${y + box.h} H ${x} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.4" />`;
      } else {
        shapeSvg = `<rect x="${x}" y="${y}" width="${box.w}" height="${box.h}" rx="8" ry="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />`;
      }
      const tspans = lines
        .map((line, i) => `<tspan x="${cx}" y="${Math.round(startY + i * lineH)}" dominant-baseline="central">${escapeXml(line)}</tspan>`)
        .join('');
      return `<g>${shapeSvg}<text text-anchor="middle" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="#0f172a">${tspans}</text></g>`;
    })
    .join('');

  const footer = formatHonestAttribution(spec, anchor);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" role="img" aria-label="${escapeXml(spec.title)}">`,
    '<defs>',
    '<marker id="eg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" /></marker>',
    '<marker id="eg-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M 10 1 L 0 5 L 10 9 z" fill="#334155" /></marker>',
    '</defs>',
    `<rect x="0" y="0" width="${totalWidth}" height="${totalHeight}" fill="#ffffff" />`,
    `<text x="24" y="28" font-family="${FONT_STACK}" font-size="17" font-weight="700" fill="#0f172a">${escapeXml(spec.title)}</text>`,
    `<text font-family="${FONT_STACK}" font-size="12.5" fill="#475469">${captionSvg}</text>`,
    pathsSvg,
    nodesSvg,
    labelsSvg,
    `<line x1="24" y1="${totalHeight - 30}" x2="${totalWidth - 24}" y2="${totalHeight - 30}" stroke="#e2e8f0" stroke-width="1" />`,
    `<text x="24" y="${totalHeight - 14}" font-family="${FONT_STACK}" font-size="11.5" fill="#475469">${escapeXml(footer)}</text>`,
    '</svg>',
  ].join('\n');
}

function parseSvgDimensions(svgText: string): { width: number; height: number } {
  const vb = /viewBox="\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*"/u.exec(svgText);
  if (vb?.[1] !== undefined && vb[2] !== undefined) {
    return { width: Math.max(1, Number(vb[1])), height: Math.max(1, Number(vb[2])) };
  }
  const w = /width="([\d.]+)"/u.exec(svgText);
  const h = /height="([\d.]+)"/u.exec(svgText);
  return {
    width: Math.max(1, Number(w?.[1] ?? 800)),
    height: Math.max(1, Number(h?.[1] ?? 400)),
  };
}

/** 将独立 SVG 栅格化为 ≥ 2x PNG（AC4），白底高清不模糊。 */
export async function rasterizeSvgToPng(
  svgText: string,
  minScale = 2,
): Promise<{ blob: Blob; width: number; height: number; scale: number }> {
  const scale = Math.max(2, minScale, typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2);
  const base = parseSvgDimensions(svgText);
  const outW = Math.round(base.width * scale);
  const outH = Math.round(base.height * scale);

  if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // 忽略字体就绪检测失败
    }
  }

  const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('SVG_RASTERIZE_FAILED'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('CANVAS_CONTEXT_UNAVAILABLE');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result === null) reject(new Error('PNG_ENCODE_FAILED'));
        else resolve(result);
      }, 'image/png');
    });
    return { blob, width: outW, height: outH, scale };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
