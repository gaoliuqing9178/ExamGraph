import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph, DocPage, Lecture, Plan, UserStudyState } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, StatePatch } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { acknowledgePrivacy, isAiExplainEnabled, setAiExplainEnabled } from '../settings.js';
import { usePlanStore } from '../stores/plan.js';
import {
  applyStatePatch,
  createFakeApi,
  emptyCourseGraph,
  emptyStudyState,
} from '../testing/fake-api.js';
import Learn from './Learn.vue';

const mounted: VueWrapper[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
  vi.useRealTimers();
});

beforeEach(() => {
  window.localStorage.clear();
  setAiExplainEnabled(true);
});

function makeGraph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  return {
    ...base,
    docs: [{ docId: 'd_1', name: 'slides.pptx', kind: 'pptx', pages: 3, sha256: 'abc', layoutMismatch: false }],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: [
      {
        id: 'n1',
        chapterId: 'ch1',
        title: 'CIDR 与子网划分',
        summary: '按前缀长度划分网络地址与主机地址',
        nodeType: 'calculation',
        difficulty: 3,
        pageSpan: { docId: 'd_1', from: 1, to: 2 },
        minutes: 25,
        weight: { value: 40, confidence: 0.9, shares: { scope: 0.3, exam: 0.4, homework: 0.2, outline: 0.1 } },
        evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
        terms: [{ term: 'CIDR', def: '无类别域间路由' }],
      },
      {
        id: 'n2',
        chapterId: 'ch1',
        title: '最长前缀匹配',
        summary: '转发表匹配规则',
        nodeType: 'concept',
        difficulty: 2,
        pageSpan: { docId: 'd_1', from: 2, to: 3 },
        minutes: 20,
        weight: { value: 30, confidence: 0.85, shares: { scope: 0.2, exam: 0.5, homework: 0.2, outline: 0.1 } },
        evidence: [{ docId: 'd_1', page: 2, blocks: ['b2'] }],
        terms: [{ term: 'LPM', def: '最长前缀匹配' }],
      },
    ],
  };
}

function makePlan(n1Mode: 'read' | 'listen' | 'visual' | 'practice' = 'visual'): Plan {
  return {
    tasks: [
      {
        id: 't1',
        nodeId: 'n1',
        day: 1,
        minutes: 25,
        kind: 'core',
        gain: 10,
        floor: false,
        explain: { gain: 10, minutes: 25, prereqs: [], signals: { scope: 0.3, exam: 0.4, homework: 0.2, outline: 0.1 }, confidence: 0.9 },
        modes: [n1Mode, 'read'],
        confusion: 0.72,
        diagram: 'required',
        lectureStatus: 'ready',
        audioStatus: 'pending',
      },
      {
        id: 't2',
        nodeId: 'n2',
        day: 1,
        minutes: 20,
        kind: 'core',
        gain: 8,
        floor: false,
        explain: { gain: 8, minutes: 20, prereqs: [], signals: { scope: 0.2, exam: 0.5, homework: 0.2, outline: 0.1 }, confidence: 0.85 },
        modes: ['listen', 'read'],
        confusion: 0.5,
        diagram: 'none',
        lectureStatus: 'pending',
        audioStatus: 'none',
      },
    ],
    sprint: [],
    defer: [],
    expected: { before: 20, after: 75, target: 80, threshold: 80, feasible: false },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: ['n1'],
      audioQueue: ['n2'],
      summary: { totalNodes: 2, diagramRequired: 1, listenFirst: 1 },
    },
  };
}

function makeLecture(nodeId: string, status: Lecture['status'] = 'verified'): Lecture {
  return {
    nodeId,
    contentHash: 'hash_1',
    tldr: `${nodeId} 一句话结论`,
    outline: [
      { id: 'sec1', title: '核心定义', body: '介绍前缀与掩码。', evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }] },
      { id: 'sec2', title: '计算步骤', body: '计算网络号与广播地址。', evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }] },
      { id: 'sec3', title: '常见边界', body: '注意 /31 与 /32。', evidence: [{ docId: 'd_1', page: 2, blocks: ['b2'] }] },
    ],
    pitfalls: ['混淆主机位与网络位', '忘记减去网络与广播地址'],
    selfCheck: ['什么是前缀？', '主机数怎么算？', '/32 表示什么？'],
    sourceCoverage: status === 'degraded' ? 0.45 : 0.88,
    status,
  };
}

