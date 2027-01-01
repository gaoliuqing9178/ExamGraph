import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import type { UploadFileItem } from './UploadDropzone.vue';
import UploadDropzone from './UploadDropzone.vue';

function makeItem(overrides: Partial<UploadFileItem> = {}): UploadFileItem {
  return {
    id: 'f_1',
    file: new File(['x'], 'a.pptx'),
    name: 'a.pptx',
    size: 1,
    kind: 'pptx',
    status: 'pending',
    progress: 0,
    ...overrides,
  };
}

describe('UploadDropzone', () => {
  it('拖拽 PPTX / PDF 文件时触发 add 事件', async () => {
    const wrapper = mount(UploadDropzone, { props: { files: [] } });
    const files = [new File(['a'], 'a.pptx'), new File(['b'], 'b.pdf')];
    await wrapper.get('[data-testid="upload-dropzone"]').trigger('drop', {
      dataTransfer: { files },
    });
    const emitted = wrapper.emitted('add');
    expect(emitted).toHaveLength(1);
    expect(emitted?.[0]?.[0]).toEqual(files);
  });

  it('文件选择器支持多选并触发 add', async () => {
    const wrapper = mount(UploadDropzone, { props: { files: [] } });
    const input = wrapper.get('[data-testid="upload-input"]').element as HTMLInputElement;
    const files = [new File(['a'], 'a.pptx'), new File(['b'], 'b.pdf')];
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    await wrapper.get('[data-testid="upload-input"]').trigger('change');
    expect(wrapper.emitted('add')?.[0]?.[0]).toEqual(files);
    expect(input.multiple).toBe(true);
  });

  it('渲染文件进度、失败态与重试/移除操作', async () => {
    const wrapper = mount(UploadDropzone, {
      props: {
        files: [
          makeItem({ id: 'f_1', status: 'uploading', progress: 42 }),
          makeItem({ id: 'f_2', name: 'b.pdf', kind: 'pdf', status: 'error', error: '网络失败' }),
        ],
      },
    });
    const rows = wrapper.findAll('[data-testid="upload-file"]');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.text()).toContain('42%');
    expect(rows[0]?.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('42');
    expect(rows[1]?.text()).toContain('网络失败');
    await rows[1]!.get('[data-testid="retry-file"]').trigger('click');
    expect(wrapper.emitted('retry')?.[0]).toEqual(['f_2']);
    expect(rows[0]!.get('[data-testid="remove-file"]').attributes('disabled')).toBeDefined();
    await rows[1]!.get('[data-testid="remove-file"]').trigger('click');
    expect(wrapper.emitted('remove')?.[0]).toEqual(['f_2']);
  });
});
