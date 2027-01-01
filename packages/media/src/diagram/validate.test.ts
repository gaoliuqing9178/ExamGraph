import { describe, expect, it } from 'vitest';

import type { DiagramSpec } from '@examgraph/schema';

import { ANCHOR_RATE_MIN, MAX_LABEL_LENGTH, validateDiagramSpec } from './validate.js';

function node(id: string, label: string, group?: string): DiagramSpec['nodes'][number] {
  return group === undefined
    ? { id, label, shape: 'rect' }
    : { id, label, shape: 'rect', group };
}

function edge(from: string, to: string, label?: string): DiagramSpec['edges'][number] {
  return label === undefined
    ? { from, to, style: 'solid', arrow: 'normal' }
    : { from, to, label, style: 'solid', arrow: 'normal' };
}

function spec(overrides: Partial<DiagramSpec> = {}): DiagramSpec {
  return {
    nodeId: 'n_cidr',
    kind: 'flow',
    title: 'CIDR 与子网划分',
    caption: '这张图解释 CIDR 到子网掩码的推导过程',
    nodes: [node('a', 'CIDR'), node('b', '子网掩码')],
    edges: [edge('a', 'b')],
    evidence: [{ docId: 'doc_1', page: 3, blocks: ['blk_1'] }],
    status: 'verified',
    ...overrides,
  };
}

const ctx = {
  lectureText: 'CIDR 是一种无类别域间路由表示法，子网掩码用于划分网络位与主机位。',
  terms: ['CIDR', '子网掩码'],
};

describe('C1 结构', () => {
  it('缺证据时给出 C1 违规', () => {
    const result = validateDiagramSpec(spec({ evidence: [] }), ctx);
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.axis === 'C1' && v.detail.includes('证据'))).toBe(true);
  });

  it('证据缺 block 时同样视为缺少真实证据', () => {
    const result = validateDiagramSpec(
      spec({ evidence: [{ docId: 'doc_1', page: 3, blocks: [] }] }),
      ctx,
    );
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.axis === 'C1')).toBe(true);
  });

  it('节点 label 超过 18 字时给出 C1 违规', () => {
    const longLabel = '一'.repeat(MAX_LABEL_LENGTH + 1);
    const result = validateDiagramSpec(
      spec({ nodes: [node('a', longLabel), node('b', '子网掩码')], edges: [edge('a', 'b')] }),
      ctx,
    );
    expect(result.violations.some((v) => v.axis === 'C1' && v.detail.includes('18'))).toBe(true);
  });

  it('非法 kind 由 Zod 拦截并归入 C1', () => {
    const broken = { ...spec(), kind: 'mindmap' } as unknown;
    const result = validateDiagramSpec(broken, ctx);
    expect(result.passed).toBe(false);
    expect(result.violations[0]?.axis).toBe('C1');
  });

  it('重复节点 id 给出 C1 违规', () => {
    const result = validateDiagramSpec(
      spec({ nodes: [node('a', 'CIDR'), node('a', '子网掩码')], edges: [] }),
      ctx,
    );
    expect(result.violations.some((v) => v.axis === 'C1' && v.detail.includes('重复'))).toBe(true);
  });
});

