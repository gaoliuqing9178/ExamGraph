/**
 * AGENT-09 —— DiagramSpec 独立 SVG 导出（§5.10、AC4、D9-4/D9-6）。
 *
 * - 严格复用 `spec.layout.nodes` 坐标（缺 layout 直接抛错 `DIAGRAM_LAYOUT_MISSING`）；
 * - 全部动态文本做 XML 转义，防止 SVG 损坏或 XSS；
 * - 自包含样式与中文字体栈，图外浏览器直接打开不丢文字；
 * - 支持 `rect` / `diamond` / `circle` / `note` 四形状、实/虚线、单/双/无箭头、自环与回边曲线、
 *   以及 `compare` / `degraded` 表格视图和 D9 锚定计数标注（`total=0` 显「锚定不适用」）。
 */
import type { DiagramEdge, DiagramNode, DiagramSpec, LayoutBox } from '@examgraph/schema';

export interface DiagramSvgAnchorStats {
  hits: number;
  total: number;
  rate: number;
}

export interface RenderDiagramSvgOptions {
  anchor?: DiagramSvgAnchorStats;
}

const FONT_STACK = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', system-ui, sans-serif";

function escapeXml(value: string): string {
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

/** 按单词边界优先折行（避免切断英文词），CJK 字符与超长单词按字符折行。 */
function wrapText(text: string, maxWidthPx: number): string[] {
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

function renderCenteredLines(
  cx: number,
  cy: number,
  lines: readonly string[],
  fontSize: number,
  fill: string,
  fontWeight = '500',
): string {
  const lineH = Math.round(fontSize * 1.35);
  const startY = cy - ((lines.length - 1) * lineH) / 2;
  const tspans = lines
    .map(
      (line, index) =>
        `<tspan x="${cx}" y="${Math.round(startY + index * lineH)}" dominant-baseline="central">${escapeXml(line)}</tspan>`,
    )
    .join('');
  return `<text text-anchor="middle" font-family="${FONT_STACK}" font-size="${fontSize}" font-weight="${fontWeight}" fill="${fill}">${tspans}</text>`;
}

function formatFooterText(spec: DiagramSpec, anchor?: DiagramSvgAnchorStats): string {
  if (spec.status === 'degraded') {
    return 'AI 生成图表 · 校验未通过，已降级为步骤与原文依据对比表';
  }
  if (anchor === undefined) return 'AI 生成图表 · 请结合原页依据核对';
  if (anchor.total === 0) return 'AI 生成图表 · 锚定不适用（全部标签均为连接词）';
  return `AI 生成图表 · 已校验 ${anchor.hits}/${anchor.total} 个标签可对应原文`;
}

function renderShape(node: DiagramNode, box: LayoutBox, offsetY: number): string {
  const x = box.x;
  const y = box.y + offsetY;
  const { w, h } = box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const isDegraded = node.shape === 'note';
  const fill = isDegraded ? '#fefce8' : node.shape === 'diamond' ? '#eff6ff' : node.shape === 'circle' ? '#ecfdf5' : '#f8fafc';
  const stroke = isDegraded ? '#ca8a04' : node.shape === 'diamond' ? '#1d4ed8' : node.shape === 'circle' ? '#047857' : '#334155';
  const lines = wrapText(node.label, node.shape === 'diamond' ? w * 0.56 : w - 18);

  let geom: string;
  switch (node.shape) {
    case 'diamond': {
      const pts = `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
      geom = `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />`;
      break;
    }
    case 'circle': {
      geom = `<ellipse cx="${cx}" cy="${cy}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />`;
      break;
    }
    case 'note': {
      const fold = 12;
      const d = `M ${x} ${y} H ${x + w - fold} L ${x + w} ${y + fold} V ${y + h} H ${x} Z`;
      const foldPath = `M ${x + w - fold} ${y} V ${y + fold} H ${x + w}`;
      geom = `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="1.4" /><path d="${foldPath}" fill="none" stroke="${stroke}" stroke-width="1.2" />`;
      break;
    }
    case 'rect':
    default: {
      geom = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" ry="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />`;
      break;
    }
  }

  return `<g data-node-id="${escapeXml(node.id)}">${geom}${renderCenteredLines(cx, cy, lines, 13, '#0f172a', '600')}</g>`;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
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
  occupied: readonly Rect[],
): Rect {
  const base: Rect = { x: cx - estW / 2, y: cy - estH / 2, w: estW, h: estH };
  const offsets = [0, -24, 24, -48, 48, -72, 72, 96, 120];
  for (const dy of offsets) {
    const candidate: Rect = { x: base.x, y: base.y + dy, w: base.w, h: base.h };
    if (occupied.every((rect) => !rectsOverlap(candidate, rect))) {
      return candidate;
    }
  }
  // 兜底：继续向下避让直到无重叠
  let dy = 144;
  while (dy < 600) {
    const candidate: Rect = { x: base.x, y: base.y + dy, w: base.w, h: base.h };
    if (occupied.every((rect) => !rectsOverlap(candidate, rect))) {
      return candidate;
    }
    dy += 24;
  }
  return base;
}

function maxBottomInHorizontalSpan(
  boxes: Readonly<Record<string, LayoutBox>>,
  offsetY: number,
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
      maxB = Math.max(maxB, box.y + offsetY + box.h);
    }
  }
  return maxB;
}

function renderEdge(
  edge: DiagramEdge,
  nodeMap: ReadonlyMap<string, DiagramNode>,
  boxes: Readonly<Record<string, LayoutBox>>,
  offsetY: number,
  occupied: Rect[],
  detourLaneCounter: { bottom: number },
): { pathSvg: string; labelSvg: string; maxBottomY: number } {
  const fromBox = boxes[edge.from];
  const toBox = boxes[edge.to];
  if (fromBox === undefined || toBox === undefined) {
    return { pathSvg: '', labelSvg: '', maxBottomY: 0 };
  }

  const dash = edge.style === 'dashed' ? ' stroke-dasharray="6 4"' : '';
  const markerEnd = edge.arrow === 'normal' || edge.arrow === 'both' ? ' marker-end="url(#eg-arrow)"' : '';
  const markerStart = edge.arrow === 'both' ? ' marker-start="url(#eg-arrow-start)"' : '';

  let d: string;
  let labelCx: number;
  let labelCy: number;
  let maxBottomY = Math.max(fromBox.y + offsetY + fromBox.h, toBox.y + offsetY + toBox.h);

  if (edge.from === edge.to) {
    const fromNode = nodeMap.get(edge.from);
    const isDiamond = fromNode?.shape === 'diamond';
    const cx = fromBox.x + fromBox.w / 2;
    const cy = fromBox.y + offsetY + fromBox.h / 2;
    const sx = isDiamond ? cx - fromBox.w * 0.14 : fromBox.x + fromBox.w * 0.3;
    const ex = isDiamond ? cx + fromBox.w * 0.14 : fromBox.x + fromBox.w * 0.7;
    const attachY = isDiamond ? cy - fromBox.h * 0.36 : fromBox.y + offsetY;
    const loopH = 44;
    const cpY = attachY - loopH;
    d = `M ${sx} ${attachY} C ${sx - 18} ${cpY}, ${ex + 18} ${cpY}, ${ex} ${attachY}`;
    labelCx = cx;
    labelCy = cubicMid(attachY, cpY, cpY, attachY);
  } else {
    const fcx = fromBox.x + fromBox.w / 2;
    const fcy = fromBox.y + offsetY + fromBox.h / 2;
    const tcx = toBox.x + toBox.w / 2;
    const tcy = toBox.y + offsetY + toBox.h / 2;

    if (tcx >= fcx) {
      const sx = fromBox.x + fromBox.w;
      const sy = fcy;
      const ex = toBox.x;
      const ey = tcy;

      // 检测前向跨层跳跃边是否会穿过中间层级节点（排除与起/终点同列的更宽兄弟节点）
      const bandTop = Math.min(sy, ey) - 10;
      const bandBottom = Math.max(sy, ey) + 10;
      const sameCol = (b: LayoutBox, cx: number): boolean => Math.abs(b.x + b.w / 2 - cx) <= 2;
      const blocking: LayoutBox[] = [];
      for (const [id, box] of Object.entries(boxes)) {
        if (id === edge.from || id === edge.to) continue;
        if (sameCol(box, fcx) || sameCol(box, tcx)) continue;
        const byTop = box.y + offsetY;
        const byBottom = byTop + box.h;
        if (box.x + box.w > sx + 2 && box.x < ex - 2 && byTop < bandBottom && byBottom > bandTop) {
          blocking.push(box);
        }
      }

      if (blocking.length > 0) {
        const lane = detourLaneCounter.bottom;
        detourLaneCounter.bottom += 1;
        const bsx = fcx;
        const bsy = fromBox.y + offsetY + fromBox.h;
        const bex = tcx;
        const bey = toBox.y + offsetY + toBox.h;
        const maxSpanBottom = Math.max(
          bsy,
          bey,
          maxBottomInHorizontalSpan(boxes, offsetY, edge.from, edge.to, bsx, bex),
        );
        const drop = maxSpanBottom + 36 + lane * 34;
        d = `M ${bsx} ${bsy} C ${bsx} ${drop}, ${bex} ${drop}, ${bex} ${bey}`;
        labelCx = (bsx + bex) / 2;
        labelCy = cubicMid(bsy, drop, drop, bey);
        maxBottomY = Math.max(maxBottomY, drop + 20, labelCy + 14);
      } else {
        const midX = (sx + ex) / 2;
        d = `M ${sx} ${sy} C ${midX} ${sy}, ${midX} ${ey}, ${ex} ${ey}`;
        labelCx = midX;
        labelCy = cubicMid(sy, sy, ey, ey) - 12;
      }
    } else {
      // 反向回边（state 多节点环）：沿下方多通道拱形绕行，避开水平区间内全部非端点节点
      const lane = detourLaneCounter.bottom;
      detourLaneCounter.bottom += 1;
      const sx = fcx;
      const sy = fromBox.y + offsetY + fromBox.h;
      const ex = tcx;
      const ey = toBox.y + offsetY + toBox.h;
      const maxSpanBottom = Math.max(
        sy,
        ey,
        maxBottomInHorizontalSpan(boxes, offsetY, edge.from, edge.to, sx, ex),
      );
      const drop = maxSpanBottom + 46 + lane * 34;
      d = `M ${sx} ${sy} C ${sx} ${drop}, ${ex} ${drop}, ${ex} ${ey}`;
      labelCx = (sx + ex) / 2;
      labelCy = cubicMid(sy, drop, drop, ey);
      maxBottomY = Math.max(maxBottomY, drop + 20, labelCy + 14);
    }
  }

  let labelSvg = '';
  if (edge.label !== undefined && edge.label.trim() !== '') {
    const estW = Math.max(28, textWidth(edge.label) + 14);
    const estH = 20;
    const placed = resolveLabelRect(labelCx, labelCy, estW, estH, occupied);
    occupied.push({ x: placed.x - 3, y: placed.y - 2, w: placed.w + 6, h: placed.h + 4 });
    maxBottomY = Math.max(maxBottomY, placed.y + placed.h + 8);
    const tx = placed.x + placed.w / 2;
    const ty = placed.y + placed.h / 2;
    labelSvg =
      `<g data-edge-label="${escapeXml(edge.from)}-&gt;${escapeXml(edge.to)}">` +
      `<rect x="${placed.x}" y="${placed.y}" width="${placed.w}" height="${placed.h}" rx="6" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9" />` +
      `<text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="central" font-family="${FONT_STACK}" font-size="11.5" fill="#1e293b">${escapeXml(edge.label)}</text>` +
      `</g>`;
  }

  return {
    pathSvg: `<path d="${d}" fill="none" stroke="#334155" stroke-width="1.5"${dash}${markerEnd}${markerStart} />`,
    labelSvg,
    maxBottomY,
  };
}

function renderCompareHeaders(
  spec: DiagramSpec,
  boxes: Readonly<Record<string, LayoutBox>>,
  offsetY: number,
): string {
  const groups =
    spec.groups !== undefined && spec.groups.length > 0
      ? spec.groups
      : [...new Set(spec.nodes.map((n) => n.group ?? '__default'))].map((id) => ({
          id,
          label: id === '__default' ? '内容' : id,
        }));

  const parts: string[] = [];
  for (const group of groups) {
    const sample = spec.nodes.find((n) => (n.group ?? groups[0]?.id) === group.id);
    const box = sample !== undefined ? boxes[sample.id] : undefined;
    if (box === undefined) continue;
    const hy = box.y + offsetY - 36;
    parts.push(
      `<rect x="${box.x}" y="${hy}" width="${box.w}" height="30" rx="6" fill="${spec.status === 'degraded' ? '#fef3c7' : '#e0e7ff'}" stroke="${spec.status === 'degraded' ? '#d97706' : '#4338ca'}" stroke-width="1" />` +
        `<text x="${box.x + box.w / 2}" y="${hy + 15}" text-anchor="middle" dominant-baseline="central" font-family="${FONT_STACK}" font-size="13" font-weight="700" fill="#0f172a">${escapeXml(group.label)}</text>`,
    );
  }
  return parts.join('');
}

export function renderDiagramSvg(
  spec: DiagramSpec,
  options: RenderDiagramSvgOptions = {},
): string {
  if (spec.layout === undefined) {
    throw new Error('DIAGRAM_LAYOUT_MISSING');
  }
  const boxes = spec.layout.nodes;
  for (const node of spec.nodes) {
    if (boxes[node.id] === undefined) {
      throw new Error(`DIAGRAM_LAYOUT_MISSING: ${node.id}`);
    }
  }

  let maxX = 480;
  let maxY = 120;
  for (const box of Object.values(boxes)) {
    maxX = Math.max(maxX, box.x + box.w + 32);
    maxY = Math.max(maxY, box.y + box.h + 40);
  }

  const totalWidth = Math.max(520, Math.ceil(maxX));
  const captionLines = wrapText(spec.caption, totalWidth - 40);
  const headerHeight = Math.max(68, 44 + captionLines.length * 16 + 12);
  const legendHeight = spec.legend !== undefined && spec.legend.length > 0 ? 32 : 0;
  const footerHeight = 40;
  const hasSelfLoop = spec.edges.some((e) => e.from === e.to);
  const topGraphOffset = headerHeight + (hasSelfLoop ? 36 : 0);

  const nodeMap = new Map(spec.nodes.map((n) => [n.id, n]));
  const occupied: Rect[] = spec.nodes.map((n) => {
    const b = boxes[n.id]!;
    return { x: b.x - 4, y: b.y + topGraphOffset - 4, w: b.w + 8, h: b.h + 8 };
  });
  const detourLaneCounter = { bottom: 0 };

  const renderedEdges =
    spec.kind === 'compare'
      ? []
      : spec.edges.map((edge) =>
          renderEdge(edge, nodeMap, boxes, topGraphOffset, occupied, detourLaneCounter),
        );
  const edgePathsSvg = renderedEdges.map((item) => item.pathSvg).join('');
  const edgeLabelsSvg = renderedEdges.map((item) => item.labelSvg).join('');
  const maxEdgeBottomY = renderedEdges.reduce((max, item) => Math.max(max, item.maxBottomY), 0);
  const bodyBottom = Math.max(maxY + topGraphOffset, maxEdgeBottomY + 14);
  const totalHeight = Math.ceil(bodyBottom + legendHeight + footerHeight);

  const titleText = escapeXml(spec.title);
  const captionSvg = captionLines
    .map(
      (line, i) =>
        `<tspan x="24" y="${46 + i * 16}">${escapeXml(line)}</tspan>`,
    )
    .join('');

  const headersSvg =
    spec.kind === 'compare' ? renderCompareHeaders(spec, boxes, topGraphOffset) : '';
  const nodesSvg = spec.nodes
    .map((node) => renderShape(node, boxes[node.id]!, topGraphOffset))
    .join('');

  let legendSvg = '';
  if (spec.legend !== undefined && spec.legend.length > 0) {
    let lx = 24;
    const ly = bodyBottom + 10;
    const items = spec.legend.map((item) => {
      const text = `<rect x="${lx}" y="${ly}" width="12" height="12" rx="3" fill="${escapeXml(item.color)}" />` +
        `<text x="${lx + 18}" y="${ly + 6}" dominant-baseline="central" font-family="${FONT_STACK}" font-size="12" fill="#334155">${escapeXml(item.label)}</text>`;
      lx += Math.max(88, [...item.label].reduce((s, ch) => s + charWidth(ch), 0) + 40);
      return text;
    });
    legendSvg = `<g>${items.join('')}</g>`;
  }

  const footerText = formatFooterText(spec, options.anchor);
  const footerY = totalHeight - 16;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" role="img" aria-label="${titleText}">`,
    '<defs>',
    '<marker id="eg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" /></marker>',
    '<marker id="eg-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M 10 1 L 0 5 L 10 9 z" fill="#334155" /></marker>',
    '</defs>',
    `<rect x="0" y="0" width="${totalWidth}" height="${totalHeight}" fill="#ffffff" />`,
    `<text x="24" y="28" font-family="${FONT_STACK}" font-size="17" font-weight="700" fill="#0f172a">${titleText}</text>`,
    `<text font-family="${FONT_STACK}" font-size="12.5" fill="#475469">${captionSvg}</text>`,
    headersSvg,
    `<g>${edgePathsSvg}</g>`,
    nodesSvg,
    `<g>${edgeLabelsSvg}</g>`,
    legendSvg,
    `<line x1="24" y1="${totalHeight - 30}" x2="${totalWidth - 24}" y2="${totalHeight - 30}" stroke="#e2e8f0" stroke-width="1" />`,
    `<text x="24" y="${footerY}" font-family="${FONT_STACK}" font-size="11.5" fill="#475469">${escapeXml(footerText)}</text>`,
    '</svg>',
  ].join('\n');
}
