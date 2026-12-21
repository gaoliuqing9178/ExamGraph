import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph, DependencyType, KnowledgeEdge, Plan, UserStudyState } from '@examgraph/schema';
import { VueFlow } from '@vue-flow/core';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { ApiError } from '../api/errors.js';
import { useUiStore } from '../stores/ui.js';
import { createFakeApi, emptyCourseGraph, emptyStudyState } from '../testing/fake-api.js';
import Graph from './Graph.vue';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (globalThis.ResizeObserver === undefined) {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

const mounted: VueWrapper[] = [];

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
});

beforeEach(() => {
  window.localStorage.clear();
});

function node(id: string, chapterId: string, title: string, weight: number) {
  return {
    id,
    chapterId,
    title,
    summary: `${title} 摘要`,
    nodeType: 'concept' as const,
    difficulty: 1 as const,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: weight,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  };
}

function edge(id: string, source: string, target: string, type: DependencyType): KnowledgeEdge {
  return {
    id,
    source,
    target,
    type,
    confidence: 0.8,
    why: '',
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    origin: 'llm',
  };
}

function makeGraph(): CourseGraph {
  const base = emptyCourseGraph('c_1');
  return {
    ...base,
    chapters: [
      { id: 'ch1', title: '第一章', order: 0 },
      { id: 'ch2', title: '第二章', order: 1 },
    ],
    nodes: [
      node('a', 'ch1', '节点 A', 40),
      node('b', 'ch1', '节点 B', 60),
      node('c', 'ch2', '节点 C', 50),
      node('d', 'ch2', '节点 D', 50),
      node('e', 'ch2', '节点 E', 50),
      node('f', 'ch2', '节点 F', 50),
    ],
    edges: [
      edge('e1', 'b', 'a', 'hard'),
      edge('e2', 'a', 'c', 'hard'),
      edge('e3', 'b', 'c', 'soft'),
      edge('e4', 'a', 'd', 'related'),
      edge('e5', 'c', 'e', 'hard'),
      edge('e6', 'e', 'f', 'hard'),
    ],
  };
}

