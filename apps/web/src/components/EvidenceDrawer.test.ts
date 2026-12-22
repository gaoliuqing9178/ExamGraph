import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph, DocPage, Plan, UserStudyState } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DocumentPdfInfo } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { createFakeApi, emptyCourseGraph, emptyPlan, emptyStudyState } from '../testing/fake-api.js';
import EvidenceDrawer from './EvidenceDrawer.vue';

const mounted: VueWrapper[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
});

function makeGraph(): CourseGraph {
  return {
    ...emptyCourseGraph('c_1'),
    docs: [{ docId: 'd_1', name: 'slides.pptx', kind: 'pptx', pages: 3, sha256: 'abc', layoutMismatch: false }],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: [
      {
        id: 'n1',
        chapterId: 'ch1',
        title: 'CIDR 子网划分',
        summary: '按前缀划分网段',
        nodeType: 'calculation',
        difficulty: 3,
        pageSpan: { docId: 'd_1', from: 1, to: 2 },
        minutes: 20,
        weight: { value: 40, confidence: 0.9, shares: { scope: 0.25, exam: 0.5, homework: 0.15, outline: 0.1 } },
        evidence: [{ docId: 'd_1', page: 1, blocks: ['sp1', 'note1'] }],
        terms: [{ term: 'CIDR', def: '无类别域间路由' }],
      },
    ],
    exams: [
      {
        id: 'ex1',
        examId: 'mock-2026',
        year: 2025,
        questionNo: 'Q3',
        qtype: 'calculation',
        totalScore: 10,
        text: '计算 /25 子网可用主机数',
        allocations: [{ nodeId: 'n1', share: 0.8, confidence: 0.9 }],
      },
    ],
  };
}

function makeDocPage(overrides: Partial<DocPage> = {}): DocPage {
  return {
    docId: 'd_1',
    page: 1,
    kind: 'pptx',
    width: 720,
    height: 405,
    hasTextLayer: true,
    blocks: [
      { id: 'sp1', kind: 'text', role: 'body', order: 0, text: '子网掩码决定网络位', bbox: { x0: 0.1, y0: 0.2, x1: 0.6, y1: 0.35 } },
      { id: 'note1', kind: 'note', role: 'note', order: -1, text: '口述备注：必考题型' },
    ],
    ...overrides,
  };
}

function makePdfInfo(overrides: Partial<DocumentPdfInfo> = {}): DocumentPdfInfo {
  return {
    docId: 'd_1',
    kind: 'pptx',
    pages: 3,
    pdfUrl: null,
    hasBitmaps: false,
    layoutMismatch: false,
    scanned: false,
    diagnostics: [],
    pageMap: { kind: 'unknown', visiblePages: 3, pdfPages: 0, reason: '未渲染' },
    ...overrides,
  };
}

function mountDrawer(args: { pdfInfo?: DocumentPdfInfo; docPage?: DocPage; createPlan?: (c: string, req: unknown) => Promise<Plan> } = {}) {
  setActivePinia(createPinia());
  const createPlan = args.createPlan ?? (async () => ({ ...emptyPlan(), expected: { before: 20, after: 55, target: 80, threshold: 80, feasible: false } }));
  const api = createFakeApi({
    getDocPage: vi.fn(async () => args.docPage ?? makeDocPage()),
    getDocumentPdfInfo: vi.fn(async () => args.pdfInfo ?? makePdfInfo()),
    createPlan: vi.fn(createPlan),
  });
  setApiClient(api);
  const state: UserStudyState = {
    ...emptyStudyState('c_1'),
    dailyBudget: [{ date: '2026-12-22', minutes: 90 }],
    nodeStates: { n1: { p: 0.3, source: 'quiz', updatedAt: '2026-12-22T00:00:00.000Z' } },
  };
  const wrapper = mount(EvidenceDrawer, {
    props: {
      open: true,
      courseId: 'c_1',
      node: makeGraph().nodes[0]!,
      graph: makeGraph(),
      state,
      plan: emptyPlan(),
      evidence: { docId: 'd_1', page: 1, blocks: ['sp1', 'note1'] },
    },
  });
  mounted.push(wrapper);
  return { wrapper, api };
}