function makeDocPage(docId: string, page: number): DocPage {
  return {
    docId,
    page,
    kind: 'pptx',
    width: 1280,
    height: 720,
    hasTextLayer: true,
    blocks: [
      {
        id: 'b1',
        kind: 'text',
        role: 'body',
        text: '原页正文：CIDR 使用斜线记法表示网络前缀长度。',
        bbox: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.3 },
        order: 1,
      },
    ],
  };
}

async function mountLearn(options: {
  nodeId?: string;
  state?: UserStudyState;
  plan?: Plan | null;
  overrides?: Partial<ApiClient>;
  pinia?: ReturnType<typeof createPinia>;
} = {}) {
  let state = options.state ?? emptyStudyState('c_1');
  const saveState = vi.fn(async (_courseId: string, patch: StatePatch) => {
    state = applyStatePatch(state, patch);
    return state;
  });
  const getState = vi.fn(async () => state);
  const createPlan = vi.fn(async () => options.plan ?? makePlan('visual'));
  const api = createFakeApi({
    getGraph: vi.fn(async () => makeGraph()) as unknown as ApiClient['getGraph'],
    getState: getState as unknown as ApiClient['getState'],
    saveState: saveState as unknown as ApiClient['saveState'],
    createPlan: createPlan as unknown as ApiClient['createPlan'],
    getLecture: vi.fn(async (_c: string, n: string) => ({
      status: 'ready' as const,
      lecture: makeLecture(n, 'degraded'),
    })) as unknown as ApiClient['getLecture'],
    getDocPage: vi.fn(async (_c: string, d: string, p: number) => makeDocPage(d, p)) as unknown as ApiClient['getDocPage'],
    getQuiz: vi.fn(async () => []) as unknown as ApiClient['getQuiz'],
    getAudio: vi.fn(async () => ({ status: 'missing' as const })) as unknown as ApiClient['getAudio'],
    getDiagram: vi.fn(async () => ({ status: 'pending' as const })) as unknown as ApiClient['getDiagram'],
    postEvents: vi.fn(async () => undefined) as unknown as ApiClient['postEvents'],
    ...options.overrides,
  });
  setApiClient(api);
  const pinia = options.pinia ?? createPinia();
  setActivePinia(pinia);
  if (options.plan !== undefined && options.plan !== null) {
    usePlanStore(pinia).setPlan(options.plan);
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/learn/:nodeId', name: 'learn', component: Learn },
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
      { path: '/c/:id/settings', name: 'settings', component: { template: '<div />' } },
      { path: '/c/:id/graph', name: 'graph', component: { template: '<div />' } },
    ],
  });
  await router.push(`/c/c_1/learn/${options.nodeId ?? 'n1'}`);
  await router.isReady();
  const wrapper = mount(Learn, { global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, pinia, router, saveState, createPlan, getState: () => state };
}

