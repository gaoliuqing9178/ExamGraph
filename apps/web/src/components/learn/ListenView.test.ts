import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import type { AudioAsset, Lecture } from '@examgraph/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '../../api/client.js';
import { setApiClient } from '../../api/client.js';
import { createFakeApi } from '../../testing/fake-api.js';
import ListenView from './ListenView.vue';

const mounted: VueWrapper[] = [];

const SAMPLE_ASSET: AudioAsset = {
  hash: 'h_audio_1',
  nodeId: 'n1',
  voiceProfileId: 'zh-female-warm',
  storageKey: 'audio/h_audio_1.mp3',
  format: 'mp3',
  durationMs: 20_000,
  status: 'ready',
  segments: [
    { sentenceId: 's0', startMs: 0, endMs: 4000, text: '第一句：CIDR 使用任意长度前缀。' },
    { sentenceId: 's1', startMs: 4200, endMs: 8000, text: '第二句：主机位等于三十二减前缀。' },
    { sentenceId: 's2', startMs: 8200, endMs: 12000, text: '第三句：可用主机数要减二。' },
    { sentenceId: 's3', startMs: 12200, endMs: 16000, text: '第四句：全零表示网络地址。' },
    { sentenceId: 's4', startMs: 16200, endMs: 20000, text: '第五句：全一表示广播地址。' },
  ],
};

const SAMPLE_LECTURE: Lecture = {
  nodeId: 'n1',
  contentHash: 'h_lec_1',
  tldr: 'CIDR 使用任意长度前缀。',
  outline: [
    { id: 'o1', title: '前缀定义', body: '主机位等于 32 减前缀。', evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }] },
    { id: 'o2', title: '地址计算', body: '可用主机数要减二。', evidence: [{ docId: 'd1', page: 1, blocks: ['b2'] }] },
    { id: 'o3', title: '特殊地址', body: '全零网络，全一广播。', evidence: [{ docId: 'd1', page: 1, blocks: ['b3'] }] },
  ],
  pitfalls: ['忘记减去网络和广播地址', '混淆子网掩码'],
  selfCheck: ['主机位怎么算？', '网络地址是什么？', '广播地址是什么？'],
  sourceCoverage: 0.9,
  status: 'verified',
};

function makeTimeRanges(pairs: readonly (readonly [number, number])[]): TimeRanges {
  return {
    length: pairs.length,
    start(index: number): number {
      return pairs[index]?.[0] ?? 0;
    },
    end(index: number): number {
      return pairs[index]?.[1] ?? 0;
    },
  };
}

function setPlayedRanges(el: HTMLAudioElement, pairs: readonly (readonly [number, number])[]): void {
  Object.defineProperty(el, 'played', {
    configurable: true,
    value: makeTimeRanges(pairs),
  });
}

function stubAudioMedia(): {
  playSpy: ReturnType<typeof vi.fn>;
  pauseSpy: ReturnType<typeof vi.fn>;
} {
  const playSpy = vi.fn(() => Promise.resolve());
  const pauseSpy = vi.fn();
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: playSpy,
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    configurable: true,
    value: pauseSpy,
  });
  return { playSpy, pauseSpy };
}

