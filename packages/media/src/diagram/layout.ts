/**
 * AGENT-09 —— DiagramSpec 服务端 elkjs 布局回写（§5.10）。
 *
 * - `flow` / `sequence` / `state` / `tree` 使用 elkjs（`layered`、`RIGHT`、间距随节点数自适应）
 *   计算节点坐标并写回 `spec.layout.nodes`；`state` 允许自环与多节点环（D9-1）。
 * - `compare`（含 D9-6 `degraded` 降级对比表）使用确定性分组列网格布局，避免无边图重叠或乱序。
 * - 纯不可变函数：不修改入参 `spec`，输出坐标均有限且尺寸为正。
 */
import type { DiagramLayout, DiagramNode, DiagramSpec, LayoutBox } from '@examgraph/schema';

export interface DiagramSpacing {
  nodeSpacing: number;
  layerSpacing: number;
  padding: number;
}

function visualTextWidth(text: string): number {
  let units = 0;
  for (const ch of text) {
    units += ch.charCodeAt(0) > 0xff ? 14 : 8.5;
  }
  return units;
}

export function adaptiveSpacing(nodeCount: number): DiagramSpacing {
  if (nodeCount <= 4) {
    return { nodeSpacing: 44, layerSpacing: 84, padding: 28 };
  }
  if (nodeCount <= 10) {
    return { nodeSpacing: 34, layerSpacing: 68, padding: 24 };
  }
  return { nodeSpacing: 26, layerSpacing: 52, padding: 20 };
}

export function estimateNodeBox(node: DiagramNode): { w: number; h: number } {
  const textPx = visualTextWidth(node.label);
  // 超过约 10 个汉字宽时自动两行折行显示，避免 SVG/画布过宽
  const maxSingleLinePx = 156;
  const lines = textPx > maxSingleLinePx ? Math.min(3, Math.ceil(textPx / maxSingleLinePx)) : 1;
  const lineW = lines === 1 ? textPx : Math.min(maxSingleLinePx, textPx);
  const baseW = Math.max(96, Math.min(220, Math.ceil(lineW + 32)));
  const baseH = Math.max(44, lines * 20 + 24);

  switch (node.shape) {
    case 'diamond':
      return { w: Math.max(136, Math.ceil(baseW * 1.32)), h: Math.max(76, Math.ceil(baseH * 1.44)) };
    case 'circle': {
      const size = Math.max(56, Math.min(128, Math.ceil(Math.max(baseW * 0.72, baseH))));
      return { w: size, h: size };
    }
    case 'note':
      return { w: Math.max(132, baseW + 12), h: baseH + 4 };
    case 'rect':
    default:
      return { w: baseW, h: baseH };
  }
}