describe('Learn（WEB-07）', () => {
  it('AC1：五视图共享同一 nodeId，缺媒体/降级讲义展示占位且可继续阅读或练习', async () => {
    const { wrapper } = await mountLearn({ plan: makePlan('read') });
    expect(wrapper.get('[data-testid="learn-page"]').attributes('data-node-id')).toBe('n1');
    expect(wrapper.get('[data-testid="tab-lecture"]').text()).toContain('精简版');

    for (const tab of ['lecture', 'listen', 'diagram', 'source', 'practice'] as const) {
      await wrapper.get(`[data-testid="tab-${tab}"]`).trigger('click');
      await flushPromises();
      expect(wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe(tab);
      expect(wrapper.get('[data-testid="learn-content"]').attributes('data-node-id')).toBe('n1');
    }
    expect(wrapper.get('[data-testid="tab-diagram"]').text()).toContain('生成中');
  });

  it('AC2：无历史进度时按 modes[0] 选默认视图，关闭 AI 讲解后仅留原页与练习', async () => {
    const visual = await mountLearn({ plan: makePlan('visual') });
    expect(visual.wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe('diagram');

    const listen = await mountLearn({ plan: makePlan('listen') });
    expect(listen.wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe('listen');

    const practice = await mountLearn({ plan: makePlan('practice') });
    expect(practice.wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe('practice');

    setAiExplainEnabled(false);
    const aiOff = await mountLearn({ plan: makePlan('visual') });
    expect(aiOff.wrapper.find('[data-testid="tab-lecture"]').exists()).toBe(false);
    expect(aiOff.wrapper.find('[data-testid="tab-listen"]').exists()).toBe(false);
    expect(aiOff.wrapper.find('[data-testid="tab-diagram"]').exists()).toBe(false);
    expect(aiOff.wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe('source');
  });

  it('AC3：重入恢复 view（含 source 原页）、scrollY 与 audioMs', async () => {
    const savedState: UserStudyState = {
      ...emptyStudyState('c_1'),
      progress: {
        n1: { mode: 'read', view: 'source', sectionId: 'sec2', scrollY: 240, audioMs: 12500 },
      },
    };
    const { wrapper } = await mountLearn({ state: savedState, plan: makePlan('visual') });
    expect(wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe('source');
    const scroller = wrapper.get('[data-testid="learn-scroll-container"]').element as HTMLElement;
    expect(Math.abs(scroller.scrollTop - 240)).toBeLessThan(50);

    await wrapper.get('[data-testid="tab-listen"]').trigger('click');
    await flushPromises();
    expect(
      (wrapper.get('[data-testid="audio-position-ms"]').element as HTMLInputElement).value,
    ).toBe('12500');
  });

  it('AC4：手动切换视图后本次会话内返回再进入仍停留用户选择，且我哪里没懂写 misunderstood', async () => {
    const { wrapper, pinia, createPlan, getState } = await mountLearn({ plan: makePlan('visual') });
    await wrapper.get('[data-testid="tab-practice"]').trigger('click');
    await flushPromises();
    expect(getState().progress['n1']?.view).toBe('practice');

    // 同会话内重新挂载（模拟离开后返回）
    const reopened = await mountLearn({ pinia, state: getState(), plan: makePlan('visual') });
    expect(reopened.wrapper.get('[data-testid="learn-content"]').attributes('data-active-view')).toBe('practice');

    // “我哪里没懂”提交
    await reopened.wrapper.get('[data-testid="misunderstood-tag-0"]').trigger('click');
    await reopened.wrapper.get('[data-testid="misunderstood-submit"]').trigger('click');
    await flushPromises();
    expect(createPlan).not.toHaveBeenCalled(); // first mount's spy
    expect(reopened.createPlan).toHaveBeenCalledWith(
      'c_1',
      expect.objectContaining({ addMisunderstood: ['n1'] }),
    );
  });

  it('AC3 回归：滚动后 250ms 内切换节点不得把旧节点 scrollY 串写至新节点', async () => {
    vi.useFakeTimers();
    const { wrapper, getState } = await mountLearn({ plan: makePlan('read') });
    const scroller = wrapper.get('[data-testid="learn-scroll-container"]').element as HTMLElement;
    scroller.scrollTop = 320;
    await wrapper.get('[data-testid="learn-scroll-container"]').trigger('scroll');

    // 250ms 内立即点击下一节点 n2
    await wrapper.get('[data-testid="nav-next"]').trigger('click');
    await flushPromises();
    vi.advanceTimersByTime(400);
    await flushPromises();

    expect(wrapper.get('[data-testid="learn-page"]').attributes('data-node-id')).toBe('n2');
    expect(getState().progress['n1']?.scrollY).toBe(320);
    expect(getState().progress['n2']?.scrollY ?? 0).toBe(0);
  });

  it('课程级缓存与设置保留：同课切节点不重复拉图/计划/404 媒体，acknowledgePrivacy 保留 aiExplainEnabled', async () => {
    setAiExplainEnabled(false);
    acknowledgePrivacy();
    expect(isAiExplainEnabled()).toBe(false);
    setAiExplainEnabled(true);

    const getGraph = vi.fn(async () => makeGraph());
    const getAudio = vi.fn(async () => ({ status: 'missing' as const }));
    const getDiagram = vi.fn(async () => ({ status: 'missing' as const }));
    const { wrapper } = await mountLearn({
      plan: makePlan('read'),
      overrides: {
        getGraph: getGraph as unknown as ApiClient['getGraph'],
        getAudio: getAudio as unknown as ApiClient['getAudio'],
        getDiagram: getDiagram as unknown as ApiClient['getDiagram'],
      },
    });
    expect(getGraph).toHaveBeenCalledTimes(1);
    expect(getAudio).toHaveBeenCalledTimes(1);
    expect(getDiagram).toHaveBeenCalledTimes(1);

    await wrapper.get('[data-testid="nav-next"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="learn-page"]').attributes('data-node-id')).toBe('n2');
    expect(getGraph).toHaveBeenCalledTimes(1);
    expect(getAudio).toHaveBeenCalledTimes(1);
    expect(getDiagram).toHaveBeenCalledTimes(1);
  });
});