describe('C2 锚定', () => {
  it('10 个标签命中 8 个时锚定率为 0.8 且通过', () => {
    const labels = ['CIDR', '子网掩码', '网络位', '主机位', '掩码', '路由', '前缀', '地址'];
    const anchored = labels.map((label, index) => node(`n${index}`, label));
    const missing = [node('m1', '未出现甲'), node('m2', '未出现乙')];
    const nodes = [...anchored, ...missing];
    const result = validateDiagramSpec(
      spec({
        nodes,
        edges: nodes.slice(1).map((n, index) => edge(nodes[index]!.id, n.id)),
      }),
      {
        lectureText: 'CIDR 与子网掩码决定网络位和主机位，掩码、路由、前缀、地址都相关。',
        terms: labels,
      },
    );
    expect(result.anchor.total).toBe(10);
    expect(result.anchor.hits).toBe(8);
    expect(result.anchor.rate).toBeCloseTo(ANCHOR_RATE_MIN, 10);
    expect(result.violations.filter((v) => v.axis === 'C2')).toHaveLength(0);
  });

  it('锚定率低于 0.8 时列出未命中的 label', () => {
    const nodes = [
      node('a', 'CIDR'),
      node('b', '未出现甲'),
      node('c', '未出现乙'),
      node('d', '未出现丙'),
    ];
    const result = validateDiagramSpec(
      spec({
        nodes,
        edges: [edge('a', 'b'), edge('b', 'c'), edge('c', 'd')],
      }),
      { lectureText: 'CIDR 是一种表示法。', terms: ['CIDR'] },
    );
    expect(result.anchor.rate).toBeCloseTo(0.25, 10);
    const c2 = result.violations.filter((v) => v.axis === 'C2');
    expect(c2.length).toBeGreaterThan(0);
    expect(c2[0]?.detail).toContain('未出现甲');
  });

  it('原页文本可作为锚定来源', () => {
    const result = validateDiagramSpec(
      spec({ nodes: [node('a', '原页专有词')], edges: [] }),
      { lectureText: '与图无关的讲义内容。', pageText: '原页专有词出现在这里。', terms: ['原页专有词'] },
    );
    expect(result.anchor.rate).toBe(1);
    expect(result.violations.some((v) => v.axis === 'C2')).toBe(false);
  });
});

describe('C3 例外词不计入锚定分母', () => {
  it('三个例外词从分母中剔除', () => {
    const nodes = [
      node('a', 'CIDR'),
      node('b', '子网掩码'),
      node('c', '网络位'),
      node('d', '主机位'),
      node('e', '是'),
      node('f', '否'),
      node('g', '超时'),
    ];
    const edges = [
      edge('a', 'b'),
      edge('b', 'c'),
      edge('c', 'd'),
      edge('d', 'e', '是'),
      edge('e', 'f', '否'),
      edge('f', 'g', '超时'),
    ];
    const result = validateDiagramSpec(spec({ nodes, edges }), {
      lectureText: 'CIDR 与子网掩码决定网络位和主机位。',
      terms: ['CIDR', '子网掩码', '网络位', '主机位'],
    });
    expect(result.anchor.total).toBe(4);
    expect(result.anchor.hits).toBe(4);
    expect(result.anchor.rate).toBe(1);
    expect(result.violations.filter((v) => v.axis === 'C2')).toHaveLength(0);
  });
});

