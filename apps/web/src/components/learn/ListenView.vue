<script setup lang="ts">
import type { AudioAsset, Lecture } from '@examgraph/schema';
import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { getApiClient, type AudioPendingMeta } from '../../api/client.js';
import {
  PLAYBACK_RATES,
  activeSegmentIndex,
  buildAudioStreamUrl,
  estimateQuotaChars,
  formatAudioReason,
  formatTimeMs,
  shouldEmitHeard,
  sumMergedPlayedMs,
  type PlaybackRate,
} from '../../lib/listen.js';
import { VOLCENGINE_VOICE_OPTIONS } from '../../settings.js';

const props = defineProps<{
  courseId: string;
  nodeId: string;
  lecture: Lecture | null;
  audioAsset: AudioAsset | null;
  audioStatus: 'loading' | 'ready' | 'pending' | 'none' | 'failed' | 'missing' | 'error';
  audioMeta: AudioPendingMeta | null;
  audioMs: number;
  voiceProfileId: string;
  generateError: string;
  generating: boolean;
}>();

const emit = defineEmits<{
  updateAudioMs: [ms: number];
  requestGenerate: [voiceProfileId: string];
  playStarted: [];
  heard: [playedRatio: number];
}>();

const audioEl = ref<HTMLAudioElement | null>(null);
const subtitleListEl = ref<HTMLElement | null>(null);
const currentMs = ref(Math.max(0, Math.round(props.audioMs)));
const playbackRate = ref<PlaybackRate>(1);
const isPlaying = ref(false);
const heardEmitted = ref(false);
const activeObjectUrl = ref<string | null>(null);
const activeAudioSrc = ref<string | null>(null);
const loadedSourceUrl = ref<string | null>(null);
const loadedSourceKind = ref<'stream' | 'chunk' | null>(null);
const mediaError = ref('');
const mediaLoading = ref(false);
const startupMs = ref<number | null>(null);

let syncTimer: ReturnType<typeof setInterval> | null = null;
let loadAbort: AbortController | null = null;
let pendingPlayOnLoad = false;
let playAttemptStartMs: number | null = null;
let lastNodeKey = `${props.courseId}::${props.nodeId}`;
/** 切换音源（如首片 chunk → 完整 stream）前保存已实际播放区间，避免重置丢失 */
let carriedPlayedIntervals: [number, number][] = [];

const segments = computed(() => props.audioAsset?.segments ?? []);
const totalDurationMs = computed(() => props.audioAsset?.durationMs ?? 0);
const effectiveMaxMs = computed(() => Math.max(totalDurationMs.value, currentMs.value, 1));
const activeIdx = computed(() => activeSegmentIndex(segments.value, currentMs.value));
const activeSentenceText = computed(() => {
  if (activeIdx.value < 0) return '';
  return segments.value[activeIdx.value]?.text ?? '';
});

const estimatedChars = computed(() =>
  estimateQuotaChars(props.audioMeta?.scriptText, props.lecture),
);

const currentVoiceLabel = computed(() => {
  const id = props.audioAsset?.voiceProfileId ?? props.voiceProfileId;
  return VOLCENGINE_VOICE_OPTIONS.find((item) => item.id === id)?.label ?? id;
});

const isActiveGeneration = computed(
  () =>
    props.generating ||
    (props.audioStatus === 'pending' && Boolean(props.audioMeta?.jobId)),
);

const canPlayAudio = computed(
  () =>
    (props.audioStatus === 'ready' && props.audioAsset !== null) ||
    (props.audioStatus === 'pending' && Boolean(props.audioMeta?.firstChunkUrl)),
);

const targetSource = computed<{ kind: 'stream' | 'chunk'; url: string } | null>(() => {
  if (props.audioStatus === 'ready' && props.audioAsset !== null) {
    return { kind: 'stream', url: buildAudioStreamUrl(props.courseId, props.nodeId) };
  }
  if (props.audioStatus === 'pending' && props.audioMeta?.firstChunkUrl) {
    return { kind: 'chunk', url: props.audioMeta.firstChunkUrl };
  }
  return null;
});

