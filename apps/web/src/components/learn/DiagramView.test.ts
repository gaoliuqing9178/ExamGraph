import type { DiagramSpec } from '@examgraph/schema';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import {
  buildDiagramCanvasGeometry,
  formatHonestAttribution,
  serializeDiagramSvg,
} from '../../lib/diagram-svg.js';
import DiagramView from './DiagramView.vue';

const FLOW_SPEC: DiagramSpec = {
  nodeId: 'n1',
  kind: 'flow',
  title: '路由表查找流程',
  caption: '演示按 layout 绝对定位、悬浮 detail、点击高亮与诚实标注。',
  nodes: [
    { id: 'a', label: '读取目的地址', shape: 'circle', detail: '从 IP 首部提取目的地址' },
    { id: 'b', label: '最长前缀匹配', shape: 'diamond', detail: '选择掩码最长的表项' },
    { id: 'c', label: '转发分组', shape: 'rect', detail: '送到下一跳接口' },
  ],
  edges: [
    { from: 'a', to: 'b', style: 'solid', arrow: 'normal' },
    { from: 'b', to: 'c', label: '是', style: 'solid', arrow: 'normal' },
  ],
  layout: {
    nodes: {
      a: { x: 28, y: 40, w: 96, h: 96 },
      b: { x: 208, y: 36, w: 160, h: 104 },
      c: { x: 452, y: 64, w: 140, h: 48 },
    },
  },
  evidence: [{ docId: 'd1', page: 12, blocks: ['b1'] }, { docId: 'd1', page: 14, blocks: ['b2'] }],
  status: 'verified',
};

const COMPARE_SPEC: DiagramSpec = {
  nodeId: 'n2',
  kind: 'compare',
  title: 'IPv4 vs IPv6 对比',
  caption: '对比关键头部差异。',
  groups: [
    { id: 'ipv4', label: 'IPv4' },
    { id: 'ipv6', label: 'IPv6' },
  ],
  nodes: [
    { id: 'v4-1', label: '32 位地址', shape: 'rect', group: 'ipv4', detail: '点分十进制' },
    { id: 'v6-1', label: '128 位地址', shape: 'rect', group: 'ipv6', detail: '冒号十六进制' },
    { id: 'v4-2', label: '含校验和', shape: 'rect', group: 'ipv4' },
    { id: 'v6-2', label: '无校验和', shape: 'rect', group: 'ipv6' },
  ],
  edges: [],
  evidence: [{ docId: 'd1', page: 20, blocks: ['b1'] }],
  status: 'verified',
};

const DEGRADED_SPEC: DiagramSpec = {
  nodeId: 'n3',
  kind: 'compare',
  title: '降级图解',
  caption: '图表校验未通过（C2 锚定率不足），已降级为步骤与原文依据对比表。',
  groups: [
    { id: 'step', label: '步骤' },
    { id: 'evidence', label: '原文依据' },
  ],
  nodes: [
    { id: 'step-01', label: '读取目的地址', shape: 'rect', group: 'step', detail: '读取分组目的 IP' },
    { id: 'ev-01', label: '第 12 页 b1', shape: 'note', group: 'evidence' },
    { id: 'step-02', label: '转发或丢弃', shape: 'rect', group: 'step' },
    { id: 'ev-02', label: '第 13 页 b2', shape: 'note', group: 'evidence' },
  ],
  edges: [],
  evidence: [{ docId: 'd1', page: 12, blocks: ['b1'] }],
  status: 'degraded',
};

