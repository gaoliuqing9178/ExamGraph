import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { UserStudyState } from '@examgraph/schema';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, StatePatch } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { applyStatePatch, createFakeApi, emptyStudyState } from '../testing/fake-api.js';
import Setup from './Setup.vue';

async function mountSetup(api: ApiClient, courseId = 'c_1'): Promise<VueWrapper> {
  setApiClient(api);
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/setup', name: 'setup', component: Setup },
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
    ],
  });
  await router.push(`/c/${courseId}/setup`);
  await router.isReady();
  const wrapper = mount(Setup, { global: { plugins: [pinia, router] } });
  await flushPromises();
  return wrapper;
}

function stateWith(courseId: string, patch: Partial<UserStudyState>): UserStudyState {
  return { ...emptyStudyState(courseId), ...patch };
}

describe('Setup（WEB-04）', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('AC1：每日预算输入 20 分钟被拒绝并提示，保存按钮禁用；≥30 恢复', async () => {
    const api = createFakeApi();
    const wrapper = await mountSetup(api);
    const minutes = wrapper.get('[data-testid="budget-minutes"]');

    await minutes.setValue('20');
    await nextTick();
    expect(wrapper.get('[data-testid="budget-error"]').text()).toContain('30 分钟');
    expect(wrapper.get('[data-testid="save-settings"]').attributes('disabled')).toBeDefined();

    await minutes.setValue('30');
    await nextTick();
    expect(wrapper.find('[data-testid="budget-error"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="save-settings"]').attributes('disabled')).toBeUndefined();

    await minutes.setValue('29');
    await nextTick();
    expect(wrapper.get('[data-testid="budget-error"]').text()).toContain('30 分钟');
    expect(wrapper.get('[data-testid="save-settings"]').attributes('disabled')).toBeDefined();
  });

  it('AC2：目标分 60 / 80 / 90 分别显示对应 p′ 与 margin', async () => {
    const api = createFakeApi();
    const wrapper = await mountSetup(api);
    const cases: [60 | 80 | 90, string, string][] = [
      [60, '0.70', '5'],
      [80, '0.85', '0'],
      [90, '0.92', '0'],
    ];

    for (const [target, pPost, margin] of cases) {
      await wrapper.get(`[data-testid="target-${target}"]`).setValue(true);
      await nextTick();
      expect(wrapper.get('[data-testid="p-post"]').text()).toBe(pPost);
      expect(wrapper.get('[data-testid="margin"]').text()).toBe(margin);
      expect(wrapper.get('[data-testid="target-pair"]').text()).toBe(`(${pPost},${margin})`);
    }
  });

  it('AC3：保存后刷新页面设置仍在（目标分、考试日期、每日预算、范围文本）', async () => {
    let saved: UserStudyState = stateWith('c_1', {
      target: 80,
      dailyBudget: [],
    });
    const saveState = vi.fn(async (_courseId: string, patch: StatePatch) => {
      saved = applyStatePatch(saved, patch);
      return saved;
    });
    const getState = vi.fn(async () => saved);
    const api = createFakeApi({
      getState: getState as unknown as ApiClient['getState'],
      saveState: saveState as unknown as ApiClient['saveState'],
    });

    const wrapper = await mountSetup(api);
    await wrapper.get('[data-testid="target-90"]').setValue(true);
    await wrapper.get('[data-testid="exam-date"]').setValue('2026-12-23');
    await wrapper.get('[data-testid="scope-text"]').setValue('第 1–4 章；重点 CIDR 子网划分');
    await wrapper.get('[data-testid="budget-date"]').setValue('2026-12-22');
    await wrapper.get('[data-testid="budget-minutes"]').setValue('45');
    await nextTick();
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(saveState).toHaveBeenCalledTimes(1);
    expect(saveState).toHaveBeenCalledWith('c_1', {
      target: 90,
      dailyBudget: [{ date: '2026-12-22', minutes: 45 }],
      examDate: '2026-12-23',
      scopeText: '第 1–4 章；重点 CIDR 子网划分',
    });
    expect(wrapper.get('[data-testid="save-status"]').text()).toContain('已保存');

    // 模拟刷新页面：重新挂载，从服务端读回
    wrapper.unmount();
    const reloaded = await mountSetup(api);
    expect(getState).toHaveBeenCalled();
    expect(
      (reloaded.get('[data-testid="target-90"]').element as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (reloaded.get('[data-testid="exam-date"]').element as HTMLInputElement).value,
    ).toBe('2026-12-23');
    expect(
      (reloaded.get('[data-testid="scope-text"]').element as HTMLTextAreaElement).value,
    ).toBe('第 1–4 章；重点 CIDR 子网划分');
    expect(
      (reloaded.get('[data-testid="budget-date"]').element as HTMLInputElement).value,
    ).toBe('2026-12-22');
    expect(
      (reloaded.get('[data-testid="budget-minutes"]').element as HTMLInputElement).value,
    ).toBe('45');
  });

  it('加载已有 state 并回填表单；清空考试日期与范围时以 null 清除', async () => {
    const existing = stateWith('c_1', {
      target: 60,
      dailyBudget: [{ date: '2026-12-20', minutes: 90 }],
      examDate: '2026-12-21',
      scopeText: '原有范围',
    });
    const saveState = vi.fn(async () => ({ ...existing, target: 60 }));
    const api = createFakeApi({
      getState: vi.fn(async () => existing) as unknown as ApiClient['getState'],
      saveState: saveState as unknown as ApiClient['saveState'],
    });
    const wrapper = await mountSetup(api);

    expect(
      (wrapper.get('[data-testid="target-60"]').element as HTMLInputElement).checked,
    ).toBe(true);
    expect(wrapper.get('[data-testid="p-post"]').text()).toBe('0.70');
    expect(
      (wrapper.get('[data-testid="exam-date"]').element as HTMLInputElement).value,
    ).toBe('2026-12-21');
    expect(
      (wrapper.get('[data-testid="scope-text"]').element as HTMLTextAreaElement).value,
    ).toBe('原有范围');
    expect(
      (wrapper.get('[data-testid="budget-minutes"]').element as HTMLInputElement).value,
    ).toBe('90');

    await wrapper.get('[data-testid="exam-date"]').setValue('');
    await wrapper.get('[data-testid="scope-text"]').setValue('');
    await nextTick();
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(saveState).toHaveBeenCalledWith('c_1', {
      target: 60,
      dailyBudget: [{ date: '2026-12-20', minutes: 90 }],
      examDate: null,
      scopeText: null,
    });
  });

  it('保留路由参数回显（WEB-01 兼容）', async () => {
    const wrapper = await mountSetup(createFakeApi(), 'c_setup_9');
    expect(wrapper.get('[data-testid="route-view"]').attributes('data-route')).toBe('setup');
    const params = JSON.parse(wrapper.get('[data-testid="route-params"]').text()) as Record<
      string,
      unknown
    >;
    expect(params['id']).toBe('c_setup_9');
  });
});