beforeEach(() => {
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:mock-audio'),
    revokeObjectURL: vi.fn(),
  });
  setApiClient(
    createFakeApi({
      fetchAuthenticatedBlob: vi.fn(async () => ({
        blob: new Blob(['fake-mp3'], { type: 'audio/mpeg' }),
        contentType: 'audio/mpeg',
      })) as unknown as ApiClient['fetchAuthenticatedBlob'],
    }),
  );
});

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ListenView（WEB-12）', () => {
  it('AC1/AC2：展示逐句字幕、点句跳转重播、暂停拖动进度条立即更新高亮句', async () => {
    const { playSpy } = stubAudioMedia();
    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: SAMPLE_ASSET,
        audioStatus: 'ready',
        audioMeta: null,
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: false,
      },
    });
    mounted.push(wrapper);
    await flushPromises();

    // 初始第 0 句高亮 + §8.3 下方讲义原文可见
    expect(wrapper.get('[data-testid="subtitle-line-0"]').attributes('data-active')).toBe('true');
    expect(wrapper.get('[data-testid="listen-aria-live"]').text()).toContain('第一句');
    expect(wrapper.get('[data-testid="listen-sync-lecture"]').text()).toContain('CIDR 使用任意长度前缀');

    // 暂停状态下拖动进度条，立即更新高亮句与 aria-live
    const seekBar = wrapper.get('[data-testid="listen-seek-bar"]');
    await seekBar.setValue('13000');
    await seekBar.trigger('input');
    expect(wrapper.get('[data-testid="subtitle-line-3"]').attributes('data-active')).toBe('true');
    expect(wrapper.get('[data-testid="listen-aria-live"]').text()).toContain('第四句');

    // 点句跳转（5 个不同句中点击第 2 句）并触发重播
    await wrapper.get('[data-testid="subtitle-line-1"]').trigger('click');
    const audioEl = wrapper.get('audio').element as HTMLAudioElement;
    expect(Math.round(audioEl.currentTime * 1000)).toBe(4200);
    expect(wrapper.get('[data-testid="subtitle-line-1"]').attributes('data-active')).toBe('true');
    expect(playSpy).toHaveBeenCalled();
    expect(wrapper.emitted('updateAudioMs')?.at(-1)).toEqual([4200]);
  });

  it('AC3：切换倍速 1.0/1.25/1.5 仅修改 playbackRate 与 preservesPitch，不发起任何新网络请求', async () => {
    stubAudioMedia();
    const fetchBlob = vi.fn(async () => ({
      blob: new Blob(['fake-mp3'], { type: 'audio/mpeg' }),
      contentType: 'audio/mpeg',
    }));
    const generateAudio = vi.fn();
    setApiClient(
      createFakeApi({
        fetchAuthenticatedBlob: fetchBlob as unknown as ApiClient['fetchAuthenticatedBlob'],
        generateAudio: generateAudio as unknown as ApiClient['generateAudio'],
      }),
    );

    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: SAMPLE_ASSET,
        audioStatus: 'ready',
        audioMeta: null,
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: false,
      },
    });
    mounted.push(wrapper);
    await flushPromises();
    const callsAfterMount = fetchBlob.mock.calls.length;

    await wrapper.get('[data-testid="rate-1.5"]').trigger('click');
    const audioEl = wrapper.get('audio').element as HTMLAudioElement & { preservesPitch?: boolean };
    expect(audioEl.playbackRate).toBe(1.5);
    expect(audioEl.preservesPitch).toBe(true);

    await wrapper.get('[data-testid="rate-1.25"]').trigger('click');
    expect(audioEl.playbackRate).toBe(1.25);
    expect(fetchBlob).toHaveBeenCalledTimes(callsAfterMount);
    expect(generateAudio).not.toHaveBeenCalled();
  });

  it('AC4：无障碍 keyboard 操作（播放/跳句/倍速）与 aria-live 播报', async () => {
    const { playSpy, pauseSpy } = stubAudioMedia();
    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: SAMPLE_ASSET,
        audioStatus: 'ready',
        audioMeta: null,
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: false,
      },
    });
    mounted.push(wrapper);
    await flushPromises();

    const region = wrapper.get('[data-testid="listen-panel"]');
    expect(wrapper.get('[data-testid="listen-aria-live"]').attributes('aria-live')).toBe('polite');
    await region.trigger('keydown', { key: ' ' });
    expect(playSpy).toHaveBeenCalledTimes(1);
    await region.trigger('keydown', { key: 'ArrowRight' });
    expect(wrapper.emitted('updateAudioMs')?.at(-1)).toEqual([5000]);
    await region.trigger('keydown', { key: '3' });
    expect((wrapper.get('audio').element as HTMLAudioElement).playbackRate).toBe(1.5);
    await wrapper.get('audio').trigger('playing');
    await region.trigger('keydown', { key: ' ' });
    expect(pauseSpy).toHaveBeenCalledTimes(1);
  });

  it('AC5：仅暂停拖动到 95% 或仅跳播末尾不触发 heard；实际播放累计 ≥90% 触发一次', async () => {
    stubAudioMedia();
    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: SAMPLE_ASSET,
        audioStatus: 'ready',
        audioMeta: null,
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: false,
      },
    });
    mounted.push(wrapper);
    await flushPromises();

    const audioEl = wrapper.get('audio').element as HTMLAudioElement;
    // 1) 暂停状态直接拖进度条到 95%（0ms 实际播放）不得触发 heard
    setPlayedRanges(audioEl, []);
    const seekBar = wrapper.get('[data-testid="listen-seek-bar"]');
    await seekBar.setValue('19000');
    await seekBar.trigger('input');
    await wrapper.get('audio').trigger('seeked');
    expect(wrapper.emitted('heard')).toBeUndefined();
    expect(wrapper.find('[data-testid="listen-heard-badge"]').exists()).toBe(false);

    // 2) 仅从 17s 播到 19.5s（实际仅播放 2.5s = 12.5%）不得触发 heard
    audioEl.currentTime = 19.5;
    setPlayedRanges(audioEl, [[17, 19.5]]);
    await wrapper.get('audio').trigger('timeupdate');
    await wrapper.get('audio').trigger('ended');
    expect(wrapper.emitted('heard')).toBeUndefined();

    // 3) 实际播放累计 18s / 20s = 90% 时触发一次，后续不再重复发射
    audioEl.currentTime = 18.0;
    setPlayedRanges(audioEl, [[0, 18.0]]);
    await wrapper.get('audio').trigger('timeupdate');
    expect(wrapper.emitted('heard')).toHaveLength(1);
    expect(wrapper.get('[data-testid="listen-heard-badge"]').text()).toContain('不直接改变掌握度');

    audioEl.currentTime = 19.5;
    setPlayedRanges(audioEl, [[0, 19.5]]);
    await wrapper.get('audio').trigger('timeupdate');
    expect(wrapper.emitted('heard')).toHaveLength(1);

    // audio = 'none' 展示按需生成与配额字数 + 耗尽提示
    const empty = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: null,
        audioStatus: 'none',
        audioMeta: { status: 'none', scriptText: '一'.repeat(320), reason: 'TTS_BUDGET_EXCEEDED' },
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '本月语音字符额度已耗尽，将于 2027-01-01T00:00:00.000Z 恢复',
        generating: false,
      },
    });
    mounted.push(empty);
    expect(empty.get('[data-testid="listen-placeholder"]').text()).toContain('语音未生成');
    expect(empty.get('[data-testid="listen-placeholder"]').text()).toContain('320 字配额');
    expect(empty.get('[data-testid="listen-generate-error"]').text()).toContain(
      '2027-01-01T00:00:00.000Z',
    );
    await empty.get('[data-testid="listen-generate-btn"]').trigger('click');
    expect(empty.emitted('requestGenerate')).toEqual([['zh-female-warm']]);
  });

  it('播放中断 AbortError 不误报自动播放受阻，且恢复 playing 时清除旧错误横幅', async () => {
    const playSpy = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('interrupted', 'AbortError'))
      .mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
      .mockResolvedValueOnce(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: playSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: vi.fn(),
    });

    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: SAMPLE_ASSET,
        audioStatus: 'ready',
        audioMeta: null,
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: false,
      },
    });
    mounted.push(wrapper);
    await flushPromises();

    // 1) AbortError 静默忽略
    await wrapper.get('[data-testid="listen-play-toggle"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="listen-media-error"]').exists()).toBe(false);

    // 2) NotAllowedError 显示提示
    await wrapper.get('[data-testid="listen-play-toggle"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-testid="listen-media-error"]').text()).toContain('阻止了自动播放');

    // 3) 恢复 playing 后错误横幅立即清除
    await wrapper.get('audio').trigger('playing');
    expect(wrapper.find('[data-testid="listen-media-error"]').exists()).toBe(false);
    // 4) 讲义标题不泄漏内部规格编号 §8.3
    expect(wrapper.get('[data-testid="listen-sync-lecture"]').text()).not.toContain('§8.3');
  });

  it('D7：pending 且存在 firstChunkUrl 时立即加载首段音频播放，就绪后切回完整流', async () => {
    stubAudioMedia();
    const fetchBlob = vi.fn(async (url: string) => ({
      blob: new Blob([url], { type: 'audio/mpeg' }),
      contentType: 'audio/mpeg',
    }));
    setApiClient(
      createFakeApi({
        fetchAuthenticatedBlob: fetchBlob as unknown as ApiClient['fetchAuthenticatedBlob'],
      }),
    );

    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: null,
        audioStatus: 'pending',
        audioMeta: {
          status: 'running',
          jobId: 'j_audio_1',
          readyChunks: 1,
          firstChunkUrl: '/api/v1/courses/c_1/audio/n1/chunks/0',
          readyChunkUrls: ['/api/v1/courses/c_1/audio/n1/chunks/0'],
        },
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: true,
      },
    });
    mounted.push(wrapper);
    await flushPromises();

    expect(fetchBlob).toHaveBeenCalledWith(
      '/api/v1/courses/c_1/audio/n1/chunks/0',
      expect.anything(),
    );
    expect(wrapper.get('[data-testid="listen-chunk-banner"]').text()).toContain('首段');

    await wrapper.setProps({
      audioStatus: 'ready',
      audioAsset: SAMPLE_ASSET,
      generating: false,
    });
    await flushPromises();
    expect(fetchBlob).toHaveBeenCalledWith(
      '/api/v1/courses/c_1/audio/n1/stream',
      expect.anything(),
    );
  });

  it('QA-01 WebKit 兼容：优先使用短期签名 HTTP URL，chunk 与 stream 均走签名直链，签名不可用时回退 blob', async () => {
    stubAudioMedia();
    const fetchBlob = vi.fn(async (url: string) => ({
      blob: new Blob([url], { type: 'audio/mpeg' }),
      contentType: 'audio/mpeg',
    }));
    const getAudioPlayUrl = vi.fn(
      async (_courseId: string, _nodeId: string, opts?: { kind?: 'stream' | 'chunk'; chunkIndex?: number }) =>
        opts?.kind === 'chunk'
          ? { url: '/api/v1/audio-files/signed-chunk-0', expiresAt: '2026-12-26T16:05:00.000Z' }
          : { url: '/api/v1/audio-files/signed-stream', expiresAt: '2026-12-26T16:05:00.000Z' },
    );
    setApiClient(
      createFakeApi({
        fetchAuthenticatedBlob: fetchBlob as unknown as ApiClient['fetchAuthenticatedBlob'],
        getAudioPlayUrl: getAudioPlayUrl as unknown as NonNullable<ApiClient['getAudioPlayUrl']>,
      }),
    );

    const wrapper = mount(ListenView, {
      props: {
        courseId: 'c_1',
        nodeId: 'n1',
        lecture: SAMPLE_LECTURE,
        audioAsset: null,
        audioStatus: 'pending',
        audioMeta: {
          status: 'running',
          jobId: 'j_audio_1',
          readyChunks: 1,
          firstChunkUrl: '/api/v1/courses/c_1/audio/n1/chunks/0',
          readyChunkUrls: ['/api/v1/courses/c_1/audio/n1/chunks/0'],
        },
        audioMs: 0,
        voiceProfileId: 'zh-female-warm',
        generateError: '',
        generating: true,
      },
    });
    mounted.push(wrapper);
    await flushPromises();

    expect(getAudioPlayUrl).toHaveBeenCalledWith('c_1', 'n1', { kind: 'chunk', chunkIndex: 0 });
    expect(wrapper.get('audio').attributes('src')).toBe('/api/v1/audio-files/signed-chunk-0');
    expect(fetchBlob).not.toHaveBeenCalled();

    await wrapper.setProps({
      audioStatus: 'ready',
      audioAsset: SAMPLE_ASSET,
      generating: false,
    });
    await flushPromises();

    expect(getAudioPlayUrl).toHaveBeenCalledWith('c_1', 'n1', { kind: 'stream' });
    expect(wrapper.get('audio').attributes('src')).toBe('/api/v1/audio-files/signed-stream');
    expect(fetchBlob).not.toHaveBeenCalled();

    // 签名下发接口不可用时平滑回退到 blob 播放
    getAudioPlayUrl.mockRejectedValueOnce(new Error('NOT_IMPLEMENTED'));
    await wrapper.setProps({ nodeId: 'n2' });
    await flushPromises();
    expect(fetchBlob).toHaveBeenCalledWith(
      '/api/v1/courses/c_1/audio/n2/stream',
      expect.anything(),
    );
    expect(wrapper.get('audio').attributes('src')).toBe('blob:mock-audio');
  });
});