describe('WEB-13 DiagramView', () => {
  it('AC1：普通图按 spec.layout.nodes 绝对定位，支持悬浮 detail 与点击高亮相邻边', async () => {
    const wrapper = mount(DiagramView, {
      props: {
        courseId: 'c1',
        nodeId: 'n1',
        spec: FLOW_SPEC,
        status: 'ready',
        anchorHits: 2,
        anchorTotal: 2,
      },
    });
    const nodeA = wrapper.get('[data-node-id="a"]');
    expect(nodeA.attributes('style')).toContain('left: 28px');
    expect(nodeA.attributes('style')).toContain('width: 96px');
    expect(nodeA.attributes('style')).toContain('height: 96px');

    await nodeA.trigger('mouseenter');
    expect(wrapper.get('[data-testid="diagram-node-tooltip"]').text()).toContain('从 IP 首部提取目的地址');

    await nodeA.trigger('click');
    expect(wrapper.get('path[data-edge-from="a"][data-edge-to="b"]').classes()).toContain('highlighted');
    expect(wrapper.get('path[data-edge-from="b"][data-edge-to="c"]').classes()).toContain('dimmed');

    expect(wrapper.get('[data-testid="diagram-attribution"]').text()).toContain(
      '本图由 AI 基于课件第 12–14 页生成，已校验 2/2 个标签可对应原文',
    );
  });

  it('AC1：compare 类型按 group 分列渲染 HTML 表格且无 SVG 边层', () => {
    const wrapper = mount(DiagramView, {
      props: { courseId: 'c1', nodeId: 'n2', spec: COMPARE_SPEC, status: 'ready' },
    });
    const headers = wrapper.findAll('[data-testid="diagram-compare-table"] th').map((el) => el.text());
    expect(headers).toEqual(['IPv4', 'IPv6']);
    const rows = wrapper.findAll('[data-testid="diagram-compare-table"] tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('32 位地址');
    expect(rows[0]!.text()).toContain('128 位地址');
    expect(wrapper.find('[data-testid="diagram-viewport"]').exists()).toBe(false);
  });

  it('AC2：degraded 态渲染说明文案、分步列表与两列对比表', () => {
    const wrapper = mount(DiagramView, {
      props: { courseId: 'c1', nodeId: 'n3', spec: DEGRADED_SPEC, status: 'ready' },
    });
    expect(wrapper.get('[data-testid="diagram-degraded-banner"]').text()).toContain(
      '这张图的部分内容未能在原文中找到依据，已退化为文字版',
    );
    expect(wrapper.findAll('[data-testid="diagram-step-list"] li')).toHaveLength(2);
    const headers = wrapper.findAll('[data-testid="diagram-compare-table"] th').map((el) => el.text());
    expect(headers).toEqual(['步骤', '原文依据']);
  });

  it('AC3：pending/loading 显示加载态；D9-4 total=0 显示「锚定不适用」而非 0/0', () => {
    const loadingWrapper = mount(DiagramView, {
      props: { courseId: 'c1', nodeId: 'n1', spec: null, status: 'pending' },
    });
    expect(loadingWrapper.get('[data-testid="diagram-loading"]').text()).toContain('正在为你生成图解');

    const naText = formatHonestAttribution(FLOW_SPEC, { hits: 0, total: 0 });
    expect(naText).toContain('锚定不适用');
    expect(naText).not.toContain('0/0');
  });

  it('L2 换一张按钮在 seq=2（3/3）时禁用；查看依据触发 openEvidence', async () => {
    const wrapper = mount(DiagramView, {
      props: {
        courseId: 'c1',
        nodeId: 'n1',
        spec: FLOW_SPEC,
        status: 'ready',
        seq: 2,
        variantsEnabled: true,
      },
    });
    const btn = wrapper.get('[data-testid="diagram-variant-btn"]');
    expect(btn.text()).toContain('3/3');
    expect((btn.element as HTMLButtonElement).disabled).toBe(true);

    const onEvidence = vi.fn();
    const w2 = mount(DiagramView, {
      props: {
        courseId: 'c1',
        nodeId: 'n1',
        spec: FLOW_SPEC,
        status: 'ready',
        onOpenEvidence: onEvidence,
      },
    });
    await w2.get('[data-testid="diagram-view-evidence"]').trigger('click');
    expect(onEvidence).toHaveBeenCalledWith(FLOW_SPEC.evidence[0]);
  });

  it('浏览器端 geometry 与 serializeDiagramSvg 正确绕行且转义安全', () => {
    const geom = buildDiagramCanvasGeometry(FLOW_SPEC);
    expect(geom.edges).toHaveLength(2);
    expect(geom.width).toBeGreaterThanOrEqual(520);
    const svg = serializeDiagramSvg(
      { ...FLOW_SPEC, title: '测试 <XSS> & 标题' },
      { hits: 0, total: 0 },
    );
    expect(svg).toContain('测试 &lt;XSS&gt; &amp; 标题');
    expect(svg).not.toContain('<XSS>');
    expect(svg).toContain('锚定不适用');
  });
});
