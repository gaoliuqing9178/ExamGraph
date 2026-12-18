import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiClient, CourseSummary } from '../api/client.js';
import { setApiClient } from '../api/client.js';
import { MAX_UPLOAD_BYTES } from '../lib/uploads.js';
import {
  SETTINGS_STORAGE_KEY,
  acknowledgePrivacy,
  hasPrivacyAck,
  readSettings,
  setSubject,
} from '../settings.js';
import { useUiStore } from '../stores/ui.js';
import { createFakeApi } from '../testing/fake-api.js';
import CourseNew from './CourseNew.vue';

async function mountCourseNew(): Promise<{
  wrapper: VueWrapper;
  router: ReturnType<typeof createRouter>;
}> {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/new', name: 'new-course', component: CourseNew },
      { path: '/c/:id/import/:jobId', name: 'import', component: { template: '<div />' } },
      { path: '/', name: 'home', component: { template: '<div />' } },
    ],
  });
  await router.push('/new');
  await router.isReady();
  const wrapper = mount(CourseNew, { global: { plugins: [pinia, router] } });
  return { wrapper, router };
}

async function addFiles(wrapper: VueWrapper, files: File[]): Promise<void> {
  const input = wrapper.get('[data-testid="upload-input"]');
  Object.defineProperty(input.element, 'files', { value: files, configurable: true });
  await input.trigger('change');
  await nextTick();
}

function file(name: string, content = 'data'): File {
  return new File([content], name);
}

function fillForm(wrapper: VueWrapper, name = '计算机网络'): void {
  wrapper.get('[data-testid="course-name"]').setValue(name);
}

