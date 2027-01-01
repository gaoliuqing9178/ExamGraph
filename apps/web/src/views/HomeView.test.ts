import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, CourseSummary } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { getLastDeletedCourse, recordDeletedCourse } from '../settings.js';
import { createFakeApi } from '../testing/fake-api.js';
import HomeView from './HomeView.vue';

beforeEach(() => {
  window.localStorage.clear();
});

async function mountHome(): Promise<ReturnType<typeof mount>> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: HomeView },
      { path: '/new', name: 'new-course', component: { template: '<div />' } },
      { path: '/c/:id/plan', name: 'plan', component: { template: '<div />' } },
    ],
  });
  await router.push('/');
  await router.isReady();
  return mount(HomeView, { global: { plugins: [router] } });
}

describe('HomeView', () => {
  it('渲染产品名与一句话定位', async () => {
    const wrapper = await mountHome();

    expect(wrapper.find('h1').text()).toBe('考图急救站');
    expect(wrapper.text()).toContain('先学什么');
  });

  it('渲染课程卡片：状态标签与进度环，提供新建课程入口', async () => {
    const courses: CourseSummary[] = [
      { id: 'c_1', name: '计算机网络', status: 'parsing', createdAt: '2026-12-18T08:00:00.000Z' },
      { id: 'c_2', name: '高等数学', status: 'ready', createdAt: '2026-12-17T08:00:00.000Z' },
      { id: 'c_3', name: '离散数学', status: 'failed', createdAt: '2026-12-16T08:00:00.000Z' },
    ];
    const listCourses = vi.fn(async () => ({ courses }));
    setApiClient(createFakeApi({ listCourses }));
    const wrapper = await mountHome();
    await flushPromises();

    const cards = wrapper.findAll('[data-testid="course-card"]');
    expect(cards).toHaveLength(3);
    expect(cards[0]?.text()).toContain('计算机网络');
    expect(cards[0]?.get('[data-testid="course-status"]').text()).toBe('解析中');
    expect(cards[1]?.get('[data-testid="course-status"]').text()).toBe('已就绪');
    expect(cards[2]?.get('[data-testid="course-status"]').text()).toBe('失败');

    const rings = wrapper.findAll('[data-testid="course-progress-ring"]');
    expect(rings[0]?.attributes('data-progress')).toBe('50');
    expect(rings[0]?.attributes('aria-valuenow')).toBe('50');
    expect(rings[1]?.attributes('data-progress')).toBe('100');
    expect(rings[2]?.attributes('data-progress')).toBe('0');

    const link = wrapper.get('[data-testid="new-course-link"]');
    expect(link.attributes('href')).toBe('/new');
  });

  it('无课程时展示空态与新建课程入口', async () => {
    setApiClient(createFakeApi());
    const wrapper = await mountHome();
    await flushPromises();

    expect(wrapper.findAll('[data-testid="course-card"]')).toHaveLength(0);
    expect(wrapper.get('[data-testid="course-empty"]').text()).toContain('还没有课程');
    expect(wrapper.get('[data-testid="new-course-link"]').attributes('href')).toBe('/new');
  });

  it('WEB-16：存在最近删除课程时展示验证删除快捷横幅并支持关闭', async () => {
    recordDeletedCourse({
      courseId: 'c_del',
      name: '旧网络课',
      deletedAt: '2026-12-25T09:00:00.000Z',
    });
    const verifyCourseDeletion = vi.fn(async () => ({
      courseId: 'c_del',
      status: 'purged' as const,
      allClear: true,
      residuals: { courses: 0, objects: 0 },
      sharedAudioPreserved: 0,
    }));
    setApiClient(
      createFakeApi({
        verifyCourseDeletion: verifyCourseDeletion as unknown as ApiClient['verifyCourseDeletion'],
      }),
    );
    const wrapper = await mountHome();
    await flushPromises();

    expect(wrapper.get('[data-testid="deleted-course-banner"]').text()).toContain('旧网络课');
    await wrapper.get('[data-testid="home-verify-deletion"]').trigger('click');
    await flushPromises();
    expect(verifyCourseDeletion).toHaveBeenCalledWith('c_del');
    expect(wrapper.get('[data-testid="home-verify-result"]').text()).toContain('全部清除');

    await wrapper.get('[data-testid="home-dismiss-deleted"]').trigger('click');
    expect(getLastDeletedCourse()).toBeNull();
    expect(wrapper.find('[data-testid="deleted-course-banner"]').exists()).toBe(false);
  });
});