function clearSyncTimer(): void {
  if (syncTimer !== null) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}

function startSyncTimer(): void {
  clearSyncTimer();
  syncTimer = setInterval(() => {
    syncFromElement(false);
  }, 250);
}

function revokeObjectUrl(): void {
  if (activeObjectUrl.value !== null) {
    URL.revokeObjectURL(activeObjectUrl.value);
    activeObjectUrl.value = null;
  }
  activeAudioSrc.value = null;
  loadedSourceUrl.value = null;
  loadedSourceKind.value = null;
}

function applyPlaybackRate(rate: PlaybackRate): void {
  const el = audioEl.value;
  if (el === null) return;
  el.playbackRate = rate;
  const pitchAware = el as HTMLAudioElement & { preservesPitch?: boolean };
  pitchAware.preservesPitch = true;
}

function extractPlayedIntervals(el: HTMLAudioElement | null): [number, number][] {
  const ranges = el?.played;
  if (ranges === undefined || ranges.length === 0) return [];
  const out: [number, number][] = [];
  for (let i = 0; i < ranges.length; i += 1) {
    const startMs = Math.max(0, ranges.start(i) * 1000);
    const endMs = Math.max(0, ranges.end(i) * 1000);
    if (endMs > startMs) out.push([startMs, endMs]);
  }
  return out;
}

function checkHeardProgress(): void {
  const duration = totalDurationMs.value;
  if (duration <= 0 || props.audioStatus !== 'ready') return;
  const actualPlayedMs = sumMergedPlayedMs([
    ...carriedPlayedIntervals,
    ...extractPlayedIntervals(audioEl.value),
  ]);
  const ratio = actualPlayedMs / duration;
  if (shouldEmitHeard(ratio, heardEmitted.value)) {
    heardEmitted.value = true;
    emit('heard', Math.min(1, ratio));
  }
}

function syncFromElement(shouldEmitMs: boolean, checkHeard = true): void {
  const el = audioEl.value;
  if (el === null || !Number.isFinite(el.currentTime)) return;
  const ms = Math.max(0, Math.round(el.currentTime * 1000));
  currentMs.value = ms;
  if (checkHeard) checkHeardProgress();
  if (shouldEmitMs) emit('updateAudioMs', ms);
}

function tryPlayElement(): void {
  const el = audioEl.value;
  if (el === null || activeAudioSrc.value === null) {
    pendingPlayOnLoad = true;
    return;
  }
  applyPlaybackRate(playbackRate.value);
  const result = el.play();
  if (result !== undefined && typeof result.catch === 'function') {
    result.catch((error: unknown) => {
      const name =
        error instanceof DOMException || error instanceof Error ? error.name : '';
      // 快速暂停/切句中断在途 play() 属于正常 AbortError，不得误报自动播放受阻
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        mediaError.value = '浏览器阻止了自动播放，请再次点击播放。';
        return;
      }
      mediaError.value = '音频播放失败，请再次点击播放。';
    });
  }
}

