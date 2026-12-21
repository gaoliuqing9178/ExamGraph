import type { DocPage } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';

import {
  collectSourceMaterial,
  computeSectionCoverage,
  computeSourceCoverage,
  extractSectionTerms,
  filterLegalEvidence,
  hasMarkdownStructure,
  normalizeRawEvidence,
  sanitizeSpeakableText,
  type TermEntry,
} from './index.js';

const page = (docId: string, pageNo: number, blocks: DocPage['blocks']): DocPage => ({
  docId,
  page: pageNo,
  kind: 'pptx',
  width: 1280,
  height: 720,
  hasTextLayer: true,
  blocks,
});

describe('AGENT-08 覆盖度与纯文本工具', () => {
  const glossary: TermEntry[] = [
    { term: 'subnet mask', def: '网络掩码' },
    { term: 'IP', def: '网际协议' },
    { term: 'CIDR', def: '无类别域间路由' },
    { term: '子网划分', def: '划分子网' },
    { term: 'a', def: '太短应忽略' },
  ];

  it('术语抽取忽略长度 < 2 的条目，保留术语表顺序与原文大小写', () => {
    const terms = extractSectionTerms('基于 CIDR 的 subnet mask 与子网划分，IP 地址。单个 a 不算。', glossary);
    expect(terms).toEqual(['subnet mask', 'IP', 'CIDR', '子网划分']);
    expect(extractSectionTerms('和该节点无关的纯文字', glossary)).toEqual([]);
  });

  it('段覆盖率 J = 命中术语 / 段内术语，J ≥ 0.3 视为有依据；0 术语视为无依据', () => {
    const source = 'IPv4 address uses a subnet mask; CIDR 与 子网划分。';
    const full = computeSectionCoverage('IP 地址与子网划分使用 subnet mask', source, glossary);
    expect(full.terms).toEqual(['subnet mask', 'IP', '子网划分']);
    expect(full.hitTerms).toEqual(['subnet mask', 'IP', '子网划分']);
    expect(full.ratio).toBe(1);
    expect(full.anchored).toBe(true);

    const boundary = computeSectionCoverage('IP subnet mask CIDR 与子网划分', 'IP subnet mask CIDR', glossary);
    // 段内 4 个术语，原文命中 3 个 => J = 0.75
    expect(boundary.ratio).toBe(0.75);

    const tenTerms: TermEntry[] = Array.from({ length: 10 }, (_, index) => ({
      term: `term${index}`,
      def: '',
    }));
    const exactBoundary = computeSectionCoverage(
      tenTerms.map((item) => item.term).join(' '),
      'term0 term1 term2',
      tenTerms,
    );
    expect(exactBoundary.ratio).toBe(0.3);
    expect(exactBoundary.anchored).toBe(true);
    const justBelow = computeSectionCoverage(
      tenTerms.map((item) => item.term).join(' '),
      'term0 term1',
      tenTerms,
    );
    expect(justBelow.ratio).toBe(0.2);
    expect(justBelow.anchored).toBe(false);

    const below = computeSectionCoverage('IP subnet mask CIDR 子网划分', 'IP', glossary);
    expect(below.terms).toHaveLength(4);
    expect(below.hitTerms).toEqual(['IP']);
    expect(below.ratio).toBe(0.25);
    expect(below.anchored).toBe(false);

    const noTerms = computeSectionCoverage('这是一段没有术语的口语讲解', source, glossary);
    expect(noTerms.terms).toEqual([]);
    expect(noTerms.ratio).toBe(0);
    expect(noTerms.anchored).toBe(false);
  });

  it('整篇 sourceCoverage = 有依据段数 / 总段数，并列出未锚定段 ID', () => {
    const source = 'IPv4 uses subnet mask and CIDR; 子网划分 IP。';
    const report = computeSourceCoverage(
      [
        { id: 's1', title: '定义', body: 'IP 与 subnet mask' },
        { id: 's2', title: '示例', body: '与术语无关的讲解' },
        { id: 's3', title: '应用', body: 'CIDR 与 子网划分' },
        { id: 's4', title: '扩展', body: '无依据的扩展内容' },
      ],
      source,
      glossary,
    );
    expect(report.sections.map((item) => item.sectionId)).toEqual(['s1', 's2', 's3', 's4']);
    expect(report.sections.map((item) => item.anchored)).toEqual([true, false, true, false]);
    expect(report.sourceCoverage).toBe(0.5);
    expect(report.anchoredCount).toBe(2);
    expect(report.totalSections).toBe(4);
    expect(report.unanchoredSectionIds).toEqual(['s2', 's4']);
    expect(report.sourceCoverage).toBeGreaterThanOrEqual(0.6 - 0.6);
    // 空段集
    expect(computeSourceCoverage([], source, glossary).sourceCoverage).toBe(0);
  });

  it('AC3：清除 Markdown 标题/列表/强调/代码标记，保留术语、数学符号与标点', () => {
    const markdown = [
      '## 子网划分要点',
      '- **CIDR** 表示无类别域间路由',
      '1. 使用 `subnet mask` 计算网络地址',
      '> 注意：x^2 + y^2 ≤ r^2，α 与 ∑ 保持原样',
      '```text',
      'a*b 与 x_1 和 distance-vector 以及 O(n)',
      '```',
    ].join('\n');
    const sanitized = sanitizeSpeakableText(markdown);
    expect(hasMarkdownStructure(markdown)).toBe(true);
    expect(hasMarkdownStructure(sanitized)).toBe(false);
    expect(sanitized).not.toMatch(/^\s*#{1,6}\s+/m);
    expect(sanitized).not.toContain('**');
    expect(sanitized).not.toContain('`');
    expect(sanitized).toContain('CIDR');
    expect(sanitized).toContain('subnet mask');
    expect(sanitized).toContain('x^2 + y^2 ≤ r^2');
    expect(sanitized).toContain('α');
    expect(sanitized).toContain('∑');
    expect(sanitized).toContain('a*b');
    expect(sanitized).toContain('x_1');
    expect(sanitized).toContain('distance-vector');
    expect(sanitized).toContain('O(n)');
    // 普通正文中的数学与标点不误报
    const plain = '若 a*b = 12，则 f(x) = x² + 1，α ≤ β；O(n) 复杂度。';
    expect(hasMarkdownStructure(plain)).toBe(false);
    expect(sanitizeSpeakableText(plain)).toBe(plain);
  });

  it('collectSourceMaterial 合并 pageSpan 与 evidence 页，过滤其他文档并生成合法引用表', () => {
    const pages: DocPage[] = [
      page('d1', 1, [
        { id: 'b1', kind: 'text', order: 0, text: '第一页正文' },
        { id: 'b2', kind: 'text', order: 1, text: '   ' },
        { id: 'note1', kind: 'note', order: -1, role: 'note', text: '老师备注重点' },
      ]),
      page('d1', 2, [{ id: 'b3', kind: 'image', order: 0, text: '', caption: '拓扑图' }]),
      page('d1', 3, [{ id: 'b4', kind: 'formula', order: 0, text: 'a+b', latex: 'a+b' }]),
      page('d1', 9, [{ id: 'b9', kind: 'text', order: 0, text: '页范围外' }]),
      page('d2', 1, [{ id: 'x1', kind: 'text', order: 0, text: '其他文档' }]),
    ];
    const material = collectSourceMaterial(
      {
        pageSpan: { docId: 'd1', from: 1, to: 2 },
        evidence: [{ docId: 'd1', page: 3, blocks: ['b4'] }],
      },
      pages,
    );
    expect(material.docId).toBe('d1');
    expect(material.blocks.map((block) => `${block.page}:${block.blockId}`)).toEqual([
      '1:b1',
      '1:note1',
      '2:b3',
      '3:b4',
    ]);
    expect(material.sourceText).toContain('第一页正文');
    expect(material.sourceText).toContain('老师备注重点');
    expect(material.sourceText).toContain('拓扑图');
    expect(material.sourceText).not.toContain('页范围外');
    expect(material.sourceText).not.toContain('其他文档');
    expect(material.allowedRefs.get(1)).toEqual(new Set(['b1', 'note1']));
    expect(material.allowedRefs.get(2)).toEqual(new Set(['b3']));
    expect(material.allowedRefs.get(3)).toEqual(new Set(['b4']));
    expect(material.allowedRefs.has(9)).toBe(false);
  });

  it('证据只接受源页中真实存在的 page/block，按页合并去重', () => {
    const refs = new Map<number, Set<string>>([
      [1, new Set(['b1', 'b2'])],
      [2, new Set(['b3'])],
    ]);
    const normalized = normalizeRawEvidence(
      [
        { page: 1, blocks: ['b2', 'ghost', 'b1'] },
        { page: 1, blocks: ['b2'] },
        { page: 2, blocks: ['b3'] },
        { page: 9, blocks: ['nope'] },
      ],
      'd1',
      refs,
    );
    expect(normalized).toEqual([
      { docId: 'd1', page: 1, blocks: ['b2', 'b1'] },
      { docId: 'd1', page: 2, blocks: ['b3'] },
    ]);
    expect(
      filterLegalEvidence(
        [
          { docId: 'd1', page: 1, blocks: ['b1', 'ghost'] },
          { docId: 'd2', page: 1, blocks: ['b1'] },
          { docId: 'd1', page: 2, blocks: ['bad'] },
          { docId: 'd1', page: 2, blocks: ['b3'] },
        ],
        'd1',
        refs,
      ),
    ).toEqual([
      { docId: 'd1', page: 1, blocks: ['b1'] },
      { docId: 'd1', page: 2, blocks: ['b3'] },
    ]);
  });
});