function makeState(): UserStudyState {
  const base = emptyStudyState('c_1');
  return {
    ...base,
    nodeStates: {
      a: { p: 0.9, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
      b: { p: 0.3, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
      c: { p: 0.8, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
      d: { p: 0.4, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
      e: { p: 0.5, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
      f: { p: 0.6, source: 'quiz', updatedAt: '2026-12-21T00:00:00Z' },
    },
  };
}

function makePlan(expectedAfter = 78): Plan {
  return {
    tasks: [],
    sprint: [],
    defer: [],
    expected: { before: 20, after: expectedAfter, target: 80, threshold: 80, feasible: false },
    warnings: [],
    design: {
      judgments: [],
      diagramQueue: [],
      audioQueue: [],
      summary: { totalNodes: 6, diagramRequired: 0, listenFirst: 0 },
    },
  };
}

async function mountGraph(
  graph: CourseGraph = makeGraph(),
  state: UserStudyState = makeState(),
  overrides: Partial<ApiClient> = {},
): Promise<VueWrapper> {
  const api = createFakeApi({
    getGraph: vi.fn(async () => graph) as unknown as ApiClient['getGraph'],
    getState: vi.fn(async () => state) as unknown as ApiClient['getState'],
    dryRunPlan: vi.fn(async () => ({ ...makePlan(82), dryRun: true as const })) as unknown as ApiClient['dryRunPlan'],
    createPlan: vi.fn(async () => makePlan(82)) as unknown as ApiClient['createPlan'],
    ...overrides,
  });
  setApiClient(api);
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/c/:id/graph', name: 'graph', component: Graph }],
  });
  await router.push('/c/c_1/graph');
  await router.isReady();
  const wrapper = mount(Graph, { global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

function highlightedIds(wrapper: VueWrapper): string[] {
  return wrapper
    .findAll('[data-testid="graph-node"][data-highlighted="true"]')
    .map((item) => item.attributes('data-node-id') ?? '')
    .sort();
}

describe('Graph（WEB-10）', () => {
  it('AC2：点击节点只高亮正确上下游集合（related 不参与，下游仅直接解锁）', async () => {
    const wrapper = await mountGraph();
    const nodes = wrapper.findAll('[data-testid="graph-node"]');
    expect(nodes.length).toBe(6);
    expect(highlightedIds(wrapper)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);

    await wrapper.get('[data-testid="graph-node"][data-node-id="c"]').trigger('click');
    await flushPromises();
    expect(highlightedIds(wrapper)).toEqual(['a', 'b', 'c', 'e']);
    expect(wrapper.get('[data-testid="graph-node"][data-node-id="c"]').attributes('data-selected')).toBe('true');
    expect(wrapper.get('[data-testid="graph-node"][data-node-id="f"]').attributes('data-dimmed')).toBe('true');
    expect(wrapper.get('[data-testid="graph-node"][data-node-id="d"]').attributes('data-dimmed')).toBe('true');
    expect(wrapper.get('[data-testid="highlight-upstream"]').text()).toContain('节点 A');
    expect(wrapper.get('[data-testid="highlight-upstream"]').text()).toContain('节点 B');
    expect(wrapper.get('[data-testid="highlight-downstream"]').text()).toContain('节点 E');

    await wrapper.get('[data-testid="graph-node"][data-node-id="b"]').trigger('click');
    await flushPromises();
    expect(highlightedIds(wrapper)).toEqual(['a', 'b', 'c']);
    expect(wrapper.get('[data-testid="highlight-downstream"]').text()).toContain('节点 A');
    expect(wrapper.get('[data-testid="highlight-downstream"]').text()).toContain('节点 C');
  });

  it('章级聚合展示 W_C、P_C 与跨章硬依赖计数，支持下钻到节级', async () => {
    const wrapper = await mountGraph();
    await wrapper.get('[data-testid="view-chapter"]').trigger('click');
    await flushPromises();
    const ch1 = wrapper.get('[data-testid="graph-node"][data-node-id="chapter:ch1"]');
    const ch2 = wrapper.get('[data-testid="graph-node"][data-node-id="chapter:ch2"]');
    expect(ch1.attributes('data-weight')).toBe('100');
    expect(ch1.attributes('data-mastery')).toBe('0.54');
    expect(ch1.attributes('data-cross-hard-out')).toBe('1');
    expect(ch2.attributes('data-weight')).toBe('200');
    expect(ch2.attributes('data-mastery')).toBe('0.575');
    expect(ch2.attributes('data-cross-hard-in')).toBe('1');
    expect(ch1.get('[data-testid="chapter-cross-hard"]').text()).toContain('1');

    await ch1.trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="chapter-detail"]').text()).toContain('第一章');
    expect(wrapper.get('[data-testid="chapter-weight"]').text()).toContain('100');
    await wrapper.get('[data-testid="drill-down"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="route-view"]').attributes('data-level')).toBe('node');
    expect(wrapper.findAll('[data-testid="graph-node"]').map((item) => item.attributes('data-node-id'))).toEqual(['a', 'b']);
  });

  it('AC3：节级选中节点，切换章级与节级后选中态和上下游高亮不丢失', async () => {
    const wrapper = await mountGraph();
    await wrapper.get('[data-testid="graph-node"][data-node-id="c"]').trigger('click');
    await flushPromises();
    expect(highlightedIds(wrapper)).toEqual(['a', 'b', 'c', 'e']);

    await wrapper.get('[data-testid="view-chapter"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="route-view"]').attributes('data-level')).toBe('chapter');
    expect(wrapper.get('[data-testid="route-view"]').attributes('data-selected-node')).toBe('c');
    await wrapper.get('[data-testid="view-section"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="graph-node"][data-node-id="c"]').attributes('data-selected')).toBe('true');
    expect(highlightedIds(wrapper)).toEqual(['a', 'b', 'c', 'e']);

    await wrapper.get('[data-testid="view-chapter"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="graph-node"][data-node-id="chapter:ch2"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="drill-down"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="graph-node"][data-node-id="c"]').attributes('data-selected')).toBe('true');
    expect(highlightedIds(wrapper)).toEqual(['c', 'e']);
    await wrapper.get('[data-testid="clear-focus"]').trigger('click');
    await flushPromises();
    expect(highlightedIds(wrapper)).toEqual(['a', 'b', 'c', 'e']);
  });
});

describe('Graph 边编辑（WEB-11）', () => {
  it('AC1：制造环时 dry-run 返回 400 拒绝写入，并弹出含完整环路径的红色 Toast', async () => {
    const createPlan = vi.fn(async () => makePlan(82));
    const dryRunPlan = vi.fn(async () => {
      throw new ApiError('编辑存在循环依赖', {
        status: 400,
        url: '/api/v1/courses/c_1/plan/dry-run',
        details: { reason: 'cycle', cycle: ['a', 'c', 'e', 'a'] },
      });
    });
    const wrapper = await mountGraph(makeGraph(), makeState(), {
      dryRunPlan: dryRunPlan as unknown as ApiClient['dryRunPlan'],
      createPlan: createPlan as unknown as ApiClient['createPlan'],
    });
    await wrapper.get('[data-testid="open-add-edge"]').trigger('click');
    await wrapper.get('[data-testid="add-edge-source"]').setValue('e');
    await wrapper.get('[data-testid="add-edge-target"]').setValue('a');
    await wrapper.get('[data-testid="add-edge-preview"]').trigger('submit');
    await flushPromises();

    const ui = useUiStore();
    expect(ui.toasts.some((t) => t.type === 'error' && t.message.includes('a→c→e→a'))).toBe(true);
    expect(wrapper.get('[data-testid="edge-cycle-error"]').text()).toContain('a→c→e→a');
    expect(wrapper.find('[data-testid="edge-draft-preview"]').exists()).toBe(false);
    expect(createPlan).not.toHaveBeenCalled();
  });

  it('AC2/AC3：点击边显示信息，确认/切型/反向/删除经 dry-run 确认后落库并显示重排横幅', async () => {
    let persisted = makeState();
    const createPlan = vi.fn(async (_courseId: string, req: { state: UserStudyState }) => {
      persisted = req.state;
      return makePlan(84);
    });
    const getState = vi.fn(async () => persisted);
    const wrapper = await mountGraph(makeGraph(), persisted, {
      getState: getState as unknown as ApiClient['getState'],
      createPlan: createPlan as unknown as ApiClient['createPlan'],
    });

    wrapper.findComponent(VueFlow).vm.$emit('edge-click', { edge: { id: 'e2' } });
    await flushPromises();
    expect(wrapper.find('[data-testid="edge-editor"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="edge-confidence"]').text()).toContain('80%');
    expect(wrapper.get('[data-testid="edge-evidence-pages"]').text()).toContain('第 1 页');

    await wrapper.get('[data-testid="edge-action-toggle-type"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="edge-draft-preview"]').exists()).toBe(true);
    await wrapper.get('[data-testid="edge-draft-confirm"]').trigger('click');
    await flushPromises();

    expect(persisted.edits.edges['e2']).toEqual({ action: 'setType', type: 'soft' });
    const banner = wrapper.get('[data-testid="replan-banner"]');
    expect(Number(banner.attributes('data-replan-ms'))).toBeLessThan(1000);
  });

  it('基线版本冲突检查：提交前服务端 edits 已变化时拒绝覆盖并刷新基线', async () => {
    const initial = makeState();
    const remoteChanged: UserStudyState = {
      ...makeState(),
      edits: {
        ...makeState().edits,
        edges: { e1: { action: 'delete' } },
      },
    };
    const createPlan = vi.fn(async () => makePlan(85));
    const getState = vi
      .fn()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(remoteChanged);
    const wrapper = await mountGraph(makeGraph(), initial, {
      getState: getState as unknown as ApiClient['getState'],
      createPlan: createPlan as unknown as ApiClient['createPlan'],
    });

    wrapper.findComponent(VueFlow).vm.$emit('edge-click', { edge: { id: 'e2' } });
    await flushPromises();
    await wrapper.get('[data-testid="edge-action-confirm"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-testid="edge-draft-confirm"]').trigger('click');
    await flushPromises();

    expect(createPlan).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="edge-conflict"]').text()).toContain('基线已更新');
  });
});