describe('EvidenceDrawer', () => {
  it('无渲染件时展示原文块与独立备注，不画 bbox 框', async () => {
    const { wrapper } = mountDrawer({ pdfInfo: makePdfInfo() });
    await flushPromises();
    expect(wrapper.find('[data-testid="evidence-drawer"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="evidence-mode"]').attributes('data-mode')).toBe('no_pdf');
    expect(wrapper.findAll('[data-testid="evidence-bbox"]')).toHaveLength(0);
    expect(wrapper.find('[data-testid="evidence-blocks"]').text()).toContain('子网掩码决定网络位');
    expect(wrapper.find('[data-testid="evidence-notes"]').text()).toContain('口述备注：必考题型');
  });

  it('扫描页与比例失配态各自展示对应降级提示且禁用 bbox 框', async () => {
    const scanned = mountDrawer({
      pdfInfo: makePdfInfo({
        pdfUrl: '/api/v1/files/tok',
        scanned: true,
        pageMap: { kind: 'identity', visiblePages: 3, pdfPages: 3 },
      }),
      docPage: makeDocPage({ hasTextLayer: false }),
    });
    await flushPromises();
    expect(scanned.wrapper.find('[data-testid="evidence-mode"]').attributes('data-mode')).toBe('scanned');
    expect(scanned.wrapper.text()).toContain('该页无文本层，已为你定位到整页');
    expect(scanned.wrapper.findAll('[data-testid="evidence-bbox"]')).toHaveLength(0);

    const mismatch = mountDrawer({
      pdfInfo: makePdfInfo({
        pdfUrl: '/api/v1/files/tok',
        layoutMismatch: true,
        pageMap: { kind: 'identity', visiblePages: 3, pdfPages: 3 },
      }),
    });
    await flushPromises();
    expect(mismatch.wrapper.find('[data-testid="evidence-mode"]').attributes('data-mode')).toBe('ratio_mismatch');
    expect(mismatch.wrapper.findAll('[data-testid="evidence-bbox"]')).toHaveLength(0);
    await mismatch.wrapper.find('[data-block-id="sp1"]').trigger('click');
    expect(mismatch.wrapper.find('[data-block-id="sp1"]').attributes('data-flashing')).toBe('true');
  });

  it('关联真题 Tab 与因果调参 Tab 工作正常，改 minutes 后触发重算并展示刷新耗时', async () => {
    const { wrapper, api } = mountDrawer();
    await flushPromises();

    await wrapper.find('[data-testid="evidence-tab-exams"]').trigger('click');
    expect(wrapper.text()).toContain('计算 /25 子网可用主机数');
    expect(wrapper.text()).toContain('80%');

    await wrapper.find('[data-testid="evidence-tab-explain"]').trigger('click');
    await wrapper.find('[data-testid="evidence-tune-minutes"]').setValue('35');
    await wrapper.find('[data-testid="evidence-tune-weight"]').setValue('55');
    await wrapper.find('[data-testid="evidence-tune-p"]').setValue('0.4');
    await wrapper.find('form.tune-form').trigger('submit.prevent');
    await flushPromises();

    expect(api.createPlan).toHaveBeenCalledTimes(1);
    const call = vi.mocked(api.createPlan).mock.calls[0]!;
    expect(call[1].state.edits.nodes['n1']).toEqual({ minutes: 35, weight: 55 });
    expect(call[1].state.nodeStates['n1']?.p).toBe(0.4);
    expect(call[1].state.nodeStates['n1']?.source).toBe('manual');
    expect(wrapper.find('[data-testid="evidence-replan-ms"]').exists()).toBe(true);
    expect(wrapper.emitted('planUpdated')).toHaveLength(1);
  });
});
