import { mount, type VueWrapper } from '@vue/test-utils';
import type { LearnMode, PlanTask } from '@examgraph/schema';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import { MODE_BADGES } from '../lib/plan.js';
import TaskCard from './TaskCard.vue';

function makeTask(overrides: Partial<PlanTask> = {}): PlanTask {
  return {
    id: 'n1:core',
    nodeId: 'n1',
    day: 1,
    minutes: 30,
    kind: 'core',
    gain: 4.2,
    floor: false,
    stability: 'robust',
    explain: {
      gain: 4.2,
      minutes: 30,
      prereqs: [],
      signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
      confidence: 0.8,
    },
    modes: ['listen', 'read'],
    confusion: 0.4,
    diagram: 'none',
    lectureStatus: 'pending',
    audioStatus: 'pending',
    ...overrides,
  };
}

async function mountCard(
  task: PlanTask,
  options: { courseId?: string; title?: string; index?: number; locked?: boolean } = {},
): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
      { path: '/c/:id/learn/:nodeId', name: 'learn', component: { template: '<div />' } },
    ],
  });
  await router.push('/c/c_1/plan');
  await router.isReady();
  return mount(TaskCard, {
    props: {
      task,
      index: options.index ?? 1,
      title: options.title ?? 'CIDR 子网划分',
      courseId: options.courseId ?? 'c_1',
      locked: options.locked ?? false,
    },
    global: { plugins: [router] },
  });
}

describe('TaskCard（WEB-06）', () => {
  it('AC2：徽章由 modes[0] 决定，data-mode 与文案一致', async () => {
    const modes: LearnMode[] = ['read', 'listen', 'visual', 'practice', 'recall'];
    for (const mode of modes) {
      const wrapper = await mountCard(makeTask({ modes: [mode, 'read'] }));
      const badge = wrapper.get('[data-testid="mode-badge"]');
      expect(wrapper.get('[data-testid="task-card"]').attributes('data-mode')).toBe(mode);
      expect(badge.attributes('data-mode')).toBe(mode);
      expect(badge.text()).toContain(MODE_BADGES[mode].label);
      wrapper.unmount();
    }
  });

  it('AC4：音频 pending/none 显示灰点与可见提示，主按钮仍指向正确学习路由', async () => {
    for (const status of ['pending', 'none'] as const) {
      const wrapper = await mountCard(makeTask({ audioStatus: status }));
      const readiness = wrapper.get('[data-testid="audio-readiness"]');
      expect(readiness.attributes('data-audio-status')).toBe(status);
      expect(readiness.text()).toContain('音频未就绪');
      expect(readiness.get('.dot').classes()).toContain('gray-dot');
      const start = wrapper.get('[data-testid="start-learning"]');
      expect(start.text()).toContain('开始学习');
      expect(start.attributes('href')).toBe('/c/c_1/learn/n1');
      expect(start.attributes('disabled')).toBeUndefined();
      // 次要入口为查看原页证据
      expect(wrapper.get('[data-testid="view-evidence"]').text()).toContain('查看原页证据');
      wrapper.unmount();
    }
  });

  it('渲染类型标签、保底标记、耗时、预期提分、稳健度与图表标记', async () => {
    const wrapper = await mountCard(
      makeTask({
        kind: 'practice',
        floor: true,
        minutes: 45,
        gain: 6.5,
        stability: 'borderline',
        diagram: 'required',
        lectureStatus: 'degraded',
        audioStatus: 'ready',
      }),
      { index: 3, locked: true },
    );
    expect(wrapper.get('[data-testid="task-index"]').text()).toContain('3');
    expect(wrapper.get('[data-testid="task-kind"]').text()).toBe('真题演练');
    expect(wrapper.get('[data-testid="task-floor"]').text()).toBe('保底');
    expect(wrapper.get('[data-testid="task-minutes"]').text()).toContain('45');
    expect(wrapper.get('[data-testid="task-gain"]').text()).toContain('6.5');
    expect(wrapper.get('[data-testid="task-stability"]').text()).toBe('边界摇摆');
    expect(wrapper.get('[data-testid="diagram-badge"]').text()).toContain('图表');
    expect(wrapper.get('[data-testid="lecture-status"]').text()).toContain('降级');
    expect(wrapper.get('[data-testid="audio-readiness"]').text()).toContain('已就绪');
    expect(wrapper.get('[data-testid="task-card"]').attributes('data-locked')).toBe('true');
    expect(wrapper.find('[data-testid="locked-badge"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="task-title"]').text()).toBe('CIDR 子网划分');
  });

  it('点击标记完成触发 complete 事件并带上任务', async () => {
    const task = makeTask();
    const wrapper = await mountCard(task);
    await wrapper.get('[data-testid="complete-task"]').trigger('click');
    expect(wrapper.emitted('complete')?.[0]).toEqual([task]);
  });
});
