import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph, Plan, PlanParams, PlanTask, UserStudyState } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import type { ApiClient, StatePatch } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { MODE_BADGES } from '../lib/plan.js';
import { usePlanStore } from '../stores/plan.js';
import {
  applyStatePatch,
  createFakeApi,
  emptyCourseGraph,
  emptyStudyState,
} from '../testing/fake-api.js';
import PlanView from './Plan.vue';

const mounted: VueWrapper[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
});

beforeEach(() => {
  window.localStorage.clear();
});

function makeGraph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  const node = (id: string, title: string) => ({
    id,
    chapterId: 'ch1',
    title,
    summary: '',
    nodeType: 'concept' as const,
    difficulty: 1 as const,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: 25,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  });
  return {
    ...base,
    chapters: [{ id: 'ch1', title: '第一章 基础', order: 0 }],
    nodes: [node('n1', '节点一'), node('n2', '节点二'), node('n3', '节点三'), node('n4', '节点四')],
  };
}

function makeTask(id: string, overrides: Partial<PlanTask> = {}): PlanTask {
  const nodeId = overrides.nodeId ?? id.split(':')[0] ?? id;
  return {
    id,
    nodeId,
    day: 1,
    minutes: 20,
    kind: 'core',
    gain: 3.5,
    floor: false,
    stability: 'robust',
    explain: {
      gain: 3.5,
      minutes: 20,
      prereqs: [],
      signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
      confidence: 0.8,
    },
    modes: ['read'],
    confusion: 0.4,
    diagram: 'none',
    lectureStatus: 'pending',
    audioStatus: 'none',
    ...overrides,
  };
}

function makePlan(tasks: PlanTask[], overrides: Partial<Plan['expected']> = {}): Plan {
  return {
    tasks,
    sprint: [],
    defer: [],
    expected: { before: 40, after: 70, target: 80, threshold: 80, feasible: false, ...overrides },
    warnings: [],
    design: {
      judgments: tasks.map((task) => ({
        nodeId: task.nodeId,
        confusion: task.confusion,
        factors: {
          difficulty: 0.5,
          chainDepth: 0.25,
          timeCost: 0.4,
          unmastered: 0.65,
          relationLoad: 0.3,
          penalty: 0,
        },
        diagram: task.diagram,
        modes: task.modes,
      })),
      diagramQueue: tasks.filter((task) => task.diagram === 'required').map((task) => task.nodeId),
      audioQueue: tasks.filter((task) => task.modes.includes('listen')).map((task) => task.nodeId),
      summary: { totalNodes: tasks.length, diagramRequired: 0, listenFirst: 0 },
    },
  };
}

function buildApi(options: {
  state: UserStudyState;
  graph?: CourseGraph;
  createPlan: (request: { state: UserStudyState; params: PlanParams }) => Plan;
}): { api: ApiClient; saveState: ReturnType<typeof vi.fn>; createPlan: ReturnType<typeof vi.fn> } {
  let current = options.state;
  const saveState = vi.fn(async (_courseId: string, patch: StatePatch) => {
    current = applyStatePatch(current, patch);
    return current;
  });
  const createPlan = vi.fn(async (_courseId: string, request: { state: UserStudyState; params: PlanParams }) =>
    options.createPlan(request),
  );
  const api = createFakeApi({
    getState: vi.fn(async () => current) as unknown as ApiClient['getState'],
    getGraph: vi.fn(async () => options.graph ?? makeGraph()) as unknown as ApiClient['getGraph'],
    saveState: saveState as unknown as ApiClient['saveState'],
    createPlan: createPlan as unknown as ApiClient['createPlan'],
  });
  return { api, saveState, createPlan };
}

async function mountPlan(
  api: ApiClient,
  pinia = createPinia(),
): Promise<{ wrapper: VueWrapper; router: Router; pinia: ReturnType<typeof createPinia> }> {
  setApiClient(api);
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/plan', name: 'plan', component: PlanView },
      { path: '/c/:id/learn/:nodeId', name: 'learn', component: { template: '<div />' } },
    ],
  });
  await router.push('/c/c_1/plan');
  await router.isReady();
  const wrapper = mount(PlanView, { global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router, pinia };
}

