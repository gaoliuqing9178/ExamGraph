import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph, DocPage, Lecture, Plan, UserStudyState } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, PlanRequest, StatePatch } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { ApiError } from '../api/errors.js';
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
  const createPlan = vi.fn(async (_courseId: string, _request: PlanRequest) => options.plan ?? makePlan('visual'));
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

  it('AC4：手动切换视图后本次会话内返回再进入仍停留用户选择，且防抖合并多次 tab POST /state，我哪里没懂写 misunderstood', async () => {
    vi.useFakeTimers();
    const { wrapper, pinia, createPlan, saveState, getState } = await mountLearn({ plan: makePlan('visual') });
    await wrapper.get('[data-testid="tab-lecture"]').trigger('click');
    await wrapper.get('[data-testid="tab-listen"]').trigger('click');
    await wrapper.get('[data-testid="tab-source"]').trigger('click');
    await wrapper.get('[data-testid="tab-practice"]').trigger('click');
    await flushPromises();
    // 900ms 防抖窗口内不立即发 4 次 POST /state
    expect(saveState).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(950);
    await flushPromises();
    expect(saveState).toHaveBeenCalledTimes(1);
    expect(getState().progress['n1']?.view).toBe('practice');
    vi.useRealTimers();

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

  it('节点级 404 媒体缓存与设置保留：同课切节点按 nodeId 独立查询、回切命中缓存，acknowledgePrivacy 保留 aiExplainEnabled', async () => {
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

    // 切到 n2：按 nodeId 隔离，必须独立检查 n2 是否已有音频/图表
    await wrapper.get('[data-testid="nav-next"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="learn-page"]').attributes('data-node-id')).toBe('n2');
    expect(getGraph).toHaveBeenCalledTimes(1);
    expect(getAudio).toHaveBeenCalledTimes(2);
    expect(getDiagram).toHaveBeenCalledTimes(2);

    // 切回 n1：命中 n1 的节点级缺失缓存，不重复触发 404
    await wrapper.get('[data-testid="nav-prev"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="learn-page"]').attributes('data-node-id')).toBe('n1');
    expect(getAudio).toHaveBeenCalledTimes(2);
    expect(getDiagram).toHaveBeenCalledTimes(2);
  });

  it('WEB-12：按需生成清除节点级 missing 缓存、轮询就绪并切换为播放器，配额耗尽展示恢复时间', async () => {
    vi.useFakeTimers();
    const generateAudio = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError('配额不足', {
          status: 422,
          code: 'TTS_BUDGET_EXCEEDED',
          url: '/api/v1/courses/c_1/audio/n1',
          details: { resetsAt: '2027-01-01T00:00:00.000Z' },
        }),
      )
      .mockResolvedValueOnce({ jobId: 'j_gen_1', cached: true });
    const getAudio = vi
      .fn()
      .mockResolvedValueOnce({ status: 'missing' as const })
      .mockResolvedValueOnce({
        status: 'ready' as const,
        asset: {
          hash: 'h_ready',
          nodeId: 'n1',
          voiceProfileId: 'zh-female-warm',
          storageKey: 'audio/h_ready.mp3',
          format: 'mp3' as const,
          durationMs: 12_000,
          status: 'ready' as const,
          segments: [{ sentenceId: 's0', startMs: 0, endMs: 12_000, text: '测试音频句' }],
        },
      });
    const postEvents = vi.fn(async () => undefined);
    const { wrapper, getState, saveState } = await mountLearn({
      state: {
        ...emptyStudyState('c_1'),
        nodeStates: {
          n1: { p: 0.4, source: 'quiz', updatedAt: '2026-12-25T00:00:00.000Z' },
        },
      },
      plan: makePlan('listen'),
      overrides: {
        getAudio: getAudio as unknown as ApiClient['getAudio'],
        generateAudio: generateAudio as unknown as ApiClient['generateAudio'],
        postEvents: postEvents as unknown as ApiClient['postEvents'],
      },
    });
    expect(wrapper.get('[data-testid="listen-placeholder"]').text()).toContain('语音未生成');

    // 第一次点击：422 配额耗尽，提示恢复时间
    await wrapper.get('[data-testid="listen-generate-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="listen-generate-error"]').text()).toContain(
      '2027-01-01T00:00:00.000Z',
    );

    // 第二次点击：成功入队，轮询返回 ready
    await wrapper.get('[data-testid="listen-generate-btn"]').trigger('click');
    await flushPromises();
    vi.advanceTimersByTime(200);
    await flushPromises();

    expect(wrapper.get('[data-testid="listen-panel"]').attributes('data-audio-status')).toBe('ready');
    expect(wrapper.get('[data-testid="subtitle-line-0"]').text()).toContain('测试音频句');

    // 听完 ≥90% 仅上报 audio_end，不改变掌握度 p（既不写服务端 nodeStates，也不发 saveState）
    saveState.mockClear();
    const audioEl = wrapper.get('audio').element as HTMLAudioElement;
    // 暂停态直接拖动至 95%（无实际 played 区间）不得上报 audio_end
    audioEl.currentTime = 11.4;
    await wrapper.get('[data-testid="listen-seek-bar"]').setValue('11400');
    await wrapper.get('[data-testid="listen-seek-bar"]').trigger('input');
    await flushPromises();
    expect(postEvents).not.toHaveBeenCalledWith(
      'c_1',
      expect.arrayContaining([expect.objectContaining({ action: 'audio_end', nodeId: 'n1' })]),
    );

    // 真实播放累计 11s / 12s >= 90% 时上报 audio_end 且不改 p（不调 saveState）
    saveState.mockClear();
    Object.defineProperty(audioEl, 'played', {
      configurable: true,
      value: { length: 1, start: () => 0, end: () => 11 },
    });
    audioEl.currentTime = 11;
    await wrapper.get('audio').trigger('timeupdate');
    await flushPromises();
    expect(postEvents).toHaveBeenCalledWith(
      'c_1',
      expect.arrayContaining([expect.objectContaining({ action: 'audio_end', nodeId: 'n1' })]),
    );
    expect(saveState).not.toHaveBeenCalled();
    expect(getState().nodeStates['n1']?.p).toBe(0.4);
    vi.useRealTimers();
  });

  it('P2 去重回归：navigateNode 切节点仅发 1 次 POST /state（不再与 watch 重复）', async () => {
    const saveState = vi.fn(async (_courseId: string, patch: StatePatch) =>
      applyStatePatch(emptyStudyState('c_1'), patch),
    );
    const { wrapper } = await mountLearn({
      plan: makePlan('read'),
      overrides: {
        saveState: saveState as unknown as ApiClient['saveState'],
      },
    });
    saveState.mockClear();

    await wrapper.get('[data-testid="nav-next"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="learn-page"]').attributes('data-node-id')).toBe('n2');
    expect(saveState).toHaveBeenCalledTimes(1);
    expect(saveState.mock.calls[0]?.[1]?.progress?.['n1']).toBeDefined();
  });

  it('WEB-08：KaTeX 公式+speech、生成来源与时间、degraded 以原页为准提示与术语表抽屉', async () => {
    const richLecture: Lecture = {
      ...makeLecture('n1', 'degraded'),
      outline: [
        {
          id: 'sec1',
          title: '公式讲解',
          body: '计算主机数。',
          formula: '2^{32-p} - 2',
          speech: '二的 32 减 p 次方减二',
          evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
        },
        {
          id: 'sec2',
          title: '无效公式降级',
          body: '回退原文。',
          formula: '\\frac{1}{',
          evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
        },
        {
          id: 'sec3',
          title: '常见边界',
          body: '注意边界。',
          evidence: [{ docId: 'd_1', page: 2, blocks: ['b2'] }],
        },
      ],
      workedExample: {
        stem: '求 /26 可用主机数',
        steps: [
          { text: '算主机位', formula: '32 - 26 = 6' },
          { text: '算地址总数', formula: '2^6 = 64' },
          { text: '减网络广播地址', formula: '64 - 2 = 62' },
        ],
        answer: '62',
        evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
      },
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const { wrapper } = await mountLearn({
        plan: makePlan('read'),
        overrides: {
          getLecture: vi.fn(async () => ({
            status: 'ready' as const,
            lecture: richLecture,
            generatedAt: 'Mon, 22 Dec 2026 08:00:00 GMT',
          })) as unknown as ApiClient['getLecture'],
        },
      });
      expect(wrapper.get('[data-testid="lecture-degraded-banner"]').text()).toContain('以原页为准');
      expect(wrapper.get('[data-testid="lecture-source-meta"]').text()).toContain('2026');
      expect(wrapper.findAll('.katex').length).toBeGreaterThanOrEqual(4);
      expect(wrapper.get('[data-testid="formula-speech"]').text()).toContain('二的 32 减 p 次方减二');
      expect(wrapper.get('[data-testid="formula-fallback"]').text()).toContain('\\frac{1}{');
      expect(errSpy).not.toHaveBeenCalled();

      // 术语表抽屉
      expect(wrapper.find('[data-testid="glossary-drawer"]').exists()).toBe(false);
      await wrapper.get('[data-testid="glossary-toggle"]').trigger('click');
      expect(wrapper.get('[data-testid="glossary-drawer"]').text()).toContain('CIDR');
      await wrapper.get('[data-testid="glossary-close"]').trigger('click');
      expect(wrapper.find('[data-testid="glossary-drawer"]').exists()).toBe(false);

      // 低覆盖但 status='verified' 时 tab 仍应显示「精简版」角标
      const lowVerified = await mountLearn({
        plan: makePlan('read'),
        overrides: {
          getLecture: vi.fn(async () => ({
            status: 'ready' as const,
            lecture: { ...makeLecture('n1', 'verified'), sourceCoverage: 0.45 },
          })) as unknown as ApiClient['getLecture'],
        },
      });
      expect(lowVerified.wrapper.get('[data-testid="tab-lecture"]').text()).toContain('精简版');
    } finally {
      errSpy.mockRestore();
    }
  });

  it('WEB-09：三题型作答、/grade 仅传 itemId+answer、随堂 clamp 更新并保留 done、自检失败触发重排', async () => {
    const grade = vi.fn(async (itemId: string, answer: string) => ({
      correct: (itemId === 'i1' && answer === 'A') || (itemId === 'i2' && answer === 'true') || (itemId === 'i3' && answer === '62'),
      explanation: `解析 ${itemId}`,
    }));
    const postEvents = vi.fn(async () => undefined);
    const quizList = [
      {
        id: 'i1', courseId: 'c_1', chapterId: 'ch1', nodeId: 'n1', qtype: 'single_choice' as const,
        stem: '单选', options: [{ key: 'A' as const, text: '对' }, { key: 'B' as const, text: '错' }],
        evidence: [], trustTier: 'human_verified' as const, usage: 'inline' as const,
      },
      {
        id: 'i2', courseId: 'c_1', chapterId: 'ch1', nodeId: 'n1', qtype: 'true_false' as const,
        stem: '判断', evidence: [], trustTier: 'template_generated' as const, usage: 'inline' as const,
      },
      {
        id: 'i3', courseId: 'c_1', chapterId: 'ch1', nodeId: 'n1', qtype: 'numeric_fill' as const,
        stem: '数值', evidence: [], trustTier: 'ai_dual_verified' as const, usage: 'inline' as const,
      },
      {
        id: 's1', courseId: 'c_1', chapterId: 'ch1', nodeId: 'n1', qtype: 'true_false' as const,
        stem: '自检1', evidence: [], trustTier: 'human_verified' as const, usage: 'selfcheck' as const,
      },
    ];
    const startState: UserStudyState = {
      ...emptyStudyState('c_1'),
      done: ['n1'],
      nodeStates: {
        n1: { p: 0.6, source: 'completed', updatedAt: '2026-12-22T00:00:00.000Z' },
      },
    };
    const { wrapper, pinia, getState, createPlan } = await mountLearn({
      state: startState,
      plan: makePlan('practice'),
      overrides: {
        getQuiz: vi.fn(async () => quizList) as unknown as ApiClient['getQuiz'],
        grade: grade as unknown as ApiClient['grade'],
        postEvents: postEvents as unknown as ApiClient['postEvents'],
      },
    });
    expect(wrapper.get('[data-testid="open-selfcheck-section"]').text()).toContain('不判分');

    await wrapper.get('[data-testid="practice-option-i1-A"]').setValue(true);
    await wrapper.get('[data-testid="practice-submit-i1"]').trigger('click');
    await wrapper.get('[data-testid="practice-option-i2-true"]').setValue(true);
    await wrapper.get('[data-testid="practice-submit-i2"]').trigger('click');
    await wrapper.get('[data-testid="practice-numeric-i3"]').setValue('99');
    await wrapper.get('[data-testid="practice-submit-i3"]').trigger('click');
    await flushPromises();

    // AC2：判分仅传 itemId + answer
    expect(grade.mock.calls).toEqual([
      ['i1', 'A'],
      ['i2', 'true'],
      ['i3', '99'],
    ]);
    // AC3：0.7 * 0.6 + 0.3 * (2/3) = 0.62，且保留 done=['n1']
    expect(getState().nodeStates['n1']?.p).toBeCloseTo(0.62, 12);
    expect(getState().done).toEqual(['n1']);
    expect(wrapper.get('[data-testid="inline-mastery-summary"]').attributes('data-updated-p')).toBeDefined();
    expect(wrapper.get('[data-testid="inline-mastery-summary"]').text()).toContain('已保留完成状态');
    expect(postEvents).toHaveBeenCalledWith(
      'c_1',
      expect.arrayContaining([expect.objectContaining({ action: 'practice', nodeId: 'n1' })]),
    );

    // 自检失败 → 移出 done、p<=0.50、调用 POST /plan 带 addSelfcheckFailed 并写入 planStore.lastDiff
    await wrapper.get('[data-testid="practice-option-s1-false"]').setValue(true);
    await wrapper.get('[data-testid="practice-submit-s1"]').trigger('click');
    await flushPromises();
    expect(createPlan).toHaveBeenCalledWith(
      'c_1',
      expect.objectContaining({ addSelfcheckFailed: ['n1'] }),
    );
    const planCall = createPlan.mock.calls.at(-1)?.[1];
    expect(planCall?.state.done).toEqual([]);
    expect(planCall?.state.nodeStates['n1']?.p).toBe(0.5);
    expect(usePlanStore(pinia).consumeLastDiff('c_1')).not.toBeNull();

    // 未完成节点随堂结算文案应提示「不改变完成状态」
    const notDone = await mountLearn({
      state: {
        ...emptyStudyState('c_1'),
        nodeStates: {
          n1: { p: 0.6, source: 'default', updatedAt: '2026-12-22T00:00:00.000Z' },
        },
      },
      plan: makePlan('practice'),
      overrides: {
        getQuiz: vi.fn(async () => [quizList[0]!]) as unknown as ApiClient['getQuiz'],
        grade: grade as unknown as ApiClient['grade'],
        postEvents: postEvents as unknown as ApiClient['postEvents'],
      },
    });
    await notDone.wrapper.get('[data-testid="practice-option-i1-A"]').setValue(true);
    await notDone.wrapper.get('[data-testid="practice-submit-i1"]').trigger('click');
    await flushPromises();
    expect(notDone.wrapper.get('[data-testid="inline-mastery-summary"]').text()).toContain('不改变完成状态');
  });

  it('GATE-02 AC3 回归：Learn 标记完成严格按 §4.8 max(p, p′)，不硬编码 0.9', async () => {
    const cases: { target: 60 | 80 | 90; pPost: number; prevP: number; expected: number }[] = [
      { target: 80, pPost: 0.85, prevP: 0.3, expected: 0.85 },
      { target: 90, pPost: 0.92, prevP: 0.3, expected: 0.92 },
      { target: 80, pPost: 0.85, prevP: 0.95, expected: 0.95 },
    ];
    for (const item of cases) {
      const startState: UserStudyState = {
        ...emptyStudyState('c_1'),
        target: item.target,
        params: { target: item.target, pPost: item.pPost, margin: 5 },
        nodeStates: {
          n1: { p: item.prevP, source: 'quiz', updatedAt: '2026-12-22T00:00:00.000Z' },
        },
      };
      const { wrapper, getState } = await mountLearn({ state: startState, plan: makePlan('read') });
      await wrapper.get('[data-testid="action-complete"]').trigger('click');
      await flushPromises();
      expect(getState().done).toContain('n1');
      expect(getState().nodeStates['n1']?.p).toBe(item.expected);
      expect(getState().nodeStates['n1']?.source).toBe('completed');
    }
  });

  it('GATE-02 AC2 回归：429 显式提示并支持重试，不吞错伪装成生成中或缺失', async () => {
    const getLecture = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('请求过于频繁', { status: 429, url: '/lectures/n1' }))
      .mockResolvedValueOnce({ status: 'ready' as const, lecture: makeLecture('n1', 'verified') });
    const getDocPage = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('请求过于频繁', { status: 429, url: '/doc-pages' }))
      .mockResolvedValueOnce(makeDocPage('d_1', 1));
    const { wrapper } = await mountLearn({
      plan: makePlan('read'),
      overrides: {
        getLecture: getLecture as unknown as ApiClient['getLecture'],
        getDocPage: getDocPage as unknown as ApiClient['getDocPage'],
      },
    });

    // 讲义 429 → 显式错误与重试，不得显示「生成中」
    expect(wrapper.get('[data-testid="tab-lecture"]').text()).toContain('加载失败');
    expect(wrapper.get('[data-testid="tab-lecture"]').text()).not.toContain('生成中');
    expect(wrapper.get('[data-testid="lecture-error"]').text()).toContain('429');
    await wrapper.get('[data-testid="lecture-retry"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="lecture-error"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="lecture-source-meta"]').exists()).toBe(true);

    // 切换至原页 tab 才触发 getDocPage；429 → 显式错误与重试
    expect(getDocPage).toHaveBeenCalledTimes(0);
    await wrapper.get('[data-testid="tab-source"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="source-error"]').text()).toContain('429');
    await wrapper.get('[data-testid="source-retry"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="source-error"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="source-panel"]').text()).toContain('CIDR');
  });

  it('GATE-02 AC2 回归：lecture 默认视图按需延迟加载 docPage 与 quiz，且 429 媒体不污染课程缺失缓存', async () => {
    const getDocPage = vi.fn(async (_c: string, d: string, p: number) => makeDocPage(d, p));
    const getQuiz = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('请求过于频繁', { status: 429, url: '/quiz' }))
      .mockResolvedValueOnce([
        {
          id: 'q1', courseId: 'c_1', chapterId: 'ch1', nodeId: 'n1', qtype: 'true_false' as const,
          stem: '测试题', evidence: [], trustTier: 'template_generated' as const, usage: 'inline' as const,
        },
      ]);
    const getAudio = vi
      .fn()
      .mockResolvedValueOnce({ status: 'error' as const })
      .mockResolvedValueOnce({ status: 'missing' as const });
    const { wrapper } = await mountLearn({
      plan: makePlan('read'),
      overrides: {
        getDocPage: getDocPage as unknown as ApiClient['getDocPage'],
        getQuiz: getQuiz as unknown as ApiClient['getQuiz'],
        getAudio: getAudio as unknown as ApiClient['getAudio'],
      },
    });
    expect(getDocPage).toHaveBeenCalledTimes(0);
    expect(getQuiz).toHaveBeenCalledTimes(0);
    expect(getAudio).toHaveBeenCalledTimes(1);

    // 切到 practice 第一次遇 429 不缓存空数组
    await wrapper.get('[data-testid="tab-practice"]').trigger('click');
    await flushPromises();
    expect(getQuiz).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="quiz-error"]').text()).toContain('429');

    // 切到下一个节点：audio 先前是 error 而非 missing，应允许重试请求
    await wrapper.get('[data-testid="nav-next"]').trigger('click');
    await flushPromises();
    expect(getAudio).toHaveBeenCalledTimes(2);
  });

  it('GATE-02 AC2 回归：pagehide 在 tab 防抖窗口内以 keepalive 立即落盘', async () => {
    vi.useFakeTimers();
    const { wrapper, saveState } = await mountLearn({ plan: makePlan('visual') });
    await wrapper.get('[data-testid="tab-source"]').trigger('click');
    await flushPromises();
    expect(saveState).toHaveBeenCalledTimes(0);

    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();
    expect(saveState).toHaveBeenCalledTimes(1);
    expect(saveState).toHaveBeenCalledWith(
      'c_1',
      expect.objectContaining({ progress: expect.objectContaining({ n1: expect.objectContaining({ view: 'source' }) }) }),
      { keepalive: true },
    );
    // 再次 pagehide 无脏定时器时不再重复发送
    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();
    expect(saveState).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('GATE-02 AC2 回归：进入学习页批量预取本课讲义与主原页，切换节点零重复单点请求且跳过未变进度保存', async () => {
    const getLectures = vi.fn(async () => ({
      lectures: [makeLecture('n1', 'verified'), makeLecture('n2', 'verified')],
      generatedAtByNode: {},
    }));
    const getDocPages = vi.fn(async (_c: string, docId: string, pages: readonly number[]) =>
      pages.map((p) => makeDocPage(docId, p)),
    );
    const getLecture = vi.fn(async () => ({ status: 'pending' as const }));
    const getDocPage = vi.fn(async (_c: string, d: string, p: number) => makeDocPage(d, p));
    const saveState = vi.fn(async (_c: string, patch: StatePatch) => applyStatePatch(emptyStudyState('c_1'), patch));
    const { wrapper } = await mountLearn({
      state: {
        ...emptyStudyState('c_1'),
        progress: {
          n1: { mode: 'read', view: 'lecture', scrollY: 0, audioMs: 0 },
          n2: { mode: 'read', view: 'lecture', scrollY: 0, audioMs: 0 },
        },
      },
      plan: makePlan('read'),
      overrides: {
        getLectures: getLectures as unknown as ApiClient['getLectures'],
        getDocPages: getDocPages as unknown as ApiClient['getDocPages'],
        getLecture: getLecture as unknown as ApiClient['getLecture'],
        getDocPage: getDocPage as unknown as ApiClient['getDocPage'],
        saveState: saveState as unknown as ApiClient['saveState'],
      },
    });
    expect(getLectures).toHaveBeenCalledTimes(1);
    expect(getDocPages).toHaveBeenCalledTimes(1);
    expect(getLecture).toHaveBeenCalledTimes(0);

    await wrapper.get('[data-testid="tab-source"]').trigger('click');
    await flushPromises();
    expect(getDocPage).toHaveBeenCalledTimes(0);

    await wrapper.get('[data-testid="nav-next"]').trigger('click');
    await flushPromises();
    expect(getLecture).toHaveBeenCalledTimes(0);
    expect(getDocPage).toHaveBeenCalledTimes(0);
    expect(getLectures).toHaveBeenCalledTimes(1);
    expect(getDocPages).toHaveBeenCalledTimes(1);

    // n2 未做任何交互且已有保存进度，切回 n1 不应再发多余 POST /state
    saveState.mockClear();
    await wrapper.get('[data-testid="nav-prev"]').trigger('click');
    await flushPromises();
    expect(saveState).toHaveBeenCalledTimes(0);
  });
});
