import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph, Plan, PlanParams, PlanTask, UserStudyState } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import type { ApiClient, PlanDryRunRequest, StatePatch } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import {
  applyStatePatch,
  createFakeApi,
  emptyCourseGraph,
  emptyStudyState,
} from '../testing/fake-api.js';
import TierList from './TierList.vue';

const mounted: VueWrapper[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
});

beforeEach(() => {
  window.localStorage.clear();
});

function makeGraph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  const node = (id: string, title: string, confidence: number) => ({
    id,
    chapterId: 'ch1',
    title,
    summary: `${title} 的摘要`,
    nodeType: 'concept' as const,
    difficulty: 1 as const,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: 20,
      confidence,
      shares: { scope: 0.4, exam: 0.3, homework: 0.2, outline: 0.1 },
    },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  });
  return {
    ...base,
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    nodes: [
      node('n1', '节点一', 0.9),
      node('n2', '节点二', 0.6),
      node('n3', '节点三', 0.7),
      node('n_extra', '节点四', 0.4),
      node('n4', '节点五', 0.5),
      node('n5', '节点六', 0.3),
    ],
  };
}

function makeTask(id: string, nodeId: string, minutes: number, gain: number, floor = false): PlanTask {
  return {
    id,
    nodeId,
    day: 1,
    minutes,
    kind: 'core',
    gain,
    floor,
    explain: {
      gain,
      minutes,
      prereqs: [],
      signals: { scope: 0.4, exam: 0.3, homework: 0.2, outline: 0.1 },
      confidence: 0.8,
      risk: '按现有信号估算',
    },
    modes: ['read'],
    confusion: 0.4,
    diagram: 'none',
    lectureStatus: 'pending',
    audioStatus: 'none',
  };
}

function deferItem(nodeId: string, reason: 'low_ratio' | 'long_chain' | 'low_signal') {
  return {
    nodeId,
    reason,
    explain: {
      gain: 1.2,
      minutes: 20,
      prereqs: [{ nodeId: 'n1', minutes: 10 }],
      signals: { scope: 0.1, exam: 0.1, homework: 0.1, outline: 0.1 },
      confidence: 0.4,
      risk: '仅基于现有样本估算，如老师口头强调请一键纳入',
    },
  };
}

function makePlan(tasks: PlanTask[], overrides: Partial<Plan> = {}): Plan {
  return {
    tasks,
    sprint: ['n3'],
    defer: [
      deferItem('n_extra', 'low_ratio'),
      deferItem('n4', 'long_chain'),
      deferItem('n5', 'low_signal'),
    ],
    expected: { before: 40, after: 70, target: 80, threshold: 80, feasible: false },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: { totalNodes: 0, diagramRequired: 0, listenFirst: 0 },
    },
    ...overrides,
  };
}

interface BuildOptions {
  state: UserStudyState;
  beforePlan: Plan;
  previewPlan: Plan;
  afterPlan?: Plan;
}

function buildApi(options: BuildOptions): {
  api: ApiClient;
  saveState: ReturnType<typeof vi.fn>;
  createPlan: ReturnType<typeof vi.fn>;
  dryRunPlan: ReturnType<typeof vi.fn>;
  getState: ReturnType<typeof vi.fn>;
} {
  let current = options.state;
  let planCall = 0;
  const getState = vi.fn(async () => current);
  const saveState = vi.fn(async (_courseId: string, patch: StatePatch) => {
    current = applyStatePatch(current, patch);
    return current;
  });
  const createPlan = vi.fn(async (_courseId: string, _request: { state: UserStudyState; params: PlanParams }) => {
    planCall += 1;
    return planCall === 1 ? options.beforePlan : (options.afterPlan ?? options.previewPlan);
  });
  const dryRunPlan = vi.fn(async (_courseId: string, _request: PlanDryRunRequest) => ({
    ...options.previewPlan,
    dryRun: true as const,
  }));
  const api = createFakeApi({
    getState: getState as unknown as ApiClient['getState'],
    getGraph: vi.fn(async () => makeGraph()) as unknown as ApiClient['getGraph'],
    saveState: saveState as unknown as ApiClient['saveState'],
    createPlan: createPlan as unknown as ApiClient['createPlan'],
    dryRunPlan: dryRunPlan as unknown as ApiClient['dryRunPlan'],
  });
  return { api, saveState, createPlan, dryRunPlan, getState };
}

async function mountTierList(api: ApiClient): Promise<{ wrapper: VueWrapper; router: Router }> {
  setApiClient(api);
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/list', name: 'list', component: TierList },
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
    ],
  });
  await router.push('/c/c_1/list');
  await router.isReady();
  const wrapper = mount(TierList, { global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router };
}