async function loadSourceBlob(target: { kind: 'stream' | 'chunk'; url: string }): Promise<void> {
  if (loadedSourceUrl.value === target.url && activeAudioSrc.value !== null) return;
  loadAbort?.abort();
  const controller = new AbortController();
  loadAbort = controller;
  mediaError.value = '';
  mediaLoading.value = true;

  const wasPlaying = isPlaying.value || pendingPlayOnLoad;
  const resumeMs = currentMs.value;
  const prevKind = loadedSourceKind.value;

  const applySource = (nextSrc: string, nextObjectUrl: string | null): void => {
    const prevUrl = activeObjectUrl.value;
    activeObjectUrl.value = nextObjectUrl;
    activeAudioSrc.value = nextSrc;
    loadedSourceUrl.value = target.url;
    loadedSourceKind.value = target.kind;
    if (prevUrl !== null && prevUrl !== nextObjectUrl) URL.revokeObjectURL(prevUrl);

    const el = audioEl.value;
    if (el !== null) {
      if (prevKind === 'chunk' && target.kind === 'stream') {
        carriedPlayedIntervals = [
          ...carriedPlayedIntervals,
          ...extractPlayedIntervals(el),
        ];
      }
      el.src = nextSrc;
      applyPlaybackRate(playbackRate.value);
      if (resumeMs > 0) {
        try {
          el.currentTime = resumeMs / 1000;
        } catch {
          // 部分浏览器在 metadata 到达前忽略 currentTime 赋值，loadedmetadata 时会再校准
        }
      }
      if (wasPlaying) {
        pendingPlayOnLoad = false;
        tryPlayElement();
      }
    }
  };

  try {
    const client = getApiClient();
    // WebKit（Safari / Playwright WebKit）拒绝 blob:/data: MP3（MEDIA_ERR_SRC_NOT_SUPPORTED），
    // 因此优先申请短期 HMAC 签名 HTTP 直链（支持 Range 206）；签名接口不可用时平滑回退 blob。
    if (typeof client.getAudioPlayUrl === 'function') {
      try {
        const chunkMatch = /\/chunks\/(\d+)$/u.exec(target.url);
        const playOptions =
          target.kind === 'chunk'
            ? { kind: 'chunk' as const, chunkIndex: Number(chunkMatch?.[1] ?? 0) }
            : { kind: 'stream' as const };
        const signed = await client.getAudioPlayUrl(props.courseId, props.nodeId, playOptions);
        if (controller.signal.aborted) return;
        applySource(signed.url, null);
        return;
      } catch {
        if (controller.signal.aborted) return;
      }
    }

    const fetched = await client.fetchAuthenticatedBlob(target.url, {
      signal: controller.signal,
      silentError: true,
    });
    if (controller.signal.aborted) return;

    const nextUrl = URL.createObjectURL(fetched.blob);
    applySource(nextUrl, nextUrl);
  } catch (error) {
    if (controller.signal.aborted) return;
    mediaError.value = error instanceof Error ? `音频加载失败：${error.message}` : '音频加载失败';
  } finally {
    if (loadAbort === controller) mediaLoading.value = false;
  }
}

function seekToMs(ms: number, autoPlay: boolean): void {
  const safeMs = Math.max(0, Math.round(ms));
  currentMs.value = safeMs;
  const el = audioEl.value;
  if (el !== null) {
    try {
      el.currentTime = safeMs / 1000;
    } catch {
      // 尚未 load metadata 时仍保留 UI 状态与高亮
    }
  }
  // 仅拖动/跳转不得计入 heard；须等待实际播放时间区间达到 ≥90%
  emit('updateAudioMs', safeMs);
  if (autoPlay && canPlayAudio.value) {
    if (playAttemptStartMs === null) playAttemptStartMs = performance.now();
    tryPlayElement();
  }
}

function handleTogglePlay(): void {
  const el = audioEl.value;
  if (el === null) return;
  if (isPlaying.value) {
    el.pause();
    return;
  }
  playAttemptStartMs = performance.now();
  if (activeAudioSrc.value === null && targetSource.value !== null) {
    pendingPlayOnLoad = true;
    void loadSourceBlob(targetSource.value);
    return;
  }
  tryPlayElement();
}

function handleSetRate(rate: PlaybackRate): void {
  playbackRate.value = rate;
  applyPlaybackRate(rate);
}

function handleRangeSeek(event: Event): void {
  const raw = Number((event.target as HTMLInputElement).value);
  if (!Number.isFinite(raw)) return;
  seekToMs(raw, false);
}

function handleNumericSeek(event: Event): void {
  const raw = Number((event.target as HTMLInputElement).value);
  if (!Number.isFinite(raw) || raw < 0) return;
  seekToMs(raw, false);
}

function handleSubtitleClick(startMs: number): void {
  seekToMs(startMs, !isPlaying.value);
}