describe('C3 拓扑', () => {
  it('flow 成环时给出环路径', () => {
    const nodes = [node('a', 'CIDR'), node('b', '子网掩码'), node('c', '网络位')];
    const result = validateDiagramSpec(
      spec({ nodes, edges: [edge('a', 'b'), edge('b', 'c'), edge('c', 'a')] }),
      ctx,
    );
    const c3 = result.violations.filter((v) => v.axis === 'C3');
    expect(c3.some((v) => v.detail.includes('存在环'))).toBe(true);
  });

  it('tree 自环视为成环', () => {
    const result = validateDiagramSpec(
      spec({ kind: 'tree', nodes: [node('a', 'CIDR'), node('b', '子网掩码')], edges: [edge('a', 'a'), edge('a', 'b')] }),
      ctx,
    );
    expect(result.violations.some((v) => v.axis === 'C3' && v.detail.includes('存在环'))).toBe(true);
  });

  it('state 允许自环', () => {
    const result = validateDiagramSpec(
      spec({ kind: 'state', nodes: [node('a', 'CIDR'), node('b', '子网掩码')], edges: [edge('a', 'a'), edge('a', 'b')] }),
      ctx,
    );
    expect(result.violations.filter((v) => v.axis === 'C3')).toHaveLength(0);
  });

  it('端点不存在时给出 C3 违规', () => {
    const result = validateDiagramSpec(spec({ edges: [edge('a', 'ghost')] }), ctx);
    expect(result.violations.some((v) => v.axis === 'C3' && v.detail.includes('ghost'))).toBe(true);
  });

  it('flow 中孤立节点给出 C3 违规', () => {
    const result = validateDiagramSpec(
      spec({ nodes: [node('a', 'CIDR'), node('b', '子网掩码'), node('c', '网络位')], edges: [edge('a', 'b')] }),
      ctx,
    );
    expect(result.violations.some((v) => v.axis === 'C3' && v.detail.includes('孤立'))).toBe(true);
  });

  it('sequence 按调用方 timeOrder 校验方向', () => {
    const result = validateDiagramSpec(
      spec({ kind: 'sequence', nodes: [node('a', 'CIDR'), node('b', '子网掩码')], edges: [edge('b', 'a')] }),
      { ...ctx, timeOrder: ['a', 'b'] },
    );
    expect(result.violations.some((v) => v.axis === 'C3' && v.detail.includes('时间顺序'))).toBe(true);
  });

  it('sequence 缺少 timeOrder 时记 unresolved 而不是违规', () => {
    const result = validateDiagramSpec(
      spec({ kind: 'sequence', nodes: [node('a', 'CIDR'), node('b', '子网掩码')], edges: [edge('a', 'b')] }),
      ctx,
    );
    expect(result.passed).toBe(true);
    expect(result.unresolved).toHaveLength(1);
    expect(result.unresolved[0]?.axis).toBe('C3');
  });

  it('compare 只验分组合法与空边，豁免孤立点', () => {
    const nodes = [node('a', 'CIDR', 'col_1'), node('b', '子网掩码', 'col_2')];
    const ok = validateDiagramSpec(spec({ kind: 'compare', nodes, edges: [], groups: [{ id: 'col_1', label: '概念' }, { id: 'col_2', label: '用途' }] }), ctx);
    expect(ok.violations.filter((v) => v.axis === 'C3')).toHaveLength(0);

    const withEdge = validateDiagramSpec(
      spec({ kind: 'compare', nodes, edges: [edge('a', 'b')], groups: [{ id: 'col_1', label: '概念' }, { id: 'col_2', label: '用途' }] }),
      ctx,
    );
    expect(withEdge.violations.some((v) => v.axis === 'C3' && v.detail.includes('edges'))).toBe(true);

    const noGroup = validateDiagramSpec(
      spec({ kind: 'compare', nodes: [node('a', 'CIDR'), node('b', '子网掩码')], edges: [], groups: [{ id: 'col_1', label: '概念' }] }),
      ctx,
    );
    expect(noGroup.violations.some((v) => v.axis === 'C3' && v.detail.includes('group'))).toBe(true);
  });
});

describe('C4 术语一致性', () => {
  it('只在原页出现、未进 terms 或讲义的 label 给出 C4 违规', () => {
    const result = validateDiagramSpec(
      spec({ nodes: [node('a', '原页专有词')], edges: [] }),
      { lectureText: '与图无关的讲义内容。', pageText: '原页专有词出现在这里。', terms: [] },
    );
    expect(result.violations.some((v) => v.axis === 'C4' && v.detail.includes('原页专有词'))).toBe(true);
  });

  it('terms 中出现的 label 通过 C4', () => {
    const result = validateDiagramSpec(
      spec({ nodes: [node('a', '术语甲')], edges: [] }),
      { lectureText: '讲义使用术语甲。', terms: ['术语甲'] },
    );
    expect(result.violations.some((v) => v.axis === 'C4')).toBe(false);
  });
});

describe('AC4 可回填的违规文本', () => {
  it('每条违规都带轴、对象和原因，可直接拼进提示词', () => {
    const nodes = [node('a', '未出现甲'), node('b', '未出现乙')];
    const result = validateDiagramSpec(spec({ nodes, edges: [edge('a', 'b')] }), {
      lectureText: '无关内容。',
      terms: ['无关内容'],
    });
    expect(result.violations.length).toBeGreaterThan(0);
    for (const violation of result.violations) {
      expect(['C1', 'C2', 'C3', 'C4']).toContain(violation.axis);
      expect(violation.detail.trim().length).toBeGreaterThan(0);
    }
    expect(result.violations.some((v) => v.detail.includes('未出现甲'))).toBe(true);
  });
});
