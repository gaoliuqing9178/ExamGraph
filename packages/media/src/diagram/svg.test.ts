import type { DiagramSpec } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { layoutDiagramSpec } from './layout.js';
import { renderDiagramSvg } from './svg.js';

const EV = [{ docId: 'd_1', page: 1, blocks: ['b1'] }];

describe('AGENT-09 renderDiagramSvg', () => {
  it('导出合法独立 SVG，包含所有节点文本、标题、caption、锚定计数与自环边', async () => {
    const spec: DiagramSpec = {
      nodeId: 'n1',
      kind: 'state',
      title: 'TCP <连接> & 状态',
      caption: '展示"握手"与超时重传。',
      nodes: [
        { id: 's1', label: '开始', shape: 'circle' },
        { id: 's2', label: 'SYN_SENT', shape: 'diamond' },
        { id: 's3', label: 'ESTABLISHED', shape: 'rect' },
      ],
      edges: [
        { from: 's1', to: 's2', style: 'solid', arrow: 'normal' },
        { from: 's2', to: 's2', label: '超时', style: 'dashed', arrow: 'normal' },
        { from: 's2', to: 's3', label: '成功', style: 'solid', arrow: 'both' },
      ],
      legend: [{ label: '虚线：重试', color: '#475569' }],
      evidence: EV,
      status: 'verified',
    };
    const laidOut = await layoutDiagramSpec(spec);
    const svg = renderDiagramSvg(laidOut, { anchor: { hits: 2, total: 2, rate: 1 } });

    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="');
    expect(svg).toContain('TCP &lt;连接&gt; &amp; 状态');
    expect(svg).not.toContain('<连接>');
    expect(svg).toContain('展示&quot;握手&quot;与超时重传。');
    expect(svg).toContain('SYN_SENT');
    expect(svg).toContain('ESTABLISHED');
    expect(svg).toContain('超时');
    expect(svg).toContain('已校验 2/2 个标签');
    expect(svg).toContain('虚线：重试');
    expect(svg).toContain('stroke-dasharray');
  });

  it('全为例外词（total=0）时诚实标注「锚定不适用」，绝不显示 0/0', async () => {
    const spec: DiagramSpec = {
      nodeId: 'n2',
      kind: 'flow',
      title: '基础分支',
      caption: '全连接词图。',
      nodes: [
        { id: 'a', label: '开始', shape: 'circle' },
        { id: 'b', label: '结束', shape: 'circle' },
      ],
      edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
      evidence: EV,
      status: 'verified',
    };
    const laidOut = await layoutDiagramSpec(spec);
    const svg = renderDiagramSvg(laidOut, { anchor: { hits: 0, total: 0, rate: 1 } });
    expect(svg).toContain('锚定不适用');
    expect(svg).not.toContain('0/0');
  });

  it('compare / degraded 渲染两列表格并保留全部文字', async () => {
    const spec: DiagramSpec = {
      nodeId: 'n3',
      kind: 'compare',
      title: '降级对比',
      caption: '校验未通过，已降级为对比表。',
      groups: [
        { id: 'step', label: '步骤' },
        { id: 'evidence', label: '原文依据' },
      ],
      nodes: [
        { id: 'step-01', label: '第一步路由查表', shape: 'rect', group: 'step' },
        { id: 'ev-01', label: '第 1 页 b1', shape: 'note', group: 'evidence' },
        { id: 'step-02', label: '第二步转发分组', shape: 'rect', group: 'step' },
        { id: 'ev-02', label: '第 2 页 b2', shape: 'note', group: 'evidence' },
      ],
      edges: [],
      evidence: EV,
      status: 'degraded',
    };
    const laidOut = await layoutDiagramSpec(spec);
    const svg = renderDiagramSvg(laidOut);
    expect(svg).toContain('步骤');
    expect(svg).toContain('原文依据');
    expect(svg).toContain('第一步路由查表');
    expect(svg).toContain('第二步转发分组');
    expect(svg).toContain('降级');
  });

  it('缺少 spec.layout 时显式拒绝，避免服务端 SVG 与前端坐标不一致', () => {
    const spec: DiagramSpec = {
      nodeId: 'n4',
      kind: 'flow',
      title: '无布局',
      caption: '测试缺失 layout。',
      nodes: [
        { id: 'a', label: '开始', shape: 'circle' },
        { id: 'b', label: '结束', shape: 'circle' },
      ],
      edges: [{ from: 'a', to: 'b', style: 'solid', arrow: 'normal' }],
      evidence: EV,
      status: 'verified',
    };
    expect(() => renderDiagramSvg(spec)).toThrow(/DIAGRAM_LAYOUT_MISSING/u);
  });

  it('前向跨层跳跃边（skip-edge）绕行且所有边标签药丸互不重叠、不遮挡任何节点', async () => {
    const spec: DiagramSpec = {
      nodeId: 'n-dns-reg',
      kind: 'flow',
      title: '主机名解析流程',
      caption: '验证跨层跳跃边绕行且 DNS 节点不被遮挡。',
      nodes: [
        { id: 'n1', label: 'name resolution', shape: 'circle' },
        { id: 'n2', label: 'local cache', shape: 'rect' },
        { id: 'n3', label: 'hosts file', shape: 'rect' },
        { id: 'n4', label: 'DNS', shape: 'rect' },
        { id: 'n5', label: '获得 IP 地址', shape: 'circle' },
      ],
      edges: [
        { from: 'n1', to: 'n2', style: 'solid', arrow: 'normal' },
        { from: 'n2', to: 'n3', label: '失败', style: 'dashed', arrow: 'normal' },
        { from: 'n2', to: 'n5', label: '成功', style: 'dashed', arrow: 'normal' },
        { from: 'n3', to: 'n4', label: '失败', style: 'dashed', arrow: 'normal' },
        { from: 'n3', to: 'n5', label: '成功', style: 'dashed', arrow: 'normal' },
        { from: 'n4', to: 'n5', style: 'solid', arrow: 'normal' },
      ],
      evidence: EV,
      status: 'verified',
    };
    const laidOut = await layoutDiagramSpec(spec);
    const svg = renderDiagramSvg(laidOut, { anchor: { hits: 4, total: 5, rate: 0.8 } });

    // 解析节点与边标签药丸包围盒（SVG coords）
    const nodeRects: Array<{ id: string; x: number; y: number; w: number; h: number }> = [];
    for (const m of svg.matchAll(
      /<g data-node-id="([^"]+)">(?:<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"|<ellipse cx="([^"]+)" cy="([^"]+)" rx="([^"]+)" ry="([^"]+)")/gu,
    )) {
      if (m[2] !== undefined) {
        nodeRects.push({ id: m[1]!, x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) });
      } else {
        const cx = Number(m[6]), cy = Number(m[7]), rx = Number(m[8]), ry = Number(m[9]);
        nodeRects.push({ id: m[1]!, x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2 });
      }
    }
    const labelRects: Array<{ id: string; x: number; y: number; w: number; h: number }> = [];
    for (const m of svg.matchAll(
      /<g data-edge-label="([^"]+)"><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/gu,
    )) {
      labelRects.push({ id: m[1]!, x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) });
    }
    expect(nodeRects).toHaveLength(5);
    expect(labelRects).toHaveLength(4);

    const overlaps = (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number },
    ) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    for (const lr of labelRects) {
      for (const nr of nodeRects) {
        expect(overlaps(lr, nr), `edge label ${lr.id} overlaps node ${nr.id}`).toBe(false);
      }
    }
    for (let i = 0; i < labelRects.length; i += 1) {
      for (let j = i + 1; j < labelRects.length; j += 1) {
        expect(
          overlaps(labelRects[i]!, labelRects[j]!),
          `edge label ${labelRects[i]!.id} overlaps ${labelRects[j]!.id}`,
        ).toBe(false);
      }
    }
    // 验证 wrapText 不把英文单词 "resolution" 拆断
    expect(svg).toContain('resolution');
    // 验证前向跨层边确实向下方拱形绕行（曲线控制点低于中间节点底边），而非直穿中间节点
    const n3 = nodeRects.find((r) => r.id === 'n3')!;
    const detourPaths = [...svg.matchAll(/<path d="M [\d.]+ [\d.]+ C [\d.]+ ([\d.]+), [\d.]+ [\d.]+, [\d.]+ [\d.]+"/gu)]
      .map((m) => Number(m[1]))
      .filter((cpY) => cpY > n3.y + n3.h + 20);
    expect(detourPaths.length).toBeGreaterThanOrEqual(2);
  });

  it('同列更宽菱形/便签节点不得误触发绕行，且所有边曲线不穿过任何非端点节点框（n-rip 回归）', () => {
    // 直接复刻真实 elkjs 居中列坐标（n2 菱形与 n3/n6 同列且更宽，n2.x < n6.x 且 n2 位于 n1->n6 垂直带内）
    const spec: DiagramSpec = {
      nodeId: 'n-rip-reg',
      kind: 'flow',
      title: 'RIP 协议核心特性',
      caption: '验证同列更宽菱形不误触发绕行且边曲线不穿透 n3。',
      nodes: [
        { id: 'n1', label: 'RIP 是一种基于跳数', shape: 'rect' },
        { id: 'n2', label: '最大支持15跳', shape: 'diamond' },
        { id: 'n3', label: 'update 30秒', shape: 'rect' },
        { id: 'n6', label: 'RIPv1', shape: 'rect' },
      ],
      edges: [
        { from: 'n1', to: 'n2', style: 'solid', arrow: 'normal' },
        { from: 'n1', to: 'n3', style: 'solid', arrow: 'normal' },
        { from: 'n1', to: 'n6', style: 'dashed', arrow: 'normal' },
      ],
      layout: {
        nodes: {
          n1: { x: 24, y: 123, w: 164, h: 44 },
          n2: { x: 256, y: 64, w: 158, h: 108 },
          n3: { x: 273.5, y: 284, w: 123, h: 44 },
          n6: { x: 287, y: 206, w: 96, h: 44 },
        },
      },
      evidence: EV,
      status: 'verified',
    };
    const svg = renderDiagramSvg(spec, { anchor: { hits: 4, total: 4, rate: 1 } });

    const nodeRects: Array<{ id: string; x: number; y: number; w: number; h: number }> = [];
    for (const m of svg.matchAll(/<g data-node-id="([^"]+)">([\s\S]*?)<\/g>/gu)) {
      const id = m[1]!;
      const body = m[2]!;
      const r = /<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/u.exec(body);
      const e = /<ellipse cx="([^"]+)" cy="([^"]+)" rx="([^"]+)" ry="([^"]+)"/u.exec(body);
      const p = /<polygon points="([^"]+)"/u.exec(body);
      const pa = /<path d="M ([\d.]+) ([\d.]+) H ([\d.]+) L ([\d.]+) ([\d.]+) V ([\d.]+)/u.exec(body);
      if (r) {
        nodeRects.push({ id, x: Number(r[1]), y: Number(r[2]), w: Number(r[3]), h: Number(r[4]) });
      } else if (e) {
        const cx = Number(e[1]), cy = Number(e[2]), rx = Number(e[3]), ry = Number(e[4]);
        nodeRects.push({ id, x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2 });
      } else if (p) {
        const pts = p[1]!.trim().split(/\s+/u).map((pair) => pair.split(',').map(Number));
        const xs = pts.map((pt) => pt[0]!);
        const ys = pts.map((pt) => pt[1]!);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        nodeRects.push({ id, x: minX, y: minY, w: maxX - minX, h: maxY - minY });
      } else if (pa) {
        const x = Number(pa[1]), y = Number(pa[2]), right = Number(pa[4]), bottom = Number(pa[6]);
        nodeRects.push({ id, x, y, w: right - x, h: bottom - y });
      }
    }
    expect(nodeRects).toHaveLength(4);

    const curves = [
      ...svg.matchAll(
        /<path d="M ([\d.]+) ([\d.]+) C ([\d.]+) ([\d.]+), ([\d.]+) ([\d.]+), ([\d.]+) ([\d.]+)"/gu,
      ),
    ].map((m) => m.slice(1).map(Number));
    expect(curves).toHaveLength(3);

    const bezier = (t: number, p0: number, p1: number, p2: number, p3: number) => {
      const u = 1 - t;
      return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    };
    const nearestNodeId = (x: number, y: number): string => {
      let best = '';
      let bestDist = Number.POSITIVE_INFINITY;
      for (const nr of nodeRects) {
        const dx = Math.max(nr.x - x, 0, x - (nr.x + nr.w));
        const dy = Math.max(nr.y - y, 0, y - (nr.y + nr.h));
        const d = Math.hypot(dx, dy);
        if (d < bestDist) {
          bestDist = d;
          best = nr.id;
        }
      }
      return best;
    };
    for (const c of curves) {
      const [x0, y0, x1, y1, x2, y2, x3, y3] = c as [number, number, number, number, number, number, number, number];
      const fromId = nearestNodeId(x0, y0);
      const toId = nearestNodeId(x3, y3);
      // n-rip 为相邻层直连边（无跨层节点），不应误触发下方绕行弧（控制点 y1 须等于起点 y0）
      expect(Math.abs(y1 - y0), `unexpected detour on direct edge ${fromId}->${toId}`).toBeLessThan(1);
      for (let i = 5; i <= 95; i += 1) {
        const t = i / 100;
        const px = bezier(t, x0, x1, x2, x3);
        const py = bezier(t, y0, y1, y2, y3);
        for (const nr of nodeRects) {
          if (nr.id === fromId || nr.id === toId) continue;
          const inside = px > nr.x + 1 && px < nr.x + nr.w - 1 && py > nr.y + 1 && py < nr.y + nr.h - 1;
          expect(inside, `edge ${fromId}->${toId} at t=${t} crosses node ${nr.id}`).toBe(false);
        }
      }
    }
  });
});