function handleRequestGenerate(): void {
  playAttemptStartMs = performance.now();
  pendingPlayOnLoad = true;
  emit('requestGenerate', props.voiceProfileId);
}

function handleAudioLoadedMetadata(): void {
  const el = audioEl.value;
  if (el === null) return;
  applyPlaybackRate(playbackRate.value);
  if (currentMs.value > 0 && Math.abs(el.currentTime * 1000 - currentMs.value) > 200) {
    try {
      el.currentTime = currentMs.value / 1000;
    } catch {
      // 忽略尚不可 seek 的瞬态
    }
  }
}

function handleAudioPlaying(): void {
  mediaError.value = '';
  isPlaying.value = true;
  applyPlaybackRate(playbackRate.value);
  if (playAttemptStartMs !== null) {
    startupMs.value = Math.max(0, Math.round(performance.now() - playAttemptStartMs));
    playAttemptStartMs = null;
  }
  startSyncTimer();
  emit('playStarted');
}

function handleAudioPause(): void {
  isPlaying.value = false;
  clearSyncTimer();
  syncFromElement(true, true);
}

function handleAudioEnded(): void {
  isPlaying.value = false;
  clearSyncTimer();
  const duration = totalDurationMs.value;
  if (duration > 0) {
    currentMs.value = duration;
    // 结束回调仍严格按实际已播放区间判定，避免拖到末尾播 1s 误报 heard
    checkHeardProgress();
    emit('updateAudioMs', duration);
  }
}

function handleAudioTimeUpdate(): void {
  syncFromElement(false, true);
}

function handleAudioSeeked(): void {
  syncFromElement(false, false);
}

function handleAudioError(): void {
  mediaError.value = '音频解码失败，请重新加载或稍后重试。';
  isPlaying.value = false;
  clearSyncTimer();
}

function handleKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;
  const tag = target?.tagName?.toUpperCase() ?? '';
  const isTextInput =
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range');
  if (isTextInput) return;

  if (event.key === ' ' && tag !== 'BUTTON') {
    if (!canPlayAudio.value) return;
    event.preventDefault();
    handleTogglePlay();
    return;
  }
  if (event.key === 'ArrowLeft' && tag !== 'INPUT') {
    event.preventDefault();
    seekToMs(Math.max(0, currentMs.value - 5000), false);
    return;
  }
  if (event.key === 'ArrowRight' && tag !== 'INPUT') {
    event.preventDefault();
    const maxMs = totalDurationMs.value > 0 ? totalDurationMs.value : currentMs.value + 5000;
    seekToMs(Math.min(maxMs, currentMs.value + 5000), false);
    return;
  }
  if (event.key === '1') {
    handleSetRate(1);
  } else if (event.key === '2') {
    handleSetRate(1.25);
  } else if (event.key === '3') {
    handleSetRate(1.5);
  }
}

watch(
  () => `${props.courseId}::${props.nodeId}`,
  (nextKey) => {
    if (nextKey === lastNodeKey) return;
    lastNodeKey = nextKey;
    clearSyncTimer();
    loadAbort?.abort();
    revokeObjectUrl();
    isPlaying.value = false;
    heardEmitted.value = false;
    carriedPlayedIntervals = [];
    pendingPlayOnLoad = false;
    playAttemptStartMs = null;
    startupMs.value = null;
    mediaError.value = '';
    currentMs.value = Math.max(0, Math.round(props.audioMs));
  },
);

watch(activeIdx, (nextIdx) => {
  if (!isPlaying.value || nextIdx < 0) return;
  const line = subtitleListEl.value?.querySelector(`[data-testid="subtitle-line-${nextIdx}"]`);
  if (line !== null && line !== undefined && typeof line.scrollIntoView === 'function') {
    line.scrollIntoView({ block: 'nearest' });
  }
});

