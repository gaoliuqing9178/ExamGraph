import type { DiagramSpec } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import { adaptiveSpacing, estimateNodeBox, layoutDiagramSpec } from './layout.js';

const EV = [{ docId: 'd_1', page: 1, blocks: ['b1'] }];

describe('AGENT-09 layoutDiagramSpec', () => {
  it('adaptiveSpacing 随节点数自适应调整间距', () => {
    const small = adaptiveSpacing(3);
    const medium = adaptiveSpacing(8);
    const large = adaptiveSpacing(16);
    expect(small.layerSpacing).toBeGreaterThanOrEqual(medium.layerSpacing);
    expect(medium.layerSpacing).toBeGreaterThanOrEqual(large.layerSpacing);
    expect(large.nodeSpacing).toBeGreaterThan(0);
  });

  it('estimateNodeBox 根据标签长度与形状计算正尺寸包围盒', () => {
    const rectShort = estimateNodeBox({ id: 'a', label: '开始', shape: 'rect' });
    const rectLong = estimateNodeBox({ id: 'b', label: '最长前缀匹配路由查表转发', shape: 'rect' });
    const diamond = estimateNodeBox({ id: 'c', label: '命中？', shape: 'diamond' });
    expect(rectLong.w).toBeGreaterThan(rectShort.w);
    expect(diamond.h).toBeGreaterThanOrEqual(rectShort.h);
  });

  it('flow 图经 elkjs layered/RIGHT 布局后坐标写回 spec.layout 且从左向右排列、不修改原对象', async () => {
    const input: DiagramSpec = {
      nodeId: 'n1',
      kind: 'flow',
      title: '路由转发流程',
      caption: '描述路由器查表并转发的顺序。',
      nodes: [
        { id: 'a', label: '开始', shape: 'circle' },
        { id: 'b', label: '读取目的地址', shape: 'rect' },
        { id: 'c', label: '查找路由表', shape: 'rect' },
        { id: 'd', label: '转发', shape: 'rect' },
      ],
      edges: [
        { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
        { from: 'b', to: 'c', style: 'solid', arrow: 'normal' },
        { from: 'c', to: 'd', style: 'solid', arrow: 'normal' },
      ],
      evidence: EV,
      status: 'verified',
    };
    const laidOut = await layoutDiagramSpec(input);
    expect(input.layout).toBeUndefined();
    expect(laidOut.layout).toBeDefined();
    const boxA = laidOut.layout!.nodes['a']!;
    const boxD = laidOut.layout!.nodes['d']!;
    expect(boxD.x).toBeGreaterThan(boxA.x);
    for (const node of input.nodes) {
      const box = laidOut.layout!.nodes[node.id];
      expect(box).toBeDefined();
      expect(box!.w).toBeGreaterThan(0);
      expect(box!.h).toBeGreaterThan(0);
      expect(Number.isFinite(box!.x)).toBe(true);
      expect(Number.isFinite(box!.y)).toBe(true);
    }
  });

  it('state 图含自环与多节点环也能完成确定性布局', async () => {
    const stateSpec: DiagramSpec = {
      nodeId: 'n2',
      kind: 'state',
      title: 'TCP 状态机',
      caption: '展示连接建立与重传状态循环。',
      nodes: [
        { id: 's1', label: 'SYN_SENT', shape: 'circle' },
        { id: 's2', label: 'ESTABLISHED', shape: 'rect' },
        { id: 's3', label: 'TIME_WAIT', shape: 'rect' },
      ],
      edges: [
        { from: 's1', to: 's1', label: '超时', style: 'dashed', arrow: 'normal' },
        { from: 's1', to: 's2', style: 'solid', arrow: 'normal' },
        { from: 's2', to: 's3', style: 'solid', arrow: 'normal' },
        { from: 's3', to: 's1', style: 'dashed', arrow: 'normal' },
      ],
      evidence: EV,
      status: 'verified',
    };
    const laidOut = await layoutDiagramSpec(stateSpec);
    expect(Object.keys(laidOut.layout!.nodes).sort()).toEqual(['s1', 's2', 's3']);
  });

  it('compare / degraded 图按 groups 列排布且节点无重叠', async () => {
    const compareSpec: DiagramSpec = {
      nodeId: 'n3',
      kind: 'compare',
      title: '降级对比表',
      caption: '图表校验未通过，降级为步骤与依据对比。',
      groups: [
        { id: 'step', label: '步骤' },
        { id: 'evidence', label: '原文依据' },
      ],
      nodes: [
        { id: 'step-01', label: '步骤一', shape: 'rect', group: 'step' },
        { id: 'ev-01', label: '第 1 页 b1', shape: 'note', group: 'evidence' },
        { id: 'step-02', label: '步骤二', shape: 'rect', group: 'step' },
        { id: 'ev-02', label: '第 1 页 b2', shape: 'note', group: 'evidence' },
      ],
      edges: [],
      evidence: EV,
      status: 'degraded',
    };
    const laidOut = await layoutDiagramSpec(compareSpec);
    const s1 = laidOut.layout!.nodes['step-01']!;
    const e1 = laidOut.layout!.nodes['ev-01']!;
    const s2 = laidOut.layout!.nodes['step-02']!;
    expect(e1.x).toBeGreaterThan(s1.x + s1.w - 1);
    expect(s2.y).toBeGreaterThan(s1.y + s1.h - 1);
  });
});