describe('TierList（WEB-14）', () => {
  it('AC1：dry-run 预览的耗时增量、被挤出任务与分差与确认后实际一致', async () => {
    const state: UserStudyState = {
      ...emptyStudyState('c_1'),
      dailyBudget: [{ date: '2026-12-21', minutes: 45 }],
    };
    const beforePlan = makePlan([makeTask('n1:core', 'n1', 20, 4, true), makeTask('n2:core', 'n2', 20, 5)]);
    const previewPlan = makePlan(
      [makeTask('n3:core', 'n3', 25, 6), makeTask('n1:core', 'n1', 20, 4, true)],
      {
        sprint: ['n2'],
        expected: { before: 40, after: 73, target: 80, threshold: 80, feasible: false },
      },
    );
    const { api, saveState, createPlan, dryRunPlan } = buildApi({ state, beforePlan, previewPlan });
    const { wrapper } = await mountTierList(api);

    expect(wrapper.findAll('[data-testid="tier-tab"]').map((tab) => tab.text())).toEqual([
      expect.stringContaining('主线（含保底）'),
      expect.stringContaining('最后冲刺'),
      expect.stringContaining('建议暂缓'),
    ]);
    expect(wrapper.findAll('[data-testid="tier-item"]')).toHaveLength(2);

    await wrapper.get('[data-testid="tier-tab"][data-tier="sprint"]').trigger('click');
    const item = wrapper.get('[data-testid="tier-item"][data-node-id="n3"]');
    expect(item.text()).toContain('依据：');
    expect(item.text()).toContain('置信度：');
    expect(item.text()).toContain('风险：');
    await item.get('[data-testid="include-item"]').trigger('click');
    await flushPromises();

    expect(dryRunPlan).toHaveBeenCalledTimes(1);
    const dryRequest = dryRunPlan.mock.calls[0]?.[1] as PlanDryRunRequest;
    expect(dryRequest.edit.forcedInclude).toEqual(['n3']);
    expect(dryRequest.state?.edits.forcedInclude).toEqual([]);
    expect(saveState).not.toHaveBeenCalled();

    const modal = wrapper.get('[data-testid="include-modal"]');
    expect(modal.text()).toContain('节点三');
    expect(modal.text()).toContain('节点二');
    const preview = {
      minutes: wrapper.get('[data-testid="preview-minutes"]').text(),
      gap: wrapper.get('[data-testid="preview-gap"]').text(),
      displaced: wrapper.get('[data-testid="preview-displaced"]').text(),
      delta: wrapper.get('[data-testid="preview-score-delta"]').text(),
    };
    expect(preview.minutes).toContain('+5');
    expect(preview.displaced).toContain('节点二');
    expect(preview.displaced).toContain('-5');
    expect(preview.delta).toContain('+3');

    await wrapper.get('[data-testid="confirm-include"]').trigger('click');
    await flushPromises();

    expect(saveState).toHaveBeenCalledWith('c_1', { edits: { forcedInclude: ['n3'] } });
    expect(createPlan).toHaveBeenCalledTimes(2);
    const second = createPlan.mock.calls[1]?.[1] as { state: UserStudyState };
    expect(second.state.edits.forcedInclude).toEqual(['n3']);

    expect(wrapper.get('[data-testid="result-minutes"]').text()).toBe(preview.minutes);
    expect(wrapper.get('[data-testid="result-gap"]').text()).toBe(preview.gap);
    expect(wrapper.get('[data-testid="result-displaced"]').text()).toBe(preview.displaced);
    expect(wrapper.get('[data-testid="result-score-delta"]').text()).toBe(preview.delta);
    expect(wrapper.find('[data-testid="include-modal"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="tier-item"][data-node-id="n3"]')).toHaveLength(1);
  });

  it('AC2：取消纳入不写状态也不重算，既有 forcedInclude 与计划保持不变', async () => {
    const state: UserStudyState = {
      ...emptyStudyState('c_1'),
      edits: {
        edges: {},
        addedEdges: [],
        nodes: {},
        forcedInclude: ['n1'],
        diagramOverride: {},
      },
    };
    const beforePlan = makePlan([makeTask('n1:core', 'n1', 20, 4, true), makeTask('n2:core', 'n2', 20, 5)]);
    const previewPlan = makePlan(
      [makeTask('n_extra:core', 'n_extra', 20, 2), makeTask('n1:core', 'n1', 20, 4, true)],
      { sprint: ['n3'], expected: { before: 40, after: 65, target: 80, threshold: 80, feasible: false } },
    );
    const { api, saveState, createPlan, dryRunPlan } = buildApi({ state, beforePlan, previewPlan });
    const { wrapper } = await mountTierList(api);
    expect(createPlan).toHaveBeenCalledTimes(1);

    await wrapper.get('[data-testid="tier-tab"][data-tier="defer"]').trigger('click');
    await wrapper
      .get('[data-testid="tier-item"][data-node-id="n_extra"] [data-testid="include-item"]')
      .trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="include-modal"]').exists()).toBe(true);
    expect(dryRunPlan).toHaveBeenCalledTimes(1);

    await wrapper.get('[data-testid="cancel-include"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="include-modal"]').exists()).toBe(false);
    expect(saveState).not.toHaveBeenCalled();
    expect(createPlan).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-testid="include-result"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="tier-tab"][data-tier="main"]').length).toBe(1);
  });

  it('AC3：暂缓项都显示三种合法原因之一，缺失数 0', async () => {
    const state = emptyStudyState('c_1');
    const plan = makePlan([makeTask('n1:core', 'n1', 20, 4), makeTask('n2:core', 'n2', 20, 5)]);
    const { api } = buildApi({ state, beforePlan: plan, previewPlan: plan });
    const { wrapper } = await mountTierList(api);

    await wrapper.get('[data-testid="tier-tab"][data-tier="defer"]').trigger('click');
    const items = wrapper.findAll('[data-testid="tier-item"]');
    expect(items).toHaveLength(3);
    const labels = ['提分性价比低', '先修链较长', '依据信号不足'];
    let missing = 0;
    for (const [index, item] of items.entries()) {
      const reason = item.get('[data-testid="tier-reason"]').text();
      if (!labels.some((label) => reason.includes(label))) missing += 1;
      expect(item.text()).toContain('依据：');
      expect(item.text()).toContain('置信度：');
      expect(item.text()).toContain('风险：');
      expect(item.attributes('data-reason')).toBe(['low_ratio', 'long_chain', 'low_signal'][index]);
    }
    expect(missing).toBe(0);
  });
});