watch(
  () => props.audioMs,
  (nextMs) => {
    const rounded = Math.max(0, Math.round(nextMs));
    if (Math.abs(rounded - currentMs.value) < 5) return;
    currentMs.value = rounded;
    const el = audioEl.value;
    if (el !== null && !isPlaying.value) {
      try {
        el.currentTime = rounded / 1000;
      } catch {
        // 忽略尚不可 seek 的瞬态
      }
    }
  },
);

watch(
  targetSource,
  (next) => {
    if (next === null) {
      loadAbort?.abort();
      revokeObjectUrl();
      return;
    }
    void loadSourceBlob(next);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearSyncTimer();
  loadAbort?.abort();
  revokeObjectUrl();
});
</script>

<template>
  <section
    class="listen-panel"
    tabindex="0"
    aria-label="听讲播放器"
    data-testid="listen-panel"
    :data-audio-status="audioStatus"
    :data-startup-ms="startupMs === null ? '' : String(startupMs)"
    :data-playback-rate="String(playbackRate)"
    @keydown="handleKeydown"
  >
    <audio
      ref="audioEl"
      preload="metadata"
      class="native-audio"
      @loadedmetadata="handleAudioLoadedMetadata"
      @playing="handleAudioPlaying"
      @pause="handleAudioPause"
      @ended="handleAudioEnded"
      @timeupdate="handleAudioTimeUpdate"
      @seeked="handleAudioSeeked"
      @error="handleAudioError"
    />

    <div
      class="sr-only"
      aria-live="polite"
      aria-atomic="true"
      data-testid="listen-aria-live"
    >
      {{ activeSentenceText }}
    </div>

    <div class="player-card" role="region" aria-label="音频播放控制">
      <div class="transport-row">
        <button
          type="button"
          class="play-btn"
          :disabled="!canPlayAudio"
          :aria-pressed="isPlaying"
          :aria-label="isPlaying ? '暂停播放' : '开始播放'"
          data-testid="listen-play-toggle"
          @click="handleTogglePlay"
        >
          {{ isPlaying ? '暂停' : '播放' }}
        </button>

        <span class="time-readout" data-testid="listen-time-readout">
          {{ formatTimeMs(currentMs) }} / {{ formatTimeMs(totalDurationMs) }}
        </span>

        <div class="rate-group" role="radiogroup" aria-label="播放倍速">
          <button
            v-for="rate in PLAYBACK_RATES"
            :key="rate"
            type="button"
            role="radio"
            class="rate-btn"
            :class="{ active: playbackRate === rate }"
            :aria-checked="playbackRate === rate"
            :data-testid="`rate-${rate}`"
            @click="handleSetRate(rate)"
          >
            {{ rate.toFixed(rate === 1.25 ? 2 : 1) }}×
          </button>
        </div>

        <span class="voice-chip" data-testid="listen-voice-chip">
          音色：{{ currentVoiceLabel }}
        </span>
      </div>

      <div class="seek-row">
        <input
          type="range"
          class="seek-bar"
          min="0"
          :max="effectiveMaxMs"
          step="100"
          :value="Math.min(currentMs, effectiveMaxMs)"
          aria-label="播放进度条"
          data-testid="listen-seek-bar"
          @input="handleRangeSeek"
          @change="handleRangeSeek"
        />
      </div>

      <div class="meta-row">
        <label class="audio-pos-control">
          <span>定位（毫秒）</span>
          <input
            type="number"
            min="0"
            step="500"
            :value="currentMs"
            aria-label="播放位置（毫秒）"
            data-testid="audio-position-ms"
            @input="handleNumericSeek"
            @change="handleNumericSeek"
          />
        </label>
        <span v-if="mediaLoading" class="status-note">正在加载音频…</span>
        <span v-if="startupMs !== null" class="status-note" data-testid="listen-startup-ms">
          起播 {{ startupMs }} ms
        </span>
        <span v-if="heardEmitted" class="heard-badge" data-testid="listen-heard-badge">
          已记入听完信号（≥90%，不直接改变掌握度 p）
        </span>
        <span class="keyboard-hint">
          快捷键：空格播放/暂停 · ←/→ 快退/快进 5 秒 · 1/2/3 倍速
        </span>
      </div>
    </div>

    <div
      v-if="audioStatus === 'pending' && audioMeta?.firstChunkUrl"
      class="info-banner"
      role="status"
      data-testid="listen-chunk-banner"
    >
      已收到首段音频，正在边听边合成剩余片段…
    </div>
    <div
      v-else-if="isActiveGeneration"
      class="placeholder"
      role="status"
      data-testid="listen-placeholder"
    >
      <p>音频生成中，首段就绪后将自动可播。你也可以先阅读下方讲义或切换原页/练习。</p>
    </div>
    <div
      v-else-if="audioStatus === 'loading'"
      class="placeholder"
      role="status"
      data-testid="listen-placeholder"
    >
      <p>正在检查音频状态…</p>
    </div>
    <div
      v-else-if="audioStatus !== 'ready'"
      class="placeholder"
      data-testid="listen-placeholder"
    >
      <p v-if="audioStatus === 'error'" class="inline-error" role="alert">
        音频加载失败（可能触发限流），可稍后重试或继续阅读下方讲义。
      </p>
      <p v-else-if="audioStatus === 'failed'" class="inline-error" role="alert">
        {{ formatAudioReason(audioMeta?.reason) }}
      </p>
      <p class="generate-prompt">
        <span>语音未生成，</span>
        <button
          type="button"
          class="generate-btn"
          :disabled="generating"
          data-testid="listen-generate-btn"
          @click="handleRequestGenerate"
        >
          {{ audioStatus === 'failed' ? '重新生成' : '开始生成' }}
        </button>
        <span v-if="estimatedChars > 0">（占用 {{ estimatedChars }} 字配额）</span>
        <span v-else>（将占用语音字符配额）</span>
      </p>
    </div>

    <p v-if="generateError !== ''" class="error-banner" role="alert" data-testid="listen-generate-error">
      {{ generateError }}
    </p>
    <p v-if="mediaError !== ''" class="error-banner" role="alert" data-testid="listen-media-error">
      {{ mediaError }}
    </p>

    <div
      v-if="segments.length > 0"
      ref="subtitleListEl"
      class="subtitle-list"
      role="list"
      aria-label="同步字幕"
    >
      <button
        v-for="(seg, idx) in segments"
        :key="seg.sentenceId"
        type="button"
        role="listitem"
        class="subtitle-line"
        :class="{ active: idx === activeIdx, past: activeIdx >= 0 && idx < activeIdx }"
        :aria-current="idx === activeIdx ? 'true' : undefined"
        :data-active="idx === activeIdx ? 'true' : 'false'"
        :data-testid="`subtitle-line-${idx}`"
        :data-sentence-id="seg.sentenceId"
        :data-start-ms="seg.startMs"
        :data-end-ms="seg.endMs"
        @click="handleSubtitleClick(seg.startMs)"
      >
        <span class="seg-time">{{ formatTimeMs(seg.startMs) }}</span>
        <span class="seg-text">{{ seg.text }}</span>
      </button>
    </div>

    <div v-if="lecture !== null" class="sync-lecture" data-testid="listen-sync-lecture">
      <h3>对应讲义原文</h3>
      <p class="lecture-tldr"><strong>一句话结论：</strong>{{ lecture.tldr }}</p>
      <div v-for="sec in lecture.outline" :key="sec.id" class="lecture-item">
        <strong>{{ sec.title }}：</strong>{{ sec.body }}
      </div>
      <div v-if="lecture.workedExample" class="lecture-item">
        <strong>例题：</strong>{{ lecture.workedExample.stem }}（答案：{{ lecture.workedExample.answer }}）
      </div>
      <ul v-if="lecture.pitfalls.length > 0" class="lecture-pitfalls">
        <li v-for="(pitfall, idx) in lecture.pitfalls" :key="idx">{{ pitfall }}</li>
      </ul>
      <p v-if="lecture.memoryHook" class="lecture-item">
        <strong>记忆锚点：</strong>{{ lecture.memoryHook }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.listen-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: #0f172a;
}
.listen-panel:focus-visible,
.listen-panel button:focus-visible,
.listen-panel input:focus-visible {
  outline: 2px solid #1d4ed8;
  outline-offset: 2px;
}
.native-audio {
  display: none;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.player-card {
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 12px 14px;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.transport-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.play-btn {
  border: 1px solid #1d4ed8;
  border-radius: 8px;
  background: #1d4ed8;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 14px;
  cursor: pointer;
}
.play-btn:disabled {
  background: #e2e8f0;
  border-color: #cbd5e1;
  color: #475569;
  cursor: not-allowed;
}
.time-readout {
  font-variant-numeric: tabular-nums;
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}
.rate-group {
  display: inline-flex;
  border: 1px solid #94a3b8;
  border-radius: 8px;
  overflow: hidden;
}
.rate-btn {
  border: none;
  border-right: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  font-size: 12px;
  font-weight: 600;
  padding: 5px 10px;
  cursor: pointer;
}
.rate-btn:last-child {
  border-right: none;
}
.rate-btn.active {
  background: #1d4ed8;
  color: #ffffff;
}
.voice-chip {
  margin-left: auto;
  font-size: 12px;
  color: #334155;
  background: #e2e8f0;
  border-radius: 999px;
  padding: 2px 10px;
}
.seek-row {
  display: flex;
  align-items: center;
}
.seek-bar {
  width: 100%;
  accent-color: #1d4ed8;
  cursor: pointer;
}
.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: #334155;
}
.audio-pos-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.audio-pos-control input {
  width: 108px;
  border: 1px solid #94a3b8;
  border-radius: 6px;
  padding: 3px 6px;
  color: #0f172a;
  background: #ffffff;
}
.heard-badge {
  border-radius: 999px;
  padding: 2px 8px;
  background: #dcfce7;
  color: #166534;
  font-weight: 600;
}
.status-note {
  color: #334155;
}
.keyboard-hint {
  margin-left: auto;
  color: #475569;
}
.info-banner {
  border: 1px solid #93c5fd;
  background: #eff6ff;
  color: #1e3a8a;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 500;
}
.placeholder {
  border: 1px dashed #94a3b8;
  border-radius: 10px;
  padding: 14px;
  background: #f8fafc;
  color: #334155;
}
.placeholder p {
  margin: 0;
}
.generate-prompt {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.generate-btn {
  border: 1px solid #1d4ed8;
  border-radius: 6px;
  background: #1d4ed8;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  padding: 4px 12px;
  cursor: pointer;
}
.generate-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.inline-error {
  color: #991b1b;
  margin-bottom: 6px;
}
.error-banner {
  margin: 0;
  border: 1px solid #fca5a5;
  background: #fee2e2;
  color: #991b1b;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
}
.subtitle-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.subtitle-line {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  text-align: left;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 12px;
  background: #ffffff;
  color: #1e293b;
  font-size: 14px;
  line-height: 1.55;
  cursor: pointer;
}
.subtitle-line:hover {
  border-color: #60a5fa;
  background: #f8fafc;
}
.subtitle-line.past {
  color: #475569;
}
.subtitle-line.active {
  border-color: #1d4ed8;
  background: #dbeafe;
  color: #1e3a8a;
  font-weight: 600;
}
.seg-time {
  flex: 0 0 auto;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: #334155;
}
.subtitle-line.active .seg-time {
  color: #1e3a8a;
}
.sync-lecture {
  border-top: 1px solid #cbd5e1;
  padding-top: 12px;
  color: #1e293b;
}
.sync-lecture h3 {
  margin: 0 0 8px;
  font-size: 15px;
  color: #0f172a;
}
.lecture-tldr,
.lecture-item {
  margin: 0 0 6px;
}
.lecture-pitfalls {
  margin: 6px 0;
  padding-left: 18px;
}
</style>
