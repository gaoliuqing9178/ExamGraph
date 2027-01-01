import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, CourseDeletionVerifyResponse } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { getLastDeletedCourse, isAiExplainEnabled, setAiExplainEnabled } from '../settings.js';
import { createFakeApi, emptyCourseGraph } from '../testing/fake-api.js';
import Settings from './Settings.vue';

const mounted: VueWrapper[] = [];

beforeEach(() => {
  window.localStorage.clear();
  setAiExplainEnabled(true);
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:mock-file'),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
  vi.unstubAllGlobals();
});

async function mountSettings(options: {
  courseId?: string;
  overrides?: Partial<ApiClient>;
} = {}) {
  const courseId = options.courseId ?? 'c_1';
  const api = createFakeApi({
    listCourses: vi.fn(async () => ({
      courses: [{ id: courseId, name: '计算机网络', status: 'ready', createdAt: '2026-12-25T00:00:00.000Z' }],
    })) as unknown as ApiClient['listCourses'],
    getGraph: vi.fn(async () => ({
      ...emptyCourseGraph(courseId),
      nodes: [
        {
          id: 'n1',
          chapterId: 'ch1',
          title: 'CIDR',
          summary: '',
          nodeType: 'concept' as const,
          difficulty: 2,
          pageSpan: { docId: 'd1', from: 1, to: 1 },
          minutes: 15,
          weight: { value: 100, confidence: 0.9, shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 } },
          evidence: [],
          terms: [],
        },
      ],
    })) as unknown as ApiClient['getGraph'],
    ...options.overrides,
  });
  setApiClient(api);
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div data-testid="home-stub">home</div>' } },
      { path: '/c/:id/settings', name: 'settings', component: Settings },
      { path: '/c/:id/learn/:nodeId', name: 'learn', component: { template: '<div />' } },
    ],
  });
  await router.push(`/c/${courseId}/settings`);
  await router.isReady();
  const wrapper = mount(Settings, { global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router, api };
}

describe('Settings（WEB-16）', () => {
  it('AC1：关闭 AI 讲解开关持久化到 settings 并显示状态提示', async () => {
    const { wrapper } = await mountSettings();
    const toggle = wrapper.get('[data-testid="toggle-ai-explain"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(true);

    await toggle.setValue(false);
    await flushPromises();
    expect(isAiExplainEnabled()).toBe(false);
    expect(wrapper.get('[data-testid="settings-saved"]').text()).toContain('已关闭');
  });

  it('展示已验证火山音色与 Azure 延后说明；无就绪音频时试听如实提示并给听讲入口', async () => {
    const { wrapper } = await mountSettings();
    expect(wrapper.get('[data-testid="voice-current"]').text()).toContain('女声·温和');
    expect(wrapper.get('[data-testid="voice-current"]').text()).toContain('火山引擎');
    expect(wrapper.get('[data-testid="voice-catalog"]').text()).toContain('Azure');
    expect(wrapper.get('[data-testid="voice-catalog"]').text()).toContain('延后');

    await wrapper.get('[data-testid="voice-preview-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="voice-preview-status"]').text()).toContain('暂无已就绪');
    expect(wrapper.get('[data-testid="voice-preview-learn-link"]').attributes('href')).toBe(
      '/c/c_1/learn/n1',
    );
  });

  it('导出按钮调用 exportAll 并触发 zip 下载', async () => {
    const exportAll = vi.fn(async () => ({
      blob: new Blob(['zip'], { type: 'application/zip' }),
      contentType: 'application/zip',
      filename: 'examgraph-export-2026-12-25.zip',
    }));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const { wrapper } = await mountSettings({
        overrides: { exportAll: exportAll as unknown as ApiClient['exportAll'] },
      });
      await wrapper.get('[data-testid="btn-export"]').trigger('click');
      await flushPromises();
      expect(exportAll).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(wrapper.get('[data-testid="export-status"]').text()).toContain('examgraph-export-2026-12-25.zip');
    } finally {
      clickSpy.mockRestore();
    }
  });

  it('AC2：删除需二次确认，取消不删；确认后调 deleteCourse、记录已删课程并跳回课程列表 /', async () => {
    const deleteCourse = vi.fn(async () => undefined);
    const { wrapper, router } = await mountSettings({
      overrides: { deleteCourse: deleteCourse as unknown as ApiClient['deleteCourse'] },
    });

    await wrapper.get('[data-testid="btn-delete-course"]').trigger('click');
    expect(wrapper.find('[data-testid="delete-confirm-dialog"]').exists()).toBe(true);
    expect(deleteCourse).not.toHaveBeenCalled();

    // 取消不删除
    await wrapper.get('[data-testid="btn-delete-cancel"]').trigger('click');
    expect(wrapper.find('[data-testid="delete-confirm-dialog"]').exists()).toBe(false);
    expect(deleteCourse).not.toHaveBeenCalled();

    // 二次打开并确认
    await wrapper.get('[data-testid="btn-delete-course"]').trigger('click');
    await wrapper.get('[data-testid="btn-delete-confirm"]').trigger('click');
    await flushPromises();

    expect(deleteCourse).toHaveBeenCalledWith('c_1');
    expect(getLastDeletedCourse()?.courseId).toBe('c_1');
    expect(router.currentRoute.value.path).toBe('/');
  });

  it('验证删除按钮返回残留计数与 allClear 汇总，并可打开站内隐私与第三方供应商说明面板', async () => {
    const verifyResp: CourseDeletionVerifyResponse = {
      courseId: 'c_1',
      status: 'purged',
      requestedAt: '2026-12-25T09:00:00.000Z',
      purgeAfter: '2026-12-26T09:00:00.000Z',
      purgedAt: '2026-12-25T09:00:02.000Z',
      allClear: true,
      residuals: { courses: 0, documents: 0, objects: 0 },
      sharedAudioPreserved: 1,
    };
    const verifyCourseDeletion = vi.fn(async () => verifyResp);
    const { wrapper } = await mountSettings({
      overrides: {
        verifyCourseDeletion: verifyCourseDeletion as unknown as ApiClient['verifyCourseDeletion'],
      },
    });

    await wrapper.get('[data-testid="btn-verify-deletion"]').trigger('click');
    await flushPromises();
    expect(verifyCourseDeletion).toHaveBeenCalledWith('c_1');
    const resultText = wrapper.get('[data-testid="deletion-verify-result"]').text();
    expect(resultText).toContain('allClear');
    expect(resultText).toContain('courses');
    expect(resultText).toContain('0');
    expect(resultText).toContain('1');

    // 隐私说明与供应商清单面板
    expect(wrapper.find('[data-testid="privacy-panel"]').exists()).toBe(false);
    await wrapper.get('[data-testid="open-privacy-panel"]').trigger('click');
    const privacyText = wrapper.get('[data-testid="privacy-panel"]').text();
    expect(privacyText).toContain('DashScope');
    expect(privacyText).toContain('火山方舟');
    expect(privacyText).toContain('Azure');
    expect(privacyText).toContain('docs/privacy.md');
    expect(privacyText).toContain('24 小时');
  });
});