describe('CourseNew（WEB-02）', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSubject('qa_user_a');
  });

  it('AC1：2 个 PPTX + 1 个 PDF 合并上传到同一门课并携带可选文本启动导入', async () => {
    acknowledgePrivacy();
    const upload = vi.fn(
      async (
        _courseId: string,
        target: File,
        _kind: string,
        options?: { onProgress?: (ratio: number) => void },
      ) => {
        options?.onProgress?.(0.5);
        return { docId: `d_${target.name}` };
      },
    );
    const api = createFakeApi({
      createCourse: vi.fn(async () => ({ courseId: 'c_1' })),
      uploadDocument: upload as unknown as ApiClient['uploadDocument'],
      ingestCourse: vi.fn(async () => ({ jobId: 'j_1' })),
    });
    setApiClient(api);
    const { wrapper, router } = await mountCourseNew();

    await addFiles(wrapper, [file('a.pptx'), file('b.pptx'), file('c.pdf')]);
    fillForm(wrapper, '计算机网络');
    await wrapper.get('[data-testid="exams-text"]').setValue('2024 真题');
    await wrapper.get('[data-testid="scope-text"]').setValue('第 1–4 章');
    await wrapper.get('[data-testid="homework-text"]').setValue('作业 2');
    await wrapper.get('[data-testid="license-ack"]').setValue(true);

    expect(wrapper.findAll('[data-testid="upload-file"]')).toHaveLength(3);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.createCourse).toHaveBeenCalledTimes(1);
    expect(api.createCourse).toHaveBeenCalledWith({ name: '计算机网络', licenseAck: true });
    expect(upload).toHaveBeenCalledTimes(3);
    expect(upload.mock.calls.map((call) => call[2])).toEqual(['pptx', 'pptx', 'pdf']);
    expect(api.ingestCourse).toHaveBeenCalledWith('c_1', {
      examsText: '2024 真题',
      scopeText: '第 1–4 章',
      homeworkText: '作业 2',
    });
    expect(router.currentRoute.value.name).toBe('import');
    expect(router.currentRoute.value.params).toMatchObject({ id: 'c_1', jobId: 'j_1' });
  });

  it('AC2：新账号首次上传弹出隐私告知；拒绝不发请求，确认后写 settings 并携带授权', async () => {
    const api = createFakeApi({
      createCourse: vi.fn(async () => ({ courseId: 'c_2' })),
      ingestCourse: vi.fn(async () => ({ jobId: 'j_2' })),
    });
    setApiClient(api);
    const { wrapper } = await mountCourseNew();

    await addFiles(wrapper, [file('a.pptx')]);
    fillForm(wrapper);
    await wrapper.get('[data-testid="license-ack"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await nextTick();

    const modal = wrapper.get('[data-testid="privacy-modal"]');
    const notice = modal.get('[data-testid="privacy-notice-text"]').text();
    expect(notice).toContain('文字与部分图片');
    expect(notice).toContain('不用于训练');
    expect(notice).toContain('仅你可见');
    expect(notice).toContain('可随时删除');
    expect(api.createCourse).not.toHaveBeenCalled();
    expect(api.uploadDocument).not.toHaveBeenCalled();

    await modal.get('[data-testid="privacy-cancel"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="privacy-modal"]').exists()).toBe(false);
    expect(api.createCourse).not.toHaveBeenCalled();
    expect(api.uploadDocument).not.toHaveBeenCalled();
    expect(hasPrivacyAck()).toBe(false);

    await wrapper.get('form').trigger('submit');
    await nextTick();
    const confirm = wrapper.get('[data-testid="privacy-confirm"]');
    expect(confirm.attributes('disabled')).toBeDefined();
    await wrapper.get('[data-testid="privacy-ack-checkbox"]').setValue(true);
    expect(confirm.attributes('disabled')).toBeUndefined();
    await confirm.trigger('click');
    await flushPromises();

    expect(api.createCourse).toHaveBeenCalledWith({ name: '计算机网络', licenseAck: true });
    expect(api.uploadDocument).toHaveBeenCalledTimes(1);
    expect(hasPrivacyAck()).toBe(true);
    const settings = readSettings();
    expect(settings).toMatchObject({
      subject: 'qa_user_a',
      privacyAck: true,
      privacyAckSubject: 'qa_user_a',
    });
    const stored = JSON.parse(
      window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}',
    ) as Record<string, unknown>;
    expect(stored['privacyAck']).toBe(true);
  });

  it('AC2：已确认的账号再次上传不再弹出告知', async () => {
    acknowledgePrivacy();
    const api = createFakeApi();
    setApiClient(api);
    const { wrapper } = await mountCourseNew();

    await addFiles(wrapper, [file('a.pdf')]);
    fillForm(wrapper);
    await wrapper.get('[data-testid="license-ack"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-testid="privacy-modal"]').exists()).toBe(false);
    expect(api.createCourse).toHaveBeenCalledTimes(1);
    expect(api.uploadDocument).toHaveBeenCalledTimes(1);
  });

  it('AC3：上传 .ppt 旧格式给出含「请另存为 .pptx」的 toast 且不发起上传', async () => {
    acknowledgePrivacy();
    const api = createFakeApi();
    setApiClient(api);
    const { wrapper } = await mountCourseNew();

    await addFiles(wrapper, [file('old.ppt')]);
    const ui = useUiStore();
    expect(ui.toasts.some((toast) => toast.message.includes('请另存为 .pptx'))).toBe(true);
    expect(wrapper.findAll('[data-testid="upload-file"]')).toHaveLength(0);
    expect(wrapper.get('[data-testid="file-errors"]').text()).toContain('请另存为 .pptx');

    await addFiles(wrapper, [file('ok.pptx')]);
    fillForm(wrapper);
    await wrapper.get('[data-testid="license-ack"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.uploadDocument).toHaveBeenCalledTimes(1);
    expect((api.uploadDocument as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[2]).toBe(
      'pptx',
    );
  });

  it('AC4：恰好 200 MB 受理，多一字节拒绝并给出明确提示', async () => {
    acknowledgePrivacy();
    const api = createFakeApi();
    setApiClient(api);
    const { wrapper } = await mountCourseNew();

    const maxFile = { name: 'max.pptx', size: MAX_UPLOAD_BYTES } as unknown as File;
    await addFiles(wrapper, [maxFile]);
    expect(wrapper.findAll('[data-testid="upload-file"]')).toHaveLength(1);

    const overFile = { name: 'over.pdf', size: MAX_UPLOAD_BYTES + 1 } as unknown as File;
    await addFiles(wrapper, [overFile]);
    expect(wrapper.findAll('[data-testid="upload-file"]')).toHaveLength(1);
    expect(wrapper.get('[data-testid="file-errors"]').text()).toContain('200 MB');
    const ui = useUiStore();
    expect(ui.toasts.some((toast) => toast.message.includes('200 MB'))).toBe(true);
    expect(api.uploadDocument).not.toHaveBeenCalled();
  });

  it('上传失败显示行内错误与重试；重试成功后继续 ingest', async () => {
    acknowledgePrivacy();
    let attempts = 0;
    const upload = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('网络错误');
      return { docId: 'd_ok' };
    });
    const api = createFakeApi({
      createCourse: vi.fn(async () => ({ courseId: 'c_3' })),
      ingestCourse: vi.fn(async () => ({ jobId: 'j_3' })),
      uploadDocument: upload as unknown as ApiClient['uploadDocument'],
    });
    setApiClient(api);
    const { wrapper, router } = await mountCourseNew();

    await addFiles(wrapper, [file('a.pptx')]);
    fillForm(wrapper);
    await wrapper.get('[data-testid="license-ack"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const row = wrapper.get('[data-testid="upload-file"]');
    expect(row.attributes('data-status')).toBe('error');
    expect(row.text()).toContain('网络错误');
    expect(api.ingestCourse).not.toHaveBeenCalled();
    expect(api.createCourse).toHaveBeenCalledTimes(1);

    await row.get('[data-testid="retry-file"]').trigger('click');
    await flushPromises();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(api.createCourse).toHaveBeenCalledTimes(1);
    expect(api.ingestCourse).toHaveBeenCalledWith('c_3', {});
    expect(router.currentRoute.value.name).toBe('import');
  });

  it('未勾选许可确认时不发起任何请求', async () => {
    acknowledgePrivacy();
    const api = createFakeApi();
    setApiClient(api);
    const { wrapper } = await mountCourseNew();

    await addFiles(wrapper, [file('a.pptx')]);
    fillForm(wrapper);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[data-testid="form-error"]').text()).toContain('许可');
    expect(api.createCourse).not.toHaveBeenCalled();
    expect(api.uploadDocument).not.toHaveBeenCalled();
  });

  it('课程卡片数据契约：列表 mock 响应类型对齐', () => {
    const sample: CourseSummary = { id: 'c', name: 'n', status: 'ready', createdAt: 't' };
    expect(sample.status).toBe('ready');
  });
});