describe('Plan（WEB-06）', () => {
  it('AC1：feasible=false 显示告警条；点击「增加每日时长」写回参数并重算', async () => {
    const state: UserStudyState = {
      ...emptyStudyState('c_1'),
      target: 80,
      dailyBudget: [{ date: '2026-12-21', minutes: 60 }],
    };
    const tasks = [makeTask('n1:core', { nodeId: 'n1', minutes: 20 })];
    const { api, saveState, createPlan } = buildApi({
      state,
      createPlan: (request) =>
        makePlan(tasks, {
          before: 40,
          after: request.state.dailyBudget.some((entry) => entry.minutes >= 90) ? 86 : 70,
          target: request.state.target,
          threshold: request.state.target,
          feasible: request.state.dailyBudget.some((entry) => entry.minutes >= 90),
        }),
    });
    const { wrapper } = await mountPlan(api);

    expect(wrapper.get('[data-testid="infeasible-alert"]').isVisible()).toBe(true);
    expect(wrapper.get('[data-testid="expected-before"]').text()).toContain('40');
    expect(wrapper.get('[data-testid="expected-after"]').text()).toContain('70');
    expect(wrapper.get('[data-testid="expected-target"]').text()).toContain('80');

    await wrapper.get('[data-testid="increase-budget"]').trigger('click');
    await flushPromises();

    expect(saveState).toHaveBeenCalledWith('c_1', {
      dailyBudget: [{ date: '2026-12-21', minutes: 90 }],
    });
    expect(createPlan).toHaveBeenCalledTimes(2);
    const secondRequest = createPlan.mock.calls[1]?.[1] as { state: UserStudyState };
    expect(secondRequest.state.dailyBudget).toEqual([{ date: '2026-12-21', minutes: 90 }]);
    expect(wrapper.get('[data-testid="param-change"]').text()).toContain('每日预算');
    expect(wrapper.get('[data-testid="param-change"]').text()).toContain('60');
    expect(wrapper.get('[data-testid="param-change"]').text()).toContain('90');
    expect(wrapper.get('[data-testid="expected-after"]').text()).toContain('86');
    expect(wrapper.find('[data-testid="infeasible-alert"]').exists()).toBe(false);
  });

  it('AC1：点击「降低目标分」写入目标分与 p′/margin，并触发重算', async () => {
    const state: UserStudyState = {
      ...emptyStudyState('c_1'),
      target: 80,
      dailyBudget: [{ date: '2026-12-21', minutes: 60 }],
    };
    const tasks = [makeTask('n1:core', { nodeId: 'n1' })];
    const { api, saveState, createPlan } = buildApi({
      state,
      createPlan: (request) => {
        const target = request.params.target;
        return makePlan(tasks, {
          before: 40,
          after: 70,
          target,
          threshold: target + request.params.margin,
          feasible: target <= 60,
        });
      },
    });
    const { wrapper } = await mountPlan(api);

    await wrapper.get('[data-testid="lower-target"]').trigger('click');
    await flushPromises();

    expect(saveState).toHaveBeenCalledWith('c_1', {
      target: 60,
      params: { target: 60, pPost: 0.7, margin: 5 },
    });
    expect(createPlan).toHaveBeenCalledTimes(2);
    const request = createPlan.mock.calls[1]?.[1] as { params: PlanParams };
    expect(request.params).toMatchObject({ target: 60, pPost: 0.7, margin: 5 });
    expect(wrapper.get('[data-testid="param-change"]').text()).toContain('目标分 80 → 60');
    expect(wrapper.get('[data-testid="expected-target"]').text()).toContain('60');
    expect(wrapper.find('[data-testid="infeasible-alert"]').exists()).toBe(false);
  });

  it('AC2：每张卡片徽章与 plan.tasks[].modes[0] 一致（不一致数 0）', async () => {
    const state = emptyStudyState('c_1');
    const tasks = [
      makeTask('n1:core', { nodeId: 'n1', modes: ['listen', 'read'] }),
      makeTask('n2:core', { nodeId: 'n2', modes: ['practice', 'visual', 'read'] }),
      makeTask('n3:core', { nodeId: 'n3', modes: ['visual', 'practice', 'read'] }),
      makeTask('n4:core', { nodeId: 'n4', modes: ['read', 'practice'], day: 2 }),
    ];
    const { api } = buildApi({ state, createPlan: () => makePlan(tasks, { feasible: true }) });
    const { wrapper } = await mountPlan(api);

    const cards = wrapper.findAll('[data-testid="task-card"]');
    expect(cards).toHaveLength(tasks.length);
    let mismatches = 0;
    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];
      const expectedMode = tasks[index]?.modes[0];
      expect(card).toBeDefined();
      if (expectedMode === undefined) continue;
      const modeAttr = card?.attributes('data-mode');
      const badge = card?.get('[data-testid="mode-badge"]');
      if (modeAttr !== expectedMode || badge?.attributes('data-mode') !== expectedMode) {
        mismatches += 1;
      }
      if (badge === undefined || !badge.text().includes(MODE_BADGES[expectedMode].label)) {
        mismatches += 1;
      }
    }
    expect(mismatches).toBe(0);
  });

  it('AC3：标记完成写 state.done 并重算；1 秒内刷新卡片，保留锁定项，横幅数值与新旧任务一致', async () => {
    const state: UserStudyState = {
      ...emptyStudyState('c_1'),
      dailyBudget: [{ date: '2026-12-21', minutes: 90 }],
      progress: { n2: { mode: 'read' } },
    };
    const before = [
      makeTask('t1', { nodeId: 'n1', minutes: 20 }),
      makeTask('t2', { nodeId: 'n2', minutes: 30 }),
    ];
    const after = [
      makeTask('t2', { nodeId: 'n2', minutes: 30 }),
      makeTask('t4', { nodeId: 'n4', minutes: 25 }),
    ];
    let call = 0;
    const { api, saveState, createPlan } = buildApi({
      state,
      createPlan: (request) => {
        call += 1;
        if (call === 1) return makePlan(before, { after: 70, feasible: false });
        expect(request.state.done).toContain('n1');
        return makePlan(after, { before: 50, after: 85, feasible: true });
      },
    });
    const { wrapper } = await mountPlan(api);
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(2);
    expect(
      wrapper.get('[data-testid="task-card"][data-task-id="t2"]').attributes('data-locked'),
    ).toBe('true');

    const startedAt = Date.now();
    await wrapper
      .get('[data-testid="task-card"][data-task-id="t1"] [data-testid="complete-task"]')
      .trigger('click');
    await flushPromises();
    const elapsedMs = Date.now() - startedAt;

    expect(saveState).toHaveBeenCalledWith('c_1', {
      done: ['n1'],
      nodeStates: {
        n1: expect.objectContaining({
          p: 0.85,
          source: 'completed',
        }),
      },
    });
    expect(createPlan).toHaveBeenCalledTimes(2);
    expect(elapsedMs).toBeLessThan(1000);

    const ids = wrapper
      .findAll('[data-testid="task-card"]')
      .map((card) => card.attributes('data-task-id'));
    expect(ids).toEqual(['t2', 't4']);
    expect(
      wrapper.get('[data-testid="task-card"][data-task-id="t2"]').attributes('data-locked'),
    ).toBe('true');
    expect(wrapper.get('[data-testid="task-card"][data-task-id="t2"] [data-testid="task-minutes"]').text()).toContain('30');

    const banner = wrapper.get('[data-testid="change-banner"]');
    expect(banner.text()).toContain('新增 1 项');
    expect(banner.text()).toContain('顺延 0 项');
    expect(banner.text()).toContain('移出 1 项');
    const details = wrapper.get('[data-testid="change-details"]').text();
    expect(details).toContain('t1');
    expect(details).toContain('20');
    expect(details).toContain('t4');
    expect(details).toContain('25');

    // 完成后出现自检提示，可跳过
    expect(wrapper.get('[data-testid="selfcheck-prompt"]').text()).toContain('1 分钟');
    expect(wrapper.get('[data-testid="selfcheck-prompt"]').text()).toContain('2 道题');
    await wrapper.get('[data-testid="skip-selfcheck"]').trigger('click');
    expect(wrapper.find('[data-testid="selfcheck-prompt"]').exists()).toBe(false);
  });

  it('AC3：完成后选择「开始自检」进入当前节点的学习路由并带 selfcheck 标记', async () => {
    const state: UserStudyState = { ...emptyStudyState('c_1'), dailyBudget: [{ date: '2026-12-21', minutes: 60 }] };
    let call = 0;
    const { api } = buildApi({
      state,
      createPlan: () => {
        call += 1;
        if (call === 1) return makePlan([makeTask('t1', { nodeId: 'n1' })]);
        return makePlan([], { feasible: true, before: 50, after: 50 });
      },
    });
    const { wrapper, router } = await mountPlan(api);
    await wrapper.get('[data-testid="complete-task"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="start-selfcheck"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/c/c_1/learn/n1');
    expect(router.currentRoute.value.query['selfcheck']).toBe('1');
  });

  it('AC4：音频未就绪（pending/none）在卡片标注灰点，开始学习链接指向正确节点', async () => {
    const state = emptyStudyState('c_1');
    const tasks = [
      makeTask('n1:core', { nodeId: 'n1', audioStatus: 'pending' }),
      makeTask('n2:core', { nodeId: 'n2', audioStatus: 'none' }),
    ];
    const { api } = buildApi({ state, createPlan: () => makePlan(tasks, { feasible: true }) });
    const { wrapper } = await mountPlan(api);

    const card1 = wrapper.get('[data-testid="task-card"][data-node-id="n1"]');
    const card2 = wrapper.get('[data-testid="task-card"][data-node-id="n2"]');
    expect(card1.get('[data-testid="audio-readiness"]').text()).toContain('音频未就绪');
    expect(card1.get('[data-testid="audio-readiness"] .dot').classes()).toContain('gray-dot');
    expect(card1.get('[data-testid="start-learning"]').attributes('href')).toBe('/c/c_1/learn/n1');
    expect(card2.get('[data-testid="audio-readiness"]').text()).toContain('音频未就绪');
    expect(card2.get('[data-testid="start-learning"]').attributes('href')).toBe('/c/c_1/learn/n2');
    expect(card2.get('[data-testid="start-learning"]').attributes('disabled')).toBeUndefined();
  });

  it('按天任务流：同一天连续 3 个 core 合并为学习会话，仍保留每个任务节点入口', async () => {
    const state = emptyStudyState('c_1');
    const tasks = [
      makeTask('n1:core', { nodeId: 'n1', minutes: 15 }),
      makeTask('n2:core', { nodeId: 'n2', minutes: 15 }),
      makeTask('n3:core', { nodeId: 'n3', minutes: 15 }),
      makeTask('n4:practice', { nodeId: 'n4', minutes: 30, kind: 'practice', day: 2 }),
    ];
    const { api } = buildApi({ state, createPlan: () => makePlan(tasks, { feasible: true }) });
    const { wrapper } = await mountPlan(api);

    expect(wrapper.findAll('[data-testid="plan-day"]')).toHaveLength(2);
    const sessions = wrapper.findAll('[data-testid="learning-session"]');
    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.attributes('data-merged')).toBe('true');
    expect(sessions[0]?.findAll('[data-testid="task-card"]')).toHaveLength(3);
    expect(sessions[1]?.attributes('data-merged')).toBe('false');
    const hrefs = wrapper
      .findAll('[data-testid="start-learning"]')
      .map((link) => link.attributes('href'));
    expect(hrefs).toEqual([
      '/c/c_1/learn/n1',
      '/c/c_1/learn/n2',
      '/c/c_1/learn/n3',
      '/c/c_1/learn/n4',
    ]);
  });

  it('GATE-02 AC3 回归：Plan 标记完成按 §4.8 写 nodeStates（target=60/80/90 与 prevP=0.95）', async () => {
    const cases: { target: 60 | 80 | 90; pPost: number; prevP: number; expected: number }[] = [
      { target: 60, pPost: 0.7, prevP: 0.3, expected: 0.7 },
      { target: 80, pPost: 0.85, prevP: 0.3, expected: 0.85 },
      { target: 90, pPost: 0.92, prevP: 0.3, expected: 0.92 },
      { target: 80, pPost: 0.85, prevP: 0.95, expected: 0.95 },
    ];
    for (const item of cases) {
      const state: UserStudyState = {
        ...emptyStudyState('c_1'),
        target: item.target,
        params: { target: item.target, pPost: item.pPost, margin: 5 },
        nodeStates: {
          n1: { p: item.prevP, source: 'quiz', updatedAt: '2026-12-22T00:00:00.000Z' },
        },
      };
      const { api, saveState } = buildApi({
        state,
        createPlan: () => makePlan([makeTask('n1:core', { nodeId: 'n1' })], { feasible: true }),
      });
      const { wrapper } = await mountPlan(api);
      await wrapper.get('[data-testid="complete-task"]').trigger('click');
      await flushPromises();
      const patch = saveState.mock.calls[0]?.[1] as StatePatch;
      expect(patch.done).toContain('n1');
      expect(patch.nodeStates?.['n1']?.p).toBe(item.expected);
      expect(patch.nodeStates?.['n1']?.source).toBe('completed');
    }
  });

  it('GATE-02 §八.3：消费 planStore.lastDiff 并按日变动区分 提前/顺延/调整', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = usePlanStore(pinia);
    store.setLastDiff('c_1', {
      added: [makeTask('n4:core', { nodeId: 'n4', day: 1, minutes: 20 })],
      removed: [],
      moved: [
        {
          previous: makeTask('n1:core', { nodeId: 'n1', day: 2, minutes: 20 }),
          next: makeTask('n1:core', { nodeId: 'n1', day: 1, minutes: 20 }),
        },
        {
          previous: makeTask('n2:core', { nodeId: 'n2', day: 1, minutes: 20 }),
          next: makeTask('n2:core', { nodeId: 'n2', day: 2, minutes: 20 }),
        },
        {
          previous: makeTask('n3:core', { nodeId: 'n3', day: 1, minutes: 20 }),
          next: makeTask('n3:core', { nodeId: 'n3', day: 1, minutes: 25 }),
        },
      ],
      counts: { added: 1, moved: 3, removed: 0 },
    });
    const { api } = buildApi({
      state: emptyStudyState('c_1'),
      createPlan: () => makePlan([makeTask('n1:core', { nodeId: 'n1' })], { feasible: true }),
    });
    const { wrapper } = await mountPlan(api, pinia);
    const details = wrapper.get('[data-testid="change-details"]').text();
    expect(details).toContain('提前：n1:core');
    expect(details).toContain('顺延：n2:core');
    expect(details).toContain('调整：n3:core');
    expect(store.consumeLastDiff('c_1')).toBeNull();
  });
});