function layoutCompareSpec(spec: DiagramSpec): DiagramLayout {
  const spacing = adaptiveSpacing(spec.nodes.length);
  const declaredGroups =
    spec.groups !== undefined && spec.groups.length > 0
      ? spec.groups.map((g) => g.id)
      : [...new Set(spec.nodes.map((n) => n.group ?? '__default'))];

  const buckets = new Map<string, DiagramNode[]>();
  for (const gid of declaredGroups) buckets.set(gid, []);
  for (const node of spec.nodes) {
    const gid = node.group ?? declaredGroups[0] ?? '__default';
    const list = buckets.get(gid) ?? [];
    list.push(node);
    buckets.set(gid, list);
  }

  const colGap = 24;
  const rowGap = 14;
  const headerH = 40;
  const maxRows = Math.max(1, ...[...buckets.values()].map((list) => list.length));

  const colWidths = new Map<string, number>();
  for (const [gid, list] of buckets.entries()) {
    const widest = list.reduce((max, node) => Math.max(max, estimateNodeBox(node).w), 160);
    colWidths.set(gid, Math.max(180, widest));
  }

  const rowHeights: number[] = [];
  for (let r = 0; r < maxRows; r += 1) {
    let h = 48;
    for (const list of buckets.values()) {
      const node = list[r];
      if (node !== undefined) h = Math.max(h, estimateNodeBox(node).h);
    }
    rowHeights.push(h);
  }

  const nodes: Record<string, LayoutBox> = {};
  let cursorX = spacing.padding;
  for (const gid of buckets.keys()) {
    const w = colWidths.get(gid) ?? 180;
    const list = buckets.get(gid) ?? [];
    let cursorY = spacing.padding + headerH;
    for (let r = 0; r < list.length; r += 1) {
      const node = list[r]!;
      const h = rowHeights[r] ?? 48;
      nodes[node.id] = { x: cursorX, y: cursorY, w, h };
      cursorY += h + rowGap;
    }
    cursorX += w + colGap;
  }

  return { nodes };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

interface ElkChild {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

interface ElkGraph {
  id: string;
  layoutOptions?: Record<string, string>;
  children: Array<{ id: string; width: number; height: number }>;
  edges: Array<{ id: string; sources: string[]; targets: string[] }>;
}

interface ElkInstance {
  layout(graph: ElkGraph): Promise<{ children?: ElkChild[] }>;
}

type ElkConstructor = new () => ElkInstance;

let cachedElkCtor: ElkConstructor | null = null;

async function getElkConstructor(): Promise<ElkConstructor> {
  if (cachedElkCtor !== null) return cachedElkCtor;
  const mod = (await import('elkjs/lib/elk.bundled.js')) as unknown as {
    default?: ElkConstructor;
  };
  const ctor = mod.default;
  if (typeof ctor !== 'function') {
    throw new Error('ELKJS_LOAD_FAILED');
  }
  cachedElkCtor = ctor;
  return ctor;
}

function fallbackRowLayout(spec: DiagramSpec, sizes: ReadonlyMap<string, { w: number; h: number }>): DiagramLayout {
  const spacing = adaptiveSpacing(spec.nodes.length);
  const nodes: Record<string, LayoutBox> = {};
  let cursorX = spacing.padding;
  for (const node of spec.nodes) {
    const size = sizes.get(node.id) ?? estimateNodeBox(node);
    nodes[node.id] = { x: cursorX, y: spacing.padding, w: size.w, h: size.h };
    cursorX += size.w + spacing.layerSpacing;
  }
  return { nodes };
}

export async function layoutDiagramSpec(spec: DiagramSpec): Promise<DiagramSpec> {
  if (spec.nodes.length === 0) {
    return { ...spec, layout: { nodes: {} } };
  }
  if (spec.kind === 'compare') {
    return { ...spec, layout: layoutCompareSpec(spec) };
  }

  const spacing = adaptiveSpacing(spec.nodes.length);
  const sizes = new Map<string, { w: number; h: number }>();
  for (const node of spec.nodes) {
    sizes.set(node.id, estimateNodeBox(node));
  }

  // elkjs layered 引擎对无环、sequence 与含环 state 均支持；自环单独过滤避免个别版本抖动，SVG 层按节点框直接绘自环弧
  const nonSelfEdges = spec.edges.filter(
    (edge) => edge.from !== edge.to && sizes.has(edge.from) && sizes.has(edge.to),
  );
  const maxEdgeLabelPx = nonSelfEdges.reduce((max, edge) => {
    if (edge.label === undefined || edge.label.trim() === '') return max;
    return Math.max(max, visualTextWidth(edge.label.trim()));
  }, 0);
  const effectiveLayerSpacing = Math.max(
    spacing.layerSpacing,
    Math.min(240, maxEdgeLabelPx > 0 ? Math.ceil(maxEdgeLabelPx + 40) : 0),
  );

  const ElkCtor = await getElkConstructor();
  const elk = new ElkCtor();
  const elkGraph: ElkGraph = {
    id: spec.nodeId,
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': String(spacing.nodeSpacing),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(effectiveLayerSpacing),
      'elk.padding': `[top=${spacing.padding},left=${spacing.padding},bottom=${spacing.padding},right=${spacing.padding}]`,
    },
    children: spec.nodes.map((node) => {
      const size = sizes.get(node.id)!;
      return { id: node.id, width: size.w, height: size.h };
    }),
    edges: nonSelfEdges.map((edge, index) => ({
      id: `e_${index}`,
      sources: [edge.from],
      targets: [edge.to],
    })),
  };

  let layout: DiagramLayout;
  try {
    const result = await elk.layout(elkGraph);
    const outNodes: Record<string, LayoutBox> = {};
    for (const child of result.children ?? []) {
      const fallback = sizes.get(child.id) ?? { w: 120, h: 48 };
      const x = typeof child.x === 'number' && Number.isFinite(child.x) ? child.x : 0;
      const y = typeof child.y === 'number' && Number.isFinite(child.y) ? child.y : 0;
      const w = typeof child.width === 'number' && child.width > 0 ? child.width : fallback.w;
      const h = typeof child.height === 'number' && child.height > 0 ? child.height : fallback.h;
      outNodes[child.id] = { x: round1(x), y: round1(y), w: round1(w), h: round1(h) };
    }
    for (const node of spec.nodes) {
      if (outNodes[node.id] === undefined) {
        const size = sizes.get(node.id)!;
        outNodes[node.id] = { x: spacing.padding, y: spacing.padding, w: size.w, h: size.h };
      }
    }
    layout = { nodes: outNodes };
  } catch {
    layout = fallbackRowLayout(spec, sizes);
  }

  return { ...spec, layout };
}
