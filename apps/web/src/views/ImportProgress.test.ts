import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { CourseGraph } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import type { SseEvent, SseStatus, SseStatusInfo, SseSubscribeOptions } from '../api/sse.js';
import { createFakeApi, emptyCourseGraph } from '../testing/fake-api.js';
import ImportProgress from './ImportProgress.vue';

interface SubEntry {
  jobId: string;
  options: SseSubscribeOptions;
  closed: boolean;
}

function makeSubscriptions(): {
  subs: SubEntry[];
  subscribe: ReturnType<typeof vi.fn>;
} {
  const subs: SubEntry[] = [];
  const subscribe = vi.fn((jobId: string, options: SseSubscribeOptions) => {
    const entry: SubEntry = { jobId, options, closed: false };
    subs.push(entry);
    return {
      close: () => {
        entry.closed = true;
      },
    };
  });
  return { subs, subscribe };
}

function emitEvent(entry: SubEntry, event: string, id: string | null, payload: unknown): void {
  const sseEvent: SseEvent = { event, id, data: JSON.stringify(payload) };
  entry.options.onEvent(sseEvent);
}

function emitStatus(entry: SubEntry, status: SseStatus, info: Partial<SseStatusInfo> = {}): void {
  entry.options.onStatusChange?.(status, {
    attempts: info.attempts ?? 0,
    lastEventId: info.lastEventId ?? null,
  });
}

function graphWith(nodes: { id: string; chapterId: string; title: string }[]): CourseGraph {
  const base = emptyCourseGraph('c_1');
  return {
    ...base,
    nodes: nodes.map((node) => ({
      ...node,
      summary: '',
      nodeType: 'concept',
      difficulty: 1,
      pageSpan: { docId: 'd_1', from: 1, to: 1 },
      minutes: 15,
      weight: { value: 10, confidence: 0.8, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
      evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
      terms: [],
    })),
  };
}

async function mountProgress(
  api: ApiClient,
  courseId = 'c_1',
  jobId = 'j_1',
): Promise<VueWrapper> {
  setApiClient(api);
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/import/:jobId', name: 'import', component: ImportProgress },
      { path: '/c/:id/setup', name: 'setup', component: { template: '<div />' } },
      { path: '/c/:id/quiz', name: 'quiz', component: { template: '<div />' } },
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
    ],
  });
  await router.push(`/c/${courseId}/import/${jobId}`);
  await router.isReady();
  return mount(ImportProgress, { global: { plugins: [pinia, router] } });
}

describe('ImportProgress（WEB-03）', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('保留 WEB-01 路由/日志兼容并订阅 job 事件（首连不带 Last-Event-ID）', async () => {
    const { subs, subscribe } = makeSubscriptions();
    const api = createFakeApi({ subscribeJobEvents: subscribe as unknown as ApiClient['subscribeJobEvents'] });
    const wrapper = await mountProgress(api, 'c_9', 'job_7');
    await flushPromises();

    expect(wrapper.get('[data-testid="route-view"]').attributes('data-route')).toBe('import');
    const params = JSON.parse(wrapper.get('[data-testid="route-params"]').text()) as Record<
      string,
      unknown
    >;
    expect(params).toMatchObject({ id: 'c_9', jobId: 'job_7' });
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(subs[0]?.jobId).toBe('job_7');
    expect(subs[0]?.options.lastEventId).toBeUndefined();

    emitStatus(subs[0]!, 'open');
    emitEvent(subs[0]!, 'stage', '1', {
      stage: 'S3',
      status: 'running',
      progress: 0.45,
      message: '正在抽取第 4 章知识点…',
    });
    await flushPromises();

    expect(wrapper.get('[data-testid="sse-log"]').text()).toContain('事件 stage #1：');
    expect(wrapper.get('[data-testid="sse-log"]').text()).toContain('连接已建立');
    const stage = wrapper.get('[data-testid="stage-item"][data-stage="S3"]');
    expect(stage.attributes('data-state')).toBe('running');
    expect(stage.attributes('aria-current')).toBe('step');
    expect(stage.text()).toContain('知识点抽取');
    expect(
      wrapper.get('[data-testid="stage-item"][data-stage="S1"]').attributes('data-state'),
    ).toBe('completed');
  });

  it('AC1：node_added 按 ID 去重渐进预览，done 后按最终 CourseGraph 对齐', async () => {
    const { subs, subscribe } = makeSubscriptions();
    const getGraph = vi.fn(async () => graphWith([
      { id: 'n1', chapterId: 'ch1', title: 'CIDR 与子网划分' },
      { id: 'n2', chapterId: 'ch1', title: '路由表' },
    ]));
    const api = createFakeApi({
      subscribeJobEvents: subscribe as unknown as ApiClient['subscribeJobEvents'],
      getGraph: getGraph as unknown as ApiClient['getGraph'],
    });
    const wrapper = await mountProgress(api);
    await flushPromises();
    const entry = subs[0]!;

    emitEvent(entry, 'stage', '1', { stage: 'S3', status: 'running', progress: 0.3 });
    emitEvent(entry, 'node_added', '2', {
      node: { id: 'n1', chapterId: 'ch1', title: '旧标题' },
    });
    emitEvent(entry, 'node_added', '3', {
      node: { id: 'n1', chapterId: 'ch1', title: 'CIDR 与子网划分' },
    });
    emitEvent(entry, 'node_added', '4', {
      node: { id: 'n1_dup', chapterId: 'ch1', title: 'CIDR 与子网划分' },
    });
    emitEvent(entry, 'node_added', '5', {
      node: { id: 'n2', chapterId: 'ch1', title: '路由表' },
    });
    await flushPromises();

    let items = wrapper.findAll('[data-testid="node-item"]');
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.attributes('data-node-id'))).toEqual(['n1', 'n1_dup', 'n2']);
    expect(wrapper.get('[data-testid="node-item"][data-node-id="n1"]').text()).toContain(
      'CIDR 与子网划分',
    );

    emitEvent(entry, 'done', '6', {
      courseId: 'c_1',
      stats: { steps: 12 },
      cost: { tokens: 412000, chars: 88000 },
    });
    await flushPromises();

    expect(getGraph).toHaveBeenCalledWith('c_1');
    items = wrapper.findAll('[data-testid="node-item"]');
    expect(items.map((item) => item.attributes('data-node-id')).sort()).toEqual(['n1', 'n2']);
    expect(wrapper.get('[data-testid="graph-aligned"]').text()).toContain('2');
    expect(entry.closed).toBe(true);
  });

  it('AC2：页内重连按增量补发去重；刷新清空内存后从 seq 0 全量重放恢复阶段、节点与游标', async () => {
    const first = makeSubscriptions();
    const api1 = createFakeApi({
      subscribeJobEvents: first.subscribe as unknown as ApiClient['subscribeJobEvents'],
    });
    const wrapper = await mountProgress(api1);
    await flushPromises();
    const entry = first.subs[0]!;

    emitStatus(entry, 'open');
    emitEvent(entry, 'stage', '1', { stage: 'S3', status: 'running', progress: 0.5 });
    emitEvent(entry, 'node_added', '2', { node: { id: 'n1', chapterId: 'ch1', title: '节点 1' } });

    // 断线期间漏收 seq3，恢复后尝试重连（客户端会自动带 Last-Event-ID）
    emitStatus(entry, 'reconnecting', { attempts: 1, lastEventId: '2' });
    emitStatus(entry, 'open', { attempts: 1, lastEventId: '2' });
    emitEvent(entry, 'node_added', '3', { node: { id: 'n2', chapterId: 'ch1', title: '节点 2' } });
    // 重复节点再次到达也不增加
    emitEvent(entry, 'node_added', '4', { node: { id: 'n2', chapterId: 'ch1', title: '节点 2' } });
    await flushPromises();

    expect(wrapper.get('[data-testid="last-cursor"]').text()).toBe('4');
    expect(wrapper.findAll('[data-testid="node-item"]').map((i) => i.attributes('data-node-id'))).toEqual([
      'n1',
      'n2',
    ]);
    expect(wrapper.get('[data-testid="sse-log"]').text()).toContain('已重连');

    // 模拟刷新：卸载后重新挂载（内存清空），首连不带 Last-Event-ID，从 seq 0 全量重放
    wrapper.unmount();
    const second = makeSubscriptions();
    const api2 = createFakeApi({
      subscribeJobEvents: second.subscribe as unknown as ApiClient['subscribeJobEvents'],
    });
    setApiClient(api2);
    const reloaded = await mountProgress(api2);
    await flushPromises();
    const replayEntry = second.subs[0]!;
    expect(second.subscribe).toHaveBeenCalledTimes(1);
    expect(replayEntry.options.lastEventId).toBeUndefined();

    for (const [name, id, payload] of [
      ['stage', '1', { stage: 'S3', status: 'running', progress: 0.5 }],
      ['node_added', '2', { node: { id: 'n1', chapterId: 'ch1', title: '节点 1' } }],
      ['node_added', '3', { node: { id: 'n2', chapterId: 'ch1', title: '节点 2' } }],
      ['stage', '4', { stage: 'S4', status: 'running', progress: 0.6 }],
    ] as const) {
      emitEvent(replayEntry, name, id, payload);
    }
    await flushPromises();
    expect(reloaded.get('[data-testid="stage-item"][data-stage="S4"]').attributes('aria-current')).toBe(
      'step',
    );
    expect(reloaded.get('[data-testid="last-cursor"]').text()).toBe('4');
    expect(
      reloaded.findAll('[data-testid="node-item"]').map((i) => i.attributes('data-node-id')),
    ).toEqual(['n1', 'n2']);
  });

  it('AC3：checkpoint 展示 Token 用量，done 后显示最终 Token/字符与预算百分比；重放不累加', async () => {
    const { subs, subscribe } = makeSubscriptions();
    const api = createFakeApi({
      subscribeJobEvents: subscribe as unknown as ApiClient['subscribeJobEvents'],
    });
    const wrapper = await mountProgress(api);
    await flushPromises();
    const entry = subs[0]!;

    emitEvent(entry, 'checkpoint', '1', {
      stage: 'S5',
      payload: { ok: true },
      usage: { prompt: 182000, completion: 24000 },
    });
    await flushPromises();
    expect(wrapper.get('[data-testid="usage-tokens"]').text()).toBe('206000');
    expect(wrapper.get('[data-testid="usage-token-percent"]').text()).toContain('4.12%');
    expect(wrapper.get('[data-testid="usage-chars"]').text()).toBe('0');

    emitEvent(entry, 'done', '2', {
      courseId: 'c_1',
      stats: { steps: 12 },
      cost: { tokens: 412000, chars: 88000 },
    });
    await flushPromises();
    expect(wrapper.get('[data-testid="usage-tokens"]').text()).toBe('412000');
    expect(wrapper.get('[data-testid="usage-token-percent"]').text()).toContain('8.24%');
    expect(wrapper.get('[data-testid="usage-chars"]').text()).toBe('88000');
    expect(wrapper.get('[data-testid="usage-char-percent"]').text()).toContain('44');
    expect(wrapper.get('[data-testid="usage-token-bar"]').attributes('aria-valuenow')).toBe('8.24');

    // 刷新全量重放同一批事件，用量不变（不累加）
    const second = makeSubscriptions();
    const api2 = createFakeApi({
      subscribeJobEvents: second.subscribe as unknown as ApiClient['subscribeJobEvents'],
    });
    wrapper.unmount();
    const reloaded = await mountProgress(api2);
    await flushPromises();
    emitEvent(second.subs[0]!, 'checkpoint', '1', {
      stage: 'S5',
      usage: { prompt: 182000, completion: 24000 },
    });
    emitEvent(second.subs[0]!, 'done', '2', {
      courseId: 'c_1',
      cost: { tokens: 412000, chars: 88000 },
    });
    await flushPromises();
    expect(reloaded.get('[data-testid="usage-tokens"]').text()).toBe('412000');
    expect(reloaded.get('[data-testid="usage-chars"]').text()).toBe('88000');
  });

  it('asset_ready / asset_failed 点亮资产，warning 展示并去重', async () => {
    const { subs, subscribe } = makeSubscriptions();
    const api = createFakeApi({
      subscribeJobEvents: subscribe as unknown as ApiClient['subscribeJobEvents'],
    });
    const wrapper = await mountProgress(api);
    await flushPromises();
    const entry = subs[0]!;

    emitEvent(entry, 'asset_ready', '1', {
      kind: 'audio',
      nodeId: 'n_cidr',
      url: '/audio.mp3',
      durationMs: 278000,
    });
    emitEvent(entry, 'asset_failed', '2', {
      kind: 'diagram',
      nodeId: 'n_dns',
      reason: 'anchor_validation_failed',
      degraded: true,
    });
    emitEvent(entry, 'warning', '3', { code: 'CYCLE_PRUNED', message: '检测到 1 处循环依赖' });
    emitEvent(entry, 'warning', '4', { code: 'CYCLE_PRUNED', message: '检测到 1 处循环依赖' });
    await flushPromises();

    const assets = wrapper.findAll('[data-testid="asset-item"]');
    expect(assets).toHaveLength(2);
    expect(assets[0]?.attributes('data-status')).toBe('ready');
    expect(assets[0]?.text()).toContain('音频');
    expect(assets[1]?.attributes('data-status')).toBe('failed');
    expect(assets[1]?.text()).toContain('anchor_validation_failed');
    expect(wrapper.findAll('[data-testid="warning-item"]')).toHaveLength(1);
  });

  it('失败态显示重试按钮；点击重试从 seq 0 重新订阅并清除失败态', async () => {
    const { subs, subscribe } = makeSubscriptions();
    const api = createFakeApi({
      subscribeJobEvents: subscribe as unknown as ApiClient['subscribeJobEvents'],
    });
    const wrapper = await mountProgress(api);
    await flushPromises();

    emitEvent(subs[0]!, 'stage', '1', { stage: 'S2', status: 'failed', message: '章节切分失败' });
    await flushPromises();
    const failed = wrapper.get('[data-testid="import-failed"]');
    expect(failed.text()).toContain('章节切分失败');

    await failed.get('[data-testid="retry-import"]').trigger('click');
    await flushPromises();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(subs[1]?.options.lastEventId).toBeUndefined();
    expect(wrapper.find('[data-testid="import-failed"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="sse-log"]').text()).toContain('重试');

    // 连接重试耗尽进入 closed 也进入失败态
    emitStatus(subs[1]!, 'closed', { attempts: 31, lastEventId: '1' });
    await flushPromises();
    expect(wrapper.find('[data-testid="import-failed"]').exists()).toBe(true);
  });

  it('S7 checkpoint（graphReadyAt）仅开放图谱并保持 SSE 运行，直到 S12 done 才结束', async () => {
    const { subs, subscribe } = makeSubscriptions();
    const getGraph = vi.fn(async () =>
      graphWith([{ id: 'n_1', chapterId: 'ch1', title: '图谱节点一' }]),
    );
    const api = createFakeApi({
      subscribeJobEvents: subscribe as unknown as ApiClient['subscribeJobEvents'],
      getGraph: getGraph as unknown as ApiClient['getGraph'],
    });
    const wrapper = await mountProgress(api);
    await flushPromises();

    emitStatus(subs[0]!, 'open');
    emitEvent(subs[0]!, 'checkpoint', '7', {
      stage: 'S7',
      payload: { output: { graphReadyAt: '2026-12-25T14:00:00.000Z' } },
      usage: { prompt: 1000, completion: 500 },
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="graph-ready-banner"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="sse-status"]').text()).toContain('图谱已就绪');
    expect(wrapper.get('[data-testid="sse-status"]').text()).not.toBe('已完成');
    expect(getGraph).toHaveBeenCalledTimes(1);
    expect(subs[0]!.closed).toBe(false);
    expect(wrapper.find('[data-testid="graph-aligned"]').exists()).toBe(true);

    emitEvent(subs[0]!, 'done', '12', {
      courseId: 'c_1',
      stats: { steps: 12 },
      cost: { tokens: 2400, chars: 300 },
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="graph-ready-banner"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="sse-status"]').text()).toBe('已完成');
    expect(wrapper.get('[data-testid="usage-tokens"]').text()).toBe('2400');
    expect(wrapper.get('[data-testid="usage-chars"]').text()).toBe('300');
    expect(subs[0]!.closed).toBe(true);
  });
});
